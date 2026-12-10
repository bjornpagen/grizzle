import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { lawsOf } from "#compiler/program/laws.ts"
import { int4, int8, natural } from "#compiler/public/fields.ts"
import { Monoid } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { accumulatedField, drawnField, relationBuilder } from "#compiler/schema/relation.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import {
	countedBuilder,
	finBuilder,
	foldBuilder,
	onBuilder,
	orderedBuilder,
	treeBuilder
} from "#compiler/schema/statements.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The fold-parts programs: a fold takes what its family does not fix, fold(family, Monoid.m, "every", parts), over an
 * ordered, counted or tree family, by count, sum, max or concat, its parts lawful (its running values hidden or named)
 * or naming what the family or the monoid fixes: a count's value, a counted family's running values, a concat's hidden
 * running values, a concat over a counted family. The oracle is the engine's compile of the same schema, built here by
 * the builders behind the typed doors: the types admit a fold exactly where the compile does, and refuse the rest by
 * the refusal each names.
 */

type Family = "ordered" | "counted" | "tree"

type FoldMonoid = "count" | "sum" | "max" | "concat"

/** A cell's parts: lawful with its running values hidden or named, or naming what the family or monoid fixes. */
type Parts = "hidden" | "named" | "countValue" | "countedRunning"

interface FoldPartsCell {
	readonly family: Family
	readonly monoid: FoldMonoid
	readonly parts: Parts
}

const families: Arr.NonEmptyReadonlyArray<Family> = ["ordered", "counted", "tree"]
const foldMonoids: Arr.NonEmptyReadonlyArray<FoldMonoid> = ["count", "sum", "max", "concat"]

/** The cells of foldPartsBox: every family and monoid with each set of parts it may state, minted in its door. */
export const foldPartsBoxItems: Arr.NonEmptyReadonlyArray<FoldPartsCell> = Arr.flatMap(
	families,
	(family) =>
		Arr.flatMap(foldMonoids, (monoid) =>
			Arr.map(
				[
					"hidden",
					...(family === "counted" ? (["countedRunning"] as const) : (["named"] as const)),
					...(monoid === "count" ? (["countValue"] as const) : [])
				] as const,
				(parts): FoldPartsCell => ({ family, monoid, parts })
			)
		)
)

/** A monoid's step and accumulator type as the program writes it, and its identity there. */
const typeText: { readonly [M in FoldMonoid]: readonly [string, string] } = {
	count: ["natural", "0n"],
	sum: ["int8", "0n"],
	max: ["int8", "-9223372036854775808n"],
	concat: ['str.regex("^[a-z]{0,16}$", "u")', '""']
}

/** A monoid's step and accumulator field and its identity, as the engine's builders take them. */
const fieldOf: { readonly [M in FoldMonoid]: readonly [FieldBase, unknown] } = {
	count: [natural, 0n],
	sum: [int8, 0n],
	max: [int8, -9223372036854775808n],
	concat: [str.regex("^[a-z]{0,16}$", "u"), ""]
}

/** Whether a cell names its running values: a sequence's named parts, or a counted family's planted ones. */
const named = (c: FoldPartsCell): boolean => c.parts === "named" || c.parts === "countedRunning"

/** A cell's parts as the builder takes them. */
const partsValue = (c: FoldPartsCell): Readonly<Record<string, unknown>> => ({
	...(c.monoid !== "count" || c.parts === "countValue" ? { value: "x" } : {}),
	...(c.family === "counted" && c.parts !== "countedRunning"
		? {}
		: { running: named(c) ? [{ before: "b", after: "a" }] : "hidden" }),
	ends: ["e"]
})

/** A cell's parts as the program writes them. */
const partsText = (c: FoldPartsCell): string => {
	const parts = partsValue(c)
	return `{ ${Arr.join(
		[
			...("value" in parts ? ['value: "x"'] : []),
			...("running" in parts
				? [named(c) ? 'running: [{ before: "b", after: "a" }]' : 'running: "hidden"']
				: []),
			'ends: ["e"]'
		],
		", "
	)} }`
}

/**
 * Whether the engine's compile admits a cell's fold: its schema built here by the builders behind the typed doors,
 * which the types would refuse to state, and its laws compiled.
 */
