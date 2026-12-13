/**
 * A node's keys are a function of the values its columns hold, never of how its outputs are spelled: two outputs of one
 * value make the same keys whether they hold one expression object, two separately built expressions of one structure,
 * or copies of one column a projection below computed (logical/props.ts projectProps). Each of their equalities is a
 * class edge and the two dependencies that state it (finish), so a key the classes list is one `prove` proves, and the
 * union over two such arms proves the key its arms' keys and its telling column give (unionProps). The rewrite census's
 * composed-phases case 3206 (test/unit/lower/rewrite/generated.test.ts) is the shape: simplify composed two projections
 * into one whose x0 and x1 hold one shared expression, and the union over it lost its key [x0, tag].
 *
 * The box, exhausted, over the work model: a union of two arms over AutomaticTask, each delivering x0 and x1, both one
 * value v of the task's budget, and a literal tag that tells the arms apart; v an operator (budget + budget) or a
 * condition (budget > 0 ? budget : 0); spelled as one expression held by both outputs, two expressions built apart, or
 * copies of one column v a projection below computes.
 *
 * Oracle: the rule restated, a specification: every spelling gives each arm the one key [x0] and the union the one key
 * [tag, x0], as the copies do, and each proves them with x1 for x0. Every proof passes the key kernel.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"

/** How the two outputs hold their one value: one expression, two built apart, or copies of a computed column. */
type Spelling = "shared" | "separate" | "copied"

/** The value both outputs hold: an operator over the budget, or a condition on it. */
type Form = "op" | "cond"

type SpellingFeature = `${Spelling} ${Form}`

const caseGen: Gen<readonly [Spelling, Form]> = (s) =>
	s.draw(
		element<readonly [Spelling, Form]>([
			["shared", "op"],
			["shared", "cond"],
			["separate", "op"],
			["separate", "cond"],
			["copied", "op"],
			["copied", "cond"]
		])
	)

/** Two outputs of one value make the same keys however the value is spelled. */
export const twoOutputsOfOneValueMakeTheSameKeysHoweverTheValueIsSpelled = property.exhaust(
	finite(caseGen),
	{
		needs: {},
		situations: [
			"shared op",
			"shared cond",
			"separate op",
			"separate cond",
			"copied op",
			"copied cond"
		] satisfies ReadonlyArray<Reached<SpellingFeature>>,
		check:
			(_, c: Case<SpellingFeature>) =>
			([spelling, form]) =>
				Effect.sync(() => {
					const q = new Ir(workModel())
					const arm = (tag: bigint): RelNode => {
						const task = q.base("AutomaticTask")
						const rows = q.region(
							[{ source: task, bind: { task: "task", budget: "budget" }, constants: {} }],
							conservativeMeta
						)
						const value = (over: RelNode): ScalarExpr => {
							const budget = q.col(over, "budget")
							return form === "op"
								? q.op("add", [budget, budget])
								: q.cond(
										q.op("gt", [budget, q.litFor(over, "budget", 0n)]),
										budget,
										q.litFor(over, "budget", 0n)
									)
						}
						const tagged = q.lit(tag, q.column(task, "budget").type)
						switch (spelling) {
							case "shared": {
								const v = value(rows)
								return q.project(
									rows,
									[
										["x0", v],
										["x1", v],
										["tag", tagged]
									],
									conservativeMeta
								)
							}
							case "separate":
								return q.project(
									rows,
									[
										["x0", value(rows)],
										["x1", value(rows)],
										["tag", tagged]
									],
									conservativeMeta
								)
							case "copied": {
								const computed = q.project(
									rows,
									[
										["task", "task"],
										["v", value(rows)]
									],
									conservativeMeta
								)
								return q.project(
									computed,
									[
										["x0", "v"],
										["x1", "v"],
										["tag", tagged]
									],
									conservativeMeta
								)
							}
						}
					}
					const arms = [arm(0n), arm(1n)]
					const union = q.union(arms, [], conservativeMeta)
					const analysis = succeeded(analyzeLogical(q.build(union).dag, checkerEvidence, everyNode))
					const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
					for (const [node, expected, alternative] of [
						...Arr.map(arms, (a) => [a, [["x0"]], ["x1"]] as const),
						[union, [["x0", "tag"]], ["x1", "tag"]] as const
					]) {
						const props = analysis.props.get(node)
						assert.ok(props !== undefined, `${spelling} ${form}: the node's properties, kept`)
						assertThat(
							Arr.map(props.keys, (k) => [...k.key]),
							setOf<ReadonlyArray<string>>(expected),
							`${spelling} ${form}: ${node.kind}'s keys, the copies' keys`
						)
						assert.ok(
							props.prove(Arr.map(alternative, statedFieldName)) !== undefined,
							`${spelling} ${form}: ${node.kind} proves its key with x1 for x0`
						)
						for (const proof of props.keys) {
							assert.ok(
								props.prove(proof.key) !== undefined,
								`${spelling} ${form}: ${node.kind} proves each key it lists`
							)
							assert.deepEqual(
								kernel.check(proof, analysis.of(node).node),
								[],
								`${spelling} ${form}: the key kernel accepts ${node.kind}'s key`
							)
						}
					}
					c.note(`${spelling} ${form}`)
				}),
		oracle: {
			kind: "specification",
			name: "logical/props.ts projectProps and unionProps: two outputs of one value are one class, stated as dependencies, however the value is spelled; the union keyed by its arms' key and its telling column"
		},
		box: "a union of two arms over AutomaticTask, each delivering x0 and x1 of one value of the budget (an operator or a condition) and a literal tag; the value one expression held by both, two built apart, or copies of a column computed below",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\tconst value = subject.scratch.values.of(o.expr)\n",
				replacement: "\t\tconst value = o.expr\n",
				why: "Outputs of one value are paired by the expression object they hold: two built apart are no class, so x1 follows from x0 nowhere, the arm is keyed by [x0, x1] and the union by [tag, x0, x1], as the census's case 3206 was keyed once simplify spelled the value twice."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\t\t[...dependencies, ...equal.flatMap((e) => (e.statedAt === "node" ? [e.there, e.back] : []))],\n',
				replacement: "\t\tdependencies,\n",
				why: "A node's own equalities join its classes but not its closure: the projection lists the key [x0] by its class with x1 while prove([x0]) fails, so the union's candidate [tag, x0] is proved by no arm and the union keeps only [tag, x0, x1], the census's case 3206."
			}
		]
	}
)
