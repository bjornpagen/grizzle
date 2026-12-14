/**
 * No source read lets a variable out untyped, held by the type checker: a query is a source only bound (`.bind`,
 * `.bind({})` with no parameters), so `r.vars`, `r.atom`, `r.antijoin` and `r.semijoin` refuse a bare query, at
 * every stage of it; and a source whose type was lost (`any`, its heading `any`) is refused by each, so no
 * variable comes out `any`. Each `@ts-expect-error` states a read tsc must refuse (an unused directive is itself an
 * error, so a form that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Edge = g.relation("Edge", { from: g.int8, to: g.int8 }, (e) => [e.from, e.to])
const L = g.schema("BareSource", [Edge], [])

const targets = g.query("targets", L).rule((r) => {
	const { e } = r.vars({ e: Edge })
	return r.atom(Edge, { from: e.from, to: e.to }).project({ to: e.to })
})
const ordered = targets.orderBy((h) => [g.asc(h.to)])
const fromNode = g
	.query("fromNode", L)
	.params({ n: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: Edge })
		return r.atom(Edge, { from: p.n, to: e.to }).project({ to: e.to })
	})
declare const lost: any
const boundTargets = targets.bind({})
declare const lostHeading: Omit<typeof boundTargets, "heading"> & { readonly heading: any }

/** Bound, a query is a source and its variables are of its heading's types. */
export const bound = g.query("bound", L).rule((r) => {
	const { t } = r.vars({ t: targets.bind({}) })
	t.to satisfies g.Expr<g.Prim<"int8">, "t.to">
	true satisfies 0 extends 1 & typeof t.to ? never : true
	return r.atom(targets.bind({}), { to: t.to }).project({ to: t.to })
})

export const bareVars = g.query("bareVars", L).rule((r) => {
	// @ts-expect-error a bare query is no source: bind it
	r.vars({ t: targets })
	// @ts-expect-error nor an ordered one
	r.vars({ t: ordered })
	// @ts-expect-error nor one of parameters
	r.vars({ t: fromNode })
	// @ts-expect-error a source of a lost type is none
	r.vars({ t: lost })
	const { e } = r.vars({ e: Edge })
	return r.atom(Edge, { from: e.from, to: e.to }).project({ to: e.to })
})

export const bareAtom = g.query("bareAtom", L).rule((r) => {
	const { e } = r.vars({ e: Edge })
	// @ts-expect-error a bare query is no atom's source
	r.atom(targets, { to: e.to })
	// @ts-expect-error a source of a lost type is none
	r.atom(lost, { to: e.to })
	// @ts-expect-error nor one of a lost heading
	r.atom(lostHeading, { to: e.to })
	return r.atom(Edge, { from: e.from, to: e.to }).project({ to: e.to })
})

export const bareJoins = g.query("bareJoins", L).rule((r) => {
	const { e } = r.vars({ e: Edge })
	// @ts-expect-error a bare query is no antijoin's source
	r.antijoin(targets, { to: e.to })
	// @ts-expect-error nor a semijoin's
	r.semijoin(targets, { to: e.to })
	// @ts-expect-error a source of a lost type is none
	r.antijoin(lost, { to: e.to })
	// @ts-expect-error nor one of a lost heading
	r.semijoin(lostHeading, { to: e.to })
	return r.atom(Edge, { from: e.from, to: e.to }).project({ to: e.to })
})
