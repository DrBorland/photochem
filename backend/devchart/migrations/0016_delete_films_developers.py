from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('devchart', '0015_userrecipe_push'),
    ]

    operations = [
        migrations.DeleteModel(name='Films',),
        migrations.DeleteModel(name='Developers'),
    ]
