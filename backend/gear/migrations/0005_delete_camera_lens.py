from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('gear', '0004_lens_aperture_min'),
        ('knowledge', '0002_copy_gear_data'),
    ]

    operations = [
        migrations.DeleteModel(name='Camera'),
        migrations.DeleteModel(name='Lens'),
    ]
