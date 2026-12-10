/**
 * The lexical forms of scalar/lexical.ts, each held to three oracles:
 *
 * - **its second definition:** every form is a pattern (formSource), which str.regex, Text.matches and the inclusion
 *   proof read, and a scan (lexicalValue), which the host evaluator reads; the host NFA's membership of a text in the
 *   pattern (scalar/regex/nfa.ts) must be exactly the scan's;
 * - **the specification as a checker:** each candidate is built from the parts XML Schema's lexical space spells
 *   (sign, digits either side of a point, exponent; year, month, day), and whether it is a member, and the value it
 *   names, follow from those parts alone: an integer in its carrier's range; a decimal's significant digits against
 *   the typmod; a double's value as ECMAScript's StringToNumber reads it, correctly rounded for the at most 20
 *   significant digits a candidate has, a zero's sign its own; a double's text of any digits by the IEEE 754 conversion written from its
 *   definition (test/support/oracle/evaluate/double-text.ts); a date's validity and day number as the proleptic
 *   Gregorian calendar of ECMAScript's Date gives them;
 * - **the inclusion walk's own refutation:** a pattern pair the walk calls included admits no walk of the inner
 *   pattern's NFA outside the outer's language, and a refuted pair's witness is a member of the inner and not of the
 *   outer, both judged by the host NFA, an implementation apart from the canonical DFAs the walk reads.
 *
 * Candidates are members by construction, near every boundary a form draws (the carriers' ranges, the typmod's
 * digits, the exponent bound, leap days, year 0000 and 10000), and named corruptions of them.
 *
 * lexicalForm reads a field of every kind a relation holds as its declared type: a field typed as a type with a form
 * and an accumulated field, whose form's candidates are exactly the members of the pattern and bytes it gives, and
 * drawn(natural), of natural, a domain, which has no form.
 *
 * A parse's lexical precondition, of an integer, a decimal, a double's text and a boolean, is proved exactly when the
 * operand's language is inside the form, by its type or by a matches guard, and a decimal's exactly when its bytes are
 * within the form's besides; a refusal names the remedy. A drawn pattern the text analysis refuses is no case of them,
 * and is given up, counted, never passed.
 *
 * Features: every shape of candidate; every lexical kind; an included and a refuted pair; each route admitted and
 * refused, a decimal's refused by its language and by its bytes; each kind of field lexicalForm reads.
 */

