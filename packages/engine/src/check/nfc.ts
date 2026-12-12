import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { boundaryAfter, boundaryBefore } from "@bjornpagen/grizzle-text/nfc"
import {
	type CharSet,
	charSet,
	complement,
	domain,
	intersection,
	isEmpty,
	single,
	union,
	within
} from "@bjornpagen/grizzle-text/regex/charset"
import type { LiveNode } from "@bjornpagen/grizzle-text/regex/ir"
import { alphabetOf, edgeOf } from "@bjornpagen/grizzle-text/regex/source"
import { codePoints, unicodeLower } from "@bjornpagen/grizzle-text/text"
import type { GeneratedRule } from "#compiler/core/causes.ts"
import type { ExprId } from "#compiler/core/ids.ts"
import { isNfc, nfcAlphabet } from "#compiler/core/text.ts"
import {
	type ExprValue,
	ExprValues,
	type PatternTable,
	type ScalarExpr
} from "#compiler/ir/expr.ts"
import { matchFlags } from "#compiler/ir/pattern.ts"
import { baseOf, checksNfc, type ScalarType, textOf, textPatterns } from "#compiler/ir/scalar.ts"
import { nativeOp, type NativeFn } from "#compiler/scalar/compute/registry.ts"
import { spelling } from "#compiler/scalar/compute/spelling.ts"
import type { ClosedRelations } from "#compiler/scalar/compute/typing.ts"
import type { PatternAutomata } from "#compiler/scalar/regex/patterns.ts"

/**
 * The NFC proof of a generated text: whether every value a generation expression computes from texts in Unicode
 * Normalization Form C is in NFC, which PostgreSQL's STORED generated column would otherwise hold unchecked or a
 * column's NFC CHECK refuse at a lawful write. NFC is not closed under concatenation ("e" joined to U+0301 is no NFC),
 * so the proof reads where a term joins texts: at a normalization boundary (UAX #15 section 9) the NFC of two texts
 * joined is their NFCs joined, so two texts in NFC joined there are in NFC. A text has a boundary before a code point
 * of grizzle-text nfc.ts boundaryBefore (NFC_Quick_Check Yes, combining class 0) and after one of boundaryAfter.
 */

/** What a term's every value is in NFC by, or the operation that may leave one in none, by its spelling. */
type NfcVerdict =
	| { readonly kind: "proved" }
	| { readonly kind: "unproved"; readonly operation: string }

const proved: NfcVerdict = Object.freeze({ kind: "proved" })

/**
 * What the proof knows of a text term's values: the code points each may hold (`alphabet`), those a nonempty one's
 * first and last may be (`first`, `last`, each within the alphabet), whether one may be the empty text (`empty`), and
 * its NFC verdict, proved wherever its alphabet lies in boundaryBefore (`shaped`).
 */
interface TextShape {
	readonly alphabet: CharSet
	readonly first: CharSet
	readonly last: CharSet
	readonly empty: boolean
	readonly nfc: NfcVerdict
}

/** A shape, its verdict proved wherever its alphabet is boundaryBefore's, its edges within its alphabet. */
const shaped = (
	alphabet: CharSet,
	first: CharSet,
	last: CharSet,
	empty: boolean,
	nfc: NfcVerdict
): TextShape => ({
	alphabet,
	first: intersection(first, alphabet),
	last: intersection(last, alphabet),
	empty,
	nfc: within(alphabet, boundaryBefore) ? proved : nfc
})

/** The shape of a value nothing is known of but its verdict: any text, the empty one among them. */
const anyShape = (nfc: NfcVerdict): TextShape => shaped(domain, domain, domain, true, nfc)

/** The verdict of a term over operands: the first operand's that is unproved, else `own`. */
const over = (operands: ReadonlyArray<TextShape>, own: NfcVerdict): NfcVerdict =>
	operands.find((s) => s.nfc.kind === "unproved")?.nfc ?? own

