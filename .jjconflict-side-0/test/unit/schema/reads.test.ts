/**
 * The read forms past a union of rules, as the description holds them: a nearest search names the attribute it ranks
 * by and its count, and a page its orderings and form, each over its input read; an attribute its read's heading lacks
 * is refused where the search or the page is built.
 *
 * Oracle: the specification, desc.ts's RelationExpr `nearest` and `page` nodes and query.ts's Nested stage.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["a nearest search", "a bidirectional page", "an attribute of another read"] as const
type Case = (typeof cases)[number]

const Doc = g.relation("Doc", { id: g.int8, embedding: g.vector(3) }, (d) => [d.id])
const L = g.schema("ReadForms", [Doc], [])
const probe = g.typed(g.vector(3), "[1,2,3]")

const docs = () =>
	g.query("docs", L).rule((r) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { id: d.id, embedding: d.embedding })
			.project({ id: d.id, distance: g.cosineDistance(d.embedding, probe) })
	})

const reads: Readonly<Record<Case, () => unknown>> = {
	"a nearest search": () => docs().nearest((h) => h.distance, 5),
	"a bidirectional page": () =>
		docs().page((h) => [g.asc(h.distance), g.desc(h.id)], g.bidirectional),
	"an attribute of another read": () =>
		// @ts-expect-error a search ranks by its own read's attribute; another read's is refused when built too
		docs().nearest(() => Doc.row.embedding, 5)
}

/** The query's body with its rules elided: each stage past them, innermost last. */
type Stage =
	| { readonly kind: "nearest"; readonly by: string; readonly count: D.Count }
	| { readonly kind: "page"; readonly by: ReadonlyArray<D.Ordering>; readonly form: string }

const expected: Readonly<Record<Exclude<Case, "an attribute of another read">, Stage>> = {
	"a nearest search": { kind: "nearest", by: "distance", count: { kind: "literal", count: 5 } },
	"a bidirectional page": {
		kind: "page",
		by: [
			{ attribute: "distance", direction: "asc" },
			{ attribute: "id", direction: "desc" }
		],
		form: "bidirectional"
	}
}

const stageOf = (body: D.RelationExpr): Option.Option<Stage> => {
	switch (body.kind) {
		case "nearest":
			return body.input.kind === "rules"
				? Option.some({ kind: "nearest", by: body.by, count: body.count })
				: Option.none()
		case "page":
			return body.input.kind === "rules"
				? Option.some({ kind: "page", by: body.by, form: body.form })
				: Option.none()
		case "rules":
		case "values":
		case "recursive":
		case "nest":
		case "order":
		case "take":
			return Option.none()
	}
}

const describe = (c: Case) => describeExports({ L, read: reads[c]() })

const describeExports = (exports: Readonly<Record<string, unknown>>) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries(exports), ([name, value]) => ({
			module: "reads.schema.ts",
			export: name,
			value
		}))
	)

export const aSearchOrAPageIsDescribedOverItsReadByItsOwnAttributes = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = describe(c)
				if (c === "an attribute of another read") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) => r.code === "GZ0103" && r.message === "the result has no attribute embedding"
							),
						"a search over another read's attribute is refused GZ0103"
					)
					return
				}
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				assert.deepEqual(stageOf(query.body), Option.some(expected[c]), "the stage over its rules")
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's nearest and page nodes, query.ts's Nested stage"
		},
		box: "a nearest search, a bidirectional page, and a search over another read's attribute",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/query.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "...notInHeading(e.tags, [attribute], span)",
				replacement: "",
