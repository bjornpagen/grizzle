/** What the properties of lower.test.ts read: its spaces, models and helpers. */

import { assert, defined } from "@bjornpagen/testing/assert"
import {
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { bigint } from "@bjornpagen/testing/values"
import { Array as Arr, Record as Rec } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { NodeId, ParamId } from "#compiler/core/ids.ts"
import type { CompareOp, ExprDesc } from "#compiler/ir/desc.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { sameScalarType, type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { Lowered } from "#compiler/scalar/compute/lower.ts"
import { commonType, widening } from "#compiler/scalar/compute/types.ts"
import { succeeded } from "#test/support/assert.ts"
import { definedness } from "#test/support/compute.ts"
import { widensTo } from "#test/support/fixtures/ir/scalar.ts"
import {
	buildTerm,
	type CompareSketch,
	compareSketchGen,
	type LowerHooks,
	resolveCompare,
	type TermScope,
	type TermSketch,
	termSketchGen
} from "#test/support/oracle/gen/compute.ts"
import {
	compareParamType,
	resolveValue,
	typedLiteralDesc
} from "#test/support/oracle/gen/domain.ts"
import { operationProofHolds, proofSite } from "#test/support/oracle/proof.ts"
import {
	baseParams,
	field,
	type LeafBinding,
	lowerWith,
	sink,
	testDomain,
	type TestField,
	testPg,
	testRange
} from "#test/support/unit/compute/support.ts"

const Cents = testDomain("Cents", testPg.bigint, (x) => computeCore.ge(x, 0n))

/** A numeric(5,2) domain that admits no negative value. */
const Rate = testDomain("Rate", testPg.numericOf(5, 2), (x) => computeCore.ge(x, "0"))

/** A leaf bound to a column, the one binding the column hook reads. */
type ColumnBinding = Extract<LeafBinding, { readonly kind: "column" }>

const col = (f: { readonly scalar: ColumnBinding["type"] }): ColumnBinding => ({
	kind: "column",
	type: f.scalar
})

export const lowered = (expr: ExprDesc, vars: Readonly<Record<string, LeafBinding>>) =>
	succeeded(lowerWith("query", expr, vars, false, baseParams))

/**
 * What a leaf of a description meets: a literal never stands first, and a parameter does, at its declared type; two
 * untyped literal branches of a conditional follow the literal typing rule, a JavaScript number integer and a bigint
 * bigint, and branches of the two are malformed; a numeric literal is a decimal, never a JavaScript fraction.
 */
type UntypedForm =
	| "literal first"
	| "parameter first"
	| "two untyped branches"
	| "fraction for numeric"

export type UntypedFeature =
	| `form ${Exclude<UntypedForm, "two untyped branches">}`
	| `branches ${UntypedLiteral["kind"]} and ${UntypedLiteral["kind"]}`

type UntypedLiteral =
	| { readonly kind: "number"; readonly value: number }
	| { readonly kind: "bigint"; readonly value: bigint }

export const fields: Readonly<Record<string, TestField>> = {
	i: testPg.integer,
	b: testPg.bigint,
	n: testPg.numeric,
	n52: testPg.numericOf(5, 2),
	d: testPg.double,
	t: testPg.text,
	code: testPg.regex("^[a-z]+$", "u"),
	f: testPg.boolean,
	cents: Cents,
	rate: Rate
}

export const vars: Readonly<Record<string, LeafBinding>> = Rec.fromEntries(
	Arr.map(Rec.toEntries(fields), ([name, described]) => [name, col(described)])
)

const compareOps: Arr.NonEmptyReadonlyArray<CompareOp> = ["eq", "ne", "lt", "le", "gt", "ge"]

const opGen = element(compareOps)

/** A literal of each kind the rule types, within a box both integer types hold. */
const untypedLiteralGen: Gen<UntypedLiteral> = oneOf([
	map(int(-1000, 1000), (value): UntypedLiteral => ({ kind: "number", value })),
	map(bigint(-1000n, 1000n), (value): UntypedLiteral => ({ kind: "bigint", value }))
])

const numberColumns: Arr.NonEmptyReadonlyArray<string> = ["i", "b", "n", "n52"]

/** A JavaScript fraction: a whole number and a dyadic part of it, never whole, by construction. */
const fractionGen: Gen<number> = (source) =>
	source.draw(int(-1_000_000, 999_999)) + source.draw(int(1, 2 ** 20 - 1)) / 2 ** 20

export const literalOf = (l: UntypedLiteral): ExprDesc => ({
	kind: "literal",
	value: l.value
})

/**
 * A cast is classified by how it converts, never by a missing operation: a conversion into a declared domain
 * is checked and can fail, whether or not the domain has a CHECK, since PostgreSQL validates every coercion into a
 * domain (a numeric base's typmod included), and every checked cast can fail (ir/expr.ts exprEffects). The planted cases are
 * conditionals over a domain column whose other branch is the column itself, a parameter of it (cast into its domain
 * where it is emitted), or the column cast into its own domain (the conditional converts it into the domain, the one
 * path a checked schema reaches). The compute generator's terms (test/support/oracle/gen/compute.ts) read the heading's
 * plain columns only, so they guard no conversion into a domain; they are drawn beside the planted cases as the
 * population every other cast comes from.
 */
export type CastFeature =
	| "generated term"
	| `domain cast into ${"a checked" | "an unchecked"} domain`

/**
 * A conditional over a domain column whose other branch is the column, a parameter of it, or the column cast into
 * its own domain, either branch first.
 */
/** A domain column of the heading: Cents, the checked Rate, or the unchecked Tag. */
type DomainColumn = "cents" | "rate" | "tag"

type CastCase =
	| { readonly kind: "generated"; readonly term: TermSketch }
	| {
			readonly kind: "conditional"
			readonly domain: DomainColumn
			readonly other: "column" | "parameter" | "identity cast"
			readonly domainFirst: boolean
	  }

/**
 * Every partial cast of a lowered table stands with a proof of each precondition the kernel re-derives (oracle/proof.ts
 * operationProofHolds); every cast into
 * a domain is a domain cast, whose proof holds too, whether or not the domain has a CHECK.
 */
/** A live cast's operand: its one argument. */
const castOperand = (cast: ScalarExpr): ScalarExpr | undefined => cast.args[0]

export const checkCasts = (exprs: ReadonlyArray<ScalarExpr>, c: Case<CastFeature>): void => {
	for (const e of exprs) {
		if (e.kind === "cast" && e.form === "proved") {
			const defined = definedness(e.cast)
			assert.ok(
				defined.kind === "partial" &&
					operationProofHolds(
						e.proof,
						defined.preconditions,
						proofSite(e.type, e.args, castOperand)
					),
				`a narrowing into ${typeLabel(e.type)} its proof re-derives`
			)
		}
		if (e.kind !== "cast" && e.kind !== "domainCast") {
			continue
		}
		const info = e.type.domain
		if (info === undefined) {
			continue
		}
		assert.equal(e.kind, "domainCast", `a cast into ${typeLabel(e.type)} is a domain cast`)
		if (e.kind === "domainCast") {
			assert.ok(
				operationProofHolds(e.proof, [{ kind: "domain" }], proofSite(e.type, e.args, castOperand)),
				`a domain cast into ${typeLabel(e.type)} its proof re-derives`
			)
		}
		c.note(`domain cast into ${info.predicate === undefined ? "an unchecked" : "a checked"} domain`)
	}
}

const Tag = testDomain("Tag", testPg.numericOf(5, 2), undefined)

const castFields: Readonly<Record<string, TestField>> = {
	i: testPg.integer,
	b: testPg.bigint,
	n: testPg.numeric,
	d: testPg.double,
	m: testPg.money,
	f: testPg.boolean,
	cents: Cents,
	rate: Rate,
	tag: Tag
}

const castHeading: Heading = Arr.map(Rec.toEntries(castFields), ([name, described]) => ({
	name: statedFieldName(name),
	type: described.scalar
}))

export const castVars: Readonly<Record<string, ColumnBinding>> = Rec.fromEntries(
	Arr.map(Rec.toEntries(castFields), ([name, described]) => [name, col(described)])
)

export const domains: { readonly [C in DomainColumn]: TestField } = {
	cents: Cents,
	rate: Rate,
	tag: Tag
}

const castCaseGen: Gen<CastCase> = oneOf<CastCase>([
	map(termSketchGen(3), (term): CastCase => ({ kind: "generated", term })),
	(source) => ({
		kind: "conditional",
		domain: source.draw(element<DomainColumn>(["cents", "rate", "tag"])),
		other: source.draw(element(["column", "parameter", "identity cast"] as const)),
		domainFirst: source.draw(boolean)
	})
])

/**
 * The compute generator's term over the heading, lowered as the query generator lowers one: literals of the type
 * they meet, parameters bound as their compared base type.
 */
export const generated = (term: TermSketch, c: Case<CastFeature>): void => {
	const s = sink()
	const declared = new Map<string, ScalarType>()
	const scope: TermScope = {
		heading: castHeading,
		params: true,
		literal: (type, value) => ({
			kind: "literal",
			value: typedLiteralDesc(resolveValue(type, value, false), type)
		}),
		param: (_, type) => {
			const name = `t${declared.size + 1}`
			declared.set(name, type)
			return name
		}
	}
	const hooks: LowerHooks = {
		emit: s.emit,
		column: (column) => {
			const binding = defined(castVars[column.name], "a heading column is a variable")
			return {
				kind: "column",
				column: { node: NodeId("n0"), name: column.name },
				args: [],
				type: binding.type,
				nonNull: "storage",
				volatility: "immutable"
			}
		},
		param: (name) => {
			const type = defined(declared.get(name), "a registered parameter")
			return {
				spec: {
					kind: "param",
					param: ParamId(name),
					role: "compare",
					args: [],
					type: compareParamType(type),
					nonNull: "codec",
					volatility: "immutable"
				},
				type
			}
		}
	}
	if (buildTerm(scope, hooks, term) === undefined) {
		return
	}
	c.note("generated term")
	checkCasts(s.emitted, c)
}

/**
 * A conditional, LEAST or GREATEST over two compatible terms combines them in their common type (compute/types.ts
 * commonType), the same whichever comes first, and lowers to a value or a typed CompileError, never a defect: its
 * result has the common type, and a branch of another type reaches it by a widening (widensTo), which drops only
 * refinements PostgreSQL never checks. An exact value beside a plain value of its family (compute/types.ts mixesExact)
 * shares no type: the combination is MalformedDescription in either order (typing.ts exactBeside). The terms are the
 * compute generator's (test/support/oracle/gen/compute.ts), a comparison's two sides, and three planted shapes the
 * generator draws too rarely: cond(p, sign(x), y) over numeric typmods, a negative scale among them (sign carries no
 * typmod, so a typmod on its branch is a narrowing that rounds or overflows), a plain range against computeCore.base of a
 * domain over a fixed-width range (a width only the operand order chose), and an exact sum of an integer or money
 * column beside the column. Each pair is combined in both orders.
 */
export type CombinedFeature =
	| "generated cond"
	| "generated least or greatest"
	| `sign over ${"the other branch's typmod" | "another typmod" | "a negative scale"}, sign ${"first" | "second"}`
	| `a plain range against a based fixed-width range, base ${"first" | "second"}`
	| `an exact value beside a plain value of its family refused, ${"exact" | "plain"} first`

type CombinedCase =
	| { readonly kind: "generated"; readonly compare: CompareSketch }
	| { readonly kind: "sign"; readonly x: string; readonly y: string }
	| { readonly kind: "range" }
	| { readonly kind: "exact"; readonly column: "i" | "m" }

export const variable = (name: string): ExprDesc => ({ kind: "var", var: name })

const fixedRange = field({ kind: "range", endpoint: testPg.bigint.desc, width: 5n }, "int8range")

const Shift = testDomain("Shift", fixedRange, undefined)

const combinedFields: Readonly<Record<string, TestField>> = {
	f: testPg.boolean,
	i: testPg.integer,
	b: testPg.bigint,
	n: testPg.numeric,
	n52: testPg.numericOf(5, 2),
	n22: testPg.numericOf(2, 2),
	n3m2: testPg.numericOf(3, -2),
	d: testPg.double,
	r: testPg.real,
	m: testPg.money,
	t: testPg.text,
	code: testPg.regex("^[a-z]+$", "u"),
	s: testRange(testPg.bigint),
	sw: fixedRange,
	shift: Shift
}

const typmods: Arr.NonEmptyReadonlyArray<string> = ["n52", "n22", "n3m2"]

const combinedHeading: Heading = Arr.map(Rec.toEntries(combinedFields), ([name, described]) => ({
	name: statedFieldName(name),
	type: described.scalar
}))

export const combinedVars: Readonly<Record<string, LeafBinding>> = Rec.fromEntries(
	Arr.map(Rec.toEntries(combinedFields), ([name, described]) => [name, col(described)])
)

const scope: TermScope = {
	heading: combinedHeading,
	params: false,
	literal: (type, value) => ({
		kind: "literal",
		value: typedLiteralDesc(resolveValue(type, value, false), type)
	}),
	param: () => "unused"
}

const combinedCaseGen: Gen<CombinedCase> = weighted([
	[
		2,
		map(compareSketchGen(2), (compare): CombinedCase => ({
			kind: "generated",
			compare
		}))
	],
	[
		1,
		(source) => ({
			kind: "sign",
			x: source.draw(element(typmods)),
			y: source.draw(element(typmods))
		})
	],
	[1, constant<CombinedCase>({ kind: "range" })],
	[
		1,
		(source): CombinedCase => ({
			kind: "exact",
			column: source.draw(element(["i", "m"] as const))
		})
	]
])

/**
 * The two terms a case combines: a generated comparison's two sides when both are terms (a side may be a literal
 * in the other's type, which is no term), or a planted pair.
 */
export const pairOf = (c: CombinedCase): readonly [ExprDesc, ExprDesc] | undefined => {
	switch (c.kind) {
		case "generated": {
			const compare = resolveCompare(scope, c.compare)
			if (compare?.kind !== "compare" || compare.right.kind === "literal") {
				return undefined
			}
			return [compare.left, compare.right]
		}
		case "sign":
			return [{ kind: "compute", fn: "sign", args: [variable(c.x)] }, variable(c.y)]
		case "range":
			return [{ kind: "base", arg: variable("shift") }, variable("s")]
		case "exact":
			return [
				{ kind: "compute", fn: "sub", args: [variable(c.column), variable(c.column)] },
				variable(c.column)
			]
	}
}

/** The features a combination's branches, in order, reach. */
export const noteShape = (first: ExprDesc, second: ExprDesc, c: Case<CombinedFeature>): void => {
	for (const [sign, other, order] of [
		[first, second, "first"],
		[second, first, "second"]
	] as const) {
		const [x] = sign.kind === "compute" && sign.fn === "sign" ? sign.args : []
		if (
			x?.kind === "var" &&
			other.kind === "var" &&
			typmods.includes(x.var) &&
			typmods.includes(other.var)
		) {
			c.note(
				`sign over ${x.var === other.var ? "the other branch's typmod" : "another typmod"}, sign ${order}`
			)
			if (x.var === "n3m2" || other.var === "n3m2") {
				c.note(`sign over a negative scale, sign ${order}`)
			}
		}
		if (sign.kind === "base" && other.kind === "var" && other.var === "s") {
			c.note(`a plain range against a based fixed-width range, base ${order}`)
		}
	}
}

/** The combination of `first` and `second` in their common type, checked; whether it lowered to a value. */
export const combined = (
	combination: ExprDesc,
	first: Lowered,
	second: Lowered,
	values: (node: ScalarExpr) => ReadonlyArray<ScalarExpr>
): boolean => {
	const type = commonType(first.nominal, second.nominal)
	assert.ok(
		sameScalarType(type, commonType(second.nominal, first.nominal)),
		`the common type of ${typeLabel(first.nominal)} and ${typeLabel(second.nominal)} depends on their order`
	)
	const result = lowerWith("query", combination, combinedVars, false, baseParams)
	if (!result.ok) {
		return false
	}
	const node = result.value.root.expr
	assert.ok(
		sameScalarType(node.type, type),
		`${typeLabel(node.type)}, not the common type ${typeLabel(type)}`
	)
	for (const [i, branch] of [first, second].entries()) {
		const value = defined(values(node)[i], "a branch of the combination")
		assert.ok(
			sameScalarType(branch.actual, type) || widensTo(branch.actual, type),
			`${typeLabel(branch.actual)} reaches ${typeLabel(type)} by no widening`
		)
		assert.ok(
			sameScalarType(value.type, branch.actual) ||
				(value.kind === "cast" &&
					value.cast === widening(branch.actual, type) &&
					sameScalarType(value.type, type)),
			`a branch of ${typeLabel(branch.actual)} enters as ${value.kind} of ${typeLabel(value.type)}`
		)
	}
	return true
}

/** An untyped leaves case: a form, a column of a number type, a comparison, two untyped literals and a fraction. */
interface UntypedCase {
	readonly form: UntypedForm
	readonly column: string
	readonly op: CompareOp
	readonly literals: readonly [UntypedLiteral, UntypedLiteral]
	readonly fraction: number
}

/** An untyped leaves case of `form`, its literals drawn by `first` and `second`. */
const untypedCaseOf =
	(
		form: Gen<UntypedForm>,
		first: Gen<UntypedLiteral>,
		second: Gen<UntypedLiteral>
	): Gen<UntypedCase> =>
	(source) => ({
		form: source.draw(form),
		column: source.draw(element(numberColumns)),
		op: source.draw(opGen),
		literals: [source.draw(first), source.draw(second)] as const,
		fraction: source.draw(fractionGen)
	})

const untypedForms = [
	"literal first",
	"parameter first",
	"two untyped branches",
	"fraction for numeric"
] as const satisfies ReadonlyArray<UntypedForm>

const numberLiteral: Gen<UntypedLiteral> = map(int(-1000, 1000), (value): UntypedLiteral => ({
	kind: "number",
	value
}))

const bigintLiteral: Gen<UntypedLiteral> = map(bigint(-1000n, 1000n), (value): UntypedLiteral => ({
	kind: "bigint",
	value
}))

const literalOfKind = { number: numberLiteral, bigint: bigintLiteral } as const satisfies {
	readonly [K in UntypedLiteral["kind"]]: Gen<UntypedLiteral>
}

/** Two untyped branches whose literals are of kinds `a` and `b`. */
const branches = (a: UntypedLiteral["kind"], b: UntypedLiteral["kind"]): Gen<UntypedCase> =>
	untypedCaseOf(constant<UntypedForm>("two untyped branches"), literalOfKind[a], literalOfKind[b])

/** A case of `form`, which notes it on every draw. */
const ofForm = (form: UntypedForm): Gen<UntypedCase> =>
	untypedCaseOf(constant(form), untypedLiteralGen, untypedLiteralGen)

/**
 * Each situation of the untyped leaves property beside the case that reaches it on every draw: each form a case notes
 * by its name, and two untyped branches of each pair of literal kinds; the situations are read off it, so none lacks
 * its aim.
 */
const untypedAims = {
	"form literal first": ofForm("literal first"),
	"form parameter first": ofForm("parameter first"),
	"form fraction for numeric": ofForm("fraction for numeric"),
	"branches number and number": branches("number", "number"),
	"branches bigint and bigint": branches("bigint", "bigint"),
	"branches number and bigint": branches("number", "bigint"),
	"branches bigint and number": branches("bigint", "number")
} as const satisfies { readonly [S in UntypedFeature]?: Gen<UntypedCase> }

/** The untyped leaves property's situations, one per aim. */
export const untypedSituations: ReadonlyArray<UntypedFeature> = Rec.keys(untypedAims)

/**
 * The untyped leaves property's space: every form over drawn literals, and a steered case whose turn aims at a pending
 * situation drawn at it (untypedAims), so the steered phase reaches every situation in at most as many cases as there
 * are.
 */
export const untypedSpace: Steered<UntypedCase, UntypedFeature> = steeredAt(
	untypedCaseOf(element(untypedForms), untypedLiteralGen, untypedLiteralGen),
	untypedAims
)

/**
 * A column of the heading as the compute generator reads a leaf: no literal and no parameter, its pick the column's
 * place among the heading's plain columns, so it resolves to the column, a term, and builds.
 */
const columnLeaf = (pick: number): TermSketch => ({
	tag: "leaf",
	pick,
	literal: false,
	param: false,
	value: { cls: 0, sp: 0 }
})

/**
 * A conditional over a domain column of `domain`, its other branch a parameter of the domain, cast into it where it is
 * emitted: the branch whose lowering emits the domain cast, where the column itself and its identity cast emit none.
 */
const domainCast =
	(domain: Gen<DomainColumn>): Gen<CastCase> =>
	(source) => ({
		kind: "conditional",
		domain: source.draw(domain),
		other: "parameter",
		domainFirst: source.draw(boolean)
	})

/**
 * Each situation of the casts property beside the case that reaches it on every draw: a generated column, which builds,
 * and a domain column beside a parameter of its domain, checked (Cents, Rate) or unchecked (Tag); the situations are
 * read off it, so none lacks its aim.
 */
const castAims = {
	"generated term": (source) => ({
		kind: "generated",
		term: columnLeaf(source.draw(int(0, castHeading.length - 1)))
	}),
	"domain cast into a checked domain": domainCast(element<DomainColumn>(["cents", "rate"])),
	"domain cast into an unchecked domain": domainCast(constant<DomainColumn>("tag"))
} as const satisfies { readonly [S in CastFeature]?: Gen<CastCase> }

/** The casts property's situations, one per aim. */
export const castSituations: ReadonlyArray<CastFeature> = Rec.keys(castAims)

/**
 * The casts property's space: castCaseGen, and a steered case whose turn aims at a pending situation drawn at it
 * (castAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const castSpace: Steered<CastCase, CastFeature> = steeredAt(castCaseGen, castAims)

/**
 * A generated comparison of the integer column with itself, as the compute generator reads two column leaves: the
 * heading's plain columns are f then i, and i is the first of them meeting i's type, so either order of the
 * conditional, LEAST and GREATEST combine it.
 */
const integerCompare: Gen<CombinedCase> = (source) => ({
	kind: "generated",
	compare: { op: source.draw(int(0, 5)), left: columnLeaf(1), right: columnLeaf(0) }
})

/** sign over a typmod column against a typmod column, each drawn by its generator. */
const signOver =
	(x: Gen<string>, y: Gen<string>): Gen<CombinedCase> =>
	(source) => ({ kind: "sign", x: source.draw(x), y: source.draw(y) })

/** sign over one typmod column against the same column. */
const signOverItself: Gen<CombinedCase> = (source) => {
	const x = source.draw(element(typmods))
	return { kind: "sign", x, y: x }
}

/** sign over a typmod column against another, each order of the two distinct. */
const signOverAnother: Gen<CombinedCase> = (source) => {
	const [x, y] = source.draw(
		element([
			["n52", "n22"],
			["n22", "n3m2"],
			["n3m2", "n52"],
			["n22", "n52"]
		] as const)
	)
	return { kind: "sign", x, y }
}

const exactCase: Gen<CombinedCase> = (source) => ({
	kind: "exact",
	column: source.draw(element(["i", "m"] as const))
})

/**
 * Each situation of the common type property beside the case that reaches it on every draw, each order of a pair
 * combined in one case: a generated comparison of two columns of one type, sign over the other branch's typmod, over
 * another and over the negative scale, the plain range against the based fixed-width one, and an exact sum beside its
 * column; the situations are read off it, so none lacks its aim.
 */
const combinedAims = {
	"generated cond": integerCompare,
	"generated least or greatest": integerCompare,
	"sign over the other branch's typmod, sign first": signOverItself,
	"sign over the other branch's typmod, sign second": signOverItself,
	"sign over another typmod, sign first": signOverAnother,
	"sign over another typmod, sign second": signOverAnother,
	"sign over a negative scale, sign first": signOver(constant("n3m2"), element(typmods)),
	"sign over a negative scale, sign second": signOver(constant("n3m2"), element(typmods)),
	"a plain range against a based fixed-width range, base first": constant<CombinedCase>({
		kind: "range"
	}),
	"a plain range against a based fixed-width range, base second": constant<CombinedCase>({
		kind: "range"
	}),
	"an exact value beside a plain value of its family refused, exact first": exactCase,
	"an exact value beside a plain value of its family refused, plain first": exactCase
} as const satisfies { readonly [S in CombinedFeature]?: Gen<CombinedCase> }

/** The common type property's situations, one per aim. */
export const combinedSituations: ReadonlyArray<CombinedFeature> = Rec.keys(combinedAims)

/**
 * The common type property's space: combinedCaseGen, and a steered case whose turn aims at a pending situation drawn
 * at it (combinedAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const combinedSpace: Steered<CombinedCase, CombinedFeature> = steeredAt(
	combinedCaseGen,
	combinedAims
)
