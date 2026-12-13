/**
 * The generic plans of a load file's statements as a session's first apply plans them (adapter/load/run.ts): on a
 * session of the test's own, the session tables its statements name made by the load file's own commands
 * (ServedLoadStatement `tables`), each once, empty and never analysed, as a load's session holds them when it plans its first statement, then
 * EXPLAIN (GENERIC_PLAN, FORMAT JSON) of each guard, its parameters bound NULL on the extended protocol (a generic plan
 * reads none of them), its json answer parsed by the driver,, stratum, refill and check, the cut and the truncate: each
 * statement's parameters left unbound, as a generic plan leaves them. A load whose installation pins no advice
 * (ServedLoad `advise` absent) plans them so; the caller asserts its law over each tree. `sizing`, the owner's statements
 * that fill the store to the size a case plans at (none for an empty store), runs first in the planning transaction,
 * rolled back with it.
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { ServedLoadForm, ServedLoadStatement } from "#compiler/plan/load.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A node of EXPLAIN (FORMAT JSON)'s plan, the fields a law over it reads; PostgreSQL states the rest beside them. */
export interface PlanNode {
	readonly "Node Type": string
	readonly "Relation Name"?: string
	readonly Schema?: string
	readonly "Parent Relationship"?: string
	readonly "Subplan Name"?: string
	readonly Plans?: ReadonlyArray<PlanNode>
}

/** One statement of a load file and its generic plan. */
export interface LoadPlan {
	readonly text: string
	readonly plan: PlanNode
}

/** Every statement of `form` a load plans: its guards, strata, refills (each its two statements, then its measure),
 * checks, cut and truncate, in that order. */
const loadStatements = (form: ServedLoadForm): ReadonlyArray<ServedLoadStatement> => [
	...form.guards,
	...Arr.flatten(form.strata),
	...Arr.flatMap(form.refills, (r): ReadonlyArray<ServedLoadStatement> => [
		...r.statements,
		r.measure
	]),
	...form.checks,
	...(form.cut.kind === "query" ? [form.cut] : []),
	form.truncate
]

/** The carrier settings (sql/naming.ts carrierPrefix) a statement reads, which an earlier statement of its flight sets. */
const carrierPattern = "grizzle.__carrier_"

/**
 * Each carrier setting `text` reads by name, `grizzle.__carrier_<k>_c<n>`: set, empty, in the transaction it is planned
 * in, as a flight sets it before the statement that reads it, so planning a read of it finds it.
 */
const carriersOf = (text: string): ReadonlyArray<string> =>
	Arr.map(Arr.drop(Str.split(text, carrierPattern), 1), (rest) => {
		const named = Arr.takeWhile(Arr.fromIterable(rest), nameCharacter)
		return `${carrierPattern}${Arr.join(named, "")}`
	})

