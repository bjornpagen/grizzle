/**
 * Full text search on PostgreSQL 19 (search.fixtures.ts): a search document is a generated field PostgreSQL parses from
 * its row's texts under its configuration (ir/search.ts), matched and ranked against a query PostgreSQL parses under the
 * document's own configuration, its matches served by the GIN index the workload's matches request.
 *
 * - A match and its ranks: over drawn catalogs and queries, a websearch query's matches of a subject's lessons up to a
 *   grade are exactly the lessons PostgreSQL's own parse of their stored title and summary matches under those filters,
 *   each with the ts_rank and ts_rank_cd PostgreSQL's own parse gives, to the bit; the `take` best are that set ordered
 *   by rank, best first, ties broken by lesson, as a LIMIT cuts it; a plain query's matches of notes under simple are
 *   PostgreSQL's own, each with its cover density; and each lesson's stored document is the text PostgreSQL's parse
 *   prints, weights and positions included.
 * - At scale: over thousands of lessons of which every few hundredth holds a marker word, a query of that marker reads
 *   Lesson through its GIN index, with no sequential scan of the table, and touches buffers in proportion to the lessons
 *   it matches, never to the table.
 *
 * Oracle: PostgreSQL itself, its to_tsvector, setweight, websearch_to_tsquery, plainto_tsquery, ts_rank and ts_rank_cd
 * applied in plain SQL to the stored texts, never to the stored document, read in the served Db's database after the
 * load; and PostgreSQL's executed plan as the served member's explainAnalyze reports it over Lesson analyzed as
 * production's runbook analyzes an installation after its first load (search.fixtures.ts analyzed), naming the GIN
 * index by the installation's names. The host computes no text search: it is PostgreSQL's alone (ir/search.ts).
 *
 * Features: a query some lessons match and one none does, a take that cuts its matches short, a plain query some note
 * matches, and a match at scale served by the GIN index.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	analyzed,
	byKey,
	Catalog,
	lessonReads,
	type MatchFeature,
	markerReadBound,
	populationFacts,
	rankText,
	referenceDocuments,
	referenceMatching,
	referencePlainMatching,
	referencePlainNotes,
	referenceRanked,
	type Scaled,
	type SearchCase,
	scaledFacts,
	scaledGen,
	searchCaseGen,
	searchInstall,
	searchTemplate
} from "#test/pg/search/search.fixtures.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** Whether a printed tsvector weights a position A: a position's digits followed by its weight's letter. */
const weightsA = (document: string): boolean => {
	const chars = Arr.fromIterable(document)
	return Arr.some(chars, (ch, i) => {
		const before = chars[i - 1] ?? ""
		return ch === "A" && before >= "0" && before <= "9"
	})
}

const matchSituations = [
	"a query some lessons match",
	"a query no lesson matches",
	"a take cut short of its matches",
	"a plain query some note matches",
	"a websearch query whose matches a plain parse reads otherwise",
	"a match whose rank and cover density differ",
	"a stored document weighting its title's lexemes A"
] as const satisfies ReadonlyArray<Reached<MatchFeature>>

/**
 * A match and its ranks are what PostgreSQL's own parse of the stored texts answers, its take that set best first, and every stored document the text PostgreSQL's parse prints.
 *
 * Its budget:
 *
 * @limitKind derived
 * @owner test/pg/search/search.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 21, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
 *   situation: each steered case reaches the situation its turn aims at by construction (search.fixtures.ts
 *   searchCaseGen, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
 *   situations, where it was 48. Each kill's witness is a situation's case, each noted only where PostgreSQL's own
 *   reference says the kill's answer differs: a websearch query whose matches a plain parse reads otherwise; a match
 *   whose ts_rank and ts_rank_cd differ; and a stored document weighting its title's lexemes A, which every part
 *   weighted D prints otherwise
 */
