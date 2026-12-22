# backend\devchart\apps.py
from django.apps import AppConfig


class DevchartConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'devchart'

    def ready(self):
        import devchart.signals