/** The verdict `holds` gives: proved, or unproved at `operation`. */
const verdict = (holds: boolean, operation: string): NfcVerdict =>
	holds ? proved : { kind: "unproved", operation }

/** The shape of any one of `shapes`' values: a cond's or a case analysis's arms, LEAST's and GREATEST's operands. */
const joined = (shapes: ReadonlyArray<TextShape>): TextShape =>
	shaped(
		union(shapes.map((s) => s.alphabet)),
		union(shapes.map((s) => s.first)),
		union(shapes.map((s) => s.last)),
		shapes.some((s) => s.empty),
		over(shapes, proved)
	)

/** The shape of a text of a literal: its own code points, first and last, and its NFC, as validateText admitted it. */
const literalShape = (value: string): TextShape => {
	const points = codePoints(value)
	return shaped(
		charSet(points.map((cp) => [cp, cp] as const)),
		union(points.slice(0, 1).map(single)),
		union(points.slice(-1).map(single)),
		points.length === 0,
		verdict(isNfc(value), "a literal")
	)
}

/**
 * The shape of a stored or written value of text type `type`: every text grizzle admits or stores is in NFC (core/text.ts
 * validateText, the column's NFC CHECK), its code points, first and last those of its patterns' languages, each
 * pattern's as its anchors read it (grizzle-text source.ts alphabetOf, edgeOf), their intersection.
 */
const typeShape = (type: ScalarType, patterns: PatternAutomata): TextShape => {
	const text = textOf(type)
	if (text === undefined) {
		return defect("a text term of a type that is no text")
	}
	const sources = textPatterns(text)
	const nodes = sources.flatMap((p) => {
		const { node } = patterns.parse(p)
		return node.kind === "never" ? [] : [node]
	})
	const meet = (read: (n: LiveNode) => CharSet): CharSet =>
		nodes.reduce<CharSet>((a, n) => intersection(a, read(n)), domain)
	return nodes.length < sources.length
		? shaped([], [], [], false, proved)
		: shaped(
				meet(alphabetOf),
				meet((n) => edgeOf(n, "start").set),
				meet((n) => edgeOf(n, "end").set),
				nodes.every((n) => edgeOf(n, "start").empty),
				proved
			)
}

/** The code points of a literal text operand, or undefined where the operand is no literal. */
const literalText = (e: ScalarExpr): string | undefined =>
	e.kind === "literal" && e.value.kind === "text" ? e.value.value : undefined

/**
 * Whether translate(x, from, to) only swaps a code point of boundaryAfter for another: `from` and `to` literals of its
 * code points alone, and each of `from`'s first occurrences a code point of `to` at its position, so none is deleted.
 * Swapping a code point a text has a boundary before and after for another keeps the text in NFC (XML's whiteSpace
 * replace, Text.replaceWhitespace, among them).
 */
const swapsInert = (from: ScalarExpr, to: ScalarExpr): boolean => {
	const f = literalText(from)
	const t = literalText(to)
	if (f === undefined || t === undefined) {
		return false
	}
	const fs = codePoints(f)
	const ts = codePoints(t)
	const inert = (cps: ReadonlyArray<number>) => cps.every((cp) => within(single(cp), boundaryAfter))
	return inert(fs) && inert(ts) && fs.every((cp, i) => fs.indexOf(cp) < i || i < ts.length)
}

/** The image of `set`, within nfcAlphabet, under the simple lowercase mapping (grizzle-text text.ts unicodeLower). */
const loweredSet = (set: CharSet): CharSet =>
	charSet(
		set.flatMap(([lo, hi]) =>
			Array.from({ length: hi - lo + 1 }, (_, i) => {
				const cp = unicodeLower.get(lo + i) ?? lo + i
				return [cp, cp] as const
			})
		)
	)

/** The ASCII capitals Text.lowerAscii maps, and the small letters it maps them to. */
const asciiCapitals: CharSet = charSet([[0x41, 0x5a]])
const asciiSmall: CharSet = charSet([[0x61, 0x7a]])

