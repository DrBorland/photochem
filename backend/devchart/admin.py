# backend\devchart\admin.py
from django.contrib import admin
from .models import UserRecipe, TimerPreset


@admin.register(UserRecipe)
class UserRecipeAdmin(admin.ModelAdmin):
    list_display = (
        'name', 'film_name', 'developer_name', 'process_type',
        'user', 'iso', 'temp_c', 'has_timer_preset',
        'created_at',
    )
    list_filter = ('process_type', 'user', 'film_name')
    search_fields = ('name', 'film_name', 'developer_name', 'notes')
    readonly_fields = ('created_at', 'updated_at')
    list_select_related = ('user',)

    fieldsets = (
        ('Основное', {
            'fields': ('user', 'name', 'process_type'),
        }),
        ('Состав', {
            'fields': ('film_name', 'developer_name', 'dilution', 'iso'),
        }),
        ('Времена', {
            'fields': ('time_135', 'time_120', 'time_sheet', 'temp_c'),
        }),
        ('Заметки', {
            'fields': ('notes',),
        }),
        ('Служебные', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',),
        }),
    )

    @admin.display(description='Таймер', boolean=True)
    def has_timer_preset(self, obj):
        return hasattr(obj, 'timer_preset')


@admin.register(TimerPreset)
class TimerPresetAdmin(admin.ModelAdmin):
    list_display = (
        'name', 'user', 'recipe', 'process_type',
        'auto_advance', 'stages_count', 'updated_at',
    )
    list_filter = ('process_type', 'auto_advance', 'user')
    search_fields = ('name', 'recipe__name', 'user__username')
    readonly_fields = ('created_at', 'updated_at')
    list_select_related = ('user', 'recipe')

    fieldsets = (
        ('Основное', {
            'fields': ('user', 'recipe', 'name', 'process_type'),
        }),
        ('Этапы таймера', {
            'fields': ('stages',),
        }),
        ('Автопереход', {
            'fields': ('auto_advance', 'advance_delay'),
        }),
        ('Служебные', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',),
        }),
    )

    @admin.display(description='Этапов')
    def stages_count(self, obj):
        if not obj.stages or not isinstance(obj.stages, list):
            return 0
        return len([s for s in obj.stages if s.get('enabled')])


