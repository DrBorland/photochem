# backend\notifications\email_service.py
"""Общая отправка HTML+text писем."""
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

from photochem_backend.core.logger import get_logger

logger = get_logger('notifications.email')


def site_url(path=''):
    base = getattr(settings, 'SITE_URL', '').rstrip('/')
    if not path:
        return base
    if not path.startswith('/'):
        path = '/' + path
    return base + path


def email_context(extra=None):
    context = {
        'site_url': site_url('/'),
        'settings_url': site_url('/profile#notifications'),
        'app_name': 'Photochem',
    }
    if extra:
        context.update(extra)
    return context


def send_templated_email(
    subject,
    recipients,
    html_template,
    text_template,
    context=None,
    headers=None,
    fail_silently=True,
):
    if isinstance(recipients, str):
        recipients = [recipients]
    recipients = [email for email in (recipients or []) if email]
    if not recipients:
        logger.warning(f"Email not sent (no recipients): {subject}")
        return False

    context = email_context(context)
    try:
        message = EmailMultiAlternatives(
            subject=subject,
            body=render_to_string(text_template, context),
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=recipients,
            headers=headers or {},
        )
        message.attach_alternative(
            render_to_string(html_template, context),
            'text/html',
        )
        sent = message.send(fail_silently=fail_silently)
        logger.info(
            f"Email sent: subject='{subject}', recipients={recipients}, sent={sent}"
        )
        return sent > 0
    except Exception as exc:
        logger.error(f"Email send failed: {exc}", exc_info=True)
        return False
