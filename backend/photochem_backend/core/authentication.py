# backend/photochem_backend/core/authentication.py
"""JWT-аутентификация: язык профиля + единая сессия браузера.

Стандартный UserLanguageMiddleware видит request.user только при сессионной
аутентификации (Django admin). API работает на JWT, поэтому язык нужно
активировать здесь — до выполнения вьюхи и рендера ошибок DRF.

Сквозная авторизация приложения и /admin/ построена на одной Django-сессии
браузера: вход в приложение открывает и её (см. user/views.py), а JWT
принимается, только пока сессия активна и принадлежит тому же пользователю.
Поэтому выход из админки или вход в неё под другой учётной записью сразу
завершает доступ приложения (401), и фронтенд пересинхронизируется по сессии
(``POST /api/token/session/``, см. frontend/src/contexts/AuthContext.js).
"""
from django.contrib.auth import get_user as get_session_user
from django.utils import translation
from django.utils.translation import gettext as _
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from photochem_backend.core.i18n_utils import get_user_language


def ensure_browser_session(request, user):
    """JWT и Django-сессия браузера должны принадлежать одному пользователю.

    ``request`` — DRF Request: сессия живёт на исходном HttpRequest.
    """
    session_user = get_session_user(request._request)
    if not session_user.is_authenticated:
        raise AuthenticationFailed(
            _('Сессия входа завершена — войдите заново.')
        )
    if session_user.pk != user.pk:
        raise AuthenticationFailed(
            _('Выполнен вход под другой учётной записью — войдите заново.')
        )


class LanguageAwareJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if not result:
            return result
        user, _token = result
        language = get_user_language(user)
        translation.activate(language)
        request.LANGUAGE_CODE = translation.get_language()
        # Язык активирован раньше — ошибка сессии тоже на языке пользователя.
        ensure_browser_session(request, user)
        return result
