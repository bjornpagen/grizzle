/** What the properties of facts.test.ts read: its spaces, models and helpers. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num } from "effect"
import type { GuardTest } from "#compiler/core/errors.ts"
import type { LiteralDesc } from "#compiler/ir/desc.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { type Fact, factNames } from "#compiler/ir/proof.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { type TestField, testPg } from "#test/support/unit/compute/support.ts"

/** The small literals a comparison draws: zero, the units and a value past them on either side. */
type Small = -5 | -1 | 0 | 1 | 5

const smalls: Arr.NonEmptyReadonlyArray<Small> = [-5, -1, 0, 1, 5]

/**
 * A comparison of the domain's value with literals, a conjunct of its predicate: VALUE `op` the literal, spelt with
 * the literal, typed as the base (a bare literal never stands first), left of VALUE and the comparison flipped where
 * `literalFirst` (`0 <= VALUE` for VALUE >= 0).
 */
type Atom =
	| {
			readonly op: "ge" | "gt" | "le" | "lt" | "ne" | "eq"
			readonly value: Small
			readonly literalFirst: boolean
	  }
	| { readonly op: "between"; readonly low: Small; readonly high: Small }

/** Each comparison with its sides swapped: VALUE `op` x is x `flipped[op]` VALUE. */
const flipped = { ge: "le", gt: "lt", le: "ge", lt: "gt", ne: "ne", eq: "eq" } as const

const atomGen: Gen<Atom> = (source) => {
	const op = source.draw(element(["ge", "gt", "le", "lt", "ne", "eq", "between"] as const))
	if (op !== "between") {
		return { op, value: source.draw(element(smalls)), literalFirst: source.draw(boolean) }
	}
	const a = source.draw(element(smalls))
	const b = source.draw(element(smalls))
	return a <= b ? { op, low: a, high: b } : { op, low: b, high: a }
}

/** `fact` where `holds`, else nothing. */
const when = (holds: boolean, fact: Fact): ReadonlyArray<Fact> => (holds ? [fact] : [])

/**
 * What a comparison implies of every value it admits, a numeric typmod's or an integer's: one bounded above admits no
 * NaN, which PostgreSQL orders above every value, and a typmod no infinity, so it is finite; one bounded below at or
 * above zero is nonnegative; one that admits no zero is nonzero.
 */
const atomFacts = (atom: Atom): ReadonlyArray<Fact> => {
	switch (atom.op) {
		case "ge":
			return [...when(atom.value >= 0, "nonnegative"), ...when(atom.value > 0, "nonzero")]
		case "gt":
			return [...when(atom.value >= 0, "nonnegative"), ...when(atom.value >= 0, "nonzero")]
		case "le":
			return ["finite", ...when(atom.value < 0, "nonzero")]
		case "lt":
			return ["finite", ...when(atom.value <= 0, "nonzero")]
		case "ne":
			return when(atom.value === 0, "nonzero")
		case "eq":
			return [
				"finite",
				...when(atom.value >= 0, "nonnegative"),
				...when(atom.value !== 0, "nonzero")
			]
		case "between":
			return [
				"finite",
				...when(atom.low >= 0, "nonnegative"),
				...when(!Num.between(0, { minimum: atom.low, maximum: atom.high }), "nonzero")
			]
	}
}

/** A base a domain is drawn over, the literal of a small value at it, and whether its type has every value finite. */
interface Base {
	readonly name: "integer" | "bigint" | "numeric"
	readonly field: TestField
	readonly literal: (n: Small) => LiteralDesc
	readonly finite: boolean
}

const bases: Arr.NonEmptyReadonlyArray<Base> = [
	{ name: "integer", field: testPg.integer, literal: (n) => n, finite: true },
	{ name: "bigint", field: testPg.bigint, literal: (n) => BigInt(n), finite: true },
	{ name: "numeric", field: testPg.numericOf(7, 2), literal: (n) => String(n), finite: false }
]

