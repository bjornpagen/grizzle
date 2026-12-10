/**
 * A read whose unit key its bindings bind through none is keyed at the sites its bound fields determine through
 * declared keys and containments (analysis/isolation/borrows.ts determinedSites, keyFrom), its bindings chosen at each
 * UNION's arms with work polynomial in its fields and its UNIONs' arms: a UNION two fields' bindings hold is chosen for
 * them together, one a field's binding alone holds within that field (fieldValues), so a binding is resolved at a
 * choice's arms (resolvedAt) once a choice of the shared UNIONs and of one field's own, never once a choice of every
 * UNION of every field. A product of every choice of every UNION's arm over the read's whole binding is arms to the
 * power of the fields: an instance insert of a tree beside three counted families of one owner held a read of R1 at
 * 104,053 choices, 36 million rewrites of a binding at an arm past 85 s, a compile that never ended (lane FILL-HANG;
 * test/unit/write/fill-order.test.ts's drawn-schemas property, the token kept there).
 *
 * The box: two mutable relations R0 and R1 under the `owners` layout, a tree on R0 with a sum fold, and k counted
 * families of R0 over R1, their folds a sum, none, a count and a sum in turn; the instance six R0 rows in two branches
 * of the tree (1; 2 and 3 under it; 4, 5 and 6 under 1 again) and three R1 rows, each a member of every counted family
 * at R0 row 1 but the first family's first member, at row 3; one ChangeSet inserting both relations; k = 3, 4 and 5,
 * each beside k - 1.
 *
 * Oracle: the specification. Each insert compiles, and its choosing work, the calls that find a UNION to choose
 * (openUnion) and that resolve a binding at a choice (resolvedAt), at k families is at most (k / (k - 1))² times that
 * at k - 1, growth no faster than k²: each counted family adds a field to the member's group and one shared UNION of
 * its fill's rows. Measured: 5,178, 11,092, 18,678 and 28,032 calls at 2, 3, 4 and 5 families; every UNION chosen
 * together, as the kill restores, 48,336, 263,410, 1,001,562 and 3,003,270, each step past the bound.
 *
 * Features: three, four and five counted families.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import {
	buildFill,
	type FillSpec,
	type InstanceRow,
	instanceFacts,
	relationName
} from "#test/support/families/fill.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

type Feature = "three counted families" | "four counted families" | "five counted families"

const features: ReadonlyArray<Feature> = [
	"three counted families",
	"four counted families",
	"five counted families"
]

/** The folds the counted families take, in turn. */
const folds = ["sum", "none", "count", "sum"] as const

/** The counted families' numbers at `k` of them, 1 … k after the tree's 0. */
const familiesOf = (k: number): ReadonlyArray<number> => Array.from({ length: k }, (_, i) => i + 1)

/** The box's schema at `k` counted families: R0's tree first, then the counted families of R0 over R1. */
const specOf = (k: number): FillSpec => ({
	relations: [
		{ mutable: true, generated: { kind: "none" } },
		{ mutable: true, generated: { kind: "none" } }
	],
	families: [
		{ kind: "tree", owner: 0, member: 0, fold: "sum" },
		...Arr.map(familiesOf(k), (f): FillSpec["families"][number] => ({
			kind: "counted",
			owner: 0,
			member: 1,
			fold: folds[(f - 1) % folds.length] ?? "sum"
		}))
	],
	copies: [],
	steps: [],
	units: "owners"
})

/** The box's instance at `k` counted families: R0's two branches of the tree, and three R1 rows in every family. */
const rowsOf = (k: number): ReadonlyArray<InstanceRow> => [
	{ relation: 0, id: 1, v: -1n, memberOf: [] },
	{ relation: 0, id: 2, v: 0n, memberOf: [{ family: 0, owner: 1, slot: 0 }] },
	{ relation: 0, id: 3, v: 0n, memberOf: [{ family: 0, owner: 2, slot: 0 }] },
	{ relation: 0, id: 4, v: 2n, memberOf: [{ family: 0, owner: 1, slot: 1 }] },
	{ relation: 0, id: 5, v: -2n, memberOf: [{ family: 0, owner: 4, slot: 0 }] },
	{ relation: 0, id: 6, v: 2n, memberOf: [{ family: 0, owner: 5, slot: 0 }] },
	...Arr.map([7, 8, 9], (id, i) => ({
		relation: 1,
		id,
		v: BigInt(3 - 2 * i),
		memberOf: Arr.map(familiesOf(k), (family) => ({
			family,
			owner: family === 1 && i === 0 ? 3 : 1,
			slot: 0
		}))
	}))
]

/** The calls the box counts: a UNION found to choose, and a binding resolved at a choice's arms. */
const work = {
	openUnion: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "openUnion" },
	resolvedAt: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "resolvedAt" }
} as const

/** The choosing calls of the box's insert at `k` counted families, which compiles. */
const insertWork = (k: number) =>
	Effect.map(
		callCounts(
			Effect.sync(() => {
				const spec = specOf(k)
				const built = buildFill(spec)
				const schema = built.rename("Fill")
				const artifacts = succeeded(
					testArtifacts(schema, testCompile),
					`${k} counted families: the schema is admitted`
				)
				const facts = instanceFacts(spec, rowsOf(k))
				const cs = Arr.reduce([0, 1], ChangeSet.empty(schema), (acc, r) =>
					acc.insert(
						built.relations[relationName(r)] ?? assert.fail(`the relation ${relationName(r)}`),
						facts.get(r) ?? []
					)
				)
				return succeeded(
					compileWrite(checking(schema), descOf(cs), writeOver(artifacts)),
					`${k} counted families: the instance's insert compiles`
				)
			}),
			work
		),
		([, counts]) => counts.openUnion + counts.resolvedAt
	)

/**
 * An insert of a tree's relation beside k counted families of one owner compiles with choosing work growing no faster
 * than k², where every choice of every field's UNIONs together grew by the arms of each field's own and never ended.
 */
export const aReadKeyedThroughDeterminedSitesAsksEachFieldsValuesOnceAChoiceOfItsOwnUnions =
	property.exhaust(
		finite((s) => s.draw(element([3, 4, 5] as const))),
		{
			box: "R0's tree (sum) beside k = 3, 4, 5 counted families of R0 over R1 (sum, none, count, sum), each beside k - 1, units at the owners; an insert of six R0 rows in two branches and three R1 rows in every family",
			needs: { calls: callCounting },
			situations: features satisfies ReadonlyArray<Reached<Feature>>,
			check: (_, c: Case<Feature>) => (k) =>
				Effect.gen(function* () {
					c.note(features[k - 3] ?? "five counted families")
					const before = yield* insertWork(k - 1)
					const at = yield* insertWork(k)
					assert.ok(
						before > 0,
						`${k - 1} counted families: the insert's reads are keyed through the sites they determine`
					)
					const bound = before * (k / (k - 1)) ** 2
					assert.ok(
						at <= bound,
						`${k} counted families: ${at} choosing calls, at most ${bound}, (k / (k - 1))² times the ${before} at ${k - 1}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "a binding resolved at a choice's arms once a choice of the shared UNIONs and of one field's own, at most (k / (k - 1))² the work at k - 1 families"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original:
						"\tfor (const joint of pickings(bys, new Map(), (rows) => shared.has(rows))) {\n",
					replacement:
						"\tfor (const joint of pickings(bys, new Map(), (rows) => seen.has(rows))) {\n",
					why: "Every UNION of every field chosen together, over the read's whole binding: the choices are the product of each field's own UNIONs' arms, each resolved at its arms, past the bound at three counted families."
				}
			]
		}
	)
