/**
 * A stored relation's deleter (physical/ddl/tid-delete.ts) deletes exactly the rows it is handed that the relation
 * holds, each where a cursor over its keyed read stands, and PostgreSQL plans that DELETE as a Tid Scan alone at every
 * size of the relation, empty, within one page, and past the pages a sequential read would cost less than a tid fetch:
 * the one deletion of a stored relation's rows a served upkeep and a load's refill make.
 *
 * The box: S (k1 int4, k2 text, v int4, key (k1, k2)) at 0 rows, 20 rows (one page) or 20,000 rows, analysed or not; the
 * rows handed it some S holds and some it does not, keys sharing k1 among them.
 *
 * Oracle: the specification, S's rows less the handed rows it held; and PostgreSQL 19's plan of `DELETE … WHERE CURRENT
 * OF` the deleter's cursor (allpaths.c set_plain_rel_pathlist, the Tid Scan forced).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { tidDeleterFunction } from "#compiler/physical/ddl/tid-delete.ts"
import { objectName } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

type Size = "empty" | "one page" | "sized"
type Feature = `S ${Size}` | "a row handed that S does not hold" | "rows sharing k1" | "S analysed"

const sizes = { empty: 0, "one page": 20, sized: 20000 } as const satisfies Readonly<
	Record<Size, number>
>

interface TidCase {
	readonly size: Size
	readonly analysed: boolean
	readonly handed: ReadonlyArray<readonly [number, string]>
}

const caseGen: Gen<TidCase> = (s) => {
	const size = (["empty", "one page", "sized"] as const)[s.draw(int(0, 2))] ?? "empty"
	const n = sizes[size]
	return {
		size,
		analysed: s.draw(int(0, 1)) === 1,
		handed: Array.from({ length: s.draw(int(0, 6)) }, () => {
			const k1 = s.draw(int(0, Math.max(n / 2, 4)))
			return [k1, s.draw(int(0, 1)) === 0 ? "a" : "b"] as const
		})
	}
}

const cell = (row: Readonly<Record<string, unknown>>, column: string): string => {
	const value = row[column]
	assert.ok(typeof value === "number" || typeof value === "string", `the read's ${column}`)
	return `${value}`
}

/** A deleter deletes exactly the rows it is handed that S holds, by a Tid Scan alone, at every size of S. */
export const aStoredRelationsDeleterDeletesExactlyTheRowsItIsHandedByATidScanAtEverySize =
	property.explore(caseGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"S empty",
			"S one page",
			"S sized",
			"a row handed that S does not hold",
			"rows sharing k1",
			"S analysed"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ tx }, c: Case<Feature>) =>
			(k) =>
				Effect.flatMap(tx, (held) =>
					Effect.gen(function* () {
						const q = (sql: string) => held.session.query(sql, [])
						const schema = yield* held.schema("tid_delete")
						const at = (name: string) => `${quoteIdent(schema)}.${quoteIdent(name)}`
						const n = sizes[k.size]
						c.note(`S ${k.size}`)
						yield* q(`CREATE SCHEMA ${quoteIdent(schema)}`)
						yield* q(
							`CREATE TABLE ${at("s")} (k1 int4, k2 text, v int4 NOT NULL, PRIMARY KEY (k1, k2))`
						)
						if (n > 0) {
							yield* q(
								`INSERT INTO ${at("s")} SELECT g / 2, CASE WHEN g % 2 = 0 THEN 'a' ELSE 'b' END, g FROM generate_series(0, ${n - 1}) AS g`
							)
						}
						if (k.analysed) {
							c.note("S analysed")
							yield* q(`ANALYZE ${at("s")}`)
						}
						const fn = objectName(schema, "deleter")
						yield* q(
							printStatement(
								tidDeleterFunction(
									fn,
									objectName(schema, "s"),
									{
										kind: "named",
										schema: installedTypes(schema),
										name: "s",
										typmod: [],
										array: false
									},
									["k1", "k2"]
								)
							)
						)
						const handed = Arr.dedupeWith(k.handed, (x, y) => x[0] === y[0] && x[1] === y[1])
						const heldKeys = new Set(
							Arr.map(
								(yield* q(`SELECT k1, k2 FROM ${at("s")}`)).rows,
								(r) => `${cell(r, "k1")}:${cell(r, "k2")}`
							)
						)
						if (Arr.some(handed, ([k1, k2]) => !heldKeys.has(`${k1}:${k2}`))) {
							c.note("a row handed that S does not hold")
						}
						if (
							Arr.some(handed, ([k1], i) => Arr.some(handed, ([j1], l) => l !== i && j1 === k1))
						) {
							c.note("rows sharing k1")
						}
						const rows = Arr.join(
							Arr.map(handed, ([k1, k2]) => `ROW(${k1}, '${k2}', 0)::${at("s")}`),
							", "
						)
						yield* q(`SELECT ${quoteIdent(schema)}.deleter(ARRAY[${rows}]::${at("s")}[])`)
						const left = Arr.map(
							(yield* q(`SELECT k1, k2 FROM ${at("s")}`)).rows,
							(r) => `${cell(r, "k1")}:${cell(r, "k2")}`
						)
						const gone = new Set(Arr.map(handed, ([k1, k2]) => `${k1}:${k2}`))
						assertThat(
							left,
							setOf(Arr.filter([...heldKeys], (key) => !gone.has(key))),
							"S holds its rows less the handed rows it held"
						)
						yield* q(
							`DECLARE load_c CURSOR FOR SELECT p.k1 FROM ${at("s")} AS g CROSS JOIN LATERAL (SELECT s.k1 FROM ${at("s")} AS s WHERE s.k1 = g.k1 AND s.k2 = g.k2 OFFSET 0) AS p FOR UPDATE OF p`
						)
						const plan = Arr.map(
							(yield* q(`EXPLAIN (COSTS OFF) DELETE FROM ${at("s")} WHERE CURRENT OF load_c`)).rows,
							(r) => cell(r, "QUERY PLAN")
						)
						assert.ok(
							Arr.some(plan, (l) => Str.includes("Tid Scan")(l)) &&
								!Arr.some(plan, (l) => Str.includes("Seq Scan")(l) || Str.includes("Index")(l)),
							`the deleter's DELETE is a Tid Scan alone:\n${Arr.join(plan, "\n")}`
						)
						yield* q("CLOSE load_c")
					})
				),
		oracle: {
			kind: "specification",
			name: "S's rows less the handed rows it held; PostgreSQL 19's plan of DELETE WHERE CURRENT OF, a Tid Scan alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/tid-delete.ts",
				original: "\t\t\t\t[and(mapNonEmpty(key, (k) => eq(col(stored, k), col(given, k))))]\n",
				replacement: "\t\t\t\t[eq(col(stored, key[0]), col(given, key[0]))]\n",
				why: "A row deleted at its key's first column alone: every row sharing its k1 goes with it."
			}
		]
	})
