/** What the property of update.test.ts reads: its schema, its box, and each case's run. */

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
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A child's latest tick by its key, its sign and tick the payload: metis's PresenceLatest in small. */
const Latest = relation("Latest", { child: int8, sign: int8, tick: int8 }, ["child"])

/** Latest, mutable, in the unit of its child. */
const build = (name: string) =>
	schema(name, [Latest], [unit("Child", { child: int8 }, "keyed"), mutable(Latest)])

type Schema = ReturnType<typeof build>

/** A fact of Latest as the ChangeSet states it. */
interface Fact {
	readonly child: bigint
	readonly sign: bigint
	readonly tick: bigint
}

/** How a case's update states its facts: an array, or a query of a relation parameter, a described member. */
type Form = "enumerated" | "described"

/**
 * Which keys a case's update names beside the stored ones: none; one Latest holds no row at, alone or among the stored
 * ones; or one an earlier stratum of the same ChangeSet inserts (ChangeSet.sequence), which the update's stratum holds.
 */
type Missing = "none" | "alone" | "among" | "sequenced"

/**
 * A case: the children stored, `n`, child i at sign 0, tick 0; how many of them the update changes, `changed`, the
 * first ones, each to tick 1; the form it takes; and the key it names that Latest holds no row at before the call.
 */
interface UpdateCase {
	readonly n: 4 | 8
	readonly changed: 1 | 4
	readonly form: Form
	readonly missing: Missing
}

export const updateGen: Gen<UpdateCase> = (s) => ({
	n: s.draw(element([4, 8] as const)),
	changed: s.draw(element([1, 4] as const)),
	form: s.draw(element(["enumerated", "described"] as const)),
	missing: s.draw(element(["none", "alone", "among", "sequenced"] as const))
})

export type UpdateFeature =
	| `an update ${Form} of held keys is one UPDATE`
	| `an update ${Form} of a key held by an earlier stratum is accepted`
	| `an update ${Form} of a key held nowhere is refused, missing`

/** The stored facts: child i at sign 0, tick 0. */
const storedFacts = (n: number): ReadonlyArray<Fact> =>
	Arr.map(indices(n), (i): Fact => ({ child: BigInt(i + 1), sign: 0n, tick: 0n }))

/** The child no stored row holds: one past the last. */
const absent = (c: UpdateCase): bigint => BigInt(c.n + 1)

/** The facts updated: each stored child, the first `changed` at tick 1, and the absent child where the case names it,
 * least of all by key where it is alone. */
const updateFacts = (c: UpdateCase): ReadonlyArray<Fact> => {
	const held = Arr.map(indices(c.n), (i): Fact => ({
		child: BigInt(i + 1),
		sign: 0n,
		tick: i < c.changed ? 1n : 0n
	}))
	const extra: Fact = { child: absent(c), sign: 1n, tick: 1n }
	switch (c.missing) {
		case "none":
			return held
		case "alone":
			return [extra]
		case "among":
		case "sequenced":
			return [...held, extra]
	}
}

/** Latest's facts of the relation parameter `rows`, a described member. */
const rowsOf = (S: Schema) =>
	query(S).rule((r) => {
		const { child, sign, tick } = v(Latest, "row")
		return r
			.match(r.relation("rows", Latest.fields), { child, sign, tick })
			.find({ child, sign, tick })
	})

/** The insert of the absent child at sign 0, tick 0, the stratum a sequenced case runs before its update. */
const insertAbsent = (S: Schema, c: UpdateCase) =>
	ChangeSet.empty(S).insert(Latest, [{ child: absent(c), sign: 0n, tick: 0n }])

/** The update of a case, after the absent child's insert where it is sequenced, and the parameters its call binds. */
const updateOf = (
	S: Schema,
	c: UpdateCase
): { readonly changes: unknown; readonly params: ParamMap } => {
	const facts = updateFacts(c)
	const sequenced = c.missing === "sequenced"
	switch (c.form) {
		case "enumerated": {
			const update = ChangeSet.empty(S).update(Latest, facts)
			return {
				changes: sequenced ? ChangeSet.sequence(insertAbsent(S, c), update) : update,
				params: {}
			}
		}
		case "described": {
			const update = ChangeSet.empty(S).update(Latest, rowsOf(S))
			return {
				changes: sequenced ? ChangeSet.sequence(insertAbsent(S, c), update) : update,
				params: { rows: facts }
			}
		}
	}
}

