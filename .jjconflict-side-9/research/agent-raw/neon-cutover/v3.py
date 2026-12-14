"""Round neon-cutover, brief v3 (invariants, R3-style whole-subject framing): every first call and its split ran out of output on thinking (a bug hunt over a code
slice is an unbounded judgment), so each slice is asked a fixed list of questions (questions.py), each answered on its
own: the subject keeps the property, or breaks it with the case that triggers it. Same subject, reference and fixed
blocks as build.py.

usage: python3 -I v2.py <grizzle tree> <round dir> <snapshot> <slice>...   (writes <round>/<slice>/v2/request.json)
"""
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
src = (here / "build.py").read_text()
src = src[: src.index("manifest = []")]
tree, rnd, snapshot, *names = sys.argv[1:]
sys.argv = ["build.py", tree, rnd, snapshot]
ns = {"__file__": str(here / "build.py"), "__name__": "v2"}
exec(compile(src, "build.py", "exec"), ns)
sys.path.insert(0, str(here))
import questions  # noqa: E402

TASK = """<task>
Review ONLY the files inside <subject>. Treat <reference> as context only.

Focus: {focus}

The setting: a production PostgreSQL database holding real content, served and migrated by this code. Look at the subject as a whole, at its representations and boundaries, not at line-by-line control flow: name the invariants it relies on for the focus above that are not enforced by construction (by its types, or by one owner that every path goes through), and for each, what breaks when it does not hold. Rank by consequence: stored rows lost or corrupted and access across roles first, then lawful work refused, then the rest.

Guidelines:
- Invariants, representations, boundaries, concurrency and failure modes; skip style, naming and line-level nitpicks.
- Describe proposed changes in words; omit full files or function implementations.
- Do not re-argue anything in <settled>.
- Identify locations by file and symbol (module, type, function), not line numbers.
- If a point depends on unattached code, state the assumption in a sentence.
- Report every real finding; do not pad and do not cap the count.

Output format:
A numbered list of findings, most important first:
1. **[Short title]** — `path/to/file :: Symbol`
   - **Severity:** data, security, refused lawful work, or other.
   - **Invariant:** what the subject relies on, and where.
   - **Breaks when:** the case in which it does not hold, and what follows.
   - **Proposed change:** the representation change in words.

No preamble.
</task>"""

slices = {s[0]: s for s in ns["slices"].SLICES}
for name in names:
    sid, theme, subject, reference, focus = slices[name]
    ref = [p for p in reference if p not in subject]
    parts = [f"<standard>\n{ns['standard']}\n</standard>", f"<repo_context>\n{ns['repo_context']}\n</repo_context>",
             f"<settled>\n{ns['settled']}\n</settled>"]
    if ref:
        parts.append(f'<reference note="CONTEXT ONLY - DO NOT REVIEW">\n{ns["documents"](ref)}\n</reference>')
    parts.append(f'<subject note="REVIEW ONLY THESE FILES">\n{ns["documents"](subject)}\n</subject>')
    parts.append(TASK.format(focus=focus))
    d = pathlib.Path(rnd) / name / "v3"
    d.mkdir(parents=True, exist_ok=True)
    req = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
           "messages": [{"role": "user", "content": "\n\n".join(parts)}]}
    (d / "request.json").write_text(json.dumps(req, ensure_ascii=False))
    print(name, "v3")
