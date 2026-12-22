# backend/knowledge/admin.py
from django.contrib import admin

from .models import Camera, DeveloperCard, FilmCard, LabCard, Lens

BASE_FIELDSETS = (
    ('Основная информация', {
        'fields': (
            'user',
            'name',
            'brand',
            'mount',
            'years',
            'serial_number',
        )
    }),
)

STATE_FIELDSET = (
    'Состояние и стоимость', {
        'fields': (
            'status',
            'condition',
            'purchase_date',
            'purchase_price',
        )
    }
)

TAIL_FIELDSETS = (
    ('Дополнительная информация', {
        'fields': ('notes', 'rating', 'tags'),
        'classes': ('collapse',),
    }),
    ('Системные поля', {
        'fields': ('name_key', 'created_at', 'updated_at'),
        'classes': ('collapse',),
    }),
)


class KnowledgeAdminMixin:
    list_display_links = ('name',)
    search_fields = ('name', 'brand', 'mount', 'serial_number', 'notes')
    date_hierarchy = 'created_at'
    ordering = ('name',)
    list_per_page = 50
    readonly_fields = ('name_key', 'created_at', 'updated_at')


@admin.register(Camera)
class CameraAdmin(KnowledgeAdminMixin, admin.ModelAdmin):
    list_display = (
        'name',
        'user',
        'brand',
        'format',
        'status',
        'condition',
        'purchase_price',
    )
    list_filter = ('user', 'status', 'condition', 'format', 'brand')
    fieldsets = (
        BASE_FIELDSETS
        + (('Модель', {'fields': ('format',)}),)
        + (STATE_FIELDSET,)
        + TAIL_FIELDSETS
    )


@admin.register(DeveloperCard)
class DeveloperCardAdmin(KnowledgeAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'user', 'rating')
    list_filter = ('user', 'rating')
    fieldsets = (
        (('Основная информация', {'fields': ('user', 'name')}),)
        + TAIL_FIELDSETS
    )


@admin.register(LabCard)
class LabCardAdmin(KnowledgeAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'user', 'address', 'url', 'rating')
    list_filter = ('user', 'rating')
    search_fields = ('name', 'address', 'url', 'notes')
    fieldsets = (
        (
            'Основная информация',
            {'fields': ('user', 'name', 'address', 'url')},
        ),
    ) + TAIL_FIELDSETS


@admin.register(FilmCard)
class FilmCardAdmin(KnowledgeAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'user', 'iso', 'color_type', 'film_type', 'rating')
    list_filter = ('user', 'color_type', 'film_type', 'rating')
    fieldsets = (
        (
            'Основная информация',
            {
                'fields': (
                    'user',
                    'name',
                    'iso',
                    'color_type',
                    'film_type',
                )
            },
        ),
    ) + TAIL_FIELDSETS


@admin.register(Lens)
class LensAdmin(KnowledgeAdminMixin, admin.ModelAdmin):
    list_display = (
        'name',
        'user',
        'brand',
        'lens_type',
        'focal_min',
        'focal_max',
        'aperture_max',
        'status',
    )
    list_filter = ('user', 'status', 'condition', 'lens_type', 'brand')
    fieldsets = (
        BASE_FIELDSETS
        + (
            ('Оптика', {
                'fields': (
                    'lens_type',
                    'focal_min',
                    'focal_max',
                    'aperture_max',
                ),
            }),
        )
        + (STATE_FIELDSET,)
        + TAIL_FIELDSETS
    )
