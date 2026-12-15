/**
 * A caller pattern (`g.pattern`) held by the type checker: each `accepted` form types, and each `@ts-expect-error`
 * states one tsc must refuse (an unused directive is itself an error, so a form that loosens fails the typecheck). A
 * pattern is a parameter's type or a relation parameter's attribute's, matched by `g.matches` against a text; a text
 * is no pattern, and a pattern is never a relation's or a refinement's type, never compared and never projected.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Doc = g.relation("PatternDoc", { id: g.int8, title: g.str.any }, (d) => [d.id])
const L = g.schema("Patterns", [Doc], [])

const titled = g
	.query("titled", L)
	.params({ like: g.pattern("i"), clauses: g.relationParam({ title: g.pattern("i", "s") }) })
	.rule((r, p) => {
		const { d, c } = r.vars({ d: Doc, c: p.clauses })
		return r
			.atom(Doc, { id: d.id, title: d.title })
			.atom(p.clauses, { title: c.title })
			.select(g.and(g.matches(d.title, p.like), g.matches(d.title, c.title)))
			.project({ id: d.id })
	})

const constant = g.query("constant", L).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return r
		.atom(Doc, { id: d.id, title: d.title })
		.select(g.matches(d.title, g.pattern().of("^a.c$")))
		.project({ id: d.id })
})

const textAsPattern = g
	.query("textAsPattern", L)
	.params({ like: g.str.any })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return (
			r
				.atom(Doc, { id: d.id, title: d.title })
				// @ts-expect-error a text is no pattern: a pattern is a g.pattern term
				.select(g.matches(d.title, p.like))
				.project({ id: d.id })
		)
	})

const hostAsPattern = g.query("hostAsPattern", L).rule((r) => {
	const { d } = r.vars({ d: Doc })
	return (
		r
			.atom(Doc, { id: d.id, title: d.title })
			// @ts-expect-error a JavaScript string is no pattern: its literal is g.pattern(...).of(source)
			.select(g.matches(d.title, "^a"))
			.project({ id: d.id })
	)
})

const compared = g
	.query("compared", L)
	.params({ a: g.pattern(), b: g.pattern() })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return (
			r
				.atom(Doc, { id: d.id, title: d.title })
				// @ts-expect-error a pattern is never compared
				.select(g.eq(p.a, p.b))
				.project({ id: d.id })
		)
	})

const projected = g
	.query("projected", L)
	.params({ like: g.pattern() })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return (
			r
				.atom(Doc, { id: d.id, title: d.title })
				// @ts-expect-error a pattern is never projected
				.project({ id: d.id, like: p.like })
		)
	})

// @ts-expect-error a pattern is never stored
const stored = g.relation("PatternStored", { id: g.int8, like: g.pattern() }, (s) => [s.id])

// @ts-expect-error a pattern is no refinement's base
const refined = g.refinement("PatternRefined", g.pattern("i"))

// @ts-expect-error a pattern's flags are i and s alone
const unicode = g.pattern("u")

export const accepted = [titled, constant] as const
export const refused = [
	textAsPattern,
	hostAsPattern,
	compared,
	projected,
	stored,
	refined,
	unicode
] as const
