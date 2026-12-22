#!/usr/bin/env python
"""Компилятор .po -> .mo без GNU gettext.

Нужен для локальной разработки на Windows (в Docker используется
`python manage.py compilemessages`, там gettext ставится в образ).

Использование:
    python backend/tools/compile_po.py            # все .po в backend/locale
    python backend/tools/compile_po.py path/to/django.po
"""
from __future__ import annotations

import ast
import struct
import sys
from pathlib import Path

MO_MAGIC = 0x950412DE
DEFAULT_HEADER = (
    "Project-Id-Version: photochem\n"
    "MIME-Version: 1.0\n"
    "Content-Type: text/plain; charset=UTF-8\n"
    "Content-Transfer-Encoding: 8bit\n"
    "Plural-Forms: nplurals=2; plural=(n != 1);\n"
)


def parse_po(path: Path) -> dict[str, str]:
    """Читает msgid/msgstr из .po, включая плюрали (msgid_plural).

    Для плюралей ключ каталога — ``msgid\\x00msgid_plural``, значение —
    ``msgstr[0]\\x00msgstr[1]...`` (формат MO / GNU gettext).
    """
    catalog: dict[str, str] = {}
    msgid: str | None = None
    msgid_plural: str | None = None
    msgstrs: list[str] = []
    section: str | None = None

    def flush() -> None:
        nonlocal msgid, msgid_plural, msgstrs, section
        if msgid is not None and msgstrs and msgstrs[0]:
            if msgid_plural is not None:
                catalog[msgid + "\x00" + msgid_plural] = "\x00".join(msgstrs)
            else:
                catalog[msgid] = msgstrs[0]
        msgid = None
        msgid_plural = None
        msgstrs = []
        section = None

    with path.open(encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line:
                flush()
                continue
            if line.startswith("#"):
                continue
            if line.startswith("msgid_plural "):
                msgid_plural = ast.literal_eval(line[len("msgid_plural "):])
                section = "plural"
            elif line.startswith("msgid "):
                if msgid is not None and msgstrs:
                    flush()
                msgid = ast.literal_eval(line[len("msgid "):])
                section = "id"
            elif line.startswith("msgstr["):
                end = line.index("]")
                index = int(line[len("msgstr["):end])
                while len(msgstrs) <= index:
                    msgstrs.append("")
                msgstrs[index] = ast.literal_eval(line[end + 1:].strip())
                section = "str"
            elif line.startswith("msgstr "):
                msgstrs = [ast.literal_eval(line[len("msgstr "):])]
                section = "str"
            elif line.startswith('"'):
                chunk = ast.literal_eval(line)
                if section == "id" and msgid is not None:
                    msgid += chunk
                elif section == "plural" and msgid_plural is not None:
                    msgid_plural += chunk
                elif section == "str" and msgstrs:
                    msgstrs[-1] += chunk
    flush()
    return catalog


def write_mo(catalog: dict[str, str], mo_path: Path, header: str) -> None:
    catalog = {key: value for key, value in catalog.items() if key}
    catalog[""] = header

    keys = sorted(catalog)
    ids = b""
    strs = b""
    offsets: list[tuple[int, int, int, int]] = []
    for key in keys:
        key_bytes = key.encode("utf-8")
        value_bytes = catalog[key].encode("utf-8")
        offsets.append((len(ids), len(key_bytes), len(strs), len(value_bytes)))
        ids += key_bytes + b"\x00"
        strs += value_bytes + b"\x00"

    key_start = 7 * 4 + 16 * len(keys)
    value_start = key_start + len(ids)

    key_offsets: list[int] = []
    value_offsets: list[int] = []
    for id_offset, id_len, str_offset, str_len in offsets:
        # По спецификации MO смещения — абсолютные, от начала файла.
        key_offsets.extend([id_len, id_offset + key_start])
        value_offsets.extend([str_len, str_offset + value_start])

    output = struct.pack(
        "Iiiiiii",
        MO_MAGIC,
        0,
        len(keys),
        7 * 4,
        7 * 4 + len(keys) * 8,
        0,
        0,
    )
    output += struct.pack("i" * len(key_offsets), *key_offsets)
    output += struct.pack("i" * len(value_offsets), *value_offsets)
    output += ids
    output += strs

    mo_path.write_bytes(output)


def compile_po(po_path: Path) -> Path:
    catalog = parse_po(po_path)
    header = DEFAULT_HEADER
    if "Language: " not in header:
        language = po_path.parent.parent.name
        header = f"Language: {language}\n" + header
    mo_path = po_path.with_suffix(".mo")
    write_mo(catalog, mo_path, header)
    return mo_path


def main(argv: list[str]) -> int:
    if len(argv) > 1:
        targets = [Path(arg) for arg in argv[1:]]
    else:
        root = Path(__file__).resolve().parent.parent / "locale"
        targets = sorted(root.glob("*/LC_MESSAGES/*.po"))

    if not targets:
        print("No .po files found")
        return 1

    for po_path in targets:
        mo_path = compile_po(po_path)
        print(f"{po_path} -> {mo_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
