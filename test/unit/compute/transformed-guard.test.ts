/**
 * Text's transforms (collapse, a translation, lowerAscii, replaceWhitespace, a cast into the text's own type)
 * as a guard and a cast read their images, each property stated in full at its own description below:
 *
 * - A guard over a transformed text proves a partial operation exactly when the transform's image and the guard's
 *   pattern together lie inside the operation's form. Oracle: language inclusion of the image as README states it.
 * - A chain of transforms cast into a byte-bounded text compiles exactly when its language lies inside the target's
 *   pattern and its bytes within the target's bound, every image evaluated on the host within the bound. Oracle: each
 *   step's language and bytes as README states them, by a dynamic program over counts of characters and bytes.
 * - A token of a text, its piece under the split of its collapse at its spaces (r.tokens), cast into a byte-bounded text
 *   under a guard of its bytes, compiles exactly when a run of the text's characters but whitespace lies inside the
 *   target's pattern (scalar/regex/whitespace.ts tokenSource): a token of a pantry attribute's value, XML's characters,
 *   is a QTI identifier's, which edullm's WalkCategory keys, where every token was a run of no whitespace of any
 *   character and the cast was refused. Oracle: language inclusion of the token's language as README states it.
 *
 * Features: each route admitted and refused, for the guard and for the byte cast; each text and target of a token.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { boundaryBefore } from "@bjornpagen/grizzle-text/nfc"
import { within } from "@bjornpagen/grizzle-text/regex/charset"
import { inclusion } from "@bjornpagen/grizzle-text/regex/inclusion"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { alphabetOf } from "@bjornpagen/grizzle-text/regex/source"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"

import {
	type CanonicalDfa,
	type DfaOutcome,
	intersectionDfa,
	isUniversal,
	minimalDfa
} from "@bjornpagen/grizzle-text/regex/dfa"
import { regexDfaLimits } from "@bjornpagen/grizzle-text/regex/limits"
import type { Nfa } from "@bjornpagen/grizzle-text/regex/nfa"
import { includedWithin } from "@bjornpagen/grizzle-text/regex/within"
import { assert, defined } from "@bjornpagen/testing/assert"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { generatedField } from "#compiler/schema/relation.ts"
import { regexField } from "#compiler/text/field.ts"
import { analyzeText } from "#compiler/text/refinement.ts"
import { refused } from "#test/support/assert.ts"
import { Id } from "#test/support/ids.ts"
import { checkedIn } from "#test/support/policy.ts"
import { jsMatcher } from "#test/support/regex.ts"
import {
	boundedTargets,
	byteCaseSpace,
	type ByteFeature,
	byteSituations,
	bytesOf,
	castUnder,
	chained,
	type Feature,
	formOf,
	hostChain,
	hostStep,
	imageOf,
	installsStored,
	isTranslating,
	kindsOver,
	languageSources,
	lettersIn,
	longestWithin,
	mapOf,
	mostOf,
	nfaOf,
	operandLanguage,
	operandPattern,
	projected,
	relationOf,
	guardSituations,
	guardSpace,
	stepped,
	type TokenCase,
	tokenCastSchema,
	tokenLanguage,
	type TokenTargetName,
	tokenTargetNames,
	tokenTargets,
	type TokenTextName,
	tokenTextNames,
	typedWithin
} from "#test/unit/compute/transformed-guard.fixtures.ts"

/** A pattern automaton's minimization at the text analysis's bounds, what an inclusion compares. */
const minimal = (nfa: Nfa): DfaOutcome => minimalDfa(nfa, regexDfaLimits)

/**
 * The canonical DFA of the intersection of languages, each by its minimization, as the text analysis builds a
 * conjunction's: none where any passes the bounds.
 */
const intersectionOf = (
	outcomes: Arr.NonEmptyReadonlyArray<DfaOutcome>
): CanonicalDfa | undefined => {
	const [first, ...rest] = Arr.flatMap(outcomes, (o) => (o.kind === "minimal" ? [o.dfa] : []))
	if (first === undefined || rest.length + 1 !== outcomes.length) {
		return undefined
	}
	const product = intersectionDfa([first, ...rest], regexDfaLimits)
	return product.kind === "minimal" ? product.dfa : undefined
}

