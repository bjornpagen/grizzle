/** What the property of repeat-cost.test.ts reads: its schema, its box, and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import {
	attemptLabel,
	explainedChange,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto, Logic, Text } from "#compiler/public/compute.ts"
import { generated, int4, int8, sha256 } from "#compiler/public/fields.ts"
import { check, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A text by its SHA-256, the digest a key generation the host fills and a row CHECK proves, with its length in UTF-16
 * units generated beside it: qti-pie's Content in small, whose texts publishers send again.
 */
const Content = relation.generated("Content", { text: str.bytes(16_384) }, ["digest"], (row) => ({
	digest: generated(sha256, Crypto.sha256(row.text)),
	units: generated(int4, Text.utf16Length(row.text))
}))

/** A tag by its number, with a label and a weight: a relation of no generated field, its weight at least 1 a law
 * PostgreSQL checks (Weighed), its label's byte bound a CHECK. */
const Tag = relation("Tag", { tag: int8, label: str.bytes(64), weight: int8 }, ["tag"])

const build = (name: string) =>
	schema(name, [Content, Tag], [check("Weighed", Tag, (t) => Logic.ge(t.weight, 1n))])

type Schema = ReturnType<typeof build>

/**
 * A case: the facts of each relation stored, `stored`, and the fresh ones the insert states beside every stored one
 * again, `fresh`.
 */
interface RepeatCase {
	readonly stored: 8 | 32
	readonly fresh: 0 | 3
}

export const repeatGen: Gen<RepeatCase> = (s) => ({
	stored: s.draw(element([8, 32] as const)),
	fresh: s.draw(element([0, 3] as const))
})

export type RepeatFeature = "an exact repeat" | "a repeat beside fresh facts"

/** Content's i-th text: about 2 KB, distinct for each i. */
const textOf = (i: number): string => `${i}:${Str.repeat(8)("é")}${Str.repeat(250)("abcdefgh")}`

/** The texts and tags numbered `from` to `from + n - 1`. */
const contents = (from: number, n: number) =>
	Arr.map(indices(n), (i) => ({ text: textOf(from + i) }))
const tags = (from: number, n: number) =>
	Arr.map(indices(n), (i) => ({ tag: BigInt(from + i), label: `tag ${from + i}`, weight: 1n }))

/** A ChangeSet applied, and its outcome. */
const appliedOutcome = (db: OpenedDb, changes: unknown) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply({})
		return outcome.value
	})

/** A ChangeSet applied, and the tag of its outcome. */
const applied = (db: OpenedDb, changes: unknown) =>
	Effect.map(appliedOutcome(db, changes), (outcome) => outcome._tag)

/** The rows each Insert of the plans returned, over every loop, by the table it inserts into, in no order: the rows it
 * inserted and the rows its arbiter met, one for each row it was proposed, as its DO SELECT returns every row it meets. */
const insertRows = (plans: ReadonlyArray<PlanNode>): Iterable<readonly [string, number]> =>
	Arr.flatMap(plans, (plan) =>
		Arr.flatMap([...planNodes(plan)], (node) =>
			node.nodeType === "ModifyTable" && Option.contains(node.operation, "Insert")
				? [[Option.getOrElse(node.relation, () => ""), node.actualRows * node.actualLoops] as const]
				: []
		)
	)

/**
 * One case on a fresh installation: each relation's stored facts inserted; then an insert of every stored fact again
 * beside the fresh ones explained with ANALYZE in its place and rolled back, each relation's INSERT proposed the fresh
 * facts alone, never a stored one, so no stored fact pays a generated column or a CHECK; then applied, answered
 * unchanged where it states no fresh fact and accepted where it does, each relation holding exactly the facts stated;
 * then a tag stated again with another label, refused on the tag's key law, the met row compared with its request.
 */
export const runRepeat = (c: RepeatCase, noteReached: (f: RepeatFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("RepeatCost"), "repeatcost", {
				programs: {},
				writes: { Content: "insert", Tag: "insert" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const stored = ChangeSet.empty(S)
				.insert(Content, contents(0, c.stored))
				.insert(Tag, tags(0, c.stored))
			const storedTag = yield* applied(db, stored)
			assert.equal(storedTag, "accepted", "the stored facts are accepted")
			const again = ChangeSet.empty(S)
				.insert(Content, contents(0, c.stored + c.fresh))
				.insert(Tag, tags(0, c.stored + c.fresh))
			const explained = yield* explainedChange(db, again, {})
			const substrate = yield* Substrate
			const tables = yield* substrate.admin.queryValues(
				`SELECT relname FROM pg_catalog.pg_class WHERE oid IN ('${fx.table("Content")}'::regclass, '${fx.table("Tag")}'::regclass)`,
				[]
			)
			assertThat(
				insertRows(Arr.map(explained, (p) => p.plan)),
				multisetOf(Arr.map(tables, ([name]): readonly [string, number] => [String(name), c.fresh])),
				`an insert of ${c.stored} stored facts of each relation again beside ${c.fresh} fresh ones proposes the fresh ones alone`
			)
			const againTag = yield* applied(db, again)
			assert.equal(
				againTag,
				c.fresh === 0 ? "unchanged" : "accepted",
				"the insert again is unchanged where it states no fresh fact, else accepted"
			)
			const texts = yield* substrate.admin.queryValues(
				`SELECT text FROM ${fx.table("Content")} ORDER BY text COLLATE "C"`,
				[]
			)
			assert.deepEqual(
				texts,
				Arr.map(
					Arr.sort(
						Arr.map(contents(0, c.stored + c.fresh), (f) => f.text),
						(a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
					),
					(t) => [t]
				),
				"Content holds exactly the texts stated"
			)
			const labels = yield* substrate.admin.queryValues(
				`SELECT tag::text AS t, label AS l FROM ${fx.table("Tag")} ORDER BY tag`,
				[]
			)
			assert.deepEqual(
				labels,
				Arr.map(tags(0, c.stored + c.fresh), (f) => [String(f.tag), f.label]),
				"Tag holds exactly the tags stated"
			)
			const differing = yield* appliedOutcome(
				db,
				ChangeSet.empty(S).insert(Tag, [{ tag: 0n, label: "another", weight: 0n }])
			)
			if (differing._tag !== "invariant-rejected") {
				return assert.fail(
					`a stored tag stated again with another label and weight 0 is refused, not ${differing._tag}`
				)
			}
			assert.deepEqual(
				Arr.map(namedLaws(differing.refused), ({ law }) =>
					law.kind === "check" ? `check ${law.name}` : law.kind
				),
				["check Weighed"],
				"a stored tag stated again with another label and a weight the law Weighed refuses is proposed and refused by Weighed, as were no tag stored at its key, never withheld as the key's conflict"
			)
			noteReached(c.fresh === 0 ? "an exact repeat" : "a repeat beside fresh facts")
		})
	)
