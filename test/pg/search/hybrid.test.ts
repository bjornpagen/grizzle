/**
 * A hybrid search on PostgreSQL 19 with pgvector 0.8.7 (hybrid.fixtures.ts): a lesson catalog's nearest candidates by a
 * query vector and its full text candidates by a web search's text, each under one route's filters, a subject's
 * equality, a grade's range, an app's equality and an intervention's or both's, fused by reciprocal rank in one query of
 * grizzle's language, which one statement answers. A step reads both arms and the hybrid as one record, one statement,
 * so the hybrid is judged against its arms' answers in the very statement that fused them.
 *
 * - The nearest arm: every candidate is a lesson the route admits, at its exact cosine distance, each once; and the arm
 *   fills its bound up to the lessons the route admits, so the filters beside the search lose no candidate: under
 *   hnsw.iterative_scan = strict_order the scan goes on past the lessons the filters refuse until the bound is filled,
 *   the catalog far within hnsw.max_scan_tuples, and strict order's drops never left a route of these catalogs short
 *   (hybrid.fixtures.ts mostLessons, measured).
 * - The full text arm: each candidate once, a lesson the route admits, the best ranked first, ties by lesson; its
 *   matches and ranks are PostgreSQL's own parse's (search.test.ts).
 * - The hybrid: each lesson of either arm with its score, Σ 1 / (k + place) over the arms that hold it, best first, ties
 *   by lesson, the first `take`, its places the nearest arm's candidates by distance, ties by lesson (a search answers a
 *   set of candidates, which the record delivers by key), and the text arm's order; the record is one statement, and
 *   so is the hybrid served alone.
 *
 * Box: a catalog of up to 2,400 lessons each case draws and loads into its own clone, or the seeded catalog of 2^16
 * lessons, read through the HNSW index under the advice each read carries, loaded once per member by its template's build
 * (hybrid.fixtures.ts seededCatalog, hybridSeededTemplate), where each large case loaded one of its own, its HNSW walk
 * past the case deadline; and up to eight probes of it.
 *
 * Oracle: PostgreSQL's reading of the stored rows under the route's filters with pgvector's own cosine_distance, in no
 * index's order, for the nearest arm's eligible universe; the reference fusion of the record's two arms on the host, in
 * IEEE doubles; and the served members' executed plans for the statement counts and the HNSW index's use.
 *
 * Features: a route some lessons pass and one none does, an arm that fills its bound beside the filters, a nearest arm
 * the HNSW index serves, a fused lesson both arms hold, and a take that cuts the fusion short.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, isSortedBy } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	armTake,
	Catalog,
	catalogOf,
	eligible,
	type HybridCase,
	hybridCaseGen,
	type HybridFeature,
	hybridFacts,
	hybridInstall,
	hybridSeededTemplate,
	hnswEfSearch,
	hybridTemplate,
	nearerThan,
	referenceFusion,
	servedByHnsw,
	vectorOf
} from "#test/pg/search/hybrid.fixtures.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

const situations = [
	"a route some lessons pass",
	"a route no lesson passes",
	"a nearest arm filled beside the range filter",
	"a lesson both arms hold",
	"a take that cuts the fusion short",
	"a nearest arm served by the HNSW index",
	"a nearest arm the HNSW index serves filled over a route admitting none of the candidates nearest its vector"
] as const satisfies ReadonlyArray<Reached<HybridFeature>>

/**
 * A hybrid search fuses its arms by reciprocal rank in one statement, each arm the route's own candidates, the nearest filling its bound beside the route's filters.
 *
 * Its budget:
 *
 * @limitKind derived
 * @owner test/pg/search/hybrid.test.ts, this property's search
 * @unit cases: the floor stream's, and the steered phase's most
 * @scope one search of this property in one run, on any run seed: its kept case, its floor and its steered phase
 * @derivation floor 2, as it stood, which no claim reads; steered, one case per situation: each steered case reaches the situation its turn aims at by construction (hybrid.fixtures.ts
 *   hybridCaseGen, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
 *   situations, where it was 48. Each kill's witness is a situation's case: a nearest arm the HNSW index serves filled
 *   over a route admitting none of the hnswEfSearch lessons nearest its vector (the seeded catalog's anchored lessons, at
 *   distance 0, outside the route by construction), which without the iterative scan holds only those of the
 *   candidates the route admits, none, never its bound of 12; and a nearest arm served by the HNSW index, which the
 *   stream unfenced never is, so the steered phase leaves it pending
 */
