# backend\scans\serializers.py
from rest_framework import serializers
from photochem_backend.core.dilution_utils import normalize_dilution
from .models import Scan, ScanDraft


class ScanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Scan
        fields = [
            'id',
            'catalog_number',
            'scan_date',
            'location',
            'camera',
            'lenses',
            'film',
            'film_format',
            'frames',
            'ei',
            'development_type',
            'developer',
            'dilution',
            'development_time',
            'lab_name',
            'comments',
            'link',
            'created_at',
            'updated_at'
        ]
        read_only_fields = ['catalog_number', 'user', 'created_at', 'updated_at']
        extra_kwargs = {
            'film_format': {'required': False},
            'frames': {'required': False},
            'ei': {'required': False},
            'developer': {'required': False},
            'development_time': {'required': False},
            'lab_name': {'required': False},
            'lenses': {'required': False},
            'camera': {'required': False},
            'comments': {'required': False},
            'link': {'required': False}
        }

    def validate_dilution(self, value):
        return normalize_dilution(value)


class ScanDraftSerializer(serializers.ModelSerializer):
    """Черновик скана: та же запись, что и скан, но без номера листа."""

    class Meta:
        model = ScanDraft
        fields = [
            'id',
            'scan_date',
            'location',
            'camera',
            'lenses',
            'film',
            'film_format',
            'frames',
            'ei',
            'development_type',
            'developer',
            'dilution',
            'development_time',
            'lab_name',
            'comments',
            'link',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['user', 'created_at', 'updated_at']
        extra_kwargs = {
            # Черновик может быть неполным: обязательны только дата и плёнка.
            'location': {'required': False},
            'camera': {'required': False},
            'lenses': {'required': False},
            'film_format': {'required': False},
            'frames': {'required': False},
            'ei': {'required': False},
            'development_type': {'required': False},
            'developer': {'required': False},
            'dilution': {'required': False},
            'development_time': {'required': False},
            'lab_name': {'required': False},
            'comments': {'required': False},
            'link': {'required': False},
        }

    def validate_dilution(self, value):
        return normalize_dilution(value)