/**
 * A reference's delimiters (RFC 3986 section 3): `/`, `?`, `#` and `:`. Text.resolveReference (grizzle-text uri.ts
 * resolution) cuts its base and its reference only just before or just after one of them (components at `#`, `?`, the
 * scheme's `:`, an authority's `//` and its path's `/`; dot segments and merged paths at `/`), decodes nothing, and joins
 * the pieces only at one of them, so where each is a code point a text has a normalization boundary before and after,
 * its target of texts in NFC is in NFC.
 */
const referenceDelimiters: CharSet = charSet([
	[0x23, 0x23],
	[0x2f, 0x2f],
	[0x3a, 0x3a],
	[0x3f, 0x3f]
])

/**
 * The shape of a native operation's text value over its operands' shapes (`args`), each operation's NFC rule beside
 * its own: a concatenation is in NFC where it joins at a boundary, the right operand's first code point of
 * boundaryBefore or the left's last of boundaryAfter; a whiteSpace collapse removes and replaces only code points of boundaryAfter, so
 * a text in NFC stays in it; a translation that swaps code points of boundaryAfter alone keeps one in it; a cut before
 * (from) a code point of boundaryBefore cuts at a boundary, a trim of code points of boundaryAfter trims at one, and a
 * reference's resolution cuts and joins only at its delimiters (referenceDelimiters);
 * every other text operation is proved only where its value's code points all lie in boundaryBefore, a lowercase where
 * its operand's lie below U+0300, whose image it computes.
 */
