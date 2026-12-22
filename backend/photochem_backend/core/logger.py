# backend\photochem_backend\core\logger.py
import logging


def get_logger(name):
    """
    Возвращает настроенный логгер для указанного имени
    """
    return logging.getLogger(name)