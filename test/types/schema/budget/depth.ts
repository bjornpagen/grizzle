import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { fewerThanACopy, incrementsAtMostDouble } from "#test/support/growth.ts"
import { type PreludeAt, preludeProgram } from "#test/support/prelude.ts"
import {
	assertClean,
	type EqualSteps,
	equalSteps,
	type Measured,
	type Measuring,
	measuredEach
} from "#test/support/types/batch/measured.ts"

/**
 * The depth programs (depth.test.ts): a chain of levels, each a schema.extend over the one below it, as qti-pie's
 * pantry and ledger stack theirs (QtiBase, QtiViews, Qti, QtiMediaPolicy, QtiMedia, QtiLomVocabulary and QtiLom, module
 * constants in pantry; RegistryRoster, Registry, Ledger and Delivery, built in the ledger by functions over the level
 * below and read through `ReturnType`, as `DeliveryLevel = ReturnType<typeof deliveryOf>`). A chain is measured at
 * three depths, n, 2n and 3n levels above its root, the root L0 one level of the chain's relations.
 *
 * Each level holds its own relations R<k>_0 …, four fields each, keyed by their id, the first contained in the root's
 * first relation by its parent, read off the record of the level below (`below.relations.R0_0`), as every level reads
 * the relations it states its laws over. A level of the ledger's content also holds a derived relation D<k>, a query
 * over the level below matching the root's first relation and the first relation of the level below, and a check over
 * it, as pantry's views and the Delivery level's derived relations read the levels below them. Each level is built as
 * its shape's period says: a module constant over the constant below, `L<k> = schema.extend([L<k-1>], …)`, typed
 * `typeof`; or a function over the type of the level below, `level<k> = (below: Level<k-1>) => schema.extend([below],
 * …)`, typed `ReturnType<typeof level<k>>` and installed over the level below's value. A reader over the top reads its
 * record.
 *
 * The laws (depthCost) read each count at n, 2n and 3n levels, an equal step apart, as a quadratic in the depth L,
 * a + bL + cL², whose increments over the two steps differ by its second difference, f(3n) − 2f(2n) + f(n) = 2cn², the
 * quadratic term alone. Its instantiations are quadratic, as below, and held to it: their second increment is at most
 * twice their first (test/support/growth.ts incrementsAtMostDouble), which every a + bL + cL² with b, c ≥ 0 meets and a
 * term in L³ or above breaks. The types a chain makes, the checker's memory, are linear but for a term of its fresh
 * type
 * parameters, the anonymous ones the checker makes as it instantiates (at 8, 16 and 32 module constants 100 for the
 * first 8 levels and 366 for the next 16, the program's every other type linear, as its trace's types diffed by
 * declaration show): a second difference of 66 over 8, 16 and 24 module constants, about half a type a level for each
 * level below, and 200 at qti-pie's chain over 10, 20 and 30, about one. A per-level copy of the
 * levels below makes a type for each member below at each level, m(k − 1) at level k of m members a level, a total of
 * m·L(L − 1)/2, a second difference of m·n² on its own: the types are held below it (fewerThanACopy), so a level makes
 * fewer types than one for each member of the levels below it. Neither law reads a measured count; the counts move
 * with any change of the types, and the laws with none. Its instantiations are quadratic because
 * each extension resolves again every property of the record of the levels below, as `Base extends AnySchema` relates
 * the base's record to `Record<string, AnyRelation | AnyClosed | AnyDerived>` and RecordOver reads each name of the
 * record below through its conditional, and the derived relations' constraint walks the levels below (extend's
 * DerivedAt
 * over LevelsOf), each a hit of the type cache that makes no type: a level costs a fixed part and a part for each
 * relation and each level below it, about 22 and 30.
 *
 * Known gap: instantiations linear in depth need a level whose record the checker does not resolve again at each level
 * above it. Two levers were measured and ruled out (TYPECOST, 2026-11-27, a chain of 6 relations a level at depths 8,
 * 16 and 32 in a copy of grizzle main whose sources were @ts-nocheck): AnySchema's relations as `object`, which removes
 * the base's record check and about 37% of the growth (162 to 102 instantiations a level for each level below), and
 * weakens every reader of `S["relations"][…]`, which the no-compromise rule refuses; and the record over its base as an
 * intersection, `B & L`, which removes the same 37% here and, as RecordOver's own doc records, costs a level its every
 * relation below again where a lookup by name asks whether the intersection reduces. LevelsOf in extend's DerivedAt
 * constraint is about 10% more; the remaining 85 of the 162 were not isolated. An interface cannot extend a type
 * parameter, so no record type inherits the levels below without resolving them. At qti-pie's chain (about 11 levels,
 * about 700 relations) the term is about 80,000 of the ledger's 25.5 million instantiations, 0.3%; the ledger's cost is
 * its levels' content, not their depth.
 */

