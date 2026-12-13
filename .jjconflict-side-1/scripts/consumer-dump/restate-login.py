# restate-login.py <file> <count>: every g.login(base, name, roles[, { workload }]) call in <file> states
# { connections: <count>, workload } (grizzle CONN-LIMIT: a login's options are required and state its limit).
import re, sys
p, count = sys.argv[1], sys.argv[2]
s = open(p).read()
pat = re.compile(r"(?:(?<=[^A-Za-z0-9_.])|^)g\.login\(", re.M)
def scan_args(s, i):
    depth = 0; args = []; start = i; j = i
    while j < len(s):
        c = s[j]
        if c in "\"'`":
            q = c; j += 1
            while j < len(s) and s[j] != q:
                if s[j] == "\\": j += 1
                j += 1
        elif s.startswith("//", j): j = s.index("\n", j); continue
        elif s.startswith("/*", j): j = s.index("*/", j) + 2; continue
        elif c in "([{": depth += 1
        elif c in ")]}":
            if depth == 0:
                if s[start:j].strip(): args.append((start, j))
                return args
            depth -= 1
        elif c == "," and depth == 0:
            args.append((start, j)); start = j + 1
        j += 1
    sys.exit(f"unparsed g.login in {p}")
out = []; last = 0
for m in pat.finditer(s):
    args = scan_args(s, m.end())
    texts = [s[a:b].strip() for a, b in args]
    if len(texts) == 3:
        b = args[2][1]; out += [s[last:b], f", {{ connections: {count}, workload: [] }}"]; last = b
    elif len(texts) == 4 and texts[3].startswith("{") and "connections" not in texts[3]:
        k = s.index("{", args[3][0]); out += [s[last:k + 1], f" connections: {count},"]; last = k + 1
    elif len(texts) == 4 and "connections" in texts[3]:
        pass
    else:
        sys.exit(f"RESTATE-FAILED: {p}: g.login of {len(texts)} arguments")
out.append(s[last:])
open(p, "w").write("".join(out))
