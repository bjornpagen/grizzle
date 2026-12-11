/**
 * A column of an UPDATE's or a DELETE's RETURNING that holds the value its target's read found is bound to that read's
 * field (program/isolation/extract.ts returnedColumns, foundColumn), however many query CTEs carry it to its reader
 * (carriedThrough, `written`): an owner put's copy write (write/family/copies.ts) updates its members at the keys its
 * UPDATE of the owner returns, through the CTE of the owners whose copied value it changed, so it is bound at the owner
 * key the put binds. Before, only a DELETE's columns read directly were bound, and a put of fin/copy-cost's Owner and
 * copy-race's setter faulted `key` at the member's unit, the owner unbound (lanes FIXTURES-RC, SCHEMA-MISC).
 *
 * The box: WITH written AS (UPDATE app.w AS t SET c_a = $2[, c_id = $3] WHERE t.c_id = $1 | DELETE FROM app.w AS t WHERE
 * t.c_id = $1, RETURNING t.<c> | new.<c> | old.<c> AS k), [changed AS (SELECT k FROM written)], copied AS (UPDATE app.r
 * AS m SET c_b = c.k FROM written | changed AS c WHERE m.c_id = c.k) SELECT 1, its column c_id, W's key, or c_b, a
 * stored column generated from c_a: 3 x 2 x 3 x 2 = 36 cases.
 *
 * Oracle: a model: R's read binds id to what W's read found at the returned column, the parameter p1 at c_id and W's
 * read of b at c_b, where the column holds what W's read found: an old one, a DELETE's own row's, and an UPDATE's own
 * or new one where the UPDATE leaves it, neither assigned nor generated from a column it assigns; else to c's own
 * column k, which binds no key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import { type ExtractNames, memberFacts } from "#compiler/program/isolation/extract.ts"
import type { CteBody, Expr, SqlStatement } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	cte,
	cteRefAs,
	eq,
	lit,
	objectName,
	param,
	proved,
	select,
	tableCol,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Write = "an update" | "an update assigning its key" | "a delete"
type Column = "c_id" | "c_b"
type Side = "own" | "new" | "old"
type Path = "directly" | "through a query CTE"

interface Shape {
	readonly write: Write
	readonly column: Column
	readonly side: Side
	readonly path: Path
}

/** W's column c_b is stored, generated from its c_a. */
const GENERATED: ExtractNames = {
	...NAMES,
	generatedOf: (relation) =>
		relation === "W"
			? [
					{
						relation: "W",
						field: "b",
						column: "c_b",
						expr: tableCol("c_a"),
						fields: new Map([
							["c_id", "id"],
							["c_a", "a"],
							["c_b", "b"]
						])
					}
				]
			: []
}

const returnedOf = (s: Shape): Expr =>
	s.side === "own" ? col("t", s.column) : { kind: "returning", side: s.side, column: s.column }

const writtenOf = (s: Shape): CteBody => {
	const where = eq(col("t", "c_id"), param(1, types.integer))
	const returning = [targetAs(returnedOf(s), "k")]
	return s.write === "a delete"
		? {
				kind: "delete",
				with: { kind: "none" },
				table: objectName("app", "w"),
				alias: "t",
				using: [],
				where: [where],
				returning
			}
		: {
				kind: "update",
				with: { kind: "none" },
				table: objectName("app", "w"),
				alias: "t",
				set: assignments(ungenerated, "t", [
					{ column: "c_a", value: param(2, types.integer) },
					...(s.write === "an update assigning its key"
						? [{ column: "c_id", value: param(3, types.integer) }]
						: [])
				]),
				from: [],
				where: [where],
				returning,
				region: { kind: "rows", of: "the owner's write" }
			}
}

const statementOf = (s: Shape): SqlStatement => {
	const read = s.path === "directly" ? "written" : "changed"
	return {
		...select(proved("oneRow", core([targetAs(lit.int(1, types.integer), "one")], [], []))),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [
				cte("written", writtenOf(s)),
				...(s.path === "directly"
					? []
					: [
							cte(
								"changed",
								select(
									proved(
										"keyed",
										core([targetAs(col("w", "k"), "k")], [cteRefAs("written", "w")], [])
									)
								)
							)
						]),
				cte("copied", {
					kind: "update",
					with: { kind: "none" },
					table: objectName("app", "r"),
					alias: "m",
					set: assignments(ungenerated, "m", [{ column: "c_b", value: col("c", "k") }]),
					from: [cteRefAs(read, "c")],
					where: [eq(col("m", "c_id"), col("c", "k"))],
					returning: [],
					region: { kind: "rows", of: "the copy write" }
				})
			]
		}
	}
}

