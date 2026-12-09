# Neon review: served reads, routes and access (call 1 of 3)

Call `served.1`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `docs/access.md`

## Findings (verbatim)

**Missing attachments:** None of the 21 `.ts` source files listed in Attachment 3 (`packages/engine/src/served/*.ts`, `packages/engine/src/logical/*.ts`, `packages/engine/src/deploy/admission/*.ts`) were attached to this prompt—only `AGENTS.md`, `SKILL.md`, the manifest, and `docs/access.md` are present. Re-run call 1 of 3 with the intended source files attached to review the TypeScript implementation; the findings below cover only verifiable defects in the one attached contract file (`docs/access.md`).

1. **`docs/access.md` (`<details> Exactly what a role holds` and `## Direct SQL access` SQLSTATE `42501` table): stale role-level `insert` model directly contradicts per-entry `insert`/`write` and family-owner `UPDATE` rules.**
   - **Why it matters:** `docs/access.md` is the cited contract (`test/unit/dev/references.test.ts`), and these sections contradict `## Permissions` (`role`) and `Roles` (`A role that writes a family's member`) in four concrete ways so no implementation can satisfy the page as written:
     1. `Exactly what a role holds` bullet 6 says *"A role that states `insert` holds the same, less every UPDATE and DELETE: SELECT and INSERT on each table it writes, and column SELECT alone on a family's owner."* That treats `insert` as a role-wide mode instead of a per-entry list, contradicting any mixed role carrying both `insert` and `write` (including every full role via `wholeWritesOf(S)` and the explicit rule *"So one role puts an open table and inserts into closed ones in one commit, holding UPDATE and DELETE on the open table alone"*).
     2. Bullet 6's *"column SELECT alone on a family's owner"* directly contradicts `Roles` and the doc's own `metering` example (`role(Credits, "metering", wholeEntriesOf(Credits), { insert: ["Debit"] })`): a closed member in `insert` with a mutable owner **must** hold column `UPDATE` on the owner's drawn count and accumulated ends.
     3. Bullet 5 (*"On the owner of a family whose member it writes: … and, when the owner is mutable, column UPDATE on that family's count and ends"*) fails to exclude an **open** member listed under `insert`, which `Roles` says holds no `UPDATE` on the owner (*"holds nothing of the owner beyond its reads"*).
     4. Bullets 3 and 4 grant `DELETE` unconditionally and guard only `UPDATE` with *"when the table is mutable"*, even though a closed table is refused under `write` (`writeClosed`) and cannot be deleted through any role (`42501`), while a mutable table in `insert` holds neither `UPDATE` nor `DELETE`.
     5. `## Direct SQL access` row 2 repeats the same role-wide error: *"an UPDATE or a DELETE through a role that states `insert`"* instead of on an entry in the role's `insert` list.
   - **Concrete change:** Partition the table and owner bullets in `Exactly what a role holds` directly by entry mode (`write` vs `insert`) and delete the contradicting role-wide override bullet 6:
     - **Whole-table entry in `write`** (always `mutable`): `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
     - **Whole-table entry in `insert`**: `SELECT`, `INSERT` (no `UPDATE`, no `DELETE`).
     - **Query entry in `write`** (always `mutable`): column `SELECT` and `INSERT` on every column, column `UPDATE` on each of the entry's columns outside every key that no claim fixes directly, and `DELETE`; never table-level `SELECT`, `INSERT`, or `UPDATE`.
     - **Query entry in `insert`**: column `SELECT` and `INSERT` on every column; never `UPDATE`, `DELETE`, or table-level `SELECT` or `INSERT`.
     - **Owner of a family whose member the role writes**: column `SELECT` on what grizzle reads of the owner to fill the family (its key, its count and ends, and the fields its members copy); and, when the owner is `mutable` and the role writes the member in full (a closed member in `insert` or an open member in `write`), column `UPDATE` on that family's count and ends; nothing else of the owner unless `write` lists the owner.
     - In `## Direct SQL access` (`42501` row 2): change *"an UPDATE or a DELETE through a role that states `insert`"* to *"an UPDATE or a DELETE on an entry of the role's `insert` list"*.
   - **What it deletes / prevents:** Deletes the stale role-wide `insert` override branch in the spec and prevents drift between `deploy/admission/roles.ts` grant generation, its tests, and the documented privilege matrix for mixed roles and closed-member families.