const compiles = (c: FoldPartsCell): boolean =>
	catchCompileError(() => {
		const [field, start] = fieldOf[c.monoid]
		const value = {
			x: field,
			...(named(c)
				? { b: accumulatedField(field, start, []), a: accumulatedField(field, start, []) }
				: {})
		}
		const end = { e: accumulatedField(field, start, []) }
		if (c.family === "tree") {
			const T = relationBuilder(
				"FoldTree",
				{
					doc: int4,
					parent: drawnField(natural, []),
					at: drawnField(natural, []),
					children: drawnField(natural, []),
					start: drawnField(natural, []),
					end: drawnField(natural, []),
					...value,
					...end
				},
				["doc", "start"],
				[]
			)
			const nodes = treeBuilder(T, "parent", "at", "children", [])
			const fold = foldBuilder(nodes, Monoid[c.monoid], "every", partsValue(c), [])
			return lawsOf(schemaBuilder("FoldParts", [T], [nodes, fold], []))
		}
		const O = relationBuilder(
			"FoldOwner",
			{ id: int4, n: drawnField(natural, []), ...end },
			["id"],
			[]
		)
		const slots = finBuilder(O, "n", [])
		const [M, members] =
			c.family === "ordered"
				? ((M) => [M, orderedBuilder(onBuilder(M, ["g", "at"]), slots, [])] as const)(
						relationBuilder(
							"FoldMember",
							{ g: int4, at: drawnField(natural, []), ...value },
							["g", "at"],
							[]
						)
					)
				: ((M) => [M, countedBuilder(onBuilder(M, ["g"]), slots, [])] as const)(
						relationBuilder("FoldMember", { g: int4, k: int4, ...value }, ["g", "k"], [])
					)
		const fold = foldBuilder(members, Monoid[c.monoid], "every", partsValue(c), [])
		return lawsOf(schemaBuilder("FoldParts", [O, M], [members, fold], []))
	}).ok

/** The refusal a cell's types state where its fold is refused: the part it names that is fixed, or the monoid's rule. */
const refusalOf = (c: FoldPartsCell): Refused => {
	if (c.family === "counted" && c.monoid === "concat") {
		return "a fold over a counted family combines in a commutative monoid: concat folds an ordered family or a tree"
	}
	return c.parts === "countValue" || c.parts === "countedRunning"
		? "a fold names only what its family does not fix: count steps by one, and a counted family hides its running values"
		: "a concat fold names its (before, after) pair after its value: its law reads each member's running value"
}

/** A cell's lines: its relations, its family, and its fold, refused where the engine refuses it. */
const cellLines = (c: FoldPartsCell, at: number): ReadonlyArray<string> => {
	const [type, start] = typeText[c.monoid]
	const value = named(c)
		? `x: ${type}, b: accumulated(${type}, ${start}), a: accumulated(${type}, ${start})`
		: `x: ${type}`
	const end = `e: accumulated(${type}, ${start})`
	const declarations =
		c.family === "tree"
			? [
					`export const T${at} = relation("T${at}", { doc: int4, parent: drawn(natural), at: drawn(natural), children: drawn(natural), start: drawn(natural), end: drawn(natural), ${value}, ${end} }, ["doc", "start"])`,
					`export const family${at} = tree(T${at}, "parent", "at", "children")`
				]
			: [
					`export const O${at} = relation("O${at}", { id: int4, n: drawn(natural), ${end} }, ["id"])`,
					c.family === "ordered"
						? `export const M${at} = relation("M${at}", { g: int4, at: drawn(natural), ${value} }, ["g", "at"])`
						: `export const M${at} = relation("M${at}", { g: int4, k: int4, ${value} }, ["g", "k"])`,
					c.family === "ordered"
						? `export const family${at} = ordered(on(M${at}, "g", "at"), fin(O${at}, "n"))`
						: `export const family${at} = counted(on(M${at}, "g"), fin(O${at}, "n"))`
				]
	return [
		`// ${c.monoid} over a${c.family === "ordered" ? "n" : ""} ${c.family} family, parts ${c.parts}`,
		...declarations,
		...(compiles(c) ? [] : [`// @ts-expect-error -- refusal: ${refusalOf(c)}`]),
		`export const fold${at} = fold(family${at}, Monoid.${c.monoid}, "every", ${partsText(c)})`,
		""
	]
}

/** The program's prelude (test/support/programs/fold-parts.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/fold-parts.ts"))

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const foldPartsProgram = (
	cells: Arr.NonEmptyReadonlyArray<FoldPartsCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/schema/fold-parts.ts: a fold's parts over each family kind and monoid, lawful or naming what is fixed.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: [] },
			...Arr.map(cells, (c, at) => ({ owner: caseOwned(at), lines: cellLines(c, at) }))
		]
	)
]
