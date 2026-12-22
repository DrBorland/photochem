# backend\user\tests.py
# Тесты приложения user.
from django.contrib.auth.models import AnonymousUser, User
from django.core.cache import cache
from django.http import HttpResponse
from django.test import RequestFactory, TestCase
from django.utils import translation
from django.utils.translation import gettext
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken
from unittest.mock import patch
import re
from io import StringIO
from datetime import timedelta
from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from notifications.models import NotificationSettings
from photochem_backend.core.middleware import UserLanguageMiddleware
from user import tokens
from user.models import UserActionToken, UserProfile
from user.verification import is_email_verified, mark_email_verified


class RegistrationTests(APITestCase):
    def registration_payload(self, **overrides):
        payload = {
            'username': 'newuser',
            'password': 'StrongPass!234',
            'password2': 'StrongPass!234',
            'email': 'new@example.com',
            'first_name': 'New',
            'last_name': 'User',
        }
        payload.update(overrides)
        return payload

    def test_register_creates_user_profile_and_notification_settings(self):
        response = self.client.post(
            '/api/register/', self.registration_payload(), format='json'
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username='newuser')
        self.assertEqual(user.email, 'new@example.com')
        self.assertTrue(UserProfile.objects.filter(user=user).exists())
        self.assertTrue(
            NotificationSettings.objects.filter(user_profile__user=user).exists()
        )

    def test_register_rejects_password_mismatch(self):
        response = self.client.post(
            '/api/register/',
            self.registration_payload(password2='DifferentPass!234'),
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('password2', response.data)
        self.assertFalse(User.objects.filter(username='newuser').exists())

    def test_register_rejects_duplicate_email_case_insensitive(self):
        User.objects.create_user(
            username='existing',
            password='StrongPass!234',
            email='existing@example.com',
        )

        response = self.client.post(
            '/api/register/',
            self.registration_payload(email='EXISTING@example.com'),
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('email', response.data)


class AuthenticationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
        )

    def test_login_returns_access_and_sets_refresh_cookie(self):
        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'StrongPass!234'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn('access', response.data)
        self.assertIn('refresh_token', response.cookies)

    def test_login_rejects_invalid_credentials(self):
        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'wrong-password'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertNotIn('access', response.data)


class LoginThrottleTests(APITestCase):
    """Лимит попыток входа с одного IP (в проде 5/min, в тесте — 3/min).

    Скоуп `login` включается только на `/api/token/`; остальные запросы
    ограничиваются базовыми `anon`/`user` (в тестах они выключены).
    """

    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
        )

    def setUp(self):
        cache.clear()
        patcher = patch.dict(
            ScopedRateThrottle.THROTTLE_RATES, {'login': '3/min'}
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def login(self, password='wrong-password'):
        return self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': password},
            format='json',
        )

    def test_blocks_attempts_above_the_limit(self):
        for _ in range(3):
            self.assertEqual(self.login().status_code, 400)

        response = self.login()

        self.assertEqual(response.status_code, 429)
        self.assertIn('detail', response.data)

    def test_successful_login_is_not_exempt(self):
        """Успешный вход тоже считается: иначе лимит обходится перебором."""
        for _ in range(3):
            self.login()

        response = self.login(password='StrongPass!234')

        self.assertEqual(response.status_code, 429)

    def test_limit_resets_after_window(self):
        for _ in range(4):
            self.login()
        cache.clear()  # окно лимита истекло

        response = self.login(password='StrongPass!234')

        self.assertEqual(response.status_code, 200)
        self.assertIn('access', response.data)


