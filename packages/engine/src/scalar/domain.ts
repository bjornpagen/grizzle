import { admitHostKey } from "#compiler/core/brand.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import { hostColumn } from "#compiler/core/decoder.ts"
import { malformedBy, malformedDescription, ruleRefused } from "#compiler/core/errors.ts"
import { admitDeclaredName } from "#compiler/core/identity.ts"
import { captureLoc, SourceLoc } from "#compiler/core/loc.ts"
import { builtMark, type Made } from "#compiler/core/phantom.ts"
import { hasProperties, isList } from "#compiler/core/record.ts"
import { decodeDesc, type ExprDesc, type FieldDesc, nestedFields } from "#compiler/ir/desc.ts"
import { instantName, isInstantType } from "#compiler/ir/instant.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { type Fact, factNames } from "#compiler/ir/proof.ts"
import { naturalName, type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { heldPredicate, registerTerm, type TermCarrier } from "#compiler/scalar/compute/term.ts"

import {
	defineField,
	domainType,
	type Described,
	describeFieldOrThrow,
	partsEnv,
	type ScalarEnv,
	type SqlTag
} from "#compiler/scalar/registry.ts"

interface ScalarTerm extends Made, TermCarrier {
	readonly expr: OpenExpr
}

/**
 * The term a domain predicate's callback receives for its value: a scalar term over `expr` of type `t`, its carrier
 * the column and SQL type of the value it stands for, which Logic's comparisons read.
 */
const scalarTerm = (expr: OpenExpr, t: ScalarType, carrier: TermCarrier): ScalarTerm =>
	registerTerm(
		Object.freeze({ ...builtMark, expr, column: carrier.column, sql: carrier.sql }),
		expr,
		t
	)

const buildPredicate = (predicate: unknown, base: Described, name: string): ExprDesc => {
	if (typeof predicate !== "function") {
		throw malformedBy(captureLoc(`domain ${name} predicate`, []), {
			kind: "declaration",
			fault: { kind: "predicateCallback" }
		})
	}
	const built: unknown = Reflect.apply(predicate, undefined, [
		scalarTerm({ kind: "value" }, base.scalar, base)
	])
	const expr = heldPredicate(built)
	if (expr === undefined) {
		throw malformedBy(captureLoc(`domain ${name} predicate`, []), {
			kind: "declaration",
			fault: { kind: "predicateBuilt" }
		})
	}
	const owned = orThrow(decodeDesc("expr", expr))
	return owned
}

/**
 * The facts a domain declares it proves, `{ proves: [...] }` after its predicate: distinct facts, kept in the one
 * order, which the schema's compilation proves from the predicate (scalar/compute/total.ts domainPredicateTable). Its
 * predicate stands before it (domainStated), so no declaration is without one.
 */
const declaredFacts = (declared: unknown, domain: string): ReadonlyArray<Fact> => {
	const loc = captureLoc(`domain ${domain} proves`, [])
	const proves = hasProperties(declared) ? declared["proves"] : undefined
	if (!isList(proves)) {
		throw malformedBy(loc, { kind: "declaration", fault: { kind: "provesObject" } })
	}
	if (new Set(proves).size !== proves.length) {
		throw ruleRefused(loc, "a domain proves each declared fact once")
	}
	const facts = factNames.filter((f) => proves.includes(f))
	if (facts.length !== proves.length) {
		throw malformedBy(loc, { kind: "declaration", fault: { kind: "provesFact" } })
	}
	return facts
}

/**
 * What a domain states after its base, by its arity (types/fields/constructors.ts DomainStated): nothing; its
 * predicate; or its predicate and the facts it declares the predicate proves. Any other arity is none.
 */
const domainStated = (
	rest: ReadonlyArray<unknown>,
	base: Described,
	domain: string
): { readonly predicate: ExprDesc | undefined; readonly facts: ReadonlyArray<Fact> } => {
	const [predicate, declaration] = rest
	switch (rest.length) {
		case 0:
			return { predicate: undefined, facts: [] }
		case 1:
			return { predicate: buildPredicate(predicate, base, domain), facts: [] }
		case 2:
			return {
				predicate: buildPredicate(predicate, base, domain),
				facts: declaredFacts(declaration, domain)
			}
		default:
			throw malformedBy(captureLoc(`domain ${domain}`, []), {
				kind: "declaration",
				fault: { kind: "domainArity" }
			})
	}
}

/**
 * What the admission core decided: the domain's Description and the members and environment its descriptor is
 * defined with.
 */
interface DomainParts {
	readonly name: string
	readonly sql: SqlTag
	/** The base as the registry admitted it, its column among its members. */
	readonly base: Described
	readonly desc: FieldDesc
	readonly predicate: ExprDesc | undefined
	readonly loc: SourceLoc
	readonly env: ScalarEnv
}

/**
 * domain(key, name, base, predicate?): a nominal domain over a base descriptor, and the runtime protocol of scalar
 * terms and predicates the predicate is built from.
 *
 * A domain is a nominal identity over its base, with an optional total predicate over one value, and it always
 * lowers to a PostgreSQL DOMAIN over the base type. Its identity is its name and base: two domains with
 * identical bases and predicates are different types, and the predicate is not part of type compatibility.
 * The domain's one constraint is `<domain>__check`, which a migration changing the predicate replaces in place.
 *
 * The domain value makes no value: its host type is its consumer's (public/fields.ts domain), its base's host type
 * under the consumer's key, which only the consumer's mint makes (core/brand.ts mintOf), and its column delivers it
 * from the base's (core/decoder.ts hostColumn). The public domain is a descriptor with the domain's members, which
 * this admission core decides. PostgreSQL evaluates the predicate on writes into the domain and on an explicit domain
 * cast; the library evaluates it for a literal the domain reads, the DomainLiteral check at compilation. A parameter its uses type by the
 * domain is PostgreSQL's to check, its placeholder typed by the declared domain (lower/conservative/context.ts
 * paramTypeRef).
 *
 * The predicate callback runs once, at construction, over the domain's VALUE, and records an ExprDesc (callbacks
 * build descriptions; they never run per row). Its value scalar offers the comparisons of a Scalar:
 * eq, ne, lt, le, gt, ge, between and in. A literal operand adopts the base's host type and is checked as a literal of
 * it at construction: over a numeric base a JavaScript number is refused and an exact decimal string is
 * parsed. Whether each of the predicate's partial operations is proved, each declared fact holds and each literal fits
 * is the checker's to decide at compilation.
 *
 * The term protocol (compute/term.ts). A scalar term is a value with an `expr` member holding its expression; a predicate
 * also has `predicate: true`. The scalar catalogue (scalar/compute), the query builder and
 * the row checks build terms and predicates and register them by identity in compute/term.ts's one registry,
 * and read them with `termExpr` and `predicateExpr`, which consult that registry and never a value's members, so a
 * scalar expression over a domain's value is compared as any term is:
 * `domain(bodyKey, "Body", text, (v) => Logic.le(Text.charLength(v), 2000))`, and a copy of a term is no term. A parameter
 * (`param`) is any value with a string `param` member and no `expr`; it adopts the type it meets.
 *
 * The admission core of domain: a JavaScript caller can pass anything in every position. The key is a value of its
 * module's own, never a type alone (domainField), so a module that does not hold it declares no domain under it.
 * `rest` is what follows the base: none or an undefined predicate is domain(key, name, base), one predicate, which buildPredicate checks is a
 * callback, domain(key, name, base, predicate), the facts it proves after it, domain(key, name, base,
 * predicate, { proves }), and more are refused. The predicate is read once, here.
 */
/**
 * The name of the domain each key declares (domainField). A domain's host type is its base's under its key alone
 * (core/brand.ts Marked), so two domains under one key would be one host type, a value of one written where the
 * other's belongs: a key is one domain's, and a declaration under a key of another domain's name is refused, while one
 * of the same name is that domain declared again. Keyed by the key, a symbol of its module's own, it is a registry.
 */
const keyDomains = new WeakMap<symbol, string>()

/**
 * A caller's domain (public/fields.ts domain), its descriptor: its key admitted as mintOf admits one (core/brand.ts
 * admitHostKey), a value of its module's own, which the descriptor never holds, and one domain's alone (keyDomains), so
 * a domain over another is under a key apart from its base's here as in the types (types/fields KeyApart); its name
 * apart from natural and instant, the builtins' own (scalar/natural.ts, scalar/instant.ts), so every domain of another name is its consumer's
 * (isOwnedName); the rest domainParts'. Its members are the caller's name and base and the predicate built, and its
 * column the base's, read as the host type H, the base's under the key (core/decoder.ts hostColumn).
 */
export const domainField = <const Name extends string, B extends { readonly sql: SqlTag }, H>(
	key: unknown,
	name: Name,
	base: B,
	rest: ReadonlyArray<unknown>
) => {
	const owned = admitHostKey(key, "domain key")
	if (name === naturalName || name === instantName) {
		throw ruleRefused(
			captureLoc(`domain ${name}`, []),
			"a domain's name is apart from natural and instant, grizzle's own types"
		)
	}
	const parts = domainParts(name, base, rest)
	const declared = keyDomains.get(owned)
	if (declared !== undefined && declared !== name) {
		throw ruleRefused(
			captureLoc(`domain ${name}`, []),
			"a key is one domain's: declare each domain under a key of its own, Symbol(name), as a domain's values are of its key's host type"
		)
	}
	keyDomains.set(owned, name)
	const column = hostColumn<unknown, H>(parts.base.column)
	return defineField(
		{},
		base.sql,
		parts.desc,
		parts.predicate === undefined
			? { name, base, column }
			: { name, base, predicate: parts.predicate, column },
		parts.loc,
		parts.env
	)
}

/**
 * Whether a domain of this name is a consumer's, whose values only its consumer's key makes and whose identity the wire
 * names (live/member.ts wireScalarOf): any name but natural's and instant's, which no caller's domain takes
 * (domainField).
 */
export const isOwnedName = (name: string): boolean => name !== naturalName && name !== instantName

/**
 * The names of the consumers' domains (isOwnedName) a descriptor holds a value of at any depth: itself where it is
 * one, then its base's down its chain, a range's endpoint's, and each field's of a variant's arms; a name once each, in
 * the order the walk meets them.
 */
export const ownedDomainNames = (desc: FieldDesc): ReadonlyArray<string> => {
	const names: Array<string> = []
	nestedFields(desc, (d) => {
		if (d.kind === "domain" && isOwnedName(d.name) && !names.includes(d.name)) {
			names.push(d.name)
		}
	})
	return names
}

/**
 * How many consumers' domains a type's chain holds (isOwnedName): its own, then its base's, down to its base type,
 * each a key a cast into its values takes, a cast's target being a domain's chain or no consumer's type.
 */
const ownedLevels = (t: ScalarType): number =>
	t.domain === undefined ? 0 : (isOwnedName(t.domain.name) ? 1 : 0) + ownedLevels(t.domain.base)

/**
 * A cast of `operand` into `to` as a refusal spells it: Type.cast's own arguments, then a placeholder for the keys a cast
 * into a consumer's domain takes (ownedLevels), its key or its keys.
 */
export const castSpelling = (operand: string, to: ScalarType): string => {
	const levels = ownedLevels(to)
	const keys = levels === 0 ? "" : levels === 1 ? ", <its key>" : ", <its keys>"
	return `Type.cast(${operand}, ${typeLabel(to)}${keys})`
}

/**
 * What a mint into the field `desc` describes takes after its own arguments, `rest`, as a JavaScript caller passes
 * them (types/fields MintKey): a key for each consumer's domain the field holds a value of at any depth
 * (ownedDomainNames), its chain's, a range's endpoint's and a variant's arms' fields', each a value mintOf would take
 * (core/brand.ts admitHostKey), and nothing for a field that holds none. A mint is Type.cast, drawn, accumulated or a
 * host parse (domain/parser.ts fieldParserOf), each a value of its target made from values of other types or from
 * outside; `plain` is its spelling over a field of no consumer's domain and `keyed` over one, which its refusal names.
 * Whose each key is, the types judge.
 */
export const admitMintKey = (
	desc: FieldDesc,
	rest: ReadonlyArray<unknown>,
	loc: SourceLoc,
	plain: string,
	keyed: string
): void => {
	const levels = ownedDomainNames(desc).length
	if (levels === 0) {
		if (rest.length > 0) {
			throw malformedDescription(loc, plain)
		}
		return
	}
	if (rest.length !== levels) {
		throw malformedDescription(
			loc,
			`${keyed}: a domain's values are its consumer's, made only under the keys its modules hold, one for each consumer's domain the field holds a value of, a chain's own first`
		)
	}
	for (const key of rest) {
		admitHostKey(key, `${loc.label} key`)
	}
}

export const domainParts = (
	name: unknown,
	base: unknown,
	rest: ReadonlyArray<unknown>
): DomainParts => {
	const nameLoc = captureLoc("domain name", [])
	if (typeof name !== "string") {
		throw malformedBy(nameLoc, { kind: "declaration", fault: { kind: "domainName" } })
	}
	const declared = orThrow(admitDeclaredName(name, `domain name ${JSON.stringify(name)}`, nameLoc))
	const domain = declared
	const described = describeFieldOrThrow(base, SourceLoc(`domain ${domain} base`, []))
	const loc = captureLoc(`domain ${domain}`, [])
	if (isInstantType(described.scalar)) {
		throw ruleRefused(
			loc,
			"a domain is over a value a caller brands; an instant is the database's clock's alone, so no domain is over one"
		)
	}
	orThrow(domainType(domain, described.scalar, loc, undefined, []))
	const { predicate: built, facts } = domainStated(rest, described, domain)
	return {
		name: domain,
		sql: described.sql,
		base: described,
		desc: { kind: "domain", name: domain, base: described.desc, facts, predicate: built },
		predicate: built,
		loc,
		env: partsEnv([described.scalar])
	}
}
