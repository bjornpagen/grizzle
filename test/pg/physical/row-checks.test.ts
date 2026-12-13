/**
 * A table's CHECKs run no SQL function's executor per row (sql/constants.ts, physical/ddl/row-functions.ts): a CHECK is
 * an expression of builtins over the row's columns and the installation's constants, stated inline or, where it reads a
 * constant, in a row function whose plan holds each constant folded once; a closed relation's row of a prefix (C.row)
 * is read off the relation's completions by one binary search and one substring, never by a function that scans its
 * cells. So every LANGUAGE sql function, a constant or a library function, is called by a statement's plans alone, and a
 * row calls none.
 *
 * - **Property:** T, whose CHECKs hold its (kind, flag) in a closed relation, its flags within a product key's row of
 *   its kind, its positions over a dependent key's row of its kind, and its word to a pattern (row-checks.fixtures.ts),
 *   is installed by the migrator; under track_functions = 'all', which the bootstrap superuser lets the owner set for the
 *   case alone (GRANT SET ON PARAMETER), after a statement that warms the backend's caches, a
 *   one-row INSERT and an INSERT of two to 64 rows each make exactly the same calls of every LANGUAGE sql function of the
 *   installation's schema (pg_stat_xact_user_functions): the calls a statement's plan makes, none a row makes, so a write
 *   of n rows makes n times nothing of them. Its row functions, PL/pgSQL, are called once a row each.
 * - **Oracle:** PostgreSQL's own count of each function's calls, over drawn rows every CHECK admits.
 * - **Property:** over T's two closed relations read by row, a product key's and a dependent key's whose last field is a
 *   slot, each kind's row and a NULL kind's, read off the installed completions as C.row lowers, are the model's: the
 *   codes the relation completes the kind with, none for a kind it holds no row of, and NULL at NULL.
 * - **Budget:** zero calls of an SQL function per row; the counts are deterministic, never a clock.
 * - **Features:** a statement of many rows, and a row function called a row.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	askedCodes,
	callsSql,
	insertRows,
	modelRowsOf,
	rowCaseGen,
	rowChecksSchema,
	rowReadSql,
	rowRelationGen,
	rowRelations
} from "#test/pg/physical/row-checks.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { ownerSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A row read's value as its text: a set's bit string, or null at NULL. */
const rowText = (value: unknown): string | null =>
	value === null
		? null
		: typeof value === "string"
			? value
			: assert.fail(`a row read is a bit string's text, not ${typeof value}`)

type RowFeature = "a statement of many rows" | "a row function called a row"

