/**
 * The generic plans of a load's apply as a session's first apply plans them (adapter/load/run.ts): on a session of the
 * test's own, the session tables made by the form's open, empty and never analysed, as a load's session holds them when
 * its first apply plans, then EXPLAIN (GENERIC_PLAN, FORMAT JSON) of every statement the installed apply hands the
 * planner and of every routine it calls (a deleter's cursor and its DELETE WHERE CURRENT OF among them), each in each of
 * its routine's advice modes: none, as stock PostgreSQL runs it, and its own advice where it carries one. Each
 * statement's parameters are bound NULL on the extended protocol, as a generic plan reads none of them; the caller
 * asserts its law over each tree. `store` states the store a case plans over (Store), made and held first in the
 * planning transaction, rolled back with it.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { ServedLoadForm } from "#compiler/plan/load.ts"
import type { PlFunction, PlStatement } from "#compiler/sql/ast.ts"
import { plannedOf } from "#compiler/sql/bind.ts"
import { adviceSettingName, printObjectName } from "#compiler/sql/print.ts"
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

/**
 * One statement of a load file, or of a deleter it calls, and its generic plan: a `statement`, or a deleter's `cursor`,
 * its keyed read of the stored relation `table` (its name) whose rows it locks for its DELETE WHERE CURRENT OF.
 */
export type LoadPlan =
	| { readonly kind: "statement"; readonly text: string; readonly plan: PlanNode }
	| {
			readonly kind: "cursor"
			readonly text: string
			readonly plan: PlanNode
			readonly table: string
	  }

/** A fact of a store a law's plans rest on: its name, and the query answering whether it holds (one boolean). */
export interface Premise {
	readonly name: string
	readonly sql: string
}

/**
 * The store a case plans over: `sizing`, the owner's statements that fill it to the size the case plans at (none for an
 * empty store), and `premises`, the facts of it the case's law rests on (Premise), each asserted
 * after the sizing, so a plan is judged only over the store its law was stated for.
 */
export interface Store {
	readonly sizing: ReadonlyArray<string>
	readonly premises: ReadonlyArray<Premise>
	/**
	 * Whether the store's plans are held to the seek law (probes.ts seekBreaksOf): `judged` where its premises rule out
	 * the never-analysed tie between unique indexes sharing a prefix (docs/limits.md), `unjudged` where they do not, its
	 * plans held to the laws that hold at every size alone.
	 */
	readonly seeks: "judged" | "unjudged"
}

/** The generic plan of `sql` on `session`, its parameters bound NULL on the extended protocol (`parameters` of them). */
const explained = (
	session: RawSession,
	sql: string,
	parameters: number
): Effect.Effect<Extract<LoadPlan, { readonly kind: "statement" }>, SqlError> =>
	Effect.map(
		session.values(
			`EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${sql}`,
			Array.from({ length: parameters }, () => null)
		),
		(rows) => {
			const [plan] = trusted<ReadonlyArray<{ readonly Plan: PlanNode }>>(rows[0]?.[0])
			return {
				kind: "statement" as const,
				text: sql,
				plan: defined(plan, "EXPLAIN (FORMAT JSON)'s one plan").Plan
			}
		}
	)

/**
 * The generic plan of every statement of `form`'s apply, on `session`: its session tables made once by the form's open
 * (ServedLoadForm `open`, physical/ddl/load-apply.ts openFunction), as a load's session makes them before its first
 * apply, then, in one transaction rolled back after, the store sized and its premises held (Store), and every statement
 * of the installed apply its call names (ServedLoadForm `apply`, applyFunction) and of each routine of `routines`
 * (routinesOf) it calls, at any depth (calledFrom), planned in each of the routine's advice modes (routinePlans).
 */
