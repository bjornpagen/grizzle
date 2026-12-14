/**
 * A write's count of locks (deploy/locks/demand.ts fileLockSets) reads the table at the other end of a foreign key
 * exactly where the write fires the key's trigger, which queries that table with every index its planner opens and keeps
 * them locked: a row added to the key's holder is checked against its target, a row removed from its target queries
 * its holder, and an update of either queries the other only where it sets one of the key's columns there.
 *
 * Each case installs P (key p, column v) and C (key c, column w, and its foreign key of p into P), as a previous
 * snapshot records them, then counts one statement's transaction alone: an insert, an update of a key column or of
 * another, and a delete, of either table. Its count holds the other table's key's index exactly where the statement
 * fires the key. A last case counts the apply runner's rows of a file after the first
 * of its folder over the migrations ledger: its update of the folder's row sets no folder's name, so it counts none of
 * the ledger's files' key, which no such transaction holds (a count that read every foreign-key-joined table either
 * way stated that index in every migration file, a lock past what PostgreSQL holds that hid any one lock a count missed
 * from test/pg/migrate/lock-demand.test.ts).
 *
 * Oracle: specification, PostgreSQL's referential triggers: ri_triggers.c RI_FKey_check_ins on a holder's insert,
 * RI_FKey_noaction_del on a target's delete, and RI_FKey_fk_upd_check_required and RI_FKey_pk_upd_check_required, which
 * fire an update's check only where the key's values change.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { actionOf } from "#compiler/deploy/diff/plan.ts"
import {
	bookkeepingTables,
	fileNameDomainObject,
	type RunnerRow
} from "#compiler/deploy/ledger/ledger.ts"
import { fileLockSets, lockTargetText, migrationCatalog } from "#compiler/deploy/locks/demand.ts"
import type { DraftFile } from "#compiler/deploy/phases/files.ts"
import { emptySnapshot, installedState } from "#compiler/deploy/snapshot/read.ts"
import {
	type RecordedStatement,
	recordedManifest,
	type WholeStatement
} from "#compiler/deploy/snapshot/recorded.ts"
import type { ColumnDef, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { col, eq, lit, types } from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { testKey } from "#test/support/kernel/key.ts"

const schema = "s"
const p: ObjectName = { schema, name: "p" }
const c: ObjectName = { schema, name: "c" }

/** An integer column `name`. */
const integer = (name: string): ColumnDef => ({
	name,
	type: types.integer,
	collation: "default",
	compression: "default",
	generated: { kind: "plain" }
})

/** A table of integer columns `columns`, its primary key `key`'s, named `<table>_pk`. */
const keyedTable = (
	table: ObjectName,
	key: string,
	columns: readonly [string, ...Array<string>]
): WholeStatement => ({
	kind: "createTable",
	persistence: "logged",
	table,
	columns: Arr.map(columns, integer),
	primaryKey: {
		kind: "primaryKey",
		name: `${table.name}_pk`,
		columns: [{ column: key, withoutOverlaps: false }]
	},
	secondary: []
})

/** P, of key p and a column v, and C, of key c, a column w and p, whose foreign key references P's key. */
const keyed: ReadonlyArray<WholeStatement> = [
	keyedTable(p, "p", ["p", "v"]),
	keyedTable(c, "c", ["c", "w", "p"]),
	{
		kind: "alterTable",
		table: c,
		actions: [
			{
				kind: "addConstraint",
				constraint: {
					kind: "foreignKey",
					name: "c_fk",
					columns: [{ column: "p", period: false }],
					references: p,
					referencedColumns: [{ column: "p", period: false }],
					deferrable: "NOT DEFERRABLE"
				},
				notValid: false
			}
		]
	}
]

/** An installation whose manifest holds `ddl` as one object, as a previous snapshot records it. */
const installedOf = (ddl: ReadonlyArray<RecordedStatement>) => {
	const empty = installedState(emptySnapshot(testKey))
	return {
		...empty,
		manifest: {
			...empty.manifest,
			objects: [{ kind: "table" as const, ident: "the tables", ddl, unnamed: [] }]
		}
	}
}

