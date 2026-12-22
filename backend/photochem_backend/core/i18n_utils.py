# backend/photochem_backend/core/i18n_utils.py
"""Помощники для работы с языком пользователя вне HTTP-запроса.

Нужны в Celery-задачах: воркер не проходит через middleware, поэтому
перед рендером письма язык надо активировать явно.
"""
from contextlib import contextmanager

from django.conf import settings
from django.utils import translation


def get_user_language(user):
    """Язык профиля пользователя или LANGUAGE_CODE по умолчанию."""
    profile = getattr(user, 'profile', None)
    language = getattr(profile, 'language', None)
    return language or settings.LANGUAGE_CODE


@contextmanager
def user_language(user):
    """Временно активирует язык пользователя в текущем потоке/задаче."""
    previous = translation.get_language()
    translation.activate(get_user_language(user))
    try:
        yield
    finally:
        if previous:
            translation.activate(previous)
        else:
            translation.deactivate()