export const loadPlans = (
	session: RawSession,
	form: ServedLoadForm,
	store: Store,
	routines: ReadonlyArray<PlFunction>
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.gen(function* () {
		yield* session.begin
		yield* session.query(form.open.sql, [])
		yield* Effect.orDie(session.commit)
		yield* session.begin
		for (const statement of store.sizing) {
			yield* session.query(statement, [])
		}
		for (const premise of store.premises) {
			const held = yield* session.values(premise.sql, [])
			assert.ok(held[0]?.[0] === true, `the plans' premise: ${premise.name}`)
		}
		const plans = yield* routinePlans(session, calledFrom([form.apply.sql], routines))
		yield* session.rollback
		return plans
	})

/** A deleteEach of a PL/pgSQL function's body (sql/ast.ts PlStatement): its cursor, query, locked alias and table. */
type DeleteEach = Extract<PlStatement, { readonly kind: "deleteEach" }>

/** A routine the installation creates that deletes by a cursor, and its one deleteEach. */
interface Deleter {
	readonly fn: PlFunction
	readonly each: DeleteEach
}

/** Every PL/pgSQL routine the installation creates, as the compile emits it (sql/ast.ts PlFunction). */
export const routinesOf = (installation: Installation): ReadonlyArray<PlFunction> =>
	Arr.flatMap(installation.statements, (s) =>
		s.kind === "createFunction" && s.language === "plpgsql" ? [s] : []
	)

/**
 * Every stored relation's deleter the installation creates (physical/ddl/tid-delete.ts tidDeleterFunction, a law
 * function of the relation's, physical/ddl/rules.ts): each routine whose body's top level holds a deleteEach, with it.
 */
export const deletersOf = (installation: Installation): ReadonlyArray<Deleter> =>
	Arr.flatMap(routinesOf(installation), (fn) =>
		Arr.flatMap(fn.body.body, (each) => (each.kind === "deleteEach" ? [{ fn, each }] : []))
	)

/** The DELETE WHERE CURRENT OF a deleteEach runs, as sql/print.ts spells it. */
const currentOfDelete = (each: DeleteEach): string =>
	`DELETE FROM ${printObjectName(each.table)} WHERE CURRENT OF ${quoteIdent(each.cursor)}`

/** Every text a routine hands the planner: each statement plannedOf prints, and each deleteEach's DELETE. */
const routineTexts = (fn: PlFunction): ReadonlyArray<string> => [
	...Arr.map(plannedOf(fn, undefined), ({ sql }) => sql),
	...Arr.flatMap(fn.body.body, (each) =>
		each.kind === "deleteEach" ? [currentOfDelete(each)] : []
	)
]

/**
 * The routines of `routines` the texts `from` call, at any depth: each whose name (printObjectName) a text holds, and
 * each a called routine's own texts name in turn, every routine once.
 */
const calledFrom = (
	from: ReadonlyArray<string>,
	routines: ReadonlyArray<PlFunction>
): ReadonlyArray<PlFunction> => {
	const called: Array<PlFunction> = []
	let texts = from
	for (;;) {
		const named = Arr.filter(
			routines,
			(fn) =>
				!called.includes(fn) &&
				Arr.some(texts, (text) => Str.includes(printObjectName(fn.name))(text))
		)
		if (!Arr.isReadonlyArrayNonEmpty(named)) {
			return called
		}
		for (const fn of named) {
			called.push(fn)
		}
		texts = Arr.flatMap(named, routineTexts)
	}
}

/**
 * The advice a routine's statements are planned under, each its own mode: none, as an installation of no advice
 * (Unadvised, stock PostgreSQL without pg_plan_advice) runs them, a deleter's DELETE a Tid Scan by WHERE CURRENT OF
 * alone; and, where the routine carries advice (its SET clause, sql/print.ts adviceClause), that advice, as an advised installation
 * runs them. Each mode is the transaction's setting of the advice, the session's own default for none.
 */
const adviceModes = (
	fn: PlFunction
): ReadonlyArray<{
	readonly label: string
	readonly set: string
	readonly params: ReadonlyArray<string>
}> => [
	{ label: "advice absent", set: `SET LOCAL ${adviceSettingName} TO DEFAULT`, params: [] },
	...(typeof fn.advice === "string"
		? [
				{
					label: "under its own advice",
					set: "SELECT pg_catalog.set_config($1::text, $2::text, true)",
					params: [adviceSettingName, fn.advice]
				}
			]
		: [])
]

/**
 * The generic plans of every statement of each routine of `routines`, which an EXPLAIN of the statement calling it does
 * not show, in each of its advice modes (adviceModes), each plan's text led by its mode: each statement PL/pgSQL hands
 * the planner (sql/bind.ts plannedOf), its PL/pgSQL names typed placeholders, but a deleteEach's; and of each deleteEach
 * (a stored-row delete is a PERFORM of its relation's deleter), its cursor's query FOR UPDATE OF its locked alias, as its
 * declaration states it, and, the cursor declared over that query with its argument NULL (no row), its DELETE WHERE
 * CURRENT OF it.
 */
const routinePlans = (
	session: RawSession,
	routines: ReadonlyArray<PlFunction>
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.map(
		Effect.forEach(routines, (fn) =>
			Effect.map(
				Effect.forEach(adviceModes(fn), (mode) =>
					Effect.gen(function* () {
						yield* session.query(mode.set, mode.params)
						const eaches = Arr.flatMap(fn.body.body, (each) =>
							each.kind === "deleteEach" ? [each] : []
						)
						const restBody = Arr.filter(fn.body.body, (s) => s.kind !== "deleteEach")
						const rest = Arr.isReadonlyArrayNonEmpty(restBody)
							? plannedOf({ ...fn, body: { ...fn.body, body: restBody } }, undefined)
							: []
						const statements = yield* Effect.forEach(rest, ({ sql, params }) =>
							explained(session, sql, params)
						)
						const deleted = yield* Effect.forEach(eaches, (each) =>
							Effect.gen(function* () {
								const cursors = Arr.map(
									plannedOf({ ...fn, body: { ...fn.body, body: [each] } }, undefined),
									({ sql, params }) => ({
										sql: `${sql} FOR UPDATE OF ${quoteIdent(each.lockOf)}`,
										params
									})
								)
								for (const cursor of cursors) {
									yield* session.query(
										`DECLARE ${quoteIdent(each.cursor)} CURSOR FOR ${cursor.sql}`,
										Array.from({ length: cursor.params }, () => null)
									)
								}
								const queries = yield* Effect.forEach(cursors, ({ sql, params }) =>
									Effect.map(explained(session, sql, params), (plan): LoadPlan => ({
										...plan,
										kind: "cursor",
										table: each.table.name
									}))
								)
								const removal = yield* explained(session, currentOfDelete(each), 0)
								yield* session.query(`CLOSE ${quoteIdent(each.cursor)}`, [])
								return [...queries, removal]
							})
						)
						return Arr.map([...statements, ...Arr.flatten(deleted)], (plan): LoadPlan => ({
							...plan,
							text: `[${mode.label}] ${fn.name.name}: ${plan.text}`
						}))
					})
				),
				Arr.flatten
			)
		),
		Arr.flatten
	)

/** A session table of a load: its stages and added tables, each `grizzle_` in the session's temporary schema. */
export const sessional = (relation: string): boolean => Str.startsWith("grizzle_")(relation)

/**
 * Each stored relation's unique keys as its catalog holds them, by its table's name: the columns of every unique index
 * over plain columns and no predicate, in index order, the keys a read of it may seek a row by (probes.ts seekBreaksOf).
 */
export const uniqueKeysOf = (
	session: RawSession
): Effect.Effect<ReadonlyMap<string, ReadonlyArray<ReadonlyArray<string>>>, SqlError> =>
	Effect.map(
		session.values(
			"SELECT c.relname::text, pg_catalog.to_json(ARRAY(SELECT a.attname::text FROM pg_catalog.unnest(i.indkey) WITH ORDINALITY AS k(attnum, o) JOIN pg_catalog.pg_attribute AS a ON a.attrelid = c.oid AND a.attnum = k.attnum ORDER BY k.o)) FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'",
			[]
		),
		(rows) => {
			const keyed = new Map<string, Array<ReadonlyArray<string>>>()
			for (const [relation, key] of trusted<
				ReadonlyArray<readonly [string, ReadonlyArray<string>]>
			>(rows)) {
				keyed.set(relation, [...(keyed.get(relation) ?? []), key])
			}
			return keyed
		}
	)