import { type DfaOutcome, fewestBytes, minimalDfa } from "@bjornpagen/grizzle-text/regex/dfa"
import { type Inclusion, inclusion } from "@bjornpagen/grizzle-text/regex/inclusion"
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import { Matcher } from "@bjornpagen/grizzle-text/regex/match"
import { buildNfa, type Nfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { includedWithin } from "@bjornpagen/grizzle-text/regex/within"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import type { CompileReasonTag } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { dayNumber, toCalendarDate } from "#compiler/ir/date.ts"
import type { ExprDesc } from "#compiler/ir/desc.ts"
import { bytesOctets } from "#compiler/ir/scalar.ts"
import { schema } from "#compiler/public/schema.ts"
import { numericText, lexicalForm } from "#compiler/public/text.ts"
import {
	numericTextMaxBytes,
	formBytes,
	formSource,
	type LexicalTarget,
	lexicalValue
} from "#compiler/scalar/lexical.ts"
import { analyzeText } from "#compiler/text/refinement.ts"
import { refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import {
	candidateGen,
	dateDays,
	sameValue,
	type Shape,
	shapes,
	targetGen
} from "#test/support/lexical.ts"
import { checkedIn } from "#test/support/policy.ts"
import {
	baseParams,
	field,
	lowerWith,
	plainRender,
	renderSql,
	testPg
} from "#test/support/unit/compute/support.ts"
import { admittedPatternOver, walkGen } from "#test/support/unit/text/generators.ts"
import { formBytesBox, matchBytesBox } from "#test/unit/scalar/lexical.dictionary.ts"
import {
	admittedMaxPrecision,
	alphabet,
	type CheckFeature,
	checkTargets,
	decimalBoundGen,
	type DecimalFeature,
	decimalRelation,
	domainForm,
	formBytesRelation,
	type FormBytesRoute,
	formBytesRoutes,
	type InclusionFeature,
	type LexicalFieldFeature,
	lexicalFieldGen,
	lexicalFieldOf,
	lexicalFieldSituations,
	longestMember,
	nfaOf,
	pairGen,
	roundDouble,
	type Route,
	bytesText,
	matchBytesCase,
	type MatchBytesRoute,
	matchBytesRoutes
} from "#test/unit/scalar/lexical.fixtures.ts"

/** A pattern automaton's minimization at the text analysis's bounds, what an inclusion compares. */
const minimal = (nfa: Nfa): DfaOutcome => minimalDfa(nfa, regexDfaLimits)

/**
 * Whether the inner automaton's language within `bytes` UTF-8 bytes (every member where they are unbounded) lies inside
 * the outer's: the one inclusion judgment of texts (scalar/regex/inclusion.ts languageIncludes) restated over the two
 * minimizations, its walk grizzle-text's own (regex/within.ts includedWithin), its verdict's kind.
 */
const includedInBytes = (inner: Nfa, bytes: number, outer: Nfa): Inclusion["kind"] => {
	if (!Number.isFinite(bytes)) {
		return inclusion([minimal(inner)], [minimal(outer)], regexDfaLimits).kind
	}
	const a = minimal(inner)
	const b = minimal(outer)
	return a.kind === "minimal" && b.kind === "minimal"
		? includedWithin(a.dfa, bytes, b.dfa, regexDfaLimits).kind
		: "bounded"
}

/**
 * Lexical forms each form's pattern and its scan agree on every candidate, and a member names XML Schema's value.
 *
 * Budget: its suite's count before the conversion (unit/scalar/lexical-forms: 4000 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const lexicalFormsEachFormsPatternAndItsScanAgreeOnEveryCandidateAndAMemberNamesXMLSchemasValue =
	property.explore(candidateGen, {
		needs: {},
		situations: shapes satisfies ReadonlyArray<Reached<Shape>>,
		check: (_, run: Case<Shape>) => (c) =>
			Effect.sync(() => {
				run.note(c.shape)
				const label = `${Formatter.format(c.target)} ${Formatter.format(c.text)}`
				const scanned = lexicalValue(c.target, c.text, roundDouble)
				const octets = bytesOctets(formBytes(c.target))
				assert.equal(
					Matcher.of(nfaOf(formSource(c.target))).matches(c.text) &&
						(octets === undefined || utf8Length(c.text) <= octets),
					c.member,
					`${label}: pattern and bytes`
				)
				assert.equal(scanned !== undefined, c.member, `${label}: scan`)
				if (c.target.kind === "double" && c.member) {
					assert.ok(
						Matcher.of(nfaOf(formSource({ kind: "float8Text" }))).matches(c.text),
						`${label}: the bounded double form lies inside float8Text`
					)
				}
				if (c.member) {
					assert.ok(sameValue(scanned, c.value), `${label}: value ${Formatter.format(scanned)}`)
				}
				if (c.target.kind === "date" && c.member) {
					const [y, m, d] = Arr.map(Str.split("-")(c.text), Number)
					assert.equal(
						dayNumber(succeeded(toCalendarDate(c.text))),
						dateDays(defined(y, "year"), defined(m, "month"), defined(d, "day")),
						`${label}: day number`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "XML Schema's lexical spaces built from their parts, against the form's pattern and its scan"
		},
		budget: { floor: 1000, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original: '\t\t\t\treturn "true|false|1|0"',
				replacement: '\t\t\t\treturn "true|false|1|0|yes"',
				why: 'The boolean form\'s pattern admits "yes", which its scan does not; the second-definition property fails.'
			},
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original: '(?:[eE][+-]?[0-9]+)?|-?INF|NaN"',
				replacement: '(?:[eE][+-]?[0-9]+)?|[+-]?INF|NaN"',
				why: 'float8Text\'s pattern admits "+INF", which XML Schema 1.0\'s xs:double lexical space does not hold; the "+INF" candidate fails.'
			},
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original: '\t\ttext === "INF" ||\n\t\ttext === "-INF" ||',
				replacement: '\t\ttext === "INF" ||\n\t\ttext === "+INF" ||\n\t\ttext === "-INF" ||',
				why: 'float8Text\'s scan reads "+INF" as Infinity, which XML Schema 1.0 does not; the "+INF" candidate fails.'
			},
			{
				file: "packages/engine/src/scalar/compute/cast.ts",
				original: "\treturn negative ? -magnitude : magnitude\n",
				replacement: "\treturn magnitude === 0 ? 0 : negative ? -magnitude : magnitude\n",
				why: "The host rounds a negative rational to the one zero: a double's text of a negative zero, -0 or -000.0e-293, parses to 0, where ECMAScript, XML Schema's lexical mapping and PostgreSQL's float8in read -0."
			}
		]
	})

/**
 * A field's lexical form is its declared type's, whatever kind of field it is: for a caller's descriptor, an accumulated
 * field of it and drawn(natural), the candidates of the declared type's form, built from XML
 * Schema's parts, are exactly the members of lexicalForm's pattern for the field, within the form's bytes, and of the
 * pattern of lexical's text field.
 *
 * Budget: a thousand candidates, each kind of field drawn alike, every candidate shape of a type's form among them.
 */
export const aFieldsLexicalFormIsItsDeclaredTypesWhateverKindOfFieldItIs = property.explore(
	lexicalFieldGen,
	{
		needs: {},
		situations: lexicalFieldSituations satisfies ReadonlyArray<Reached<LexicalFieldFeature>>,
		check: (_, run: Case<LexicalFieldFeature>) => (c) =>
			Effect.sync(() => {
				run.note(`reads ${c.reading}`)
				const field = lexicalFieldOf(c)
				const label = `${c.reading} ${Formatter.format(c.target)} ${Formatter.format(c.candidate.text)}`
				if (c.reading === "drawn") {
					throwsRefused(() => lexicalForm(field), "Refused", `${label}: natural, a domain`)
					return
				}
				const form = lexicalForm(field)
				const octets = bytesOctets(form.bytes)
				const admits = (source: string): boolean =>
					Matcher.of(nfaOf(source)).matches(c.candidate.text) &&
					(octets === undefined || utf8Length(c.candidate.text) <= octets)
				assert.equal(admits(form.source), c.candidate.member, `${label}: lexicalForm's pattern`)
				assert.deepEqual(form.bytes, formBytes(c.target), `${label}: lexicalForm's bytes`)
			}),
		oracle: {
			kind: "specification",
			name: "XML Schema's lexical spaces built from their parts, against the patterns lexicalForm gives for a field of every kind"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/relation.ts",
				original:
					'\tfieldEntries.set(value, { kind: "written", writing: { kind: "drawn" } })\n\tregisterWrittenField(value, type)\n',
				replacement: '\tfieldEntries.set(value, { kind: "written", writing: { kind: "drawn" } })\n',
				why: "drawn(natural) registers no type its values are of (scalar/registry.ts registerWrittenField), so the one reading of a field as its declared type (describeDeclared) reads none for a drawn field: lexicalForm refuses it as MalformedDescription where it refuses its type, natural, a domain, as UnsupportedOperation."
			}
		]
	}
)

/** Lexical forms is admitted by the text analysis as a refinement str.regex types a field by, for every typmod in a box. */
export const lexicalFormsIsAdmittedByTheTextAnalysisAsARefinementStrRegexTypesAFieldByForEveryTypmodInABox =
	property.exhaust(finite(targetGen(admittedMaxPrecision)), {
		needs: {},
		situations: [
			"integer",
			"decimal",
			"double",
			"boolean",
			"date",
			"float8Text",
			"numericText"
		] satisfies ReadonlyArray<Reached<LexicalTarget["kind"]>>,
		check: (_, c: Case<LexicalTarget["kind"]>) => (t) =>
			Effect.sync(() => {
				c.note(t.kind)
				const analyzed = analyzeText(
					[{ source: formSource(t), flags: "u" }],
					SourceLoc("lexicalForm", [])
				)
				assert.equal(
					analyzed.ok ? analyzed.value.check.kind : "refused",
					"regex",
					`${Formatter.format(t)}'s form is an admitted refinement`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the text analysis's admission (text/refinement.ts)"
		},
		box: "every integer carrier, numeric(p, s) for p from 1 to 12 and s from 0 to p, and every other kind",
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/parse.ts",
				original: '\t\tif (c !== cp("\\\\")) {',
				replacement: '\t\tif (c === cp("\\\\")) {',
				why: "Operator mutant (comparison) at packages/engine/src/scalar/regex/parse.ts:914 in <module>: `!==` becomes `===`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Language inclusion an included pair admits no member of the inner pattern outside the outer, and a refuted pair's
 * witness separates them.
 *
 * Budget: its suite's count before the conversion (unit/scalar/lexical-inclusion: 1500 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const languageInclusionAnIncludedPairAdmitsNoMemberOfTheInnerPatternOutsideTheOuterAndARefutedPairsWitnessSeparatesThem =
	property.explore(
		(source) => {
			const pair = source.draw(pairGen)
			const parsed = parsePattern(pair.inner, "u")
			return {
				...pair,
				walks: parsed.ok
					? source.draw(array(walkGen(buildNfa(parsed.value)), { min: 1, max: 16 }))
					: []
			}
		},
		{
			needs: {},
			situations: ["included", "refuted"] satisfies ReadonlyArray<Reached<InclusionFeature>>,
			check:
				(_, run: Case<InclusionFeature>) =>
				({ inner, outer, walks }) =>
					Effect.sync(() => {
						const a = parsePattern(inner, "u")
						const b = parsePattern(outer, "u")
						if (!a.ok || !b.ok) {
							return assert.fail(`${inner} and ${outer}: admitted patterns parse`)
						}
						const innerNfa = buildNfa(a.value)
						const outerNfa = buildNfa(b.value)
						const result = inclusion([minimal(innerNfa)], [minimal(outerNfa)], regexDfaLimits)
						run.note(result.kind)
						const label = `/${inner}/ in /${outer}/`
						switch (result.kind) {
							case "included":
								for (const w of walks) {
									if (w !== undefined) {
										assert.ok(Matcher.of(innerNfa).matches(w), `${label}: a walk is a member`)
										assert.ok(
											Matcher.of(outerNfa).matches(w),
											`${label}: ${Formatter.format(w)} is in the outer`
										)
									}
								}
								return
							case "refuted":
								assert.ok(
									Matcher.of(innerNfa).matches(result.witness),
									`${label}: the witness is in the inner`
								)
								assert.ok(
									!Matcher.of(outerNfa).matches(result.witness),
									`${label}: the witness is not in the outer`
								)
								return
							case "bounded":
								return
						}
					}),
			oracle: {
				kind: "second-implementation",
				name: "the host NFA's membership (scalar/regex/nfa.ts)"
			},
			budget: { floor: 375, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/inclusion.ts",
					original: '\t\t\treturn { kind: "refuted", witness: witness(at) }',
					replacement: '\t\t\treturn { kind: "included" }',
					why: "The inclusion walk calls every pair it reaches included, never refuted; the inclusion walk's refutation property fails, and the parse properties with it."
				}
			]
		}
	)

/**
 * A parse's lexical precondition is proved exactly when the operand's language is inside the form, by its type or by a
 * matches guard.
 *
 * Budget: its suite's count before the conversion (unit/scalar/lexical-proved: 600 independent cases and 16 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const aParsesLexicalPreconditionIsProvedExactlyWhenTheOperandsLanguageIsInsideTheFormByItsTypeOrByAMatchesGuard =
	property.explore(
		(source) => ({
			pattern: `^(?:${source.draw(admittedPatternOver(alphabet))})$`,
			target: source.draw(element(checkTargets)),
			route: source.draw(element<Route>(["type", "guard"]))
		}),
		{
			needs: {},
			situations: [
				"type admitted",
				"type refused",
				"guard admitted",
				"guard refused"
			] satisfies ReadonlyArray<Reached<CheckFeature>>,
			check:
				(_, run: Case<CheckFeature>) =>
				({ pattern, target: [target, build], route }) =>
					Effect.sync(() => {
						assert.ok(
							analyzeText([{ source: pattern, flags: "u" }], SourceLoc("str.regex", [])).ok,
							`${pattern}: an admitted pattern's text analyzes`
						)
						const verdict = inclusion(
							[minimal(nfaOf(pattern))],
							[minimal(nfaOf(formSource(target)))],
							regexDfaLimits
						).kind
						const checked = checkedIn(schema("Lexical", [build(pattern, route)], []))
						run.note(`${route} ${checked.ok ? "admitted" : "refused"}`)
						assert.equal(
							checked.ok,
							verdict === "included",
							`/${pattern}/ as ${Formatter.format(target)}`
						)
						if (!checked.ok) {
							/** A comparison past the analysis bounds decides nothing, which names them, not a missing guard. */
							const expected: CompileReasonTag =
								verdict === "bounded" ? "ResourceBound" : "PartialOperation"
							assert.equal(checked.error.reason._tag, expected, pattern)
						}
					}),
			oracle: {
				kind: "second-implementation",
				name: "language inclusion of the pattern in the form (scalar/regex/inclusion.ts)"
			},
			budget: { floor: 150, steered: 16 },
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/inclusion.ts",
					original: '\t\t\treturn { kind: "refuted", witness: witness(at) }',
					replacement: '\t\t\treturn { kind: "included" }',
					why: "The inclusion walk calls every pair it reaches included, never refuted; the inclusion walk's refutation property fails, and the parse properties with it."
				}
			]
		}
	)