const one = lit.int(1n, types.integer)

/** The row of `table` whose `key` is 1. */
const atOne = (table: ObjectName, key: string) => eq(col(table.name, key), one)

/** An UPDATE of `table`'s row keyed 1, setting `column` to 1. */
const update = (table: ObjectName, key: string, column: string): SqlStatement => ({
	kind: "update",
	with: { kind: "none" },
	table,
	alias: table.name,
	set: assignments(ungenerated, table.name, [{ column, value: one }]),
	from: [],
	where: [atOne(table, key)],
	returning: [],
	region: { kind: "rows", of: `the row of ${table.name} keyed 1` }
})

/** An INSERT of one row of `columns` into `table`, each 1. */
const insert = (table: ObjectName, columns: readonly [string, ...Array<string>]): SqlStatement => ({
	kind: "insert",
	with: { kind: "none" },
	table,
	alias: { kind: "as", name: table.name },
	columns,
	source: { kind: "values", rows: [Arr.map(columns, () => one)] },
	onConflict: { kind: "none" },
	returning: []
})

/** A DELETE of `table`'s row keyed 1. */
const remove = (table: ObjectName, key: string): SqlStatement => ({
	kind: "delete",
	with: { kind: "none" },
	table,
	alias: table.name,
	using: [],
	where: [atOne(table, key)],
	returning: []
})

/** One statement's case: the statement, the table at the key's other end, and whether the statement fires the key. */
interface Situation {
	readonly name: string
	readonly statement: SqlStatement
	readonly other: ObjectName
	readonly fires: boolean
}

const situationsOf: readonly [Situation, ...Array<Situation>] = [
	{ name: "an insert into the target", statement: insert(p, ["p", "v"]), other: c, fires: false },
	{
		name: "an update of the target's other column",
		statement: update(p, "p", "v"),
		other: c,
		fires: false
	},
	{ name: "an update of the target's key", statement: update(p, "p", "p"), other: c, fires: true },
	{ name: "a delete from the target", statement: remove(p, "p"), other: c, fires: true },
	{
		name: "an insert into the holder",
		statement: insert(c, ["c", "w", "p"]),
		other: p,
		fires: true
	},
	{
		name: "an update of the holder's other column",
		statement: update(c, "c", "w"),
		other: p,
		fires: false
	},
	{
		name: "an update of the holder's referencing column",
		statement: update(c, "c", "p"),
		other: p,
		fires: true
	},
	{ name: "a delete from the holder", statement: remove(c, "c"), other: p, fires: false }
]

const situations = Arr.map(situationsOf, (s) => s.name)

/** A file of `statement` alone, run in a transaction, or of none. */
const fileOf = (statements: ReadonlyArray<SqlStatement>): DraftFile => ({
	ordinal: 1,
	phase: "publish",
	name: "01-publish.sql",
	drafts: Arr.map(statements, actionOf),
	transaction: true
})

/** The texts of the targets `files`' one transaction counts over `ddl`, recording the ledger's `rows`. */
const countedOf = (
	ddl: ReadonlyArray<RecordedStatement>,
	statements: ReadonlyArray<SqlStatement>,
	rows: ReadonlyArray<RunnerRow>
): ReadonlyArray<string> =>
	Arr.flatMap(
		fileLockSets({
			schema,
			catalog: migrationCatalog(installedOf(ddl)),
			files: [fileOf(statements)],
			rows
		}),
		(f) => Arr.map([...f.locks], lockTargetText)
	)

