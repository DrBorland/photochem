# backend\notifications\signals.py
from django.db.models.signals import post_save
from django.dispatch import receiver
from user.models import UserProfile
from .models import NotificationSettings


@receiver(post_save, sender=UserProfile)
def create_notification_settings(sender, instance, created, **kwargs):
    """Создаёт настройки уведомлений при создании UserProfile."""
    if created:
        NotificationSettings.objects.get_or_create(user_profile=instance)