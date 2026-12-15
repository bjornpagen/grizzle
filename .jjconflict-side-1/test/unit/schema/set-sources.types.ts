/**
 * A rule's set-returning builtins (r.rest, r.split, r.splitLast, r.tokens, r.series), held by the type checker: each
 * `accepted` read's heading is its builtin's PostgreSQL row type (a place `at` an int8, a piece of text a text), and
 * each `@ts-expect-error` an argument of the wrong type, an empty separator, or a read of a builtin's result at another
 * type, which tsc must refuse (an unused directive is itself an error, so a signature that loosens fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Line = g.relation(
	"SetTypesLine",
	{ id: g.int8, text: g.str.any, low: g.int8, small: g.int4, flag: g.bool },
	(f) => [f.id]
)
const L = g.schema("SetTypes", [Line], [])

type I8 = g.Prim<"int8">
type T = g.Prim<"text">

export const accepted = {
	rest: g.query("rest", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const rest = r.rest(f.text, "a")
		const { s } = r.vars({ s: rest })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(rest, { rest: s.rest }).project({ id: f.id, rest: s.rest })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(rest, { rest: s.rest })
			.project({ id: f.id, rest: s.rest })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly id: I8; readonly rest: T },
	split: g.query("split", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const split = r.split(f.text, ",")
		const { s } = r.vars({ s: split })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(split, { ...s }).project({ at: s.at, piece: s.piece })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(split, { ...s })
			.project({ at: s.at, piece: s.piece })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly at: I8; readonly piece: T },
	splitLast: g.query("splitLast", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const split = r.splitLast(f.text, "/")
		const { s } = r.vars({ s: split })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(split, { ...s }).project({ before: s.before, after: s.after })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(split, { ...s })
			.project({ before: s.before, after: s.after })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly before: T; readonly after: T },
	tokens: g.query("tokens", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const tokens = r.tokens(f.text)
		const { s } = r.vars({ s: tokens })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(tokens, { ...s }).project({ at: s.at, token: s.token })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(tokens, { ...s })
			.project({ at: s.at, token: s.token })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly at: I8; readonly token: T },
	series: g.query("series", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const series = r.series(f.low, 9n)
		const { s } = r.vars({ s: series })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(series, { at: s.at }).project({ at: s.at })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(series, { at: s.at })
			.project({ at: s.at })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly at: I8 },
	/** A rest with no binding, a filter: the rule's ids whose text starts with the prefix. */
	restAsFilter: g.query("restFilter", L).rule((r) => {
		const { f } = r.vars({ f: Line })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(r.rest(f.text, "a"), {}).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(r.rest(f.text, "a"), {})
			.project({ id: f.id })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}).tags satisfies { readonly id: I8 }
}

export const refused = {
	seriesOfTexts: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		// @ts-expect-error a series' ends are int8s, not texts
		const series = r.series(f.text, f.text)
		const { s } = r.vars({ s: series })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(series, { at: s.at }).project({ at: s.at })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(series, { at: s.at })
			.project({ at: s.at })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	seriesOfInt4: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		// @ts-expect-error a series' ends are int8s (generate_series(int8, int8)), not int4s
		const series = r.series(f.small, 9n)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(series, {}).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(series, {})
			.project({ id: f.id })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	restOfAnInt: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		// @ts-expect-error a rest's text is a text, not an int8
		const rest = r.rest(f.low, "a")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(rest, {}).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(rest, {})
			.project({ id: f.id })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	tokensOfABool: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		// @ts-expect-error tokens are of a text, not a boolean
		const tokens = r.tokens(f.flag)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(tokens, {}).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(tokens, {})
			.project({ id: f.id })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	emptySeparator: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		// @ts-expect-error a separator is one character, never the empty text
		const split = r.split(f.text, "")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(split, {}).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(split, {})
			.project({ id: f.id })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	pieceIsNoInt: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const split = r.split(f.text, ",")
		const { s } = r.vars({ s: split })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(Line, { ...f }).atom(split, { ...s }).project({ piece: s.piece })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return r
			.atom(Line, { ...f })
			.atom(split, { ...s })
			.project({ piece: s.piece })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})
		// @ts-expect-error a piece is a text
		.tags satisfies { readonly piece: I8 },
	noSuchAttribute: g.query("q", L).rule((r) => {
		const { f } = r.vars({ f: Line })
		const rest = r.rest(f.text, "a")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		// @ts-expect-error a rest's heading is {rest} alone
		return r.atom(Line, { ...f }).atom(rest, { piece: f.text }).project({ id: f.id })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		return (
			r
				.atom(Line, { ...f })
				// @ts-expect-error a rest's heading is {rest} alone
				.atom(rest, { piece: f.text })
				.project({ id: f.id })
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})
}
