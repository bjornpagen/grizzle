/**
 * The structural audit of a write's statements as a gate reads them (bench/write/support/writes.ts observedChange):
 * each statement's AST audit and the text audit of every text the runtime may send for it (oracle/verify/sql.ts), as
 * the write oracle holds every optimized write statement to them. A violation is a compiler defect.
 */
import { Array as Arr, Effect, Option } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { attemptLabel, type OpenedDb, observedChange } from "#bench/write/support/writes.ts"
import {
	auditStatementViolations,
	auditTextViolations,
	guardedTermsOf
} from "#test/support/oracle/verify/sql.ts"

/** Every violation the audit finds in the statements of the write of `changes` on `opened`, each as one line. */
export const writeAuditViolations = (
	opened: OpenedDb,
	changes: unknown
): Effect.Effect<ReadonlyArray<string>> =>
	Effect.map(observedChange(opened, changes, attemptLabel, { kind: "none" }), (observed) =>
		Arr.flatMap(observed.statements, (s, i) =>
			Arr.map(
				[...auditStatementViolations(s.ast), ...auditTextViolations(s.sql, guardedTermsOf(s.ast))],
				(v) => `statement ${i}: ${v.rule} at ${v.where}: ${v.detail}`
			)
		)
	)

/**
 * How many DELETEs of each relation a write's plans run: each ModifyTable of a DELETE, by the relation it writes. A set
 * of rows of one relation is deleted by one statement, set-based, its round trips batched (Bjorn's 2026-11-24 ruling),
 * so each count's ceiling, from first principles, is one.
 */
export const deletesPerRelation = (
	plans: ReadonlyArray<{ readonly plan: PlanNode }>
): ReadonlyArray<readonly [relation: string, deletes: number]> => {
	const counts = new Map<string, number>()
	for (const { plan } of plans) {
		for (const n of planNodes(plan)) {
			if (n.nodeType === "ModifyTable" && Option.contains(n.operation, "Delete")) {
				const relation = Option.getOrElse(n.relation, () => "unnamed")
				counts.set(relation, (counts.get(relation) ?? 0) + 1)
			}
		}
	}
	return [...counts]
}