class RegisterThrottleTests(APITestCase):
    """Лимит регистраций с одного IP (в проде 10/hour, в тесте — 2/hour)."""

    def setUp(self):
        cache.clear()
        patcher = patch.dict(
            ScopedRateThrottle.THROTTLE_RATES, {'register': '2/hour'}
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def register(self, username):
        return self.client.post(
            '/api/register/',
            {
                'username': username,
                'password': 'StrongPass!234',
                'password2': 'StrongPass!234',
                'email': f'{username}@example.com',
            },
            format='json',
        )

    def test_blocks_registrations_above_the_limit(self):
        self.assertEqual(self.register('first').status_code, 201)
        self.assertEqual(self.register('second').status_code, 201)

        response = self.register('third')

        self.assertEqual(response.status_code, 429)
        self.assertFalse(User.objects.filter(username='third').exists())


class ProfileTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
        )

    def test_profile_requires_authentication(self):
        response = self.client.get('/api/profile/')
        self.assertEqual(response.status_code, 401)

    def test_profile_get_and_update_timezone(self):
        self.client.force_authenticate(self.user)

        response = self.client.get('/api/profile/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['username'], 'alice')

        update = self.client.put(
            '/api/profile/', {'timezone': 'Europe/Moscow'}, format='json'
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(update.data['timezone'], 'Europe/Moscow')

        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.timezone, 'Europe/Moscow')

    def test_profile_rejects_invalid_timezone(self):
        self.client.force_authenticate(self.user)

        response = self.client.put(
            '/api/profile/', {'timezone': 'Mars/Olympus'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('timezone', response.data)

    def test_profile_has_language_field(self):
        self.client.force_authenticate(self.user)

        response = self.client.get('/api/profile/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['language'], 'ru')
        self.assertEqual(response.data['currency'], 'RUB')


class ProfileLanguageTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='bob',
            password='StrongPass!234',
            email='bob@example.com',
        )

    def test_registration_creates_russian_profile(self):
        response = self.client.post(
            '/api/register/',
            {
                'username': 'carol',
                'password': 'StrongPass!234',
                'password2': 'StrongPass!234',
                'email': 'carol@example.com',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username='carol')
        self.assertEqual(user.profile.language, 'ru')
        self.assertEqual(user.profile.currency, 'RUB')

    def test_profile_update_language(self):
        self.client.force_authenticate(self.user)

        response = self.client.put(
            '/api/profile/', {'language': 'en'}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['language'], 'en')
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.language, 'en')

    def test_profile_update_currency(self):
        self.client.force_authenticate(self.user)

        response = self.client.put(
            '/api/profile/', {'currency': 'USD'}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['currency'], 'USD')
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.currency, 'USD')

    def test_profile_rejects_unknown_currency(self):
        self.client.force_authenticate(self.user)

        response = self.client.put(
            '/api/profile/', {'currency': 'GBP'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('currency', response.data)

    def test_profile_rejects_unknown_language(self):
        self.client.force_authenticate(self.user)

        response = self.client.put(
            '/api/profile/', {'language': 'de'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('language', response.data)

    def test_api_errors_follow_profile_language(self):
        """JWT-аутентификация активирует язык профиля до валидации."""
        with translation.override('en'):
            translated = gettext('Пароли не совпадают.')
        if translated == 'Пароли не совпадают.':
            self.skipTest('Compiled translations (.mo) are not available')

        User.objects.create_user(
            username='taken',
            password='StrongPass!234',
            email='taken@example.com',
        )
        self.user.profile.language = 'en'
        self.user.profile.save(update_fields=['language'])

        access = RefreshToken.for_user(self.user).access_token
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')

        response = self.client.put(
            '/api/profile/', {'email': 'taken@example.com'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        message = str(response.data['email'][0])
        self.assertIn('already registered', message)


class UserLanguageMiddlewareTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='middleware',
            password='StrongPass!234',
        )
        cls.user.profile.language = 'en'
        cls.user.profile.save(update_fields=['language'])

    def _capture_language(self, user):
        request = RequestFactory().get('/api/profile/')
        request.user = user
        captured = {}

        def get_response(req):
            captured['language'] = translation.get_language()
            return HttpResponse('ok')

        UserLanguageMiddleware(get_response)(request)
        return captured['language']

    def test_activates_profile_language_for_authenticated_user(self):
        self.assertEqual(self._capture_language(self.user), 'en')

    def test_anonymous_user_keeps_request_language(self):
        language = self._capture_language(AnonymousUser())
        self.assertNotEqual(language, 'en')


# ---------------------------------------------------------------------------
# Подтверждение email и сброс пароля
# ---------------------------------------------------------------------------

TOKEN_RE = re.compile(r'#token=([A-Za-z0-9_\-]+)')


def token_from_email(message):
    """Достаёт сырой токен из ссылки в письме."""
    match = TOKEN_RE.search(message.body)
    if not match:
        raise AssertionError('В письме нет ссылки с токеном')
    return match.group(1)


class RegistrationModeTests(APITestCase):
    payload = {
        'username': 'newuser',
        'password': 'StrongPass!234',
        'password2': 'StrongPass!234',
        'email': 'new@example.com',
        'first_name': 'New',
        'last_name': 'User',
    }

    def setUp(self):
        mail.outbox.clear()

    @override_settings(REGISTRATION_ENABLED=False)
    def test_registration_disabled_returns_403(self):
        response = self.client.post(
            '/api/register/', self.payload, format='json'
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'registration_closed')
        self.assertFalse(User.objects.filter(username='newuser').exists())

    @override_settings(EMAIL_VERIFICATION_REQUIRED=True)
    def test_registration_requires_email_when_verification_on(self):
        payload = dict(self.payload)
        payload.pop('email')

        response = self.client.post('/api/register/', payload, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('email', response.data)
        self.assertFalse(User.objects.filter(username='newuser').exists())

    @override_settings(EMAIL_VERIFICATION_REQUIRED=True)
    def test_registration_creates_inactive_user_and_sends_link(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                '/api/register/', self.payload, format='json'
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['detail'], 'check_email')
        self.assertNotIn('access', response.data)

        user = User.objects.get(username='newuser')
        self.assertFalse(user.is_active)
        self.assertIsNone(user.profile.email_verified_at)
        self.assertTrue(
            UserActionToken.objects.filter(
                user=user,
                purpose=UserActionToken.PURPOSE_EMAIL_VERIFICATION,
            ).exists()
        )

        # Письмо одно — подтверждение. Welcome ждёт подтверждения адреса.
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('verify-email#token=', mail.outbox[0].body)
        self.assertNotIn('Добро пожаловать', mail.outbox[0].subject)

    @override_settings(EMAIL_VERIFICATION_REQUIRED=False)
    def test_registration_without_verification_activates_user(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                '/api/register/', self.payload, format='json'
            )

        self.assertEqual(response.status_code, 201)

        user = User.objects.get(username='newuser')
        self.assertTrue(user.is_active)
        self.assertIsNotNone(user.profile.email_verified_at)

        subjects = [message.subject for message in mail.outbox]
        self.assertTrue(
            any('Добро пожаловать' in subject for subject in subjects),
            subjects,
        )



@override_settings(EMAIL_VERIFICATION_REQUIRED=True)
class VerifyEmailEndpointTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
            is_active=False,
        )
        mail.outbox.clear()
        self.raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )

    def test_valid_token_activates_account(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                '/api/verify-email/', {'token': self.raw}, format='json'
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'verified')

        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertTrue(is_email_verified(self.user))

        token = UserActionToken.objects.get(user=self.user)
        self.assertIsNotNone(token.used_at)

        # После подтверждения уходит welcome — раньше он не отправлялся.
        self.assertTrue(mail.outbox, 'welcome-письмо не отправлено')

    def test_repeat_is_idempotent(self):
        self.client.post(
            '/api/verify-email/', {'token': self.raw}, format='json'
        )
        response = self.client.post(
            '/api/verify-email/', {'token': self.raw}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'already_verified')

    def test_unknown_token_rejected(self):
        response = self.client.post(
            '/api/verify-email/', {'token': 'nope'}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'invalid_token')

    def test_expired_token_returns_410(self):
        UserActionToken.objects.update(
            expires_at=timezone.now() - timedelta(hours=1)
        )

        response = self.client.post(
            '/api/verify-email/', {'token': self.raw}, format='json'
        )

        self.assertEqual(response.status_code, 410)
        self.assertEqual(response.data['code'], 'expired_token')

    def test_token_of_another_purpose_rejected(self):
        raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_PASSWORD_RESET
        )

        response = self.client.post(
            '/api/verify-email/', {'token': raw}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'invalid_token')

    def test_token_is_bound_to_email(self):
        self.user.email = 'other@example.com'
        self.user.save(update_fields=['email'])

        response = self.client.post(
            '/api/verify-email/', {'token': self.raw}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'invalid_token')
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_login_blocked_before_verification(self):
        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'StrongPass!234'},
            format='json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'email_not_verified')
        self.assertNotIn('access', response.data)

    def test_wrong_password_stays_generic(self):
        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'wrong-password'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertNotIn('code', response.data)

    def test_login_allowed_after_verification(self):
        self.client.post(
            '/api/verify-email/', {'token': self.raw}, format='json'
        )

        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'StrongPass!234'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn('access', response.data)



@override_settings(EMAIL_VERIFICATION_REQUIRED=True)
class ResendVerificationTests(APITestCase):
    def setUp(self):
        cache.clear()
        mail.outbox.clear()
        self.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
            is_active=False,
        )

    def test_resend_creates_new_token_and_sends_letter(self):
        old_raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )

        response = self.client.post(
            '/api/resend-verification/', {'identifier': 'alice'}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'sent_if_applicable')
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('verify-email#token=', mail.outbox[0].body)

        old_token = UserActionToken.objects.get(
            token_hash=tokens.hash_token(old_raw)
        )
        self.assertIsNotNone(old_token.used_at)
        self.assertEqual(
            UserActionToken.objects.filter(
                user=self.user, used_at__isnull=True
            ).count(),
            1,
        )

    def test_resend_by_email(self):
        response = self.client.post(
            '/api/resend-verification/',
            {'identifier': 'alice@example.com'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)

    def test_resend_for_unknown_is_generic(self):
        response = self.client.post(
            '/api/resend-verification/',
            {'identifier': 'nobody@example.com'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'sent_if_applicable')
        self.assertEqual(mail.outbox, [])

    def test_resend_for_verified_sends_nothing(self):
        UserProfile.objects.filter(user=self.user).update(
            email_verified_at=timezone.now()
        )

        response = self.client.post(
            '/api/resend-verification/', {'identifier': 'alice'}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(mail.outbox, [])

    def test_resend_requires_identifier(self):
        response = self.client.post(
            '/api/resend-verification/', {}, format='json'
        )

        self.assertEqual(response.status_code, 400)

    def test_resend_is_rate_limited_per_target(self):
        for _ in range(3):
            self.client.post(
                '/api/resend-verification/',
                {'identifier': 'nobody@example.com'},
                format='json',
            )

        response = self.client.post(
            '/api/resend-verification/',
            {'identifier': 'nobody@example.com'},
            format='json',
        )

        self.assertEqual(response.status_code, 429)



class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        mail.outbox.clear()
        self.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
        )
        # Как у аккаунта, который ещё не подтверждал адрес.
        UserProfile.objects.filter(user=self.user).update(
            email_verified_at=None
        )

    def request_reset(self, identifier='alice'):
        response = self.client.post(
            '/api/password-reset/', {'identifier': identifier}, format='json'
        )
        self.assertEqual(response.status_code, 200)
        return response

    def confirm(self, token, password='NewStrongPass!34', password2=None):
        return self.client.post(
            '/api/password-reset/confirm/',
            {
                'token': token,
                'password': password,
                'password2': password if password2 is None else password2,
            },
            format='json',
        )

    def test_request_sends_letter_with_link(self):
        self.request_reset()

        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('reset-password#token=', mail.outbox[0].body)
        raw = token_from_email(mail.outbox[0])
        self.assertTrue(
            UserActionToken.objects.filter(
                token_hash=tokens.hash_token(raw),
                purpose=UserActionToken.PURPOSE_PASSWORD_RESET,
            ).exists()
        )

    def test_request_for_unknown_is_generic(self):
        response = self.request_reset('nobody@example.com')

        self.assertEqual(response.data['detail'], 'sent_if_applicable')
        self.assertEqual(mail.outbox, [])

    def test_confirm_changes_password_and_drops_sessions(self):
        self.request_reset()
        raw = token_from_email(mail.outbox[0])

        RefreshToken.for_user(self.user)
        self.assertTrue(
            OutstandingToken.objects.filter(user=self.user).exists()
        )

        response = self.confirm(raw)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'password_reset')

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('NewStrongPass!34'))
        self.assertFalse(
            OutstandingToken.objects.filter(user=self.user).exists()
        )
        self.assertTrue(is_email_verified(self.user))

    def test_confirm_twice_rejected(self):
        self.request_reset()
        raw = token_from_email(mail.outbox[0])

        self.confirm(raw)
        response = self.confirm(raw, password='AnotherPass!456')

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'invalid_token')

    def test_expired_token_returns_410(self):
        self.request_reset()
        raw = token_from_email(mail.outbox[0])
        UserActionToken.objects.update(
            expires_at=timezone.now() - timedelta(hours=1)
        )

        response = self.confirm(raw)

        self.assertEqual(response.status_code, 410)
        self.assertEqual(response.data['code'], 'expired_token')

    def test_weak_password_rejected(self):
        self.request_reset()
        raw = token_from_email(mail.outbox[0])

        response = self.confirm(raw, password='short', password2='short')

        self.assertEqual(response.status_code, 400)
        self.assertIn('password', response.data)

    def test_password_mismatch_rejected(self):
        self.request_reset()
        raw = token_from_email(mail.outbox[0])

        response = self.confirm(raw, password2='DifferentPass!99')

        self.assertEqual(response.status_code, 400)
        self.assertIn('password2', response.data)

    def test_inactive_user_becomes_active_after_reset(self):
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])
        self.request_reset()
        raw = token_from_email(mail.outbox[0])

        response = self.confirm(raw)

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)



