# backend\scans\admin.py
from django.contrib import admin
from .models import Scan

class ScanAdmin(admin.ModelAdmin):
    list_display = (
        'catalog_number',
        'user',
        'scan_date',
        'film',
        'development_type',
        'developer',
        'camera',
        'location'
    )
    
    list_display_links = ('catalog_number', 'film')
    
    list_filter = (
        'user',
        'development_type',
        'film',
        'developer',
        'scan_date',
        'camera',
        'location'
    )
    
    search_fields = (
        'film',
        'developer',
        'camera',
        'lenses',
        'location',
        'lab_name',
        'comments'
    )
    
    date_hierarchy = 'scan_date'
    
    ordering = ('-scan_date', '-catalog_number')
    
    fieldsets = (
        ('Основная информация', {
            'fields': (
                'user',
                'catalog_number',
                'scan_date',
                'location'
            )
        }),
        ('Фототехника', {
            'fields': (
                'camera',
                'lenses'
            ),
            'classes': ('collapse',)
        }),
        ('Пленка и проявка', {
            'fields': (
                'film',
                'development_type',
                'developer',
                'dilution',
                'development_time',
                'lab_name'
            )
        }),
        ('Дополнительная информация', {
            'fields': (
                'comments',
                'link'
            ),
            'classes': ('collapse',)
        }),
        ('Системные поля', {
            'fields': (
                'created_at',
                'updated_at'
            ),
            'classes': ('collapse',)
        }),
    )
    
    readonly_fields = (
        'catalog_number',
        'created_at',
        'updated_at'
    )
    
    list_per_page = 50

# Регистрация модели с кастомным админ-классом
admin.site.register(Scan, ScanAdmin)