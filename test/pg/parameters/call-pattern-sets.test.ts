/**
 * A read's relation parameter of patterns (Text.patternColumn), called against PostgreSQL 19.
 *
 * Docs stores documents of a title and a metadata value per document and key (orgId, authorId), and serves two reads
 * over a call's list of filter rows, of any number: anyFilter, the documents some (key, pattern) row matches, a metadata
 * value of the row's key holding a match of its pattern, as TimeBack's `metadata.orgId~a OR metadata.authorId~b` reads;
 * and everyFilter, the documents whose title holds a match of every pattern, the negation of the stage of documents a
 * pattern fails, as `rawXml~a AND rawXml~b` reads. Over drawn titles and metadata of an alphabet of cased letters whose
 * folding classes are more than their lower and upper case, and drawn lists of up to 40 rows of grizzle's grammar under
 * isu beside sources it refuses, each read:
 *
 * - refuses a list holding a source grizzle's admission refuses, before any SQL, as the call's `input` error naming the
 *   first refused row (InputReason `pattern`, `filters[<row>].pattern`);
 * - delivers, for a list of admitted sources, exactly the documents ECMAScript's RegExp under `iu` and `s` gives: some
 *   row's containment for ANY, none for an empty list; every row's for EVERY, every document for an empty list.
 *
 * Oracle: ECMAScript's RegExp (test/support/regex.ts jsMatcher), whose /iu Canonicalize is simple case folding.
 */

import { assert, assertVariant, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property, type Resources } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import type { Anchor, CallError, KeyedList } from "#compiler/live/index.ts"
import type { AnyLoginRole } from "#compiler/types/schema/world.ts"
import {
	acceptanceCases,
	type OrderCase,
	orderCases,
	orderParams,
	orderRead,
	type AcceptanceCase,
	callPatternInstall,
	callPatternTemplate,
	docId,
	Docs,
	type PatternSetCase,
	patternSetCaseGen,
	setParam,
	setParams,
	refusedRow,
	type SetFeature,
	setRows,
	wideCases,
	wideOracle
} from "#test/pg/parameters/call-pattern.fixtures.ts"
import { heldTransaction, servedRead, unadvisedRun } from "#test/support/advice.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** The needs of the module's properties: a clone of Docs as generate drafts it, per case. */
const setNeeds = { fixture: Substrate.fresh(callPatternTemplate) } as const

/** The situation a set case's read reaches where the model gives it rows. */
const matchedFeature = {
	any: "any matched",
	every: "every matched",
	everyKey: "every clause of its key matched",
	pairs: "a clause's documents matched"
} as const satisfies Readonly<Record<PatternSetCase["combine"], SetFeature>>

/**
 * The rows of every window `windowAt` reads from `anchor` on, each window after the last key of the one before, until an
 * empty window.
 */
const walk = <Row extends object, E, R>(
	windowAt: (anchor: Anchor) => Effect.Effect<KeyedList<Row>, E, R>,
	anchor: Anchor
): Effect.Effect<ReadonlyArray<ReadonlyArray<Row>>, E, R> =>
	Effect.flatMap(windowAt(anchor), (window) =>
		Option.match(Arr.last([...window.entries()]), {
			onNone: () => Effect.succeed([]),
			onSome: (last) =>
				Effect.map(walk(windowAt, { kind: "after", key: last.key }), (rest) => [
					[...window],
					...rest
				])
		})
	)

/** The plan nodes that join two inputs, whose filter pairs each row of one with every row of the other it meets. */
const joinNodes: ReadonlySet<string> = new Set(["Nested Loop", "Hash Join", "Merge Join"])

