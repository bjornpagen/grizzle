/**
 * What the property of absent-keys.test.ts reads: a union of a count of tasks by account beside each account no task
 * stands at, at zero, over the work model (test/support/fixtures/ir/work.ts), in each shape the box draws, and the key
 * the rule restated gives it.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import type { AbsentSeparation, KeyProof } from "#compiler/ir/keys.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"

/**
 * What the zero arm's anti-join reads on its right: `whole`, every task's account, a match of Task alone; `projected`,
 * the same read under a projection of its account; `filtered`, the accounts of the tasks of one kind, a match that
 * fixes Task's kind, some of Task's rows; `other`, the tasks of AutomaticTask, another relation; `twice`, a whole read of
 * Task paired with the account at two of its fields, its account and its id: an absence at the account of the tasks
 * whose account and id are both it, one column absent at two fields; `query`, a match of every row of a query, the
 * accounts of Task's rows, one node of the DAG, as ledger's endedBy negates endedByTime; `one account`, that query's
 * row at one account alone, some of its rows.
 */
type Right = "whole" | "projected" | "filtered" | "other" | "twice" | "query" | "one account"

/**
 * What the count arm counts: `tasks`, every task by its account; `kind`, the tasks of one kind, some of Task's rows,
 * each drawn from a row of Task still; `own`, the tasks whose id is their account, one variable bound at both fields,
 * the account drawn from a row of Task at either; `automatic`, AutomaticTask's tasks by their task, a field of another
 * relation; `fixed`, the tasks of one kind by a constant of the match, each drawn from a row of Task fixing its kind;
 * `query`, the rows of the query of Task's accounts `query` reads, each drawn from a row of that node and, through it,
 * of Task.
 */
type Drawing = "tasks" | "kind" | "own" | "automatic" | "fixed" | "query"

/** A case: the zero arm's right side, the count arm's rows, and which arm the union states first. */
export interface AbsentCase {
	readonly right: Right
	readonly drawing: Drawing
	readonly first: "count" | "zero"
}

export const absentCaseGen: Gen<AbsentCase> = (s) => ({
	right: s.draw(
		element(["whole", "projected", "filtered", "other", "twice", "query", "one account"] as const)
	),
	drawing: s.draw(element(["tasks", "kind", "own", "automatic", "fixed", "query"] as const)),
	first: s.draw(element(["count", "zero"] as const))
})

/** What a case reached: each right side and each drawing, keyed by the account or not. */
export type AbsentFeature =
	| `${Right} right`
	| `${Drawing} drawn`
	| "keyed by the account"
	| "keyed by its whole heading"

/**
 * The rule restated: the union is keyed by the account exactly where the zero arm's anti-join reads every row of the
 * source the count arm draws its account from, at the field it draws it at, so no account of the one arm is an
 * account of the other: a whole read of Task, or its projection, beside a count of tasks of any kind, through the query
 * of Task's accounts among them (Task's account); the tasks of one kind beside a count of tasks its match fixes to
 * that kind (Task's account, its kind fixed alike); AutomaticTask's tasks beside a count of them (AutomaticTask's task);
 * the tasks whose account and id are one value beside a count of exactly those (Task's account and id at once); and
 * the query of Task's accounts beside a count of its own rows (the node's account). A filter's kind is no match's
 * constant, another node of the same rows is no row of the query, and the query's row at one account is some of its
 * rows alone.
 */
export const keyedByAccount = (c: AbsentCase): boolean =>
	((c.right === "whole" || c.right === "projected") && c.drawing !== "automatic") ||
	(c.right === "filtered" && c.drawing === "fixed") ||
	(c.right === "twice" && c.drawing === "own") ||
	(c.right === "other" && c.drawing === "automatic") ||
	(c.right === "query" && c.drawing === "query")

