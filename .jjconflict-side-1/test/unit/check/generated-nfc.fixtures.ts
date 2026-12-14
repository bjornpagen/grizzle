/**
 * What generated-nfc.test.ts reads: generation terms over texts of six languages, the rule they are admitted by
 * restated over classes of code points, their values on the host, and rows of texts in NFC to read them over.
 */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	asciiLowered,
	collapsed,
	cutBefore,
	cutFrom,
	lowered,
	replaced,
	trimmedOf
} from "@bjornpagen/grizzle-text/text"
import { resolveReference } from "@bjornpagen/grizzle-text/uri"
import {
	array,
	codePoint,
	constant,
	element,
	type Gen,
	map,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { Text } from "#compiler/public/compute.ts"
import { closedId, generated, variant } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { computeCore as C } from "#compiler/scalar/compute/builders.ts"
import { generatedField, generatedRelation } from "#compiler/schema/relation.ts"
import type { Term as TermOf } from "#compiler/types/core/phantom.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/**
 * The fields a generation reads, each a language of texts in NFC: `ws`, XML white space; `ascii`, small letters, digits
 * and `_`; `latin`, small Latin letters, below U+0300; `lead`, empty or opening with a space or a tab; `trail`, empty or
 * closing with one; and `free`, every text.
 */
const fieldNames = ["ws", "ascii", "latin", "lead", "trail", "free"] as const
type FieldName = (typeof fieldNames)[number]

const fieldTypes = {
	ws: str.regex("^[ \\t\\n\\r]*$"),
	ascii: str.regex("^[a-z0-9_]*$"),
	latin: str.regex("^[a-z\\u00e0-\\u00ff]*$"),
	lead: str.regex("^(?:[ \\t].*)?$", "su"),
	trail: str.regex("^(?:.*[ \\t])?$", "su"),
	free: str.regex("^.*$", "su")
} as const

/** The literals a term holds: white space, punctuation, letters below U+0300, and a lone combining mark. */
const literals = ["-", " ", "x", "é", "́"] as const
type Literal = (typeof literals)[number]

/** The literals a cut or a trim reads its characters from: none past U+0300. */
const cutLiterals = ["-", " ", "x"] as const

/** A generation term: a field, a literal, or an operation over terms. */
export type Term =
	| { readonly kind: "field"; readonly field: FieldName }
	| { readonly kind: "literal"; readonly value: Literal }
	| { readonly kind: "pick" }
	| { readonly kind: "concat"; readonly left: Term; readonly right: Term }
	| { readonly kind: "resolve"; readonly left: Term; readonly right: Term }
	| {
			readonly kind: "collapse" | "replaceWhitespace" | "lowerAscii" | "lower"
			readonly of: Term
	  }
	| {
			readonly kind: "cutBefore" | "cutFrom" | "trim"
			readonly of: Term
			readonly chars: (typeof cutLiterals)[number]
	  }

const field: Gen<Term> = map(element(fieldNames), (f): Term => ({ kind: "field", field: f }))
const leaf: Gen<Term> = weighted<Term>([
	[3, field],
	[1, map(element(literals), (value): Term => ({ kind: "literal", value }))],
	[1, (): Term => ({ kind: "pick" })]
])

/**
 * A term of at most `depth` operations deep, `root` where it is a leaf: a field where it stands first, as a whole term
 * or an operation's first operand, which no literal is, or any leaf as a concatenation's right operand.
 */
const termOf = (depth: number, root: Gen<Term>): Gen<Term> =>
	depth === 0
		? root
		: weighted<Term>([
				[2, root],
				[
					4,
					(source) => ({
						kind: source.draw(
							weighted<"concat" | "resolve">([
								[3, constant("concat")],
								[1, constant("resolve")]
							])
						),
						left: termOf(depth - 1, field)(source),
						right: termOf(depth - 1, leaf)(source)
					})
				],
				[
					2,
					(source) => ({
						kind: source.draw(
							element(["collapse", "replaceWhitespace", "lowerAscii", "lower"] as const)
						),
						of: termOf(depth - 1, field)(source)
					})
				],
				[
					2,
					(source) => ({
						kind: source.draw(element(["cutBefore", "cutFrom", "trim"] as const)),
						of: termOf(depth - 1, field)(source),
						chars: source.draw(element(cutLiterals))
					})
				]
			])

/** A row's texts, one of each field's language, each in NFC. */
type Row = Readonly<Record<FieldName, string>>

/**
 * The code points a free text is drawn over: ASCII capitals and small letters, Latin-1's letters, the combining marks of
 * U+0300-U+036F, Hangul's conjoining jamo and syllables, white space and punctuation, and a reference's delimiters and
 * dot segments, which a resolution cuts and joins at.
 */
const scalar: Gen<string> = weighted([
	[2, codePoint(0x41, 0x5a)],
	[2, codePoint(0x61, 0x7a)],
	[1, codePoint(0xc0, 0xff)],
	[3, codePoint(0x03_00, 0x03_6f)],
	[1, codePoint(0x11_00, 0x11_12)],
	[1, codePoint(0x11_61, 0x11_75)],
	[1, codePoint(0x11_a8, 0x11_c2)],
	[1, codePoint(0xac_00, 0xd7_a3)],
	[1, element([" ", "\t", "-", "<", "="])],
	[2, element(["/", ".", "..", ":", "?", "#"])]
])

/** A text of up to five of `item`, joined. */
const run = (item: Gen<string>): Gen<string> => map(array(item, { min: 0, max: 5 }), Arr.join(""))

/** A free text in NFC: a run of scalars, normalized, which is a member of the free language. */
const freeText: Gen<string> = map(run(scalar), Str.normalize("NFC"))
const space: Gen<string> = element([" ", "\t"])

const rowGen: Gen<Row> = (source) => {
	const free = freeText(source)
	const lead = source.draw(element([true, false])) ? `${space(source)}${freeText(source)}` : ""
	const trail = source.draw(element([true, false])) ? `${freeText(source)}${space(source)}` : ""
	return {
		ws: run(element([" ", "\t", "\n", "\r"]))(source),
		ascii: run(element(["a", "z", "0", "_"]))(source),
		latin: run(element(["a", "e", "à", "é", "ÿ"]))(source),
		lead,
		trail,
		free
	}
}

/** A case: a term of at most three operations deep and the rows it is read over. */
export interface NfcCase {
	readonly term: Term
	readonly rows: ReadonlyArray<Row>
}

export const nfcCaseGen: Gen<NfcCase> = (source) => ({
	term: termOf(3, field)(source),
	rows: array(rowGen, { min: 32, max: 32 })(source)
})

/**
 * The roster Picked's rows are keyed by, and Picked, a closed relation whose one row holds `ab` in a field of any text,
 * which a term reads by C.at (`pick`): its text's shape is its rows', never its field's type.
 */
const Kinds = closed.ordered("Kinds", ["k0"])
const Picked = closed.relation(
	"Picked",
	{ kind: closedId(Kinds), t: fieldTypes.free },
	["kind"],
	[{ kind: "k0", t: "ab" }]
)

/**
 * The roster and the variant a term's text passes through (`viaVariant`): Boxed's arm `text` holds a free text, its arm
 * `none` nothing.
 */
const Arms = closed.unordered("Arms", ["text", "none"])
const Boxed = variant("Boxed", Arms, { text: { s: fieldTypes.free }, none: {} })

/** A text term of the API's text type, whatever its field. */
type TextTermOf = TermOf<string, unknown, unknown, "text", unknown>

/** A pair of fields a text joins before it is made into Boxed's arm and read back out of it. */
export interface ArmCase {
	readonly left: FieldName
	readonly right: FieldName
}

export const armCaseGen: Gen<ArmCase> = (source) => ({
	left: source.draw(element(fieldNames)),
	right: source.draw(element(fieldNames))
})

/**
 * The installation of a relation of the six fields whose generated free text `g` is the two fields of `c` joined, made
 * into Boxed's arm `text` and read back out of it by a case analysis, `none` reading `-`.
 */
export const installedArmCase = (c: ArmCase): Result.Result<Installation, CompileError> => {
	const owned = owning(
		schema(
			"GeneratedNfcArm",
			[
				Arms,
				Boxed,
				relation.generated("Generated", { node: Id, ...fieldTypes }, ["node"], (row) => {
					const left: TextTermOf = row[c.left]
					const right: TextTermOf = row[c.right]
					return {
						g: generated(
							fieldTypes.free,
							Boxed.cases(Boxed.make("text", { s: Text.concat(left, right) }), {
								text: (arm) => arm.s,
								none: () => "-"
							})
						)
					}
				})
			],
			[]
		)
	)
	return fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
}

/** The verdict the rule restated gives the join of `c` (shapeOfTerm). */
export const armCaseUnproved = (c: ArmCase): string | undefined =>
	shapeOfTerm({
		kind: "concat",
		left: { kind: "field", field: c.left },
		right: { kind: "field", field: c.right }
	}).unproved

/** The installation of a relation of the six fields whose generated free text `g` is the term. */
export const installedCase = (term: Term): Result.Result<Installation, CompileError> => {
	const owned = owning(
		schema(
			"GeneratedNfc",
			[
				Kinds,
				Picked,
				generatedRelation(
					"Generated",
					{ node: Id, ...fieldTypes },
					["node"],
					(row) => ({ g: generatedField(fieldTypes.free, built(term, row), []) }),
					[]
				)
			],
			[]
		)
	)
	return fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
}

/** A term as its generation states it over the row's fields. */
const built = (term: Term, row: Readonly<Record<FieldName, unknown>>): unknown => {
	switch (term.kind) {
		case "field":
			return row[term.field]
		case "literal":
			return term.value
		case "pick":
			return Picked.at("t", "k0")
		case "concat":
			return C.concat(built(term.left, row), built(term.right, row))
		case "resolve":
			return C.resolveReference(built(term.left, row), built(term.right, row))
		case "collapse":
			return C.collapse(built(term.of, row))
		case "replaceWhitespace":
			return C.replaceWhitespace(built(term.of, row))
		case "lowerAscii":
			return C.lowerAscii(built(term.of, row))
		case "lower":
			return C.lowercase(built(term.of, row))
		case "cutBefore":
			return C.cutBefore(built(term.of, row), term.chars)
		case "cutFrom":
			return C.cutFrom(built(term.of, row), term.chars)
		case "trim":
			return C.trim(built(term.of, row), term.chars)
	}
}

/** A term's value over a row, as PostgreSQL computes it, by grizzle-text's host functions. */
export const valueOf = (term: Term, row: Row): string => {
	switch (term.kind) {
		case "field":
			return row[term.field]
		case "literal":
			return term.value
		case "pick":
			return "ab"
		case "concat":
			return valueOf(term.left, row) + valueOf(term.right, row)
		case "resolve":
			return resolveReference(valueOf(term.left, row), valueOf(term.right, row))
		case "collapse":
			return collapsed(valueOf(term.of, row))
		case "replaceWhitespace":
			return replaced(valueOf(term.of, row))
		case "lowerAscii":
			return asciiLowered(valueOf(term.of, row))
		case "lower":
			return lowered(valueOf(term.of, row))
		case "cutBefore":
			return cutBefore(valueOf(term.of, row), term.chars)
		case "cutFrom":
			return cutFrom(valueOf(term.of, row), term.chars)
		case "trim":
			return trimmedOf(valueOf(term.of, row), term.chars)
	}
}

/**
 * The classes of the code points the fields and literals draw, each within the next: `inert`, white space and ASCII
 * punctuation, which a text has a normalization boundary before and after; `low`, below U+0300, which a text has one
 * before; and `any`.
 */
type Class = "inert" | "low" | "any"
const rank: Readonly<Record<Class, number>> = { inert: 0, low: 1, any: 2 }
const widest = (classes: ReadonlyArray<Class>): Class =>
	Arr.reduce<Class, Class>(classes, "inert", (a, b) => (rank[b] > rank[a] ? b : a))
const narrowest = (a: Class, b: Class): Class => (rank[a] < rank[b] ? a : b)

/**
 * A term's shape restated: the classes its code points, a nonempty value's first and its last lie in, whether a value
 * may be empty, and its verdict.
 */
interface Shape {
	readonly alphabet: Class
	readonly first: Class
	readonly last: Class
	readonly empty: boolean
	readonly unproved: string | undefined
}

/** Each field's classes: every field's language holds the empty text. */
const fieldShapes: Readonly<Record<FieldName, Pick<Shape, "alphabet" | "first" | "last">>> = {
	ws: { alphabet: "inert", first: "inert", last: "inert" },
	ascii: { alphabet: "low", first: "low", last: "low" },
	latin: { alphabet: "low", first: "low", last: "low" },
	lead: { alphabet: "any", first: "inert", last: "any" },
	trail: { alphabet: "any", first: "any", last: "inert" },
	free: { alphabet: "any", first: "any", last: "any" }
}

const literalClass: Readonly<Record<Literal, Class>> = {
	"-": "inert",
	" ": "inert",
	x: "low",
	é: "low",
	"́": "any"
}

/** A shape whose code points lie below U+0300 is proved, whatever its operands. */
const shapeOf = (
	alphabet: Class,
	first: Class,
	last: Class,
	empty: boolean,
	unproved: string | undefined
): Shape => ({
	alphabet,
	first: narrowest(first, alphabet),
	last: narrowest(last, alphabet),
	empty,
	unproved: alphabet === "any" ? unproved : undefined
})

/** The first of `unproved` that is set, operands before the operation's own. */
const firstUnproved = (unproved: ReadonlyArray<string | undefined>): string | undefined =>
	Option.getOrUndefined(Arr.findFirst(unproved, (u) => u !== undefined))

/**
 * The NFC rule restated over classes: a concatenation is proved where its operands are and the right one's first code
 * point is low or the left one's last inert; a collapse and a whiteSpace replace keep their operand's verdict; ASCII's
 * case fold and a lowercase are proved of a low operand alone (no field holds U+023A or U+023E, whose lowercase lies past
 * U+0300); a cut before or from low characters, and a trim of inert ones,
 * keep their operand's verdict.
 */
export const shapeOfTerm = (term: Term): Shape => {
	switch (term.kind) {
		case "field": {
			const f = fieldShapes[term.field]
			return shapeOf(f.alphabet, f.first, f.last, true, undefined)
		}
		case "literal": {
			const c = literalClass[term.value]
			return shapeOf(c, c, c, false, undefined)
		}
		case "pick":
			return shapeOf("low", "low", "low", false, undefined)
		case "concat": {
			const x = shapeOfTerm(term.left)
			const y = shapeOfTerm(term.right)
			return shapeOf(
				widest([x.alphabet, y.alphabet]),
				x.empty ? widest([x.first, y.first]) : x.first,
				y.empty ? widest([x.last, y.last]) : y.last,
				x.empty && y.empty,
				firstUnproved([
					x.unproved,
					y.unproved,
					y.first !== "any" || x.last === "inert" ? undefined : "Text.concat"
				])
			)
		}
		case "resolve": {
			const x = shapeOfTerm(term.left)
			const y = shapeOfTerm(term.right)
			const alphabet = widest([x.alphabet, y.alphabet])
			return shapeOf(alphabet, alphabet, alphabet, true, firstUnproved([x.unproved, y.unproved]))
		}
		case "collapse": {
			const x = shapeOfTerm(term.of)
			return shapeOf(x.alphabet, x.alphabet, x.alphabet, true, x.unproved)
		}
		case "replaceWhitespace": {
			const x = shapeOfTerm(term.of)
			return shapeOf(x.alphabet, x.first, x.last, x.empty, x.unproved)
		}
		case "lowerAscii":
		case "lower": {
			const x = shapeOfTerm(term.of)
			const operation = term.kind === "lower" ? "Text.lower" : "Text.lowerAscii"
			return x.alphabet === "any"
				? shapeOf("any", "any", "any", x.empty, firstUnproved([x.unproved, operation]))
				: x
		}
		case "cutBefore": {
			const x = shapeOfTerm(term.of)
			return shapeOf(x.alphabet, x.first, x.alphabet, true, x.unproved)
		}
		case "cutFrom": {
			const x = shapeOfTerm(term.of)
			return shapeOf(
				x.alphabet,
				narrowest(literalClass[term.chars], x.alphabet),
				x.last,
				true,
				x.unproved
			)
		}
		case "trim": {
			const x = shapeOfTerm(term.of)
			return shapeOf(
				x.alphabet,
				x.alphabet,
				x.alphabet,
				true,
				firstUnproved([x.unproved, literalClass[term.chars] === "inert" ? undefined : "Text.trim"])
			)
		}
	}
}
