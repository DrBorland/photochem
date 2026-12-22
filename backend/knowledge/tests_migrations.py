# backend/knowledge/tests_migrations.py
from datetime import date, datetime, timezone
from decimal import Decimal

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class GearDataMigrationTests(TransactionTestCase):
    """Миграция gear -> knowledge сохраняет id, поля и временные метки."""

    def test_copies_camera_and_lens_into_knowledge(self):
        executor = MigrationExecutor(connection)
        executor.migrate(
            [('gear', '0004_lens_aperture_min'), ('knowledge', '0001_initial')]
        )
        old_apps = executor.loader.project_state(
            [('gear', '0004_lens_aperture_min'), ('knowledge', '0001_initial')]
        ).apps

        OldUser = old_apps.get_model('auth', 'User')
        user = OldUser.objects.create(username='migration-user')
        OldCamera = old_apps.get_model('gear', 'Camera')
        OldLens = old_apps.get_model('gear', 'Lens')

        camera = OldCamera.objects.create(
            id=42,
            user_id=user.id,
            name='Nikon FM2',
            name_key='nikon fm2',
            brand='Nikon',
            format='135',
            mount='Nikon F',
            years='1982–2001',
            serial_number='N-1',
            status='in_use',
            condition='good',
            purchase_date=date(2020, 1, 2),
            purchase_price=Decimal('14500.00'),
            notes='Обслужена',
        )
        lens = OldLens.objects.create(
            id=77,
            user_id=user.id,
            name='Nikkor 50/1.4',
            name_key='nikkor 50/1.4',
            brand='Nikon',
            mount='Nikon F',
            years='1981–1995',
            lens_type='prime',
            focal_min=50,
            focal_max=50,
            aperture_max=Decimal('1.4'),
            status='borrowed',
            condition='excellent',
            purchase_price=Decimal('9200.00'),
            notes='Основной',
        )
        created_at = datetime(2024, 5, 6, 7, 8, 9, tzinfo=timezone.utc)
        updated_at = datetime(2025, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
        OldCamera.objects.filter(pk=camera.pk).update(
            created_at=created_at, updated_at=updated_at
        )
        OldLens.objects.filter(pk=lens.pk).update(
            created_at=created_at, updated_at=updated_at
        )

        executor = MigrationExecutor(connection)
        executor.migrate([('gear', '0005_delete_camera_lens')])
        new_apps = executor.loader.project_state(
            [('gear', '0005_delete_camera_lens')]
        ).apps
        NewCamera = new_apps.get_model('knowledge', 'Camera')
        NewLens = new_apps.get_model('knowledge', 'Lens')

        new_camera = NewCamera.objects.get(pk=42)
        self.assertEqual(new_camera.name, 'Nikon FM2')
        self.assertEqual(new_camera.name_key, 'nikon fm2')
        self.assertEqual(new_camera.brand, 'Nikon')
        self.assertEqual(new_camera.format, '135')
        self.assertEqual(new_camera.mount, 'Nikon F')
        self.assertEqual(new_camera.years, '1982–2001')
        self.assertEqual(new_camera.serial_number, 'N-1')
        self.assertEqual(new_camera.status, 'in_use')
        self.assertEqual(new_camera.condition, 'good')
        self.assertEqual(new_camera.purchase_date, date(2020, 1, 2))
        self.assertEqual(new_camera.purchase_price, Decimal('14500.00'))
        self.assertEqual(new_camera.notes, 'Обслужена')
        self.assertEqual(new_camera.created_at, created_at)
        self.assertEqual(new_camera.updated_at, updated_at)
        self.assertEqual(new_camera.rating, None)
        self.assertEqual(new_camera.tags, [])

        new_lens = NewLens.objects.get(pk=77)
        self.assertEqual(new_lens.name, 'Nikkor 50/1.4')
        self.assertEqual(new_lens.lens_type, 'prime')
        self.assertEqual(new_lens.focal_min, 50)
        self.assertEqual(new_lens.focal_max, 50)
        self.assertEqual(new_lens.aperture_max, Decimal('1.4'))
        self.assertEqual(new_lens.status, 'borrowed')
        self.assertEqual(new_lens.purchase_price, Decimal('9200.00'))
        self.assertEqual(new_lens.notes, 'Основной')
        self.assertEqual(new_lens.created_at, created_at)

        # Возвращаем тестовую БД к последним миграциям.
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
