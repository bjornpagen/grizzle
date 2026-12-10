"""The skill's per-slice supervisor loop for round neon-cutover, one pass: for each slice whose units are done, decide
the next attempt (retry-1 on error, cont-1/cont-2 on a cut-off with text), launch it, and write status.json. A cut-off
with no text is marked split (built by hand). Run repeatedly until every slice is done, partial, error or split.

usage: python3 -I supervise.py <round dir>
"""

import json
import pathlib
import subprocess
import sys

R = pathlib.Path(sys.argv[1])
NEON = "/home/bjorn/.local/bin/neon-call"
CONT = "Continue your answer exactly where it stopped. Do not repeat anything already written; do not restart."


def active(unit):
    return subprocess.run(["systemctl", "--user", "is-active", "--quiet", unit]).returncode == 0


def launch(slice_id, attempt, d):
    unit = f"grizzle-neon-cut-{slice_id}-{attempt}".replace("/", "-")
    subprocess.run(["systemd-run", "--user", "-G", "-q", "-u", unit, "--slice=grizzle.slice",
                    "-p", f"StandardOutput=truncate:{d}/call.log", "--", NEON, str(d)], check=True)


def result(d):
    """(finish, chars, usd) of an attempt, or None while it has no call.log line."""
    log = d / "call.log"
    if not log.exists() or not log.read_text().strip():
        return None
    parts = log.read_text().split()
    return parts[1], int(parts[2]), float(parts[3])


status = {}
total = 0.0
roots = []
for top in sorted(p for p in R.iterdir() if (p / "request.json").exists()):
    roots.append((top.name, top))
    for sp in ("split-a", "split-b", "v2", "v3"):
        if (top / sp / "request.json").exists():
            roots.append((f"{top.name}--{sp}", top / sp))
for s, sd in roots:
    units = [f"grizzle-neon-cut-{s}"] + [f"grizzle-neon-cut-{s}-{a}" for a in ("retry-1", "cont-1", "cont-2")]
    usd = 0.0
    attempts = []
    for name in ("", "retry-1", "cont-1", "cont-2"):
        d = sd / name if name else sd
        r = result(d) if (d / "request.json").exists() else None
        if r:
            usd += r[2]
            attempts.append((name or "base", r))
    usd = sum(result(l.parent)[2] for l in sd.rglob("call.log") if result(l.parent) and (sd.parent != R or not any(x in str(l.relative_to(sd)) for x in ("split-", "v2", "v3"))))
    total += usd
    if any(active(u) for u in units):
        status[s] = {"state": "running", "usd": usd, "attempts": attempts}
        continue
    base = result(sd)
    if base is None:
        status[s] = {"state": "error", "usd": usd, "attempts": attempts, "note": "no call.log"}
        continue
    head = sd
    if base[0] not in ("stop", "length"):
        retry = sd / "retry-1"
        if not (retry / "request.json").exists():
            retry.mkdir(exist_ok=True)
            (retry / "request.json").write_text((sd / "request.json").read_text())
            launch(s, "retry-1", retry)
            status[s] = {"state": "running", "usd": usd, "attempts": attempts}
            continue
        rr = result(retry)
        if rr is None or rr[0] not in ("stop", "length"):
            status[s] = {"state": "error", "usd": usd, "attempts": attempts}
            continue
        head = retry
        base = rr
    if base[0] == "stop" and base[1] > 0:
        status[s] = {"state": "done", "usd": usd, "attempts": attempts, "answer": str(head / "review.md")}
        continue
    if base[1] == 0:
        status[s] = {"state": "split" if sd.parent == R else "exhausted", "usd": usd, "attempts": attempts}
        continue
    # length with text: continuations.
    message0 = json.loads((head / "request.json").read_text())["messages"][0]["content"]
    text = (head / "review.md").read_text()
    state = None
    for k in (1, 2):
        c = head / f"cont-{k}"
        if not (c / "request.json").exists():
            c.mkdir(exist_ok=True)
            req = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
                   "messages": [{"role": "user", "content": message0}, {"role": "assistant", "content": text},
                                {"role": "user", "content": CONT}]}
            (c / "request.json").write_text(json.dumps(req, ensure_ascii=False))
            launch(s, f"cont-{k}", c)
            state = "running"
            break
        cr = result(c)
        if cr is None:
            state = "error"
            break
        more = (c / "review.md").read_text()
        text += more
        if cr[0] == "stop" and cr[1] > 0:
            state = "done"
            break
        if cr[0] != "length" or cr[1] == 0:
            state = "partial"
            break
        state = "partial"  # length with new text: one more continuation (k=2), then stop.
    if state in ("done", "partial"):
        (head / "combined.md").write_text(text)
        status[s] = {"state": state, "usd": usd, "attempts": attempts, "answer": str(head / "combined.md")}
    else:
        status[s] = {"state": state, "usd": usd, "attempts": attempts}

(R / "status.json").write_text(json.dumps({"total_usd": round(total, 2), "slices": status}, indent="\t") + "\n")
counts = {}
for v in status.values():
    counts[v["state"]] = counts.get(v["state"], 0) + 1
print(counts, "usd", round(total, 2))
