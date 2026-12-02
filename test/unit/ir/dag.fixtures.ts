/** What the properties of dag.test.ts read beyond the shared DAG fixtures: their aimed spaces. */

import {
	aimed,
	type Aimed,
	array,
	boolean,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	string,
	weighted,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import { conservativeMeta, type RelNode, type ValidDag } from "#compiler/ir/rel.ts"
import { pickGen } from "#test/support/pick.ts"
import {
	type Change,
	chainDepth,
	type ChainFeature,
	type Clash,
	dag,
	type Invariance,
	invariances,
	labelled,
	type NormalFeature,
	smallStackRecursion
} from "#test/support/unit/ir/dag.fixtures.ts"
import { generatedDags } from "#test/support/unit/ir/population.ts"
import { Account, Posting, Q, T } from "#test/support/unit/lower/conservative/fixtures.ts"

/** The every-kind fixture's DAG, drawn alike on every draw. */
export const everyKindDag: Gen<ValidDag> = constant(dag)

/**
 * A region of a posting and its account, the posting's amount a constant: a region whose reads are merged from its two
 * occurrences' (Posting's and Account's), and whose expressions are its occurrence's constant.
 */
const regionDag: ValidDag = (() => {
	const q = new Q()
	return q.build(
		q.region([
			{
				source: q.base(Posting, conservativeMeta),
				bind: { id: "id", account: "account" },
				constants: { amount: q.int(1, T.int8) }
			},
			{ source: q.base(Account, conservativeMeta), bind: { id: "account" }, constants: {} }
		])
	).dag
})()

/** The region DAG, drawn alike on every draw. */
export const regionDags: Gen<ValidDag> = constant(regionDag)

/**
 * generatedDags, and a steered case whose turn aims at a pending situation drawn as the DAG `aimOf` gives it, one that
 * reaches it on every draw.
 */
export const aimedDags = <const F extends string>(
	situations: ReadonlyArray<F>,
	aimOf: (situation: F) => Gen<ValidDag>
): Steered<ValidDag, F> =>
	steeredAtList(
		generatedDags,
		Arr.map(situations, (situation) => [situation, aimOf(situation)] as const)
	)

/** A chain's depth reaching `feature` on every draw: within the small stack's recursion, or past it up to 20,000. */
const chainDepthAt = (feature: ChainFeature): Gen<number> => {
	switch (feature) {
		case "a chain a recursion holds":
			return int(0, smallStackRecursion)
		case "a chain past a small stack's recursion":
			return int(smallStackRecursion + 1, 20_000)
	}
}

/**
 * The chain property's space: chainDepth, and a steered case whose turn aims at a pending situation drawn at it
 * (chainDepthAt), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const chainDepths: Aimed<number, ChainFeature> = aimed(chainDepth, {
	"a chain a recursion holds": chainDepthAt("a chain a recursion holds"),
	"a chain past a small stack's recursion": chainDepthAt("a chain past a small stack's recursion")
})

/** A clash's sketch: the DAG, whether it clashes expressions first, and the picks of the kept label and the relabelled. */
export type ClashSketch = readonly [ValidDag, boolean, number, number]

/** The clashes a DAG may be given: two nodes, or two expressions, under one label. */
export type Planted = Exclude<Clash, "a DAG holding no two of a kind">

/** A clash's sketch whose DAG is drawn by `dags` and whose clash over expressions first is drawn by `overExprs`. */
const clashOf =
	(dags: Gen<ValidDag>, overExprs: Gen<boolean>): Gen<ClashSketch> =>
	(source) =>
		[source.draw(dags), source.draw(overExprs), source.draw(pickGen), source.draw(pickGen)] as const

/**
 * A clash's sketch reaching `planted` on every draw: the every-kind fixture, which holds several nodes and several
 * expressions, clashing its expressions first, or its nodes first.
 */
const clashAt = (planted: Planted): Gen<ClashSketch> => {
	switch (planted) {
		case "two expressions":
			return clashOf(everyKindDag, constant(true))
		case "two nodes":
			return clashOf(everyKindDag, constant(false))
	}
}

/**
 * The clash property's space: labelled DAGs, and a steered case whose turn aims at a pending clash drawn at it
 * (clashAt), so the steered phase reaches every clash in at most as many cases as there are.
 */
export const clashSketches: Aimed<ClashSketch, Planted> = aimed(clashOf(labelled, boolean), {
	"two nodes": clashAt("two nodes"),
	"two expressions": clashAt("two expressions")
})

/**
 * An invariance's sketch: the invariance, the DAG, the supply's advance, the respelling's salt, and the node whose
 * location moves, drawn among the DAG's nodes where the invariance is a location moved and the DAG holds one, none
 * otherwise.
 */
export interface InvarianceSketch {
	readonly invariance: Invariance
	readonly d: ValidDag
	readonly burn: ReadonlyArray<"node" | "expr" | "var" | "occurrence" | "scope">
	readonly salt: string
	readonly moved: Option.Option<RelNode>
}

/** An invariance's sketch whose invariance `invariance` draws. */
const invarianceOf =
	(invariance: Gen<Invariance>): Gen<InvarianceSketch> =>
	(source) => {
		const drawn = source.draw(invariance)
		const d = source.draw(labelled)
		const burn = source.draw(
			array(element(["node", "expr", "var", "occurrence", "scope"] as const), {
				min: 0,
				max: 40
			})
		)
		const salt = source.draw(string(codePoint(0x20, 0x7e), { min: 0, max: 4 }))
		const nodes = topoOrder(d)
		const moved =
			drawn === "a location moved" && Arr.isReadonlyArrayNonEmpty(nodes)
				? Option.some(source.draw(element(nodes)))
				: Option.none()
		return { invariance: drawn, d, burn, salt, moved }
	}

/**
 * The invariance property's space: each invariance drawn, and a steered case whose turn aims at a pending invariance
 * drawn as it, which the property notes as it checks it, so the steered phase reaches every invariance in at most as
 * many cases as there are.
 */
export const invarianceSketches: Aimed<InvarianceSketch, Invariance> = aimed(
	invarianceOf(element(invariances)),
	{
		"a supply advanced": invarianceOf(constant("a supply advanced")),
		"labels respelled": invarianceOf(constant("labels respelled")),
		"a location moved": invarianceOf(constant("a location moved"))
	}
)

/** A normal form's sketch: the DAG and the respelling's salt. */
export type NormalSketch = readonly [ValidDag, string]

/** A normal form's sketch whose DAG `dags` draws. */
const normalOf =
	(dags: Gen<ValidDag>): Gen<NormalSketch> =>
	(source) =>
		[source.draw(dags), source.draw(string(codePoint(0x20, 0x7e), { min: 0, max: 3 }))] as const

/**
 * The normal-form property's space: the every-kind fixture or a generated DAG, and a steered case whose turn aims at a
 * pending situation drawn as the every-kind fixture, which has several roots and an input several nodes read, so the
 * steered phase reaches every situation in at most as many cases as there are.
 */
export const normalSketches: Aimed<NormalSketch, NormalFeature> = aimed(
	normalOf(
		weighted([
			[1, everyKindDag],
			[4, generatedDags]
		])
	),
	{
		"several roots": normalOf(everyKindDag),
		"a shared input": normalOf(everyKindDag)
	}
)

/** What the semantic-change property must reach. */
export const changeSituations = [
	"a literal changed",
	"another domain",
	"the roots reversed"
] as const satisfies ReadonlyArray<Change>

/**
 * labelled, and a steered case whose turn aims at a pending change drawn as the every-kind fixture, whose literals
 * change and whose roots are several, every DAG being given another domain, so the steered phase reaches every change
 * in at most as many cases as there are.
 */
export const aimedLabelled: Aimed<ValidDag, Change> = aimed(labelled, {
	"a literal changed": everyKindDag,
	"another domain": everyKindDag,
	"the roots reversed": everyKindDag
})
