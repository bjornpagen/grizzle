/** What the property of entry-places.test.ts reads: its schema, its box of races, and a race's run through the serial reference. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter } from "effect"
import { openServed } from "#adapter/db/served.ts"
import type { CallError, WriteOutcome } from "#compiler/live/index.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, place } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { type WriteAnswer, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation } from "#test/support/schedules/interleave.ts"
import { rigIn, rigTemplate } from "#test/support/schedules/rig.ts"
import { type Explained, type RaceTxn, runSerialRace } from "#test/support/schedules/serial.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import type { SubstrateCase } from "#test/support/substrate/substrate.ts"
import { tokenOf } from "#test/support/worlds.ts"

const Subject = str.regex("^u_[a-z]{1,8}$")

/** A board's numbered flag, in the unit Board: its place's group is its board. */
const Flag = relation("Flag", { board: int4, flag: place, reason: int4, by: Subject }, [
	"board",
	"flag"
])

/** A sheet's numbered note, in no unit: its place's group is its sheet, its head's lock the only one a call takes. */
const Note = relation("Note", { sheet: int4, note: place, reason: int4, by: Subject }, [
	"sheet",
	"note"
])

const Session = context.claims("Session", { sub: Subject })

/** The subject of the race's first call, a second subject, and a third, whose facts sit outside both calls' entries. */
const ann = "u_ann"
const bob = "u_bob"
const carl = "u_carl"

/**
 * The schema under the name `name`: Flag in the unit Board, Note in none, each numbered by a place. The role `author`
 * inserts the flags and the notes of its session's subject through the query entries MyFlag and MyNote, stating the
 * group and the reason, its place stamped by the insert and its subject the entry's; its login `server` serves
 * `addFlag` and `addNote`. The role `direct`, which inserts both whole, is the direct writer's.
 */
const entryPlaces = (name: string) => {
	const base = schema(name, [Flag, Note], [unit("Board", { board: int4 }, "keyed")])
	const flags = query(base).rule((r) => {
		const { board, flag, reason, by } = v(Flag, "f")
		return r
			.match(Flag, { board, flag, reason, by })
			.match(Session, { sub: by })
			.find({ board, flag, reason })
	})
	const notes = query(base).rule((r) => {
		const { sheet, note, reason, by } = v(Note, "n")
		return r
			.match(Note, { sheet, note, reason, by })
			.match(Session, { sub: by })
			.find({ sheet, note, reason })
	})
	const author = role(
		base,
		"author",
		{ MyFlag: flags, MyNote: notes },
		{ writes: { MyFlag: "insert", MyNote: "insert" }, contexts: [Session], scope: {} }
	)
	const direct = role(
		base,
		"direct",
		{ Flag, Note },
		{ writes: { Flag: "insert", Note: "insert" }, contexts: [], scope: {} }
	)
	return {
		schema: base,
		author,
		direct,
		server: login(base, "server", [author], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(author, {
					addFlag: ChangeSet.empty(author).insert(author.relations.MyFlag, []),
					addNote: ChangeSet.empty(author).insert(author.relations.MyNote, [])
				})
			]
		})
	}
}

/** The schema's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const entryPlacesRig = rigTemplate(import.meta, "entryplaces", entryPlaces)

/** The relation a race writes: Flag, under the unit Board, or Note, under none. */
type At = "Flag" | "Note"

/** A fact of a race, at its group (board or sheet), its place and its subject. */
interface Placed {
	readonly group: number
	readonly place: number
	readonly by: string
}

/**
 * The transaction raced beside ann's call, which adds a fact at group 1: a served call as `bob`, or as ann in a second
 * session, adding a fact at `group`; or a direct writer inserting `fact`, its place stated, then ending as drawn.
 */
type Rival =
	| { readonly kind: "call"; readonly as: "bob" | "ann again"; readonly group: number }
	| { readonly kind: "direct"; readonly fact: Placed; readonly end: "commit" | "rollback" }

