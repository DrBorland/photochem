# backend\materials\models.py
from django.db import models
from django.core.validators import MinValueValidator
from django.utils import timezone
from django.utils.translation import gettext as _
from django.contrib.auth.models import User
from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.photo_formats import FORMAT_CHOICES as FILM_FORMAT_CHOICES

class FilmStock(models.Model):
    FORMAT_CHOICES = FILM_FORMAT_CHOICES
    
    TYPE_CHOICES = [
        ('negative', 'Негативная'),
        ('reversal', 'Обращаемая'),
        ('slide', 'Слайд'),
    ]
    
    COLOR_CHOICES = [
        ('color', 'Цветная'),
        ('bw', 'Черно-белая'),
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='film_stocks')
    name = models.CharField('Название', max_length=100)
    iso = models.PositiveIntegerField('ISO')
    format = models.CharField('Формат', max_length=10, choices=FORMAT_CHOICES)
    film_type = models.CharField('Тип плёнки', max_length=10, choices=TYPE_CHOICES)
    color_type = models.CharField('Цветность', max_length=5, choices=COLOR_CHOICES, default='bw')
    quantity = models.PositiveIntegerField('Количество', validators=[MinValueValidator(1)])
    frames = models.PositiveSmallIntegerField(
        'Кадров на катушке',
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
        help_text='Необязательно: 36 или 24 для 135, 12/16 для 120',
    )
    price_per_roll = models.DecimalField('Цена за катушку', max_digits=8, decimal_places=2, null=True, blank=True)
    expiry_date = models.DateField('Срок годности', null=True, blank=True)
    notes = models.TextField('Примечания', blank=True)
    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    updated_at = models.DateTimeField('Дата обновления', auto_now=True)

    class Meta:
        verbose_name = 'Фотоплёнка'
        verbose_name_plural = 'Фотоплёнки'
        ordering = ['expiry_date', 'name']

    def __str__(self):
        return f"{self.name} (ISO {self.iso}, {self.get_format_display()})"
    
    def get_color_type_display_short(self):
        return _("Цвет") if self.color_type == "color" else _("Ч/Б")
    
    def get_film_type_display_short(self):
        return _({
            'negative': 'Негатив',
            'reversal': 'Обращаемая', 
            'slide': 'Слайд'
        }.get(self.film_type, self.film_type))
    
    def get_format_display_short(self):
        return _({
            '110': '110',
            '126': '126',
            '135': '135',
            '120': '120', 
            '220': '220',
            'sheet': 'Лист'
        }.get(self.format, self.format))

class ChemicalType(models.Model):
    """Тип химиката (проявитель, фиксаж, стоп-ванна и т.д.)"""
    name = models.CharField('Название типа', max_length=100)
    name_en = models.CharField(
        'Название типа (EN)',
        max_length=100,
        blank=True,
        default='',
        help_text='Необязательно: для английской версии интерфейса',
    )
    
    class Meta:
        verbose_name = 'Тип химиката'
        verbose_name_plural = 'Типы химикатов'
        ordering = ['name']
    
    def display_name(self, language='ru'):
        """Название на языке интерфейса.

        Для не-русских языков используем name_en, пока нет отдельного
        перевода: при добавлении испанского типы не останутся русскими.
        """
        code = str(language or '').lower().split('-')[0]
        if code and code != 'ru' and self.name_en:
            return self.name_en
        return self.name

    def __str__(self):
        return self.name

