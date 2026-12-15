/**
 * A grouped read on stock PostgreSQL 19 (test/fixtures/aggregate): the project generated, its first migration drafted
 * and applied to a fresh database with `grizzle migrate`, Tally loaded with each case's rows, and each read's statement, as
 * the generated module prepares it, run: `tallied` (each group's count, sums, means, least and greatest), `counted`
 * (the whole relation as one group: a count and a sum, zero over no row) and `greatest` (a max with no group key: one
 * row where some row holds, none where none does), `amountsCounted` (a count over a bound query projecting away `id`:
 * each (group, amount) once however many rows hold it) and `groupsByRows` (a count over a grouped bound query: the
 * two-tier form), `groupAmounts`' nested child (a grouped child: each parent row's amounts counted under it alone, one
 * statement over every parent row, reading Tally once, never once per parent row, and under its plan advice sorting
 * only each parent's rows, an Incremental Sort presorted by the parent-row number, never a full Sort: its plan contract)
 * and `amountsIn`
 * (one group sought, its amounts grouped off an index walk in (grp, amount) order under its plan advice, no Sort). Each
 * answer equals the model's: the same aggregates computed over the rows in JavaScript, at PostgreSQL's result types (a
 * sum of int4 an int8, of int8 a numeric, a mean of int4 a numeric, of float8 a float8, a min of a refinement its
 * value).
 *
 * Oracle: a second implementation, the rows aggregated in JavaScript, each mean compared rounded to six places.
 *
 * Features: a group of one row, of several, the relation empty, a threshold above every amount, rows repeating a group
 * and amount (the bound query's projection merging them).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Number as Num, String as Str } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	generatedReads,
	grizzle,
	rows,
	rowsAdvised
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the aggregate test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "aggregate",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Tallies"

/**
 * A plan line that deduplicates, a Unique or an Aggregate. The plan contract: each count reads its set deduplicated
 * below its own grouping, by a Unique or an Aggregate (DISTINCT or the inner GROUP BY) under the outer one, never the
 * bag of the set's rows.
 */
const DEDUPLICATING = regex("(Aggregate|Unique)")

/** An ORDER BY naming `value`, the grouped child's result key. */
const ORDER_BY_VALUE = regex('"value"')

/** An ORDER BY naming `count`, a member of the grouped child's heading outside its result key. */
const ORDER_BY_COUNT = regex('"count"')

/** A plan line scanning Tally, by any scan. */
const TALLY_SCAN = regex('Scan.* on "Tally"')

/** A plan's SubPlan: a read run once per outer row. */
const SUBPLAN = regex("SubPlan")

/** A plan's full Sort node, at its root or under an arrow; an Incremental Sort is none. */
const WHOLE_SORT = regex("(^|->\\s+)Sort\\b", "m")

/** An Incremental Sort's presorted key, the parent-row number. */
const ORDINAL_PRESORTED = regex("Presorted Key: \\S+\\.__ordinal\\b")

/** A seek of Tally by one of its indexes. */
const TALLY_INDEX_SEEK = regex('Index (Only )?Scan using "Tally__')

/** Any sort in a plan. */
const SORT = regex("Sort")

/** One drawn row of Tally. */
interface Row {
	readonly id: number
	readonly grp: string
	readonly amount: number
	readonly big: number
	readonly ratio: number
	readonly score: number
	readonly at: number
}

/** A case: the drawn rows (ids their positions) and the threshold `counted` and `greatest` read above. */
interface Drawn {
	readonly rows: ReadonlyArray<Row>
	readonly above: number
}

const groups = ["a", "b", "c"] as const

/** A row of Tally at position `id`. */
const row = (
	id: number,
	grp: (typeof groups)[number],
	amount: number,
	big: number,
	ratio: number,
	score: number,
	at: number
): Row => ({ id, grp, amount, big, ratio, score, at })

type Situation =
	| "a group of one row"
	| "a group of several rows"
	| "no row"
	| "nothing above"
	| "amounts repeated in a group"

