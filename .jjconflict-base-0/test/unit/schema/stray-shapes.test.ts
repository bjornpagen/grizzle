/**
 * Shapes a JavaScript caller writes that tsc refuses (a codemod's output, a cast, plain JavaScript), each refused where
 * it was written with a typed refusal that names it, never a TypeError inside describe nor a description of them:
 * - `g.tuplesOf` of a value that is no relation (metis's `g.tuplesOf(Compile.requests)` over a member its root lacks,
 *   once "reading 'heading'"), and `g.keysOf` of a root's request relation, which has no key (once "reading 'some'");
 * - a query whose rule arms project different headings (qti-pie's LEDGER-NEXT repro, once described);
 * - an import whose attributes or key name a column its publication omits (metis's qtiTestItems without `start`,
 *   once GZ0904 "reading 'attribute'");
 * - an attribute of a relation or a relation parameter given a type's constructor uncalled (QTI-service's
 *   `at: g.transactionTime`, once GZ0920 "reading 'code'").
 *
 * Oracle: the specification, program.ts relationGiven, query.ts rulesOf, schema.ts attributesNamed's and value.ts headingRefusals's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"
import { Release } from "#test/unit/schema/fixtures/release-carved.schema.ts"

const cases = [
	"tuplesOf of undefined",
	"tuplesOf of a query",
	"keysOf of a cell",
	"keysOf of a request relation",
	"union arms of two headings",
	"import of an omitted attribute",
	"import keyed by an omitted attribute",
	"a bound query given a host literal",
	"an attribute given a type's constructor uncalled",
	"a relation parameter's attribute given a type's constructor uncalled",
	"a parameter given a relation",
	"a take given no count",
	"a page given no form",
	"an order given an attribute",
	"a nested relation given no cardinality",
	"a grant of undefined",
	"a grant to a principal's name",
	"a relation parameter of no heading",
	"a relation's attribute given undefined",
	"a read over a relation",
	"a rule not ended by its projection",
	"a recursive rule of no inductive arms",
	"an import of no definition",
	"a publication of undefined",
	"an order of an attribute its heading lacks",
	"a search ranked by an attribute its heading lacks",
	"a nested relation returning its read"
] as const
type Case = (typeof cases)[number]

/** What each case's refusal says, beside its code. */
const says: Readonly<Record<Case, readonly [string, string]>> = {
	"tuplesOf of undefined": ["GZ0102", "g.tuplesOf takes a relation, and was given undefined"],
	"tuplesOf of a query": [
		"GZ0102",
		"g.tuplesOf takes a relation, and was given an object that is no relation"
	],
	"keysOf of a cell": ["GZ0102", "g.keysOf takes a relation, and was given bigint"],
	"keysOf of a request relation": [
		"GZ0102",
		"g.keysOf takes a relation, and was given a relation of no key (a root's request relation)"
	],
	"union arms of two headings": [
		"GZ0103",
		`query q's arms project one heading: arm 2 projects ["a","b"] beside its first arm's ["a"]`
	],
	"import of an omitted attribute": ["GZ0103", "import Zone names start, which it does not hold"],
	"import keyed by an omitted attribute": [
		"GZ0103",
		"relation Zone's key names start, which it does not hold"
	],
	"a bound query given a host literal": [
		"GZ0102",
		"parameter floor of the bound query above is a bigint, no term"
	],
	"an attribute given a type's constructor uncalled": [
		"GZ0102",
		"attribute at of relation U is a function, no type"
	],
	"a relation parameter's attribute given a type's constructor uncalled": [
		"GZ0102",
		"attribute at of a relation parameter is a function, no type"
	],
	"a parameter given a relation": ["GZ0102", "parameter rows is an object, no parameter's type"],
	"a take given no count": ["GZ0102", "a take's count is undefined, no count"],
	"a page given no form": ["GZ0102", "a page's form is undefined, no form"],
	"an order given an attribute": ["GZ0102", "an order's terms are an object, no order"],
	"a nested relation given no cardinality": [
		"GZ0102",
		"a nested relation's cardinality is undefined, no cardinality"
	],
	"a grant of undefined": ["GZ0102", "g.grant takes a publication, and was given undefined"],
	"a grant to a principal's name": [
		"GZ0102",
		"g.grant takes a non-empty list of principals, and was given a string"
	],
	"a relation parameter of no heading": ["GZ0102", "a relation parameter is undefined, no heading"],
	"a relation's attribute given undefined": [
		"GZ0102",
		"attribute b of relation U is undefined, no type"
	],
	"a read over a relation": ["GZ0102", "query p reads an object over, which is no query"],
	"a rule not ended by its projection": [
		"GZ0102",
		"a rule's body returns an object, no projection"
	],
	"a recursive rule of no inductive arms": [
		"GZ0102",
		"a rule's body returns undefined, no projection"
	],
	"an import of no definition": ["GZ0102", "import Zone's definition is undefined, no definition"],
	"a publication of undefined": [
		"GZ0102",
		"publication pp takes a relation, and was given undefined"
	],
	"an order of an attribute its heading lacks": [
		"GZ0102",
		"g.asc or g.desc of no attribute of the heading"
	],
	"a search ranked by an attribute its heading lacks": [
		"GZ0102",
		"a nearest search ranks by undefined, no attribute"
	],
	"a nested relation returning its read": [
		"GZ0102",
		"the nested relation kids returns an object, no read"
	]
}

