/** What the property of hybrid.test.ts reads: its schema, its hybrid query and the record over it, populations and references. */

import { aimed, array, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { ExecutedStatement } from "#adapter/types/db.ts"
import { planNodes } from "#bench/harness/explain.ts"
import { Distance, Num, Search, Type } from "#compiler/public/compute.ts"
import { closedId, searchDocument, float8, int4, vector } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { Vector } from "#compiler/scalar/values/vector.ts"
import {
	type Installed,
	loadMigrated,
	seededGeneratedTemplate
} from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { FactSet } from "#test/support/oracle/install/load.ts"
import { fixtureSpec, fixtureTemplate } from "#test/support/pg/reads/support.ts"
import {
	dimensions,
	generator,
	textRows,
	unitVector,
	vectorText
} from "#test/support/pg/vector/ann/support.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/**
 * A hybrid search on PostgreSQL 19 with pgvector, as an assignment engine's catalog search makes it: a lesson's nearest
 * candidates by the cosine distance of its embedding to a query vector, and its full text candidates by ts_rank of its
 * search document against a web search's text, each under one route's filters (a subject, a grade up to the student's,
 * an app, and an intervention or one for both), fused by reciprocal rank, Σ 1 / (k + rank), in one query of grizzle's
 * language, one statement.
 *
 * - Lesson(lesson, subject, grade, app, intervention, title, summary, embedding, search): the catalog.
 * - Each arm is a bound of `armTake` candidates: the nearest by distance, a set of candidates with their distances, and
 *   the full text by rank, best first; a candidate's place in its arm is 1 and the count of the arm's candidates before
 *   it, nearest or best first, ties broken by lesson; the fusion sums each lesson's reciprocal places over the arms that
 *   hold it.
 */
const Prose = str.regex("^.*$", "su")
const QueryText = str.bytes(4096, str.regex("^.*$", "su"))
const Embedding = vector(dimensions)

/** Who a lesson intervenes for: a gap's remediation, an extension past it, or both. */
const Intervention = closed.unordered("Intervention", ["remediate", "extend", "both"])

const Lesson = relation.generated(
	"Lesson",
	{
		lesson: int4,
		subject: int4,
		grade: int4,
		app: int4,
		intervention: closedId(Intervention),
		title: Prose,
		summary: Prose,
		embedding: Embedding
	},
	["lesson"],
	(r) => ({ search: searchDocument("english", ["A", r.title], ["B", r.summary]) })
)

export const Catalog = schema("HybridCatalog", [Intervention, Lesson], [])

/** How many candidates each arm takes. */
export const armTake = 12

/** The reciprocal rank fusion's constant, the caller's: its authors' 60. */
const fusionK = 60n

/** The route's nearest lessons to a query vector, the closest first. */
const nearestArm = query(Catalog)
	.rule((r) => {
		const { lesson, subject, grade, app, intervention, embedding } = v(Lesson, "lesson")
		return r
			.match(Lesson, { lesson, subject, grade, app, intervention, embedding })
			.where(
				r.and([
					r.eq(subject, r.param("subject", Lesson.fields.subject)),
					r.le(grade, r.param("grade", Lesson.fields.grade)),
					r.eq(app, r.param("app", Lesson.fields.app)),
					r.or([
						r.eq(intervention, r.param("intervention", Lesson.fields.intervention)),
						r.eq(intervention, "both")
					])
				])
			)
			.find({
				lesson,
				distance: Distance.cosine(embedding, r.param("vector", Lesson.fields.embedding))
			})
	})
	.approximateNearest({ by: "distance", take: armTake })

/** The route's lessons a web search's text matches, the best ranked first. */
const textArm = query(Catalog)
	.rule((r) => {
		const { lesson, subject, grade, app, intervention, search } = v(Lesson, "lesson")
		const q = Search.websearch(r.param("q", QueryText))
		return r
			.match(Lesson, { lesson, subject, grade, app, intervention, search })
			.where(
				r.and([
					Search.matches(search, q),
					r.eq(subject, r.param("subject", Lesson.fields.subject)),
					r.le(grade, r.param("grade", Lesson.fields.grade)),
					r.eq(app, r.param("app", Lesson.fields.app)),
					r.or([
						r.eq(intervention, r.param("intervention", Lesson.fields.intervention)),
						r.eq(intervention, "both")
					])
				])
			)
			.find({ lesson, rank: Search.rank(search, q) })
	})
	.orderBy(["rank", "desc"])
	.take(armTake)

/**
 * Each candidate of each arm with its place: the count of the arm's candidates at or before it, nearest or best first,
 * ties by lesson, 1 for the first, an arm told apart by its name.
 */
const places = query(Catalog)
	.rule((r) => {
		const route = {
			subject: r.param("subject", Lesson.fields.subject),
			grade: r.param("grade", Lesson.fields.grade),
			app: r.param("app", Lesson.fields.app),
			intervention: r.param("intervention", Lesson.fields.intervention)
		}
		const near = nearestArm.bind({ ...route, vector: r.param("vector", Lesson.fields.embedding) })
		const x = v(near, "x")
		const y = v(near, "y")
		return r
			.match(near, { lesson: x.lesson, distance: x.distance })
			.match(near, { lesson: y.lesson, distance: y.distance })
			.where(
				r.or([
					r.lt(y.distance, x.distance),
					r.and([r.eq(y.distance, x.distance), r.le(y.lesson, x.lesson)])
				])
			)
			.find({ arm: "nearest", lesson: x.lesson, place: r.count() })
	})
	.rule((r) => {
		const route = {
			subject: r.param("subject", Lesson.fields.subject),
			grade: r.param("grade", Lesson.fields.grade),
			app: r.param("app", Lesson.fields.app),
			intervention: r.param("intervention", Lesson.fields.intervention)
		}
		const text = textArm.bind({ ...route, q: r.param("q", QueryText) })
		const x = v(text, "x")
		const y = v(text, "y")
		return r
			.match(text, { lesson: x.lesson, rank: x.rank })
			.match(text, { lesson: y.lesson, rank: y.rank })
			.where(r.or([r.gt(y.rank, x.rank), r.and([r.eq(y.rank, x.rank), r.le(y.lesson, x.lesson)])]))
			.find({ arm: "text", lesson: x.lesson, place: r.count() })
	})

/**
 * The hybrid: each lesson of either arm and its reciprocal rank fusion score, Σ 1 / (k + place) over the arms that hold
 * it, a double, the best first, ties by lesson, the first `take`.
 */
const hybrid = query(Catalog)
	.rule((r) => {
		const p = places.bind({
			subject: r.param("subject", Lesson.fields.subject),
			grade: r.param("grade", Lesson.fields.grade),
			app: r.param("app", Lesson.fields.app),
			intervention: r.param("intervention", Lesson.fields.intervention),
			vector: r.param("vector", Lesson.fields.embedding),
			q: r.param("q", QueryText)
		})
		const { arm, lesson, place } = v(p, "place")
		return r.match(p, { arm, lesson, place }).find({
			lesson,
			score: r.sum(Num.div(Type.literal(float8, 1), Type.cast(Num.add(place, fusionK), float8)))
		})
	})
	.orderBy(["score", "desc"])
	.take("take")

/**
 * A step's reads as one record (query(S).reads), one statement: each arm and the hybrid over them, so the hybrid's
 * places are its arms' answers in the very statement, snapshot and plan mode, where two statements of one session may be
 * planned apart, one generic once the session has run it often.
 */
const step = query(Catalog).reads({ nearest: nearestArm, text: textArm, hybrid })

/**
 * A route's lessons by their keys, the read a catalog serves beside its searches: an equality on the route's app and
 * subject, whose B-tree the read earns, so the route's filters have an index of their own, which the arms' streams
 * never read: the nearest arm's fenced (lower/shapes/vector fenceOf), the text arm's match driving its read, its filters
 * above it (sql/bind.ts Binder #classified `search`).
 */
const route = query(Catalog).rule((r) => {
	const { lesson, subject, app } = v(Lesson, "lesson")
	return r
		.match(Lesson, { lesson, subject, app })
		.where(
			r.and([
				r.eq(app, r.param("app", Lesson.fields.app)),
				r.eq(subject, r.param("subject", Lesson.fields.subject))
			])
		)
		.find({ lesson })
})

/** The programs the fixture's login serves: the record, the hybrid alone, and a route's lessons. */
const programs = { step, hybrid, route } as const

export const hybridInstall = { label: "hybrid", programs } as const

/** Catalog installed once per member (reads/support.ts fixtureTemplate), which each case's own clone holds. */
export const hybridTemplate = fixtureTemplate(import.meta, Catalog, hybridInstall)

/** The seeded catalog's installation: the same programs, under a label of its own. */
const seededInstall = { label: "hybrid-seeded", programs } as const

/** The words a text is drawn of: inflections english stems together, stop words, and a few other words. */
const vocabulary = [
	"fraction",
	"fractions",
	"fractional",
	"add",
	"adding",
	"addition",
	"graph",
	"graphs",
	"Graphing",
	"the",
	"of",
	"and",
	"self-test",
	"café",
	"42"
] as const

/** A text of `min` to `max` dictionary words, a space apart. */
const textOf =
	(min: number, max: number): Gen<string> =>
	(s) =>
		Arr.join(s.draw(array(element(vocabulary), { min, max })), " ")

/** A word of the dictionary by a number in [0, 1). */
const wordAt = (x: number): string => vocabulary[Math.floor(x * vocabulary.length)] ?? "graph"

/** A probe: the query vector's number, a web search's text, a route and a bound. */
export interface Probe {
	readonly vector: number
	readonly q: string
	readonly subject: number
	readonly grade: number
	readonly app: number
	readonly intervention: (typeof Intervention.handles)[number]
	readonly take: number
}

/** One of `count` values a catalog ranges, three times in four, or the one past them, which no lesson holds. */
const rangedGen = (count: number): Gen<number> =>
	weighted<number>([
		[3, int(0, count - 1)],
		[1, element([count])]
	])

/** A probe of a catalog across `subjects` subjects and `apps` apps. */
const probeGen =
	(subjects: number, apps: number): Gen<Probe> =>
	(s) => ({
		vector: s.draw(int(0, 2 ** 31 - 1)),
		q: s.draw(textOf(1, 3)),
		subject: s.draw(rangedGen(subjects)),
		grade: s.draw(int(0, 12)),
		app: s.draw(rangedGen(apps)),
		intervention: s.draw(element(Intervention.handles)),
		take: s.draw(int(1, 2 * armTake))
	})

/** A catalog: how many lessons, how many subjects and apps they range, and the number their fields and embeddings are drawn from. */
export interface CatalogSpec {
	readonly lessons: number
	readonly subjects: number
	readonly apps: number
	readonly draw: number
}

/**
 * Where a case's catalog stands: drawn by the case, which loads it into its own clone of hybridTemplate; or the seeded
 * catalog (`seededCatalog`), which hybridSeededTemplate's build loads once per member, each case's clone holding it.
 */
export type Population =
	| { readonly kind: "drawn"; readonly catalog: CatalogSpec }
	| { readonly kind: "seeded" }

/** A case: its catalog's population, and up to eight probes of it. */
export interface HybridCase {
	readonly population: Population
	readonly probes: Arr.NonEmptyReadonlyArray<Probe>
}

/**
 * The most lessons a small case holds, and how many subjects and apps they range: few enough that a case loads in a
 * moment. A small case's nearest arm reads its relation whole and sorted, exactly, its route's filters above the ordered
 * stream (lower/shapes/vector fenceOf); a large case's, the seeded catalog's 2^16 lessons (`seededCatalog`), reads the
 * stream from the HNSW index, so the route's filters meet the index's iterative scan: PostgreSQL drives the stream from the
 * index once the relation holds more rows than the index scan costs over a sorted read of all, on PostgreSQL 19 with
 * pgvector 0.8.7 over eight dimensions a sorted read up to 40,000 rows and the index from 50,000
 * (~/.cache/grizzle/DECLSTATS-work/fence/run5.log, 2026-11-23). Measured before the stream was fenced, over 40,000 routes
 * with the HNSW index forced, strict_order filled min(12, the lessons the route admits) in all, hnsw.iterative_scan =
 * off underfilled 113, the route's filters cutting hnsw.ef_search's 40 candidates below the bound (lane FTSG2,
 * 2026-11-21).
 */
const mostLessons = 2400

/**
 * The large catalog, 2^16 lessons over two subjects and two apps, past the 50,000 rows from which PostgreSQL drives the
 * nearest arm's stream from the HNSW index (`mostLessons`), seeded once per member (hybridSeededTemplate), where each
 * large case loaded a catalog of its own: an insert into Lesson walks its HNSW graph, pgvector's ef_construction
 * candidates and their 2m neighbours, 1,760 buffer hits and 0.77 ms of its backend's CPU a row on PostgreSQL 19 with
 * pgvector 0.8.7 (an INSERT of 1,000 lessons, EXPLAIN ANALYZE: 767 ms), so a case of 69,261 lessons spent 53 s of
 * backend CPU loading them and 7 s of its own, past the runner's 60 s case deadline, which counts the backends a case's
 * sockets hold since 875c04cf22 (lane TOOLBUMP), before its first probe (lane REDB, 2026-11-27).
 */
const seededCatalog: CatalogSpec = { lessons: 2 ** 16, subjects: 2, apps: 2, draw: 1 }

/** A case's catalog, its own or the seeded one. */
export const catalogOf = (population: Population): CatalogSpec =>
	population.kind === "drawn" ? population.catalog : seededCatalog

/** A catalog drawn by a case of `lessons` lessons over one or two subjects and apps. */
const drawnGen =
	(lessons: Gen<number>): Gen<Population> =>
	(s) => ({
		kind: "drawn",
		catalog: {
			lessons: s.draw(lessons),
			subjects: s.draw(int(1, 2)),
			apps: s.draw(int(1, 2)),
			draw: s.draw(int(0, 2 ** 31 - 1))
		}
	})

const drawnCase: Gen<HybridCase> = (s) => {
	const population = s.draw(
		weighted<Population>([
			[3, drawnGen(int(1600, mostLessons))],
			[1, drawnGen(int(0, 80))],
			[1, () => ({ kind: "seeded" })]
		])
	)
	const { subjects, apps } = catalogOf(population)
	return {
		population,
		probes: [
			s.draw(probeGen(subjects, apps)),
			...s.draw(array(probeGen(subjects, apps), { min: 0, max: 7 }))
		]
	}
}

/** A vector of the fixture's dimensions from a number. */
export const vectorOf = (n: number) =>
	Vector.make(Float32Array.from(unitVector(generator(n))), dimensions)

/** One lesson of a catalog: its position, its route, its texts and its embedding. */
type LessonFact = Readonly<{
	lesson: number
	subject: number
	grade: number
	app: number
	intervention: (typeof Intervention.handles)[number]
	title: string
	summary: string
	embedding: Vector
}>

/** A catalog's facts: each lesson by its position, its route, texts and embedding drawn from the catalog's number. */
const catalogFacts = (c: CatalogSpec): FactSet => ({ Lesson: catalogLessons(c) })

/** A catalog's lessons (catalogFacts), each by its position, drawn from the catalog's number. */
const catalogLessons = (c: CatalogSpec): ReadonlyArray<LessonFact> => {
	const next = generator(c.draw)
	const pick = (count: number): number => Math.floor(next() * count)
	const words = (least: number, most: number): string =>
		Arr.join(
			Array.from({ length: least + pick(most - least + 1) }, () => wordAt(next())),
			" "
		)
	return Array.from({ length: c.lessons }, (_, lesson) => ({
		lesson,
		subject: pick(c.subjects),
		grade: pick(13),
		app: pick(c.apps),
		intervention: Intervention.handles[pick(Intervention.handles.length)] ?? "both",
		title: words(1, 4),
		summary: words(0, 8),
		embedding: Vector.make(Float32Array.from(unitVector(next)), dimensions)
	}))
}

/** The route of a probe: its filters, beside its vector, its text and its take. */
type Route = Pick<Probe, "subject" | "grade" | "app" | "intervention">

/** Whether `route` admits `l`: its subject, its app, a grade at most the route's, its intervention or both. */
const admits = (route: Route, l: LessonFact): boolean =>
	l.subject === route.subject &&
	l.grade <= route.grade &&
	l.app === route.app &&
	(l.intervention === route.intervention || l.intervention === "both")

/** Every route of a catalog at grade `grade`: each subject, app and intervention. */
const routesAt = (c: CatalogSpec, grade: number): ReadonlyArray<Route> =>
	Arr.flatMap(
		Array.from({ length: c.subjects }, (_, subject) => subject),
		(subject) =>
			Arr.flatMap(
				Array.from({ length: c.apps }, (_, app) => app),
				(app) =>
					Arr.map(Intervention.handles, (intervention) => ({ subject, grade, app, intervention }))
			)
	)

/**
 * The route at grade 12 that admits the most of a catalog's lessons: of at least 1,600 lessons over at most two
 * subjects and two apps, one subject and app holds at least 400, and of those one intervention's route, which admits
 * its own and both's, at least two thirds, past the arm's bound.
 */
const widestRoute = (c: CatalogSpec): Route => {
	const lessons = catalogLessons(c)
	let best: { readonly route: Route; readonly admitted: number } | undefined
	for (const route of routesAt(c, 12)) {
		const admitted = Arr.filter(lessons, (l) => admits(route, l)).length
		if (best === undefined || admitted > best.admitted) {
			best = { route, admitted }
		}
	}
	return Option.getOrThrowWith(
		Option.fromUndefinedOr(best?.route),
		() => new Error("a route of a catalog")
	)
}

/**
 * A route of the seeded catalog admitting more lessons than the arm's bound and fewer than a hundredth of the catalog:
 * the first, by grade from 0 and then subject and app, of those whose intervention is both alone, about 420 of 2^16.
 * Its lessons are the catalog's as drawn: the anchored ones (seededLessons) lie outside it.
 */
const narrowSeededRoute: Route = Option.getOrThrowWith(
	Arr.findFirst(
		Arr.flatMap(
			Array.from({ length: 13 }, (_, grade) => grade),
			(grade) =>
				Arr.filter(routesAt(seededCatalog, grade), (route) => route.intervention === "both")
		),
		(route) => {
			const admitted = Arr.filter(catalogLessons(seededCatalog), (l) => admits(route, l)).length
			return admitted > armTake && admitted * 100 < seededCatalog.lessons
		}
	),
	() => new Error("a narrow route of the seeded catalog")
)

/**
 * The candidates an HNSW scan returns before its filters, without an iterative scan: pgvector 0.8.7's hnsw.ef_search
 * default, which the login's searches leave as it is.
 *
 * @limitKind published
 * @owner pgvector 0.8.7's HNSW index
 * @unit candidates
 * @scope one HNSW index scan, before the route's filters
 * @constraint configurable default
 * @source https://github.com/pgvector/pgvector/blob/v0.8.7/README.md#query-options-1
 * @quote Specify the size of the dynamic candidate list for search (40 by default)
 * @verified 2026-12-01
 */
export const hnswEfSearch = 40

/** The number the seeded catalog's anchored lessons' embedding is drawn from, and a narrow probe's vector. */
const anchor = 0

/**
 * The seeded catalog's lessons (catalogLessons), its first hnswEfSearch lessons the narrow route does not admit each
 * given the anchor's vector as its embedding: so the hnswEfSearch lessons nearest a probe of the anchor's vector lie
 * at distance 0, outside the route, and every lesson the route admits lies beyond them.
 */
const seededLessons = (): ReadonlyArray<LessonFact> => {
	const lessons = catalogLessons(seededCatalog)
	const anchored = new Set(
		Arr.map(
			Arr.take(
				Arr.filter(lessons, (l) => !admits(narrowSeededRoute, l)),
				hnswEfSearch
			),
			(l) => l.lesson
		)
	)
	return Arr.map(lessons, (l) =>
		anchored.has(l.lesson) ? { ...l, embedding: vectorOf(anchor) } : l
	)
}

/** The words a websearch query matches a lesson by: no stop word, none english parses into parts. */
const matchingWords: ReadonlySet<string> = new Set([
	"fraction",
	"fractions",
	"fractional",
	"add",
	"adding",
	"addition",
	"graph",
	"graphs",
	"Graphing"
])

/**
 * A small catalog of at most the arm's bound and a lesson of it holding a word a query matches it by: the first, from
 * `draw` on, whose lessons hold one, so its first such lesson's route admits at most the arm's bound and each arm holds
 * every lesson it admits and matches.
 */
const matchedCatalog = (lessons: number, draw: number, subjects: number, apps: number) => {
	for (let at = draw; ; at++) {
		const catalog: CatalogSpec = { lessons, subjects, apps, draw: at }
		for (const l of catalogLessons(catalog)) {
			const word = Arr.findFirst(Str.split(`${l.title} ${l.summary}`, " "), (w) =>
				matchingWords.has(w)
			)
			if (Option.isSome(word)) {
				return { catalog, lesson: l, word: word.value }
			}
		}
	}
}

/** What a hybrid case reaches. */
export type HybridFeature =
	| "a route some lessons pass"
	| "a route no lesson passes"
	| "a nearest arm filled beside the range filter"
	| "a lesson both arms hold"
	| "a take that cuts the fusion short"
	| "a nearest arm served by the HNSW index"
	| "a nearest arm the HNSW index serves filled over a route admitting none of the candidates nearest its vector"

/** A case of `population` and one probe of it, its route `route` and its take `take` draws, the rest drawn. */
const probing =
	(population: Population, route: (c: CatalogSpec) => Route, take: Gen<number>): Gen<HybridCase> =>
	(s) => {
		const catalog = catalogOf(population)
		const probe = s.draw(probeGen(catalog.subjects, catalog.apps))
		return { population, probes: [{ ...probe, ...route(catalog), take: s.draw(take) }] }
	}

/** A probe's take, drawn as probeGen draws it. */
const drawnTake: Gen<number> = int(1, 2 * armTake)

/** A drawn catalog of 1,600 to 2,400 lessons, a case's own. */
const largeDrawn: Gen<Population> = drawnGen(int(1600, mostLessons))

/** A case of a drawn catalog and one probe of it, its route `route` and its take `take` draws. */
const overLarge =
	(route: (c: CatalogSpec) => Route, take: Gen<number>): Gen<HybridCase> =>
	(s) =>
		s.draw(probing(s.draw(largeDrawn), route, take))

/**
 * A drawn case, aimed at each situation by a case constructed to reach it: a large drawn catalog probed at its first
 * lesson's route; at a subject past its subjects; at its widest route, which admits more than the arm's bound
 * (widestRoute), whole and with a take of 1; a small catalog probed at a lesson's route by a word it holds
 * (matchedCatalog); and the seeded catalog probed at a narrow route (narrowSeededRoute), once at the anchor's vector,
 * whose hnswEfSearch nearest lessons lie outside the route (seededLessons).
 */
export const hybridCaseGen = aimed<HybridCase, HybridFeature>(drawnCase, [
	[
		"a route some lessons pass",
		overLarge((c) => {
			const first = Option.getOrThrowWith(Arr.head(catalogLessons(c)), () => new Error("a lesson"))
			return {
				subject: first.subject,
				grade: first.grade,
				app: first.app,
				intervention: first.intervention
			}
		}, drawnTake)
	],
	[
		"a route no lesson passes",
		overLarge((c) => ({ subject: c.subjects, grade: 12, app: 0, intervention: "both" }), drawnTake)
	],
	["a nearest arm filled beside the range filter", overLarge(widestRoute, drawnTake)],
	[
		"a lesson both arms hold",
		(s) => {
			const { catalog, lesson, word } = matchedCatalog(
				s.draw(int(1, armTake)),
				s.draw(int(0, 2 ** 31 - 1)),
				s.draw(int(1, 2)),
				s.draw(int(1, 2))
			)
			const probe = s.draw(probeGen(catalog.subjects, catalog.apps))
			return {
				population: { kind: "drawn", catalog },
				probes: [
					{
						...probe,
						q: word,
						subject: lesson.subject,
						grade: lesson.grade,
						app: lesson.app,
						intervention: lesson.intervention
					}
				]
			}
		}
	],
	["a take that cuts the fusion short", overLarge(widestRoute, constant(1))],
	[
		"a nearest arm served by the HNSW index",
		probing({ kind: "seeded" }, () => narrowSeededRoute, drawnTake)
	],
	[
		"a nearest arm the HNSW index serves filled over a route admitting none of the candidates nearest its vector",
		(s) => {
			const probe = s.draw(probing({ kind: "seeded" }, () => narrowSeededRoute, drawnTake))
			return { ...probe, probes: Arr.map(probe.probes, (p) => ({ ...p, vector: anchor })) }
		}
	]
])

/**
 * The facts a case loads into its own clone: its drawn catalog's, or none over the seeded catalog, which its clone
 * holds.
 */
export const hybridFacts = (c: HybridCase): FactSet =>
	c.population.kind === "drawn" ? catalogFacts(c.population.catalog) : {}

/**
 * The CPU the seeded catalog's template's open may spend: its build, the install and the seeded catalog's 2^16 lessons
 * loaded, their backend's HNSW walk the most of it, or its first clone.
 *
 * @limitKind measured
 * @owner test/pg/search/hybrid.fixtures.ts hybridSeededTemplate
 * @unit milliseconds of CPU as the runner's meter reads it: the worker's, its descendants' and its backends'
 * @scope each open of hybridSeededTemplate on one worker
 * @evidence `toolchain-test run test/pg/search/hybrid.test.ts` with an uncommitted print at the end of the template's
 *   install (install-migrate.ts generatedTemplateOf): the worker's CPU from the install's start and the CPU of the
 *   template database's backends then alive, the load's among them (lane REDB's hyb3.log, build.txt)
 * @observed 2026-11-27 13:20Z to 13:25Z
 * @environment cassowary, Ubuntu 26.04 (Linux 7.0.0) on an AWS Graviton3 (arm64) instance with 64 logical CPUs and
 *   247 GiB, Node 26.13.1, PostgreSQL 19.0 with pgvector 0.8.7; grizzle b0737bd3f9 with this change, toolchain
 *   54e53afbe; load 345 to 420
 * @workload the property's one readying, its two templates built: hybridTemplate and this one
 * @result this template's install and seed: 3.3 s of the worker's CPU and 71.8 s of the load's backend, 92.6 s of wall
 *   time; hybridTemplate's whole install 2.5 s of the worker's and 4.0 s of wall time, the drafting every worker
 *   computes beside it a few seconds more
 * @decision 160 s: twice the open the print read, 75.1 s, and the drafting beside it, rounded up. An open past it has
 *   regressed
 * @revalidate a larger seeded catalog, another HNSW index setting or pgvector version, another machine, a PostgreSQL or
 *   Node upgrade, a change of the runner's meter, the template reported unopened over its budget
 */
const seededBudget = 160_000

/**
 * The seeded catalog installed and loaded once per member (install-migrate.ts seededGeneratedTemplate), which each
 * large case's own clone holds.
 */
export const hybridSeededTemplate = seededGeneratedTemplate(
	fixtureSpec(import.meta, Catalog, seededInstall),
	(installed) => loadMigrated(installed, { Lesson: seededLessons() }),
	seededBudget
)

/** Whether a member's executed statements read Lesson through the HNSW index its nearest arm requested. */
export const servedByHnsw = (
	installed: Installed,
	statements: ReadonlyArray<ExecutedStatement>
): boolean => {
	const hnsw = namesOf(installed).accessIndex(Lesson, ["embedding"])
	return Arr.some(
		Arr.flatMap(statements, (s) => [...planNodes(s.plan)]),
		(n) => n.on.kind === "index" && n.on.relation === "Lesson" && n.on.index.name === hnsw
	)
}

/**
 * The lessons a probe's route admits, PostgreSQL's reading of the stored rows under the route's filters, each with its
 * cosine distance to the probe's vector by pgvector's own function, in no index's order, as (lesson, distance) texts in
 * key order: the eligible universe of the nearest arm.
 */
export const eligible = (session: RawSession, installed: Installed, probe: Probe) => {
	const n = namesOf(installed)
	const column = (f: Parameters<typeof n.column<typeof Lesson>>[1]) => `l.${n.column(Lesson, f)}`
	return Effect.map(
		session.values(
			`SELECT ${column("lesson")}::text, vector_ext.cosine_distance(${column("embedding")}, $1::text::vector_ext.vector)::text
			 FROM ${n.table(Lesson)} AS l
			 WHERE ${column("subject")} = $2::int4 AND ${column("grade")} <= $3::int4 AND ${column("app")} = $4::int4
			   AND (${column("intervention")} = $5::int2 OR ${column("intervention")} = $6::int2)
			 ORDER BY ${column("lesson")}`,
			[
				vectorText([...vectorOf(probe.vector)]),
				probe.subject,
				probe.grade,
				probe.app,
				n.code(Intervention, probe.intervention),
				n.code(Intervention, "both")
			]
		),
		textRows
	)
}

/**
 * The reference fusion of two arms' answers, each in its order, best first: each lesson either holds, its score the
 * sum of 1 / (k + place) over the arms that hold it, each reciprocal and the sum IEEE doubles, which two terms round
 * once; the best `take` by score, ties by lesson.
 */
export const referenceFusion = (
	arms: ReadonlyArray<ReadonlyArray<{ readonly lesson: number }>>,
	take: number
): ReadonlyArray<{ readonly lesson: number; readonly score: number }> => {
	const scores = new Map<number, number>()
	for (const rows of arms) {
		for (const [at, row] of rows.entries()) {
			scores.set(row.lesson, (scores.get(row.lesson) ?? 0) + 1 / (Number(fusionK) + at + 1))
		}
	}
	return Arr.take(
		Arr.sort(
			Arr.map([...scores], ([lesson, score]) => ({ lesson, score })),
			(
				a: { readonly lesson: number; readonly score: number },
				b: { readonly lesson: number; readonly score: number }
			) =>
				a.score !== b.score
					? a.score > b.score
						? -1
						: 1
					: a.lesson < b.lesson
						? -1
						: a.lesson > b.lesson
							? 1
							: 0
		),
		take
	)
}

/**
 * How many lessons of the whole catalog lie nearer a probe's vector than `distance`, by pgvector's own cosine_distance:
 * where it is at least hnswEfSearch and `distance` is the nearest the route admits, the scan's candidates hold none
 * the route admits.
 */
export const nearerThan = (
	session: RawSession,
	installed: Installed,
	probe: Probe,
	distance: string
) => {
	const n = namesOf(installed)
	return Effect.map(
		session.values(
			`SELECT count(*)::text FROM ${n.table(Lesson)} AS l
			 WHERE vector_ext.cosine_distance(l.${n.column(Lesson, "embedding")}, $1::text::vector_ext.vector) < $2::float8`,
			[vectorText([...vectorOf(probe.vector)]), distance]
		),
		(rows) => Number(rows[0]?.[0] ?? 0)
	)
}
