/** What composite-locks.test.ts reads: each statement that makes a column of a composite type, its installation and its
 * count. */

import { Array as Arr } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import { actionOf, type Draft } from "#compiler/deploy/diff/plan.ts"
import { runnerRows } from "#compiler/deploy/ledger/ledger.ts"
import { fileLockSets, lockTargetText, migrationCatalog } from "#compiler/deploy/locks/demand.ts"
import type { DraftFile } from "#compiler/deploy/phases/files.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import type { WholeStatement } from "#compiler/deploy/snapshot/recorded.ts"
import type { ObjectName, Select, SqlStatement } from "#compiler/sql/ast.ts"
import {
	col,
	lit,
	provedCore,
	select,
	table,
	tableCol,
	target,
	types
} from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { testKey } from "#test/support/kernel/naming.ts"

/**
 * Each statement of a migration that makes a column of a composite type, or of a type that reaches one: a table's
 * create, a composite type's create, of an array of one and of a table's row type, and the attribute an ALTER TYPE
 * appends to one, a column added to a table with TOAST relations and to one without, which the alteration makes, a
 * table's rewrite, which makes its every column again in a transient table, a view's and a stored table's create over a
 * table, and a view's over a literal of a composite type alone.
 */
export const compositeSituations = [
	"table",
	"nested",
	"grow",
	"add",
	"toast",
	"rewrite",
	"view",
	"stored",
	"cast"
] as const
export type CompositeSituation = (typeof compositeSituations)[number]

/**
 * The case's objects in `schema`: a composite type R1, a domain D over it, a composite type R2 that an ALTER TYPE grew
 * by an attribute of R1, a domain E over text, a table T of a column of R2 and one of E, which has TOAST relations, and
 * a table P of an integer column alone, which has none; and the objects the statements make: a table H, a composite
 * type R3, a view V, a stored table S and a view W.
 */
const namesIn = (schema: string) => ({
	r1: { schema, name: "r1" } satisfies ObjectName,
	d: { schema, name: "d" } satisfies ObjectName,
	r2: { schema, name: "r2" } satisfies ObjectName,
	e: { schema, name: "e" } satisfies ObjectName,
	t: { schema, name: "t" } satisfies ObjectName,
	p: { schema, name: "p" } satisfies ObjectName,
	h: { schema, name: "h" } satisfies ObjectName,
	r3: { schema, name: "r3" } satisfies ObjectName,
	v: { schema, name: "v" } satisfies ObjectName,
	s: { schema, name: "s" } satisfies ObjectName,
	w: { schema, name: "w" } satisfies ObjectName
})

/** The type of the installation's `name` in `schema`, its array where `array` holds. */
const typeIn = (schema: string, name: string, array: boolean): TypeRef => ({
	kind: "named",
	schema: installedTypes(schema),
	name,
	typmod: [],
	array
})

/** What V and S read: every column of T. */
const tableQuery = (schema: string): Select =>
	select(
		provedCore(
			"keyed",
			[target(col("t", "n")), target(col("t", "v")), target(col("t", "e"))],
			[table(schema, "t", "t")],
			[]
		)
	)

/**
 * The installation the case's statement runs over, in its order: R1, D, R2 with an attribute of R1's type, E, T and P. What
 * the case installs and commits before its statement, and what the lock model's catalog learns of it.
 */
export const installedOf = (schema: string): ReadonlyArray<WholeStatement> => {
	const n = namesIn(schema)
	return [
		{
			kind: "createRowType",
			name: n.r1,
			attributes: [{ name: "a", type: types.integer, collation: "default" }]
		},
		{
			kind: "createDomain",
			name: n.d,
			base: typeIn(schema, "r1", false),
			collation: "default",
			constraints: []
		},
		{
			kind: "createRowType",
			name: n.r2,
			attributes: [
				{ name: "b", type: types.integer, collation: "default" },
				{ name: "c", type: typeIn(schema, "r1", false), collation: "default" }
			]
		},
		{
			kind: "createDomain",
			name: n.e,
			base: types.text,
			collation: "default",
			constraints: []
		},
		{
			kind: "createTable",
			persistence: "logged",
			table: n.t,
			columns: [
				{
					name: "n",
					type: types.integer,
					collation: "default",
					compression: "default",
					generated: { kind: "plain" }
				},
				{
					name: "v",
					type: typeIn(schema, "r2", false),
					collation: "default",
					compression: "default",
					generated: { kind: "plain" }
				},
				{
					name: "e",
					type: typeIn(schema, "e", false),
					collation: "default",
					compression: "default",
					generated: { kind: "plain" }
				}
			],
			primaryKey: {
				kind: "primaryKey",
				name: "t_pk",
				columns: [{ column: "n", withoutOverlaps: false }]
			},
			secondary: []
		},
		{
			kind: "createTable",
			persistence: "logged",
			table: n.p,
			columns: [
				{
					name: "k",
					type: types.integer,
					collation: "default",
					compression: "default",
					generated: { kind: "plain" }
				}
			],
			primaryKey: {
				kind: "primaryKey",
				name: "p_pk",
				columns: [{ column: "k", withoutOverlaps: false }]
			},
			secondary: []
		}
	]
}

