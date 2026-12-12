"""Generates packages/text/src/regex/ctype.generated.ts from a dump of Aurora's PostgreSQL (PG 18.4, libc, its
database default en_US.UTF-8 under glibc 2.26-59.amzn2) classifying every code point as its regex engine reads it:

    python3 -I scripts/gen/ctype/generate.py <dump>

The dump is psql's unaligned output of the query QTI-service's ctype/classes2.sql runs: a header, then per code point
c (1 to U+10FFFF, the surrogates aside) the fields c, lower, upper (lower(chr(c)) and upper(chr(c)), each one code
point, written raw, a tab or a newline among them), then alnum alpha digit space upper_c lower_c punct print graph cntrl
xdigit blank w d s (chr(c) ~ '[[:alnum:]]' and so on, `\\w` `\\d` `\\s`), then self (chr(c) ~* chr(c)), up_by_low and
low_by_up (upper(chr(c)) ~* '[c]' and lower's; empty for ] \\ ^ - [), each t or f. The dump is the server's word, read
at the boundary as untrusted input by a cursor over its text (lower and upper are one code point each, whatever it
is; a noncharacter past the BMP is written empty, and read as its own case where its ~* answers say so): any other
shape stops the generation, and so does a dump that misses a code point, a \\w that is not [[:alnum:]_],
a \\d or \\s that is not its class, or a `~*` that reads a character other than as its lower and upper case.
"""

import pathlib
import sys

CLASSES = ["alnum", "alpha", "digit", "space", "upper_c", "lower_c", "punct", "print", "graph", "cntrl", "xdigit", "blank"]
POSIX = {"upper_c": "upper", "lower_c": "lower"}
FLAGS = [*CLASSES, "w", "d", "s", "self", "up_by_low", "low_by_up"]
HEADER = ["c", "lower", "upper", *FLAGS]
BRACKET_SPECIALS = {ord(c) for c in "]\\^-["}
EVERY = 0x10FFFF - 0x800
# The noncharacters U+nFFFE and U+nFFFF past the BMP, whose lower() and upper() the dump holds empty: psql writes no
# text for them. Read as their own case, which the dump's ~* answers confirm (self t, in no class).
NONCHARACTERS = {(plane << 16) | low for plane in range(1, 17) for low in (0xFFFE, 0xFFFF)}


