/** What stored-locks.test.ts reads: each statement a migration runs over a stored table, its installation and its count. */

import { Array as Arr } from "effect"
import { actionOf, type Draft } from "#compiler/deploy/diff/plan.ts"
import { fileLockSets, lockTargetText, migrationCatalog } from "#compiler/deploy/locks/demand.ts"
import type { DraftFile } from "#compiler/deploy/phases/files.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import type { WholeStatement } from "#compiler/deploy/snapshot/recorded.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { ObjectName, Select } from "#compiler/sql/ast.ts"
import {
	binary,
	col,
	lit,
	namedType,
	param,
	provedCore,
	qualifiedCall,
	select,
	table,
	target,
	types
} from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { toastText } from "#test/support/oracle/gen/toast.ts"

/**
 * Each statement a migration runs over a stored table (sql/ast.ts CreateStoredTable): its create over a table, its
 * create over another stored table, its fill from another stored table (FillStored) over a row stored out of line, and
 * its drop.
 */
export const storedSituations = ["create", "stack", "fill", "drop"] as const
export type StoredSituation = (typeof storedSituations)[number]

/**
 * The case's objects in `schema`: a domain D over text, a table T whose key column is of D, a function F over text that
 * T's stored table S calls in its definition, and S2, a stored table over S. Each relation's column is of a type of
 * variable length, so each holds a TOAST table, as a stored table of pantry's does.
 */
const namesIn = (schema: string) => ({
	domain: { schema, name: "d" } satisfies ObjectName,
	table: { schema, name: "t" } satisfies ObjectName,
	fn: { schema, name: "f" } satisfies ObjectName,
	stored: { schema, name: "s" } satisfies ObjectName,
	stacked: { schema, name: "s2" } satisfies ObjectName
})

/** S's definition: T's rows F holds of, a call PostgreSQL's parse resolves and locks nothing of (parse_func.c). */
const storedQuery = (schema: string): Select =>
	select(
		provedCore(
			"keyed",
			[target(col("t", "c"))],
			[table(schema, "t", "t")],
			qualifiedCall({ kind: "qualified", schema, name: "f", volatility: "STABLE" }, [col("t", "c")])
		)
	)

/** S2's definition and fill: every row of S, whose own definition no query of S runs. */
const stackedQuery = (schema: string): Select =>
	select(provedCore("keyed", [target(col("s", "c"))], [table(schema, "s", "s")], undefined))

/** The CREATE TABLE AS of S. */
const createStored = (schema: string): WholeStatement => ({
	kind: "createStoredTable",
	name: namesIn(schema).stored,
	columns: ["c"],
	query: storedQuery(schema)
})

/** The CREATE TABLE AS of S2. */
const createStacked = (schema: string): WholeStatement => ({
	kind: "createStoredTable",
	name: namesIn(schema).stacked,
	columns: ["c"],
	query: stackedQuery(schema)
})

/**
 * T's one row: a text of 2,100 code points, 2,555 bytes, which no compression shortens (oracle/gen/toast.ts), past
 * TOAST_TUPLE_THRESHOLD, so each relation that holds it stores it out of line (heaptoast.c heap_toast_insert_or_update)
 * and a fill of one keeps the relation's TOAST table and index locked (toast_internals.c toast_save_datum); and short
 * of the 2,704 bytes a btree entry holds (nbtree.h BTMaxItemSize), so T's key admits it.
 */
const storedOutOfLine = (schema: string): WholeStatement => ({
	kind: "insert",
	with: undefined,
	table: namesIn(schema).table,
	alias: undefined,
	onConflict: undefined,
	returning: [],
	columns: ["c"],
	source: { kind: "values", rows: [[lit.text(toastText(0x71, 2_100), types.text)]] }
})

/** An object the case installs: the statement that makes it, and the statements that write the rows it holds. */
interface Installed {
	readonly made: WholeStatement
	readonly rows: ReadonlyArray<WholeStatement>
}

/**
 * The installation the case's statement runs over, in its order: D, T and its row (storedOutOfLine), F, and S filled
 * from T where the statement reads or drops it, S2 unfilled where it fills it.
 */