const operationShape = (
	fn: NativeFn,
	args: ReadonlyArray<TextShape>,
	operands: ReadonlyArray<ScalarExpr>
): TextShape => {
	const arg = (i: number): TextShape => args[i] ?? defect(`${fn}'s operand ${i}`)
	const [x, y] = [arg(0), args[1]]
	switch (fn) {
		case "concat": {
			const right = y ?? defect("concat's right operand")
			return shaped(
				union([x.alphabet, right.alphabet]),
				x.empty ? union([x.first, right.first]) : x.first,
				right.empty ? union([x.last, right.last]) : right.last,
				x.empty && right.empty,
				over(
					args,
					verdict(
						within(right.first, boundaryBefore) || within(x.last, boundaryAfter),
						spelling.concat
					)
				)
			)
		}
		case "collapse": {
			const alphabet = union([x.alphabet, single(0x20)])
			return shaped(alphabet, x.alphabet, x.alphabet, true, x.nfc)
		}
		case "translate": {
			const to = arg(2)
			const alphabet = union([x.alphabet, to.alphabet])
			const [, from, replacement] = operands
			return swapsInert(from ?? defect("translate's from"), replacement ?? defect("translate's to"))
				? shaped(
						alphabet,
						union([x.first, to.alphabet]),
						union([x.last, to.alphabet]),
						x.empty,
						x.nfc
					)
				: shaped(alphabet, alphabet, alphabet, true, over(args, verdict(false, spelling.translate)))
		}
		case "replace": {
			const alphabet = union([x.alphabet, arg(2).alphabet])
			return shaped(
				alphabet,
				alphabet,
				alphabet,
				true,
				over(args, verdict(false, spelling.replace))
			)
		}
		case "lowerAscii": {
			const map = (s: CharSet): CharSet =>
				union([
					intersection(s, complement(asciiCapitals)),
					isEmpty(intersection(s, asciiCapitals)) ? [] : asciiSmall
				])
			return shaped(
				map(x.alphabet),
				map(x.first),
				map(x.last),
				x.empty,
				over(args, verdict(false, spelling.lowerAscii))
			)
		}
		case "utf8Text":
			return anyShape(verdict(false, spelling.utf8Text))
		case "lowercase":
			return within(x.alphabet, nfcAlphabet)
				? shaped(
						loweredSet(x.alphabet),
						loweredSet(x.first),
						loweredSet(x.last),
						x.empty,
						over(args, verdict(false, spelling.lowercase))
					)
				: anyShape(over(args, verdict(false, spelling.lowercase)))
		case "cutBefore":
			return shaped(
				x.alphabet,
				x.first,
				x.alphabet,
				true,
				over(args, verdict(within(arg(1).alphabet, boundaryBefore), spelling.cutBefore))
			)
		case "cutFrom":
			return shaped(
				x.alphabet,
				arg(1).alphabet,
				x.last,
				true,
				over(args, verdict(within(arg(1).alphabet, boundaryBefore), spelling.cutFrom))
			)
		case "trim":
			return shaped(
				x.alphabet,
				x.alphabet,
				x.alphabet,
				true,
				over(args, verdict(within(arg(1).alphabet, boundaryAfter), spelling.trim))
			)
		case "resolveReference": {
			const alphabet = union([x.alphabet, arg(1).alphabet, referenceDelimiters])
			return shaped(
				alphabet,
				alphabet,
				alphabet,
				true,
				over(args, verdict(within(referenceDelimiters, boundaryAfter), spelling.resolveReference))
			)
		}
		case "least":
		case "greatest":
			return joined(args)
		case "add":
		case "sub":
		case "mul":
		case "div":
		case "mod":
		case "neg":
		case "quot":
		case "abs":
		case "sign":
		case "round":
		case "trunc":
		case "ceil":
		case "floor":
		case "gcd":
		case "lcm":
		case "power":
		case "sqrt":
		case "widthBucket":
		case "minScale":
		case "lower":
		case "upper":
		case "charLength":
		case "octetLength":
		case "utf16Length":
		case "regexpCount":
		case "startsWith":
		case "endsWith":
		case "right":
		case "contains":
		case "strpos":
		case "matches":
		case "isXsdPattern":
		case "btrim":
		case "parseFloat8":
		case "parseNumeric":
		case "sha256":
		case "fromBase64":
		case "floatBits":
		case "cosineDistance":
		case "searchPart":
		case "searchConcat":
		case "websearchMatches":
		case "plainMatches":
		case "websearchRank":
		case "plainRank":
		case "websearchRankCd":
		case "plainRankCd":
		case "eq":
		case "ne":
		case "lt":
		case "le":
		case "gt":
		case "ge":
		case "between":
		case "in":
		case "and":
		case "or":
		case "not":
		case "union":
		case "intersection":
		case "difference":
		case "complement":
		case "cardinality":
		case "subset":
		case "disjoint":
		case "adjoin":
		case "netWithin":
		case "netStrictlyWithin":
		case "netContains":
		case "netStrictlyContains":
		case "netOverlaps":
		case "wall":
		case "epochDay":
		case "dateOfEpochDay":
		case "datePlus":
		case "cast":
		case "canonical":
			return defect(`a text term of ${fn}, whose value is no text`)
	}
}

const isText = (type: ScalarType): boolean => baseOf(type).carrier === "text"

/** The first of `verdicts` that is unproved, else proved. */
const allOf = (verdicts: ReadonlyArray<NfcVerdict>): NfcVerdict =>
	verdicts.find((v) => v.kind === "unproved") ?? proved

/**
 * The NFC verdict of a value of the stored type `declared` that the term `e` computes: a text checked for NFC
 * (ir/scalar.ts checksNfc) by its shape (`shape`); a variant by each text its arms' fields hold, at any depth of
 * variants, as the arm a make states takes them, a field read of a variant by the variant it reads, a cast by its
 * operand at its own type, a cond's and a case analysis's arms each, an operation's value and a declared function's
 * unproved; any other value, a stored or a closed one among them, or a text whose language its domain holds to NFC,
 * proved.
 */