/** A race: the relation, what the group of ann's call holds before it, an outside fact of carl's at place 0 or
 * nothing, and the rival. */
interface PlaceRace {
	readonly at: At
	readonly stored: "nothing" | "carl's place 0"
	readonly rival: Rival
}

const rivals: Arr.NonEmptyReadonlyArray<Rival> = [
	{ kind: "call", as: "bob", group: 1 },
	{ kind: "call", as: "ann again", group: 1 },
	{ kind: "call", as: "bob", group: 2 },
	...Arr.flatMap(["commit", "rollback"] as const, (end) =>
		Arr.map(
			[
				{ group: 1, place: 0, by: carl },
				{ group: 1, place: 1, by: carl },
				{ group: 2, place: 0, by: carl }
			],
			(fact): Rival => ({ kind: "direct", fact, end })
		)
	)
]

/** The box, exhausted: the relation, the group's stored fact, and the rival. */
export const placeRaces: Gen<PlaceRace> = (source) => ({
	at: source.draw(element(["Flag", "Note"] as const)),
	stored: source.draw(element(["nothing", "carl's place 0"] as const)),
	rival: source.draw(element(rivals))
})

export type PlaceRaceFeature =
	| "two calls at one group numbered one after the other"
	| "two calls of one subject at one group numbered one after the other"
	| "a call that waited at its group's head"
	| "a call past an outside fact at its group"
	| "a call that met a direct writer's place at its group"
	| "a call beside a direct writer that rolled back"
	| `the call answered ${Answer["_tag"]}`

/** A call's answer: its outcome, or the refusal it ended with. */
type Answer = WriteAnswer<WriteOutcome<unknown, string>>

/**
 * Runs `race` over a case's clone of the rig through the one concurrency driver and its serial reference
 * (schedules/serial.ts runSerialRace): ann's call a served Db's, called again after each transient refusal as an
 * application does, and its rival, a second served call or a direct writer's transaction begun READ COMMITTED; every
 * interleaving of the two, judged by the transactions run alone in an order that respects real time, which must show
 * each call's answer, the place it read back among it, and the writer's outcomes, and leave both tables' rows as the
 * run did: each call's place one past its group's greatest as the serial order stores it. `note` sees what each
 * explained run reached.
 */
