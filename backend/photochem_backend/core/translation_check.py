# backend/photochem_backend/core/translation_check.py
"""Проверка покрытия gettext-строк каталогом .po.

Стандартный ``makemessages`` требует GNU gettext, которого нет на Windows
при локальной разработке. Этот модуль не заменяет извлечение строк, но
ловит главный риск: строку добавили в код/шаблон, а в .po её забыли —
тогда английский интерфейс молча показывал бы русский текст.

Проверяются:
  * литеральные вызовы ``_()`` / ``gettext`` / ``gettext_lazy`` /
    ``ngettext`` / ``pgettext`` в Python (кроме тестов и миграций);
  * ``{% translate %}`` и ``{% blocktranslate %}`` в шаблонах;
  * пустые и fuzzy-переводы в каталоге.
"""
from __future__ import annotations

import ast
import re
from dataclasses import dataclass, field
from pathlib import Path

GETTEXT_FUNCTIONS = {
    '_',
    'gettext',
    'gettext_lazy',
    'gettext_noop',
    'ngettext',
    'ngettext_lazy',
    'pgettext',
    'pgettext_lazy',
}

SKIP_DIRS = {
    '.git',
    '.venv',
    'venv',
    '__pycache__',
    'node_modules',
    'migrations',
    'locale',
    'tools',
    'static',
    'media',
}

SKIP_FILE_PATTERNS = re.compile(
    r'^(tests?\.py|tests?_.*\.py|test_.*\.py)$',
    re.IGNORECASE,
)

TEMPLATE_DIRECTIVE = re.compile(
    r'{%\s*(?:translate|trans)\s+(?:"([^"]*)"|\'([^\']*)\')'
)
BLOCK_TRANSLATE = re.compile(
    r'{%\s*blocktranslate(?:[^%]*)%}(.*?){%\s*endblocktranslate\s*%}',
    re.DOTALL,
)
PLURAL_DIRECTIVE = re.compile(r'{%\s*plural\s*%}')


def normalize_template_text(text: str) -> str:
    """Приводит blocktranslate к виду msgid в .po.

    Django заменяет переменные шаблона на %(name)s и схлопывает пробелы.
    """
    text = re.sub(r'{{\s*(\w+)\s*}}', r'%(\1)s', text)
    return re.sub(r'\s+', ' ', text).strip()


def _iter_files(root: Path, suffix: str):
    for path in root.rglob(f'*{suffix}'):
        parts = {part.lower() for part in path.parts}
        if parts & SKIP_DIRS:
            continue
        if SKIP_FILE_PATTERNS.match(path.name):
            continue
        yield path