/**
 * The order law over a set case's read: its statement run with no advice in force, as an installation of no
 * pg_plan_advice plans it (test/support/advice.ts unadvisedRun), every plan node whose filter matches `~` is a scan,
 * never a join, whose filter would pair each row with every pattern it meets; and its work is bounded by where the test
 * is read.
 *
 * - A test evaluated once where it stands (ANY, EVERY, a clause's pairs; semi-join/exists.ts patternMajor) is read
 *   pattern by pattern: each node matching `~` runs at most once per row of the call's list (once per distinct row
 *   where PostgreSQL memoizes the LATERAL read by its row's values), never once per stored row, so PostgreSQL compiles
 *   each pattern once per call whatever the list's length, past the 32 regexes it caches a backend (regexp.c
 *   MAX_CACHED_RES).
 * - A test read per row (EVERY clause by key, its `not` of a clause's matches read at each document and clause) is
 *   lowered at the row: each node matching `~` runs at most once per document and clause it is read at, and tests at
 *   most each pair of a list row and a stored metadata value, never a set of the stored rows derived whole and scanned
 *   per row (no CTE scanned more than once). Its n documents times k patterns is the read's own, unpaged; past 32
 *   patterns each of its tests compiles its pattern again, about 7 µs a test where a cached one costs about 1
 *   (docs/reads-and-writes.md).
 */
const patternsOncePerRow = (installed: Installed, role: AnyLoginRole, k: PatternSetCase) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const read = yield* servedRead(installed, role, orderRead(k), k.combine)
		const plan = yield* s.admin.pin.pipe(
			Effect.flatMap((pinned) =>
				heldTransaction({ values: pinned.queryValues }, (session) =>
					unadvisedRun(session, read, orderParams(k))
				)
			)
		)
		const perRow = k.combine === "everyKey"
		const nodes = [...planNodes(plan)]
		const rescanned = Arr.filter(nodes, (n) => n.nodeType === "CTE Scan" && n.actualLoops > 1)
		const tested = Arr.reduce(
			Arr.filter(nodes, (n) => Option.exists(n.filter, Str.includes(" ~ "))),
			0,
			(sum, n) => sum + scannedRows(n)
		)
		assert.ok(
			!perRow || (rescanned.length === 0 && tested <= k.filters.length * k.meta.length),
			`a test read per row reads each row's own values: ${String(rescanned.length)} CTEs scanned more than once, ${String(tested)} regex tests past the ${String(k.filters.length * k.meta.length)} pairs of a list row and a stored value, ${k.combine} of ${k.filters.length}`
		)
		for (const n of nodes) {
			if (
				!Option.exists(n.filter, Str.includes(" ~ ")) &&
				!(n.joinFilter.kind === "filter" && Str.includes(" ~ ")(n.joinFilter.condition))
			) {
				continue
			}
			const where = `${n.nodeType}: ${n.actualLoops} loops, ${k.combine} of ${k.filters.length}`
			assert.ok(
				!joinNodes.has(n.nodeType),
				`the patterns are matched by a scan of one pattern's rows, never by a join, which pairs each row with every pattern: ${where}`
			)
			assert.ok(
				n.actualLoops <=
					Math.max(1, perRow ? k.titles.length * k.filters.length : k.filters.length),
				`the node matching the patterns runs at most once per pattern, or once over every row in their order, where it is evaluated once, and once per document and clause it is read at where it is read per row: ${where}`
			)
		}
	})

/**
 * A set case's check: its documents stored, the read it calls, ANY or EVERY, matches as ECMAScript under isu, or a
 * list holding a refused row is the call's input error naming that row.
 */
