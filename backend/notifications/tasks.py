# backend\notifications\tasks.py
from celery import shared_task
from django.conf import settings
from django.contrib.auth.models import User
from django.utils import timezone
from zoneinfo import ZoneInfo

from .services import EmailNotificationService
from materials.models import FilmStock, ChemicalProduct
from photochem_backend.core.i18n_utils import user_language
from photochem_backend.core.logger import get_logger

logger = get_logger('notifications')


def _get_user_context(user):
    """Возвращает (profile, ns, user_tz) с get_or_create для старых профилей.

    None, если настройки выключены (enable_all_notifications=False).
    """
    from user.models import UserProfile
    from notifications.models import NotificationSettings

    profile, _ = UserProfile.objects.get_or_create(user=user)
    ns, _ = NotificationSettings.objects.get_or_create(user_profile=profile)

    if not ns.enable_all_notifications:
        return None

    tz_name = getattr(profile, 'timezone', '') or settings.TIME_ZONE
    try:
        user_tz = ZoneInfo(tz_name)
    except Exception:
        user_tz = ZoneInfo(settings.TIME_ZONE)

    return profile, ns, user_tz


def _digest_target(local_now, target_time):
    """Локальное время сегодняшнего запуска дайджеста."""
    return local_now.replace(
        hour=target_time.hour,
        minute=target_time.minute,
        second=0,
        microsecond=0,
    )


@shared_task
def notify_new_user_task(user_id):
    try:
        logger.info(f"notify_new_user_task user_id={user_id}")
        user = User.objects.get(id=user_id)
        result = EmailNotificationService.notify_new_user_registration(user)
        logger.info(f"New user {user.username} notification sent={result}")
        return result
    except User.DoesNotExist:
        logger.warning(f"User {user_id} not found for notification")
    except Exception as e:
        logger.error(f"Error in notify_new_user_task: {e}")


@shared_task
def send_welcome_email_task(user_id):
    """Отправляет приветственное письмо новому пользователю."""
    try:
        logger.info(f"send_welcome_email_task user_id={user_id}")
        user = User.objects.get(id=user_id)
        # Воркер не проходит через middleware — язык активируем явно.
        with user_language(user):
            result = EmailNotificationService.send_welcome_email(user)
        logger.info(f"Welcome email sent: user={user.username}, sent={result}")
        return result
    except User.DoesNotExist:
        logger.warning(f"User {user_id} not found for welcome email")
    except Exception as e:
        logger.error(f"Error in send_welcome_email_task: {e}")


AUTH_EMAIL_TASKS = {
    'email_verification': None,  # заполняется ниже, после определения задач
    'password_reset': None,
}


def _deliver_auth_email(user_id, raw_token, purpose):
    """Общая часть задач подтверждения email и сброса пароля."""
    from user.tokens import ttl_hours

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        logger.warning(f"User {user_id} not found for auth email ({purpose})")
        return False

    try:
        with user_language(user):
            if purpose == 'email_verification':
                result = EmailNotificationService.send_email_verification(
                    user, raw_token, ttl_hours(purpose)
                )
            else:
                result = EmailNotificationService.send_password_reset(
                    user, raw_token, ttl_hours(purpose)
                )
        logger.info(
            f"Auth email sent: purpose={purpose}, user={user.username}, "
            f"sent={result}"
        )
        return bool(result)
    except Exception as e:
        logger.error(f"Error sending auth email ({purpose}): {e}")
        return False


@shared_task
def send_email_verification_task(user_id, raw_token):
    """Письмо со ссылкой подтверждения email."""
    return _deliver_auth_email(user_id, raw_token, 'email_verification')


@shared_task
def send_password_reset_task(user_id, raw_token):
    """Письмо со ссылкой сброса пароля."""
    return _deliver_auth_email(user_id, raw_token, 'password_reset')


AUTH_EMAIL_TASKS['email_verification'] = send_email_verification_task
AUTH_EMAIL_TASKS['password_reset'] = send_password_reset_task


