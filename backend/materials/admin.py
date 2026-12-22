# backend\materials\admin.py
from django.contrib import admin
from .models import FilmStock, ChemicalType, ChemicalProduct, ChemicalUsage

class FilmStockAdmin(admin.ModelAdmin):
    list_display = (
        'name',
        'user',
        'iso',
        'format_display',
        'film_type_display',
        'color_type_display',
        'quantity',
        'expiry_status',
        'created_at'
    )
    
    list_display_links = ('name',)
    
    list_filter = (
        'user',
        'format',
        'film_type',
        'color_type',
        'iso',
        'expiry_date',
        'created_at'
    )
    
    search_fields = (
        'name',
        'notes'
    )
    
    date_hierarchy = 'expiry_date'
    
    ordering = ('-created_at', 'name')
    
    fieldsets = (
        ('Основная информация', {
            'fields': (
                'user',
                'name',
                'iso',
                'format',
                'film_type',
                'color_type'
            )
        }),
        ('Количество и цена', {
            'fields': (
                'quantity',
                'price_per_roll',
            )
        }),
        ('Срок годности', {
            'fields': (
                'expiry_date',
            )
        }),
        ('Дополнительная информация', {
            'fields': (
                'notes',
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
    
    readonly_fields = ('created_at', 'updated_at')
    
    list_per_page = 50
    
    # Методы для отображения в списке
    def format_display(self, obj):
        return obj.get_format_display_short()
    format_display.short_description = 'Формат'
    
    def film_type_display(self, obj):
        return obj.get_film_type_display_short()
    film_type_display.short_description = 'Тип'
    
    def color_type_display(self, obj):
        return obj.get_color_type_display_short()
    color_type_display.short_description = 'Цветность'
    
    def expiry_status(self, obj):
        if not obj.expiry_date:
            return '—'
        from django.utils import timezone
        today = timezone.now().date()
        if obj.expiry_date < today:
            return '❌ Просрочена'
        elif (obj.expiry_date - today).days <= 30:
            return '⚠️ Скоро истечёт'
        else:
            return '✅ OK'
    expiry_status.short_description = 'Срок годности'

class ChemicalProductAdmin(admin.ModelAdmin):
    list_display = (
        'name',
        'user',
        'chemical_type',
        'accounting_type_display',
        'state_display',
        'quantity_display',
        'status_display',
        'expiry_status',
        'storage_location'
    )
    
    list_display_links = ('name',)
    
    list_filter = (
        'user',
        'chemical_type',
        'accounting_type',
        'state',
        'is_working_solution',
        'expiry_date',
        'storage_location',
        'brand'
    )
    
    search_fields = (
        'name',
        'brand',
        'storage_location',
        'notes',
        'barcode'
    )
    
    date_hierarchy = 'expiry_date'
    
    ordering = ('chemical_type', 'name')
    
    fieldsets = (
        ('Основная информация', {
            'fields': (
                'user',
                'name',
                'brand',
                'chemical_type',
                'accounting_type',
                'state'
            )
        }),
        ('Количество и единицы измерения', {
            'fields': (
                'initial_quantity',
                'quantity',
                'unit'
            )
        }),
        ('Ресурсный учет', {
            'fields': (
                'max_uses',
                'current_uses',
                'manufacturer_recommendation',
            ),
            'classes': ('collapse',)
        }),
        ('Рабочий раствор', {
            'fields': (
                'is_working_solution',
                'dilution_ratio',
                'stock_solution'
            ),
            'classes': ('collapse',)
        }),
        ('Сроки годности', {
            'fields': (
                'production_date',
                'expiry_date'
            )
        }),
        ('Хранение', {
            'fields': (
                'storage_location',
                'storage_conditions'
            )
        }),
        ('Финансовая информация', {
            'fields': (
                'price',
                'purchase_date'
            ),
            'classes': ('collapse',)
        }),
        ('Дополнительная информация', {
            'fields': (
                'notes',
                'barcode'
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
    
    readonly_fields = ('created_at', 'updated_at')
    
    list_per_page = 50
    
    # Методы для отображения в списке
    def accounting_type_display(self, obj):
        return obj.get_accounting_type_display_short()
    accounting_type_display.short_description = 'Тип учета'
    
    def state_display(self, obj):
        return obj.get_state_display_short()
    state_display.short_description = 'Состояние'
    
    def quantity_display(self, obj):
        if obj.accounting_type == 'volume':
            return f"{obj.quantity} {obj.get_unit_display_short()}"
        else:
            return f"{obj.current_uses}/{obj.max_uses} исп."
    quantity_display.short_description = 'Количество'
    
    def status_display(self, obj):
        status_map = {
            'expired': '❌ Просрочен',
            'exhausted': '⛔ Израсходован', 
            'low_stock': '⚠️ Мало',
            'available': '✅ Доступен'
        }
        return status_map.get(obj.status, obj.status)
    status_display.short_description = 'Статус'
    
    def expiry_status(self, obj):
        if not obj.expiry_date:
            return '—'
        from django.utils import timezone
        today = timezone.now().date()
        if obj.expiry_date < today:
            return '❌ Просрочен'
        elif (obj.expiry_date - today).days <= 30:
            return '⚠️ Скоро истечёт'
        else:
            return '✅ OK'
    expiry_status.short_description = 'Срок годности'

class ChemicalUsageAdmin(admin.ModelAdmin):
    list_display = (
        'chemical',
        'user',
        'usage_date',
        'amount_used',
        'unit',
        'process_type',
        'film_used'
    )
    
    list_display_links = ('chemical',)
    
    list_filter = (
        'user',
        'chemical',
        'usage_date',
        'unit',
        'process_type',
        'film_used'
    )
    
    search_fields = (
        'chemical__name',
        'process_type',
        'notes'
    )
    
    date_hierarchy = 'usage_date'
    
    ordering = ('-usage_date',)
    
    fieldsets = (
        ('Основная информация', {
            'fields': (
                'user',
                'chemical',
                'usage_date',
                'amount_used',
                'unit'
            )
        }),
        ('Информация о процессе', {
            'fields': (
                'process_type',
                'film_used',
                'notes'
            )
        }),
        ('Системные поля', {
            'fields': (
                'created_at',
            ),
            'classes': ('collapse',)
        }),
    )
    
    readonly_fields = ('created_at',)
    
    list_per_page = 50

class ChemicalTypeAdmin(admin.ModelAdmin):
    list_display = ('name', 'name_en')
    search_fields = ('name', 'name_en')
    list_per_page = 50

# Регистрация моделей с кастомными админ-классами
admin.site.register(FilmStock, FilmStockAdmin)
admin.site.register(ChemicalType, ChemicalTypeAdmin)
admin.site.register(ChemicalProduct, ChemicalProductAdmin)
admin.site.register(ChemicalUsage, ChemicalUsageAdmin)