/** The facts a predicate of `atoms` over `base` implies, in the one order. */
export const impliedFacts = (base: Base, atoms: ReadonlyArray<Atom>): ReadonlyArray<Fact> => {
	const implied = new Set<Fact>([...when(base.finite, "finite"), ...Arr.flatMap(atoms, atomFacts)])
	return Arr.filter(factNames, (f) => implied.has(f))
}

/** A comparison as the domain's predicate states it over its value. */
const comparison = (x: ScalarTerm, atom: Atom, base: Base): { readonly expr: OpenExpr } => {
	switch (atom.op) {
		case "between":
			return computeCore.between(x, base.literal(atom.low), base.literal(atom.high))
		case "ge":
		case "gt":
		case "le":
		case "lt":
		case "ne":
		case "eq":
			return atom.literalFirst
				? computeCore[flipped[atom.op]](
						computeCore.literal(base.field, base.literal(atom.value)),
						x
					)
				: computeCore[atom.op](x, base.literal(atom.value))
	}
}

/** The predicate of the conjunction of `atoms`. */
export const predicateOf =
	(atoms: Arr.NonEmptyReadonlyArray<Atom>, base: Base) =>
	(x: ScalarTerm): { readonly expr: OpenExpr } => {
		const [first, ...rest] = atoms
		return Arr.isReadonlyArrayNonEmpty(rest)
			? computeCore.and(Arr.map(atoms, (a) => comparison(x, a, base)))
			: comparison(x, first, base)
	}

/**
 * Where the operation's operand is: a column of the domain, a parameter of it, bound as its base, or a conditional
 * between two readings of the column on whether it equals the parameter (a comparison of the column with itself is
 * refused as its spelling, query/build/walk.ts spellExpr).
 */
type Form = "column" | "parameter" | "conditional"

/** One case: a domain's base, predicate and declaration, and the fact an operation over a term of it needs. */
interface FactCase {
	readonly base: Base
	readonly atoms: Arr.NonEmptyReadonlyArray<Atom>
	readonly declared: ReadonlyArray<Fact>
	readonly needs: Fact
	readonly form: Form
}

const caseGen: Gen<FactCase> = (source) => {
	const base = source.draw(element(bases))
	const atoms = nonEmpty(
		source.draw(array(atomGen, { min: 1, max: 3 })),
		"a predicate's comparisons"
	)
	const flags = Arr.map(factNames, () => source.draw(boolean))
	return {
		base,
		atoms,
		declared: Arr.filter(factNames, (_, i) => flags[i] === true),
		needs: source.draw(element(factNames)),
		form: source.draw(element<Form>(["column", "parameter", "conditional"]))
	}
}

/**
 * The partial operation over the domain's term `x` that needs `fact`, and whether its operand is `x` itself: a
 * division, whose divisor an integer's exact division widens and still reads as `x`; over numeric a square root and
 * min_scale; over an integer a square root and min_scale of its numeric conversion, whose operand is the conversion.
 */
export const operation = (
	fact: Fact,
	base: Base,
	x: ScalarTerm
): { readonly term: { readonly expr: OpenExpr }; readonly direct: boolean } => {
	const numeric = base.name === "numeric"
	switch (fact) {
		case "nonzero":
			return { term: computeCore.div(x, x), direct: true }
		case "nonnegative":
			return {
				term: computeCore.sqrt(numeric ? x : computeCore.cast(x, testPg.toNumeric)),
				direct: numeric
			}
		case "finite":
			return {
				term: computeCore.minScale(numeric ? x : computeCore.cast(x, testPg.toNumeric)),
				direct: numeric
			}
	}
}

/** The scalar test that guards each fact. */
export const guardKinds: { readonly [F in Fact]: GuardTest["kind"] } = {
	nonzero: "nonzero",
	nonnegative: "nonnegative",
	finite: "isFinite"
}

export type Feature =
	| `over ${Base["name"]}`
	| `over a ${Form}`
	| `${Fact} admitted by its declaration`
	| "a declared fact a conditional drops"
	| "finite by its type"
	| `${Fact} refused, its declaration named`
	| `${Fact} refused, its guard named`
	| "a declaration its predicate implies, compiled"
	| "a declaration its predicate does not imply, refused"
	| "a comparison whose literal stands left of VALUE"