const checkSet =
	({ fixture }: Resources<typeof setNeeds>, c: CaseOf<SetFeature>) =>
	(k: PatternSetCase) =>
		Effect.flatMap(fixture, (taken) =>
			Effect.provideService(
				Effect.gen(function* () {
					const o = yield* openedIn(
						Docs,
						{
							Doc: Arr.map(k.titles, (title, i) => ({ id: docId(i), title })),
							Meta: Arr.map(k.meta, (m) => ({ doc: docId(m.doc), key: m.key, value: m.value }))
						},
						callPatternInstall,
						taken
					)
					return yield* Effect.gen(function* () {
						const db = yield* Db.open(o.served.login.roles.app, {})
						const params = { params: setParams(k, (source) => source), facts: {} }
						const read: Result.Result<
							ReadonlyArray<Readonly<Record<string, unknown>>>,
							CallError
						> = k.combine === "any"
							? yield* db.workload.anyFilter.once(params).pipe(listedRows, Effect.result)
							: k.combine === "every"
								? yield* db.workload.everyFilter.once(params).pipe(listedRows, Effect.result)
								: k.combine === "everyKey"
									? yield* db.workload.everyClause.once(params).pipe(listedRows, Effect.result)
									: yield* db.workload.orgClauses.once(params).pipe(listedRows, Effect.result)
						const where = `${k.combine} of ${Formatter.format(k.filters)}`
						if (k.filters.length === 0) {
							c.note("an empty filter list")
						}
						const refused = refusedRow(k)
						if (refused !== undefined) {
							c.note("a refused row")
							if (Result.isSuccess(read)) {
								return assert.fail(`a list holding an inadmissible source is refused: ${where}`)
							}
							const failure = read.failure
							assertVariant(failure, "_tag", "input", `refused as input: ${where}`)
							assertVariant(failure.reason, "_tag", "pattern", `a pattern's refusal: ${where}`)
							assert.equal(
								failure.reason.param,
								`${setParam[k.combine]}[${refused}].pattern`,
								"the refusal names the first refused row"
							)
							return
						}
						if (Result.isFailure(read)) {
							return assert.fail(
								`an admitted list is matched: ${Formatter.format(read.failure)}, ${where}`
							)
						}
						if (new Set(Arr.map(k.filters, (f) => f.pattern)).size > 32) {
							c.note("more than 32 distinct patterns")
						}
						const expected = setRows(k)
						unorderedEqual(read.success, expected, `the rows ECMAScript gives: ${where}`)
						if (expected.length > 0) {
							c.note(matchedFeature[k.combine])
						}
						if (k.combine === "any") {
							const split = {
								filters: Arr.filter(k.filters, (_, at) => at % 2 === 0),
								moreFilters: Arr.filter(k.filters, (_, at) => at % 2 === 1)
							}
							const pages = yield* walk(
								(anchor) =>
									db.workload.eitherPaged
										.once({
											params: split,
											facts: {},
											window: { anchor, size: 2 }
										})
										.pipe(bounded),
								{ kind: "start" }
							)
							unorderedEqual(
								Arr.map(Arr.flatten(pages), (row): string => row.id),
								Arr.map(expected, (row) => defined(row["doc"], "an ANY row's document")),
								`the documents a paged OR of the two halves lists, a page at a time: ${where}`
							)
						}
						yield* patternsOncePerRow(o.installed, o.server.roles.app, k)
					}).pipe(Effect.scoped, withLayer(o.served.layer))
				}).pipe(Effect.scoped),
				Substrate,
				taken.substrate
			)
		).pipe(bounded)

/**
 * A read's relation parameter of patterns against PostgreSQL 19: ANY and EVERY over a list of any number of patterns
 * match as ECMAScript under isu, and a list holding a refused source is the call's input error, before any SQL.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aReadsRelationParameterOfPatternsMatchesAnyAndEveryAsECMAScriptAndRefusesAnInadmissibleRowBeforeAnySQL =
	property.explore(patternSetCaseGen, {
		needs: setNeeds,
		situations: [
			"any matched",
			"every matched",
			"an empty filter list",
			"a refused row",
			"more than 32 distinct patterns",
			"every clause of its key matched",
			"a clause's documents matched"
		] satisfies ReadonlyArray<Reached<SetFeature>>,
		check: checkSet,
		oracle: {
			kind: "second-implementation",
			name: "ECMAScript's RegExp under isu (jsMatcher): some row's containment for ANY, every row's for EVERY"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original: "\t\t\trow[column.name] = pattern.success.are",
				replacement: "\t\t\trow[column.name] = pattern.success.source",
				why: "A pattern column's row is sent as its source, not the ARE of its folded IR: PostgreSQL's case-sensitive ~ reads it, so a case-blind row matches as case-sensitive, which /iu does not."
			},
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original: '\t\tif (decl.kind !== "relation") {\n',
				replacement: '\t\tif (decl.kind !== "relation" || true) {\n',
				why: "A relation parameter's pattern column is admitted by nothing: an inadmissible source reaches PostgreSQL and is refused there, not as the call's input pattern error."
			}
		]
	})

/**
 * The calls the pattern sets were accepted on, against PostgreSQL 19 (call-pattern.fixtures.ts acceptanceCases):
 * elpidio's ANY of three orgIds and an authorId, UUIDs matched as containment, and AND chains over identifiers, titles
 * and rawXml, each as ECMAScript gives, the chain holding a negative lookahead among them.
 */
