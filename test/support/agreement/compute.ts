import type { Reached } from "@bjornpagen/testing/features"
import { element, type Gen, steeredAtList } from "@bjornpagen/testing/gen"
import type { Source } from "@bjornpagen/testing/source"
import { keep, type Swarm, swarm, swarmChoice } from "@bjornpagen/testing/swarm"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Record as Rec, Result, String as Str } from "effect"
import type { TermFault, TermGap } from "#compiler/core/causes.ts"
import { CompileError, type CompileReason, compileReasonText } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { toCalendarDate } from "#compiler/ir/date.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { type RosterOrder, type ScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import * as computeApi from "#compiler/public/compute.ts"
import { Bit, bytea, Numeric, Money, sha256 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { lexicalForm, str } from "#compiler/public/text.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { spelling } from "#compiler/scalar/compute/spelling.ts"
import { guarded, type TypedTerm, typedTermOf } from "#compiler/scalar/compute/term.ts"
import { meets } from "#compiler/scalar/compute/types.ts"
import { admitMatch } from "#compiler/scalar/regex/admit.ts"
import { Pattern } from "#compiler/scalar/regex/pattern.ts"
import { carrierSql } from "#compiler/scalar/registry.ts"
import { generatedField } from "#compiler/schema/relation.ts"
import {
	AsTyped,
	Cell,
	Cells,
	cellKeys,
	Heads,
	Tone,
	Tuning
} from "#test/support/agreement/compute-schema.ts"
import {
	compileTemplate,
	type FixtureSchema,
	testArtifacts,
	testCompile
} from "#test/support/compile.ts"
import { Id, idName } from "#test/support/ids.ts"
import { messageOf } from "#test/support/message.ts"
import { identifiers, preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { ruleCall } from "#test/support/spelling.ts"
import {
	batchOwned,
	caseOwned,
	type Entry as ProgramEntry,
	type Program
} from "#test/support/types/batch/batch.ts"

/**
 * The scalar population: terms, predicates, aggregates and host values drawn over one relation of every carrier
 * (Cell, ./compute-schema.ts), each read twice, as TypeScript source for one program the type tier checks and through
 * the engine's JavaScript view (computeCore, the query builder, compileTemplate), which builds and compiles it as the
 * runtime does. A byte guard's case and a closed read's case stand in a generated field of a schema of their own, a
 * closed read under arithmetic, Num.within and a cast where it stands (a query's head delivers none).
 * The engine is the oracle:
 *
 * - a case typechecks exactly when the engine builds and compiles it: a refused case stands under a directive, which the
 *   type-test batch disarms, so a type the engine refuses is a directive whose diagnostic never comes and a type the
 *   engine admits but the types refuse a diagnostic no directive names;
 * - a refusal the types name by a Refusal names the engine's reason: a partial operation's precondition, a cast
 *   PostgreSQL does not define, a literal standing first (claimOf); every other refusal is a structural directive,
 *   whose diagnostic must print no Refusal;
 * - an admitted term's TypeOfTerm and SqlOfTerm are the engine's typed term's, its query's head the engine's heading and
 *   its parameters the engine's, each through a generated exact-equality assertion.
 *
 * A case is drawn under a swarm over its constructs (@bjornpagen/testing/swarm), so the forms that crowd others out are
 * left out of some cases. Each operation's first operand is drawn from the families it is defined over four times in
 * five, and its other operands like the first, so both verdicts are common; a literal stands first where the swarm keeps
 * it. The floor's witnesses (computeWitnesses), the same in every run, reach every construct both admitted and refused
 * where it can be, and every Refusal the types name, so the program is never vacuous on any seed.
 */

type FieldName = keyof typeof Cell.fields

/** The fields of each family the catalogue's operations are defined over. */
const families = {
	integer: ["small", "int", "big", "cents", "epoch", "divisor"],
	numeric: ["dec", "rate"],
	float: ["real", "dbl"],
	money: ["money"],
	text: ["text", "word", "body"],
	boolean: ["flag"],
	uuid: ["id"],
	date: ["day"],
	range: ["centsRange", "intRange", "dayRange", "divisorRange"],
	vector: ["vec", "wide"],
	set: ["tones", "shades"],
	code: ["tone", "hue"]
} as const satisfies Readonly<Record<string, Arr.NonEmptyReadonlyArray<FieldName>>>

type Family = keyof typeof families

const allFields: Arr.NonEmptyReadonlyArray<FieldName> = [
	"id",
	...Arr.flatMap(Rec.values(families), (fields): ReadonlyArray<FieldName> => fields)
]

/** A JavaScript value a case writes: its source and the value the engine's reading builds. */
interface Lit {
	readonly text: string
	readonly value: unknown
}

/**
 * A string TypeScript types as string, never its literal: what a value computed at run time is, which the program
 * declares under this name, and whose value the engine reads.
 */
const widened: Lit = { text: "widened", value: "^[a-z]+$" }

/** A digits pattern's text, of the widened value's length, every character once: a map opposite it, either way. */
const digitsPattern: Lit = { text: '"^[0-9]+$"', value: "^[0-9]+$" }

/**
 * The JavaScript values a case draws, the values the catalogue's literal typing branches on: numbers whole and not,
 * zero and negative; bigints; exact decimal strings and other text, patterns well formed and not; a boolean; a uuid; a
 * Numeric, a Money, a set of Tone's handles, and a string TypeScript types as string (widened).
 */
const lits: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: "0", value: 0 },
	{ text: "1", value: 1 },
	{ text: "7", value: 7 },
	{ text: "-1", value: -1 },
	{ text: "0.5", value: 0.5 },
	{ text: "0n", value: 0n },
	{ text: "1n", value: 1n },
	{ text: "2n", value: 2n },
	{ text: "-1n", value: -1n },
	{ text: '"2.50"', value: "2.50" },
	{ text: '"0"', value: "0" },
	{ text: '"x"', value: "x" },
	digitsPattern,
	{ text: '"a("', value: "a(" },
	{ text: "true", value: true },
	{ text: '"00000000-0000-4000-8000-000000000001"', value: "00000000-0000-4000-8000-000000000001" },
	{ text: 'Numeric.of("0.25")', value: Numeric.of("0.25") },
	{ text: "Money.of(5n)", value: Money.of(5n) },
	{ text: 'Bit.of(Tone, ["low"])', value: Bit.of(Tone, ["low"]) },
	widened
]

/** The catalogue's operations of one, two and three operands, each a catalogue member called on its operands. */
const unaryFns = [
	"neg",
	"abs",
	"sign",
	"sqrt",
	"ceil",
	"floor",
	"round",
	"trunc",
	"minScale",
	"base",
	"charLength",
	"octetLength",
	"lowerAscii",
	"replaceWhitespace",
	"collapse",
	"cardinality",
	"singleton"
] as const
const binaryFns = [
	"add",
	"sub",
	"mul",
	"div",
	"mod",
	"quot",
	"gcd",
	"lcm",
	"power",
	"least",
	"greatest",
	"concat",
	"startsWith",
	"endsWith",
	"cosineDistance",
	"union",
	"intersection",
	"difference",
	"subset",
	"disjoint"
] as const
const ternaryFns = ["translate", "widthBucket"] as const
type UnaryFn = (typeof unaryFns)[number]
type BinaryFn = (typeof binaryFns)[number]
type TernaryFn = (typeof ternaryFns)[number]
type ApplyFn = UnaryFn | BinaryFn | TernaryFn

const tests = ["nonzero", "nonnegative", "positive", "isFinite"] as const
type Test = (typeof tests)[number]
const compares = ["eq", "ne", "lt", "le", "gt", "ge"] as const
type Compare = (typeof compares)[number]
const aggregates = ["sum", "mean", "min", "max"] as const
type AggregateFn = (typeof aggregates)[number]
const values = ["Numeric.of", "Money.of"] as const
type ValueCtor = (typeof values)[number]

/**
 * What stands opposite a first operand: its own field, a parameter of it, a JavaScript value, a typed literal of it,
 * another field, a computed term over it, or the base of a domain over its type.
 */
const otherKinds = [
	"same operand",
	"param operand",
	"literal operand",
	"typed operand",
	"other operand",
	"computed operand",
	"based operand"
] as const

/** What stands opposite a first operand at the depth where no computed term is drawn. */
const leafKinds = [
	"same operand",
	"param operand",
	"literal operand",
	"typed operand",
	"other operand",
	"based operand"
] as const

/** The constructs a case may use, each a swarm feature. */
const computeFeatures = [
	...unaryFns,
	...binaryFns,
	...ternaryFns,
	"cast",
	"lower",
	"upper",
	"width",
	"cond",
	"when",
	...tests,
	"within",
	"matches",
	...compares,
	"between",
	"in",
	...aggregates,
	...values,
	"catalogue member",
	"Numeric member",
	"parts member",
	"literal first",
	"byte guard",
	"digest",
	"closed read",
	"lexical form",
	"foreign operand",
	...otherKinds
] as const
type ComputeFeature = (typeof computeFeatures)[number]

/** The Refusals of the scalar catalogue the types name, by the engine's reason (claimOf). */
const refusalNotes = {
	"a divisor proved nonzero: guard it with Logic.when(Num.nonzero(x), (x) => …, otherwise)":
		"refused: a divisor",
	"a radicand proved nonnegative: guard it with Logic.when(Num.nonnegative(x), (x) => …, otherwise)":
		"refused: a radicand",
	"a value proved finite: guard it with Logic.when(Num.isFinite(x), (x) => …, otherwise)":
		"refused: a finite value",
	"a power's base proved nonnegative, and nonzero or its exponent nonnegative: guard it with Logic.when(Num.positive(x), (x) => …, otherwise)":
		"refused: a power",
	"PostgreSQL has no cast between these types that grizzle admits": "refused: a cast",
	"a term first: a literal takes its place opposite a term, never first":
		"refused: a literal first",
	"a value its domain refuses: it lacks a fact the domain declares": "refused: a domain's value",
	"operands of one type: an exact value beside a plain value of its family; Type.cast the exact one into the plain one's type":
		"refused: an exact value beside a plain one",
	"a closed id of a closed.unordered roster has no order: declare its roster closed.ordered to compare or order by its handles":
		"refused: no order",
	"a pattern for Text.matches is a Pattern, Text.pattern(source), or a term whose every value the schema holds: a literal is any text, no pattern":
		"refused: a literal pattern",
	"a boolean term is a predicate itself: write the term where it holds and Logic.not of it where it fails, never its comparison with a literal":
		"refused: a boolean literal",
	"lexicalForm of a type of no domain: a domain's values are fewer than its base's lexical form names":
		"refused: a domain's lexical form"
} as const
type ComputeRefusal = keyof typeof refusalNotes
type RefusalNote = (typeof refusalNotes)[ComputeRefusal]
const computeRefusals = [
	"refused: a divisor",
	"refused: a radicand",
	"refused: a finite value",
	"refused: a power",
	"refused: a cast",
	"refused: a literal first",
	"refused: no order",
	"refused: a literal pattern",
	"refused: a boolean literal"
] as const satisfies Arr.NonEmptyReadonlyArray<RefusalNote>

/** The inferences the program asserts of an admitted case, by what the engine typed it. */
const computeInferences = [
	"an exact integer",
	"exact money",
	"a domain kept",
	"a domain dropped",
	"a guarded partial operation",
	"a guarded parameter",
	"a domain's proved fact",
	"a parameter typed"
] as const
type Inference = (typeof computeInferences)[number]

/**
 * A case that reads a column of Heads through a query's heading (a heading operand), whose facts are its column type's:
 * admitted where the type declares the fact an operation needs, refused where it is a plain integer's.
 */
const headingNote = "a column read through a heading"
type HeadingNote = typeof headingNote

/**
 * A CASE (Logic.when, Logic.cond) or a LEAST or GREATEST over an exact value and a plain value of its family, in
 * either order: they share no type, which both sides refuse, naming the cast that makes them one.
 */
const familyNotes = [
	"a CASE of an exact branch first beside a plain one",
	"a CASE of a plain branch first beside an exact one",
	"LEAST or GREATEST of an exact operand first beside a plain one",
	"LEAST or GREATEST of a plain operand first beside an exact one"
] as const

/**
 * A CASE whose other branch is a bigint literal beside an exact branch, which takes the exact branch's type: admitted
 * where its digits fit it, and the engine's alone where they do not, a literal's value the types cannot see.
 */
const exactLiteralNotes = [
	"a literal beside an exact branch, which fits it",
	"a literal beside an exact branch, wider than it"
] as const
type FamilyNote = (typeof familyNotes)[number] | (typeof exactLiteralNotes)[number]

/**
 * What a byte guard case reached, by the engine's verdict on its check: its cast admitted within the guard's high bound,
 * the guard reaching past the target's bytes, and the cast with no guard, each of the last two a decided language,
 * which the types admit since a byte bound is no type; and the text stored uncast, admitted by both, since a value
 * enters its column at its carrier and the column's domain judges the bound.
 */
const byteNotes = [
	"a cast within its byte guard",
	"a byte guard past its target",
	"a byte cast unguarded",
	"a text stored uncast"
] as const
type ByteNote = (typeof byteNotes)[number]

/** What a byte guard case reached (byteNotes): none for any other case. */
const byteNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<ByteNote> => {
	if (spec.kind !== "bytes") {
		return []
	}
	const language = verdict.kind === "decided" && verdict.note === engineDecides.language
	if (spec.guard.kind === "uncast") {
		return verdict.kind === "admitted" ? ["a text stored uncast"] : []
	}
	return spec.guard.kind === "within"
		? verdict.kind === "admitted"
			? ["a cast within its byte guard"]
			: language
				? ["a byte guard past its target"]
				: []
		: language
			? ["a byte cast unguarded"]
			: []
}

/**
 * What a digest case reached, by the engine's verdict on its schema: the digest of bytes stored in a digest field, the
 * pantry's declaration `generated(sha256, Crypto.sha256(row.content))`, and the digest of a text, the SHA-256 of its
 * UTF-8 bytes, each admitted by both.
 */
const digestNotes = ["a digest of bytes", "a digest of a text"] as const
type DigestNote = (typeof digestNotes)[number]

/**
 * What a translate at a case's root reaches where its map is the widened value, a string TypeScript types as string,
 * as its from or its to: a map computed at run time, whose values the engine judges as a literal map's, so where the
 * engine admits it the types take it as any string and type the result text.
 */
const mapNotes = ["a translate over a map typed string, admitted"] as const
type MapNote = (typeof mapNotes)[number]

/** What a translate over the widened value reached (mapNotes): none for any other case. */
const mapNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<MapNote> =>
	verdict.kind === "admitted" &&
	spec.kind === "term" &&
	spec.term.kind === "apply" &&
	spec.term.fn === "translate" &&
	Arr.some(Arr.drop(spec.term.args, 1), (o) => o.kind === "literal" && o.lit === widened)
		? ["a translate over a map typed string, admitted"]
		: []

/**
 * What a when at a case's root reaches where its branch reads its guard's subject, a field or a parameter, past the
 * branch's parameter: TypeScript narrows the parameter alone, never a term the branch captures, and compilation refines
 * the parameter alone (scalar/compute/typing.ts guarded), so where the read needs what the guard proves, both refuse the
 * case for the precondition it lacks, and its directive names that Refusal.
 */
const capturedNotes = ["a branch reading its subject outside its parameter"] as const
type CapturedNote = (typeof capturedNotes)[number]

/** What a when whose branch reads its subject outside its parameter reached, refused (capturedNotes). */
const capturedNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<CapturedNote> =>
	verdict.kind === "refused" &&
	verdict.claim.kind === "refusal" &&
	spec.kind === "term" &&
	spec.term.kind === "when" &&
	readsLeaf(spec.term.body, spec.term.guard.x)
		? ["a branch reading its subject outside its parameter"]
		: []

/** Whether `o` is `leaf`, the same field or the same parameter; no other operand is a leaf. */
const sameLeaf = (o: Operand, leaf: Operand): boolean =>
	(o.kind === "field" && leaf.kind === "field" && o.field === leaf.field) ||
	(o.kind === "param" && leaf.kind === "param" && o.name === leaf.name)

/** Whether a term reads `leaf` as an operand, at any depth, a nested when's guard and branch among it. */
const readsLeaf = (t: TermSpec, leaf: Operand): boolean => {
	const reads = (o: Operand): boolean =>
		sameLeaf(o, leaf) || (o.kind === "term" && readsLeaf(o.term, leaf))
	const guardReads = (g: GuardSpec): boolean =>
		reads(g.x) || (g.kind === "matches" && reads(g.pattern))
	switch (t.kind) {
		case "apply":
			return Arr.some(t.args, reads)
		case "cast":
			return reads(t.x)
		case "endpoint":
			return reads(t.s)
		case "cond":
			return predReads(t.p, reads, guardReads) || reads(t.whenTrue) || reads(t.otherwise)
		case "when":
			return guardReads(t.guard) || readsLeaf(t.body, leaf) || reads(t.otherwise)
	}
}

/** What a digest case reached (digestNotes): none for any other case. */
const digestNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<DigestNote> => {
	if (spec.kind !== "digest") {
		return []
	}
	if (verdict.kind !== "admitted") {
		return []
	}
	return spec.operand === "content" ? ["a digest of bytes"] : ["a digest of a text"]
}

/**
 * What a case over a constant of a domain reached where its domain refuses the value (DomainLiteral): a radicand,
 * a power's operand and a dividend, which the types read as values its domain judges, so the case's claim is that
 * refusal alone.
 */
const domainNotes = [
	"a radicand its domain refuses",
	"a power's operand its domain refuses",
	"a dividend its domain refuses"
] as const
type DomainNote = (typeof domainNotes)[number]

/** What a square root, a power or a quotient over a constant of a domain reached (domainNotes): none for others. */
const domainNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<DomainNote> => {
	if (
		spec.kind !== "term" ||
		spec.term.kind !== "apply" ||
		!byDomain(verdict) ||
		!Arr.some(spec.term.args, (o) => o.kind === "typed" && domainTyped.has(o.field))
	) {
		return []
	}
	const note = domainNoteOf[spec.term.fn]
	return note === undefined ? [] : [note]
}

/**
 * Whether the engine refuses a case for a domain's predicate (DomainLiteral), as its verdict reads: the types
 * decide it, both sides refuse it for different reasons (contested), or the types admit it, a literal's value.
 */
const byDomain = (verdict: Verdict): boolean => {
	switch (verdict.kind) {
		case "admitted":
			return false
		case "decided":
			return verdict.note === engineDecides.literal
		case "refused":
			return verdict.claim.kind === "refusal" && verdict.claim.refusal === domainRefusal
		case "contested":
			return true
	}
}

/** The note of each partial operation over a constant its domain refuses that a case reaches (domainNotes). */
const domainNoteOf: { readonly [F in ApplyFn]?: DomainNote } = {
	sqrt: "a radicand its domain refuses",
	power: "a power's operand its domain refuses",
	quot: "a dividend its domain refuses"
}

/** The exact carriers' SQL types and the plain SQL types of their families. */
const exactSql: ReadonlyArray<string> = ["exact integer", "exact money"]
const familySql: Readonly<Record<string, string>> = {
	smallint: "exact integer",
	integer: "exact integer",
	bigint: "exact integer",
	"exact integer": "exact integer",
	money: "exact money",
	"exact money": "exact money"
}

/**
 * What a CASE or a LEAST or GREATEST at a case's root reached (familyNotes): its first operand and another of its
 * family, the one exact and the other plain, built as the engine builds each, or an exact branch beside a bigint literal
 * (exactLiteralNotes), by its verdict; none for any other case, or where a build refuses.
 */
const familyNotesOf = (spec: CaseSpec, verdict: Verdict): ReadonlyArray<FamilyNote> => {
	if (spec.kind !== "term") {
		return []
	}
	const t = spec.term
	const sqls: Array<string> = []
	const built = Result.try(() =>
		queryOver(Cells).rule((r: RuleValue) => {
			const cell = varsOver(Cell, "cell")
			const head = varsOver(Heads, "head")
			const building = new Building(r, written, cell, head, undefined)
			const operands: ReadonlyArray<unknown> =
				t.kind === "when"
					? [
							new Building(r, written, cell, head, guardSubject(building.guard(t.guard))).term(
								t.body
							),
							building.operand(t.otherwise)
						]
					: t.kind === "cond"
						? [building.operand(t.whenTrue), building.operand(t.otherwise)]
						: t.kind === "apply" && (t.fn === "least" || t.fn === "greatest")
							? Arr.map(t.args, (o) => building.operand(o))
							: []
			for (const operand of operands) {
				sqls.push(typedTermOf(operand)?.carrier.sql ?? "a value")
			}
			return r.match(Cell, { id: cell["id"] }).find({ id: cell["id"] })
		})
	)
	const [first, ...rest] = sqls
	if (Result.isFailure(built) || first === undefined) {
		return []
	}
	if (
		Arr.contains(exactSql, first) &&
		(t.kind === "when" || t.kind === "cond") &&
		t.otherwise.kind === "literal" &&
		typeof t.otherwise.lit.value === "bigint"
	) {
		return verdict.kind === "admitted"
			? ["a literal beside an exact branch, which fits it"]
			: verdict.kind === "decided" && verdict.note === engineDecides.literal
				? ["a literal beside an exact branch, wider than it"]
				: []
	}
	const family = familySql[first]
	const mixed = Arr.some(
		rest,
		(q) => q !== first && family !== undefined && familySql[q] === family
	)
	if (!mixed) {
		return []
	}
	const exactFirst = Arr.contains(exactSql, first)
	return t.kind === "when" || t.kind === "cond"
		? [
				exactFirst
					? "a CASE of an exact branch first beside a plain one"
					: "a CASE of a plain branch first beside an exact one"
			]
		: [
				exactFirst
					? "LEAST or GREATEST of an exact operand first beside a plain one"
					: "LEAST or GREATEST of a plain operand first beside an exact one"
			]
}

/** What a case reached: its constructs, the engine's verdict, the Refusal it names and what its types infer. */
type ComputeNote =
	| ComputeFeature
	| HeadingNote
	| ByteNote
	| DigestNote
	| MapNote
	| CapturedNote
	| DomainNote
	| ContestedNote
	| FamilyNote
	| "admitted"
	| "refused"
	| "refused: structurally"
	| RefusalNote
	| DecidedNote
	| Inference

type Operand =
	| { readonly kind: "field"; readonly field: FieldName }
	| { readonly kind: "param"; readonly name: string; readonly field: FieldName }
	| { readonly kind: "literal"; readonly lit: Lit }
	| { readonly kind: "typed"; readonly field: FieldName; readonly lit: Lit }
	| { readonly kind: "guarded" }
	| { readonly kind: "lexical"; readonly field: FieldName }
	| { readonly kind: "term"; readonly term: TermSpec }
	| { readonly kind: "heading"; readonly column: HeadColumn }

/**
 * A column of Heads (./compute-schema.ts), Cell's divisor read back through a query's heading, by the kind of head term
 * that delivers it, and the field of Cell of its column's type, which a division by it divides.
 */
const headColumns = [
	"divisor",
	"base",
	"cast",
	"cond",
	"least",
	"greatest",
	"min",
	"max",
	"sum"
] as const
type HeadColumn = (typeof headColumns)[number]
const headFields: { readonly [C in HeadColumn]: FieldName } = {
	divisor: "divisor",
	base: "int",
	cast: "int",
	cond: "divisor",
	least: "divisor",
	greatest: "divisor",
	min: "divisor",
	max: "divisor",
	sum: "big"
}

type TermSpec =
	| {
			readonly kind: "apply"
			readonly fn: ApplyFn
			readonly args: Arr.NonEmptyReadonlyArray<Operand>
	  }
	| { readonly kind: "cast"; readonly x: Operand; readonly to: FieldName }
	| {
			readonly kind: "endpoint"
			readonly fn: "lower" | "upper" | "width"
			readonly s: Operand
	  }
	| {
			readonly kind: "cond"
			readonly p: PredSpec
			readonly whenTrue: Operand
			readonly otherwise: Operand
	  }
	| {
			readonly kind: "when"
			readonly guard: GuardSpec
			readonly body: TermSpec
			readonly otherwise: Operand
	  }

type GuardSpec =
	| { readonly kind: "test"; readonly test: Test; readonly x: Operand }
	| { readonly kind: "within"; readonly x: Operand; readonly low: Lit; readonly high: Lit }
	| { readonly kind: "matches"; readonly x: Operand; readonly pattern: Operand }

type PredSpec =
	| { readonly kind: "compare"; readonly op: Compare; readonly a: Operand; readonly b: Operand }
	| { readonly kind: "between"; readonly a: Operand; readonly low: Operand; readonly high: Operand }
	| { readonly kind: "in"; readonly a: Operand; readonly values: Arr.NonEmptyReadonlyArray<Lit> }
	| { readonly kind: "guard"; readonly guard: GuardSpec }

/**
 * A member read off a host value: a catalogue member, a Numeric's or its parts', each named from the runtime's own
 * members and the names a reader may reach for that it lacks.
 */
type Holder = "catalogue" | "Numeric" | "parts"

type CaseSpec =
	| { readonly kind: "term"; readonly term: TermSpec }
	| { readonly kind: "predicate"; readonly pred: PredSpec }
	| { readonly kind: "aggregate"; readonly fn: AggregateFn; readonly of: Operand }
	| { readonly kind: "value"; readonly ctor: ValueCtor; readonly lit: Lit }
	| { readonly kind: "member"; readonly holder: Holder; readonly name: string }
	| { readonly kind: "lexical"; readonly field: FieldName }
	| {
			readonly kind: "bytes"
			readonly text: TextField
			readonly target: number
			readonly guard: ByteGuard
	  }
	| {
			readonly kind: "closed"
			readonly value: TunedValue
			readonly to: TunedTarget
			readonly guard: TunedGuard
	  }
	| {
			readonly kind: "digest"
			readonly operand: "content" | TextField
	  }

/** A text field of Cell a byte guard's case reads. */
type TextField = (typeof families.text)[number]

/**
 * The fields of Cell Tuning (./compute-schema.ts) holds a payload of at each tone, of one type each: its integers, its
 * numeric and the domains over an integer, one that declares nonnegative and one nonzero, each of a predicate that is
 * its declared fact alone, so a guard's bound one refuses lacks a fact the types read (domainRefusal).
 */
const tunedFields = ["small", "int", "big", "dec", "cents", "divisor"] as const
type TunedField = (typeof tunedFields)[number]

/** The fields a closed read's case casts into: the integers, which narrow, and the numeric, which bounds digits. */
const tunedTargets = ["small", "int", "big", "dec"] as const
type TunedTarget = (typeof tunedTargets)[number]

/** An operand of a closed read's case: a field of the row, or Tuning's payload of that field at the row's tone. */
interface TunedOperand {
	readonly read: "field" | "closed"
	readonly field: TunedField
}

/**
 * The value a closed read's case casts, which reads Tuning once at least: an operand, its negation or magnitude, or
 * two operands' sum, difference, product or quotient.
 */
type TunedValue =
	| { readonly kind: "operand"; readonly x: TunedOperand }
	| { readonly kind: "unary"; readonly fn: "neg" | "abs"; readonly x: TunedOperand }
	| {
			readonly kind: "binary"
			readonly fn: "add" | "sub" | "mul" | "div"
			readonly a: TunedOperand
			readonly b: TunedOperand
	  }

/**
 * What stands around a closed read's cast: Num.within over its value, whose branch casts the guarded value, or
 * nothing.
 */
type TunedGuard =
	| { readonly kind: "within"; readonly low: bigint; readonly high: bigint }
	| { readonly kind: "none" }

/**
 * What stands around a byte guard case's cast into a str.bytes target: the one byte guard,
 * Num.within(Text.octetLength(x), low, high), whose branch carries x's byte bound narrowed to high, or nothing.
 */
type ByteGuard =
	| { readonly kind: "within"; readonly low: number; readonly high: number }
	| { readonly kind: "none" }
	| { readonly kind: "uncast" }

