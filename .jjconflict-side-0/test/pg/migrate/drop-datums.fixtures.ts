/** What drop-datums.test.ts reads: each kind of object whose catalog row a drop deletes, its creates and its drop. */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { actionOf, type Draft } from "#compiler/deploy/diff/plan.ts"
import { runnerRows } from "#compiler/deploy/ledger/ledger.ts"
import { fileLockSets, lockTargetText, migrationCatalog } from "#compiler/deploy/locks/demand.ts"
import type { DraftFile } from "#compiler/deploy/phases/files.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import type { WholeStatement } from "#compiler/deploy/snapshot/recorded.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { ColumnDef, Expr, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import {
	binary,
	col,
	cUtf8Collation,
	lit,
	param,
	provedCore,
	select,
	table,
	tableCol,
	target,
	types
} from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { testKey } from "#test/support/kernel/naming.ts"

/**
 * The objects whose catalog row holds a body, a rule or an expression its create may store out of line, each a kind
 * deploy/locks/demand.ts deletedDatum reads at its drop: a function's pg_proc row, a view's pg_rewrite row, a CHECK's
 * pg_constraint row, a column default's pg_attrdef row, a stored generated column's pg_attrdef row, which its column's
 * drop deletes, and a policy's pg_policy row.
 */
export const datumKinds = ["function", "view", "check", "default", "generated", "policy"] as const
export type DatumKind = (typeof datumKinds)[number]

/**
 * Every kind of object the case drops: one of each datum kind, a constraint trigger, whose drop deletes the
 * pg_constraint row CREATE CONSTRAINT TRIGGER records of its name (trigger.c CreateTriggerFiringOn), and a row type,
 * whose drop deletes the pg_class row of its composite relation (heap.c, a composite type's relkind 'c').
 */
export const dropKinds = [...datumKinds, "constraintTrigger", "rowType"] as const
export type DropKind = (typeof dropKinds)[number]

/**
 * A text no compression shortens below TOAST_TUPLE_THRESHOLD: 8,192 characters of a 64-letter alphabet, each drawn by a
 * fixed linear congruential sequence, so its every three-character run is rare and pglz finds few matches
 * (pg_lzcompress.c), and the catalog row that holds it in an expression stores it out of line (heaptoast.c
 * heap_toast_insert_or_update). Fixed, so every run stores the same rows.
 */
const outOfLineText: string = (() => {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
	let state = 2_463_534_242
	let text = ""
	for (let i = 0; i < 8192; i += 1) {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
		text += alphabet[Math.floor(state / 65_536) % 64] ?? "A"
	}
	return text
})()

const textColumn = (name: string): ColumnDef => ({
	name,
	type: types.text,
	collation: cUtf8Collation,
	compression: "default",
	generated: { kind: "plain" }
})

/** A test of `of` against the long text: an expression whose stored form holds the text whole. */
const apart = (of: Expr): Expr => binary("<>", of, lit.text(outOfLineText, types.text))

/** The case's objects in `schema`: its table T, and the object of each kind over it, each named for its kind. */
const namesIn = (schema: string) => ({
	table: { schema, name: "t" } satisfies ObjectName,
	view: { schema, name: "v" } satisfies ObjectName,
	fn: { schema, name: "f", args: [types.text] },
	trigger: { schema, name: "tg" } satisfies ObjectName,
	rowType: { schema, name: "r" } satisfies ObjectName
})

/**
 * What a case runs before its creates that no lock model's catalog reads: the trigger function a constraint trigger
 * executes, which grizzle's own judges are, here a function that returns NULL.
 */
export const setupOf = (kind: DropKind, schema: string): ReadonlyArray<string> =>
	kind === "constraintTrigger"
		? [
				`CREATE FUNCTION ${quoteIdent(schema)}."tg"() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NULL; END$$`
			]
		: []

/**
 * The statements that create the object of `kind` in `schema` over T, its body, rule or expression holding the long
 * text, T first; a default's value short, a boolean, since PostgreSQL stores a new column's default value itself in
 * pg_attribute (attmissingval), which has no TOAST table, and only its expression in pg_attrdef: what the case installs and commits before its drop, and what the lock model's catalog learns of it.
 */
export const createsOf = (kind: DropKind, schema: string): ReadonlyArray<WholeStatement> => {
	const n = namesIn(schema)
	const t: WholeStatement = {
		kind: "createTable",
		persistence: "logged",
		table: n.table,
		columns: [textColumn("c")],
		primaryKey: {
			kind: "primaryKey",
			name: "t_pk",
			columns: [{ column: "c", withoutOverlaps: false }]
		},
		secondary: []
	}
	switch (kind) {
		case "generated":
			return [
				{
					...t,
					columns: [
						textColumn("c"),
						{
							name: "g",
							type: types.boolean,
							collation: "default",
							compression: "default",
							generated: { kind: "stored", expr: apart(tableCol("c")) }
						}
					]
				}
			]
		case "function":
			return [
				t,
				{
					kind: "createFunction",
					language: "sql",
					name: n.fn,
					volatility: "STABLE",
					parallel: "SAFE",
					security: "DEFINER",
					returns: "boolean",
					params: [{ name: "x", type: types.text }],
					body: apart(param(1, types.text)),
					advice: noAdvice
				}
			]
		case "view":
			return [
				t,
				{
					kind: "createView",
					name: n.view,
					columns: ["c"],
					barrier: false,
					query: select(
						provedCore(
							"keyed",
							[target(col("t", "c"))],
							[table(schema, "t", "t")],
							[apart(col("t", "c"))]
						)
					)
				}
			]
		case "check":
			return [
				t,
				{
					kind: "alterTable",
					table: n.table,
					actions: [
						{
							kind: "addConstraint",
							constraint: { kind: "check", name: "t_long", predicate: apart(tableCol("c")) },
							notValid: true
						}
					]
				}
			]
		case "default":
			return [t]
		case "constraintTrigger":
			return [
				t,
				{
					kind: "createConstraintTrigger",
					name: "t_tg",
					table: n.table,
					events: [{ kind: "insert" }],
					when: [],
					function: n.trigger
				}
			]
		case "rowType":
			return [
				{
					kind: "createRowType",
					name: n.rowType,
					attributes: [{ name: "x", type: types.bigint, collation: "default" }]
				}
			]
		case "policy":
			return [
				t,
				{
					kind: "createPolicy",
					name: "t_long",
					table: n.table,
					role: policyRole,
					admits: { kind: "writes", filter: apart(col("t", "c")) }
				}
			]
	}
}

