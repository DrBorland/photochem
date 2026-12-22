# backend/knowledge/serializers.py
from django.utils.translation import gettext as _
from django.utils.translation import gettext_lazy
from rest_framework import serializers

from .models import (
    Camera,
    DeveloperCard,
    FilmCard,
    LabCard,
    Lens,
    normalize_knowledge_name,
)


class KnowledgeSerializerMixin:
    """Общая проверка названия, тегов и рейтинга для карточек базы знаний."""

    duplicate_message = None

    def validate_name(self, value):
        name = (value or '').strip()
        if not name:
            raise serializers.ValidationError(_('Название не может быть пустым'))

        model = self.Meta.model
        user = self.context['request'].user
        queryset = model.objects.filter(
            user=user, name_key=normalize_knowledge_name(name)
        )
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError(self.duplicate_message)
        return name

    def validate_tags(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError(_('Теги должны быть списком'))
        cleaned = []
        seen = set()
        for item in value:
            tag = str(item).strip()
            if not tag:
                continue
            key = tag.casefold()
            if key in seen:
                continue
            seen.add(key)
            cleaned.append(tag[:50])
        return cleaned


class CameraSerializer(KnowledgeSerializerMixin, serializers.ModelSerializer):
    duplicate_message = gettext_lazy('Такая камера уже есть в базе знаний')

    class Meta:
        model = Camera
        fields = [
            'id',
            'name',
            'brand',
            'format',
            'mount',
            'years',
            'serial_number',
            'status',
            'condition',
            'purchase_date',
            'purchase_price',
            'notes',
            'rating',
            'tags',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class LensSerializer(KnowledgeSerializerMixin, serializers.ModelSerializer):
    duplicate_message = gettext_lazy('Такой объектив уже есть в базе знаний')

    class Meta:
        model = Lens
        fields = [
            'id',
            'name',
            'brand',
            'mount',
            'years',
            'lens_type',
            'focal_min',
            'focal_max',
            'aperture_min',
            'aperture_max',
            'serial_number',
            'status',
            'condition',
            'purchase_date',
            'purchase_price',
            'notes',
            'rating',
            'tags',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class DeveloperCardSerializer(
    KnowledgeSerializerMixin, serializers.ModelSerializer
):
    duplicate_message = gettext_lazy('Такой проявитель уже есть в базе знаний')

    class Meta:
        model = DeveloperCard
        fields = [
            'id',
            'name',
            'notes',
            'rating',
            'tags',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class LabCardSerializer(KnowledgeSerializerMixin, serializers.ModelSerializer):
    duplicate_message = gettext_lazy('Такая лаборатория уже есть в базе знаний')

    class Meta:
        model = LabCard
        fields = [
            'id',
            'name',
            'address',
            'url',
            'notes',
            'rating',
            'tags',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class FilmCardSerializer(KnowledgeSerializerMixin, serializers.ModelSerializer):
    duplicate_message = gettext_lazy('Такая плёнка уже есть в базе знаний')

    class Meta:
        model = FilmCard
        fields = [
            'id',
            'name',
            'iso',
            'color_type',
            'film_type',
            'notes',
            'rating',
            'tags',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']
