# Neon design review of the format crossing (lane C-FORMAT, 2026-12-09): verdicts

Call: stop, 23,535 chars, $0.84. Verified against the code at main 0e8d61fd/5b7a8c95.

| # | Finding | Verdict | Disposition |
|---|---------|---------|-------------|
| 1 | Untyped JSON steps; implicit `to`; trusted cast after a step | PROVED in part | LANDED: every crossing states `to`, and crossing.test.ts holds the chain (each `to` the next `from`, the last formatOf.snapshot), so a shape move with no crossing fails. DEFER: typed historical layouts Layout_k checked by recordShapeOf; the crossed record is still trusted after the step, guarded by the crossing property (handoff c-format.md). |
| 2 | meta.json crossing collides with the ledger's recorded meta digests and fresh replays | PROVED | DEFER, fail-closed: crossing.test.ts refuses any meta.json shape move (every crossing's `meta` is formatOf.meta). A meta step needs its own design (applied folders read by digest, or a checkpoint). docs/open-work.md. |
| 3 | A ledger runtime-ABI change cannot ride an ordinary migration folder | PROVED (the runner writes the ledger by its own statements before and during the folder) | DEFER: no in-flight bump changes the ledger (dca4d587's `started` predates the baseline 95f9bdfb). docs/open-work.md. |
| 4 | Crossing inside generate tolerates two formats; a separate `grizzle cross` | OPEN | Kept generate-only (main approved): generate is the one reader of an older format, every other command refuses it. The alternative (one explicit command that refuses the current format) is recorded for Bjorn. |
| 5 | Property gaps: retired constructs never drawn, no fresh replay of the crossed directory, single hop, ledger rows, worktree rot | PROVED | The crossing property (release gate) must draw old-pin constructs, start from every crossing, replay the crossed directory from empty, and compare user rows only. handoff c-format.md. |
| 6 | Zero-diff crossings strand the fence | DISPROVED | deploy/render/generate.ts draftChange drafts a folder whenever the fingerprints differ, steps or none; equal fingerprints write the files again (cli/generate.ts rewritten, `crossed` always). manifest.test.ts "a crossed draft" witnesses the equal case. |
| 7 | Rewriting theory could mask catalog diffs | DISPROVED for the landed steps | Steps rewrite the theory's compute spellings only; manifest statements stay as installed, and the diff compares manifest objects. |
| 8 | Old-seal verification freezes the canonical codec | PROVED as a constraint | Recorded: snapshotSealAt digests under the old format's domain with today's canonical writer; a canonical-format change must cross by its own step. docs/open-work.md. |
| 9 | Refusal texts advise purge for newer formats; multi-hop pins; partial folders | PROVED (9.1) | LANDED: the format fix no longer advises a purge for an installation holding data, and names a newer grizzle. 9.2/9.3 to the option-attachment step and the property. |
