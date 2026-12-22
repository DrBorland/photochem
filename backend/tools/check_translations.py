#!/usr/bin/env python
"""Проверка, что все gettext-строки есть в .po (без GNU gettext).

Использование:
    python backend/tools/check_translations.py
    python backend/tools/check_translations.py --catalog backend/locale/en/LC_MESSAGES/django.po
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from photochem_backend.core.translation_check import check_translations  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        '--catalog',
        type=Path,
        default=BACKEND_DIR / 'locale' / 'en' / 'LC_MESSAGES' / 'django.po',
    )
    parser.add_argument('--source', type=Path, default=BACKEND_DIR)
    args = parser.parse_args(argv)

    report = check_translations(args.catalog, args.source)

    if report.missing:
        print('Нет перевода в .po:')
        for msgid in report.missing:
            print(f'  - {msgid!r}')
    if report.empty:
        print('Пустой msgstr:')
        for item in report.empty:
            print(f'  - {item}')
    if report.fuzzy:
        print('Fuzzy-переводы:')
        for item in report.fuzzy:
            print(f'  - {item}')
    if report.obsolete:
        print('Устаревшие строки (можно удалить из .po):')
        for msgid in report.obsolete:
            print(f'  - {msgid!r}')
    if report.dynamic:
        print('Не удалось проверить динамические вызовы:')
        for item in report.dynamic:
            print(f'  - {item}')

    if report.ok:
        print(f'OK: {args.catalog} покрывает все gettext-строки')
        return 0

    print('FAIL: переведите строки выше и повторите проверку')
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
