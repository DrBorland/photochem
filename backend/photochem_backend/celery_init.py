# backend\photochem_backend\celery_init.py
import logging
import os

from celery import Celery

logger = logging.getLogger(__name__)


def setup_celery():
    """Принудительная настройка Celery app для Django"""
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'photochem_backend.settings')
    
    app = Celery('photochem_backend')
    app.config_from_object('django.conf:settings', namespace='CELERY')
    
    # ПРИНУДИТЕЛЬНО задаем настройки
    from django.conf import settings
    app.conf.broker_url = settings.REDIS_URL
    app.conf.result_backend = settings.REDIS_URL
    app.conf.broker_connection_retry_on_startup = True
    
    logger.info(f"[celery] broker: {app.conf.broker_url}")
    
    return app

# Создаем глобальный app
celery_app = setup_celery()