/** The operations each family is the home of: a first operand is drawn from them four times in five. */
const homes: { readonly [F in ApplyFn]: Arr.NonEmptyReadonlyArray<Family> } = {
	neg: ["integer", "numeric", "float", "money"],
	abs: ["integer", "numeric", "float", "money"],
	sign: ["integer", "numeric", "float"],
	sqrt: ["numeric", "float", "integer"],
	ceil: ["numeric", "integer"],
	floor: ["numeric", "float"],
	round: ["numeric", "integer"],
	trunc: ["numeric", "integer"],
	minScale: ["numeric", "integer"],
	base: ["integer", "numeric", "text"],
	charLength: ["text", "uuid"],
	octetLength: ["text", "integer"],
	lowerAscii: ["text", "uuid"],
	replaceWhitespace: ["text"],
	collapse: ["text", "integer"],
	cardinality: ["set", "text"],
	singleton: ["code", "set"],
	add: ["integer", "numeric", "float", "money"],
	sub: ["integer", "numeric", "float", "money"],
	mul: ["integer", "numeric", "float", "money"],
	div: ["integer", "numeric", "float", "money"],
	mod: ["integer", "numeric", "float", "money"],
	quot: ["numeric", "integer"],
	gcd: ["integer", "numeric", "float"],
	lcm: ["integer", "numeric"],
	power: ["numeric", "float", "integer"],
	least: ["integer", "numeric", "float", "money", "text", "date", "code"],
	greatest: ["integer", "numeric", "float", "money", "text", "date", "code"],
	concat: ["text", "uuid"],
	startsWith: ["text", "integer"],
	endsWith: ["text", "integer"],
	cosineDistance: ["vector"],
	union: ["set"],
	intersection: ["set"],
	difference: ["set"],
	subset: ["set"],
	disjoint: ["set", "integer"],
	translate: ["text", "uuid"],
	widthBucket: ["numeric", "float", "integer"]
}

const numericHomes: Arr.NonEmptyReadonlyArray<Family> = ["integer", "numeric", "float", "money"]

/**
 * The families an aggregate's operand is drawn from: the numeric family's, money's, an ordered and unordered other, and
 * closed ids of an ordered and an unordered roster.
 */
const aggregateHomes: Arr.NonEmptyReadonlyArray<Family> = [
	...numericHomes,
	"text",
	"date",
	"boolean",
	"vector",
	"code"
]

/** One case's drawing: its swarm, the source its decisions come from, the constructs it reached and its parameters. */
class Drawing {
	readonly #source: Source
	readonly #swarm: Swarm<ComputeFeature>
	#params = 0
	readonly reached = new Set<ComputeFeature>()

	constructor(source: Source, drawn: Swarm<ComputeFeature>) {
		this.#source = source
		this.#swarm = drawn
	}

	keep(feature: ComputeFeature): boolean {
		const kept = this.#source.draw(keep(this.#swarm, feature))
		if (kept) {
			this.reached.add(feature)
		}
		return kept
	}

	note(feature: ComputeFeature): void {
		this.reached.add(feature)
	}

	choose<O extends ComputeFeature>(options: Arr.NonEmptyReadonlyArray<O>): O {
		const chosen = this.#source.draw(swarmChoice(this.#swarm, options))
		this.reached.add(chosen)
		return chosen
	}

	from<A>(options: Arr.NonEmptyReadonlyArray<A>): A {
		return this.#source.draw(element(options))
	}

	param(field: FieldName): Operand {
		const name = `p${this.#params}`
		this.#params += 1
		this.note("param operand")
		return { kind: "param", name, field }
	}

	/**
	 * `draw`'s value, drawn as ever, so every draw after it is the one it would be and no tape moves, the case keeping
	 * none of it: the features it reached and the parameters it named are the case's as they were before it.
	 */
	unkept<A>(draw: () => A): A {
		return this.keptWhere(draw, () => false)
	}

	/**
	 * `draw`'s value, drawn as ever, so no tape moves, the case keeping the features it reached and the parameters it
	 * named exactly where `kept` holds of the value, and none of them where it does not (unkept).
	 */
	keptWhere<A>(draw: () => A, kept: (value: A) => boolean): A {
		const reached = new Set(this.reached)
		const params = this.#params
		const value = draw()
		if (!kept(value)) {
			this.reached.clear()
			for (const feature of reached) {
				this.reached.add(feature)
			}
			this.#params = params
		}
		return value
	}
}

/**
 * A field of one of `homes`, its first, the family the operation is defined over, half the time; and, where the swarm
 * keeps foreign operands, of any family a quarter of the time.
 */
const homeField = (d: Drawing, home: Arr.NonEmptyReadonlyArray<Family>): FieldName =>
	d.keep("foreign operand") && d.from([0, 1, 2, 3]) === 0
		? d.from(allFields)
		: d.from(families[d.from([0, 1]) === 0 ? home[0] : d.from(home)])

/** The field an operand reads, where it reads one directly. */
const fieldOf = (o: Operand): FieldName | undefined =>
	o.kind === "field" || o.kind === "param" || o.kind === "typed" ? o.field : undefined

/**
 * The JavaScript values of the dictionary a field's language holds, as their host types read them: numbers for the
 * number fields, bigints for the bigint fields, a decimal's for numeric, Money for money, strings for a text, a uuid, a
 * date or a closed id, a boolean for a flag, a set for a set; the dictionary itself for a range or a vector, which none
 * of it is.
 */
const languageLits = (field: FieldName): Arr.NonEmptyReadonlyArray<Lit> => {
	const host = (l: Lit): string =>
		l.value instanceof Numeric
			? "decimal"
			: l.value instanceof Money
				? "money"
				: l.value instanceof Set
					? "set"
					: typeof l.value
	const of = (kinds: ReadonlyArray<string>): Arr.NonEmptyReadonlyArray<Lit> => {
		const held = Arr.filter(lits, (l) => Arr.contains(kinds, host(l)))
		return Arr.isReadonlyArrayNonEmpty(held) ? held : lits
	}
	switch (Cell.fields[field].sql) {
		case "int2":
		case "int4":
		case "float4":
		case "float8":
			return of(["number"])
		case "int8":
			return of(["bigint"])
		case "numeric":
			return of(["bigint", "string", "decimal"])
		case "money":
			return of(["money", "bigint"])
		case "text":
		case "uuid":
		case "date":
		case "code":
			return of(["string"])
		case "bool":
			return of(["boolean"])
		case "bit":
			return of(["set"])
		case "int4range":
		case "int8range":
		case "daterange":
		case "vector":
			return lits
	}
}

/** A JavaScript value opposite a field: of the field's language half the time, and any of the dictionary otherwise. */
const litOf = (d: Drawing, field: FieldName): Lit =>
	d.from([0, 1]) === 0 ? d.from(languageLits(field)) : d.from(lits)

/**
 * A first operand: a field, a parameter of one, a typed constant of one, a computed term, or, where the swarm keeps it,
 * a literal.
 */
const firstOperand = (
	d: Drawing,
	home: Arr.NonEmptyReadonlyArray<Family>,
	depth: number
): Operand => {
	if (depth > 0 && d.keep("literal first") && d.from([0, 1, 2, 3]) === 0) {
		return { kind: "literal", lit: d.from(lits) }
	}
	switch (d.from(["field", "field", "field", "param", "typed", "computed"] as const)) {
		case "field":
			return { kind: "field", field: homeField(d, home) }
		case "param":
			return d.param(homeField(d, home))
		case "typed": {
			const field = homeField(d, home)
			d.note("typed operand")
			return { kind: "typed", field, lit: litOf(d, field) }
		}
		case "computed":
			return depth > 0 && d.keep("computed operand")
				? { kind: "term", term: applyOver(d, d.from(unaryAndBinary), depth - 1) }
				: { kind: "field", field: homeField(d, home) }
	}
}

/**
 * The partial operations, whose precondition compilation judges: one stands at a case's root or as a when's branch,
 * never inside another call, where the engine refuses the enclosing call's operand types before it judges the
 * precondition and the types, which judge each call, would name the precondition too.
 */
const partialFns = ["div", "mod", "quot", "sqrt", "power", "minScale"] as const

/** The operations of one or two operands a computed operand applies: every one but a partial operation (partialFns). */
const unaryAndBinary: Arr.NonEmptyReadonlyArray<
	Exclude<UnaryFn | BinaryFn, (typeof partialFns)[number]>
> = [
	"neg",
	"abs",
	"sign",
	"ceil",
	"floor",
	"round",
	"trunc",
	"base",
	"charLength",
	"octetLength",
	"lowerAscii",
	"replaceWhitespace",
	"collapse",
	"cardinality",
	"singleton",
	"add",
	"sub",
	"mul",
	"gcd",
	"lcm",
	"least",
	"greatest",
	"concat",
	"startsWith",
	"endsWith",
	"cosineDistance",
	"union",
	"intersection",
	"difference",
	"subset",
	"disjoint"
]

/**
 * The fields of a field's family (families), itself among them: the fields nearest it, of one family and mostly of
 * another type, where an operation over both is refused, and itself, where it is admitted.
 */
const kinOf = (field: FieldName): Arr.NonEmptyReadonlyArray<FieldName> =>
	Arr.dedupe(
		Arr.prepend(
			Arr.flatMap(Rec.values(families), (fields): ReadonlyArray<FieldName> =>
				Arr.contains<FieldName>(fields, field) ? fields : []
			),
			field
		)
	)

/**
 * An operand opposite `first`: the same field, a parameter of it, a JavaScript value, a typed literal of it, another
 * field, of its family half the time (kinOf), so both verdicts are common, a computed term over it, or the base of a
 * domain over its type, which keeps the facts the domain declares.
 */
const otherOperand = (d: Drawing, first: Operand, depth: number): Operand =>
	otherOperandOf(d, first, depth).operand

/** An operand opposite `first` (otherOperand), with the field it is drawn over. */
const otherOperandOf = (
	d: Drawing,
	first: Operand,
	depth: number
): { readonly operand: Operand; readonly field: FieldName } => {
	const field = fieldOf(first) ?? d.from(allFields)
	return { operand: drawnOpposite(d, field, depth), field }
}

/**
 * An operand a comparison reads opposite `first` (otherOperand), drawn as ever, so no tape moves; where the engine may
 * read it and `first` as one term (oneOperand), a comparison it refuses as one the term's type decides, which no type
 * states, a new parameter of the field it was drawn over instead, the case keeping none of the draw (Drawing keptWhere).
 */
const comparedOperand = (d: Drawing, first: Operand, depth: number): Operand => {
	if (first.kind === "literal") {
		return otherOperand(d, first, depth)
	}
	const { operand, field } = d.keptWhere(
		() => otherOperandOf(d, first, depth),
		(drawn) => !oneOperand(first, drawn.operand)
	)
	return oneOperand(first, operand) ? d.param(field) : operand
}

/** Whether an operand is a constant: a JavaScript value, a typed literal or a type's lexical form. */
const constant = (o: Operand): boolean =>
	o.kind === "literal" || o.kind === "typed" || o.kind === "lexical"

/**
 * Whether the engine may read `a` and `b` as one term, every row giving both one value (query/build/self-comparison.ts
 * oneTerm), whose comparison it refuses as one the term's type decides (Malformation selfComparison): the same field,
 * parameter or heading column, any two constants, whose literals may be one text once typed alike, a branch's guarded
 * subject beside any operand, and one operation, cast or endpoint over operands one pairwise, or two conditionals. It
 * holds of every pair the engine reads as one term and of a few it does not, which are drawn otherwise all the same.
 */
const oneOperand = (a: Operand, b: Operand): boolean => {
	if (b.kind === "guarded") {
		return true
	}
	switch (a.kind) {
		case "guarded":
			return true
		case "field":
			return b.kind === "field" && a.field === b.field
		case "param":
			return b.kind === "param" && a.name === b.name
		case "literal":
		case "typed":
		case "lexical":
			return constant(b)
		case "heading":
			return b.kind === "heading" && a.column === b.column
		case "term":
			return b.kind === "term" && oneTermSpec(a.term, b.term)
	}
}

/** Whether the engine may read two terms as one (oneOperand): one operation, cast or endpoint, or two conditionals. */
const oneTermSpec = (a: TermSpec, b: TermSpec): boolean => {
	switch (a.kind) {
		case "apply":
			return (
				b.kind === "apply" &&
				a.fn === b.fn &&
				a.args.length === b.args.length &&
				Arr.every(Arr.zip(a.args, b.args), ([x, y]) => oneOperand(x, y))
			)
		case "cast":
			return b.kind === "cast" && a.to === b.to && oneOperand(a.x, b.x)
		case "endpoint":
			return b.kind === "endpoint" && a.fn === b.fn && oneOperand(a.s, b.s)
		case "cond":
		case "when":
			return b.kind === a.kind
	}
}

/** An operand of one of the kinds drawn opposite a first operand, over `field`. */
const drawnOpposite = (d: Drawing, field: FieldName, depth: number): Operand => {
	switch (d.choose(depth > 0 ? otherKinds : leafKinds)) {
		case "same operand":
			return { kind: "field", field }
		case "param operand":
			return d.param(field)
		case "literal operand":
			return { kind: "literal", lit: litOf(d, field) }
		case "typed operand":
			return { kind: "typed", field, lit: litOf(d, field) }
		case "other operand":
			return { kind: "field", field: d.from(d.from([0, 1]) === 0 ? kinOf(field) : allFields) }
		case "computed operand":
			return { kind: "term", term: computedOver(d, field) }
		case "based operand": {
			d.note("base")
			const domains = domainsOver[field]
			return {
				kind: "term",
				term: {
					kind: "apply",
					fn: "base",
					args: [{ kind: "field", field: domains === undefined ? field : d.from(domains) }]
				}
			}
		}
	}
}

/**
 * The domain fields of Cell over each field's type, whose base meets the field: a domain's base opposite its base's
 * values.
 */
const domainsOver: { readonly [F in FieldName]?: Arr.NonEmptyReadonlyArray<FieldName> } = {
	int: ["divisor"],
	big: ["cents", "epoch"],
	dec: ["rate"],
	text: ["body"]
}

/**
 * A computed operand over a field: an operation of one or two operands with the field first, the second drawn opposite
 * it, as every operation is called with its own arity.
 */
const computedOver = (d: Drawing, field: FieldName): TermSpec => {
	const fn = d.from(unaryAndBinary)
	d.note(fn)
	const first: Operand = { kind: "field", field }
	return Arr.contains(unaryFns, fn)
		? { kind: "apply", fn, args: [first, ...scaleOf(d, fn)] }
		: { kind: "apply", fn, args: [first, otherOperand(d, first, 0)] }
}

/**
 * A round's or a trunc's scale, a JavaScript value: half the time one drawn, else 0, the scale of an integral value; no
 * other operation takes one.
 */
const scaleOf = (d: Drawing, fn: ApplyFn): ReadonlyArray<Operand> =>
	fn === "round" || fn === "trunc"
		? [d.from([0, 1]) === 1 ? { kind: "literal", lit: d.from(lits) } : literalAt("0")]
		: []

/**
 * The strings a translate's map is drawn from, the values its checks branch on: one length or another, every character
 * once or one repeated.
 */
const maps: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: '"a"', value: "a" },
	{ text: '"x"', value: "x" },
	{ text: '"ab"', value: "ab" },
	{ text: '"ba"', value: "ba" },
	{ text: '"aa"', value: "aa" },
	{ text: '"abc"', value: "abc" }
]

/** translate's to opposite its from: a map string of the from's length half the time, and any side otherwise. */
const mapOpposite = (d: Drawing, from: Operand): Operand => {
	const sameLength =
		from.kind === "literal" && typeof from.lit.value === "string"
			? Arr.filter(
					maps,
					(m) => typeof m.value === "string" && m.value.length === String(from.lit.value).length
				)
			: []
	return Arr.isReadonlyArrayNonEmpty(sameLength) && d.from([0, 1]) === 0
		? { kind: "literal", lit: d.from(sameLength) }
		: mapOperand(d)
}

/** One side of translate's map: a map string half the time, and any value of the dictionary otherwise. */
const mapOperand = (d: Drawing): Operand => ({
	kind: "literal",
	lit: d.from([0, 1]) === 0 ? d.from(maps) : d.from(lits)
})

/**
 * A conditional aimed at admission: a comparison of its first branch's own field with a parameter of it as its test,
 * never with itself, which the engine refuses as true of every row (oneOperand), and that field as its other branch, so
 * the conditional's own typing is what the case checks.
 */
const alignedCond = (d: Drawing, whenTrue: Operand): TermSpec => {
	const field: FieldName = fieldOf(whenTrue) ?? "int"
	const own: Operand = { kind: "field", field }
	return {
		kind: "cond",
		p: { kind: "compare", op: "eq", a: own, b: d.param(field) },
		whenTrue,
		otherwise: own
	}
}

/**
 * An operation's operands aimed at its precondition or at the type its result infers, half the time: an integer, or the
 * domain itself, divided by the base or the value of a domain that declares nonzero, or by a cast (provedDivisor); a
 * numeric divided by a typed constant of it; a double precision constant, whose value proves its facts, or a Rate
 * constant, whose value its domain judges first, raised to a power or a Rate constant's square root, of a value in Rate
 * or out of it; money minus money, an exact money; LEAST and GREATEST of an exact integer and an integer, in either
 * order.
 */
const aimedOperands: {
	readonly [F in ApplyFn]?: (d: Drawing) => Arr.NonEmptyReadonlyArray<Operand>
} = {
	div: (d) => provedDivisor(d),
	mod: (d) => provedDivisor(d),
	quot: (d) => [
		{ kind: "field", field: "dec" },
		{ kind: "typed", field: "dec", lit: d.from(languageLits("dec")) }
	],
	sub: (d) => [
		{ kind: "field", field: "money" },
		otherOperand(d, { kind: "field", field: "money" }, 0)
	],
	power: (d) => {
		const field = d.from(["dbl", "rate"] as const)
		return [
			{
				kind: "typed",
				field,
				lit: d.from(field === "rate" ? baseDecimals() : languageLits(field))
			},
			otherOperand(d, { kind: "field", field }, 0)
		]
	},
	sqrt: (d) => [{ kind: "typed", field: "rate", lit: d.from(baseDecimals()) }],
	least: (d) => exactBeside(d),
	greatest: (d) => exactBeside(d)
}

/**
 * The bigint literals a CASE stands beside an exact integer branch (noteAims): one every exact integer holds, and one
 * of 16 digits, within a bigint and wider than a smallint's exact sum.
 */
const exactLiterals: Arr.NonEmptyReadonlyArray<Lit> = [
	{ text: "1n", value: 1n },
	{ text: "1000000000000000n", value: 10n ** 15n }
]

/**
 * An integer field and the exact integer of its sum with itself, in either order: an exact value beside a plain value
 * of its family, which share no type (familyNotes).
 */
const exactBeside = (d: Drawing): readonly [Operand, Operand] => {
	const plain: Operand = { kind: "field", field: d.from(["small", "int", "big"] as const) }
	const exact: Operand = { kind: "term", term: { kind: "apply", fn: "add", args: [plain, plain] } }
	return d.from([0, 1]) === 0 ? [exact, plain] : [plain, exact]
}

/**
 * The values of the dictionary that spell a decimal, a numeric's base reads each: those a domain over it judges, in
 * the domain and out of it.
 */
const baseDecimals = (): Arr.NonEmptyReadonlyArray<Lit> => {
	const held = Arr.filter(
		lits,
		(l) =>
			typeof l.value === "bigint" ||
			l.value instanceof Numeric ||
			(typeof l.value === "string" && numericText.test(l.value))
	)
	if (!Arr.isReadonlyArrayNonEmpty(held)) {
		throw new Error("the dictionary holds no decimal")
	}
	return held
}

/**
 * Whether a field's refinements refuse a value of its base as a constant, in a world (World), as compilation judges it
 * (DomainLiteral): a domain's predicate, or a text's regex refinement.
 */
const literalRefused = (world: World, field: FieldName, value: unknown): boolean => {
	const built = outQuery(world, () => computeCore.literal(world.Cell.fields[field], value))
	if (Result.isFailure(built)) {
		return false
	}
	const compiled = compileTemplate(built.success, undefined, testCompile)
	return (
		!compiled.ok &&
		compiled.error instanceof CompileError &&
		compiled.error.reason._tag === "DomainLiteral"
	)
}

/**
 * An integer, or the domain itself, divided by the base or the value of a domain that declares nonzero, or a field
 * of a column's type divided by that column of Heads read back through a query's heading, whose facts are its type's,
 * or by a cast: the domain divided by a parameter cast into it, which has the facts the domain declares, or a numeric
 * divided by a constant cast into a numeric (castConstant).
 */
const provedDivisor = (d: Drawing): Arr.NonEmptyReadonlyArray<Operand> => {
	switch (d.from([0, 1, 2, 3])) {
		case 0:
			return [
				{ kind: "field", field: "int" },
				{
					kind: "term",
					term: { kind: "apply", fn: "base", args: [{ kind: "field", field: "divisor" }] }
				}
			]
		case 1:
			return [
				{ kind: "field", field: "divisor" },
				{ kind: "field", field: "divisor" }
			]
		case 2: {
			const column = d.from(headColumns)
			return [
				{ kind: "field", field: headFields[column] },
				{ kind: "heading", column }
			]
		}
		default:
			return d.from([0, 1]) === 0
				? [
						{ kind: "field", field: "divisor" },
						{ kind: "term", term: { kind: "cast", x: d.param("int"), to: "divisor" } }
					]
				: [{ kind: "field", field: "dec" }, castConstant(d)]
	}
}

/** The fields a constant cast into a numeric is of (castConstant): the integers, money and the numerics. */
const castSources = ["small", "big", "money", "dec", "rate"] as const

/**
 * The constants of each field of castSources a cast into a numeric divides by: values of the field and its domain that
 * numeric(10, 2) holds, zero among them, so a division by one is proved exactly where the cast keeps the constant's
 * nonzero and the constant is not zero.
 */
const castConstants: {
	readonly [F in (typeof castSources)[number]]: Arr.NonEmptyReadonlyArray<Lit>
} = {
	small: [
		{ text: "0", value: 0 },
		{ text: "1", value: 1 },
		{ text: "7", value: 7 },
		{ text: "-1", value: -1 }
	],
	big: [
		{ text: "0n", value: 0n },
		{ text: "1n", value: 1n },
		{ text: "2n", value: 2n },
		{ text: "-1n", value: -1n }
	],
	money: [{ text: "Money.of(5n)", value: Money.of(5n) }],
	dec: [
		{ text: '"2.50"', value: "2.50" },
		{ text: '"0"', value: "0" },
		{ text: 'Numeric.of("0.25")', value: Numeric.of("0.25") },
		{ text: "1n", value: 1n },
		{ text: "0n", value: 0n }
	],
	rate: [
		{ text: '"0"', value: "0" },
		{ text: 'Numeric.of("0.25")', value: Numeric.of("0.25") },
		{ text: "1n", value: 1n },
		{ text: "0n", value: 0n }
	]
}

/**
 * A typed constant cast into a numeric: into cell.dec's numeric(10, 2), whose rounding may reach zero at a scale no
 * type states, so neither side keeps the constant's nonzero, or into numeric of no typmod, which moves no value and
 * keeps every fact.
 */
const castConstant = (d: Drawing): Operand => {
	const from = d.from(castSources)
	return {
		kind: "term",
		term: {
			kind: "cast",
			x: { kind: "typed", field: from, lit: d.from(castConstants[from]) },
			to: d.from(["dec", "num"] as const)
		}
	}
}

/**
 * A numeric operand proved finite: a typed constant of a numeric field, or an integer cast into numeric of no typmod,
 * whose value is finite by its type.
 */
const finiteOperand = (d: Drawing): Operand =>
	d.from([0, 1]) === 0
		? { kind: "typed", field: "dec", lit: d.from(languageLits("dec")) }
		: {
				kind: "term",
				term: { kind: "cast", x: { kind: "field", field: d.from(families.integer) }, to: "num" }
			}

/** An application of `fn` to operands drawn for it. */
const applyOver = (d: Drawing, fn: ApplyFn, depth: number): TermSpec => {
	d.note(fn)
	const aim = aimedOperands[fn]
	if (aim !== undefined && d.from([0, 1]) === 0) {
		return { kind: "apply", fn, args: aim(d) }
	}
	const first = firstOperand(d, homes[fn], depth)
	if (Arr.contains(unaryFns, fn)) {
		return { kind: "apply", fn, args: [first, ...scaleOf(d, fn)] }
	}
	if (fn === "translate") {
		const from = mapOperand(d)
		return { kind: "apply", fn, args: [first, from, mapOpposite(d, from)] }
	}
	if (fn === "widthBucket") {
		return {
			kind: "apply",
			fn,
			args:
				d.from([0, 1]) === 0
					? [finiteOperand(d), finiteOperand(d), finiteOperand(d), d.param("int")]
					: [first, otherOperand(d, first, 0), otherOperand(d, first, 0), d.param("int")]
		}
	}
	return {
		kind: "apply",
		fn,
		args: [
			first,
			first.kind === "literal"
				? { kind: "field", field: homeField(d, homes[fn]) }
				: otherOperand(d, first, depth)
		]
	}
}

/**
 * A guard of one kind over a subject drawn from `subjects`, or a text's match; a parameter a third of the time where
 * `parameters` says, as a when's subject is. A within's subject is no constant, its field read where one is drawn, the
 * case keeping none of the draw: Num.within is a BETWEEN of its subject and two literals of its type, which the engine
 * refuses where a bound is one term with a constant subject (oneOperand). A match's pattern is a lexical form a third
 * of the time, and otherwise drawn opposite its subject (otherOperand).
 */
const guardOf = (
	d: Drawing,
	kind: Test | "within" | "matches",
	subjects: Arr.NonEmptyReadonlyArray<Family>,
	parameters: boolean
): GuardSpec => {
	const subject = (home: Arr.NonEmptyReadonlyArray<Family>): Operand =>
		parameters && d.from([0, 1, 2]) === 0 ? d.param(homeField(d, home)) : firstOperand(d, home, 0)
	switch (kind) {
		case "within": {
			const drawn = d.keptWhere(
				() => subject(subjects),
				(o) => !constant(o)
			)
			const field = fieldOf(drawn) ?? d.from(allFields)
			const x: Operand = constant(drawn) ? { kind: "field", field } : drawn
			const bound = (): Lit =>
				d.from([0, 1, 2, 3]) < 3 ? d.from(languageLits(field)) : d.from(lits)
			return { kind: "within", x, low: bound(), high: bound() }
		}
		case "matches": {
			const x = subject(["text"])
			return {
				kind: "matches",
				x,
				pattern:
					d.from([0, 1, 2]) === 0
						? { kind: "lexical", field: d.from(lexicalFields) }
						: otherOperand(d, x, 0)
			}
		}
		case "nonzero":
		case "nonnegative":
		case "positive":
		case "isFinite":
			return { kind: "test", test: kind, x: subject(subjects) }
	}
}

const guardKinds = [...tests, "within", "matches"] as const
type GuardKind = (typeof guardKinds)[number]

/**
 * The operations a when's branch applies to the guarded subject: a partial operation of it (a division by it, its
 * remainder, square root, power, least scale or cast), a concatenation, or another operation with it first; or a
 * partial operation aside from it, a branch that never reads its subject, whose precondition its guard proves nothing
 * of.
 */
const branches = [
	"div",
	"mod",
	"sqrt",
	"power",
	"minScale",
	"cast",
	"parse",
	"concat",
	"other",
	"aside"
] as const
type Branch = (typeof branches)[number]

/**
 * The guard a branch's partial operation needs: nonzero for a divisor, nonnegative for a radicand, positive or a range
 * for a power's base, finite or a range for a least scale or a narrowing, and a match for a text.
 */
const neededGuards: { readonly [B in Branch]: Arr.NonEmptyReadonlyArray<GuardKind> } = {
	div: ["nonzero"],
	mod: ["nonzero"],
	sqrt: ["nonnegative"],
	power: ["positive", "within"],
	minScale: ["isFinite", "within"],
	cast: ["isFinite", "within"],
	parse: ["matches"],
	concat: ["matches"],
	other: guardKinds,
	aside: guardKinds
}

/** The families a branch's subject is drawn from: those its operation is defined over. */
const branchHomes: { readonly [B in Branch]: Arr.NonEmptyReadonlyArray<Family> } = {
	div: homes.div,
	mod: homes.mod,
	sqrt: homes.sqrt,
	power: homes.power,
	minScale: homes.minScale,
	cast: numericHomes,
	parse: ["text"],
	concat: ["text"],
	other: numericHomes,
	aside: numericHomes
}