/** Each situation's rows and threshold. */
const drawn: Readonly<Record<Situation, Drawn>> = {
	"a group of one row": { rows: [row(0, "b", -5, 1, 2, 7, 86_400)], above: -10 },
	"a group of several rows": {
		rows: [
			row(0, "a", 10, 900, 0.5, 3, 1),
			row(1, "a", 20, -400, 1.5, 4, 5),
			row(2, "a", 7, 12, 0.25, 100, 3),
			row(3, "c", -50, -1_000, 2, 0, 999),
			row(4, "c", 50, 1_000, 0, 1, 998),
			row(5, "b", 1, 1, 1, 1, 1)
		],
		above: 7
	},
	"no row": { rows: [], above: 0 },
	"nothing above": {
		rows: [row(0, "a", 3, 3, 0.75, 33, 2), row(1, "a", 3, 3, 0.75, 34, 2)],
		above: 3
	},
	"amounts repeated in a group": {
		rows: [
			row(0, "a", 5, 1, 1, 1, 1),
			row(1, "a", 5, 2, 1, 2, 2),
			row(2, "a", 5, 3, 1, 3, 3),
			row(3, "a", 6, 4, 1, 4, 4),
			row(4, "b", 5, 5, 1, 5, 5),
			row(5, "b", 5, 6, 1, 6, 6),
			row(6, "c", -1, 7, 1, 7, 7)
		],
		above: 0
	}
}

const situations = [
	"a group of one row",
	"a group of several rows",
	"no row",
	"nothing above",
	"amounts repeated in a group"
] as const

/** 2026-01-01 00:00:00 UTC in seconds since the Unix epoch: each drawn instant is `at` seconds after it. */
const epoch = 1_767_225_600

/** The model's `tallied`: each group's cells, as the test's query prints them, in group order. */
const tallied = (rs: ReadonlyArray<Row>): ReadonlyArray<string> =>
	Arr.flatMap(groups, (g) =>
		Arr.match(
			Arr.filter(rs, (r) => r.grp === g),
			{
				onEmpty: () => [],
				onNonEmpty: (members) => {
					const n = members.length
					const sum = (f: (r: Row) => number) => Arr.reduce(members, 0, (acc, r) => acc + f(r))
					return [
						Arr.join(
							[
								g,
								String(n),
								String(sum((r) => r.amount)),
								String(sum((r) => r.big)),
								(sum((r) => r.ratio) / n).toFixed(6),
								(sum((r) => r.score) / n).toFixed(6),
								String(
									Arr.min(
										Arr.map(members, (r) => r.score),
										Num.Order
									)
								),
								String(
									epoch +
										Arr.max(
											Arr.map(members, (r) => r.at),
											Num.Order
										)
								)
							],
							"|"
						)
					]
				}
			}
		)
	)

/**
 * The model's `amountsCounted`: each group's distinct amounts, `amounts|grp` (its heading's order), by group: a grouped
 * read leaves the database ordered by its result key, its grouping attributes, never by its whole heading in label order
 * (amounts first).
 */
const amountsCounted = (rs: ReadonlyArray<Row>): ReadonlyArray<string> =>
	Arr.flatMap(groups, (g) =>
		Arr.match(
			Arr.dedupe(
				Arr.map(
					Arr.filter(rs, (r) => r.grp === g),
					(r) => r.amount
				)
			),
			{ onEmpty: () => [], onNonEmpty: (amounts) => [`${amounts.length}|${g}`] }
		)
	)

/**
 * The model's `groupsByRows`: each row count some group holds and how many groups hold it, `groups|rows`, by rows, its
 * grouping attribute, never by its whole heading in label order (groups first).
 */
const groupsByRows = (rs: ReadonlyArray<Row>): ReadonlyArray<string> => {
	const sizes = Arr.filter(
		Arr.map(groups, (g) => Arr.filter(rs, (r) => r.grp === g).length),
		(n) => n > 0
	)
	return Arr.map(
		Arr.sort(Arr.dedupe(sizes), Num.Order),
		(n) => `${Arr.filter(sizes, (m) => m === n).length}|${n}`
	)
}

