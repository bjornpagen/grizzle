/** What the property of copy-race.test.ts reads: its shape, its box of races, and a race's run through the serial reference. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, int8, natural } from "#compiler/public/fields.ts"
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
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import {
	callStatements,
	type CallInput,
	type InstalledShape,
	type Shape,
	shapeTemplate,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { replaceMigrated } from "#test/support/install-migrate.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation, exploreEnv } from "#test/support/schedules/interleave.ts"
import { type Explained, type RaceTxn, runSerialRace } from "#test/support/schedules/serial.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const Owner = relation("Owner", { owner: int8, v: int8, size: drawn(natural) }, ["owner"])
const Item = relation("Item", { owner: int8, k: int8, pv: accumulated(int8, 0n) }, ["owner", "k"])

/**
 * The copy shape under the name `name`: a counted family of Items under their Owner, each Item holding a copy of its
 * Owner's `v` along the family's owner axis, and Owner mutable in the unit P, so the axis is the containment of each
 * Item's (owner, pv) in its Owner's (owner, v), which a write changes, held by its row probes (laws/model/plan.ts
 * `#ownerCopies`). The role `joiner`'s member `join` inserts an Item of the Owner its facts name, its copy drawn from
 * the Owner it reads, and recounts that Owner's size, so the role writes Item in full, which grants it the recount's
 * UPDATE (physical/ddl/roles.ts ownerHolds): an insert alone of a mutable member holds no UPDATE of its owner; the role `setter`'s member `set` puts an Owner with a new `v`, whose statement writes its stored
 * Items' copies (write/family/copies.ts). Two roles of one login, so each is certified against the other.
 */
const copyShape = (name: string): Shape => {
	const base = schema(
		name,
		[Owner, Item],
		[
			counted(on(Item, "owner"), fin(Owner, "size")),
			contained(on(Item, "owner", "pv"), on(Owner, "owner", "v")),
			mutable(Owner),
			mutable(Item),
			unit("P", { owner: int8 }, "keyed")
		]
	)
	const joiner = role(
		base,
		"joiner",
		{ Owner, Item },
		{ writes: { Item: "write" }, contexts: [], scope: {} }
	)
	const setter = role(
		base,
		"setter",
		{ Owner, Item },
		{ writes: { Owner: "write" }, contexts: [], scope: {} }
	)
	const join = ChangeSet.empty(joiner).insert(joiner.relations.Item, [])
	const set = ChangeSet.empty(setter).put(setter.relations.Owner, [])
	return {
		schema: base,
		roles: { joiner, setter },
		login: login(base, "app", [joiner, setter], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(joiner, { join }), workload(setter, { set })]
		})
	}
}

/** The copy shape installed once per member as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const copyTemplate = shapeTemplate(import.meta, "copy", copyShape)

/** A call of the copy shape: an Item joining an Owner, or a put of an Owner's `v`. */
interface Call {
	readonly member: "join" | "set"
	readonly owner: number
}

/** A race of two calls, each in a session of its own, from Owners 1 and 2 stored at v = 0 with no Item: the first at Owner 1. */
interface CopyRace {
	readonly calls: readonly [Call, Call]
}

const members = ["join", "set"] as const

/** The box, exhausted: each call's member and the second call's Owner. */
export const copyRaces: Gen<CopyRace> = (s) => ({
	calls: [
		{ member: s.draw(element(members)), owner: 1 },
		{ member: s.draw(element(members)), owner: s.draw(element([1, 2] as const)) }
	]
})

export type CopyFeature =
	| "a join beside a put of its Owner's copied value"
	| "a call waiting on a lock the other holds"

/** What a race reaches by its calls alone: a member's insert beside a change of the copied source at one key. */
export const copyRaceFeatures = (race: CopyRace): ReadonlyArray<CopyFeature> =>
	race.calls[0].member !== race.calls[1].member && race.calls[0].owner === race.calls[1].owner
		? ["a join beside a put of its Owner's copied value"]
		: []

/** What a run the serial reference explained reached: a call's step seen waiting on a lock the other call holds, its
 * borrow of the unit P among them. */
