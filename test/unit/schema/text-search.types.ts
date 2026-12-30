/**
 * Text search types and helpers, held by the type checker: `g.search(cfg)` and `g.textDocument(cfg, text)` carry
 * `cfg` in their tag so mismatched configurations in `g.computed` are refused at type-check time, search predicates
 * and rankers accept either configuration, `g.tuplesOf` omits computed search documents, and equality/ordering refuse
 * search documents.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Title = g.refinement("Title", g.str.bytes(200))

const Article = g.relation(
	"Article",
	g.withComputed(
		{
			body: g.str.any,
			id: g.int8,
			title: Title
		},
		(r) => ({
			searchEnglish: g.computed(
				g.search("english"),
				g.textDocument("english", g.concat(r.title, g.concat(" ", r.body)))
			),
			searchSimple: g.computed(g.search("simple"), g.textDocument("simple", r.title))
		})
	),
	(a) => [a.id]
)

const Docs = g.schema("Docs", [Article], [])

const searchEnglishQuery = g
	.query("searchEnglishQuery", Docs)
	.params({ q: g.str.any })
	.rule((r, p) => {
		const { a } = r.vars({ a: Article })
		return r
			.atom(Article, {
				body: a.body,
				id: a.id,
				searchEnglish: a.searchEnglish,
				searchSimple: a.searchSimple,
				title: a.title
			})
			.select(g.websearchMatches(a.searchEnglish, p.q))
			.project({
				id: a.id,
				rank: g.websearchRank(a.searchEnglish, p.q),
				rankCd: g.websearchRankCd(a.searchEnglish, p.q),
				title: a.title
			})
	})
	.orderBy((h) => [g.desc(h.rank), g.asc(h.id)])
	.take(20)

const searchSimpleQuery = g
	.query("searchSimpleQuery", Docs)
	.params({ q: g.str.any })
	.rule((r, p) => {
		const { a } = r.vars({ a: Article })
		return r
			.atom(Article, {
				body: a.body,
				id: a.id,
				searchEnglish: a.searchEnglish,
				searchSimple: a.searchSimple,
				title: a.title
			})
			.select(g.plainMatches(a.searchSimple, p.q))
			.project({
				id: a.id,
				rank: g.plainRank(a.searchSimple, p.q),
				rankCd: g.plainRankCd(a.searchSimple, p.q)
			})
	})

const insertArticle = g
	.transition(Docs)
	.params({ rows: g.tuplesOf(Article) })
	.changes((u, p) => [u.insert(Article, p.rows)])

export const accepted = {
	Article,
	insertArticle,
	searchEnglishQuery,
	searchSimpleQuery
}

const mismatchedConfig = () =>
	g.withComputed({ body: g.str.any, id: g.int8 }, (r) => ({
		// @ts-expect-error search("english") cannot be filled by textDocument("simple", ...)
		doc: g.computed(g.search("english"), g.textDocument("simple", r.body))
	}))

const invalidConfig = () =>
	// @ts-expect-error only declared SearchConfiguration values ("simple" | "english") are admitted
	g.textDocument("french", "hello")

const nonTextInput = () =>
	// @ts-expect-error textDocument takes text, never int8
	g.textDocument("english", g.int8.of(1n))

const eqOnSearch = () =>
	g.query("eqOnSearch", Docs).rule((r) => {
		const { a } = r.vars({ a: Article })
		return (
			r
				.atom(Article, {
					body: a.body,
					id: a.id,
					searchEnglish: a.searchEnglish,
					searchSimple: a.searchSimple,
					title: a.title
				})
				// @ts-expect-error search documents have no value-identity equality
				.select(g.eq(a.searchEnglish, a.searchEnglish))
				.project({ id: a.id })
		)
	})

const compareOnSearch = () =>
	g.query("compareOnSearch", Docs).rule((r) => {
		const { a } = r.vars({ a: Article })
		return (
			r
				.atom(Article, {
					body: a.body,
					id: a.id,
					searchEnglish: a.searchEnglish,
					searchSimple: a.searchSimple,
					title: a.title
				})
				// @ts-expect-error search documents are not ordered
				.select(g.lt(a.searchEnglish, a.searchEnglish))
				.project({ id: a.id })
		)
	})

const matchesNonSearch = () =>
	// @ts-expect-error websearchMatches requires a search document, not plain text
	g.websearchMatches(g.str.any.of("hello"), "hello")

export const refused = {
	compareOnSearch,
	eqOnSearch,
	invalidConfig,
	matchesNonSearch,
	mismatchedConfig,
	nonTextInput
}
