/** What epq.test.ts reads: its shape, its witnesses, and each witness's run beside its serial reference. */

import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Fiber, Formatter, Option, Order, String as Str } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, int4, int8, natural } from "#compiler/public/fields.ts"
import {
	contained,
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import {
	callStatements,
	type InstalledShape,
	type Shape,
	shapeTemplate,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { type DirectActor, openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import type { ScheduleOutcome } from "#test/support/schedules/types.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An owner, its v copied into each of its items, counting them. */
const Owner = relation("Owner", { owner: int4, v: int8, items: drawn(natural) }, ["owner"])

/**
 * An owner's item, keyed apart from its owner, in a unit of its own: its score its own field, its cv its owner's v,
 * which only its owner's writes change (write/family/copies.ts), so an item's row is written under two units, its
 * own for its score, its owner's for its copy and its hidden slot.
 */
const itemOf = (key: Keyed) =>
	relation(
		"Item",
		{ id: int4, owner: int4, score: int8, cv: accumulated(int8, 0n) },
		key === "by id" ? ["id"] : ["id", "owner"]
	)

/**
 * How an item is keyed: by its id alone, so a put at its id may move it to another owner's group; or by its id and its
 * owner, so a put at its key never moves it, and its own unit, Item(id), holds none of its owner's.
 */
const keyings = ["by id", "by id and owner"] as const
type Keyed = (typeof keyings)[number]

const epqShape =
	(key: Keyed) =>
	(name: string): Shape => {
		const Item = itemOf(key)
		const S = schema(
			name,
			[Owner, Item],
			[
				counted(on(Item, "owner"), fin(Owner, "items")),
				contained(on(Item, "owner", "cv"), on(Owner, "owner", "v")),
				mutable(Owner),
				mutable(Item),
				unit("Owner", { owner: int4 }, "keyed"),
				unit("Item", { id: int4 }, "keyed")
			]
		)
		const editor = role(S, "editor", wholeEntriesOf(S), {
			writes: { Owner: "write", Item: "write" },
			contexts: [],
			scope: {}
		})
		return {
			schema: S,
			roles: { editor },
			login: login(S, "app", [editor], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(editor, {
						seed: ChangeSet.empty(editor).insert(Owner, []).insert(Item, []),
						recolor: ChangeSet.empty(editor).put(Owner, []),
						score: ChangeSet.empty(editor).put(Item, []),
						dropAndScore: ChangeSet.empty(editor).delete(Item, []).put(Item, []),
						recolorAndScore: ChangeSet.empty(editor).put(Owner, []).put(Item, []),
						dropOwner: ChangeSet.empty(editor).delete(Owner, []),
						append: ChangeSet.empty(editor).insert(Item, [])
					})
				]
			})
		}
	}

/** The shape installed as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const epqTemplates = {
	"by id": shapeTemplate(import.meta, "epq", epqShape("by id")),
	"by id and owner": shapeTemplate(import.meta, "epqOwnerKeyed", epqShape("by id and owner"))
} as const

/** One call of a witness: its member and its facts. */
interface Call {
	readonly member: string
	readonly facts: unknown
}

/** The stored state every witness starts from: owner 1 of v 1, its items 3, 4 and 5, each of score 0. */
const seed: Call = {
	member: "seed",
	facts: {
		insert: {
			Owner: [{ owner: 1, v: 1n }],
			Item: [
				{ id: 3, owner: 1, score: 0n },
				{ id: 4, owner: 1, score: 0n },
				{ id: 5, owner: 1, score: 0n }
			]
		}
	}
}

/** Item 5's score put to 99, in place: a write of item 5's own unit alone. */
const scoreFive: Call = {
	member: "score",
	facts: { put: { Item: [{ id: 5, owner: 1, score: 99n }] } }
}

/** The calls a witness races against `scoreFive`, each writing item 5's row under owner 1's unit (`rivals`). */
const rivalNames = ["recolor", "dropAndScore", "recolorAndScore", "dropOwner", "append"] as const
type Rival = (typeof rivalNames)[number]

/** Each rival's call, by name. */
const rivals: Readonly<Record<Rival, Call>> = {
	/** Owner 1's v put to 9: its copy write sets every item's cv (copies.ts updateWithCopies). */
	recolor: { member: "recolor", facts: { put: { Owner: [{ owner: 1, v: 9n }] } } },
	/** Item 3 deleted, item 4's score put to 7: one merged write of Item, item 5 redrawn into item 3's slot
	 * (removals.ts mergedWrite). */
	dropAndScore: {
		member: "dropAndScore",
		facts: {
			delete: { Item: [{ id: 3, owner: 1, score: 0n }] },
			put: { Item: [{ id: 4, owner: 1, score: 7n }] }
		}
	},
	/** Owner 1's v put to 9 and item 4's score to 7: the refill's copies merged with the put item's row. */
	recolorAndScore: {
		member: "recolorAndScore",
		facts: { put: { Owner: [{ owner: 1, v: 9n }], Item: [{ id: 4, owner: 1, score: 7n }] } }
	},
	/** Owner 1 deleted with every item of it (write/delete/unit.ts). */
	dropOwner: { member: "dropOwner", facts: { delete: { Owner: [{ owner: 1, v: 1n }] } } },
	/** Item 6 appended to owner 1, item 5's successor set (write/family/written.ts seamUpdate). */
	append: { member: "append", facts: { insert: { Item: [{ id: 6, owner: 1, score: 0n }] } } }
}

/** Which call holds item 5 first, its transaction open, while the other runs and may wait on it. */
const holders = ["score first", "rival first"] as const
type Holder = (typeof holders)[number]

interface Witness {
	readonly keyed: Keyed
	readonly rival: Rival
	readonly holder: Holder
}

export type EpqFeature =
	| `keyed ${Keyed}`
	| `rival ${Rival}`
	| Holder
	| "waited on advisory"
	| `waited on ${string}`
	| "waited on nothing"
	| `run again after ${string}`

/** A committed state: every owner's `owner:v:items` and every item's `id:owner:score:cv`, in text order. */
interface State {
	readonly owners: ReadonlyArray<string>
	readonly items: ReadonlyArray<string>
}

/** How a call ended: committed, or refused with its SQLSTATE. */
type Ended = { readonly kind: "committed" } | { readonly kind: "refused"; readonly code: string }

const endedText = (e: Ended): string => (e.kind === "committed" ? "committed" : `refused ${e.code}`)

/**
 * Runs `w` over the race's installation and, for its reference, the same two calls one after the other, in the order
 * the race committed them, over the serial installation; dies where the race leaves another state or another outcome.
 */
export const runWitness = (
	race: { readonly shape: InstalledShape; readonly substrate: Effect.Success<typeof Substrate> },
	serial: { readonly shape: InstalledShape; readonly substrate: Effect.Success<typeof Substrate> },
	w: Witness,
	note: (f: EpqFeature) => void
) =>
	Effect.gen(function* () {
		note(`keyed ${w.keyed}`)
		note(`rival ${w.rival}`)
		note(w.holder)
		const rival = rivals[w.rival]
		const [first, second] = w.holder === "score first" ? [scoreFive, rival] : [rival, scoreFive]
		const raced = yield* Effect.provideService(
			racedRun(race.shape, first, second, note),
			Substrate,
			race.substrate
		)
		const ordered = yield* Effect.provideService(
			serialRun(serial.shape, first, second),
			Substrate,
			serial.substrate
		)
		if (raced.waited !== undefined && raced.waited.locktype !== "advisory") {
			return yield* Effect.die(
				new Error(
					`${second.member} waited on ${Formatter.format(raced.waited)} while ${first.member} held item 5: two served writes met at a row before a borrow ordered them, where EvalPlanQual re-reads that row alone`
				)
			)
		}
		const shown = (r: { readonly state: State; readonly ended: readonly [Ended, Ended] }) =>
			`${first.member} ${endedText(r.ended[0])}, ${second.member} ${endedText(r.ended[1])}; owners ${Arr.join(r.state.owners, " ")}; items ${Arr.join(r.state.items, " ")}`
		const same =
			Arr.join(raced.state.owners, " ") === Arr.join(ordered.state.owners, " ") &&
			Arr.join(raced.state.items, " ") === Arr.join(ordered.state.items, " ") &&
			endedText(raced.ended[0]) === endedText(ordered.ended[0]) &&
			endedText(raced.ended[1]) === endedText(ordered.ended[1])
		if (!same) {
			return yield* Effect.die(
				new Error(
					`${first.member} held item 5 while ${second.member} ran: the race left\n  ${shown(raced)}\nwhere ${first.member} then ${second.member} alone leave\n  ${shown(ordered)}`
				)
			)
		}
	})

/** The editor's statements of `call` in session `session` (race.ts callStatements). */
const statementsOf = (s: InstalledShape, session: string, call: Call) =>
	callStatements(s, {
		session,
		role: "editor",
		member: call.member,
		input: { kind: "facts", facts: call.facts, params: {} }
	})

/** Sends `call`'s statements in `actor`'s transaction, begun as a served write begins, stopping at the first failure. */
const sendCall = (s: InstalledShape, actor: DirectActor, call: Call) =>
	Effect.gen(function* () {
		const statements = yield* statementsOf(s, actor.name, call)
		const begun = yield* actor.perform(writeBegin(s))
		const outcomes: Array<ScheduleOutcome> = [begun]
		for (const sql of statements) {
			if (Arr.some(outcomes, (o) => o._tag !== "Ok")) {
				break
			}
			const outcome = yield* actor.perform({ _tag: "Sql", sql })
			outcomes.push(outcome)
		}
		return outcomes
	})

/** Ends `actor`'s transaction: COMMIT where every statement succeeded, else ROLLBACK, and how the call ended. */
const endCall = (actor: DirectActor, outcomes: ReadonlyArray<ScheduleOutcome>) =>
	Effect.gen(function* () {
		const failed = Arr.findFirst(outcomes, (o) => o._tag !== "Ok")
		if (Option.isSome(failed)) {
			yield* actor.perform({ _tag: "Rollback" })
			return refusedOf(failed.value)
		}
		const ended = yield* actor.perform({ _tag: "Commit" })
		return ended._tag === "Ok" ? ({ kind: "committed" } as const) : refusedOf(ended)
	})

const refusedOf = (o: ScheduleOutcome): Ended => {
	switch (o._tag) {
		case "PgError":
			return { kind: "refused", code: o.fields.code }
		case "RolledBack":
			return { kind: "refused", code: `rolled back at ${o.command}` }
		case "Failed":
			return { kind: "refused", code: Formatter.format(o.error) }
		case "Ok":
			return { kind: "committed" }
	}
}

/** Two editor sessions and the observer, the seed committed. */
const opened = (s: InstalledShape) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const editor = s.installed.world(defined(s.shape.roles["editor"], "editor"))
		const actors = yield* openActors(substrate, {
			w1: { kind: "raw", as: editor },
			w2: { kind: "raw", as: editor }
		})
		const env = yield* exploreEnv(substrate)
		const seeded = yield* sendCall(s, actors.w1, seed)
		const ended = yield* endCall(actors.w1, seeded)
		if (ended.kind !== "committed") {
			return yield* Effect.die(
				new Error(`the seed ${endedText(ended)}: ${Formatter.format(seeded)}`)
			)
		}
		return { substrate, actors, env }
	})

