/**
 * A warm load stays inside QTI's bar (QTI-service's landing condition, 13 Dec): an apply's server time at most 1.84 ms a
 * CROSSING document, its laws' at most 1.34, held per row a document states, CROSSING's documents stating 55.7 rows
 * each (budget.fixtures.ts barMsPerRow); and a second apply on one load session plans nothing, every statement's plan
 * the session's from the apply before it. The load's member is compiled with plan advice `absent`, the mode QTI's
 * PS-1280 runs and the bar is judged in.
 *
 * The case: Shelf on a fresh clone, two hundred books shelved, a warming apply of a hundred books' first and second
 * editions, then the counted apply of another hundred's, two strata each, every document stored. Its statements are
 * counted from the statistics reset between the two applies.
 *
 * Oracle: pg_stat_statements read as the bootstrap superuser, track all and track_planning on: each statement's plans,
 * and its execution's and planning's server time, by the kind of work its text does (budget.fixtures.ts workOf), over the
 * rows the counted documents state; the bar QTI-service set.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	barMsPerRow,
	budgetGen,
	budgetSituations,
	counted,
	type Counted,
	loadCounted,
	rowsOf,
	workOf
} from "#test/pg/load/budget.fixtures.ts"
import { shelfTemplate } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The statements of `statements` doing a kind of work in `kinds`, their server milliseconds. */
const msOf = (statements: ReadonlyArray<Counted>, kinds: ReadonlyArray<string>): number =>
	Arr.reduce(
		Arr.filter(statements, (s) => Arr.contains(kinds, workOf(s.text))),
		0,
		(sum, s) => sum + s.ms
	)

/** The most expensive statements, each its milliseconds, calls, plans, kind and the head of its text. */
const heaviest = (statements: ReadonlyArray<Counted>): string =>
	Arr.join(
		Arr.map(
			Arr.take(
				[...statements].sort((a, b) => b.ms - a.ms),
				5
			),
			(s) =>
				`${s.ms.toFixed(1)} ms, ${s.calls} calls, ${s.plans} plans, ${workOf(s.text)}: ${Str.slice(0, 160)(s.text)}`
		),
		"\n"
	)

/** A warm apply plans nothing, and its server time and its laws' a row are inside QTI's bar. */
export const aWarmLoadPlansNothingAndStaysInsideQtisBar = property.exhaust(finite(budgetGen), {
	needs: { shelf: Substrate.fresh(shelfTemplate) },
	situations: budgetSituations,
	check:
		({ shelf }, c) =>
		() =>
			Effect.flatMap(shelf, (taken) =>
				Effect.provideService(
					Effect.gen(function* () {
						c.note("a warm apply")
						const { statements, replay } = yield* loadCounted(taken.value)
						const replayed = Arr.filter(statements, (s) => Arr.contains(replay, s.text))
						assert.deepEqual(
							Arr.map(replayed, (s) => s.text),
							[],
							"an apply that stores every document sends no statement of a refused document's replay"
						)
						const rows = Arr.reduce(counted, 0, (sum, d) => sum + rowsOf(d))
						const plans = Arr.reduce(statements, 0, (sum, s) => sum + s.plans)
						assert.equal(
							plans,
							0,
							`the second apply on one load session planned ${plans} statements:\n${heaviest(statements)}`
						)
						const apply = msOf(statements, ["stage", "insert", "law", "catalog", "frame"]) / rows
						assert.ok(
							apply <= barMsPerRow.apply,
							`the apply took ${apply.toFixed(4)} server ms a row, past the bar's ${barMsPerRow.apply.toFixed(4)}:\n${heaviest(statements)}`
						)
						const laws = msOf(statements, ["law"]) / rows
						assert.ok(
							laws <= barMsPerRow.laws,
							`its laws took ${laws.toFixed(4)} server ms a row, past the bar's ${barMsPerRow.laws.toFixed(4)}:\n${heaviest(statements)}`
						)
					}),
					Substrate,
					taken.substrate
				).pipe(Effect.scoped, bounded)
			),
	oracle: {
		kind: "postgresql",
		name: "pg_stat_statements' plans and server time of the counted apply's statements, by their kind of work, over its documents' rows, against QTI-service's bar"
	},
	box: "a warm apply of a hundred Shelf books' first and second editions after another hundred's, plan advice absent",
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/load/run.ts",
			original:
				'\t\t\tcase "input":\n\t\t\t\treturn { end: { kind: "applied" }, nanos, phases: { apply: nanos, replay: 0n } } satisfies Measured',
			replacement:
				'\t\t\tcase "input":\n\t\t\t\tyield* Effect.ignore(calledRefusal(replay, held, loading, first, applied, { began, ended }))\n\t\t\t\treturn { end: { kind: "applied" }, nanos, phases: { apply: nanos, replay: 0n } } satisfies Measured',
			why: "An apply that replays its first document's own call though it refused none: the stored path sends the call's ROLLBACK, a transaction a stored apply never needs."
		},
		{
			file: "packages/engine/src/sql/print.ts",
			original:
				"\t\t\t\t\t\t`CREATE TEMP TABLE ${addedTable(t.added)} (${printAddedColumns(t.added)}) ${heapAccess} ON COMMIT DELETE ROWS;`\n",
			replacement:
				"\t\t\t\t\t\t`CREATE TEMP TABLE ${addedTable(t.added)} (${printAddedColumns(t.added)}) ${heapAccess} ON COMMIT DELETE ROWS; CREATE UNIQUE INDEX ON ${addedTable(t.added)} (${quoteIdent(t.added.document)});`\n",
			why: "Each added table of a load (a twin, a refusals' table) indexed: PostgreSQL rebuilds an ON COMMIT DELETE ROWS table's index at each COMMIT, which invalidates every plan over it, so the counted apply plans its statements again, 68 of them."
		}
	]
})