/**
 * A when's branch over the guarded subject: the branch's operation, whose other operand is drawn opposite the subject,
 * a divisor's dividend its own field three times in four, so the operation meets the subject, and a cast's target
 * related to it half the time.
 */
const guardedBody = (d: Drawing, guard: GuardSpec, branch: Branch): TermSpec => {
	const subject = guard.x
	const guarded: Operand = { kind: "guarded" }
	const own = fieldOf(subject)
	const field = own ?? d.from(allFields)
	const opposite = (fn: ApplyFn): FieldName =>
		own !== undefined && d.from([0, 1, 2, 3]) < 3 ? own : homeField(d, homes[fn])
	switch (branch) {
		case "div":
		case "mod":
			d.note(branch)
			return {
				kind: "apply",
				fn: branch,
				args: [{ kind: "field", field: opposite(branch) }, guarded]
			}
		case "sqrt":
			d.note("sqrt")
			return { kind: "apply", fn: "sqrt", args: [guarded] }
		case "power":
			d.note("power")
			return { kind: "apply", fn: "power", args: [guarded, otherOperand(d, subject, 0)] }
		case "minScale":
			d.note("minScale")
			return { kind: "apply", fn: "minScale", args: [guarded] }
		case "cast":
			d.note("cast")
			return { kind: "cast", x: guarded, to: castTarget(d, field) }
		case "parse":
			d.note("cast")
			return { kind: "cast", x: guarded, to: parseTarget(d, guard) }
		case "concat":
			d.note("concat")
			return { kind: "apply", fn: "concat", args: [guarded, otherOperand(d, subject, 0)] }
		case "other": {
			const fn = d.from(binaryFns)
			d.note(fn)
			return { kind: "apply", fn, args: [guarded, otherOperand(d, { kind: "field", field }, 0)] }
		}
		case "aside":
			return applyOver(d, d.from(asideFns), 0)
	}
}

/** Whether a when's branch reads its guarded subject: an operand of it, at any depth but a nested when's own branch. */
const readsSubject = (t: TermSpec): boolean => {
	const reads = (o: Operand): boolean =>
		o.kind === "guarded" || (o.kind === "term" && readsSubject(o.term))
	const guardReads = (g: GuardSpec): boolean =>
		reads(g.x) || (g.kind === "matches" && reads(g.pattern))
	switch (t.kind) {
		case "apply":
			return Arr.some(t.args, reads)
		case "cast":
			return reads(t.x)
		case "endpoint":
			return reads(t.s)
		case "cond":
			return predReads(t.p, reads, guardReads) || reads(t.whenTrue) || reads(t.otherwise)
		case "when":
			return guardReads(t.guard) || reads(t.otherwise)
	}
}

/** Whether a predicate reads an operand `reads` holds, a guard's through `guardReads`. */
const predReads = (
	p: PredSpec,
	reads: (o: Operand) => boolean,
	guardReads: (g: GuardSpec) => boolean
): boolean => {
	switch (p.kind) {
		case "compare":
			return reads(p.a) || reads(p.b)
		case "between":
			return reads(p.a) || reads(p.low) || reads(p.high)
		case "in":
			return reads(p.a)
		case "guard":
			return guardReads(p.guard)
	}
}

/** The partial operations a branch aside from its subject applies. */
const asideFns = ["div", "mod", "quot", "sqrt", "power"] as const

/**
 * An operand of the type a branch over `subject` returns, which its otherwise branch is, half the time, or is drawn
 * opposite: a cast's target, an integer for a least scale, and otherwise the branch's first operand, the subject where
 * it stands first, beside which a quotient's exact integer shares no type (familyNotes).
 */
const branchOperand = (body: TermSpec, subject: Operand): Operand => {
	switch (body.kind) {
		case "cast":
			return { kind: "field", field: body.to }
		case "apply": {
			if (body.fn === "minScale") {
				return { kind: "field", field: "int" }
			}
			const [first] = body.args
			return first.kind === "guarded" ? subject : first
		}
		case "endpoint":
		case "cond":
		case "when":
			return { kind: "field", field: "int" }
	}
}

/** A parse's guard: a match, half the time against the lexical form of a type a text parses into. */
const lexicalGuard = (d: Drawing, guard: GuardSpec, branch: Branch): GuardSpec =>
	branch === "parse" && guard.kind === "matches" && d.from([0, 1]) === 0
		? { kind: "matches", x: guard.x, pattern: { kind: "lexical", field: d.from(lexicalFields) } }
		: guard

/** A parse's target: the type whose lexical form its guard matched, or a type a text parses into or does not. */
const parseTarget = (d: Drawing, guard: GuardSpec): FieldName =>
	guard.kind === "matches" && guard.pattern.kind === "lexical"
		? guard.pattern.field
		: d.from(parseTargets)

/** The fields of the types a text parses into, and a type with no lexical form. */
/**
 * The fields of a type with a lexical form, whose lexicalForm a match's pattern reads: a lexical form of any other type
 * is refused where it is written (a lexical form case), never inside a guard, whose refusal no scalar call's result
 * carries on.
 */
const lexicalFields: Arr.NonEmptyReadonlyArray<FieldName> = [
	"small",
	"int",
	"big",
	"dec",
	"dbl",
	"flag",
	"day"
]

const parseTargets: Arr.NonEmptyReadonlyArray<FieldName> = [
	"small",
	"int",
	"big",
	"dec",
	"dbl",
	"flag",
	"day",
	"id"
]

/** A list of one value, or of it twice, so a list is refused for one reason at most. */
const inValues = (lit: Lit, count: number): Arr.NonEmptyReadonlyArray<Lit> =>
	count === 1 ? [lit] : [lit, lit]

const predKinds = [...compares, "between", "in", ...guardKinds] as const
type PredKind = (typeof predKinds)[number]

/** A predicate of one kind: a comparison, a range, a list, or a guard used as one. */
const predOf = (d: Drawing, kind: PredKind): PredSpec => {
	switch (kind) {
		case "between": {
			const a = firstOperand(d, homes.least, 1)
			return { kind: "between", a, low: comparedOperand(d, a, 0), high: comparedOperand(d, a, 0) }
		}
		case "in": {
			const a = firstOperand(d, homes.least, 1)
			return {
				kind: "in",
				a,
				values: inValues(litOf(d, fieldOf(a) ?? d.from(allFields)), d.from([1, 2]))
			}
		}
		case "nonzero":
		case "nonnegative":
		case "positive":
		case "isFinite":
		case "within":
		case "matches":
			return { kind: "guard", guard: guardOf(d, kind, numericHomes, false) }
		case "eq":
		case "ne":
		case "lt":
		case "le":
		case "gt":
		case "ge": {
			const a = firstOperand(d, homes.least, 1)
			return { kind: "compare", op: kind, a, b: comparedOperand(d, a, 1) }
		}
	}
}

/**
 * The fields a cast over a field's values converts into where PostgreSQL may have the cast: the numeric family's
 * among themselves, money, the domains over them and numeric of no typmod; a text's into the types with a lexical form
 * and its domain; and any other into the field itself.
 */
const castTargets = (field: FieldName): Arr.NonEmptyReadonlyArray<FieldName> =>
	Arr.contains(families.text, field)
		? ["small", "int", "big", "dec", "dbl", "flag", "day", "body", "money", "id"]
		: Arr.contains(
					[...families.integer, ...families.numeric, ...families.float, ...families.money],
					field
			  )
			? [...families.integer, ...families.numeric, ...families.float, ...families.money, "num"]
			: [field]

/** A cast's target: a field related to the operand's half the time, and any field otherwise. */
const castTarget = (d: Drawing, field: FieldName): FieldName =>
	d.from([0, 1]) === 0 ? d.from(castTargets(field)) : d.from(allFields)

/**
 * The endpoint field of a range field an operand reads: Cents for centsRange, an integer for intRange, a date for dayRange,
 * Divisor, which declares nonzero, for divisorRange.
 */
const endpointOf = (s: Operand): Option.Option<FieldName> => {
	const field = fieldOf(s)
	return field === "centsRange"
		? Option.some("cents")
		: field === "intRange"
			? Option.some("int")
			: field === "dayRange"
				? Option.some("day")
				: field === "divisorRange"
					? Option.some("divisor")
					: Option.none()
}

/**
 * A cast under its aim: a narrowing into an integer, a value into a domain over its base, a text parsed into a type
 * with a lexical form, or an operand of the families casts read into a target related to it.
 */
const castOf = (d: Drawing, aim: CastAim): TermSpec => {
	switch (aim) {
		case "narrowing":
			return {
				kind: "cast",
				x: firstOperand(d, ["integer", "integer", "numeric", "float"], 1),
				to: d.from(["small", "int", "big"] as const)
			}
		case "domain": {
			const base = d.from(["int", "big", "dec", "text"] as const)
			const domains = domainsOver[base]
			return {
				kind: "cast",
				x: d.from([0, 1, 2]) === 0 ? d.param(base) : { kind: "field", field: base },
				to: domains === undefined ? base : d.from(domains)
			}
		}
		case "parse":
			return {
				kind: "cast",
				x: firstOperand(d, ["text"], 1),
				to: d.from(["small", "int", "big", "dec", "dbl", "flag", "day"] as const)
			}
		case "related": {
			const x = firstOperand(d, castHomes, 1)
			return { kind: "cast", x, to: castTarget(d, fieldOf(x) ?? d.from(allFields)) }
		}
	}
}

/** The families a cast's operand is drawn from: the numeric family's, money's and a text's, which parses. */
const castHomes: Arr.NonEmptyReadonlyArray<Family> = [...numericHomes, "text"]

const termKinds = [
	...unaryFns,
	...binaryFns,
	...ternaryFns,
	"cast",
	"lower",
	"upper",
	"width",
	"cond",
	"when"
] as const
type TermKind = (typeof termKinds)[number]

/** What a cast aims at: a narrowing into an integer, a domain over its base, a parse, or a target related to it. */
const castAims = ["narrowing", "domain", "parse", "related"] as const
type CastAim = (typeof castAims)[number]

/** A term's root: a cast under its aim, a when of one branch, or any other term construct. */
type TermRoot =
	| { readonly kind: "cast"; readonly aim: CastAim }
	| { readonly kind: "when"; readonly branch: Branch }
	| { readonly kind: "term"; readonly root: Exclude<TermKind, "cast" | "when"> }

/** A term's root of a construct the swarm chose: a cast's aim and a when's branch drawn. */
const termRootOf = (d: Drawing, kind: TermKind): TermRoot =>
	kind === "cast"
		? { kind: "cast", aim: d.from(castAims) }
		: kind === "when"
			? { kind: "when", branch: d.from(branches) }
			: { kind: "term", root: kind }

/** The construct a term's root is, which its case reaches. */
const termFeature = (root: TermRoot): TermKind => (root.kind === "term" ? root.root : root.kind)

/**
 * A term of one kind: an operation, a cast under its aim, a range's endpoint, a conditional or a guarded branch of one
 * kind, whose guard is the one the branch needs half the time.
 */
const termOf = (d: Drawing, root: TermRoot): TermSpec => {
	switch (root.kind) {
		case "cast":
			return castOf(d, root.aim)
		case "when": {
			const guard = lexicalGuard(
				d,
				guardOf(
					d,
					d.choose(d.from([0, 1]) === 0 ? neededGuards[root.branch] : guardKinds),
					branchHomes[root.branch],
					true
				),
				root.branch
			)
			const body = guardedBody(d, guard, root.branch)
			const own = branchOperand(body, guard.x)
			return {
				kind: "when",
				guard,
				body,
				otherwise: d.from([0, 1]) === 0 ? own : otherOperand(d, own, 0)
			}
		}
		case "term": {
			const kind = root.root
			if (kind === "lower" || kind === "upper" || kind === "width") {
				return { kind: "endpoint", fn: kind, s: firstOperand(d, ["range"], 0) }
			}
			if (kind === "cond") {
				const whenTrue = firstOperand(d, homes.least, 1)
				switch (d.from([0, 1, 2])) {
					case 0:
						return alignedCond(d, whenTrue)
					case 1: {
						const [first, other] = exactBeside(d)
						return {
							kind: "cond",
							p: predOf(d, d.choose(predKinds)),
							whenTrue: first,
							otherwise: other
						}
					}
					default:
						return {
							kind: "cond",
							p: predOf(d, d.choose(predKinds)),
							whenTrue,
							otherwise: otherOperand(d, whenTrue, 1)
						}
				}
			}
			return applyOver(d, kind, 1)
		}
	}
}

/** The names a member case reads: the holder's own, and names a reader may reach for that it lacks (computeMembers). */
const memberNames: { readonly [H in Holder]: Arr.NonEmptyReadonlyArray<string> } = {
	catalogue: [
		"Num.scale",
		"Num.trimScale",
		"Num.displayScale",
		"Text.isPattern",
		"Xml.matchesPattern"
	],
	Numeric: ["text", "parts", "isFinite", "equals", "scale", "identityText", "displayScale"],
	parts: ["kind", "coefficient", "minScale", "exponent"]
}

/**
 * The catalogue's namespaces, by the names a program reads them by: every namespace the public compute module exports,
 * read off the module, so a namespace it adds is the catalogue's at once, where a list here lacked Time and Net once
 * they were added; and Bit, the field barrel's.
 */
const catalogue: Readonly<Record<string, object>> = {
	...Rec.filter(computeApi, (exported) => typeof exported === "object"),
	Bit
}

/** The catalogue's own members, each as a program spells it: its namespace and its name there. */
const computeMembers: Arr.NonEmptyReadonlyArray<string> = [
	spelling.literal,
	...Rec.values(spelling)
]

const memberFeatures = ["catalogue member", "Numeric member", "parts member"] as const
type MemberFeature = (typeof memberFeatures)[number]

const holderOf: { readonly [M in MemberFeature]: Holder } = {
	"catalogue member": "catalogue",
	"Numeric member": "Numeric",
	"parts member": "parts"
}

/**
 * A construct a case is rooted at: an operation, a cast, an endpoint, a conditional or a guarded branch; a guard,
 * comparison, range or list; an aggregate; a host value; or a member read.
 */
type Root =
	| { readonly kind: "term"; readonly root: TermRoot }
	| { readonly kind: "predicate"; readonly root: PredKind }
	| { readonly kind: "aggregate"; readonly root: AggregateFn }
	| { readonly kind: "value"; readonly root: ValueCtor }
	| { readonly kind: "member"; readonly root: MemberFeature }
	| { readonly kind: "bytes"; readonly root: "byte guard" }
	| { readonly kind: "digest"; readonly root: "digest" }
	| { readonly kind: "closed"; readonly root: "closed read" }
	| { readonly kind: "lexical"; readonly root: "lexical form" }

/** A case rooted at one construct. */
const caseAt = (d: Drawing, root: Root): CaseSpec => {
	d.note(root.kind === "term" ? termFeature(root.root) : root.root)
	switch (root.kind) {
		case "term":
			return { kind: "term", term: termOf(d, root.root) }
		case "predicate":
			return { kind: "predicate", pred: predOf(d, root.root) }
		case "aggregate":
			return { kind: "aggregate", fn: root.root, of: firstOperand(d, aggregateHomes, 1) }
		case "value":
			return { kind: "value", ctor: root.root, lit: d.from(lits) }
		case "bytes":
			return bytesOf(d)
		case "digest":
			return digestOf(d)
		case "closed":
			return closedOf(d)
		case "lexical":
			return { kind: "lexical", field: d.from(allFields) }
		case "member": {
			const holder = holderOf[root.root]
			return {
				kind: "member",
				holder,
				name:
					holder === "catalogue" && d.from([0, 1]) === 0
						? d.from(computeMembers)
						: d.from(memberNames[holder])
			}
		}
	}
}

/**
 * A cast of a text field into a str.bytes target of n bytes, a generated field's term, which a check compiles: under the
 * byte guard three times in five, its high bound drawn about n, unguarded, or no cast at all, the text itself, which
 * the target's domain judges. The bounds and targets are a dictionary of the byte counts the narrowing branches on:
 * none, one, and a short and a longer text's.
 */
const bytesOf = (d: Drawing): CaseSpec => {
	const way = d.from([0, 1, 2, 3, 4])
	return {
		kind: "bytes",
		text: d.from(families.text),
		target: d.from([0, 1, 4, 8]),
		guard:
			way < 3
				? { kind: "within", low: d.from([0, 1]), high: d.from([0, 1, 2, 4, 5, 8, 9, 12]) }
				: way === 3
					? { kind: "none" }
					: { kind: "uncast" }
	}
}

/** The target a byte guard case casts into, as the program and the engine spell it. */
const bytesTargetText = (n: number): string => `str.bytes(${n})`

/** A byte guard case's schema: Texts, whose generated field is the case's cast, under its guard or not. */
const bytesSchemaText = (spec: Extract<CaseSpec, { readonly kind: "bytes" }>): string => {
	const target = bytesTargetText(spec.target)
	const cast = `Type.cast(r.text, ${target})`
	const term =
		spec.guard.kind === "within"
			? `Logic.when(Num.within(Text.octetLength(r.text), ${spec.guard.low}, ${spec.guard.high}), () => ${cast}, "")`
			: spec.guard.kind === "uncast"
				? "r.text"
				: cast
	return `schema("Bytes", [relation.generated("Texts", { id: Id, text: Cell.fields.${spec.text} }, ["id"], (r) => ({ stored: generated(${target}, ${term}) }))], [])`
}

/** The engine's reading of a byte guard case: the same schema, built by the public constructors and the scalar core. */
const bytesSchema = (spec: Extract<CaseSpec, { readonly kind: "bytes" }>): FixtureSchema => {
	const target = str.bytes(spec.target)
	const guard = spec.guard
	return schema(
		"Bytes",
		[
			relation.generated("Texts", { id: Id, text: Cell.fields[spec.text] }, ["id"], (r) => ({
				stored: generatedField(
					target,
					guard.kind === "within"
						? computeCore.when(
								computeCore.within(computeCore.octetLength(r.text), guard.low, guard.high),
								() => computeCore.cast(r.text, target),
								""
							)
						: guard.kind === "uncast"
							? r.text
							: computeCore.cast(r.text, target),
					[]
				)
			}))
		],
		[]
	)
}

/** A digest a generated sha256 field stores, Crypto.sha256 of the row's bytes three times in four and otherwise of one of its text fields. */
const digestOf = (d: Drawing): CaseSpec => ({
	kind: "digest",
	operand: d.from([0, 1, 2, 3]) < 3 ? "content" : d.from(families.text)
})

/**
 * A digest case's schema: Media, whose bytes `content` and Cell's text fields are written, and whose generated sha256
 * field is the case's digest.
 */
const digestSchemaText = (spec: Extract<CaseSpec, { readonly kind: "digest" }>): string =>
	`schema("Digests", [relation.generated("Media", { id: Id, content: bytea, text: Cell.fields.text, word: Cell.fields.word, body: Cell.fields.body }, ["id"], (r) => ({ stored: generated(sha256, Crypto.sha256(r.${spec.operand})) }))], [])`

/** The engine's reading of a digest case: the same schema, built by the public constructors and the scalar core. */
const digestSchema = (spec: Extract<CaseSpec, { readonly kind: "digest" }>): FixtureSchema =>
	schema(
		"Digests",
		[
			relation.generated(
				"Media",
				{
					id: Id,
					content: bytea,
					text: Cell.fields.text,
					word: Cell.fields.word,
					body: Cell.fields.body
				},
				["id"],
				(r) => ({ stored: generatedField(sha256, computeCore.sha256(r[spec.operand]), []) })
			)
		],
		[]
	)

/**
 * A cast of a value over Tuning's payload at the row's tone into an integer or the numeric, a generated field's term,
 * where a closed read stands, under Num.within half the time. The value reads Tuning once at least, the other
 * operand of a sum, difference, product or quotient its own field three times in four, read off the row or Tuning; the
 * bounds are a dictionary of ranges an integer's and a product's values meet or pass.
 */
const closedOf = (d: Drawing): CaseSpec => {
	const field = d.from(tunedFields)
	const read: TunedOperand = { read: "closed", field }
	const other = (): TunedOperand => ({
		read: d.from(["field", "closed"] as const),
		field: d.from([0, 1, 2, 3]) < 3 ? field : d.from(tunedFields)
	})
	const value = ((): TunedValue => {
		switch (d.from(["operand", "unary", "binary", "binary", "binary"] as const)) {
			case "operand":
				return { kind: "operand", x: read }
			case "unary":
				return { kind: "unary", fn: d.from(["neg", "abs"] as const), x: read }
			case "binary": {
				const b = other()
				const [x, y] = d.from([0, 1]) === 0 ? [read, b] : [b, read]
				return { kind: "binary", fn: d.from(["add", "sub", "mul", "div"] as const), a: x, b: y }
			}
		}
	})()
	const [low, high] = d.from(
		plainInteger(value) ? integerRanges : [...integerRanges, [-(10n ** 15n), 10n ** 15n] as const]
	)
	return {
		kind: "closed",
		value,
		to: d.from(tunedTargets),
		guard: d.from([0, 1]) === 0 ? { kind: "within", low, high } : { kind: "none" }
	}
}

/** The ranges a closed read's guard bounds its value by that a smallint's values meet or pass. */
const integerRanges: Arr.NonEmptyReadonlyArray<readonly [bigint, bigint]> = [
	[-1000n, 1000n],
	[0n, 9n],
	[-32768n, 32767n]
]

/**
 * Whether a closed read's value is a smallint's or an integer's own, which a JavaScript number bounds; every other
 * value, a bigint, an exact integer or a numeric, a bigint bounds.
 */
const plainInteger = (v: TunedValue): boolean =>
	v.kind === "operand" && (v.x.field === "small" || v.x.field === "int" || v.x.field === "divisor")

/** A bound of a closed read's guard, as the program spells it and as the engine reads it, of its value's host type. */
const tunedBound = (v: TunedValue, n: bigint): Lit =>
	plainInteger(v) ? { text: `${n}`, value: Number(n) } : { text: `${n}n`, value: n }

/**
 * The programs that a closed read standing without bounds refused, a product within a range cast into an integer and
 * a sum cast into a bigint, and one the types refused while the row's Divisor declares the nonzero its quotient needs, a
 * quotient by it within a range cast into a smallint: every run holds them.
 */
const closedKept: ReadonlyArray<Extract<CaseSpec, { readonly kind: "closed" }>> = [
	{
		kind: "closed",
		value: {
			kind: "binary",
			fn: "mul",
			a: { read: "field", field: "int" },
			b: { read: "closed", field: "int" }
		},
		to: "int",
		guard: { kind: "within", low: -1000n, high: 1000n }
	},
	{
		kind: "closed",
		value: {
			kind: "binary",
			fn: "add",
			a: { read: "field", field: "int" },
			b: { read: "closed", field: "int" }
		},
		to: "big",
		guard: { kind: "none" }
	},
	{
		kind: "closed",
		value: {
			kind: "binary",
			fn: "div",
			a: { read: "closed", field: "divisor" },
			b: { read: "field", field: "divisor" }
		},
		to: "small",
		guard: { kind: "within", low: -1000n, high: 1000n }
	}
]

/**
 * The fields of the relation a closed read's case generates over: an id, the tone Tuning is keyed by, and each tuned
 * field.
 */
const tunedRelationText = `{ id: Id, tone: Cell.fields.tone${Arr.join(
	Arr.map(tunedFields, (f) => `, ${f}: Cell.fields.${f}`),
	""
)} }`

/** An operand of a closed read's case as the program spells it, over the row `cell`. */
const tunedOperandText = (o: TunedOperand): string =>
	o.read === "closed" ? `Tuning.at(${jsonText(o.field)}, cell.tone)` : `cell.${o.field}`

/** A closed read's case's value as the program spells it. */
const tunedValueText = (v: TunedValue): string => {
	switch (v.kind) {
		case "operand":
			return tunedOperandText(v.x)
		case "unary":
			return `${spelling[v.fn]}(${tunedOperandText(v.x)})`
		case "binary":
			return `${spelling[v.fn]}(${tunedOperandText(v.a)}, ${tunedOperandText(v.b)})`
	}
}

/** A closed read's case's schema: Rows, whose generated field casts its value, under its guard or not. */
const closedSchemaText = (spec: Extract<CaseSpec, { readonly kind: "closed" }>): string => {
	const cast = (x: string): string => castText(x, spec.to)
	const value = tunedValueText(spec.value)
	const term =
		spec.guard.kind === "within"
			? `Logic.when(Num.within(${value}, ${tunedBound(spec.value, spec.guard.low).text}, ${tunedBound(spec.value, spec.guard.high).text}), (g) => ${cast("g")}, cell.${spec.to})`
			: cast(value)
	return `schema("Tuned", [Tone, Tuning, relation.generated("Rows", ${tunedRelationText}, ["id"], (cell) => ({ out: generated(Cell.fields.${spec.to}, ${term}) }))], [])`
}

/**
 * The engine's reading of a closed read's case: the same schema, built by the public constructors and the scalar core.
 */
const closedSchema = (spec: Extract<CaseSpec, { readonly kind: "closed" }>): FixtureSchema => {
	const guard = spec.guard
	const target = Cell.fields[spec.to]
	return schema(
		"Tuned",
		[
			Tone,
			Tuning,
			relation.generated(
				"Rows",
				{
					id: Id,
					tone: Cell.fields.tone,
					small: Cell.fields.small,
					int: Cell.fields.int,
					big: Cell.fields.big,
					dec: Cell.fields.dec,
					cents: Cell.fields.cents,
					divisor: Cell.fields.divisor
				},
				["id"],
				(cell) => {
					const operand = (o: TunedOperand): unknown =>
						o.read === "closed" ? Tuning.at(o.field, cell.tone) : cell[o.field]
					const v = spec.value
					const value =
						v.kind === "operand"
							? operand(v.x)
							: v.kind === "unary"
								? applied(v.fn, [operand(v.x)])
								: applied(v.fn, [operand(v.a), operand(v.b)])
					return {
						out: generatedField(
							target,
							guard.kind === "within"
								? computeCore.when(
										computeCore.within(
											value,
											tunedBound(v, guard.low).value,
											tunedBound(v, guard.high).value
										),
										(g: unknown) => castInto(g, target, spec.to),
										cell[spec.to]
									)
								: castInto(value, target, spec.to),
							[]
						)
					}
				}
			)
		],
		[]
	)
}

/** One case: its kind under the swarm, then its parts. */
const caseOver = (d: Drawing): CaseSpec => {
	switch (
		d.from([
			"term",
			"term",
			"term",
			"term",
			"predicate",
			"aggregate",
			"value",
			"member",
			"bytes",
			"digest",
			"closed",
			"lexical"
		] as const)
	) {
		case "term":
			return caseAt(d, { kind: "term", root: termRootOf(d, d.choose(termKinds)) })
		case "predicate":
			return caseAt(d, { kind: "predicate", root: d.choose(predKinds) })
		case "aggregate":
			return caseAt(d, { kind: "aggregate", root: d.choose(aggregates) })
		case "value":
			return caseAt(d, { kind: "value", root: d.choose(values) })
		case "member":
			return caseAt(d, { kind: "member", root: d.choose(memberFeatures) })
		case "bytes":
			return caseAt(d, { kind: "bytes", root: "byte guard" })
		case "digest":
			return caseAt(d, { kind: "digest", root: "digest" })
		case "closed":
			return caseAt(d, { kind: "closed", root: "closed read" })
		case "lexical":
			return caseAt(d, { kind: "lexical", root: "lexical form" })
	}
}

/** The source of a case's parts: whether it reads a lexical form or the head, and the fields it reads. */
class Rendering {
	lexical = false
	usesHead = false
	readonly fields = new Set<FieldName>()

	/** A conditional's other arm beside a branch of the domain field `field`: a literal there is the field's mint's. */
	arm(o: Operand, field: FieldName | undefined): string {
		return o.kind === "literal" ? valueText(o.lit.text, field) : this.operand(o)
	}

	operand(o: Operand): string {
		switch (o.kind) {
			case "field":
				this.fields.add(o.field)
				return `cell.${o.field}`
			case "param":
				return `param(${jsonText(o.name)}, Cell.fields.${o.field})`
			case "literal":
				return o.lit.text
			case "typed":
				return `Type.literal(Cell.fields.${o.field}, ${valueText(o.lit.text, o.field)})`
			case "guarded":
				return "g"
			case "lexical":
				this.lexical = true
				return `lexicalForm(Cell.fields.${o.field})`
			case "term":
				return this.term(o.term)
			case "heading":
				this.usesHead = true
				return `head.${o.column}`
		}
	}

