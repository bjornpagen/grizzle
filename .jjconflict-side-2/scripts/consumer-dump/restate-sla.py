# restate-sla.py <file>: every g.login(base, "name", roles, { connections, ... }) in <file> that states no sla gains one,
# after its connections: qti-pie's provisional sla for that login where qti-pie has sent one (SLAS, each twice the
# measured local worst server time, a load login's plus its batch's bytes at a 100 Mbit/s floor; qti-pie, 2026-12-11),
# else PLACEHOLDER_MILLIS, which is NOT a measurement: it only makes the copy compile, and moves only the two role
# settings the sla installs. An sla bounds a login's worst single call, never a percentile.
import re, sys

SLAS = {
    "timeback_reader_app": 16_413,
    "timeback_writer_app": 26_894,
    "timeback_metadata_app": 1_617_215,
    "timeback_loader_app": 46_869,
}
PLACEHOLDER_MILLIS = 600_000

p = sys.argv[1]
s = open(p).read()
out = []
last = 0
for m in re.finditer(r'g\.login\(\s*\w+\s*,\s*"([^"]+)"', s):
    window = s[m.end():m.end() + 800]
    c = re.search(r"connections: [^,\n]+,", window)
    if c is None or "sla:" in window[:c.end() + 60]:
        continue
    millis = SLAS.get(m.group(1), PLACEHOLDER_MILLIS)
    at = m.end() + c.end()
    out += [s[last:at], f" sla: {{ millis: {millis} }},"]
    last = at
out.append(s[last:])
open(p, "w").write("".join(out))
