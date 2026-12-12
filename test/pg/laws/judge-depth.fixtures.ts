/** What the property of judge-depth.test.ts reads: its schema, its programs, its template and its space. */

import { element } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { generated, int4, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	on,
	pred,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * A key's history, one change after another: its key, the change's place in the key's history and its value, with the
 * place before it generated, as qti-pie's DocumentChange holds `prior`.
 */
const Change = relation.generated(
	"Change",
	{ key: int4, seq: natural, value: int4 },
	["key", "seq"],
	(c) => ({
		prior: generated(int8, Type.cast(Num.sub(Type.base(c.seq), 1n), int8))
	})
)

/**
 * The schema under `name`: Change under the unsealed unit Key at its key, which every write of a key's history adds to,
 * gapless (each change after the first follows one), as qti-pie's TimebackKey holds DocumentChange.
 */
const baseOf = (name: string) =>
	schema(
		name,
		[Change],
		[
			unit("Key", { key: int4 }, "bulk"),
			contained(on(Change, "key", pred("seq")), on(Change, "key", "seq"))
		]
	)

/**
 * The level above it: Step, each change after the first beside the one before it, which no program reads, so it is
 * live and its laws judged on its definition; and its check, a change's value never below the one before it, as
 * qti-pie's ChangeStep and its Change step checks are.
 */
const schemaOf = (name: string) => {
	const base = baseOf(name)
	const Step = derived(
		"Step",
		query(base).rule((r) => {
			const change = v(Change, "change")
			const before = v(Change, "before")
			return r
				.match(Change, {
					key: change.key,
					seq: change.seq,
					value: change.value,
					prior: Type.base(before.seq)
				})
				.match(Change, { key: change.key, seq: before.seq, value: before.value })
				.find({ key: change.key, seq: change.seq, value: change.value, priorValue: before.value })
		})
	)
	return schema.extend(
		[base],
		`${name}_1`,
		[Step],
		[check("Never_falls", Step, (s) => Logic.ge(s.value, s.priorValue))]
	)
}

/** The login's one program: `append`, an insert of the changes its facts state. */
export const programsOf = (name: string) => ({
	append: ChangeSet.empty(baseOf(name)).insert(Change, [])
})

/** The installation, a template each case clones. */
export const judgeDepthTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "judge-depth",
	content: { programs: ["append"] },
	build: (name) => {
		const levels = schemaOf(name)
		return { schema: levels, logins: [fullWorld(levels, programsOf(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const worldOf = (declared: string) => fullWorld(schemaOf(declared), programsOf(declared), [])

/**
 * How many changes key 1's history holds before the call: 2, and the deepest histories of T0's Timeback store, an item's
 * 49 and a test's 236 (QTI-service, 2026-12-12), and 1,000.
 */
export const depths = element([2, 49, 236, 1000] as const)

/** The key every case writes, beside a key of its own history the call never reads. */
const written = 1

/** Key 1's history of `depth` changes, each value its place, and key 2's of three. */
export const factsOf = (depth: number) => ({
	Change: [
		...Array.from({ length: depth }, (_, seq) => ({ key: written, seq: BigInt(seq), value: seq })),
		...Array.from({ length: 3 }, (_, seq) => ({ key: written + 1, seq: BigInt(seq), value: seq }))
	]
})

/** The call adding key 1's next change after `depth` changes, its value its place. */
export const appendOf = (depth: number) =>
	({
		params: {},
		facts: { insert: { Change: [{ key: written, seq: BigInt(depth), value: depth }] } }
	}) as const
