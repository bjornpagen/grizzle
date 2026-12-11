/**
 * A relation parameter a ChangeSet binds to a query is an input of the call scoped to the ChangeSet it was bound on, as
 * a let is to its body: evaluated once in the state before that ChangeSet's first stratum, and every member and
 * read-back of it that reads it reads that one evaluation (docs/reads-and-writes.md "Writes", ChangeSetDesc
 * `boundRows`, ir/write.ts BoundInput), on PostgreSQL 19: bound on the whole call, a later stratum and a read-back read
 * the rows the bound query had before the change, never the query evaluated again over the state they run in; bound on
 * a part sequenced after another, its rows are the query's after the earlier part's writes.
 *
 * Schema: Item(box, id), Mark(box, id), Log(box, id), each keyed by its box, the unit Box, then its id, every row in
 * one box. `target` is bound to the items no mark holds, so a mark the call adds takes its item out of the target.
 *
 * The space, drawn: the stored items, a nonempty subset of 1..4, and marks, a subset; the first stratum marks the
 * target's items or drawn ids; the target logged in the first stratum, in a second one sequenced after it, in a second
 * part that marks its own target first, or nowhere; a read-back `picked`, declared by the last part, of the target
 * alone, of the target's items the change marked (delta.added(Mark) joined to `target`, riding the first stratum's
 * statement that makes it), or none; `target` bound once on the whole ChangeSet, or by each sequenced part that reads
 * it; and `target` over the unmarked items, or over the items alone, which no stratum of the call writes. Read by one
 * reader in the state it is evaluated in, a stratum's members or a read-back, a binding is a part of that reader's
 * query; read by more than one, or by one in a later state, a later stratum or a read-back after a write, it is
 * carried, filled once into a carrier first among the statements of the first stratum at or after its part's that
 * writes, whatever it reads (write/frontend/compile.ts `later`): both arms are drawn, at the first stratum and at the
 * second. Each case loads its state on a clone of the template and applies its ChangeSet once.
 *
 * Property, per case: the Description holds one binding of `target` on the whole, at stratum 0, and one for each part
 * that reads it on each part, the second's at stratum 1; the program fills a carrier of `target` for each binding it
 * carries and no other (bound-once.fixtures.ts carriedBindings); the call commits and Mark, Log and `picked` are the
 * model's (bound-once.fixtures.ts modelOf), where the last part's read-back of the first stratum's delta reads the
 * second part's binding, not yet evaluated where the delta is made, among them: it runs after the writes, its delta
 * carried out of the first stratum's statement (write/schedule/plan.ts placeReadBacks). Oracle: specification, the
 * model, each binding evaluated once, before its part's first stratum. Kills: each sequenced part's binding evaluated
 * before the call's first stratum, by the ChangeSet (sequence placing it at the combination's stratum 0) and by the
 * plan (every fill before the first stratum), so the second part reads the target before the first stratum's marks; a
 * binding one reader reads a part of its query whatever state it reads, so a later stratum or a read-back alone
 * evaluates it again over the state it runs in; and each reader reading its own copy of every binding, so every later
 * one does.
 *
 * A binding over the items alone, which no stratum writes, so every state of the call reads one target, is carried as
 * one over the unmarked items is: READ COMMITTED gives each statement a snapshot of its own, so two statements that
 * evaluated it could read two targets wherever another call can change what it reads, which the gate refuses where a
 * write follows the first (test/pg/served/bound-rows.test.ts). metis's assign's target test, a read of the catalog the
 * assign never writes, read by its second stratum and its read-backs, is carried so (edullm Q14).
 *
 * And a binding no stratum at or after its part writes, `target` bound on a part of read-backs alone sequenced after
 * the drawn ids' marks: one read-back reads it in its own query; two read its one evaluation, carried after the last
 * stratum, before them (write/schedule/plan.ts step `bound`). Property, per case: the flight fills a carrier after its
 * writes only for two; each read-back reads the target after the marks, Mark the stored marks and the drawn ids.
 * Oracle: specification. Kills: two read-backs reading their own evaluations; the carrier never filled; and the
 * binding evaluated before the call's first stratum, before the marks.
 *
 * Features: each way of marking, logging, reading and binding; each target; a later part's binding that reads the
 * earlier part's writes; a binding read after the first stratum whose re-evaluation reads another target; the
 * read-back carried past its part's later binding; a binding read where the call writes none of what it reads; and,
 * after the writes, one read-back and two, each target, a mark taking an item out of the target.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, Result } from "effect"
import { changeApplication, variantOf } from "#adapter/db/handles.ts"
import { hasProperties } from "#compiler/core/record.ts"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import {
	type AfterSituation,
	afterChangeOf,
	afterFactsOf,
	afterGen,
	afterMarks,
	afterSituations,
	afterTakes,
	boundStrata,
	boxed,
	callFactsOf,
	carriedBindings,
	carriedPastBinding,
	changeOf,
	Item,
	laterBindingCarried,
	laterPartSees,
	Log,
	Mark,
	modelOf,
	Once,
	onceGen,
	onceInstall,
	onceTemplate,
	reevaluationDiffers,
	type Situation,
	situations,
	skipChangeOf,
	skipGen,
	skipModelOf,
	type SkipSituation,
	skipSituations,
	targetAfter,
	twoParts as twoPartsOf,
	unskippedTarget
} from "#test/pg/write/bound-once/bound-once.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A delivered row of `picked` as the property compares it, its id, or a failure naming what it is. */
const pickedId = (row: unknown): number =>
	hasProperties(row) && typeof row["id"] === "number"
		? row["id"]
		: assert.fail(`a row of picked, not ${Formatter.format(row)}`)