	term(t: TermSpec): string {
		switch (t.kind) {
			case "apply":
				return `${spelling[t.fn]}(${Arr.join(
					Arr.map(t.args, (a) => this.operand(a)),
					", "
				)})`
			case "cast":
				return castText(this.operand(t.x), t.to)
			case "endpoint":
				return `${spelling[t.fn]}(${this.operand(t.s)})`
			case "cond":
				return `Logic.cond(${this.pred(t.p)}, ${this.operand(t.whenTrue)}, ${this.arm(t.otherwise, domainOfOperand(t.whenTrue))})`
			case "when":
				return `Logic.when(${this.guard(t.guard)}, (${readsSubject(t.body) ? "g" : "_g"}) => ${this.term(t.body)}, ${this.arm(t.otherwise, domainOfTerm(t.body))})`
		}
	}

	guard(g: GuardSpec): string {
		switch (g.kind) {
			case "test":
				return `${spelling[g.test]}(${this.operand(g.x)})`
			case "within":
				return `Num.within(${this.operand(g.x)}, ${g.low.text}, ${g.high.text})`
			case "matches":
				return `Text.matches(${this.operand(g.x)}, ${g.pattern.kind === "literal" ? `Text.pattern(${this.operand(g.pattern)})` : this.operand(g.pattern)})`
		}
	}

	pred(p: PredSpec): string {
		switch (p.kind) {
			case "compare":
				return `${spelling[p.op]}(${this.operand(p.a)}, ${this.operand(p.b)})`
			case "between":
				return `Logic.between(${this.operand(p.a)}, ${this.operand(p.low)}, ${this.operand(p.high)})`
			case "in":
				return `Logic.in(${this.operand(p.a)}, [${Arr.join(
					Arr.map(p.values, (l) => l.text),
					", "
				)}])`
			case "guard":
				return this.guard(p.guard)
		}
	}

	aggregate(fn: AggregateFn, of: Operand): string {
		return ruleCall(fn, this.operand(of))
	}
}

/** A catalogue member called on its operands, through the core a JavaScript caller reaches. */
const applied = (fn: ApplyFn, args: ReadonlyArray<unknown>): unknown => {
	const [a, b, c, e] = args
	switch (fn) {
		case "least":
			return b === undefined ? computeCore.least(a) : computeCore.least(a, b)
		case "greatest":
			return b === undefined ? computeCore.greatest(a) : computeCore.greatest(a, b)
		case "round":
			return computeCore.round(a, b)
		case "trunc":
			return computeCore.trunc(a, b)
		case "translate":
			return computeCore.translate(a, b, c)
		case "widthBucket":
			return computeCore.widthBucket(a, b, c, e)
		case "neg":
		case "abs":
		case "sign":
		case "sqrt":
		case "ceil":
		case "floor":
		case "minScale":
		case "base":
		case "charLength":
		case "octetLength":
		case "lowerAscii":
		case "replaceWhitespace":
		case "collapse":
		case "cardinality":
		case "singleton":
			return computeCore[fn](a)
		case "add":
		case "sub":
		case "mul":
		case "div":
		case "mod":
		case "quot":
		case "gcd":
		case "lcm":
		case "power":
		case "concat":
		case "startsWith":
		case "endsWith":
		case "cosineDistance":
		case "union":
		case "intersection":
		case "difference":
		case "subset":
		case "disjoint":
			return computeCore[fn](a, b)
	}
}

/**
 * The engine's reading of a case inside its rule: the same construct, built by the cores over `cell` and `r` in a world
 * (World).
 */
class Building {
	readonly #r: RuleValue
	readonly #world: World
	readonly #cell: Readonly<Record<string, unknown>>
	readonly #head: Readonly<Record<string, unknown>>
	readonly #guarded: unknown

	constructor(
		r: RuleValue,
		world: World,
		cell: Readonly<Record<string, unknown>>,
		head: Readonly<Record<string, unknown>>,
		guarded: unknown
	) {
		this.#r = r
		this.#world = world
		this.#cell = cell
		this.#head = head
		this.#guarded = guarded
	}

	operand(o: Operand): unknown {
		switch (o.kind) {
			case "field":
				return this.#cell[o.field]
			case "param":
				return paramValue(o.name, this.#world.Cell.fields[o.field])
			case "literal":
				return o.lit.value
			case "typed":
				return computeCore.literal(this.#world.Cell.fields[o.field], o.lit.value)
			case "guarded":
				return this.#guarded
			case "lexical":
				return hostLexical.lexicalForm(this.#world.Cell.fields[o.field])
			case "term":
				return this.term(o.term)
			case "heading":
				return this.#head[o.column]
		}
	}

	term(t: TermSpec): unknown {
		switch (t.kind) {
			case "apply":
				return applied(
					t.fn,
					Arr.map(t.args, (a) => this.operand(a))
				)
			case "cast":
				return castInto(this.operand(t.x), this.#world.Cell.fields[t.to], t.to)
			case "endpoint":
				return computeCore[t.fn](this.operand(t.s))
			case "cond":
				return computeCore.cond(this.pred(t.p), this.operand(t.whenTrue), this.operand(t.otherwise))
			case "when":
				return computeCore.when(
					this.guard(t.guard),
					(g: unknown) =>
						new Building(this.#r, this.#world, this.#cell, this.#head, g).term(t.body),
					this.operand(t.otherwise)
				)
		}
	}

	guard(g: GuardSpec): unknown {
		switch (g.kind) {
			case "test":
				return computeCore[g.test](this.operand(g.x))
			case "within":
				return computeCore.within(this.operand(g.x), g.low.value, g.high.value)
			case "matches":
				return computeCore.matches(
					this.operand(g.x),
					g.pattern.kind === "literal"
						? computeCore.pattern(this.operand(g.pattern))
						: this.operand(g.pattern)
				)
		}
	}

	pred(p: PredSpec): unknown {
		switch (p.kind) {
			case "compare":
				return computeCore[p.op](this.operand(p.a), this.operand(p.b))
			case "between":
				return computeCore.between(this.operand(p.a), this.operand(p.low), this.operand(p.high))
			case "in":
				return computeCore.in(
					this.operand(p.a),
					Arr.map(p.values, (l) => l.value)
				)
			case "guard":
				return this.guard(p.guard)
		}
	}

	aggregate(fn: AggregateFn, of: Operand): unknown {
		return this.#r[fn](this.operand(of))
	}
}

/**
 * The relation, schema and heading query a case is built over: the population's, as its programs write them, or the
 * same as the types read their domains (compute-schema.ts AsTyped), each domain its declared facts alone.
 */
interface World {
	readonly Cell: typeof Cell
	readonly Cells: typeof Cells
	readonly Heads: typeof Heads
}

/** The world the programs write. */
const written: World = Object.freeze({ Cell, Cells, Heads })

/** What a refused case's directive claims: a Refusal the types name, or a structural refusal in the engine's words. */
type Claim =
	| { readonly kind: "refusal"; readonly refusal: ComputeRefusal }
	| { readonly kind: "prose"; readonly why: string }

/** The Refusal the types name for a partial operation, by the precondition the engine found unproved. */
const partialRefusals: Readonly<Record<string, ComputeRefusal>> = {
	nonzero:
		"a divisor proved nonzero: guard it with Logic.when(Num.nonzero(x), (x) => …, otherwise)",
	nonnegative:
		"a radicand proved nonnegative: guard it with Logic.when(Num.nonnegative(x), (x) => …, otherwise)",
	finite: "a value proved finite: guard it with Logic.when(Num.isFinite(x), (x) => …, otherwise)",
	powerDomain:
		"a power's base proved nonnegative, and nonzero or its exponent nonnegative: guard it with Logic.when(Num.positive(x), (x) => …, otherwise)"
}

/** The term gaps of a cast PostgreSQL or grizzle has none of (core/causes.ts TermGap). */
const castGaps: ReadonlyArray<TermGap["kind"]> = [
	"castNone",
	"castUnlike",
	"castSubset",
	"castBound",
	"castLexical"
]

/** Whether `reason` refuses a term's typing for the gap `kind` (TermGap). */
const termGap = (reason: CompileReason, kind: TermGap["kind"]): boolean =>
	reason._tag === "UnsupportedOperation" &&
	reason.capability.kind === "term" &&
	reason.capability.gap.kind === kind

/** Whether `reason` refuses a term as malformed for the fault `kind` (TermFault). */
const termFault = (reason: CompileReason, kind: TermFault["kind"]): boolean =>
	reason._tag === "MalformedDescription" &&
	reason.what.kind === "term" &&
	reason.what.fault.kind === kind

/**
 * Whether `reason` refuses an operation in a query that a check or a generated field states: a query's allocation past
 * its bound, a text function or a search document in a query, or a resolveReference past its bound.
 */
const queryPlacement = (reason: CompileReason): boolean =>
	termGap(reason, "allocation") ||
	termGap(reason, "textFunctionQuery") ||
	termGap(reason, "textDocumentQuery") ||
	(reason._tag === "UnsupportedOperation" && reason.capability.kind === "unboundedResolve")

/**
 * The engine's decision that a text is of no admitted value (UnsupportedCapability `emptyText`), which no type reads, a
 * pattern being a string to the types: a match guard whose patterns no text of its subject passes, the subject's and
 * the guard's a conjunction of an empty language (`overlap`), or a byte guard no text of its subject's language is
 * within (`cut`); undefined for any other refusal.
 */
const emptyTextDecided = (reason: CompileReason): DecidedNote | undefined => {
	if (reason._tag !== "UnsupportedOperation" || reason.capability.kind !== "emptyText") {
		return undefined
	}
	const { cut, patterns } = reason.capability
	return cut.kind === "within"
		? engineDecides.cut
		: patterns.length > 1
			? engineDecides.overlap
			: undefined
}

/** The Refusal of an exact value beside a plain value of its family, which share no type (familyNotes). */
const familyRefusal: ComputeRefusal =
	"operands of one type: an exact value beside a plain value of its family; Type.cast the exact one into the plain one's type"

/** The engine's words for a refusal, on one line. */
const oneLine = (text: string): string => Arr.join(Str.split(text, "\n"), " ")

/** What a case's directive claims of the engine's refusal. */
const claimOf = (reason: CompileReason): Claim => {
	if (reason._tag === "PartialOperation") {
		const refusal = partialRefusals[reason.precondition]
		return refusal === undefined
			? { kind: "prose", why: `the engine: ${reason.operation} needs ${reason.precondition}` }
			: { kind: "refusal", refusal }
	}
	if (reason._tag === "MalformedDescription") {
		const what = compileReasonText(reason)
		return reason.what.kind === "term" && reason.what.fault.kind === "exactBesidePlain"
			? { kind: "refusal", refusal: familyRefusal }
			: Str.includes("a literal never stands first")(what)
				? {
						kind: "refusal",
						refusal: "a term first: a literal takes its place opposite a term, never first"
					}
				: { kind: "prose", why: `the engine: ${oneLine(what)}` }
	}
	if (reason._tag === "UnsupportedOperation") {
		const capability = compileReasonText(reason)
		return reason.capability.kind === "term" && castGaps.includes(reason.capability.gap.kind)
			? {
					kind: "refusal",
					refusal: "PostgreSQL has no cast between these types that grizzle admits"
				}
			: (Str.startsWith("ordering:")(capability) || Str.startsWith("minMax:")(capability)) &&
				  Str.includes("unordered code ")(capability)
				? {
						kind: "refusal",
						refusal:
							"a closed id of a closed.unordered roster has no order: declare its roster closed.ordered to compare or order by its handles"
					}
				: { kind: "prose", why: `the engine: ${oneLine(capability)}` }
	}
	if (reason._tag === "Refused") {
		return Option.match(
			Arr.findFirst(Rec.keys(refusalNotes), (named) => named === reason.refusal),
			{
				onNone: (): Claim => ({ kind: "prose", why: `the engine: ${reason.refusal}` }),
				onSome: (refusal): Claim => ({ kind: "refusal", refusal })
			}
		)
	}
	return { kind: "prose", why: `the engine: ${reason._tag}` }
}

/** The names a program's type texts and values import beside the schema's, as they are used. */
type Imported =
	| "DomainOf"
	| "lexicalForm"
	| "bytes"
	| "closed"
	| "widened"
	| "Bit"
	| "Numeric"
	| "Money"
	| "Uuid"
	| "CalendarDate"
	| "Range"
	| "Vector"
	| "Infer"
	| "Rostered"
	| "Unordered"
	| "Zoned"

/**
 * The field of Cell each domain is the type of, through which the program names the domain's host type: its id's
 * the tests' Id over uuid, the one uuid a case reads, and each of the catalogue's.
 */
const domainFields: Readonly<Record<string, FieldName>> = {
	[idName]: "id",
	Cents: "cents",
	EpochDay: "epoch",
	Rate: "rate",
	Divisor: "divisor",
	Body: "body"
}

/** The fields of Cell whose type is a domain. */
const domainTyped: ReadonlySet<FieldName> = new Set(Rec.values(domainFields))

/** The mint of each domain field's values, as the program names it (./compute-schema.ts, test/support/ids.ts). */
const mints: Readonly<Record<string, string>> = {
	id: "toId",
	cents: "toCents",
	epoch: "toEpochDay",
	rate: "toRate",
	divisor: "toDivisor",
	body: "toBody"
}

/** The key of each domain field's domain, as the program names it, which a cast into the field's type takes. */
const keyNames: Readonly<Record<string, string>> = {
	id: "idKey",
	cents: "centsKey",
	epoch: "epochDayKey",
	rate: "rateKey",
	divisor: "divisorKey",
	body: "bodyKey"
}

/** A cast into `to`'s type as the program spells it: its key after the target where `to` is a domain field. */
const castText = (x: string, to: FieldName): string => {
	const key = keyNames[to]
	return key === undefined
		? `Type.cast(${x}, Cell.fields.${to})`
		: `Type.cast(${x}, Cell.fields.${to}, ${key})`
}

/** The engine's reading of a cast of `x` into `target`, `to`'s type: under its key where `to` is a domain field. */
const castInto = (x: unknown, target: unknown, to: FieldName): unknown => {
	const key = cellKeys[to]
	return key === undefined ? computeCore.cast(x, target) : computeCore.cast(x, target, key)
}

/** The domain field an operand's values are of, where its type is a domain's, and none where it is not or unread. */
const domainOfOperand = (o: Operand): FieldName | undefined => {
	switch (o.kind) {
		case "field":
		case "param":
		case "typed":
			return domainTyped.has(o.field) ? o.field : undefined
		case "term":
			return domainOfTerm(o.term)
		case "heading":
			return domainTyped.has(headFields[o.column]) && o.column !== "base" && o.column !== "cast"
				? headFields[o.column]
				: undefined
		case "literal":
		case "guarded":
		case "lexical":
			return undefined
	}
}

/**
 * The domain field a term's values are of: a cast's target, a range endpoint's domain, a conditional's branch's, LEAST's and
 * GREATEST's first operand's; arithmetic and every other operation delivers its base.
 */
const domainOfTerm = (t: TermSpec): FieldName | undefined => {
	switch (t.kind) {
		case "apply":
			return t.fn === "least" || t.fn === "greatest" ? domainOfOperand(t.args[0]) : undefined
		case "cast":
			return domainTyped.has(t.to) ? t.to : undefined
		case "endpoint": {
			const own = endpointOf(t.s)
			return t.fn !== "width" && Option.isSome(own) && domainTyped.has(own.value)
				? own.value
				: undefined
		}
		case "cond":
			return domainOfOperand(t.whenTrue)
		case "when":
			return domainOfTerm(t.body)
	}
}

/**
 * A literal's text where it becomes a value of a domain field, its mint's call over it, and as it is anywhere else:
 * a typed constant of a domain and a conditional's literal arm beside a domain's branch take its mint's value.
 */
const valueText = (text: string, field: FieldName | undefined): string => {
	const mint = field === undefined ? undefined : mints[field]
	return mint === undefined ? text : `${mint}(${text})`
}

/**
 * The host type a value of the engine's type `t` has, as the program spells it, with the names it imports: a term's
 * identity, a declared domain with the facts it declares and a closed id's handles with their roster's brand, or the
 * values a column delivers, a domain's host value and bare handles.
 */
const hostText = (t: ScalarType, uses: Set<Imported>, position: "term" | "delivered"): string => {
	const named = t.domain
	if (named !== undefined) {
		const field = domainFields[named.name]
		if (field === undefined) {
			throw new Error(`a domain no field of Cell is the type of: ${named.name}`)
		}
		if (position === "term") {
			uses.add("DomainOf")
			return `DomainOf<typeof Cell.fields.${field}>`
		}
		uses.add("Infer")
		return `Infer<typeof Cell.fields.${field}>`
	}
	switch (t.carrier) {
		case "int2":
		case "int4":
		case "float4":
		case "float8":
			return "number"
		case "int8":
		case "exactInteger":
			return "bigint"
		case "numeric":
			uses.add("Numeric")
			return "Numeric"
		case "money":
		case "exactMoney":
			uses.add("Money")
			return "Money"
		case "bool":
			return "boolean"
		case "uuid":
			uses.add("Uuid")
			return "Uuid"
		case "date":
			uses.add("CalendarDate")
			return "CalendarDate"
		case "inet":
		case "cidr":
			throw new Error(`no agreement compute draws a ${t.carrier} term`)
		case "text":
			return "string"
		case "sha256":
		case "bytes":
			return "Uint8Array<ArrayBuffer>"
		case "range4":
		case "range8":
		case "rangeDate":
			uses.add("Range")
			return `Range<${hostText(t.range.endpoint, uses, position)}>`
		case "vector":
			uses.add("Vector")
			return `Vector<${t.typmod.dims}>`
		case "tsvector":
			throw new Error("no drawn computation is of a search document, which PostgreSQL alone parses")
		case "code": {
			const roster = jsonText(t.roster.closed)
			if (position === "delivered") {
				return Arr.join(
					Arr.map(t.roster.handles, (h) => jsonText(h)),
					" | "
				)
			}
			uses.add("Rostered")
			const brands = rosterBrandsText(t.roster.order, roster, uses)
			return Arr.join(
				Arr.map(t.roster.handles, (h) => `(${jsonText(h)} & ${brands})`),
				" | "
			)
		}
		case "bits":
			uses.add("Rostered")
			return `ReadonlySet<${Arr.join(
				Arr.map(t.roster.handles, (h) => jsonText(h)),
				" | "
			)}> & Rostered<${jsonText(t.roster.closed)}>`
		case "variant":
			throw new Error("no agreement compute draws a variant term")
	}
}

/**
 * The brands a closed id of a roster of `order` named `roster` carries, as the program spells them: its identity,
 * Unordered beside it where the roster is unordered, and Zoned beside both where it is a zone roster.
 */
const rosterBrandsText = (order: RosterOrder, roster: string, uses: Set<Imported>): string => {
	switch (order) {
		case "ordered":
			return `Rostered<${roster}>`
		case "unordered":
			uses.add("Unordered")
			return `Rostered<${roster}> & Unordered`
		case "zones":
			uses.add("Unordered")
			uses.add("Zoned")
			return `Rostered<${roster}> & Unordered & Zoned`
	}
}

/** What the engine admitted of a case, which the program asserts of its types. */
interface Admitted {
	/** A term's TypeOfTerm and SqlOfTerm. */
	readonly term: { readonly type: string; readonly sql: string } | undefined
	/** The host type of the query's one output column, `out`, where it has one. */
	readonly out: string | undefined
	/** Each parameter's name and ParamType. */
	readonly params: ReadonlyArray<readonly [string, string]>
}

/**
 * What the engine decides that no type states, so the types admit a case the engine refuses for it: a precondition
 * compilation alone proves (a value fitting its target's range, a domain holding of a value, a text inside a
 * pattern's language or a lexical form, a generated field's term sharing a value with its declared text type, a value inside width_bucket's domain, a power's result inside its type's
 * range), a text function's place in a query
 * (a concatenation beside an equation, a translation of a long text, a length outside a predicate), the digits of an
 * exact decimal's text, the values of a pattern term the build must see, and a match guard some text of its subject
 * passes. The types read a pattern string or a translation's map as a string, never its language, so no type meets it
 * with the subject's or names the image.
 */
const engineDecides = {
	fits: "decided: a fit",
	domain: "decided: a domain",
	language: "decided: a language",
	lexical: "decided: a lexical form",
	bucketDomain: "decided: a bucket's domain",
	powerRange: "decided: a power's range",
	placement: "decided: a text function's place",
	digits: "decided: a decimal's digits",
	pattern: "decided: a pattern's values",
	literal: "decided: a literal's value",
	integral: "decided: a number's integrality",
	overlap: "decided: a match's overlap",
	cut: "decided: a byte bound's cut"
} as const
type DecidedNote = (typeof engineDecides)[keyof typeof engineDecides]
const computeDecided = [
	"decided: a fit",
	"decided: a domain",
	"decided: a lexical form",
	"decided: a language",
	"decided: a power's range",
	"decided: a text function's place",
	"decided: a decimal's digits",
	"decided: a pattern's values",
	"decided: a literal's value",
	"decided: a number's integrality"
] as const satisfies Arr.NonEmptyReadonlyArray<DecidedNote>

/**
 * A case both sides refuse, the engine for a domain's predicate, which no type reads, and the types for what the case
 * is refused for once the predicate is read as the facts the domain declares (domainVerdict): a declared class,
 * whose two messages differ.
 */
const contestedNote = "decided: a domain's value"
type ContestedNote = typeof contestedNote

/**
 * Which of the engine's decisions no type states a refusal is, where it is one: a precondition compilation alone
 * proves, a literal's value against its domain or pattern, a bare literal compared with a term that does not hold it
 * as written (scalar/compute/literal.ts comparedRounding: its digits where it has more than the term's type
 * holds, its value otherwise), a text of no admitted value (emptyTextDecided): a match guard's patterns that no text
 * of its subject passes, whose branch would read the subject as text of an empty language, or a byte guard no text of
 * it is within; and, by the engine's words, a decimal's digits, a pattern term's values, a translate's map and a text
 * function's place. A JavaScript number's integrality is the whole case's (verdictOf).
 */
const decidedBy = (thrown: unknown): DecidedNote | undefined => {
	if (!(thrown instanceof CompileError)) {
		return undefined
	}
	const reason = thrown.reason
	if (reason._tag === "PartialOperation") {
		return reason.precondition === "fits" ||
			reason.precondition === "domain" ||
			reason.precondition === "language" ||
			reason.precondition === "lexical" ||
			reason.precondition === "bucketDomain" ||
			reason.precondition === "powerRange"
			? engineDecides[reason.precondition]
			: undefined
	}
	if (reason._tag === "DomainLiteral") {
		return engineDecides.literal
	}
	if (reason._tag === "GeneratedRefused" && reason.rule.kind === "disjoint") {
		return engineDecides.language
	}
	if (
		reason._tag === "MalformedDescription" &&
		reason.what.kind === "literalOutside" &&
		reason.what.place.kind === "comparison"
	) {
		return reason.what.outside.fault === "digits" ? engineDecides.digits : engineDecides.literal
	}
	const empty = emptyTextDecided(reason)
	if (empty !== undefined) {
		return empty
	}
	const text =
		reason._tag === "MalformedDescription" || reason._tag === "UnsupportedOperation"
			? compileReasonText(reason)
			: undefined
	if (text === undefined) {
		return undefined
	}
	return Str.startsWith("a literal of exact ")(text) && Str.includes(" lies outside exact ")(text)
		? engineDecides.literal
		: Str.startsWith("an exact decimal literal")(text)
			? engineDecides.digits
			: termGap(reason, "unseenPattern")
				? engineDecides.pattern
				: termFault(reason, "translateMap")
					? engineDecides.literal
					: queryPlacement(reason)
						? engineDecides.placement
						: undefined
}

/**
 * The engine's verdict: admitted; refused for what no type states, which the types admit; or refused where the types
 * refuse, with the claim its directive states.
 */
type Verdict =
	| { readonly kind: "admitted"; readonly admitted: Admitted }
	| {
			readonly kind: "decided"
			readonly note: DecidedNote
			readonly term: Admitted["term"]
	  }
	| { readonly kind: "refused"; readonly claim: Claim }
	| { readonly kind: "contested"; readonly claim: Claim }

const refusedBy = (thrown: unknown): Verdict => ({
	kind: "refused",
	claim:
		thrown instanceof CompileError
			? claimOf(thrown.reason)
			: { kind: "prose", why: `the host: ${oneLine(messageOf(thrown))}` }
})

/** The engine's refusal of a case: one of its decisions no type states, or a refusal the types share. */
const decidedOr = (thrown: unknown, term: Admitted["term"]): Verdict => {
	const note = decidedBy(thrown)
	return note === undefined ? refusedBy(thrown) : { kind: "decided", note, term }
}

/**
 * Whether a refusal is a domain's predicate refusing a value (DomainLiteral), and not a text's regex refinement,
 * whose membership the types do not read of a value: the engine's alone, a literal's value.
 */
const isDomainLiteral = (thrown: unknown): boolean =>
	thrown instanceof CompileError &&
	thrown.reason._tag === "DomainLiteral" &&
	thrown.reason.by === "domain"

/** The Refusal the types state of a value its domain refuses where they decide it (scalar.ts Refutes). */
const domainRefusal: ComputeRefusal =
	"a value its domain refuses: it lacks a fact the domain declares"

/**
 * The verdict on a case the engine refuses for a domain's predicate (DomainLiteral), by the engine's verdict on the
 * case as the types read its domains (AsTyped), each its declared facts alone. Refused there for a domain too, the
 * value lacks a declared fact, which the types decide, and both sides refuse it alike. Refused there for anything else,
 * both sides refuse, the types for that, whose message the engine does not reach (contested). Admitted or decided there,
 * only a predicate the types cannot read refuses it: a literal's value, the engine's alone.
 */
const domainVerdict = (
	spec: CaseSpec & { readonly kind: "term" | "predicate" | "aggregate" },
	fields: ReadonlySet<FieldName>,
	term: Admitted["term"]
): Verdict => {
	const typed = compileTemplate(engineQuery(spec, fields, AsTyped).query, undefined, testCompile)
	if (typed.ok) {
		return { kind: "decided", note: engineDecides.literal, term }
	}
	if (isDomainLiteral(typed.error)) {
		return { kind: "refused", claim: { kind: "refusal", refusal: domainRefusal } }
	}
	const read = decidedOr(typed.error, term)
	return read.kind === "refused"
		? { kind: "contested", claim: read.claim }
		: { kind: "decided", note: engineDecides.literal, term }
}

/**
 * A scalar parameter's ParamType: its domain and SQL type, and its host value where they differ, as for a domain,
 * whose domain is its base's under its name and whose host value is its key's mint's, and a closed id, whose domain
 * brands its handles by its roster while a caller binds them bare.
 */
const paramTypeText = (t: ScalarType, uses: Set<Imported>): string => {
	const sql = jsonText(carrierSql[t.carrier])
	return hostApart(t) || t.carrier === "code"
		? `ParamType<${hostText(t, uses, "term")}, ${sql}, ${hostText(t, uses, "delivered")}>`
		: `ParamType<${hostText(t, uses, "term")}, ${sql}>`
}

/**
 * Whether a type's host value is no value of its domain: a domain's, but natural's, whose host is under its key and
 * whose domain under its name, and a range's through its endpoint's.
 */
const hostApart = (t: ScalarType): boolean => {
	const range = rangeOf(t)
	if (range !== undefined) {
		return hostApart(range.range.endpoint)
	}
	return t.domain !== undefined && t.domain.name !== "natural"
}

const paramsOf = (
	params: ReadonlyArray<ParamDecl>,
	uses: Set<Imported>
): ReadonlyArray<readonly [string, string]> =>
	Arr.flatMap(params, (p) =>
		p.kind === "scalar" ? [[p.name, paramTypeText(p.type, uses)] as const] : []
	)

const outOf = (heading: Heading, uses: Set<Imported>): string | undefined =>
	Arr.findFirst(heading, (c) => c.name === "out").pipe(
		Option.map((c) => hostText(c.type, uses, "delivered")),
		Option.getOrUndefined
	)

/** A query of Cells over the case, built by the engine's reading, with the term it built where it built one. */
const engineQuery = (
	spec: CaseSpec & { readonly kind: "term" | "predicate" | "aggregate" },
	fields: ReadonlySet<FieldName>,
	world: World
): { readonly query: unknown; readonly term: () => unknown } => {
	const holder: Array<unknown> = []
	const columns = headColumnsOf(spec)
	const query = queryOver(world.Cells).rule((r: RuleValue) => {
		const cell = varsOver(world.Cell, "cell")
		const head = varsOver(world.Heads, "head")
		const building = new Building(r, world, cell, head, undefined)
		const cells = r.match(
			world.Cell,
			Rec.fromEntries(
				Arr.map(["id", ...Arr.filter([...fields], (f) => f !== "id")], (f) => [f, cell[f]] as const)
			)
		)
		const matched = Arr.isReadonlyArrayNonEmpty(columns)
			? cells.match(
					world.Heads,
					Rec.fromEntries([
						["id", cell["id"]] as const,
						...Arr.map(columns, (c) => [c, head[c]] as const)
					])
				)
			: cells
		switch (spec.kind) {
			case "term": {
				const term = building.term(spec.term)
				holder.push(term)
				return matched.find({ out: term })
			}
			case "predicate":
				return matched.where(building.pred(spec.pred)).find({ id: cell["id"] })
			case "aggregate":
				return matched.find({ out: building.aggregate(spec.fn, spec.of) })
		}
	})
	return { query, term: () => holder[0] }
}

/**
 * The host constructors as a JavaScript caller reaches them, with whatever value it passes: their own answer to a value
 * their signature refuses is the oracle the types are held to.
 */
const hostDecimal: { of(input: unknown): Numeric } = Numeric
const hostMoney: { of(input: unknown): Money } = Money
const hostLexical: { lexicalForm(type: unknown): Pattern } = { lexicalForm }

/** The values a parts member is read off: a finite Numeric and the specials its parts may be. */
const decimals: Arr.NonEmptyReadonlyArray<Numeric> = [
	Numeric.of("1.5"),
	Numeric.of("NaN"),
	Numeric.of("Infinity")
]

/** Whether every value a member's holder may be has the member: the runtime's answer the types must give. */
const hasMember = (holder: Holder, name: string): boolean => {
	switch (holder) {
		case "catalogue":
			return Arr.some(
				Rec.toEntries(catalogue),
				([namespace, members]) =>
					Str.startsWith(`${namespace}.`)(name) && Str.slice(namespace.length + 1)(name) in members
			)
		case "Numeric":
			return Arr.every(decimals, (x) => name in x)
		case "parts":
			return Arr.every(decimals, (x) => name in x.parts)
	}
}

/** The engine's verdict on a case as written, with the names its expected types import. */
const engineVerdict = (
	spec: CaseSpec,
	fields: ReadonlySet<FieldName>,
	uses: Set<Imported>
): Verdict => {
	switch (spec.kind) {
		case "value": {
			const made = Result.try(() =>
				spec.ctor === "Numeric.of" ? hostDecimal.of(spec.lit.value) : hostMoney.of(spec.lit.value)
			)
			return Result.isFailure(made)
				? decidedOr(made.failure, undefined)
				: { kind: "admitted", admitted: { term: undefined, out: undefined, params: [] } }
		}
		case "lexical": {
			const form = Result.try(() => hostLexical.lexicalForm(Cell.fields[spec.field]))
			return Result.isFailure(form)
				? decidedOr(form.failure, undefined)
				: { kind: "admitted", admitted: { term: undefined, out: undefined, params: [] } }
		}
		case "bytes":
		case "digest": {
			const compiled = Result.try(() =>
				testArtifacts(spec.kind === "bytes" ? bytesSchema(spec) : digestSchema(spec), testCompile)
			)
			if (Result.isFailure(compiled)) {
				return decidedOr(compiled.failure, undefined)
			}
			return compiled.success.ok
				? { kind: "admitted", admitted: { term: undefined, out: undefined, params: [] } }
				: decidedOr(compiled.success.error, undefined)
		}
		case "closed": {
			const compiled = Result.try(() => testArtifacts(closedSchema(spec), testCompile))
			if (Result.isFailure(compiled)) {
				return decidedOr(compiled.failure, undefined)
			}
			return compiled.success.ok
				? { kind: "admitted", admitted: { term: undefined, out: undefined, params: [] } }
				: isDomainLiteral(compiled.success.error)
					? { kind: "refused", claim: { kind: "refusal", refusal: domainRefusal } }
					: decidedOr(compiled.success.error, undefined)
		}
		case "member":
			return hasMember(spec.holder, spec.name)
				? { kind: "admitted", admitted: { term: undefined, out: undefined, params: [] } }
				: {
						kind: "refused",
						claim: { kind: "prose", why: `${spec.holder} has no ${spec.name}` }
					}
		case "term":
		case "predicate":
		case "aggregate": {
			const built = Result.try(() => engineQuery(spec, fields, written))
			if (Result.isFailure(built)) {
				return decidedOr(built.failure, undefined)
			}
			const typed = spec.kind === "term" ? typedTermOf(built.success.term()) : undefined
			const term =
				typed === undefined
					? undefined
					: { type: hostText(typed.type, uses, "term"), sql: typed.carrier.sql }
			const template = compileTemplate(built.success.query, undefined, testCompile)
			if (!template.ok) {
				return isDomainLiteral(template.error)
					? domainVerdict(spec, fields, term)
					: decidedOr(template.error, term)
			}
			return {
				kind: "admitted",
				admitted: {
					term,
					out: spec.kind === "predicate" ? undefined : outOf(template.value.heading, uses),
					params: paramsOf(template.value.params, uses)
				}
			}
		}
	}
}

/**
 * The verdict the types are held to: the engine's on the whole case, or a refusal TypeScript reports inside it, at the
 * refused call's own site (Checking). The engine names the first fault it meets as it builds the case's calls, in the
 * order TypeScript checks them, but judges a value or a precondition only once it has built the whole case
 * (judgedOnceBuilt); TypeScript checks every call at its own site and reports of each its own first failing argument,
 * so it may report several, and a directive names a Refusal wherever TypeScript prints one. The engine's verdict stands
 * where TypeScript reports its Refusal. Else the first Refusal TypeScript reports is the case's where TypeScript reports
 * the engine's verdict too, in no Refusal's words, or where the engine judges that Refusal only once built, a later
 * call's fault met first. Else the engine's verdict stands, so a Refusal TypeScript reports first of a fault the engine
 * meets as it builds holds the engine to it. A refusal TypeScript reports in no Refusal's words is the engine's or the
 * host's own on a call of the case (Checking), which the engine meets as it builds that call, before any call over it,
 * so where TypeScript names no Refusal the engine's verdict on the whole is the case's.
 */
const verdictOf = (
	spec: CaseSpec,
	fields: ReadonlySet<FieldName>,
	uses: Set<Imported>
): Verdict => {
	const whole = valueVerdict(spec, fields, uses)
	const reports = new Checking(fields).reports(spec, whole)
	const printed = Arr.filter(reports, (v) => namedBy(v) !== undefined)
	const named = namedBy(whole)
	if (named !== undefined && Arr.some(printed, (v) => namedBy(v) === named)) {
		return whole
	}
	const words = wordsOf(whole)
	const met = words !== undefined && Arr.some(reports, (v) => wordsOf(v) === words)
	return Arr.head(printed).pipe(
		Option.filter((first) => met || judgedOnceBuilt.has(namedBy(first))),
		Option.getOrElse(() => whole)
	)
}

/** The Refusal a verdict's directive names, if it names one. */
const namedBy = (v: Verdict): ComputeRefusal | undefined =>
	(v.kind === "refused" || v.kind === "contested") && v.claim.kind === "refusal"
		? v.claim.refusal
		: undefined

/** The words a verdict refuses in where it names no Refusal, the engine's or the host's own. */
const wordsOf = (v: Verdict): string | undefined =>
	(v.kind === "refused" || v.kind === "contested") && v.claim.kind === "prose"
		? v.claim.why
		: undefined

/**
 * What TypeScript makes of an expression it checks: the expression as it flows on into the call over it, none where
 * its type is never, and the refusals it reports inside the expression, in the order it checks them.
 */
interface Checked<T> {
	readonly flow: Option.Option<T>
	readonly reports: ReadonlyArray<Verdict>
}

/**
 * Where a term is checked: the subject a when's branch reads, its guard's, never where the guard's type is never, and
 * the engine's verdict on a call that reads it, judged inside its branch.
 */
interface Scope {
	readonly subject: Checked<Operand>
	readonly judge: (t: TermSpec) => Verdict
}

/** The node a call TypeScript checks stands at: a term's, a predicate's, a guard's, or an aggregate's case. */
type Site = TermSpec | PredSpec | GuardSpec | CaseSpec

/**
 * The refusals a call states of its arguments by the arguments alone, whatever the engine's verdict on it: those it
 * states where every argument has a type (`typed`), which a literal first's FirstTerm precedes, and those it states
 * where one is never (`never`).
 */
interface Stated {
	readonly typed: ReadonlyArray<Verdict>
	readonly never: ReadonlyArray<Verdict>
}

/** A call that states nothing of its arguments alone. */
const statesNone: Stated = { typed: [], never: [] }

/** The verdict of a call the engine admits, of no term it types. */
const admittedUntyped: Verdict = {
	kind: "admitted",
	admitted: { term: undefined, out: undefined, params: [] }
}

/** The Refusal of a JavaScript value as a first operand (types/compute/scalar.ts FirstTerm). */
const firstRefusal: ComputeRefusal =
	"a term first: a literal takes its place opposite a term, never first"

/** The Refusal of a comparison of a term with a JavaScript boolean (types/compute/scalar.ts NoBooleanLiteral). */
const booleanRefusal: ComputeRefusal =
	"a boolean term is a predicate itself: write the term where it holds and Logic.not of it where it fails, never its comparison with a literal"

/** The Refusal of a constant as Text.matches's pattern (types/compute/scalar.ts NoLiteralPattern). */
const patternRefusal: ComputeRefusal =
	"a pattern for Text.matches is a Pattern, Text.pattern(source), or a term whose every value the schema holds: a literal is any text, no pattern"

/**
 * The refusal of a JavaScript boolean opposite a comparison's first operand, a range's bound or a list's member, which
 * TypeScript states by the boolean alone, whatever the call's other arguments are (NoBooleanLiteral).
 */
const booleanStated = (stated: boolean): Stated => {
	const refused: ReadonlyArray<Verdict> = stated
		? [{ kind: "refused", claim: { kind: "refusal", refusal: booleanRefusal } }]
		: []
	return { typed: refused, never: refused }
}

/** Whether an operand is a JavaScript boolean. */
const booleanLiteral = (o: Operand): boolean =>
	o.kind === "literal" && typeof o.lit.value === "boolean"

/**
 * The Refusals of a partial operation's precondition, which TypeScript states at the operand it reads and over which it
 * types the call's result as ever, the term's.
 */
const partialRefused: ReadonlySet<ComputeRefusal | undefined> = new Set<ComputeRefusal | undefined>(
	Rec.values(partialRefusals)
)

/**
 * The Refusals the engine judges only once it has built a whole case, a value its domain refuses and a partial
 * operation's precondition, past every fault it meets as it builds a call (verdictOf).
 */
const judgedOnceBuilt: ReadonlySet<ComputeRefusal | undefined> = new Set<
	ComputeRefusal | undefined
>([domainRefusal, ...partialRefused])

/**
 * The fields whose constant is written through a mint whose result is a value of the field's whatever it is passed:
 * Cell's id, whose toId takes a Uuid and gives an Id, where Type.literal of a value of no host of its field is
 * otherwise never.
 */
const mintedHosts: ReadonlySet<FieldName> = new Set<FieldName>(["id"])

/**
 * A call's check over its checked arguments, `call` the call over their flows where none is never. Where one is, the
 * call states only what it states of its arguments alone (Stated never), and its type is never. Else it reports its own
 * refusal: a literal first's FirstTerm, else what it states of an argument alone, else the engine's verdict on it
 * (`judge`), a value its domain refuses contested (domainVerdict); and its type is the call's where the engine admits
 * it or refuses it for a partial operation's precondition alone, never otherwise.
 */
const checkedCall = <T>(
	operands: ReadonlyArray<Checked<unknown>>,
	call: Option.Option<T>,
	judge: (call: T) => Verdict,
	stated: Stated
): Checked<T> => {
	const inner = Arr.flatMap(operands, (o) => o.reports)
	return Option.match(call, {
		onNone: (): Checked<T> => ({ flow: Option.none(), reports: [...inner, ...stated.never] }),
		onSome: (over): Checked<T> => {
			const own = judge(over)
			const at =
				namedBy(own) === firstRefusal ? own : Option.getOrElse(Arr.head(stated.typed), () => own)
			return {
				flow:
					own.kind === "admitted" || own.kind === "decided" || partialRefused.has(namedBy(own))
						? Option.some(over)
						: Option.none(),
				reports: [...inner, ...reportOf(at)]
			}
		}
	})
}

/**
 * A node over its operands' flows: the node itself where each flow is the operand it stands for as written, so a call
 * TypeScript checks as written stands at the case's own node (Checking).
 */
const over = <N, K extends keyof N>(node: N, flows: Pick<N, K>): N => {
	for (const key in flows) {
		if (flows[key] !== node[key]) {
			return { ...node, ...flows }
		}
	}
	return node
}

/** A list of operands' flows: the list as written where each flow is the operand it stands for (over). */
const overEach = <L extends ReadonlyArray<unknown>>(written: L, flows: L): L =>
	Arr.every(flows, (flow, i) => flow === written[i]) ? written : flows

/** A call's report of its own verdict: none where the engine admits it, a value its domain refuses contested. */
const reportOf = (v: Verdict): ReadonlyArray<Verdict> => {
	if (v.kind === "admitted" || v.kind === "decided") {
		return []
	}
	return [namedBy(v) === domainRefusal ? { kind: "contested", claim: v.claim } : v]
}

/**
 * A query of Cells, in a world (World), whose head is one term, `out`'s over the rule: built, or what its build threw.
 */
const outQuery = (world: World, out: (r: RuleValue) => unknown): Result.Result<unknown, unknown> =>
	Result.try(() =>
		queryOver(world.Cells).rule((r: RuleValue) => {
			const cell = varsOver(world.Cell, "cell")
			return r.match(world.Cell, { id: cell["id"] }).find({ out: out(r) })
		})
	)

/**
 * The fields of Cell a parameter of which the engine compiles, each field's compiled once, where a case first reads
 * them: the field's alone.
 */
const parameterFields: () => ReadonlySet<FieldName> = once(
	() =>
		new Set(
			Arr.filter(allFields, (field) => {
				const param = outQuery(written, () => paramValue("q", Cell.fields[field]))
				return Result.isSuccess(param) && compileTemplate(param.success, undefined, testCompile).ok
			})
		)
)

/**
 * The engine's refusal of a constant at its own Type.literal, where it refuses no parameter of the constant's field and
 * the refusal is no decision of its own (decidedBy), a domain's predicate's, nor of a value whose class the types admit
 * at its type (standInAt): the value is of no host of its field, which TypeScript refuses at Type.literal alike, a
 * uuid's "2.50".
 */
const constantRefusal = (field: FieldName, l: Lit): Option.Option<Verdict> => {
	if (Option.isSome(standInAt(l, field)) || !parameterFields().has(field)) {
		return Option.none()
	}
	const refused = (thrown: unknown): Option.Option<Verdict> =>
		Option.filter(Option.some(decidedOr(thrown, undefined)), (v) => v.kind !== "decided")
	const built = outQuery(written, () => computeCore.literal(Cell.fields[field], l.value))
	if (Result.isFailure(built)) {
		return refused(built.failure)
	}
	const compiled = compileTemplate(built.success, undefined, testCompile)
	return compiled.ok ? Option.none() : refused(compiled.error)
}

/**
 * Type.literal's check of a constant: refused, its type never, for a value its domain refuses where the types decide
 * it (scalar.ts Refutes), which the engine reaches only once it has built every call over it; refused for a value of no
 * host of its field (constantRefusal), its type its field's where its mint gives one of the field's values whatever it
 * is passed (mintedHosts), a parameter of the field, as TypeScript judges every call over it, and never otherwise;
 * and otherwise the constant as written.
 */
const constantChecked = (o: Extract<Operand, { readonly kind: "typed" }>): Checked<Operand> => {
	if (domainTyped.has(o.field) && literalRefused(AsTyped, o.field, o.lit.value)) {
		return {
			flow: Option.none(),
			reports: [{ kind: "contested", claim: { kind: "refusal", refusal: domainRefusal } }]
		}
	}
	return Option.match(constantRefusal(o.field, o.lit), {
		onNone: (): Checked<Operand> => ({ flow: Option.some(o), reports: [] }),
		onSome: (refused): Checked<Operand> => ({
			flow: mintedHosts.has(o.field)
				? Option.some<Operand>({ kind: "param", name: `q_${o.field}`, field: o.field })
				: Option.none(),
			reports: [refused]
		})
	})
}

/**
 * Text.pattern's check of its source: refused where the engine builds no pattern of it, a source of no string or of
 * no pattern's grammar, which TypeScript refuses by the source's type alone (PatternValidate), in no Refusal's words,
 * and the engine in its own (refusedBy), the words its verdict on the whole case states where the pattern is the first
 * fault it meets (verdictOf); its type a Pattern as ever, which flows on as a pattern the engine builds; and otherwise
 * the source as written.
 */
const patternChecked = (o: Extract<Operand, { readonly kind: "literal" }>): Checked<Operand> => {
	const made = Result.try(() => computeCore.pattern(o.lit.value))
	return Result.isSuccess(made)
		? { flow: Option.some<Operand>(o), reports: [] }
		: {
				flow: Option.some<Operand>({ kind: "literal", lit: litAt('"x"') }),
				reports: [refusedBy(made.failure)]
			}
}

/**
 * TypeScript's check of a case's expression, call by call, as the types judge each call at its own site (verdictOf).
 * Each call checks its arguments in order, a failed argument's own calls checked all the same, and reports its own
 * refusal (checkedCall). A conditional's branches are each checked on their own, a when's branch under its guard's
 * subject, and every call over the subject judged inside the branch (branchVerdict), where the types type the subject
 * by the guard; every other call is judged as a case of its own, by the engine's verdict on it as the types read its
 * values (valueVerdict), but the case's own call as written, whose verdict is the case's.
 */
class Checking {
	readonly #fields: ReadonlySet<FieldName>
	readonly #top: Scope
	/**
	 * The verdicts known before TypeScript checks their calls, by the node each stands at: the case's verdict at the
	 * case's own node, where its own call stands as written (over), so the engine judges no call twice.
	 */
	readonly #known = new Map<Site, Verdict>()

	constructor(fields: ReadonlySet<FieldName>) {
		this.#fields = fields
		this.#top = {
			subject: { flow: Option.some<Operand>({ kind: "guarded" }), reports: [] },
			judge: (t) => this.#judged(t, termCase)
		}
	}

	/** The refusals TypeScript reports inside a case whose verdict is `whole`, in the order it checks them. */
	reports(spec: CaseSpec, whole: Verdict): ReadonlyArray<Verdict> {
		switch (spec.kind) {
			case "term":
				this.#known.set(spec.term, whole)
				return this.#term(spec.term, this.#top).reports
			case "predicate":
				this.#known.set(spec.pred, whole)
				return this.#pred(spec.pred, this.#top).reports
			case "aggregate": {
				this.#known.set(spec, whole)
				const of = this.#operand(spec.of, this.#top)
				return checkedCall(
					[of],
					Option.map(of.flow, (flow) => over(spec, { of: flow })),
					(call) => this.#judged(call, (c) => c),
					statesNone
				).reports
			}
			case "value":
			case "member":
			case "bytes":
			case "digest":
			case "closed":
			case "lexical":
				return []
		}
	}

	/**
	 * The engine's verdict on a call, as the types read its values: the one known at its node (known), else its verdict
	 * as a case of its own, the case `caseAt` makes of its node.
	 */
	#judged<S extends Site>(site: S, caseAt: (site: S) => CaseSpec): Verdict {
		return this.#known.get(site) ?? valueVerdict(caseAt(site), this.#fields, new Set())
	}

	#operand(o: Operand, scope: Scope): Checked<Operand> {
		switch (o.kind) {
			case "field":
			case "param":
			case "literal":
			case "lexical":
			case "heading":
				return { flow: Option.some(o), reports: [] }
			case "guarded":
				return { flow: Option.as(scope.subject.flow, o), reports: scope.subject.reports }
			case "typed":
				return constantChecked(o)
			case "term": {
				const checked = this.#term(o.term, scope)
				return {
					flow: Option.map(checked.flow, (term) => over(o, { term })),
					reports: checked.reports
				}
			}
		}
	}

	#term(t: TermSpec, scope: Scope): Checked<TermSpec> {
		const judge = readsSubject(t) ? scope.judge : this.#top.judge
		switch (t.kind) {
			case "apply": {
				const args = Arr.map(t.args, (a) => this.#operand(a, scope))
				return checkedCall(
					args,
					Option.map(Option.all(Arr.map(args, (a) => a.flow)), (flows): TermSpec =>
						over(t, { args: overEach(t.args, flows) })
					),
					judge,
					statesNone
				)
			}
			case "cast": {
				const x = this.#operand(t.x, scope)
				return checkedCall(
					[x],
					Option.map(x.flow, (flow): TermSpec => over(t, { x: flow })),
					judge,
					statesNone
				)
			}
			case "endpoint": {
				const s = this.#operand(t.s, scope)
				return checkedCall(
					[s],
					Option.map(s.flow, (flow): TermSpec => over(t, { s: flow })),
					judge,
					statesNone
				)
			}
			case "cond": {
				const p = this.#pred(t.p, scope)
				const whenTrue = this.#operand(t.whenTrue, scope)
				const otherwise = this.#operand(t.otherwise, scope)
				return checkedCall(
					[p, whenTrue, otherwise],
					Option.map(
						Option.all({ p: p.flow, whenTrue: whenTrue.flow, otherwise: otherwise.flow }),
						(flows): TermSpec => over(t, flows)
					),
					judge,
					statesNone
				)
			}
			case "when": {
				const guard = this.#guard(t.guard, scope, (g) => this.#judged(g, guardCase))
				const body = this.#term(
					t.body,
					readsSubject(t.body) ? this.#branch(guard.flow, t.otherwise) : this.#top
				)
				const otherwise = this.#operand(t.otherwise, scope)
				return checkedCall(
					[guard, body, otherwise],
					Option.map(
						Option.all({ guard: guard.flow, body: body.flow, otherwise: otherwise.flow }),
						(flows): TermSpec => over(t, flows)
					),
					judge,
					statesNone
				)
			}
		}
	}

	/** A guard's check, `judge` the engine's verdict on it over its flows, as a when's guard or as a predicate. */
	#guard(g: GuardSpec, scope: Scope, judge: (guard: GuardSpec) => Verdict): Checked<GuardSpec> {
		switch (g.kind) {
			case "test":
			case "within": {
				const x = this.#operand(g.x, scope)
				return checkedCall(
					[x],
					Option.map(x.flow, (flow): GuardSpec => over(g, { x: flow })),
					judge,
					statesNone
				)
			}
			case "matches": {
				const x = this.#operand(g.x, scope)
				const pattern =
					g.pattern.kind === "literal" ? patternChecked(g.pattern) : this.#operand(g.pattern, scope)
				return checkedCall(
					[x, pattern],
					Option.map(Option.all({ x: x.flow, pattern: pattern.flow }), (flows): GuardSpec =>
						over(g, flows)
					),
					judge,
					{
						typed: [],
						never:
							g.pattern.kind === "typed" && Option.isSome(pattern.flow)
								? [{ kind: "refused", claim: { kind: "refusal", refusal: patternRefusal } }]
								: []
					}
				)
			}
		}
	}

