/**
 * The plans of a served installation's own statements, planned apart and read by the laws their shape is held to: a
 * statement's generic plan under the advice a mode sets (`explained`, adviceModes); each stored relation's deleter
 * (physical/ddl/tid-delete.ts tidDeleterFunction), its cursor's keyed read and its DELETE WHERE CURRENT OF, which a
 * served upkeep's removals and a load's refills call (deleterPlans); and the laws a deleter's plans obey, its DELETE's
 * target read by a Tid Scan (deleteTargetReadsOf) and its cursor's read of its relation an index's directly under a
 * LockRows (cursorBreaksOf), which the served upkeep's plan law holds (test/pg/served/deleter-plans.test.ts).
 *
 * @module
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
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
	readonly Alias?: string
	readonly Operation?: string
	readonly Plans?: ReadonlyArray<PlanNode>
}

/**
 * One statement planned apart, a routine's, and its generic plan: a `statement`, or a deleter's `cursor`,
 * its keyed read of the stored relation `table` (its name) whose rows it locks for its DELETE WHERE CURRENT OF.
 */
export type ExplainedPlan =
	| { readonly kind: "statement"; readonly text: string; readonly plan: PlanNode }
	| {
			readonly kind: "cursor"
			readonly text: string
			readonly plan: PlanNode
			readonly table: string
	  }

/** The generic plan of `sql` on `session`, its parameters bound NULL on the extended protocol (`parameters` of them). */
export const explained = (
	session: RawSession,
	sql: string,
	parameters: number
): Effect.Effect<Extract<ExplainedPlan, { readonly kind: "statement" }>, SqlError> =>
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

/** A session table of a load: its stages and added tables, each `grizzle_` in the session's temporary schema. */
export const sessional = (relation: string): boolean => Str.startsWith("grizzle_")(relation)

/** A deleteEach of a PL/pgSQL function's body (sql/ast.ts PlStatement): its cursor, query, locked alias and table. */
export type DeleteEach = Extract<PlStatement, { readonly kind: "deleteEach" }>