/** A relation parameter bound to a query is read once, before the first stratum of the part it is bound on, by every stratum and read-back of that part that reads it. */
export const aRelationParameterBoundToAQueryIsReadOnceBeforeThePartItIsBoundOnByEveryStratumAndReadBackThatReadsIt =
	property.explore(onceGen, {
		needs: { fixture: Substrate.fresh(onceTemplate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ fixture }, k: Case<Situation>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						k.note(c.marked)
						k.note(c.logged)
						k.note(c.read)
						k.note(c.bound)
						k.note(c.over)
						if (c.over === "the items" && (twoPartsOf(c) || c.read !== "no read-back")) {
							k.note("a binding read where the call writes none of what it reads")
						}
						if (laterPartSees(c)) {
							k.note("a later part's binding, after the earlier part's writes")
						}
						if (reevaluationDiffers(c)) {
							k.note("a binding read after the first stratum, its re-evaluation another target")
						}
						if (laterBindingCarried(c)) {
							k.note(
								"a later part's binding carried past its own mark, after the earlier part's writes"
							)
						}
						if (carriedPastBinding(c)) {
							k.note("a read-back carried past its part's later binding")
						}
						const seat = yield* fixture
						const opened = yield* openedIn(
							Once,
							{
								Item: Arr.map(c.items, boxed),
								Mark: Arr.map(c.marks, boxed),
								Log: []
							},
							onceInstall,
							seat
						)
						const admin = seat.substrate.admin
						const names = namesOf(opened.installed)
						const change = changeOf(c)
						const boundRows = defined(changeSetDesc(change), "a ChangeSet's Description").boundRows
						assertThat(
							Arr.map(Rec.values(boundRows), (b) => b.stratum),
							multisetOf(boundStrata(c)),
							"one input for each part that binds target, at its part's first stratum"
						)
						const model = modelOf(c)
						const outcome = yield* withServedDb(
							opened.installed,
							opened.server.roles.app,
							{},
							({ ctx, load }) =>
								Effect.gen(function* () {
									const served = yield* Effect.result(load({ bound: change }))
									if (Result.isFailure(served)) {
										return { kind: "refused" as const, refusal: served.failure }
									}
									const loaded = member(served.success, "bound")
									if (loaded.kind !== "change") {
										return yield* Effect.die(new Error("the ChangeSet loads as a change"))
									}
									const variant = variantOf(ctx, loaded.variants)
									/** The carriers filled within the call's strata, a binding's among them; a carrier around
									 * the strata holds a member slot's facts, the call's own input, staged where two statements
									 * read them (write/program/slot-carriers.ts), never a binding's here, where every part
									 * writes. */
									const carriers = Arr.filter(
										variant.entry.program.statements,
										(s) => s.step.kind === "carrier" && s.step.scope.kind !== "around"
									).length
									assert.equal(
										carriers,
										carriedBindings(c),
										"the program fills a carrier of target for each binding more than one reader or a later one reads, and none for one its one reader reads in its own state, whatever it reads"
									)
									const applied = yield* changeApplication(
										ctx,
										variant
									)({ params: {}, facts: callFactsOf(c) })
									return { kind: "applied" as const, applied }
								})
						)
						const applied =
							outcome.kind === "applied"
								? outcome.applied
								: assert.fail(`the ChangeSet loads, not ${Formatter.format(outcome.refusal)}`)
						const reads =
							applied._tag === "accepted" || applied._tag === "unchanged"
								? applied.reads
								: assert.fail(`the call commits, not ${applied._tag}`)
						/** The ids a table holds, in order. */
						const ids = (table: string) =>
							Effect.map(admin.query(`SELECT id FROM ${table} ORDER BY id`, []), (result) =>
								Arr.map(result.rows, (row) => Number(row["id"]))
							)
						const marks = yield* ids(names.table(Mark))
						const logs = yield* ids(names.table(Log))
						const items = yield* ids(names.table(Item))
						assert.deepEqual<ReadonlyArray<number>>(marks, model.mark, "Mark is the model's")
						assert.deepEqual<ReadonlyArray<number>>(
							logs,
							model.log,
							"Log is the target its part's binding read"
						)
						const picked = hasProperties(reads) ? reads["picked"] : undefined
						const pickedIds = Arr.isArray(picked) ? Arr.map(picked, pickedId) : undefined
						if (model.picked === undefined) {
							assert.equal(pickedIds, undefined, "no part reads picked back")
						} else {
							assertThat(
								defined(pickedIds, "picked's rows"),
								multisetOf(model.picked),
								"picked reads the target its part's binding read"
							)
						}
						assertThat(items, multisetOf(c.items), "no item is written")
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "each binding evaluated once, before its part's first stratum: the first part's over the stored state, the second's after the first stratum's marks (bound-once.fixtures.ts modelOf)"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original:
					"\tconst { top, x, y, bound } = combined(label, a, b, extra, (first) => first.strata.length)",
				replacement: "\tconst { top, x, y, bound } = combined(label, a, b, extra, () => 0)",
				why: "A sequenced part's binding is evaluated before the call's first stratum: the second part's log and read-back read the target before the first stratum's marks, and the last part's read-back of the first stratum's delta reads that target."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: '(b) => b.input.at.kind === "stratum" && b.input.at.stratum === s',
				replacement: "() => s === 0",
				why: "Every carried binding is filled before the first stratum: the second part's binding its read-back carries holds the target before the first stratum's marks."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\tconst inline = states.length <= 1 && states.every((state) => state === stateBefore(stratum))",
				replacement: "\t\t\tconst inline = states.length <= 1",
				why: "A binding one reader reads is a part of its query whatever state it reads: the second part's log, or the read-back alone, evaluates the unmarked items again after the marks, another target than the binding's, and no carrier of it is filled."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\tlater.has(name) ? [] : [[name, rows] as const]",
				replacement: "\t\t\t[[name, rows] as const]",
				why: "Each reader reads its own copy of every binding: the second stratum's log and the read-back evaluate the target again over the state they run in, after the first stratum's marks."
			}
		]
	})

