# backend/user/views.py
from django.conf import settings
from django.contrib.auth import (
    get_user as get_session_user,
    login as django_login,
    logout as django_logout,
    update_session_auth_hash,
)
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpResponse
from django.utils.translation import gettext as _
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from photochem_backend.core.logger import get_logger

from . import otp, rate_limits, tokens, totp
from .models import UserActionToken
from .onboarding import queue_onboarding_emails
from .serializers import (
    MyTokenObtainPairSerializer,
    login_token_payload,
    UserProfileSerializer,
    UserSerializer,
)
from .verification import (
    activate,
    is_email_verified,
    mark_email_unverified,
    mark_email_verified,
    needs_verification,
)

logger = get_logger(__name__)


def _set_refresh_cookie(response, refresh):
    """Refresh-токен живёт только в HttpOnly-cookie: JS его не читает."""
    response.set_cookie(
        'refresh_token',
        refresh,
        max_age=settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds(),
        httponly=True,
        secure=not settings.DEBUG,
        samesite='Lax',
        path='/'
    )
    return response


def _start_browser_session(request, user):
    """Открывает Django-сессию браузера, общую с /admin/.

    Вход в приложение (пароль, а для staff — ещё и код TOTP) сразу даёт
    сессию: админка не попросит логин повторно, а выход из неё завершит и
    доступ приложения (см. core/authentication.py).
    """
    django_login(request._request, user)


def _login_success_response(user):
    """Ответ успешного входа: access + данные пользователя, refresh — в cookie."""
    payload = login_token_payload(user)
    response = Response({
        'access': payload['access'],
        'username': payload['username'],
        'is_superuser': payload['is_superuser'],
        'is_staff': payload['is_staff'],
        'email': payload['email'],
        'first_name': payload['first_name'],
        'last_name': payload['last_name'],
    })
    _set_refresh_cookie(response, payload['refresh'])
    return response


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

            # Второй фактор: пароль верный, но токенов ещё нет. Фронтенд
            # покажет поле для кода и вызовет /api/token/totp/.
            if serializer.otp_challenge:
                logger.info(f"Authentication requires TOTP | {user_info}")
                return Response({
                    'otp_required': True,
                    'challenge': serializer.otp_challenge,
                })

            # Сессия браузера открывается только после полного входа
            # (пароль, а для staff с TOTP — ещё и код).
            _start_browser_session(request, serializer.user)

            response = Response({
                'access': serializer.validated_data['access']
            })

            if 'refresh' in serializer.validated_data:
                _set_refresh_cookie(response, serializer.validated_data['refresh'])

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
                _set_refresh_cookie(response, new_refresh)
                del response.data['refresh']
                logger.debug(f"Token refreshed successfully | {user_info}")
            return response
        except Exception as e:
            logger.warning(f"Invalid refresh token: {str(e)} | {user_info}")
            return Response({'error': 'Invalid refresh token'}, status=status.HTTP_401_UNAUTHORIZED)

