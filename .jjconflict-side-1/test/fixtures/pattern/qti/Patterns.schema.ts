/**
 * QTI's caller patterns (v1 Text.patternParam and Text.matches): a read of the documents whose title a caller's pattern
 * matches, case-insensitive and dot-all, and a write tagging the documents a caller's pattern matches, its pattern
 * admitted before its first statement.
 */

import * as g from "@bjornpagen/grizzle/schema"

/** Any text of at most `bytes` bytes. */
const within = (bytes: number) => g.str.matchingWithin(g.regexDotAll("^.*$"), bytes)

export const Doc = g.relation("PatternDoc", { id: g.int8, title: within(64) }, (d) => [d.id])
export const Tag = g.relation("PatternTag", { id: g.int8, tag: within(16) }, (t) => [t.id, t.tag])
export const Patterns = g.schema("Patterns", [Doc, Tag], [])

/** Each document whose title the caller's pattern matches, case-insensitive (`.` stops at a line break). */
export const titled = g
	.query("titled", Patterns)
	.scans(Doc)
	.params({ like: g.pattern("i") })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, title: d.title })
			.select(g.matches(d.title, p.like))
			.project({ id: d.id })
	})

/** Each document whose title the caller's pattern matches, case-insensitive and dot-all. */
export const titledAcross = g
	.query("titledAcross", Patterns)
	.scans(Doc)
	.params({ like: g.pattern("i", "s") })
	.rule((r, p) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, title: d.title })
			.select(g.matches(d.title, p.like))
			.project({ id: d.id })
	})

/** Each tag of a document. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
export const tags = g.query("tags", Patterns).scans(Tag).rule((r) => {
	const { t } = r.vars({ t: Tag })
	return r.atom(Tag, { id: t.id, tag: t.tag }).project({ id: t.id, tag: t.tag })
})
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const tags = g
	.query("tags", Patterns)
	.scans(Tag)
	.rule((r) => {
		const { t } = r.vars({ t: Tag })
		return r.atom(Tag, { id: t.id, tag: t.tag }).project({ id: t.id, tag: t.tag })
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The documents. */
export const docsWrite = g.updateProgram(
	"docsWrite",
	Patterns,
	g.call,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	g.transition(Patterns).params({ docs: g.tuplesOf(Doc) }).changes((u, p) => [u.insert(Doc, p.docs)]),
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	g
		.transition(Patterns)
		.params({ docs: g.tuplesOf(Doc) })
		.changes((u, p) => [u.insert(Doc, p.docs)]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	[],
	[],
	() => []
)

/** The caller's tag on its document, where the document's title its pattern matches, case-insensitive. */
export const tagMatching = g.updateProgram(
	"tagMatching",
	Patterns,
	g.call,
	g
		.transition(Patterns)
		.params({ id: g.int8, like: g.pattern("i"), tag: within(16) })
		.changes((u) => [
			u.insert(Tag, (r, p) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, { id: p.id, title: d.title })
					.select(g.matches(d.title, p.like))
					.project({ id: p.id, tag: p.tag })
			})
		]),
	[],
	[],
	() => []
)

const reads = [Doc, Tag, titled, titledAcross, tags] as const

export const patterns_app_reader = g.principal(
	"patterns_app_reader",
	Patterns,
	[],
	[...reads],
	[docsWrite, tagMatching],
	[],
	[],
	[g.policy(Doc, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
export const patterns_app = g.loginRole("patterns_app", Patterns, [patterns_app_reader], 8, 10_000)