export const theCallsPatternSetsWereAcceptedOnMatchAsECMAScript = property.exhaust(
	finite((source): AcceptanceCase => source.draw(element(acceptanceCases))),
	{
		needs: setNeeds,
		situations: ["any matched", "every matched"] satisfies ReadonlyArray<Reached<SetFeature>>,
		check: (resources, c: CaseOf<SetFeature>) => (accepted) => checkSet(resources, c)(accepted.set),
		oracle: {
			kind: "second-implementation",
			name: "ECMAScript's RegExp under isu (jsMatcher): some row's containment for ANY, every row's for EVERY"
		},
		box: "elpidio's tests list and the AND chains over identifiers, titles and rawXml TimeBack served",
		kept: [],
		kills: []
	}
)

/**
 * A read over a list of more than 32 distinct patterns tests each pattern against every row it meets before the next,
 * by its statement's shape alone (semi-join/exists.ts patternMajor): run with no advice in force, as an installation of
 * no pg_plan_advice plans it (test/support/advice.ts unadvisedRun), every plan node whose filter matches `~` runs once
 * per row of the call's list, never once per stored row, so PostgreSQL compiles each pattern once per call past its 32
 * cached regexes (regexp.c MAX_CACHED_RES): the largest call TimeBack served, 79 orgIds and an authorId, and ANY and
 * EVERY of 33 and 64 patterns, over 400 documents, each read's rows as ECMAScript gives them.
 *
 * Oracle: PostgreSQL's EXPLAIN ANALYZE of the statement the read sends, its regex nodes' loops against the list's rows;
 * the rows, ECMAScript's RegExp under isu (setRows).
 */
export const aReadOverMoreThan32PatternsTestsEachPatternOncePerCallByItsShape = property.exhaust(
	finite((source): OrderCase => source.draw(element(orderCases))),
	{
		needs: setNeeds,
		situations: ["any matched", "every matched"] satisfies ReadonlyArray<Reached<SetFeature>>,
		check: (resources, c: CaseOf<SetFeature>) => (ordered) => checkSet(resources, c)(ordered.set),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE of the read's statement with no advice in force: each node matching `~` runs at most once per row of the call's list"
		},
		box: "the largest call TimeBack served, and ANY, EVERY, EVERY clause by key and each clause's orgIds of 33 and 64 distinct patterns, over 400 documents",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original: '\t\tdriver !== undefined &&\n\t\tpatternHolding.kind === "query" &&\n',
				replacement:
					'\t\tdriver !== undefined &&\n\t\tfalse &&\n\t\tpatternHolding.kind === "query" &&\n',
				why: "A test over a list of patterns is read row by row, its patterns tested per stored row: the node matching them runs once per row, 400 times, each pattern compiled again at each past the 32 PostgreSQL caches."
			},
			{
				file: "packages/engine/src/lower/conservative/semi-join/exists.ts",
				original: '\t\t\tconst [drives, read] = driver === "right" ? [r, l] : [l, r]\n',
				replacement: '\t\t\tconst [drives, read] = driver === "right" ? [l, r] : [r, l]\n',
				why: "The side holding the stored rows drives and the patterns are read per row of it: the node matching them runs once per stored row."
			},
			{
				file: "packages/engine/src/lower/conservative/filter/index.ts",
				original: "\tconst read = isNonEmpty(patterns)\n",
				replacement: "\tconst read = isNonEmpty(patterns) && false\n",
				why: "A filter matching its rows' patterns reads them in the order they come: the clauses joined to each orgId are tested by a join, each orgId against every clause, each pattern compiled again past the 32 PostgreSQL caches."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"const opaque = (e: Expr): boolean => sublinked(e) || volatile(e) || exprFacts(e).patternRead\n",
				replacement: "const opaque = (e: Expr): boolean => sublinked(e) || volatile(e)\n",
				why: "The binding pushes a match of a pattern column beneath the sort that orders its rows, so the rows are tested before they are sorted."
			}
		]
	}
)

