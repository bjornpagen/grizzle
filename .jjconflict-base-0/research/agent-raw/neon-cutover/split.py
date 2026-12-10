"""Splits each named slice of round neon-cutover once into two sub-slices (split-a, split-b), the skill's recovery for a
cut-off with no text: half the subject each (a file list cut by bytes in order; one file or part cut in two parts at
top-level declarations), the same <standard>, <repo_context> and <settled> blocks, and the round's narrower task.

usage: python3 -I split.py <grizzle tree> <round dir> <snapshot> <slice>...
"""
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
src = (here / "build.py").read_text()
src = src[: src.index("manifest = []")]
tree, rnd, snapshot, *names = sys.argv[1:]
sys.argv = ["build.py", tree, rnd, snapshot]
ns = {"__file__": str(here / "build.py"), "__name__": "split"}
exec(compile(src, "build.py", "exec"), ns)

TASK = """<task>
Review ONLY the files inside <subject>. Treat <reference> as context only; do not raise issues on <reference> unless it conflicts with <subject>.

Focus: {focus}

The setting: a production PostgreSQL database holding real content, served and migrated by this code. Look for defects of these kinds, in this order: stored rows lost, corrupted or misread; a role reaching rows or functions outside its grants, or a secret leaking; a lawful write, read or migration refused or failing; anything else that breaks under real traffic (failure, timeout, concurrency). Each finding is a hypothesis for the executor, who has the whole repository and tools; a short statement of the case that triggers it is enough.

Guidelines:
- Correctness, invariants, boundaries, concurrency and failure modes only; skip style, naming and design preferences.
- Describe proposed changes in words; omit full files or function implementations.
- Do not re-argue anything in <settled>.
- Identify locations by file and symbol (module, type, function), not line numbers.
- If a point depends on unattached code, state the assumption in a sentence.
- Report every real finding; do not pad and do not cap the count.

Output format:
A numbered list of findings, most important first:
1. **[Short title]** — `path/to/file :: Symbol`
   - **Severity:** data, security, refused lawful work, or other.
   - **Issue:** What is wrong, and the case that triggers it.
   - **Proposed change:** The change in words.
   - **Check:** How the executor can decide it.

No preamble.
</task>"""

slices = {s[0]: s for s in ns["slices"].SLICES}
for name in names:
    sid, theme, subject, reference, focus = slices[name]
    if len(subject) == 1:
        e = subject[0]
        if "@" in e:
            path, spec = e.split("@")
            k, n = map(int, spec.split("/"))
            halves = [[f"{path}@{2*k-1}/{2*n}"], [f"{path}@{2*k}/{2*n}"]]
        else:
            halves = [[f"{e}@1/2"], [f"{e}@2/2"]]
    else:
        sizes = [ns["document"](e)[2] for e in subject]
        half, acc, cut = sum(sizes) / 2, 0, 1
        for i, b in enumerate(sizes):
            if acc + b / 2 > half and i > 0:
                cut = i
                break
            acc += b
            cut = i + 1
        cut = min(max(cut, 1), len(subject) - 1)
        halves = [subject[:cut], subject[cut:]]
    for tag, sub in zip("ab", halves):
        ref = [p for p in reference if p not in sub]
        parts = [f"<standard>\n{ns['standard']}\n</standard>", f"<repo_context>\n{ns['repo_context']}\n</repo_context>",
                 f"<settled>\n{ns['settled']}\n</settled>"]
        if ref:
            parts.append(f'<reference note="CONTEXT ONLY - DO NOT REVIEW">\n{ns["documents"](ref)}\n</reference>')
        parts.append(f'<subject note="REVIEW ONLY THESE FILES">\n{ns["documents"](sub)}\n</subject>')
        parts.append(TASK.format(focus=focus))
        d = pathlib.Path(rnd) / name / f"split-{tag}"
        d.mkdir(parents=True, exist_ok=True)
        req = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
               "messages": [{"role": "user", "content": "\n\n".join(parts)}]}
        (d / "request.json").write_text(json.dumps(req, ensure_ascii=False))
        (d / "subject.json").write_text(json.dumps({"subject_files": sub, "reference_files": ref}) + "\n")
        print(name, tag, sum(ns["document"](e)[2] for e in sub) // 1024, "KB", sub)
