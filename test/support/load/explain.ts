/**
 * The generic plans of a load file's statements as a session's first apply plans them (adapter/load/run.ts): on a
 * session of the test's own, the form's session tables made by the load file's own texts (ServedLoadForm `creates`, each
 * stage's `create`), empty and never analysed, as a load's session holds them when it plans its first statement, then
 * EXPLAIN (GENERIC_PLAN, FORMAT JSON) of each guard, stratum, refill and check, the cut and the truncate: each
 * statement's parameters left unbound, as a generic plan leaves them. A load whose installation pins no advice
 * (ServedLoad `advise` absent) plans them so; the caller asserts its law over each tree.
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import type { ServedLoadForm } from "#compiler/plan/load.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A node of EXPLAIN (FORMAT JSON)'s plan, the fields a law over it reads; PostgreSQL states the rest beside them. */
export interface PlanNode {
	readonly "Node Type": string
	readonly "Relation Name"?: string
	readonly "Schema"?: string
	readonly "Parent Relationship"?: string
	readonly "Subplan Name"?: string
	readonly Plans?: ReadonlyArray<PlanNode>
}

/** One statement of a load file and its generic plan. */
export interface LoadPlan {
	readonly text: string
	readonly plan: PlanNode
}

/** Every statement of `form` a load plans: its guards, strata, refills, checks, cut and truncate, in that order. */
const loadTexts = (form: ServedLoadForm): ReadonlyArray<string> => [
	...Arr.map(form.guards, (g) => g.text.sql),
	...Arr.flatMap(form.strata, (stratum) => Arr.map(stratum, (t) => t.sql)),
	...Arr.map(form.refills, (t) => t.sql),
	...Arr.map(form.checks, (check) => check.text.sql),
	...(form.cut.kind === "query" ? [form.cut.text.sql] : []),
	form.truncate.sql
]

/** The generic plan of every statement of `form`, on `session`, which makes the form's session tables first. */
export const loadPlans = (
	session: RawSession,
	form: ServedLoadForm
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.gen(function* () {
		for (const text of [...Arr.flatten(form.creates), ...Arr.map(form.stages, (stage) => stage.texts.create)]) {
			yield* session.query(text, [])
		}
		return yield* Effect.forEach(loadTexts(form), (text) =>
			Effect.map(session.values(`EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${text}`, []), (rows): LoadPlan => {
				const [explained] = trustedJson<ReadonlyArray<{ readonly Plan: PlanNode }>>(String(rows[0]?.[0]))
				return { text, plan: defined(explained, "EXPLAIN (FORMAT JSON)'s one plan").Plan }
			})
		)
	})

/** Every relation a plan node's subtree scans. */
export const scannedOf = (node: PlanNode): ReadonlyArray<string> => [
	...(node["Relation Name"] === undefined ? [] : [node["Relation Name"]]),
	...Arr.flatMap(node.Plans ?? [], scannedOf)
]

/** A session table of a load: its stages and added tables, each `grizzle_` in the session's temporary schema. */
export const sessional = (relation: string): boolean => Str.startsWith("grizzle_")(relation)

/** Every node of a plan, itself first. */
export const nodesOf = (node: PlanNode): ReadonlyArray<PlanNode> => [node, ...Arr.flatMap(node.Plans ?? [], nodesOf)]
