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

