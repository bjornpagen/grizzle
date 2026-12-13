/** What digest-seeks.test.ts reads: its space, each case's schema and program, and its installation. */

import { boolean, constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Crypto, Logic, Text, Type } from "#compiler/public/compute.ts"
import { generated, sha256, int4, numeric } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { servingWith } from "#test/support/unit/workload/install.fixtures.ts"

/**
 * How a case's read states its text equal to a value: a literal or a parameter its match binds the text to, an
 * equality (with a value of T's text's type or of another text type) or a membership its where states, an equality
 * with another match's text, one variable another match binds to its text, a negation's literal or parameter, or a
 * parameter it binds the text to through a query that delivers T's text, and its digest where T declares one; or, by
 * the digest's lineage (check/carry.ts), through queries that deliver T's text and never its digest: a parameter its
 * match of one such query binds the text to; a literal through one over a query that delivers both, as the ledger's
 * reads of a test part's submission mode do; one variable a match of S and a match of two such queries bind; one
 * variable bound to S's text of another type and to the text of a chain of two such queries over one that delivers
 * both, as pantry's law probes of a branch rule's target do; a negation's correlation of S's text with T's, or with
 * one such query's; and an equality with the text of a match of S that binds no column of it from outside.
 */
const forms = [
	"a literal",
	"a parameter",
	"an equality",
	"an equality of another text type",
	"a membership",
	"a joined text",
	"a shared variable",
	"a negated literal",
	"a negated parameter",
	"an imported text",
	"a carried parameter",
	"a carried literal",
	"a carried join",
	"a carried join of another text type",
	"a correlated negation",
	"a carried negation",
	"a joined text of a whole match",
	"a shared variable of a whole match",
	"a carried joined text of a whole match",
	"a carried shared variable of a whole match"
] as const

export type Form = (typeof forms)[number]

/**
 * A case: how its read binds T's text `t` by equality, whether T declares `t`'s digest `h`, and whether the read binds
 * T's key `k` besides, which reads one row.
 */
export interface DigestCase {
	readonly form: Form
	readonly digest: boolean
	readonly keyed: boolean
}

/**
 * A case of each form, sought by its digest half the time (T declares h, the read binds no key), refused a quarter (T
 * declares none) and read by its key a quarter: each form is a situation of the sought cases, so a kill of one form's
 * digest meets a case that must seek by it.
 */
export const digestCaseGen: Gen<DigestCase> = (source) => {
	const form = source.draw(element(forms))
	return source.draw(
		weighted<DigestCase>([
			[2, constant({ form, digest: true, keyed: false })],
			[1, constant({ form, digest: false, keyed: false })],
			[1, (inner) => ({ form, digest: inner.draw(boolean), keyed: true })]
		])
	)
}

/** A text of any length, which no B-tree entry holds, of code points below U+0300, so its ASCII case fold is proved in
 * NFC (check/nfc.ts). */
const Path = str.regex("^[\\u0001-\\u02ff]*$")

/** A text of another type than T's, which a parameter an equality with T's text compares is of. */
const Word = str.regex("^[a-z]{1,40}$")

/**
 * The case's schema: T(k, g, t) keyed by k, with `h = Crypto.sha256(t)` where the case declares the digest, beside a
 * generation of t that is no digest, `l = Text.lowerAscii(t)`, declared before it, and S(s, u, w) keyed by s, whose
 * text `u`, and `w` of another type, a joined read equates with T's; and `Copies`, a query of `Pairs` that delivers its
 * key, g and text, as pantry's testPartRows delivers a mode read from attributeValues, `Pairs` a query of T that
 * delivers those and T's digest where T declares one, as attributeValues delivers an attribute's value and digest.
 */