class AuthConfigEndpointTests(APITestCase):
    def test_default_flags_keep_previous_behaviour(self):
        response = self.client.get('/api/auth-config/')

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['registration_enabled'])
        self.assertFalse(response.data['email_verification_required'])

    @override_settings(
        REGISTRATION_ENABLED=False, EMAIL_VERIFICATION_REQUIRED=True
    )
    def test_flags_follow_settings(self):
        response = self.client.get('/api/auth-config/')

        self.assertFalse(response.data['registration_enabled'])
        self.assertTrue(response.data['email_verification_required'])


class UserActionTokenServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='alice', password='StrongPass!234',
            email='alice@example.com',
        )

    def test_new_token_invalidates_previous(self):
        first = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )
        second = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )

        self.assertNotEqual(first, second)
        self.assertIsNotNone(
            UserActionToken.objects.get(
                token_hash=tokens.hash_token(first)
            ).used_at
        )
        self.assertIsNone(
            UserActionToken.objects.get(
                token_hash=tokens.hash_token(second)
            ).used_at
        )

    def test_expired_token_raises(self):
        raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_PASSWORD_RESET, hours=-1
        )

        with self.assertRaises(tokens.TokenError) as ctx:
            tokens.resolve(raw, UserActionToken.PURPOSE_PASSWORD_RESET)

        self.assertEqual(ctx.exception.code, 'expired_token')

    def test_link_keeps_token_in_hash(self):
        _raw, link = tokens.issue_link(
            self.user, UserActionToken.PURPOSE_PASSWORD_RESET
        )

        self.assertIn('/reset-password#token=', link)

    def test_token_is_bound_to_email(self):
        raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )
        token = tokens.resolve(
            raw, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )

        self.assertTrue(tokens.matches_current_email(token))
        self.user.email = 'other@example.com'
        self.user.save(update_fields=['email'])
        self.assertFalse(tokens.matches_current_email(token))

    def test_purge_removes_stale_tokens(self):
        tokens.issue(self.user, UserActionToken.PURPOSE_PASSWORD_RESET)
        UserActionToken.objects.update(
            expires_at=timezone.now() - timedelta(days=30)
        )

        deleted = tokens.purge(days=7)

        self.assertGreaterEqual(deleted, 1)
        self.assertFalse(UserActionToken.objects.exists())


class UserCommandTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='alice', password='StrongPass!234',
            email='alice@example.com', is_active=False,
        )
        UserProfile.objects.filter(user=self.user).update(
            email_verified_at=None
        )

    def test_verify_user_command(self):
        out = StringIO()

        call_command('verify_user', 'alice', no_email=True, stdout=out)

        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertTrue(is_email_verified(self.user))
        self.assertIn('Подтверждён', out.getvalue())

    def test_verify_user_unknown_raises(self):
        from django.core.management.base import CommandError

        with self.assertRaises(CommandError):
            call_command('verify_user', 'nobody', stdout=StringIO())

    def test_resend_verification_prints_link(self):
        out = StringIO()

        call_command('resend_verification', 'alice', stdout=out)

        self.assertIn('/verify-email#token=', out.getvalue())
        self.assertTrue(
            UserActionToken.objects.filter(
                user=self.user,
                purpose=UserActionToken.PURPOSE_EMAIL_VERIFICATION,
            ).exists()
        )

    def test_send_password_reset_prints_link(self):
        out = StringIO()

        call_command('send_password_reset', 'alice@example.com', stdout=out)

        self.assertIn('/reset-password#token=', out.getvalue())

    def test_purge_user_tokens_command(self):
        tokens.issue(self.user, UserActionToken.PURPOSE_PASSWORD_RESET)
        UserActionToken.objects.update(
            expires_at=timezone.now() - timedelta(days=30)
        )

        call_command('purge_user_tokens', stdout=StringIO())

        self.assertFalse(UserActionToken.objects.exists())

    def test_auth_status_command(self):
        out = StringIO()

        call_command('auth_status', stdout=out)

        text = out.getvalue()
        self.assertIn('REGISTRATION_ENABLED', text)
        self.assertIn('EMAIL_VERIFICATION_REQUIRED', text)
        self.assertIn('Неподтверждённых аккаунтов', text)



