"""Compile locale/*/LC_MESSAGES/*.po to .mo in pure Python.

Django's own `compilemessages` needs GNU gettext (msgfmt), which Windows machines
usually lack. This handles what our .po files use: msgctxt, plurals, the header.
"""
import ast
import struct
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand


def read_po(path: Path) -> dict[str, str]:
    entries, cur, field = {}, {}, None

    def flush():
        if "msgid" in cur:
            key = cur["msgid"]
            if "msgid_plural" in cur:
                key += "\0" + cur["msgid_plural"]
                text = "\0".join(cur[k] for k in sorted(cur) if k.startswith("msgstr["))
            else:
                text = cur.get("msgstr", "")
            if "msgctxt" in cur:
                key = cur["msgctxt"] + "\x04" + key
            if text.strip("\0") or key == "":
                entries[key] = text
        cur.clear()

    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            if not line and cur.get("msgstr") is not None:
                pass
            continue
        if line.startswith('"'):
            cur[field] += ast.literal_eval(line)
            continue
        name, _, rest = line.partition(" ")
        if name in ("msgctxt", "msgid") and ("msgstr" in cur or any(k.startswith("msgstr[") for k in cur)):
            flush()
        field = name
        cur[field] = ast.literal_eval(rest)
    flush()
    return entries


def write_mo(entries: dict[str, str], path: Path) -> None:
    keys = sorted(entries)
    ids = [k.encode("utf-8") for k in keys]
    strs = [entries[k].encode("utf-8") for k in keys]
    n = len(keys)
    ids_start = 7 * 4 + 16 * n
    offsets, blob_ids, blob_strs = [], b"", b""
    for i, s in zip(ids, strs):
        offsets.append((len(blob_ids), len(i), len(blob_strs), len(s)))
        blob_ids += i + b"\0"
        blob_strs += s + b"\0"
    strs_start = ids_start + len(blob_ids)
    out = struct.pack("Iiiiiii", 0x950412DE, 0, n, 7 * 4, 7 * 4 + 8 * n, 0, 0)
    out += b"".join(struct.pack("ii", l, ids_start + o) for o, l, _, _ in offsets)
    out += b"".join(struct.pack("ii", l, strs_start + o) for _, _, o, l in offsets)
    path.write_bytes(out + blob_ids + blob_strs)


class Command(BaseCommand):
    help = "Compile .po files in LOCALE_PATHS to .mo (no gettext needed)."

    def handle(self, *args, **opts):
        for root in settings.LOCALE_PATHS:
            for po in sorted(Path(root).glob("*/LC_MESSAGES/*.po")):
                entries = read_po(po)
                write_mo(entries, po.with_suffix(".mo"))
                self.stdout.write(f"{po.relative_to(Path(root).parent)}: {len(entries) - 1} strings")