const digestSchemaOf = (c: DigestCase) => {
	const S = relation("S", { s: int4, u: Path, w: Word }, ["s"])
	if (c.digest) {
		const T = relation.generated("T", { k: int4, g: int4, t: Path }, ["k"], (row) => ({
			l: generated(Path, Text.lowerAscii(row.t)),
			h: generated(sha256, Crypto.sha256(row.t))
		}))
		const Digests = schema("DigestSeeks", [S, T], [])
		const Pairs = query(Digests).rule((r) => {
			const { k, g, t, h } = v(T, "t")
			return r.match(T, { k, g, t, h }).find({ k, g, t, h })
		})
		const Copies = query(Digests).rule((r) => {
			const { k, g, t } = v(Pairs, "pair")
			return r.match(Pairs, { k, g, t }).find({ k, g, t })
		})
		return { T, S, schema: Digests, Copies }
	}
	const T = relation("T", { k: int4, g: int4, t: Path }, ["k"])
	const Digests = schema("DigestSeeks", [S, T], [])
	const Pairs = query(Digests).rule((r) => {
		const { k, g, t } = v(T, "t")
		return r.match(T, { k, g, t }).find({ k, g, t })
	})
	const Copies = query(Digests).rule((r) => {
		const { k, g, t } = v(Pairs, "pair")
		return r.match(Pairs, { k, g, t }).find({ k, g, t })
	})
	return { T, S, schema: Digests, Copies }
}

/**
 * The other queries of T a carried form reads T's text through, none of which delivers its digest: `Texts`, of T,
 * delivering its key, g and its text; `Carried`, of `Texts`, delivering the same; and `Branches`, of `Copies`,
 * delivering the same, the chain pantry's branch rules read a target through (namingBranchRuleRows over
 * attributeValues, branchResolutionRows over namingBranchRuleRows).
 */
const carriersOf = ({ T, schema: Digests, Copies }: ReturnType<typeof digestSchemaOf>) => {
	const Texts = query(Digests).rule((r) => {
		const { k, g, t } = v(T, "t")
		return r.match(T, { k, g, t }).find({ k, g, t })
	})
	const Carried = query(Digests).rule((r) => {
		const { k, g, t } = v(Texts, "text")
		return r.match(Texts, { k, g, t }).find({ k, g, t })
	})
	const Branches = query(Digests).rule((r) => {
		const { k, g, t } = v(Copies, "copy")
		return r.match(Copies, { k, g, t }).find({ k, g, t })
	})
	return { Texts, Copies, Carried, Branches }
}

/** The case's one served read of T, binding T's text as its form states and its key where the case binds it. */
const programOf = (
	c: DigestCase & { readonly form: Exclude<Form, "an imported text"> },
	built: ReturnType<typeof digestSchemaOf>
) => {
	const { T, S, schema: Digests } = built
	const reads = query(Digests)
	const { Texts, Copies, Carried, Branches } = carriersOf(built)
	switch (c.form) {
		case "a carried parameter":
			return reads.rule((r) => {
				const { k, g } = v(Texts, "text")
				return r
					.match(Texts, { k: c.keyed ? param("k", int4) : k, g, t: param("t", Path) })
					.find({ g })
			})
		case "a carried literal":
			return reads.rule((r) => {
				const { k, g } = v(Copies, "copy")
				return r.match(Copies, { k: c.keyed ? param("k", int4) : k, g, t: "x" }).find({ g })
			})
		case "a carried join":
			return reads.rule((r) => {
				const { k, g } = v(Carried, "carried")
				const { u } = v(S, "s")
				return r
					.match(S, { s: param("s", int4), u })
					.match(Carried, { k: c.keyed ? param("k", int4) : k, g, t: u })
					.find({ g })
			})
		case "a carried join of another text type":
			return reads.rule((r) => {
				const { k, g } = v(Branches, "branch")
				const { w } = v(S, "s")
				return r
					.match(S, { s: param("s", int4), w })
					.match(Branches, { k: c.keyed ? param("k", int4) : k, g, t: w })
					.find({ g })
			})
		case "a correlated negation":
			return reads.rule((r) => {
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.where(r.not(T, c.keyed ? { k: s, t: u } : { g: s, t: u }))
					.find({ s })
			})
		case "a carried negation":
			return reads.rule((r) => {
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.where(r.not(Texts, c.keyed ? { k: s, t: u } : { g: s, t: u }))
					.find({ s })
			})
		case "a literal":
			return reads.rule((r) => {
				const { k, g } = v(T, "t")
				return r.match(T, { k: c.keyed ? param("k", int4) : k, g, t: "x" }).find({ g })
			})
		case "a parameter":
			return reads.rule((r) => {
				const { k, g } = v(T, "t")
				return r.match(T, { k: c.keyed ? param("k", int4) : k, g, t: param("t", Path) }).find({ g })
			})
		case "an equality":
			return reads.rule((r) => {
				const { k, g, t } = v(T, "t")
				return r
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.eq(t, param("t", Path)))
					.find({ g })
			})
		case "an equality of another text type":
			return reads.rule((r) => {
				const { k, g, t } = v(T, "t")
				return r
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.eq(t, param("t", Word)))
					.find({ g })
			})
		case "a membership":
			return reads.rule((r) => {
				const { k, g, t } = v(T, "t")
				return r
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.in(t, ["x", "y"]))
					.find({ g })
			})
		case "a joined text":
			return reads.rule((r) => {
				const { k, g, t } = v(T, "t")
				const { u } = v(S, "s")
				return r
					.match(S, { s: param("s", int4), u })
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.eq(t, u))
					.find({ g })
			})
		case "a joined text of a whole match":
			return reads.rule((r) => {
				const { k, g, t } = v(T, "t")
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.eq(t, u))
					.find({ g })
			})
		case "a shared variable of a whole match":
			return reads.rule((r) => {
				const { k, g } = v(T, "t")
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t: u })
					.find({ g, s })
			})
		case "a carried joined text of a whole match":
			return reads.rule((r) => {
				const { k, g, t } = v(Carried, "carried")
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.match(Carried, { k: c.keyed ? param("k", int4) : k, g, t })
					.where(Logic.eq(t, u))
					.find({ g })
			})
		case "a carried shared variable of a whole match":
			return reads.rule((r) => {
				const { k, g } = v(Carried, "carried")
				const { s, u } = v(S, "s")
				return r
					.match(S, { s, u })
					.match(Carried, { k: c.keyed ? param("k", int4) : k, g, t: u })
					.find({ g, s })
			})
		case "a shared variable":
			return reads.rule((r) => {
				const { k, g } = v(T, "t")
				const { u } = v(S, "s")
				return r
					.match(S, { s: param("s", int4), u })
					.match(T, { k: c.keyed ? param("k", int4) : k, g, t: u })
					.find({ g })
			})
		case "a negated literal":
		case "a negated parameter":
			return reads.rule((r) => {
				const { s, u } = v(S, "s")
				const t = c.form === "a negated literal" ? "x" : param("t", Path)
				return r
					.match(S, { s, u })
					.where(r.not(T, c.keyed ? { k: s, t } : { g: s, t }))
					.find({ s })
			})
	}
}

