/**
 * A rule reading a shaped query (ordered and taken, metis's assign.schema `greatest`) bound as its source, through
 * r.vars and r.atom, with a computed head over its variable: describe builds it, every read's fields total, never a
 * TypeError (metis's GZ0904 at rule.ts projectOf).
 *
 * Oracle: the specification, rule.ts projectOf over Source's reads.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { repoRoot } from "#test/support/files.ts"

const N = g.relation("N", { number: g.int8 }, (r) => [r.number])
const L = g.schema("Places", [N], [])
const greatest = g
	.query("greatest", L)
	.scans(N)
	.rule((r) => {
		const { n } = r.vars({ n: N })
		return r.atom(N, { number: n.number }).project({ number: n.number })
	})
	.orderBy((h) => [g.desc(h.number)])
	.take(1)
const next = g.query("next", L).rule((r) => {
	const { number: last } = r.vars({ last: greatest.bind({}) }).last
	return r.atom(greatest.bind({}), { number: last }).project({ number: g.add(last, 1n) })
})

const cases = ["a shaped query bound in a rule"] as const

export const aShapedBoundQueryIsRead = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "places.schema.ts", export: "L", value: L },
					{ module: "places.schema.ts", export: "greatest", value: greatest },
					{ module: "places.schema.ts", export: "next", value: next }
				])
				assert.ok(described.kind !== "refused", "a rule over a shaped bound query is described")
			}),
		oracle: { kind: "specification", name: "rule.ts projectOf over Source's reads" },
		box: "one rule reading an ordered, taken query bound with no arguments",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original:
					"\tconst addAtom = (\n\t\tsource: Source<string, Heading, string>,\n\t\tbindings: object,\n\t\tat: SourceSpan\n\t): void => {\n\t\tif (!isSource(source)) {",
				replacement:
					"\tconst addAtom = (\n\t\tsource: Source<string, Heading, string>,\n\t\tbindings: object,\n\t\tat: SourceSpan\n\t): void => {\n\t\tif (true) {",
				why: "A bound query is taken for no source: the rule over it is refused where it is read."
			}
		]
	}
)
