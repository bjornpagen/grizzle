#!/usr/bin/env python3
"""restate-text.py <file>...: a qti-pie source in the spelling grizzle R3-TEXT (neon-r3 pub-text-fields#1, #4) takes:
g.str.bytes(N, X) as g.str.and(g.str.bytes(N), X), g.lexical(T) as g.str.matches(g.lexicalForm(T)), and
g.numericTextMaxBytes as its value, 16384. Each call's arguments are read by balanced parentheses, so an argument that
is itself a call is kept whole. Prints each file it rewrote; exits 1 where an old spelling is left."""
import re, sys

def args_end(s, i):
    """The index of the parenthesis closing the one at s[i], and the top-level comma positions inside."""
    depth = 0
    commas = []
    j = i
    quote = None
    while j < len(s):
        c = s[j]
        if quote:
            if c == "\\":
                j += 2
                continue
            if c == quote:
                quote = None
        elif c in "\"'`":
            quote = c
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth == 0:
                return j, commas
        elif c == "," and depth == 1:
            commas.append(j)
        j += 1
    raise ValueError("unbalanced call")

def rewrite(s, name, make):
    out = []
    i = 0
    while True:
        k = s.find(name + "(", i)
        if k < 0:
            out.append(s[i:])
            return "".join(out)
        open_at = k + len(name)
        close, commas = args_end(s, open_at)
        inner = s[open_at + 1 : close]
        parts = []
        last = open_at + 1
        for c in commas:
            parts.append(s[last:c])
            last = c + 1
        parts.append(s[last:close])
        replaced = make([rewrite(p, name, make) for p in parts])
        out.append(s[i:k])
        out.append(replaced if replaced is not None else s[k : close + 1])
        i = close + 1

def bytes_call(parts):
    if len(parts) != 2:
        return None
    n, x = parts[0].strip(), parts[1].strip().rstrip(",").strip()
    return f"g.str.and(g.str.bytes({n}), {x})"

def lexical_call(parts):
    return f"g.str.matches(g.lexicalForm({','.join(parts).strip()}))"

def old_forms(s):
    """The old spellings `s` still writes: a g.str.bytes call of two arguments, g.lexical and g.numericTextMaxBytes."""
    found = []
    i = 0
    while (k := s.find("g.str.bytes(", i)) >= 0:
        close, commas = args_end(s, k + len("g.str.bytes"))
        if commas:
            found.append("g.str.bytes(N, x)")
            break
        i = close + 1
    if re.search(r"\bg\.lexical\(", s):
        found.append("g.lexical(T)")
    if re.search(r"\bg\.numericTextMaxBytes\b", s):
        found.append("g.numericTextMaxBytes")
    return found

failed = False
for path in sys.argv[1:]:
    s = open(path).read()
    t = rewrite(s, "g.str.bytes", bytes_call)
    t = rewrite(t, "g.lexical", lexical_call)
    t = re.sub(r"\bg\.numericTextMaxBytes\b", "16384", t)
    if t != s:
        open(path, "w").write(t)
        print(f"restated {path}: str.and(str.bytes(N), x), str.matches(lexicalForm(T)), 16384")
    if old_forms(t):
        print(f"RESTATE-FAILED: {path} still writes {', '.join(old_forms(t))}", file=sys.stderr)
        failed = True
sys.exit(1 if failed else 0)