/** The case's DAG: the union, and the model's builder. */
export const absentDag = (c: AbsentCase): { readonly q: Ir; readonly union: RelNode } => {
	const q = new Ir(workModel())
	/** The query of Task's accounts: one node, which the count arm and the anti-join each read where they read it. */
	const query = q.project(
		q.region(
			[{ source: q.base("Task"), bind: { id: "id", account: "account" }, constants: {} }],
			conservativeMeta
		),
		[["account", "account"]],
		conservativeMeta
	)
	const counted = (() => {
		switch (c.drawing) {
			case "tasks":
				return q.region(
					[{ source: q.base("Task"), bind: { id: "id", account: "account" }, constants: {} }],
					conservativeMeta
				)
			case "kind": {
				const tasks = q.region(
					[
						{
							source: q.base("Task"),
							bind: { id: "id", account: "account", kind: "kind" },
							constants: {}
						}
					],
					conservativeMeta
				)
				return q.filter(tasks, q.eq(q.col(tasks, "kind"), q.litFor(tasks, "kind", "Manual")))
			}
			case "own":
				return q.region(
					[{ source: q.base("Task"), bind: { id: "account", account: "account" }, constants: {} }],
					conservativeMeta
				)
			case "automatic":
				return q.region(
					[{ source: q.base("AutomaticTask"), bind: { task: "account" }, constants: {} }],
					conservativeMeta
				)
			case "fixed": {
				const task = q.base("Task")
				return q.region(
					[
						{
							source: task,
							bind: { id: "id", account: "account" },
							constants: { kind: q.litFor(task, "kind", "Manual") }
						}
					],
					conservativeMeta
				)
			}
			case "query":
				return q.region(
					[{ source: query, bind: { account: "account" }, constants: {} }],
					conservativeMeta
				)
		}
	})()
	const count = q.group(
		counted,
		Arr.map(counted.heading, (h) => h.name),
		["account"],
		[{ name: "n", agg: "count" }],
		conservativeMeta
	)
	const nType = defined(
		Option.getOrUndefined(Arr.findFirst(count.heading, (h) => h.name === "n")),
		"a count's column"
	).type
	const right = (() => {
		switch (c.right) {
			case "whole":
				return q.region(
					[{ source: q.base("Task"), bind: { account: "account" }, constants: {} }],
					conservativeMeta
				)
			case "projected":
				return q.project(
					q.region(
						[{ source: q.base("Task"), bind: { id: "id", account: "account" }, constants: {} }],
						conservativeMeta
					),
					[["account", "account"]],
					conservativeMeta
				)
			case "filtered": {
				const task = q.base("Task")
				return q.region(
					[
						{
							source: task,
							bind: { account: "account" },
							constants: { kind: q.litFor(task, "kind", "Manual") }
						}
					],
					conservativeMeta
				)
			}
			case "other":
				return q.region(
					[{ source: q.base("AutomaticTask"), bind: { task: "account" }, constants: {} }],
					conservativeMeta
				)
			case "twice":
				return q.region(
					[{ source: q.base("Task"), bind: { id: "id", account: "account" }, constants: {} }],
					conservativeMeta
				)
			case "query":
				return q.region(
					[{ source: query, bind: { account: "account" }, constants: {} }],
					conservativeMeta
				)
			case "one account":
				return q.region(
					[
						{
							source: query,
							bind: { account: "account" },
							constants: {
								account: q.litFor(query, "account", "00000000-0000-4000-8000-000000000000")
							}
						}
					],
					conservativeMeta
				)
		}
	})()
	const accounts = q.region(
		[{ source: q.base("Account"), bind: { id: "account" }, constants: {} }],
		conservativeMeta
	)
	const zero = q.project(
		q.anti(
			accounts,
			right,
			c.right === "twice"
				? [
						["account", "account"],
						["account", "id"]
					]
				: [["account", "account"]]
		),
		[
			["account", "account"],
			["n", q.lit(0n, nType)]
		],
		conservativeMeta
	)
	return {
		q,
		union: q.union(c.first === "count" ? [count, zero] : [zero, count], [], conservativeMeta)
	}
}

/**
 * The corruptions of an absent separation of `proof`, each a proof the key kernel must refuse: the other arm named as
 * the one that draws, and the source named another relation.
 */
export const forgedAbsences = (proof: KeyProof): ReadonlyArray<KeyProof> => {
	if (proof.basis.kind !== "union") {
		return []
	}
	const basis = proof.basis
	return Arr.flatMap(basis.separations, (s, at): ReadonlyArray<KeyProof> => {
		if (s.kind !== "absent") {
			return []
		}
		const forged = (to: AbsentSeparation): KeyProof => ({
			...proof,
			basis: { ...basis, separations: Arr.map(basis.separations, (x, i) => (i === at ? to : x)) }
		})
		return [
			forged({ ...s, drawing: s.drawing === 0 ? 1 : 0 }),
			forged({
				...s,
				source: {
					kind: "stored",
					relation:
						s.source.kind === "stored" && s.source.relation === "Task" ? "AutomaticTask" : "Task",
					fixed: []
				}
			})
		]
	})
}