/**
 * A decimal's parse is proved exactly when the operand's language is inside numericText and its bytes within the
 * form's, by its type or by guards.
 *
 * Budget: its suite's count before the conversion (unit/scalar/lexical-decimal-proved: 600 independent cases and 240
 * steered, Vitest at grizzle 4ca3036a).
 */
export const aDecimalsParseIsProvedExactlyWhenTheOperandsLanguageIsInsideDecimalTextAndItsBytesWithinTheFormsByItsTypeOrByGuards =
	property.explore(
		(source) => ({
			pattern: `^(?:${source.draw(admittedPatternOver(alphabet))})$`,
			route: source.draw(element<Route>(["type", "guard"])),
			bound: source.draw(decimalBoundGen)
		}),
		{
			needs: {},
			situations: [
				"type admitted",
				"type refused by its language",
				"type refused by its bytes",
				"guard admitted",
				"guard refused by its language",
				"guard refused by its bytes"
			] satisfies ReadonlyArray<Reached<DecimalFeature>>,
			check:
				(_, run: Case<DecimalFeature>) =>
				({ pattern, route, bound }) =>
					Effect.sync(() => {
						const analyzed = analyzeText(
							[{ source: pattern, flags: "u" }],
							SourceLoc("str.regex", [])
						)
						if (!analyzed.ok) {
							return assert.fail(`${pattern}: an admitted pattern's text analyzes`)
						}
						const language = inclusion(
							[minimal(nfaOf(pattern))],
							[minimal(nfaOf(numericText.source))],
							regexDfaLimits
						).kind
						const check = analyzed.value.check
						const patternBytes =
							check.kind === "tautology" || check.bounds === undefined
								? Number.POSITIVE_INFINITY
								: check.bounds.bytes
						const bytes = Math.min(
							patternBytes,
							bound.kind === "bytes" ? bound.bytes : Number.POSITIVE_INFINITY
						)
						/** The judgment within the operand's bytes; the remedy reads the language alone (lexicalRemedy). */
						const verdict = includedInBytes(nfaOf(pattern), bytes, nfaOf(numericText.source))
						const withinBytes =
							bytes <= numericTextMaxBytes ||
							(verdict === "included" &&
								bytes < patternBytes &&
								longestMember(nfaOf(pattern), bytes) <= numericTextMaxBytes)
						const label = `/${pattern}/ by ${route} within ${Formatter.format(bound)}`
						/**
						 * A bound no member of the pattern is within makes a text of no value: a type's declaration of it is refused
						 * where it is written, and a guard's branch typed by it where the guard is compiled, as every text of an
						 * empty language is.
						 */
						const own = minimal(nfaOf(pattern))
						const shortest = own.kind === "minimal" ? fewestBytes(own.dfa) : undefined
						if (bound.kind === "bytes" && shortest !== undefined && shortest > bound.bytes) {
							if (route === "type") {
								throwsRefused(
									() => decimalRelation(pattern, route, bound),
									"UnsupportedOperation",
									`${label}: no member within the bound`
								)
							} else {
								refused(
									checkedIn(schema("DecimalLexical", [decimalRelation(pattern, route, bound)], [])),
									"UnsupportedOperation",
									`${label}: no member within the bound`
								)
							}
							run.note(`${route} refused by its bytes`)
							return
						}
						const checked = checkedIn(
							schema("DecimalLexical", [decimalRelation(pattern, route, bound)], [])
						)
						if (verdict === "included" && withinBytes) {
							assert.ok(checked.ok, `${label}: ${checked.ok ? "" : checked.error.message}`)
							run.note(`${route} admitted`)
							return
						}
						assert.ok(!checked.ok, `${label}: refused`)
						const reason = checked.error.reason
						if (verdict === "bounded") {
							assert.equal(reason._tag, "ResourceBound", label)
							return
						}
						assert.ok(reason._tag === "PartialOperation", `${label}: refused as ${reason._tag}`)
						assert.equal(reason.precondition, "lexical", label)
						assert.deepEqual(
							reason.guard,
							language === "included"
								? { kind: "octets", bytes: numericTextMaxBytes }
								: { kind: "matches", pattern: "numericText" },
							label
						)
						run.note(
							verdict === "included"
								? `${route} refused by its bytes`
								: `${route} refused by its language`
						)
					}),
			oracle: {
				kind: "second-implementation",
				name: "language inclusion of the pattern in numericText (scalar/regex/inclusion.ts) and the bytes of its longest member within the bound the text analysis and the str.bytes prove, by the host matcher's walk"
			},
			budget: { floor: 150, steered: 240 },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/compute/lower.ts",
					original:
						'\treturn formIncludes(regex.patterns, lexical, patterns).kind === "included"\n\t\t? { kind: "octets", bytes: octets }',
					replacement:
						'\treturn formIncludes(regex.patterns, lexical, patterns).kind === "included"\n\t\t? { kind: "octets", bytes: octets + 1 }',
					why: "A decimal parse's remedy bounds the operand's bytes one past the form's bound; the parse precondition's remedy property fails."
				}
			]
		}
	)

