import django.core.validators
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('knowledge', '0002_copy_gear_data'),
    ]

    operations = [
        migrations.CreateModel(
            name='LabCard',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=100, verbose_name='Название')),
                ('name_key', models.CharField(editable=False, max_length=100)),
                ('notes', models.TextField(blank=True, verbose_name='Заметки')),
                ('rating', models.PositiveSmallIntegerField(blank=True, help_text='Личная оценка от 1 до 5', null=True, validators=[django.core.validators.MinValueValidator(1), django.core.validators.MaxValueValidator(5)], verbose_name='Рейтинг')),
                ('tags', models.JSONField(blank=True, default=list, verbose_name='Теги')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Дата создания')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='Дата обновления')),
                ('address', models.CharField(blank=True, max_length=255, verbose_name='Адрес')),
                ('url', models.URLField(blank=True, max_length=2048, verbose_name='Сайт')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='knowledge_lab_cards', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'verbose_name': 'Лаборатория',
                'verbose_name_plural': 'Лаборатории',
                'ordering': ['name'],
                'constraints': [models.UniqueConstraint(fields=('user', 'name_key'), name='uniq_knowledge_lab_user_name_key')],
            },
        ),
    ]