/** A write of many rows calls no SQL function of the installation's schema more than a write of one row does. */
export const aWriteCallsNoSqlFunctionPerRow = property.explore(rowCaseGen, {
	needs: { substrate2: Substrate.fresh(baseSubstrate) },
	budget: { floor: 2, steered: 8 },
	situations: ["a statement of many rows", "a row function called a row"] satisfies ReadonlyArray<
		Reached<RowFeature>
	>,
	check:
		({ substrate2 }, k: Case<RowFeature>) =>
		(c) =>
			Effect.provideServiceEffect(
				Effect.gen(function* () {
					const substrate = yield* Substrate
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const role = quoteIdent(substrate.owner.role)
							yield* Effect.acquireRelease(
								substrate.superuser(`GRANT SET ON PARAMETER track_functions TO ${role}`),
								() => substrate.superuser(`REVOKE SET ON PARAMETER track_functions FROM ${role}`)
							)
							const owner = yield* substrate.session({
								...ownerSession(),
								label: "row checks owner"
							})
							const { installed } = yield* installGenerated(rowChecksSchema, {
								label: "row_checks",
								ambient: ordinarySession
							})
							const calls = Effect.map(
								owner.values(callsSql, [installed.installation.names.schema]),
								(rows) =>
									Arr.map(rows, (row) => ({
										name: String(row[0]),
										language: String(row[1]),
										calls: BigInt(String(row[2]))
									}))
							)
							yield* owner.query("BEGIN", [])
							yield* owner.query("SET LOCAL track_functions = 'all'", [])
							yield* owner.query(insertRows(installed, 0, [c.one]), [])
							const warm = yield* calls
							yield* owner.query(insertRows(installed, 1, [c.one]), [])
							const one = yield* calls
							yield* owner.query(insertRows(installed, 2, c.many), [])
							const many = yield* calls
							yield* owner.query("ROLLBACK", [])
							const of = (language: string, counted: typeof warm) =>
								new Map(
									Arr.flatMap(counted, (f) =>
										f.language === language ? [[f.name, f.calls] as const] : []
									)
								)
							const delta = (
								language: string,
								after: typeof warm,
								before: typeof warm
							): ReadonlyArray<readonly [string, bigint]> => {
								const a = of(language, after)
								const b = of(language, before)
								return Arr.map(
									Arr.sort(Arr.dedupe([...a.keys(), ...b.keys()]), Order.String),
									(n) => [n, (a.get(n) ?? 0n) - (b.get(n) ?? 0n)] as const
								)
							}
							assert.deepEqual(
								delta("sql", many, one),
								delta("sql", one, warm),
								`an INSERT of ${c.many.length} rows calls each SQL function as often as an INSERT of one row`
							)
							k.note("a statement of many rows")
							const rowCalls = delta("plpgsql", many, one)
							if (Arr.some(rowCalls, ([, n]) => n === BigInt(c.many.length))) {
								k.note("a row function called a row")
							}
						})
					)
				}),
				Substrate,
				Effect.map(substrate2, (taken) => taken.substrate)
			),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL's count of each function's calls in the transaction (pg_stat_xact_user_functions, track_functions = 'all')"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/print.ts",
			original: "const constantClauses = sqlConstantClauses(false)",
			replacement:
				'const constantClauses = "LANGUAGE sql VOLATILE PARALLEL SAFE SET search_path = pg_catalog, pg_temp"',
			why: "A constant PostgreSQL may neither fold nor inline, volatile under a SET clause, runs its executor on every row a CHECK reads it in: a write of n rows calls each n times."
		}
	]
})

/** A closed relation's row of each prefix, read off its installed completions, is the codes it completes the prefix
 * with, and NULL at a NULL code. */
export const aClosedRelationsRowOfEachPrefixIsTheCodesItCompletesThePrefixWith = property.exhaust(
	finite(rowRelationGen),
	{
		needs: { substrate2: Substrate.fresh(baseSubstrate) },
		situations: [...rowRelations] satisfies ReadonlyArray<Reached<(typeof rowRelations)[number]>>,
		check:
			({ substrate2 }, k: Case<(typeof rowRelations)[number]>) =>
			(relation) =>
				Effect.gen(function* () {
					const substrate = yield* Substrate
					const owner = yield* substrate.session({
						...ownerSession(),
						label: "row reads owner"
					})
					const { installed } = yield* installGenerated(rowChecksSchema, {
						label: "row_reads",
						ambient: ordinarySession
					})
					const read = yield* Effect.forEach(askedCodes, (code) =>
						Effect.map(owner.values(rowReadSql(installed, relation), [code]), (rows) =>
							rowText(rows[0]?.[0])
						)
					)
					assert.deepEqual(
						read,
						[...modelRowsOf(relation)],
						`${relation}'s row of each kind and of NULL`
					)
					k.note(relation)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate2, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the codes each closed relation's rows complete each kind with, stated in the fixtures"
		},
		box: "each of T's closed relations read by row, a product key's and a dependent key's of a slot, each read at every kind's code and at NULL",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: "\t\t\treturn { start: index - BigInt(code), code }",
				replacement: "\t\t\treturn { start: index, code }",
				why: "A run's first cell taken as its cell, not its prefix's completion by code 0: each code of a row is filed under a run of its own, and a prefix's row reads only the completion at code 0, Allowed's k1 reading none of b and e."
			}
		]
	}
)