	#pred(p: PredSpec, scope: Scope): Checked<PredSpec> {
		const judge = (pred: PredSpec): Verdict => this.#judged(pred, predCase)
		switch (p.kind) {
			case "compare": {
				const a = this.#operand(p.a, scope)
				const b = this.#operand(p.b, scope)
				return checkedCall(
					[a, b],
					Option.map(Option.all({ a: a.flow, b: b.flow }), (flows): PredSpec => over(p, flows)),
					judge,
					booleanStated(booleanLiteral(p.b))
				)
			}
			case "between": {
				const a = this.#operand(p.a, scope)
				const low = this.#operand(p.low, scope)
				const high = this.#operand(p.high, scope)
				return checkedCall(
					[a, low, high],
					Option.map(Option.all({ a: a.flow, low: low.flow, high: high.flow }), (flows): PredSpec =>
						over(p, flows)
					),
					judge,
					booleanStated(booleanLiteral(p.low) || booleanLiteral(p.high))
				)
			}
			case "in": {
				const a = this.#operand(p.a, scope)
				return checkedCall(
					[a],
					Option.map(a.flow, (flow): PredSpec => over(p, { a: flow })),
					judge,
					{
						typed: booleanStated(Arr.some(p.values, (l) => typeof l.value === "boolean")).typed,
						never: []
					}
				)
			}
			case "guard": {
				const guard = this.#guard(p.guard, scope, (g) => judge(over(p, { guard: g })))
				return {
					flow: Option.map(guard.flow, (flow): PredSpec => over(p, { guard: flow })),
					reports: guard.reports
				}
			}
		}
	}

	/**
	 * The scope of a when's branch over its checked guard: its subject the guarded parameter, every call over it judged
	 * inside the branch (branchVerdict), or never, where the guard's type is.
	 */
	#branch(guard: Option.Option<GuardSpec>, otherwise: Operand): Scope {
		return Option.match(guard, {
			onNone: (): Scope => ({
				subject: { flow: Option.none(), reports: [] },
				judge: this.#top.judge
			}),
			onSome: (g): Scope => ({
				subject: { flow: Option.some<Operand>({ kind: "guarded" }), reports: [] },
				judge: (t) => this.#branchVerdict(g, t, otherwise)
			})
		})
	}

	/**
	 * The engine's verdict on a call inside a when's branch: the call built over its guard's subject, the case's values
	 * read as the types read them (standInsOf), refused where the engine refuses to build it, and else judged as the when
	 * with an otherwise of the call's type (otherwiseAt), so the when's own operands meet and only the call's refusal is
	 * left. Admitted where the guard is not built, whose refusal is the guard's own, or no otherwise holds the call's type.
	 */
	#branchVerdict(guard: GuardSpec, t: TermSpec, otherwise: Operand): Verdict {
		const when: Extract<TermSpec, { readonly kind: "when" }> = {
			kind: "when",
			guard,
			body: t,
			otherwise
		}
		const read = Option.match(standInsOf(termCase(when)), {
			onNone: () => when,
			onSome: (standing) =>
				standing.spec.kind === "term" && standing.spec.term.kind === "when"
					? standing.spec.term
					: when
		})
		const others: Array<Operand> = []
		const built = Result.try(() =>
			queryOver(Cells).rule((r: RuleValue) => {
				const cell = varsOver(Cell, "cell")
				const head = varsOver(Heads, "head")
				const subject = Result.try(() =>
					new Building(r, written, cell, head, undefined).guard(read.guard)
				)
				if (Result.isSuccess(subject)) {
					const typed = typedTermOf(
						new Building(r, written, cell, head, guardSubject(subject.success)).term(read.body)
					)
					if (typed !== undefined) {
						for (const other of otherwiseAt(typed, cell)) {
							others.push(other)
						}
					}
				}
				return r.match(Cell, { id: cell["id"] }).find({ id: cell["id"] })
			})
		)
		if (Result.isFailure(built)) {
			return built.failure instanceof CompileError
				? decidedOr(built.failure, undefined)
				: admittedUntyped
		}
		return Option.match(Arr.head(others), {
			onNone: () => admittedUntyped,
			onSome: (other) => this.#judged({ ...read, otherwise: other }, termCase)
		})
	}
}

/** The subject a guard hands its when's branch: the term under `guarded`. */
const guardSubject = (guard: unknown): unknown =>
	typeof guard === "object" && guard !== null && guarded in guard ? guard[guarded] : undefined

/**
 * The otherwise a when's branch is judged beside, of the branch's type, so the when's own operands meet and only the
 * branch's refusal is left: a parameter at a field of Cell of the branch's type (fieldsOfType); and for an exact value,
 * which no field carries, a literal of its family the engine reads at the branch's type, a bigint opposite an exact
 * integer and a Money opposite exact money, each zero, which every digit bound holds.
 */
