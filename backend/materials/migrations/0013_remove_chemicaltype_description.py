from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('materials', '0012_seed_extended_chemical_types'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='chemicaltype',
            name='description',
        ),
    ]
