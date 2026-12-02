import { aimed, array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { conservativeMeta, type HeadingColumn } from "#compiler/ir/rel.ts"
import type { DeliveredPart } from "#compiler/lower/shapes/index.ts"
import { type AttachedTree, mapTree, type StatementTree } from "#compiler/runtime/lower/tree.ts"
import { labeledStatements, type StructuralDifference } from "#test/support/oracle/compare.ts"
import { defaultGenConfig, type QueryCase } from "#test/support/oracle/gen/case.ts"
import {
	canonicallySpelled,
	float4Type,
	float8Type,
	int4Type,
	valueClasses
} from "#test/support/oracle/gen/domain.ts"
import { defaultQueryConfig, normalQuery, queryGenerators } from "#test/support/oracle/gen/query.ts"
import { type GenRelation, integers, schemaName } from "#test/support/oracle/gen/schema.ts"
import { rootedCaseGen } from "#test/support/oracle/mutants/cases.ts"
import { elementAt } from "#test/support/oracle/pick.ts"
import { literalOfValue } from "#test/support/oracle/reference/values.ts"
import { reference, type SentProgram } from "#test/support/oracle/runner.ts"
import { pickGen, pickIndex } from "#test/support/pick.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/** A fault a lowering may make in a program's structure, each planted in the conservative program. */
export type StructureFault =
	| "an attachment dropped"
	| "an attachment renamed"
	| "a column's type narrowed"

const structureFaults: readonly [StructureFault, ...ReadonlyArray<StructureFault>] = [
	"an attachment dropped",
	"an attachment renamed",
	"a column's type narrowed"
]

/** What a planted lowering delivers: the conservative program with one fault planted, or unchanged. */
export type PlantFeature = StructureFault | "no fault"

/** Every plant feature: no fault, then each fault. */
const plantFeatures: readonly [PlantFeature, ...ReadonlyArray<PlantFeature>] = [
	"no fault",
	...structureFaults
]

/** The roots the structure cases draw: an attachment, each with its nested chain, over a generated body. */
const attachedRoot = queryGenerators({
	...defaultQueryConfig,
	roots: { plain: 0, attach: 1, hetero: 0 }
}).root

/** The name the planted lowering takes, the left side of every comparison. */
export const planted = "planted"

/** The program with the attached tree labelled `target` replaced by `replace` of it: none drops it. */
const editAttached = (
	program: SentProgram,
	target: string,
	replace: (tree: AttachedTree<DeliveredPart>) => ReadonlyArray<AttachedTree<DeliveredPart>>
): SentProgram => {
	const labels = Arr.map(labeledStatements(program.roots), (l) => l.label)
	let at = 0
	const attached = (
		tree: AttachedTree<DeliveredPart>
	): ReadonlyArray<AttachedTree<DeliveredPart>> => {
		const label = Arr.getUnsafe(labels, at++)
		const edited: AttachedTree<DeliveredPart> = {
			...tree,
			attachments: Arr.flatMap(tree.attachments, attached)
		}
		return label === target ? replace(edited) : [edited]
	}
	return {
		...program,
		roots: Arr.map(program.roots, (tree): StatementTree<DeliveredPart> => {
			at++
			return { ...tree, attachments: Arr.flatMap(tree.attachments, attached) }
		})
	}
}

/** A plant: the program the planted lowering delivers, and the structural differences the comparison must report. */
interface Plant {
	readonly program: SentProgram
	readonly expected: ReadonlyArray<StructuralDifference>
}

/** A plant and what it plants. */
export type Offered = readonly [PlantFeature, Plant]

/**
 * The plant of `fault` in `program`, its target picked by `pick` among those the program offers: an attachment for a
 * drop or a rename, a double precision column of a delivered heading for a narrowing; none where the program offers no
 * target.
 */
const plantIn = (
	program: SentProgram,
	fault: StructureFault,
	pick: number
): Option.Option<Plant> => {
	const labeled = labeledStatements(program.roots)
	const subtree = (label: string): ReadonlyArray<string> =>
		Arr.filter(
			Arr.map(labeled, (l) => l.label),
			(l) => l === label || Str.startsWith(`${label}/`)(l)
		)
	const attachments = Arr.filter(labeled, (l) => l.attach !== undefined)
	switch (fault) {
		case "an attachment dropped":
		case "an attachment renamed": {
			if (!Arr.isReadonlyArrayNonEmpty(attachments)) {
				return Option.none()
			}
			const target = Arr.getUnsafe(attachments, pickIndex(pick, attachments.length))
			const lost = Arr.map(subtree(target.label), (label): StructuralDifference => ({
				kind: "missing",
				side: planted,
				label
			}))
			if (fault === "an attachment dropped") {
				return Option.some({
					program: editAttached(program, target.label, () => []),
					expected: lost
				})
			}
			const renamedLabel = `${target.label}_renamed`
			if (Arr.some(labeled, (l) => l.label === renamedLabel)) {
				return Option.none()
			}
			return Option.some({
				program: editAttached(program, target.label, (tree) => [
					{ ...tree, attach: { ...tree.attach, name: `${tree.attach.name}_renamed` } }
				]),
				expected: [
					...lost,
					...Arr.map(subtree(target.label), (label): StructuralDifference => ({
						kind: "missing",
						side: reference.name,
						label: `${renamedLabel}${Str.slice(target.label.length)(label)}`
					}))
				]
			})
		}
		case "a column's type narrowed": {
			const columns = Arr.flatMap(labeled, (l, position) =>
				Arr.flatMap(l.statement.heading, (column: HeadingColumn) =>
					column.type.carrier === "float8" ? [{ position, label: l.label, column }] : []
				)
			)
			if (!Arr.isReadonlyArrayNonEmpty(columns)) {
				return Option.none()
			}
			const target = Arr.getUnsafe(columns, pickIndex(pick, columns.length))
			const narrowed = Arr.getUnsafe(labeled, target.position).statement
			return Option.some({
				program: {
					...program,
					roots: mapTree(program.roots, (s) =>
						s === narrowed
							? {
									...s,
									heading: Arr.map(s.heading, (h): HeadingColumn =>
										h === target.column ? { ...h, type: float4Type } : h
									)
								}
							: s
					)
				},
				expected: [
					{
						kind: "type",
						label: target.label,
						column: target.column.name,
						left: float4Type,
						right: target.column.type
					}
				]
			})
		}
	}
}

/**
 * The plant of `fault` in `program`, `pick` choosing its target: the program unchanged, whose comparison reports no
 * difference, where the fault is none or the program offers it no target.
 */
export const plantOf = (program: SentProgram, fault: PlantFeature, pick: number): Offered => {
	const unchanged: Offered = ["no fault", { program, expected: [] }]
	return fault === "no fault"
		? unchanged
		: Option.match(plantIn(program, fault, pick), {
				onNone: () => unchanged,
				onSome: (plant) => [fault, plant]
			})
}

/** A structure case: a generated case, the fault its planted lowering plants, and the pick of the fault's target. */
interface StructureSketch {
	readonly case: QueryCase
	readonly pick: number
	readonly fault: PlantFeature
}

/**
 * What a structure case reaches: the fault its planted lowering plants, or none, and an attachment whose parent's
 * statement delivers one column.
 */
export type StructureFeature = PlantFeature | "an attachment of a parent of one column"

/** The situations a structure case must reach: each plant, and an attachment of a parent of one column. */
export const structureSituations: ReadonlyArray<StructureFeature> = [
	...plantFeatures,
	"an attachment of a parent of one column"
]

/** Whether a case's root attaches a child to a parent of one column, whose statement delivers that column alone. */
export const oneColumnParent = (c: QueryCase): boolean =>
	Arr.some(c.query.dag.roots, (root) => root.kind === "Attach" && root.parent.heading.length === 1)

/** The doubles R1's v holds, by place. */
const doubles = valueClasses(float8Type, false)

/** An integer of R0 or R1 in its canonical spelling. */
const integer = (v: number) => canonicallySpelled(literalOfValue(BigInt(v), int4Type))

/**
 * An attachment of a parent of one column: R0(k integer) keyed by k, holding `parents`, its rows the parents, and
 * R1(k integer, v double precision) keyed by (k, v), its v the `doubles` at each place, holding `children`, attached to each parent at its k, as an array. Its
 * program delivers the parent's statement, one column, and the child's part, which each fault has a target in: an
 * attachment to drop or rename, a double precision column to narrow.
 */
const oneColumnParentCase = (
	parents: ReadonlyArray<number>,
	children: ReadonlyArray<readonly [number, number]>
): QueryCase => {
	const r0 = integers("R0", ["k"], ["k"])
	const r1: GenRelation = {
		name: "R1",
		columns: [
			{ name: "k", type: int4Type },
			{ name: "v", type: float8Type }
		],
		primaryKey: ["k", "v"],
		keys: [],
		mutable: false
	}
	const q = new Q()
	const base = (r: GenRelation) =>
		q.base({ name: r.name, heading: r.columns, primaryKey: r.primaryKey }, conservativeMeta)
	const parent = q.region([{ source: base(r0), bind: { k: "k" }, constants: {} }])
	const child = q.region([{ source: base(r1), bind: { k: "k", v: "v" }, constants: {} }])
	const root = q.attach(parent, child, "child", [["k", "k"]], "array", undefined)
	return {
		schema: { name: schemaName, relations: [r0, r1], closed: [], containments: [] },
		facts: {
			R0: Arr.map(Arr.dedupe(parents), (k) => [integer(k)]),
			R1: Arr.map(
				Arr.dedupeWith(children, (a, b) => a[0] === b[0] && a[1] === b[1]),
				([k, v]) => [
					integer(k),
					canonicallySpelled(elementAt(doubles, v % doubles.length, "a double"))
				]
			)
		},
		query: { dag: normalQuery(q.b.build(Arr.of(root))), params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/** An attachment of a parent of one column (oneColumnParentCase), its facts drawn, small. */
const oneColumnParentGen: Gen<QueryCase> = (source) =>
	oneColumnParentCase(
		source.draw(array(int(0, 3), { min: 0, max: 3 })),
		source.draw(array((s) => [s.draw(int(0, 3)), s.draw(int(0, 3))] as const, { min: 0, max: 4 }))
	)

/** A structure case over an attachment of a parent of one column, planting `fault`, its target's pick drawn. */
const plantingOver =
	(fault: PlantFeature): Gen<StructureSketch> =>
	(source) => ({ case: source.draw(oneColumnParentGen), pick: source.draw(pickGen), fault })

/** A generated case with an attaching root, its target's pick, and a fault drawn among every fault. */
const drawnSketch: Gen<StructureSketch> = (source) => ({
	case: source.draw(rootedCaseGen(attachedRoot, defaultGenConfig)),
	pick: source.draw(pickGen),
	fault: source.draw(element(plantFeatures))
})

/**
 * The structure cases: a generated case with an attaching root, its target's pick and the fault it plants (drawnSketch),
 * aimed at each situation by a case built to reach it: an attachment of a parent of one column (oneColumnParentGen),
 * which offers each fault a target, planting the fault the situation names, or none.
 */
export const structureSpace = aimed<StructureSketch, StructureFeature>(drawnSketch, {
	"no fault": plantingOver("no fault"),
	"an attachment dropped": plantingOver("an attachment dropped"),
	"an attachment renamed": plantingOver("an attachment renamed"),
	"a column's type narrowed": plantingOver("a column's type narrowed"),
	"an attachment of a parent of one column": plantingOver("no fault")
})
