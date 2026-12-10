"""Builds round neon-cutover: resolves slices.py against a grizzle tree, cuts `path@k/N` subjects into parts at
top-level declarations, refuses overlapping subjects, writes slices.json and each slice's request.json.

usage: python3 -I build.py <grizzle tree> <out dir> <snapshot sha>
"""

import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import slices  # noqa: E402

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
snapshot = sys.argv[3]

TOP = re.compile(r"^(/\*\*|export |function |const |class |interface |type |let |\t/\*\*|\t(static |readonly |private |get |#)?[A-Za-z_#$][\w$]*\s*[(<=:])")


def part(path, k, n):
    """The k-th of n parts of a file, each cut where a top-level declaration (or its doc comment) starts after a blank
    line, nearest the even byte split."""
    lines = (root / path).read_text().split("\n")
    starts = [i for i, l in enumerate(lines) if TOP.match(l) and i > 0 and lines[i - 1].rstrip() in ("", "}", "\t}")]
    total = sum(len(l) + 1 for l in lines)
    offsets = []
    acc = 0
    for l in lines:
        offsets.append(acc)
        acc += len(l) + 1
    cuts = [0]
    for j in range(1, n):
        target = total * j / n
        cuts.append(min(starts, key=lambda i: abs(offsets[i] - target)))
    cuts.append(len(lines))
    a, b = cuts[k - 1], cuts[k]
    return "\n".join(lines[a:b]), a + 1, b, len(lines)


def document(entry):
    if "@" in entry:
        path, spec = entry.split("@")
        k, n = map(int, spec.split("/"))
        text, a, b, total = part(path, k, n)
        label = f"{path} (part {k} of {n}: lines {a} to {b} of {total}; the other parts are reviewed apart)"
        return label, text, len(text.encode())
    text = (root / entry).read_text()
    return entry, text, len(text.encode())


contributing = (root / "CONTRIBUTING.md").read_text().split("\n")


def section(start, stop):
    a = next(i for i, l in enumerate(contributing) if l.startswith(start))
    b = next(i for i, l in enumerate(contributing) if i > a and l.startswith(stop))
    return "\n".join(contributing[a:b]).strip()


standard = (root / ".claude/skills/representation-first/SKILL.md").read_text().strip()
repo_context = (
    "grizzle is a relational compiler and Effect runtime for PostgreSQL 19: TypeScript schemas, laws, roles and "
    "workloads compile to reviewed SQL migrations, proven plans (enforced with pg_plan_advice), lock-ordered READ "
    "COMMITTED writes, live streams, HTTP APIs and typed clients. The excerpts below are the repository's own rules "
    "(CONTRIBUTING.md).\n\n"
    + section("## Layout", "## Development environment")
    + "\n\n"
    + section("## Code rules", "### Settled decisions")
)
settled_contrib = section("### Settled decisions", "### Rejected rules")
extra = [
    "PostgreSQL 19.0 only, stock and unpatched; no other version path. C.UTF-8 collation is assumed everywhere; no locale checks or fallbacks.",
    "Writes run READ COMMITTED, borrow-checked against declared unit advisory locks, in one or two pipelined flights; never SERIALIZABLE, never interactive transactions, no automatic retries of a write.",
    "Plans are proven at compile time and enforced with pg_plan_advice; prepared statements use force_generic_plan. No planner settings, ANALYZE or tuned numbers as fixes; statistics are declared from schema facts.",
    "A keyed read with no index covering its bound columns is an internal compiler error. A checker refusal or ICE is working as intended.",
    "A check provable at compile time (from keys, references, closed content, claims, same-write creation) compiles to no runtime judge at all.",
    "grizzle mints no ids: natural keys and the database clock's instant.",
    "Relations are closed (insert-only) unless declared mutable inside a unit; nothing is ever removed from a closed relation. No nullable columns, no outer joins, no optional values.",
    "Results leaving the database are ordered by result key ascending (C.UTF-8 / numeric); internal steps are unordered.",
    "Text must be NFC: non-NFC text is refused, never rewritten.",
    "The engine has no runtime Effect, no async, no I/O; the adapter (packages/grizzle) does the I/O.",
    "Migrations between versions of a consumer's schema carry the rows a database holds; the installation is live with real content.",
]
settled = settled_contrib + "\n\nFurther closed decisions:\n" + "\n".join("- " + x for x in extra)