/** Whether the returned column holds the value W's read found there. */
const found = (s: Shape): boolean =>
	s.side === "old" ||
	(s.write === "a delete" ? s.side === "own" : s.column === "c_id" && s.write === "an update")

export const aWritesReturnedColumnOfAFoundValueBindsItsReaderToTheReadThatFoundIt =
	property.exhaust(
		finite((g) => ({
			write: g.draw(element(["an update", "an update assigning its key", "a delete"] as const)),
			column: g.draw(element(["c_id", "c_b"] as const)),
			side: g.draw(element(["own", "new", "old"] as const)),
			path: g.draw(element(["directly", "through a query CTE"] as const))
		})),
		{
			box: "UPDATE app.w (SET c_a [, c_id]) | DELETE at c_id = $1 RETURNING t. | new. | old. c_id | c_b, read directly | through a query CTE by an UPDATE of app.r at c_id",
			needs: {},
			situations: [],
			check: () => (s: Shape) =>
				Effect.sync(() => {
					const facts = memberFacts("member", [statementOf(s)], GENERATED, (_s, n) => ({
						kind: "param",
						name: `p${n}`
					}))
					const { reads } = Arr.headNonEmpty(facts.statements)
					const expected: ReadBinding = !found(s)
						? { kind: "own", alias: "c", column: "k", rows: "many" }
						: s.column === "c_id"
							? { kind: "param", name: "p1" }
							: {
									kind: "stored",
									at: {
										uses: [],
										read: Option.getOrThrow(Arr.findFirstIndex(reads, (r) => r.relation === "W")),
										field: "b"
									}
								}
					const id = Option.flatMap(
						Arr.findFirst(reads, (r) => r.relation === "R"),
						(r) => Arr.findFirst(r.bound, (b) => b.field === "id")
					)
					assert.deepEqual(
						id.pipe(
							Option.map((b) => b.by),
							Option.getOrUndefined
						),
						expected,
						`${s.write} returning ${s.side} ${s.column}, read ${s.path}: R's read binds id`
					)
				}),
			oracle: {
				kind: "second-implementation",
				name: "a model: R's id is bound to what W's read found at the returned column where it holds that, else to its own column"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: "\t\treturn returnedColumns(ref, statement)\n",
					replacement: "\t\treturn new Map()\n",
					why: "A write CTE's RETURNING carries nothing, an UPDATE's or a DELETE's: R's id is bound to c's own column, which binds no key; the property fails at every found column."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\tcase "delete":\n\t\tcase "update": {\n\t\t\tconst stored = storedAt(',
					replacement:
						'\t\tcase "update":\n\t\t\treturn new Map()\n\t\tcase "delete": {\n\t\t\tconst stored = storedAt(',
					why: "An UPDATE's RETURNING carries nothing, as before: the copy write of a put of fin/copy-cost's Owner faults `key` at Family, owner unbound; the property fails at every UPDATE's found column."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\t\treturn writtenTargets.has(by.of.at) ? by : { ...by, via: [source, ...by.via] }\n",
					replacement: "\t\t\treturn { ...by, via: [source, ...by.via] }\n",
					why: "A write's returned column carried up through a query CTE names a read of the CTE's instance, which holds none: the copy write, which reads its owners through the CTE of the changed ones, binds nothing; the property fails at every found column read through a query CTE."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\t\t...regeneratedBy(names.relationOf(s.table), assigned, names).map((g) => g.column)\n",
					replacement: "",
					why: "A stored generated column over an assigned one counts as left as found, though PostgreSQL computes it again from the written row: R's id is bound to W's old b; the property fails at an UPDATE's own or new c_b."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						"\tconst assigned = new Set(s.set.flatMap((a) => (keeps(a, s.alias) ? [] : [a.column])))\n",
					replacement: "\tconst assigned = new Set<string>()\n",
					why: "An assigned column counts as left as found: an UPDATE assigning its key returns the new key bound to the old one, p1; the property fails there."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original:
						'\tif (e.kind === "returning" && e.side === "old") {\n\t\treturn e.column\n\t}\n',
					replacement: "",
					why: "An old column binds nothing: the property fails at every old column of a DELETE and at an UPDATE's old changed one."
				},
				{
					file: "packages/engine/src/program/isolation/extract.ts",
					original: '\t\t\t: e.kind === "returning" && body.kind === "update"\n',
					replacement: '\t\t\t: e.kind === "returning"\n',
					why: "A DELETE's new column, NULL, counts as found: R's id is bound to p1; the property fails at a DELETE's new c_id."
				}
			]
		}
	)