/**
 * The model of groupAmounts' child over the parent rows `parents` (numbered from 1, as the runtime sends them): each
 * parent's distinct amounts in ascending order, each `ordinal|count|value` (its parent-row number, then its heading's
 * label order), counting the parent group's rows of that amount.
 */
const amountsOf = (parents: ReadonlyArray<string>, rs: ReadonlyArray<Row>): ReadonlyArray<string> =>
	Arr.flatMap(parents, (g, i) => {
		const members = Arr.filter(rs, (r) => r.grp === g)
		return Arr.map(Arr.sort(Arr.dedupe(Arr.map(members, (r) => r.amount)), Num.Order), (a) =>
			Arr.join(
				[String(i + 1), String(Arr.filter(members, (r) => r.amount === a).length), String(a)],
				"|"
			)
		)
	})

/** The model of `amountsIn`: group `grp`'s distinct amounts in ascending order, each `count|value`. */
const amountsIn = (rs: ReadonlyArray<Row>, grp: string): ReadonlyArray<string> => {
	const members = Arr.filter(rs, (r) => r.grp === grp)
	return Arr.map(Arr.sort(Arr.dedupe(Arr.map(members, (r) => r.amount)), Num.Order), (a) =>
		Arr.join([String(Arr.filter(members, (r) => r.amount === a).length), String(a)], "|")
	)
}

const insertOf = (r: Row): string =>
	`(${r.id}, '${r.grp}', ${r.amount}, ${r.big}, ${r.ratio}, ${r.score}, timestamptz '2026-01-01 00:00:00+00' + ${r.at} * interval '1 second')`

