/** What the property of judged-race.test.ts reads: its shape, its box of races, and a race's run through the serial reference. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import {
	contained,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import {
	callStatements,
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

const Parent = relation("Parent", { id: int4, v: int4 }, ["id"])
const Child = relation("Child", { parent: int4, k: int4 }, ["parent", "k"])

/**
 * The adoption shape under the name `name`: a Child is contained in the Parent it names, and Parent is mutable in the
 * unit P, so a write changes the containment's target and grizzle judges it (laws/model/plan.ts targetChanges). The role
 * `adder`'s member `adopt` inserts a Child of the Parent its parameter names, the source's gain; the role `keeper`'s
 * member `drop` deletes the Parent its parameter names, the target's loss. Two roles of one login, each served
 * beside the other.
 */
const adoptionShape = (name: string): Shape => {
	const base = schema(
		name,
		[Parent, Child],
		[
			contained(on(Child, "parent"), on(Parent, "id")),
			mutable(Parent),
			unit("P", { id: int4 }, "keyed")
		]
	)
	const adder = role(
		base,
		"adder",
		{ Parent, Child },
		{ writes: { Child: "insert" }, contexts: [], scope: {} }
	)
	const keeper = role(
		base,
		"keeper",
		{ Parent, Child },
		{ writes: { Parent: "write" }, contexts: [], scope: {} }
	)
	const adopt = ChangeSet.empty(adder).insert(
		adder.relations.Child,
		query(adder).rule((r) => r.find({ parent: param("parent", int4), k: param("k", int4) }))
	)
	const drop = ChangeSet.empty(keeper).deleteWhere({ Parent: { id: param("parent", int4) } })
	return {
		schema: base,
		roles: { adder, keeper },
		login: login(base, "app", [adder, keeper], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(adder, { adopt }), workload(keeper, { drop })]
		})
	}
}

/** The adoption shape installed once per member as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const adoptionTemplate = shapeTemplate(import.meta, "adoption", adoptionShape)

/** A call of the adoption shape: an adoption of a Child of a Parent, or a drop of a Parent. */
interface Call {
	readonly member: "adopt" | "drop"
	readonly parent: number
}

/**
 * Where each call's judge runs: at its COMMIT, one step, or before it, as SET CONSTRAINTS ALL IMMEDIATE, a step of its
 * own, so two calls' judges interleave as two COMMITs' deferred triggers do when they run at once.
 */
const judgings = ["at COMMIT", "before COMMIT"] as const
type Judging = (typeof judgings)[number]

/**
 * A race of two calls, each in a session of its own, from Parents 1 and 2 stored with no Child: the first at Parent 1,
 * both judged where `judged` says.
 */
interface AdoptionRace {
	readonly calls: readonly [Call, Call]
	readonly judged: Judging
}

const members = ["adopt", "drop"] as const

/** The box, exhausted: each call's member, the second call's Parent and where the judges run. */
export const adoptionRaces: Gen<AdoptionRace> = (s) => ({
	calls: [
		{ member: s.draw(element(members)), parent: 1 },
		{ member: s.draw(element(members)), parent: s.draw(element([1, 2] as const)) }
	],
	judged: s.draw(element(judgings))
})

export type AdoptionFeature =
	| "an adoption beside a drop of its Parent"
	| "a call that waited for the other's borrow"
	| "a call refused by the containment"

/** What a race reaches by its calls alone: a gain of the source beside a loss of its target at one key. */
export const raceFeatures = (race: AdoptionRace): ReadonlyArray<AdoptionFeature> =>
	race.calls[0].member !== race.calls[1].member && race.calls[0].parent === race.calls[1].parent
		? ["an adoption beside a drop of its Parent"]
		: []

/** What a run the serial reference explained reached: a step that waited on the other call's lock, or a call refused by the containment, an integrity violation of class 23. */
const runFeatures = <A>(explained: Explained<A>): ReadonlyArray<AdoptionFeature> => [
	...(explained.run.waits.length > 0
		? (["a call that waited for the other's borrow"] as const)
		: []),
	...(Arr.some(
		[...explained.ends.values()],
		(end) =>
			end.kind === "failed" &&
			end.failure._tag === "PgError" &&
			Str.startsWith("23")(end.failure.fields.code)
	)
		? (["a call refused by the containment"] as const)
		: [])
]

/** A call as its session sends it: its role, its member and its parameters, the adoption's Child key its session's. */
const sentOf = (
	call: Call,
	session: number
): { readonly role: string; readonly params: ParamMap } =>
	call.member === "adopt"
		? { role: "adder", params: { parent: call.parent, k: session + 1 } }
		: { role: "keeper", params: { parent: call.parent } }

/**
 * Runs `race` over `s` through the one concurrency driver and its serial reference (schedules/serial.ts runSerialRace),
 * each call a direct transaction of a session of its own, logged in as its role's world, begun READ COMMITTED as its
 * served write is (race.ts writeBegin), its statements as its served write's one flight sends them (race.ts
 * callStatements), then SET CONSTRAINTS ALL IMMEDIATE where the race judges before COMMIT, then committed; every interleaving of the two from Parents 1 and 2 stored, judged by the calls run
 * alone in an order that respects real time, which must show each call's every answer and leave Parent's and Child's
 * rows as the run did. `note` sees what each explained run reached.
 */
export const runAdoption = (
	s: InstalledShape,
	race: AdoptionRace,
	note: (f: AdoptionFeature) => void
) =>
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
			const txnOf = (call: Call, session: "s0" | "s1", i: 0 | 1) =>
				Effect.gen(function* () {
					const statements = yield* callStatements(s, {
						session,
						role: sent[i].role,
						member: call.member,
						input: { kind: "params", params: sent[i].params }
					})
					const txn: RaceTxn<never> = {
						kind: "direct",
						session,
						begin: writeBegin(s),
						statements: Arr.map(
							race.judged === "at COMMIT"
								? statements
								: Arr.append(statements, "SET CONSTRAINTS ALL IMMEDIATE"),
							(sql) => ({ sql, footprint: everyRelation })
						),
						end: "commit"
					}
					return txn
				})
			const txns = [
				yield* txnOf(race.calls[0], "s0", 0),
				yield* txnOf(race.calls[1], "s1", 1)
			] as const
			const state = `SELECT 'Parent'::text, ${s.names.column(Parent, "id")}::text FROM ${s.names.table(Parent)} UNION ALL SELECT 'Child'::text, ${s.names.column(Child, "parent")}::text || ',' || ${s.names.column(Child, "k")}::text FROM ${s.names.table(Child)}`
			yield* runSerialRace(
				env,
				{ direct: actors, grizzle: {} },
				{
					name: `adoption: ${race.calls[0].member} ${race.calls[0].parent} beside ${race.calls[1].member} ${race.calls[1].parent}, judged ${race.judged}`,
					txns,
					reset: Effect.provideService(
						replaceMigrated(s.installed, {
							Parent: [
								{ id: 1, v: 0 },
								{ id: 2, v: 0 }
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
				}
			)
		})
	)
