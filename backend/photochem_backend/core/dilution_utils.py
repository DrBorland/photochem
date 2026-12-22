# backend\photochem_backend\core\dilution_utils.py
"""Нормализация пропорций смешивания.

Принимаем ``1:100`` и ``1+100``, компонентов может быть 2+:
``1+1+50``. Канон для отображения/экспорта — через ``+``.
``stock`` и произвольный текст не переписываем.
"""
import re

_RATIO_RE = re.compile(
    r'^\d+(?:[.,]\d+)?(?:\s*[+:]\s*\d+(?:[.,]\d+)?)+$'
)


def normalize_dilution(value):
    if value is None:
        return ''
    text = ' '.join(str(value).strip().split())
    if not text:
        return ''
    if not _RATIO_RE.match(text):
        return text
    parts = re.split(r'\s*[+:]\s*', text)
    return '+'.join(part.replace(',', '.') for part in parts)


def format_dilution(value, fallback=''):
    return normalize_dilution(value) or fallback