class TOTPLoginView(APIView):
    """POST /api/token/totp/ — второй шаг входа: код из аутентификатора.

    Пароль уже проверен на первом шаге: ``/api/token/`` вернул ``challenge``
    вместо токенов. Здесь принимается только код — TOTP или один из
    резервных, — и выдаётся обычная пара access + refresh-cookie.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    # 5 попыток в минуту с IP. Поверх этого — лимит на пользователя
    # (rate_limits: 5 попыток за 15 минут): код короткий, перебор должен
    # быть невыгоден даже в пределах одного аккаунта.
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'totp'

    @staticmethod
    def _expired_response():
        """Вызов просрочен или недействителен — просим войти заново."""
        return Response(
            {
                'code': 'invalid_challenge',
                'detail': _(
                    'Сессия входа истекла. Введите логин и пароль заново.'
                ),
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    def post(self, request):
        challenge = request.data.get('challenge') or ''
        code = request.data.get('code') or ''

        try:
            user_id = otp.read_challenge(challenge)
        except otp.ChallengeError as e:
            logger.info(f"TOTP login rejected: challenge {e}")
            return self._expired_response()

        user = User.objects.filter(pk=user_id).first()
        user_info = f"user={user.username if user else 'unknown'}"
        if user is None or not user.is_active:
            logger.info(f"TOTP login rejected: no active user | {user_info}")
            return self._expired_response()

        if rate_limits.hit('totp', str(user.pk)):
            logger.warning(f"TOTP login throttled | {user_info}")
            return Response(
                {
                    'code': 'too_many_attempts',
                    'detail': _('Слишком много попыток. Попробуйте позже.'),
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        # Адрес могли сменить между шагами: пароль верный, но вход закрыт.
        # Ответ тот же, что у /api/token/, — фронтенд предложит письмо.
        if needs_verification(user):
            raise PermissionDenied({
                'code': 'email_not_verified',
                'detail': _(
                    'Подтвердите email: ссылка отправлена на адрес из профиля.'
                ),
                'email': user.email,
            })

        method = totp.verify_code(user, code)
        if method is None:
            logger.info(f"TOTP login failed: wrong code | {user_info}")
            return Response(
                {
                    'code': 'invalid_code',
                    'detail': _(
                        'Неверный код. Проверьте время на устройстве.'
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        rate_limits.reset('totp', str(user.pk))
        _start_browser_session(request, user)
        response = _login_success_response(user)
        logger.info(
            f"Authentication succeeded via TOTP ({method}) | {user_info}"
        )
        return response


class SessionTokenView(APIView):
    """POST /api/token/session/ — токены по активной Django-сессии.

    Сквозной вход из админки: если пользователь уже вошёл в /admin/ (или в
    приложение — сессия общая), фронтенд получает пару токенов без пароля.
    Сессии нет (вышли в админке, истекла) — 401, обычный экран входа.
    """

    # Аутентификация по cookie сессии, а не по JWT: DRF-аутентификаторы
    # отключены (просроченный Authorization-заголовок не должен мешать).
    authentication_classes = []
    permission_classes = [AllowAny]
    # Дешёвое чтение сессии; лимит anon считался бы по IP на каждое
    # обновление вкладки — здесь он только мешал бы.
    throttle_classes = []

    def post(self, request):
        user = get_session_user(request._request)
        if not user.is_authenticated or not user.is_active:
            logger.info("Session login rejected: no active session")
            return Response(
                {
                    'code': 'no_session',
                    'detail': _('Сессия не найдена — войдите заново.'),
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if needs_verification(user):
            raise PermissionDenied({
                'code': 'email_not_verified',
                'detail': _(
                    'Подтвердите email: ссылка отправлена на адрес из профиля.'
                ),
                'email': user.email,
            })
        response = _login_success_response(user)
        response['Cache-Control'] = 'no-store'
        logger.info(
            f"Authentication via browser session | user={user.username}"
        )
        return response


class SessionStateView(APIView):
    """GET /api/session-state/ — кто сейчас в Django-сессии браузера.

    Дешёвая сверка без токенов: фронтенд вызывает её при возврате на
    вкладку и сравнивает личность с текущим пользователем приложения.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = []

    def get(self, request):
        user = get_session_user(request._request)
        response = Response({
            'authenticated': user.is_authenticated,
            'username': user.get_username() if user.is_authenticated else None,
        })
        response['Cache-Control'] = 'no-store'
        return response


class LogoutView(APIView):
    """POST /api/LogoutUser/ — выход: закрывает и сессию админки.

    Аутентификация не требуется: даже с истёкшим JWT клиент должен уметь
    завершить сессию, иначе админка осталась бы открытой.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        user = get_session_user(request._request)
        user_info = (
            f"user={user.username}" if user.is_authenticated else "user=anonymous"
        )
        logger.info(f"Logout request | {user_info}")

        response = HttpResponse("Logged out successfully")
        response.delete_cookie('refresh_token')

        if user.is_authenticated:
            deleted_count = OutstandingToken.objects.filter(user=user).delete()[0]
            logger.debug(f"Deleted {deleted_count} tokens for user | {user_info}")

        # Сессия браузера — общая с /admin/: выходим и из админки.
        django_logout(request._request)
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
            # Доступна ли двухфакторная защита на этом инстансе: если нет,
            # раздел в профиле не показывается.
            'totp_enabled': bool(getattr(settings, 'TOTP_ENABLED', True)),
        })


def _totp_password_error(request):
    """Проверка пароля перед действиями с двухфакторной защитой.

    Пароль подтверждает, что действие делает владелец аккаунта, а не тот,
    кто просто увёл access-токен с открытой вкладки. Возвращает готовый
    ответ с ошибкой или ``None``, если пароль верный.
    """
    password = request.data.get('password') or ''
    if not password or not request.user.check_password(password):
        return Response(
            {'password': [_('Неверный пароль.')]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return None


def _totp_disabled_response():
    return Response(
        {
            'code': 'disabled',
            'detail': _('Двухфакторная защита выключена на этом инстансе.'),
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


class TOTPStatusView(APIView):
    """GET /api/totp/ — включена ли защита и сколько резервных кодов осталось."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({
            'available': totp.is_available(),
            **totp.status_for(request.user),
        })