export const runPlaceRace = (
	taken: SubstrateCase<Generated>,
	race: PlaceRace,
	note: (f: PlaceRaceFeature) => void
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const rig = yield* rigIn(taken, entryPlaces)
			const names = namesOf(rig.installed)
			const author = rig.served.roles.author
			const writerAs = (session: string, sub: string) =>
				rig.servedWriter(
					session,
					(context) =>
						openServed(author, { token: tokenOf({ sub }) }).pipe(Effect.provideContext(context)),
					(db) =>
						writeAnswerOf(
							db.workload.addNote.once({ params: {}, facts: { insert: { MyNote: [] } } })
						).pipe(bounded)
				)
			const callOf = (
				writer: Effect.Success<ReturnType<typeof writerAs>>,
				group: number
			): Effect.Effect<Answer, CallError> =>
				(race.at === "Flag"
					? writeAnswerOf(
							writer.db.workload.addFlag.once({
								params: {},
								facts: { insert: { MyFlag: [{ board: group, reason: 7 }] } }
							})
						)
					: writeAnswerOf(
							writer.db.workload.addNote.once({
								params: {},
								facts: { insert: { MyNote: [{ sheet: group, reason: 7 }] } }
							})
						)
				).pipe(bounded)
			const table = race.at === "Flag" ? names.table(Flag) : names.table(Note)
			const columns =
				race.at === "Flag"
					? Arr.map(["board", "flag", "reason", "by"] as const, (f) => names.column(Flag, f))
					: Arr.map(["sheet", "note", "reason", "by"] as const, (f) => names.column(Note, f))
			const insertOf = (fact: Placed) =>
				`INSERT INTO ${table} (${Arr.join(columns, ", ")}) VALUES (${fact.group}, ${fact.place}, 5, '${fact.by}')`
			const annWriter = yield* writerAs("ann", ann)
			const rival = race.rival
			/** The rival's transaction and the grizzle actors of the race: ann's, and the rival's where it is a call. */
			const raced: {
				readonly txn: RaceTxn<Answer>
				readonly grizzle: Readonly<Record<string, typeof annWriter.actor>>
			} =
				rival.kind === "direct"
					? {
							txn: {
								kind: "direct",
								session: "direct",
								begin: beginReadCommittedAction,
								statements: [{ sql: insertOf(rival.fact), footprint: everyRelation }],
								end: rival.end
							},
							grizzle: { ann: annWriter.actor }
						}
					: yield* Effect.map(writerAs("rival", rival.as === "bob" ? bob : ann), (w) => ({
							txn: {
								kind: "grizzle" as const,
								session: "rival",
								label: `${rival.as}'s add at ${rival.group}`,
								call: callOf(w, rival.group),
								footprint: everyRelation
							},
							grizzle: { ann: annWriter.actor, rival: w.actor }
						}))
			const direct = yield* openActors(taken.substrate, {
				direct: { kind: "raw", as: rig.installed.world(rig.worlds.direct) }
			})
			const text = Arr.join(
				Arr.map(columns, (c) => `${c}::text`),
				" || ',' || "
			)
			const state = `SELECT ${text} FROM ${table}`
			yield* runSerialRace(
				rig.env,
				{ direct, grizzle: raced.grizzle },
				{
					name: `ann's add of a ${race.at} at group 1 over ${race.stored}, beside ${Formatter.format(rival)}`,
					txns: [
						{
							kind: "grizzle",
							session: "ann",
							label: `ann's add at 1`,
							call: callOf(annWriter, 1),
							footprint: everyRelation
						},
						raced.txn
					],
					reset: rig.replace(
						race.stored === "nothing" ? [] : [insertOf({ group: 1, place: 0, by: carl })]
					),
					state: Effect.map(rig.env.observer.queryValues(state, []), (rows) =>
						Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					for (const f of runFeatures(race, explained)) {
						note(f)
					}
				}
			)
		})
	)

/** What one explained run of `race` reached, asserting each call answered. */
const runFeatures = (
	race: PlaceRace,
	explained: Explained<Answer>
): ReadonlyArray<PlaceRaceFeature> => {
	const waited = Arr.some(
		explained.run.moves,
		(m) => m.session === "ann" && m.observed._tag === "Waited"
	)
	const end = explained.ends.get("ann")
	if (end?.kind !== "answered") {
		return assert.fail(`an explained run's call answered: ${Formatter.format(end)}`)
	}
	const rival = race.rival
	const rivalEnd = explained.ends.get(rival.kind === "call" ? "rival" : "direct")
	const both =
		rival.kind === "call" &&
		rival.group === 1 &&
		end.retried.answered._tag === "accepted" &&
		rivalEnd?.kind === "answered" &&
		rivalEnd.retried.answered._tag === "accepted"
	return [
		...(both && rival.as === "bob"
			? (["two calls at one group numbered one after the other"] as const)
			: []),
		...(both && rival.as === "ann again"
			? (["two calls of one subject at one group numbered one after the other"] as const)
			: []),
		...(waited ? (["a call that waited at its group's head"] as const) : []),
		...(race.stored === "carl's place 0" && end.retried.answered._tag === "accepted"
			? (["a call past an outside fact at its group"] as const)
			: []),
		...(rival.kind === "direct" && rival.fact.group === 1 && end.retried.refused.length > 0
			? (["a call that met a direct writer's place at its group"] as const)
			: []),
		...(rival.kind === "direct" && rival.end === "rollback" && waited
			? (["a call beside a direct writer that rolled back"] as const)
			: []),
		`the call answered ${end.retried.answered._tag}`
	]
}