/** A routine the installation creates that deletes by a cursor, and its one deleteEach. */
export interface Deleter {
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
export const currentOfDelete = (each: DeleteEach): string =>
	`DELETE FROM ${printObjectName(each.table)} WHERE CURRENT OF ${quoteIdent(each.cursor)}`

/**
 * The advice a routine's statements are planned under, each its own mode: none, as an installation of no advice
 * (Unadvised, stock PostgreSQL without pg_plan_advice) runs them, a deleter's DELETE a Tid Scan by WHERE CURRENT OF
 * alone; and, where the routine carries advice (its SET clause, sql/print.ts adviceClause), that advice, as an advised installation
 * runs them. Each mode is the transaction's setting of the advice, the session's own default for none.
 */
export const adviceModes = (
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
 * The generic plans of a deleteEach of `fn` (a stored-row delete, its relation's deleter's): its cursor's query as
 * PL/pgSQL hands it the planner (sql/bind.ts plannedOf), its argument a typed placeholder, FOR UPDATE OF its locked alias
 * as its declaration states it; and, the cursor declared over that query with its argument NULL (no row), its DELETE
 * WHERE CURRENT OF it, under whatever advice the transaction holds.
 */
export const deleteEachPlans = (
	session: RawSession,
	fn: PlFunction,
	each: DeleteEach
): Effect.Effect<ReadonlyArray<ExplainedPlan>, SqlError> =>
	Effect.gen(function* () {
		const cursors = Arr.map(
			plannedOf({ ...fn, body: { ...fn.body, body: [each] } }, undefined),
			({ sql, params }) => ({ sql: `${sql} FOR UPDATE OF ${quoteIdent(each.lockOf)}`, params })
		)
		for (const cursor of cursors) {
			yield* session.query(
				`DECLARE ${quoteIdent(each.cursor)} CURSOR FOR ${cursor.sql}`,
				Array.from({ length: cursor.params }, () => null)
			)
		}
		const queries = yield* Effect.forEach(cursors, ({ sql, params }) =>
			Effect.map(explained(session, sql, params), (plan): ExplainedPlan => ({
				...plan,
				kind: "cursor",
				table: each.table.name
			}))
		)
		const removal = yield* explained(session, currentOfDelete(each), 0)
		yield* session.query(`CLOSE ${quoteIdent(each.cursor)}`, [])
		return [...queries, removal]
	})

/**
 * The generic plans of every deleter an installation installs (deletersOf), in each of its advice modes (adviceModes),
 * each plan's text led by its mode and its deleter: the statements a served upkeep's removals and a load's refills run
 * through it, planned apart, since an EXPLAIN of the statement calling it does not show them.
 */
export const deleterPlans = (
	session: RawSession,
	installation: Installation
): Effect.Effect<ReadonlyArray<ExplainedPlan>, SqlError> =>
	Effect.map(
		Effect.forEach(deletersOf(installation), ({ fn, each }) =>
			Effect.map(
				Effect.forEach(adviceModes(fn), (mode) =>
					Effect.gen(function* () {
						yield* session.query(mode.set, mode.params)
						const plans = yield* deleteEachPlans(session, fn, each)
						return Arr.map(plans, (plan): ExplainedPlan => ({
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

/**
 * Whether a node reads its relation's rows: a scan (a Seq, Index, Index Only, Bitmap Heap, Tid, CTE, Function or
 * Subquery Scan), never a ModifyTable that names its relation as the target it writes.
 */
export const scans = (node: PlanNode): boolean => Str.endsWith(" Scan")(node["Node Type"])

/** Every node of a plan, itself first. */
export const nodesOf = <N extends PlanNode>(node: N): ReadonlyArray<N> => [
	node,
	...Arr.flatMap(trusted<ReadonlyArray<N>>(node.Plans ?? []), (child) => nodesOf(child))
]

/**
 * How each DELETE of a stored relation in a plan reads its target, by relation: the node type of the scan under it of
 * its own target as its own alias (`Tid Scan` where it deletes WHERE CURRENT OF a cursor, as a stored relation's deleter
 * does, physical/ddl/tid-delete.ts, which a refill and a served upkeep call).
 */
export const deleteTargetReadsOf = (plan: PlanNode): ReadonlyArray<string> =>
	Arr.flatMap(nodesOf(plan), (node) => {
		const target = node["Relation Name"]
		return node["Node Type"] === "ModifyTable" &&
			node.Operation === "Delete" &&
			target !== undefined &&
			!sessional(target)
			? Arr.map(
					Arr.filter(
						Arr.drop(nodesOf(node), 1),
						(n) => scans(n) && n["Relation Name"] === target && n.Alias === node.Alias
					),
					(n) => `${n["Node Type"]} of ${target}`
				)
			: []
	})

/** The scans a deleter's cursor may read its relation by: an index's, alone or by a bitmap of it. */
export const keyedScans: ReadonlySet<string> = new Set([
	"Index Scan",
	"Index Only Scan",
	"Bitmap Heap Scan"
])

/**
 * How a deleter's cursor plan breaks its shape, each the path of node types to a read of `relation`: every read of it an
 * index's (keyedScans) directly under a LockRows, which locks each row the index reaches where the cursor stands (the
 * row mark of FOR UPDATE OF the probe's alias, carried into its fenced LATERAL read, so the LockRows stands inside it),
 * never a row materialized, sorted or hashed first; and at least one such read.
 */
export const cursorBreaksOf = (plan: PlanNode, relation: string): ReadonlyArray<string> => {
	const walk = (n: PlanNode, path: ReadonlyArray<string>): ReadonlyArray<string> => {
		const here = [...path, n["Node Type"]]
		const own =
			n["Relation Name"] === relation && scans(n)
				? keyedScans.has(n["Node Type"]) && Option.exists(Arr.last(path), (t) => t === "LockRows")
					? []
					: [Arr.join(here, " > ")]
				: []
		return [...own, ...Arr.flatMap(n.Plans ?? [], (child) => walk(child, here))]
	}
	const reads = Arr.filter(nodesOf(plan), (n) => n["Relation Name"] === relation && scans(n))
	return [...(reads.length === 0 ? [`no read of ${relation}`] : []), ...walk(plan, [])]
}
