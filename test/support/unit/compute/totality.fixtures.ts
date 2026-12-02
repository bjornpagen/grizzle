/** What the properties of totality.test.ts read: its spaces, models and helpers. */

import { constant, element, type Gen, steeredAtList, type Steered } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { PreconditionKind } from "#compiler/core/errors.ts"
import type { LiteralDesc } from "#compiler/ir/desc.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	type LeafBinding,
	lowerWith,
	testDeclaringDomain,
	type TestField,
	testPg
} from "#test/support/unit/compute/support.ts"

/**
 * The texts of numeric's drawn literals: zero, the units, a half, a large value and NaN, the one value no finite fact
 * holds of that a numeric field holds, since no numeric(p, s) holds an infinity.
 */
const decimalTexts: Arr.NonEmptyReadonlyArray<string> = [
	"0",
	"1",
	"-1",
	"2.5",
	"-0.5",
	"1e20",
	"2147483648.5",
	"NaN"
]

/** A field operands are drawn over: the test field, the literals its operands draw, and their zero. */
interface OperandField extends TestField {
	/** Zero, the units, a half, a large value and the specials. */
	readonly literals: Gen<LiteralDesc>
	/** The zero of its literals, a string for numeric's exact decimal. */
	readonly zero: number | bigint | string
}

const integerOperands: OperandField = {
	...testPg.integer,
	literals: element<LiteralDesc>([0, 1, -1, 7, 2147483647, -2147483648]),
	zero: 0
}

const bigintOperands: OperandField = {
	...testPg.bigint,
	literals: element<LiteralDesc>([0n, 1n, -1n, 7n, 2n ** 63n - 1n, -(2n ** 63n)]),
	zero: 0n
}

const numericOperands: OperandField = {
	...testPg.numeric,
	literals: element<LiteralDesc>(Arr.map(decimalTexts, (t) => Numeric.of(t))),
	zero: "0"
}

/** The partial operations the literals' property judges, each a name its entry is keyed by. */
const partialNames = [
	"div/integer",
	"mod/bigint",
	"div/numeric",
	"rem/numeric",
	"sqrt/numeric",
	"minScale/numeric",
	"cast numeric to integer"
] as const

/** A partial operation's name, one of partialNames. */
type PartialName = (typeof partialNames)[number]

/** A partial entry over literal operands, its operands' field, and the fact of its operands it needs. */
interface Entry {
	readonly name: PartialName
	readonly field: OperandField
	readonly needs: "nonzero" | "nonnegative" | "finite"
	/** The operand, by position, the needed fact is of. */
	readonly operand: 0 | 1
	readonly build: (a: ScalarTerm, b: ScalarTerm) => { readonly expr: OpenExpr }
}

/** Each partial operation's entry, by its name: every name of the roster has one. */
const entryOf: { readonly [N in PartialName]: Omit<Entry, "name"> } = {
	"div/integer": {
		field: integerOperands,
		needs: "nonzero",
		operand: 1,
		build: (a, b) => computeCore.div(a, b)
	},
	"mod/bigint": {
		field: bigintOperands,
		needs: "nonzero",
		operand: 1,
		build: (a, b) => computeCore.mod(a, b)
	},
	"div/numeric": {
		field: numericOperands,
		needs: "nonzero",
		operand: 1,
		build: (a, b) => computeCore.div(a, b)
	},
	"rem/numeric": {
		field: numericOperands,
		needs: "nonzero",
		operand: 1,
		build: (a, b) => computeCore.rem(a, b)
	},
	"sqrt/numeric": {
		field: numericOperands,
		needs: "nonnegative",
		operand: 0,
		build: (a) => computeCore.sqrt(a)
	},
	"minScale/numeric": {
		field: numericOperands,
		needs: "finite",
		operand: 0,
		build: (a) => computeCore.minScale(a)
	},
	"cast numeric to integer": {
		field: numericOperands,
		needs: "finite",
		operand: 0,
		build: (a) => computeCore.cast(a, testPg.integer)
	}
}

const entries: Arr.NonEmptyReadonlyArray<Entry> = Arr.map(partialNames, (name) => ({
	name,
	...entryOf[name]
}))

/** Whether a literal violates the fact: zero for nonzero, below zero for nonnegative, NaN or an infinity for finite. */
export const violates = (value: LiteralDesc, fact: Entry["needs"]): boolean => {
	if (typeof value === "number" || typeof value === "bigint") {
		const n = BigInt(value)
		return fact === "nonzero" ? n === 0n : fact === "nonnegative" ? n < 0n : false
	}
	if (!(value instanceof Numeric)) {
		return false
	}
	const p = value.parts
	switch (fact) {
		case "nonzero":
			return p.kind === "finite" && p.coefficient === 0n
		case "nonnegative":
			return (p.kind === "finite" && p.negative && p.coefficient !== 0n) || p.kind === "-infinity"
		case "finite":
			return p.kind !== "finite"
	}
}