=======
				original: '...(attribute === "" ? [] : notInHeading(e.tags, [attribute], span))',
				replacement: "...[]",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: '...(attribute === "" ? [] : notInHeading(e.tags, [attribute], span))',
				replacement: "...[]",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: '...(attribute === "" ? [] : notInHeading(e.tags, [attribute], span))',
				replacement: "...[]",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A search ranks by an attribute its read lacks, which the engine meets as an internal error."
			},
			{
				file: "packages/schema/src/query.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: 'l.spanned({ kind: "page", input, by, form: form.pageForm }, span)',
				replacement: 'l.spanned({ kind: "page", input, by, form: "keyset" as const }, span)',
=======
				original: 'l.spanned({ kind: "page", input, by: by.value, form: pageForm.value }, span)',
				replacement:
					'l.spanned({ kind: "page", input, by: by.value, form: "keyset" as const }, span)',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: 'l.spanned({ kind: "page", input, by: by.value, form: pageForm.value }, span)',
				replacement:
					'l.spanned({ kind: "page", input, by: by.value, form: "keyset" as const }, span)',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: 'l.spanned({ kind: "page", input, by: by.value, form: pageForm.value }, span)',
				replacement:
					'l.spanned({ kind: "page", input, by: by.value, form: "keyset" as const }, span)',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A page's form is dropped: every page reads as a keyset."
			},
			{
				file: "packages/schema/src/query.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original:
					'l.spanned({ kind: "nearest", input, by: attribute, count: countOf(count) }, span)',
				replacement: 'l.spanned({ kind: "take", input, count: countOf(count) }, span)',
=======
				original: 'l.spanned({ kind: "nearest", input, by: attribute, count: n.value }, span)',
				replacement: 'l.spanned({ kind: "take", input, count: n.value }, span)',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: 'l.spanned({ kind: "nearest", input, by: attribute, count: n.value }, span)',
				replacement: 'l.spanned({ kind: "take", input, count: n.value }, span)',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: 'l.spanned({ kind: "nearest", input, by: attribute, count: n.value }, span)',
				replacement: 'l.spanned({ kind: "take", input, count: n.value }, span)',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A search lowers as a take: its result is the first k in the canonical order, not the nearest."
			}
		]
	}
)

const sourceCases = [
	"a bound query",
	"a bound query no module exports",
	"a bound query lacking its parameter",
	"a filter driver",
	"a relation parameter of another heading",
	"a recursive rule",
	"a recursive rule's arms of two headings"
] as const
type SourceCase = (typeof sourceCases)[number]

const Edge = g.relation("Edge", { from: g.int8, to: g.int8 }, (e) => [e.from, e.to])
const Walks = g.schema("Walks", [Edge], [])

/** The nodes one edge from `node`. */
const neighboursOf = () =>
	g
		.query("neighbours", Walks)
		.params({ node: g.int8 })
		.rule((r, p) => {
			const { e } = r.vars({ e: Edge })
			return r.atom(Edge, { from: p.node, to: e.to }).project({ to: e.to })
		})

/** Each edge's source with the nodes one hop past its target, the hop read through the bound query. */
const twoHopsOver = (q: ReturnType<typeof neighboursOf>) =>
	g.query("twoHops", Walks).rule((r) => {
		const { e } = r.vars({ e: Edge })
		const { h } = r.vars({ h: q.bind({ node: e.to }) })
		return r
			.atom(Edge, { from: e.from, to: e.to })
			.atom(q.bind({ node: e.to }), { to: h.to })
			.project({ from: e.from, to: h.to })
	})

const neighbours = neighboursOf()

/** The transitive closure of Edge, its inductive arm projecting `extra` beside the heading where asked. */
const reachableOf = (extra: boolean) =>
	g.query("reachable", Walks).recursiveRule({
		base: [
			(r) => {
				const { e } = r.vars({ e: Edge })
				return r.atom(Edge, { from: e.from, to: e.to }).project({ from: e.from, to: e.to })
			}
		],
		inductive: [
			(r, _, self) => {
				const { w } = r.vars({ w: self })
				const { e } = r.vars({ e: Edge })
				const atoms = r.atom(self, { from: w.from, to: w.to }).atom(Edge, { from: w.to, to: e.to })
				return extra
					? atoms.project({ from: w.from, to: e.to, via: w.to })
					: atoms.project({ from: w.from, to: e.to })
			}
		]
	})