/** The put of a case's facts, which an update of held keys sends as many statements as. */
const putOf = (S: Schema, c: UpdateCase): { readonly changes: unknown } => {
	switch (c.form) {
		case "enumerated":
			return { changes: ChangeSet.empty(S).put(Latest, updateFacts(c)) }
		case "described":
			return { changes: ChangeSet.empty(S).put(Latest, rowsOf(S)) }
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

/**
 * One case on a fresh installation: the children stored; the update applied. Where every key it names is held, by the
 * stored rows or by the earlier stratum's insert, it is accepted, Latest holds exactly its facts, and its statements
 * hold no ON CONFLICT and one UPDATE of Latest; where it names a key held nowhere, it is invariant-rejected `missing`,
 * its witness that key of Latest, and Latest holds the stored facts alone.
 */
export const runUpdate = (c: UpdateCase, noteReached: (f: UpdateFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("Update"), "update", {
				programs: {},
				writes: { Latest: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			yield* applied(
				db,
				ChangeSet.empty(S).insert(Latest, storedFacts(c.n)),
				{},
				"the stored children"
			)
			const substrate = yield* Substrate
			const table = fx.table("Latest")
			const stored = substrate.admin.queryValues(
				`SELECT child::text AS c, sign::text AS s, tick::text AS t FROM ${table} ORDER BY child`,
				[]
			)
			const before = yield* stored
			const { changes, params } = updateOf(S, c)
			const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
			const outcome = yield* observed.apply(params)
			const rows = (facts: ReadonlyArray<Fact>) =>
				Arr.map(facts, (f) => [String(f.child), String(f.sign), String(f.tick)])
			if (c.missing === "alone" || c.missing === "among") {
				const value = outcome.value
				if (value._tag !== "InvariantRejected") {
					return assert.fail(
						`an update naming child ${absent(c)}, held nowhere, answered ${value._tag}`
					)
				}
				assert.deepEqual(
					{ refused: value.refused, witness: value.witness },
					{
						refused: { kind: "missing" },
						witness: { kind: "key", relation: "Latest", values: { child: absent(c) } }
					},
					"an update of a key held nowhere is refused, missing, that key of Latest its witness"
				)
				const after = yield* stored
				assert.deepEqual(after, before, "a refused update writes nothing")
				noteReached(`an update ${c.form} of a key held nowhere is refused, missing`)
				return
			}
			assert.equal(outcome.value._tag, "accepted", `a ${c.form} update of held keys is accepted`)
			if (c.missing === "none") {
				const { changes: put } = putOf(S, c)
				const putObserved = yield* observedChange(db, put, attemptLabel, { kind: "none" })
				assert.equal(
					observed.statements.length,
					putObserved.statements.length,
					`a ${c.form} update of held keys sends as many statements as the put of its facts: ${putObserved.statements.length}`
				)
			}
			const texts = Arr.map(observed.statements, (s) => s.sql)
			assert.deepEqual(
				Arr.filter(texts, Str.includes("ON CONFLICT")),
				[],
				`a ${c.form} update's statements, no ON CONFLICT among them`
			)
			assert.equal(
				Arr.filter(texts, (t) => Str.includes("UPDATE")(t) && Str.includes(table)(t)).length,
				1,
				`a ${c.form} update's statements, one UPDATE of Latest among them`
			)
			const after = yield* stored
			assert.deepEqual(after, rows(updateFacts(c)), "Latest holds exactly the facts updated")
			noteReached(
				c.missing === "sequenced"
					? `an update ${c.form} of a key held by an earlier stratum is accepted`
					: `an update ${c.form} of held keys is one UPDATE`
			)
		})
	)
