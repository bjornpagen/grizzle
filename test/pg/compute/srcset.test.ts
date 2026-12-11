/**
 * A `srcset`'s image candidates and its trail, r.srcset and r.srcsetTrail (ir/rel.ts TextSplit `srcset`,
 * `srcsetTrail`, lower/conservative/call lowerSrcset, lowerSrcsetTrail), served reads on PostgreSQL 19 against the HTML
 * Standard's own algorithm (srcset.fixtures.ts): over one transaction's texts of a letter, a dot, a comma, a space, a
 * tab, a form feed, each parenthesis, a two-byte é and a four-byte character beyond the BMP, each text's candidates,
 * each at its place, its lead, url and descriptor, and its trail are the algorithm's, and each text is its candidates'
 * pieces in order and then its trail; a negation of the split keeps the texts of no candidate; and a parameter's
 * candidates and trail are its own. The reads that cast each lead and trail into ASCII whitespace and commas, each url
 * into a run of no whitespace that starts and ends with no comma, and each descriptor into an empty text or one that
 * leads with whitespace and holds no comma outside parentheses compile only where the checker types each piece so (check/checker.ts #splitHeading,
 * scalar/regex/srcset.ts srcsetSources), within its text's bytes.
 *
 * Oracle: the HTML Standard's "parse a srcset attribute" (§4.8.4.3.10), transcribed step by step
 * (test/support/oracle/reference/evaluate.ts srcsetOf).
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { Db } from "#adapter/public/db.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import {
	candidatesModel,
	candidatesText,
	caseGen,
	factsOf,
	idsText,
	noneModel,
	rebuilt,
	type SrcsetCase,
	type SrcsetFeature,
	Srcsets,
	srcsetFeatures,
	srcsetsInstall,
	srcsetsTemplate,
	trailsModel,
	trailsText
} from "#test/pg/compute/srcset.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/**
 * A srcset's image candidates and its trail are the HTML Standard's, whether its text is a column or a parameter, and
 * each text is its candidates' pieces in order and then its trail.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSrcsetsImageCandidatesAndTrailAreTheHtmlStandardsAndSpellTheText = property.explore(
	caseGen,
	{
		needs: { fixture: Substrate.fresh(srcsetsTemplate) },
		situations: [
			"the empty text",
			"a text of whitespace and commas alone",
			"a url that ends with a comma",
			"a comma inside a url",
			"a comma inside parentheses",
			"parentheses never closed",
			"a closing parenthesis outside any",
			"a form feed",
			"a character beyond the BMP",
			"a trail after the last candidate",
			"several candidates"
		] satisfies ReadonlyArray<Reached<SrcsetFeature>>,
		check:
			({ fixture }, k: Case<SrcsetFeature>) =>
			(c: SrcsetCase) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const o = yield* openedIn(Srcsets, {}, srcsetsInstall, taken)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(o.served.login.roles.app, {})
									yield* db.workload.load.once({ params: {}, facts: { insert: factsOf(c) } })
									const where = Formatter.format(c)
									const candidateRows = yield* db.workload.candidates.once()
									const candidates = Arr.fromIterable(candidateRows)
									assert.deepEqual(
										candidatesText(candidates),
										candidatesModel(c.texts),
										`the image candidates of ${where}`
									)
									const trailRows = yield* db.workload.trails.once()
									const trails = Arr.fromIterable(trailRows)
									assert.deepEqual(
										trailsText(trails),
										trailsModel(c.texts),
										`the trails of ${where}`
									)
									for (const [i, text] of c.texts.entries()) {
										const id = i + 1
										const trail = defined(
											Arr.findFirst(trails, (t) => t.id === id).pipe(Option.getOrUndefined),
											`the trail of ${jsonText(text)}`
										)
										assert.equal(
											rebuilt(
												Arr.filter(candidates, (x) => x.id === id),
												trail.trail
											),
											text,
											`the pieces of ${jsonText(text)} in order, then its trail`
										)
									}
									const candidatesCast = yield* db.workload.candidatesCast.once()
									assert.deepEqual(
										candidatesText(candidatesCast),
										candidatesModel(c.texts),
										`the image candidates cast into their pieces' languages, of ${where}`
									)
									const trailsCast = yield* db.workload.trailsCast.once()
									assert.deepEqual(
										trailsText(trailsCast),
										trailsModel(c.texts),
										`the trails cast into whitespace and commas, of ${where}`
									)
									const unread = yield* db.workload.none.once()
									assert.deepEqual(
										idsText(unread),
										noneModel(c.texts),
										`the texts of no image candidate, of ${where}`
									)
									const param = { params: { text: c.text }, facts: {} }
									const paramCandidates = yield* db.workload.param.once(param)
									const paramTrail = yield* db.workload.paramTrail.once(param)
									assert.deepEqual(
										candidatesText(
											Arr.map(Arr.fromIterable(paramCandidates), (r) => ({
												id: 1,
												...r
											}))
										),
										candidatesModel([c.text]),
										`the image candidates of the parameter ${jsonText(c.text)}`
									)
									assert.deepEqual(
										trailsText(
											Arr.map(Arr.fromIterable(paramTrail), (r) => ({
												id: 1,
												...r
											}))
										),
										trailsModel([c.text]),
										`the trail of the parameter ${jsonText(c.text)}`
									)
									for (const feature of srcsetFeatures(c)) {
										k.note(feature)
									}
								}).pipe(Effect.scoped, withLayer(o.served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: 'the HTML Standard\'s "parse a srcset attribute" (§4.8.4.3.10), transcribed step by step, each candidate kept as the stretches of the text it reads it from'
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/regex/srcset.ts",
				original:
					'\t\turl: seq([urlEnd, b.repeat(seq([b.repeat(urlBody, 0, "unbounded"), urlEnd]), 0, 1)]),\n',
				replacement: '\t\turl: seq([urlEnd, b.repeat(urlBody, 0, "unbounded")]),\n',
				why: "A url keeps its trailing commas, so a url that ends with a comma is read with them and its next candidate's lead without."
			},
			{
				file: "packages/engine/src/scalar/regex/srcset.ts",
				original:
					"\t\t\t\t\tb.alt([set(without(alphabet, union([comma, opening]))), parenthesized]),\n",
				replacement: "\t\t\t\t\tset(without(alphabet, comma)),\n",
				why: "A descriptor ends at the first comma, inside parentheses or not, so a comma inside parentheses splits a candidate the algorithm reads whole."
			},
			{
				file: "packages/engine/src/scalar/regex/srcset.ts",
				original:
					"\t\t\t\t\tb.alt([set(without(alphabet, union([comma, opening]))), parenthesized]),\n",
				replacement: "\t\t\t\t\tset(alphabet),\n",
				why: "A descriptor is typed as any characters after a whitespace and read as such, commas outside parentheses among them, so a descriptor cast into one that holds no comma outside parentheses is refused and the fixture does not compile."
			},
			{
				file: "packages/engine/src/scalar/regex/srcset.ts",
				original: "const asciiWhitespace: CharSet = charSet([\n\t[0x09, 0x0a],\n\t[0x0c, 0x0d],\n",
				replacement:
					"const asciiWhitespace: CharSet = charSet([\n\t[0x09, 0x0a],\n\t[0x0d, 0x0d],\n",
				why: "A form feed is read as no whitespace, as XML reads it, so a url runs through one that HTML ends it at."
			},
			{
				file: "packages/engine/src/lower/conservative/call/index.ts",
				original: "\t\t\t\tcase srcsetHeading.at:\n\t\t\t\t\treturn placeFromZero(read(1))",
				replacement: "\t\t\t\tcase srcsetHeading.at:\n\t\t\t\t\treturn read(1)",
				why: "A candidate's place is counted from 1, where the split numbers its candidates from 0."
			},
			{
				file: "packages/engine/src/lower/conservative/call/index.ts",
				original:
					'\t\tcall("regexp_replace", [\n\t\t\tsplitText(text, cx, env),\n\t\t\tlit.text(srcsetCandidateRegex, types.text),\n\t\t\tlit.text("", types.text),\n\t\t\tlit.text(everyMatch, types.text)\n\t\t]),',
				replacement:
					'\t\tcall("regexp_replace", [\n\t\t\tsplitText(text, cx, env),\n\t\t\tlit.text(srcsetCandidateRegex, types.text),\n\t\t\tlit.text("", types.text)\n\t\t]),',
				why: "Only the first candidate is removed, so a text of several candidates keeps the others in its trail."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					"\t\t\t\t\t\tname: grizzleFieldName(srcsetHeading.url),\n\t\t\t\t\t\ttype: this.#stretchedType(pieces.url, text, loc)",
				replacement:
					"\t\t\t\t\t\tname: grizzleFieldName(srcsetHeading.url),\n\t\t\t\t\t\ttype: this.#stretchedType(pieces.descriptor, text, loc)",
				why: "A url is typed as a descriptor is, whitespace and a comma at its ends among it, so a url cast into a run of no whitespace that starts and ends with no comma is refused and the fixture does not compile."
			},
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					"\t\t\t\t\t\tname: grizzleFieldName(srcsetTrailHeading.trail),\n\t\t\t\t\t\ttype: this.#stretchedType(pieces.trail, text, loc)",
				replacement:
					"\t\t\t\t\t\tname: grizzleFieldName(srcsetTrailHeading.trail),\n\t\t\t\t\t\ttype: this.#stretchedType(pieces.descriptor, text, loc)",
				why: "A trail is typed as a descriptor is, any character after a whitespace, so a trail cast into whitespace and commas is refused and the fixture does not compile."
			}
		]
	}
)
