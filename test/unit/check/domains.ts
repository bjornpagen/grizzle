import {
	aimed,
	type Aimed,
	array,
	boolean,
	constant,
	element,
	type Gen
} from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import {
	type AuthoredExprDesc,
	f,
	ge,
	literal,
	type QueryDesc,
	relation,
	type SchemaDesc,
	value
} from "#test/support/fixtures/ir/desc.ts"
import {
	cast,
	match,
	queryDesc,
	ref,
	relationSource,
	rule,
	typedLit,
	vars
} from "#test/support/unit/check/dsl.ts"
import { qtyDesc } from "#test/unit/check/drawn.ts"

/**
 * Domains a query declares by casting a literal into them, beside a schema that declares Qty, a domain over integer
 * of the values at least 0, or none; and the identity rule restated as a model: one name, one descriptor, across the
 * query and its schema (DuplicateIdentity).
 */

/** The names a query's domains take: the schema's own, one only a query declares, and one that names a member every
 * object inherits, which no schema of the case declares. */
const domainNames = ["Qty", "Fresh", "constructor"] as const
export type DomainName = (typeof domainNames)[number]

/** A domain a query declares: its name, its base, and whether its predicate states its values are at least 0. */
export interface DeclaredDomain {
	readonly name: DomainName
	readonly base: "int4" | "int8"
	readonly nonnegative: boolean
}

export interface DomainCase {
	/** Whether the schema declares Qty, by a field of it. */
	readonly schemaQty: boolean
	readonly declared: Arr.NonEmptyReadonlyArray<DeclaredDomain>
}

/** The schema's Qty, as a query declares it. */
const schemaQty: DeclaredDomain = { name: "Qty", base: "int4", nonnegative: true }

const same = (a: DeclaredDomain, b: DeclaredDomain): boolean =>
	a.name === b.name && a.base === b.base && a.nonnegative === b.nonnegative

/** The names declared with two descriptors, across the query and, where it declares Qty, the schema. */
export const conflicting = (c: DomainCase): ReadonlyArray<DomainName> => {
	const all = [...(c.schemaQty ? [schemaQty] : []), ...c.declared]
	return Arr.filter(domainNames, (name) => {
		const [first, ...rest] = Arr.filter(all, (d) => d.name === name)
		return first !== undefined && Arr.some(rest, (d) => !same(first, d))
	})
}

const baseDesc = (base: DeclaredDomain["base"]): FieldDesc =>
	base === "int4" ? f.integer : f.bigint

/** The descriptor a declaration states. */
const descriptorOf = (d: DeclaredDomain): FieldDesc => ({
	kind: "domain",
	name: d.name,
	base: baseDesc(d.base),
	predicate: d.nonnegative ? ge(value, literal(d.base === "int4" ? 0 : 0n)) : undefined,
	facts: []
})

/** The schema: R0 of an id and, where it declares Qty, a field of it. */
export const domainSchema = (c: DomainCase): SchemaDesc => ({
	name: "Domains",
	relations: [relation("R0", c.schemaQty ? { id: f.uuid, n: qtyDesc } : { id: f.uuid }, ["id"])],
	statements: [],
	bases: []
})

/** The query: R0's ids, each row with one column per declaration, the literal 1 of its base cast into it. */
export const domainQuery = (c: DomainCase): QueryDesc => {
	const head: Record<string, AuthoredExprDesc> = { id: ref("R0", "id") }
	for (const [i, d] of c.declared.entries()) {
		head[`c${i}`] = cast(typedLit(d.base === "int4" ? 1 : 1n, baseDesc(d.base)), descriptorOf(d))
	}
	return queryDesc(
		rule({
			vars: vars("R0", "id"),
			matches: [match(relationSource("R0"), { id: ref("R0", "id") })],
			where: [],
			head,
			interiors: [],
			attach: []
		})
	)
}

const declaredGen: Gen<DeclaredDomain> = (source) => ({
	name: source.draw(element(domainNames)),
	base: source.draw(element(["int4", "int8"] as const)),
	nonnegative: source.draw(boolean)
})

