import { Array as Arr, Option } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

const P = relation("P", { k: int4 }, ["k"])
const C = relation("C", { k: int4, i: int4, x: int4 }, ["k", "i"])
const Box = schema("Total", [P, C], [])
const mode = process.argv[2] ?? "count"
const q = queryOver(Box)
	.rule((r: RuleValue) => {
		const { k } = varsOver(P, "parent")
		return r.match(P, { k }).find({ k })
	})
	.attach(
		"n",
		(p: Readonly<Record<string, unknown>>) =>
			queryOver(Box).rule((r: RuleValue) => {
				const { i, x } = varsOver(C, "c")
				const m = r.match(C, { k: p["k"], i, x })
				return mode === "count" ? m.find({ n: r.count() }) : m.find({ s: r.sum(x) })
			}),
		(process.argv[3] ?? "array") as "array"
	)
const t = compileTemplate(q, undefined, testCompile)
if (t._tag === "Failure" || (t as any).ok === false) { console.log(JSON.stringify(t).slice(0, 600)) } else {
const v = (t as any).value ?? (t as any).success
for (const o of [v.conservative].flat()) console.log("CONS", (o as any).sql ?? JSON.stringify(o).slice(0,300))
for (const o of v.optimized) console.log(o.sql)
const a = topoOrder(v.analyzed).filter((n: RelNode) => n.kind === "Attach") as Array<NodeOf<"Attach">>
for (const x of a) console.log("delivered", x.delivered, "judged", JSON.stringify(x.judged))
}
