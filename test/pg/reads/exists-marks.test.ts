/**
 * `r.exists(source, bindings)` is a total bool: in a head it is each row's true or false, never absent, whether a fact of
 * the source holds at the row's bindings (ir/rel.ts MarkJoin, each region row once beside its mark), one mark for one
 * Description however often the head reads it, a conditional reading it as its predicate, and a mark of no binding of
 * the row the same for every row; where a predicate stands it is the semi-join its filter is, and Logic.not of it the
 * anti-join r.not is; inside a filter's disjunction it is a mark the filter reads, and r.not there the mark negated. metis stated each such flag as a two-rule derived relation (SittingStretch's `extended`,
 * FormReference's `sheet`, MemberMark's never-marked arm); each is one head term.
 *
 * The box: Sitting(child, number), Extended(child, number) and Note(child, kind), each keyed by its fields
 * (exists-marks.fixtures.ts), five stored states (no fact any existence reads, some, every one, facts of no sitting, no
 * sitting), each read of the login's workload served.
 *
 * Oracle: the reads' meaning over the stored rows, computed here: each sitting once, its flags whether the stored rows
 * hold the bound fact.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { Db } from "#adapter/public/db.ts"
import { descText } from "#compiler/ir/desc.ts"
import { queryValueDesc } from "#compiler/query/build/query.ts"
import {
	marksAt,
	marksTemplate,
	type Pair,
	type StoredLabel,
	storedGen
} from "#test/pg/reads/exists-marks.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

/** Whether `pairs` holds the pair `p`. */
const holds = (pairs: ReadonlyArray<Pair>, p: Pair): boolean =>
	Arr.some(pairs, (q) => q[0] === p[0] && q[1] === p[1])

/** Rows in their key's order, by each row's fields in the order given, each a plain record of its fields. */
const ordered = <A extends object>(
	rows: ReadonlyArray<A>,
	key: (a: A) => ReadonlyArray<number>
): ReadonlyArray<A> =>
	Arr.map(
		Arr.sort(
			rows,
			Order.mapInput(Order.Array(Order.Number), (a: A) => key(a))
		),
		(a) => ({ ...a })
	)

