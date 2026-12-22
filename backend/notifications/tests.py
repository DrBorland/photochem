# backend\notifications\tests.py
# Тесты приложения notifications.
from datetime import date, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.contrib.auth.models import User
from django.core import mail
from django.test import override_settings
from django.utils import timezone, translation
from django.utils.translation import gettext
from rest_framework.test import APITestCase

from materials.models import ChemicalProduct, ChemicalType, FilmStock
from .services import EmailNotificationService
from .tasks import (
    check_digests,
    notify_chemical_spent_task,
    notify_film_spent_task,
    send_digest_task,
    send_welcome_email_task,
)


class NotificationSettingsApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='alice',
            password='StrongPass!234',
            email='alice@example.com',
        )

    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_get_creates_defaults_and_update_persists(self):
        response = self.client.get('/api/notification-settings/')

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['enable_all_notifications'])
        self.assertFalse(response.data['digest_enabled'])
        self.assertEqual(response.data['digest_frequency'], 'weekly')
        self.assertTrue(response.data['digest_include_attention'])

        update = self.client.put(
            '/api/notification-settings/',
            {
                'enable_all_notifications': True,
                'notify_film_spent': True,
                'digest_enabled': True,
                'digest_frequency': 'daily',
                'digest_time': '09:30',
                'digest_weekday': 3,
            },
            format='json',
        )

        self.assertEqual(update.status_code, 200)
        self.assertTrue(update.data['enable_all_notifications'])
        self.assertTrue(update.data['notify_film_spent'])
        self.assertTrue(update.data['digest_enabled'])
        self.assertEqual(update.data['digest_frequency'], 'daily')
        self.assertEqual(update.data['digest_weekday'], 3)

        self.user.profile.refresh_from_db()
        ns = self.user.profile.notification_settings
        self.assertTrue(ns.enable_all_notifications)
        self.assertTrue(ns.notify_film_spent)
        self.assertTrue(ns.digest_enabled)
        self.assertEqual(ns.digest_frequency, 'daily')
        self.assertEqual(ns.digest_time.strftime('%H:%M'), '09:30')
        self.assertEqual(ns.digest_weekday, 3)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_test_email_is_sent_to_profile_email(self):
        response = self.client.post('/api/notification-settings/test-email/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['alice@example.com'])
        self.assertIn('Email-уведомления работают', mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].alternatives[0][1], 'text/html')

    def test_test_email_requires_email_in_profile(self):
        user_without_email = User.objects.create_user(
            username='no-email',
            password='StrongPass!234',
        )
        self.client.force_authenticate(user_without_email)

        response = self.client.post('/api/notification-settings/test-email/')

        self.assertEqual(response.status_code, 400)
        self.assertIn('email', response.data['error'].lower())

class DigestEmailTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='digest-user',
            password='StrongPass!234',
            email='digest@example.com',
        )
        cls.user.profile.timezone = 'Europe/Moscow'
        cls.user.profile.save(update_fields=['timezone'])
        cls.ns = cls.user.profile.notification_settings

    def setUp(self):
        self.ns.refresh_from_db()
        self.ns.enable_all_notifications = True
        self.ns.digest_enabled = True
        self.ns.digest_include_attention = True
        self.ns.save()

    def make_film(self, **overrides):
        data = {
            'user': self.user,
            'name': 'HP5',
            'iso': 400,
            'format': '135',
            'film_type': 'negative',
            'color_type': 'bw',
            'quantity': 2,
            'price_per_roll': '500',
        }
        data.update(overrides)
        return FilmStock.objects.create(**data)

    def make_chemical(self, **overrides):
        chemical_type = ChemicalType.objects.create(name='Проявитель')
        data = {
            'user': self.user,
            'name': 'D-76',
            'brand': 'Kodak',
            'chemical_type': chemical_type,
            'accounting_type': 'volume',
            'state': 'liquid',
            'initial_quantity': '1000',
            'quantity': '1000',
            'unit': 'ml',
        }
        data.update(overrides)
        return ChemicalProduct.objects.create(**data)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_sends_html_and_text(self):
        self.make_film(expiry_date=date.today() + timedelta(days=10))

        sent = EmailNotificationService.send_digest(self.user)

        self.assertTrue(sent)
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, ['digest@example.com'])
        self.assertIn('Сводка запаса', message.subject)
        self.assertIn('HP5', message.body)
        self.assertIn('Сводка запаса', message.alternatives[0][0])
        self.assertIn('logo_w.png', message.alternatives[0][0])
        # CSS-фильтры в письмах не работают в большинстве клиентов — используется белая версия логотипа
        self.assertNotIn('filter:brightness', message.alternatives[0][0])
        self.assertEqual(message.alternatives[0][1], 'text/html')
        self.assertIn('List-Unsubscribe', message.extra_headers)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_groups_films_by_format(self):
        """Плёнки разных форматов идут отдельными блоками, не вперемешку."""
        self.make_film(name='TriX', format='135', iso=400)
        self.make_film(name='Portra', format='120', iso=160, color_type='color')
        self.make_film(name='Delta', format='135', iso=100)
        self.make_film(name='Provia', format='sheet', iso=100)

        sent = EmailNotificationService.send_digest(self.user)

        self.assertTrue(sent)
        html = mail.outbox[0].alternatives[0][0]
        text = mail.outbox[0].body

        # Заголовки групп используют полные лейблы FORMAT_CHOICES
        # (в HTML лейбл обёрнут в <span>, поэтому проверяем "Формат 120<")
        self.assertEqual(html.count('Формат 135 (35 мм)'), 1)
        self.assertEqual(html.count('Формат 120<'), 1)
        self.assertEqual(html.count('Формат Листовая'), 1)

        # Обе 135-плёнки внутри одной группы, а не разнесены
        group_135_start = html.index('Формат 135 (35 мм)')
        group_135_end = html.index('Формат 120<')
        group_135 = html[group_135_start:group_135_end]
        self.assertIn('TriX', group_135)
        self.assertIn('Delta', group_135)
        self.assertNotIn('Portra', group_135)

        # Заголовок группы содержит счётчики
        self.assertIn('2 позиций', group_135)

        # Текстовая версия тоже группирует
        self.assertIn('[Формат 135 (35 мм) — 2 позиций', text)
        self.assertIn('[Формат 120 — 1 позиций', text)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_is_skipped_when_disabled(self):
        self.make_film()
        self.ns.digest_enabled = False
        self.ns.save()

        sent = EmailNotificationService.send_digest(self.user)

        self.assertFalse(sent)
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_is_skipped_for_empty_inventory(self):
        sent = EmailNotificationService.send_digest(self.user)

        self.assertFalse(sent)
        self.assertEqual(len(mail.outbox), 0)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_film_spent_transactional_email(self):
        self.ns.notify_film_spent = True
        self.ns.save()
        film = self.make_film()

        sent = EmailNotificationService.notify_film_spent(
            self.user, film, amount_spent=1
        )

        self.assertTrue(sent)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('Списание плёнки', mail.outbox[0].subject)
        self.assertIn('HP5', mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].alternatives[0][1], 'text/html')


    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_includes_chemicals(self):
        self.make_chemical()

        sent = EmailNotificationService.send_digest(self.user)

        self.assertTrue(sent)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('D-76', mail.outbox[0].body)
        self.assertIn('Kodak', mail.outbox[0].body)
        self.assertIn('Химикаты', mail.outbox[0].alternatives[0][0])

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_check_digests_skips_wrong_weekday(self):
        self.make_film()
        local_now = timezone.now().astimezone(ZoneInfo('Europe/Moscow'))
        self.ns.digest_frequency = 'weekly'
        self.ns.digest_time = local_now.time()
        self.ns.digest_weekday = (local_now.weekday() + 1) % 7
        self.ns.save()

        check_digests()

        self.assertEqual(len(mail.outbox), 0)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_check_digests_respects_daily_schedule_and_avoids_duplicates(self):
        self.make_film()
        self.ns.digest_frequency = 'daily'
        self.ns.digest_time = timezone.now().astimezone(
            ZoneInfo('Europe/Moscow')
        ).time()
        self.ns.save()

        check_digests()
        self.assertEqual(len(mail.outbox), 1)

        self.ns.refresh_from_db()
        self.assertIsNotNone(self.ns.digest_last_sent_at)

        check_digests()
        self.assertEqual(len(mail.outbox), 1)