/**
 * A call of a thousand pattern rows, EVERY (upstream's `rawXml~a AND rawXml~b ...`) and ANY (`metadata.orgId~a OR
 * ...`), is admitted and delivers exactly the documents upstream's statement gives, each clause spelled `~*` over its
 * source as written: a relation of patterns is bounded by no count of its rows, as PostgreSQL bounds no array grizzle
 * binds by its elements, and each pattern is still tested once per call by the read's shape (patternsOncePerRow).
 *
 * Oracle: PostgreSQL's own `~*` over each source as written, the clauses one conjunction or disjunction
 * (call-pattern.fixtures.ts wideOracle), sharing no code with grizzle's parser or printer.
 */
export const aCallOfAThousandPatternRowsMatchesAsUpstreamsConjunctionAndDisjunction =
	property.exhaust(
		finite((source): OrderCase => source.draw(element(wideCases))),
		{
			needs: setNeeds,
			situations: ["any matched", "every matched"] satisfies ReadonlyArray<Reached<SetFeature>>,
			check:
				({ fixture }, c: CaseOf<SetFeature>) =>
				({ set: k }) =>
					Effect.flatMap(fixture, (taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const raw = yield* taken.substrate.session({
									...ownerSession(),
									label: "call-pattern wide oracle"
								})
								const oracle = wideOracle(k)
								const answered = yield* raw.values(oracle.sql, oracle.params)
								const expected = Arr.map(answered, (row) =>
									bareRecord({ [k.combine === "any" ? "doc" : "id"]: docId(Number(row[0])) })
								)
								const o = yield* openedIn(
									Docs,
									{
										Doc: Arr.map(k.titles, (title, i) => ({ id: docId(i), title })),
										Meta: Arr.map(k.meta, (m) => ({
											doc: docId(m.doc),
											key: m.key,
											value: m.value
										}))
									},
									callPatternInstall,
									taken
								)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(o.served.login.roles.app, {})
									const params = { params: setParams(k, (source) => source), facts: {} }
									const read = yield* (
										k.combine === "any"
											? db.workload.anyFilter.once(params)
											: db.workload.everyFilter.once(params)
									).pipe(listedRows, Effect.result)
									const where = `${k.combine} of ${k.filters.length} patterns`
									if (Result.isFailure(read)) {
										return assert.fail(
											`a wide list is admitted and matched: ${Formatter.format(read.failure)}, ${where}`
										)
									}
									assert.ok(
										expected.length > 0,
										`upstream's statement matches some document: ${where}`
									)
									c.note(matchedFeature[k.combine])
									unorderedEqual(read.success, expected, `the rows upstream's ~* gives: ${where}`)
									yield* patternsOncePerRow(o.installed, o.server.roles.app, k)
								}).pipe(Effect.scoped, withLayer(o.served.layer))
							}).pipe(Effect.scoped),
							Substrate,
							taken.substrate
						)
					).pipe(bounded),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's own `~*` over each source as written, the clauses one conjunction (EVERY) or disjunction (ANY)"
			},
			box: "EVERY of 1,000 ARE patterns over 400 titles, ANY of 1,000 UUID patterns over 400 documents' orgIds",
			kept: [],
			kills: []
		}
	)
