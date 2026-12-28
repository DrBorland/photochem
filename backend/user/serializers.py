# backend/user/serializers.py
from django.conf import settings
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

from . import otp, totp
from .models import LANGUAGE_CHOICES
from .verification import is_email_verified, needs_verification
from photochem_backend.core.currencies import CURRENCY_CHOICES


class MyTokenObtainPairSerializer(TokenObtainPairSerializer):
    # Заполняется в validate(), если пароль верный, но включён второй фактор:
    # вместо токенов отдаётся вызов на ввод кода (см. /api/token/totp/).
    otp_challenge = None

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)

        token['username'] = user.username
        token['is_superuser'] = user.is_superuser
        # Право входа в /admin/ — именно is_staff (суперпользователь — частный
        # случай). Фронтенд по этому признаку показывает ссылку на админку.
        token['is_staff'] = user.is_staff
        token['first_name'] = user.first_name
        token['last_name'] = user.last_name

        return token

    @staticmethod
    def _not_verified_error(user):
        """Ответ для неподтверждённого адреса (вход закрыт)."""
        return PermissionDenied({
            'code': 'email_not_verified',
            'detail': _(
                'Подтвердите email: ссылка отправлена на адрес из профиля.'
            ),
            'email': user.email,
        })

    def validate(self, attrs):
        try:
            data = super().validate(attrs)
        except AuthenticationFailed:
            # Django не пускает неактивных пользователей, и все ошибки входа
            # выглядят одинаково. Отдельный код нужен, чтобы фронтенд
            # предложил повторную отправку письма, а не «неверные данные».
            # Код отдаём только при верном пароле — существование аккаунта
            # по-прежнему не раскрывается.
            user = User.objects.filter(username=attrs.get('username')).first()
            if (
                user is not None
                and user.check_password(attrs.get('password') or '')
                and needs_verification(user)
            ):
                raise self._not_verified_error(user)
            raise

        # Активный, но неподтверждённый аккаунт (например, адрес сменили уже
        # после регистрации): пароль верный, но вход закрыт до подтверждения.
        if needs_verification(self.user):
            raise self._not_verified_error(self.user)

        # Второй фактор: пароль верный, но вместо токенов отдаём вызов на
        # ввод кода — токены выдаст POST /api/token/totp/ после проверки.
        if totp.enabled_for(self.user):
            self.otp_challenge = otp.make_challenge(self.user)
            return {'otp_required': True, 'challenge': self.otp_challenge}

        data.update({
            'username': self.user.username,
            'is_superuser': self.user.is_superuser,
            'is_staff': self.user.is_staff,
            'email': self.user.email,
            'first_name': self.user.first_name,
            'last_name': self.user.last_name,
        })
        return data


class UserSerializer(serializers.ModelSerializer):
    password2 = serializers.CharField(write_only=True, required=True)
    # Язык интерфейса нового аккаунта: письма и API-ошибки сразу пойдут на нём.
    language = serializers.ChoiceField(
        choices=LANGUAGE_CHOICES, required=False, write_only=True,
    )

    class Meta:
        model = User
        fields = (
            'id', 'username', 'password', 'password2', 'email',
            'first_name', 'last_name', 'language', 'is_superuser',
        )
        extra_kwargs = {
            'password': {'write_only': True},
            'is_superuser': {'read_only': True}
        }

    def validate_email(self, value):
        """Уникальность email (case-insensitive). Не unique=True на модели,
        потому что пустые email у разных юзеров — валидный кейс."""
        if not value:
            return value
        value = value.strip().lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                _("Пользователь с таким email уже зарегистрирован.")
            )
        return value

    def validate(self, data):
        if data['password'] != data['password2']:
            raise serializers.ValidationError(
                {"password2": _("Пароли не совпадают.")}
            )

        try:
            validate_password(data['password'])
        except ValidationError as e:
            raise serializers.ValidationError({"password": e.messages})

        # При включённом подтверждении адрес обязателен: без него ссылку
        # некуда отправить, и аккаунт остался бы заблокированным навсегда.
        if getattr(settings, 'EMAIL_VERIFICATION_REQUIRED', False):
            if not (data.get('email') or '').strip():
                raise serializers.ValidationError({
                    'email': _(
                        "Email обязателен: на него придёт ссылка подтверждения."
                    ),
                })

        return data

    def create(self, validated_data, **extra):
        # ``is_active`` приходит из RegisterView (DRF кладёт kwargs save() в
        # validated_data): при включённом подтверждении адреса аккаунт
        # создаётся неактивным, чтобы сигнал не отправил онбординг раньше
        # верификации.
        language = validated_data.pop('language', None)
        validated_data.pop('password2')
        is_active = validated_data.pop('is_active', True)
        user = User.objects.create_user(
            username=validated_data['username'],
            password=validated_data['password'],
            email=validated_data.get('email', ''),
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
            is_active=is_active,
            **extra,
        )
        if language:
            try:
                profile = user.profile
                profile.language = language
                profile.save(update_fields=['language'])
            except Exception:
                # Профиль создаёт сигнал; его сбой не должен ломать регистрацию.
                pass
        return user


