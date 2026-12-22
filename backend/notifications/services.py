# backend\notifications\services.py
import os
import platform
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth.models import User
from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from materials.models import FilmStock, ChemicalProduct
from photochem_backend.core.logger import get_logger

from .digest import build_digest_context
from .email_service import send_templated_email, site_url

logger = get_logger('notifications')


def _admin_recipients():
    """Email-адреса админов из settings.ADMIN_EMAIL (фолбэк)."""
    return list(getattr(settings, 'ADMIN_EMAIL', []) or [])


def _settings_url():
    return site_url('/profile#notifications')


def _user_tz(user):
    """Часовой пояс пользователя с фолбэком на settings.TIME_ZONE."""
    profile = getattr(user, 'profile', None)
    tz_name = getattr(profile, 'timezone', '') or settings.TIME_ZONE
    try:
        return ZoneInfo(tz_name)
    except Exception:
        logger.warning(f"Invalid timezone '{tz_name}' for {user.username}, fallback to {settings.TIME_ZONE}")
        return ZoneInfo(settings.TIME_ZONE)


def _user_local_now(user):
    """Текущее время в часовом поясе пользователя."""
    return timezone.now().astimezone(_user_tz(user))


def _get_settings(user):
    """Возвращает (profile, ns) с get_or_create для старых профилей."""
    from user.models import UserProfile
    from notifications.models import NotificationSettings

    profile, _ = UserProfile.objects.get_or_create(user=user)
    ns, _ = NotificationSettings.objects.get_or_create(user_profile=profile)
    return profile, ns



