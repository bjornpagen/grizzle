/**
 * What the property of nested-recursion.test.ts reads: the schemas of the box, a walk over a document's nodes whose seed
 * or step reads another walk, under a containment judged whole at the document, and the channels each recursion of the
 * judged query reads.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import {
	type InferredExpr,
	type InferredQuery,
	type InferredRule,
	type InferredSource,
	type InferredStage,
	exprChildren,
	queryParamNames
} from "#compiler/ir/desc.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, type SelfSource, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema } from "#compiler/public/schema.ts"

/** A document's nodes, each with its parent's place, its roots its own parents; and a document's claim of a node. */
const Node = relation("Node", { doc: int4, start: int4, parent: int4 }, ["doc", "start"])
const Claim = relation("Claim", { doc: int4, start: int4 }, ["doc", "start"])
const base = schema("NestedRecursion", [Node, Claim], [])

const row = { doc: int4, node: int4 } as const

/** The nodes a document reaches from its roots down its children: the walk the outer one reads. */
const inner = query(base).recursive("Inner", {
	row,
	base: [
		(r) => {
			const n = v(Node, "n")
			return r
				.match(Node, { doc: n.doc, start: n.start, parent: n.start })
				.find({ doc: n.doc, node: n.start })
		}
	],
	rec: [
		(r, self: SelfSource<typeof row>) => {
			const s = v(self, "s")
			const n = v(Node, "c")
			return r
				.match(self, { doc: s.doc, node: s.node })
				.match(Node, { doc: s.doc, parent: s.node, start: n.start })
				.find({ doc: s.doc, node: n.start })
		}
	]
})

/**
 * Where the outer walk's seed reads the inner one: `seed`, its seed the inner walk's nodes, matched directly; `import`,
 * its seed a query's rows, the query matching the inner walk, so the inner walk stands two imports deep. A recursion's
 * step reads no other recursion (the checker refuses it: PostgreSQL computes it once as a relation with no index).
 * Either way the outer walk then climbs from each node to its parent.
 */
export type Reads = "seed" | "import"

export const readsGen: Gen<Reads> = element<Reads>(["seed", "import"])

/** The inner walk's nodes, read through one query of its own: the import of the `import` case. */
const through = query(base).rule((r) => {
	const i = v(inner, "t")
	return r.match(inner, { doc: i.doc, node: i.node }).find({ doc: i.doc, node: i.node })
})

/** The outer walk, its seed reading the inner one as `reads` says. */
const outerOf = (reads: Reads) =>
	query(base).recursive("Outer", {
		row,
		base: [
			(r) => {
				switch (reads) {
					case "seed": {
						const i = v(inner, "i")
						return r.match(inner, { doc: i.doc, node: i.node }).find({ doc: i.doc, node: i.node })
					}
					case "import": {
						const i = v(through, "i")
						return r.match(through, { doc: i.doc, node: i.node }).find({ doc: i.doc, node: i.node })
					}
				}
			}
		],
		rec: [
			(r, self: SelfSource<typeof row>) => {
				const s = v(self, "s")
				const n = v(Node, "p")
				return r
					.match(self, { doc: s.doc, node: s.node })
					.match(Node, { doc: s.doc, start: s.node, parent: n.parent })
					.find({ doc: s.doc, node: n.parent })
			}
		]
	})

/** The case's schema: the base, the outer walk as a derived relation, and each claim contained in it. */
export const nestedSchemaOf = (reads: Reads) => {
	const Reached = derived("Reached", outerOf(reads))
	return schema.extend(
		[base],
		"NestedRecursionTop",
		[Reached],
		[contained(on(Claim, "doc", "start"), on(Reached, "doc", "node"))]
	)
}

/** Every recursion a query reads, at any depth: its stages', its imports' and its steps', its filters' sources'. */
const recursionsOf = (
	q: InferredQuery
): ReadonlyArray<Extract<InferredStage, { readonly kind: "recursive" }>> => {
	const ofSource = (
		s: InferredSource
	): ReadonlyArray<Extract<InferredStage, { readonly kind: "recursive" }>> =>
		s.kind === "query" || s.kind === "step" ? recursionsOf(s.query) : []
	const ofExpr = (
		e: InferredExpr
	): ReadonlyArray<Extract<InferredStage, { readonly kind: "recursive" }>> =>
		e.kind === "absent" || e.kind === "exists"
			? ofSource(e.source)
			: Arr.flatMap(exprChildren(e), (c) => ofExpr(c.term))
	const ofRule = (r: InferredRule) => [
		...Arr.flatMap(r.matches, (m) => ofSource(m.source)),
		...Arr.flatMap(r.where, ofExpr)
	]
	const ofStage = (
		st: InferredStage
	): ReadonlyArray<Extract<InferredStage, { readonly kind: "recursive" }>> => {
		switch (st.kind) {
			case "rules":
				return Arr.flatMap(st.arms, ofRule)
			case "union":
				return [...ofStage(st.input), ...Arr.flatMap(st.arms, ofRule)]
			case "named":
			case "attach":
			case "order":
			case "take":
			case "approx":
				return ofStage(st.input)
			case "recursive":
				return [st, ...Arr.flatMap([...st.recursive.base, ...st.recursive.rec], ofRule)]
		}
	}
	return ofStage(q.stage)
}

/**
 * Each recursion of the containment's judged query, in the order the query reads them, with the channels it reads
 * (ir/desc.ts queryParamNames): what the judge reads per unit of the region.
 */
export const channelsRead = (
	artifacts: SchemaArtifacts
): ReadonlyArray<ReadonlyArray<string>> | `other ${string}` => {
	const [rule, ...more] = Arr.flatMap(artifacts.laws.theory.laws, (law) =>
		law.detail.kind === "rule" && law.detail.rule.kind === "whole" ? [law.detail.rule] : []
	)
	if (rule === undefined || more.length > 0) {
		return "other not one whole rule"
	}
	return Arr.map(recursionsOf(rule.judged), (st) =>
		Arr.sort([...queryParamNames({ ...rule.judged, stage: st })], Order.String)
	)
}