const storedVerdict = (
	declared: ScalarType,
	e: ScalarExpr,
	shape: (e: ScalarExpr) => TextShape
): NfcVerdict => {
	if (checksNfc(declared)) {
		return shape(e).nfc
	}
	const base = baseOf(declared)
	if (base.carrier !== "variant") {
		return proved
	}
	switch (e.kind) {
		case "variant": {
			const { op } = e
			if (op.kind !== "make") {
				return storedVerdict(e.args[0].type, e.args[0], shape)
			}
			const arm =
				base.variant.arms.find((a) => a.handle === op.handle) ?? defect(`the arm ${op.handle}`)
			return allOf(
				arm.fields.map((f, i) =>
					storedVerdict(f.type, e.args[i] ?? defect(`the arm field ${f.name}`), shape)
				)
			)
		}
		case "cond":
			return allOf([
				storedVerdict(declared, e.args[1], shape),
				storedVerdict(declared, e.args[2], shape)
			])
		case "cases": {
			const [, ...arms] = e.args
			return allOf(arms.map((a) => storedVerdict(declared, a, shape)))
		}
		case "cast":
		case "domainCast":
			return storedVerdict(e.args[0].type, e.args[0], shape)
		case "call":
			return verdict(false, `Fn.call(${e.function.name})`)
		case "op":
			return verdict(false, "an operation whose value is a variant")
		case "column":
		case "value":
		case "param":
		case "literal":
		case "closedAt":
		case "closedRow":
		case "closedHas":
			return proved
	}
}

/** What a generation's shapes read beside its term: the compile's patterns, its closed relations, and its values. */
interface ShapeReads {
	readonly patterns: PatternAutomata
	readonly closed: ClosedRelations
	readonly values: ExprValues
}

/**
 * The texts a closed relation's rows hold in its payload field, which C.at reads one of: none where the generation may
 * apply no closed relation.
 */
const closedTexts = (
	closed: ClosedRelations,
	relation: string,
	field: string
): ReadonlyArray<string> =>
	closed.kind === "schema" ? (closed.heading(relation)?.texts(field) ?? []) : []

/**
 * The shape of the language of a Text.matches pattern operand's every value (ExprSpecOver `match`'s PatternTable): a
 * value matches one of them, so the union of each pattern's own, its alphabet and edges as its anchors read them.
 */
const patternShape = (table: PatternTable, patterns: PatternAutomata): TextShape => {
	const nodes = table.map(
		(value) => patterns.parse({ source: value.spelling, flags: matchFlags }).node
	)
	const live = nodes.flatMap((n) => (n.kind === "never" ? [] : [n]))
	return shaped(
		union(live.map((n) => alphabetOf(n))),
		union(live.map((n) => edgeOf(n, "start").set)),
		union(live.map((n) => edgeOf(n, "end").set)),
		live.some((n) => edgeOf(n, "start").empty),
		proved
	)
}

/** Two shapes of one value: what each says of it, the verdict the first's (the value's own) where the meet proves none. */
const meet = (a: TextShape, b: TextShape): TextShape =>
	shaped(
		intersection(a.alphabet, b.alphabet),
		intersection(a.first, b.first),
		intersection(a.last, b.last),
		a.empty && b.empty,
		a.nfc
	)

/**
 * What a cond's predicate establishes of the texts it matches where it holds (a Logic.when of Text.matches lowers so,
 * its parameter its subject restated): each text subject of a Text.matches the predicate is, or a conjunct of it is, met
 * with its pattern's shape (patternShape), by the value the subject computes (ir/expr.ts ExprValues), which its every
 * restatement in the branch computes too; nothing for a match of a pattern a call states, whose values no text
 * analysis knows, nor for any other predicate.
 */
const matchedShapes = (
	predicate: ScalarExpr,
	of: (e: ScalarExpr) => TextShape,
	patterns: PatternAutomata,
	values: ExprValues
): ReadonlyMap<ExprValue, TextShape> => {
	if (predicate.kind !== "op" || predicate.form === "callMatch") {
		return new Map()
	}
	if (predicate.form === "match") {
		const subject = predicate.args.find((a) => isText(a.type)) ?? defect("a match's text operand")
		return new Map([
			[values.of(subject), meet(of(subject), patternShape(predicate.patterns, patterns))]
		])
	}
	const op = nativeOp(predicate.op) ?? defect("the native node of an operation a term names")
	return op.fn === "and"
		? new Map(predicate.args.flatMap((a) => [...matchedShapes(a, of, patterns, values)]))
		: new Map()
}

