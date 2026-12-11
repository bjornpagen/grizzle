/** What the property of put-all-computed.test.ts reads: its schema, its space and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8, range } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { check, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A learner's latest presence in each of its slots, keyed by its child and its slot, its tick the payload: metis's
 * PresenceLatest as qti-pie's beacon puts it, the child the call's to compute from its one parameter.
 */
const Latest = relation("Latest", { child: int8, slot: int8, tick: int8 }, ["child", "slot"])

/** A stay of a child, keyed by its child and its stretch, no two of a child's stretches overlapping: a range key, whose
 * computed child leaves the host the stretches alone to compare. */
const Stay = relation("Stay", { child: int8, during: range(int4), ref: int8 }, ["child", "during"])

/** Latest and Stay, mutable, in the unit of their child, every tick of Latest at least 0 (Ticked), a CHECK the database
 * judges. */
const build = (name: string) =>
	schema(
		name,
		[Latest, Stay],
		[
			unit("Child", { child: int8 }, "keyed"),
			mutable(Latest),
			mutable(Stay),
			check("Ticked", Latest, (l) => Logic.ge(l.tick, 0n))
		]
	)

type Schema = ReturnType<typeof build>

/** How a case's put states its child: computed from the call's parameter, or stated in every row (the oracle). */
type Form = "computed" | "stated"

/**
 * A case: the slots stored for children 1 and 2, `n` each at tick 0; the slots child 1's put names, `put`, the first
 * `changed` of them at tick 1 and the rest as stored, and slots past `n` new; the laws it breaks, `bad`: none, Stay's
 * range key by two overlapping stays, which the host judges, Ticked by its last slot at tick -1, which the database
 * judges, or both; and the form the put takes, which a refused put takes both of.
 */
interface ComputedCase {
	readonly n: 0 | 4
	readonly put: 2 | 6
	readonly changed: 0 | 2
	readonly bad: Bad
	readonly form: Form
}

export const computedGen: Gen<ComputedCase> = (s) => ({
	n: s.draw(element([0, 4] as const)),
	put: s.draw(element([2, 6] as const)),
	changed: s.draw(element([0, 2] as const)),
	bad: s.draw(element(["none", "overlap", "tick", "both"] as const)),
	form: s.draw(element(["computed", "stated"] as const))
})

/** The laws a case's put breaks: none, Stay's range key, Ticked, or both. */
type Bad = "none" | "overlap" | "tick" | "both"

export type ComputedFeature =
	| `a put ${Form} of ${"new" | "stored"} slots`
	| `a put breaking ${Exclude<Bad, "none">} refused alike computed and stated`

/** The slots child 1's put names, each slot and its tick, its last at -1 where it breaks Ticked. */
const putSlots = (c: ComputedCase) =>
	Arr.map(indices(c.put), (i) => ({
		slot: BigInt(i),
		tick: (c.bad === "tick" || c.bad === "both") && i === c.put - 1 ? -1n : i < c.changed ? 1n : 0n
	}))

/** Child 1's two stays: [0, 4) and [2, 6) where they overlap, else [4, 8). */
const putStays = (c: ComputedCase) => [
	{ during: { start: 0, end: 4 }, ref: 0n },
	{
		during: c.bad === "overlap" || c.bad === "both" ? { start: 2, end: 6 } : { start: 4, end: 8 },
		ref: 1n
	}
]

/** The put of a case and the parameters its call binds: child 1's, its child computed or stated by `form`. */
const putOf = (S: Schema, c: ComputedCase, form: Form) => {
	switch (form) {
		case "computed":
			return {
				put: ChangeSet.empty(S).putAllComputed(
					{ Latest: putSlots(c), Stay: putStays(c) },
					{ child: param("child", int8) }
				),
				params: { child: 1n }
			}
		case "stated":
			return {
				put: ChangeSet.empty(S)
					.put(
						Latest,
						Arr.map(putSlots(c), (r) => ({ child: 1n, ...r }))
					)
					.put(
						Stay,
						Arr.map(putStays(c), (r) => ({ child: 1n, ...r }))
					),
				params: {}
			}
	}
}

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
		return observed
	})

