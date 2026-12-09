"""Builds round neon-r3: resolves slices.py against the grizzle tree at its snapshot (and the toolchain at the commit
grizzle pins), refuses overlapping subjects, writes slices.json and each slice's request.json.

usage: python3 -I build.py <grizzle tree> <toolchain tree> <out dir>
"""

import glob
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import slices  # noqa: E402

root = pathlib.Path(sys.argv[1])
toolchain = pathlib.Path(sys.argv[2])
out = pathlib.Path(sys.argv[3])
TC = "vendor/toolchain/"


def disk(path):
    return toolchain / path[len(TC):] if path.startswith(TC) else root / path


def resolve(patterns):
    files = []
    for pattern in patterns:
        base = toolchain if pattern.startswith(TC) else root
        rel = pattern[len(TC):] if pattern.startswith(TC) else pattern
        hits = sorted(glob.glob(str(base / rel), recursive=True))
        hits = [h for h in hits if not h.endswith((".test.ts", ".fixtures.ts", ".test.tsx")) and "/node_modules/" not in h]
        if not hits:
            sys.exit(f"no file matches {pattern}")
        for h in hits:
            p = str(pathlib.Path(h).relative_to(base))
            p = TC + p if pattern.startswith(TC) else p
            if p not in files:
                files.append(p)
    return files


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
    "Writes run READ COMMITTED, borrow-checked against declared unit advisory locks, in one or two pipelined flights; never SERIALIZABLE, never interactive transactions, no automatic retries.",
    "Plans are proven at compile time and enforced with pg_plan_advice; prepared statements use force_generic_plan. No planner settings, ANALYZE or tuned numbers as fixes; statistics are declared from schema facts.",
    "A keyed read with no index covering its bound columns is an internal compiler error. A checker refusal or ICE is working as intended: the fix is in the generator, never a looser check.",
    "A check provable at compile time (from keys, references, closed content, claims, same-write creation) compiles to no runtime judge at all.",
    "grizzle mints no ids: natural keys and the database clock's instant; serial and uuidv7 are refused.",
    "Relations are closed (insert-only) unless declared mutable inside a unit; nothing is ever removed from a closed relation. No nullable columns, no outer joins.",
    "Results leaving the database are ordered by result key ascending; internal steps are unordered.",
    "Text must be NFC: non-NFC text is refused (and checked in the database), never rewritten.",
    "Effect Schema never runs in packages/*/src (only `import type` passes); parsing at the boundary means grizzle's own parsers and admission passes, and for files grizzle writes, core/format.ts. The engine has no runtime Effect, no async, no I/O.",
    "No backwards compatibility anywhere: public API changes are acceptable (consumers are submodule users and fix their own code); one code path, no shims, aliases, options or transitional forms.",
    "Authoring uses `import * as g` star imports and PostgreSQL's own type names (g.int8, g.float8).",
    "Every test case is a search (properties over generated spaces, never hand-picked example lists); tests that never caught a bug are deleted; mutation testing judges tests.",
]
settled = settled_contrib + "\n\nFurther closed decisions:\n" + "\n".join("- " + x for x in extra)


def documents(paths):
    return "\n".join(
        f'  <document path="{p}">\n{disk(p).read_text()}\n  </document>' for p in paths
    )


TASK = """<task>
Review ONLY the files inside <subject>. Treat <reference> as context only; do not raise issues on <reference> unless it conflicts with <subject>.

Focus: {focus}

This review is about feature design: look for half-built or duplicated features (two mechanisms for one concept, options or parameters that exist for one case, special cases a better representation would delete, documentation that promises more than the code does) and for public API surface that would push a consumer into a workaround. Look across module boundaries and at each feature as a whole, not at line-level defects.

Guidelines:
- Focus on feature design, representation, public API shape, invariants and boundaries; skip style and formatting nitpicks.
- Describe proposed changes in words; brief illustrative snippets are fine, but omit full files, schemas, or function implementations.
- Do not re-argue anything in <settled>.
- Identify locations by file and symbol (module, type, function), not line numbers.
- If a point depends on unattached code, state the assumption and the check that decides it rather than guessing.
- Report every real finding; do not pad and do not cap the count.

Output format:
A numbered list of findings, most important first. Frame each finding as a hypothesis to prove or disprove using these fields:
1. **[Short title]** — `path/to/file :: Symbol`
   - **Issue:** What is wrong or risky.
   - **Why:** Which rule, invariant, or principle it violates.
   - **Proposed change:** The change in words.
   - **Check:** The concrete inspection, test, or invariant check for the executor to run to prove or disprove this hypothesis (noting any assumption about unattached code).

No preamble.
</task>"""

explicit = {}
for sid, _, subject, _, _ in slices.SLICES:
    for pattern in subject:
        if not any(c in pattern for c in "*?["):
            explicit[pattern] = sid

manifest = []
owner = {}
for sid, theme, subject, reference, focus in slices.SLICES:
    sub = [p for p in resolve(subject) if explicit.get(p, sid) == sid]
    ref = [p for p in resolve(reference) if p not in sub] if reference else []
    for p in sub:
        if p in owner:
            sys.exit(f"{p} is the subject of both {owner[p]} and {sid}")
        owner[p] = sid
    sub_bytes = sum(disk(p).stat().st_size for p in sub)
    ref_bytes = sum(disk(p).stat().st_size for p in ref)
    manifest.append({"slice_id": sid, "theme": theme, "subject_files": sub, "reference_files": ref, "focus": focus,
                     "subject_bytes": sub_bytes, "reference_bytes": ref_bytes})
    parts = [f"<standard>\n{standard}\n</standard>", f"<repo_context>\n{repo_context}\n</repo_context>",
             f"<settled>\n{settled}\n</settled>"]
    if ref:
        parts.append(f'<reference note="CONTEXT ONLY - DO NOT REVIEW">\n{documents(ref)}\n</reference>')
    parts.append(f'<subject note="REVIEW ONLY THESE FILES">\n{documents(sub)}\n</subject>')
    parts.append(TASK.format(focus=focus))
    request = {"model": "gemini-group/gemini-4-neon", "reasoning_effort": "xhigh", "stream": True,
               "messages": [{"role": "user", "content": "\n\n".join(parts)}]}
    d = out / sid
    d.mkdir(parents=True, exist_ok=True)
    (d / "request.json").write_text(json.dumps(request, ensure_ascii=False))

(out / "slices.json").write_text(json.dumps({"round": "neon-r3", "snapshot": sys.argv[4] if len(sys.argv) > 4 else "",
                                             "slices": manifest}, indent="\t") + "\n")
for m in manifest:
    print(f'{m["slice_id"]:22} {len(m["subject_files"]):3} files {m["subject_bytes"]//1024:5} KB subject {m["reference_bytes"]//1024:5} KB ref')
