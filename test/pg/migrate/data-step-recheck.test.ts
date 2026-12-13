/**
 * A data step pays for the judge's premise in its own transaction (physical/ddl/recheck.ts): the judge reads no row a
 * write removes of a closed relation, and none a write adds to one where a contained relation pins its key, since no
 * served write updates or deletes a closed relation's rows; a data step, inside the bracket that lifts the guards, may.
 * So after its statements the bracket refills each stored relation over a closed relation from its definition and
 * checks each rule over a closed relation over every row, before the guards stand again: a custom migration's file
 * through the function `__recheck` the catalog holds (physical/ddl/immutable.ts dataStepBracket, adapter/migrate/apply.ts
 * rechecksRead), a draft's Structure by the steps it drafts after its data steps (deploy/diff/diff.ts recheck).
 *
 * On PostgreSQL 19, over a family of closed relations (data-step-recheck.fixtures.ts): Childless, a rule the judge
 * probes with Child under a negation, whose removed rows no probe reads; Capped, a rule whose probe of Parent's added
 * rows a child's containment prunes; and Toys, stored, whose upkeep reads no row Parent or Toy loses. Each case migrates
 * one data step through the runner as the owner:
 *
 * - a step that deletes a parent's last child, or lowers a parent's cap under a child, a custom migration's or written
 *   at a draft's data step, is refused in its own transaction, naming the law it breaks;
 * - a step that deletes a family, or raises a cap, applies, and Toys holds exactly its definition's rows after it: the
 *   family's toys gone, the raised cap on its toy's row; and where the draft creates Stacked, a stored relation over
 *   Toys alone, Stacked holds exactly its definition's rows too, its fill reading Toys as the re-check's refill leaves it
 *   (deploy/diff/diff.ts storedOrder); where it creates Paired over Stacked and Parent, which the re-check owes a
 *   refill, each holds exactly its definition's rows, Paired filled once, after Stacked, whether the reviewer writes a
 *   step or the draft stands as drafted; and where it creates Raised over Lifted, a stored relation over Toys the judge
 *   keeps, Raised holds exactly its definition's rows, filled after the refill of Toys;
 * - a reviewer's statement at a draft's data-step slot reads Toys current after the one before it added a toy: the
 *   runner sends a checkpoint, SET CONSTRAINTS ALL IMMEDIATE, after each statement at the slot (adapter/migrate/apply.ts
 *   fileSteps), so the rule judge, which the slot's standing SET CONSTRAINTS ALL IMMEDIATE defers to COMMIT where it
 *   fires inside a capture, keeps Toys between them;
 * - the steps a draft's Structure drafts re-check exactly the rules over a column they write, each checked in Validate
 *   no more, and refill exactly the stored relations over one: Mark's v filled with the reviewer's 0 breaks Marked's
 *   rule, refused in Structure;
 * - a draft holds the reviewer re-check exactly where its Structure holds a data step, a placeholder's or a fill grizzle
 *   drafts, the place a reviewer writes a step at, whose writes no reading decides: Toys refilled and every rule over a
 *   closed relation re-checked, which the runner runs exactly where a reviewer's statement stands in the file. A step
 *   written in a placeholder's or a fill's draft that deletes a parent's last child is refused naming Childless; a
 *   draft as drafted stands as written, its reviewer re-check the one statement the runner skips; a draft whose
 *   reviewer re-check is deleted is refused before it runs; one with no data step re-checks nothing.
 *
 * Oracle: the specification above, Toys read against its definition by plain SQL. Features: each step.
 *
 * Each case also reads the installed re-check (physical/ddl/recheck.ts recheckBlock): SET CONSTRAINTS ALL IMMEDIATE
 * between each refill and the statement after it, at which the judge, deferred where it fired nested inside the refill's
 * captures, keeps the stored relations the refill reaches before the next statement reads them. Oracle: the
 * specification.
 *
 * The re-check's refill of Toys is a MERGE whose WHEN NOT MATCHED BY SOURCE PostgreSQL plans as a FULL join, its target
 * read whole beside its definition's rows and joined to them by a hash (sql/bind.ts Binder `merge`), its text the same
 * however the binding reads its target, so its plan alone tells them apart. Each case of the second property installs
 * the family, its tables holding no row or the family's rows, analyzed, and plans every query of its re-check routines
 * under the advice their SET clause carries. Oracle: the plan laws over each plan (test/support/advice.ts lawsHold).
 * Features: what its tables hold.
 */
