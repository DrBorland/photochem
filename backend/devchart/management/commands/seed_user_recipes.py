# backend\devchart\management\commands\seed_user_recipes.py
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from devchart.models import UserRecipe
from devchart.seed_data import SEED_RECIPES
from devchart.signals import create_recipe_with_preset

User = get_user_model()


class Command(BaseCommand):
    help = (
        'Ручной бэкфилл: создаёт недостающие базовые рецепты (с пресетами). '
        'Не запускается при старте/деплое — новые пользователи получают '
        'рецепты автоматически при регистрации, а удалённые не возвращаются.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--user', type=str,
            help='Только для конкретного пользователя (username)',
        )

    def handle(self, *args, **options):
        username = options.get('user')

        if username:
            users = User.objects.filter(username=username)
            if not users.exists():
                self.stdout.write(
                    self.style.ERROR(f'Пользователь "{username}" не найден')
                )
                return
        else:
            users = User.objects.all()

        created_recipes = 0
        skipped_recipes = 0

        for user in users:
            existing_names = set(
                UserRecipe.objects.filter(user=user).values_list('name', flat=True)
            )
            user_created = 0
            user_skipped = 0

            for seed_data in SEED_RECIPES:
                if seed_data['name'] in existing_names:
                    user_skipped += 1
                    continue
                with transaction.atomic():
                    create_recipe_with_preset(user, seed_data)
                user_created += 1

            created_recipes += user_created
            skipped_recipes += user_skipped

            if user_created or user_skipped:
                self.stdout.write(
                    f"  {user.username}: +{user_created}, пропущено {user_skipped}"
                )

        self.stdout.write(self.style.SUCCESS(
            f'Готово. Создано: {created_recipes}, пропущено (уже были): {skipped_recipes}'
        ))