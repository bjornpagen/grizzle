"""Compiles round neon-r3's SUMMARY.md and findings.html from slices.json, each slice's verdicts.json, the plan review
and TOP (the ranked fixes). Slices with no verdicts.json yet are listed as pending.

usage: python3 -I compile3.py   (from this folder)
"""

import html
import json
import pathlib

R = pathlib.Path(__file__).parent
slices = json.loads((R / "slices.json").read_text())["slices"]

# The top fixes, ranked by how much each deletes across slices (several slices found the same mechanism twice).
TOP = [
    ("GiST key room is sound", "gistMaxItemSize allows one tuple per page, so a key text beside a range can fail inserts with XX000 (reproduced on PG 19); derive the bound from GiST's split rules and give each column its own index method's width.",
     ["docs-limits#a3", "docs-limits#a5", "docs-limits#a7", "docs-limits#a8"]),
    ("A range CHECK never raises", "The daterange width CHECK raises 22008 on an infinite bound instead of refusing 23514.", ["pub-allen-ranges#10"]),
    ("Public inputs are total records", "Optional properties on public inputs (role options, Db.open's token/attested/verify, DbConfig.verify, the role prefix, records names) become required variants.",
     ["docs-readme#13", "pub-db#8", "pub-db#9", "pub-config#9", "docs-operations#11", "pub-served-login#11", "pub-schema-api#4", "pub-schema-api#5", "pub-schema-api#13"]),
    ("One write outcome", "ApplyOutcome and WriteOutcome joined by a shim become one WriteOutcome; rejections become error reasons.", ["pub-db#5"]),
    ("One way to compare in a rule", "Rules carry a second copy of Logic's comparisons and connectives (r.eq..r.or, rowHelpers); delete it, and r.param beside param.",
     ["pub-laws#1", "pub-compute#13", "pub-laws#6", "pub-laws#9"]),
    ("Witnesses name the constraint's kind", "The kind of a refused constraint is lost between classifier and witness, so the host re-finds it by table scans; query-entry witnesses are projected ad hoc.",
     ["dup-witness#1", "dup-witness#2", "dup-witness#3", "dup-witness#8"]),
    ("A missing token is refused in one place", "Db.open opens a token-context role with no facts while HTTP refuses it; derive a role's credential once at load.", ["docs-access#9", "pub-client-http#6b"]),
    ("explain shows the generic plan", "Public explain reports a custom plan, but every session runs force_generic_plan.", ["pub-db#13"]),
    ("Credential is one variant", "password and bearer are sibling keys; one required credential variant, one neutral credential type, CredentialRefused vs CredentialUnavailable.",
     ["pub-config#1", "pub-config#12", "pub-errors-runtime#5"]),
    ("Runtime errors carry the server's report", "AdviceUnloaded, LawRejected and ParamRejected drop the ServerError; one OpenError serves two entry points; ROLLBACK/BEGIN refusals are flags.",
     ["pub-errors-runtime#6", "pub-errors-runtime#8", "pub-errors-runtime#10"]),
    ("Compile reasons are facts, not prose", "CompileReason's prose escape hatches and KeyRefusal.subject prose become closed unions rendered once.", ["pub-errors-engine#3", "pub-errors-engine#4"]),
    ("The served file is projected once", "The compile builds a runtime role that loading hydrates again; stems and installed names share a type (round 2 dup-served, never landed).",
     ["pub-served-login#1", "pub-served-login#4", "pub-served-login#6", "pub-served-login#7"]),
    ("Workloads are parsed once", "Parsed workloads are thrown away and re-checked downstream (round 2 bnd-program, never landed).",
     ["pub-workload#7", "pub-workload#11", "pub-internal-exports#4", "pub-internal-exports#5", "pub-host-compile#7"]),
    ("cli-generator's library entry is callable", "generate needs unexported brands; retrievalUri never reaches $ref resolution; --check ignores --report.", ["cg-config#1", "cg-config#3", "cg-config#6"]),
    ("Fixes for the CLI come from the reason", "check and generate render the same faults with contradictory fixes; the 'own' sentinel splits each fix.", ["pub-cli-refusals#1", "pub-cli-refusals#2", "pub-cli-refusals#3"]),
    ("Text is NFC, by refusal", "Nothing refuses non-NFC text, and Bjorn's 2026-11-28 ruling is written nowhere.", ["pub-text-fields#10"]),
]

