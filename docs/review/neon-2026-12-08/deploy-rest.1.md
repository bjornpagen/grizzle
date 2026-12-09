# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 1 of 4)

Call `deploy-rest.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `docs/operations.md`

## Findings (verbatim)

1. **Missing source attachments for call 1 of 4 (`packages/engine/src/deploy/{diff/plan.ts,phases/files.ts,ledger/*,render/*,snapshot/*}`).**
   - **Defect:** Only four attachments were included in this call: `AGENTS.md`, `SKILL.md`, the manifest of `packages/engine/src/deploy`, and `docs/operations.md`. Zero `.ts` source files from `packages/engine/src/deploy` were attached (`diff/plan.ts`, `phases/files.ts`, `ledger/{decide,layout,ledger}.ts`, `render/{advise,filed,folder,generate,markers,naming,parts,sources,sql,variables}.ts`, `snapshot/{build,objects,read,recorded,served,types,violation}.ts` are all absent).
   - **Why it matters:** A representation-first code review cannot inspect types, discriminated unions, control flow, or implementation bugs without the source files; guessing symbols or defects from filenames and docs would fabricate findings.
   - **Concrete change:** Fix the review-batching script that assembled call 1 of 4 so the `.ts` source files for migration plan, ledger, rendering, and snapshots are actually attached (not only `docs/operations.md`), and re-run this call.

2. **Self-contradiction on `GRANT TEMPORARY ON DATABASE` and `:"DBNAME"` in `docs/operations.md` (`## Migrations` → `### Names come from your code` → **Two installations on one cluster** vs `## Deploying` → **Privileges** and **Migrations are downtime**).**
   - **Defect:** `docs/operations.md` states two mutually exclusive contracts for `TEMPORARY` database privileges and role-owned temporary tables:
     - Under **Two installations on one cluster**: *"the drafted SQL names each role by its variable, `:"keys__dashboard"`, and the current database, which a `GRANT TEMPORARY ON DATABASE` names, by `:"DBNAME"`, as psql writes them"*.
     - Under **Deploying → Privileges**: *"No role or login is granted `TEMPORARY`: a write's carriers travel in its transaction's settings. The drift check judges each role's and login's own `TEMPORARY` grant exactly, none; `PUBLIC`'s, which PostgreSQL gives every database, is the database owner's, which grizzle neither relies on nor revokes."*
     - Relatedly, **Deploying → Migrations are downtime** still justifies terminating sessions before `DROP ROLE` with *"a temporary table one of the role's transactions made stands until its session ends"*, which also describes the superseded temp-table carrier design rather than transaction settings.
   - **Why it matters:** Violates the page's own rule (*"A claim here that the code contradicts is a bug of this page, fixed here"*) and the hard-cutover rule. If write carriers cut over to transaction settings and drift now rejects any `TEMPORARY` grant on a role or login, drafted SQL cannot emit `GRANT TEMPORARY ON DATABASE`. It also flags a likely incomplete cutover in the unattached code: if `GRANT TEMPORARY ON DATABASE` was the sole consumer of `:"DBNAME"`, then `:"DBNAME"` handling (to check in `packages/engine/src/deploy/render/variables.ts`, `packages/engine/src/deploy/diff/privileges.ts`, and `packages/engine/src/deploy/ledger/ledger.ts` once attached) is dead code kept for a deleted feature.
   - **Concrete change:**
     - In `docs/operations.md` (**Two installations on one cluster**), delete the claim `and the current database, which a GRANT TEMPORARY ON DATABASE names, by :"DBNAME"` (replacing it only if another real statement in `deploy/` still substitutes `:"DBNAME"`, or deleting `:"DBNAME"` from both the contract and `render/variables.ts` / `ledger/ledger.ts` if nothing emits it).
     - In `docs/operations.md` (**Deploying → Migrations are downtime** and **A migration role that owns the database**), replace *"a temporary table one of the role's transactions made"* with the actual reason a session could hold a temporary object of a dropped role (e.g., an out-of-band session creating one under `PUBLIC`'s `TEMPORARY` privilege), or—if the session-termination mechanism itself only existed for the old temp-table carriers and cannot be reached under grizzle's own sessions—re-evaluate deleting it once the source files are attached.
     - **Deletes / prevents:** Deletes contradictory contract text and (pending source inspection of `render/variables.ts` and `ledger/ledger.ts`) any leftover `:"DBNAME"` variable-substitution branch, preventing consumers and agents from writing migrations or drift expectations against a `GRANT TEMPORARY ON DATABASE` that `grizzle drift` now refuses.
