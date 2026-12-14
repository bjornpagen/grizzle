/**
 * The read forms past a union of rules, held by the type checker: each `accepted` read types, and each
 * `@ts-expect-error` states a read tsc must refuse (an unused directive is itself an error, so a form that loosens
 * fails the typecheck). A nearest search and a page name attributes of their read's own heading; a page's form and a
 * search's count are values of their kinds, never strings. A bound query takes exactly its scalar parameters, each a
 * term of its type, and its tuples are of its projection's heading; a variable read only by a bound query's argument
 * is unbound. A recursive rule's arms each project its first base arm's heading, and only its inductive arms read
 * `self`, of that heading.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Doc = g.relation("Doc", { id: g.int8, embedding: g.vector(3) }, (d) => [d.id])
const Edge = g.relation("Edge", { from: g.int8, to: g.int8 }, (e) => [e.from, e.to])
const L = g.schema("ReadForms", [Doc, Edge], [])
const probe = g.typed(g.vector(3), "[1,2,3]")

const docs = () =>
	g.query("docs", L).rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, embedding: d.embedding })
			.project({ id: d.id, distance: g.cosineDistance(d.embedding, probe) })
	})

const paged = () => docs().page((h) => [g.asc(h.id)], g.keyset)

const neighbours = g
	.query("neighbours", L)
	.params({ node: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: Edge })
		return r.atom(Edge, { from: p.node, to: e.to }).project({ to: e.to })
	})

const fromRows = g
	.query("fromRows", L)
	.params({ rows: g.relationParam({ id: g.int8 }) })
	.rule((r, p) => {
		const { x } = r.vars({ x: p.rows })
		return r.atom(p.rows, { id: x.id }).project({ id: x.id })
	})

/** A filter driver (v1 QTI's `ownerMeets.bind({ clauses })`): the caller's relation parameter bound to the callee's. */
const driven = g
	.query("driven", L)
	.params({ given: g.relationParam({ id: g.int8 }) })
	.rule((r, p) => {
		const { f } = r.vars({ f: fromRows.bind({ rows: p.given }) })
		return r.atom(fromRows.bind({ rows: p.given }), { id: f.id }).project({ id: f.id })
	})

/** A relation parameter of another heading bound to fromRows's. */
const otherHeading = () =>
	g
		.query("other", L)
		.params({ given: g.relationParam({ id: g.int4 }) })
		.rule((r, p) => {
			// @ts-expect-error fromRows's rows are of { id: int8 }, given's of { id: int4 }
			const bound = fromRows.bind({ rows: p.given })
			const { f } = r.vars({ f: bound })
			return r.atom(bound, { id: f.id }).project({ id: f.id })
		})

/** Two hops from each edge's source, the second through the bound query. */
const twoHops = g.query("twoHops", L).rule((r) => {
	const { e } = r.vars({ e: Edge })
	const { h } = r.vars({ h: neighbours.bind({ node: e.to }) })
	return r
		.atom(Edge, { from: e.from, to: e.to })
		.atom(neighbours.bind({ node: e.to }), { to: h.to })
		.project({ from: e.from, to: h.to })
})

/** A bound query's argument reads a variable no atom binds. */
const unboundThroughBind = () =>
	g.query("unbound", L).rule((r) => {
		const { e } = r.vars({ e: Edge })
		const { h } = r.vars({ h: neighbours.bind({ node: e.to }) })
		const atoms = r.atom(neighbours.bind({ node: e.to }), { to: h.to })
		// @ts-expect-error e.to is read by the bound query's argument, and no atom binds it
		return atoms.project({ to: h.to })
	})

type Pair = { readonly from: g.Prim<"int8">; readonly to: g.Prim<"int8"> }

const edges: g.RuleBody<"Doc" | "Edge", g.NoParams, Pair> = (r) => {
	const { e } = r.vars({ e: Edge })
	return r.atom(Edge, { from: e.from, to: e.to }).project({ from: e.from, to: e.to })
}

/** The transitive closure of Edge. */
const reachable = g.query("reachable", L).recursiveRule({
	base: [edges],
	inductive: [
		(r, _, self) => {
			const { w } = r.vars({ w: self })
			const { e } = r.vars({ e: Edge })
			return r
				.atom(self, { from: w.from, to: w.to })
				.atom(Edge, { from: w.to, to: e.to })
				.project({ from: w.from, to: e.to })
		}
	]
})

export const accepted = {
	nearest: docs().nearest((h) => h.distance, 10),
	page: docs().page((h) => [g.asc(h.distance), g.desc(h.id)], g.keyset),
	pagePositioned: docs().page((h) => [g.asc(h.id)], g.positioned),
	paged: paged(),
	twoHops,
	driven,
	reachable,
	reachableOrdered: reachable.take(5),
	boundReachable: reachable.bind({})
}

const e8 = g.int8.of(1n)
const pair = { from: e8, to: e8 }

const noSuchColumn = () =>
	g.query("q", L).rule((r) =>
		r
			// @ts-expect-error a bound query's tuples are of its projection's heading: neighbours has no from
			.atom(neighbours.bind({ node: e8 }), { from: e8 })
			.project({ k: e8 })
	)

export const refused = {
	unboundThroughBind,
	otherHeading,
	// @ts-expect-error a nearest search ranks by an attribute its read's heading holds; Doc's embedding is no attribute of it
	nearestElsewhere: docs().nearest(() => Doc.row.embedding, 10),
	// @ts-expect-error a page's form is a value (g.keyset, g.bidirectional, g.positioned), never a string
	pageFormText: docs().page((h) => [g.asc(h.id)], "keyset"),
	// @ts-expect-error a page orders by at least one attribute
	pageOfNoOrder: docs().page(() => [], g.keyset),
	// @ts-expect-error a search's count is a number or a natural parameter, never a text
	nearestCountText: docs().nearest((h) => h.distance, "10"),
	// @ts-expect-error nothing follows a page: it is its read's last stage
	takeAfterPage: paged().take(10),
	// @ts-expect-error a bound query takes every parameter it declares: neighbours lacks node
	bindLacking: neighbours.bind({}),
	// @ts-expect-error a bound query takes no parameter it does not declare
	bindStray: neighbours.bind({ node: e8, other: e8 }),
	// @ts-expect-error a bound parameter is a term of its type: node is an int8, not a text
	bindMistyped: neighbours.bind({ node: g.str.any.of("x") }),
	// @ts-expect-error a relation parameter is bound to a relation parameter of the reading program, never a term
	bindRelationParam: fromRows.bind({ rows: e8 }),
	bindNoSuchColumn: noSuchColumn(),
	inductiveLacking: g.query("q", L).recursiveRule({
		base: [edges],
		// @ts-expect-error an inductive arm projects the base arm's heading: it lacks to
		inductive: [(r, _, self) => r.atom(self, { from: e8 }).project({ from: e8 })]
	}),
	selfMistyped: g.query("q", L).recursiveRule({
		base: [edges],
		// @ts-expect-error self's attributes are of the base arm's types: from is an int8, not a text
		inductive: [(r, _, self) => r.atom(self, { from: g.str.any.of("x") }).project(pair)]
	}),
	// @ts-expect-error a recursive rule has at least one inductive arm
	noInductive: g.query("q", L).recursiveRule({ base: [edges], inductive: [] })
}
