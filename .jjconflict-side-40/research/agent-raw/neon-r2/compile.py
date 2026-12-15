"""Compiles round neon-r2's verdicts into SUMMARY.md and one self-contained findings.html.

usage: python3 -I -B compile.py <round dir>
"""

import html
import json
import pathlib
import re
import sys

R = pathlib.Path(sys.argv[1])
manifest = json.loads((R / "slices.json").read_text())["slices"]
landings = json.loads((R / "landings.json").read_text()) if (R / "landings.json").exists() else {}


def attempts(d):
    out = []
    for log in sorted(d.rglob("call.log")):
        parts = log.read_text().split()
        if len(parts) >= 4:
            out.append((str(log.parent.relative_to(R)), parts[1], int(parts[2]), float(parts[3])))
    return out


rows, findings = [], []
for m in manifest:
    sid = m["slice_id"]
    d = R / sid
    calls = attempts(d)
    usd = sum(c[3] for c in calls)
    v = json.loads((d / "verdicts.json").read_text()) if (d / "verdicts.json").exists() else {"status": "unverified",
                                                                                                "findings": []}
    counts = {k: sum(1 for f in v["findings"] if f["verdict"] == k) for k in ("PROVED", "DISPROVED", "OPEN")}
    rows.append((sid, m["theme"], v["status"], calls, usd, counts))
    for f in v["findings"]:
        findings.append((sid, m["theme"], f))

total = sum(r[4] for r in rows)
paid_length = [c[3] for r in rows for c in r[3] if c[1] == "length" and c[3] > 0]
unreported = sum(1 for r in rows for c in r[3] if c[3] == 0 and c[1] in ("length", "error"))
estimate = sum(paid_length) / len(paid_length) if paid_length else 0
finish = {}
for r in rows:
    for c in r[3]:
        finish[c[1]] = finish.get(c[1], 0) + 1
verdicts = {k: sum(r[5][k] for r in rows) for k in ("PROVED", "DISPROVED", "OPEN")}


def landing(sid, f):
    return landings.get(f"{sid}#{f['n']}", "")


md = ["# Neon review round neon-r2 (architectural), 2026-12-08", "",
      "Gemini 4 Neon (reasoning effort xhigh, streamed) reviewed grizzle 1ae9e2d0 and its toolchain 436562a4 in "
      f"{len(manifest)} non-overlapping architectural slices (slices.json). Each finding was verified against the code "
      "at main by a Claude subagent: PROVED, DISPROVED or OPEN (each slice's verdicts.md). Every raw request and stream "
      "is kept beside its answer, xz-compressed (request.json.xz, stream.txt.xz); landings.json maps each finding to its fix.", "",
      f"- Calls: {sum(len(r[3]) for r in rows)} ({', '.join(f'{v} {k}' for k, v in sorted(finish.items()))})",
      f"- Findings: {len(findings)}: {verdicts['PROVED']} PROVED, {verdicts['DISPROVED']} DISPROVED, {verdicts['OPEN']} OPEN",
      f"- Spend: ${total:.2f} reported (last usage event of every attempt); {unreported} attempts ended with no usage event "
      f"(empty cut-offs and gateway errors), billed but unreported: at the mean of reported cut-offs (${estimate:.2f}) "
      f"about ${unreported * estimate:.2f} more, about ${total + unreported * estimate:.2f} in all, plus a few split attempts "
      "stopped seconds after launch to resize them (archived beside their slices or in ~/.cache/grizzle/aside).", "",
      "## Slices", "", "| Slice | Theme | Status | Calls | USD | PROVED | DISPROVED | OPEN |", "|---|---|---|---|---|---|---|---|"]
for sid, theme, status, calls, usd, c in rows:
    md.append(f"| [{sid}]({sid}/verdicts.md) | {theme} | {status} | {' '.join(f'{a}:{b}' for a, b, _, _ in calls)} | "
              f"{usd:.2f} | {c['PROVED']} | {c['DISPROVED']} | {c['OPEN']} |")
