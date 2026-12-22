# backend/photochem_backend/core/query_filters.py
"""Разбор мульти-значений фильтров из query string.

Фронтенд передаёт мультивыбор повторяющимися параметрами
(``?status=in_use&status=broken``); для ручных ссылок поддерживаем и запись
через запятую (``?status=in_use,broken``).

Внутри одного фильтра значения объединяются по OR, между фильтрами — по AND.
"""


def multi_param(query_params, name):
    """Все непустые значения параметра: повторяющиеся и/или через запятую."""
    values = []
    for raw in query_params.getlist(name):
        values.extend(
            part.strip() for part in str(raw).split(',') if part.strip()
        )
    return values