/** The carriers a flight fills after its first write, a binding's evaluated after the last stratum (write/schedule/
 * plan.ts step `bound`) among them; the carriers around the strata, a member slot's facts staged from the call's own
 * arrays, lead every write (write/program/compile.ts borrowsLead). */
const carriersAfterWrites = (
	statements: ReadonlyArray<{ readonly step: { readonly kind: string } }>
): number => {
	const first = Option.getOrElse(
		Arr.findFirstIndex(statements, (s) => s.step.kind === "write" || s.step.kind === "single"),
		() => statements.length
	)
	return Arr.filter(Arr.drop(statements, first), (s) => s.step.kind === "carrier").length
}

/**
 * A binding no stratum at or after its part writes is evaluated once after the writes, before every read-back of it.
 */
export const aBindingNoStratumAtOrAfterItsPartWritesIsEvaluatedOnceAfterTheWritesBeforeEveryReadBackOfIt =
	property.explore(afterGen, {
		needs: { fixture: Substrate.fresh(onceTemplate) },
		situations: afterSituations satisfies ReadonlyArray<Reached<AfterSituation>>,
		check:
			({ fixture }, k: Case<AfterSituation>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						k.note(c.reads)
						k.note(c.over)
						if (afterTakes(c)) {
							k.note("a mark taking an item out of the target")
						}
						const seat = yield* fixture
						const opened = yield* openedIn(
							Once,
							{ Item: Arr.map(c.items, boxed), Mark: Arr.map(c.marks, boxed), Log: [] },
							onceInstall,
							seat
						)
						const admin = seat.substrate.admin
						const names = namesOf(opened.installed)
						const applied = yield* withServedDb(
							opened.installed,
							opened.server.roles.app,
							{},
							({ ctx, load }) =>
								Effect.gen(function* () {
									const served = yield* load({ bound: afterChangeOf(c) })
									const loaded = member(served, "bound")
									if (loaded.kind !== "change") {
										return yield* Effect.die(new Error("the ChangeSet loads as a change"))
									}
									const variant = variantOf(ctx, loaded.variants)
									assert.equal(
										carriersAfterWrites(variant.entry.program.statements),
										c.reads === "two read-backs" ? 1 : 0,
										"the flight fills target's carrier after its writes where two read-backs read it, and none where one does"
									)
									return yield* changeApplication(
										ctx,
										variant
									)({ params: {}, facts: afterFactsOf(c) })
								})
						)
						const reads =
							applied._tag === "accepted" || applied._tag === "unchanged"
								? applied.reads
								: assert.fail(`the call commits, not ${applied._tag}`)
						const marks = yield* Effect.map(
							admin.query(`SELECT id FROM ${names.table(Mark)} ORDER BY id`, []),
							(result) => Arr.map(result.rows, (row) => Number(row["id"]))
						)
						assert.deepEqual<ReadonlyArray<number>>(
							marks,
							afterMarks(c),
							"Mark is the stored marks and the drawn ids"
						)
						const readBack = (name: string): ReadonlyArray<number> | undefined => {
							const rows = hasProperties(reads) ? reads[name] : undefined
							return Arr.isArray(rows) ? Arr.map(rows, pickedId) : undefined
						}
						assertThat(
							defined(readBack("picked"), "picked's rows"),
							multisetOf(targetAfter(c)),
							"picked reads the target after the marks"
						)
						if (c.reads === "two read-backs") {
							assertThat(
								defined(readBack("again"), "again's rows"),
								multisetOf(targetAfter(c)),
								"again reads the one evaluation picked reads"
							)
						}
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the binding evaluated once after the marks: each read-back the items no mark holds then, or every item"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\tconst inline = states.length <= 1 && states.every((state) => state === stateBefore(stratum))",
				replacement: "\t\t\tconst inline = states.every((state) => state === stateBefore(stratum))",
				why: "Two read-backs in the state a binding is evaluated in each read it in its own query: each evaluates the target in a snapshot of its own, and no carrier of it is filled."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: "\tfor (const { input } of bound) {\n\t\tfill(input)\n",
				replacement: "\tfor (const { input } of bound.filter(() => false)) {\n\t\tfill(input)\n",
				why: "A carried binding no stratum at or after its part writes is never filled: the two read-backs read a carrier nothing filled."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\tconst before = occupiedStrata[stateBefore(stratum)]?.[0]",
				replacement: "\t\tconst before = occupiedStrata[0]?.[0]",
				why: "A carried binding is evaluated before the call's first stratum, whatever part it is bound on: the read-backs read the target before the marks, which held the items the marks took out of it."
			}
		]
	})

