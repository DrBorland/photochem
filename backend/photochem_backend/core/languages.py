# backend/photochem_backend/core/languages.py
"""Единый список языков приложения.

Используется в settings.LANGUAGES, модели UserProfile и проверках
поддерживаемых языков. Чтобы добавить новый язык, достаточно расширить
SUPPORTED_LANGUAGES/LANGUAGE_CHOICES и добавить каталог locale/<code>.
"""

DEFAULT_LANGUAGE = 'ru'

SUPPORTED_LANGUAGES = ('ru', 'en')

# choices для UserProfile.language. Подписи намеренно простые строки:
# они попадают в миграции и не должны зависеть от активного языка.
LANGUAGE_CHOICES = [
    ('ru', 'Русский'),
    ('en', 'English'),
]