export const literalOf = (field: TestField, value: LiteralDesc): LeafBinding => ({
	kind: "literal",
	field,
	value
})

/** A refusal's precondition, or a defect: an entry over literals refuses only a partial operation. */
export const preconditionOf = (
	lowered: ReturnType<typeof lowerWith>,
	label: string
): PreconditionKind | undefined => {
	if (lowered.ok) {
		return undefined
	}
	const reason = lowered.error.reason
	if (reason._tag !== "PartialOperation") {
		throw new Error(`${label}: ${lowered.error.message}`)
	}
	return reason.precondition
}

/**
 * Where the operand whose fact is needed comes from: a literal, a parameter of the operands' field, or a parameter of a
 * domain over it that declares the fact.
 */
type OperandSource = "literal" | "parameter" | "declaring parameter"

const sources: Arr.NonEmptyReadonlyArray<OperandSource> = [
	"literal",
	"parameter",
	"declaring parameter"
]

export type RefusalFeature = `${PartialName} ${"admitted" | "refused"}` | `over a ${OperandSource}`

interface LiteralCase {
	readonly entry: Entry
	readonly source: OperandSource
	readonly a: LiteralDesc
	readonly b: LiteralDesc
}

const literalCaseGen: Gen<LiteralCase> = (source) => {
	const entry = source.draw(element(entries))
	return {
		entry,
		source: source.draw(element(sources)),
		a: source.draw(entry.field.literals),
		b: source.draw(entry.field.literals)
	}
}

/** One of a field's literals, of its zero's representation: 1, 1n or the decimal 1, satisfying every fact. */
const oneLiteral = (field: OperandField): LiteralDesc =>
	typeof field.zero === "number" ? 1 : typeof field.zero === "bigint" ? 1n : Numeric.of("1")

/** A literal case of `entry` from `source`, both operands one: admitted over a literal, refused over a parameter. */
const literalCaseOf = (entry: Entry, source: OperandSource): Gen<LiteralCase> =>
	constant<LiteralCase>({ entry, source, a: oneLiteral(entry.field), b: oneLiteral(entry.field) })

/**
 * Each situation of the literals property beside the case that reaches it on every draw: each operation over literal
 * ones, which satisfy every fact, admitted; over a parameter of no fact, refused; and the first operation from each
 * source. The situations are read off it, so none lacks its aim.
 */
const refusalAims = [
	...Arr.flatMap(entries, (e) => [
		[`${e.name} admitted` as const, literalCaseOf(e, "literal")] as const,
		[`${e.name} refused` as const, literalCaseOf(e, "parameter")] as const
	]),
	...Arr.map(sources, (s) => [`over a ${s}` as const, literalCaseOf(entries[0], s)] as const)
] as const satisfies ReadonlyArray<readonly [RefusalFeature, Gen<LiteralCase>]>

/**
 * The literals property's space: each operation from each source over its literals, and a steered case whose turn aims
 * at a pending situation drawn at it (refusalAims), so the steered phase reaches every situation in at most as many
 * cases as there are.
 */
export const literalSpace: Steered<LiteralCase, RefusalFeature> = steeredAtList(
	literalCaseGen,
	refusalAims
)

/** The literals property's situations, one per aim. */
export const refusalSituations: ReadonlyArray<RefusalFeature> = Arr.map(refusalAims, ([f]) => f)

/** A domain over `field` whose predicate proves `fact`, which it declares. */
export const declaring = (field: OperandField, fact: Entry["needs"]): TestField =>
	testDeclaringDomain(
		`Declares_${fact}_${field.sql}`,
		field,
		(x) =>
			fact === "nonzero"
				? computeCore.ne(x, field.zero)
				: fact === "nonnegative"
					? computeCore.ge(x, field.zero)
					: computeCore.between(x, "-1000000", "1000000"),
		[fact]
	)

/**
 * A guarded form over two operands, columns or parameters: the guard, the branch, the otherwise value, and what the
 * host must deliver per row.
 */
/** The guarded forms the guard's property judges, each a name its form is keyed by. */
const guardedNames = [
	"a quotient under its divisor's nonzero guard",
	"a root under its radicand's nonnegative guard",
	"a narrowing under a within guard"
] as const