def b36(n: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        n, r = divmod(n, 36)
        out = digits[r] + out
        if n == 0:
            return out


def parse(path: str):
    with open(path, encoding="utf-8", newline="") as dump:
        text = dump.read()
    head, sep, rest = text.partition("\n")
    if head.split("\t") != HEADER or sep != "\n":
        raise SystemExit(f"{path}: the header is {HEADER}")
    pos = 0
    rows = {}
    expected = 1
    while pos < len(rest):
        tab = rest.find("\t", pos)
        digits = rest[pos:tab]
        if tab < 0 or not digits.isascii() or not digits.isdigit():
            raise SystemExit(f"{path}: a row's code point at offset {pos}")
        c = int(digits)
        if c != expected:
            raise SystemExit(f"{path}: code point {expected} next, read {c}")
        expected = c + 1 if c + 1 != 0xD800 else 0xE000
        pos = tab + 1
        if c in NONCHARACTERS and rest[pos : pos + 2] == "\t\t":
            lower = upper = c
            pos += 2
            unread = True
        else:
            lower = ord(rest[pos])
            if rest[pos + 1] != "\t":
                raise SystemExit(f"{path}: lower({c}) is one code point")
            upper = ord(rest[pos + 2])
            if rest[pos + 3] != "\t":
                raise SystemExit(f"{path}: upper({c}) is one code point")
            pos += 4
            unread = False
        end = rest.find("\n", pos)
        if end < 0:
            raise SystemExit(f"{path}: row {c} ends in a newline")
        fields = rest[pos:end].split("\t")
        pos = end + 1
        if len(fields) != len(FLAGS):
            raise SystemExit(f"{path}: row {c} holds {len(FLAGS)} flags")
        flags = {}
        for name, value in zip(FLAGS, fields):
            nullable = name in ("up_by_low", "low_by_up") and c in BRACKET_SPECIALS
            if value not in ("t", "f") and not (nullable and value == ""):
                raise SystemExit(f"{path}: flag {name} of {c} is t or f: {value!r}")
            flags[name] = value
        if unread and (flags["self"] != "t" or any(flags[k] == "t" for k in CLASSES)):
            raise SystemExit(f"{path}: noncharacter {c} of no case maps is in no class and matches itself under ~*")
        rows[c] = (lower, upper, flags)
    if len(rows) != EVERY or expected != 0x110000:
        raise SystemExit(f"{path}: every code point but NUL and the surrogates, read {len(rows)}")
    return rows


def checked(path: str, rows) -> None:
    for c, (lower, upper, f) in rows.items():
        alnum = f["alnum"] == "t"
        if (f["w"] == "t") != (alnum or c == 0x5F):
            raise SystemExit(f"{path}: \\w of {c} is [[:alnum:]_]")
        if f["d"] != f["digit"] or f["s"] != f["space"]:
            raise SystemExit(f"{path}: \\d and \\s of {c} are [[:digit:]] and [[:space:]]")
        if (f["self"] == "t") != (c in (lower, upper)):
            raise SystemExit(f"{path}: chr({c}) ~* itself exactly where it is its lower or upper case")
        for name in ("up_by_low", "low_by_up"):
            if f[name] == "f":
                raise SystemExit(f"{path}: {name} of {c}: a bracket's character holds its cases")


def intervals(points) -> str:
    out = []
    lo = hi = None
    for p in sorted(points):
        if lo is not None and p == hi + 1:
            hi = p
            continue
        if lo is not None:
            out.append(f"{b36(lo)}-{b36(hi)}")
        lo = hi = p
    if lo is not None:
        out.append(f"{b36(lo)}-{b36(hi)}")
    return ",".join(out)


def deltas(maps) -> str:
    out = []
    start = count = delta = 0
    for c, d in sorted(maps):
        if count and c == start + count and d == delta:
            count += 1
            continue
        if count:
            out.append(f"{b36(start)}:{b36(count)}:{'-' if delta < 0 else ''}{b36(abs(delta))}")
        start, count, delta = c, 1, d
    if count:
        out.append(f"{b36(start)}:{b36(count)}:{'-' if delta < 0 else ''}{b36(abs(delta))}")
    return ",".join(out)


def source(rows) -> str:
    classes = ",\n".join(
        f'\t\t{POSIX.get(k, k)}: "{intervals(c for c, (_, _, f) in rows.items() if f[k] == "t")}"' for k in CLASSES
    )
    lower = deltas((c, lo - c) for c, (lo, _, _) in rows.items() if lo != c)
    upper = deltas((c, up - c) for c, (_, up, _) in rows.items() if up != c)
    return f'''\tclasses: {{
{classes}
\t}},
\tlower: "{lower}",
\tupper: "{upper}"'''


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 -I scripts/gen/ctype/generate.py <dump>")
    rows = parse(sys.argv[1])
    checked(sys.argv[1], rows)
    body = f'''/**
 * Aurora's PostgreSQL (PG 18.4, libc) classifying every code point as its regex engine reads it under its database
 * default, en_US.UTF-8 of glibc 2.26-59.amzn2, the ctype every TimeBack `~` filter ran under, generated by
 * `python3 -I scripts/gen/ctype/generate.py <dump>` from that server's answers: each POSIX class's members as intervals
 * `lo-hi`, and the code points lower() and upper() change as runs `start:count:delta`, each base 36, joined by commas.
 * Do not edit: regenerate it.
 */

/** The classes and case maps (see the header). */
export const enUsRuns = {{
{source(rows)}
}} as const
'''
    target = pathlib.Path(__file__).resolve().parents[3] / "packages/text/src/regex/ctype.generated.ts"
    target.write_text(body, encoding="utf-8")


main()
