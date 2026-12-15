/**
 * A conditional's branch may be a host literal beside a term (metis's nextPlace: `g.cond(g.between(last, 0n, 9n),
 * last, 0n)`): the literal takes its sibling term's type, as a comparison's operand does, and the rule describes, its
 * head a `cond` over the term and the literal, never a TypeError at its projection.
 *
 * Oracle: the specification, desc.ts's Expr `cond` (pred, whenTrue, whenFalse) and `literal`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const N = g.relation("N", { number: g.natural }, (r) => [r.number])
const L = g.schema("Places", [N], [])

const shapes = ["between, literal false", "eq, literal false", "literal true"] as const
type Case = (typeof shapes)[number]

/** Each case's read: N's number, or 0 (a literal) where the case's condition says. */
const reads: Readonly<Record<Case, () => unknown>> = {
	"between, literal false": () =>
		g.query("q", L).rule((r) => {
			const { number: last } = r.vars({ n: N }).n
			return r
				.atom(N, { number: last })
				.project({ number: g.cond(g.between(last, 0n, 9n), last, 0n) })
		}),
	"eq, literal false": () =>
		g.query("q", L).rule((r) => {
			const { number: last } = r.vars({ n: N }).n
			return r.atom(N, { number: last }).project({ number: g.cond(g.eq(last, 0n), last, 0n) })
		}),
	"literal true": () =>
		g.query("q", L).rule((r) => {
			const { number: last } = r.vars({ n: N }).n
			return r.atom(N, { number: last }).project({ number: g.cond(g.eq(last, 0n), 0n, last) })
		})
}

/** A branch as the description holds it: the attribute a term reads, or the integer a literal states. */
const branchOf = (e: D.Expr): string =>
	e.kind === "attribute"
		? `attribute ${e.attribute}`
		: e.kind === "literal" && e.value.kind === "integer"
			? `literal ${e.value.integer}`
			: `<${e.kind}>`

const expected: Readonly<Record<Case, [string, string]>> = {
	"between, literal false": ["attribute number", "literal 0"],
	"eq, literal false": ["attribute number", "literal 0"],
	"literal true": ["literal 0", "attribute number"]
}

export const aConditionalTakesAHostLiteralBranchAtItsSiblingsType = property.exhaust(
	finite((source) => source.draw(element(shapes))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "places.schema.ts", export: "L", value: L },
					{ module: "places.schema.ts", export: "q", value: reads[c]() }
				])
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.ok(query.body.kind === "rules", "the read is one rule")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				const head = query.body.arms[0].projection[0]?.head
				assert.ok(
					head !== undefined && head.kind === "term" && head.value.kind === "cond",
					`${c}'s head is a cond`
				)
=======
				const head = query.body.arms[0].projection[0].head
				assert.ok(head.kind === "term" && head.value.kind === "cond", `${c}'s head is a cond`)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				const head = query.body.arms[0].projection[0].head
				assert.ok(head.kind === "term" && head.value.kind === "cond", `${c}'s head is a cond`)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				const head = query.body.arms[0].projection[0].head
				assert.ok(head.kind === "term" && head.value.kind === "cond", `${c}'s head is a cond`)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assert.deepEqual(
					[branchOf(head.value.whenTrue), branchOf(head.value.whenFalse)],
					expected[c],
					"each branch as written: the term, or the literal at its sibling's type"
				)
			}),
		oracle: { kind: "specification", name: "desc.ts's Expr cond and literal" },
		box: "a conditional's literal branch: false beside a between, false beside an eq, true",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: "const f: Expr<Ty, V> = termOf(whenFalse, whenTrue)",
				replacement: "const f: Expr<Ty, V> = termOf(whenTrue, whenFalse)",
				why: "The false branch is built from the true one: a literal false branch reads the term instead."
			}
		]
	}
)