const T = g.relation("T", { a: g.int8, b: g.int8 }, (r) => [r.a])
const Base = g.schema("Probe", [T], [])

/** A function as a JavaScript caller calls it: of any argument (a method's parameter, which tsc reads bivariantly). */
type Untyped<R> = { call(given: unknown): R }["call"]

/** `g.import` as a JavaScript caller calls it: of any attributes and key. */
type UntypedImport<R> = {
	call(name: string, source: unknown, attributes: unknown, key: unknown): R
}["call"]
const untypedImport = <R>(f: UntypedImport<R>): UntypedImport<R> => f

/** A JavaScript caller's call of `f` on `given`, which tsc does not see. */
const untyped = <R>(f: Untyped<R>, given: unknown): R => f(given)

const listed = (exports: Readonly<Record<string, unknown>>) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries(exports), ([name, value]) => ({
			module: "probe.schema.ts",
			export: name,
			value
		}))
	)

/** The exports of an installation reading `T`'s tuples through a parameter of the given value's tuples. */
const paramExports = (c: Case): Readonly<Record<string, unknown>> => {
	const q = g.query("q", Base).rule((r) => {
		const { t } = r.vars({ t: T })
		return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a })
	})
	const param =
		c === "tuplesOf of undefined"
			? untyped(g.tuplesOf, undefined)
			: c === "tuplesOf of a query"
				? untyped(g.tuplesOf, q)
				: c === "keysOf of a request relation"
					? untyped(g.keysOf, Release.requests)
					: untyped(g.keysOf, 1n)
	const p = g
		.query("p", Base)
		.params({ rows: param })
		.rule((r) => {
			const { t } = r.vars({ t: T })
			return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a })
		})
	return { Base, p }
}

/** A query whose second arm projects `{ a, b }` beside its first's `{ a }`. */
const armsExports = (): Readonly<Record<string, unknown>> => {
	const first = g.query("q", Base).rule((r) => {
		const { t } = r.vars({ t: T })
		return r.atom(T, { a: t.a }).project({ a: t.a })
	})
	const q: unknown = Reflect.apply(first.rule, first, [
		(r: Parameters<Parameters<typeof first.rule>[0]>[0]) => {
			const { t } = r.vars({ t: T })
			return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a, b: t.b })
		}
	])
	return { Base, q }
}

/** Web importing Qti's publication of `{ id }` naming `start` in its attributes or its key alone. */
const importExports = (c: Case): Readonly<Record<string, unknown>> => {
	const Item = g.relation("Item", { id: g.int4, start: g.int4 }, (i) => [i.id])
	const items = g.publish("items", Item, (i) => [i.id])
	const Qti = g.schema("Qti", [Item], [items])
	const attributes = (p: object): ReadonlyArray<unknown> =>
		c === "import of an omitted attribute"
			? [Reflect.get(p, "id"), Reflect.get(p, "start")]
			: [Reflect.get(p, "id")]
	const key = (z: object): ReadonlyArray<unknown> => [Reflect.get(z, "start")]
	const Zone = untypedImport(g.import)(
		"Zone",
		{ publication: items, definition: g.pinnedDigest(Str.repeat(64)("0")) },
		attributes,
		c === "import of an omitted attribute"
			? (z: object): ReadonlyArray<unknown> => [Reflect.get(z, "id")]
			: key
	)
	const Web = g.schema("Web", [Zone], [])
	const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
	return { Qti, Web, visitor, itemsGrant: g.grant(items, [visitor]) }
}