/**
 * A guard over a transformed text proves a partial operation exactly when the transform's image and the guard's pattern
 * together lie inside its form.
 *
 * @limitKind derived
 * @owner test/unit/compute/transformed-guard.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 200, a quarter of 800, its suite's before it was a property
 *   (test/unit/compute/transformed-guard.test.ts at 4ca3036a); steered, one case per situation: each steered case
 *   reaches the situation its turn aims at by construction (transformed-guard.fixtures.ts guardSpace: each route under
 *   a guard that proves the integer form alone, and under one of letters), and the runner's turns aim a window's cases
 *   at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const aGuardOverATransformedTextProvesAPartialOperationExactlyWhenTheTransformsImageAndTheGuardsPatternTogetherLieInsideItsForm =
	property.explore(guardSpace, {
		needs: {},
		budget: { floor: 200, steered: guardSituations.length },
		situations: guardSituations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, run: CaseOf<Feature>) => (c) =>
			Effect.sync(() => {
				if (!analyzeText([{ source: c.guard, flags: "u" }], SourceLoc("guard", [])).ok) {
					return
				}
				const image = imageOf(c.transform)
				const checked = checkedIn(schema("Transformed", [relationOf(c)], []))
				run.note(`${c.transform.kind} ${checked.ok ? "admitted" : "refused"}`)
				if (!analyzeText([{ source: c.guard, flags: "u" }, image], SourceLoc("guard", [])).ok) {
					refused(
						checked,
						"UnsupportedOperation",
						`${Formatter.format(c)}: a guard no image value matches is refused`
					)
					return
				}
				const verdict = inclusion(
					[minimal(nfaOf(c.guard, "u")), minimal(nfaOf(image.source, image.flags))],
					[minimal(nfaOf(formOf(c.operation), "u"))],
					regexDfaLimits
				).kind
				const label = `${Formatter.format(c)}: ${verdict}`
				if (verdict === "bounded") {
					refused(checked, "ResourceBound", label)
					return
				}
				/**
				 * A refined value the compile cannot prove in NFC (check/nfc.ts) is refused as notNfc once its cast is
				 * admitted: never where the guard's pattern holds stable starters alone, which the proof reads off the
				 * guard (a translation of 0 to A of any text under ^ ?[0-9]+ ?$ is admitted), and where it admits a
				 * combining mark only as an included cast would be admitted.
				 */
				const notNfc =
					!checked.ok &&
					checked.error.reason._tag === "GeneratedRefused" &&
					checked.error.reason.rule.kind === "notNfc"
				if (notNfc) {
					const guard = parsePattern(c.guard, "u")
					assert.ok(
						guard.ok &&
							guard.value.kind !== "never" &&
							!within(alphabetOf(guard.value), boundaryBefore),
						`${label}: a guard of stable starters alone proves the value in NFC`
					)
				}
				assert.equal(
					checked.ok || notNfc,
					verdict === "included",
					`${label}, ${checked.ok ? "admitted" : checked.error.message}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "language inclusion of the guard's pattern and the transform's image of every text, as README states it, in the operation's form"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/evaluate.ts",
				original: "!typed.ok",
				replacement: "typed.ok",
				why: "Operator mutant d2966aee28 at packages/engine/src/scalar/compute/evaluate.ts:1325 in admitLiteral: `!typed.ok` becomes `typed.ok`; the property fails (the census, lane TESTPOLICY2)."
			},
			{
				file: "packages/engine/src/check/nfc.ts",
				original: "\t\t\t\t\tmatched.size === 0\n",
				replacement: "\t\t\t\t\ttrue\n",
				why: "The NFC proof reads no when-guard, so a translation of 0 to A of any text under ^ ?[0-9]+ ?$, every value digits, is refused as notNfc."
			}
		]
	})

/**
 * A transformed text's byte bound admits a cast into a bounded text exactly when the bound its operations prove and
 * their language fit it.
 *
 * @limitKind derived
 * @owner test/unit/compute/transformed-guard.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, its suite's before it was a property
 *   (test/unit/compute/transformed-guard.test.ts at 4ca3036a); steered, one case per situation: each steered case
 *   reaches the situation its turn aims at by construction (transformed-guard.fixtures.ts byteCaseSpace: each route
 *   cast into every text with room or a byte short, and a case built for each other situation), and the runner's turns
 *   aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending
 *   after as many steered cases as there are situations
 */
export const aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt =
	property.explore(byteCaseSpace, {
		needs: {},
		budget: { floor: 100, steered: byteSituations.length },
		situations: byteSituations satisfies ReadonlyArray<Reached<ByteFeature>>,
		check: (_, run: CaseOf<ByteFeature>) => (c) =>
			Effect.sync(() => {
				const operand = operandPattern(c.operand)
				const OperandText = str.and(
					str.bytes(c.operand.bytes),
					regexField<string>(operand.source, [operand.flags])
				)
				const first = typedWithin(operandLanguage(c.operand), c.operand.bytes)
				const [head] = c.steps
				const steps = Arr.scan(c.steps, { typed: first, widened: false, fewer: false }, (s, step) =>
					stepped(s.typed, step, first)
				)
				const typed = Arr.lastNonEmpty(steps).typed
				for (const s of steps) {
					if (s.widened) {
						run.note("a translation to wider characters")
					}
					if (s.fewer) {
						run.note("fewer characters than bytes")
					}
				}
				if (c.steps.length === 2) {
					run.note("a chain of two")
				}
				const high =
					c.guard.kind === "bytes" ? Math.max(0, typed.bytes + c.guard.slack) : typed.bytes
				const bound = Math.min(typed.bytes, high)
				const target = defined(boundedTargets[c.target.pattern])
				const bytes = Math.max(0, bound + c.target.slack)
				const TargetText = str.and(
					str.bytes(bytes),
					regexField<string>(target.source, [target.flags])
				)
				const compiled = checkedIn(
					schema(
						"Bounded",
						[
							relation.generated("R", { id: Id, t: OperandText }, ["id"], (r) => ({
								n: generatedField(
									TargetText,
									castUnder(c.guard, chained(c.steps, r.t), high, TargetText),
									[]
								)
							}))
						],
						[]
					)
				)
				/**
				 * A chain whose stored text the compile cannot prove in NFC (check/nfc.ts), ASCII's case fold of any text
				 * among them (W and U+030A fold to w and U+030A, whose NFC is U+1E98), is refused as notNfc once its casts
				 * and bounds are admitted, the last rule a generated field meets: only a chain over any text, whose alphabet
				 * holds combining marks, and never one over the listed characters, each a stable starter. Its bounds are
				 * then judged as admitted.
				 */
				const notNfc =
					!compiled.ok &&
					compiled.error.reason._tag === "GeneratedRefused" &&
					compiled.error.reason.rule.kind === "notNfc"
				if (notNfc) {
					assert.equal(
						c.operand.over.kind,
						"every",
						`${Formatter.format(c)}: a chain over the listed characters is proved in NFC`
					)
				}
				const checked: Result.Result<unknown, CompileError> = notNfc
					? Result.ok(undefined)
					: compiled
				const route = Arr.lastNonEmpty(c.steps).kind
				run.note(`${route} ${checked.ok ? "admitted" : "refused"}`)
				if (installsStored(c.steps, OperandText, TargetText) === "notNfc") {
					assert.equal(
						c.operand.over.kind,
						"every",
						`${Formatter.format(c)}: a chain over the listed characters stored uncast is proved in NFC`
					)
				}
				/**
				 * The one inclusion judgment: the operand's language within its bound inside the target's language. Every
				 * language is inside every text's, whatever bounds the operand's passes, so there the bytes alone decide
				 * (scalar/regex/inclusion.ts bytesHalf): at once where the operand's bound is within the target's, and
				 * past that by the longest member of the operand's language as the analysis types it, which this model
				 * states only as a language within the same bound, often longer than the analysis's (a collapse's
				 * candidate, a concatenation of values shorter than their bound): an admission there is held to the chain's
				 * images below, and a refusal is the bytes' (PartialOperation) or the analysis's bound on the longest member
				 * (ResourceBound), never with its longest member within them. Past this model's own bounds it decides
				 * nothing, and the analysis may: a refusal is the bound's or the judgment's, an admission held to the images.
				 */
				const inner = intersectionOf(
					Arr.map(languageSources(typed.language), (source) => minimal(nfaOf(source, "u")))
				)
				const outer = minimal(nfaOf(target.source, target.flags))
				const longest = longestWithin(typed.language, bound)
				const universal = outer.kind === "minimal" && isUniversal(outer.dfa)
				const label = `${Formatter.format(c)}: within ${bound} bytes, its longest text ${longest}, cast into ${bytes}`
				if (universal && bound > bytes) {
					if (!checked.ok) {
						assert.ok(
							checked.error.reason._tag === "PartialOperation" ||
								checked.error.reason._tag === "ResourceBound",
							`${label}: refused as ${checked.error.reason._tag}`
						)
						assert.ok(
							longest > bytes || checked.error.reason._tag === "ResourceBound",
							`${label}: refused by its bytes, its longest within them`
						)
						if (checked.error.reason._tag === "PartialOperation") {
							run.note("a refusal by the bound alone")
						}
					}
				} else {
					const verdict = universal
						? "included"
						: inner !== undefined && outer.kind === "minimal"
							? includedWithin(inner, bound, outer.dfa, regexDfaLimits).kind
							: "bounded"
					const judged = `${label}, ${verdict}`
					if (verdict === "bounded") {
						if (!checked.ok) {
							assert.ok(
								checked.error.reason._tag === "ResourceBound" ||
									checked.error.reason._tag === "PartialOperation",
								`${judged}: refused as ${checked.error.reason._tag}`
							)
							return
						}
					} else {
						/**
						 * A concatenation's language is any text within its bytes in this model (stepped), coarser than the
						 * analysis's, which may know every value fits where the model refutes (x || x over a language of the
						 * empty text alone): there an admission is held to the chain's images below.
						 */
						const concatenating = Arr.some(c.steps, (step) => step.kind === "concat")
						if (!(concatenating && checked.ok && verdict === "refuted")) {
							assert.equal(
								checked.ok,
								verdict === "included" && longest <= bytes,
								`${judged}, ${checked.ok ? "admitted" : checked.error.message}`
							)
						}
						/**
						 * A collapse's language is its candidate within the operand's bound (scalar/regex/whitespace.ts
						 * collapseSources), no two spaces together, whose longest member within a long bound the analysis may
						 * not bound where this model's coarser language is bounded: a refusal it owes is then the bound's.
						 */
						const collapsing = Arr.some(c.steps, (step) => step.kind === "collapse")
						if (!checked.ok) {
							if (!(collapsing && checked.error.reason._tag === "ResourceBound")) {
								assert.equal(checked.error.reason._tag, "PartialOperation", judged)
								if (verdict === "included") {
									run.note("a refusal by the bound alone")
								} else if (longest <= bytes) {
									run.note("a refusal by the pattern alone")
								}
							}
						} else {
							if (bound === bytes) {
								run.note("an admission at its bound")
							}
							if (longestWithin(typed.language, typed.bytes) > bytes) {
								run.pair(`${route} admitted`, "an admission by a guard of its bytes alone")
							}
						}
					}
				}
				const kinds = kindsOver(
					lettersIn(first.language),
					isTranslating(head) ? mapOf(head) : new Map<number, number>()
				)
				const most = mostOf(kinds, first.bytes, first.chars)
				if (isTranslating(head)) {
					assert.equal(
						bytesOf(hostStep(head, most.witness, most.witness)),
						defined(steps[1]).typed.bytes,
						`${label}: the first translation's widest image takes its bound`
					)
				}
				for (const value of [most.witness, ...Arr.map(c.values, (v) => projected(c.operand, v))]) {
					const image = hostChain(c.steps, value)
					assert.ok(
						bytesOf(image) <= typed.bytes,
						`${label}: ${Formatter.format(value)} becomes ${Formatter.format(image)}, within the bound`
					)
					if (checked.ok && bytesOf(image) <= bound) {
						assert.ok(
							bytesOf(image) <= bytes && jsMatcher(target.source, target.flags)(image),
							`${label}: ${Formatter.format(image)} is of the target`
						)
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "each step's language as README states it, its bytes by a dynamic program over counts of characters and bytes, inclusion in the target, and the chain evaluated by hand on the host"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:0.1.1.8.0.0.5.0.1.0.0.0"
				),
				reason:
					"x || x over the texts of e acute within one byte, the empty text alone, cast into a text of no capital within one byte: every value fits and the analysis admits it, where the model's concatenation, any text within two bytes, refutes it",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:1.5.0.0.0.1.2.0.0.0.0"
				),
				reason:
					"lowerAscii(collapse(x)) over a bounded text, a former qti-pie key: x of at most 2587 bytes, stored in a generated field of that type, which the collapse and the case fold each keep within x's bound",
				since: "2026-11-08"
			},
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:0.1.1.4.1.8.0.0.1.5.0.2.0.0"
				),
				reason:
					"a pin run's draw: lowerAscii(collapse(x)) over x of at most 1 byte of spaces and euro signs, whose every value collapses to the empty text, cast into text of no byte",
				since: "2026-11-09"
			},
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:0.1.1.4.1.a.0.0.0.0.2.0.0"
				),
				reason:
					"a full run's draw: collapse(x) over x of at most 1 byte of spaces and U+1F600, whose every value collapses to the empty text, cast into text of no byte",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:0.4.1.9.0.0.0.0.0.2.0.0"
				),
				reason:
					"collapse(x) over x of at most 4 bytes of euro signs, each of 3 bytes, so no value takes 4, cast into text of 3 bytes",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/unit/compute/transformed-guard.test.ts#aTransformedTextsByteBoundAdmitsACastIntoABoundedTextExactlyWhenTheBoundItsOperationsProveAndTheirLanguageFitIt:-:0.1.0.0.0.1.1.2.4.0.8.0.0.2.0.0"
				),
				reason:
					'a full run\'s draw: translate(collapse(x), " a", "éa") over x of at most 1 byte of every character, whose collapse holds no space, so the translation keeps 1 byte and a cast 1 byte below it is refused; an oracle that reads the bounded collapse\'s middle where its count leaves it no room bounds it at 2 and refuses the cast into 1 byte',
				since: "2026-11-15"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"\t\t\t: this.restate(node, this.collapseType(text, analysis, at), node.actual, node.facts)",
				replacement: "\t\t\t: { ...node, nominal: this.collapseType(text, analysis, at) }",
				why: "Collapse writes its language over the term after settle, `{ ...node, nominal: collapseType(...) }`, which drops the bound a guard of its byte count gives each occurrence of it in the branch; the byte cast property fails where that guard alone admits the cast."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\t\tbounds?.bytes,",
				replacement: "\t\t\tundefined,",
				why: "A collapse carries no byte bound, so a cast of it is refused where the bound fits; the byte cast property fails."
			},
			{
				file: "packages/engine/src/scalar/regex/inclusion.ts",
				original:
					'\t\treturn most.kind === "bounded" ? "bounded" : most.bytes <= outer.octets ? "included" : "refuted"',
				replacement:
					'\t\treturn most.kind === "bounded" ? "bounded" : inner.octets <= outer.octets ? "included" : "refuted"',
				why: "A cast compares its operand's bound, not the longest text of its language within it, so it is refused where a collapse drops what the bound leaves room for; the byte cast property fails."
			}
		]
	})

