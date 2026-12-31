/**
 * `g.pred` and `g.denseSequence` accept both `g.natural` and integer refinements (such as checked `Int32NonNeg`
 * over `g.int4`), preserving the refinement tag so inclusion sides align in TypeScript and lower to `{ kind: "pred" }`.
 *
 * Oracle: the specification, `pred` and `denseSequence` in packages/schema/src/schema.ts.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Int32NonNeg = g.checkedRefinement("Int32NonNeg", g.int4, (v) =>
	g.and(g.ge(v, g.int4.of(0n)), g.le(v, g.int4.of(2_147_483_647n)))
)
const SittingPart = g.relation(
	"SittingPart",
	{ sittingId: g.int8, partIndex: Int32NonNeg },
	(p) => [p.sittingId, p.partIndex]
)
const PartChain = g.inclusion(
	"PartChain",
	g.hidden,
	g.on(SittingPart, (p) => [p.sittingId, g.pred(p.partIndex)]),
	g.on(SittingPart, (p) => [p.sittingId, p.partIndex])
)
const Step = g.relation("Step", { n: Int32NonNeg }, (s) => [s.n])
const StepDense = g.denseSequence(
	"StepDense",
	g.hidden,
	Step,
	(s) => s.n,
	() => g.callerWritten
)
const L = g.schema("Parts", [SittingPart, Step], [PartChain, StepDense])

const cases = ["pred inclusion and denseSequence on Int32NonNeg"] as const
type Case = (typeof cases)[number]

export const predAcceptsCheckedIntegerRefinements = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [{ module: "parts.schema.ts", export: "L", value: L }])
				assert.ok(described.kind !== "refused", "the schema is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const schema = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("one schema")
				)
				const partChain = Option.getOrElse(
					Arr.findFirst(schema.constraints, (c) => c.name === "PartChain"),
					() => assert.fail("PartChain constraint present")
				)
				assert.equal(partChain.rule.kind, "inclusion")
				if (partChain.rule.kind === "inclusion") {
					assert.deepEqual(partChain.rule.from.terms, [
						{ kind: "attribute", attribute: "sittingId" },
						{ kind: "pred", attribute: "partIndex" }
					])
				}
			}),
		oracle: {
			kind: "specification",
			name: "pred and denseSequence over checked integer refinements in packages/schema/src/schema.ts"
		},
		box: "g.pred and g.denseSequence on a checked int4 refinement",
		kept: [],
		kills: []
	}
)