/** The column the case of a default adds with its default and drops its default from. */
const defaultedColumn: ColumnDef = {
	name: "d",
	type: types.boolean,
	collation: "default",
	compression: "default",
	generated: { kind: "plain" }
}

/**
 * The drop of the object of `kind` in `schema`, the statements whose transaction the case probes: the drop alone, but
 * a default's, which no installation holds (a recorded table holds no default), the column added with its default in
 * the same transaction before its drop, as a migration that adds and drops one runs them.
 */
export const dropsOf = (kind: DropKind, schema: string): NonEmptyReadonlyArray<SqlStatement> => {
	const n = namesIn(schema)
	if (kind === "default") {
		return [
			{
				kind: "alterTable",
				table: n.table,
				actions: [
					{
						kind: "addColumnDefault",
						column: defaultedColumn,
						default: apart(lit.text("", types.text))
					}
				]
			},
			{ kind: "alterTable", table: n.table, actions: [{ kind: "dropDefault", column: "d" }] }
		]
	}
	return [dropOf(kind, schema)]
}

/** The drop of an object an installation holds, of `kind` in `schema` (dropsOf). */
const dropOf = (kind: Exclude<DropKind, "default">, schema: string): SqlStatement => {
	const n = namesIn(schema)
	switch (kind) {
		case "function":
			return { kind: "dropFunction", name: n.fn, ifExists: false }
		case "view":
			return { kind: "drop", object: "VIEW", name: n.view, ifExists: false }
		case "check":
			return {
				kind: "alterTable",
				table: n.table,
				actions: [{ kind: "dropConstraint", name: "t_long" }]
			}
		case "generated":
			return { kind: "alterTable", table: n.table, actions: [{ kind: "dropColumn", column: "g" }] }
		case "policy":
			return { kind: "dropPolicy", name: "t_long", table: n.table }
		case "constraintTrigger":
			return { kind: "dropTrigger", name: "t_tg", table: n.table, ifExists: false }
		case "rowType":
			return { kind: "drop", object: "TYPE", name: n.rowType, ifExists: false }
	}
}

/** The role stem a policy names, which the case's printed statements read as `role`, the role it runs as. */
const policyRole = "datum_owner"

/**
 * Each statement printed as the runner sends it, the policy's role variable (sql/print.ts printRole, psql's `:"<stem>"`)
 * filled with `role`'s quoted name, as migrate fills it (deploy/render/variables.ts).
 */
export const printed = (
	statements: ReadonlyArray<SqlStatement>,
	role: string
): ReadonlyArray<string> =>
	Arr.map(statements, (s) =>
		Str.replaceAll(`:${quoteIdent(policyRole)}`, quoteIdent(role))(printStatement(s))
	)

/**
 * What the lock model states the drop's transaction holds (deploy/locks/demand.ts fileLockSets), by its target texts
 * (lockTargetText): one file of the drop alone, over the catalog of an installation that holds the creates, as a
 * migration from it counts its files (migrationCatalog over the previous snapshot's recorded statements).
 */
export const statedTargets = (kind: DropKind, schema: string): ReadonlyArray<string> =>
	statedOf(kind, schema, Arr.map(dropsOf(kind, schema), actionOf))

/**
 * What the lock model states the drop's own statement holds: its file's targets (statedTargets) but those a file of no
 * statement states, the runner's ACCESS EXCLUSIVE and ledger rows (deploy/ledger/ledger.ts runnerStatements), which the case sends
 * none of.
 */
export const droppedTargets = (kind: DropKind, schema: string): ReadonlyArray<string> => {
	const runner = new Set(statedOf(kind, schema, []))
	return Arr.filter(statedTargets(kind, schema), (t) => !runner.has(t))
}

/** The lock model's targets of one file of `drafts` over the catalog of an installation that holds the creates. */
const statedOf = (
	kind: DropKind,
	schema: string,
	drafts: ReadonlyArray<Draft>
): ReadonlyArray<string> => {
	const empty = installedState(emptySnapshot(testKey))
	const previous = {
		...empty,
		manifest: {
			...empty.manifest,
			objects: [
				{
					kind: "table" as const,
					ident: `${kind} objects`,
					ddl: createsOf(kind, schema),
					unnamed: []
				}
			]
		}
	}
	const file: DraftFile = {
		ordinal: 1,
		phase: "publish",
		name: "01-publish.sql",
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
