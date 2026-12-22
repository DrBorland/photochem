# backend/photochem_backend/core/pagination.py
"""Пагинация списков API.

Все списки (рецепты, плёнки, химия, каталог сканов) отдают размер страницы
через ``?per_page=`` и поддерживают значение ``all`` — «показать всё».

``all`` отключает разбиение на страницы: DRF возвращает плоский список вместо
объекта ``{count, next, previous, results}``, поэтому клиент показывает все
записи одним списком и знает их количество по длине ответа.
"""
from rest_framework.pagination import PageNumberPagination

# Значения, которые предлагает интерфейс: 20 / 50 / 100 / всё.
PAGE_SIZE_DEFAULT = 20
PAGE_SIZE_MAX = 100


class PerPagePagination(PageNumberPagination):
    """Постраничная пагинация с поддержкой ``per_page=all``."""

    page_size = PAGE_SIZE_DEFAULT
    page_size_query_param = 'per_page'
    max_page_size = PAGE_SIZE_MAX

    def get_page_size(self, request):
        # None — сигнал DRF «не разбивать на страницы».
        if request.query_params.get(self.page_size_query_param) == 'all':
            return None
        return super().get_page_size(request)