class ChemicalProduct(models.Model):
    """Модель для учета фотохимии"""
    
    ACCOUNTING_TYPE_CHOICES = [
        ('volume', 'Объемный учет'),      # Концентраты, порошки
        ('resource', 'Ресурсный учет'),   # Рабочие растворы
    ]
    
    STATE_CHOICES = [
        ('powder', 'Порошок'),
        ('liquid', 'Жидкость'),
        ('concentrate', 'Концентрат'),
    ]
    
    UNIT_CHOICES = [
        ('ml', 'мл'),
        ('l', 'л'),
        ('g', 'г'),
        ('kg', 'кг'),
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='chemical_products')
    name = models.CharField('Название продукта', max_length=100)
    brand = models.CharField('Производитель', max_length=100, blank=True)
    chemical_type = models.ForeignKey(ChemicalType, on_delete=models.PROTECT, verbose_name='Тип химиката')
    
    # Тип учета
    accounting_type = models.CharField(
        'Тип учета', 
        max_length=10, 
        choices=ACCOUNTING_TYPE_CHOICES, 
        default='volume'
    )
    
    # Поля для ресурсного учета
    max_uses = models.PositiveIntegerField(
        'Максимум использований', 
        default=1,
        help_text='Сколько раз можно использовать раствор (например: 12 для Д76)'
    )
    current_uses = models.PositiveIntegerField('Текущее использований', default=0)
    manufacturer_recommendation = models.PositiveIntegerField(
        'Рекомендация производителя',
        blank=True, 
        null=True,
        help_text='Рекомендуемое количество использований по инструкции'
    )
    
    state = models.CharField('Состояние', max_length=15, choices=STATE_CHOICES, default='liquid')
    
    # Информация о количестве
    initial_quantity = models.DecimalField(
        'Исходное количество', 
        max_digits=10, 
        decimal_places=2, 
        default=0
    )
    quantity = models.DecimalField(
        'Количество', 
        max_digits=10, 
        decimal_places=2, 
        default=0
    )
    unit = models.CharField('Единица измерения', max_length=5, choices=UNIT_CHOICES, default='ml')
    
    # Для готовых рабочих растворов
    is_working_solution = models.BooleanField('Рабочий раствор', default=False)
    dilution_ratio = models.CharField('Коэффициент разведения', max_length=50, blank=True)
    stock_solution = models.ForeignKey(
        'self', 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        verbose_name='Исходный раствор',
        related_name='working_solutions'
    )
    
    # Сроки годности
    production_date = models.DateField('Дата производства', null=True, blank=True)
    expiry_date = models.DateField('Срок годности', null=True, blank=True)
    
    # Хранение
    storage_location = models.CharField('Место хранения', max_length=100, blank=True)
    storage_conditions = models.CharField('Условия хранения', max_length=200, blank=True)
    
    # Финансовая информация
    price = models.DecimalField(
        'Цена', 
        max_digits=8, 
        decimal_places=2, 
        null=True, 
        blank=True
    )
    purchase_date = models.DateField('Дата покупки', null=True, blank=True)
    
    # Дополнительная информация
    notes = models.TextField('Примечания', blank=True)
    barcode = models.CharField('Штрих-код', max_length=50, blank=True)
    
    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    updated_at = models.DateTimeField('Дата обновления', auto_now=True)
    
    class Meta:
        verbose_name = 'Фотохимия'
        verbose_name_plural = 'Фотохимия'
        ordering = ['chemical_type', 'name']
    
    def __str__(self):
        return f"{self.brand} {self.name}" if self.brand else self.name

    def save(self, *args, **kwargs):
        self.dilution_ratio = normalize_dilution(self.dilution_ratio)
        super().save(*args, **kwargs)
    
    @property
    def is_expired(self):
        """Проверяет, истек ли срок годности"""
        if self.expiry_date:
            return self.expiry_date < timezone.now().date()
        return False
    
    @property
    def days_until_expiry(self):
        """Количество дней до истечения срока годности"""
        if self.expiry_date:
            delta = self.expiry_date - timezone.now().date()
            return delta.days
        return None
    
    @property
    def remaining_percentage(self):
        """Процент оставшегося количества от исходного"""
        if self.accounting_type == 'volume':
            if self.initial_quantity > 0:
                return (self.quantity / self.initial_quantity) * 100
            return 0
        else:  # resource accounting
            if self.max_uses > 0:
                return ((self.max_uses - self.current_uses) / self.max_uses) * 100
            return 0
    
    @property
    def is_low_stock(self):
        """Проверяет, осталось ли менее 15% от исходного объема/ресурса"""
        return self.remaining_percentage < 15
    
    @property
    def can_be_used(self):
        """Можно ли еще использовать химикат?"""
        if self.accounting_type == 'volume':
            return self.quantity > 0
        else:  # resource accounting
            return self.current_uses < self.max_uses
    
    @property
    def remaining_uses(self):
        """Оставшееся количество использований (для ресурсного учета)"""
        if self.accounting_type == 'resource':
            return self.max_uses - self.current_uses
        return None
    
    @property
    def status(self):
        """Статус химиката"""
        if self.is_expired:
            return 'expired'
        elif not self.can_be_used:
            return 'exhausted'
        elif self.is_low_stock:
            return 'low_stock'
        else:
            return 'available'
    
    def get_state_display_short(self):
        return _({
            'powder': 'Порошок',
            'liquid': 'Жидкость', 
            'concentrate': 'Концентрат'
        }.get(self.state, self.state))
    
    def get_unit_display_short(self):
        return _({
            'ml': 'мл',
            'l': 'л',
            'g': 'г',
            'kg': 'кг'
        }.get(self.unit, self.unit))
    
    def get_accounting_type_display_short(self):
        return _({
            'volume': 'Объем',
            'resource': 'Ресурс'
        }.get(self.accounting_type, self.accounting_type))

class ChemicalUsage(models.Model):
    """Модель для учета использования химикатов"""
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='chemical_usages')
    chemical = models.ForeignKey(ChemicalProduct, on_delete=models.CASCADE, related_name='usages')
    usage_date = models.DateTimeField('Дата использования', default=timezone.now)
    amount_used = models.DecimalField('Количество использовано', max_digits=8, decimal_places=2)
    unit = models.CharField('Единица измерения', max_length=5, choices=ChemicalProduct.UNIT_CHOICES)
    
    # Информация о процессе
    process_type = models.CharField('Тип процесса', max_length=100, blank=True)
    film_used = models.ForeignKey(
        FilmStock, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        verbose_name='Использованная пленка'
    )
    notes = models.TextField('Примечания', blank=True)
    
    created_at = models.DateTimeField('Дата создания', auto_now_add=True)
    
    class Meta:
        verbose_name = 'Использование химиката'
        verbose_name_plural = 'Использование химикатов'
        ordering = ['-usage_date']
    
    def __str__(self):
        return f"{self.chemical.name} - {self.amount_used} {self.get_unit_display()} - {self.usage_date.strftime('%d.%m.%Y')}"