2. **`docs/access.md` (`Queries for a role are written over the role` and `### Writing through a role`): omit `insert`, contradicting `## Permissions` (`role`) and `RoleRefused`.**
   - **Why it matters:** Two sections still describe writable role entries as if `write` were the only write list:
     - `Queries for a role are written over the role` states: *"`query(MemberBlog)` and `ChangeSet.empty(MemberBlog)` see only what `member` does, write only the entries in its `write` list, and match only the contexts it declares."* That excludes every entry in `insert` (every closed table and every insert-only open table).
     - `### Writing through a role` states: *"A query entry in `write` is writable when it has one rule…"* and *"A `write` naming any other query entry is `RoleRefused` (`writeUnwritable`), with the reason."* That contradicts `Roles` (`RoleRefused`), which specifies *"an `insert` or a `write` naming … an unwritable query entry"*, and contradicts `writeClosed`: a query entry over a closed table can **only** appear in `insert`, never in `write`, yet it must satisfy the same writability rules (`writeUnwritable`, including `filterReadsFamily` and `keyHoldsFamily`).
   - **Concrete change:**
     - In `Queries for a role are written over the role`: state that `ChangeSet.empty(role)` writes only the entries in the role's `insert` (inserts only) and `write` lists.
     - In `### Writing through a role`: change *"A query entry in `write` is writable when…"* and *"A `write` naming any other query entry is `RoleRefused` (`writeUnwritable`)"* to *"A query entry in `insert` or `write`…"* and *"An `insert` or `write` naming any other query entry…"*, while scoping the `put`/`delete`/column-`UPDATE` bullets specifically to `write`.
   - **What it deletes / prevents:** Eliminates an internal contract contradiction that would otherwise imply query entries under `insert` bypass `writeUnwritable` validation or cannot be targeted by `ChangeSet.empty(role)`.

3. **`docs/access.md` (`### The scope of a role` — "What a scope is not" — and `## Security model` — "A role's scope is its programs' meaning"): claim a scoped role holds every (unit) table whole, contradicting scoped query entries.**
   - **Why it matters:** Both sections state as an unconditional fact:
     - `### The scope of a role`: *"What a scope is not: a PostgreSQL view or policy. **The role holds every table whole**, so a direct SQL session as the role reads every row; a scope binds what the role's programs mean."*
     - `## Security model`: *"No view or policy holds it: **the role holds the unit's tables whole**, so a raw SQL session as the role reads every row…"*
     Yet `### The scope of a role` itself requires whole entries only for the **owner query's** tables (*"The owner reads … each a table the role holds whole"*), explicitly covers query entries on scoped roles (*"and every query entry's view"*; *"whole or through a query entry"*), and `### Writing through a role` explicitly specifies *"An entry over a member of a unit the role's scope binds is held to the world too"*. For a scoped role holding a query entry over a unit member (or any other table), PostgreSQL **does** enforce that query entry's security-barrier view and RLS policy in direct SQL—it only omits any view or policy for the scope itself.
   - **Concrete change:** Rewrite both sentences to state the actual PostgreSQL invariant: a scope installs no PostgreSQL view or policy of its own; in direct SQL, PostgreSQL enforces only the role's declared entries (reading whole every table the role holds whole, and enforcing any query entry's security-barrier view and RLS policy), never the scope's unit restriction.
   - **What it deletes / prevents:** Removes a false security-model claim that contradicts scoped query-entry behavior in direct SQL and in `deploy/admission/roles.ts`.