md += ["", "## PROVED", "", "| Finding | Title | Files | Fix | Landing |", "|---|---|---|---|---|"]
for sid, _, f in findings:
    if f["verdict"] == "PROVED":
        md.append(f"| {sid}#{f['n']} | {f['title']} | {', '.join(f.get('files', []))} | {f.get('fix', '')} | "
                  f"{landing(sid, f)} |")
md += ["", "## OPEN, for Bjorn", ""]
for sid, _, f in findings:
    if f["verdict"] == "OPEN":
        md += [f"### {sid}#{f['n']} {f['title']}", "", f"`{f.get('location', '')}`", "", f.get("options", f.get("evidence", "")), ""]
(R / "SUMMARY.md").write_text("\n".join(md) + "\n")

e = html.escape
color = {"PROVED": "#1a7f37", "DISPROVED": "#6e7781", "OPEN": "#9a6700"}
cards = []
for sid, theme, f in findings:
    land = landing(sid, f)
    body = f.get("options") if f["verdict"] == "OPEN" else f.get("fix") if f["verdict"] == "PROVED" else ""
    cards.append(
        f'<article data-v="{f["verdict"]}"><header><span class="v" style="background:{color[f["verdict"]]}">{f["verdict"]}</span>'
        f'<b>{e(sid)}#{f["n"]}</b> {e(f["title"])}</header><div class="loc">{e(theme)} &middot; <code>{e(f.get("location", ""))}</code></div>'
        f'<p><b>Evidence.</b> {e(f.get("evidence", ""))}</p>'
        + (f'<p><b>{"Fix" if f["verdict"] == "PROVED" else "Options"}.</b> {e(body or "")}</p>' if body else "")
        + (f'<p><b>Landing.</b> {e(land)}</p>' if land else "") + "</article>")
table = "".join(
    f"<tr><td>{e(sid)}</td><td>{e(theme)}</td><td>{e(status)}</td><td>{len(calls)}</td><td>{usd:.2f}</td>"
    f"<td>{c['PROVED']}</td><td>{c['DISPROVED']}</td><td>{c['OPEN']}</td></tr>" for sid, theme, status, calls, usd, c in rows)
page = f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>grizzle Neon review neon-r2</title>
<style>
body{{font:15px/1.5 system-ui,sans-serif;max-width:1100px;margin:2em auto;padding:0 1em;color:#1f2328;background:#fff}}
@media (prefers-color-scheme:dark){{body{{color:#e6edf3;background:#0d1117}}article{{border-color:#30363d!important}}th,td{{border-color:#30363d!important}}}}
table{{border-collapse:collapse;width:100%;font-size:13px}}th,td{{border:1px solid #d0d7de;padding:3px 6px;text-align:left}}
article{{border:1px solid #d0d7de;border-radius:6px;padding:.6em 1em;margin:.8em 0}}.v{{color:#fff;border-radius:4px;padding:1px 6px;margin-right:.5em;font-size:12px}}
.loc{{font-size:13px;opacity:.8}}nav button{{margin-right:.4em}}
</style>
<h1>grizzle Neon review, round neon-r2 (architectural)</h1>
<p>{len(manifest)} slices of grizzle 1ae9e2d0 (toolchain 436562a4); {sum(len(r[3]) for r in rows)} calls; spend ${total:.2f} reported, about ${total + unreported * estimate:.2f} with {unreported} attempts that reported no usage.
{len(findings)} findings: {verdicts['PROVED']} PROVED, {verdicts['DISPROVED']} DISPROVED, {verdicts['OPEN']} OPEN.</p>
<nav><button onclick="f('')">All</button><button onclick="f('PROVED')">PROVED</button><button onclick="f('OPEN')">OPEN</button><button onclick="f('DISPROVED')">DISPROVED</button></nav>
<h2>Findings</h2>{''.join(cards)}
<h2>Slices</h2><table><tr><th>Slice</th><th>Theme</th><th>Status</th><th>Calls</th><th>USD</th><th>PROVED</th><th>DISPROVED</th><th>OPEN</th></tr>{table}</table>
<script>function f(v){{for(const a of document.querySelectorAll('article'))a.style.display=!v||a.dataset.v===v?'':'none'}}</script>
</html>"""
(R / "findings.html").write_text(page)
print(f"{len(findings)} findings {verdicts} ${total:.2f}")
