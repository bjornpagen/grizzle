/** What the properties of transformed-guard.test.ts read: its spaces, models and helpers. */

import { charSet, complement } from "@bjornpagen/grizzle-text/regex/charset"
import { regexDfaMaxStates } from "@bjornpagen/grizzle-text/regex/limits"
import { buildNfa, type Nfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { sourceSet } from "@bjornpagen/grizzle-text/regex/print"
import { codePoints, codePointsText } from "@bjornpagen/grizzle-text/text"
import { defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import {
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	shuffled,
	weighted,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, Option, String as Str } from "effect"
import { SourceLoc } from "#compiler/core/loc.ts"
import { workloadExtension } from "#compiler/physical/access/extension.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { Logic, Num, Text, Type } from "#compiler/public/compute.ts"
import { bool, float8, int4, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema } from "#compiler/public/schema.ts"
import { numericText, float8Text, lexicalForm, str } from "#compiler/public/text.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { generatedField } from "#compiler/schema/relation.ts"
import { regexField, type RegexText } from "#compiler/text/field.ts"
import { analyzeText } from "#compiler/text/refinement.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTestWorkload, testCompile } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { asDrafted, compile } from "#test/support/migrate/kit.ts"
import { checkedIn } from "#test/support/policy.ts"
import { patternOver } from "#test/support/unit/text/generators.ts"
import { upTo } from "#test/support/up-to.ts"

/**
 * A guard over a transformed text proves what its language allows: `computeCore.when(computeCore.matches(T(t), P), (x) =>
 * Op(x), otherwise)` in a generated field, t any text, T a text-to-text operation (collapse, a translation by a drawn
 * map, lowerAscii, replaceWhitespace, a cast into the text's own type), P a drawn pattern, and Op a partial operation
 * over a text: parseFloat8, parseNumeric under a guard of its bytes, a cast into an integer, and a cast into a refined
 * text. Inside the branch x is T(t) restated at T's language and narrowed again by the guards it stands under, so the
 * schema compiles exactly when T's image of every text and P together lie inside Op's form.
 *
 * The oracle: language inclusion (scalar/regex/inclusion.ts) of the conjunction of P and T's image of every text, as
 * README states each (a collapse's, every collapsed text, `^(?:[^ \t\n\r]+(?: [^ \t\n\r]+)*)?$`; a translation's,
 * every text but the characters it maps away; a cast into the text's own type, every text), in Op's form, written
 * apart from the lowering's own image of the operand's pattern. A comparison past the analysis's bounds decides
 * nothing, which names them (ResourceBound), and a guard no value of the image matches types its branch by no value,
 * which the text analysis refuses (UnsupportedOperation).
 *
 * A collapse that writes its language over the term after settle, `{ ...node, nominal: collapseType(...) }`, is a type
 * error, since Lowered's type is private to settle. Run untyped, it keeps the match's narrowing here, which the branch's
 * parameter takes again where it is read (Lowering.guarded); it drops the bound a guard of the collapse's own byte count
 * gives each occurrence of it in the branch, which the byte cast's search refutes.
 */

/** The characters the forms, the maps and the guards' patterns are drawn over: digits, a sign, a point, an exponent, white space and letters. */
const alphabet: Arr.NonEmptyReadonlyArray<number> = [
	0x30, 0x31, 0x39, 0x2d, 0x2b, 0x2e, 0x65, 0x45, 0x20, 0x09, 0x0a, 0x41, 0x61, 0x78
]

/** A text-to-text operation over a text, and the pattern of its image of every text. */
type Transform =
	| { readonly kind: "collapse" }
	| { readonly kind: "translate"; readonly from: string; readonly to: string }
	| { readonly kind: "lowerAscii" }
	| { readonly kind: "replaceWhitespace" }
	| { readonly kind: "cast" }

/** A partial operation over a text, and its form: the language its operand must lie in. */
type Operation =
	| { readonly kind: "parseFloat8" }
	| { readonly kind: "parseNumeric" }
	| { readonly kind: "integer" }
	| { readonly kind: "refined"; readonly target: string }

type Route = Transform["kind"]

export type Feature = `${Route} admitted` | `${Route} refused`

const routes: Arr.NonEmptyReadonlyArray<Route> = [
	"collapse",
	"translate",
	"lowerAscii",
	"replaceWhitespace",
	"cast"
]

/** A translation's map: distinct characters of the alphabet, each to a drawn one. */
const translateGen: Gen<Transform> = (source) => {
	const from = Arr.dedupe(source.draw(array(element(alphabet), { min: 1, max: 3 })))
	const to = Arr.map(from, () => source.draw(element(alphabet)))
	return { kind: "translate", from: codePointsText(from), to: codePointsText(to) }
}

const transformGen: Gen<Transform> = weighted<Transform>([
	[3, () => ({ kind: "collapse" })],
	[2, translateGen],
	[1, () => ({ kind: "lowerAscii" })],
	[1, () => ({ kind: "replaceWhitespace" })],
	[1, () => ({ kind: "cast" })]
])

/** Refined texts a cast may target, each holding the empty text, which the branch's otherwise writes. */
const targets: Arr.NonEmptyReadonlyArray<string> = [
	"^[0-9]*$",
	"^[^ \\t\\n\\r]*$",
	"^(?:[0-9a-z]+(?: [0-9a-z]+)*)?$",
	"^[^A-Z]*$"
]

const operationGen: Gen<Operation> = weighted<Operation>([
	[2, () => ({ kind: "parseFloat8" })],
	[2, () => ({ kind: "parseNumeric" })],
	[1, () => ({ kind: "integer" })],
	[1, map(element(targets), (target): Operation => ({ kind: "refined", target }))]
])

/** The integer form a cast into int4 reads. */
const integerForm = lexicalForm(int4).source

/**
 * A guard's pattern: a drawn one over the alphabet, a form with white space either side of it, a run of digits padded
 * or not, or a form itself, so a guard proves an operation alone, with its transform's image, or not at all.
 */
const guardGen: Gen<string> = weighted([
	[4, map(patternOver(alphabet), (body) => `^(?:${body})$`)],
	[
		2,
		map(
			element([float8Text.source, numericText.source, integerForm]),
			(form) => `^[ \\t\\n]*(?:${Str.slice(1, -1)(form)})[ \\t\\n]*$`
		)
	],
	[2, element(["^ ?[0-9]+ ?$", "^[0-9]+$", "^-?[0-9]{1,4}(?:\\.[0-9]{1,3})?$", "^[0-9a-z ]*$"])],
	[1, element([float8Text.source, numericText.source, integerForm])]
])

interface Case {
	readonly transform: Transform
	readonly guard: string
	readonly operation: Operation
}

const caseGen: Gen<Case> = (source) => ({
	transform: source.draw(transformGen),
	guard: source.draw(guardGen),
	operation: source.draw(operationGen)
})

/** The characters a map takes out of every text: those of `from` that `to` does not put back. */
const mappedAway = (from: string, to: string): string =>
	Arr.join(
		Arr.filter(Array.from(from), (c) => !Str.includes(c)(to)),
		""
	)

/** A class's member for a character, escaped where the class grammar needs it. */
const classMember = (c: string): string =>
	c === "\t"
		? "\\t"
		: c === "\n"
			? "\\n"
			: c === "\r"
				? "\\r"
				: Str.includes(c)("\\]^-")
					? `\\${c}`
					: c

/** The pattern, under its flags, of T's image of every text, as README states it. */
export const imageOf = (t: Transform): { readonly source: string; readonly flags: "u" | "su" } => {
	switch (t.kind) {
		case "collapse":
			return { source: "^(?:[^ \\t\\n\\r]+(?: [^ \\t\\n\\r]+)*)?$", flags: "u" }
		case "translate": {
			const away = mappedAway(t.from, t.to)
			return away.length === 0
				? { source: "^.*$", flags: "su" }
				: { source: `^[^${Arr.join(Arr.map(Array.from(away), classMember), "")}]*$`, flags: "u" }
		}
		case "lowerAscii":
			return { source: "^[^A-Z]*$", flags: "u" }
		case "replaceWhitespace":
			return { source: "^[^\\t\\n\\r]*$", flags: "u" }
		case "cast":
			return { source: "^.*$", flags: "su" }
	}
}

/** Op's form: the pattern its operand must lie in. */
export const formOf = (op: Operation): string => {
	switch (op.kind) {
		case "parseFloat8":
			return float8Text.source
		case "parseNumeric":
			return numericText.source
		case "integer":
			return integerForm
		case "refined":
			return op.target
	}
}

export const nfaOf = (source: string, flags: "u" | "su"): Nfa =>
	buildNfa(succeeded(parsePattern(source, flags)))

const AnyText = str.regex("^.*$", "su")

/** T over the row's text. */
const transformed = (t: Transform, text: unknown): unknown => {
	switch (t.kind) {
		case "collapse":
			return computeCore.collapse(text)
		case "translate":
			return computeCore.translate(text, t.from, t.to)
		case "lowerAscii":
			return computeCore.lowerAscii(text)
		case "replaceWhitespace":
			return computeCore.replaceWhitespace(text)
		case "cast":
			return computeCore.cast(text, AnyText)
	}
}

/** A case's relation: its generated field, the guarded operation over T(t), the otherwise a value of its type. */
export const relationOf = (c: Case) =>
	relation.generated("R", { id: Id, t: AnyText }, ["id"], (r) => {
		const subject = transformed(c.transform, r.t)
		const guarded = <F extends FieldBase>(
			type: F,
			op: (x: unknown) => unknown,
			otherwise: unknown
		) =>
			generatedField(
				type,
				computeCore.when(computeCore.matches(subject, computeCore.pattern(c.guard)), op, otherwise),
				[]
			)
		switch (c.operation.kind) {
			case "parseFloat8":
				return {
					n: guarded(float8, (x) => computeCore.parseFloat8(x), computeCore.literal(float8, 0))
				}
			case "parseNumeric": {
				const yes = computeCore.literal(bool, true)
				const no = computeCore.literal(bool, false)
				return {
					n: guarded(
						bool,
						(x) =>
							computeCore.when(
								computeCore.within(computeCore.octetLength(x), 0, 16384),
								() => computeCore.cond(computeCore.ge(computeCore.parseNumeric(x), 0n), yes, no),
								no
							),
						no
					)
				}
			}
			case "integer":
				return {
					n: guarded(int4, (x) => computeCore.cast(x, int4), computeCore.literal(int4, 0))
				}
			case "refined": {
				const Target = regexField<string>(c.operation.target, [])
				return {
					n: generatedField(
						sha256,
						computeCore.sha256(
							computeCore.when(
								computeCore.matches(subject, computeCore.pattern(c.guard)),
								(x: unknown) => computeCore.cast(x, Target),
								computeCore.literal(Target, "")
							)
						),
						[]
					)
				}
			}
		}
	})

/**
 * The characters an operand's alphabet, a map and a value are drawn over: ASCII capitals and small letters, a digit,
 * XML's four white space characters, and characters of two, three and four bytes, the ideographic space among them,
 * which XML does not count as white space.
 */
const pool: Arr.NonEmptyReadonlyArray<number> = [
	0x61, 0x41, 0x5a, 0x30, 0x20, 0x09, 0x0a, 0x0d, 0xe9, 0x20ac, 0x3000, 0x1f600
]

/** XML's white space, which collapse folds: tab, LF, CR and space. */
const white: ReadonlyArray<number> = [0x09, 0x0a, 0x0d, 0x20]

/** The space a collapse joins runs with, and replaceWhitespace writes. */
const space = 0x20

/** What a concatenation appends: a string, or the operand itself. */
type Suffix =
	| { readonly kind: "literal"; readonly points: ReadonlyArray<number> }
	| { readonly kind: "operand" }

/**
 * A text-to-text operation that keeps a byte bound: collapse, a translation by its map, or a concatenation with its
 * suffix.
 */
type Step =
	| { readonly kind: "collapse" }
	| {
			readonly kind: "translate"
			readonly from: ReadonlyArray<number>
			readonly to: ReadonlyArray<number>
	  }
	| { readonly kind: "lowerAscii" }
	| { readonly kind: "replaceWhitespace" }
	| { readonly kind: "concat"; readonly suffix: Suffix }

type Translating = Extract<
	Step,
	{ readonly kind: "translate" | "lowerAscii" | "replaceWhitespace" }
>

/** A step that maps character by character: a translation, lowerAscii and replaceWhitespace. */
export const isTranslating = (step: Step): step is Translating =>
	step.kind === "translate" || step.kind === "lowerAscii" || step.kind === "replaceWhitespace"

/** The characters an operand's pattern holds: every one, or some of the pool. */
type Over =
	| { readonly kind: "every" }
	| { readonly kind: "listed"; readonly points: Arr.NonEmptyReadonlyArray<number> }

/** How many characters an operand's pattern holds: any number, or at most `chars`. */
type Count = { readonly kind: "any" } | { readonly kind: "atMost"; readonly chars: number }

/** An operand's type: `str.and(str.bytes(bytes), str.regex(P))`, P every text over its characters of its count. */
interface Operand {
	readonly bytes: number
	readonly over: Over
	readonly count: Count
}

/** The bounded texts a case casts into: every text, and a lowered, a replaced and a collapsed text's patterns. */
export const boundedTargets: Arr.NonEmptyReadonlyArray<{
	readonly source: string
	readonly flags: "u" | "su"
}> = [
	{ source: "^.*$", flags: "su" },
	{ source: "^[^A-Z]*$", flags: "u" },
	{ source: "^[^\\t\\n\\r]*$", flags: "u" },
	{ source: "^(?:[^ \\t\\n\\r]+(?: [^ \\t\\n\\r]+)*)?$", flags: "u" }
]

/**
 * A transformed text keeps the byte bound its operation proves: `generated(T, computeCore.cast(S(t), T))`, t of
 * `str.and(str.bytes(b), str.regex(P))` with P every text over the pool's characters or over every one, of at most a drawn count
 * or of any, S a chain of one or two of collapse, a translation by a drawn map (to characters of more bytes than their
 * sources among them), lowerAscii and replaceWhitespace, and T `str.and(str.bytes(n), Q)` for a drawn pattern Q, n drawn about
 * S's bound. The cast stands bare, or under a guard of S(t)'s byte count, `computeCore.when(computeCore.within(
 * computeCore.octetLength(S(t)), 0, k), () => computeCore.cast(S(t), T), "")` for k drawn about S's bound, which bounds every
 * occurrence of S(t) in its branch within k bytes, so the bound the cast reads is the lesser of S's and k. The schema
 * compiles exactly when S's language lies inside Q and that bound within n.
 *
 * The oracles, written apart from the lowering:
 * - the verdict: each step's language as README states it (a translation's, the operand's pattern with each class
 *   mapped; a collapse's, the operand's own where it holds no white space, the empty text where it holds nothing else,
 *   every text over its other characters where its count leaves no room for a space between two of them, its bounded
 *   image where its count is small enough to spell, and the collapsed texts over its other characters otherwise), and
 *   each step's bytes, a collapse's the operand's bound and a translation's the most bytes the image of a text of the
 *   operand's byte and character bounds over its pattern's characters takes, found by a dynamic program over counts
 *   of characters and bytes, each within what the step's own language bounds; language inclusion in Q decides the
 *   pattern, and the longest text of the language within the bytes, which a cast compares by automata, decides the
 *   bound.
 * - the host: the chain evaluated by hand on a text whose first step's image takes the program's most bytes, built from
 *   its choices, and on drawn values of t's type: no image takes more than the bound, a translation first takes exactly
 *   the most, and where the cast compiles every image the guard passes is of T.
 * - the installation: the chain stored uncast in T installs with a workload reading it, as generate drafts it
 *   (installsStored), whatever refinement its type states.
 *
 * Bugs the search refutes: a collapse that carries no byte bound, refused where the bound fits; a cast that compares
 * its operand's bound, not the longest text of its language within it, refused where a collapse drops what the bound
 * leaves room for; a translation that carries no byte bound, the type before this search; a translation that keeps its operand's bound under a map to wider characters,
 * admitted where a value outgrows it; a translation's bound read without the operand's character bound, refused where
 * few characters fit; a generated field cast into its term's computed type, which names no domain, refused at its
 * installation; a collapse that writes its language over the term after settle, which drops the bound a guard of its
 * byte count gives it, refused where that guard alone fits it.
 */
interface ByteCase {
	readonly operand: Operand
	readonly steps: Arr.NonEmptyReadonlyArray<Step>
	readonly target: { readonly pattern: number; readonly slack: number }
	readonly values: ReadonlyArray<ReadonlyArray<number>>
	readonly guard: BytesGuard
}

/** Where the cast stands: bare, or under a guard of its operand's byte count, at most the chain's bound plus `slack`. */
type BytesGuard = { readonly kind: "bare" } | { readonly kind: "bytes"; readonly slack: number }

type ByteRoute = Step["kind"]

export type ByteFeature =
	| `${ByteRoute} admitted`
	| `${ByteRoute} refused`
	| "a translation to wider characters"
	| "fewer characters than bytes"
	| "a refusal by the bound alone"
	| "a refusal by the pattern alone"
	| "an admission at its bound"
	| "a chain of two"
	| "an admission by a guard of its bytes alone"

const byteRoutes: Arr.NonEmptyReadonlyArray<ByteRoute> = [
	"collapse",
	"translate",
	"lowerAscii",
	"replaceWhitespace",
	"concat"
]

const stepGen: Gen<Step> = weighted<Step>([
	[2, constant<Step>({ kind: "collapse" })],
	[
		3,
		(source) => {
			const from = source.draw(shuffled(pool, { min: 1, max: 3 }))
			return { kind: "translate", from, to: Arr.map(from, () => source.draw(element(pool))) }
		}
	],
	[1, constant<Step>({ kind: "lowerAscii" })],
	[1, constant<Step>({ kind: "replaceWhitespace" })],
	[
		1,
		map(array(element(pool), { min: 0, max: 3 }), (points): Step => ({
			kind: "concat",
			suffix: { kind: "literal", points }
		}))
	],
	[1, constant<Step>({ kind: "concat", suffix: { kind: "operand" } })]
])

/**
 * The characters an operand's pattern lists: one of the pool, then others of it, each at most once, in the order drawn,
 * so the listed characters are distinct by construction.
 */
const listedGen: Gen<Arr.NonEmptyReadonlyArray<number>> = (source) => {
	const first = source.draw(element(pool))
	return [
		first,
		...source.draw(
			shuffled(
				Arr.filter(pool, (point) => point !== first),
				{ min: 0, max: pool.length - 1 }
			)
		)
	]
}

/** Drawn values of t's type, as code points, projected into its pattern (projected). */
const valuesGen = array(
	array(element([...pool, 0x62, 0xe0, 0x4e00, 0x1f601]), { min: 0, max: 16 }),
	{
		min: 0,
		max: 4
	}
)

const bytesGuardGen: Gen<BytesGuard> = weighted<BytesGuard>([
	[3, constant<BytesGuard>({ kind: "bare" })],
	[1, map(int(-3, 3), (slack): BytesGuard => ({ kind: "bytes", slack }))]
])

const byteCaseGen: Gen<ByteCase> = (source) => ({
	operand: {
		bytes: source.draw(
			weighted([
				[6, int(0, 12)],
				[1, element([255, 256, 257, 258, 259, 2587])]
			])
		),
		over: source.draw(
			weighted<Over>([
				[1, constant<Over>({ kind: "every" })],
				[3, map(listedGen, (points): Over => ({ kind: "listed", points }))]
			])
		),
		count: source.draw(
			weighted<Count>([
				[3, constant<Count>({ kind: "any" })],
				[1, map(int(1, 6), (chars): Count => ({ kind: "atMost", chars }))]
			])
		)
	},
	steps: [source.draw(stepGen), ...source.draw(array(stepGen, { min: 0, max: 1 }))],
	target: {
		pattern: source.draw(int(0, boundedTargets.length - 1)),
		slack: source.draw(int(-3, 3))
	},
	values: source.draw(valuesGen),
	guard: source.draw(bytesGuardGen)
})

/**
 * A collapse of every text, alone or after a drawn step, under a guard of its bytes 1 to 3 below its bound, cast into a
 * target whose pattern holds every collapsed text (every text, a replaced text's and a collapsed text's) with no fewer
 * bytes than the guard's and fewer than the collapse's own: a cast only the guard's bound admits.
 */
const guardAdmitsGen: Gen<ByteCase> = (source) => {
	const below = source.draw(int(1, 3))
	return {
		operand: { bytes: source.draw(int(3, 12)), over: { kind: "every" }, count: { kind: "any" } },
		steps: Arr.append(source.draw(array(stepGen, { min: 0, max: 1 })), { kind: "collapse" }),
		target: { pattern: source.draw(element([0, 2, 3])), slack: source.draw(int(0, below - 1)) },
		values: source.draw(valuesGen),
		guard: { kind: "bytes", slack: -below }
	}
}

/** Each route's one step: a collapse, a translation of `a` to itself, a lowering, a white space replacement, `|| t`. */
const stepOf = (route: ByteRoute): Step => {
	switch (route) {
		case "collapse":
			return { kind: "collapse" }
		case "translate":
			return { kind: "translate", from: [0x61], to: [0x61] }
		case "lowerAscii":
			return { kind: "lowerAscii" }
		case "replaceWhitespace":
			return { kind: "replaceWhitespace" }
		case "concat":
			return { kind: "concat", suffix: { kind: "operand" } }
	}
}

/**
 * A chain over an operand of every text of 2 to 12 bytes, bare, cast into the target of every text `slack` bytes past
 * its bound: whatever the chain's language, it lies inside every text, and its longest text within the bound is the
 * bound itself (a text of one-byte characters), so a slack of 0 or more admits it at or past its bound, and one of -1
 * refuses it by its bound alone.
 */
const everyTextCast =
	(steps: Arr.NonEmptyReadonlyArray<Step>, slack: number): Gen<ByteCase> =>
	(source) => ({
		operand: { bytes: source.draw(int(2, 12)), over: { kind: "every" }, count: { kind: "any" } },
		steps,
		target: { pattern: 0, slack },
		values: source.draw(valuesGen),
		guard: { kind: "bare" }
	})

/**
 * Each situation of the byte bound property beside the case that reaches it on every draw: each route alone, cast into
 * every text with room to spare or a byte short of its bound; `a` translated to U+1F600, four bytes for one; a lowering
 * of at most one character in four bytes; a collapse cast into the texts of no capital letter, which it keeps, with
 * room to spare; a cast at the bound; a chain of two lowerings; and a collapse only a guard of its bytes admits. The
 * situations are read off it, so none lacks its aim.
 */
const byteAims = [
	...Arr.flatMap(byteRoutes, (route) => [
		[`${route} admitted` as const, everyTextCast([stepOf(route)], 3)] as const,
		[`${route} refused` as const, everyTextCast([stepOf(route)], -1)] as const
	]),
	[
		"a translation to wider characters",
		(source) => ({
			operand: {
				bytes: source.draw(int(1, 12)),
				over: { kind: "listed", points: [0x61] },
				count: { kind: "any" }
			},
			steps: [{ kind: "translate", from: [0x61], to: [0x1f600] }],
			target: { pattern: 0, slack: source.draw(int(-3, 3)) },
			values: source.draw(valuesGen),
			guard: { kind: "bare" }
		})
	],
	[
		"fewer characters than bytes",
		(source) => ({
			operand: {
				bytes: source.draw(int(2, 12)),
				over: { kind: "every" },
				count: { kind: "atMost", chars: 1 }
			},
			steps: [{ kind: "lowerAscii" }],
			target: { pattern: 0, slack: source.draw(int(-3, 3)) },
			values: source.draw(valuesGen),
			guard: { kind: "bare" }
		})
	],
	["a refusal by the bound alone", everyTextCast([{ kind: "lowerAscii" }], -1)],
	[
		"a refusal by the pattern alone",
		(source) => ({
			operand: { bytes: source.draw(int(2, 12)), over: { kind: "every" }, count: { kind: "any" } },
			steps: [{ kind: "collapse" }],
			target: { pattern: 1, slack: 3 },
			values: source.draw(valuesGen),
			guard: { kind: "bare" }
		})
	],
	["an admission at its bound", everyTextCast([{ kind: "lowerAscii" }], 0)],
	["a chain of two", everyTextCast([{ kind: "lowerAscii" }, { kind: "lowerAscii" }], 3)],
	[["collapse admitted", "an admission by a guard of its bytes alone"], guardAdmitsGen]
] as const satisfies ReadonlyArray<readonly [Reached<ByteFeature>, Gen<ByteCase>]>

/** The byte bound property's situations, one per aim. */
export const byteSituations: ReadonlyArray<Reached<ByteFeature>> = Arr.map(byteAims, ([f]) => f)

/**
 * The byte cases, and a steered case whose turn aims at a pending situation drawn at it (byteAims), so the steered
 * phase reaches every situation in at most as many cases as there are.
 */
export const byteCaseSpace: Steered<ByteCase, ByteFeature> = steeredAtList(byteCaseGen, byteAims)

/**
 * The cast of S(t) into `Target`, bare or under the guard of S(t)'s byte count within `high` bytes, whose otherwise is
 * the empty text, which every target holds.
 */
export const castUnder = (
	guard: BytesGuard,
	term: unknown,
	high: number,
	Target: RegexText<string>
): unknown => {
	switch (guard.kind) {
		case "bare":
			return computeCore.cast(term, Target)
		case "bytes":
			return computeCore.when(
				computeCore.within(computeCore.octetLength(term), 0, high),
				() => computeCore.cast(term, Target),
				computeCore.literal(Target, "")
			)
	}
}

const capitals: Arr.NonEmptyReadonlyArray<number> = Arr.makeBy(26, (i) => 0x41 + i)

const smalls: Arr.NonEmptyReadonlyArray<number> = Arr.makeBy(26, (i) => 0x61 + i)

/** The map a translating step applies, character by character, lowerAscii's and replaceWhitespace's as README states them. */
export const mapOf = (step: Translating): ReadonlyMap<number, number> => {
	switch (step.kind) {
		case "translate":
			return new Map(Arr.zip(step.from, step.to))
		case "lowerAscii":
			return new Map(Arr.zip(capitals, smalls))
		case "replaceWhitespace":
			return new Map([
				[0x09, space],
				[0x0a, space],
				[0x0d, space]
			])
	}
}

/** A character's UTF-8 bytes, as the host encodes it. */
const widthOf = (c: number): number => new TextEncoder().encode(String.fromCodePoint(c)).length

/** A text's UTF-8 bytes, as the host encodes it. */
export const bytesOf = (text: string): number => new TextEncoder().encode(text).length

/** A set of characters the oracle reads: some listed, or every admitted one but some. */
type Points =
	| { readonly kind: "listed"; readonly points: ReadonlyArray<number> }
	| { readonly kind: "everyBut"; readonly except: ReadonlyArray<number> }

const holds = (p: Points, c: number): boolean =>
	p.kind === "listed" ? Arr.contains(p.points, c) : !Arr.contains(p.except, c)

const isNone = (p: Points): boolean => p.kind === "listed" && p.points.length === 0

/** The image of a set under a map: its characters the map leaves, and the target of each it moves. */
const mappedPoints = (p: Points, m: ReadonlyMap<number, number>): Points => {
	const moved = Arr.fromIterable(m)
	const inImage = (c: number): boolean =>
		(holds(p, c) && !m.has(c)) || Arr.some(moved, ([s, t]) => t === c && holds(p, s))
	return p.kind === "listed"
		? { kind: "listed", points: Arr.dedupe(Arr.map(p.points, (c) => m.get(c) ?? c)) }
		: {
				kind: "everyBut",
				except: Arr.filter(Arr.dedupe([...p.except, ...m.keys()]), (c) => !inImage(c))
			}
}

const withoutWhite = (p: Points): Points =>
	p.kind === "listed"
		? { kind: "listed", points: Arr.filter(p.points, (c) => !Arr.contains(white, c)) }
		: { kind: "everyBut", except: Arr.dedupe([...p.except, ...white]) }

const withPoint = (p: Points, c: number): Points =>
	p.kind === "listed"
		? { kind: "listed", points: Arr.dedupe([...p.points, c]) }
		: { kind: "everyBut", except: Arr.filter(p.except, (e) => e !== c) }

/** The most bytes a character of the set takes. */
const widest = (p: Points): number =>
	p.kind === "listed" ? Arr.reduce(p.points, 0, (w, c) => Math.max(w, widthOf(c))) : 4

/** A set as a class of grizzle's pattern grammar, as the lowering spells one (print.ts sourceSet). */
const classOf = (p: Points): string =>
	sourceSet(
		p.kind === "listed"
			? charSet(Arr.map(p.points, (c) => [c, c] as const))
			: complement(charSet(Arr.map(p.except, (c) => [c, c] as const)))
	)

/**
 * The characters a bounded collapse's text begins and ends with, one of `ends` each, around its middle: a count of at
 * most this many leaves no character between them, so a collapse of such a count is every text over its other
 * characters of that count, a space in none.
 */
const boundedEnds = 2

/**
 * A language as README states each step's: every text over a set, of its count; every collapsed text over a set, its
 * runs a `gap` apart; and a bounded collapse's, the collapsed texts over `ends`, runs a `gap` apart, of at most `chars`
 * characters, more than boundedEnds of them, the two patterns that state it together (languageSources): at most
 * `chars` characters that begin and end with one of `ends`, so its middle has room for one of `middle`, `gap` among
 * them, and the collapsed texts over `ends`.
 */
type Language =
	| { readonly kind: "free"; readonly over: Points; readonly count: Count }
	| { readonly kind: "collapsed"; readonly runs: Points; readonly gap: number }
	| {
			readonly kind: "bounded"
			readonly ends: Points
			readonly middle: Points
			readonly gap: number
			readonly chars: number
	  }

/** The empty text alone. */
const noText: Language = {
	kind: "free",
	over: { kind: "listed", points: [] },
	count: { kind: "atMost", chars: 0 }
}

/** A language's pattern under the flags "u". */
const languageSource = (l: Language): string => {
	switch (l.kind) {
		case "free":
			return isNone(l.over)
				? "^$"
				: `^${classOf(l.over)}${l.count.kind === "any" ? "*" : `{0,${l.count.chars}}`}$`
		case "collapsed":
			return `^(?:${classOf(l.runs)}+(?:${classOf({ kind: "listed", points: [l.gap] })}${classOf(l.runs)}+)*)?$`
		case "bounded":
			return `^(?:${classOf(l.ends)}(?:${classOf(l.middle)}{0,${l.chars - boundedEnds}}${classOf(l.ends)})?)?$`
	}
}

/**
 * The patterns a language is stated by under the flags "u", every one of which its texts match: its own pattern, and a
 * bounded collapse's beside it the collapsed texts over its ends, which hold no two of its gap together.
 */
export const languageSources = (l: Language): Arr.NonEmptyReadonlyArray<string> =>
	l.kind === "bounded"
		? [languageSource(l), languageSource({ kind: "collapsed", runs: l.ends, gap: l.gap })]
		: [languageSource(l)]

/** The characters a language's pattern holds, as README reads them for a translation's bytes. */
export const lettersIn = (l: Language): Points =>
	l.kind === "free" ? l.over : l.kind === "collapsed" ? withPoint(l.runs, l.gap) : l.middle

/** What a language's own pattern bounds: its characters and bytes, or nothing. */
type Own =
	| { readonly kind: "unbounded" }
	| { readonly kind: "bounded"; readonly chars: number; readonly bytes: number }

const ownBounds = (l: Language): Own => {
	switch (l.kind) {
		case "free":
			return isNone(l.over)
				? { kind: "bounded", chars: 0, bytes: 0 }
				: l.count.kind === "any"
					? { kind: "unbounded" }
					: { kind: "bounded", chars: l.count.chars, bytes: l.count.chars * widest(l.over) }
		case "collapsed":
			return { kind: "unbounded" }
		case "bounded":
			return {
				kind: "bounded",
				chars: l.chars,
				bytes: boundedEnds * widest(l.ends) + (l.chars - boundedEnds) * widest(l.middle)
			}
	}
}

/** A text type as the oracle reads it: its language, and its byte and character bounds. */
interface Typed {
	readonly language: Language
	readonly bytes: number
	readonly chars: number
}

/** A language within `bytes`, as str.bytes declares it: the tighter of its own bounds and the byte bound. */
export const typedWithin = (language: Language, bytes: number): Typed => {
	const own = ownBounds(language)
	if (own.kind === "unbounded") {
		return { language, bytes, chars: bytes }
	}
	const within = Math.min(own.bytes, bytes)
	return { language, bytes: within, chars: Math.min(own.chars, within) }
}

/**
 * A collapse's language as README states it, of a text of `t`'s type: its own where it holds no white space, the empty
 * text where it holds nothing else, every text over its other characters of its count where the count leaves no
 * character between a first and a last (boundedEnds), so that no space survives, a bounded collapse where the count is
 * bounded, and the collapsed texts over its other characters otherwise.
 */
const collapsedLanguage = (t: Typed): Language => {
	const letters = lettersIn(t.language)
	if (!Arr.some(white, (c) => holds(letters, c))) {
		return t.language
	}
	const other = withoutWhite(letters)
	if (isNone(other)) {
		return noText
	}
	if (t.chars <= boundedEnds) {
		return { kind: "free", over: other, count: { kind: "atMost", chars: t.chars } }
	}
	const bounded: Language = {
		kind: "bounded",
		ends: other,
		middle: withPoint(other, space),
		gap: space,
		chars: t.chars
	}
	return analyzeText(
		Arr.map(languageSources(bounded), (source) => ({ source, flags: "u" })),
		SourceLoc("image", [])
	).ok
		? bounded
		: { kind: "collapsed", runs: other, gap: space }
}

/** A translation's language: each class of the operand's pattern mapped. */
const translatedLanguage = (l: Language, m: ReadonlyMap<number, number>): Language => {
	switch (l.kind) {
		case "free":
			return { kind: "free", over: mappedPoints(l.over, m), count: l.count }
		case "collapsed":
			return { kind: "collapsed", runs: mappedPoints(l.runs, m), gap: m.get(l.gap) ?? l.gap }
		case "bounded":
			return {
				kind: "bounded",
				ends: mappedPoints(l.ends, m),
				middle: mappedPoints(l.middle, m),
				gap: m.get(l.gap) ?? l.gap,
				chars: l.chars
			}
	}
}

/**
 * Unmoved characters of each width, one to four bytes, which stand for every character a set of all but a few holds:
 * none is in the pool, so no map moves one and no set leaves one out.
 */
const standIns: ReadonlyArray<number> = [0x62, 0x63, 0xe0, 0xe1, 0x4e00, 0x4e01, 0x1f601, 0x1f602]

/** A kind of character of a set: the bytes it takes, the bytes its image takes, and one character of it. */
interface Kind {
	readonly bytes: number
	readonly image: number
	readonly point: number
}

/** The kinds of character of a set under a map: each listed character's, or a stand-in's and each moved one's. */
export const kindsOver = (p: Points, m: ReadonlyMap<number, number>): ReadonlyArray<Kind> =>
	Arr.dedupeWith(
		Arr.map(
			Arr.filter(p.kind === "listed" ? p.points : [...standIns, ...m.keys()], (c) => holds(p, c)),
			(c): Kind => ({ bytes: widthOf(c), image: widthOf(m.get(c) ?? c), point: c })
		),
		(a, b) => a.bytes === b.bytes && a.image === b.image
	)

/**
 * The most bytes an image takes of a text of at most `chars` characters and `bytes` bytes over `kinds`, by a dynamic
 * program over counts of characters and bytes, and a text that takes it, built from the program's choices.
 */
export const mostOf = (
	kinds: ReadonlyArray<Kind>,
	bytes: number,
	chars: number
): { readonly most: number; readonly witness: string } => {
	const rows = Math.min(chars, bytes)
	const cols = bytes + 1
	const best = new Int32Array((rows + 1) * cols)
	const at = (c: number, b: number): number => defined(best[c * cols + b])
	for (let c = 1; c <= rows; c += 1) {
		for (let b = 0; b <= bytes; b += 1) {
			let most = at(c - 1, b)
			for (const k of kinds) {
				if (k.bytes <= b) {
					most = Math.max(most, at(c - 1, b - k.bytes) + k.image)
				}
			}
			best[c * cols + b] = most
		}
	}
	const points: Array<number> = []
	let b = bytes
	for (let c = rows; c > 0; c -= 1) {
		const here = at(c, b)
		if (here === at(c - 1, b)) {
			continue
		}
		const k = defined(
			Arr.findFirst(
				kinds,
				(kind) => kind.bytes <= b && at(c - 1, b - kind.bytes) + kind.image === here
			).pipe(Option.getOrUndefined)
		)
		points.push(k.point)
		b -= k.bytes
	}
	return { most: at(rows, bytes), witness: codePointsText(points) }
}

/** The UTF-8 widths of a set's characters: each listed one's, or every width, which stand-ins of each take. */
const widthsOf = (p: Points): ReadonlyArray<number> =>
	p.kind === "listed" ? Arr.dedupe(Arr.map(p.points, widthOf)) : [1, 2, 3, 4]

/**
 * The bytes of the longest text of a language within `bytes`: a text of a type is a text of its language of at most
 * its bytes, so the longest such is what the type's texts take, at most its bound and less where the language's
 * characters fit it no closer (the empty text alone, of a collapse that drops every space a text of one byte holds; one
 * euro sign, of three bytes, of a text of euro signs within four). A dynamic program over each language's states as its
 * pattern reads them, the fewest characters that reach each count of bytes, none where no text reaches it, held to the
 * language's character count.
 */
export const longestWithin = (l: Language, bytes: number): number => {
	const moves: ReadonlyArray<{
		readonly from: number
		readonly to: number
		readonly by: ReadonlyArray<number>
	}> =
		l.kind === "free"
			? [{ from: 0, to: 0, by: widthsOf(l.over) }]
			: l.kind === "collapsed"
				? [
						{ from: 0, to: 1, by: widthsOf(l.runs) },
						{ from: 1, to: 1, by: widthsOf(l.runs) },
						{ from: 1, to: 2, by: [widthOf(l.gap)] },
						{ from: 2, to: 1, by: widthsOf(l.runs) }
					]
				: [
						{ from: 0, to: 1, by: widthsOf(l.ends) },
						{ from: 1, to: 1, by: widthsOf(l.ends) },
						{ from: 1, to: 2, by: widthsOf(l.middle) },
						{ from: 2, to: 2, by: widthsOf(l.middle) },
						{ from: 2, to: 1, by: widthsOf(l.ends) }
					]
	const limit =
		l.kind === "free"
			? l.count.kind === "any"
				? Number.POSITIVE_INFINITY
				: l.count.chars
			: l.kind === "bounded"
				? l.chars
				: Number.POSITIVE_INFINITY
	const accepting = l.kind === "free" ? [0] : [0, 1]
	const fewest = Arr.makeBy(3, () => upTo(bytes + 1, () => Number.POSITIVE_INFINITY))
	defined(fewest[0])[0] = 0
	for (let b = 0; b <= bytes; b += 1) {
		for (const move of moves) {
			const here = defined(defined(fewest[move.from])[b])
			for (const w of move.by) {
				const to = defined(fewest[move.to])
				if (b + w <= bytes && here + 1 < defined(to[b + w])) {
					to[b + w] = here + 1
				}
			}
		}
	}
	let longest = 0
	for (let b = 0; b <= bytes; b += 1) {
		if (
			Arr.some(accepting, (state) => {
				const chars = defined(defined(fewest[state])[b])
				return Number.isFinite(chars) && chars <= limit
			})
		) {
			longest = b
		}
	}
	return longest
}

/** Every text, a concatenation's language. */
const anyText: Language = {
	kind: "free",
	over: { kind: "everyBut", except: [] },
	count: { kind: "any" }
}

/**
 * What a step does to a text type, `operand` the type of the text the chain starts from, and whether a translation
 * widened it or read fewer characters than bytes.
 */
export const stepped = (
	t: Typed,
	step: Step,
	operand: Typed
): { readonly typed: Typed; readonly widened: boolean; readonly fewer: boolean } => {
	switch (step.kind) {
		case "collapse": {
			/**
			 * The collapse's language within the operand's bound, its bytes its longest member's there where the analysis
			 * cuts a language by its bound's automaton (text/refinement.ts withinBytes, below regexDfaMaxStates bytes), and
			 * the bound itself past that.
			 */
			const collapsed = collapsedLanguage(t)
			return {
				typed: typedWithin(
					collapsed,
					t.bytes < regexDfaMaxStates ? longestWithin(collapsed, t.bytes) : t.bytes
				),
				widened: false,
				fewer: false
			}
		}
		case "concat":
			return {
				typed: typedWithin(
					anyText,
					t.bytes +
						(step.suffix.kind === "literal"
							? bytesOf(codePointsText(step.suffix.points))
							: operand.bytes)
				),
				widened: false,
				fewer: false
			}
		case "translate":
		case "lowerAscii":
		case "replaceWhitespace": {
			const m = mapOf(step)
			const most = mostOf(kindsOver(lettersIn(t.language), m), t.bytes, t.chars).most
			return {
				typed: typedWithin(translatedLanguage(t.language, m), most),
				widened: most > t.bytes,
				fewer: t.chars < t.bytes
			}
		}
	}
}

/**
 * One step evaluated by hand on the host, `operand` the text the chain starts from: a collapse by its pieces, a
 * translation character by character, a concatenation by appending.
 */
export const hostStep = (step: Step, value: string, operand: string): string => {
	switch (step.kind) {
		case "collapse":
			return Arr.join(
				Arr.filter(
					Str.split(" ")(
						codePointsText(Arr.map(codePoints(value), (c) => (Arr.contains(white, c) ? space : c)))
					),
					Str.isNonEmpty
				),
				" "
			)
		case "concat":
			return `${value}${step.suffix.kind === "literal" ? codePointsText(step.suffix.points) : operand}`
		case "translate":
		case "lowerAscii":
		case "replaceWhitespace": {
			const m = mapOf(step)
			return codePointsText(Arr.map(codePoints(value), (c) => m.get(c) ?? c))
		}
	}
}

/** A chain evaluated by hand on the host over a value of its operand. */
export const hostChain = (steps: ReadonlyArray<Step>, value: string): string =>
	Arr.reduce(steps, value, (v, step) => hostStep(step, v, value))

/** The operand's language: every text over its characters, of its count. */
export const operandLanguage = (o: Operand): Language => ({
	kind: "free",
	over:
		o.over.kind === "every"
			? { kind: "everyBut", except: [] }
			: { kind: "listed", points: o.over.points },
	count: o.count
})

/** A drawn value made a value of the operand's type: its characters the pattern holds, cut to its count and bytes. */
export const projected = (o: Operand, points: ReadonlyArray<number>): string => {
	const letters = lettersIn(operandLanguage(o))
	const limit = o.count.kind === "any" ? Number.POSITIVE_INFINITY : o.count.chars
	const kept: Array<number> = []
	let bytes = 0
	for (const c of Arr.filter(points, (p) => holds(letters, p))) {
		if (kept.length >= limit || bytes + widthOf(c) > o.bytes) {
			break
		}
		kept.push(c)
		bytes += widthOf(c)
	}
	return codePointsText(kept)
}

/** The operand's declared pattern, as str.regex reads it. */
export const operandPattern = (
	o: Operand
): { readonly source: string; readonly flags: "u" | "su" } => {
	const repeat = o.count.kind === "any" ? "*" : `{0,${o.count.chars}}`
	return o.over.kind === "every"
		? { source: `^.${repeat}$`, flags: "su" }
		: { source: `^${classOf({ kind: "listed", points: o.over.points })}${repeat}$`, flags: "u" }
}

/** A step over a term, as the scalar catalogue builds it, `operand` the term the chain starts from. */
const computed = (step: Step, term: unknown, operand: unknown): unknown => {
	switch (step.kind) {
		case "collapse":
			return computeCore.collapse(term)
		case "translate":
			return computeCore.translate(term, codePointsText(step.from), codePointsText(step.to))
		case "lowerAscii":
			return computeCore.lowerAscii(term)
		case "replaceWhitespace":
			return computeCore.replaceWhitespace(term)
		case "concat":
			return computeCore.concat(
				term,
				step.suffix.kind === "literal" ? codePointsText(step.suffix.points) : operand
			)
	}
}

/** A chain of steps over a term, the first step innermost. */
export const chained = (steps: ReadonlyArray<Step>, term: unknown): unknown =>
	Arr.reduce(steps, term, (inner, step) => computed(step, inner, term))

/**
 * The chain stored uncast in a generated field of `Target`, the text entering its column as computed, its column's
 * domain the judge (ir/scalar.ts enteredType), and a workload reading the relation: the schema is admitted, and it
 * installs with the workload's plan as `grizzle generate` drafts it (compile, completeInstallOptions). A stored
 * computation's own refinement, a translation's image or a collapse's or a concatenation's byte bound, names no domain,
 * so neither the generated column nor the workload asks for one. A chain the compile cannot prove keeps a text in NFC
 * (check/nfc.ts) is refused as notNfc where the schema is checked (`"notNfc"`), a stored text grizzle must hold in NFC.
 */
export const installsStored = (
	steps: Arr.NonEmptyReadonlyArray<Step>,
	Operand: RegexText<string>,
	Target: RegexText<string>
): "installed" | "notNfc" => {
	const Stored = relation.generated("R", { id: Id, t: Operand }, ["id"], (r) => ({
		n: generatedField(Target, chained(steps, r.t), [])
	}))
	const Installed = schema("Stored", [Stored], [])
	const checked = checkedIn(Installed)
	if (
		!checked.ok &&
		checked.error.reason._tag === "GeneratedRefused" &&
		checked.error.reason.rule.kind === "notNfc"
	) {
		return "notNfc"
	}
	const reads = queryOver(Installed).rule((r: RuleValue) => {
		const row = varsOver(Stored, "row")
		return r.match(Stored, row).find(row)
	})
	const plan = succeeded(
		compileTestWorkload(
			[{ login: "server", workloads: [workload(Installed, { reads })] }],
			Installed,
			testCompile
		),
		`the workload over ${Formatter.format(steps)} stored uncast`
	)
	compile(Installed, { ...asDrafted, extensions: [workloadExtension(plan)] })
	return "installed"
}

/**
 * A list's language a token case splits (r.tokens), with N, the characters its alphabet holds but XML whitespace, as
 * README states a token's type: a run of N's (scalar/regex/whitespace.ts tokenSource), every character but whitespace
 * where N is all of them, and none where its text holds no token, whose type is then the split's own,
 * `^[^\t\n\r ]+$`.
 */
interface TokenText {
	readonly field: FieldBase
	readonly n: string
}

/** XML 1.0's Char, every character an XML document holds: pantry's attribute values, which edullm's walks split. */
const xmlChars = "\\t\\n\\r\\u{20}-\\u{D7FF}\\u{E000}-\\u{FFFD}\\u{10000}-\\u{10FFFF}"

/** XML's characters but its whitespace: N of a text of XML characters. */
const xmlSolid = "\\u{21}-\\u{D7FF}\\u{E000}-\\u{FFFD}\\u{10000}-\\u{10FFFF}"

/** Every character but XML whitespace: a token of any text, the split's own pattern's. */
const anySolid = "^\\t\\n\\r "

const tokenTexts = {
	"XML characters": { field: str.regex(`^[${xmlChars}]*$`), n: xmlSolid },
	"letters and whitespace": { field: str.regex("^[a-z \\t\\n]*$"), n: "a-z" },
	"an alternation spaced": { field: str.regex("^(ab|c d)$"), n: "a-d" },
	"letters within 8 bytes": { field: str.and(str.bytes(8), str.regex("^[a-z ]*$")), n: "a-z" },
	"any text": { field: AnyText, n: anySolid },
	"whitespace alone": { field: str.regex("^[ \\t]*$"), n: anySolid }
} as const satisfies Readonly<Record<string, TokenText>>

export type TokenTextName = keyof typeof tokenTexts

/** Every text a token case splits, in the order of the box. */
export const tokenTextNames = [
	"XML characters",
	"letters and whitespace",
	"an alternation spaced",
	"letters within 8 bytes",
	"any text",
	"whitespace alone"
] as const satisfies ReadonlyArray<TokenTextName>

/**
 * A target a token is cast into, with its bytes and the member a token past them takes: a QTI identifier as edullm keys
 * one (pantry's QtiIdentifier), and others.
 */
export const tokenTargets = {
	"a QTI identifier": { source: `^[${xmlChars}]*$`, bytes: 503, member: "" },
	letters: { source: "^[a-z]+$", bytes: 64, member: "a" },
	"the first four letters": { source: "^[a-d]*$", bytes: 64, member: "" },
	"no space": { source: "^[^ ]*$", bytes: 64, member: "" }
} as const satisfies Readonly<
	Record<string, { readonly source: string; readonly bytes: number; readonly member: string }>
>

export type TokenTargetName = keyof typeof tokenTargets

/** Every target a token case casts into, in the order of the box. */
export const tokenTargetNames = [
	"a QTI identifier",
	"letters",
	"the first four letters",
	"no space"
] as const satisfies ReadonlyArray<TokenTargetName>

export interface TokenCase {
	readonly text: TokenTextName
	readonly target: TokenTargetName
}

/** README's language of a token of a case's text: a run of N's characters. */
export const tokenLanguage = (c: TokenCase): string => `^[${tokenTexts[c.text].n}]+$`

/**
 * A case's schema: a row of lists of the case's text, and a derived relation of each token of a row's list cast into the
 * target under a guard of its bytes, the target's member where the bytes pass it, as edullm's WalkCategory keys a
 * category (pantry's keyedIdentifier).
 */
export const tokenCastSchema = (c: TokenCase) => {
	const target = tokenTargets[c.target]
	const Target = str.and(str.bytes(target.bytes), regexField<string>(target.source, ["u"]))
	const Listed = relation("Listed", { id: Id, list: tokenTexts[c.text].field }, ["id"])
	const base = schema("Tokens", [Listed], [])
	return schema.extend(
		[base],
		"TokensCast",
		[
			derived(
				"Cast",
				query(base).rule((r) => {
					const { id, list } = v(Listed, "row")
					const split = r.tokens(list)
					const { at, token } = v(split, "token")
					return r
						.match(Listed, { id, list })
						.match(split, { at, token })
						.find({
							id,
							at,
							cast: Logic.when(
								Num.within(Text.octetLength(token), 0, target.bytes),
								() => Type.cast(token, Target),
								Type.literal(Target, target.member)
							)
						})
				})
			)
		],
		[]
	)
}

/**
 * A case of `transform` guarded by the integer form and cast into an integer, which the guard proves alone, or guarded
 * by the lowercase letters, digits and spaces and cast into an integer, which no letter is: admitted, or refused, under
 * every transform, each image holding digits and letters.
 */
const guardCase =
	(transform: Transform, admitted: boolean): Gen<Case> =>
	() => ({
		transform,
		guard: admitted ? integerForm : "^[0-9a-z ]*$",
		operation: { kind: "integer" }
	})

/** Each route's transform: a translation of `x` to `A`, which keeps every digit and the other letters. */
const transformOf = (route: Route): Transform => {
	switch (route) {
		case "collapse":
			return { kind: "collapse" }
		case "translate":
			return { kind: "translate", from: "x", to: "A" }
		case "lowerAscii":
			return { kind: "lowerAscii" }
		case "replaceWhitespace":
			return { kind: "replaceWhitespace" }
		case "cast":
			return { kind: "cast" }
	}
}

/**
 * Each situation of the guard property beside the case that reaches it on every draw: each route's transform under a
 * guard that proves the integer form alone, and under one no letter of which is an integer; the situations are read
 * off it, so none lacks its aim.
 */
const guardAims = Arr.flatMap(routes, (route) => [
	[`${route} admitted` as const, guardCase(transformOf(route), true)] as const,
	[`${route} refused` as const, guardCase(transformOf(route), false)] as const
])

/** The guard property's situations, one per aim. */
export const guardSituations: ReadonlyArray<Feature> = Arr.map(guardAims, ([f]) => f)

/**
 * The guard property's space: caseGen, and a steered case whose turn aims at a pending situation drawn at it
 * (guardAims), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const guardSpace: Steered<Case, Feature> = steeredAtList(caseGen, guardAims)