/** A filter driver's callee: the pairs its caller sends (v1 QTI's ownerMeets over `clauses`). */
const sentPairs = g
	.query("sentPairs", Walks)
	.params({ given: g.relationParam({ from: g.int8, to: g.int8 }) })
	.rule((r, p) => {
		const { s } = r.vars({ s: p.given })
		return r.atom(p.given, { from: s.from, to: s.to }).project({ from: s.from, to: s.to })
	})

/** Its reader, binding the callee's relation parameter to its own (`sentPairs.bind({ given: p.mine })`). */
const drivenBy = (heading: "same" | "other") =>
	heading === "same"
		? g
				.query("driven", Walks)
				.params({ mine: g.relationParam({ from: g.int8, to: g.int8 }) })
				.rule((r, p) => {
					const bound = sentPairs.bind({ given: p.mine })
					const { s } = r.vars({ s: bound })
					return r.atom(bound, { from: s.from, to: s.to }).project({ from: s.from })
				})
		: g
				.query("driven", Walks)
				.params({ mine: g.relationParam({ from: g.int8, to: g.int4 }) })
				.rule((r, p) => {
					// @ts-expect-error sentPairs's given is of { from: int8, to: int8 }: refused when built too
					const bound = sentPairs.bind({ given: p.mine })
					const { s } = r.vars({ s: bound })
					return r.atom(bound, { from: s.from }).project({ from: s.from })
				})
const sourceExports: Readonly<Record<SourceCase, () => Readonly<Record<string, unknown>>>> = {
	"a bound query": () => ({ Walks, neighbours, twoHops: twoHopsOver(neighbours) }),
	"a bound query no module exports": () => ({ Walks, twoHops: twoHopsOver(neighboursOf()) }),
	"a bound query lacking its parameter": () => ({
		Walks,
		neighbours,
		lacking: g.query("lacking", Walks).rule((r) => {
			const { h } = r.vars({ h: neighbours.bind({ node: g.int8.of(1n) }) })
			// @ts-expect-error neighbours takes node: refused when built too
			return r.atom(neighbours.bind({}), { to: h.to }).project({ to: h.to })
		})
	}),
	"a filter driver": () => ({ Walks, sentPairs, driven: drivenBy("same") }),
	"a relation parameter of another heading": () => ({
		Walks,
		sentPairs,
		driven: drivenBy("other")
	}),
	"a recursive rule": () => ({ Walks, reachable: reachableOf(false) }),
	"a recursive rule's arms of two headings": () => ({ Walks, reachable: reachableOf(true) })
}

/** A rule's atoms' sources, an arm of a read's rules. */
const sourcesOf = (rule: D.Rule): ReadonlyArray<D.Source> => Arr.map(rule.atoms, (a) => a.source)

/** What a read's body states of its sources: each arm's, and a recursion's heading. */
const shapeOf = (body: D.RelationExpr): unknown => {
	switch (body.kind) {
		case "rules":
			return { rules: Arr.map(body.arms, sourcesOf) }
		case "recursive":
			return {
				heading: Arr.map(body.heading, (a) => a.name),
				base: Arr.map(body.base, sourcesOf),
				inductive: Arr.map(body.inductive, sourcesOf)
			}
		case "values":
		case "nest":
		case "order":
		case "take":
		case "nearest":
		case "page":
			return body.kind
	}
}

const edge: D.Source = { kind: "relation", name: "Edge" }

type SourceOutcome =
	| { readonly kind: "described"; readonly query: string; readonly shape: unknown }
	| { readonly kind: "refused"; readonly code: string; readonly message: string }

