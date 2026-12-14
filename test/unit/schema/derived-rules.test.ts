/**
 * A derived relation of several rules (QTI-service's A2): `g.derivedRelation(name, rule).rule(rule2)` is the union
 * of its rules, described as one `rules` body of one arm per rule, in the order written; a relation of one rule is one
 * arm.
 *
 * Oracle: the specification, schema.ts derivedValue over query.ts armsLowering.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Draft = g.relation("Draft", { id: g.str.bytes(64), title: g.str.bytes(64) }, (d) => [d.id])
const Published = g.relation("Published", { id: g.str.bytes(64), title: g.str.bytes(64) }, (p) => [
	p.id
])

/** The titles of drafts. */
const OneRule = g.derivedRelation("Titles", (r) => {
	const { d } = r.vars({ d: Draft })
	return r.atom(Draft, { id: d.id, title: d.title }).project({ id: d.id, title: d.title })
})

/** The titles of drafts and of published entries: the union of two rules. */
const TwoRules = OneRule.rule((r) => {
	const { p } = r.vars({ p: Published })
	return r.atom(Published, { id: p.id, title: p.title }).project({ id: p.id, title: p.title })
})

const cases = [1, 2] as const

const armsOf = (relation: typeof OneRule): number => {
	const described = descOf(repoRoot, [
		{
			module: "derived-rules.schema.ts",
			export: "L",
			value: g.schema("Rules", [Draft, Published, relation], [])
		}
	])
	assert.ok(described.kind !== "refused", "the derived relation is described")
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
		assert.fail("the layer")
	)
	const derived = Option.getOrElse(
		Arr.findFirst(layer.relations, (r) => r.name === "Titles"),
		() => assert.fail("the derived relation")
	)
	assert.ok(derived.definition.kind === "derived", "a derived relation")
	const body = derived.definition.body
	assert.ok(body.kind === "rules", "a body of rules")
	return body.arms.length
}

export const aDerivedRelationOfSeveralRulesIsTheirUnion = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		box: "a derived relation of one rule and of two",
		needs: {},
		situations: [],
		kept: [],
		oracle: { kind: "specification", name: "schema.ts derivedValue over query.ts armsLowering" },
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original:
					"rule: (body) => derivedValue<N, Tags, K>(span, name, [...arms, runRule(noParams.scope, body)], key)",
				replacement: "rule: (body) => derivedValue<N, Tags, K>(span, name, arms, key)",
				why: "A further rule is dropped: the relation is its first rule alone."
			}
		],
		check: () => (n: (typeof cases)[number]) =>
			Effect.sync(() => {
				assert.equal(armsOf(n === 1 ? OneRule : TwoRules), n, `${n} rule(s), ${n} arm(s)`)
			})
	}
)