/** A query reading `above` bound with a JavaScript bigint where its parameter's term goes. */
const bindExports = (): Readonly<Record<string, unknown>> => {
	const above = g
		.query("above", Base)
		.params({ floor: g.int8 })
		.rule((r, p) => {
			const { t } = r.vars({ t: T })
			return r.atom(T, { a: t.a }).select(g.gt(t.a, p.floor)).project({ a: t.a })
		})
	const bigint = untyped((x: never): g.Expr<g.Prim<"int8">, never> => x, 5n)
	const bound = above.bind({ floor: bigint })
	const reading = g.query("reading", Base).rule((r) => {
		const { t } = r.vars({ t: bound })
		return r.atom(bound, { a: t.a }).project({ a: t.a })
	})
	return { Base, above, reading }
}

/** `g.relation` as a JavaScript caller calls it: of any heading and key. */
type UntypedRelation<R> = {
	call(name: string, heading: unknown, key: (row: object) => ReadonlyArray<unknown>): R
}["call"]
const untypedRelation = <R>(f: UntypedRelation<R>): UntypedRelation<R> => f

/**
 * QTI-service's DocumentChange as the codemod left it: `at: g.transactionTime`, the transaction time's constructor
 * given uncalled where its type goes (once a refusal list holding undefined, "reading 'code'" inside describe), in a
 * relation's heading and in a relation parameter's.
 */
const uncalledExports = (c: Case): Readonly<Record<string, unknown>> => {
	const heading = { a: g.int8, at: g.transactionTime }
	if (c === "an attribute given a type's constructor uncalled") {
		const U = untypedRelation(g.relation)("U", heading, (u) => [Reflect.get(u, "a")])
		return { Probe: g.schema("Probe", [T, U], []) }
	}
	const p = g
		.query("p", Base)
		.params({ rows: untyped(g.relationParam, heading) })
		.rule((r) => {
			const { t } = r.vars({ t: T })
			return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a })
		})
	return { Base, p }
}

/**
 * A query's stage given what is none of its arguments, as a codemod or plain JavaScript writes it (once each a
 * TypeError inside describe, GZ0920 "spec.type is not a function", "reading 'param'", "reading 'pageForm'",
 * "reading 'cardinality'", or a description of no order, GZ0001).
 */
const stageExports = (c: Case): Readonly<Record<string, unknown>> => {
	const q = () =>
		g.query("q", Base).rule((r) => {
			const { t } = r.vars({ t: T })
			return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a, b: t.b })
		})
	const read =
		c === "a parameter given a relation"
			? untyped(
					(rows: never) =>
						g
							.query("p", Base)
							.params({ rows })
							.rule((r) => {
								const { t } = r.vars({ t: T })
								return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a })
							}),
					T
				)
			: c === "a take given no count"
				? untyped(
						(count: never) =>
							q()
								.orderBy((h) => [g.asc(h.a)])
								.take(count),
						undefined
					)
				: c === "a page given no form"
					? untyped((form: never) => q().page((h) => [g.asc(h.a)], form), undefined)
					: c === "an order given an attribute"
						? q().orderBy((h) => untyped((terms: never) => terms, [h.a]))
						: untyped(
								(cardinality: never) =>
									q().nest(
										{
											kids: (child) =>
												child.rule((r) => {
													const { t } = r.vars({ t: T })
													return r.atom(T, { a: t.a, b: t.b }).project({ b: t.b })
												})
										},
										cardinality
									),
								undefined
							)
	return { Base, q: read }
}

