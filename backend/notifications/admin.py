# backend\notifications\admin.py
from django.contrib import admin
from .models import NotificationSettings


@admin.register(NotificationSettings)
class NotificationSettingsAdmin(admin.ModelAdmin):
    list_display = (
        'user_profile',
        'enable_all_notifications',
        'notify_film_spent',
        'notify_chemical_spent',
        'digest_enabled',
        'digest_frequency',
        'digest_time',
        'notify_new_users',
        'notify_startup',
        'updated_at',
    )
    list_display_links = ('user_profile',)
    list_filter = (
        'enable_all_notifications',
        'notify_film_spent',
        'notify_chemical_spent',
        'digest_enabled',
        'digest_frequency',
        'notify_new_users',
        'notify_startup',
    )
    search_fields = ('user_profile__user__username',)
    readonly_fields = ('created_at', 'updated_at', 'digest_last_sent_at')
    list_per_page = 50

    fieldsets = (
        ('Общие', {
            'fields': ('user_profile', 'enable_all_notifications'),
        }),
        ('События', {
            'fields': ('notify_film_spent', 'notify_chemical_spent'),
        }),
        ('Дайджест запаса', {
            'fields': (
                'digest_enabled',
                'digest_frequency',
                'digest_time',
                'digest_weekday',
                'digest_include_films',
                'digest_include_chemicals',
                'digest_include_value',
                'digest_include_attention',
            ),
        }),
        ('Системные уведомления', {
            'fields': ('notify_new_users', 'notify_startup'),
        }),
        ('Служебные', {
            'fields': ('created_at', 'updated_at', 'digest_last_sent_at'),
            'classes': ('collapse',),
        }),
    )