/** The statement the case probes the transaction of. */
export const statementOf = (situation: CompositeSituation, schema: string): SqlStatement => {
	const n = namesIn(schema)
	switch (situation) {
		case "table":
			return {
				kind: "createTable",
				persistence: "logged",
				table: n.h,
				columns: [
					{
						name: "k",
						type: types.integer,
						collation: "default",
						compression: "default",
						generated: { kind: "plain" }
					},
					{
						name: "a",
						type: typeIn(schema, "d", true),
						collation: "default",
						compression: "default",
						generated: { kind: "plain" }
					}
				],
				primaryKey: {
					kind: "primaryKey",
					name: "h_pk",
					columns: [{ column: "k", withoutOverlaps: false }]
				},
				secondary: []
			}
		case "nested":
			return {
				kind: "createRowType",
				name: n.r3,
				attributes: [
					{ name: "x", type: typeIn(schema, "r2", true), collation: "default" },
					{ name: "y", type: typeIn(schema, "t", false), collation: "default" }
				]
			}
		case "grow":
			return {
				kind: "alterRowType",
				name: n.r2,
				add: { name: "d", type: typeIn(schema, "d", false), collation: "default" }
			}
		case "add":
		case "toast":
			return {
				kind: "alterTable",
				table: situation === "add" ? n.t : n.p,
				actions: [
					{
						kind: "addColumnUnchecked",
						column: {
							name: "z",
							type: typeIn(schema, "r2", false),
							collation: "default",
							compression: "default",
							generated: { kind: "plain" }
						}
					}
				]
			}
		case "rewrite":
			return {
				kind: "alterTable",
				table: n.t,
				actions: [
					{
						kind: "alterColumnType",
						column: "n",
						type: types.bigint,
						collation: "default",
						compression: "default",
						using: { kind: "expr", expr: tableCol("n") }
					}
				]
			}
		case "view":
			return {
				kind: "createView",
				name: n.v,
				columns: ["n", "v", "e"],
				barrier: false,
				query: tableQuery(schema)
			}
		case "stored":
			return {
				kind: "createStoredTable",
				name: n.s,
				columns: [
					{ name: "n", type: types.integer, collation: "default" },
					{ name: "v", type: typeIn(schema, "r2", false), collation: "default" },
					{ name: "e", type: typeIn(schema, "e", false), collation: "default" }
				],
				query: tableQuery(schema)
			}
		case "cast":
			return {
				kind: "createView",
				name: n.w,
				columns: ["r"],
				barrier: false,
				query: select(
					provedCore("keyed", [target(lit.text("(1)", typeIn(schema, "r1", false)))], [], [])
				)
			}
	}
}

/** Each statement printed as the runner sends it. */
export const printed = (statements: ReadonlyArray<SqlStatement>): ReadonlyArray<string> =>
	Arr.map(statements, printStatement)

/**
 * What the lock model states the statement's transaction holds (deploy/locks/demand.ts fileLockSets), by its target
 * texts (lockTargetText): one file of the statement alone, over the catalog of the installation it runs over, as a
 * migration from it counts its files (migrationCatalog over the previous snapshot's recorded statements).
 */
export const fileTargets = (situation: CompositeSituation, schema: string): ReadonlyArray<string> =>
	statedOf(schema, [actionOf(statementOf(situation, schema))])

/**
 * What the lock model states the statement itself holds: its file's targets (fileTargets) but those a file of no
 * statement states, the runner's ACCESS EXCLUSIVE and ledger rows (deploy/ledger/ledger.ts runnerStatements), which the case sends
 * none of.
 */
export const statementTargets = (
	situation: CompositeSituation,
	schema: string
): ReadonlyArray<string> => {
	const runner = new Set(statedOf(schema, []))
	return Arr.filter(fileTargets(situation, schema), (t) => !runner.has(t))
}

/** The lock model's targets of one file of `drafts` over the catalog of the installation the statement runs over. */
const statedOf = (schema: string, drafts: ReadonlyArray<Draft>): ReadonlyArray<string> => {
	const empty = installedState(emptySnapshot(testKey))
	const previous = {
		...empty,
		manifest: {
			...empty.manifest,
			objects: [
				{
					kind: "table" as const,
					ident: "composite objects",
					ddl: installedOf(schema),
					unnamed: []
				}
			]
		}
	}
	const file: DraftFile = {
		ordinal: 1,
		phase: "structure",
		name: "01-structure.sql",
		drafts,
		transaction: true
	}
	const [counted] = fileLockSets({
		schema,
		catalog: migrationCatalog(previous),
		files: [file],
		rows: runnerRows
	})
	return counted === undefined ? [] : Arr.map([...counted.locks], lockTargetText)
}