/** How a level is built: a module constant over the constant below it, or a function over the type of the level below. */
type LevelKind = "constant" | "function"

/** What each level above the root holds: its relations alone, or the ledger's, a derived relation and a check besides. */
type LevelContent = "relations" | "derived relation and check"

/**
 * A chain: its name; the kinds of its levels above the root, a period the chain repeats; each level's own relations and
 * its content; and the depths it is measured at, n, 2n and 3n levels above the root, n a whole number of periods.
 */
interface DepthShape {
	readonly name: string
	readonly period: Arr.NonEmptyReadonlyArray<LevelKind>
	readonly relations: number
	readonly content: LevelContent
	readonly depths: EqualSteps
}

/** The members each level above the root holds: its relations, and its derived relation where it holds one. */
const membersOf = (shape: DepthShape): number =>
	shape.relations + (shape.content === "derived relation and check" ? 1 : 0)

/**
 * The chains, each measured at its depths: two uniform chains of six relations a level, every level a module constant,
 * and every level a function; and qti-pie's chain, the kept case of consumer evidence, its period ten levels above the
 * root as pantry and the ledger stack them, six module constants and then four functions read by ReturnType, each
 * level holding its relations, a derived relation over the level below and a check over it, measured at one, two and
 * three periods.
 */
export const depthShapesItems: Arr.NonEmptyReadonlyArray<DepthShape> = [
	{
		name: "a chain of module constants, six relations a level",
		period: ["constant"],
		relations: 6,
		content: "relations",
		depths: equalSteps(8)
	},
	{
		name: "a chain of functions read by ReturnType, six relations a level",
		period: ["function"],
		relations: 6,
		content: "relations",
		depths: equalSteps(8)
	},
	{
		name: "qti-pie's chain: six module constants, then four functions read by ReturnType, each level with a derived relation and a check",
		period: [
			"constant",
			"constant",
			"constant",
			"constant",
			"constant",
			"constant",
			"function",
			"function",
			"function",
			"function"
		],
		relations: 6,
		content: "derived relation and check",
		depths: equalSteps(10)
	}
]

/** The kind of level k, one or more above the root, as the shape's period cycles. */
const kindAt = (shape: DepthShape, k: number): LevelKind =>
	defined(shape.period[(k - 1) % shape.period.length], `the kind of level ${k}`)

/** Level k's own relations, declared where the level is built. */
const relationsOf = (k: number, count: number, indent: string): string =>
	Arr.join(
		Arr.map(
			indices(count),
			(i) =>
				`${indent}const R${k}_${i} = relation("R${k}_${i}", { id: Id, parent: Id, n: natural, label: Label }, ["id"])`
		),
		"\n"
	)

/**
 * Level k's derived relation, a query over the level `below` matching the root's first relation and the first relation
 * of the level under k, and its own relations' names, its derived relation's after them.
 */
