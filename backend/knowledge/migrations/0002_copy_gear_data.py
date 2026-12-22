from django.core.management.color import no_style
from django.db import migrations


def copy_gear_to_knowledge(apps, schema_editor):
    db = schema_editor.connection.alias
    OldCamera = apps.get_model('gear', 'Camera')
    OldLens = apps.get_model('gear', 'Lens')
    NewCamera = apps.get_model('knowledge', 'Camera')
    NewLens = apps.get_model('knowledge', 'Lens')

    camera_fields = [
        'user_id', 'name', 'name_key', 'brand', 'mount', 'years',
        'serial_number', 'status', 'condition', 'purchase_date',
        'purchase_price', 'notes', 'format',
    ]
    for old in OldCamera.objects.using(db).all():
        payload = {field: getattr(old, field) for field in camera_fields}
        created = NewCamera.objects.using(db).create(id=old.id, **payload)
        NewCamera.objects.using(db).filter(pk=created.pk).update(
            created_at=old.created_at, updated_at=old.updated_at
        )

    lens_fields = [
        'user_id', 'name', 'name_key', 'brand', 'mount', 'years',
        'serial_number', 'status', 'condition', 'purchase_date',
        'purchase_price', 'notes', 'lens_type', 'focal_min', 'focal_max',
        'aperture_min', 'aperture_max',
    ]
    for old in OldLens.objects.using(db).all():
        payload = {field: getattr(old, field) for field in lens_fields}
        created = NewLens.objects.using(db).create(id=old.id, **payload)
        NewLens.objects.using(db).filter(pk=created.pk).update(
            created_at=old.created_at, updated_at=old.updated_at
        )

    # После явных id нужно сдвинуть последовательности (важно для Postgres).
    for model in (NewCamera, NewLens):
        statements = schema_editor.connection.ops.sequence_reset_sql(
            no_style(), [model]
        )
        with schema_editor.connection.cursor() as cursor:
            for statement in statements:
                cursor.execute(statement)


class Migration(migrations.Migration):

    dependencies = [
        ('knowledge', '0001_initial'),
        ('gear', '0004_lens_aperture_min'),
    ]

    operations = [
        migrations.RunPython(copy_gear_to_knowledge, migrations.RunPython.noop),
    ]
