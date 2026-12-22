# backend\devchart\signals.py
import logging
import os

from django.contrib.auth import get_user_model
from django.db.models.signals import post_migrate, post_save
from django.dispatch import receiver

from .models import UserRecipe, TimerPreset
from .seed_data import SEED_RECIPES

logger = logging.getLogger(__name__)

User = get_user_model()


@receiver(post_migrate)
def load_initial_data(sender, app_config, verbosity, interactive, **kwargs):
    """Загружает базовые справочники при миграции."""
    if app_config.label != 'devchart':
        return

    # 1. Суперпользователь
    try:
        username = os.environ.get('SUPERUSER_USERNAME')
        password = os.environ.get('SUPERUSER_PWD')
        if username and password and not User.objects.filter(username=username).exists():
            User.objects.create_superuser(username=username, password=password)
            logger.info(f"Created superuser '{username}'")
    except Exception as e:
        logger.error(f"Failed to create superuser: {e}", exc_info=True)


def create_recipe_with_preset(user, seed_data):
    """Создаёт UserRecipe + TimerPreset из одного seed-объекта."""
    data = dict(seed_data)
    timer = data.pop('timer')

    recipe = UserRecipe.objects.create(user=user, **data)
    TimerPreset.objects.create(
        user=user,
        recipe=recipe,
        name=f"{recipe.film_name} + {recipe.developer_name}",
        process_type=recipe.process_type,
        stages=timer['stages'],
        auto_advance=timer.get('auto_advance', False),
        advance_delay=timer.get('advance_delay', 5),
    )
    return recipe


@receiver(post_save, sender=User)
def create_seed_recipes(sender, instance, created, **kwargs):
    """Создаёт 8 базовых рецептов (с пресетами) при регистрации."""
    if not created:
        return
    if UserRecipe.objects.filter(user=instance).exists():
        return
    for seed_data in SEED_RECIPES:
        create_recipe_with_preset(instance, seed_data)