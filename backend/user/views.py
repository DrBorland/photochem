# backend/user/views.py
from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpResponse
from django.utils.translation import gettext as _
from rest_framework import status
from rest_framework.decorators import permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from photochem_backend.core.logger import get_logger

from . import rate_limits, tokens
from .models import UserActionToken
from .onboarding import queue_onboarding_emails
from .serializers import (
    MyTokenObtainPairSerializer,
    UserProfileSerializer,
    UserSerializer,
)
from .verification import (
    activate,
    is_email_verified,
    mark_email_unverified,
    mark_email_verified,
)

logger = get_logger(__name__)


class MyTokenObtainPairView(TokenObtainPairView):
    serializer_class = MyTokenObtainPairSerializer
    # Защита от подбора пароля: 5 попыток в минуту с одного IP.
    # ScopedRateThrottle считает до входа в post(), поэтому Throttled (429)
    # не перехватывается try/except внутри post().
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'

    def post(self, request, *args, **kwargs):
        user_info = f"user={request.data.get('username', 'unknown')}"
        logger.info(f"Authentication request | {user_info}")

        try:
            serializer = self.get_serializer(data=request.data)
            serializer.is_valid(raise_exception=True)

            response = Response({
                'access': serializer.validated_data['access']
            })

            if 'refresh' in serializer.validated_data:
                response.set_cookie(
                    'refresh_token',
                    serializer.validated_data['refresh'],
                    max_age=settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds(),
                    httponly=True,
                    secure=not settings.DEBUG,
                    samesite='Lax',
                    path='/'
                )

            logger.debug(f"Authentication succeeded | {user_info}")
            return response
        except PermissionDenied:
            # Неподтверждённый email: отдельный ответ, его нельзя превращать
            # в общее «неверные данные» — фронтенд предложит выслать письмо.
            logger.info(f"Authentication blocked: email not verified | {user_info}")
            raise
        except Exception as e:
            logger.warning(f"Authentication failed: {str(e)} | {user_info}")
            return Response({"error": "Invalid credentials"}, status=status.HTTP_400_BAD_REQUEST)

class CustomTokenRefreshView(TokenRefreshView):
    serializer_class = TokenRefreshSerializer

    def post(self, request, *args, **kwargs):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Token refresh request | {user_info}")

        token = request.COOKIES.get('refresh_token')
        if not token:
            logger.warning(f"Refresh token missing | {user_info}")
            return Response({'error': 'Refresh token missing'}, status=status.HTTP_401_UNAUTHORIZED)

        request.data['refresh'] = token

        try:
            response = super().post(request, *args, **kwargs)
            if response.status_code == 200:
                new_refresh = response.data['refresh']
                response.set_cookie(
                    'refresh_token',
                    new_refresh,
                    max_age=settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds(),
                    httponly=True,
                    secure=not settings.DEBUG,
                    samesite='Lax',
                    path='/'
                )
                del response.data['refresh']
                logger.debug(f"Token refreshed successfully | {user_info}")
            return response
        except Exception as e:
            logger.warning(f"Invalid refresh token: {str(e)} | {user_info}")
            return Response({'error': 'Invalid refresh token'}, status=status.HTTP_401_UNAUTHORIZED)

@permission_classes([AllowAny])
class LogoutView(APIView):
    def post(self, request):
        user_info = f"user={request.user.username}" if request.user.is_authenticated else "user=anonymous"
        logger.info(f"Logout request | {user_info}")

        response = HttpResponse("Logged out successfully")
        response.delete_cookie('refresh_token')

        if request.user.is_authenticated:
            deleted_count = OutstandingToken.objects.filter(user=request.user).delete()[0]
            logger.debug(f"Deleted {deleted_count} tokens for user | {user_info}")

        logger.debug(f"Logout succeeded | {user_info}")
        return response


def _queue_auth_email(user, raw, purpose):
    """Ставит письмо в очередь Celery; без брокера отправляет сразу."""
    try:
        from notifications.tasks import queue_auth_email

        return queue_auth_email(user, raw, purpose)
    except Exception as e:
        logger.error(
            f"Failed to queue {purpose} email for {user.username}: {e}"
        )
        return False


def find_user(identifier):
    """Пользователь по логину или email.

    Наружу это не раскрывается: все ответы resend/сброса пароля одинаковы.
    """
    value = (identifier or '').strip()
    if not value:
        return None
    user = User.objects.filter(username=value).first()
    if user is not None:
        return user
    return User.objects.filter(email__iexact=value).first()