/**
 * The read of T's text through a query of T, `Texts`, which delivers T's text and, where T declares one, its digest
 * (Checker `digestColumns`): the read binds the query's text to a parameter, and its key where the case binds it.
 */
const importedRead = (c: DigestCase) => {
	const S = relation("S", { s: int4, u: Path }, ["s"])
	if (c.digest) {
		const T = relation.generated("T", { k: int4, g: int4, t: Path }, ["k"], (row) => ({
			l: generated(Path, Text.lowerAscii(row.t)),
			h: generated(sha256, Crypto.sha256(row.t))
		}))
		const Digests = schema("DigestSeeks", [S, T], [])
		const Texts = query(Digests).rule((r) => {
			const { k, g, t, h } = v(T, "t")
			return r.match(T, { k, g, t, h }).find({ k, g, t, h })
		})
		const read = query(Digests).rule((r) => {
			const { k, g } = v(Texts, "text")
			return r
				.match(Texts, { k: c.keyed ? param("k", int4) : k, g, t: param("t", Path) })
				.find({ g })
		})
		return servingWith(Digests, { read })
	}
	const T = relation("T", { k: int4, g: int4, t: Path }, ["k"])
	const Digests = schema("DigestSeeks", [S, T], [])
	const Texts = query(Digests).rule((r) => {
		const { k, g, t } = v(T, "t")
		return r.match(T, { k, g, t }).find({ k, g, t })
	})
	const read = query(Digests).rule((r) => {
		const { k, g } = v(Texts, "text")
		return r.match(Texts, { k: c.keyed ? param("k", int4) : k, g, t: param("t", Path) }).find({ g })
	})
	return servingWith(Digests, { read })
}

/** The installation of the case's schema with its read as the workload's one program. */
export const installDigestCase = (c: DigestCase) => {
	if (c.form === "an imported text") {
		return importedRead(c)
	}
	const built = digestSchemaOf(c)
	return servingWith(built.schema, { read: programOf({ ...c, form: c.form }, built) })
}

/** The key an attached case's child holds at its parent's field: T's, `k`, or U's, `(k, g)`, `g` a literal beside it. */
const attachedKeys = ["T's key", "U's key of two fields"] as const