/** Qti's items granted with no publication, or to a principal's name (once GZ0920 "reading 'decl'", "reading 'locus'"). */
const grantExports = (c: Case): Readonly<Record<string, unknown>> => {
	const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
	const items = g.publish("items", Item, (i) => [i.id])
	const Qti = g.schema("Qti", [Item], [items])
	const Zone = g.relation("Zone", { id: g.int4 }, (z) => [z.id])
	const Web = g.schema("Web", [Zone], [])
	const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
	const granted =
		c === "a grant of undefined"
			? untyped((publication: never) => g.grant(publication, [visitor]), undefined)
			: untyped((principals: never) => g.grant(items, principals), ["visitor"])
	return { Qti, Web, visitor, granted }
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const moduleCases = [
	"a relation parameter of no heading",
	"a relation's attribute given undefined",
	"a read over a relation",
	"a rule not ended by its projection",
	"a recursive rule of no inductive arms",
	"an import of no definition",
	"a publication of undefined",
	"an order of an attribute its heading lacks",
	"a search ranked by an attribute its heading lacks",
	"a nested relation returning its read"
] as const satisfies ReadonlyArray<Case>

/** A case a schema module's exports state. */
type ModuleCase = (typeof moduleCases)[number]

const isModuleCase = (c: Case): c is ModuleCase => Arr.some(moduleCases, (m) => m === c)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Each shape a schema module once failed to run on (GZ0904 "a schema module failed to run: TypeError ..."), refused
 * GZ0102 at its call instead: a heading of none, an attribute of none, a read over what is no query, a rule body
 * returning no projection, a recursive rule missing its inductive arms, an import of no definition, a publication of
 * no relation, an order or a search naming an attribute its heading lacks, a nested relation returning its read.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const moduleExports = (c: Case): Readonly<Record<string, unknown>> => {
=======
const moduleExports = (c: ModuleCase): Readonly<Record<string, unknown>> => {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const moduleExports = (c: ModuleCase): Readonly<Record<string, unknown>> => {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const moduleExports = (c: ModuleCase): Readonly<Record<string, unknown>> => {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const rule = (r: Parameters<Parameters<ReturnType<typeof g.query<"T">>["rule"]>[0]>[0]) => {
		const { t } = r.vars({ t: T })
		return r.atom(T, { a: t.a, b: t.b }).project({ a: t.a, b: t.b })
	}
	const q = () => g.query("q", Base).rule(rule)
	switch (c) {
		case "a relation parameter of no heading":
			return {
				Base,
				p: g
					.query("p", Base)
					.params({ rows: untyped((h: never) => g.relationParam(h), undefined) })
					.rule(rule)
			}
		case "a relation's attribute given undefined": {
			const U = untypedRelation(g.relation)("U", { a: g.int8, b: undefined }, (u) => [
				Reflect.get(u, "a")
			])
			return { Probe: g.schema("Probe", [T, U], []) }
		}
		case "a read over a relation":
			return {
				Base,
				p: untyped((served: never) => g.query("p", Base).over(served, {}).rule(rule), [T])
			}
		case "a rule not ended by its projection":
			return {
				Base,
				p: g.query("p", Base).rule((r) => {
					const { t } = r.vars({ t: T })
					return untyped((x: never) => x, r.atom(T, { a: t.a, b: t.b }))
				})
			}
		case "a recursive rule of no inductive arms":
			return {
				Base,
				p: untyped((arms: never) => g.query("p", Base).recursiveRule(arms), {
					base: [rule],
					rec: [rule]
				})
			}
		case "an import of no definition": {
			const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
			const items = g.publish("items", Item, (i) => [i.id])
			const Qti = g.schema("Qti", [Item], [items])
			const Zone = untypedImport(g.import)(
				"Zone",
				{ publication: items },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				(p: object): ReadonlyArray<unknown> => [Reflect.get(p, "id")],
				(z: object): ReadonlyArray<unknown> => [Reflect.get(z, "id")]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				(p: object): ReadonlyArray<unknown> => {
					const id: unknown = Reflect.get(p, "id")
					return [id]
				},
				(z: object): ReadonlyArray<unknown> => {
					const id: unknown = Reflect.get(z, "id")
					return [id]
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			)
			const Web = g.schema("Web", [Zone], [])
			const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
			return { Qti, Web, visitor, itemsGrant: g.grant(items, [visitor]) }
		}
		case "a publication of undefined": {
			const pp = untyped(
				(relation: never) =>
					g.publish(
						"pp",
						relation,
						untyped(
							(f: never) => f,
							() => []
						)
					),
				undefined
			)
			return { Probe: g.schema("Probe", [T], [pp]) }
		}
		case "an order of an attribute its heading lacks":
			return {
				Base,
				q: q().orderBy((h) => [g.asc(untyped((x: never) => x, Reflect.get(h, "typo")))])
			}
		case "a search ranked by an attribute its heading lacks":
			return { Base, q: q().nearest((h) => untyped((x: never) => x, Reflect.get(h, "typo")), 5) }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		default:
=======
		case "a nested relation returning its read":
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		case "a nested relation returning its read":
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		case "a nested relation returning its read":
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return {
				Base,
				q: q().nest({ kids: (child) => untyped((x: never) => x, child) }, g.many)
			}
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const moduleCases: ReadonlyArray<Case> = [
	"a relation parameter of no heading",
	"a relation's attribute given undefined",
	"a read over a relation",
	"a rule not ended by its projection",
	"a recursive rule of no inductive arms",
	"an import of no definition",
	"a publication of undefined",
	"an order of an attribute its heading lacks",
	"a search ranked by an attribute its heading lacks",
	"a nested relation returning its read"
]

const exportsOf = (c: Case): Readonly<Record<string, unknown>> =>
	moduleCases.includes(c)
=======
const exportsOf = (c: Case): Readonly<Record<string, unknown>> =>
	isModuleCase(c)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const exportsOf = (c: Case): Readonly<Record<string, unknown>> =>
	isModuleCase(c)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const exportsOf = (c: Case): Readonly<Record<string, unknown>> =>
	isModuleCase(c)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		? moduleExports(c)
		: c === "a grant of undefined" || c === "a grant to a principal's name"
			? grantExports(c)
			: c === "a parameter given a relation" ||
				  c === "a take given no count" ||
				  c === "a page given no form" ||
				  c === "an order given an attribute" ||
				  c === "a nested relation given no cardinality"
				? stageExports(c)
				: c === "an attribute given a type's constructor uncalled" ||
					  c === "a relation parameter's attribute given a type's constructor uncalled"
					? uncalledExports(c)
					: c === "a bound query given a host literal"
						? bindExports()
						: c === "union arms of two headings"
							? armsExports()
							: c === "import of an omitted attribute" ||
								  c === "import keyed by an omitted attribute"
								? importExports(c)
								: paramExports(c)

export const aStrayShapeIsRefusedWhereItIsWritten = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = listed(exportsOf(c))
				const [code, text] = says[c]
				assert.ok(
					described.kind === "refused" &&
						Arr.some(
							described.refusals,
							(r) =>
								r.code === code &&
								Str.includes(text)(r.message) &&
								Str.endsWith("stray-shapes.test.ts")(r.file)
						),
					`${c} is refused ${code} where it is written, naming it`
				)
			}),
		oracle: {
			kind: "specification",
			name: "program.ts relationGiven, query.ts rulesOf and schema.ts attributesNamed's JSDoc"
		},
		box: "tuplesOf and keysOf of undefined, a query, a cell and a request relation; two arms of differing headings; an import naming an omitted column in its attributes and in its key; a bound query given a bigint; a relation's and a relation parameter's attribute given g.transactionTime uncalled; a parameter given a relation, a take given no count, a page given no form, an order given an attribute, a nested relation given no cardinality; a grant of undefined or to a principal's name; a heading of none, an attribute of none, a read over a relation, a rule body of no projection, a recursive rule of no inductive arms, an import of no definition, a publication of no relation, an order and a search of an attribute the heading lacks, a nested relation returning its read",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/value.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "		isFieldType(t)\n			? t.refusals",
				replacement: "		true\n			? recordAs<FieldType<Ty>>(t).refusals",
=======
				original: "\t\t\t\tisFieldType(t)\n\t\t\t\t\t? t.refusals",
				replacement: "\t\t\t\ttrue\n\t\t\t\t\t? recordAs<FieldType<Ty>>(Object(t)).refusals",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "\t\t\t\tisFieldType(t)\n\t\t\t\t\t? t.refusals",
				replacement: "\t\t\t\ttrue\n\t\t\t\t\t? recordAs<FieldType<Ty>>(Object(t)).refusals",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "\t\t\t\tisFieldType(t)\n\t\t\t\t\t? t.refusals",
				replacement: "\t\t\t\ttrue\n\t\t\t\t\t? recordAs<FieldType<Ty>>(Object(t)).refusals",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "An attribute given a function is read as a field type: its absent refusals put undefined in describe's refusals, a TypeError reading 'code'."
			},
			{
				file: "packages/schema/src/program.ts",
				original: ": givenTerm(v, at, `parameter ${p} of the bound query ${name}`).refusals",
				replacement: ": [],",
				why: "A bigint bound where a term goes is dropped unrefused, and the bound query is described without its parameter."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "\theld(r)\n\t\t? param()",
				replacement: "\ttrue\n\t\t? param()",
				why: "A value that is no relation reaches the heading read, a TypeError inside describe."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					'const isKeyed = (v: unknown): boolean => isTarget(v) && Array.isArray(Reflect.get(v, "key"))',
				replacement: "const isKeyed = (v: unknown): boolean => isTarget(v)",
				why: "A request relation's keys are read of a key it lacks, a TypeError inside describe."
			},
			{
				file: "packages/schema/src/query.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "attributeNames(arm.tags) !== names,",
=======
				original: "attributeNames(next.tags) !== names,",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "attributeNames(next.tags) !== names,",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "attributeNames(next.tags) !== names,",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				replacement: "false,",
				why: "Arms of two headings are described as one union."
			},
			{
				file: "packages/schema/src/schema.ts",
				original: "attributesNamed(row, key.key(rowProbe(row)), span",
				replacement: "attributesNamed(row, key.key(row), span",
				why: "A key naming an omitted column reads `undefined`, a TypeError on its attribute."
			}
		]
	}
)