def queue_auth_email(user, raw_token, purpose):
    """Ставит письмо в очередь Celery, а если брокер недоступен — шлёт сразу.

    На self-hosted инстансе воркер может быть не запущен; письмо о
    подтверждении адреса — единственное, без которого пользователь не войдёт,
    поэтому терять его из-за недоступного брокера нельзя.
    """
    task = AUTH_EMAIL_TASKS.get(purpose)
    if task is None:
        logger.warning(f"Unknown auth email purpose: {purpose}")
        return False
    try:
        task.delay(user.id, raw_token)
        return True
    except Exception as e:
        logger.warning(
            f"Celery unavailable ({e}); sending {purpose} email synchronously"
        )
        return _deliver_auth_email(user.id, raw_token, purpose)


@shared_task
def notify_film_spent_task(user_id, film_stock_id, amount_spent):
    try:
        user = User.objects.get(id=user_id)
        film_stock = FilmStock.objects.get(id=film_stock_id)
        with user_language(user):
            EmailNotificationService.notify_film_spent(user, film_stock, amount_spent)
        logger.info(f"Film spent notification sent user={user.username} film_id={film_stock_id}")
    except Exception as e:
        logger.error(f"Error in notify_film_spent: {e}")


@shared_task
def notify_chemical_spent_task(user_id, chemical_product_id, amount_spent, unit):
    try:
        user = User.objects.get(id=user_id)
        chemical_product = ChemicalProduct.objects.get(id=chemical_product_id)
        with user_language(user):
            EmailNotificationService.notify_chemical_spent(user, chemical_product, amount_spent, unit)
        logger.info(f"Chemical spent notification sent user={user.username} chem_id={chemical_product_id}")
    except Exception as e:
        logger.error(f"Error in notify_chemical_spent: {e}")


@shared_task
def send_digest_task(user_id):
    """Отправляет inventory-дайджест одному пользователю."""
    try:
        user = User.objects.get(id=user_id)
        with user_language(user):
            result = EmailNotificationService.send_digest(user)
        if result:
            profile = user.profile
            ns = profile.notification_settings
            ns.digest_last_sent_at = timezone.now()
            ns.save(update_fields=['digest_last_sent_at'])
        logger.info(f"send_digest_task: user={user.username}, sent={result}")
        return result
    except User.DoesNotExist:
        logger.warning(f"User {user_id} not found for digest")


@shared_task
def check_digests():
    """Periodic: отправляет дайджест в локальное время пользователя."""
    now_utc = timezone.now()
    checked = 0
    queued = 0

    for user in User.objects.filter(is_active=True):
        try:
            ctx = _get_user_context(user)
            if ctx is None:
                continue
            profile, ns, user_tz = ctx

            if not ns.digest_enabled or not user.email:
                continue

            local_now = now_utc.astimezone(user_tz)
            if (
                ns.digest_frequency == 'weekly'
                and local_now.weekday() != ns.digest_weekday
            ):
                continue

            # Send on the first scheduler run at/after the configured local
            # time, not only inside a ±15-minute window. This makes the digest
            # resilient to Celery beat being started late or drifting.
            target_at = _digest_target(local_now, ns.digest_time)
            if local_now < target_at:
                continue

            last = ns.digest_last_sent_at
            if last:
                last_local = last.astimezone(user_tz)
                if (
                    ns.digest_frequency == 'daily'
                    and last_local.date() == local_now.date()
                ):
                    continue
                if (
                    ns.digest_frequency == 'weekly'
                    and last_local.isocalendar()[:2]
                    == local_now.isocalendar()[:2]
                ):
                    continue

            checked += 1
            send_digest_task.delay(user.id)
            queued += 1
            logger.info(
                f"check_digests: queued for {user.username}, "
                f"local={local_now.strftime('%H:%M')}, "
                f"target={target_at.strftime('%H:%M')}, "
                f"tz={profile.timezone or settings.TIME_ZONE}"
            )
        except Exception as e:
            logger.error(f"Error checking digest for {user.username}: {e}", exc_info=True)

    logger.info(
        f"check_digests: done, checked={checked}, queued={queued}, "
        f"now_local={timezone.localtime().strftime('%H:%M')}"
    )
    return {"checked": checked, "queued": queued}


@shared_task
def send_startup_notification_task():
    logger.info("Running startup notification task")
    result = EmailNotificationService.send_startup_notification()
    logger.info(f"Startup notification sent={result}")
    return result