def _literal(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    return None


def _called_name(node: ast.Call) -> str | None:
    func = node.func
    if isinstance(func, ast.Name):
        return func.id
    if isinstance(func, ast.Attribute):
        return func.attr
    return None


def collect_python_msgids(root: Path):
    """Возвращает (msgids, dynamic_calls)."""
    msgids: set[str] = set()
    dynamic: list[str] = []

    for path in _iter_files(root, '.py'):
        try:
            tree = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
        except SyntaxError as exc:
            dynamic.append(f'{path}:{exc.lineno}: syntax error: {exc.msg}')
            continue

        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            name = _called_name(node)
            if name not in GETTEXT_FUNCTIONS:
                continue

            if name.startswith('pgettext'):
                indexes = (1,) if len(node.args) > 1 else ()
                if len(node.args) > 1 and _literal(node.args[0]) is None:
                    dynamic.append(f'{path}:{node.lineno}: dynamic msgctxt')
            elif name.startswith('ngettext'):
                indexes = (0, 1)
            else:
                indexes = (0,)

            for index in indexes:
                argument = node.args[index] if len(node.args) > index else None
                value = _literal(argument) if argument is not None else None
                if value is None:
                    dynamic.append(
                        f'{path}:{node.lineno}: non-literal gettext argument'
                    )
                else:
                    msgids.add(value)

    return msgids, dynamic


def collect_template_msgids(root: Path):
    msgids: set[str] = set()

    paths = list(_iter_files(root, '.html'))
    for path in _iter_files(root, '.txt'):
        parts = {part.lower() for part in path.parts}
        if 'templates' in parts:
            paths.append(path)

    for path in paths:
        text = path.read_text(encoding='utf-8')

        for match in TEMPLATE_DIRECTIVE.finditer(text):
            value = match.group(1) if match.group(1) is not None else match.group(2)
            msgids.add(value)

        for match in BLOCK_TRANSLATE.finditer(text):
            body = match.group(1)
            parts = PLURAL_DIRECTIVE.split(body)
            for part in parts:
                value = normalize_template_text(part)
                if value:
                    msgids.add(value)

    return msgids


@dataclass
class PoEntry:
    msgid: str = ''
    msgid_plural: str = ''
    msgctxt: str = ''
    msgstrs: list[str] = field(default_factory=list)
    fuzzy: bool = False
    line: int = 0

    @property
    def key(self) -> tuple[str, str]:
        return (self.msgctxt, self.msgid)

    @property
    def translated(self) -> bool:
        if not self.msgstrs:
            return False
        if self.msgid_plural:
            return all(value for value in self.msgstrs)
        return bool(self.msgstrs[0])


def parse_po(path: Path) -> dict[tuple[str, str], PoEntry]:
    entries: dict[tuple[str, str], PoEntry] = {}
    current = PoEntry()
    section = None
    fuzzy = False

    def flush():
        nonlocal current, section, fuzzy
        if current.msgid and current.msgstrs:
            current.fuzzy = fuzzy
            entries[current.key] = current
        current = PoEntry()
        section = None
        fuzzy = False

    with path.open(encoding='utf-8') as handle:
        for line_number, raw in enumerate(handle, start=1):
            line = raw.strip()
            if not line:
                flush()
                continue
            if line.startswith('#,'):
                fuzzy = 'fuzzy' in line
                continue
            if line.startswith('#'):
                continue

            if line.startswith('msgctxt '):
                current.msgctxt = ast.literal_eval(line[len('msgctxt '):])
                section = 'ctxt'
                current.line = line_number
            elif line.startswith('msgid_plural '):
                current.msgid_plural = ast.literal_eval(line[len('msgid_plural '):])
                section = 'plural'
            elif line.startswith('msgid '):
                if current.msgid and current.msgstrs:
                    flush()
                current.msgid = ast.literal_eval(line[len('msgid '):])
                current.line = line_number
                section = 'id'
            elif line.startswith('msgstr['):
                end = line.index(']')
                index = int(line[len('msgstr['):end])
                while len(current.msgstrs) <= index:
                    current.msgstrs.append('')
                current.msgstrs[index] = ast.literal_eval(line[end + 1:].strip())
                section = 'str'
            elif line.startswith('msgstr '):
                current.msgstrs = [ast.literal_eval(line[len('msgstr '):])]
                section = 'str'
            elif line.startswith('"'):
                chunk = ast.literal_eval(line)
                if section == 'ctxt':
                    current.msgctxt += chunk
                elif section == 'id':
                    current.msgid += chunk
                elif section == 'plural':
                    current.msgid_plural += chunk
                elif section == 'str' and current.msgstrs:
                    current.msgstrs[-1] += chunk

    flush()
    return entries


@dataclass
class TranslationReport:
    missing: list[str] = field(default_factory=list)
    empty: list[str] = field(default_factory=list)
    fuzzy: list[str] = field(default_factory=list)
    obsolete: list[str] = field(default_factory=list)
    dynamic: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not (self.missing or self.empty or self.fuzzy)


def check_translations(
    catalog_path: Path,
    source_root: Path,
    *,
    check_obsolete: bool = True,
) -> TranslationReport:
    source_msgids, dynamic = collect_python_msgids(source_root)
    source_msgids |= collect_template_msgids(source_root)

    entries = parse_po(catalog_path)
    catalog_msgids = set()
    for entry in entries.values():
        catalog_msgids.add(entry.msgid)
        if entry.msgid_plural:
            catalog_msgids.add(entry.msgid_plural)

    report = TranslationReport(dynamic=sorted(dynamic))
    report.missing = sorted(source_msgids - catalog_msgids)

    for entry in entries.values():
        if not entry.translated:
            report.empty.append(f'{entry.msgid!r} (строка {entry.line})')
        if entry.fuzzy:
            report.fuzzy.append(f'{entry.msgid!r} (строка {entry.line})')

    if check_obsolete:
        report.obsolete = sorted(catalog_msgids - source_msgids)

    return report
