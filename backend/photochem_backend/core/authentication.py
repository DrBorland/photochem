# backend/photochem_backend/core/authentication.py
"""JWT-аутентификация, активирующая язык из профиля пользователя.

Стандартный UserLanguageMiddleware видит request.user только при сессионной
аутентификации (Django admin). API работает на JWT, поэтому язык нужно
активировать здесь — до выполнения вьюхи и рендера ошибок DRF.
"""
from django.utils import translation
from rest_framework_simplejwt.authentication import JWTAuthentication

from photochem_backend.core.i18n_utils import get_user_language


class LanguageAwareJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result:
            user, _token = result
            language = get_user_language(user)
            translation.activate(language)
            request.LANGUAGE_CODE = translation.get_language()
        return result