class EmailNotificationService:
    """Сервис уведомлений по email."""

    @staticmethod
    def notify_admins(subject, body, check_settings=False, setting_key=None):
        """Отправляет письмо админам с учётом их настроек уведомлений."""
        recipients = []
        admins = User.objects.filter(is_staff=True, is_active=True)

        for admin in admins:
            try:
                profile, ns = _get_settings(admin)

                if not ns.enable_all_notifications:
                    continue
                if check_settings and setting_key and not getattr(ns, setting_key, False):
                    continue

                if admin.email:
                    recipients.append(admin.email)
            except Exception as e:
                logger.warning(f"Cannot check settings for admin {admin.username}: {e}")
                continue

        if not recipients:
            recipients = _admin_recipients()

        return send_templated_email(
            subject,
            recipients,
            'notifications/emails/admin_message.html',
            'notifications/emails/admin_message.txt',
            {'title': subject, 'body': body},
        )

    @staticmethod
    def send_startup_notification():
        """Уведомление о запуске приложения (админское, TZ сервера)."""
        local_now = timezone.localtime()
        server_name = os.getenv('SERVER_NAME') or platform.node()
        body = (
            "Приложение запущено.\n\n"
            f"Время:  {local_now.strftime('%d.%m.%Y %H:%M:%S')} ({settings.TIME_ZONE})\n"
            f"Сервер: {server_name}\n\n"
            "Система готова к работе.\n"
            f"\n"
            f"Открыть приложение: {site_url('/')}"
        )
        return EmailNotificationService.notify_admins(
            subject=f"[Photochem] Приложение запущено ({server_name})",
            body=body,
            check_settings=True,
            setting_key='notify_startup',
        )

    @staticmethod
    def notify_new_user_registration(user):
        """Уведомление о регистрации нового пользователя (админское, TZ сервера)."""
        joined_local = timezone.localtime(user.date_joined)
        body = (
            "Зарегистрирован новый пользователь.\n\n"
            f"Логин: {user.username}\n"
            f"Email: {user.email or 'не указан'}\n"
            f"Имя:   {user.first_name or 'не указано'} {user.last_name or ''}\n"
            f"Дата:  {joined_local.strftime('%d.%m.%Y %H:%M')}\n"
            f"ID:    {user.id}\n"
            f"\n"
            f"Пользователи в админке: {site_url('/admin/auth/user/')}"
        )
        return EmailNotificationService.notify_admins(
            subject=f"[Photochem] Новый пользователь: {user.username}",
            body=body,
            check_settings=True,
            setting_key='notify_new_users',
        )

    @staticmethod
    def send_welcome_email(user):
        """Приветственное письмо новому пользователю (одноразовое).

        Не проверяет NotificationSettings — это онбординг, а не
        регулярное уведомление. Отправляется один раз при регистрации.
        """
        try:
            if not user.email:
                logger.debug(f"No email for welcome message: {user.username}")
                return False

            display_name = user.first_name or user.username
            return send_templated_email(
                _('[Photochem] Добро пожаловать!'),
                [user.email],
                'notifications/emails/welcome.html',
                'notifications/emails/welcome.txt',
                {'display_name': display_name},
            )
        except Exception as e:
            logger.error(f"Error in send_welcome_email for {user.username}: {e}")
            return False

    @staticmethod
    def send_email_verification(user, raw_token, expires_hours):
        """Письмо со ссылкой подтверждения адреса.

        Транзакционное: не зависит от ``NotificationSettings`` — иначе новый
        пользователь мог бы не получить единственное письмо, без которого
        не войдёт.
        """
        from user.tokens import build_link
        from user.models import UserActionToken

        try:
            if not user.email:
                logger.debug(
                    f"No email for verification: {user.username}"
                )
                return False

            return send_templated_email(
                _('[Photochem] Подтвердите email'),
                [user.email],
                'notifications/emails/email_verification.html',
                'notifications/emails/email_verification.txt',
                {
                    'display_name': user.first_name or user.username,
                    'verify_url': build_link(
                        raw_token, UserActionToken.PURPOSE_EMAIL_VERIFICATION
                    ),
                    'expires_hours': expires_hours,
                },
            )
        except Exception as e:
            logger.error(
                f"Error in send_email_verification for {user.username}: {e}"
            )
            return False

    @staticmethod
    def send_password_reset(user, raw_token, expires_hours):
        """Письмо со ссылкой сброса пароля (транзакционное)."""
        from user.tokens import build_link
        from user.models import UserActionToken

        try:
            if not user.email:
                logger.debug(f"No email for password reset: {user.username}")
                return False

            return send_templated_email(
                _('[Photochem] Сброс пароля'),
                [user.email],
                'notifications/emails/password_reset.html',
                'notifications/emails/password_reset.txt',
                {
                    'display_name': user.first_name or user.username,
                    'reset_url': build_link(
                        raw_token, UserActionToken.PURPOSE_PASSWORD_RESET
                    ),
                    'expires_hours': expires_hours,
                },
            )
        except Exception as e:
            logger.error(
                f"Error in send_password_reset for {user.username}: {e}"
            )
            return False

    @staticmethod
    def notify_film_spent(user, film_stock, amount_spent):
        """Уведомление о списании плёнки (пользовательское)."""
        try:
            profile, ns = _get_settings(user)

            if not (ns.enable_all_notifications and ns.notify_film_spent):
                logger.debug(f"Film spent notification disabled for {user.username}")
                return False
            if not user.email:
                logger.debug(f"No email for {user.username}")
                return False

            local_today = _user_local_now(user).date()
            expiry = film_stock.expiry_date.strftime('%d.%m.%Y') if film_stock.expiry_date else _('неизвестно')
            is_valid = (film_stock.expiry_date is None) or (film_stock.expiry_date > local_today)
            status = 'OK' if is_valid else _('ПРОСРОЧЕНА')
            total_remaining = FilmStock.objects.filter(user=user).aggregate(
                total=Sum('quantity')
            )['total'] or 0

            body_rows = [
                {
                    'label': _('Плёнка'),
                    'value': f'{film_stock.name} · ISO {film_stock.iso} · {_(film_stock.get_format_display())}',
                },
                {'label': _('Срок годности'), 'value': f'{expiry} [{status}]'},
                {'label': _('Списано'), 'value': amount_spent},
                {'label': _('Осталось'), 'value': film_stock.quantity},
                {'label': _('Всего плёнки'), 'value': total_remaining},
            ]
            return send_templated_email(
                _('[Photochem] Списание плёнки: %(name)s') % {'name': film_stock.name},
                [user.email],
                'notifications/emails/transactional.html',
                'notifications/emails/transactional.txt',
                {
                    'eyebrow': _('Списание плёнки'),
                    'title': _('Списана плёнка: %(name)s') % {'name': film_stock.name},
                    'intro': _('Одна катушка списана из запаса.'),
                    'rows': body_rows,
                    'cta_url': site_url('/films'),
                    'cta_label': _('Открыть фотоплёнки'),
                },
            )
        except Exception as e:
            logger.error(f"Error in notify_film_spent for {user.username}: {e}")
            return False

    @staticmethod
    def notify_chemical_spent(user, chemical_product, amount_spent, unit):
        """Уведомление о списании химиката (пользовательское)."""
        try:
            profile, ns = _get_settings(user)

            if not (ns.enable_all_notifications and ns.notify_chemical_spent):
                logger.debug(f"Chemical spent notification disabled for {user.username}")
                return False
            if not user.email:
                logger.debug(f"No email for {user.username}")
                return False

            remaining = (
                chemical_product.quantity
                if chemical_product.accounting_type == 'volume'
                else chemical_product.remaining_uses
            )
            body_rows = [
                {'label': _('Название'), 'value': chemical_product.name},
                {'label': _('Тип учёта'), 'value': _(chemical_product.get_accounting_type_display_short())},
                {'label': _('Списано'), 'value': f'{amount_spent} {unit}'},
                {'label': _('Осталось'), 'value': remaining},
            ]
            return send_templated_email(
                _('[Photochem] Списание химиката: %(name)s') % {'name': chemical_product.name},
                [user.email],
                'notifications/emails/transactional.html',
                'notifications/emails/transactional.txt',
                {
                    'eyebrow': _('Списание химиката'),
                    'title': _('Списан химикат: %(name)s') % {'name': chemical_product.name},
                    'intro': _('Использование записано в журнал.'),
                    'rows': body_rows,
                    'cta_url': site_url('/chemicals'),
                    'cta_label': _('Открыть химикаты'),
                },
            )
        except Exception as e:
            logger.error(f"Error in notify_chemical_spent for {user.username}: {e}")
            return False

    @staticmethod
    def send_digest(user):
        """Единый дайджест запаса: плёнки + химикаты."""
        try:
            profile, ns = _get_settings(user)

            if not (
                ns.enable_all_notifications
                and ns.digest_enabled
                and user.email
            ):
                logger.debug(f"Digest disabled for {user.username}")
                return False

            context = build_digest_context(user, profile, ns)
            if not context['films'] and not context['chemicals']:
                logger.debug(f"Digest skipped: no inventory for {user.username}")
                return False

            subject = _('[Photochem] Сводка запаса — %(date)s') % {
                'date': f"{context['local_now']:%d.%m.%Y}",
            }
            return send_templated_email(
                subject,
                [user.email],
                'notifications/emails/digest.html',
                'notifications/emails/digest.txt',
                context,
                headers={
                    'List-Unsubscribe': f'<{_settings_url()}>',
                },
            )
        except Exception as e:
            logger.error(f"Error in send_digest for {user.username}: {e}", exc_info=True)
            return False

    @staticmethod
    def send_test_email(user):
        """Тестовое письмо с проверкой HTML/text доставки."""
        if not user.email:
            return False

        return send_templated_email(
            _('[Photochem] Тестовое уведомление'),
            [user.email],
            'notifications/emails/transactional.html',
            'notifications/emails/transactional.txt',
            {
                'eyebrow': _('Проверка email'),
                'title': _('Email-уведомления работают'),
                'intro': _(
                    'Это тестовое письмо из Photochem. Если вы его видите, '
                    'значит доставка писем настроена.'
                ),
                'rows': [
                    {'label': _('Получатель'), 'value': user.email},
                    {'label': _('Сайт'), 'value': site_url('/')},
                ],
                'cta_url': site_url('/profile#notifications'),
                'cta_label': _('Настроить уведомления'),
            },
            fail_silently=False,
        )
