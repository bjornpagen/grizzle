/**
 * What a stored table of typed columns costs its fill (sql/ast.ts CreateStoredTable StoredTableColumn), against the
 * CREATE TABLE AS it replaced, on PostgreSQL 19: the same definition's rows written once into a table created by
 * CREATE TABLE AS, its columns of the types PostgreSQL resolves, and once into a table of the declared types by INSERT,
 * which coerces each value by assignment. The fill and the upkeep write a stored table by that INSERT, so its cost per
 * row is the budget a write's upkeep is held to per stored row.
 *
 * - Cost: the backend's user-mode CPU per row of the typed fill, in units of the CREATE TABLE AS fill's (WITH NO DATA,
 *   then the same INSERT, as the migration filled such a table) over the same
 *   rows in the same backend, a ratio a loaded machine leaves as it is, for each case a definition's output meets its
 *   declared type in: already of it (a domain column projected, its CHECK run by no cast); a numeric the declaration
 *   holds to a typmod (numeric_in's rounding per value); a base value the declaration holds to a domain (its CHECK, an
 *   inline SQL predicate, per value); and a text whose declared collation is not the source's (catalog only, no work
 *   per value). Oracle: specification, each case's budget.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { userTicksOf } from "#test/pg/fields/nfc-cost.fixtures.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** How a definition's output meets its stored column's declared type. */
type FillCase = "already of it" | "a typmod" | "a domain's CHECK" | "a collation"

/**
 * Each case: the source rows' table, the definition over it, and the column's declared type.
 *
 * @limitKind measured
 * @owner lane DRIFT-FN, 2026-12-11
 * @unit the typed fill's user CPU per row over the CREATE TABLE AS fill's, the same rows in the same backend
 * @scope one fill of `rows` rows of one column per case
 * @constraint measured on PostgreSQL 19.0 aarch64, 200,000 rows a fill, eight runs of every case (sixteen of the
 *   first) on a loaded machine: the CREATE TABLE AS form 0.11 to 0.18 us a row; the typed form's ratio already of it
 *   0.955 to 1.045 (mean 0.996), a typmod 0.962 to 1.031 (1.008), a domain's CHECK 1.000 to 1.040 (1.027), a collation
 *   0.952 to 1.071 (1.010). So the noise between two measures in one backend is about 7 percent either way, and the
 *   structural extra work is nil but for the domain's inline CHECK, about 3 percent. Each budget is the noise's top,
 *   1.1, the CHECK's 1.12 (its mean extra over it): a fill paying a second CHECK or a second coercion per value,
 *   about a CHECK's worth again, passes it
 * @source this file's property
 * @verified 2026-12-11
 */
const cases: NonEmptyReadonlyArray<{
	readonly name: FillCase
	readonly source: string
	readonly definition: string
	readonly declared: string
	readonly budget: number
}> = [
	{
		name: "already of it",
		source: "v positive",
		definition: "SELECT v FROM src",
		declared: "positive",
		budget: 1.1
	},
	{
		name: "a typmod",
		source: "v numeric",
		definition: "SELECT v * 2 FROM src",
		declared: "numeric(18,4)",
		budget: 1.1
	},
	{
		name: "a domain's CHECK",
		source: "v int4",
		definition: "SELECT v + 1 FROM src",
		declared: "positive",
		budget: 1.12
	},
	{
		name: "a collation",
		source: 'v text COLLATE "C"',
		definition: "SELECT v FROM src",
		declared: "text COLLATE pg_catalog.pg_c_utf8",
		budget: 1.1
	}
]

/**
 * The rows each fill writes, and the fewest ticks of the backend's user CPU a measure counts: at 100 a second a tick's
 * truncation moves it by at most 2 percent.
 *
 * @limitKind derived
 * @owner lane DRIFT-FN, 2026-12-11
 * @unit rows; clock ticks of /proc/<pid>/stat utime
 * @scope each measure of the property
 * @constraint one tick in 50 is 2 percent, far under each case's margin; 200,000 rows take about half a second
 * @source the kernel's utime, read at 100 Hz (USER_HZ)
 * @verified 2026-12-11
 */
const rows = 200_000
const minTicks = 50

/** A typed fill costs each case at most its budget, in units of the CREATE TABLE AS fill's over the same rows. */
export const aTypedFillCostsEachCaseAtMostItsBudgetInUnitsOfTheCreateTableAsFill = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		box: "a fill of 200,000 rows of one column per case: a domain column projected, a numeric held to a typmod, an int4 held to a domain, a text held to another collation",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: Arr.map(cases, (c) => c.name),
		check: (_needs, c: Case<FillCase>) => (fill) =>
			Effect.gen(function* () {
				const substrate = yield* Substrate
				const owner = yield* substrate.session({ ...ownerSession(), label: "typed fill cost" })
				const backend = yield* owner.values("SELECT pg_catalog.pg_backend_pid()", [])
				const pid = Number(defined(defined(backend[0], "the backend's pid")[0], "its pid"))
				yield* owner.values(
					"CREATE DOMAIN pg_temp.positive AS int4 CHECK (VALUE IS NOT DISTINCT FROM NULL OR (VALUE > 0) IS TRUE)",
					[]
				)
				yield* owner.values(
					`CREATE TEMP TABLE src (${Str.replace("positive", "pg_temp.positive")(fill.source)})`,
					[]
				)
				const seed =
					fill.name === "a collation"
						? "SELECT 'row ' || g FROM pg_catalog.generate_series(1, $1::int4) AS g"
						: "SELECT g FROM pg_catalog.generate_series(1, $1::int4) AS g"
				yield* owner.values(`INSERT INTO src ${seed}`, [rows])
				const declared = Str.replace("positive", "pg_temp.positive")(fill.declared)
				let round = 0
				const measure = (statements: (n: number) => ReadonlyArray<string>) =>
					Effect.gen(function* () {
						let ticks = 0
						let written = 0
						while (ticks < minTicks) {
							round += 1
							const before = yield* userTicksOf(pid)
							for (const s of statements(round)) {
								yield* owner.values(s, [])
							}
							ticks += (yield* userTicksOf(pid)) - before
							written += rows
						}
						return ticks / written
					})
				const asTable = yield* measure((n) => [
					`CREATE TEMP TABLE ctas_${n} (v) AS ${fill.definition} WITH NO DATA`,
					`INSERT INTO ctas_${n} (v) ${fill.definition}`
				])
				const typed = yield* measure((n) => [
					`CREATE TEMP TABLE typed_${n} (v ${declared})`,
					`INSERT INTO typed_${n} (v) ${fill.definition}`
				])
				const ratio = typed / asTable
				assert.ok(
					ratio <= fill.budget,
					`${fill.name}: the typed fill costs ${ratio.toFixed(2)} of the CREATE TABLE AS fill per row, at most ${fill.budget}`
				)
				c.note(fill.name)
			}).pipe(
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(_needs.substrate, (taken) => taken.substrate)
				),
				Effect.scoped
			),
		oracle: {
			kind: "specification",
			name: "the typed fill's CPU per row per case, in units of the CREATE TABLE AS fill's (each case's budget)"
		},
		kept: [],
		kills: []
	}
)