import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { recheckRows, steps } from "#test/pg/migrate/data-step-recheck.dictionary.ts"
import {
	brokenBy,
	type RecheckRows,
	recheckCase,
	recheckLawsCase,
	type Step
} from "#test/pg/migrate/data-step-recheck.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A data step that breaks a rule over a closed relation is refused in its own transaction naming it, and one that breaks none leaves each stored relation over closed rows its definition's. */
export const aDataStepThatBreaksARuleOverClosedRowsIsRefusedNamingItAndOneThatBreaksNoneLeavesEachStoredRelationItsDefinitions =
	property.exhaust(finite(word(steps)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: steps satisfies ReadonlyArray<Reached<Step>>,
		check:
			({ substrate }, c: Case<Step>) =>
			(step) =>
				Effect.gen(function* () {
					c.note(step)
					const outcome = yield* recheckCase(step)
					const broken = brokenBy[step]
					if (broken === undefined) {
						assert.ok(outcome.applied, `the step applies: ${Arr.join(outcome.refused, ", ")}`)
						assert.ok(
							outcome.equal,
							"Toys, Lifted, and Stacked, Paired and Raised where the draft creates them, hold exactly their definitions' rows after the step"
						)
						return
					}
					assert.ok(!outcome.applied, "the step is refused")
					assert.ok(
						Arr.some(outcome.refused, (display) => Str.includes(broken)(display)),
						`the refusal names ${broken}: ${Arr.join(outcome.refused, ", ")}`
					)
					assert.ok(outcome.equal, "Toys holds its definition's rows: the refused step rolled back")
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "README, Migrations: a data step re-checks every rule and stored relation over an immutable relation before it commits, refused naming the law it breaks; Toys read against its definition by plain SQL"
		},
		box: "each way a data step meets the re-check: a custom migration's file and a draft's data step, each breaking a rule over closed rows or none, and a draft with no data step",
		kept: [
			{
				token: ReplayToken(
					"test/pg/migrate/data-step-recheck.test.ts#aDataStepThatBreaksARuleOverClosedRowsIsRefusedNamingItAndOneThatBreaksNoneLeavesEachStoredRelationItsDefinitions:-:6"
				),
				reason:
					"a reviewer's two statements at a draft's data-step slot, a toy added to parent 1, then Toys read at it: under the slot's standing SET CONSTRAINTS ALL IMMEDIATE the rule judge, fired inside the insert's capture, defers itself to COMMIT, so with no checkpoint between them the read found Toys without the toy and divided by zero (22012)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/recheck.ts",
				original:
					'\t\ts.kind === "modify" && i + 1 < statements.length ? [s, checkpointed] : [s]\n',
				replacement: "\t\t[s]\n",
				why: "No checkpoint follows a refill of the re-check: the judge, fired nested inside the refill's captures, defers itself to COMMIT, so the checks after the refill of Toys read Lifted as it stood before the data step."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\tif (isNonEmpty(r.checks)) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A draft holds no reviewer re-check: a reviewer's step deleting parent 1's last child at a fill's or a placeholder's data step applies, Childless holding parent 1."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\tplace(writer)\n",
				replacement: "\t\t\t\tvoid writer\n",
				why: "structure.stored's steps run as drafted: Stacked, created over Toys, is filled before the reviewer re-check refills Toys under the raised cap, so it keeps Toys' stale cap."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\tvisit(next)\n",
				replacement: "\t\t\t\tvoid next\n",
				why: "A step waits for no write a kept stored table's definition reads: Raised, created over Lifted, is filled before the reviewer re-check refills Toys under the raised cap, which the judge then keeps Lifted by, so Raised keeps Toys' stale cap."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\tif (!this.stored.has(table)) {\n",
				replacement: "\t\t\tif (true) {\n",
				why: "A stored table the migration creates is refilled by the reviewer re-check in place of its fill: a draft creating Paired, as drafted, skips the re-check, and Paired stands empty."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\tfor (const c of laws) {\n",
				replacement: "\t\tfor (const c of laws.filter(() => false)) {\n",
				why: "The steps grizzle drafts re-check no rule over a column they write: the fill of Mark's v at the reviewer's 0 is checked by no statement of Structure."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					'\tconst skipped = new Set(standing.kind === "asWritten" ? standing.rechecks : [])\n',
				replacement: "\tconst skipped = new Set<number>()\n",
				why: "The reviewer re-check runs in a file as drafted: a fill's draft no reviewer wrote a step into pays every rule's check over every row."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original:
					'\t\tif (checkpointed.has(index)) {\n\t\t\tsteps.push({ kind: "checkpoint", after: index })\n\t\t}\n',
				replacement: "",
				why: "No checkpoint after a statement at the draft's data-step slot: the rule judge, deferred under the slot's standing SET CONSTRAINTS ALL IMMEDIATE, keeps Toys only at COMMIT, so the reviewer's statement after the toy's insert reads Toys without it and divides by zero."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: '\t\t\t? Result.err({ kind: "slotRewritten" })\n',
				replacement: "\t\t\t? unrecorded\n",
				why: "A drafted Structure file whose reviewer re-check was deleted runs: its data steps apply with no re-check standing after a reviewer's step."
			},
			{
				file: "packages/engine/src/physical/ddl/recheck.ts",
				original: "\tconst ruled = b.model.rules.filter((r) => readsClosed(r.law.reads))",
				replacement: "\tconst ruled = b.model.rules.filter(() => false)",
				why: "No rule re-checked: a custom step deleting parent 1's last child applies, Childless holding parent 1."
			},
			{
				file: "packages/engine/src/physical/ddl/recheck.ts",
				original: "\t\tif (!overClosed(u)) {",
				replacement: "\t\tif (true) {",
				why: "No stored relation refilled: a step raising parent 1's cap leaves Toys' row at the old cap, the upkeep's insert meeting the row its key holds."
			},
			{
				file: "packages/engine/src/physical/ddl/refill.ts",
				original: "\tconst updating: ReadonlyArray<MergeWhen> = isNonEmpty(rest)\n",
				replacement: "\tconst updating: ReadonlyArray<MergeWhen> = false\n",
				why: "A refill that updates no row past its key: Toys keeps parent 1's old cap after a step raises it."
			},
			{
				file: "packages/engine/src/physical/ddl/refill.ts",
				original:
					'\t\t\t{ match: "NOT MATCHED BY SOURCE", condition: [], action: { kind: "delete" } },',
				replacement:
					'\t\t\t{ match: "NOT MATCHED BY SOURCE", condition: [], action: { kind: "doNothing" } },',
				why: "A refill that deletes no row: Toys keeps the toy of the family a step deleted."
			},
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: "\t\tchecks: isNonEmpty(rechecks)\n",
				replacement: "\t\tchecks: false\n",
				why: "A custom data step's bracket runs no re-check: deleting parent 1's last child applies."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "textParam(dataStepRecheckName)",
				replacement: 'textParam("")',
				why: "The catalog's re-check never found: a custom step lowering parent 1's cap under its child applies."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\tif (isNonEmpty(written)) {\n\t\t\tthis.push("structure.immediate", actionOf(checkedAtOnce))\n',
				replacement:
					'\t\tfor (const law of this.recheck(checks.rules, new Set())) {\n\t\t\trechecked.add(law)\n\t\t}\n\t\tif (isNonEmpty(written)) {\n\t\t\tthis.push("structure.immediate", actionOf(checkedAtOnce))\n',
				why: "A draft re-checks with no data step: the draft opening Note alone holds the reviewer re-check."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\t!rechecked.has(c.law) &&\n",
				replacement: "",
				why: "A rule Structure re-checked is checked in Validate again: Marked_low's check over every row runs twice in the draft widening Mark's v."
			}
		]
	})

/** The re-check routines are planned exactly as the advice their SET clause carries states, the refill reading its target whole beside its definition's rows, joined by a hash, its tables holding no row or the family's. */
export const theRecheckRoutineIsPlannedExactlyAsItsAdviceStatesItsRefillReadingItsTargetWholeBesideItsDefinitionByAHash =
	property.exhaust(finite(word(recheckRows)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: recheckRows satisfies ReadonlyArray<Reached<RecheckRows>>,
		check:
			({ substrate }, c: Case<RecheckRows>) =>
			(rows) =>
				Effect.gen(function* () {
					c.note(rows)
					yield* recheckLawsCase(rows)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the plan laws over each query of the re-check routines as PostgreSQL 19 plans it under the advice their SET clause carries, the refill's target read whole and joined to its definition's rows by a hash"
		},
		box: "the family's re-check routines, its tables holding no row or the family's rows, analyzed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\tconst depth = inner.depth + 1\n\t\tconst level: Env = { ...inner, depth }\n\t\tconst [entry, ...others] = entriesOf([s.using])\n\t\tif (entry === undefined || others.length > 0) {\n\t\t\treturn defect("a MERGE\'s one source, one item")\n\t\t}\n\t\tconst sourceWritten = writtenOf(entry.source)\n\t\tconst sourceAlias = this.#alias(sourceWritten ?? "source")\n\t\tconst source = this.entry(entry, 1, [], level, inner, sourceAlias, undefined, unordered)\n\t\tconst alias = this.#alias(s.alias)\n\t\tconst withTarget = withRelation(level, s.alias, alias, depth, 0)\n\t\tconst here =\n\t\t\tsourceWritten === undefined\n\t\t\t\t? withTarget\n\t\t\t\t: withRelation(withTarget, sourceWritten, sourceAlias, depth, 1)\n\t\tthis.#level(\n\t\t\tname,\n\t\t\t[\n\t\t\t\t{\n\t\t\t\t\tsource: { kind: "read", table: s.table, alias, access: { kind: "whole" } },\n\t\t\t\t\tstep: { join: "cross" },\n\t\t\t\t\titem: {\n\t\t\t\t\t\talias,\n\t\t\t\t\t\tscan: catalogTable === undefined ? { kind: "rows" } : { kind: "seq" }\n\t\t\t\t\t},\n\t\t\t\t\tmethod: "nestedLoop",\n\t\t\t\t\tappended: []\n\t\t\t\t},\n\t\t\t\t{ ...source, method: "hash" }\n\t\t\t],\n\t\t\t[],\n\t\t\t[]\n\t\t)\n\t\tconst [using] = fromOf([source])\n\t\tif (using === undefined) {\n\t\t\treturn defect("a MERGE\'s one source, bound as one item")\n\t\t}\n\t\tconst rename = this.renamer(here)\n\t\treturn {\n\t\t\t...s,\n\t\t\twith: w,\n\t\t\talias,\n\t\t\tusing,\n\t\t\ton: rename.expr(s.on),\n',
				replacement:
					'\t\tconst t = this.written(s.table, s.alias, [s.using], [s.on], inner, name)\n\t\tconst [using] = t.items\n\t\tif (using === undefined || t.items.length !== 1) {\n\t\t\treturn defect("a MERGE\'s one source, bound as one item")\n\t\t}\n\t\tconst rename = this.renamer(t.env)\n\t\treturn {\n\t\t\t...s,\n\t\t\twith: w,\n\t\t\talias: t.alias,\n\t\t\tusing,\n\t\t\ton: allOf(t.where),\n',
				why: "The MERGE's target bound as an UPDATE's or a DELETE's is (Binder `written`), its text the same: the refill advised JOIN_ORDER(r1 r6) NESTED_LOOP_PLAIN(r6) INDEX_SCAN(r6 <Toys' key>), a probe of Toys at each row of its definition, which the FULL join PostgreSQL plans for a MERGE with WHEN NOT MATCHED BY SOURCE cannot follow: NESTED_LOOP_PLAIN(r6) matched, failed, PostgreSQL planning HASH_JOIN(r6), which grizzle does not carry, its Hash Join disabled (Law 1), and Toys' g, p and t bound, read outside its index condition (Law 2)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\t\t\t{ ...source, method: "hash" }\n',
				replacement: '\t\t\t\t{ ...source, method: "nestedLoop" }\n',
				why: "The definition's rows joined to the target by a nested loop: NESTED_LOOP_PLAIN of the refill's source, which the FULL join PostgreSQL plans for a MERGE with WHEN NOT MATCHED BY SOURCE cannot follow, a FULL join of a hash or a merge alone (Law 1)."
			}
		]
	})
