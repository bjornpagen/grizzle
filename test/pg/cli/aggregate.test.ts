/**
 * A grouped read on stock PostgreSQL 19 (test/fixtures/aggregate): the project generated, its first migration drafted
 * and applied to a fresh database with `grizzle migrate`, Tally loaded with each case's rows, and each read's statement, as
 * the generated module prepares it, run: `tallied` (each group's count, sums, means, least and greatest), `counted`
 * (the whole relation as one group: a count and a sum, zero over no row) and `greatest` (a max with no group key: one
 * row where some row holds, none where none does). Each answer equals the model's: the same aggregates computed over
 * the rows in JavaScript, at PostgreSQL's result types (a sum of int4 an int8, of int8 a numeric, a mean of int4 a
 * numeric, of float8 a float8, a min of a refinement its value).
 *
 * Oracle: a second implementation, the rows aggregated in JavaScript, each mean compared rounded to six places.
 *
 * Features: a group of one row, of several, the relation empty, a threshold above every amount.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Number as Num,
	Record as Rec,
	String as Str
} from "effect"
import { asSuperuser, copied, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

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

/** A read of the generated module: its prepared statement's text. */
interface Prepared {
	readonly prepared: { readonly statement: { readonly text: string } }
}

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

type Situation = "a group of one row" | "a group of several rows" | "no row" | "nothing above"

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
	}
}

const situations = [
	"a group of one row",
	"a group of several rows",
	"no row",
	"nothing above"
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
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const q = (sql: string) => rows(member, database, sql)
			if (Arr.isReadonlyArrayNonEmpty(d.rows)) {
				yield* q(
					`INSERT INTO "${root}"."Tally" (id, grp, amount, big, ratio, score, at) VALUES ${Arr.join(Arr.map(d.rows, insertOf), ", ")}`
				)
			}
			const module: Readonly<Record<string, Prepared>> = yield* Effect.promise(
				() => import(`${dir}/tally.schema.g.js`)
			)
			// a statement's text with its one parameter, an int4, written in: rows runs one statement, unprepared
			const statement = (name: string, above: number): string =>
				Str.replaceAll(
					"$1",
					`(${above})`
				)(
					Option.getOrElse(Rec.get(module, name), () => assert.fail(`the read ${name}`)).prepared
						.statement.text
				)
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
		box: "a grouped read of every aggregate, a key-less count and sum, a key-less max, over a group of one row, groups of several, no row and a threshold above every amount",
		kept: [],
		kills: [
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original: "          nonEmpty = keyed || needsRows items\n",
				replacement: "          nonEmpty = keyed\n",
				why: "A key-less max over no row answers a NULL, which no grizzle value is, instead of no row."
			},
			{
				file: "compiler/plan/src/Grizzle/Plan/Project.idr",
				original:
					"(BodySingle (MkSelectCore SelectAll (map (\\(e, l) => SelectExpr e (Labelled l)) (t ::: ts)) from wh keys having))",
				replacement:
					"(BodySingle (MkSelectCore SelectAll (map (\\(e, l) => SelectExpr e (Labelled l)) (t ::: ts)) from wh [] having))",
				why: "The keys are dropped from GROUP BY: PostgreSQL refuses the statement (42803), every grouped read fails."
			}
		]
	}
)