/**
 * A lexical form is one value, its pattern and its byte bound (scalar/regex/pattern.ts Pattern bytes), which Text.matches
 * and str.regex both take: a match of numericText guards Text.parseNumeric over any text, its branch's text within the
 * form's bytes; a field typed str.matches(numericText) parses total; a field typed by an exact integer's form, within its
 * digits, casts into it total; and lexicalForm of a domain, whose values are fewer than its base's form names, is
 * refused.
 *
 * Oracle: the specification, docs/reads-and-writes.md "Parsing text". Features: every route.
 */
export const aLexicalFormsByteBoundRidesOnItsPatternSoItsMatchAndItsFieldProveTheParseTotal =
	property.exhaust(finite(word(formBytesBox)), {
		needs: {},
		situations: formBytesRoutes satisfies ReadonlyArray<Reached<FormBytesRoute>>,
		check: (_, run: Case<FormBytesRoute>) => (route) =>
			Effect.sync(() => {
				run.note(route)
				if (route === "a domain's form") {
					throwsRefused(domainForm, "Refused", "lexicalForm(natural)")
					return
				}
				const checked = checkedIn(schema("FormBytes", [formBytesRelation(route)], []))
				assert.ok(checked.ok, `${route}: ${checked.ok ? "" : checked.error.message}`)
			}),
		oracle: {
			kind: "specification",
			name: "docs/reads-and-writes.md Parsing text: a lexical form's language within its bytes"
		},
		box: "every route: numericText's guard, numericText's field, an exact integer's field, a domain's form",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/builders.ts",
				original:
					'\t\t\t\t\tguard: { kind: "matches", pattern: pattern.value, bytes: pattern.bytes }\n',
				replacement:
					'\t\t\t\t\tguard: { kind: "matches", pattern: pattern.value, bytes: unboundedBytes }\n',
				why: "A match's guard drops its pattern's byte bound, so its branch's text is numericText's grammar of any bytes, and the parse over it is refused PartialOperation with the precondition lexical."
			},
			{
				file: "packages/engine/src/scalar/regex/pattern.ts",
				original: "\t\treturn Object.freeze(new Pattern(source, value.value, formBytes(target)))\n",
				replacement: "\t\treturn Object.freeze(new Pattern(source, value.value, unboundedBytes))\n",
				why: "A lexical form's Pattern holds no byte bound, so numericText's field and guard are its grammar of any bytes, and their parse is refused."
			},
			{
				file: "packages/engine/src/public/text.ts",
				original: "\tif (scalar.domain !== undefined) {\n",
				replacement: "\tif (false) {\n",
				why: "lexicalForm reads a domain as its base, so lexicalForm(natural) is int8's form, whose cast into natural is not total."
			}
		]
	})