/** A guarded form's name, one of guardedNames. */
type GuardedName = (typeof guardedNames)[number]

interface Guarded {
	readonly name: GuardedName
	readonly field: OperandField
	readonly build: (a: ScalarTerm, b: ScalarTerm) => { readonly expr: OpenExpr }
	readonly holds: (a: LiteralDesc, b: LiteralDesc) => boolean
	/** Operands the guard holds over, and operands it fails over, each drawn among the field's literals. */
	readonly holding: readonly [LiteralDesc, LiteralDesc]
	readonly failing: readonly [LiteralDesc, LiteralDesc]
}

/** Each guarded form, by its name: every name of the roster has one. */
const guardedOf: { readonly [N in GuardedName]: Omit<Guarded, "name"> } = {
	"a quotient under its divisor's nonzero guard": {
		field: bigintOperands,
		build: (a, b) =>
			computeCore.when(computeCore.nonzero(b), (d: ScalarTerm) => computeCore.div(a, d), 0n),
		holds: (_a, b) => !violates(b, "nonzero"),
		holding: [7n, 1n],
		failing: [7n, 0n]
	},
	"a root under its radicand's nonnegative guard": {
		field: numericOperands,
		build: (a) =>
			computeCore.when(computeCore.nonnegative(a), (x: ScalarTerm) => computeCore.sqrt(x), 0n),
		holds: (a) => !violates(a, "nonnegative"),
		holding: [Numeric.of("2.5"), Numeric.of("1")],
		failing: [Numeric.of("-1"), Numeric.of("1")]
	},
	"a narrowing under a within guard": {
		field: numericOperands,
		build: (a) =>
			computeCore.when(
				computeCore.within(a, -1000n, 1000n),
				(x: ScalarTerm) => computeCore.cast(x, testPg.integer),
				0
			),
		holds: (a) => a instanceof Numeric && a.isFinite() && Math.abs(Number(a.text)) <= 1000,
		holding: [Numeric.of("2.5"), Numeric.of("1")],
		failing: [Numeric.of("1e20"), Numeric.of("1")]
	}
}

const guardedOperations: Arr.NonEmptyReadonlyArray<Guarded> = Arr.map(guardedNames, (name) => ({
	name,
	...guardedOf[name]
}))

/** What a guarded form's operands are: the row's columns, or parameters the call binds. */
export type Subject = "columns" | "parameters"

export type GuardFeature = `${GuardedName}: the guard ${"holds" | "fails"}` | `over ${Subject}`

/** A guarded case of `form` over `subject`, its operands `operands`. */
interface GuardedCase {
	readonly form: Guarded
	readonly subject: Subject
	readonly a: LiteralDesc
	readonly b: LiteralDesc
}

const guardedCaseOf = (
	form: Guarded,
	subject: Subject,
	[a, b]: readonly [LiteralDesc, LiteralDesc]
): Gen<GuardedCase> => constant<GuardedCase>({ form, subject, a, b })

const guardedCaseGen: Gen<GuardedCase> = (source) => {
	const form = source.draw(element(guardedOperations))
	return {
		form,
		subject: source.draw(element<Subject>(["columns", "parameters"])),
		a: source.draw(form.field.literals),
		b: source.draw(form.field.literals)
	}
}

/**
 * Each situation of the guard property beside the case that reaches it on every draw: each form over operands its
 * guard holds over, and over operands it fails over, and the first form over each subject. The situations are read off
 * it, so none lacks its aim.
 */
const guardAims = [
	["over columns", guardedCaseOf(guardedOperations[0], "columns", guardedOperations[0].holding)],
	[
		"over parameters",
		guardedCaseOf(guardedOperations[0], "parameters", guardedOperations[0].holding)
	],
	...Arr.flatMap(guardedOperations, (g) => [
		[`${g.name}: the guard holds` as const, guardedCaseOf(g, "columns", g.holding)] as const,
		[`${g.name}: the guard fails` as const, guardedCaseOf(g, "columns", g.failing)] as const
	])
] as const satisfies ReadonlyArray<readonly [GuardFeature, Gen<GuardedCase>]>

/** The guard property's situations, one per aim. */
export const guardSituations: ReadonlyArray<GuardFeature> = Arr.map(guardAims, ([f]) => f)

/**
 * The guard property's space: each form over each subject at its field's literals, and a steered case whose turn aims
 * at a pending situation drawn at it (guardAims), so the steered phase reaches every situation in at most as many cases
 * as there are.
 */
export const guardedSpace: Steered<GuardedCase, GuardFeature> = steeredAtList(
	guardedCaseGen,
	guardAims
)