const sequence = (checkoutRoot: string, member: PgMember, database: string, d: Drawn) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-aggregate-" })
			const fixture = `${checkoutRoot}/test/fixtures/aggregate`
			yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
			yield* copied(`${fixture}/tally.schema.ts`, `${dir}/tally.schema.ts`)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			yield* rows(
				member,
				database,
				`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
			)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const q = (sql: string) => rows(member, database, sql)
			if (Arr.isReadonlyArrayNonEmpty(d.rows)) {
				yield* q(
					`INSERT INTO "${root}"."Tally" (id, grp, amount, big, ratio, score, at) VALUES ${Arr.join(Arr.map(d.rows, insertOf), ", ")}`
				)
			}
			const read = yield* generatedReads(
				dir,
				"tally.schema.g.js",
				[
					"tallied",
					"counted",
					"greatest",
					"amountsCounted",
					"groupsByRows",
					"groupAmounts",
					"amountsIn"
				],
				member,
				database
			)
			/** A read's text with its one parameter, an int4, written in: rows runs one statement, unprepared. */
			const statement = (name: string, above: number): string =>
				Str.replaceAll("$1", `(${above})`)(read(name).statement.text)
			const groupsRead = yield* q(
				`SELECT grp, rows, total, "bigTotal", round("meanRatio"::numeric, 6), round("meanScore", 6), least, extract(epoch FROM latest)::int8 FROM (${statement("tallied", 0)}) AS r ORDER BY grp`
			)
			assert.deepEqual(groupsRead, [...tallied(d.rows)], "each group's aggregates")
			const kept = Arr.filter(d.rows, (r) => r.amount > d.above)
			const countedRead = yield* q(statement("counted", d.above))
			assert.deepEqual(
				countedRead,
				[`${kept.length}|${Arr.reduce(kept, 0, (acc, r) => acc + r.amount)}`],
				"one group of the whole relation: a count and a sum, zero over no row"
			)
			const greatestRead = yield* q(statement("greatest", d.above))
			assert.deepEqual(
				greatestRead,
				Arr.match(
					Arr.map(kept, (r) => r.amount),
					{
						onEmpty: () => [],
						onNonEmpty: (amounts) => [String(Arr.max(amounts, Num.Order))]
					}
				),
				"a max with no group key: a row where one is, none elsewhere"
			)
			const amountsRead = yield* q(statement("amountsCounted", 0))
			assert.deepEqual(
				amountsRead,
				[...amountsCounted(d.rows)],
				"a count over a bound query counts each of its rows once: rows of one group and amount are one"
			)
			for (const name of ["amountsCounted", "groupsByRows"]) {
				const explained = yield* q(`EXPLAIN (COSTS OFF) ${statement(name, 0)}`)
				const plan = Arr.join(explained, "\n")
				const dedups = Arr.filter(Str.split(plan, "\n"), (line) => DEDUPLICATING.test(line)).length
				assert.ok(dedups >= 2, `${name} groups a deduplicated set: ${plan}`)
			}
			const tiersRead = yield* q(statement("groupsByRows", 0))
			assert.deepEqual(
				tiersRead,
				[...groupsByRows(d.rows)],
				"a count over a grouped bound query: each group once, by its row count"
			)
			const child = Arr.match(read("groupAmounts").children, {
				onEmpty: () => assert.fail("groupAmounts nests amounts"),
				onNonEmpty: (cs) => cs[0].statement
			})
			const childOrder = Option.match(Str.lastIndexOf("ORDER BY")(child.text), {
				onNone: () => assert.fail(`groupAmounts' child is ordered: ${child.text}`),
				onSome: (at) => Str.slice(at)(child.text)
			})
			assert.match(
				childOrder,
				ORDER_BY_VALUE,
				"a grouped child is ordered by its result key, its grouping attribute"
			)
			assert.doesNotMatch(
				childOrder,
				ORDER_BY_COUNT,
				"a grouped child is not ordered by its whole heading"
			)
			const parents = Arr.dedupe(
				Arr.sort(
					Arr.map(d.rows, (r) => r.grp),
					Str.Order
				)
			)
			const childStatement = Str.replaceAll(
				"$1",
				`(ARRAY[${Arr.join(
					Arr.map(parents, (g) => `'${g}'`),
					", "
				)}]::text[])`
			)(child.text)
			const childRead = yield* q(childStatement)
			assert.deepEqual(
				childRead,
				[...amountsOf(parents, d.rows)],
				"each parent's amounts, each counted under it alone"
			)
			const explainedChild = yield* rowsAdvised(
				member,
				database,
				child.advice,
				`EXPLAIN (COSTS OFF) ${childStatement}`
			)
			const childPlan = Arr.join(explainedChild, "\n")
			const tallyReads = Arr.filter(Str.split(childPlan, "\n"), (line) =>
				TALLY_SCAN.test(line)
			).length
			assert.equal(
				tallyReads,
				1,
				`groupAmounts' child reads Tally once, for every parent row together: ${childPlan}`
			)
			assert.doesNotMatch(
				childPlan,
				SUBPLAN,
				`groupAmounts' child reads Tally once per parent row: ${childPlan}`
			)
			assert.doesNotMatch(
				childPlan,
				WHOLE_SORT,
				`groupAmounts' child sorts no whole join, only each parent's rows: ${childPlan}`
			)
			if (Str.includes("Incremental Sort")(childPlan)) {
				assert.match(
					childPlan,
					ORDINAL_PRESORTED,
					`groupAmounts' child's sort runs one parent's rows at a time, the parent-row number presorted: ${childPlan}`
				)
			}
			const one = read("amountsIn").statement
			for (const grp of groups) {
				const inGroup = Str.replaceAll("$1", `('${grp}')`)(one.text)
				const inGroupRead = yield* q(inGroup)
				assert.deepEqual(
					inGroupRead,
					[...amountsIn(d.rows, grp)],
					`group ${grp}'s amounts, each counted`
				)
				const explainedInGroup = yield* rowsAdvised(
					member,
					database,
					one.advice,
					`EXPLAIN (COSTS OFF) ${inGroup}`
				)
				const inGroupPlan = Arr.join(explainedInGroup, "\n")
				assert.match(
					inGroupPlan,
					TALLY_INDEX_SEEK,
					`amountsIn seeks Tally by an index: ${inGroupPlan}`
				)
				assert.doesNotMatch(
					inGroupPlan,
					SORT,
					`amountsIn's groups come off its index walk, no sort: ${inGroupPlan}`
				)
			}
		})
	)