const runFeatures = <A>(explained: Explained<A>): ReadonlyArray<CopyFeature> =>
	Arr.some(explained.run.waits, (w) => w.holders.length > 0)
		? ["a call waiting on a lock the other holds"]
		: []

/** A call as its session sends it: its role, its member and its facts, the joining Item's key its session's and the put's `v` its session's. */
const sentOf = (
	call: Call,
	session: number
): { readonly role: string; readonly input: CallInput } =>
	call.member === "join"
		? {
				role: "joiner",
				input: {
					kind: "facts",
					facts: { insert: { Item: [{ owner: BigInt(call.owner), k: BigInt(session + 1) }] } },
					params: {}
				}
			}
		: {
				role: "setter",
				input: {
					kind: "facts",
					facts: { put: { Owner: [{ owner: BigInt(call.owner), v: BigInt(session + 1) }] } },
					params: {}
				}
			}

/**
 * Runs `race` over `s` through the one concurrency driver and its serial reference (schedules/serial.ts runSerialRace),
 * each call a direct transaction of a session of its own, logged in as its role's world, begun as every served write
 * begins (race.ts writeBegin), its statements as its served write's one flight sends them (race.ts
 * callStatements), then committed; every interleaving of the two from Owners 1 and 2 stored at v = 0 with no Item,
 * judged by the calls run alone in an order that respects real time, which must show each call's every answer
 * and leave Owner's and Item's rows, each Item's copy among them, as the run did; and every call of every run commits,
 * the later of two calls at one Owner waiting on the other's locks, so no law refuses either. `note` sees
 * what each explained run reached.
 */
export const runCopyRace = (s: InstalledShape, race: CopyRace, note: (f: CopyFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const sent = [sentOf(race.calls[0], 0), sentOf(race.calls[1], 1)] as const
			const worldOf = (r: string) => s.installed.world(defined(s.shape.roles[r], r))
			const actors = yield* openActors(substrate, {
				s0: { kind: "raw", as: worldOf(sent[0].role) },
				s1: { kind: "raw", as: worldOf(sent[1].role) }
			})
			const env = yield* exploreEnv(substrate)
			/** Each call a run ended otherwise than committed, with how it ended. */
			const refused: Array<string> = []
			const txnOf = (call: Call, session: "s0" | "s1", i: 0 | 1) =>
				Effect.gen(function* () {
					const statements = yield* callStatements(s, {
						session,
						role: sent[i].role,
						member: call.member,
						input: sent[i].input
					})
					const txn: RaceTxn<never> = {
						kind: "direct",
						session,
						begin: writeBegin(s),
						statements: Arr.map(statements, (sql) => ({ sql, footprint: everyRelation })),
						end: "commit"
					}
					return txn
				})
			const txns = [
				yield* txnOf(race.calls[0], "s0", 0),
				yield* txnOf(race.calls[1], "s1", 1)
			] as const
			const state = `SELECT 'Owner'::text, ${s.names.column(Owner, "owner")}::text || ',' || ${s.names.column(Owner, "v")}::text FROM ${s.names.table(Owner)} UNION ALL SELECT 'Item'::text, ${s.names.column(Item, "owner")}::text || ',' || ${s.names.column(Item, "k")}::text || ',' || ${s.names.column(Item, "pv")}::text FROM ${s.names.table(Item)}`
			yield* runSerialRace(
				env,
				{ direct: actors, grizzle: {} },
				{
					name: `copy: ${race.calls[0].member} ${race.calls[0].owner} beside ${race.calls[1].member} ${race.calls[1].owner}`,
					txns,
					reset: Effect.provideService(
						replaceMigrated(s.installed, {
							Owner: [
								{ owner: 1n, v: 0n },
								{ owner: 2n, v: 0n }
							]
						}),
						Substrate,
						substrate
					),
					state: Effect.map(env.observer.queryValues(state, []), (rows) =>
						Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained) => {
					for (const f of runFeatures(explained)) {
						note(f)
					}
					for (const [session, end] of explained.ends) {
						if (end.kind !== "committed") {
							refused.push(
								`${session} ${end.kind} in the run ${Arr.join(explained.run.order, ", ")}`
							)
						}
					}
				}
			)
			assert.deepEqual(refused, [], "every call of every run commits")
		})
	)