rows, pending, usd = [], [], 0.0
for s in slices:
    sid = s["slice_id"]
    f = R / sid / "verdicts.json"
    if not f.exists():
        pending.append(s)
        continue
    v = json.loads(f.read_text())
    usd += float(v.get("usd") or 0)
    for x in v["findings"]:
        rows.append({**x, "slice": sid, "theme": s["theme"], "status": v["status"]})
plan = (R.parent / "neon-r3-plan" / "verdicts.md")
usd_plan = 0.73

themes = []
for s in slices:
    if s["theme"] not in themes:
        themes.append(s["theme"])


def count(rs, k):
    return sum(1 for r in rs if r["verdict"] == k)


done = len(slices) - len(pending)
P, D, O = count(rows, "PROVED"), count(rows, "DISPROVED"), count(rows, "OPEN")

# SUMMARY.md
md = [f"# Neon round 3 (grizzle 1.1): half-built features and public API", "",
      f"{done} of {len(slices)} slices verified ({len(pending)} pending). Findings: **{P} PROVED**, {D} DISPROVED, {O} OPEN. "
      f"Spend reported: ${usd:.2f} for the slices plus ${usd_plan:.2f} for the 1.1 plan review; empty length calls report no cost.", "",
      "## Top fixes, ranked", ""]
for i, (t, d, refs) in enumerate(TOP, 1):
    md.append(f"{i}. **{t}.** {d} ({', '.join(refs)})")
md += ["", "## By feature area", ""]
for th in themes:
    rs = [r for r in rows if r["theme"] == th]
    md.append(f"### {th}: {count(rs, 'PROVED')} PROVED, {count(rs, 'DISPROVED')} DISPROVED, {count(rs, 'OPEN')} OPEN")
    for r in rs:
        if r["verdict"] != "DISPROVED":
            md.append(f"- {r['verdict']} {r['slice']}#{r['n']}: {r['title']}")
    md.append("")
md += ["## Pending", ""] + [f"- {s['slice_id']} ({s['theme']})" for s in pending] + [""]
(R / "SUMMARY.md").write_text("\n".join(md))

# findings.html
e = html.escape


def finding(r):
    body = r.get("fix") if r["verdict"] == "PROVED" else (r.get("options") if r["verdict"] == "OPEN" else r.get("evidence"))
    return (f'<li class="f {r["verdict"].lower()}"><details><summary><span class="b">{r["verdict"]}</span> <b>{e(r["slice"])}#{e(str(r["n"]))}</b> '
            f'{e(r["title"])}</summary><div class="loc">{e(r.get("location") or "")}</div><div class="fix">{e(body or "")}</div></details></li>')


sections = []
for i, th in enumerate(themes):
    rs = [r for r in rows if r["theme"] == th]
    keep = [r for r in rs if r["verdict"] != "DISPROVED"]
    dis = [r for r in rs if r["verdict"] == "DISPROVED"]
    pend = [s["slice_id"] for s in pending if s["theme"] == th]
    sections.append(
        f'<section><h2>{e(th)} <small>{count(rs, "PROVED")} proved, {count(rs, "DISPROVED")} disproved, {count(rs, "OPEN")} open'
        + (f', pending: {e(", ".join(pend))}' if pend else "") + "</small></h2>"
        + f'<ul>{"".join(finding(r) for r in keep)}</ul>'
        + (f'<details><summary>{len(dis)} disproved</summary><ul>{"".join(finding(r) for r in dis)}</ul></details>' if dis else "")
        + f'<label class="nl">Notes: {e(th)}</label><textarea class="note" data-section="{e(th)}" id="n{i}"></textarea></section>')