/** A ChangeSet applied with `params`, refused: the laws it names and its witness. */
const refusedBy = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		const value = outcome.value
		if (value._tag !== "invariant-rejected") {
			return assert.fail(`${what} is refused, not ${value._tag}`)
		}
		return { refused: value.refused, witness: value.witness }
	})

/** The relation a refusal of a put breaking `bad` names its row of: Stay's, whose overlap the host judges before any
 * statement, wherever the stays overlap; else Latest's, its slot at tick -1. */
const witnessedIn = (bad: Exclude<Bad, "none">): string => (bad === "tick" ? "Latest" : "Stay")

/**
 * One case on a fresh installation: children 1 and 2 stored at `n` slots each; child 1's put applied, its child computed
 * from the call's parameter or stated in each row. Where it breaks a law, both forms applied, each refused, under the same
 * laws with the same witness, a row of the relation whose law is judged first; else accepted, its statements holding no DELETE of Latest, Latest holding child 1's slots as put, every stored slot
 * the put does not name as stored, and child 2's as stored, and Stay child 1's stays.
 */
export const runComputed = (c: ComputedCase, noteReached: (f: ComputedFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("PutAllComputed"), "putallcomputed", {
				programs: {},
				writes: { Latest: "write", Stay: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			if (c.n > 0) {
				yield* applied(
					db,
					ChangeSet.empty(S).insert(
						Latest,
						Arr.flatMap([1n, 2n], (child) =>
							Arr.map(indices(c.n), (i) => ({ child, slot: BigInt(i), tick: 0n }))
						)
					),
					{},
					"the stored slots"
				)
			}
			if (c.bad !== "none") {
				const bad = c.bad
				/** The put of `form` refused: its laws and its witness. */
				const refusal = (form: Form) => {
					const { put, params } = putOf(S, c, form)
					return refusedBy(db, put, params, `a ${form} put breaking ${bad}`)
				}
				const computed = yield* refusal("computed")
				const stated = yield* refusal("stated")
				assert.deepEqual(
					computed,
					stated,
					`a put breaking ${bad}: refused under the same laws with the same witness, its child computed or stated`
				)
				assert.equal(
					stated.witness.kind === "key" ? stated.witness.relation : stated.witness.kind,
					witnessedIn(bad),
					`a put breaking ${bad}: its witness a row of ${witnessedIn(bad)}`
				)
				noteReached(`a put breaking ${bad} refused alike computed and stated`)
				return
			}
			const { put, params } = putOf(S, c, c.form)
			const observed = yield* applied(db, put, params, `a ${c.form} put`)
			assert.deepEqual(
				Arr.filter(
					Arr.map(observed.statements, (s) => s.sql),
					Str.includes(`DELETE FROM ${fx.table("Latest")}`)
				),
				[],
				`a ${c.form} put's statements, no DELETE of Latest among them`
			)
			const substrate = yield* Substrate
			const stored = yield* substrate.admin.queryValues(
				`SELECT child::text, slot::text, tick::text FROM ${fx.table("Latest")} ORDER BY child, slot`,
				[]
			)
			const named = new Set(Arr.map(putSlots(c), (r) => r.slot))
			/** Child 1's slots, each the put's tick where it names it, else the stored 0, in slot order. */
			const expected = Arr.map(indices(Math.max(c.put, c.n)), (i) => [
				"1",
				String(i),
				named.has(BigInt(i)) ? String(putSlots(c)[i]?.tick) : "0"
			])
			assert.deepEqual(
				stored,
				[...expected, ...Arr.map(indices(c.n), (i) => ["2", String(i), "0"])],
				`a ${c.form} put of ${c.put} slots over ${c.n} stored: child 1's as put, child 2's as stored`
			)
			const stays = yield* substrate.admin.queryValues(
				`SELECT child::text, lower(during)::text, upper(during)::text, ref::text FROM ${fx.table("Stay")} ORDER BY child, during`,
				[]
			)
			assert.deepEqual(
				stays,
				Arr.map(putStays(c), (r) => [
					"1",
					String(r.during.start),
					String(r.during.end),
					String(r.ref)
				]),
				`a ${c.form} put's stays, each at child 1`
			)
			noteReached(`a put ${c.form} of ${c.n === 0 ? "new" : "stored"} slots`)
		})
	)
