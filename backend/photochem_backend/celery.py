# backend\photochem_backend\celery.py
from .celery_init import celery_app

celery_app.autodiscover_tasks()