export const aGroupedReadAnswersItsAggregatesOnPostgres = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...situations] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db, checkout }, c: Case<Situation>) =>
			(which) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name, drawn[which]).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
						c.note(which)
					})
				),
		oracle: { kind: "second-implementation", name: "the rows aggregated in JavaScript" },
		box: "a grouped read of every aggregate, a key-less count and sum, a key-less max, a count over a bound projection and over a grouped bound query, a grouped nested child over its parent rows, a group sought by its key and grouped off an index walk, over a group of one row, groups of several, no row, a threshold above every amount and amounts repeated in a group",
		kept: [],
		kills: [
			{
				file: "compiler/analysis/src/Grizzle/Analysis/Closure.idr",
				original:
					"  regionsUnder q (GroupBy hd rh g m) at w = regionsUnder q rh (AtGroupInput at) (groupWant g w)\n",
				replacement:
					"  regionsUnder q (GroupBy hd rh g m) at w = regionsUnder q rh (AtGroupInput at) (Wants [])\n",
				why: "A grouped read's input is wanted in no order: its index is the group's equality alone, and its groups are sorted after the seek (amountsIn plans a Sort)."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "          nonEmpty = keyed || needsRows items\n",
				replacement: "          nonEmpty = keyed\n",
				why: "A key-less max over no row answers a NULL, which no grizzle value is, instead of no row."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "                     (groupedBy over keys) having))",
				replacement: "                     (groupedBy over []) having))",
				why: "The keys are dropped from GROUP BY: PostgreSQL refuses the statement (42803), every grouped read fails."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "      groupedBy (OverParents n) ks = n :: ks\n",
				replacement: "      groupedBy (OverParents n) ks = ks\n",
				why: "A grouped child's groups no longer group by the parent-row number: PostgreSQL refuses its statement (42803), the number being no grouped term."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "      orderedBy (OverParents n) os = MkOrderItem n SortAsc :: os\n",
				replacement: "      orderedBy (OverParents n) os = os\n",
				why: "A grouped child's rows are ordered by value alone, the parents' groups interleaved, where the runtime reads each parent's rows in turn."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Catalogue.idr",
				original: "let joined = orderedRootBy (resultOrderBy ch order own) (mkDJoin",
				replacement: "let joined = orderedRootBy (wholeHeadingKey ch) (mkDJoin",
				why: "A grouped nested child is ordered by its whole heading in label order (count before value), not by its result key."
			},
			{
				file: "compiler/ir/src/Grizzle/Check/Program.idr",
				original:
					"    else mapOutcome (\\p => MkSetOut hd (MkSetRel (mkJoin hd atoms sel p SetHead) Refl)) (projFrom (attributes hd) (keyedItems items)))",
				replacement:
					"    else mapOutcome (\\p => MkSetOut hd (MkSetRel (mkJoin hd atoms sel p BagHead) Refl)) (projFrom (attributes hd) (keyedItems items)))",
				why: "The bound query's let is a bag: its proof `rowsOf rel = SetHead` no longer holds, so the compiler does not build; bound so, the count would count each row of a merged (group, amount)."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "      distinctOf DedupedRows = SelectDistinctAll\n",
				replacement: "      distinctOf DedupedRows = SelectAll\n",
				why: "The set a count reads keeps its duplicates: rows of one group and amount are counted apart (amountsCounted answers each group's rows, not its amounts)."
			},
			{
				file: "compiler/ir/src/Grizzle/Check/Program.idr",
				original:
					"resultKeyOf h (GroupBy _ _ g _) = ascending (map fst (filter snd (zip (headingColumns h) (groupKeyFlags g))))\n",
				replacement: "resultKeyOf h (GroupBy _ _ g _) = wholeHeadingKey h\n",
				why: "A grouped read leaves the database ordered by its whole heading in label order (amounts before grp), not by its result key, its grouping attributes."
			}
		]
	}
)