/**
 * The shape of each text term of a generation (TextShape), each node's computed once over its operands' (a term is a
 * DAG): a stored or written value by its type (typeShape), a closed relation's payload read (C.at) by the texts its
 * rows hold there, any of which it may read (closedTexts), a variant's field by its type and the verdict of
 * the variant it reads (storedVerdict), a literal by its value, a cond's and a case
 * analysis's by their arms, a coercion by its operand, a native operation by its rule (operationShape), and a declared
 * function's value, which PostgreSQL alone computes, unproved.
 */
const textShapes = (
	reads: ShapeReads,
	guarded: ReadonlyMap<ExprValue, TextShape>
): ((e: ScalarExpr) => TextShape) => {
	const { patterns, values } = reads
	const shapes = new Map<ExprId, TextShape>()
	const of = (e: ScalarExpr): TextShape => {
		const known = shapes.get(e.id) ?? guarded.get(values.of(e))
		if (known !== undefined) {
			return known
		}
		const shape = compute(e)
		shapes.set(e.id, shape)
		return shape
	}
	const compute = (e: ScalarExpr): TextShape => {
		switch (e.kind) {
			case "column":
			case "value":
			case "param":
				return typeShape(e.type, patterns)
			case "closedAt": {
				const texts = closedTexts(reads.closed, e.relation, e.field)
				return isNonEmpty(texts) ? joined(texts.map(literalShape)) : typeShape(e.type, patterns)
			}
			case "variant": {
				const { alphabet, first, last, empty } = typeShape(e.type, patterns)
				return shaped(alphabet, first, last, empty, storedVerdict(e.args[0].type, e.args[0], of))
			}
			case "literal":
				return e.value.kind === "text" ? literalShape(e.value.value) : typeShape(e.type, patterns)
			case "cond": {
				const matched = matchedShapes(e.args[0], of, patterns, values)
				const onTrue =
					matched.size === 0
						? of(e.args[1])
						: textShapes(reads, new Map([...guarded, ...matched]))(e.args[1])
				return joined([onTrue, of(e.args[2])])
			}
			case "cases": {
				const [, ...arms] = e.args
				return joined(arms.map(of))
			}
			case "cast":
			case "domainCast": {
				const [operand] = e.args
				return isText(operand.type) ? of(operand) : anyShape(verdict(false, "a cast into text"))
			}
			case "op": {
				const op = nativeOp(e.op) ?? defect("the native node of an operation a term names")
				return operationShape(
					op.fn,
					e.args.map((a) => (isText(a.type) ? of(a) : shaped([], [], [], false, proved))),
					e.args
				)
			}
			case "call":
				return anyShape(verdict(false, `Fn.call(${e.function.name})`))
			case "closedRow":
			case "closedHas":
				return defect(`a text term of ${e.kind}, whose value is no text`)
		}
	}
	return of
}

/**
 * Why a generated field of the declared type `declared` cannot be stored by the term `term`, or undefined when it can:
 * a text whose type's language is proved in NFC (ir/scalar.ts checksNfc) is held to it by its domain, and every other
 * text it stores, its own or a variant arm's, must be proved in NFC (storedVerdict), so that every row a lawful write
 * stores is one PostgreSQL computes in NFC. grizzle never normalizes a text, so an unproved one is refused here,
 * naming the operation, never at a write; its column then carries no NFC CHECK (physical/text/storage.ts nfcText
 * generationProves).
 */
export const generatedNfcRule = (
	declared: ScalarType,
	term: ScalarExpr,
	patterns: PatternAutomata,
	closed: ClosedRelations
): GeneratedRule | undefined => {
	const nfc = storedVerdict(
		declared,
		term,
		textShapes({ patterns, closed, values: new ExprValues() }, new Map())
	)
	return nfc.kind === "proved" ? undefined : { kind: "notNfc", operation: nfc.operation }
}