class RegisterView(APIView):
    permission_classes = [AllowAny]
    # Ограничение массовых регистраций с одного IP (10 в час).
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'register'

    def post(self, request):
        username = request.data.get('username', 'unknown')
        logger.info(f"Registration request | user={username}")

        if not getattr(settings, 'REGISTRATION_ENABLED', True):
            logger.info(f"Registration closed | user={username}")
            return Response(
                {
                    'code': 'registration_closed',
                    'error': _('Регистрация временно закрыта.'),
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        verification_required = bool(
            getattr(settings, 'EMAIL_VERIFICATION_REQUIRED', False)
        )

        serializer = UserSerializer(data=request.data)
        if serializer.is_valid():
            # Неактивный аккаунт при включённой проверке: сигнал не должен
            # отправлять онбординг до подтверждения адреса.
            user = serializer.save(is_active=not verification_required)
            logger.debug(
                f"User registered | id={user.id}, username={user.username}"
            )

            if verification_required:
                raw = tokens.issue(
                    user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
                )
                _queue_auth_email(user, raw, 'email_verification')
                return Response(
                    {'detail': 'check_email', 'email': user.email},
                    status=status.HTTP_201_CREATED,
                )

            # Аккаунт активен: welcome и уведомление админам уже поставил
            # сигнал (user/signals.py).
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        logger.warning(
            f"Registration failed: {serializer.errors} | user={username}"
        )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class VerifyEmailView(APIView):
    """POST /api/verify-email/ {token} — подтверждение адреса.

    Идемпотентно: повторный переход по уже использованной ссылке отвечает
    ``already_verified``, а не ошибкой.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'verify'

    @staticmethod
    def _error(code):
        if code == 'expired_token':
            return _('Ссылка устарела. Запросите письмо ещё раз.')
        return _('Ссылка недействительна. Запросите письмо ещё раз.')

    def post(self, request):
        raw = (request.data.get('token') or '').strip()
        try:
            token = tokens.resolve(
                raw, UserActionToken.PURPOSE_EMAIL_VERIFICATION
            )
        except tokens.TokenError as e:
            logger.info(f"Email verification failed: {e.code}")
            return Response(
                {'code': e.code, 'error': self._error(e.code)},
                status=(
                    status.HTTP_410_GONE
                    if e.code == 'expired_token'
                    else status.HTTP_400_BAD_REQUEST
                ),
            )

        user = token.user
        if token.used_at is not None:
            if is_email_verified(user):
                return Response({'detail': 'already_verified'})
            return Response(
                {
                    'code': 'invalid_token',
                    'error': self._error('invalid_token'),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not tokens.matches_current_email(token):
            # Адрес в профиле изменился после выпуска ссылки.
            logger.warning(
                f"Email verification token email mismatch | user={user.username}"
            )
            return Response(
                {
                    'code': 'invalid_token',
                    'error': self._error('invalid_token'),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        tokens.consume(token)
        mark_email_verified(user)
        activate(user)
        queue_onboarding_emails(user)
        logger.info(f"Email verified | user={user.username}")
        return Response({'detail': 'verified'})


class ResendVerificationView(APIView):
    """POST /api/resend-verification/ — повторное письмо о подтверждении.

    Ответ всегда одинаковый (``sent_if_applicable``), чтобы нельзя было
    выяснить, зарегистрирован ли адрес.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'resend'

    def post(self, request):
        identifier = (
            request.data.get('identifier')
            or request.data.get('email')
            or request.data.get('username')
            or ''
        ).strip()

        if not identifier:
            return Response(
                {'code': 'required', 'error': _('Укажите email или логин.')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if rate_limits.hit('resend', identifier):
            return Response(
                {
                    'code': 'too_many_requests',
                    'error': _(
                        'Слишком много запросов. Попробуйте позже.'
                    ),
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user = find_user(identifier)
        if user is not None and user.email and not is_email_verified(user):
            raw = tokens.issue(
                user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
            )
            _queue_auth_email(user, raw, 'email_verification')
            logger.info(f"Verification email re-sent | user={user.username}")

        return Response({'detail': 'sent_if_applicable'})


class PasswordResetRequestView(APIView):
    """POST /api/password-reset/ — письмо со ссылкой сброса пароля.

    Ответ всегда одинаковый: существование аккаунта не раскрывается.
    """

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    def post(self, request):
        identifier = (
            request.data.get('identifier')
            or request.data.get('email')
            or request.data.get('username')
            or ''
        ).strip()

        if not identifier:
            return Response(
                {'code': 'required', 'error': _('Укажите email или логин.')},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if rate_limits.hit('password_reset', identifier):
            return Response(
                {
                    'code': 'too_many_requests',
                    'error': _('Слишком много запросов. Попробуйте позже.'),
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user = find_user(identifier)
        if user is not None and user.email:
            raw = tokens.issue(
                user, UserActionToken.PURPOSE_PASSWORD_RESET
            )
            _queue_auth_email(user, raw, 'password_reset')
            logger.info(f"Password reset requested | user={user.username}")

        return Response({'detail': 'sent_if_applicable'})


class PasswordResetConfirmView(APIView):
    """POST /api/password-reset/confirm/ {token, password, password2}."""

    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'

    @staticmethod
    def _error(code):
        if code == 'expired_token':
            return _('Ссылка устарела. Запросите сброс пароля ещё раз.')
        return _('Ссылка недействительна. Запросите сброс пароля ещё раз.')

    def post(self, request):
        raw = (request.data.get('token') or '').strip()
        password = request.data.get('password') or ''
        password2 = request.data.get('password2')
        if password2 is None:
            password2 = password
        if password != password2:
            return Response(
                {'password2': [_('Пароли не совпадают.')]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            token = tokens.resolve(
                raw, UserActionToken.PURPOSE_PASSWORD_RESET
            )
        except tokens.TokenError as e:
            return Response(
                {'code': e.code, 'error': self._error(e.code)},
                status=(
                    status.HTTP_410_GONE
                    if e.code == 'expired_token'
                    else status.HTTP_400_BAD_REQUEST
                ),
            )

        if token.used_at is not None:
            return Response(
                {
                    'code': 'invalid_token',
                    'error': self._error('invalid_token'),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = token.user

        try:
            validate_password(password, user)
        except DjangoValidationError as e:
            return Response(
                {'password': list(e.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(password)
        update_fields = ['password']
        if not user.is_active:
            # Переход по ссылке доказывает доступ к ящику — блокировку снимаем.
            user.is_active = True
            update_fields.append('is_active')
        user.save(update_fields=update_fields)

        tokens.consume(token)
        mark_email_verified(user)
        # Пароль сменился — все прежние сессии недействительны.
        OutstandingToken.objects.filter(user=user).delete()

        logger.info(f"Password reset completed | user={user.username}")
        return Response({'detail': 'password_reset'})


class AuthConfigView(APIView):
    """GET /api/auth-config/ — что показывать на страницах входа.

    Нужен анонимным страницам: скрыть регистрацию, когда она закрыта, и
    показать «проверьте почту» только там, где подтверждение включено.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({
            'registration_enabled': bool(
                getattr(settings, 'REGISTRATION_ENABLED', True)
            ),
            'email_verification_required': bool(
                getattr(settings, 'EMAIL_VERIFICATION_REQUIRED', False)
            ),
            'email_delivery_configured': bool(
                getattr(settings, 'EMAIL_DELIVERY_CONFIGURED', False)
            ),
        })


class UserProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_info = f"user={request.user.username}"
        logger.info(f"User profile request | {user_info}")

        try:
            serializer = UserProfileSerializer(request.user)
            logger.debug(f"User profile returned | {user_info}")
            return Response(serializer.data)
        except Exception as e:
            logger.error(f"Failed to get user profile: {str(e)} | {user_info}", exc_info=True)
            raise

    def put(self, request):
        user_info = f"user={request.user.username}"
        logger.info(f"User profile update | {user_info}")

        # Старый адрес читаем до сохранения: смена email отзывает подтверждение.
        previous_email = (request.user.email or '').strip().lower()

        try:
            serializer = UserProfileSerializer(request.user, data=request.data, partial=True)
            if serializer.is_valid():
                serializer.save()

                user = request.user
                current_email = (user.email or '').strip().lower()
                email_changed = current_email != previous_email
                verification_sent = False

                if email_changed and getattr(
                    settings, 'EMAIL_VERIFICATION_REQUIRED', False
                ):
                    # Прежнее подтверждение относилось к другому адресу.
                    # Аккаунт не блокируем (пользователь уже вошёл), но вход
                    # после выхода потребует подтверждения нового адреса.
                    mark_email_unverified(user)
                    raw = tokens.issue(
                        user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
                    )
                    verification_sent = _queue_auth_email(
                        user, raw, 'email_verification'
                    )
                    logger.info(
                        f"Email changed, verification reset | user={user.username}, "
                        f"sent={verification_sent}"
                    )

                # serializer.data считаем после отзыва подтверждения, чтобы
                # email_verified в ответе уже был актуальным.
                payload = dict(serializer.data)
                payload['email_changed'] = email_changed
                payload['email_verification_sent'] = verification_sent

                logger.debug(f"User profile updated | {user_info}")
                return Response(payload)

            logger.warning(f"Profile validation failed: {serializer.errors} | {user_info}")
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            logger.error(f"Failed to update user profile: {str(e)} | {user_info}", exc_info=True)
            raise