def documents(entries):
    return "\n".join(f'  <document path="{label}">\n{text}\n  </document>' for label, text, _ in map(document, entries))


TASK = """<task>
Review ONLY the files inside <subject>. Treat <reference> as context only; do not raise issues on <reference> unless it conflicts with <subject>.

Focus: {focus}

This review hunts defects that a production database holding real content would hit: generated SQL or runtime code that loses, corrupts or misreads stored rows; a lawful write or read that is refused; a role reaching rows or functions outside its grants, or denied ones its statements need; a failure, timeout or concurrent session leaving the database, the migration ledger or a connection in a wrong state; a value changed in transit (text, numeric, bytes, instants). Trace concrete inputs through the code and prefer a specific failing case over a general concern. Rank by consequence: data loss or corruption and security first, then refused lawful work, then the rest.

Guidelines:
- Focus on correctness, invariants, boundaries, concurrency and failure modes; skip style, naming and design preferences.
- Describe proposed changes in words; brief illustrative snippets are fine, but omit full files, schemas, or function implementations.
- Do not re-argue anything in <settled>.
- Identify locations by file and symbol (module, type, function), not line numbers.
- If a point depends on unattached code, state the assumption and the check that decides it rather than guessing.
- Report every real finding; do not pad and do not cap the count.

Output format:
A numbered list of findings, most important first. Frame each finding as a hypothesis to prove or disprove using these fields:
1. **[Short title]** — `path/to/file :: Symbol`
   - **Severity:** data loss/corruption, security, refused lawful work, or other.
   - **Issue:** What is wrong or risky, with the concrete input or sequence that triggers it.
   - **Why:** Which rule, invariant, or principle it violates.
   - **Proposed change:** The change in words.
   - **Check:** The concrete inspection, test, or invariant check for the executor to run to prove or disprove this hypothesis (noting any assumption about unattached code).

No preamble.
</task>"""

manifest = []
owner = {}
for sid, theme, subject, reference, focus in slices.SLICES:
    for p in subject:
        if p in owner:
            sys.exit(f"{p} is the subject of both {owner[p]} and {sid}")
        owner[p] = sid
    ref = [p for p in reference if p not in subject]
    sub_docs = documents(subject)
    sub_bytes = sum(document(p)[2] for p in subject)
    ref_bytes = sum(document(p)[2] for p in ref)
    manifest.append({"slice_id": sid, "theme": theme, "subject_files": subject, "reference_files": ref,
                     "focus": focus, "subject_bytes": sub_bytes, "reference_bytes": ref_bytes})
    parts = [f"<standard>\n{standard}\n</standard>", f"<repo_context>\n{repo_context}\n</repo_context>",
             f"<settled>\n{settled}\n</settled>"]
    if ref:
        parts.append(f'<reference note="CONTEXT ONLY - DO NOT REVIEW">\n{documents(ref)}\n</reference>')
    parts.append(f'<subject note="REVIEW ONLY THESE FILES">\n{sub_docs}\n</subject>')
    parts.append(TASK.format(focus=focus))
    request = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
               "messages": [{"role": "user", "content": "\n\n".join(parts)}]}
    d = out / sid
    d.mkdir(parents=True, exist_ok=True)
    (d / "request.json").write_text(json.dumps(request, ensure_ascii=False))

# A whole file and a part of it are both subjects: refuse.
wholes = {p for p in owner if "@" not in p}
for p in owner:
    if "@" in p and p.split("@")[0] in wholes:
        sys.exit(f"{p} overlaps the whole file's slice {owner[p.split('@')[0]]}")

(out / "slices.json").write_text(json.dumps({"round": "neon-cutover", "snapshot": snapshot, "slices": manifest},
                                            indent="\t") + "\n")
for m in manifest:
    print(f'{m["slice_id"]:24} {len(m["subject_files"]):3} files {m["subject_bytes"]//1024:5} KB subject {m["reference_bytes"]//1024:5} KB ref')
print(len(manifest), "slices")