/** Every head existence is a total bool of each sitting, and a filter's existence its semi-join, its negation its anti-join. */
export const anExistenceIsATotalBoolOfEachRowInAHeadAndItsFilterSemiJoinWhereAPredicateStands =
	property.exhaust(finite(storedGen), {
		needs: { marks: Substrate.fresh(marksTemplate) },
		situations: ["none", "some", "all", "stray", "no sitting"] satisfies ReadonlyArray<StoredLabel>,
		check:
			({ marks }, c: Case<StoredLabel>) =>
			(stored) =>
				marks.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = marksAt(m.declared)
								assert.equal(
									succeeded(descText(queryValueDesc(at.negations.dropped))),
									succeeded(descText(queryValueDesc(at.negations.droppedByNot))),
									"Logic.not of an existence is the Description r.not of it is"
								)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "marks owner" })
								const names = namesOf(m)
								/** The rows `rows` of the table `table`, its two columns `columns`. */
								const insert = (
									table: string,
									columns: readonly [string, string],
									rows: ReadonlyArray<Pair>
								) =>
									rows.length === 0
										? Effect.void
										: owner.query(
												`INSERT INTO ${table} (${Arr.join(columns, ", ")}) VALUES ${Arr.join(
													Arr.map(rows, ([a, b]) => `(${a}, ${b})`),
													", "
												)}`,
												[]
											)
								yield* insert(
									names.table(at.Sitting),
									[names.column(at.Sitting, "child"), names.column(at.Sitting, "number")],
									stored.sittings
								)
								yield* insert(
									names.table(at.Extended),
									[names.column(at.Extended, "child"), names.column(at.Extended, "number")],
									stored.extended
								)
								yield* insert(
									names.table(at.Note),
									[names.column(at.Note, "child"), names.column(at.Note, "kind")],
									stored.notes
								)
								c.note(stored.label)
								const served = yield* servedFixture(m, at.login)
								yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.reader, { token: tokenOf({}) })
									const sittings = Arr.sort(stored.sittings, Order.Array(Order.Number))
									const extended = (p: Pair) => holds(stored.extended, p)
									const noted = (child: number) => holds(stored.notes, [child, 1])
									const anyNote = Arr.some(stored.notes, (n) => n[1] === 2)
									const marked = yield* listedRows(db.workload.marked.once())
									assert.deepEqual(
										ordered(marked, (r) => [r.child, r.number]),
										Arr.map(sittings, ([child, number]) => ({
											child,
											number,
											extended: extended([child, number]),
											noted: noted(child)
										})),
										`${stored.label}: each sitting once, whether it is stretched and its child noted`
									)
									const picked = yield* listedRows(db.workload.picked.once())
									assert.deepEqual(
										ordered(picked, (r) => [r.child, r.number]),
										Arr.map(sittings, ([child, number]) => ({
											child,
											number,
											pick: extended([child, number]) ? number : child,
											extended: extended([child, number])
										})),
										`${stored.label}: the existence a conditional reads, beside it again`
									)
									const any = yield* listedRows(db.workload.anyNote.once())
									assert.deepEqual(
										ordered(any, (r) => [r.child, r.number]),
										Arr.map(sittings, ([child, number]) => ({ child, number, any: anyNote })),
										`${stored.label}: an existence of no binding of the row, one value for every row`
									)
									const kept = yield* listedRows(db.workload.kept.once())
									assert.deepEqual(
										ordered(kept, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											extended([child, number]) ? [{ child, number }] : []
										),
										`${stored.label}: the existence as a filter keeps the stretched sittings`
									)
									const either = yield* listedRows(db.workload.either.once())
									assert.deepEqual(
										ordered(either, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											extended([child, number]) || child === 2 ? [{ child, number }] : []
										),
										`${stored.label}: an existence in a disjunction keeps the stretched sittings and child 2's`
									)
									const neither = yield* listedRows(db.workload.neither.once())
									assert.deepEqual(
										ordered(neither, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											!extended([child, number]) || child === 2 ? [{ child, number }] : []
										),
										`${stored.label}: a negation in a disjunction keeps the sittings not stretched and child 2's`
									)
									const dropped = yield* listedRows(db.workload.dropped.once())
									assert.deepEqual(
										ordered(dropped, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											extended([child, number]) ? [] : [{ child, number }]
										),
										`${stored.label}: its negation as a filter keeps the others`
									)
									const stretched = yield* listedRows(db.workload.stretched.once())
									assert.deepEqual(
										ordered(stretched, (r) => [r.child, r.number]),
										Arr.map(sittings, ([child, number]) => ({
											child,
											number,
											extended: extended([child, number])
										})),
										`${stored.label}: the derived relation's marks`
									)
									const only = yield* listedRows(db.workload.stretchedOnly.once())
									assert.deepEqual(
										ordered(only, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											extended([child, number]) ? [{ child, number }] : []
										),
										`${stored.label}: the derived relation read at its mark true`
									)
									const un = yield* listedRows(db.workload.unstretched.once())
									assert.deepEqual(
										ordered(un, (r) => [r.child, r.number]),
										Arr.flatMap(sittings, ([child, number]) =>
											extended([child, number]) ? [] : [{ child, number }]
										),
										`${stored.label}: the derived relation read at its mark false`
									)
									const bare = yield* listedRows(db.workload.sittingsOnly.once())
									assert.deepEqual(
										ordered(bare, (r) => [r.child, r.number]),
										Arr.map(sittings, ([child, number]) => ({ child, number })),
										`${stored.label}: the derived relation read by no reader of its mark`
									)
								}).pipe(withLayer(served.layer))
								yield* owner.query(
									`INSERT INTO ${names.table(at.Extended)} (${names.column(at.Extended, "child")}, ${names.column(at.Extended, "number")}) SELECT ${names.column(at.Sitting, "child")}, ${names.column(at.Sitting, "number")} FROM ${names.table(at.Sitting)} ON CONFLICT DO NOTHING`,
									[]
								)
								yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.reader, { token: tokenOf({}) })
									const again = yield* listedRows(db.workload.stretched.once())
									assert.deepEqual(
										ordered(again, (r) => [r.child, r.number]),
										Arr.map(
											Arr.sort(stored.sittings, Order.Array(Order.Number)),
											([child, number]) => ({
												child,
												number,
												extended: true
											})
										),
										`${stored.label}: the derived relation's marks after every sitting is stretched`
									)
								}).pipe(withLayer(served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "each read's meaning over the stored rows: each sitting once, each flag whether its bound fact is stored"
		},
		box: "Sitting, Extended and Note of two integer fields each, five stored states, every read of the login's workload served",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original: "\t\ttarget(c.name === node.mark ? test : columnIn(left, c.name))\n",
				replacement: "\t\ttarget(c.name === node.mark ? lit.bool(true) : columnIn(left, c.name))\n",
				why: "A mark join's mark is true of every row: a sitting no Extended row stretches reads as stretched."
			},
			{
				file: "packages/engine/src/scalar/compute/term.ts",
				original: '\t\t\t: { kind: "absent", source: expr.source, bindings: expr.bindings }\n',
				replacement: "\t\t\t: booleanHolds(expr, value)\n",
				why: "Logic.not of an existence is its equality with false, a mark its filter reads, where it is the negation r.not is: two Descriptions of one read."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\t\tconst marks = marksOf(noMarks, this.#filterMarks)\n",
				replacement: "\t\tconst marks = noMarks\n",
				why: "A filter's existence below its conjunction is no mark the filter reads: the read of the sittings stretched or of child 2 is refused."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original: '\t\t\t\treturn lowered(this.opNamed("not", [markOf(desc)], loc))\n',
				replacement: "\t\t\t\treturn lowered(markOf(desc))\n",
				why: "An r.not inside a disjunction reads its existence's mark unnegated: the read of the sittings not stretched or of child 2 keeps the stretched ones."
			}
		]
	})