class UserProfileSerializer(serializers.ModelSerializer):
    # Подтверждён ли адрес: профиль показывает статус и подсказку о повторной
    # отправке письма. Только чтение — менять отметку можно лишь переходом по
    # ссылке (или действием администратора).
    email_verified = serializers.SerializerMethodField()
    timezone = serializers.CharField(
        source='profile.timezone', required=False
    )
    language = serializers.ChoiceField(
        choices=LANGUAGE_CHOICES, source='profile.language', required=False
    )
    currency = serializers.ChoiceField(
        choices=CURRENCY_CHOICES, source='profile.currency', required=False
    )

    class Meta:
        model = User
        fields = (
            'id', 'username', 'email', 'email_verified',
            'first_name', 'last_name', 'is_staff',
            'timezone', 'language', 'currency',
        )
        extra_kwargs = {
            'username': {'read_only': True},
            'is_staff': {'read_only': True},
        }

    def get_email_verified(self, obj):
        return is_email_verified(obj)

    def validate_email(self, value):
        """Та же проверка уникальности, что и при регистрации, но
        с исключением самого пользователя (иначе нельзя сохранить
        профиль, не меняя email)."""
        if not value:
            return value
        value = value.strip().lower()
        qs = User.objects.filter(email__iexact=value)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                _("Пользователь с таким email уже зарегистрирован.")
            )
        return value

    def validate_timezone(self, value):
        from zoneinfo import ZoneInfo
        try:
            ZoneInfo(value)
        except Exception:
            raise serializers.ValidationError(_('Некорректный часовой пояс'))
        return value

    def update(self, instance, validated_data):
        # Достаём profile-данные до super(), иначе DRF попытается
        # присвоить их User и упадёт
        profile_data = validated_data.pop('profile', {})

        instance = super().update(instance, validated_data)

        timezone_value = profile_data.get('timezone')
        language_value = profile_data.get('language')
        currency_value = profile_data.get('currency')
        if (
            timezone_value is not None
            or language_value is not None
            or currency_value is not None
        ):
            profile = instance.profile
            update_fields = []
            if timezone_value is not None:
                profile.timezone = timezone_value
                update_fields.append('timezone')
            if language_value is not None:
                profile.language = language_value
                update_fields.append('language')
            if currency_value is not None:
                profile.currency = currency_value
                update_fields.append('currency')
            profile.save(update_fields=update_fields)

        return instance


def login_token_payload(user):
    """Ответ успешного входа: access, refresh и данные пользователя.

    Тот же набор, что отдаёт ``/api/token/``, — нужен второму шагу входа
    (код из аутентификатора, ``/api/token/totp/``), чтобы фронтенд не
    различал, каким способом получены токены.
    """
    refresh = MyTokenObtainPairSerializer.get_token(user)
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'username': user.username,
        'is_superuser': user.is_superuser,
        'is_staff': user.is_staff,
        'email': user.email,
        'first_name': user.first_name,
        'last_name': user.last_name,
    }

