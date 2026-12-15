/**
 * An update program's outcome (g.updateProgram's sixth argument, g.outcomeArm): written into its description as its
 * arms in order, each its name and its body, a read of the call's final state over the program's parameters; an arm
 * named twice, or named as an expected outcome is, refused GZ0104 where the program is built.
 *
 * Oracle: the specification, g.updateProgram's JSDoc and desc.ts's UpdateProgram.outcome and OutcomeArm.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["two arms", "an arm named twice"] as const
type Case = (typeof cases)[number]

const Binding = g.relation("Binding", { clerk: g.int8, person: g.int8 }, (b) => [b.clerk])
const L = g.schema("Bindings", [Binding], [])

const bind = g
	.transition(L)
	.params({ rows: g.tuplesOf(Binding) })
	.changes((u, p) => [u.insert(Binding, p.rows)])

/** The program, its second arm named `second`. */
const programOf = (second: string) =>
	g.updateProgram("signIn", L, g.call, bind, [], [], (q) => [
		g.outcomeArm(
			"bound",
			q.rule((r) => {
				const { b } = r.vars({ b: Binding })
				return r.atom(Binding, { clerk: b.clerk, person: b.person }).project({ person: b.person })
			})
		),
		g.outcomeArm(
			second,
			q.rule((r) => r.project({ none: g.bool.of(true) }))
		)
	])

const programs: Readonly<Record<Case, () => unknown>> = {
	"two arms": () => programOf("unknown"),
	"an arm named twice": () => programOf("bound")
}

export const anOutcomeIsDescribedByItsArmsInOrder = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, program: programs[c]() }), ([name, value]) => ({
						module: "outcome.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "an arm named twice") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(described.refusals, (r) => r.code === "GZ0104"),
						"an arm named twice is refused GZ0104"
					)
					return
				}
				assert.ok(described.kind !== "refused", "a program of two arms is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const program = Option.getOrElse(Arr.head(layer.updatePrograms), () =>
					assert.fail("the program")
				)
				assert.deepEqual(
					Arr.map(program.outcome, (a) => [a.arm, a.body.kind]),
					[
						["bound", "rules"],
						["unknown", "rules"]
					],
					"its arms in order, each a read"
				)
			}),
		oracle: {
			kind: "specification",
			name: "g.updateProgram's JSDoc and desc.ts's UpdateProgram.outcome"
		},
		box: "a program of two outcome arms, and one naming an arm twice",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "outcome: armsLowered.map(",
				replacement: "outcome: armsLowered.toReversed().map(",
				why: "The arms are written in another order, so a call answers the last arm whose body holds, not the first."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "arms.some((o, j) => j < i && o.arm === a.arm) ||",
				replacement: "false ||",
				why: "An arm named twice is written, so the engine's decoded union holds one name for two outcomes."
			}
		]
	}
)