const sourceOutcomes: Readonly<Record<SourceCase, SourceOutcome>> = {
	"a bound query": {
		kind: "described",
		query: "twoHops",
		shape: {
			rules: [
				[
					edge,
					{
						kind: "query",
						name: "neighbours",
						bind: [{ name: "node", value: { kind: "attribute", atom: 0, attribute: "to" } }],
						rows: []
					}
				]
			]
		}
	},
	"a bound query no module exports": {
		kind: "refused",
		code: "GZ0105",
		message: "query neighbours is referenced but no schema module exports it"
	},
	"a bound query lacking its parameter": {
		kind: "refused",
		code: "GZ0103",
		message: "the bound query neighbours lacks its parameter node"
	},
	"a filter driver": {
		kind: "described",
		query: "driven",
		shape: {
			rules: [
				[
					{
						kind: "query",
						name: "sentPairs",
						bind: [],
						rows: [
							{
								name: "given",
								value: {
									kind: "rules",
									arms: [
										{
											atoms: [{ source: { kind: "relationParam", name: "mine" }, bindings: [] }],
											selection: [],
											projection: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
												{ name: "from", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "from" } } },
												{ name: "to", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "to" } } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
												{
													name: "from",
													head: {
														kind: "term",
														value: { kind: "attribute", atom: 0, attribute: "from" }
													}
												},
												{
													name: "to",
													head: {
														kind: "term",
														value: { kind: "attribute", atom: 0, attribute: "to" }
													}
												}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
											]
										}
									]
								}
							}
						]
					}
				]
			]
		}
	},
	"a relation parameter of another heading": {
		kind: "refused",
		code: "GZ0103",
		message: "the bound query sentPairs's relation parameter given is of another heading than mine"
	},
	"a recursive rule": {
		kind: "described",
		query: "reachable",
		shape: { heading: ["from", "to"], base: [[edge]], inductive: [[{ kind: "self" }, edge]] }
	},
	"a recursive rule's arms of two headings": {
		kind: "refused",
		code: "GZ0103",
		message: `a recursive rule's arms project one heading: ["from","to","via"] beside ["from","to"]`
	}
}

export const aBoundQueryOrARecursiveRuleIsDescribedAsTheSourcesItsAtomsRead = property.exhaust(
	finite((source) => source.draw(element(sourceCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: SourceCase) =>
			Effect.sync(() => {
				const described = describeExports(sourceExports[c]())
				const outcome = sourceOutcomes[c]
				if (outcome.kind === "refused") {
					assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) => r.code === outcome.code && r.message === outcome.message
							),
						`${c} is refused ${outcome.code}: ${outcome.message}`
					)
					return
				}
				assert.ok(described.kind !== "refused", `${c} is described`)
				const queries = Arr.flatMap(described.inputs, (i) =>
					Arr.flatMap(i.description.schemas, (s) => s.queries)
				)
				const query = Option.getOrElse(
					Arr.findFirst(queries, (q) => q.name === outcome.query),
					() => assert.fail(`the query ${outcome.query}`)
				)
				assert.deepEqual(shapeOf(query.body), outcome.shape, "the sources its atoms read")
			}),
		oracle: {
			kind: "specification",
			name: "desc.ts's Source query and self and RelationExpr recursive, program.ts Bindable, query.ts recursiveOf"
		},
		box: "a bound query (exported, unexported, lacking a parameter) and a recursive rule (one heading, two)",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "bind: scalars.map(([p, t]) => ({ name: p, value: t.expr(l) })),",
				replacement: "bind: [],",
				why: "A bound query's arguments are dropped: it reads every tuple of the query, its parameters unbound."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "rows: rows.flatMap(([p, r]) => wholeRows(p, r.source(l), r.heading))",
				replacement: "rows: []",
				why: "A filter driver's relation parameter is dropped: its bound query reads no rows of the reader's."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "name: l.ref(program),",
				replacement: "name,",
				why: "A bound query names its query by a string: one no module exports is described, and refused by the engine alone."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "`the bound query ${name} lacks its parameter ${p}`",
				replacement: "`the bound query ${name} lacks its parameter`",
				why: "A missing parameter's refusal names no parameter."
			},
			{
				file: "packages/schema/src/query.ts",
				original:
					"const inner: ReadScope<P> = { terms: scope.terms, allowed: [...scope.allowed, owner] }",
				replacement: "const inner: ReadScope<P> = { terms: scope.terms, allowed: scope.allowed }",
				why: "An inductive arm may not read its own tuples: every recursion is refused as a foreign context."
			},
			{
				file: "packages/schema/src/query.ts",
				original: "attributeNames(a.tags) !== names,",
				replacement: "false,",
				why: "An arm projecting another heading is described, which the engine meets as rules of two headings."
			}
		]
	}
)
