# backend\devchart\serializers.py
from django.utils.translation import gettext as _
from rest_framework import serializers
from photochem_backend.core.dilution_utils import normalize_dilution
from photochem_backend.core.time_utils import format_duration, parse_duration
from .models import UserRecipe, TimerPreset


class TimerPresetSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimerPreset
        fields = [
            'id',
            'recipe',
            'name',
            'process_type',
            'stages',
            'auto_advance',
            'advance_delay',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ('created_at', 'updated_at')

    def validate_stages(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError(_('stages должен быть массивом'))
        if not value:
            raise serializers.ValidationError(_('Хотя бы один этап должен быть'))
        for i, stage in enumerate(value):
            if not isinstance(stage, dict):
                raise serializers.ValidationError(
                    _('Этап #%(number)s: должен быть объектом') % {'number': i + 1}
                )
            if not stage.get('key'):
                raise serializers.ValidationError(
                    _('Этап #%(number)s: отсутствует "key"') % {'number': i + 1}
                )
        return value

    def validate(self, data):
        # Если у пресета есть рецепт — process_type должен совпадать
        recipe = data.get('recipe', getattr(self.instance, 'recipe', None) if self.instance else None)
        process_type = data.get('process_type', getattr(self.instance, 'process_type', None) if self.instance else None)
        if recipe and process_type and recipe.process_type != process_type:
            raise serializers.ValidationError({
                'process_type': _('Тип процесса должен совпадать с рецептом (%(process_type)s)') % {
                    'process_type': recipe.process_type
                }
            })
        return data


class UserRecipeSerializer(serializers.ModelSerializer):
    timer_preset = TimerPresetSerializer(required=False, allow_null=True)

    class Meta:
        model = UserRecipe
        fields = [
            'id',
            'name',
            'film_name',
            'developer_name',
            'dilution',
            'iso',
            'shot_iso',
            'push_stops',
            'process_type',
            'time_135',
            'time_120',
            'time_sheet',
            'temp_c',
            'notes',
            'timer_preset',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ('created_at', 'updated_at')

    @staticmethod
    def _normalize_time(value):
        if value in (None, ''):
            return ''
        value = str(value).strip()
        if parse_duration(value) is None:
            raise serializers.ValidationError(
                _('Укажите время в формате MM:SS, например 8:15')
            )
        return format_duration(value)

    def validate_time_135(self, value):
        return self._normalize_time(value)

    def validate_time_120(self, value):
        return self._normalize_time(value)

    def validate_time_sheet(self, value):
        return self._normalize_time(value)

    def validate_dilution(self, value):
        return normalize_dilution(value)

    def validate_push_stops(self, value):
        # Больше ±5 стопов на практике не бывает, и почти наверняка это опечатка.
        if value is not None and not -5 <= value <= 5:
            raise serializers.ValidationError(
                _('Push/pull указывают в стопах от -5 до +5')
            )
        return value

    def create(self, validated_data):
        preset_data = validated_data.pop('timer_preset', None)
        recipe = UserRecipe.objects.create(**validated_data)
        if preset_data:
            # Гарантируем, что тип пресета совпадает с типом рецепта
            preset_data['process_type'] = recipe.process_type
            TimerPreset.objects.create(
                user=recipe.user,
                recipe=recipe,
                **preset_data,
            )
        return recipe

    def update(self, instance, validated_data):
        # Запрещаем менять process_type
        new_process_type = validated_data.get('process_type')
        if new_process_type and new_process_type != instance.process_type:
            raise serializers.ValidationError({
                'process_type': _('Тип процесса нельзя изменить после создания рецепта.')
            })

        preset_data = validated_data.pop('timer_preset', None)
        instance = super().update(instance, validated_data)

        if preset_data is not None:
            existing = getattr(instance, 'timer_preset', None)
            if existing:
                for key, value in preset_data.items():
                    setattr(existing, key, value)
                existing.process_type = instance.process_type
                existing.save()
            else:
                preset_data['process_type'] = instance.process_type
                TimerPreset.objects.create(
                    user=instance.user,
                    recipe=instance,
                    **preset_data,
                )
        return instance

class UserRecipeListSerializer(serializers.ModelSerializer):
    """Лёгкий сериализатор для списка: без вложенного timer_preset."""
    has_timer_preset = serializers.SerializerMethodField()

    class Meta:
        model = UserRecipe
        fields = [
            'id',
            'name',
            'film_name',
            'developer_name',
            'dilution',
            'iso',
            'shot_iso',
            'push_stops',
            'process_type',
            'time_135',
            'time_120',
            'time_sheet',
            'temp_c',
            'notes',
            'has_timer_preset',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields

    def get_has_timer_preset(self, obj):
        # select_related('timer_preset') в get_queryset делает это дешёвым
        return hasattr(obj, 'timer_preset')