class TOTPSetupView(APIView):
    """POST /api/totp/setup/ — новый секрет и QR для аутентификатора.

    Секрет ещё не действует: вход спрашивает код только после подтверждения
    (``/api/totp/confirm/``). Повторный вызов перевыпускает неподтверждённый
    секрет; включённую защиту сначала нужно отключить.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        error = _totp_password_error(request)
        if error:
            return error
        if not totp.is_available():
            return _totp_disabled_response()
        if totp.status_for(request.user)['enabled']:
            return Response(
                {
                    'code': 'already_enabled',
                    'detail': _(
                        'Защита уже включена. Сначала отключите её.'
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        device, uri = totp.start_setup(request.user)
        logger.info(f"TOTP setup started | user={request.user.username}")
        return Response({
            'secret': device.secret,
            'provisioning_uri': uri,
            'qr': totp.qr_data_url(uri),
        })


class TOTPConfirmView(APIView):
    """POST /api/totp/confirm/ — подтверждение секрета кодом.

    В ответ приходят резервные коды: показываются один раз, в базе — хеши.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not totp.is_available():
            return _totp_disabled_response()
        codes = totp.confirm(request.user, request.data.get('code') or '')
        if codes is None:
            logger.info(f"TOTP confirm failed | user={request.user.username}")
            return Response(
                {
                    'code': 'invalid_code',
                    'detail': _(
                        'Код не подошёл. Проверьте время на устройстве.'
                    ),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        logger.info(f"TOTP enabled | user={request.user.username}")
        return Response({'enabled': True, 'recovery_codes': codes})


class TOTPRecoveryCodesView(APIView):
    """POST /api/totp/recovery-codes/ — новая порция резервных кодов.

    Старые коды сгорают: иначе резервные коды копились бы без ограничений.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        error = _totp_password_error(request)
        if error:
            return error
        codes = totp.regenerate_recovery_codes(request.user)
        if codes is None:
            return Response(
                {
                    'code': 'not_enabled',
                    'detail': _('Двухфакторная защита не включена.'),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        logger.info(f"TOTP recovery codes regenerated | user={request.user.username}")
        return Response({'recovery_codes': codes})


class TOTPDisableView(APIView):
    """POST /api/totp/disable/ — отключение защиты по паролю."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        error = _totp_password_error(request)
        if error:
            return error
        totp.disable(request.user)
        logger.info(f"TOTP disabled | user={request.user.username}")
        return Response({'enabled': False})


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


class ChangePasswordView(APIView):
    """POST /api/profile/password/ — смена пароля из профиля.

    Отдельно от ``PUT /api/profile/``: у пароля своя кнопка и своя проверка.
    Текущую сессию не закрываем (``update_session_auth_hash``), иначе смена
    пароля выкидывала бы и из приложения, и из админки — она общая.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        user_info = f"user={user.username}"
        old_password = request.data.get('old_password') or ''
        new_password = request.data.get('new_password') or ''

        # Перебор текущего пароля с уже открытой сессии: 5 попыток / 15 мин.
        if rate_limits.hit('password_change', str(user.pk)):
            logger.warning(f"Password change throttled | {user_info}")
            return Response(
                {
                    'code': 'too_many_attempts',
                    'detail': _('Слишком много попыток. Попробуйте позже.'),
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        if not old_password or not user.check_password(old_password):
            logger.info(
                f"Password change failed: wrong current password | {user_info}"
            )
            return Response(
                {'old_password': [_('Неверный текущий пароль.')]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not new_password:
            return Response(
                {'new_password': [_('Введите новый пароль.')]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as e:
            return Response(
                {'new_password': list(e.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=['password'])
        # Та же сессия открыта и в админке — оставляем её живой.
        update_session_auth_hash(request._request, user)
        rate_limits.reset('password_change', str(user.pk))
        logger.info(f"Password changed | {user_info}")
        return Response({'detail': 'password_changed'})