/** The committed state, read by the observer. */
const stateOf = (
	s: InstalledShape,
	observer: Effect.Success<ReturnType<typeof exploreEnv>>["observer"]
) =>
	Effect.gen(function* () {
		const t = s.names
		const rows = (table: string, columns: ReadonlyArray<string>) =>
			observer
				.queryValues(
					`SELECT ${Arr.join(
						Arr.map(columns, (c) => `${c}::text`),
						", "
					)} FROM ${table}`,
					[]
				)
				.pipe(
					Effect.orDie,
					Effect.map((found) =>
						Arr.sort(
							Arr.map(found, (row) =>
								Arr.join(
									Arr.map(row, (x) => String(textOfValue(x))),
									":"
								)
							),
							Order.String
						)
					)
				)
		return {
			owners: yield* rows(t.table(Owner), [
				t.column(Owner, "owner"),
				t.column(Owner, "v"),
				t.column(Owner, "items")
			]),
			items: yield* rows(t.table(itemOf("by id")), [
				t.column(itemOf("by id"), "id"),
				t.column(itemOf("by id"), "owner"),
				t.column(itemOf("by id"), "score"),
				t.column(itemOf("by id"), "cv")
			])
		} satisfies State
	})

/**
 * The race: `first`'s statements sent and its transaction left open; then `second`'s, on a fiber of its own, until they
 * are through or wait on a lock, which `note` records; then `first` ends, then `second`.
 */