const domainCaseGen: Gen<DomainCase> = (source) => ({
	schemaQty: source.draw(boolean),
	declared: [source.draw(declaredGen), ...source.draw(array(declaredGen, { min: 0, max: 2 }))]
})

/** What a case reached: a refusal or an admission, whether the schema's own descriptor was declared again, and whether
 * a declaration's name is one every object inherits. */
export type DomainFeature =
	| "one name declared with two descriptors"
	| "the schema's domain declared otherwise"
	| "the schema's own descriptor declared again"
	| "one descriptor declared twice"
	| "a name every object inherits declared"
	| "admitted"

export const domainFeatures = (c: DomainCase): ReadonlyArray<DomainFeature> => {
	const clash = conflicting(c)
	const declaredAgain = c.schemaQty && Arr.some(c.declared, (d) => same(d, schemaQty))
	const otherwise =
		c.schemaQty && Arr.some(c.declared, (d) => d.name === "Qty" && !same(d, schemaQty))
	const twice = Arr.some(c.declared, (d, i) => Arr.some(c.declared.slice(i + 1), (e) => same(d, e)))
	return [
		...(clash.length > 0
			? ["one name declared with two descriptors" as const]
			: ["admitted" as const]),
		...(otherwise ? ["the schema's domain declared otherwise" as const] : []),
		...(declaredAgain && clash.length === 0
			? ["the schema's own descriptor declared again" as const]
			: []),
		...(twice && clash.length === 0 ? ["one descriptor declared twice" as const] : []),
		...(Arr.some(c.declared, (d) => d.name === "constructor")
			? ["a name every object inherits declared" as const]
			: [])
	]
}

/** The domain property's situations: a clash, each way the schema's own descriptor is declared, a repeat, admitted. */
const domainSituations = [
	"one name declared with two descriptors",
	"the schema's domain declared otherwise",
	"the schema's own descriptor declared again",
	"one descriptor declared twice",
	"a name every object inherits declared",
	"admitted"
] as const satisfies ReadonlyArray<DomainFeature>

/** Fresh over `base`, nonnegative where `nonnegative` says. */
const fresh = (base: DeclaredDomain["base"], nonnegative: boolean): DeclaredDomain => ({
	name: "Fresh",
	base,
	nonnegative
})

/**
 * The case each situation is reached by on every draw, read off conflicting and domainFeatures: Fresh over integer
 * and over bigint; the schema's Qty declared over bigint; the schema's Qty declared as it is; Fresh declared twice as
 * one descriptor; constructor beside the schema's Qty; Fresh alone. Keyed by every situation, so one with no case does
 * not compile.
 */
const situationCase: { readonly [F in (typeof domainSituations)[number]]: DomainCase } = {
	"one name declared with two descriptors": {
		schemaQty: false,
		declared: [fresh("int4", true), fresh("int8", true)]
	},
	"the schema's domain declared otherwise": {
		schemaQty: true,
		declared: [{ ...schemaQty, base: "int8" }]
	},
	"the schema's own descriptor declared again": { schemaQty: true, declared: [schemaQty] },
	"one descriptor declared twice": {
		schemaQty: false,
		declared: [fresh("int4", false), fresh("int4", false)]
	},
	"a name every object inherits declared": {
		schemaQty: true,
		declared: [{ name: "constructor", base: "int4", nonnegative: false }]
	},
	admitted: { schemaQty: false, declared: [fresh("int4", false)] }
}

/** The domain cases, aimed at each situation by the case that reaches it. */
export const domainCaseSpace: Aimed<DomainCase, DomainFeature> = aimed(domainCaseGen, {
	"one name declared with two descriptors": constant(
		situationCase["one name declared with two descriptors"]
	),
	"the schema's domain declared otherwise": constant(
		situationCase["the schema's domain declared otherwise"]
	),
	"the schema's own descriptor declared again": constant(
		situationCase["the schema's own descriptor declared again"]
	),
	"one descriptor declared twice": constant(situationCase["one descriptor declared twice"]),
	"a name every object inherits declared": constant(
		situationCase["a name every object inherits declared"]
	),
	admitted: constant(situationCase["admitted"])
})