top = "".join(f'<li><b>{e(t)}.</b> {e(d)} <span class="refs">{e(", ".join(refs))}</span></li>' for t, d, refs in TOP)
page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>grizzle Neon round 3</title><style>
:root{{color-scheme:light dark;--bg:#fff;--fg:#1b1b1f;--mut:#5f6170;--card:#f5f5f7;--line:#d9d9e0;--pro:#1a7f37;--dis:#8c8c96;--open:#9a6700}}
@media (prefers-color-scheme:dark){{:root{{--bg:#141417;--fg:#e8e8ec;--mut:#a0a2ad;--card:#1e1e23;--line:#33333b;--pro:#4ac26b;--dis:#76767f;--open:#d4a72c}}}}
body{{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;max-width:1000px;margin:2rem auto;padding:0 1rem}}
h1{{font-size:1.5rem;margin:0 0 .25rem}} h2{{font-size:1.1rem;border-bottom:1px solid var(--line);padding-bottom:.25rem}} small{{color:var(--mut);font-weight:400}}
.stats{{display:flex;gap:.75rem;flex-wrap:wrap;margin:1rem 0}} .stat{{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:.5rem .9rem}}
.stat b{{display:block;font-size:1.3rem}} ul{{padding-left:1.1rem}} li{{margin:.4rem 0}} .refs,.loc{{color:var(--mut);font-size:.85em}}
.fix{{font-size:.92em}} .b{{font-size:.72em;font-weight:700;padding:.05rem .35rem;border-radius:4px;border:1px solid currentColor}}
.proved .b{{color:var(--pro)}} .disproved .b{{color:var(--dis)}} .open .b{{color:var(--open)}} details{{margin:.5rem 0}} summary{{cursor:pointer}} section>details>summary{{color:var(--mut)}} li details{{margin:0}}
textarea{{width:100%;min-height:3.5rem;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:.4rem;font:inherit}}
.nl{{display:block;font-size:.85em;color:var(--mut);margin-top:.6rem}} button{{font:inherit;padding:.35rem .8rem;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--fg);cursor:pointer}}
.bar{{position:sticky;top:0;background:var(--bg);padding:.5rem 0;border-bottom:1px solid var(--line);display:flex;gap:.6rem;align-items:center;z-index:1}}
</style></head><body>
<div class="bar"><button id="copy">Copy all notes</button><span id="copied" class="refs"></span></div>
<h1>grizzle Neon round 3: half-built features and public API</h1>
<div class="refs">{done} of {len(slices)} slices verified against main; {len(pending)} pending. Each finding is checked against the real source: PROVED ones are fixed by lanes, OPEN ones are decisions for Bjorn.</div>
<div class="stats"><div class="stat"><b>{P}</b>proved</div><div class="stat"><b>{D}</b>disproved</div><div class="stat"><b>{O}</b>open</div><div class="stat"><b>${usd + usd_plan:.2f}</b>reported spend</div></div>
<section><h2>Top fixes, ranked</h2><ol>{top}</ol><label class="nl">Notes: top fixes</label><textarea class="note" data-section="Top fixes" id="ntop"></textarea></section>
{"".join(sections)}
<script>
const notes=[...document.querySelectorAll('textarea.note')];
for(const t of notes){{t.value=localStorage.getItem('r3-'+t.id)||'';t.addEventListener('input',()=>localStorage.setItem('r3-'+t.id,t.value));}}
document.getElementById('copy').onclick=async()=>{{
 const text=notes.filter(t=>t.value.trim()).map(t=>'## '+t.dataset.section+'\\n'+t.value.trim()).join('\\n\\n');
 try{{await navigator.clipboard.writeText(text);document.getElementById('copied').textContent=text?'Copied.':'No notes yet.';}}
 catch(e){{const a=document.createElement('textarea');a.value=text;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();document.getElementById('copied').textContent='Copied.';}}
}};
</script></body></html>"""
(R / "findings.html").write_text(page)
print(f"{done}/{len(slices)} slices, {P} proved {D} disproved {O} open, ${usd:.2f} + ${usd_plan:.2f}, pending {[s['slice_id'] for s in pending]}")