const racedRun = (s: InstalledShape, first: Call, second: Call, note: (f: EpqFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const { substrate, actors, env } = yield* opened(s)
			const held = yield* sendCall(s, actors.w1, first)
			const running = yield* Effect.forkChild(sendCall(s, actors.w2, second))
			const waited = yield* Effect.raceFirst(
				running.pipe(Fiber.await, Effect.as(undefined)),
				Effect.orDie(substrate.awaitLockWait(actors.w2.pid, Option.some(actors.w1.pid)))
			)
			note(waited === undefined ? "waited on nothing" : `waited on ${waited.locktype}`)
			const firstEnded = yield* endCall(actors.w1, held)
			const sent = yield* Fiber.join(running)
			const secondEnded = yield* endCall(actors.w2, sent)
			/** A call refused as a transaction rollback (class 40, a concurrent change among them) is a transient refusal,
			 * which the runtime answers by running the call again: so does the race, once its rival has ended. */
			const again = (actor: DirectActor, call: Call, ended: Ended) =>
				ended.kind === "refused" && Str.startsWith("40")(ended.code)
					? sendCall(s, actor, call).pipe(
							Effect.flatMap((outcomes) => endCall(actor, outcomes)),
							Effect.tap(() => Effect.sync(() => note(`run again after ${ended.code}`)))
						)
					: Effect.succeed(ended)
			const firstAgain = yield* again(actors.w1, first, firstEnded)
			const secondAgain = yield* again(actors.w2, second, secondEnded)
			return {
				ended: [firstAgain, secondAgain] as const,
				state: yield* stateOf(s, env.observer),
				waited
			}
		})
	)

/** The reference: `first` committed, then `second`, one after the other. */
const serialRun = (s: InstalledShape, first: Call, second: Call) =>
	Effect.scoped(
		Effect.gen(function* () {
			const { actors, env } = yield* opened(s)
			const firstSent = yield* sendCall(s, actors.w1, first)
			const firstEnded = yield* endCall(actors.w1, firstSent)
			const secondSent = yield* sendCall(s, actors.w2, second)
			const secondEnded = yield* endCall(actors.w2, secondSent)
			return {
				ended: [firstEnded, secondEnded] as const,
				state: yield* stateOf(s, env.observer)
			}
		})
	)

/** Every witness: each keying, each rival, either call first. */
export const witnessesOf = (): Arr.NonEmptyReadonlyArray<Witness> =>
	Arr.flatMap(keyings, (keyed) =>
		Arr.flatMap(rivalNames, (rival) => Arr.map(holders, (holder) => ({ keyed, rival, holder })))
	)
