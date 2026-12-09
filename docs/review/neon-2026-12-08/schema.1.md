# Neon review: the schema model: relations, representability, worlds (call 1 of 4)

Call `schema.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `docs/limits.md`

## Findings (verbatim)

No source files were attached to this prompt, so a code review of `packages/engine/src/schema` cannot be performed yet.

**Attachments received:**

1. `AGENTS.md` (settled decisions)

> **Verdict: REJECTED**. schema.1 reviewed no source: Neon got only AGENTS.md, SKILL.md, a manifest and docs/limits.md, and its numbered items list those attachments (docs/review/neon-2026-12-08/schema.1.md). There is no claim about code to triage. At `docs/review/neon-2026-12-08/schema.1.md`.

> **Status:** wrong — no finding: the call carried no source, and the item names an attachment Neon received.

2. `SKILL.md` (representation-first standard; `sources.md` not attached)

> **Verdict: REJECTED**. schema.1 reviewed no source: Neon got only AGENTS.md, SKILL.md, a manifest and docs/limits.md, and its numbered items list those attachments (docs/review/neon-2026-12-08/schema.1.md). There is no claim about code to triage. At `docs/review/neon-2026-12-08/schema.1.md`.

> **Status:** wrong — no finding: the call carried no source, and the item names an attachment Neon received.

3. Manifest of `packages/engine/src/schema` (27 filenames and byte sizes only)

> **Verdict: REJECTED**. schema.1 reviewed no source: Neon got only AGENTS.md, SKILL.md, a manifest and docs/limits.md, and its numbered items list those attachments (docs/review/neon-2026-12-08/schema.1.md). There is no claim about code to triage. At `docs/review/neon-2026-12-08/schema.1.md`.

> **Status:** wrong — no finding: the call carried no source, and the item names an attachment Neon received.

4. `docs/limits.md`

**Missing:**
- All TypeScript source files for call 1 of 4 — notably `packages/engine/src/schema/relation.ts`, `packages/engine/src/schema/representability.ts`, and `packages/engine/src/schema/world.ts` (plus any supporting files in `packages/engine/src/schema/` or contract docs such as `docs/schema.md` that were meant to be included).

Re-send with the source files attached (check whether the prompt assembler stopped or truncated after Attachment 4) and I will run the cutover review against the actual code and symbols.

> **Verdict: REJECTED**. schema.1 reviewed no source: Neon got only AGENTS.md, SKILL.md, a manifest and docs/limits.md, and its numbered items list those attachments (docs/review/neon-2026-12-08/schema.1.md). There is no claim about code to triage. At `docs/review/neon-2026-12-08/schema.1.md`.

> **Status:** wrong — no finding: the call carried no source, and the item names an attachment Neon received.
