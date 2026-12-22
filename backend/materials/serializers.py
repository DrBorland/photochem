# backend\materials\serializers.py
from rest_framework import serializers
from django.utils import translation
from django.utils.translation import gettext as _
from photochem_backend.core.dilution_utils import normalize_dilution
from .models import FilmStock, ChemicalType, ChemicalProduct, ChemicalUsage
from decimal import Decimal

class FilmStockSerializer(serializers.ModelSerializer):
    class Meta:
        model = FilmStock
        fields = '__all__'
        read_only_fields = ('user', 'created_at', 'updated_at')

class ChemicalTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChemicalType
        fields = '__all__'

class ChemicalProductSerializer(serializers.ModelSerializer):
    chemical_type_name = serializers.SerializerMethodField()
    is_expired = serializers.BooleanField(read_only=True)
    days_until_expiry = serializers.IntegerField(read_only=True, allow_null=True)
    remaining_percentage = serializers.DecimalField(
        max_digits=5, 
        decimal_places=1, 
        read_only=True
    )
    is_low_stock = serializers.BooleanField(read_only=True)
    can_be_used = serializers.BooleanField(read_only=True)
    remaining_uses = serializers.IntegerField(read_only=True, allow_null=True)
    status = serializers.CharField(read_only=True)

    def get_chemical_type_name(self, obj):
        if not obj.chemical_type_id:
            return ''
        return obj.chemical_type.display_name(translation.get_language())

    class Meta:
        model = ChemicalProduct
        fields = '__all__'
        read_only_fields = ('user', 'created_at', 'updated_at')
    
    def validate_quantity(self, value):
        """Валидация количества"""
        if value < Decimal('0'):
            raise serializers.ValidationError(_("Количество не может быть отрицательным"))
        return value
    
    def validate_initial_quantity(self, value):
        """Валидация исходного количества"""
        if value < Decimal('0'):
            raise serializers.ValidationError(_("Исходное количество не может быть отрицательным"))
        return value
    
    def validate_max_uses(self, value):
        """Валидация максимума использований"""
        if value < 1:
            raise serializers.ValidationError(_("Максимум использований должен быть не менее 1"))
        return value
    
    def validate_current_uses(self, value):
        """Валидация текущих использований"""
        if value < 0:
            raise serializers.ValidationError(_("Текущие использований не могут быть отрицательными"))
        return value

    def validate_dilution_ratio(self, value):
        return normalize_dilution(value)
    
    def validate(self, data):
        """Проверка согласованности данных"""
        accounting_type = data.get('accounting_type', self.instance.accounting_type if self.instance else 'volume')
        
        if accounting_type == 'volume':
            quantity = data.get('quantity', self.instance.quantity if self.instance else 0)
            initial_quantity = data.get('initial_quantity', self.instance.initial_quantity if self.instance else 0)
            
            if quantity > initial_quantity:
                raise serializers.ValidationError({
                    'quantity': _('Остаток не может превышать исходное количество')
                })
        
        elif accounting_type == 'resource':
            current_uses = data.get('current_uses', self.instance.current_uses if self.instance else 0)
            max_uses = data.get('max_uses', self.instance.max_uses if self.instance else 1)
            
            if current_uses > max_uses:
                raise serializers.ValidationError({
                    'current_uses': _('Текущие использований не могут превышать максимум')
                })
        
        return data

class ChemicalUsageSerializer(serializers.ModelSerializer):
    chemical_name = serializers.CharField(source='chemical.name', read_only=True)
    film_name = serializers.CharField(source='film_used.name', read_only=True, allow_null=True)
    
    class Meta:
        model = ChemicalUsage
        fields = '__all__'
        read_only_fields = ('user', 'created_at')

class ChemicalUsageCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChemicalUsage
        fields = '__all__'
        read_only_fields = ('user', 'created_at')

    def create(self, validated_data):
        """Автоматически устанавливаем пользователя из контекста"""
        validated_data['user'] = self.context['request'].user
        return super().create(validated_data)