/**
 * A binding's query reads the call's own relation parameter, which the caller's rows reach through every composite the
 * binding is made on: `target` bound on a union, a sequence, or a sequence of a union (metis's assign: its pick read the
 * call's `titles`) to the items no mark holds that the caller's `skip` names none of. A call's own parameter is never one
 * of a part's private ones, whatever naming the composite's parts are given (write/changeset/value.ts canonicalParts),
 * so the binding reads the rows the caller states.
 */
export const aBindingsQueryReadsTheCallsOwnRelationParameterThroughEveryCompositeItIsBoundOn =
	property.explore(skipGen, {
		needs: { fixture: Substrate.fresh(onceTemplate) },
		situations: skipSituations satisfies ReadonlyArray<Reached<SkipSituation>>,
		check:
			({ fixture }, k: Case<SkipSituation>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						k.note(c.composed)
						k.note(
							Arr.some(c.skip, (id) => c.items.includes(id) && !c.marks.includes(id))
								? "a skipped item of the target"
								: "no item skipped"
						)
						const seat = yield* fixture
						const opened = yield* openedIn(
							Once,
							{
								Item: Arr.map(c.items, boxed),
								Mark: Arr.map(c.marks, boxed),
								Log: []
							},
							onceInstall,
							seat
						)
						const admin = seat.substrate.admin
						const names = namesOf(opened.installed)
						const applied = yield* withServedDb(
							opened.installed,
							opened.server.roles.app,
							{},
							({ ctx, load }) =>
								Effect.gen(function* () {
									const served = yield* load({ bound: skipChangeOf(c) })
									const loaded = member(served, "bound")
									if (loaded.kind !== "change") {
										return yield* Effect.die(new Error("the ChangeSet loads as a change"))
									}
									return yield* changeApplication(
										ctx,
										variantOf(ctx, loaded.variants)
									)({ params: { skip: Arr.map(c.skip, (id) => ({ id })) }, facts: {} })
								})
						)
						assert.ok(
							applied._tag === "accepted" || applied._tag === "unchanged",
							`the call commits, not ${applied._tag}`
						)
						const ids = (table: string) =>
							Effect.map(admin.query(`SELECT id FROM ${table} ORDER BY id`, []), (result) =>
								Arr.map(result.rows, (row) => Number(row["id"]))
							)
						const marks = yield* ids(names.table(Mark))
						const logs = yield* ids(names.table(Log))
						const model = skipModelOf(c)
						assert.deepEqual<ReadonlyArray<number>>(
							logs,
							model.log,
							`Log is the target the caller's skip of ${Formatter.format(c.skip)} leaves, ${Formatter.format(unskippedTarget(c))}`
						)
						assert.deepEqual<ReadonlyArray<number>>(marks, model.mark, "Mark is the model's")
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the binding evaluated once before the call's first stratum over the stored items and marks and the caller's skip: Mark the marks and that target, Log the target"
		},
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/changeset/value.ts",
				original:
					'\t\t\tclosed.set(name, { kind: "rows", origin: name, stratum: 0, rows: query.rows })\n',
				replacement:
					'\t\t\tclosed.set(name, { kind: "rows", origin: name, stratum: 0, rows: renameRowsParams(query.rows, new Map([...rowsParamNames(query.rows)].map((p) => [p, p + "#1"]))) })\n',
				why: "The binding's query reads the call's own parameters under private names, as a part's private ones are renamed: the call's `skip` reaches no use of it, its rows never read by the binding (metis's reading of its by-grade pick, refuted: a call's parameter is never a part's private one)."
			}
		]
	})