export const aMatchAndItsRanksAreWhatPostgreSQLsOwnParseOfTheStoredTextsAnswersItsTakeThatSetBestFirstAndEveryStoredDocumentTheTextPostgreSQLsParsePrints =
	property.explore(searchCaseGen, {
		needs: { fixture: Substrate.fresh(searchTemplate) },
		situations: matchSituations,
		budget: { floor: 6, steered: matchSituations.length },
		check:
			({ fixture }, k: Case<MatchFeature>) =>
			(c: SearchCase) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(
								Catalog,
								populationFacts(c.population),
								searchInstall,
								taken
							)
							const { session } = yield* Substrate
							const reference = yield* session({ ...ownerSession(), label: "search reference" })
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const documents = yield* db.workload.documents.once({ params: {}, facts: {} })
								const parsed = yield* referenceDocuments(reference, o.installed)
								assert.deepEqual(
									byKey(Arr.map([...documents], (d) => [`${d.lesson}`, d.search])),
									parsed,
									"each stored document is the text PostgreSQL's parse of its title and summary prints"
								)
								if (Arr.some(parsed, (row) => weightsA(row[1] ?? ""))) {
									k.note("a stored document weighting its title's lexemes A")
								}
								for (const probe of c.probes) {
									const at = `${Formatter.format(c.population)} at ${Formatter.format(probe)}`
									const params = { q: probe.websearch, subject: probe.subject, grade: probe.grade }
									const matches = yield* db.workload.matching.once({ params, facts: {} })
									const expected = yield* referenceMatching(reference, o.installed, probe)
									assert.deepEqual(
										byKey(
											Arr.map([...matches], (m) => [
												`${m.lesson}`,
												rankText(m.rank),
												rankText(m.cover)
											])
										),
										expected,
										`${at}: the matches and their ranks are PostgreSQL's own`
									)
									k.note(
										expected.length > 0 ? "a query some lessons match" : "a query no lesson matches"
									)
									if (Arr.some(expected, (row) => row[1] !== row[2])) {
										k.note("a match whose rank and cover density differ")
									}
									const plainly = yield* referencePlainMatching(reference, o.installed, probe)
									if (
										Arr.join(
											Arr.map(plainly, (row) => row[0] ?? ""),
											","
										) !==
										Arr.join(
											Arr.map(expected, (row) => row[0] ?? ""),
											","
										)
									) {
										k.note("a websearch query whose matches a plain parse reads otherwise")
									}
									const best = yield* db.workload.ranked.once({
										params: { ...params, take: probe.take },
										facts: {}
									})
									const expectedBest = yield* referenceRanked(reference, o.installed, probe)
									const got: ReadonlyArray<ReadonlyArray<string>> = Arr.map(
										[...best],
										(m): ReadonlyArray<string> => [`${m.lesson}`, rankText(m.rank)]
									)
									assert.deepEqual(
										got,
										expectedBest,
										`${at}: the take is the matches best first, ties by lesson`
									)
									if (best.size < expected.length) {
										k.note("a take cut short of its matches")
									}
									const notes = yield* db.workload.plainNotes.once({
										params: { q: probe.plain },
										facts: {}
									})
									const expectedNotes = yield* referencePlainNotes(reference, o.installed, probe)
									assert.deepEqual(
										byKey(Arr.map([...notes], (m) => [`${m.note}`, rankText(m.cover)])),
										expectedNotes,
										`${at}: a plain query's matches of notes are PostgreSQL's own under simple`
									)
									if (expectedNotes.length > 0) {
										k.note("a plain query some note matches")
									}
								}
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "postgresql",
			name: "to_tsvector, setweight, websearch_to_tsquery, plainto_tsquery, ts_rank and ts_rank_cd over the stored texts in plain SQL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/search/index.ts",
				original: '\twebsearch: "websearch_to_tsquery",',
				replacement: '\twebsearch: "plainto_tsquery",',
				why: "A websearch query is read as a plain one, so a negated term, an `or` or a quoted phrase matches other lessons than PostgreSQL's own websearch parse; the matches differ."
			},
			{
				file: "packages/engine/src/lower/conservative/search/index.ts",
				original: '\t\t\treturn call("ts_rank", [document, query])',
				replacement: '\t\t\treturn call("ts_rank_cd", [document, query])',
				why: "A rank is the cover density's, so a lesson's rank differs from PostgreSQL's ts_rank of its texts; the ranks differ."
			},
			{
				file: "packages/engine/src/lower/conservative/search/index.ts",
				original: "\t\t\t\tlit.text(weight.value.value, types.char)",
				replacement: '\t\t\t\tlit.text("D", types.char)',
				why: "Every part is weighted D, so the stored document prints other weights than PostgreSQL's parse of the title and summary, and a title's match ranks as low as a summary's; the documents differ."
			}
		]
	})

const scaleSituations = [
	"a match at scale served by the GIN index"
] as const satisfies ReadonlyArray<Reached<"a match at scale served by the GIN index">>

/**
 * At scale, a match of a marker word few lessons hold reads Lesson through the GIN index, with no sequential scan, and touches buffers in proportion to its matches.
 *
 * Its budget:
 *
 * @limitKind derived
 * @owner test/pg/search/search.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one search of this property in one run, on any run seed: its kept case, its floor, its steered phase and its
 *   rotating stream
 * @derivation runs 1, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
 *   situation: every case reaches its one situation, which its check notes once the plan's laws hold, so the floor
 *   reaches it and no steered case runs, where it was 4. Each kill's witness is every case's and the kept case's, a
 *   match of a marker few lessons hold, which the binding then reads through the B-tree its subject earns, asking no
 *   GIN index
 */
