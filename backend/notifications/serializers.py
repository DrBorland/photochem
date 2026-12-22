# backend\notifications\serializers.py
from rest_framework import serializers
from .models import NotificationSettings


class NotificationSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationSettings
        fields = [
            'enable_all_notifications',
            'notify_film_spent',
            'notify_chemical_spent',
            'digest_enabled',
            'digest_frequency',
            'digest_time',
            'digest_weekday',
            'digest_include_films',
            'digest_include_chemicals',
            'digest_include_value',
            'digest_include_attention',
            'notify_new_users',
            'notify_startup',
        ]
        extra_kwargs = {
            'digest_time': {'required': False},
        }