/** A statement's count reads the table at a foreign key's other end exactly where it fires the key's trigger. */
export const aWriteCountsTheTableAtAForeignKeysOtherEndExactlyWhereItFiresTheKey = property.exhaust(
	finite((source): Situation => source.draw(element(situationsOf))),
	{
		box: "an insert, an update of a key column and of another, and a delete, of a foreign key's target and of its holder (8 cases)",
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<string>>,
		check: (_, k: Case<string>) => (s) =>
			Effect.sync(() => {
				k.note(s.name)
				const counted = countedOf(keyed, [s.statement], [])
				const index = `relation "${schema}"."${s.other.name}_pk"`
				assert.equal(
					counted.includes(index),
					s.fires,
					`${s.name} counts ${index} exactly where it fires the foreign key: ${Arr.join(counted, ", ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's referential triggers: a holder's insert, a target's delete, and an update of either that changes the key's values fire the key's query of its other end"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\tcase "adds":\n\t\t\treturn at === "holder"\n',
				replacement: '\t\tcase "adds":\n\t\t\treturn true\n',
				why: "An insert into a foreign key's target reads the key's holder, which no trigger of an insert there queries."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: '\t\tcase "removes":\n\t\t\treturn at === "target"\n',
				replacement: '\t\tcase "removes":\n\t\t\treturn true\n',
				why: "A delete from a foreign key's holder reads its target, which no trigger of a delete there queries."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\t\t\treturn [...end.columns].some((c) => set.columns.has(c) || defaults.has(c))\n",
				replacement: "\t\t\t\t\treturn true\n",
				why: "An update of a column no foreign key joins on reads the key's other end, which RI_FKey_pk_upd_check_required and RI_FKey_fk_upd_check_required skip where the key's values stay equal."
			},
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original:
					"\t\t\t\t\treturn [...end.columns].some((c) => set.columns.has(c) || defaults.has(c))\n",
				replacement: "\t\t\t\t\treturn false\n",
				why: "An update of a key's column reads none of the key's other end, which PostgreSQL's check of the changed key queries."
			}
		]
	}
)

/** The rows the apply runner records in a file's transaction after its folder's first: the folder's entry, the file's
 * and the head's (adapter/migrate/apply.ts runFile). */
const laterRows: ReadonlyArray<RunnerRow> = ["entry", "file", "head"]

/** The migrations ledger, installed: its file names' domain and its bookkeeping tables, each with its foreign keys. */
const ledgerDdl: ReadonlyArray<RecordedStatement> = Arr.flatMap(
	recordedManifest({
		objects: [fileNameDomainObject(schema), ...Arr.map(bookkeepingTables, (b) => b.object(schema))],
		edges: [],
		roleDefaults: [],
		publicRevokes: [],
		comments: []
	}).objects,
	(o) => o.ddl
)

const later = "a later file of a folder"

/** A later file's ledger rows count none of the ledger's files' key, which no such transaction holds. */
export const aLaterFilesLedgerRowsCountNoneOfTheLedgersFilesKey = property.exhaust(
	finite((source): string => source.draw(element([later] as const))),
	{
		box: "the runner's rows of a file after the first of its folder (1 case)",
		needs: {},
		situations: [later] satisfies ReadonlyArray<Reached<string>>,
		check: (_, k: Case<string>) => (name) =>
			Effect.sync(() => {
				k.note(name)
				const counted = countedOf(ledgerDdl, [], laterRows)
				assert.ok(
					counted.includes(`relation "${schema}"."ledger_files"`),
					`the file's row is inserted into the ledger's files: ${Arr.join(counted, ", ")}`
				)
				assert.ok(
					!counted.includes(`relation "${schema}"."__ledger_files_pk"`),
					`no statement of the rows reads the ledger's files through their key: ${Arr.join(counted, ", ")}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's referential triggers and its executor: an update of the ledger's folder that sets no folder's name fires none of the files' foreign key, and an insert keeps none of its table's indexes locked"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/locks/demand.ts",
				original: "\t\t\tlocks.write(s.table, [setsOf(s.set)])\n",
				replacement: "\t\t\tlocks.write(s.table, anyWrite)\n",
				why: "An UPDATE reads every table a foreign key joins its table to, either way: the runner's update of its folder's row counts the ledger's files' key, which no transaction holds."
			}
		]
	}
)