/** A character of a carrier's name past its prefix: a lowercase letter, a digit or `_`. */
const nameCharacter = (ch: string): boolean =>
	(ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_"

/**
 * The commands of a session table's command text, one each: a stage's is one simple Query of its fence, its CREATE and
 * its GRANT, joined by `;\n` as sql/print.ts printStageCreate joins them, which this test's session, on the extended
 * protocol alone, sends one at a time, inside a transaction, as the fence's LOCK takes one.
 */
const commandsOf = (text: string): ReadonlyArray<string> => Str.split(text, ";\n")

/** The generic plan of `sql` on `session`, its parameters bound NULL on the extended protocol (`parameters` of them). */
const explained = (
	session: RawSession,
	sql: string,
	parameters: number
): Effect.Effect<LoadPlan, SqlError> =>
	Effect.map(
		session.values(
			`EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${sql}`,
			Array.from({ length: parameters }, () => null)
		),
		(rows): LoadPlan => {
			const [plan] = trusted<ReadonlyArray<{ readonly Plan: PlanNode }>>(rows[0]?.[0])
			return { text: sql, plan: defined(plan, "EXPLAIN (FORMAT JSON)'s one plan").Plan }
		}
	)

/**
 * The generic plan of every statement of `form`, on `session`, which makes the form's session tables first, and of
 * every statement of each deleter they call (deleterPlans).
 */
export const loadPlans = (
	session: RawSession,
	form: ServedLoadForm,
	sizing: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.gen(function* () {
		const statements = loadStatements(form)
		const made = new Set<string>()
		yield* session.begin
		for (const table of Arr.flatMap(statements, (statement) => statement.tables)) {
			if (!made.has(table[0])) {
				made.add(table[0])
				for (const command of Arr.flatMap(table, commandsOf)) {
					yield* session.query(command, [])
				}
			}
		}
		yield* Effect.orDie(session.commit)
		yield* session.begin
		for (const statement of sizing) {
			yield* session.query(statement, [])
		}
		for (const carrier of Arr.dedupe(
			Arr.flatMap(statements, (statement) => carriersOf(statement.text.sql))
		)) {
			yield* session.query("SELECT pg_catalog.set_config($1::text, '{}', true)", [carrier])
		}
		const plans = yield* Effect.forEach(statements, ({ text }) =>
			explained(session, text.sql, text.types.length)
		)
		const deleters = yield* deleterPlans(session, statements)
		yield* session.rollback
		return [...plans, ...deleters]
	})

/** What a cursor's declaration states between its name and its query. */
const cursorFor = " CURSOR FOR "

/** A stored relation's deleter as pg_proc holds it: its name, its source, its one argument's name and type. */
type Deleter = readonly [name: string, source: string, argument: string, type: string]

/**
 * The generic plans of the statements of each stored relation's deleter a load file's statements call
 * (physical/ddl/tid-delete.ts tidDeleterFunction: a cursor over a keyed read of the rows handed it, and a DELETE where
 * it stands), which an EXPLAIN of the calling statement does not show: each one-argument function whose source deletes
 * WHERE CURRENT OF a cursor and whose name a statement's text holds, its cursor's query and each DELETE of its source
 * planned apart. sql/print.ts writes each declaration and statement of a PL/pgSQL block on its own line, a cursor's as
 * `<cursor> CURSOR FOR <query> FOR UPDATE OF <alias>;`, so each is read by its line. The rows handed it, its argument,
 * read as `unnest(<argument>)`, are the plan's parameter of the array type it takes, and an empty array of that type
 * where the cursor is declared, so that a DELETE WHERE CURRENT OF it plans.
 */
const deleterPlans = (
	session: RawSession,
	statements: ReadonlyArray<ServedLoadStatement>
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.gen(function* () {
		const rows = yield* session.values(
			"SELECT p.proname::text, p.prosrc, p.proargnames[1], pg_catalog.format_type(p.proargtypes[0], NULL) FROM pg_catalog.pg_proc AS p WHERE p.pronargs = 1 AND p.prosrc LIKE '%WHERE CURRENT OF%'",
			[]
		)
		const installed = trusted<ReadonlyArray<Deleter>>(rows)
		const called = Arr.filter(installed, ([name]) =>
			Arr.some(statements, ({ text }) => Str.includes(name)(text.sql))
		)
		const planned = yield* Effect.forEach(called, ([, source, argument, type]) =>
			Effect.gen(function* () {
				const handed = (rows: string) =>
					Str.replaceAll(`unnest(${quoteIdent(argument)})`, `unnest(${rows})`)
				const lines = Arr.map(Str.split(source, "\n"), Str.trim)
				const cursors = Arr.filter(lines, Str.includes(cursorFor))
				for (const cursor of cursors) {
					yield* session.query(`DECLARE ${handed(`'{}'::${type}`)(Str.slice(0, -1)(cursor))}`, [])
				}
				const queries = Arr.map(cursors, (cursor) => {
					const [, ...declared] = Str.split(cursor, cursorFor)
					const [, ...locked] = Arr.reverse(
						Str.split(Arr.join(declared, cursorFor), " FOR UPDATE OF ")
					)
					return handed(`$1::${type}`)(Arr.join(Arr.reverse(locked), " FOR UPDATE OF "))
				})
				const deletes = Arr.map(Arr.filter(lines, Str.startsWith("DELETE FROM ")), (line) =>
					Str.endsWith(";")(line) ? Str.slice(0, -1)(line) : line
				)
				return yield* Effect.forEach([...queries, ...deletes], (sql) =>
					explained(session, sql, Str.includes("$1")(sql) ? 1 : 0)
				)
			})
		)
		return Arr.flatten(planned)
	})

/** A session table of a load: its stages and added tables, each `grizzle_` in the session's temporary schema. */
export const sessional = (relation: string): boolean => Str.startsWith("grizzle_")(relation)