export type AttachedKey = (typeof attachedKeys)[number]

/** What else an attached case's child matches: nothing, or O at a field the held match binds, no key prefix of O. */
const attachedBesides = ["alone", "beside a match no key prefix binds"] as const

export type AttachedBeside = (typeof attachedBesides)[number]

/**
 * How an attached case's child binds its relation's text by equality: a literal or a parameter its match binds it to,
 * or the text of a match of S(s, u), keyed by s and matched at s = 1, one variable its match and S's bind.
 */
const attachedTexts = ["a literal", "a parameter", "a keyed match's text"] as const

export type AttachedText = (typeof attachedTexts)[number]

/**
 * What the held relation's text is: of no byte bound and no digest, which no lookup of every parent's keys at once can
 * seek; of a byte bound, 64 bytes, which a B-tree entry holds; or of no byte bound with its digest `h` declared, which
 * such a lookup seeks by.
 */
const attachedKinds = ["of no byte bound", "of a byte bound", "with its digest"] as const

export type AttachedKind = (typeof attachedKinds)[number]

/** A case: the key the child holds at its parent's field, what it matches beside, how it binds the text, and the text. */
export interface AttachedCase {
	readonly key: AttachedKey
	readonly beside: AttachedBeside
	readonly text: AttachedText
	readonly kind: AttachedKind
}

export const attachedCaseGen: Gen<AttachedCase> = (source) => ({
	key: source.draw(element(attachedKeys)),
	beside: source.draw(element(attachedBesides)),
	text: source.draw(element(attachedTexts)),
	kind: source.draw(element(attachedKinds))
})

/** A text of at most 64 bytes, which a B-tree entry holds. */
const Bounded = str.and(str.bytes(64), Path)

/**
 * The installation serving every P with its child attached at P's key `p`: T(k, g, t) keyed by k, or U(k, g, m, t) keyed
 * by (k, g), matched at k = p, its text `t` of the case's kind equal to the case's value, U at g = 0, with `h =
 * Crypto.sha256(t)` where the case declares the digest; beside it, where the case draws one, O(o, n) keyed by o, matched
 * at n equal to the held match's `g` (T's) or `m` (U's). The child finds that value as a number and its rows' count, a
 * computed output and an aggregate, so its query is derived fenced apart from its correlation with the parent, which
 * reads it at the key's field (fz14's public read).
 */
export const installAttachedCase = (c: AttachedCase) => {
	const text = c.kind === "of a byte bound" ? Bounded : Path
	const digested = c.kind === "with its digest"
	const P = relation("P", { p: int4 }, ["p"])
	const T = digested
		? relation.generated("T", { k: int4, g: int4, t: text }, ["k"], (row) => ({
				h: generated(sha256, Crypto.sha256(row.t))
			}))
		: relation("T", { k: int4, g: int4, t: text }, ["k"])
	const U = digested
		? relation.generated("U", { k: int4, g: int4, m: int4, t: text }, ["k", "g"], (row) => ({
				h: generated(sha256, Crypto.sha256(row.t))
			}))
		: relation("U", { k: int4, g: int4, m: int4, t: text }, ["k", "g"])
	const O = relation("O", { o: int4, n: int4 }, ["o"])
	const S = relation("S", { s: int4, u: text }, ["s"])
	const Keys = schema("AttachedKeys", [P, T, U, O, S], [])
	const read = query(Keys)
		.rule((r) => {
			const { p } = v(P, "p")
			return r.match(P, { p }).find({ p })
		})
		.attach(
			"child",
			(head) =>
				query(Keys).rule((r) => {
					const { u } = v(S, "s")
					const value =
						c.text === "a literal" ? "x" : c.text === "a parameter" ? param("t", text) : u
					const { g } = v(T, "t")
					const { o } = v(O, "o")
					const matched =
						c.key === "T's key"
							? r.match(T, { k: head.p, g, t: value })
							: r.match(U, { k: head.p, g: 0, m: g, t: value })
					const held = c.text === "a keyed match's text" ? matched.match(S, { s: 1, u }) : matched
					return (c.beside === "alone" ? held : held.match(O, { o, n: g })).find({
						v: Type.cast(g, numeric),
						c: r.count()
					})
				}),
			"array"
		)
	return servingWith(Keys, { read })
}
