/**
 * `grizzle check` tells of every rule judged by probes over definitions kept whole that nest (engine laws/model/model.ts
 * NestedProbe, analysis/theory/query.ts definitionDepth), a notice and never a finding: each of its probe statements reads
 * every nested definition's unfolding at each of its occurrences, `uses (uses^depth - 1)` reads of the chain's foot,
 * inherent to a probe without recursion, so the first schema whose rules grow such a chain is told so where it is
 * checked.
 *
 * Property, per case: the judge-size chain (judge-size.fixtures.ts), a check over the last of `depth` queries over Node,
 * each the join of `uses` matches of the one below, its first migration planned from nothing, and what check keeps of
 * the plan (cli/check.ts checkedPlan). A level read once is inlined, as is the top level, which the rule's side reads
 * once, so the rule's definitions nest `depth - 1` deep where each level reads the one below twice or more, and not at
 * all where it reads it once: check keeps exactly one notice, of kind nestedProbe, at that depth, naming the schema,
 * where the nesting is above 0, and none where it is 0.
 *
 * Oracle: a specification, read off the chain: which levels Flattener `kept` keeps whole.
 *
 * Features: no nesting, nesting one deep, nesting two deep.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { checkedPlan } from "#cli/check.ts"
import { noDeclarations } from "#compiler/deploy/diff/plan.ts"
import { planMigration } from "#compiler/deploy/render/generate.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { owning } from "#test/support/policy.ts"
import {
	type Chain,
	chainGen,
	chainSchemaOf
} from "#test/support/unit/physical/judge-size.fixtures.ts"

type Nesting = "no nesting" | "nesting one deep" | "nesting two deep"

/** How deep the chain's rule's definitions kept whole nest: the levels below the top that read the one below twice or more. */
const nestingOf = (c: Chain): number => (c.uses === 1 ? 0 : c.depth - 1)

const nestingFeature = (depth: number): Nesting =>
	depth === 0 ? "no nesting" : depth === 1 ? "nesting one deep" : "nesting two deep"

/** Check keeps one notice of each rule judged by probes whose definitions nest, at its depth, and none of a rule whose definitions do not. */
export const checkKeepsOneNoticeOfEachRuleJudgedByProbesOverNestedDefinitionsAtItsDepth =
	property.exhaust(finite(chainGen), {
		needs: {},
		situations: ["no nesting", "nesting one deep", "nesting two deep"] satisfies ReadonlyArray<
			ReachedOf<Nesting>
		>,
		check: (_, c: Case<Nesting>) => (chain) =>
			Effect.sync(() => {
				const owned = owning(chainSchemaOf(chain))
				const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
				const planned = succeeded(
					planMigration({
						previous: emptySnapshot({ schemaName: "JudgeSize", schema: "judge_size" }),
						installation,
						declared: noDeclarations,
						abandoned: []
					})
				)
				const owner = {
					declared: "JudgeSize",
					root: "JudgeSize",
					ident: "judge_size",
					directory: "migrations/judge_size"
				}
				const kept = checkedPlan(
					owner,
					[],
					"/"
				)({
					planned,
					installation,
					served: { kind: "noLogin" }
				})
				const depth = nestingOf(chain)
				c.note(nestingFeature(depth))
				assert.deepEqual(
					Arr.map(kept.notices, (n) => ({ kind: n.kind, schema: n.schema, depth: n.depth })),
					depth === 0 ? [] : [{ kind: "nestedProbe" as const, schema: "JudgeSize", depth }]
				)
			}),
		oracle: {
			kind: "specification",
			name: "the chain: a level read twice or more below the top is kept whole, one nesting deeper than the level it reads"
		},
		box: "every chain of one to three queries over Node, each reading the one below one to three times, under a probed rule's check",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: "\t\t\tnestedProbes: nestedProbesOf(rules),\n",
				replacement: "\t\t\tnestedProbes: [],\n",
				why: "The law model carries no rule judged by probes over nested definitions, so check tells of none: a chain two deep of two reads a level keeps no notice where its definitions nest one deep; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original: "\t\t\t\treturn 1 + armsDepth(match.arms)\n",
				replacement: "\t\t\t\treturn armsDepth(match.arms)\n",
				why: "A definition kept whole counts no level of nesting, so every probed rule is at depth 0 and check tells of none; the property fails."
			}
		]
	})
