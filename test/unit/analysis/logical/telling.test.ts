/**
 * A union keeps the telling columns its first analysis chose (ir/rel.ts Telling, logical/props.ts chosenTelling): a
 * union whose arms a rewrite made fix a further column to literals that differ, earlier in heading order than the
 * column the checker told them apart by, is keyed by its arms' key and the chosen column still, which the order the
 * checker completed over that key covers; only a union no analysis chose for reads its separators afresh. The order
 * public-programs.test.ts's kept self-join removal case completes, over (Bool, side0) where the rewrite fixed column2,
 * is the shape.
 *
 * The box, exhausted, over the work model: a union of two arms of Task's ids, each delivering two literals of its
 * own, `fixed` and `side`, `fixed` first in heading order, each arm fixing the two apart, so no arm makes them equal
 * (logical/props.ts armEquality); its telling chosen as `side`, chosen as `fixed`, or unchosen.
 *
 * Oracle: the rule restated, a specification: keyed by the id and the chosen column, or by the id and `fixed`, the
 * fewest separators kept from the last, where none is chosen. Every proof passes the key kernel.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { conservativeMeta, type Telling, unchosen } from "#compiler/ir/rel.ts"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { Ir } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"

/** The union's telling: chosen as `side`, chosen as `fixed`, or chosen by no analysis. */
type Chosen = "side" | "fixed" | "unchosen"

type TellingFeature = `chosen ${Chosen}`

const chosenGen: Gen<Chosen> = (s) => s.draw(element<Chosen>(["side", "fixed", "unchosen"]))

const tellingOf = (c: Chosen): Telling =>
	c === "unchosen" ? unchosen : { kind: "chosen", columns: [statedFieldName(c)] }

/** The key the rule restated gives the union: its arms' id and the column chosen, `fixed` where none is. */
const keyOf = (c: Chosen): string =>
	Arr.join(Arr.sort(["id", c === "side" ? "side" : "fixed"], Order.String), ",")

/** A union whose chosen telling columns are kept, read afresh only where none is chosen. */
export const aUnionKeepsTheTellingColumnsItsFirstAnalysisChose = property.exhaust(
	finite(chosenGen),
	{
		needs: {},
		situations: ["chosen side", "chosen fixed", "chosen unchosen"] satisfies ReadonlyArray<
			Reached<TellingFeature>
		>,
		check: (_, c: Case<TellingFeature>) => (chosen) =>
			Effect.sync(() => {
				const q = new Ir(workModel())
				const arm = (fixed: "Automatic" | "Manual", side: "Automatic" | "Manual") => {
					const task = q.base("Task")
					const tasks = q.region(
						[{ source: task, bind: { id: "id" }, constants: {} }],
						conservativeMeta
					)
					return q.project(
						tasks,
						[
							["id", "id"],
							["fixed", q.litFor(task, "kind", fixed)],
							["side", q.litFor(task, "kind", side)]
						],
						conservativeMeta
					)
				}
				const union = q.toldUnion(
					[arm("Automatic", "Manual"), arm("Manual", "Automatic")],
					[],
					conservativeMeta,
					tellingOf(chosen)
				)
				const analysis = succeeded(analyzeLogical(q.build(union).dag, checkerEvidence, everyNode))
				const props = analysis.props.get(union)
				assert.ok(props !== undefined, "the union's properties, kept")
				assert.deepEqual(
					Arr.map(props.keys, (k) => Arr.join(Arr.sort([...k.key], Order.String), ",")),
					[keyOf(chosen)],
					`${chosen}: the union's one key, its id and the column chosen`
				)
				const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
				for (const proof of props.keys) {
					assert.deepEqual(
						kernel.check(proof, analysis.of(union).node),
						[],
						`${chosen}: the key kernel accepts the union's key`
					)
				}
				c.note(`chosen ${chosen}`)
			}),
		oracle: {
			kind: "specification",
			name: "logical/props.ts chosenTelling: a union keyed by its arms' key and the telling column chosen, the fewest separators from the last where none is"
		},
		box: "a union of two arms of Task's ids, each delivering its own two literals, fixed before side in heading order; its telling chosen as side, as fixed, or unchosen",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: '\tif (node.telling.kind === "chosen") {\n\t\treturn node.telling\n\t}\n',
				replacement: "",
				why: "A union's analysis chooses its telling columns again each time: a union the checker told apart by side, keyed by (id, side), is keyed by (id, fixed) once its arms fix fixed apart too, and the order the checker completed over (side, id) is no total order of what the DAG proves."
			}
		]
	}
)
