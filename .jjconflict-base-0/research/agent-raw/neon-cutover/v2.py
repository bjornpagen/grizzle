"""Round neon-cutover, brief v2: every first call and its split ran out of output on thinking (a bug hunt over a code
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

The setting: a production PostgreSQL database holding real content, served and migrated by this code. Answer each question below about the subject, in order, each on its own:

{questions}

For each question, answer in this form:
Q<n>. **Holds** — one or two sentences naming the mechanism in the subject that keeps it (file and symbol).
or
Q<n>. **Breaks** — `path/to/file :: Symbol`
   - **Severity:** data, security, refused lawful work, or other.
   - **Case:** the input or sequence that triggers it.
   - **Proposed change:** the change in words.
or
Q<n>. **Undecided** — the unattached code it depends on, and what in it decides the answer.

Then, under **Also seen**, one line each for any other defect you noticed while answering (no further search for them).

Do not re-argue anything in <settled>. Identify locations by file and symbol, not line numbers. Describe changes in words; no code beyond a brief snippet. No preamble.
</task>"""

slices = {s[0]: s for s in ns["slices"].SLICES}
for name in names:
    sid, theme, subject, reference, focus = slices[name]
    qs = "\n".join(f"Q{i+1}. {q}" for i, q in enumerate(questions.Q[name]))
    ref = [p for p in reference if p not in subject]
    parts = [f"<standard>\n{ns['standard']}\n</standard>", f"<repo_context>\n{ns['repo_context']}\n</repo_context>",
             f"<settled>\n{ns['settled']}\n</settled>"]
    if ref:
        parts.append(f'<reference note="CONTEXT ONLY - DO NOT REVIEW">\n{ns["documents"](ref)}\n</reference>')
    parts.append(f'<subject note="REVIEW ONLY THESE FILES">\n{ns["documents"](subject)}\n</subject>')
    parts.append(TASK.format(questions=qs))
    d = pathlib.Path(rnd) / name / "v2"
    d.mkdir(parents=True, exist_ok=True)
    req = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
           "messages": [{"role": "user", "content": "\n\n".join(parts)}]}
    (d / "request.json").write_text(json.dumps(req, ensure_ascii=False))
    print(name, len(questions.Q[name]), "questions")