@override_settings(EMAIL_VERIFICATION_REQUIRED=True)
class EmailChangeTests(APITestCase):
    """Смена адреса в профиле отзывает подтверждение и шлёт новую ссылку."""

    def setUp(self):
        mail.outbox.clear()
        self.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='old@example.com',
        )
        # Аккаунт с уже подтверждённым адресом — как у обычного пользователя.
        mark_email_verified(self.user)
        self.client.force_authenticate(self.user)

    def change_email(self, email):
        return self.client.put('/api/profile/', {'email': email}, format='json')

    def test_email_change_resets_verification_and_sends_link(self):
        response = self.change_email('new@example.com')

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['email_verified'])
        self.assertTrue(response.data['email_changed'])
        self.assertTrue(response.data['email_verification_sent'])

        self.user.refresh_from_db()
        self.assertEqual(self.user.email, 'new@example.com')
        self.assertIsNone(self.user.profile.email_verified_at)

        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['new@example.com'])
        self.assertIn('verify-email#token=', mail.outbox[0].body)

        token = UserActionToken.objects.get(
            user=self.user,
            purpose=UserActionToken.PURPOSE_EMAIL_VERIFICATION,
        )
        self.assertEqual(token.email, 'new@example.com')

    def test_other_fields_keep_verification(self):
        response = self.client.put(
            '/api/profile/', {'first_name': 'Alice'}, format='json'
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['email_verified'])
        self.assertFalse(response.data['email_changed'])
        self.assertFalse(response.data['email_verification_sent'])

        self.user.refresh_from_db()
        self.assertIsNotNone(self.user.profile.email_verified_at)
        self.assertEqual(mail.outbox, [])

    def test_profile_reports_verification_status(self):
        response = self.client.get('/api/profile/')
        self.assertTrue(response.data['email_verified'])

        UserProfile.objects.filter(user=self.user).update(
            email_verified_at=None
        )
        response = self.client.get('/api/profile/')
        self.assertFalse(response.data['email_verified'])

    @override_settings(EMAIL_VERIFICATION_REQUIRED=False)
    def test_email_change_without_verification_keeps_flag(self):
        response = self.change_email('new@example.com')

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['email_verified'])
        self.assertTrue(response.data['email_changed'])
        self.assertFalse(response.data['email_verification_sent'])

        self.user.refresh_from_db()
        self.assertIsNotNone(self.user.profile.email_verified_at)
        self.assertEqual(mail.outbox, [])

    def test_new_address_can_be_confirmed_with_the_link(self):
        self.change_email('new@example.com')

        with self.captureOnCommitCallbacks(execute=True):
            raw = token_from_email(mail.outbox[0])
            response = self.client.post(
                '/api/verify-email/', {'token': raw}, format='json'
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['detail'], 'verified')
        self.user.refresh_from_db()
        self.assertTrue(is_email_verified(self.user))

    def test_old_link_stops_working_after_change(self):
        old_raw = tokens.issue(
            self.user, UserActionToken.PURPOSE_EMAIL_VERIFICATION
        )

        self.change_email('new@example.com')

        response = self.client.post(
            '/api/verify-email/', {'token': old_raw}, format='json'
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['code'], 'invalid_token')
        self.user.refresh_from_db()
        self.assertIsNone(self.user.profile.email_verified_at)

    def test_login_after_change_requires_verification(self):
        self.change_email('new@example.com')
        self.client.force_authenticate(user=None)

        response = self.client.post(
            '/api/token/',
            {'username': 'alice', 'password': 'StrongPass!234'},
            format='json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'email_not_verified')

    def test_resend_goes_to_the_new_address(self):
        self.change_email('new@example.com')
        mail.outbox.clear()

        response = self.client.post(
            '/api/resend-verification/',
            {'identifier': 'new@example.com'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['new@example.com'])

