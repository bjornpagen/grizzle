/**
 * Reads of each set-returning builtin over one relation's texts and integers (test/pg/cli/set-sources.test.ts): a rest
 * read and a rest as a filter, a split at the last separator, a split into pieces, a token split and a series.
 */

import * as g from "@bjornpagen/grizzle/schema"

export const Line = g.relation(
	"Line",
	{ id: g.int8, text: g.str.any, low: g.int8, high: g.int8 },
	(l) => [l.id]
)

/** Each line's integers from its low to the least of its high and 99, a derived relation over a series (metis's
 * ScoreInstant's shape: a series over a provider's terms, keyed by the provider's key and the place). */
export const LineSteps = g.derivedRelationKeyed(
	"LineSteps",
	(r) => {
		const { l } = r.vars({ l: Line })
		const range = r.series(l.low, g.least(l.high, 99n))
		const { s } = r.vars({ s: range })
		return r
			.atom(Line, { id: l.id, low: l.low, high: l.high })
			.atom(range, { at: s.at })
			.project({ id: l.id, at: s.at })
	},
	(h) => [h.id, h.at]
)

export const Lines = g.schema("Lines", [Line, LineSteps], [])

/** The derived relation's rows, read by a program: its body unfolded, the series' FROM item with it. */
export const steps = g.query("steps", Lines).scans(Line).rule((r) => {
	const { d } = r.vars({ d: LineSteps })
	return r.atom(LineSteps, { id: d.id, at: d.at }).project({ id: d.id, at: d.at })
})

/** Each line's text past the prefix `a/`, where it starts with it. */
export const rests = g.query("rests", Lines).scans(Line).rule((r) => {
	const { l } = r.vars({ l: Line })
	const rest = r.rest(l.text, "a/")
	const { s } = r.vars({ s: rest })
	return r.atom(Line, { id: l.id, text: l.text }).atom(rest, { rest: s.rest }).project({ id: l.id, rest: s.rest })
})

/** The lines whose text starts with the parameter `prefix`: a rest bound to nothing, a filter. */
export const startingWith = g
	.query("startingWith", Lines)
	.scans(Line)
	.params({ prefix: g.str.any })
	.rule((r, p) => {
		const { l } = r.vars({ l: Line })
		return r.atom(Line, { id: l.id, text: l.text }).atom(r.rest(l.text, p.prefix), {}).project({ id: l.id })
	})

/** Each line's text split at its last `/`, where it holds one. */
export const halves = g.query("halves", Lines).scans(Line).rule((r) => {
	const { l } = r.vars({ l: Line })
	const split = r.splitLast(l.text, "/")
	const { s } = r.vars({ s: split })
	return r
		.atom(Line, { id: l.id, text: l.text })
		.atom(split, { before: s.before, after: s.after })
		.project({ id: l.id, before: s.before, after: s.after })
})

/** Each line's pieces between its commas, each with its place. */
export const pieces = g.query("pieces", Lines).scans(Line).rule((r) => {
	const { l } = r.vars({ l: Line })
	const split = r.split(l.text, ",")
	const { s } = r.vars({ s: split })
	return r
		.atom(Line, { id: l.id, text: l.text })
		.atom(split, { at: s.at, piece: s.piece })
		.project({ id: l.id, at: s.at, piece: s.piece })
})

/** Each line's whitespace-separated tokens, each with its place. */
export const tokens = g.query("tokens", Lines).scans(Line).rule((r) => {
	const { l } = r.vars({ l: Line })
	const split = r.tokens(l.text)
	const { s } = r.vars({ s: split })
	return r
		.atom(Line, { id: l.id, text: l.text })
		.atom(split, { at: s.at, token: s.token })
		.project({ id: l.id, at: s.at, token: s.token })
})

/** Each integer from each line's low to its high. */
export const series = g.query("series", Lines).scans(Line).rule((r) => {
	const { l } = r.vars({ l: Line })
	const range = r.series(l.low, l.high)
	const { s } = r.vars({ s: range })
	return r
		.atom(Line, { id: l.id, low: l.low, high: l.high })
		.atom(range, { at: s.at })
		.project({ id: l.id, at: s.at })
})

export const reader = g.principal(
	"lines_reader",
	Lines,
	[],
	[Line, LineSteps, rests, startingWith, halves, pieces, tokens, series, steps],
	[],
	[],
	[]
)

export const readerLine = g.readPolicy(reader, Line, (l) => [l.id, l.text, l.low, l.high], g.allTuples)

export const readerLineSteps = g.readPolicy(reader, LineSteps, (s) => [s.id, s.at], g.allTuples)

/** The reader's login: its connections and its deadline. */
export const lines_app = g.loginRole("lines_app", Lines, [reader], 4, 10_000)
