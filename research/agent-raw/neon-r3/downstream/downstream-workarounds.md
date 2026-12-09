# Downstream grizzle workarounds, ranked for grizzle 1.1 (lane D-AUDIT, 2026-12-09)

This audit only read files; nothing was run. It covers:
- metis at hub `main` 221fccc8, which pins grizzle ba267d2a;
- qti-pie at its checkout in ~/Documents (pinned to v1.0.1);
- edullm at its checkout, which pins qti-pie 0655c9ee and through it grizzle 9293fdac, from 2026-11-19;
- den at ~/.cache/grizzle/S-RUNNER2-den (vendor grizzle 64da76fa).

metis's own audit is merged in: ~/Desktop/Blueprint-Builder/research/grizzle-workarounds-2026-12-09.md, 83 items under roots A to R, checked at 64da76fa. Its root letters are kept in brackets, for example `[mA]`.

**"Still needed" is judged at grizzle hub/main 121dc3fb (2026-12-09 11:16).** The ~/Documents/grizzle checkout is 800 commits behind that, at 96476c2c. The labels:
- **V**: I verified it against hub/main myself.
- **R**: reported by a sweep or by metis's list at 64da76fa, and not re-checked. Only 8 commits separate 64da76fa from hub/main.
- **?**: unconfirmed.

edullm sits about 990 qti-pie commits behind v1 (docs/open-work.md §4). Its API-shape items are therefore judged against main, and must be re-audited after its redo.

**Severity labels:** WRONG (wrong answer, a refused lawful input, or drift that can silently diverge), SEC (security), PERF (performance), ERG (ergonomics), DEAD (grizzle already has the feature; the workaround only waits for adoption).

Also merged: **qti-pie's own audit** at ~/.cache/qti-pie/grizzle-audit/report.md. It has 38 items judged at 64da76fa: 20 still needed, 7 partly, 11 not, and about 7,470 deletable lines. Its item numbers are cited as `[q#n]`. Where it contradicts this audit's sweep, its finer reading wins, and the correction is marked.

hub/main's docs/open-work.md already tracks several of these asks, under "Consumer asks", lines 409-487:
- INSTALLATION-MAP and REFUSAL-PREVIEW (qti-pie Q10);
- LAW-NAME-TYPED (Q3) and PATTERNS-AS-DATA (Q8);
- RULE-ORDINAL, DRAWN-RANDOM, GENERATE-FILL, COUNT-OF-MATCH, COMPILE-SNAPSHOT, ORDERED-BIND, DERIVEDWRITE, GENERIC-RULE-HEADINGS;
- Series sums (G-10).

Each theme names the open-work item that would close it.

## Where the consumers ask for the same feature