export const atScaleAMatchOfAMarkerWordFewLessonsHoldReadsLessonThroughTheGINIndexWithNoSequentialScanAndTouchesBuffersInProportionToItsMatches =
	property.explore(scaledGen, {
		needs: { fixture: Substrate.fresh(searchTemplate) },
		situations: scaleSituations,
		budget: { floor: 1, steered: scaleSituations.length },
		check:
			({ fixture }, k: Case<"a match at scale served by the GIN index">) =>
			(c: Scaled) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(Catalog, scaledFacts(c), searchInstall, taken)
							yield* analyzed(o.installed)
							const bound = yield* markerReadBound(o.installed, c.marker)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const input = {
									params: { q: c.marker, subject: 0, grade: 12 },
									facts: {}
								}
								const matches = yield* db.workload.matching.once(input)
								const executed = yield* db.workload.matching.explainAnalyze(input)
								const reads = lessonReads(o.installed, executed)
								const at = `${Formatter.format(c)}: ${matches.size} matches`
								assert.equal(reads.statements, 1, `${at}: one statement`)
								assert.equal(reads.sequential.length, 0, `${at}: no sequential scan of Lesson`)
								assert.ok(reads.gin.length > 0, `${at}: Lesson read through its GIN index`)
								assert.ok(
									reads.buffers <= bound,
									`${at}: ${reads.buffers} buffers, within the ${bound} its GIN descent, pending list and the marker's heap pages read`
								)
								k.note("a match at scale served by the GIN index")
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the served member's executed plan, its nodes named by the installation"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/search/search.test.ts#atScaleAMatchOfAMarkerWordFewLessonsHoldReadsLessonThroughTheGINIndexWithNoSequentialScanAndTouchesBuffersInProportionToItsMatches:1.0:0.0.0.0"
				),
				reason:
					"matching's read of 2,000 lessons for a marker word ten hold, beside its subject and grade: the binding ranked the match after the subject's and the grade's range and asked no GIN index, none was installed, and the read ranged every lesson of the subject (lane REDS7's census of main 29a4d30c)",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/search/search.test.ts#atScaleAMatchOfAMarkerWordFewLessonsHoldReadsLessonThroughTheGINIndexWithNoSequentialScanAndTouchesBuffersInProportionToItsMatches:-:ol.4.0.tdui8t"
				),
				reason:
					"matching's read of 2,885 lessons for a marker word every 204th holds, all of subject 0: its bitmap, whose advice names no index, was the BitmapAnd of the GIN index and ofSubject's (subject, grade) B-tree, PostgreSQL free to range the subject's grades beside the match, 19 buffers past the 17 of the GIN descent and the marker's 15 heap pages; the match is a level of its own wherever another conjunct reads the read, fenced, its filters above it (sql/bind.ts tableEntry; lane SEARCH, rotating seed 0xe0ad433e)",
				since: "2026-12-01"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\tconst search = matched("search")\n',
				replacement: "\t\tconst search = undefined\n",
				why: "The binding reads no search document's match: the read of Lesson ranges its subject's grades through the B-tree ofSubject earns, the match a filter above it, it asks no GIN index, none is installed, and Lesson is read at every lesson of the subject up to the grade; the plan check fails."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\tstated.flat().some((c) => c !== access.conjunct && qualifiersOf(c).has(written))\n",
				replacement: "\t\t\tstated.flat().some(() => false)\n",
				why: "A match shares its level with its filters: the bitmap heap scan's advice names no index, and PostgreSQL ANDs the GIN index's bitmap with ofSubject's (subject, grade) B-tree for the subject and grade beside it, touching that B-tree's pages past the GIN descent and the marker's heap pages; the buffer check fails."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\tif (search !== undefined) {\n\t\t\treturn { kind: "search", column: search.column, conjunct: search.conjunct }\n',
				replacement:
					'\t\tif (search !== undefined && bindings.length === 0) {\n\t\t\treturn { kind: "search", column: search.column, conjunct: search.conjunct }\n',
				why: "A match drives its read only where no equality stands beside it, as the binding ranked it last (2a0607313f) once the workload asked its indexes of the bound plans alone (a09f5f8376): matching's read of Lesson ranges the subject's grades through ofSubject's B-tree, the match a filter above it, reading every lesson of the subject up to the grade, and asks no GIN index; the plan check fails."
			}
		]
	})