export const aHybridSearchFusesItsArmsByReciprocalRankInOneStatementEachArmTheRoutesOwnCandidatesTheNearestFillingItsBoundBesideTheRoutesFilters =
	property.explore(hybridCaseGen, {
		needs: {
			drawn: Substrate.fresh(hybridTemplate),
			seeded: Substrate.fresh(hybridSeededTemplate)
		},
		situations,
		budget: { floor: 2, steered: situations.length },
		check: (templates, k: Case<HybridFeature>) => (c: HybridCase) =>
			Effect.flatMap(templates[c.population.kind], (taken) =>
				Effect.provideService(
					Effect.gen(function* () {
						const o = yield* openedIn(Catalog, hybridFacts(c), hybridInstall, taken)
						const { session } = yield* Substrate
						const reference = yield* session({ ...ownerSession(), label: "hybrid reference" })
						return yield* Effect.gen(function* () {
							const db = yield* Db.open(o.served.login.roles.app, {})
							const catalog = catalogOf(c.population)
							for (const probe of c.probes) {
								const at = `${catalog.lessons} lessons of ${catalog.subjects} subjects and ${catalog.apps} apps (${c.population.kind}) at ${Formatter.format(probe)}`
								const vector = vectorOf(probe.vector)
								const input = {
									params: {
										"nearest.subject": probe.subject,
										"nearest.grade": probe.grade,
										"nearest.app": probe.app,
										"nearest.intervention": probe.intervention,
										"nearest.vector": vector,
										"text.subject": probe.subject,
										"text.grade": probe.grade,
										"text.app": probe.app,
										"text.intervention": probe.intervention,
										"text.q": probe.q,
										"hybrid.subject": probe.subject,
										"hybrid.grade": probe.grade,
										"hybrid.app": probe.app,
										"hybrid.intervention": probe.intervention,
										"hybrid.vector": vector,
										"hybrid.q": probe.q,
										"hybrid.take": probe.take
									},
									facts: {}
								}
								const [record, ...more] = yield* db.workload.step.once(input)
								assert.equal(more.length, 0, `${at}: a record is one row`)
								if (record === undefined) {
									return assert.fail(`${at}: a record is one row, not none`)
								}
								const universe = yield* eligible(reference, o.installed, probe)
								const distances = new Map(Arr.map(universe, (row) => [row[0], row[1]] as const))
								/** The arm's candidates in the order its places count, nearest first, ties by lesson: a search answers a set, which the record delivers by key. */
								const nearRows = Arr.sort(
									record.nearest,
									(a: (typeof record.nearest)[number], b: (typeof record.nearest)[number]) =>
										a.distance !== b.distance
											? a.distance < b.distance
												? -1
												: 1
											: a.lesson < b.lesson
												? -1
												: a.lesson > b.lesson
													? 1
													: 0
								)
								assert.equal(
									new Set(Arr.map(nearRows, (r) => r.lesson)).size,
									nearRows.length,
									`${at}: each candidate once`
								)
								for (const row of nearRows) {
									assert.equal(
										distances.get(`${row.lesson}`),
										`${row.distance}`,
										`${at}: lesson ${row.lesson} the route admits, at its exact distance`
									)
								}
								assert.equal(
									nearRows.length,
									Math.min(armTake, universe.length),
									`${at}: the nearest arm fills its bound up to the lessons the route admits, losing none to the filters`
								)
								k.note(
									universe.length > 0 ? "a route some lessons pass" : "a route no lesson passes"
								)
								if (universe.length > armTake) {
									k.note("a nearest arm filled beside the range filter")
								}
								const textRows = record.text
								assert.equal(
									new Set(Arr.map(textRows, (r) => r.lesson)).size,
									textRows.length,
									`${at}: each text candidate once`
								)
								for (const row of textRows) {
									assert.ok(
										distances.has(`${row.lesson}`),
										`${at}: text candidate ${row.lesson} a lesson the route admits`
									)
								}
								assertThat(
									textRows,
									isSortedBy(
										Order.combine(
											Order.flip(
												Order.mapInput(Order.Number, (row: (typeof textRows)[number]) => row.rank)
											),
											Order.mapInput(Order.Number, (row: (typeof textRows)[number]) => row.lesson)
										)
									),
									`${at}: the best ranked first, ties by lesson`
								)
								const expected = referenceFusion([nearRows, textRows], probe.take)
								const got: ReadonlyArray<{ readonly lesson: number; readonly score: number }> =
									Arr.map(record.hybrid, (r) => ({ lesson: r.lesson, score: r.score }))
								assert.deepEqual(
									got,
									expected,
									`${at}: the hybrid is its arms' reciprocal rank fusion`
								)
								const both = new Set(Arr.map(textRows, (r) => r.lesson))
								if (Arr.some(nearRows, (r) => both.has(r.lesson))) {
									k.note("a lesson both arms hold")
								}
								if (
									record.hybrid.length <
									new Set([...Arr.map(nearRows, (r) => r.lesson), ...both]).size
								) {
									k.note("a take that cuts the fusion short")
								}
								const executed = yield* db.workload.step.explainAnalyze(input)
								assert.equal(executed.length, 1, `${at}: the record is one statement`)
								if (servedByHnsw(o.installed, executed)) {
									k.note("a nearest arm served by the HNSW index")
									const nearestAdmitted = Arr.reduce(
										universe,
										Number.POSITIVE_INFINITY,
										(least, row) => Math.min(least, Number(row[1]))
									)
									const nearer = yield* nearerThan(
										reference,
										o.installed,
										probe,
										`${nearestAdmitted}`
									)
									if (universe.length > armTake && nearer >= hnswEfSearch) {
										k.note(
											"a nearest arm the HNSW index serves filled over a route admitting none of the candidates nearest its vector"
										)
									}
								}
								const alone = yield* db.workload.hybrid.explainAnalyze({
									params: {
										subject: probe.subject,
										grade: probe.grade,
										app: probe.app,
										intervention: probe.intervention,
										vector,
										q: probe.q,
										take: probe.take
									},
									facts: {}
								})
								assert.equal(alone.length, 1, `${at}: the hybrid is one statement`)
							}
						}).pipe(Effect.scoped, withLayer(o.served.layer))
					}).pipe(Effect.scoped),
					Substrate,
					taken.substrate
				)
			),
		oracle: {
			kind: "second-implementation",
			name: "the route's lessons by PostgreSQL's reading of the stored rows and pgvector's cosine_distance, and the host's fusion of the record's arms"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/search/hybrid.test.ts#aHybridSearchFusesItsArmsByReciprocalRankInOneStatementEachArmTheRoutesOwnCandidatesTheNearestFillingItsBoundBesideTheRoutesFilters:-:2.vct81a.2.5.b.0.0.8.0.1.0.f.7.ukgp3k.3.a.9.b.0.0.0.0.0.1.4.44qei4.2.6.a.1.5.0.0.2.f.6cxwy3.2.7.6.0.1.4.0.1.2.5.tjls9a.3.5.5.5.0.0.9.0.0.1.a.e7vyxo.1.4.0.1.b.0.0.2.b.ww9kga.1.5.0.0.9.0.0.1.8.5kmw2c.3.3.4.a.0.0.2.0.0.0.8"
				),
				reason:
					"the merged tree's red's eight probes over the seeded catalog: a case of 69,261 lessons of its own hung on their load, 53 s of its HNSW walk's backend CPU and 7 s of its own past the 60 s case deadline, before its first probe",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/check/approximate/policy.ts",
				original: '\titerativeScan: "strict_order"',
				replacement: '\titerativeScan: "off"',
				why: "The login's searches scan no further than hnsw.ef_search's candidates, which the route's filters then cut, so a nearest arm the HNSW index serves underfills its bound though the route admits more lessons (hybrid.fixtures.ts mostLessons: off underfilled 113 of 40,000 routes, measured)."
			},
			{
				file: "packages/engine/src/lower/shapes/vector/index.ts",
				original:
					'\t\torderBy: [asc(distance())],\n\t\tlimit: accessed({ kind: "nearest" }, streamBound())\n',
				replacement: '\t\torderBy: [],\n\t\tlimit: { kind: "all" }\n',
				why: "The approximate read unfenced: its stream a plain scan PostgreSQL pulls up, so the route's filters, priced by PostgreSQL's estimates, choose the read, and no nearest arm of a large case is served by the HNSW index."
			}
		]
	})