const otherwiseAt = (
	typed: TypedTerm,
	cell: Readonly<Record<string, unknown>>
): ReadonlyArray<Operand> => {
	if (typed.type.carrier === "exactInteger") {
		return [{ kind: "literal", lit: { text: "0n", value: 0n } }]
	}
	if (typed.type.carrier === "exactMoney") {
		return [{ kind: "literal", lit: { text: "Money.of(0n)", value: Money.of(0n) } }]
	}
	return Arr.map(fieldsOfType(typed, cell), (field): Operand => ({
		kind: "param",
		name: "q",
		field
	}))
}

/**
 * The fields of Cell, read as `cell`'s terms, of a typed term's type and SQL type, which an exact value and a plain one
 * of its family do not share, so none for an exact value.
 */
const fieldsOfType = (
	typed: TypedTerm,
	cell: Readonly<Record<string, unknown>>
): ReadonlyArray<FieldName> =>
	Arr.filter(allFields, (field) => {
		const own = typedTermOf(cell[field])
		return own !== undefined && meets(own.type, typed.type) && own.carrier.sql === typed.carrier.sql
	})

/**
 * The field of Cell a term stands at, a value opposite it read as one opposite that field: the first of the type the
 * engine builds it at (fieldsOfType), a when's guarded parameter read as the field of its guard's subject, `subject`,
 * as standInsOf reads it. None where the engine refuses to build it, whose refusal is the case's, or no field carries
 * its type, an exact value's.
 */
const termField = (t: TermSpec, subject: FieldName | undefined): FieldName | undefined => {
	const fields: Array<FieldName> = []
	queryOver(Cells).rule((r: RuleValue) => {
		const cell = varsOver(Cell, "cell")
		const head = varsOver(Heads, "head")
		const parameter = subject === undefined ? undefined : cell[subject]
		const built = Result.try(() => new Building(r, written, cell, head, parameter).term(t))
		const typed = Result.isSuccess(built) ? typedTermOf(built.success) : undefined
		if (typed !== undefined) {
			for (const field of fieldsOfType(typed, cell)) {
				fields.push(field)
			}
		}
		return r.match(Cell, { id: cell["id"] }).find({ id: cell["id"] })
	})
	return Option.getOrUndefined(Arr.head(fields))
}

/**
 * The engine's verdict on a case as the types read its JavaScript values. A value's type shows the types its class,
 * and a number's or a decimal text's facts, never whether the engine reads the value where it stands: a fractional
 * number where an integer does, a string that spells no exact decimal where a numeric does, a string of a date's shape
 * that is no date. Where the engine refuses a case that writes such a value, the types are held to its verdict on the
 * case with each a stand-in the engine reads, of the facts the types read (standInsOf): admitted, the refusal is the
 * value's, which the engine alone decides; refused, it is the refusal the types see. A range guard's bound the types
 * cannot see is read by them as its type's stand-in (unseenBound), so a case that writes one is judged by its stand-ins
 * whatever the engine says of it as written.
 */
const valueVerdict = (
	spec: CaseSpec,
	fields: ReadonlySet<FieldName>,
	uses: Set<Imported>
): Verdict => {
	const written = engineVerdict(spec, fields, uses)
	return Option.match(standInsOf(spec), {
		onNone: () => written,
		onSome: (read) => {
			if (
				!read.strict &&
				(written.kind === "admitted" ||
					((written.kind === "refused" || written.kind === "contested") &&
						written.claim.kind === "refusal"))
			) {
				return written
			}
			const standing = engineVerdict(read.spec, fields, uses)
			if (standing.kind !== "admitted") {
				return standing
			}
			return written.kind === "admitted"
				? written
				: {
						kind: "decided",
						note: written.kind === "decided" ? written.note : read.note,
						term: standing.admitted.term
					}
		}
	})
}

/**
 * Why the engine may refuse a JavaScript value at a type whose class the types admit there, each the engine's alone: a
 * fractional number where an integer is read, which the types read as finite, nonzero and nonnegative; a string that
 * spells no exact decimal where a numeric is, a value TypeScript sees no more than it sees that string, and a Pattern,
 * a match's lexical form opposite a numeric subject, which the engine reads as a decimal before it refuses the subject;
 * a string of a date's shape that is no date; a string a text's regex refinement refuses, whose membership the types do
 * not read of a value; and a string no pattern in the grammar spells, which the engine reads as a match's pattern where
 * the types read a text term whatever the string.
 */
type ValueRefusal = "integral" | "digits" | "calendar" | "refinement" | "pattern"

/** The decision each value refusal is, which no type states. */
const valueRefusalNotes: { readonly [R in ValueRefusal]: DecidedNote } = {
	integral: engineDecides.integral,
	digits: engineDecides.digits,
	calendar: engineDecides.literal,
	refinement: engineDecides.literal,
	pattern: engineDecides.pattern
}

/** Whether the engine refuses `value` at `field` for `refusal`. */
const refuses = (refusal: ValueRefusal, field: FieldName, value: unknown): boolean => {
	switch (refusal) {
		case "integral":
			return typeof value === "number" && !Number.isInteger(value)
		case "digits":
			return (
				(typeof value === "string" && !Numeric.fromString(value).ok) || value instanceof Pattern
			)
		case "calendar":
			return (
				typeof value === "string" &&
				Arr.length(Str.split(value, "-")) >= 3 &&
				!toCalendarDate(value).ok
			)
		case "refinement":
			return typeof value === "string" && literalRefused(written, field, value)
		case "pattern":
			return typeof value === "string" && admitMatch(value).kind === "refused"
	}
}

/** An exact decimal's text as the types read one (scalar.ts DecimalSign): a sign, digits, and a point with digits. */
const numericText = regex("^[+-]?[0-9]+(\\.[0-9]+)?$")

/**
 * The range guard bounds whose value the types cannot see at a type, reading each as a residue (WithinFacts), every
 * fact admitted at a low end and nothing proved at a high one, though the engine reads its value: at a numeric, a
 * Numeric, a string-typed value and a string that spells no decimal the types read; at money, a Money.
 */
type UnseenBound = "decimal" | "money"

/** Whether the types cannot see the range guard bound `l` for `unseen`. */
const unseenBy = (unseen: UnseenBound, l: Lit): boolean => {
	switch (unseen) {
		case "decimal":
			return (
				l === widened ||
				(typeof l.value === "string" && !numericText.test(l.value)) ||
				l.value instanceof Numeric
			)
		case "money":
			return l.value instanceof Money
	}
}

/**
 * How a JavaScript value a case writes at a type is read. As written: the engine reads every value the types admit
 * there. Stood in: the engine may refuse a value whose class the types admit, for one of `refusals`, or the types
 * cannot see a range bound's value, for one of `unseen`, and either way the case is judged with the type's own
 * stand-in in the value's place: a value inside the type's domain and its domain's that the engine reads, at a number
 * above zero, so a range's low end at it proves every fact, and at a text a pattern in the grammar.
 */
type Reading =
	| { readonly kind: "as written" }
	| {
			readonly kind: "stood in"
			readonly standIn: Lit
			readonly refusals: ReadonlyArray<ValueRefusal>
			readonly unseen: ReadonlyArray<UnseenBound>
	  }

const asWritten: Reading = { kind: "as written" }

const integerReading: Reading = {
	kind: "stood in",
	standIn: { text: "1", value: 1 },
	refusals: ["integral"],
	unseen: []
}

const numericReading: Reading = {
	kind: "stood in",
	standIn: { text: 'Numeric.of("1")', value: Numeric.of("1") },
	refusals: ["digits"],
	unseen: ["decimal"]
}

const moneyReading: Reading = {
	kind: "stood in",
	standIn: { text: "Money.of(1n)", value: Money.of(1n) },
	refusals: [],
	unseen: ["money"]
}

const dateReading: Reading = {
	kind: "stood in",
	standIn: { text: '"2024-01-31"', value: "2024-01-31" },
	refusals: ["calendar"],
	unseen: []
}

/** A refined text's reading: a string its refinement refuses or no pattern spells stands in as "x". */
const refinedTextReading: Reading = {
	kind: "stood in",
	standIn: { text: '"x"', value: "x" },
	refusals: ["refinement", "pattern"],
	unseen: []
}

/**
 * A domain over text's reading: a string no pattern spells stands in as "x", and one its predicate refuses stands as
 * written, read over the domains as the types read them instead (domainVerdict).
 */
const domainTextReading: Reading = {
	kind: "stood in",
	standIn: { text: '"x"', value: "x" },
	refusals: ["pattern"],
	unseen: []
}

/** Each field of Cell's reading, by its type: one entry per field, so no type's reading is left to a default. */
const readings: { readonly [F in FieldName]: Reading } = {
	id: asWritten,
	small: integerReading,
	int: integerReading,
	big: asWritten,
	real: asWritten,
	dbl: asWritten,
	dec: numericReading,
	money: moneyReading,
	flag: asWritten,
	text: refinedTextReading,
	word: refinedTextReading,
	day: dateReading,
	cents: asWritten,
	epoch: asWritten,
	rate: numericReading,
	divisor: integerReading,
	body: domainTextReading,
	centsRange: asWritten,
	intRange: asWritten,
	dayRange: asWritten,
	divisorRange: asWritten,
	vec: asWritten,
	wide: asWritten,
	tone: asWritten,
	hue: asWritten,
	tones: asWritten,
	shades: asWritten,
	num: numericReading
}

/**
 * The stand-in of a value at the field it stands opposite, where the engine may refuse it while the types admit its
 * class (Reading), and the decision that refusal is: none where it stands opposite no field or is read as written.
 */
const standInAt = (
	l: Lit,
	anchor: FieldName | undefined
): Option.Option<{ readonly lit: Lit; readonly note: DecidedNote }> => {
	if (anchor === undefined) {
		return Option.none()
	}
	const reading = readings[anchor]
	return reading.kind === "as written"
		? Option.none()
		: Option.map(
				Arr.findFirst(reading.refusals, (refusal) => refuses(refusal, anchor, l.value)),
				(refusal) => ({ lit: reading.standIn, note: valueRefusalNotes[refusal] })
			)
}

/**
 * The stand-in of a range guard's bound at its subject's field, where the types cannot see its value (UnseenBound):
 * none where the subject reads no field, or the types see the bound.
 */
const unseenBound = (l: Lit, anchor: FieldName | undefined): Option.Option<Lit> => {
	if (anchor === undefined) {
		return Option.none()
	}
	const reading = readings[anchor]
	return reading.kind === "stood in" && Arr.some(reading.unseen, (unseen) => unseenBy(unseen, l))
		? Option.some(reading.standIn)
		: Option.none()
}

/**
 * The field a match's Pattern stands opposite, a literal source or a lexical form, the engine reading its source there:
 * its subject's field `at`, read as a value of the subject's type before the engine refuses a subject of no text; none
 * opposite a text, where both sides read the source as a pattern in the grammar (the types by PatternValidate). A text
 * term pattern, a typed constant among them, is read at its own type wherever it stands.
 */
const sourceAnchor = (at: FieldName | undefined): FieldName | undefined =>
	at !== undefined && Cell.fields[at].sql !== "text" ? at : undefined

/**
 * A case with every value the engine may refuse where the types admit its type read as its stand-in (standInAt), each
 * at the field it stands opposite: an operation's first operand's, a comparison's, a range's subject's, a match's
 * Pattern's (sourceAnchor), a typed constant's own, a conditional's first branch's and a when's branch's, the field of
 * the type the branch returns (branchOperand), as its otherwise is drawn, each a term's the first field of the type the
 * engine builds it at (termField), as a value opposite Num.neg(cell.dec) is read as one opposite cell.dec; and every
 * range bound the types cannot see (unseenBound), which makes the reading strict. A when's guarded parameter stands at
 * its guard subject's field, the `subject` its branch is read under, as a branch's operands are drawn opposite it
 * (guardedBody), so a value opposite the parameter is stood in as one opposite the subject is. None where nothing is
 * replaced. A value a domain's predicate refuses stands as written, whatever its sign: the case is read over the
 * domains as the types read them instead (domainVerdict).
 */
const standInsOf = (
	spec: CaseSpec
): Option.Option<{
	readonly spec: CaseSpec
	readonly note: DecidedNote
	readonly strict: boolean
}> => {
	const notes: Array<DecidedNote> = []
	const strict: Array<Lit> = []
	const lit = (l: Lit, anchor: FieldName | undefined): Lit =>
		Option.match(standInAt(l, anchor), {
			onNone: () => l,
			onSome: (standIn) => {
				notes.push(standIn.note)
				return standIn.lit
			}
		})
	const bound = (l: Lit, anchor: FieldName | undefined): Lit =>
		Option.match(unseenBound(l, anchor), {
			onNone: () => lit(l, anchor),
			onSome: (standIn) => {
				strict.push(standIn)
				return standIn
			}
		})
	const fieldAt = (o: Operand, subject: FieldName | undefined): FieldName | undefined =>
		o.kind === "guarded" ? subject : o.kind === "term" ? termField(o.term, subject) : fieldOf(o)
	const operand = (
		o: Operand,
		anchor: FieldName | undefined,
		subject: FieldName | undefined
	): Operand => {
		switch (o.kind) {
			case "literal":
				return { kind: "literal", lit: lit(o.lit, anchor) }
			case "typed":
				return { kind: "typed", field: o.field, lit: lit(o.lit, o.field) }
			case "term":
				return { kind: "term", term: term(o.term, subject) }
			case "lexical": {
				const form: Lit = {
					text: `lexicalForm(Cell.fields.${o.field})`,
					value: hostLexical.lexicalForm(Cell.fields[o.field])
				}
				return Option.match(standInAt(form, anchor), {
					onNone: () => o,
					onSome: (standIn): Operand => {
						notes.push(standIn.note)
						return { kind: "literal", lit: standIn.lit }
					}
				})
			}
			case "field":
			case "param":
			case "guarded":
			case "heading":
				return o
		}
	}
	const guard = (g: GuardSpec, subject: FieldName | undefined): GuardSpec => {
		const at = fieldAt(g.x, subject)
		switch (g.kind) {
			case "test":
				return { kind: "test", test: g.test, x: operand(g.x, undefined, subject) }
			case "within":
				return {
					kind: "within",
					x: operand(g.x, undefined, subject),
					low: bound(g.low, at),
					high: bound(g.high, at)
				}
			case "matches":
				return {
					kind: "matches",
					x: operand(g.x, undefined, subject),
					pattern: operand(g.pattern, sourceAnchor(at), subject)
				}
		}
	}
	const pred = (p: PredSpec, subject: FieldName | undefined): PredSpec => {
		const at = p.kind === "guard" ? undefined : fieldAt(p.a, subject)
		switch (p.kind) {
			case "compare":
				return {
					kind: "compare",
					op: p.op,
					a: operand(p.a, undefined, subject),
					b: operand(p.b, at, subject)
				}
			case "between":
				return {
					kind: "between",
					a: operand(p.a, undefined, subject),
					low: operand(p.low, at, subject),
					high: operand(p.high, at, subject)
				}
			case "in":
				return {
					kind: "in",
					a: operand(p.a, undefined, subject),
					values: Arr.map(p.values, (v) => lit(v, at))
				}
			case "guard":
				return { kind: "guard", guard: guard(p.guard, subject) }
		}
	}
	const term = (t: TermSpec, subject: FieldName | undefined): TermSpec => {
		switch (t.kind) {
			case "apply": {
				const [first, ...rest] = t.args
				const at = t.fn === "round" || t.fn === "trunc" ? "int" : fieldAt(first, subject)
				return {
					kind: "apply",
					fn: t.fn,
					args: [
						operand(first, undefined, subject),
						...Arr.map(rest, (o) => (t.fn === "translate" ? o : operand(o, at, subject)))
					]
				}
			}
			case "cast":
				return { kind: "cast", x: operand(t.x, undefined, subject), to: t.to }
			case "endpoint":
				return { kind: "endpoint", fn: t.fn, s: operand(t.s, undefined, subject) }
			case "cond":
				return {
					kind: "cond",
					p: pred(t.p, subject),
					whenTrue: operand(t.whenTrue, undefined, subject),
					otherwise: operand(t.otherwise, fieldAt(t.whenTrue, subject), subject)
				}
			case "when":
				return {
					kind: "when",
					guard: guard(t.guard, subject),
					body: term(t.body, fieldAt(t.guard.x, subject)),
					otherwise: operand(
						t.otherwise,
						fieldAt(branchOperand(t.body, t.guard.x), subject),
						subject
					)
				}
		}
	}
	const read = ((): CaseSpec => {
		switch (spec.kind) {
			case "term":
				return { kind: "term", term: term(spec.term, undefined) }
			case "predicate":
				return { kind: "predicate", pred: pred(spec.pred, undefined) }
			case "aggregate":
				return { kind: "aggregate", fn: spec.fn, of: operand(spec.of, undefined, undefined) }
			case "value":
			case "member":
			case "bytes":
			case "digest":
			case "closed":
			case "lexical":
				return spec
		}
	})()
	return Arr.isReadonlyArrayNonEmpty(notes) || Arr.isReadonlyArrayNonEmpty(strict)
		? Option.some({
				spec: read,
				note: Option.getOrElse(Arr.head(notes), () => engineDecides.literal),
				strict: Arr.isReadonlyArrayNonEmpty(strict)
			})
		: Option.none()
}

/** One drawn case: its source lines, the engine's verdict, the names it imports and what it reached. */
interface ComputeCase {
	readonly spec: CaseSpec
	readonly expression: string
	readonly fields: ReadonlySet<FieldName>
	/** The columns of Heads it reads through a query's heading, which its rule matches. */
	readonly columns: ReadonlyArray<HeadColumn>
	readonly verdict: Verdict
	readonly uses: ReadonlySet<Imported>
	readonly notes: ReadonlySet<ComputeNote>
}

/** A drawn case and the constructs its drawing reached. */
interface Drawn {
	readonly spec: CaseSpec
	readonly reached: ReadonlySet<ComputeFeature>
}

/** The columns of Heads a case reads through a query's heading, each once. */
const headColumnsOf = (spec: CaseSpec): ReadonlyArray<HeadColumn> =>
	Arr.dedupe(Arr.flatMap(operandsOf(spec), (o) => (o.kind === "heading" ? [o.column] : [])))

/** The operands a case reads, at every depth. */
const operandsOf = (spec: CaseSpec): ReadonlyArray<Operand> => {
	const ofTerm = (t: TermSpec): ReadonlyArray<Operand> => {
		switch (t.kind) {
			case "apply":
				return Arr.flatMap(t.args, ofOperand)
			case "cast":
				return ofOperand(t.x)
			case "endpoint":
				return ofOperand(t.s)
			case "cond":
				return [...ofPred(t.p), ...ofOperand(t.whenTrue), ...ofOperand(t.otherwise)]
			case "when":
				return [...ofGuard(t.guard), ...ofTerm(t.body), ...ofOperand(t.otherwise)]
		}
	}
	const ofOperand = (o: Operand): ReadonlyArray<Operand> =>
		o.kind === "term" ? [o, ...ofTerm(o.term)] : [o]
	const ofGuard = (g: GuardSpec): ReadonlyArray<Operand> =>
		g.kind === "matches" ? [...ofOperand(g.x), ...ofOperand(g.pattern)] : ofOperand(g.x)
	const ofPred = (p: PredSpec): ReadonlyArray<Operand> => {
		switch (p.kind) {
			case "compare":
				return [...ofOperand(p.a), ...ofOperand(p.b)]
			case "between":
				return [...ofOperand(p.a), ...ofOperand(p.low), ...ofOperand(p.high)]
			case "in":
				return ofOperand(p.a)
			case "guard":
				return ofGuard(p.guard)
		}
	}
	switch (spec.kind) {
		case "term":
			return ofTerm(spec.term)
		case "predicate":
			return ofPred(spec.pred)
		case "aggregate":
			return ofOperand(spec.of)
		case "value":
		case "member":
		case "bytes":
		case "digest":
		case "closed":
		case "lexical":
			return []
	}
}

/** What the program infers of an admitted case, as the engine typed it. */
const inferencesOf = (spec: CaseSpec, admitted: Admitted): ReadonlyArray<Inference> => {
	const operands = operandsOf(spec)
	const domainOperand = Arr.some(operands, (o) => {
		const field = fieldOf(o)
		return field !== undefined && domainTyped.has(field)
	})
	const term = admitted.term
	const guardedBody =
		spec.kind === "term" && spec.term.kind === "when"
			? spec.term.body.kind === "cast" ||
				(spec.term.body.kind === "apply" && Arr.contains(partialFns, spec.term.body.fn))
			: false
	const guardedParam =
		spec.kind === "term" && spec.term.kind === "when" && spec.term.guard.x.kind === "param"
	const provedFact =
		spec.kind === "term" &&
		spec.term.kind === "apply" &&
		spec.term.fn === "div" &&
		Arr.some(operandsOf(spec), (o) => fieldOf(o) === "divisor")
	return [
		...(term?.sql === "exact integer" ? ["an exact integer" as const] : []),
		...(term?.sql === "exact money" ? ["exact money" as const] : []),
		...(term !== undefined && Str.startsWith("DomainOf<")(term.type)
			? ["a domain kept" as const]
			: []),
		...(term !== undefined && domainOperand && !Str.startsWith("DomainOf<")(term.type)
			? ["a domain dropped" as const]
			: []),
		...(guardedBody ? ["a guarded partial operation" as const] : []),
		...(guardedParam ? ["a guarded parameter" as const] : []),
		...(provedFact ? ["a domain's proved fact" as const] : []),
		...(Arr.isReadonlyArrayNonEmpty(admitted.params) ? ["a parameter typed" as const] : [])
	]
}

const caseOf = ({ spec, reached }: Drawn): ComputeCase => {
	const rendering = new Rendering()
	const expression = expressionOf(rendering, spec)
	const uses = new Set<Imported>()
	const verdict = verdictOf(spec, rendering.fields, uses)
	const notes = new Set<ComputeNote>(reached)
	if (Arr.isReadonlyArrayNonEmpty(headColumnsOf(spec))) {
		notes.add(headingNote)
	}
	for (const note of byteNotesOf(spec, verdict)) {
		notes.add(note)
	}
	for (const note of digestNotesOf(spec, verdict)) {
		notes.add(note)
	}
	for (const note of mapNotesOf(spec, verdict)) {
		notes.add(note)
	}
	for (const note of capturedNotesOf(spec, verdict)) {
		notes.add(note)
	}
	for (const note of domainNotesOf(spec, verdict)) {
		notes.add(note)
	}
	for (const note of familyNotesOf(spec, verdict)) {
		notes.add(note)
	}
	switch (verdict.kind) {
		case "admitted":
			notes.add("admitted")
			for (const inference of inferencesOf(spec, verdict.admitted)) {
				notes.add(inference)
			}
			break
		case "decided":
			notes.add("admitted")
			notes.add(verdict.note)
			break
		case "contested":
			notes.add(contestedNote)
			notes.add("refused")
			notes.add(
				verdict.claim.kind === "refusal"
					? refusalNotes[verdict.claim.refusal]
					: "refused: structurally"
			)
			break
		case "refused":
			notes.add("refused")
			notes.add(
				verdict.claim.kind === "refusal"
					? refusalNotes[verdict.claim.refusal]
					: "refused: structurally"
			)
			break
	}
	if (Str.includes("Bit.of(")(expression)) {
		uses.add("Bit")
	}
	if (rendering.lexical || spec.kind === "lexical") {
		uses.add("lexicalForm")
	}
	if (spec.kind === "bytes") {
		uses.add("bytes")
	}
	if (spec.kind === "closed") {
		uses.add("closed")
	}
	if (Str.includes(widened.text)(expression)) {
		uses.add("widened")
	}
	if (Str.includes("Numeric.")(expression)) {
		uses.add("Numeric")
	}
	if (Str.includes("Money.")(expression)) {
		uses.add("Money")
	}
	return {
		spec,
		expression,
		fields: rendering.fields,
		columns: headColumnsOf(spec),
		verdict,
		uses,
		notes
	}
}

/** A case's one expression, which its directive, where it is refused, stands above. */
const expressionOf = (rendering: Rendering, spec: CaseSpec): string => {
	switch (spec.kind) {
		case "term":
			return rendering.term(spec.term)
		case "predicate":
			return rendering.pred(spec.pred)
		case "aggregate":
			return rendering.aggregate(spec.fn, spec.of)
		case "value":
			return `${spec.ctor}(${spec.lit.text})`
		case "bytes":
			return bytesSchemaText(spec)
		case "digest":
			return digestSchemaText(spec)
		case "closed":
			return closedSchemaText(spec)
		case "lexical":
			return `lexicalForm(Cell.fields.${spec.field})`
		case "member":
			return spec.holder === "catalogue"
				? spec.name
				: spec.holder === "Numeric"
					? `x.${spec.name}`
					: `x.parts.${spec.name}`
	}
}

/** A field of Cell as an operand. */
const cellAt = (field: FieldName): Operand => ({ kind: "field", field })

/**
 * The JavaScript value a drawn case writes as `text`, the very value it holds: of the dictionary (lits), of a translate's
 * maps (maps), or a bigint a CASE stands beside an exact branch (exactLiterals).
 */
const litAt = (text: string): Lit =>
	Option.getOrThrowWith(
		Arr.findFirst([...lits, ...maps, ...exactLiterals], (l) => l.text === text),
		() => new Error(`the dictionary holds no ${text}`)
	)

/** A JavaScript value of the dictionary as an operand. */
const literalAt = (text: string): Operand => ({ kind: "literal", lit: litAt(text) })

/** A typed constant of a field, its value the dictionary's `text`. */
const typedAt = (field: FieldName, text: string): Operand => ({
	kind: "typed",
	field,
	lit: litAt(text)
})

/** The case's one parameter, of a field's type. */
const paramAt = (field: FieldName): Operand => ({ kind: "param", name: "p0", field })

/** An operation applied to its operands, as a term. */
const appliedTo = (fn: ApplyFn, ...args: Arr.NonEmptyReadonlyArray<Operand>): TermSpec => ({
	kind: "apply",
	fn,
	args
})

/** A term as an operand. */
const termAt = (term: TermSpec): Operand => ({ kind: "term", term })

/** A case of one term. */
const termCase = (term: TermSpec): CaseSpec => ({ kind: "term", term })

/** A case of one predicate. */
const predCase = (pred: PredSpec): CaseSpec => ({ kind: "predicate", pred })

/** A case of a guard used as a predicate. */
const guardCase = (guard: GuardSpec): CaseSpec => predCase({ kind: "guard", guard })

/** A comparison of two operands, as a case. */
const comparedCase = (op: Compare, a: Operand, b: Operand): CaseSpec =>
	predCase({ kind: "compare", op, a, b })

/** A case constructed to reach a situation: its spec, and the constructs it is built of. */
const aimAt = (spec: CaseSpec, ...reached: ReadonlyArray<ComputeFeature>): Drawn => ({
	spec,
	reached: new Set(reached)
})

/** An operation over `args`, a case reaching the operation. */
const applyAim = (fn: ApplyFn, ...args: Arr.NonEmptyReadonlyArray<Operand>): Drawn =>
	aimAt(termCase(appliedTo(fn, ...args)), fn)

/** A comparison, a case reaching it. */
const compareAim = (op: Compare, a: Operand, b: Operand): Drawn => aimAt(comparedCase(op, a, b), op)

/** A guard over its subject, used as a predicate, a case reaching the guard. */
const testAim = (test: Test, x: Operand): Drawn => aimAt(guardCase({ kind: "test", test, x }), test)

/** An aggregate over its operand, a case reaching it. */
const aggregateAim = (fn: AggregateFn, of: Operand): Drawn =>
	aimAt({ kind: "aggregate", fn, of }, fn)

/** A range's endpoint or width read into a field, a case reaching it. */
const endpointAim = (fn: "lower" | "upper" | "width", s: Operand): Drawn =>
	aimAt(termCase({ kind: "endpoint", fn, s }), fn)

/** A cast of an operand into a field's type, as a term. */
const castTerm = (x: Operand, to: FieldName): TermSpec => ({ kind: "cast", x, to })