class EmailLanguageTests(APITestCase):
    """Письма уходят на языке профиля пользователя (через user_language)."""

    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username='lang-user',
            password='StrongPass!234',
            email='lang@example.com',
        )
        cls.user.profile.language = 'en'
        cls.user.profile.save(update_fields=['language'])

        ns = cls.user.profile.notification_settings
        ns.enable_all_notifications = True
        ns.notify_film_spent = True
        ns.notify_chemical_spent = True
        ns.digest_enabled = True
        ns.digest_frequency = 'daily'
        ns.save()

        cls.chemical_type = ChemicalType.objects.create(
            name='Проявитель', name_en='Developer'
        )

    def setUp(self):
        mail.outbox = []
        with translation.override('en'):
            if gettext('Пароли не совпадают.') == 'Пароли не совпадают.':
                self.skipTest('Compiled translations (.mo) are not available')

    def make_film(self):
        return FilmStock.objects.create(
            user=self.user,
            name='HP5',
            iso=400,
            format='135',
            film_type='negative',
            color_type='bw',
            quantity=2,
        )

    def make_chemical(self):
        return ChemicalProduct.objects.create(
            user=self.user,
            name='D-76',
            chemical_type=self.chemical_type,
            accounting_type='volume',
            state='liquid',
            initial_quantity=Decimal('1000'),
            quantity=Decimal('1000'),
            unit='ml',
        )

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_welcome_email_uses_profile_language(self):
        send_welcome_email_task(self.user.id)

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.subject, '[Photochem] Welcome!')
        self.assertIn('What you can do here:', message.body)
        self.assertIn('Open Photochem', message.body)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_film_spent_email_is_translated(self):
        film = self.make_film()

        notify_film_spent_task(self.user.id, film.id, 1)

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(
            message.subject, '[Photochem] Film written off: HP5'
        )
        self.assertIn('Written off', message.body)
        self.assertIn('Remaining', message.body)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_chemical_spent_email_is_translated(self):
        chemical = self.make_chemical()

        notify_chemical_spent_task(self.user.id, chemical.id, 100, 'ml')

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(
            message.subject, '[Photochem] Chemical written off: D-76'
        )
        self.assertIn('Chemical written off: D-76', message.body)
        self.assertIn('Written off', message.body)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_digest_email_is_translated(self):
        self.make_film()

        send_digest_task(self.user.id)

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertTrue(
            message.subject.startswith('[Photochem] Inventory summary')
        )
        self.assertIn('Photochem inventory summary', message.body)
        self.assertIn('No chemicals yet.', message.body)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend'
    )
    def test_russian_profile_keeps_russian_email(self):
        self.user.profile.language = 'ru'
        self.user.profile.save(update_fields=['language'])

        send_welcome_email_task(self.user.id)

        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.subject, '[Photochem] Добро пожаловать!')
        self.assertIn('Что здесь можно делать:', message.body)