| feature | metis | qti-pie | edullm | den |
|---|---|---|---|---|
| Database create/copy/drop, and login credentials (password or IAM) set by migrate (theme 1) | root A, root B: installation.ts, migrated.ts, fresh-install.sh, form-kit | [q#3], [q#12], [q#13], [q#16], [q#17]: db.sh, file-database.ts, run-database.ts, plan-budget database.ts | qti-migrate.ts, learning-commons load.ts (spliced password) | (none; grizzle-only by rule) |
| Programmatic migrate/uninstall/installationRoles, and the role-prefix rule public (themes 1, 21) | installation.ts:156 (bin spawn), dropLeftRoles, ROLE_PREFIX_BYTES twice | [q#14], [q#15]: `starts_with(rolname)` ×4, prefix rule ×3 and looser | qti-migrate.ts spawn, hard-coded login list | (none) |
| The cluster contract (pg_plan_advice preload, SET ON PARAMETER, locks, C.UTF-8) as data (theme 1) | clusters.ts, fresh-install.sh, form-kit ADMISSION_LOCKS | [q#13], [q#17] (the library named twice; a rename shows only as 55Z04) | (none) | (none) |
| The plan and measure API: the planned-statement graph with texts, a generic-plan explain keeping rows removed and Index Searches, and a whole-transaction measure (theme 2) | pages.ts pg_stat_statements page budget, counted-driver.ts, 02 §3.6 (no per-statement cost or coverage) | [q#1], [q#2], [q#3], [q#4], [q#11] | (none) | spine.md:104-107 (the certification report prints only counts) |
| INSTALLATION-MAP: tables, keys, laws, constraints, judge blocks as data (theme 2) | installation.ts `__live_` prefix scan, publish record by physical table names | [q#18] census/merged-axes, [q#8] predicates decode | load.ts reads a table by its physical name | identity.ts probe-digest scheme (artifactFormat unexported) |
| Typed, named refusals (theme 3) | live.ts, offpath.ts string match | [q#10] stale-law classification written twice | qti-publish.ts `catchIf kind` | ledger/turn/seats string match |
| Bulk load through the laws (theme 17) | publish via pg_dump --inserts | [q#3] population.ts under session_replication_role=replica | learning-commons child-process split | (none) |
| A rank/ordinal term (theme 12) | delivery/essay/proctoring re-sorts | [q#25] positions.ts, sitting-programs.ts | item.ts sort by place | (none) |
| A random draw (theme 9) | drawn_seed `g.fn` | (none) | direct.ts | (none) |

## Themes, ranked

The rank combines how many sites a theme deletes with the worst damage among them. The counts are sites (call-site families). Repeated patterns are counted once, with their multiplicity given.

### 1. grizzle owns the whole installation lifecycle: database, principals, cluster contract, programmatic migrate `[mA, mB]`

About 30 sites. Severity SEC (secrets interpolated into SQL, IAM wildcards, broad role grants, law triggers bypassed), WRONG and ERG.

**What it unifies.** grizzle creates roles, but leaves everything around them to each consumer's hand-written SQL:
- how roles sign in (password or `rds_iam`), and `CONNECT`/`TEMPORARY` grants;
- adopting or dropping leftover roles (42710 after a dropped database);
- the REPLICATION decoder login;
- the database itself (builtin C.UTF-8, TEMPLATE copies, DROP … FORCE);
- the cluster contract: `pg_plan_advice` preload, `GRANT SET ON PARAMETER`, `max_locks_per_transaction`, the owner role's `CREATEDB CREATEROLE REPLICATION`, the `vector_ext` schema its own init assumes.

There is also no Effect `migrate`/`drift`/`uninstall` API, so every consumer spawns the bin and passes the admission through an environment variable.

**Fix.** One `Installation` service in `@bjornpagen/grizzle/compile` (or `/deploy`):
- `migrate`, `drift`, `uninstall` and `provision` as Effects;
- a credential mode per login (`password(secretRef)` / `iam`), applied by migrate with bound parameters, never by string splice;
- create-or-adopt for roles;
- a `ClusterContract` value (settings, preloads, lock demand from `locks.migrationLocks`, locale, owner privileges), checked at sign-in and printable as one bootstrap script for operators.

V at hub/main:
- No migrate export: `packages/grizzle/package.json` has no deploy entry.
- docs/operations.md:17: "A password for each login role, which you set".

Members:
- metis:
  - `packages/database/src/postgres/installation.ts` :156/:166-210 (bin spawn plus `METIS_MIGRATION` env), :206 (RDS master IAM), :242/:274/:293/:318/:326/:336/:343-348/:398-420/:407/:437/:455/:470-518/:620-650/:655-670 (CREATE DATABASE, vector_ext, rds_iam, CONNECT, REVOKE PUBLIC, dropLeftRoles, ALTER ROLE PASSWORD);
  - `postgres/migrated.ts:80-89,104-137`;
  - `postgres/clusters.ts:26-46` (pg_plan_advice preload repeated) and `clusters.test.ts:51`;
  - `postgres/principals.ts:3-8,24` (C.UTF-8 assumed, `ROLE_PREFIX_BYTES=13`);
  - `src/logins.ts:86-110` (IAM `__live_*` wildcard, census pattern built by slicing a fake role name);
  - `installation.ts:322-331,360` (decoder logins found by the `__live_` prefix copied from 01-setup.sql);
  - `data-infrastructure/scripts/fresh-install.sh:49-84`;
  - `form-kit/src/validate.ts:387-451` (`ADMISSION_LOCKS="1280"`, `BOOTSTRAP_LINES`) and `:546` (23-byte prefix);
  - `oxlint.config.ts:233-243,266-275` (the `pg` door exists for this);
  - BP-MCP D42-D43 (per-editor logins).
- qti-pie:
  - `packages/pantry/scripts/db.sh:59-62,100,134-138,143,160-223` (psql lifecycle; `ALTER ROLE $login PASSWORD '$(cat file)'`, spliced);
  - `packages/plan-budget/src/database.ts:35-56`;
  - `packages/pantry/src/test/file-database.ts:4,71,202,205`, with `ledger/src/test/result-install.ts:53`;
  - `file-database.db.test.ts:56-533` and `ledger/src/result-install.db.test.ts:66-115`;
  - `pantry/src/db/connection.ts:199-215` (restates the role-prefix rules);
  - `AGENTS.md:74-81` (manual owner role and `GRANT SET ON PARAMETER`).
- edullm:
  - `packages/data/data-infrastructure/src/local-postgres/qti-migrate.ts:67-104,113-132,139-150,160` (raw pg client, `GRANT rds_iam`, spawned migrate, a hard-coded login list);
  - `packages/data/learning-commons/src/load.ts:363-380,397,433,447,458,473,495`, including ``ALTER ROLE "…" PASSWORD '${secret}'``, which is **SEC: a secret spliced into SQL**;
  - `data-infrastructure/scripts/db.ts:201-202,228,242` (reverse-engineers grizzle's SET-not-INHERIT grant from `pg_auth_members`).
- den: none. Its rule is grizzle-only, and it has no driver of its own.
- qti-pie, from its own audit:
  - [q#3] `plan-budget/src/install.ts:141-190,263-368`: superuser install; drops roles without DROP OWNED;
  - [q#12] `pantry/src/test/file-database.ts:66-258`: a per-file template copy, plus its `migrationClientOf` door;
  - [q#13] `pantry/src/test/run-database.ts:184-420`, train 2: an owner bootstrap made and swept as superuser, dropped WITH (FORCE) where db.sh avoids FORCE, so the suite follows two drop rules;
  - [q#16] `db.sh`: grizzle already grants its owner every role it makes (engine sql/ast.ts AdoptRole), so the self-grant is needed only for roles tests make;
  - [q#17] `plan-budget/src/database.ts`: 123 lines, plus 96 of tests.

  qti-pie estimates it deletes about 700 lines here. Its asks, which are the same as metis's root A: `grizzle database create|copy|drop`, `grizzle bootstrap` (printed grants), and migrate setting passwords from the config's credential.

### 2. The plan and measure API, and INSTALLATION-MAP: what a call plans, what it costs, and what an installation holds, as data `[q#1-4, q#8, q#11, q#18]`

About 20 sites. Severity WRONG: qti-pie's plan budget may measure nothing, and host re-implementations drift. Also PERF (budgets that pass without measuring) and ERG (imports of engine internals break on every repin). **Both metis and qti-pie need this. This audit originally filed it as "installation as data"; it is promoted here, with every one of those members (theme 10 keeps only the `./testing` export).**

**What it unifies.**
- grizzle gives no public list of the statements a served call makes PostgreSQL plan (judge blocks, captures, upkeep), nor their texts and advice. `plannedQueriesOf`/`realizedQueriesOf` give entry counts only.
- `explain` drops Rows Removed and Index Searches, plans a custom plan where serving uses `force_generic_plan`, and has no commit-time surface. There is no whole-transaction measure.
- No map says which table is a head, a judge log or a clock guard.
- So:
  - qti-pie lexes `pg_proc.prosrc` for PERFORM blocks and regexes `pg_temp.__delta_*` and `__reader_*` names. **No object by those names exists at ba267d2a, 69e4d879 or 64da76fa**, so `deltaTablesOf` finds nothing, while its fixtures still write the old shape and pass [q#1].
  - scanned-rows.ts finds tables by grizzle's COMMENT prose: rewording a COMMENT silently drops tables from the count [q#2].
  - media-served synthesises upkeep delta parameters with `jsonb_populate_record` [q#4].
  - metis reads `pg_stat_statements` for its page budget.

**Fix.** INSTALLATION-MAP (open-work, as a hard cutover of `plannedQueriesOf`), carrying:
- per role and member, every statement a call plans: its text, its advice, and for judge blocks the function and arguments in a form EXPLAIN accepts;
- per table, its columns, keys, foreign keys, and the laws each constraint discharges (a public `constraintToLaw`);
- head, judge-log and clock-guard tables named.

Then:
- `explainAnalyze` over the served generic plan under the session's advice, keeping rows removed and Index Searches;
- `explain({ generic, memory })`;
- a whole-transaction measure (COMMIT's judges and upkeep, rolled back);
- REFUSAL-PREVIEW, or a public host judge (`judgeOnHost`) [q#8];
- a public `servedFile`/`statementsOf(member)` [q#11].

Members:
- qti-pie:
  - [q#1] `plan-budget/src/served.ts:350-458,509-560` (train 2), `:374-484` (main), with fixtures `served.test.ts:212-219`, `readers.test.ts:30-60`: **WRONG, may measure nothing**;
  - [q#2] `ledger/src/test/scanned-rows.ts:164-495` (about 400 of 599 lines);
  - [q#3] `plan-budget/src/{plans.ts:255-330, actions.ts:385-416, backend.ts:213}`, `ledger/budget/plan-budget.ts:814-840` (`pg_attribute` discovery assumes the physical layout);
  - [q#4] `ledger/src/media-served.db.test.ts:308-319,347-352,431-452`;
  - [q#11] `plan-budget/src/served.ts:24-32,146-342` (structural guesses over the served file, engine internal imports; `assembled`, `CutText` and `PartedUnit` are public via `/compile` at 64da76fa, so that import can move now);
  - [q#18] `pantry/src/test/census.ts:188-400`, `merged-axes.ts:40-164` (partly: `installedIdentifiersOf`, `indexesOf` and `constraintNamesOf` are public, but cover only counts);
  - [q#8] `pantry/src/test/predicates.ts:339-650,1396-1438`, `host-judge.ts:217-1011`, `key-copies.ts:31` (partly: the decoding, about 360 lines, can move to the typed `lawsByStatement` sides now; a host judge is still missing);
  - [q#23] `pantry/src/test/law-namer.ts:39-70,218-270` (partly: `lawsByStatement` gives the id of a stated law; a test-spelled law still needs `lawIdOf`, and `derivedLaw` is unexported).
- metis: `database/integration/budget/pages.ts:42,71`, `installation.ts:375`, `data-infrastructure/scripts/load.ts:137`, `database/integration/counted-driver.ts:15-40`, `syzkaller-metis/src/target.ts:194`, `docs/cutover/testing/02` §3.6/§8.
- den: `runtime/identity.ts:44-118` (artifactFormat), spine.md:104-107.
- Not needed [q#5]: `pantry/scripts/admit-rows.sql:1-39`, `scripts/admit.ts:340-500`. This reads physical tables, and picks roster functions by `LIKE … limit 1`, arbitrary once a second generation exists. It is DEAD today: the Author role's typed served read replaces it.

### 3. Refusals and outcomes are typed per law and per program `[mH]`

About 20 sites. Severity WRONG (control flow that string-matches law names and relations), SEC (messages leaked into 500s; an outage read as "no key") and ERG.

**What it unifies.**
- A write's error channel is one wide `CallError`. Callers either `orDie` it, or match on `law.kind`, `law.relation === \`${flow}Result\`` and similar strings to tell a lost race, a duplicate or a closed sitting apart.
- 4b2208512 deleted `RelationLaws.named`/`ArmRefusal` and put nothing in their place.
- `unchanged` carries no reason.
- `verify` has no arm for "unavailable".
- Retrying transients was moved out of grizzle (`settled` was removed), so every consumer writes its own.

**Fix.**
- The `refused` error of each served member is the union of its laws' declared names, as a tagged union generated into the served file, with the witness key typed.
- `unchanged` says which facts already stood.
- `Verify` gets `Unavailable`.
- One documented transient-retry combinator in the runtime, or a typed `transient` arm that callers `Effect.retry` on, so den's `settled` is the only copy.

Status R. The absence of a per-law refusal type is V: no named-refusal export in engine `public/errors.ts`.

Members:
- metis:
  - `delivery/src/live.ts:705-725,731` (standing read-back to explain a refusal; "a defect until the ledger's named refusals are mapped") and `:745-760,806` (`unchanged` explained by an extra read);
  - `live.ts:216,715` plus about 30 `Effect.orDie` around `open`/`once`;
  - `syscall-handlers/src/offpath.ts:98-115,168` (`law.kind==="key" && law.side.relation==="PersonEmail"`; created vs updated by `relation==="Person" && added>0n`);
  - `syscall-handlers/src/auth.ts:159-176` (`Effect.option(settled(…))` turns an outage into "no key", SEC);
  - `syscall-handlers/src/failure.ts:6`, `catalog.ts:31` (×2) (`CallError` turned into a 500 carrying `failure.message`, SEC);
  - `nextjs-app/src/server/ops.ts:71-80` (`verify` cannot say "unavailable");
  - `vendor/den/.../settled.ts`, imported in 7 places.
- den:
  - `runtime/ledger.ts:23-42`, `turn.ts:317-333`, `seats.ts:84,120` (string-matched laws decide a lost race, WRONG);
  - `runtime/settled.ts:38-43` (den's own retry).
- qti-pie:
  - [q#10] `ledger/src/grading/shell.ts:28-93` and `pantry/src/import/refusal.ts` `lawsOfRefusal`: stale-law classification written twice and read two ways (`some`/`above`/`every`), because grizzle's flattening `namedLaws` is private (`adapter/errors/failures.ts:823`). Export `namedLaws(refused)` and `refusedBy(refused, law)`, and LAW-NAME-TYPED (open-work);
  - `pantry/src/import/refusal.ts:60-300` (re-shapes `BrokenLaws`/`RefusedLaw`);
  - `pantry/src/package/refusal-origin.ts:87` (a law kept as `Formatter.format` text; owner ruling 2026-11-08: no `Law` codec).
- edullm:
  - `data-infrastructure/src/local-postgres/qti-publish.ts:194,209,266` (`catchIf(e => "kind" in e && e.kind==="refused")`);
  - `qti-app/src/server/calls.ts:21-28` (`committed`, which kills on refused/outsideWorld);
  - `qti-database/src/publication.ts:98,122` (attempts counted with a `Ref` around `settled`);
  - `qti-database/src/app.ts:73` (callers retry 40001).

### 4. Named public types for a served program's rows, outcomes and terms, plus result cardinality at the root `[mD]`

About 15 families. Roughly 420 call sites: 31 plus 346 plus the den, edullm and qti-pie heads. Severity ERG, with WRONG where the hand-written copies drift.

**What it unifies.**
- No `RowOf<member>`, `OutcomeOf<member>`, `TermOf<domain>`, `AnyRelation` or `AnyLogin`-over-tuples is exported. Engine `live/program.ts` has `RowOf` internally; V: absent from `public/`.
- `servedLogin` takes `unknown`, throws, and takes its login type from the caller.
- A root read is always a `KeyedList`, even when its key is fully bound. `.attach` has `"option"`/`"one"` deliveries, but `once` does not (V: reads-and-writes.md:71, :473).
- A member with no parameters still needs `{ params: {}, facts: {} }`.
- `natural`/count come back as `bigint`, which forces `Number()` calls.

**Fix.**
- Export the row, outcome and term types, plus `g.ParentField<typeof field>` [q#34].
- Types that read an unnamed query's identity, so a disjoint-by-negation attach types as `"option"` without a named `g.derived` [q#21]: qti-pie's `left`/`endedBy`, in `ledger/src/session-control.ts:368-431`, `part-clock.ts:324-500` and `decoders served-item.ts:184,213` (`row.left[0]`). Partly fixed in the engine by a64458cd6. qti-pie's `attempt-rows.ts:197-354` `unscored` is probably DEAD already [q#30].
- `g.schema(name, [mod1Laws, mod2Laws, …])` taking a tuple of per-module tuples, so about 1,000 statement types do not hit TS2590 [q#24]: qti-pie `pantry/src/qti/base.ts:27-45`.
- A root delivery `"one"`/`"option"` on a read member whose key the call binds, which grizzle already proves ("grizzle knows each result's keys", reads-and-writes.md:87).
- `once()` callable with no argument for a member with no inputs.
- `servedLogin` returns a `Result`, typed by the file's own declaration.
- A `.d.ts` emitted beside each served file (this also removes edullm's `served-file.d.ts` trick in theme 13).

Members:
- metis:
  - `delivery/src/reads.ts:88-97,820-839` (`g.Term<string, unknown, g.InputOrigin, "text", unknown, g.Facts, unknown>`);
  - `delivery/src/live.ts:178,594-605`, `standing.ts:25` (`FinishedRow`, `StandingRow`, `Written`);
  - `graded-submit.ts:115` (`Iterable<unknown>`);
  - `database/integration/logins.test.ts:15` (`ReadonlyArray<unknown>` relations);
  - `key-entry/src/grader-files.ts:41-58` (`servedLogin<typeof graderConfig,"key_entry">` with a caller-stated type and `Effect.try`);
  - `database/src/logins.ts:40,55,68,75,79,101` and `installation.ts:825`, plus `integration/suite/logins.ts:26` (`(login: g.AnyLogin) =>` widening and `as const satisfies ReadonlyArray<g.AnyLogin>`);
  - `history/src/statements.ts:702-717` (`WholeFacts<F>` with `-?`);
  - 31× `Arr.head(Arr.fromIterable(rows))` followed by `orDie`, 12 of them in `delivery/src/live.ts`, 5 in `graded-submit.ts`, and others in `syscall-handlers/src/{auth,catalog,offpath}.ts`;
  - 346× `params: {}, facts: {}` across 32 files;
  - `database/integration/suite/files.ts:30-50` (reads the served JSON itself);
  - `database/src/runtime.ts:326-328` (`deploymentOpen`, DEAD wrapper).
- den: `runtime/bind.ts:26-38` (`one`/`only`).
- edullm:
  - `qti-database/src/content.ts:63,97,100` and `learning-commons/src/logins.ts:98` (4 hand-written `Term<…>` aliases);
  - `qti-app/src/server/served.ts:39-40`, `content.ts:221`, `preview.tsx:77`, `alphascience.ts:125` (`Arr.head` on `take(1)`);
  - `qti-app/src/server/calls.ts:7-10` (`rowsOf`);
  - `served.ts:94,281`, `qti-publish.ts:372-373` (`Number(bigint)`).

### 5. A grizzle domain is an Effect Schema, so a row's field already holds the app's brand `[mF]`

About 15 sites. Severity WRONG: regexes and bounds restated by hand drift from the schema, and `Number()` loses precision.

**What it unifies.** Consumers restate the schema's patterns and bounds in TypeScript, re-decode row values into their own brands with `orDie`, convert numbers through `toString`, and encode digests to hex and back to cross den's Schema steps.

**Fix.**
- Each domain exposes `.schema`, an Effect Schema whose type is the row field's TS type and whose checks are the domain's.
- `g.str.regex` accepts a pattern built from a closed roster, so a roster-derived pattern is not hand-written.
- A query gets a row map, or a typed projection to a brand.

Status R. The absence of a domain-to-Schema bridge is reported at 64da76fa.

Members:
- metis:
  - `history/src/patterns.ts:5-8` and `history/src/values.ts:4-7` ("grizzle's own field decoders replace this module once they land");
  - `delivery/src/live.ts:120,162,303,364,398,405,414,421,438,444-445,633,785,811,1067,1093`, `database/integration/browser/forms.ts:327`;
  - `schema/src/policy.ts:13-15` (`TestTypePattern` hand-written, because `str.regex` takes a literal only);
  - `speech-flow/src/flow.ts:205-209`, `nextjs-app/src/server/den/voicing.ts:61` (`g.Sha256` turned into hex and back);
  - the duplication list in `docs/cutover/testing/02-grizzle-den-surface.md` §5/§7 (GradeRank in 4 homes, Percent in 3, TestType in 3, ClerkUser in 3, the email rule twice);
  - ASSET-CUT.md:101 (`said` converted on the host for lack of a row map).
- edullm:
  - `qti-app/src/lib/ids.ts:22-32` (`Brand.nominal` given unchecked);
  - `qti-database/src/clerk.ts:16` (ClerkUser regex copied from the README);
  - `qti-app/src/server/item.ts` (`parseLexical` plus `orDie` on every value).
- den: `runtime/identity.ts:98` (an `asserts value is InputScheme` cast).
- qti-pie: `pantry/src/qti/limits.ts:434` (its own `utf8Length`, deliberately independent as an oracle; keep it).

### 6. Absence, sums and existence as values: adopt `variant`, add options, `exists`, optional parameters and singletons

About 25 families, covering about 100 relations. Severity ERG and PERF, with WRONG where sentinels stand in for values.

**What it unifies.** grizzle has no nullable columns, by design (limits.md "Scope"). Consumers therefore spell:
- each optional column as a relation of its own;
- each sum as a `kind` relation plus one relation per arm, tied by `g.mirrors`;
- presence as a union of two rules;
- an optional filter as a `byX` flag plus a sentinel value;
- a singleton as a one-handle roster;
- "any text" as `^.*$`;
- a tree root as its own parent.

**What grizzle already has.** `variant(name, roster, arms)`, a typed sum cell, is on hub/main (V: schema.md "Variants"). The arm-relation pattern is therefore DEAD wherever it is not blocked by a limit of variants (keys, references and families over a variant field). Each must be checked when adopted.

**Fix.**
- `g.option(T)`, sugar for a two-arm variant, as a field type and as a parameter (`r.param(name, g.option(T))`), so filters are stated once.
- `r.exists(q)` as a boolean term, and a `bool` compute usable as a predicate without `eq(…, true)`.
- `g.relation.singleton`.
- A plain-text builder (`g.text`) in place of the `^.*$` sentinel.
- A tree with an optional parent, so the root is not its own parent.

Members:
- metis:
  - 38 `g.mirrors` across 10 files, with 49 "one arm" comments: `schema/src/auth.ts:207-224,486-499`, `policy.ts:222-252`, `pnp.ts:94-110`, `xp/src/programs.ts:44-60`;
  - `auth.ts:272-330` (one relation per nullable upstream column);
  - `syscall-handlers/src/catalog.ts:39-72` plus `syscall-statements/src/service.ts:310-335` (`byX` flags with `""`/`0` sentinels, standings as `[true,false]`);
  - `service.ts:52-90` (presence as a union of two rules, PERF);
  - `policy.ts:111-115,221` (`BandEdge` singleton pinned by a CHECK);
  - `schema/src/vocabulary.ts:6` (`Prose = str.regex("^.*$","su")`);
  - ACCESS.md:212 D18 (a nullary `permitted` row as an attach parent);
  - BP-LEVEL D15 (an empty `NoPolicyKey` relation as a policy sentinel).
- den: `lower/schema.ts:16-25` (an option becomes a relation, a tagged union a relation per variant).
- qti-pie:
  - `ledger/src/operands.ts:24,32`, `value-cells.ts:8`, `grading/answer.ts:81`, `grading/sitting-input.ts:173` (extra relations because "grizzle holds no NULL");
  - `pantry/src/qti/node.ts:572-581`, `model/folds.ts:40` (the root is its own parent);
  - `pantry/src/qti/limits.ts:255-262` (`keyedAs`, an "unreachable" `""` sentinel for a partial cast);
  - `ledger/src/sittings.ts:150-163` (a separate domain to forbid comparing it with an instant; low).
- edullm:
  - `qti-database/src/content.ts:91`, `learning-commons/src/schema.ts:557` (×2) (`r.eq(Compute.endsWith…, true)`);
  - `content.ts:93,347`, `publisher.ts:78-87,112-121` (existence as an option or `take(1)`);
  - `publisher.ts:196-211` (a count attached as an array);
  - `qti-database/src/ledger.ts:34,37` (`anyText`, and the `noText` sentinel);
  - `learning-commons/src/schema.ts:130` (`Loaded=["current"]` singleton);
  - `schema.ts:300`, `normalize.ts:180,182` (nil-uuid and nil-digest sentinels);
  - `learning-commons/src/logins.ts:250-256` (a guard zero "never read" for division).

### 7. Write and call shapes: a rowless ChangeSet declaration, call-input sugar, and mint keys inferred

About 8 families, more than 1,600 call sites. Severity ERG.

**What it unifies.**
- A write's shape is declared by inserting empty arrays.
- `clocked` restates its mint key on every call.
- Shared parameters are restated in each insert of a union.
- A unit key a role parameterises still appears in the insert row type.
- ChangeSet rows are not keyed by their own primary key, so a consumer builds `Map<JSON key, row>` to deduplicate.

**Fix.**
- `ChangeSet.declare(S, { insert: [R…], put: [...] })` (qti-pie's Q2).
- `clocked(x, { now: "millis" })` infers its key from the domain.
- A ChangeSet-level `.with(params)` row template.
- Insert rows typed without the role-bound unit key.
- `insertAll` takes a keyed collection, or deduplicates exact repeats as it already does under the set semantics ("A relation's rows are a set"), so the Map exists only if wanted.

Members:
- metis:
  - 1,185× `ChangeSet.empty(X).insert(R, [])`: 221 in `essay.programs.ts`, 143 in `history/src/statements.ts`, and `xp/src/programs.ts:34-60`;
  - 41× `g.clocked(x,{now:"millis"},{now:millisKey})` (`delivery/src/assignment-live.ts:61-91`, `workload.ts:91-93`, `proctoring/src/session/logins.ts`).
- qti-pie:
  - `pantry/src/qti/logins.ts:37` (`packageInserts` from empty Maps; "GRIZZLE-PENDING: Q2");
  - `pantry/src/import/key-text.ts:17` (`keyTextOf`, 90 uses in 16 files, e.g. `import/write.ts:578-718`, `import/overlays/identity.ts:273`);
  - `import/write.ts:746-780` (`Struct.omit(["package"])` on every row).
- edullm:
  - `learning-commons/src/logins.ts:45` (`insertAll(Rec.map(top, () => []))`);
  - `learning-commons/src/logins.ts:318-337` (`ChangeSet.empty(...).read(...)` used to avoid a live source; see theme 16);
  - `qti-database/src/app.ts:423-515` (`child`, `package`, `item` and `n` restated in 5 inserts);
  - `app.ts:105-116` (`attemptOf`: a key projected out of a parent row by hand).

### 8. Laws and derived relations across units, levels and packages `[mP, mR]`

About 18 sites. Severity WRONG (TypeScript re-checks laws the database should hold; hand-kept stored relations), PERF and ERG.

**What it unifies.**
- `UnsupportedLawFamily` refuses counts and shares across packages and series sums (G-10 in docs/open-work.md "Consumer asks").
- Nested units are refused (V: schema.md:1296, "One unit a relation").
- A derived relation reads only the levels below it.
- A level takes one base (G-8).
- No rule or law is generic over a heading.
- A law cannot read a join within a level.
- ~~A check over a stored derived relation that reads a pattern does not compile~~: fixed before the pin by 6d7d06f16 [q#38]. ~~A rule over a query fires on every row (no WHEN)~~ and ~~2BP01 stored-before-generated drop order~~: fixed by 64da76fa (findings §3343 and §3395, [qti-pie report "closed and stale"]).
- docs/schema.md contradicts the compiler [q#22]. "The cost of a unit-local rule" advises declaring a relation "in a unit of a longer key", and that remedy is refused as nesting (engine schema/own.ts:625-629). Either admit a nested unit (outer then inner lock order), or judge a unit-local rule by its probes where the written keys bound them, or drop the advice.

So consumers hand-store a copy (`PartClock`, `GradePool`, `EmailHolder`) and tie it with `mirrors`, or check the law in TypeScript.

**Fix.**
- Delta-form upkeep for sums and counts over series and across sealed units (COUNT-OF-MATCH, G-10).
- Units whose headings nest.
- Multi-base levels.
- Heading-polymorphic laws (`g.law.over(heading, …)`, applied to each relation).
- A clock head credited as a borrow: a law whose rows are all keyed by one clock's scope, where a declared rule forces every writer to stamp that clock [q#19].

Members:
- metis:
  - BP-LEVEL D11 and finding E; COMPILER D3, D5, :563; STANDARDS (counts and containment re-checked in TypeScript);
  - BP-LEVEL finding G (a conservative founding `BorrowRefused`);
  - `history/src/catalog.ts:340-370` (`withGradePool` re-implements the `GradeEligible` view in TypeScript);
  - `schema/src/auth.ts:178,467-470` (EmailHolder) and `catalog.ts:154-191`, `views.ts:350` (GradePool/PooledTest) (duplicate relations as per-unit indexes);
  - `schema/src/levels.ts:28-60`, `database/src/schema.ts:3-16`, SERVE D39, PURGE:22, BP-LEVEL D2 (one linear tower, G-8);
  - `proctoring/src/session/suite.ts:38-60` (one rule per relation: "a rule generic over relations of different headings is refused");
  - HANDOFF/ISEE-ADMIN.md:80 (`Held_in_program` checked on every new Assignment, where it can never fire; PERF).
- qti-pie:
  - `ledger/src/ledger.ts:1201-1212`, `sittings.ts:255-260,405-410,637-661` (the learner is the unit, not the sitting; nested units refused [q#22]; the stored-predecessor form costs O(1) probes, so deleting it is optional);
  - [q#19] `ledger/src/cat/registrations.ts` (lane CAT-CODE 7f5cbca35, unlanded): six trigger laws restated as keys and chained write numbers, because grizzle credits no clock head as a borrow (`analysis/isolation/borrows.ts` witnessAt). Partly fixed: b26712e8d credits a derived unit's group lock, but the section-keyed shape is still refused;
  - `ledger/src/delivery.ts:40-55,1050-1062` (`PartClock`/`PartStretch` stored by hand, held equal by about 5 laws);
  - `pantry/src/qti/overlay-queries/expression.ts:699`, `qti/queries.ts:581` (DEAD [q#38]: the views are stored with checks already; only the comment is stale. Earlier wording: 3 views left unstored, the stored derived check over a pattern does not compile);
  - findings "Rule over a query fires on every row" and "Stored column dropped before generated column, 2BP01" (both fixed by 64da76fa, leaving no workaround [q]; formerly worked around by splitting migrations).
- edullm:
  - `qti-database/src/versions.ts:20,413` (ItemSet restates Current's conditions);
  - `learning-commons/src/views.ts:3` (a whole level, for a derived relation);
  - `learning-commons/src/schema.ts:486,524,527,535` (`ModifiedAfterCreated` repeated 4×);
  - `learning-commons/src/normalize.ts:984-1016` (a view's counts and Jaccard recomputed in JavaScript).

### 9. The missing scalar, text, time and random terms; delete the host splits that grizzle has since replaced

About 20 sites. Severity WRONG (a `g.fn` SQL body sits outside every law; a recorded U+0130 divergence), ERG, and DEAD for the stale host helpers.

**What it unifies.** Each site is a term grizzle lacks, written as a `g.fn` SQL body or a host helper:
- no `ilike`;
- no random draw: `gen_random_uuid()` in a `g.fn`, which breaks "grizzle mints no ids";
- no `Text.charLength` in queries (V: reads-and-writes.md:158, "never in a query");
- no set literal in set algebra;
- no JSON or document type;
- no instant to UTC-day conversion;
- no exported date bound;
- no regex intersection or patterns as data (Q8);
- no copies of generated fields inside one write.

**DEAD at hub/main** (V: reads-and-writes.md:172-178; schema.md:809):
- qti-pie's `pieces.ts` (r.tokens, r.split, r.splitLast, r.srcset);
- `resolveIn` (r.decodedPath, r.resolvedWithin);
- probably `names.ts`'s `namedBy` gate (GRIZZLE-ANSWERED Q18/Q19).

`Text.trim`, `Text.replace` and `Text.lower` exist, so metis's `name_keys` `g.fn` may be expressible. Check it against its ECMAScript-whitespace set.

**Fix.**
- `Text.ilike`/`Text.like`.
- `Random.uuid`/`drawn.random` as a database-drawn field (a deliberate mint, stated in the schema).
- `Text.charLength` admitted in queries (bounded like the other lengths).
- Set literals.
- `Crypto.hmacSha256` [q#26]: qti-pie's `ledger/src/ordering.ts:16-34` writes HMAC-SHA256 by hand in PL/pgSQL (V: hub/main `public/compute.ts` Crypto has sha256 only).
- RULE-ORDINAL (`r.ordinal`, open-work) for qti-pie's count-as-rank [q#25].
- `Instant.utcDate`, with `dateMax`/`dateMin` exported as `Limit`s.
- A `json` document type with pointer and leaf extraction (or a ruling that one will never exist, so consumers stop asking).
- Patterns as data.

Members:
- metis:
  - `schema/src/catalog.ts:356` (`g.fn("ilike")`);
  - `assignment/src/level.ts:139-150,209` (`drawn_seed`);
  - `assignment/src/level.ts:1011` (`name_keys`, U+0130 divergence);
  - `delivery/src/level.ts:468-520,705-717`, `schema/src/vocabulary.ts:11-36` (`millisTop`, the UTC day by series);
  - `analysis/src/report/json-facts.ts:1-115`, `history/src/strays.ts:1-30`, `assignment/src/level.ts:180-195`, `json/src/jsonb.ts` plus `analysis/src/report/revision.ts:15-18` (JSON shredded, and jsonb text order re-implemented to hash it; WRONG parity drift);
  - `history/src/seed.ts:1-30` (UUIDv5 minted in TypeScript).
- qti-pie:
  - `pantry/src/import/pieces.ts:1-366` and `import/overlays/package.ts:171-590` (DEAD [q#9], about 700 lines; check whether `r.resolvedWithin` folds nested xml:base chains);
  - [q#35] `pantry/src/qti/limits.ts:596-603`, `overlay-queries/expression.ts:787` (`xs:integer` capped at int8, though `exactInteger` exists: DEAD, a spec-reading ruling);
  - [q#36] `pantry/src/import/overlays/expressions.ts:970-993` (importer picks ItemRefDocument's target, though negation of a query landed in 115bf410f: DEAD);
  - [q#31] `ledger/src/grading/completion.ts:208-222,322`, `pantry/src/import/key-text.ts:26-27`, `ledger/src/grading/programs.ts:68-70` (digests by node:crypto beside `g.Sha256.ofText`/`toHex`/`equals`: DEAD);
  - `pantry/src/import/overlays/package.ts:18,425` (`resolveIn`, DEAD; findings row 60 still says OPEN);
  - `pantry/src/import/names.ts:5,168-183`, `qti/attributes.ts:220` (DEAD?);
  - `pantry/src/qti/overlay-queries/identity.ts:222` (`value ≠ "#"` for `charLength > 1`);
  - `overlay-queries/interaction.ts:825` (`Enters` stored for lack of a set literal);
  - `pantry/src/vocab/data-ssml.ts:8`, `qti/data-ssml.ts:24` (JSON parsed on the host; row 70 OPEN);
  - `pantry/src/grammar/domains.ts:3238` (regex intersection, Q8);
  - `pantry/src/model/folds.ts:1-38`, `import/fold.ts` (generated `state`/`ancestry`/`elements` computed on the host for copies within one write);
  - `pantry/src/qti/positions.ts:22-24`, `ledger/src/sitting-programs.ts:525-527` (rank as a count of earlier rows, quadratic; no window rank).
- edullm:
  - `learning-commons/src/schema.ts:247,255` (`Compute.cast(Compute.lowerAscii(c.code), Code)`: lowerAscii drops the refinement);
  - proposals/2026-11-18-grading-in-sql (grading in PL/pgSQL: no recursion state, arrays, dynamic regex, ln/exp; FNTERMS);
  - `qti-app/src/server/direct.ts:24-30` (seed drawn on the host).

### 10. A public `@bjornpagen/grizzle/testing` entry, and a session hook

About 4 sites. Severity ERG. Theme 2 took this audit's former "installation as data" members. What is left here:
- metis's ask for grizzle's own test helpers: `exactValue`, `lockWaitOf`, `exploreInterleavings`, `checkHistory`, `drive`, the SSE reader, `lawChecks`, `installTemplate` (`docs/cutover/testing/11-grizzle-test-patterns.md:815-833`; `02` §8: protocol tap, history checker);
- a `Db` session hook (open, close, backend key) in place of `database/integration/counted-driver.ts:15-40`, which subclasses `pg.Client` and monkey-patches `end`.

Fix: export them from `/testing`, and add the hook to `DbLayer`.

### 11. Time: instant arithmetic, a movable test clock, per-key stamps, stamps through query entries `[mN]`

About 12 sites. Severity SEC (every transition is served twice, stated and clocked, and a stated-instant role must never reach a student), WRONG (two promotions in one millisecond are refused) and ERG.

**What it unifies.**
- The database clock cannot be offset for tests.
- `instant` has no `+ duration`.
- One instant per call per scope, so keys collide (STAMPRC).
- An instant cannot be stamped through a query entry (V: `write/frontend/instants.ts:13`, "never through a query entry's precheck").
- No served read of the database clock.

**Fix.**
- A per-installation test clock offset (`compileServedMoved` is partial), so the stated twins are deleted.
- `Instant.add(instant, duration)`.
- A per-key stamp.
- Stamping through query entries.
- `now` as a servable read.

Members:
- metis:
  - `assignment/src/transitions.ts` (about 20× `r.param("now", instant)`) plus `workloads.ts:224-252`;
  - `postgres/installation.ts:308,612-618` (`databaseMillis` read by raw SQL);
  - BP-LEVEL D4 and finding F (no instants in editor relations; gapless naturals instead);
  - `delivery/src/level.ts:705-717`.
- den:
  - `lower/keys.ts:13`, `lower/print.ts:1070,1175,1428` (`DenInstant` int8, with a `Type.cast(Num.add(Type.base…))`);
  - `docs/build/repin.md:212-220` (STAMPRC, WRONG in production);
  - `runtime/turn.ts:68,79,911,1330`, `request.ts:46`, `census.ts:138` (host-clock lease margin; probably DEAD since DBCLOCK).
- edullm: `qti-database/src/app.ts:73` (a SERIALIZABLE-only comment; probably DEAD at main, which has borrow-checked READ COMMITTED writes; re-audit).

### 12. Ordered families: a declared origin, appending from a query, and series without a global lock `[mG]`

About 10 sites. Severity WRONG (an off-by-one at every codec), PERF (a global lock and a predecessor law) and ERG.

**Verified at hub/main.**
- APPENDQUERY is still open. "An ordered member inserted alone is a type error" (schema.md "Writing a family"), and `QueriedOwnerAppend` still refuses an owner from a query beside appends (limits.md:75).
- e608b693f and 9c469bda2 cover only an owner inserted through a role's query entry together with its own appends, and drawn fields in a query entry's head. They do not cover appending a member to a stored owner from a query.

**Fix.**
- `fin(O, n, { origin })`, or a contract's base for an index.
- An append of a member of an ordered family to a stored owner, its owner key from a query, drawn at the stored count under the owner's unit borrow.
- A window rank term or a `place` read in queries (qti-pie's count-as-rank).

Members:
- metis:
  - `vocabulary/src/vocabulary.ts:26-48` (±1 codec, "grizzle's ordered family numbers its places from 0");
  - `assignment/src/level.ts:55-61,84,426`, `schema/src/auth.ts:227-228,255,260-268`, `catalog.ts:113-120`, `numbers.ts`, `history/src/series.ts:5-30` (`g.series` with a predecessor law, hand-written `PLACE_MAX`, and "unused" sentinel rows; the 13-asks doc drifts here);
  - BP-LEVEL D7 (Conflicts editor-only: a served program writes a family's members whole).
- qti-pie: `pantry/src/qti/positions.ts:22-24`, `ledger/src/sitting-programs.ts:525-527` (also in theme 9).
- edullm: `qti-app/src/server/item.ts:544,579` (attempt values sorted by `place` in JavaScript, because `attemptsOf` attaches with no `orderBy`).

### 13. Generated artifacts: proved at check, lean to load, migrations drafted completely `[mC, mQ]`

About 15 sites. Severity WRONG (a migration edited by hand; inits that passed `check` and failed on an empty database), PERF (67-69 MB of served files, about 5 s import, a login split to keep cold starts down) and ERG.

**Fix.**
- `grizzle check --install`: install the committed migrations into a scratch database and drift. This deletes fresh-install.sh.
- Generate drafts a publication's drop and recreation around a published column's change (GEO-FORMS).
- The installation records what `uninstall` needs, so the old checkout need not be kept.
- Served files per workload rather than per login, with a lazy load and an emitted `.d.ts` (shared with theme 4).

Members:
- metis:
  - `data-infrastructure/scripts/fresh-install.sh:49-84`;
  - `database/published/migrations/published/19700101000001_mastery_form_ids/02-structure.sql:1-6`, `05-publish.sql` (a hand-written `DROP PUBLICATION`, WRONG), HANDOFF/GEO-FORMS.md:39;
  - AGENTS.md:127,141-142,147-148; COMMON.md:124 and "One init migration"; BP-LEVEL D25, D36; PROD.md:68 D10;
  - HANDOFF/ISEE-RESULTS.md:105-110 (drops declared one at a time);
  - PROD.md:186-195 D36 (5 s import; SERVED-CODEGEN and LAW-MODEL-COMPILE-COST still open);
  - `database/integration/level-source.ts:48`.
- edullm:
  - `qti-database/src/publisher.ts:13` (a whole login, to keep megabytes out of cold start);
  - `qti-database/src/served-file.d.ts:1-8`, `learning-commons/src/served-file.d.ts` (the served JSON typed `unknown` so tsc does not parse it);
  - `qti-app/next.config.ts:22-33` (output tracing excludes);
  - `learning-commons/src/load.ts:100,771`.
- den: `.fallowrc.json:3-10`, slice `.oxfmtrc.json` (migrations ignored because grizzle refuses files it did not write).

### 14. Roles, logins and program names: a role shared across logins, namespaced programs, scoped reads adopted `[mJ]`

About 12 sites. Severity SEC (check and act are two calls on two logins; edullm's child scoping lives in app code; den's role reads a whole level) and ERG.

**Fix.**
- A role servable by several logins.
- Workload programs namespaced by workload or role.
- Role entries over derived and query relations.
- `schema.empty` (DENSCOPE).

edullm should adopt `role({contexts, scope})` with a Clerk-verified context. That is an adoption gap, not a grizzle gap.

Members:
- metis:
  - `speech-flow/src/logins.ts:19-25`, `ops/src/level.ts:16-20,36-42` (SEC);
  - `database/src/content.ts:76-81` (the `MediaAliasesLogin`);
  - STANDARDS.md:143; COMPILER.md:689;
  - `essay-grading/src/roles.ts:7`, `proctoring/src/analysis/roles.ts:9`, `gradebook-writeback/src/roles.ts:7`, `gap-analysis-flow/src/roles.ts:9` (insert-only den records: "no role gives update/delete").
- den:
  - TODO.md:23-26, `integration/slice/reads.ts:24` (DENSCOPE, an over-broad read, SEC);
  - `docs/build/repin.md:19,29` (no role holds a closed relation; a fragment declares no derived relation, so `SeatLevel` is an extra level).
- edullm:
  - `qti-database/src/app.ts:221-445`, `content.ts:73,341` (child from `r.param` with an unscoped role, SEC);
  - `app.ts:96`, `content.ts:42` (`Readonly<typeof Ledger.relations>` widening: no role entry holds a derived relation).

### 15. Key byte bounds derived, and keys over tuples and sets declared `[mA part]`

About 10 sites. Severity WRONG (valid long identifiers refused by hand-split budgets) and ERG.

This theme must stay within the settled decision on keys and digests: no silent hashing, keys at PostgreSQL's natural limits, explicit SHA-256 digests.

**Fix.**
- `keyTextBytes` applied per key by grizzle when a text field declares `str.key()`: "take the share this key leaves", so authors stop dividing by hand.
- The byte bound of a `^.{1,n}$` pattern derived without the `s` flag as well.
- An explicit `Crypto.sha256(row(a, b, …))` over a framed tuple, and over a sorted set, as declared generated fields, so den, speech-flow and learning-commons stop minting keys host-side.
- Generated digests allowed to cascade into a family axis (qti-pie identity.ts:174).
- [q#6] A stated check `octetLength(x) <= n` on the source column licenses `Type.cast(x, Bounded)` without a guard: the law becomes a premise of the derived key, as acb7dca40 records premises for stored derived keys. This deletes `keyedAs`'s unreachable `""` branch (19 call wrappers), which today would make a row key as `""` and collide silently, rather than be refused, if its bound law went missing (WRONG).
- **Refused by the settled decision**: [q#7]'s ask for "a declared digest key that grizzle maintains" (`key(on(R…), { text: 'digest' })`). That is the silent and transparent hashing AGENTS.md's "No silent hashing" decision closed (2026-11-20/21), and qti-pie's report itself says it "reverses limits.md:59". Not proposed. The lawful route is the explicit digest field plus the premise above.

Members:
- qti-pie:
  - `pantry/src/qti/limits.ts:48-565` (103 uses of 'Key text bound'), `:100-238,391,397`, `qti/attributes.ts:274-322`, `chardata.ts:492`, `data-ssml.ts:88,117`, `ledger/src/registry/levels.ts:760` (row 18 OPEN, kept by design [q#7]);
  - [q#6] `pantry/src/qti/limits.ts:379-392` (`keyedIdentifier`, `keyedLomText`, `keyedLangText`), 18 uses (19 at repin 545495e1, with `overlay-queries/declaration.ts:160-165`);
  - `import/key-text.ts:27` (`textDigestOf`), `overlays/identity.ts:277`, `qti/identity.ts:174-176,403`;
  - 35 `g.Crypto.sha256` digest fields (lawful and explicit; listed only for the count).
- edullm: `qti-database/src/ledger.ts:136,163`, `learning-commons/src/schema.ts:240,383,389,392` (`keyTextBytes(...)/4`).
- den:
  - `lower/keys.ts:6-32` (one sha256 domain for step, scope, root and seat; a provisional 64-character bound);
  - `runtime/identity.ts:35-41,120-130` (keys minted host-side).
- metis:
  - `speech-flow/src/request.ts:28-46` (a hex batch key over a set);
  - `vocabulary.ts:9`, `catalog.ts:14-21`, `policy.ts:11`, `legacy.ts:17-21` (`str.bytes(800, regex("^.{1,200}$","u"))`);
  - `schema/src/auth.ts:141-150` plus 22 call sites (the caller folds `lowerAscii` and passes `folded`, which the database only CHECKs: WRONG, since a mis-folded parameter silently misses; generated or stored folded keys would end it);
  - `syscall-handlers/src/offpath.ts:140-152` (old key read first, two round trips, a race window).
- edullm: `learning-commons/src/load.ts:272-277`, `schema.ts:147` (the Source id is a hand-made SHA-256).

### 16. Numbers grizzle should derive, and the live source required only where something watches `[mK]`

About 12 sites. Severity WRONG (a wall-clock connect timeout fires while the server is healthy), PERF (a replication slot holds WAL without bound on RDS; the plan cache is lost to idle closes) and ERG.

**Fix.**
- A pool size and heartbeat derived from the served workload (or a proof that none is needed). V: `HttpConfig` still requires `heartbeatMs` (http/handler.ts:79,159).
- A connect timeout measured by protocol progress, not wall clock.
- `LiveSource` and the decoder login required only for logins whose workload has a `watch`.
- The migration lock demand read from `locks.migrationLocks` by every caller (theme 1).

Members:
- metis:
  - `database/src/runtime.ts:59` (`POOL_MOST=10`), `:318-323` (a decoder login for every reading login);
  - `nextjs-app/src/server/ops.ts:29-46` (`heartbeatMs=170_000`, provisional).
- qti-pie: `pantry/src/db/layer.ts:26-41` (`pgPoolMaxDefault=10`).
- edullm:
  - `qti-database/src/layer.ts:27,44-51`, `connection.ts:20`, `publication.ts:32,38-49`, `learning-commons/src/load.ts:112-130`, `cluster.ts:18-49` (5 copies of the pool and connect numbers; the connect timeout raised to 60 s);
  - `publication.ts:32` (`idleTimeoutMs: timerMaxMs` to keep judge plans cached);
  - `learning-commons/src/logins.ts:318-337`.
- den: docs/build/spine.md:104-107 (suites build a LiveSource "with a credential that never connects").

### 17. Bulk data movement through the laws: load, export and import

About 6 sites. Severity SEC (law triggers bypassed with `session_replication_role=replica`; a publish replayed by `pg_dump --inserts` into grizzle's physical tables, bypassing its write path) and PERF (a write holds about 10× its input; loads split into child processes by hand).

**Fix.**
- A streamed bulk insert: COPY into a staging table, then one judged statement, memory-bounded and parallel by unit.
- `export`/`import` of an installation's rows through its laws.
- One call spanning many statements with a commit marker owned by grizzle.

Members:
- metis: `postgres/installation.ts:835-975` (publish record: `pg_dump --data-only --inserts --on-conflict-do-nothing`, `psql --single-transaction`, `COMMENT ON DATABASE`).
- qti-pie: `plan-budget/src/population.ts:82,122`.
- edullm:
  - `learning-commons/src/load.ts:26-38,703`, `parts.ts:6-85`;
  - `learning-commons/src/normalize.ts:465` (a DAG unfolded into a tree in JavaScript).

### 18. Schema values identified structurally, and builders generic over a fragment `[mE]`

About 8 sites. Severity ERG; den's 2,870-line printer is the largest single workaround found.

**What it unifies.**
- Two grizzle module instances refuse each other's schema ("schemas[0] is not a schema value built by schema(...)").
- The config needs `installations: () => import(...)`, so every repo carries a lint exception.
- A builder generic over any schema holding a fragment does not typecheck, so den prints TypeScript instead (POROUS, grizzle ask 1).

**Fix.**
- Digest (structural) identity for schema values.
- A config form that names installation modules by path.
- Builders generic over `S extends HasFragment<F>`.

Members:
- metis: `oxlint.config.ts:336-341,367-380`; `database/integration/level-source.ts:48`; HANDOFF/ISEE-PARTS.md:43-55,83-87; COMMON.md:72; QTI-PIE-PKGREF.md:20.
- qti-pie: `oxlint.config.ts:600-614`.
- den:
  - `oxlint.config.ts:43-49`;
  - `packages/den/src/lower/print.ts` (2,870 lines) plus `integration/slice/generated/*.ts`;
  - `lower/names.ts:6-24` (CLASH: refuses collisions "before grizzle would");
  - docs/proposal.md:112-245 (asks 1-3).
- edullm: `qti-database/grizzle.config.ts:18`, `learning-commons/grizzle.config.ts:17`, `connection.ts:60-86`, `cluster.ts:117-134` (`Effect.runSync` connection: DEAD at main, whose connection is an Effect); `connection.ts:34-50` vs `cluster.ts:71-88` (two copies of the connection builder).

### 19. The direct-SQL surface matches the Db's `[mO]`

About 6 sites. Severity SEC and ERG.

**Fix.**
- A public `claimsOf` encoder, with closed ids by handle rather than by install-history code.
- A null parameter in `PgQueryConfig.values`.
- One `standUp()` for a direct writer.

Members:
- metis: ACCESS.md:392-398, BP-MCP D19, D37, D5; BP-MCP D33-D36, D44 (kept as defence in depth since the claims seal 008683e0).
- metis and qti-pie lint: `oxlint.config.ts:441` and `:854` (`no-raw-sql: { sources: [], writers: [] }`). The guard is configured empty, so nothing stops the raw SQL of themes 1, 2 and 17 (SEC). The ban fixture for `@grizzle/**` at `qti-pie/oxlint.config.ts:181-189` is DEAD.

### 20. The HTTP handler mounts at a base and serves its own document; generated code follows house rules `[mI, mM]`

4 sites. Severity ERG.

**Fix.**
- `HttpConfig.base` (V: `httpSettings` is `["logins","heartbeatMs","attest"]`).
- The login's OpenAPI served behind `verify`.
- The cli-generator emits `Schema.TaggedError`.

Members:
- metis: `nextjs-app/src/server/ops.ts:161-171,192-215`; PIPE.md:111-116; `oxlint.config.ts:144-146,157-162`; `toolchain.config.ts:9-12,125,136-137`; `tools/metis-cli/cli/tsconfig.json`.
- edullm: `pnpm-workspace.yaml:172-174,189-191`, `.oxfmtrc.json:26-27` (oxfmt held at 0.78 for grizzle's files).

### 21. Export what grizzle already has internally: the role-prefix rule, installation roles, uninstall, law names and ids, the served file `[q#10, q#14, q#15, q#23, q#11]`

About 12 sites. Severity WRONG: qti-pie's prefix rule is looser than grizzle's, so `create` can leave a database that migrate refuses; and hand drops miss slots and publications. Otherwise ERG. **This is the cheapest theme: each fix is an export, not a feature.** Both metis and qti-pie restate the prefix rule.

**Fix.** Export:
- `parseRolePrefix`, `RolePrefixFault`/`rolePrefixFaultText` and `maxRolePrefixBytes`, ideally as an Effect Schema of a role prefix (engine core/identity.ts:564, :482, :176, :666; only `roleNameOf` is public, and it throws);
- `installationRoles`, plus `uninstall` as Effects over a `MigrationConnection`, and an uninstall of a role space whose database is gone (roles, slots and publications by prefix) (adapter/migrate/uninstall.ts:162, :220-255);
- `namedLaws` (adapter/errors/failures.ts:823), `lawIdOf(schema)(law)` and `derivedLaw` (runtime/law-entry.ts:76,149);
- `servedFile` and the served member types (engine served/json.ts:780);
- `artifactFormat` (core/format.ts:16, V: unexported).

Members:
- qti-pie:
  - [q#15] `pantry/src/db/connection.ts:195-226`, `scripts/db.sh:59-60`, `src/test/file-database.ts:11-13` (the prefix rule restated 3 times, admitting `pg` and 44-63-byte names that grizzle refuses);
  - [q#14] `plan-budget/src/install.ts:189-195,347-352`, `scripts/db.sh:167,223`, `src/test/run-database.ts:384-418`, `file-database.db.test.ts:57` (`starts_with(rolname,'<db>__')` ×4);
  - [q#10] shell.ts/refusal.ts (theme 3);
  - [q#23] law-namer.ts (theme 2);
  - [q#11] served.ts (theme 2).
- metis: `postgres/principals.ts:24` and `form-kit/src/validate.ts:546` (two byte limits for one rule); `installation.ts:322-331,360,398-420,620-650` (prefix scans and leftover drops).
- den: `runtime/identity.ts:44-118` (artifactFormat).
- edullm: `qti-migrate.ts:160` (hard-coded login list), `learning-commons/src/load.ts:458` (`pg_roles` by prefix).

### Smaller items not grouped

- **den, `runtime/relay.ts:25-110`, `eligible.ts:15-50`.** Watch events carry no commit position, so the snapshot is canonicalised and hashed as a "position". Eligibility is computed on the host. Fix: an LSN or position on `watch` events. PERF.
- **edullm, `qti-app/src/server/postgres/runtime.ts:154`.** `Context.omit(Tracer.ParentSpan)` around DbLayer. ERG.
- **edullm, `upstream/node-textencoder-encodeinto-underfill.md`.** grizzle `textArray` copies `TextEncoder.encode`. Fixed, DEAD.
- **qti-pie, `oxlint.config.ts:636-644` / `:858-866`, AGENTS.md:142-143 [q#29].** `sort-keys` is enforced because field order is column order, so a lint autofix becomes an ungenerated schema change. WRONG. Fix: grizzle chooses a canonical column order itself (alignment, then name, which also minimises padding).
- **qti-pie [q#27], `ledger/grizzle.qc.config.ts`, `src/test/qc-installations.ts`.** A second config exists because a config has one connection and one migrations folder (grizzle `cli/config.ts:31-40,67`). Fix: several installations, each with its own connection, in one config.
- **qti-pie [q#28].** The `frameworkImports` allowlist: take the installations module as a specifier string that grizzle imports itself (also in theme 18).
- **qti-pie [q#20].** `no-raw-sql` is configured empty. This is toolchain's to fix, with a rule admitting `pg` imports only in a closed list of lifecycle and measurement modules (also in theme 19).
- **qti-pie [q#32], [q#33], [q#37].** DEAD at 64da76fa or qti-pie's own: the `: RegExp` annotations (fixed by toolchain 1227256's arkregex patch; edullm needs the patchedDependencies), the `[{}]` brace class (c8c047524, 991d21302), and the row-edits-nodes cast override.
- **qti-pie, `pantry/src/qti/queries.ts:2092-2115`.** A hand-written union of statement types: `Object.values` widens to `any`, which `schema.extend` refuses. ERG.
- **metis, `packages/database/tsconfig.json:4-6`.** `dom` and `jsx` in the database package, for the integration worlds. Not grizzle's.

## The coordinator's checks

**Already fixed at 64da76fa; delete at the repin.** This is metis's list, confirmed as ancestors in the metis audit:
- COMMON.md's pin list: a932b22e, 23a72dec, 024d3b6e, f00d87fe, 0f8ce528 and 4d6513f69, 008683e0, 9b4582a9, cae50afa, 0dbfb958, 772f63b2c;
- scoped-role reads (69e4d879);
- init step order (9b4582a9);
- frozen claims queries (cae50afa);
- the claims seal (008683e0);
- role rules over the base's closed and derived relations (0f8ce528, 4d6513f69);
- the lazy rowEvaluator (dc640690);
- the empty-IN borrow (f00d87fe);
- entry-filter equality and owner-whole through an entry (024d3b6e, 0dbfb958).

That makes 12 workarounds: BP-LEVEL findings 1, 2, C/H and 8; ACCESS D28; ACCESS D22; COMMON:110; BP-LEVEL D23/D33 (REVIEW `latestVerdicts`, COMPILER `unblock.sh`); BP-LEVEL:734-741; REPIN:66-88.

Further DEAD items this audit found:
- qti-pie `pieces.ts`, `resolveIn` and probably `names.ts`;
- the arm relations everywhere that `variant` fits (theme 7);
- edullm's sync connection;
- den's host lease margin (if DBCLOCK holds);
- metis `deploymentOpen`;
- from qti-pie's report, 11 not needed at 64da76fa: [q#5] admit-rows.sql, [q#9] pieces.ts/resolveIn, [q#30], [q#31], [q#32], [q#33], [q#34], [q#35], [q#36], [q#37], [q#38]; plus qti-pie's findings §3343 and §3395, and the stale status index (rows 5, 53, 60, 73 and entries 13, 27 fixed).

**APPENDQUERY.** Not fixed at hub/main (V; see theme 12). Query entries (9c469bda2, e608b693f) let an owner inserted through an entry take its own appends, and let drawn fields stand in an entry's head. Appending a member to a stored owner's ordered family from a query is still a type error, or `QueriedOwnerAppend`.

**ISEE-PNP's three bind gaps (HANDOFF/ISEE-PNP.md:63-65).**
- At the type level, two of them do not reproduce at hub/main. `ChangeSet.bind`'s `BoundParams` omits the bound names (`Omit<P, keyof A>`), and `BoundRows` refuses a query bound to a scalar parameter ("a query binds a relation parameter…"). Both are in `types/changeset/changeset.ts:918-984`, dated 2026-11-20/21, before the gaps were posted.
- So gaps 1 and 3 must sit on the served path, or on `Query.bind`:
  - gap 1: the served file still lists a bound value as a required input;
  - gap 3: a `Query.bind` or `clocked` wrapper that loses the refusal.
- Gap 2, the stack overflow at load in `keyOf` with a same-named scalar, has no commit naming it in ba267d2a..121dc3fb.
- Status ?. A witness of each is needed: a served-member input type test and a load test. This was not run, per the brief.

## Appendix: every site, by repo

Format: `path:line` | works around | grizzle feature or limit | still needed at hub/main | severity | theme. Paths are relative to each repo root. Line numbers come from each sweep's read and may move.

### metis (~/Documents/metis)

| site | works around | grizzle | needed | sev | theme |
|---|---|---|---|---|---|
| packages/database/src/postgres/installation.ts:156,166-210 | bin spawned, admission in env | no programmatic migrate/drift | yes V | ERG | 1 |
| installation.ts:206 | RDS master IAM bootstrap | no IAM provisioning | yes | SEC | 1 |
| installation.ts:242,274,293,407,437,455,470-518; migrated.ts:80-89 | CREATE/DROP DATABASE, TEMPLATE, locale | no database lifecycle | yes (judgement) | ERG | 1 |
| installation.ts:318,336,343-348; migrated.ts:104-137 | vector_ext schema, rds_iam, CONNECT, REVOKE PUBLIC | principals half-provisioned | yes | SEC | 1 |
| installation.ts:322-331,360 | decoder logins found by `__live_` prefix | no decoder-role naming API | yes | SEC | 1 |
| installation.ts:326,398-420,620-650 (`dropLeftRoles`) | leftover roles (42710) | no create-or-adopt | yes | ERG | 1 |
| installation.ts:356,655-670 | ALTER ROLE PASSWORD | no credential mode | yes V | SEC | 1 |
| installation.ts:308,612-618 (`databaseMillis`) | reads transaction_timestamp() | no served clock read | yes | ERG | 11 |
| installation.ts:375; integration/budget/pages.ts:42,71 | pg_stat_statements page budget | no cost counters | yes | PERF | 2 |
| installation.ts:835-975 | publish record by pg_dump/psql | no export/import through laws | yes | SEC | 17 |
| src/postgres/clusters.ts:26-46; clusters.test.ts:51 | pg_plan_advice preload in every cluster spec | cluster contract not data | yes | ERG | 1 |
| src/postgres/principals.ts:3-8,24 | C.UTF-8 assumed; ROLE_PREFIX_BYTES=13 | contract unstated; prefix rule | yes | WRONG | 1 |
| src/logins.ts:86-110 | IAM `__live_*` wildcard; census patterns sliced | no role-name pattern API | yes | SEC | 1 |
| src/logins.ts:40,55,68,75,79,101; installation.ts:825; integration/suite/logins.ts:26 | AnyLogin widening, `as const satisfies` | roleNameOf over tuples | yes | ERG | 4 |
| src/runtime.ts:59 | POOL_MOST=10 | caller-chosen pool | yes | ERG | 16 |
| src/runtime.ts:318-323 | decoder login for every reading login | LiveSource required | yes | PERF | 16 |
| src/runtime.ts:326-328 | `deploymentOpen` wraps Db.open | n/a | no | DEAD | 4 |
| src/content.ts:76-81 | second login for flat program names | programs not namespaced | yes | ERG | 14 |
| data-infrastructure/scripts/fresh-install.sh:49-84 | migrate twice and drift as a hand gate; cluster bootstrap | check never installs | yes | WRONG | 13, 1 |
| data-infrastructure/scripts/load.ts:137 | CREATE EXTENSION pg_stat_statements | no cost counters | yes | PERF | 2 |
| form-kit/src/validate.ts:387-451,546 | lock count 1280, bootstrap lines, 23-byte name | contract and locks not read from grizzle | yes | ERG | 1 |
| syzkaller-metis/src/target.ts:194 | pg_database/pg_locks counts | no introspection | yes | ERG | 2 |
| database/integration/counted-driver.ts:15-40 | pg.Client subclass to count backends | no session hook | yes (judgement) | ERG | 2 |
| database/integration/suite/files.ts:30-50 | served JSON read via node:fs | servedLogin takes parsed JSON | yes | ERG | 4 |
| database/integration/level-source.ts:48 | level compiled to a gitignored tree; one module instance | schema identity by instance | yes | ERG | 18, 13 |
| database/integration/logins.test.ts:15 | relations typed `unknown` | no AnyRelation | yes | ERG | 4 |
| database/published/migrations/.../19700101000001_mastery_form_ids/02-structure.sql:1-6, 05-publish.sql | hand DROP PUBLICATION | generate drafts no publication drop | yes | WRONG | 13 |
| assignment/src/level.ts:139-150,209 | `g.fn` gen_random_uuid seed | no random draw | yes | ERG | 9 |
| assignment/src/level.ts:1011 | `g.fn` name_keys SQL body | trim chars/replace; U+0130 | maybe (Text.trim/replace exist) | WRONG | 9 |
| assignment/src/level.ts:55-61,84,426; schema/src/auth.ts:227-228,255,260-268; catalog.ts:113-120; numbers.ts; history/src/series.ts:5-30 | series with predecessor law, PLACE_MAX, "unused" rows | APPENDQUERY | yes V | PERF | 12 |
| assignment/src/level.ts:180-195; history/src/strays.ts:1-30 | JSON shredded into leaf rows | no JSON type | yes | ERG | 9 |
| assignment/src/transitions.ts (~20×); workloads.ts:224-252 | every transition stated and clocked | no movable test clock | partly (compileServedMoved) | SEC | 11 |
| schema/src/catalog.ts:356 | `g.fn("ilike")` | no ilike | yes | ERG | 9 |
| schema/src/policy.ts:13-15 | TestTypePattern hand-written | str.regex literal only | yes | WRONG | 5 |
| schema/src/policy.ts:111-115,221 | BandEdge singleton by CHECK | no singleton | yes | ERG | 6 |
| schema/src/vocabulary.ts:6 | Prose `^.*$` | no plain text | yes ? | ERG | 6 |
| schema/src/vocabulary.ts:9; catalog.ts:14-21; policy.ts:11; legacy.ts:17-21 | str.bytes(800, ^.{1,200}$) by hand | byte bound not derived | yes | ERG | 15 |
| schema/src/vocabulary.ts:11-36 (millisTop); delivery/src/level.ts:468-520,705-717 | instant top and UTC day by series | no Instant to date; no date Limit | yes | ERG | 9, 11 |
| schema/src/auth.ts:141-150 + 22 sites; identity/src/programs.ts:29-31; sign-in.ts:64 | caller folds lowerAscii and passes `folded` | generated key, parameter not derived | yes | WRONG | 15 |
| schema/src/auth.ts:178,467-470; catalog.ts:154-191; views.ts:350 | duplicate relations as per-unit indexes | no cross-unit materialisation | yes | PERF | 8 |
| schema/src/auth.ts:207-224,486-499; policy.ts:222-252; pnp.ts:94-110; xp/src/programs.ts:44-60 (38 mirrors, 49 arms) | sums as arm relations | `variant` exists V | adoption | ERG | 6 |
| schema/src/auth.ts:272-330 | one relation per nullable column | no option field | yes | ERG | 6 |
| schema/src/levels.ts:28-60; database/src/schema.ts:3-16 | one linear tower | one base per level (G-8) | yes | ERG | 8 |
| syscall-handlers/src/catalog.ts:39-72; syscall-statements/src/service.ts:310-335 | byX flag plus sentinel; `[true,false]` | no optional param | yes | ERG | 6 |
| syscall-statements/src/service.ts:52-90 | presence as a two-rule union | no exists term | yes | PERF | 6 |
| syscall-handlers/src/offpath.ts:98-115,168 | law and outcome identified by strings | no typed refusals | yes | WRONG | 3 |
| syscall-handlers/src/offpath.ts:140-152 | old key read first (two round trips) | write can't read the key it moves | yes | WRONG | 15 |
| syscall-handlers/src/auth.ts:159-176 | Effect.option(settled) | coarse CallError | yes | SEC | 3 |
| syscall-handlers/src/failure.ts:6; catalog.ts:31 ×2 | CallError to 500 with message | no safe public message | yes | SEC | 3 |
| vendor/den/.../settled.ts (7 imports) | retry wrapper | grizzle never retries | yes | ERG | 3 |
| delivery/src/reads.ts:88-97,820-839 | 7-parameter Term alias | no TermOf | yes V | ERG | 4 |
| delivery/src/live.ts:178,594-605; standing.ts:25; graded-submit.ts:115 | hand-written row and outcome types | RowOf/OutcomeOf unexported | yes V | ERG | 4 |
| delivery/src/live.ts + graded-submit.ts + syscall-handlers (31×) | Arr.head(fromIterable) then orDie | no root one/option | yes V | ERG | 4 |
| 32 files (346×) | `params: {}, facts: {}` | no zero-argument once | yes | ERG | 4 |
| delivery/src/live.ts:120,162,303,364,398,405,414,421,438,444-445,633,785,811,1067,1093; integration/browser/forms.ts:327 | re-decode into brands; Number via toString | domains are not Schemas | yes | WRONG | 5 |
| delivery/src/live.ts:705-725,731 | standing read-back to explain a refusal | no named refusals | yes | WRONG | 3 |
| delivery/src/live.ts:745-760,806 | extra read to explain `unchanged` | unchanged has no reason | yes | ERG | 3 |
| delivery/src/live.ts:216,715 + ~30 orDie | CallError/OpenError orDie | wide error union | yes (judgement) | ERG | 3 |
| delivery/src/live.ts:268-271; essay-grading/src/flow.ts:320-355; proctoring/src/ladder/flow.ts:165,344; analysis/src/report/facts.ts:825-831 | results re-sorted in TypeScript | attach orderBy / ordered families | ? (canonical order ruled; check each) | ERG | 12 |
| delivery/src/assignment-live.ts:61-91; workload.ts:91-93; proctoring/src/session/logins.ts (41×) | clocked mint key restated | key not inferred | yes | ERG | 7 |
| 1185× ChangeSet.empty(X).insert(R, []) (essay.programs.ts, history/src/statements.ts, xp/src/programs.ts:34-60) | write shape declared by empty inserts | no rowless declaration | yes | ERG | 7 |
| history/src/statements.ts:702-717 | WholeFacts `-?` | InputOf facts all optional | yes | ERG | 4 |
| history/src/patterns.ts:5-8; values.ts:4-7 | regexes and bounds restated | no field decoders | yes | WRONG | 5 |
| history/src/catalog.ts:340-370 | withGradePool re-implements a view | derived per unit not materialised | yes | WRONG | 8 |
| history/src/seed.ts:1-30 | UUIDv5 in TypeScript | no deterministic id term | yes | ERG | 9 |
| analysis/src/report/json-facts.ts:1-115 | JSON validators, TypeScript filter and sort | no JSON type | yes | ERG | 9 |
| json/src/jsonb.ts; analysis/src/report/revision.ts:15-18 | jsonb text order re-implemented to hash | no JSON type | yes | WRONG | 9 |
| speech-flow/src/request.ts:28-46 | hex SHA-256 batch key over a set | no set digest | yes | ERG | 15 |
| speech-flow/src/flow.ts:205-209; nextjs-app/src/server/den/voicing.ts:61 | Sha256 to hex and back | no Schema codec | yes | ERG | 5 |
| speech-flow/src/logins.ts:19-25; ops/src/level.ts:16-20,36-42 | role in one login; check and act in two calls | role per login | yes | SEC | 14 |
| essay-grading/src/roles.ts:7; proctoring/src/analysis/roles.ts:9; gradebook-writeback/src/roles.ts:7; gap-analysis-flow/src/roles.ts:9 | den records insert-only | role modes | yes (by design?) | ERG | 14 |
| proctoring/src/session/suite.ts:38-60 | one rule per relation | no heading-generic rule | yes | ERG | 8 |
| vocabulary/src/vocabulary.ts:26-48 | ±1 codec | family origin 0 | yes | WRONG | 12 |
| key-entry/src/grader-files.ts:41-58 | servedLogin<L> stated by caller, Effect.try | servedLogin untyped and throws | yes | ERG | 4 |
| nextjs-app/src/server/ops.ts:29-46 | heartbeatMs 170000 | caller number | yes V | ERG | 16 |
| nextjs-app/src/server/ops.ts:71-80 | verify cannot say unavailable | Verify arms | yes | ERG | 3 |
| nextjs-app/src/server/ops.ts:161-171,192-215 | path rewrite; OpenAPI served by hand | no base, no document | yes V | ERG | 20 |
| oxlint.config.ts:233-243,266-275 | pg door | raw-SQL owner tooling | yes | SEC | 1 |
| oxlint.config.ts:336-341,367-380 | dynamic-import exceptions | lazy installations | yes | ERG | 18 |
| oxlint.config.ts:144-146,157-162; toolchain.config.ts:9-12,125,136-137; tools/metis-cli/cli/tsconfig.json | generated served and CLI exempt | generated code | judgement | ERG | 20 |
| oxlint.config.ts:441 | no-raw-sql empty | n/a | yes | SEC | 19 |
| AGENTS.md:127,141-142,147-148,188-191,200-201 | regenerate rules; verify-full TLS only; SERIALIZABLE server isolation | artifacts, transport, isolation | yes | ERG | 13, 1 |
| HANDOFF/ISEE-PNP.md:63-65 | 3 bind gaps | served bind | ? (see the checks section) | WRONG | 7 |
| HANDOFF/GEO-FORMS.md:39 | publication drop | generate | yes | WRONG | 13 |
| HANDOFF/ISEE-ADMIN.md:80 | Held_in_program checked needlessly | provable-check elision | yes | PERF | 8 |
| HANDOFF/ISEE-RESULTS.md:105-110 | drops declared one at a time | generate | yes | ERG | 13 |
| HANDOFF/ISEE-PARTS.md:43-55,83-87; COMMON.md:72 | two grizzles in the typecheck | module identity | yes | ERG | 18 |
| docs/cutover/plan/13-grizzle-asks.md | G-2 hybrid (landed in docs: "Hybrid search"), G-3 query vector, G-7 test isolation, G-8 multi-base, APPENDQUERY | various | G-2 ?, G-8 and APPENDQUERY yes | ERG | 8, 12 |
| docs/cutover/testing/02 §5/§7/§8; 11:815-833 | duplication list; testing export | testing entry | yes | ERG | 5, 2 |
| Lane notes: BP-LEVEL D4, D7, D11, D15, findings E, F, G; COMPILER D3, D5; STANDARDS:143; ACCESS:392-398; BP-MCP D5, D19, D37, D42-43; PIPE:111-116; PROD D10, D36; SERVE D39; ASSET-CUT:101 | see themes | see themes | yes | mixed | 8, 11, 12, 13, 14, 19, 20 |
| Lane notes, fixed at 64da76fa: BP-LEVEL findings 1, 2, C/H, 8; D23/D33; :734-741; ACCESS D22, D28; COMMON:85,110; REPIN:66-88 | — | — | no | DEAD | — |

### qti-pie (~/Documents/qti-pie)

| site | works around | grizzle | needed | sev | theme |
|---|---|---|---|---|---|
| packages/pantry/scripts/db.sh:59-62,100,134-138,143,160-223 | database and role lifecycle in psql; spliced password | no provisioning (findings row 5) | yes | SEC | 1 |
| packages/plan-budget/src/database.ts:35-56 | CREATE DATABASE builtin; preload advice | cluster contract | yes | WRONG | 1 |
| packages/pantry/src/test/file-database.ts:4,71,202,205; ledger/src/test/result-install.ts:53 | per-file database copies | no scratch installation | yes | ERG | 1 |
| pantry/src/test/file-database.db.test.ts:56-533; ledger/src/result-install.db.test.ts:66-115 | catalog probes, CREATE ROLE, GRANT CONNECT | no role inspection | yes | ERG | 1, 2 |
| plan-budget/src/population.ts:82,122 | seed copy under replication_role=replica | no bulk load | yes | SEC | 17 |
| plan-budget/src/{plans.ts:204-316,actions.ts:316,344,backend.ts,run-actions.ts,connection.ts}; ledger/budget/plan-budget.ts:637-643 | EXPLAIN, pg_stat_* | no cost counters | yes | PERF | 2 |
| plan-budget/src/served.ts:16-17,480,486 | engine internal imports; prosrc LIKE | no installation map | yes | ERG | 2 |
| ledger/src/test/scanned-rows.ts:150-165,211-441 | PREPARE, advice, pg_stat_user_* | no rows-read counter | yes (witnesses fixed) | PERF | 2 |
| ledger/src/media-served.db.test.ts:347,420-457 | proconfig advice; hand EXPLAIN | same | yes | PERF | 2 |
| AGENTS.md:74-81 | manual owner role grants | provisioning | yes | SEC | 1 |
| AGENTS.md:129-134 | limits list; "a workaround does not close a finding" | — | rule | — | — |
| pantry/src/test/census.ts:194-268,388 | migration SQL parsed by regex (Q10) | installation map | yes | ERG | 2 |
| pantry/src/test/key-copies.ts:31 | key copies from predicates | installation map | yes | ERG | 2 |
| pantry/src/test/merged-axes.ts:46-58 | riding rule re-implemented | installation map | yes | WRONG | 2 |
| pantry/src/test/law-namer.ts:167-250 | law id by search (Q3) | law id lookup (findings: FIXED 0b69d6c8) | ? | DEAD? | 2 |
| pantry/src/test/predicates.ts (1438 lines) | predicate IR decoded and evaluated | no public evaluator | yes | WRONG | 2 |
| pantry/src/test/host-judge.ts (1199); key-breaches.ts; row-evaluation.ts | host judge | insertPreview/rowEvaluator partial | yes | ERG | 2 |
| pantry/src/package/refusal-origin.ts:87 | Law as display text | no Law codec (ruled) | by ruling | ERG | 3 |
| pantry/src/import/refusal.ts:60-300 | BrokenLaws reshaped | untyped refusals | yes | ERG | 3 |
| pantry/src/import/key-text.ts:17 (90 uses, 16 files) | Map keyed by JSON key | ChangeSet rows not PK-keyed | yes | ERG | 7 |
| pantry/src/import/key-text.ts:27; import/overlays/identity.ts:277; qti/identity.ts:174-176,403 | host idDigest held equal by a check | generated cannot cascade into an axis | yes | ERG | 15 |
| qti/names.ts:860,1056; qti/data-ssml.ts:69-100; qti/identity.ts:225 (35 sha256 fields) | explicit digests | key text bound (lawful per the settled decision) | by design | PERF | 15 |
| pantry/src/qti/limits.ts:100-238,391,397 | hand key byte budgets | row 18 OPEN | yes | WRONG | 15 |
| pantry/src/qti/limits.ts:434 | own utf8Length (oracle independence) | — | keep | ERG | 5 |
| pantry/src/qti/limits.ts:255-262 | "" sentinel in keyedAs | partial cast | yes | WRONG | 6 |
| pantry/src/import/pieces.ts:1-19 | host splits | r.tokens/r.split/r.splitLast/r.srcset exist V | no | DEAD | 9 |
| pantry/src/import/names.ts:5,168-183; qti/attributes.ts:220 | namedBy gate (Q18/Q19 answered) | shipped | likely no | DEAD? | 9 |
| pantry/src/import/overlays/package.ts:18,425 | resolveIn | r.decodedPath/r.resolvedWithin exist V | no | DEAD | 9 |
| pantry/src/vocab/data-ssml.ts:8; qti/data-ssml.ts:24 | JSON on the host (row 70) | no JSON | yes | ERG | 9 |
| pantry/src/grammar/domains.ts:3238 | regex intersection (Q8, no lookaround) | patterns as data | yes | PERF | 9 |
| pantry/src/model/folds.ts:1-38; import/fold.ts | generated values computed on the host for copies | generated before copies | yes | ERG | 9 |
| pantry/src/qti/logins.ts:37 | empty-Map inserts (Q2) | rowless declaration | yes | ERG | 7 |
| pantry/src/import/write.ts:746-780 | Struct.omit unit key | insert row type | yes | ERG | 7 |
| pantry/src/db/connection.ts:199-215 | prefix rules restated | prefix checked only at connect | yes | ERG | 1 |
| pantry/src/qti/positions.ts:22-24; ledger/src/sitting-programs.ts:525-527 | rank as count (quadratic) | no rank; key not typed | yes | PERF | 12, 9 |
| pantry/src/qti/node.ts:572-581; model/folds.ts:40 | root is its own parent | tree without an optional parent | yes | ERG | 6 |
| ledger/src/operands.ts:24,32; value-cells.ts:8; grading/answer.ts:81; grading/sitting-input.ts:173 | extra relations for absence; no law over a join | no option; law over a join | variant may help | ERG | 6, 8 |
| ledger/src/ledger.ts:1201-1212 | learner unit, not sitting | nested units refused V | yes | PERF | 8 |
| ledger/src/delivery.ts:40-55,1050-1062 | PartClock stored by hand | derived read in full | yes | PERF | 8 |
| pantry/src/qti/overlay-queries/expression.ts:699; qti/queries.ts:581 | views left unstored | stored check over a pattern doesn't compile | yes | PERF | 8 |
| pantry/src/qti/overlay-queries/identity.ts:222 | `≠ "#"` for charLength>1 | charLength not in queries V | yes | ERG | 9 |
| pantry/src/qti/overlay-queries/interaction.ts:825 | stored set for lack of a literal | no set literal | yes | ERG | 9 |
| pantry/src/qti/queries.ts:2092-2115 | hand union of statement types | extend refuses any | yes | ERG | — |
| ledger/src/sittings.ts:150-163 | separate domain | intentional | keep | ERG | 6 |
| pantry/src/db/layer.ts:26-41 | pool 10 | caller pool | yes | PERF | 16 |
| pantry/src/test/oracle-complete/row-edits-nodes.ts:175; oxlint.config.ts:837-844 | the one cast (`stray as Node["parentKind"]`) | closed ids exclude invalid values (intended) | keep | ERG | — |
| oxlint.config.ts:636-644 | sort-keys because key order is column order | column order by key order | yes | WRONG | — |
| oxlint.config.ts:600-614 | dynamic-import exceptions | lazy installations | yes | ERG | 18 |
| oxlint.config.ts:854 | no-raw-sql empty | — | yes | SEC | 19 |
| oxlint.config.ts:181-189 | bans `@grizzle/**`, which nothing uses | — | no | DEAD | 19 |
| packages/crust/src/regex.ts:1-32; text.ts | grizzle-text re-exported for plate | layering | keep | ERG | — |
| docs/grizzle-findings.md table 1 OPEN 18, 35, 53, 60, 70; FIXED-PENDING 5 | see the rows above | — | 60 is DEAD V; 18, 70 yes; 35 not grizzle's; 53 xs:integer unbounded | mixed | 15, 9 |
| docs/grizzle-findings.md table 2 OPEN 15, 16, 17, 19, 21, 22, 23, 24, 27, 48, 60; FIXED-PENDING 13 | nested family order; db.apply compiles per call; flat relation never split; no lookaround; literal not first operand; member side not a selection; distinct side terms; relation-parameter pattern not delivered; text-cast refusal wording; GoverningOf no dense coordinate; export per-page scan | various | re-check each at hub/main (this audit did not) | mixed | 9, 8, 2 |
| docs/grizzle-findings.md later sections: replace of an unchanged tree quadratic (OPEN), rule over a query fires every row (OPEN), 2BP01 stored-before-generated (OPEN), stored check over a pattern (OPEN) | — | — | yes | PERF/WRONG | 8, 13 |

### edullm (~/Documents/edullm). Old pin; re-audit after the open-work §4 redo.

| site | works around | grizzle | needed | sev | theme |
|---|---|---|---|---|---|
| packages/data/qti-database/src/app.ts:221,257,386,397,412,428,445; content.ts:73,341 | child as a plain param, unscoped role | role contexts/scope not adopted | adoption | SEC | 14 |
| qti-database/src/app.ts:96; content.ts:42 | `Readonly<typeof Ledger.relations>` widening | role entries can't hold derived relations | yes ? | ERG | 14 |
| qti-database/src/app.ts:73; publisher.ts:11 | SERIALIZABLE plus 40001 retry | RC certification (main has borrow-checked RC) | likely no | PERF | 11 |
| qti-database/src/app.ts:105-116 | key projected by hand | no parent-key projection | yes | ERG | 7 |
| qti-database/src/app.ts:423-515 | parameters restated per insert | no row template | yes | ERG | 7 |
| qti-database/src/content.ts:63,97,100; learning-commons/src/logins.ts:98 | Term aliases | no TermOf | yes V | ERG | 4 |
| qti-database/src/content.ts:174 vs 225, 252 vs 261 | rule bodies repeated | query reuse and projection | yes ? | ERG | 7 |
| qti-database/src/content.ts:91; learning-commons/src/schema.ts:557 ×2 | `eq(…, true)` | bool as predicate | yes ? | ERG | 6 |
| qti-database/src/content.ts:93,347; publisher.ts:78-87,112-121 | existence as an option or take(1) | no exists | yes | ERG | 6 |
| qti-database/src/publisher.ts:196-211; data-infrastructure/.../qti-publish.ts:328-340,372-373 | count as an array; reshaping | scalar aggregate attach | yes ? | ERG | 6 |
| qti-database/src/publisher.ts:13 | separate publisher login (served size) | served file per login | yes | PERF | 13 |
| qti-database/src/publisher.ts:2,102 | pantry keyText (gone upstream) | old pin | no | DEAD | — |
| qti-database/src/served-file.d.ts:1-8; learning-commons/src/served-file.d.ts | served JSON typed `unknown` | served typing and size | yes | PERF | 13, 4 |
| qti-app/next.config.ts:22-33 | tracing excludes | artifact layout | yes | PERF | 13 |
| qti-database/src/layer.ts:44-51; publication.ts:38-41,49 | LiveSource for non-watching logins | LiveSource required | yes | ERG | 16 |
| learning-commons/src/logins.ts:318-337 | ChangeSet.empty().read to avoid a slot | LiveSource required | yes | PERF | 16, 7 |
| qti-database/src/layer.ts:27; connection.ts:20; publication.ts:32; learning-commons/src/load.ts:112-130; cluster.ts:18-49 | pool and connect numbers; 60 s timeout | caller numbers; wall-clock connect timeout | yes | WRONG | 16 |
| qti-database/src/publication.ts:32 | idleTimeoutMs max to keep plans | plan cache per session | yes | PERF | 16 |
| qti-database/src/publication.ts:98,122 | Ref-counted retries around settled | settled removed | yes | ERG | 3 |
| qti-database/grizzle.config.ts:18; learning-commons/grizzle.config.ts:17; connection.ts:60-86; cluster.ts:117-134 | runSync connection; admission in env | sync connection at the old pin | no (main takes an Effect) | DEAD | 18 |
| qti-database/src/connection.ts:34-50 vs learning-commons/src/cluster.ts:71-88 | duplicated connection builder | no connection helper | yes | ERG | 18 |
| qti-database/src/clerk.ts:16 | ClerkUser regex copied | no shipped domain | yes | ERG | 5 |
| qti-database/src/ledger.ts:34,37 | anyText; noText | no plain text | yes | ERG | 6 |
| qti-database/src/ledger.ts:136,163; learning-commons/src/schema.ts:240,383,389,392 | keyTextBytes/4 shares | key budgets by hand | yes | WRONG | 15 |
| qti-database/src/versions.ts:20,413 | ItemSet restates Current | derived reads lower levels only | yes | ERG | 8 |
| learning-commons/src/views.ts:3 | a whole level for a derived relation | same | yes | ERG | 8 |
| qti-app/src/server/item.ts:544,579 | sort by place, filter by variable in JavaScript | no attach orderBy or group | yes ? | ERG | 12 |
| qti-app/src/server/item.ts:503-505,572 | multiples deduped and re-expanded | value storage shape | ? | ERG | 6 |
| qti-app/src/server/item.ts (singleOf) | parseLexical plus orDie | lexical text values | yes (variant could type them) | ERG | 5, 6 |
| qti-app/src/lib/ids.ts:22-32 | Brand.nominal | domains not brands | yes | ERG | 5 |
| qti-app/src/server/served.ts:39-40; content.ts:221; preview.tsx:77; alphascience.ts:125 | Arr.head on take(1) | root option | yes V | ERG | 4 |
| qti-app/src/server/calls.ts:7-10,21-28 | rowsOf; committed | Iterable results; CallError | yes | ERG | 4, 3 |
| qti-app/src/server/served.ts:94,281; qti-publish.ts:372-373 | Number(bigint) | bigint naturals | yes | ERG | 4 |
| qti-app/src/server/direct.ts:24-30 | seed drawn on the host | no random draw | yes | ERG | 9 |
| qti-app/src/server/postgres/runtime.ts:154 | omit ParentSpan | DbLayer tracing | ? | ERG | — |
| data-infrastructure/src/local-postgres/qti-publish.ts:194,209,266 | catchIf kind==="refused" | CallError not tag-narrowable | ? | ERG | 3 |
| data-infrastructure/src/local-postgres/qti-migrate.ts:67-104,139-150,160 | raw pg client, rds_iam, hard-coded logins | no IAM grant; no installed-logins list | yes | WRONG | 1 |
| data-infrastructure/src/local-postgres/qti-migrate.ts:113-132; learning-commons/src/load.ts:363-380 | spawned migrate and uninstall | no programmatic migrate V | yes | ERG | 1 |
| learning-commons/src/load.ts:397,433,447,458,473,495 | pg_database probe, TEMPLATE, gen_random_uuid password, spliced ALTER ROLE PASSWORD, rds_iam | provisioning | yes | SEC | 1 |
| learning-commons/src/load.ts:109,404-412 | raw release-version read by physical name | no installed-state probe | yes | ERG | 2 |
| learning-commons/src/load.ts:771 | migrate success as a schema-match check | no match API | yes | ERG | 13 |
| learning-commons/src/load.ts:26-38,100,703; parts.ts:6-85 | child-process split, staged parts, commit marker | bulk write memory, single thread | yes | PERF | 17 |
| learning-commons/src/load.ts:272-277; schema.ts:147 | Source id hand SHA-256 | explicit tuple digest | yes | ERG | 15 |
| learning-commons/src/schema.ts:130 | Loaded=["current"] | singleton | yes | ERG | 6 |
| learning-commons/src/schema.ts:300; normalize.ts:180,182 | nil uuid and nil digest sentinels | accumulated root seed | yes | ERG | 6 |
| learning-commons/src/schema.ts:247,255 | cast after lowerAscii | refinement dropped | yes ? | ERG | 9 |
| learning-commons/src/schema.ts:486,524,527,535 | ModifiedAfterCreated ×4 | no heading-generic law | yes | ERG | 8 |
| learning-commons/src/logins.ts:45 | insertAll with empty arrays | rowless declaration | yes | ERG | 7 |
| learning-commons/src/logins.ts:250-256 | guard zero for division | positive-divisor proof | yes | ERG | 6 |
| learning-commons/src/normalize.ts:465,984-1016 | DAG unfold; view recomputed in JavaScript | tree from a DAG; check a view | yes | ERG | 17, 8 |
| data-infrastructure/scripts/db.ts:201-202,228,242 | pg_auth_members reverse-engineered | no acting-role API | yes | SEC | 1 |
| pnpm-workspace.yaml:172-174,189-191; turbo.json; .oxfmtrc.json:26-27 | Drizzle frozen; oxfmt held; migrations unformatted | pinning | judgement | ERG | 20 |
| packages/data/database (drizzle.config.ts), nextjs-app, pipeline, data-infrastructure/src/migrations.ts:24, local-postgres.ts:186, integration/prepared-*.ts | main app database still on Drizzle | separate stack | n/a | ERG | — |
| proposals/2026-11-18-grading-in-sql/README.md:17,229-245,377-403 | grading as PL/pgSQL (FNTERMS) | query-language limits | yes | ERG | 9 |
| proposals/2026-11-09-qti-served-workload/README.md:20-38 | build and compile cost | served workload | ? | PERF | 13 |
| upstream/node-textencoder-encodeinto-underfill.md:96-106 | textArray copy | fixed | no | DEAD | — |
| packages/qti-pie/docs/grizzle-findings.md | a strict older subset of qti-pie's (3,529 vs 4,038 lines; missing the tail from :3554) | — | — | — | — |

### den (~/.cache/grizzle/S-RUNNER2-den)

| site | works around | grizzle | needed | sev | theme |
|---|---|---|---|---|---|
| docs/build/spine.md:213-220; repin.md:3-9 | seams taken: CLASH, LIVE-SOURCE, DEFERRABLE, LEASE, DELTAMET, CARRIER, POROUS, DBCLOCK, RETIRE; open: GUARD, SCHEMAMAP | as named | GUARD, SCHEMAMAP open | ERG | 6, 18 |
| packages/den/src/lower/print.ts (2870 lines); integration/slice/generated/*.ts | programs printed as TypeScript | generic builders don't typecheck (POROUS) | yes | ERG | 18 |
| lower/schema.ts:16-25 | option as a relation; union as a relation per variant | SCHEMAMAP; variant exists V | partly | ERG | 6 |
| lower/names.ts:6-24 | clash door | CLASH | yes ? | ERG | 18 |
| runtime/settled.ts:38-43 | own retry | settled removed | yes | ERG | 3 |
| runtime/identity.ts:35-41,120-130 | keys minted as sha256 of NUL-joined parts | explicit tuple digest | yes | ERG | 15 |
| runtime/identity.ts:44-118 | framedText and probe-digest scheme | artifactFormat unexported V | yes | WRONG | 2 |
| runtime/identity.ts:98 | asserts cast | branding | yes | ERG | 5 |
| lower/keys.ts:6-9; spine.md:109 | one sha256 domain for all keys | no contract over sha256 | yes | WRONG | 15 |
| lower/keys.ts:13; print.ts:1070,1175,1428 | DenInstant int8 | no instant plus duration | yes | ERG | 11 |
| lower/keys.ts:20-32 | provisional 64-character bound | key text bound | yes | ERG | 15 |
| runtime/relay.ts:25-110; eligible.ts:15-50 | snapshot hashed as position; host eligibility | watch has no position | yes | PERF | — |
| runtime/ledger.ts:23-42; turn.ts:317-333; seats.ts:84,120 | lost race found by law-name strings | untyped refusals | yes | WRONG | 3 |
| runtime/bind.ts:26-38 | one/only | root cardinality | yes V | ERG | 4 |
| runtime/turn.ts:68,79,911,1330; request.ts:46; census.ts:138 | host-clock lease margin | DBCLOCK taken | likely no | DEAD | 11 |
| docs/build/repin.md:212-220 | one instant per call collides (STAMPRC) | per-key stamp | yes | WRONG | 11 |
| docs/build/repin.md:19,29 | rosters by name; SeatLevel as an extra level | role and fragment limits | yes | ERG | 14 |
| TODO.md:23-26; integration/slice/reads.ts:24 | over-broad SliceBase read (DENSCOPE) | schema.empty | yes | SEC | 14 |
| TODO.md:5-10 | chains grow (RETIRE covers graphs only) | GUARD | yes | PERF | 8 |
| docs/build/spine.md:104-107 | counts-only certification; LiveSource never connects | report; LiveSource | yes | ERG | 2, 16 |
| docs/proposal.md:112,120-123,228-245 | asks 1-3; false 40001 between disjoint SERIALIZABLE writers | as named | ? (RC writes on main) | PERF | 18 |
| oxlint.config.ts:43-49 | dynamic-import exception | lazy installations | yes | ERG | 18 |
| .fallowrc.json:3-10; slice .oxfmtrc.json | fallow entries; migrations ignored | vendoring and byte-exact files | judgement | ERG | 13 |