/** The base of `name`. */
const baseNamed = (name: Base["name"]): Base => {
	const [base] = Arr.filter(bases, (b) => b.name === name)
	return base ?? bases[0]
}

/** A comparison implying `fact` (atomFacts): above zero, at or above it, at or below five. */
const implying: { readonly [F in Fact]: Atom } = {
	nonzero: { op: "gt", value: 0, literalFirst: false },
	nonnegative: { op: "ge", value: 0, literalFirst: false },
	finite: { op: "le", value: 5, literalFirst: false }
}

/** A comparison not implying `fact` (atomFacts): at or above zero, not zero, at or above zero. */
const notImplying: { readonly [F in Fact]: Atom } = {
	nonzero: { op: "ge", value: 0, literalFirst: false },
	nonnegative: { op: "ne", value: 0, literalFirst: false },
	finite: { op: "ge", value: 0, literalFirst: false }
}

/** The case of these parts, drawn by nothing. */
const factCase = (
	name: Base["name"],
	atom: Atom,
	declared: ReadonlyArray<Fact>,
	needs: Fact,
	form: Form
): Gen<FactCase> =>
	constant<FactCase>({ base: baseNamed(name), atoms: [atom], declared, needs, form })

/**
 * Each situation of the facts property beside the case that reaches it on every draw: a sound declaration of nothing
 * over each base and in each form; a declared nonzero a conditional drops; each fact declared over a numeric whose
 * predicate implies it, admitted, and undeclared, refused naming the declaration it implies or, where it does not
 * imply it, the guard; finite over an integer; and a declaration of nonzero its predicate does not imply. The
 * situations are read off it, so none lacks its aim.
 */
const aims = [
	["over integer", factCase("integer", implying.nonzero, [], "nonzero", "column")],
	[
		"a comparison whose literal stands left of VALUE",
		factCase(
			"numeric",
			{ op: "ge", value: 0, literalFirst: true },
			["nonnegative"],
			"nonnegative",
			"column"
		)
	],
	["over bigint", factCase("bigint", implying.nonzero, [], "nonzero", "column")],
	["over numeric", factCase("numeric", implying.nonzero, [], "nonzero", "column")],
	["over a column", factCase("integer", implying.nonzero, [], "nonzero", "column")],
	["over a parameter", factCase("integer", implying.nonzero, [], "nonzero", "parameter")],
	["over a conditional", factCase("integer", implying.nonzero, [], "nonzero", "conditional")],
	[
		"a declared fact a conditional drops",
		factCase("integer", implying.nonzero, ["nonzero"], "nonzero", "conditional")
	],
	...Arr.flatMap(factNames, (f) => [
		[
			`${f} admitted by its declaration` as const,
			factCase("numeric", implying[f], [f], f, "column")
		] as const,
		[
			`${f} refused, its declaration named` as const,
			factCase("numeric", implying[f], [], f, "column")
		] as const,
		[
			`${f} refused, its guard named` as const,
			factCase("numeric", notImplying[f], [], f, "column")
		] as const
	]),
	["finite by its type", factCase("integer", implying.nonzero, [], "finite", "column")],
	[
		"a declaration its predicate implies, compiled",
		factCase("integer", implying.nonzero, [], "nonzero", "column")
	],
	[
		"a declaration its predicate does not imply, refused",
		factCase("integer", notImplying.nonzero, ["nonzero"], "nonzero", "column")
	]
] as const satisfies ReadonlyArray<readonly [Feature, Gen<FactCase>]>

/** The facts property's situations, one per aim. */
export const situations: ReadonlyArray<Feature> = Arr.map(aims, ([f]) => f)

/**
 * The facts property's space: caseGen, and a steered case whose turn aims at a pending situation drawn at it (aims),
 * so the steered phase reaches every situation in at most as many cases as there are.
 */
export const factSpace: Steered<FactCase, Feature> = steeredAtList(caseGen, aims)
