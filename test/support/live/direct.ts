import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import type { Expr, Insert, Select, SqlStatement } from "#compiler/sql/ast.ts"
import { asc, col, eq, provedCore, select, target } from "#compiler/sql/build.ts"
import { emit, costChosen } from "#compiler/sql/emit.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import {
	type LiveCommit,
	type LiveWrite,
	probeRelation,
	relationName,
	writesOf
} from "#test/support/live/world.ts"
import { literalFor } from "#test/support/oracle/install/literal.ts"
import type { InstallPlan, OracleTable } from "#test/support/oracle/install/model.ts"
import type { SqlError } from "#test/support/pg.ts"
import { pgErrorFields, type TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/**
 * The live world's direct SQL writer: a session of the role's login that has taken on the role, as the README's direct
 * writer is, writing each commit of a history in one READ COMMITTED transaction of statements built as typed ASTs over the
 * installation's tables (test/support/oracle/install/model.ts OracleTable) and emitted, never written.
 */

/** A row a direct writer writes: each field's value by its declared name, `id` its key. */
type DirectRow = Readonly<Record<string, number>>

const columnOf = (table: OracleTable, field: string): string =>
	defined(
		Option.getOrUndefined(Arr.findFirst(table.columns, (c) => c.field === field)),
		`${table.relation}.${field}`
	).column

const literalOf = (table: OracleTable, field: string, value: number): Expr => {
	const column = defined(
		Option.getOrUndefined(Arr.findFirst(table.columns, (c) => c.field === field)),
		`${table.relation}.${field}`
	)
	const literal = literalFor(column.type, value, `${table.relation}.${field}`)
	if (Result.isFailure(literal)) {
		throw new Error(`no literal of ${value} in ${table.relation}.${field}`)
	}
	return literal.success
}

const keyOf = (table: OracleTable, row: DirectRow): Expr =>
	eq(col("r1", columnOf(table, "id")), literalOf(table, "id", defined(row["id"], "the row's id")))

/** A row's fields in its own order: at least one, since every row a writer writes holds its key. */
const fieldsOf = (row: DirectRow): Arr.NonEmptyReadonlyArray<readonly [string, number]> => {
	const entries = Rec.toEntries(row)
	if (!Arr.isReadonlyArrayNonEmpty(entries)) {
		throw new Error("a direct writer's row holds at least its key")
	}
	return entries
}

const insertOf = (table: OracleTable, row: DirectRow): Insert => {
	const fields = fieldsOf(row)
	return {
		kind: "insert",
		with: { kind: "none" },
		table: table.name,
		alias: { kind: "table" },
		columns: Arr.map(fields, ([f]) => columnOf(table, f)),
		source: {
			kind: "values",
			rows: [Arr.map(fields, ([f, value]) => literalOf(table, f, value))]
		},
		onConflict: { kind: "none" },
		returning: []
	}
}

const deleteOf = (table: OracleTable, row: DirectRow): SqlStatement => ({
	kind: "delete",
	table: table.name,
	alias: "r1",
	where: [keyOf(table, row)],
	with: { kind: "none" },
	using: [],
	returning: []
})

const updateOf = (table: OracleTable, row: DirectRow): SqlStatement => {
	const set = Arr.flatMap(fieldsOf(row), ([f, value]) =>
		f === "id" ? [] : [{ column: columnOf(table, f), value: literalOf(table, f, value) }]
	)
	if (!Arr.isReadonlyArrayNonEmpty(set)) {
		throw new Error("a direct writer's update sets at least one field beside the key")
	}
	return {
		kind: "update",
		table: table.name,
		alias: "r1",
		set: assignments(ungenerated, "r1", set),
		where: [keyOf(table, row)],
		with: { kind: "none" },
		from: [],
		returning: [],
		region: { kind: "rows", of: "a direct writer's row at its key" }
	}
}

const emitted = (statement: SqlStatement): string => {
	const text = emit(statement, emptyNameMap, costChosen)
	if (!text.ok) {
		throw new Error(`the direct writer's statement does not emit: ${text.error.message}`)
	}
	return text.value.text
}

/** The table `relation` is installed as in `plan`. */
const tableOf = (plan: InstallPlan, relation: string): OracleTable =>
	defined(plan.tables[relation], `the table of ${relation}`)

/** An INSERT of `row` into `relation`'s table, its fields listed in the row's order. */
export const insertRow = (plan: InstallPlan, relation: string, row: DirectRow): string =>
	emitted(insertOf(tableOf(plan, relation), row))

/**
 * A SELECT of every stored row of `relation`, each field of `fields` a column in its order, by its id: what the direct
 * writer reads to see the relation whole, outside any role's world.
 */
export const selectRows = (
	plan: InstallPlan,
	relation: string,
	fields: Arr.NonEmptyReadonlyArray<string>
): string => {
	const t = tableOf(plan, relation)
	const query: Select = {
		...select(
			provedCore(
				"keyed",
				Arr.map(fields, (f) => target(col("r1", columnOf(t, f)))),
				[{ kind: "table", table: t.name, alias: "r1" }],
				[]
			)
		),
		orderBy: [asc(col("r1", columnOf(t, "id")))]
	}
	return emitted(query)
}

/**
 * The statements one write sends: an INSERT, a DELETE by key, and an UPDATE, each a delete's and an update's of an open
 * relation (world.ts writeGen), whose role holds both.
 */
const writeStatements = (plan: InstallPlan, write: LiveWrite): ReadonlyArray<string> => {
	const table = tableOf(plan, relationName(write.relation))
	switch (write.kind) {
		case "insert":
			return [emitted(insertOf(table, write.fact))]
		case "delete":
			return [emitted(deleteOf(table, write.fact))]
		case "update":
			return [emitted(updateOf(table, write.to))]
	}
}

/** The fence's statement: an INSERT of the Probe row `id` (world.ts probeRelation). */
export const fenceStatement = (plan: InstallPlan, id: number): string =>
	insertRow(plan, probeRelation, { id })

/** Every statement a direct writer's commit sends, in order. */
export const commitStatements = (plan: InstallPlan, commit: LiveCommit): ReadonlyArray<string> =>
	Arr.flatMap(writesOf(commit), (write) => writeStatements(plan, write))

/** Whether a failure is one PostgreSQL asks a READ COMMITTED transaction to run again for: a deadlock's victim, 40P01. */
const transient = (error: unknown): boolean => pgErrorFields(error)?.code === "40P01"

/**
 * Commits `statements` in one READ COMMITTED transaction of `session`, run again from its BEGIN, as an application runs
 * a transaction again, while PostgreSQL makes it a deadlock's victim. Any other failure fails the case. The transaction commits once, so the history's
 * commits are exactly its commits, in order.
 */
export const commitDirectly = (
	session: RawSession,
	statements: ReadonlyArray<string>
): Effect.Effect<void, SqlError | TransactionRolledBack> =>
	Effect.gen(function* () {
		yield* session.begin
		for (const sql of statements) {
			yield* session.query(sql, [])
		}
		yield* session.commit
	}).pipe(
		Effect.tapError(() => Effect.ignore(session.rollback)),
		Effect.retry({ while: transient })
	)
