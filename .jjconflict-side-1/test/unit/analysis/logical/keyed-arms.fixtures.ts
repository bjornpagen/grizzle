/**
 * What the property of keyed-arms.test.ts reads: a union of two arms over the work model (test/support/fixtures/ir/
 * work.ts), each the tasks a match of Task reads, fixing its kind to a literal or not, each arm delivering one column of
 * Task and a tag of its own; and the key the rule restated gives it.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { KeyedSeparation, KeyProof } from "#compiler/ir/keys.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

/** The kind an arm's match of Task fixes: one of the roster's, or none. */
type ArmKind = "Automatic" | "Manual" | "any"

/** The column of Task the arms deliver: its key, `id`, or `account`, which no key of Task is. */
type Delivered = "id" | "account"

/** A case: each arm's kind, and the column both deliver. */
interface KeyedCase {
	readonly first: ArmKind
	readonly second: ArmKind
	readonly delivered: Delivered
}

export const keyedCaseGen: Gen<KeyedCase> = (s) => ({
	first: s.draw(element(["Automatic", "Manual", "any"] as const)),
	second: s.draw(element(["Automatic", "Manual", "any"] as const)),
	delivered: s.draw(element(["id", "account"] as const))
})

/** What a case reached: each kind of each arm, each column, keyed by the column or not. */
export type KeyedFeature =
	| `first ${ArmKind}`
	| `second ${ArmKind}`
	| `${Delivered} delivered`
	| "keyed by the column"
	| "keyed by its whole heading"

/**
 * The rule restated: the union is keyed by the column exactly where it is Task's key and the two arms fix Task's kind
 * to different literals, so two rows of the arms agreeing at it read Task's one row at it, whose kind is one of them
 * alone: ledger's endedBy, the writer's end by its candidate beside its end by its event, PartEnd's one row at its part.
 */
export const keyedByColumn = (c: KeyedCase): boolean =>
	c.delivered === "id" && c.first !== "any" && c.second !== "any" && c.first !== c.second

/** The case's DAG: the union of its two arms, and the model's builder. */
export const keyedDag = (c: KeyedCase): { readonly q: Ir; readonly union: RelNode } => {
	const q = new Ir(workModel())
	/** An arm of kind `kind`, its rows tagged by a literal of Kind, `tag`, the other arm's another. */
	const arm = (kind: ArmKind, tag: "Automatic" | "Manual") => {
		const task = q.base("Task")
		const tasks = q.region(
			[
				{
					source: task,
					bind: { id: "id", account: "account" },
					constants: kind === "any" ? {} : { kind: q.litFor(task, "kind", kind) }
				}
			],
			conservativeMeta
		)
		return q.project(
			tasks,
			[
				[c.delivered, c.delivered],
				["tag", q.litFor(task, "kind", tag)]
			],
			conservativeMeta
		)
	}
	return {
		q,
		union: q.union([arm(c.first, "Automatic"), arm(c.second, "Manual")], [], conservativeMeta)
	}
}

/**
 * The corruptions of a keyed separation of `proof`, each a proof the key kernel must refuse: the field named another of
 * Task's, the relation named another, and the key named a field no key of Task is.
 */
export const forgedKeys = (proof: KeyProof): ReadonlyArray<KeyProof> => {
	if (proof.basis.kind !== "union") {
		return []
	}
	const basis = proof.basis
	return Arr.flatMap(basis.separations, (s, at): ReadonlyArray<KeyProof> => {
		if (s.kind !== "keyed") {
			return []
		}
		const forged = (to: KeyedSeparation): KeyProof => ({
			...proof,
			basis: { ...basis, separations: Arr.map(basis.separations, (x, i) => (i === at ? to : x)) }
		})
		return [
			forged({ ...s, field: statedFieldName("account") }),
			forged({ ...s, relation: "AutomaticTask" }),
			forged({
				...s,
				key: [statedFieldName("account")],
				at: [{ column: statedFieldName("account"), field: statedFieldName("account") }]
			})
		]
	})
}