const derivedOf = (k: number, below: string, indent: string): string =>
	`${indent}const D${k} = derived("D${k}", query(${below}).rule((r) => {
${indent}	const { id, n } = v(${below}.relations.R0_0, "a")
${indent}	const { label } = v(${below}.relations.R${k - 1}_0, "b")
${indent}	return r.match(${below}.relations.R0_0, { id, n }).match(${below}.relations.R${k - 1}_0, { id, label }).find({ id, n, label })
${indent}}))`

/** Level k's extension of the level `below`, as its shape's content says, every line at `indent`. */
const extensionOf = (shape: DepthShape, k: number, below: string, indent: string): string => {
	const own = Arr.map(indices(shape.relations), (i) => `R${k}_${i}`)
	const contained = `contained(on(R${k}_0, "parent"), on(${below}.relations.R0_0, "id"))`
	switch (shape.content) {
		case "relations":
			return `${relationsOf(k, shape.relations, indent)}
${indent}return schema.extend([${below}], "L${k}", [${Arr.join(own, ", ")}], [${contained}])`
		case "derived relation and check":
			return `${relationsOf(k, shape.relations, indent)}
${derivedOf(k, below, indent)}
${indent}return schema.extend([${below}], "L${k}", [${Arr.join([...own, `D${k}`], ", ")}], [${contained}, check("D${k}_n", D${k}, (x) => Logic.ge(x.n, 0n))])`
	}
}

/** Level k, built as its kind says, its type Level<k> and its value L<k>. */
const levelOf = (shape: DepthShape, k: number): string => {
	switch (kindAt(shape, k)) {
		case "constant":
			return `export const L${k} = (() => {
${extensionOf(shape, k, `L${k - 1}`, "\t")}
})()
export type Level${k} = typeof L${k}`
		case "function":
			return `export const level${k} = (below: Level${k - 1}) => {
${extensionOf(shape, k, "below", "\t")}
}
export type Level${k} = ReturnType<typeof level${k}>
export const L${k}: Level${k} = level${k}(L${k - 1})`
	}
}

/** The chain's program at `depth` levels above its root, its imports read through the gates' prelude. */
const depthSource = (shape: DepthShape, depth: number, entries: PreludeAt): string =>
	preludeProgram(
		`// Generated by test/types/schema/budget/depth.ts at ${jsonText({ name: shape.name, depth })}.`,
		entries,
		`const Label = str.regex("^[a-z]{1,32}$")
export const L0 = (() => {
${relationsOf(0, shape.relations, "\t")}
	return schema("L0", [${Arr.join(
		Arr.map(indices(shape.relations), (i) => `R0_${i}`),
		", "
	)}], [])
})()
export type Level0 = typeof L0
${Arr.join(
	Arr.map(indices(depth), (i) => levelOf(shape, i + 1)),
	"\n"
)}
export const top = (level: Level${depth}) => level.relations
`
	)

/**
 * A chain's cost at its depths, n, 2n and 3n above the root, and the laws over them: every program typechecks with no
 * diagnostic, its instantiations grow no faster than quadratically, and its types' second difference is below a
 * per-level copy's of the members below.
 */
export const depthCost = (at: Measuring, shape: DepthShape) =>
	Effect.gen(function* () {
		const measured = yield* measuredEach(
			at,
			Arr.map(shape.depths.sizes, (depth) => ({
				size: depth,
				source: (entries: PreludeAt) => depthSource(shape, depth, entries)
			}))
		)
		for (const m of measured) {
			assertClean(m, shape.name)
		}
		const sized = (depth: number): Measured =>
			defined(
				Option.getOrUndefined(Arr.findFirst(measured, (m) => m.size === depth)),
				`${shape.name} is measured at ${depth} levels`
			)
		const [n] = shape.depths.sizes
		incrementsAtMostDouble(
			(depth) => sized(depth).instantiations,
			n,
			`instantiations of ${shape.name}`
		)
		fewerThanACopy((depth) => sized(depth).types, n, membersOf(shape), `types of ${shape.name}`)
	})
