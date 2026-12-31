/**
 * Cross-layer families and folds over refined integers: `g.fold` resolves its family through `l.ref(family)`,
 * admitting a family listed in the same or a base layer while refusing an unlisted or unreachable sibling family
 * with GZ0105, and lowering 1- and 2-level refined step attributes cleanly.
 *
 * Oracle: packages/schema/src/schema.ts `fold` (`OverPlane`, `UnwrapRefined`, `l.ref(family)`) and desc-of.ts
 * layer reachability rules (GZ0105).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const NonNegInt4 = g.checkedRefinement("NonNegInt4", g.int4, (v) => g.ge(v, g.int4.of(0n)))
const ScoreBps = g.checkedRefinement("ScoreBps", NonNegInt4, (v) => g.le(v, NonNegInt4.of(10_000n)))
const QuestionPos = g.checkedRefinement("QuestionPos", g.natural, (v) => g.le(v, 500n))

const Bag = g.relation(
	"Bag",
	{
		id: g.int8,
		n: g.accumulated(g.natural, g.Monoid.count),
		total: g.accumulated(g.int4, g.Monoid.sum),
		best: g.accumulated(g.int4, g.Monoid.max)
	},
	(b) => [b.id]
)

const Line = g.relation(
	"Line",
	{
		id: g.int8,
		pos: QuestionPos,
		score: ScoreBps
	},
	(l) => [l.id, l.pos]
)

const bagLines = g.sequence(
	"bagLines",
	g.hidden,
	g.on(Line, (l) => [l.id, l.pos]),
	g.slots(Bag, (b) => b.n),
	() => g.callerWritten
)

const bagScoreSum = g.fold(
	"bagScoreSum",
	g.hidden,
	bagLines,
	g.Monoid.sum,
	(l) => g.valueStep(l.score, g.notRunning),
	(b) => b.total
)

const bagScoreMax = g.fold(
	"bagScoreMax",
	g.hidden,
	bagLines,
	g.Monoid.max,
	(l) => g.valueStep(l.score, g.notRunning),
	(b) => b.best
)

const CoreOwnerOnly = g.schema("Core", [Bag], [])
const ExtWithFamilyAndFolds = g.layer(
	"Ext",
	[CoreOwnerOnly],
	[Line],
	[bagLines, bagScoreSum, bagScoreMax]
)

const CoreWithFamily = g.schema("Core", [Bag, Line], [bagLines])
const ExtWithFoldsOnly = g.layer("Ext", [CoreWithFamily], [], [bagScoreSum, bagScoreMax])

const UnlistedFamilyLayer = g.schema("Core", [Bag, Line], [bagScoreSum])

const CoreBoth = g.schema("Core", [Bag, Line], [])
const SiblingFamily = g.layer("SiblingFamily", [CoreBoth], [], [bagLines])
const SiblingFold = g.layer("SiblingFold", [CoreBoth], [], [bagScoreSum])
const SiblingRoot = g.layer("Root", [SiblingFamily, SiblingFold], [], [])

const cases = [
	"owner in base layer, family and refined folds in dependent layer",
	"owner and family in base layer, refined folds in dependent layer",
	"unlisted family refused GZ0105",
	"unreachable sibling family refused GZ0105"
] as const
type Case = (typeof cases)[number]

export const crossLayerRefinedFoldsDescribeAndCheckFamilyReachability = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				if (c === "owner in base layer, family and refined folds in dependent layer") {
					const described = descOf(repoRoot, [
						{ module: "core.schema.ts", export: "CoreOwnerOnly", value: CoreOwnerOnly },
						{
							module: "ext.schema.ts",
							export: "ExtWithFamilyAndFolds",
							value: ExtWithFamilyAndFolds
						}
					])
					assert.ok(described.kind === "described", "cross-layer family and folds describe cleanly")
					const input = Option.getOrElse(Arr.head(described.inputs), () =>
						assert.fail("one installation")
					)
					assert.equal(input.description.schemas.length, 2, "two stacked layers")
					return
				}
				if (c === "owner and family in base layer, refined folds in dependent layer") {
					const described = descOf(repoRoot, [
						{ module: "core.schema.ts", export: "CoreWithFamily", value: CoreWithFamily },
						{ module: "ext.schema.ts", export: "ExtWithFoldsOnly", value: ExtWithFoldsOnly }
					])
					assert.ok(described.kind === "described", "fold over base-layer family describes cleanly")
					const input = Option.getOrElse(Arr.head(described.inputs), () =>
						assert.fail("one installation")
					)
					assert.equal(input.description.schemas.length, 2, "two stacked layers")
					return
				}
				if (c === "unreachable sibling family refused GZ0105") {
					const refused = descOf(repoRoot, [
						{ module: "core.schema.ts", export: "CoreBoth", value: CoreBoth },
						{ module: "sib-fam.schema.ts", export: "SiblingFamily", value: SiblingFamily },
						{ module: "sib-fold.schema.ts", export: "SiblingFold", value: SiblingFold },
						{ module: "root.schema.ts", export: "SiblingRoot", value: SiblingRoot }
					])
					assert.ok(refused.kind === "refused", "fold over unreachable sibling family is refused")
					assert.ok(
						Arr.some(refused.refusals, (r) => r.code === "GZ0105"),
						"unreachable sibling family refused with GZ0105"
					)
					return
				}
				const refused = descOf(repoRoot, [
					{ module: "core.schema.ts", export: "UnlistedFamilyLayer", value: UnlistedFamilyLayer }
				])
				assert.ok(refused.kind === "refused", "fold over unlisted family is refused")
				assert.ok(
					Arr.some(refused.refusals, (r) => r.code === "GZ0105"),
					"unlisted family refused with GZ0105"
				)
			}),
		oracle: {
			kind: "specification",
			name: "schema.ts fold OverPlane/UnwrapRefined and l.ref(family) reachability"
		},
		box: "cross-layer folds over transitive refined integers and unlisted family refusal",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\t\t\tfamily: l.ref(family),\n",
				replacement: "\t\t\t\tfamily: family.name,\n",
				why: "Without l.ref(family), a fold naming an unlisted family escapes descOf without GZ0105."
			}
		]
	}
)