/**
 * A token of a text cast into a byte-bounded text under a guard of its bytes compiles exactly when a run of the text's
 * characters but whitespace lies inside the target's pattern.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aTokenCastIntoABoundedTextUnderAGuardOfItsBytesCompilesExactlyWhenARunOfItsTextsCharactersButWhitespaceLiesInsideTheTarget =
	property.exhaust(
		finite((source): TokenCase => ({
			text: source.draw(element(tokenTextNames)),
			target: source.draw(element(tokenTargetNames))
		})),
		{
			needs: {},
			situations: [
				...tokenTextNames,
				...tokenTargetNames,
				"a token cast admitted",
				"a token cast refused"
			] satisfies ReadonlyArray<
				Reached<TokenTextName | TokenTargetName | "a token cast admitted" | "a token cast refused">
			>,
			check:
				(
					_,
					run: CaseOf<
						TokenTextName | TokenTargetName | "a token cast admitted" | "a token cast refused"
					>
				) =>
				(c) =>
					Effect.sync(() => {
						const checked = checkedIn(tokenCastSchema(c))
						const verdict = inclusion(
							[minimal(nfaOf(tokenLanguage(c), "u"))],
							[minimal(nfaOf(tokenTargets[c.target].source, "u"))],
							regexDfaLimits
						).kind
						const label = `a token of ${c.text} cast into ${c.target}: ${verdict}`
						assert.equal(
							checked.ok,
							verdict === "included",
							`${label}, ${checked.ok ? "admitted" : checked.error.message}`
						)
						if (!checked.ok) {
							assert.equal(checked.error.reason._tag, "PartialOperation", label)
						}
						run.note(c.text)
						run.note(c.target)
						run.note(checked.ok ? "a token cast admitted" : "a token cast refused")
					}),
			oracle: {
				kind: "second-implementation",
				name: "language inclusion of a run of the text's characters but whitespace, as README states a token's language, in the target's pattern"
			},
			box: "every text of six, XML's characters, letters and whitespace, an alternation of a spaced word, letters within 8 bytes, any text and whitespace alone, against every target of four, a QTI identifier, letters, the first four letters and no space",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/regex/whitespace.ts",
					original: "\treturn isEmpty(n) || isEmpty(without(solid, n))\n",
					replacement: "\treturn isEmpty(n) || !isEmpty(n)\n",
					why: "Every token is a run of no whitespace of any character, its text's language dropped, so a token of XML's characters cast into a QTI identifier is refused, as edullm's WalkCategory was."
				}
			]
		}
	)
