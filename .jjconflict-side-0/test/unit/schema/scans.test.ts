/**
 * A query's declared scans (`.scans(...)` on g.query): the relations it reads whole, binding no key or index prefix of
 * them, written into its description's `scans` set by name; a query declaring none writes the empty set. Next refuses a whole read of a relation the set does not name (GZ0307), so the set is the program's
 * stated cost: a read of every row of each relation it names.
 *
 * Oracle: the specification, program.ts's QueryStart JSDoc and desc.ts's Query `scans`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { repoRoot } from "#test/support/files.ts"

const cases = ["a query scanning two", "a query scanning none"] as const
type Case = (typeof cases)[number]

const Item = g.relation("Item", { id: g.int8, owner: g.int8 }, (i) => [i.id])
const Tag = g.relation("Tag", { id: g.int8, item: g.int8 }, (t) => [t.id])
const L = g.schema("Scanned", [Item, Tag], [])

/** Each case's program and the scans its description must state. */
const programs: Readonly<Record<Case, () => readonly [unknown, ReadonlyArray<string>]>> = {
	"a query scanning two": () => [
		g
			.query("tagged", L)
			.scans(Tag, Item)
			.rule((r) => {
				const { i, t } = r.vars({ i: Item, t: Tag })
				return r
					.atom(Item, { id: i.id, owner: i.owner })
					.atom(Tag, { id: t.id, item: i.id })
					.project({ id: i.id, tag: t.id })
			}),
		["Item", "Tag"]
	],
	"a query scanning none": () => [
		g
			.query("byId", L)
			.params({ id: g.int8 })
			.rule((r, p) => {
				const { i } = r.vars({ i: Item })
				return r.atom(Item, { id: p.id, owner: i.owner }).project({ owner: i.owner })
			}),
		[]
	]
}

/** The one query the layer's description holds. */
const scansOf = (layer: D.Schema): ReadonlyArray<string> =>
	Option.getOrElse(Arr.head(Arr.map(layer.queries, (q) => q.scans)), () => assert.fail("one query"))

export const aProgramsDeclaredScansAreWrittenByName = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const [program, scans] = programs[c]()
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, program }), ([name, value]) => ({
						module: "cases.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer Scanned")
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				assert.deepEqual(
					Arr.sort(scansOf(layer), Order.String),
					Arr.fromIterable(scans),
=======
				assertThat(
					scansOf(layer),
					setOf(Arr.fromIterable(scans)),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				assertThat(
					scansOf(layer),
					setOf(Arr.fromIterable(scans)),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				assertThat(
					scansOf(layer),
					setOf(Arr.fromIterable(scans)),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					`${c}: the relations it declares it reads whole`
				)
			}),
		oracle: {
			kind: "specification",
			name: "program.ts's QueryStart JSDoc and desc.ts's Query scans"
		},
		box: "a query scanning two relations, and a query scanning none",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\t\t\t\t\t\tscans: scans.map((r) => l.ref(r)),\n",
				replacement: "\t\t\t\t\t\t\t\tscans: [],\n",
				why: "A query's declared scans are dropped, so Next refuses the whole read its author declared."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "scans: (first, ...rest) => scanned([first, ...rest])",
				replacement: "scans: (first) => scanned([first])",
				why: "A query keeps only its first declared scan."
			}
		]
	}
)