/**
 * A match of a lexical form states its byte bound beside its pattern only where its subject's own type does not prove
 * it (scalar/compute/typing.ts matchesOver): numericText's match, as a predicate and as a Logic.when guard, over a text
 * of 64 bytes or of exactly the form's bytes tests no octet_length, and over a text a byte past them or of no bound
 * tests it, so a check provable from the field's own bound compiles to no test of it.
 *
 * Oracle: the specification, docs/reads-and-writes.md "Parsing text", which states the byte test only where the subject's
 * type leaves its bytes unproved. Features: every route.
 */
export const aMatchOfALexicalFormTestsItsBytesOnlyWhereItsSubjectsTypeLeavesThemUnproved =
	property.exhaust(finite(word(matchBytesBox)), {
		needs: {},
		situations: matchBytesRoutes satisfies ReadonlyArray<Reached<MatchBytesRoute>>,
		check: (_, run: Case<MatchBytesRoute>) => (route) =>
			Effect.sync(() => {
				run.note(route)
				const { site, subject } = matchBytesCase[route]
				const type =
					subject.kind === "bounded" && site !== "branch"
						? field(bytesText(subject.octets), "text").scalar
						: testPg.text.scalar
				const pattern: ExprDesc = { kind: "literal", value: numericText.value }
				const match: ExprDesc = {
					kind: "compute",
					fn: "matchesWithin",
					args: [{ kind: "var", var: "s" }, pattern],
					octets: numericTextMaxBytes
				}
				const desc: ExprDesc =
					site === "predicate"
						? match
						: site === "branch"
							? {
									kind: "when",
									guard: {
										kind: "within",
										low: 0,
										high: subject.kind === "bounded" ? subject.octets : 0
									},
									subject: {
										kind: "compute",
										fn: "octetLength",
										args: [{ kind: "var", var: "s" }]
									},
									proved: match,
									otherwise: { kind: "literal", value: false }
								}
							: {
									kind: "when",
									guard: { kind: "matches", pattern: numericText.value, bytes: numericText.bytes },
									subject: { kind: "var", var: "s" },
									proved: { kind: "literal", value: true, type: { kind: "pg", type: "bool" } },
									otherwise: { kind: "literal", value: false }
								}
				const lowered = succeeded(
					lowerWith("check", desc, { s: { kind: "column", type } }, true, baseParams),
					route
				)
				const sql = renderSql(lowered.root.expr, plainRender)
				const proved = subject.kind === "bounded" && subject.octets <= numericTextMaxBytes
				/** The byte guard of a branch site counts its text once, apart from the match's. */
				const tests = Str.split("octet_length")(sql).length - 1
				assert.equal(tests, (site === "branch" ? 1 : 0) + (proved ? 0 : 1), `${route}: ${sql}`)
				if (!proved) {
					assert.ok(
						Str.includes(`BETWEEN 0 AND ${numericTextMaxBytes} AND `)(sql),
						`${route}: the byte test stands before the match, the cheaper first: ${sql}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "docs/reads-and-writes.md Parsing text: a match of a lexical form tests its bytes only where its subject's type leaves them unproved"
		},
		box: "every route: a predicate and a guard, over 64 bytes, the form's bytes, a byte past them and no bound, and a predicate in a byte guard's branch within 64 bytes and past the form's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\t\tif (bytes.kind === "unbounded" || this.ownBytesWithin(subject, bytes.octets)) {\n',
				replacement: '\t\tif (bytes.kind === "unbounded") {\n',
				why: "A match states its form's bytes whatever its subject's type proves, so a match over 64 bytes tests octet_length."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\treturn own !== undefined && own <= octets\n",
				replacement: "\t\treturn own !== undefined\n",
				why: "Any byte bound of the subject's is taken to prove the form's, so a match over a byte past the form's tests no octet_length."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\tconst own = textBoundsOf(subject.nominal)?.bytes\n",
				replacement: "\t\tconst own = textBoundsOf(subject.actual)?.bytes\n",
				why: "The subject's bound is read off its value type, never its branch's narrowing, so a match in a byte guard's branch within 64 bytes tests octet_length again."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\t\t[within, match],\n",
				replacement: "\t\t\t[match, within],\n",
				why: "The match is tested before the bytes, so PostgreSQL runs the regex over a text the cheaper byte test refuses."
			}
		]
	})