/** A when whose guard is `guard`, its branch `body` and its otherwise `otherwise`, as a term. */
const whenOf = (guard: GuardSpec, body: TermSpec, otherwise: Operand): TermSpec => ({
	kind: "when",
	guard,
	body,
	otherwise
})

/** A guard testing a subject. */
const tested = (test: Test, x: Operand): GuardSpec => ({ kind: "test", test, x })

/** The guarded subject, as a when's branch reads it. */
const subjectRead: Operand = { kind: "guarded" }

/**
 * An equality of a field with the case's parameter of its type, a condition that types nothing: never of the field with
 * itself, which the engine refuses as true of every row (oneOperand).
 */
const paramEquality = (field: FieldName): PredSpec => ({
	kind: "compare",
	op: "eq",
	a: cellAt(field),
	b: paramAt(field)
})

/** The exact integer a smallint's sum with itself is, of 6 digits. */
const smallSum: Operand = termAt(appliedTo("add", cellAt("small"), cellAt("small")))

/**
 * The case each construct is admitted in, by construction: an operation over operands of the family it is defined over
 * (a partial operation's precondition proved: a divisor that declares nonzero, a constant radicand or power's base, a
 * when's guard), a cast, an endpoint and a width read from a range into its endpoint's type, a CASE over one type, each
 * guard and comparison over a type it is defined over, a field compared with a parameter of its type, never with itself
 * (oneOperand), each aggregate over an integer, each host value of its own type, each member its holder has, and each
 * operand's kind standing where its operation takes it, an other operand a field of the first's family, itself among
 * them, as kinOf draws one. A decided case, which the types admit and the engine decides, is admitted as the agreement
 * reads it.
 */
const admittedAims: { readonly [F in Exclude<ComputeFeature, "literal first">]: Drawn } = {
	neg: applyAim("neg", cellAt("int")),
	abs: applyAim("abs", cellAt("dbl")),
	sign: applyAim("sign", cellAt("dec")),
	sqrt: applyAim("sqrt", cellAt("dbl")),
	ceil: applyAim("ceil", cellAt("dec")),
	floor: applyAim("floor", cellAt("dec")),
	round: applyAim("round", cellAt("dec"), literalAt("0")),
	trunc: applyAim("trunc", cellAt("dec"), literalAt("0")),
	minScale: aimAt(
		termCase(
			whenOf(tested("isFinite", cellAt("dec")), appliedTo("minScale", subjectRead), cellAt("int"))
		),
		"minScale",
		"when",
		"isFinite"
	),
	base: applyAim("base", cellAt("int")),
	charLength: applyAim("charLength", cellAt("body")),
	octetLength: applyAim("octetLength", cellAt("body")),
	lowerAscii: applyAim("lowerAscii", cellAt("body")),
	replaceWhitespace: applyAim("replaceWhitespace", cellAt("word")),
	collapse: applyAim("collapse", cellAt("word")),
	cardinality: applyAim("cardinality", cellAt("tones")),
	singleton: applyAim("singleton", cellAt("hue")),
	add: applyAim("add", cellAt("int"), literalAt("-1")),
	sub: applyAim("sub", cellAt("big"), cellAt("big")),
	mul: applyAim("mul", cellAt("big"), cellAt("big")),
	div: applyAim("div", cellAt("int"), literalAt("-1")),
	mod: applyAim("mod", cellAt("divisor"), cellAt("divisor")),
	quot: applyAim("quot", cellAt("dec"), typedAt("dec", "2n")),
	gcd: applyAim("gcd", cellAt("dec"), cellAt("dec")),
	lcm: applyAim("lcm", cellAt("big"), cellAt("big")),
	power: applyAim("power", typedAt("rate", "1n"), cellAt("rate")),
	least: applyAim("least", cellAt("int"), cellAt("int")),
	greatest: applyAim("greatest", cellAt("body"), cellAt("body")),
	concat: applyAim("concat", cellAt("text"), cellAt("text")),
	startsWith: applyAim("startsWith", cellAt("text"), cellAt("text")),
	endsWith: applyAim("endsWith", cellAt("text"), cellAt("text")),
	cosineDistance: applyAim("cosineDistance", cellAt("wide"), cellAt("wide")),
	union: applyAim("union", cellAt("tones"), cellAt("tones")),
	intersection: applyAim("intersection", cellAt("tones"), cellAt("tones")),
	difference: applyAim("difference", cellAt("tones"), cellAt("tones")),
	subset: applyAim("subset", cellAt("tones"), cellAt("tones")),
	disjoint: applyAim("disjoint", cellAt("tones"), cellAt("tones")),
	translate: applyAim("translate", cellAt("word"), literalAt('"a"'), literalAt('"x"')),
	widthBucket: applyAim(
		"widthBucket",
		termAt(castTerm(cellAt("small"), "num")),
		typedAt("dec", '"0"'),
		typedAt("dec", "1n"),
		paramAt("int")
	),
	cast: aimAt(termCase(castTerm(cellAt("big"), "epoch")), "cast"),
	lower: endpointAim("lower", cellAt("dayRange")),
	upper: endpointAim("upper", cellAt("intRange")),
	width: endpointAim("width", cellAt("intRange")),
	cond: aimAt(
		termCase({
			kind: "cond",
			p: paramEquality("epoch"),
			whenTrue: cellAt("epoch"),
			otherwise: cellAt("epoch")
		}),
		"cond",
		"eq"
	),
	when: aimAt(
		termCase(
			whenOf(
				tested("nonzero", cellAt("big")),
				appliedTo("mod", cellAt("big"), subjectRead),
				cellAt("big")
			)
		),
		"when",
		"nonzero",
		"mod"
	),
	nonzero: testAim("nonzero", cellAt("dbl")),
	nonnegative: testAim("nonnegative", cellAt("dec")),
	positive: testAim("positive", cellAt("big")),
	isFinite: testAim("isFinite", cellAt("dec")),
	within: aimAt(
		guardCase({ kind: "within", x: cellAt("dbl"), low: litAt("-1"), high: litAt("7") }),
		"within"
	),
	matches: aimAt(
		guardCase({ kind: "matches", x: cellAt("word"), pattern: { kind: "lexical", field: "int" } }),
		"matches"
	),
	eq: compareAim("eq", cellAt("int"), paramAt("int")),
	ne: compareAim("ne", cellAt("hue"), paramAt("hue")),
	lt: compareAim("lt", cellAt("day"), paramAt("day")),
	le: compareAim("le", cellAt("dbl"), literalAt("-1")),
	gt: compareAim("gt", cellAt("rate"), paramAt("rate")),
	ge: compareAim("ge", cellAt("dec"), paramAt("dec")),
	between: aimAt(
		predCase({ kind: "between", a: cellAt("real"), low: literalAt("0.5"), high: literalAt("7") }),
		"between"
	),
	in: aimAt(predCase({ kind: "in", a: cellAt("dbl"), values: [litAt("0")] }), "in"),
	sum: aggregateAim("sum", cellAt("int")),
	mean: aggregateAim("mean", cellAt("big")),
	min: aggregateAim("min", cellAt("big")),
	max: aggregateAim("max", cellAt("int")),
	"Numeric.of": aimAt({ kind: "value", ctor: "Numeric.of", lit: litAt("1n") }, "Numeric.of"),
	"Money.of": aimAt({ kind: "value", ctor: "Money.of", lit: litAt("2n") }, "Money.of"),
	"catalogue member": aimAt(
		{ kind: "member", holder: "catalogue", name: "Num.abs" },
		"catalogue member"
	),
	"Numeric member": aimAt({ kind: "member", holder: "Numeric", name: "text" }, "Numeric member"),
	"parts member": aimAt({ kind: "member", holder: "parts", name: "kind" }, "parts member"),
	"byte guard": aimAt(
		{ kind: "bytes", text: "word", target: 8, guard: { kind: "within", low: 1, high: 8 } },
		"byte guard"
	),
	digest: aimAt({ kind: "digest", operand: "content" }, "digest"),
	"closed read": aimAt(
		{
			kind: "closed",
			value: { kind: "operand", x: { read: "closed", field: "int" } },
			to: "big",
			guard: { kind: "none" }
		},
		"closed read"
	),
	"lexical form": aimAt({ kind: "lexical", field: "dec" }, "lexical form"),
	"foreign operand": aimAt(termCase(appliedTo("base", cellAt("day"))), "base", "foreign operand"),
	"same operand": aimAt(
		termCase(appliedTo("sub", cellAt("big"), cellAt("big"))),
		"sub",
		"same operand"
	),
	"param operand": aimAt(
		{ kind: "aggregate", fn: "sum", of: paramAt("int") },
		"sum",
		"param operand"
	),
	"literal operand": aimAt(
		termCase(appliedTo("add", cellAt("int"), literalAt("-1"))),
		"add",
		"literal operand"
	),
	"typed operand": aimAt(
		{ kind: "aggregate", fn: "sum", of: typedAt("int", "0") },
		"sum",
		"typed operand"
	),
	"other operand": aimAt(
		termCase(appliedTo("sub", cellAt("money"), cellAt("money"))),
		"sub",
		"other operand"
	),
	"computed operand": aimAt(
		{ kind: "aggregate", fn: "max", of: termAt(appliedTo("round", cellAt("dec"), literalAt("0"))) },
		"max",
		"round",
		"computed operand"
	),
	"based operand": aimAt(
		termCase(appliedTo("mul", cellAt("big"), termAt(appliedTo("base", cellAt("epoch"))))),
		"mul",
		"base",
		"based operand"
	)
}

/**
 * The case each construct is refused in, by construction: an operation over operands of a family it is not defined
 * over, or a partial operation whose precondition nothing proves, a literal standing first, a cast PostgreSQL does not
 * define, an endpoint read into another type, each guard over a type it is not defined over, a comparison of two
 * types that never meet, an aggregate over a type it has none over, each host value of a value its constructor
 * refuses, each member its holder lacks, and each operand's kind standing where its operation refuses it.
 */
const refusedAims: { readonly [F in Exclude<ComputeFeature, "byte guard" | "digest">]: Drawn } = {
	neg: applyAim("neg", cellAt("money")),
	abs: applyAim("abs", cellAt("money")),
	sign: applyAim("sign", cellAt("text")),
	sqrt: applyAim("sqrt", cellAt("dec")),
	ceil: applyAim("ceil", cellAt("epoch")),
	floor: applyAim("floor", cellAt("dbl")),
	round: applyAim("round", cellAt("word"), literalAt("0")),
	trunc: applyAim("trunc", cellAt("big"), literalAt("0")),
	minScale: applyAim("minScale", cellAt("dec")),
	base: applyAim("base", cellAt("tones")),
	charLength: applyAim("charLength", cellAt("id")),
	octetLength: applyAim("octetLength", cellAt("big")),
	lowerAscii: applyAim("lowerAscii", cellAt("id")),
	replaceWhitespace: applyAim("replaceWhitespace", cellAt("big")),
	collapse: applyAim("collapse", cellAt("big")),
	cardinality: applyAim("cardinality", cellAt("body")),
	singleton: applyAim("singleton", cellAt("dbl")),
	add: applyAim("add", cellAt("big"), cellAt("word")),
	sub: applyAim("sub", cellAt("big"), cellAt("word")),
	mul: applyAim("mul", cellAt("big"), cellAt("word")),
	div: applyAim("div", cellAt("int"), cellAt("int")),
	mod: applyAim("mod", cellAt("dbl"), cellAt("dbl")),
	quot: applyAim("quot", cellAt("dec"), cellAt("dec")),
	gcd: applyAim("gcd", cellAt("big"), cellAt("word")),
	lcm: applyAim("lcm", cellAt("int"), literalAt("7")),
	power: applyAim("power", cellAt("dec"), cellAt("dec")),
	least: applyAim("least", cellAt("int"), cellAt("hue")),
	greatest: applyAim("greatest", cellAt("int"), cellAt("hue")),
	concat: applyAim("concat", cellAt("id"), cellAt("id")),
	startsWith: applyAim("startsWith", cellAt("int"), cellAt("int")),
	endsWith: applyAim("endsWith", cellAt("int"), cellAt("int")),
	cosineDistance: applyAim("cosineDistance", cellAt("vec"), literalAt("2n")),
	union: applyAim("union", cellAt("tones"), cellAt("day")),
	intersection: applyAim("intersection", cellAt("tones"), cellAt("day")),
	difference: applyAim("difference", cellAt("tones"), cellAt("day")),
	subset: applyAim("subset", cellAt("tones"), cellAt("day")),
	disjoint: applyAim("disjoint", cellAt("small"), cellAt("day")),
	translate: applyAim("translate", cellAt("text"), literalAt("7"), literalAt("2n")),
	widthBucket: applyAim("widthBucket", cellAt("dec"), cellAt("dec"), cellAt("dec"), paramAt("int")),
	cast: aimAt(termCase(castTerm(cellAt("dbl"), "day")), "cast"),
	lower: endpointAim("lower", cellAt("dec")),
	upper: endpointAim("upper", cellAt("body")),
	width: endpointAim("width", cellAt("big")),
	cond: aimAt(
		termCase({
			kind: "cond",
			p: paramEquality("int"),
			whenTrue: cellAt("int"),
			otherwise: cellAt("tones")
		}),
		"cond",
		"eq"
	),
	when: aimAt(
		termCase(
			whenOf(tested("nonzero", cellAt("big")), castTerm(subjectRead, "text"), cellAt("text"))
		),
		"when",
		"nonzero",
		"cast"
	),
	nonzero: testAim("nonzero", cellAt("day")),
	nonnegative: testAim("nonnegative", cellAt("text")),
	positive: testAim("positive", cellAt("day")),
	isFinite: testAim("isFinite", cellAt("int")),
	within: aimAt(
		guardCase({ kind: "within", x: cellAt("cents"), low: litAt("-1n"), high: litAt("2n") }),
		"within"
	),
	matches: aimAt(
		guardCase({ kind: "matches", x: cellAt("body"), pattern: literalAt("7") }),
		"matches"
	),
	eq: compareAim("eq", cellAt("big"), cellAt("small")),
	ne: compareAim("ne", cellAt("big"), cellAt("vec")),
	lt: compareAim("lt", cellAt("int"), cellAt("hue")),
	le: compareAim("le", cellAt("small"), cellAt("big")),
	gt: compareAim("gt", cellAt("big"), cellAt("wide")),
	ge: compareAim("ge", cellAt("epoch"), cellAt("rate")),
	between: aimAt(
		predCase({ kind: "between", a: cellAt("money"), low: literalAt("1n"), high: paramAt("money") }),
		"between"
	),
	in: aimAt(
		predCase({ kind: "in", a: literalAt("-1"), values: [litAt("-1")] }),
		"in",
		"literal first"
	),
	sum: aggregateAim("sum", cellAt("day")),
	mean: aggregateAim("mean", cellAt("day")),
	min: aggregateAim("min", cellAt("hue")),
	max: aggregateAim("max", cellAt("day")),
	"Numeric.of": aimAt({ kind: "value", ctor: "Numeric.of", lit: litAt("1") }, "Numeric.of"),
	"Money.of": aimAt({ kind: "value", ctor: "Money.of", lit: litAt("0") }, "Money.of"),
	"catalogue member": aimAt(
		{ kind: "member", holder: "catalogue", name: "Num.scale" },
		"catalogue member"
	),
	"Numeric member": aimAt({ kind: "member", holder: "Numeric", name: "scale" }, "Numeric member"),
	"parts member": aimAt({ kind: "member", holder: "parts", name: "minScale" }, "parts member"),
	"literal first": aimAt(
		{ kind: "aggregate", fn: "max", of: literalAt("1") },
		"max",
		"literal first"
	),
	"closed read": aimAt(
		{
			kind: "closed",
			value: { kind: "operand", x: { read: "closed", field: "dec" } },
			to: "big",
			guard: { kind: "none" }
		},
		"closed read"
	),
	"lexical form": aimAt({ kind: "lexical", field: "id" }, "lexical form"),
	"foreign operand": aimAt(termCase(appliedTo("neg", cellAt("text"))), "neg", "foreign operand"),
	"same operand": aimAt(
		termCase(appliedTo("quot", cellAt("big"), cellAt("big"))),
		"quot",
		"same operand"
	),
	"param operand": aimAt(
		{ kind: "aggregate", fn: "min", of: paramAt("hue") },
		"min",
		"param operand"
	),
	"literal operand": aimAt(
		termCase(appliedTo("lcm", cellAt("int"), literalAt("7"))),
		"lcm",
		"literal operand"
	),
	"typed operand": aimAt(
		{ kind: "aggregate", fn: "sum", of: typedAt("vec", "0") },
		"sum",
		"typed operand"
	),
	"other operand": aimAt(
		termCase(appliedTo("concat", cellAt("text"), cellAt("id"))),
		"concat",
		"other operand"
	),
	"computed operand": aimAt(
		{ kind: "aggregate", fn: "sum", of: termAt(appliedTo("lowerAscii", cellAt("text"))) },
		"sum",
		"lowerAscii",
		"computed operand"
	),
	"based operand": aimAt(
		termCase(appliedTo("add", cellAt("id"), termAt(appliedTo("base", cellAt("id"))))),
		"add",
		"base",
		"based operand"
	)
}

/** The notes an aim reaches beside its constructs, each a situation the drawn agreement requires. */
type AimedNote =
	| "admitted"
	| "refused"
	| "refused: structurally"
	| (typeof computeRefusals)[number]
	| Inference
	| (typeof computeDecided)[number]
	| (typeof exactLiteralNotes)[number]
	| DomainNote
	| ContestedNote

/**
 * The case each note is reached in, by construction: a verdict of either kind and a structural refusal; each Refusal
 * at the operation whose precondition, cast or order it names, a boolean literal's at the comparison it stands in;
 * each inference at an operation it is typed by; each decision at the construct the engine decides it of; a bigint
 * literal beside a smallint's exact sum, of 1 and of 16 digits; and a constant of Rate its domain refuses at a square root, a power and a quotient, and at a square root
 * whose precondition it lacks too, which both refuse for different reasons.
 */
const noteAims: { readonly [N in AimedNote]: Drawn } = {
	admitted: admittedAims.neg,
	refused: refusedAims.neg,
	"refused: structurally": refusedAims["lexical form"],
	"refused: a divisor": refusedAims.div,
	"refused: a radicand": refusedAims.sqrt,
	"refused: a finite value": aimAt(termCase(castTerm(cellAt("rate"), "small")), "cast"),
	"refused: a power": refusedAims.power,
	"refused: a cast": refusedAims.cast,
	"refused: a literal first": refusedAims["literal first"],
	"refused: no order": refusedAims.min,
	"refused: a literal pattern": aimAt(
		guardCase({ kind: "matches", x: cellAt("text"), pattern: typedAt("text", "widened") }),
		"matches",
		"typed operand"
	),
	"refused: a boolean literal": compareAim("eq", cellAt("flag"), literalAt("true")),
	"an exact integer": admittedAims.neg,
	"exact money": applyAim("sub", cellAt("money"), cellAt("money")),
	"a domain kept": admittedAims.cast,
	"a domain dropped": applyAim("neg", cellAt("rate")),
	"a guarded partial operation": admittedAims.when,
	"a guarded parameter": aimAt(
		termCase(
			whenOf(
				tested("nonzero", paramAt("big")),
				appliedTo("div", cellAt("big"), subjectRead),
				literalAt("0n")
			)
		),
		"when",
		"nonzero",
		"div",
		"param operand"
	),
	"a domain's proved fact": applyAim("div", cellAt("divisor"), { kind: "heading", column: "min" }),
	"a parameter typed": admittedAims["param operand"],
	"decided: a fit": aimAt(termCase(castTerm(paramAt("big"), "small")), "cast", "param operand"),
	"decided: a domain": aimAt(termCase(castTerm(cellAt("text"), "body")), "cast"),
	"decided: a lexical form": aimAt(termCase(castTerm(cellAt("word"), "day")), "cast"),
	"decided: a language": aimAt(
		{ kind: "bytes", text: "text", target: 8, guard: { kind: "none" } },
		"byte guard"
	),
	"decided: a power's range": applyAim(
		"power",
		typedAt("dbl", "1"),
		termAt(appliedTo("base", cellAt("dbl")))
	),
	"decided: a text function's place": admittedAims.charLength,
	"decided: a decimal's digits": aimAt(
		{ kind: "value", ctor: "Numeric.of", lit: litAt('"x"') },
		"Numeric.of"
	),
	"decided: a pattern's values": aimAt(
		guardCase({ kind: "matches", x: cellAt("word"), pattern: cellAt("text") }),
		"matches"
	),
	"decided: a literal's value": applyAim("sqrt", typedAt("rate", "2n")),
	"decided: a number's integrality": aimAt(
		{ kind: "aggregate", fn: "max", of: typedAt("int", "0.5") },
		"max",
		"typed operand"
	),
	"a literal beside an exact branch, which fits it": aimAt(
		termCase({
			kind: "cond",
			p: paramEquality("int"),
			whenTrue: smallSum,
			otherwise: literalAt("1n")
		}),
		"cond"
	),
	"a literal beside an exact branch, wider than it": aimAt(
		termCase({
			kind: "cond",
			p: paramEquality("int"),
			whenTrue: smallSum,
			otherwise: literalAt("1000000000000000n")
		}),
		"cond"
	),
	"a radicand its domain refuses": applyAim("sqrt", typedAt("rate", "2n")),
	"a power's operand its domain refuses": applyAim("power", typedAt("rate", "2n"), paramAt("rate")),
	"a dividend its domain refuses": applyAim("quot", typedAt("rate", "-1n"), cellAt("rate")),
	"decided: a domain's value": applyAim("sqrt", typedAt("rate", "-1n"))
}

/** The case a column read through a heading is admitted and refused in: a division by Heads' min and its sum. */
const headingAims: { readonly [V in "admitted" | "refused"]: Drawn } = {
	admitted: noteAims["a domain's proved fact"],
	refused: applyAim("div", cellAt("big"), { kind: "heading", column: "sum" })
}

/**
 * Each situation the drawn agreement requires, with the case that reaches it: both verdicts and a structural refusal,
 * every Refusal the scalar catalogue names, every inference the program asserts, every construct, every decision, a
 * column read through a heading both ways, a literal beside an exact branch both ways, a constant its domain refuses at
 * each partial operation, and every construct under both verdicts but a literal first admitted, which no case is, and
 * the byte guard and the digest refused, whose casts and digests the types always admit.
 */
const computeAims: ReadonlyArray<readonly [Reached<ComputeNote>, Drawn]> = [
	["admitted", noteAims.admitted],
	["refused", noteAims.refused],
	["refused: structurally", noteAims["refused: structurally"]],
	...Arr.map(computeRefusals, (n) => [n, noteAims[n]] as const),
	...Arr.map(computeInferences, (n) => [n, noteAims[n]] as const),
	...Arr.map(
		computeFeatures,
		(f) => [f, f === "literal first" ? refusedAims[f] : admittedAims[f]] as const
	),
	...Arr.map(computeDecided, (n) => [n, noteAims[n]] as const),
	[[headingNote, "admitted"], headingAims.admitted],
	[[headingNote, "refused"], headingAims.refused],
	...Arr.map(exactLiteralNotes, (n) => [n, noteAims[n]] as const),
	...Arr.map(domainNotes, (n) => [n, noteAims[n]] as const),
	[contestedNote, noteAims[contestedNote]],
	...Arr.map(Rec.toEntries(admittedAims), ([f, aim]) => [[f, "admitted"], aim] as const),
	...Arr.map(Rec.toEntries(refusedAims), ([f, aim]) => [[f, "refused"], aim] as const)
]

/**
 * The situations the drawn cases reach: both verdicts and a structural refusal, every Refusal the scalar catalogue
 * names, every inference the program asserts, and every construct under both verdicts (computeAims). The kept cases
 * reach the rest (computeKeptRequired).
 */
export const computeSituations: ReadonlyArray<Reached<ComputeNote>> = Arr.map(
	computeAims,
	([situation]) => situation
)

/** A drawn case under a swarm over the constructs: rooted at a construct the swarm chooses. */
const drawnGen: Gen<Drawn> = (source) => {
	const d = new Drawing(source, source.draw(swarm(computeFeatures)))
	return { spec: caseOver(d), reached: d.reached }
}

/**
 * A drawn term, predicate, aggregate, host value or member read, rooted at a construct its swarm chooses, the engine's
 * verdict on it, and what it reached.
 */
const computeCases: Gen<ComputeCase> = (source) => caseOf(drawnGen(source))

/**
 * The drawn cases aimed at the required situations: a case whose turn aims at a pending situation is the case
 * constructed to reach it (computeAims), so the steered phase reaches every situation the floor left in at most as
 * many cases as there are situations; an unaimed case is drawn as the swarm chooses.
 */
export const computeAimed = steeredAtList(
	computeCases,
	Arr.map(computeAims, ([situation, aim]) => [situation, () => caseOf(aim)] as const)
)

/** The required pairs: every construct an admitted case and a refused case reach. */
export const computeReached = (c: ComputeCase): ReadonlyArray<Reached<ComputeNote>> => [
	...c.notes,
	...Arr.flatMap([...c.notes], (n): ReadonlyArray<Reached<ComputeNote>> =>
		Arr.contains(computeFeatures, n) ||
		n === headingNote ||
		Arr.contains<ComputeNote>(familyNotes, n)
			? [
					[
						n,
						c.verdict.kind === "refused" || c.verdict.kind === "contested" ? "refused" : "admitted"
					]
				]
			: []
	)
]

/**
 * The translates whose map is the widened value, so the floor reaches mapNotes by construction, whatever its draws: a
 * text parameter translated from the widened value to the digits pattern, and a word from the digits pattern to the
 * widened value, both maps of one length with every character once, which both admit, typed text.
 */
const mapKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "apply",
			fn: "translate",
			args: [
				{ kind: "param", name: "p0", field: "text" },
				{ kind: "literal", lit: widened },
				{ kind: "literal", lit: digitsPattern }
			]
		}
	},
	{
		kind: "term",
		term: {
			kind: "apply",
			fn: "translate",
			args: [
				{ kind: "field", field: "word" },
				{ kind: "literal", lit: digitsPattern },
				{ kind: "literal", lit: widened }
			]
		}
	}
]

/**
 * One digest case per digest note, so the floor reaches each by construction, whatever its draws: the pantry's
 * declaration, its digest of an Entry's bytes stored into a sha256 field, and the digest of a text, each of which both
 * admit.
 */
const digestKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "digest" }>> = [
	{ kind: "digest", operand: "content" },
	{ kind: "digest", operand: "text" }
]

/**
 * One byte guard case per byte note, so the floor reaches each by construction, whatever its draws: a word, at most
 * eight bytes, cast into eight bytes within its guard, which both admit; cast into one byte under a guard reaching
 * nine, and a body cast into one byte unguarded, each a language the engine decides while the types admit it; a
 * word stored uncast, which both admit; and a word under a guard of no bytes, which no word is within, a text of no
 * admitted value the engine decides (a byte bound's cut) while the types admit it.
 */
const bytesKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "bytes" }>> = [
	{ kind: "bytes", text: "word", target: 8, guard: { kind: "within", low: 1, high: 8 } },
	{ kind: "bytes", text: "word", target: 1, guard: { kind: "within", low: 1, high: 9 } },
	{ kind: "bytes", text: "body", target: 1, guard: { kind: "none" } },
	{ kind: "bytes", text: "word", target: 1, guard: { kind: "uncast" } },
	{ kind: "bytes", text: "word", target: 0, guard: { kind: "within", low: 0, high: 0 } }
]

/**
 * The match the engine decides by its overlap, so the floor reaches it by construction, whatever its draws: a when
 * guarded by a word, `^[a-z]{1,8}$`, matching digits, whose branch reads the word at both languages, which no text is
 * in, while the types admit it, since they read a pattern's source as a string.
 */
const overlapKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: {
				kind: "matches",
				x: { kind: "field", field: "word" },
				pattern: { kind: "literal", lit: { text: '"^[0-9]+$"', value: "^[0-9]+$" } }
			},
			body: { kind: "cast", x: { kind: "guarded" }, to: "word" },
			otherwise: { kind: "field", field: "word" }
		}
	}
]

