/**
 * A snapshot as the description holds it: its name, its parameters (one set, shared by every body) and its bodies, each
 * its name, its cardinality (`q.rule` every tuple, `q.one.rule` exactly one) and its read, built as a query's body is;
 * a principal reads it by its name, as it reads a query; a snapshot of no body is refused GZ0102.
 *
 * Oracle: the specification, desc.ts's Snapshot and SnapshotBody (program.ts's g.snapshot).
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

const cases = ["two bodies over shared parameters", "a principal reading it", "no body"] as const
type Case = (typeof cases)[number]

const Day = g.relation("SnapDay", { learner: g.int8, day: g.int4, xp: g.int8 }, (d) => [
	d.learner,
	d.day
])
const Learner = g.relation("SnapLearner", { learner: g.int8, name: g.str.bytes(64) }, (l) => [
	l.learner
])
const L = g.schema("Snapshots", [Day, Learner], [])

/** A learner's days, every one (its body declaring a whole read of SnapDay), and the learner's own row, exactly one, at one snapshot. */
const activity = g
	.snapshot("activity", L)
	.params({ learner: g.int8 })
	.bodies((q) => ({
		days: q.scans(Day).rule((r, p) => {
			const { d } = r.vars({ d: Day })
			return r
				.atom(Day, { learner: p.learner, day: d.day, xp: d.xp })
				.project({ day: d.day, xp: d.xp })
		}),
		learner: q.one.rule((r, p) => {
			const { l } = r.vars({ l: Learner })
			return r.atom(Learner, { learner: p.learner, name: l.name }).project({ name: l.name })
		})
	}))

const exportsOf: Readonly<Record<Case, () => Readonly<Record<string, unknown>>>> = {
	"two bodies over shared parameters": () => ({ L, activity }),
	"a principal reading it": () => ({
		L,
		activity,
		coach: g.principal("coach", L, [], [activity], [], [], [], [], [], [])
	}),
	"no body": () => ({ L, empty: g.snapshot("empty", L).bodies(() => ({})) })
}

const describe = (c: Case) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries(exportsOf[c]()), ([name, value]) => ({
			module: "snapshots.schema.ts",
			export: name,
			value
		}))
	)

/** A body with its read reduced to the relations its one rule's atoms read. */
interface BodyShape {
	readonly name: string
	readonly cardinality: D.SnapshotBody["cardinality"]
	readonly reads: ReadonlyArray<string>
	readonly scans: ReadonlyArray<string>
}

const shapeOf = (b: D.SnapshotBody): BodyShape => ({
	name: b.name,
	cardinality: b.cardinality,
	reads:
		b.body.kind === "rules"
			? Arr.flatMap(b.body.arms[0].atoms, (a) =>
					a.source.kind === "relation" ? [a.source.name] : []
				)
			: [],
	scans: b.scans
})

export const aSnapshotIsDescribedAsItsNamedBodiesOverItsParameters = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = describe(c)
				if (c === "no body") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) => r.code === "GZ0102" && r.message === "snapshot empty reads at least one body"
							),
						"a snapshot of no body is refused GZ0102"
					)
					return
				}
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				assert.deepEqual(layer.queries, [], "a snapshot is no query")
				const snap = Option.getOrElse(Arr.head(layer.snapshots), () => assert.fail("the snapshot"))
				assert.equal(snap.name, "activity", "the snapshot's name")
				assert.deepEqual(
					snap.params,
					[{ name: "learner", type: { kind: "scalar", type: { kind: "int8" } } }],
					"its parameters, once"
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				assert.deepEqual(
					Arr.sort(
						Arr.map(snap.bodies, shapeOf),
						Order.mapInput(Order.String, (b: BodyShape) => b.name)
					),
					[
						{ name: "days", cardinality: "many", reads: ["SnapDay"], scans: ["SnapDay"] },
						{ name: "learner", cardinality: "one", reads: ["SnapLearner"], scans: [] }
					],
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assertThat(
					Arr.map(snap.bodies, shapeOf),
					setOf<BodyShape>([
						{ name: "days", cardinality: "many", reads: ["SnapDay"], scans: ["SnapDay"] },
						{ name: "learner", cardinality: "one", reads: ["SnapLearner"], scans: [] }
					]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					"each body by its name, its cardinality, its read and its declared scans"
				)
				assert.ok(
					Arr.some(input.emit.exports, (e) => e.kind === "snapshot" && e.name === "activity"),
					"its module exports it as a snapshot"
				)
				if (c === "a principal reading it") {
					const coach = Option.getOrElse(Arr.head(layer.principals), () =>
						assert.fail("the principal")
					)
					assert.deepEqual(coach.reads, ["activity"], "a principal reads the snapshot by its name")
				}
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's Snapshot and SnapshotBody, program.ts's g.snapshot"
		},
		box: "a snapshot of two bodies of either cardinality, a principal reading it, and one of no body",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "cardinality: e.bodyCardinality,",
				replacement: 'cardinality: "many",',
				why: "Every body is described as many tuples: a body of exactly one loses its cardinality."
			},
			{
				file: "packages/schema/src/program.ts",
				original: 'one: bodyRead<N, P>(params.scope, "one", scans),',
				replacement: 'one: bodyRead<N, P>(params.scope, "many", scans),',
				why: "q.one reads many tuples."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "`snapshot ${name} reads at least one body`",
				replacement: "`snapshot ${name} reads no body`",
				why: "A snapshot of no body is refused naming another fault."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "scans: e.bodyScans.map((r) => l.ref(r))",
				replacement: "scans: []",
				why: "A body's declared scans are dropped: a body reading a relation whole is refused GZ0307 though it declares the read."
			}
		]
	}
)
