#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
import os
import sys


def main():
    """Run administrative tasks."""
    # Локальный PostgreSQL-пользователь может не иметь права CREATEDB,
    # поэтому по умолчанию тесты идут на SQLite in-memory. Для прогона на
    # PostgreSQL задайте DJANGO_SETTINGS_MODULE или --settings явно.
    if (
        'DJANGO_SETTINGS_MODULE' not in os.environ
        and len(sys.argv) > 1
        and sys.argv[1] == 'test'
    ):
        os.environ['DJANGO_SETTINGS_MODULE'] = 'photochem_backend.settings_test'
    else:
        os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'photochem_backend.settings')
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == '__main__':
    main()