/**
 * The when the steered phase at 0x60b58fe0 drew as its case 499 (STARCUT's run), a constant as a match's pattern:
 * Logic.when(Text.matches(cell.text, Type.literal(Cell.fields.text, "2.50")), (g) => Type.cast(g, Cell.fields.small),
 * cell.small). A constant is any text, no pattern: the engine refused it and the types admitted it, where both now
 * refuse it by one named Refusal (types/compute/scalar.ts NoLiteralPattern, scalar/compute/typing.ts patternRead).
 * Every run holds it.
 */
const literalPatternKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> =
	[
		{
			kind: "term",
			term: {
				kind: "when",
				guard: {
					kind: "matches",
					x: { kind: "field", field: "text" },
					pattern: { kind: "typed", field: "text", lit: { text: '"2.50"', value: "2.50" } }
				},
				body: { kind: "cast", x: { kind: "guarded" }, to: "small" },
				otherwise: { kind: "field", field: "small" }
			}
		}
	]

/**
 * The when the steered phase at 0x60b58fe0 drew as its case 808 (STARCUT's run), a constant as a match's pattern beside
 * a branch of a fault of its own, an addition of the guarded text to an int:
 * Logic.when(Text.matches(cell.text, Type.literal(Cell.fields.text, "2.50")), (g) => Num.add(g, cell.int), cell.int).
 * Two faults, whose order is the order a caller's faults are met: the engine refuses the constant where the match is
 * built (scalar/compute/builders.ts matches), before the branch is, so it names the pattern by its Refusal as the types
 * do, where a refusal only where the match is typed would come after the branch's own, in the engine's words, which
 * the types' Refusal, no value's nor precondition's, contradicts (verdictOf). Every run holds it.
 */
const patternFirstKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: {
				kind: "matches",
				x: { kind: "field", field: "text" },
				pattern: { kind: "typed", field: "text", lit: { text: '"2.50"', value: "2.50" } }
			},
			body: {
				kind: "apply",
				fn: "add",
				args: [{ kind: "guarded" }, { kind: "field", field: "int" }]
			},
			otherwise: { kind: "field", field: "int" }
		}
	}
]

/**
 * The when whose guard compares a numeric(10, 2) term with bounds of more digits than it holds, as the rotating stream at
 * 0x937353ea drew it as its case 101 in a generated column over a closed read:
 * Logic.when(Num.within(cell.dec, -1000000000000000n, 1000000000000000n), (g) => Type.cast(g, Cell.fields.small),
 * cell.small). The engine refuses each bound as a literal compared with the term, its digits, which no type states, so
 * the types admit it and the engine decides it: a decimal's digits. Every run holds it.
 */
const comparedKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: {
				kind: "within",
				x: { kind: "field", field: "dec" },
				low: { text: "-1000000000000000n", value: -1000000000000000n },
				high: { text: "1000000000000000n", value: 1000000000000000n }
			},
			body: { kind: "cast", x: { kind: "guarded" }, to: "small" },
			otherwise: { kind: "field", field: "small" }
		}
	}
]

/**
 * The when the run at TEST_SEED=1879254972 drew as its case 1140, so the floor reaches capturedNotes by construction,
 * whatever its draws: a power over the guarded subject whose exponent is the subject read past the parameter,
 * Logic.when(Num.nonnegative(cell.dec), (g) => Num.power(g, cell.dec), cell.dec). The guard proves g
 * nonnegative and nothing of the exponent, so both refuse the power, the base not proved nonzero nor the exponent
 * nonnegative.
 */
const capturedKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: { kind: "test", test: "nonnegative", x: { kind: "field", field: "dec" } },
			body: {
				kind: "apply",
				fn: "power",
				args: [{ kind: "guarded" }, { kind: "field", field: "dec" }]
			},
			otherwise: { kind: "field", field: "dec" }
		}
	}
]

/**
 * The program a query's head refused because the image of its translation names no domain, which the types admit:
 * a word parameter, `^[a-z]{1,8}$`, translated by a map that takes b to a, so its image is `^[ac-z]{1,8}$`, a refinement
 * no stored field declares. Every run holds it.
 */
const domainKept: ReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "apply",
			fn: "translate",
			args: [
				{ kind: "param", name: "p0", field: "word" },
				{ kind: "literal", lit: { text: '"ba"', value: "ba" } },
				{ kind: "literal", lit: { text: '"aa"', value: "aa" } }
			]
		}
	}
]

/**
 * The program whose bare literal opposite a domain's term in arithmetic the engine once read at the base, where the
 * types read it as a value of the domain, as README reads a value opposite a term: Divisor's term plus 0, which
 * Divisor refuses, so both sides refuse it, the types naming the fact it lacks. Every run holds it.
 */
const arithmeticKept: ReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "apply",
			fn: "add",
			args: [
				{ kind: "field", field: "divisor" },
				{ kind: "literal", lit: { text: "0", value: 0 } }
			]
		}
	}
]

/**
 * The when the steered phase drew as its case 2515 at its limit of 3000 (lane REDS11's run, 2026-11-29):
 * Logic.when(Num.isFinite(cell.dec), (g) => Num.minScale(g), 0.5). Its otherwise, a fractional number, stands beside
 * a least scale, an int4, where the engine reads an integer host value and refuses it, and the types read a number as
 * finite, nonzero and nonnegative, as beside an int4 field: the engine's decision of a number's integrality, read with
 * the stand-in at the field of the branch's type (standInsOf), where the agreement read the otherwise opposite no field
 * and held the engine's refusal a disagreement. Every run holds it.
 */
const integralKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: { kind: "test", test: "isFinite", x: { kind: "field", field: "dec" } },
			body: { kind: "apply", fn: "minScale", args: [{ kind: "guarded" }] },
			otherwise: { kind: "literal", lit: { text: "0.5", value: 0.5 } }
		}
	}
]

/** A float constant, Type.literal(Cell.fields.dbl, 2), finite, nonzero and nonnegative by its value. */
const doubleTwo: Operand = { kind: "typed", field: "dbl", lit: { text: "2", value: 2 } }

/** A numeric constant, Type.literal(Cell.fields.dec, "2.50"), nonzero by its value, which the types read. */
const decimalTwoFifty: Operand = {
	kind: "typed",
	field: "dec",
	lit: { text: '"2.50"', value: "2.50" }
}

/** Num.div(cell[over], Type.cast(x, Cell.fields[to])), a division by a cast (provedDivisor), a case reaching both. */
const castDivision = (over: FieldName, x: Operand, to: FieldName): Drawn =>
	aimAt(termCase(appliedTo("div", cellAt(over), termAt(castTerm(x, to)))), "div", "cast")

/**
 * The facts a cast and Type.base carry of a constant, its value's among them, as the engine keeps them, where the
 * types once dropped the value's facts or held a parse finite (types/compute/compute.ts Carried, CastKept):
 * Num.minScale over a float constant cast into cell.dec's numeric(10, 2) and over Type.base of a Rate constant, each
 * finite by the constant's value; Num.div by a cell.dec constant cast into numeric of no typmod, nonzero by its value,
 * and Num.minScale over cell.dec's 0n cast into it, finite by its value, which a conversion moving no value keeps; a float constant cast into its own float and then into an int4, finite by the value
 * a cast into its own type leaves where it was; and Num.minScale over a text constant parsed into numeric(10, 2), whose
 * result has its target's facts alone, none of them finite, so both sides refuse it. And the facts a cast keeps of a
 * divisor, where the two sides once disagreed: a cast into numeric(10, 2) keeps no constant's nonzero, since a rounding
 * at a scale no type states may reach zero, of an int2's, which the types once kept, of cell.dec's own numeric(10, 2),
 * which the engine once read as no cast, or of a Rate constant's, whose rounded value the engine once read, so both
 * sides refuse a division by each; a cast into numeric of no typmod keeps every fact of cell.dec's constant, which the
 * types once dropped, and a parameter cast into Divisor has the nonzero Divisor declares, which the types once left
 * out, so both sides admit a division by each. A drawn cast is another call's operand only as a divisor
 * (provedDivisor), so the drawn search meets no cast under Num.minScale or under another cast; the box reaches each by
 * construction. Every run holds them.
 */
const carriedKept: Arr.NonEmptyReadonlyArray<Drawn> = [
	aimAt(termCase(appliedTo("minScale", termAt(castTerm(doubleTwo, "dec")))), "minScale", "cast"),
	aimAt(
		termCase(
			appliedTo(
				"minScale",
				termAt(appliedTo("base", { kind: "typed", field: "rate", lit: { text: "0n", value: 0n } }))
			)
		),
		"minScale",
		"base"
	),
	aimAt(
		termCase(
			appliedTo("div", { kind: "field", field: "dec" }, termAt(castTerm(decimalTwoFifty, "num")))
		),
		"div",
		"cast"
	),
	aimAt(
		termCase(
			appliedTo(
				"minScale",
				termAt(castTerm({ kind: "typed", field: "dec", lit: { text: "0n", value: 0n } }, "num"))
			)
		),
		"minScale",
		"cast"
	),
	aimAt(termCase(castTerm(termAt(castTerm(doubleTwo, "dbl")), "int")), "cast"),
	aimAt(
		termCase(
			appliedTo(
				"minScale",
				termAt(castTerm({ kind: "typed", field: "text", lit: { text: '"5"', value: "5" } }, "dec"))
			)
		),
		"minScale",
		"cast"
	),
	castDivision("dec", { kind: "typed", field: "small", lit: { text: "7", value: 7 } }, "dec"),
	castDivision("dec", decimalTwoFifty, "dec"),
	castDivision(
		"dec",
		{
			kind: "typed",
			field: "rate",
			lit: { text: 'Numeric.of("0.25")', value: Numeric.of("0.25") }
		},
		"dec"
	),
	castDivision("dec", decimalTwoFifty, "num"),
	castDivision("divisor", paramAt("int"), "divisor")
]

/**
 * The CASE and the LEAST or GREATEST of an exact value beside a plain value of its family, each order: a sum's exact
 * money, Num.add(cell.money, cell.money), beside cell.money, which share no type, so both sides refuse each by
 * the family's Refusal and nothing else. The drawn search met them only where another fault stood beside them, a
 * match's constant pattern the types once admitted, which a case of one fault no longer is; the box reaches each by
 * construction. Every run holds them.
 */
const exactMoneySum: Operand = {
	kind: "term",
	term: {
		kind: "apply",
		fn: "add",
		args: [
			{ kind: "field", field: "money" },
			{ kind: "field", field: "money" }
		]
	}
}
const plainMoney: Operand = { kind: "field", field: "money" }
const positive: PredSpec = {
	kind: "compare",
	op: "gt",
	a: { kind: "field", field: "int" },
	b: { kind: "literal", lit: { text: "0", value: 0 } }
}
const familyKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: { kind: "cond", p: positive, whenTrue: exactMoneySum, otherwise: plainMoney }
	},
	{
		kind: "term",
		term: { kind: "cond", p: positive, whenTrue: plainMoney, otherwise: exactMoneySum }
	},
	{ kind: "term", term: { kind: "apply", fn: "least", args: [exactMoneySum, plainMoney] } },
	{ kind: "term", term: { kind: "apply", fn: "greatest", args: [plainMoney, exactMoneySum] } }
]

/**
 * A comparison of a literal first with a quotient of money by exact money, two faults in one case:
 * Logic.gt(0, Num.div(cell.money, Num.add(cell.money, cell.money))). The engine refuses the quotient as it builds it,
 * in its own words, typing the call (scalar/compute/typing.ts overload: no div over exact money), so it never builds
 * gt and names no FirstTerm. The types refuse the quotient at its divisor in no Refusal's words
 * (types/compute/compute.ts Divisor), its type never, beside which gt states no FirstTerm: the engine's verdict is the
 * case's (verdictOf). Every run holds it.
 */
const quotientFirstKept: Arr.NonEmptyReadonlyArray<
	Extract<CaseSpec, { readonly kind: "predicate" }>
> = [
	{
		kind: "predicate",
		pred: {
			kind: "compare",
			op: "gt",
			a: { kind: "literal", lit: { text: "0", value: 0 } },
			b: { kind: "term", term: { kind: "apply", fn: "div", args: [plainMoney, exactMoneySum] } }
		}
	}
]

/**
 * A comparison of exact money beside plain money, each first: Logic.gt(Num.add(cell.money, cell.money), cell.money)
 * and Logic.lt(cell.money, Num.add(cell.money, cell.money)). Both sides admit it: the engine widens
 * the plain operands into the exact one's carrier (scalar/compute/typing.ts comparison), so one comparison over exact
 * money is typed, where PostgreSQL has none over exact money and money apart. Every run holds it.
 */
const exactComparedKept: Arr.NonEmptyReadonlyArray<{
	readonly kind: "predicate"
	readonly pred: Extract<PredSpec, { readonly kind: "compare" }>
}> = [
	{ kind: "predicate", pred: { kind: "compare", op: "gt", a: exactMoneySum, b: plainMoney } },
	{ kind: "predicate", pred: { kind: "compare", op: "lt", a: plainMoney, b: exactMoneySum } }
]

/**
 * A boolean high bound beside a low bound of another type than the first operand's, two faults in one call:
 * Logic.between(cell.dec, cell.id, true), as the rotating stream at 0x68a0aaf5 drew it (case 849, shrunk, over
 * Num.round(cell.dec, 0)). The engine refuses the boolean of either bound before it reads a bound, and TypeScript
 * reports a call's first failing argument alone, the low bound, so the low bound states the refusal of both
 * (NoBooleanLiteral over Lo and Hi): the boolean's Refusal is the case's. Every run holds it.
 */
const booleanBoundKept: Arr.NonEmptyReadonlyArray<
	Extract<CaseSpec, { readonly kind: "predicate" }>
> = [
	{
		kind: "predicate",
		pred: {
			kind: "between",
			a: { kind: "field", field: "dec" },
			low: { kind: "field", field: "id" },
			high: { kind: "literal", lit: { text: "true", value: true } }
		}
	}
]

/**
 * A literal first and a boolean listed in a branch beside a guard's pattern source of no string, two faults in two
 * calls: Logic.when(Text.matches(cell.text, Text.pattern(0)), (g) => Logic.cond(Logic.in(0, [true]), g, g),
 * cell.text). The engine refuses the pattern as it builds the guard, before the branch, in its own words, which
 * TypeScript reports at Text.pattern in no Refusal's words, and so the first Refusal TypeScript reports is the case's
 * (verdictOf): the in's, its first failing argument's alone, the literal's FirstTerm ahead of the boolean's
 * (checkedCall). Every run holds it.
 */
const literalFirstBesideKept: Arr.NonEmptyReadonlyArray<
	Extract<CaseSpec, { readonly kind: "term" }>
> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: {
				kind: "matches",
				x: { kind: "field", field: "text" },
				pattern: { kind: "literal", lit: { text: "0", value: 0 } }
			},
			body: {
				kind: "cond",
				p: {
					kind: "in",
					a: { kind: "literal", lit: { text: "0", value: 0 } },
					values: [{ text: "true", value: true }]
				},
				whenTrue: { kind: "guarded" },
				otherwise: { kind: "guarded" }
			},
			otherwise: { kind: "field", field: "text" }
		}
	}
]

/**
 * The program the oracle once misread by standing a match's pattern constant in as "x" whatever its type, as it stood
 * in one of a text: a conditional on whether Rate matches a constant of Rate that spells no decimal, drawn at
 * TEST_SEED=1502858097. The engine refuses the constant's digits, and "x"'s too, so the oracle held the types to
 * admitting it, a decimal's digits, while they refuse a match over a subject of no text. Read at its own type
 * (readings), the constant stands in as Rate's Numeric.of("1"), and the case is refused on both sides, by the engine
 * for its subject. Every run holds it.
 */
const patternKept: ReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "cond",
			p: {
				kind: "guard",
				guard: {
					kind: "matches",
					x: { kind: "field", field: "rate" },
					pattern: {
						kind: "typed",
						field: "rate",
						lit: {
							text: '"00000000-0000-4000-8000-000000000001"',
							value: "00000000-0000-4000-8000-000000000001"
						}
					}
				}
			},
			whenTrue: { kind: "param", name: "p0", field: "divisor" },
			otherwise: { kind: "literal", lit: { text: "0.5", value: 0.5 } }
		}
	}
]

/**
 * A read of Time.wall, as the rotating stream at 0xc529d80d drew it as its case 126, a member of a namespace the
 * catalogue reads off the public compute module (catalogue), which a list here once lacked; its drawn token went stale
 * as the catalogue gained members, a member read drawing its name by its place among them (computeMembers), so the box
 * holds it by name. Every run holds it.
 */
const memberKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "member" }>> = [
	{ kind: "member", holder: "catalogue", name: spelling.wall }
]

/**
 * The lexical form of a domain, cents, which a domain has none of: the engine refuses it, Refused, as lexicalForm's type
 * refuses it (NoDomainForm), where the types once admitted any field of a parse's SQL type. The drawn space reaches it
 * among every field, and its shrunk token replays stale (OPT-E2-TYPES's at main e43dc511: 86 decisions the property
 * draws no longer), so the box holds it by construction. Every run holds it.
 */
const lexicalKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "lexical" }>> = [
	{ kind: "lexical", field: "cents" }
]

/**
 * A match's branch reading its guarded subject beside the subject's base: Logic.when(Text.matches(cell.body,
 * lexicalForm(Cell.fields.small)), (g) => Text.concat(g, Type.base(cell.body)), Type.base(cell.body)), as the rotating
 * stream at 0x8c39e046 drew it (case 175, shrunk). The branch's parameter is text of no domain, as the types type it
 * (Unbranded) and compilation does, never the subject's domain, Body, by which the builder judged the concatenation
 * where it was written. Every run holds it.
 */
const matchedBaseKept: Arr.NonEmptyReadonlyArray<Extract<CaseSpec, { readonly kind: "term" }>> = [
	{
		kind: "term",
		term: {
			kind: "when",
			guard: {
				kind: "matches",
				x: { kind: "field", field: "body" },
				pattern: { kind: "lexical", field: "small" }
			},
			body: {
				kind: "apply",
				fn: "concat",
				args: [
					{ kind: "guarded" },
					{
						kind: "term",
						term: { kind: "apply", fn: "base", args: [{ kind: "field", field: "body" }] }
					}
				]
			},
			otherwise: {
				kind: "term",
				term: { kind: "apply", fn: "base", args: [{ kind: "field", field: "body" }] }
			}
		}
	}
]

/**
 * The situations only the kept cases reach, each by construction: every byte guard situation (byteNotes) and digest
 * situation (digestNotes), a translate over a map TypeScript types as string, admitted (mapNotes), a branch reading its
 * subject outside its parameter, refused by both (capturedNotes), a match whose overlap the engine decides, a byte
 * guard no text of its subject is within, which the engine decides, a constant as a match's pattern, refused by both, a
 * domain's lexical form, refused by both, a fractional otherwise beside an int4 branch, whose integrality the engine
 * decides, and a CASE and a LEAST or GREATEST of an exact value beside a plain one of its family, refused by both.
 */
export const computeKeptRequired: Arr.NonEmptyReadonlyArray<Reached<ComputeNote>> = [
	...byteNotes,
	...digestNotes,
	...mapNotes,
	...capturedNotes,
	"decided: a match's overlap",
	"decided: a byte bound's cut",
	"refused: a literal pattern",
	"refused: a domain's lexical form",
	engineDecides.integral,
	...Arr.map(familyNotes, (n) => [n, "refused"] as const)
]

/** The cells of computeKept, minted as a dictionary in its door (test/types/compute/compute.dictionary.ts). */
export const computeKeptItems = Arr.map(
	Arr.appendAll(
		Arr.map(digestKept, (spec): Drawn => ({ spec, reached: new Set(["digest"]) })),
		[
			...Arr.map(closedKept, (spec): Drawn => ({ spec, reached: new Set(["closed read"]) })),
			...Arr.map(domainKept, (spec): Drawn => ({ spec, reached: new Set(["translate"]) })),
			...Arr.map(arithmeticKept, (spec): Drawn => ({ spec, reached: new Set(["add"]) })),
			...Arr.map(patternKept, (spec): Drawn => ({
				spec,
				reached: new Set(["cond", "matches"])
			})),
			...Arr.map(bytesKept, (spec): Drawn => ({ spec, reached: new Set(["byte guard"]) })),
			...Arr.map(overlapKept, (spec): Drawn => ({
				spec,
				reached: new Set(["when", "matches"])
			})),
			...Arr.map(literalPatternKept, (spec): Drawn => ({
				spec,
				reached: new Set(["when", "matches"])
			})),
			...Arr.map(patternFirstKept, (spec): Drawn => ({
				spec,
				reached: new Set(["when", "matches", "add"])
			})),
			...Arr.map(memberKept, (spec): Drawn => ({ spec, reached: new Set(["catalogue member"]) })),
			...Arr.map(mapKept, (spec): Drawn => ({ spec, reached: new Set(["translate"]) })),
			...Arr.map(capturedKept, (spec): Drawn => ({
				spec,
				reached: new Set(["when", "nonnegative", "power"])
			})),
			...Arr.map(comparedKept, (spec): Drawn => ({ spec, reached: new Set(["when", "within"]) })),
			...Arr.map(integralKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(["when", "isFinite", "minScale"])
			})),
			...carriedKept,
			...Arr.map(familyKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(
					spec.term.kind === "cond" ? ["cond", "add"] : ["least", "greatest", "add"]
				)
			})),
			...Arr.map(exactComparedKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>([spec.pred.op, "add"])
			})),
			...Arr.map(quotientFirstKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(["gt", "literal first", "div", "add"])
			})),
			...Arr.map(literalFirstBesideKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(["when", "matches", "cond", "in", "literal first"])
			})),
			...Arr.map(lexicalKept, (spec): Drawn => ({ spec, reached: new Set(["lexical form"]) })),
			...Arr.map(booleanBoundKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(["between"])
			})),
			...Arr.map(matchedBaseKept, (spec): Drawn => ({
				spec,
				reached: new Set<ComputeFeature>(["when", "matches", "concat", "base"])
			}))
		]
	),
	caseOf
)

/** The scalar program's prelude (test/support/programs/compute.ts), every name it reads. */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/compute.ts"))

/** The directive above a refused case's expression, which the type-test batch disarms. */
const directiveOf = (verdict: Verdict): ReadonlyArray<string> => {
	if (verdict.kind === "admitted" || verdict.kind === "decided") {
		return []
	}
	const claim = verdict.claim
	return [
		claim.kind === "refusal"
			? `\t// @ts-expect-error -- refusal: ${claim.refusal}`
			: `\t// @ts-expect-error -- refused: ${claim.why}`
	]
}

/** The parameter assertions of a query the engine admitted: its parameters' names, and each one's ParamType. */
const paramsAssertion = (q: string, params: ReadonlyArray<readonly [string, string]>): string => {
	const names = Arr.isReadonlyArrayNonEmpty(params)
		? Arr.join(
				Arr.map(params, ([n]) => jsonText(n)),
				" | "
			)
		: "never"
	const each = Arr.map(
		params,
		([n, t]) => `Expect<Equals<ParamsOf<typeof ${q}>[${jsonText(n)}], ${t}>>`
	)
	return `[${Arr.join([`Expect<Equals<keyof ParamsOf<typeof ${q}>, ${names}>>`, ...each], ", ")}]`
}

/**
 * One case's block: its expression under its directive, and, where the types admit it, its query and the assertions
 * of what the engine typed: the term's type and SQL type, and, where the engine compiled it, the head and parameters.
 */
const blockOf = (c: ComputeCase, i: number): string => {
	const directive = directiveOf(c.verdict)
	const verdict = c.verdict
	switch (c.spec.kind) {
		case "value":
			return Arr.join(
				[
					`export const t${i} =`,
					...directive,
					`\t${c.expression}`,
					...(verdict.kind === "refused" || verdict.kind === "contested"
						? []
						: [
								`export type T${i} = Expect<Equals<typeof t${i}, ${c.spec.ctor === "Numeric.of" ? "Numeric" : "Money"}>>`
							]),
					""
				],
				"\n"
			)
		case "member":
			return Arr.join(
				[
					c.spec.holder === "catalogue"
						? `export const t${i} =`
						: `export const t${i} = (x: Numeric) =>`,
					...directive,
					`\t${c.expression}`,
					""
				],
				"\n"
			)
		case "bytes":
		case "digest":
		case "closed":
		case "lexical":
			return Arr.join([`export const t${i} = () =>`, ...directive, `\t${c.expression}`, ""], "\n")
		case "term":
		case "predicate":
		case "aggregate": {
			const reads = Arr.isReadonlyArrayNonEmpty(c.columns)
			const read = identifiers(c.expression)
			const signature = `(${read.has("r") ? "r" : "_r"}: R, ${read.has("cell") ? "cell" : "_cell"}: CellVars${reads ? ", head: HeadVars" : ""})`
			const used = reads ? `t${i}(r, cell, head)` : `t${i}(r, cell)`
			const bindings = Arr.join(
				Arr.map(["id", ...Arr.filter([...c.fields], (f) => f !== "id")], (f) => `${f}: cell.${f}`),
				", "
			)
			const minted = reads
				? `const cell = v(Cell, "cell")\n\tconst head = v(Heads, "head")`
				: `const cell = v(Cell, "cell")`
			const matched = reads
				? `r.match(Cell, { ${bindings} }).match(Heads, { id: cell.id, ${Arr.join(
						Arr.map(c.columns, (col) => `${col}: head.${col}`),
						", "
					)} })`
				: `r.match(Cell, { ${bindings} })`
			const query =
				c.spec.kind === "predicate"
					? `export const q${i} = query(Cells).rule((r) => {\n\t${minted}\n\treturn ${matched}.where(${used}).find({ id: cell.id })\n})`
					: `export const q${i} = query(Cells).rule((r) => {\n\t${minted}\n\treturn ${matched}.find({ out: ${used} })\n})`
			const term =
				verdict.kind === "admitted"
					? verdict.admitted.term
					: verdict.kind === "decided"
						? verdict.term
						: undefined
			const termAssertion =
				term === undefined
					? []
					: [
							`export type T${i} = [Expect<Equals<TypeOfTerm<ReturnType<typeof t${i}>>, ${term.type}>>, Expect<Equals<SqlOfTerm<ReturnType<typeof t${i}>>, ${jsonText(term.sql)}>>]`
						]
			const compiled =
				verdict.kind !== "admitted"
					? []
					: [
							...(verdict.admitted.out === undefined
								? []
								: [
										`export type H${i} = Expect<Equals<HeadOf<typeof q${i}>, { readonly out: ${verdict.admitted.out} }>>`
									]),
							...(c.spec.kind === "aggregate" && verdict.admitted.out !== undefined
								? [
										`export type A${i} = Expect<Equals<AggregateHost<ReturnType<typeof t${i}>>, ${verdict.admitted.out}>>`
									]
								: []),
							`export type P${i} = ${paramsAssertion(`q${i}`, verdict.admitted.params)}`
						]
			return Arr.join(
				[
					`export const t${i} = ${signature} =>`,
					...directive,
					`\t${c.expression}`,
					...(verdict.kind === "refused" || verdict.kind === "contested"
						? []
						: [...termAssertion, query, ...compiled]),
					""
				],
				"\n"
			)
		}
	}
}

/**
 * The program over a batch's cases: one module, each case a block of its own. Its helpers are exported, so a batch
 * whose cases read none of them raises nothing on them.
 */
export const computeProgram = (
	cases: Arr.NonEmptyReadonlyArray<ComputeCase>,
	entry: ProgramEntry
): Program => {
	const uses = new Set(Arr.flatMap(cases, (c) => [...c.uses]))
	return [
		preludeModule(
			"index.ts",
			"// Generated by test/support/agreement/compute.ts: the scalar type/engine agreement.",
			preludeFrom(prelude, entry),
			[
				{
					owner: batchOwned,
					lines: [
						"export type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false",
						"export type Expect<T extends true> = T",
						...(uses.has("widened") ? [`declare const ${widened.text}: string`] : []),
						"export type R = Rule<typeof Cells>",
						'const cellVars = () => v(Cell, "cell")',
						"export type CellVars = ReturnType<typeof cellVars>",
						'const headVars = () => v(Heads, "head")',
						"export type HeadVars = ReturnType<typeof headVars>",
						"export type AggregateHost<X> = X extends Aggregate<infer T, never, SqlTag, unknown, unknown> ? T : never",
						""
					]
				},
				...Arr.map(cases, (c, at) => ({
					owner: caseOwned(at),
					lines: Str.split(blockOf(c, at), "\n")
				}))
			]
		)
	]
}