const installationOf = (situation: StoredSituation, schema: string): ReadonlyArray<Installed> => {
	const n = namesIn(schema)
	const base: ReadonlyArray<Installed> = [
		{
			made: {
				kind: "createDomain",
				name: n.domain,
				base: types.text,
				collation: undefined,
				constraints: []
			},
			rows: []
		},
		{
			made: {
				kind: "createTable",
				table: n.table,
				columns: [
					{
						name: "c",
						type: namedType(installedTypes(schema), "d", []),
						collation: undefined,
						generated: undefined
					}
				],
				primaryKey: {
					kind: "primaryKey",
					name: "t_pk",
					columns: [{ column: "c", withoutOverlaps: false }]
				},
				secondary: []
			},
			rows: [storedOutOfLine(schema)]
		},
		{
			made: {
				kind: "createFunction",
				language: "sql",
				name: n.fn,
				volatility: "STABLE",
				parallel: "SAFE",
				security: "DEFINER",
				returns: "boolean",
				params: [{ name: "x", type: types.text }],
				body: binary("<>", param(1, types.text), lit.text("", types.text)),
				advice: noAdvice
			},
			rows: []
		}
	]
	const stored: Installed = {
		made: createStored(schema),
		rows: [{ kind: "fillStored", table: n.stored, columns: ["c"], query: storedQuery(schema) }]
	}
	switch (situation) {
		case "create":
			return base
		case "stack":
		case "drop":
			return [...base, stored]
		case "fill":
			return [...base, stored, { made: createStacked(schema), rows: [] }]
	}
}

/**
 * What the case installs before its statement, each object's statement in the installation's order: what the lock
 * model's catalog learns of it.
 */
export const installedOf = (
	situation: StoredSituation,
	schema: string
): ReadonlyArray<WholeStatement> => Arr.map(installationOf(situation, schema), (o) => o.made)

/** The rows the installation holds, each object's written after every object is made. */
export const rowsOf = (situation: StoredSituation, schema: string): ReadonlyArray<WholeStatement> =>
	Arr.flatMap(installationOf(situation, schema), (o) => o.rows)

/** The statement the case probes the transaction of. */
export const statementOf = (situation: StoredSituation, schema: string): WholeStatement => {
	const n = namesIn(schema)
	switch (situation) {
		case "create":
			return createStored(schema)
		case "stack":
			return createStacked(schema)
		case "fill":
			return { kind: "fillStored", table: n.stacked, columns: ["c"], query: stackedQuery(schema) }
		case "drop":
			return { kind: "drop", object: "TABLE", name: n.stored, ifExists: false }
	}
}

/** Each statement printed as the runner sends it. */
export const printed = (statements: ReadonlyArray<WholeStatement>): ReadonlyArray<string> =>
	Arr.map(statements, printStatement)

/**
 * What the lock model states the statement's transaction holds (deploy/locks/demand.ts fileLockSets), by its target
 * texts (lockTargetText): one file of the statement alone, over the catalog of the installation it runs over, as a
 * migration from it counts its files (migrationCatalog over the previous snapshot's recorded statements).
 */
export const fileTargets = (situation: StoredSituation, schema: string): ReadonlyArray<string> =>
	statedOf(situation, schema, [actionOf(statementOf(situation, schema))])

/**
 * What the lock model states the statement itself holds: its file's targets (fileTargets) but those a file of no
 * statement states, the runner's fence and ledger rows (deploy/ledger/ledger.ts runnerStatements), which the case sends
 * none of.
 */
export const statementTargets = (
	situation: StoredSituation,
	schema: string
): ReadonlyArray<string> => {
	const runner = new Set(statedOf(situation, schema, []))
	return Arr.filter(fileTargets(situation, schema), (t) => !runner.has(t))
}

/** The lock model's targets of one file of `drafts` over the catalog of the installation the statement runs over. */
const statedOf = (
	situation: StoredSituation,
	schema: string,
	drafts: ReadonlyArray<Draft>
): ReadonlyArray<string> => {
	const empty = installedState(emptySnapshot({ schemaName: schema, schema }))
	const previous = {
		...empty,
		manifest: {
			...empty.manifest,
			objects: [
				{
					kind: "table" as const,
					ident: `${situation} objects`,
					ddl: installedOf(situation, schema)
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
		catalog: migrationCatalog(previous, []),
		files: [file]
	})
	return counted === undefined ? [] : Arr.map([...counted.locks], lockTargetText)
}
