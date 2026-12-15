import type {
	Argument,
	Binding,
	CaseArm,
	ComputeFn,
	Expr,
	NonEmpty,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	PatternFlag,
	Refinement,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	MatchFlag,
	PatternFlag,
	Refinement,
	RelationExpr,
	RowsArgument,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	Source,
	SumArm,
	SumType,
	Type,
	Value
} from "@bjornpagen/grizzle-schema/desc"
import { computeFns } from "@bjornpagen/grizzle-schema/desc"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Option, Order, Record, String as Str } from "effect"
=======
import { Array as Arr, Option, Order, Record, Result, String as Str } from "effect"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { Array as Arr, Option, Order, Record, Result, String as Str } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Option, Order, Record, Result, String as Str } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Option, Order, Record, Result, String as Str } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import {
	approximate,
	at,
	bigintText,
	entriesAt,
	type Gather,
	gap,
	isUndefined,
	kindOf,
	listAt,
	numberText,
	textAt,
	textsAt
} from "#oracle/import/read.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { isArray, isNumber, isObject, type Json } from "#oracle/json.ts"
=======
import { isArray, isNumber, isObject, type Json, jsonArray, jsonObject } from "#oracle/json.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { isArray, isNumber, isObject, type Json, jsonArray, jsonObject } from "#oracle/json.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { isArray, isNumber, isObject, type Json, jsonArray, jsonObject } from "#oracle/json.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { isArray, isNumber, isObject, type Json, jsonArray, jsonObject } from "#oracle/json.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The named types the import meets inline in v1's field descriptors (v1 states a domain and a variant where it is
 * used; v2 declares each once, by name): each refinement and sum by its name, first met first. A second descriptor of
 * one name with another meaning is a gap.
 */
export interface Named {
	readonly refinements: Map<string, Refinement>
	readonly sums: Map<string, SumType>
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * What v1's `value` leaf names where a term is read: the checked value itself (a refinement's, the one context that
 * holds it), or one arm's fields, where v1 states an arm's check over the whole value and reads its fields by
 * `variant` field ops of that arm, each of which is the arm's field itself (Desc's `field` term).
 */
export type ValueLeaf =
	| { readonly kind: "checked" }
	| { readonly kind: "arm"; readonly tag: string }

/** The checked value, where v1's `value` names it. */
export const checkedValue: ValueLeaf = { kind: "checked" }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** What a term's leaves read: each rule variable's v2 term (an atom's attribute), by its v1 id. */
export interface Leaves {
	readonly named: Named
	readonly vars: ReadonlyMap<string, Expr>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** The parameters a clocked program binds to the database's clock, each read as the transaction's timestamp. */
	readonly clock: ReadonlySet<string>
	/** How an inline query this term reads (a semijoin's or an antijoin's source) is carried. */
	readonly lifts: Lifts
}

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** The parameters a clocked program binds to the database's clock, each by its resolution (Clock). */
	readonly clock: Clock
	/** How an inline query this term reads (a semijoin's or an antijoin's source) is carried. */
	readonly lifts: Lifts
	/** The attributes of a relation parameter the program declares, by its name: none where it declares none. */
	readonly heading: (param: string) => ReadonlyArray<string>
	/**
	 * A v1 rows value (`{kind: "rows", query, bind}`) as Desc's: the bound query's rules, each of its relation
	 * parameters read as the reader's it is bound to (`renames`), or the construct that cannot be carried.
	 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	readonly rows: (query: Json, renames: ReadonlyMap<string, string>) => Result.Result<RelationExpr, string>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly rows: (
		query: Json,
		renames: ReadonlyMap<string, string>
	) => Result.Result<RelationExpr, string>
	/** What v1's `value` leaf names here. */
	readonly value: ValueLeaf
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** Where no rows value can be carried: a term outside any rule. */
export const noRows: Leaves["rows"] = () =>
	Result.fail("a query bound to rows written out outside a rule")

/** A v1 stage with each relation parameter `renames` names read as the one it maps it to. */
export const renamedParams = (node: Json, renames: ReadonlyMap<string, string>): Json => {
	if (isArray(node)) {
		return jsonArray(Arr.map(node.items, (item) => renamedParams(item, renames)))
	}
	if (!isObject(node)) {
		return node
	}
	const renamed = kindOf(node) === "param" ? renames.get(textAt(node, "name")) : undefined
	return jsonObject(
		Arr.map(Arr.fromIterable(node.members), ([key, value]): readonly [string, Json] =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			key === "name" && renamed !== undefined ? [key, renamed] : [key, renamedParams(value, renames)]
=======
			key === "name" && renamed !== undefined
				? [key, renamed]
				: [key, renamedParams(value, renames)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			key === "name" && renamed !== undefined
				? [key, renamed]
				: [key, renamedParams(value, renames)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			key === "name" && renamed !== undefined
				? [key, renamed]
				: [key, renamedParams(value, renames)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		)
	)
}

/** The resolution a v1 clocked parameter counts the database's clock in, since the epoch. */
type ClockResolution = "millis" | "micros"

/** The function that reads the transaction time since the epoch in each resolution, one each. */
const epochOf: { readonly [R in ClockResolution]: "epochMicros" | "epochMillis" } = {
	micros: "epochMicros",
	millis: "epochMillis"
}

/**
 * A clocked program's parameters bound to the database's clock, each by its resolution: each reads as the transaction
 * time since the epoch in that resolution, exactly (epochMicros or epochMillis of transactionTime), never a value the
 * caller states and never rounded at import, so a program ordering by the raw reading keeps it and a label rounds where
 * it is declared.
 */
export type Clock = ReadonlyMap<string, ClockResolution>

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * How an inline query is carried: with no parameter bound, as a derived relation of its own (`relation`); with
 * parameters bound, as a query of its own its reader binds (`query`). Each gives the declaration's name, or none where
 * the import cannot carry it.
 */
export interface Lifts {
	readonly relation: (query: Json) => Option.Option<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly query: (query: Json) => Option.Option<string>
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly query: (query: Json) => Option.Option<LiftedQuery>
}

/**
 * An inline query lifted as a query of its own: its name, and the gates over claims its rules state, which the rule
 * reading it hoists (none once hoisted).
 */
export interface LiftedQuery {
	readonly name: string
	readonly gates: ReadonlyArray<Expr>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** Where no inline query can be carried: a term outside any rule (a check, a computed attribute, a side). */
export const noLifts: Lifts = { relation: () => Option.none(), query: () => Option.none() }

/** v1's PostgreSQL scalar names that are v2 scalar kinds by the same name. */
const pgScalars: ReadonlyMap<string, Type> = new Map<string, Type>([
	["int2", { kind: "int2" }],
	["int4", { kind: "int4" }],
	["int8", { kind: "int8" }],
	["float4", { kind: "float4" }],
	["float8", { kind: "float8" }],
	["money", { kind: "money" }],
	["bool", { kind: "bool" }],
	["date", { kind: "date" }],
	["inet", { kind: "inet" }],
	["cidr", { kind: "cidr" }],
	["numeric", { kind: "numeric", precision: { kind: "any" } }]
])

/** A placeholder where a type has no v2 form: the gap is recorded, and the declaration holding it is left out. */
const noType: Type = { kind: "bool" }

/** A pattern's flags as v2 states them: `u` always, `s` where v1 states it; another flag is a gap. */
const flagsOf = (g: Gather, flags: string): ReadonlyArray<PatternFlag> => {
	const stated = Str.split(flags, "")
	for (const flag of stated) {
		if (flag !== "s" && flag !== "u") {
			gap(g, `a text pattern's flag ${flag}`)
		}
	}
	return Arr.contains(stated, "s") ? ["s", "u"] : ["u"]
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A caller pattern's flags as v2 states them: `i` and `s` where v1 states them; `u` dropped, a pattern reading code
 * points always (PostgreSQL's ARE in a UTF-8 database); another flag is a gap.
 */
const matchFlagsOf = (g: Gather, flags: string): ReadonlyArray<MatchFlag> => {
	const stated = Str.split(flags, "")
	for (const flag of stated) {
		if (flag !== "i" && flag !== "s" && flag !== "u") {
			gap(g, `a caller pattern's flag ${flag}`)
		}
	}
	return Arr.filter(["i", "s"] as const, (f) => Arr.contains(stated, f))
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** The v2 type of a v1 field descriptor, declaring each refinement and sum it names in `named`. */
export const typeOf = (g: Gather, named: Named, desc: Json): Type => {
	switch (kindOf(desc)) {
		case "pg":
			return Option.getOrElse(Option.fromNullishOr(pgScalars.get(textAt(desc, "type"))), () => {
				gap(g, `the PostgreSQL type ${textAt(desc, "type")}`)
				return noType
			})
		case "numeric":
			return {
				kind: "numeric",
				precision: {
					kind: "fixed",
					precision: Number(numberText(at(desc, "precision"))),
					scale: Number(numberText(at(desc, "scale")))
				}
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "computedNumeric": {
			/** A bound of d integer digits and s fraction digits holds every value unrounded in numeric(d + s, s). */
			const bound = at(desc, "bound")
			const scale = Number(numberText(at(bound, "scale")))
			const precision = Number(numberText(at(bound, "digits"))) + scale
			if (!Number.isSafeInteger(precision) || precision < 1) {
				gap(g, "a computedNumeric bound of no digit")
				return noType
			}
			if (precision > 1000) {
				approximate(
					g,
					"a computedNumeric bound past numeric's 1000 digits, held as numeric of no typmod (every value unrounded, the bound not restated)"
				)
				return { kind: "numeric", precision: { kind: "any" } }
			}
			return { kind: "numeric", precision: { kind: "fixed", precision, scale } }
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "exact":
			switch (textAt(desc, "carrier")) {
				case "exactInteger":
					return { kind: "numeric", precision: { kind: "integral" } }
				case "exactMoney":
					return { kind: "money" }
				default:
					gap(g, `an exact ${textAt(desc, "carrier")}`)
					return noType
			}
		case "uuid":
			return { kind: "uuid" }
		case "bytea":
			return { kind: "bytea", bytes: { kind: "unbounded" }, content: { kind: "opaque" } }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "refinedBytea": {
			const refinement = at(desc, "refinement")
			const kind = kindOf(refinement)
			const octets = at(refinement, "octets")
			if (kind !== "within" && kind !== "utf8") {
				gap(g, `a bytea refinement of kind ${kind}`)
				return noType
			}
			const bytes = Number(numberText(octets))
			if (!Number.isSafeInteger(bytes) || bytes < 1) {
				gap(g, "a bytea refinement without a positive byte bound")
				return noType
			}
			return {
				kind: "bytea",
				bytes: { kind: "atMost", bytes },
				content: kind === "utf8" ? { kind: "utf8" } : { kind: "opaque" }
			}
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "sha256":
			return { kind: "sha256" }
		case "text": {
			const bytes = at(desc, "bytes")
			return {
				kind: "text",
				patterns: Arr.map(listAt(desc, "patterns"), (p) => ({
					source: textAt(p, "source"),
					flags: flagsOf(g, textAt(p, "flags"))
				})),
				bytes: isNumber(bytes)
					? { kind: "atMost", bytes: Number(bytes.text) }
					: { kind: "unbounded" }
			}
		}
		case "domain":
			return domainType(g, named, desc)
		case "range":
			if (!isUndefined(at(desc, "width"))) {
				gap(g, "a range of a fixed width")
			}
			return { kind: "range", endpoint: typeOf(g, named, at(desc, "endpoint")) }
		case "closedId": {
			const only = at(desc, "only")
			const values = isArray(only)
				? Arr.filter(only.items, (v): v is string => typeof v === "string")
				: []
			return {
				kind: "enum",
				name: textAt(desc, "roster"),
				only: Arr.isReadonlyArrayNonEmpty(values) ? { kind: "some", values } : { kind: "every" }
			}
		}
		case "bit":
			return { kind: "set", enumeration: textAt(desc, "roster") }
		case "vector":
			return { kind: "vector", dimensions: Number(numberText(at(desc, "dimensions"))) }
		case "search": {
			const configuration = textAt(desc, "configuration")
			if (configuration === "simple" || configuration === "english") {
				return { kind: "search", configuration }
			}
			gap(g, `the text search configuration ${configuration}`)
			return noType
		}
		case "variant":
			return sumType(g, named, desc)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		case "callPattern":
		case "patternParam":
			return { kind: "pattern", flags: matchFlagsOf(g, textAt(desc, "flags")) }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		case "callPattern":
		case "patternParam":
			return { kind: "pattern", flags: matchFlagsOf(g, textAt(desc, "flags")) }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		case "callPattern":
		case "patternParam":
			return { kind: "pattern", flags: matchFlagsOf(g, textAt(desc, "flags")) }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		case "callPattern":
		case "patternParam":
			return { kind: "pattern", flags: matchFlagsOf(g, textAt(desc, "flags")) }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		default:
			gap(g, `a ${kindOf(desc)} field`)
			return noType
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether a v1 domain is over int8 by exactly `value >= 0`, natural's own predicate. */
const isNonnegativeInt8 = (base: Json, predicate: Json): boolean => {
	const left = at(predicate, "left")
	const right = at(predicate, "right")
	return (
		kindOf(base) === "pg" &&
		textAt(base, "type") === "int8" &&
		kindOf(predicate) === "compare" &&
		textAt(predicate, "op") === "ge" &&
		kindOf(left) === "value" &&
		kindOf(right) === "literal" &&
		bigintText(at(right, "value")) === "0"
	)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A domain: v1's `natural` is v2's natural; any other is a refinement of its base by its predicate. */
const domainType = (g: Gather, named: Named, desc: Json): Type => {
	const name = textAt(desc, "name")
	if (name === "natural") {
		return { kind: "natural" }
	}
	const predicate = at(desc, "predicate")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const leaves: Leaves = { named, vars: new Map(), clock: new Set(), lifts: noLifts }
=======
	const leaves: Leaves = { named, vars: new Map(), clock: new Map(), lifts: noLifts, heading: () => [], rows: noRows }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
	const refinement: Refinement = {
		name,
		base: typeOf(g, named, at(desc, "base")),
		check: isUndefined(predicate)
			? { kind: "none" }
			: { kind: "check", predicate: exprOf(g, leaves, predicate) }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const leaves: Leaves = {
		named,
		vars: new Map(),
		clock: new Map(),
		lifts: noLifts,
		heading: () => [],
		rows: noRows,
		value: checkedValue
	}
	// v1's int8 domain whose predicate is exactly `value >= 0` states what a natural is: the same values, so its base
	// is v2's natural and it checks nothing more (a dense sequence numbers by it as by a natural).
	const nonnegative = isNonnegativeInt8(at(desc, "base"), predicate)
	const refinement: Refinement = {
		name,
		base: nonnegative ? { kind: "natural" } : typeOf(g, named, at(desc, "base")),
		check:
			isUndefined(predicate) || nonnegative
				? { kind: "none" }
				: { kind: "check", predicate: exprOf(g, leaves, predicate) }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
	declare(g, named.refinements, refinement, "refinement")
	return { kind: "refinement", name }
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A variant: a sum, its arms in v1's order. */
const sumType = (g: Gather, named: Named, desc: Json): Type => {
	const name = textAt(desc, "name")
	const leaves: Leaves = { named, vars: new Map(), clock: new Set(), lifts: noLifts }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A variant: a sum, its arms in v1's order, its tag typed by the roster v1's variant names (g.variant(name, tagEnum,
 * arms)), the enumeration whose labels are its arms' tags, so a sum's tag fills a column of that roster.
 */
const sumType = (g: Gather, named: Named, desc: Json): Type => {
	const name = textAt(desc, "name")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	const leaves: Leaves = { named, vars: new Map(), clock: new Map(), lifts: noLifts, heading: () => [], rows: noRows }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const arms = Arr.map(listAt(desc, "arms"), (arm): SumArm => ({
		tag: textAt(arm, "handle"),
		attributes: Arr.map(listAt(arm, "fields"), (f) => ({
			name: textAt(f, "name"),
			type: typeOf(g, named, at(f, "desc"))
		})),
		check: isUndefined(at(arm, "check"))
			? { kind: "none" }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			: { kind: "check", predicate: exprOf(g, leaves, at(arm, "check")) }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			: {
					kind: "check",
					predicate: exprOf(
						g,
						{
							named,
							vars: new Map(),
							clock: new Map(),
							lifts: noLifts,
							heading: () => [],
							rows: noRows,
							value: { kind: "arm", tag: textAt(arm, "handle") }
						},
						at(arm, "check")
					)
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}))
	if (!Arr.isReadonlyArrayNonEmpty(arms)) {
		gap(g, `the variant ${name} of no arm`)
		return noType
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	declare(g, named.sums, { name, arms }, "sum")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const tags = textAt(desc, "roster")
	if (tags === "") {
		gap(g, `the variant ${name} naming no roster of its tags`)
		return noType
	}
	declare(g, named.sums, { name, tags, arms }, "sum")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	return { kind: "sum", name }
}

/** Declares a named type once: a second of one name and another meaning is a gap. */
const declare = <T extends { readonly name: string }>(
	g: Gather,
	declared: Map<string, T>,
	value: T,
	what: string
): void => {
	const before = declared.get(value.name)
	if (before === undefined) {
		declared.set(value.name, value)
	} else if (canonicalText(before) !== canonicalText(value)) {
		gap(g, `the ${what} ${value.name} declared twice with two meanings`)
	}
}

/** A value's text for comparing two declarations: its members in a fixed order. */
export const canonicalText = (value: unknown): string => {
	if (Arr.isArray(value)) {
		return `[${Arr.join(Arr.map(value, canonicalText), ",")}]`
	}
	if (isRecord(value)) {
		const keys = Arr.sort(Record.keys(value), Order.String)
		return `{${Arr.join(
			Arr.map(keys, (k) => `${k}:${canonicalText(value[k])}`),
			","
		)}}`
	}
	return String(value)
}

/** Whether a value is an object of named members (not a list). */
export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === "object" && value !== null && !Arr.isArray(value)

/** A v1 literal's v2 value: a JavaScript number past the integers is a float8's (v1 writes one so), its text PostgreSQL's input. */
export const valueOf = (g: Gather, literal: Json): Value => {
	if (typeof literal === "string") {
		return { kind: "text", text: literal }
	}
	if (typeof literal === "boolean") {
		return { kind: "boolean", boolean: literal }
	}
	if (isNumber(literal)) {
		return Str.includes(".")(literal.text) || Str.includes("e")(Str.toLowerCase(literal.text))
			? { kind: "typed", type: { kind: "float8" }, text: literal.text }
			: { kind: "integer", integer: literal.text }
	}
	if (isObject(literal)) {
		if (literal.members.has("$bigint")) {
			return { kind: "integer", integer: bigintText(literal) }
		}
		if (literal.members.has("float")) {
			const special = textAt(literal, "float")
			const text = special === "Infinity" || special === "-Infinity" ? special : "NaN"
			return { kind: "typed", type: { kind: "float8" }, text }
		}
		if (literal.members.has("parts") && literal.members.has("text")) {
			const text = textAt(literal, "text")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const special = kindOf(at(literal, "parts"))
			if (special === "nan" || special === "infinity" || special === "-infinity") {
				return { kind: "typed", type: { kind: "numeric", precision: { kind: "any" } }, text }
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return Str.includes(".")(text)
				? { kind: "decimal", decimal: text }
				: { kind: "integer", integer: text }
		}
		if (literal.members.has("sha256")) {
			return { kind: "typed", type: { kind: "sha256" }, text: textAt(literal, "sha256") }
		}
	}
	gap(g, "a literal of no v2 value (a set of handles, a range, a pattern, money or a vector)")
	return { kind: "boolean", boolean: false }
}

/** A placeholder where a term has no v2 form. */
const noExpr: Expr = { kind: "literal", value: { kind: "boolean", boolean: false } }

const isComputeFn = (fn: string): fn is ComputeFn => Arr.contains(computeFns, fn)

/** A record of terms (a call's arguments, an atom's bindings) as v2's named arguments. */
const argumentsOf = (g: Gather, leaves: Leaves, node: Json, key: string): ReadonlyArray<Argument> =>
	Arr.map(entriesAt(node, key), ([name, value]) => ({ name, value: exprOf(g, leaves, value) }))

/** A record of terms as v2's bindings of a source's attributes. */
const bindingsOf = (g: Gather, leaves: Leaves, node: Json, key: string): ReadonlyArray<Binding> =>
	Arr.map(entriesAt(node, key), ([attribute, value]) => ({
		attribute,
		value: exprOf(g, leaves, value)
	}))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A v1 query's `bind`, as v2's query source binds it: each scalar parameter to a term (`bind`), each relation parameter
 * to one of the reader's own (`rows`, v1's `.bind({ clauses: p.clauses })`), the one-atom rule over it projecting its
 * heading (the reader's relation parameter's attributes); a parameter bound to rows the reader writes out,
 * or to a relation parameter of no known heading, is a named gap.
 */
export const boundArguments = (
	g: Gather,
	leaves: Leaves,
	bind: ReadonlyArray<readonly [string, Json]>
): { readonly bind: ReadonlyArray<Argument>; readonly rows: ReadonlyArray<RowsArgument> } => ({
	bind: Arr.flatMap(bind, ([name, term]): ReadonlyArray<Argument> =>
		kindOf(term) === "relationParam" || kindOf(term) === "rows"
			? []
			: [{ name, value: exprOf(g, leaves, term) }]
	),
	rows: Arr.flatMap(bind, ([name, term]): ReadonlyArray<RowsArgument> => {
		if (kindOf(term) === "rows") {
			const bound = entriesAt(term, "bind")
			const scalar = Arr.findFirst(bound, ([, t]) => kindOf(t) !== "relationParam")
			if (Option.isSome(scalar)) {
				gap(g, `rows whose query binds a scalar parameter (${name}.${scalar.value[0]})`)
				return []
			}
			const renames = new Map(Arr.map(bound, ([p, t]) => [p, textAt(t, "name")] as const))
			return Result.match(leaves.rows(at(term, "query"), renames), {
				onFailure: (construct) => {
					gap(g, `${construct} (${name})`)
					return []
				},
				onSuccess: (value) => [{ name, value }]
			})
		}
		if (kindOf(term) !== "relationParam") {
			return []
		}
		const param = textAt(term, "name")
		const [first, ...rest] = Arr.sort(leaves.heading(param), Str.Order)
		if (first === undefined) {
			gap(g, `a query bound to a relation parameter of no known heading (${name})`)
			return []
		}
		const projected = (attribute: string) => ({
			name: attribute,
			head: { kind: "term" as const, value: { kind: "attribute" as const, atom: 0, attribute } }
		})
		return [
			{
				name,
				value: {
					kind: "rules",
					arms: [
						{
							atoms: [{ source: { kind: "relationParam", name: param }, bindings: [] }],
							selection: [],
							projection: [projected(first), ...Arr.map(rest, projected)]
						}
					]
				}
			}
		]
	})
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A source a term reads (a semijoin's or an antijoin's): a relation or a relation parameter. */
const sourceOf = (g: Gather, leaves: Leaves, source: Json): Source => {
	switch (kindOf(source)) {
		case "query": {
			const bind = entriesAt(source, "bind")
			const bound = Arr.isReadonlyArrayNonEmpty(bind)
			const name = bound
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				? leaves.lifts.query(at(source, "query"))
=======
				? Option.map(leaves.lifts.query(at(source, "query")), (lifted) => lifted.name)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				? Option.map(leaves.lifts.query(at(source, "query")), (lifted) => lifted.name)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				? Option.map(leaves.lifts.query(at(source, "query")), (lifted) => lifted.name)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				? Option.map(leaves.lifts.query(at(source, "query")), (lifted) => lifted.name)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				: leaves.lifts.relation(at(source, "query"))
			if (Option.isNone(name)) {
				gap(g, "an inline query source the import cannot carry here")
				return { kind: "self" }
			}
			return bound
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				? {
						kind: "query",
						name: name.value,
						bind: Arr.flatMap(bind, ([param, term]) => {
							if (kindOf(term) === "relationParam" || kindOf(term) === "rows") {
								gap(g, `a query bound to a ${kindOf(term)} (${param})`)
								return []
							}
							return [{ name: param, value: exprOf(g, leaves, term) }]
						})
					}
=======
				? { kind: "query", name: name.value, ...boundArguments(g, leaves, bind) }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				? { kind: "query", name: name.value, ...boundArguments(g, leaves, bind) }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				? { kind: "query", name: name.value, ...boundArguments(g, leaves, bind) }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				? { kind: "query", name: name.value, ...boundArguments(g, leaves, bind) }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				: { kind: "relation", name: name.value }
		}
		case "relation":
			return { kind: "relation", name: textAt(source, "name") }
		case "param":
			return { kind: "relationParam", name: textAt(source, "name") }
		case "self":
			return { kind: "self" }
		default:
			gap(g, `a ${kindOf(source)} source`)
			return { kind: "self" }
	}
}

/** Terms as a nonempty list, or a gap where there are none. */
const nonEmpty = <T>(g: Gather, items: ReadonlyArray<T>, what: string, fill: T): NonEmpty<T> => {
	if (Arr.isReadonlyArrayNonEmpty(items)) {
		return items
	}
	gap(g, what)
	return [fill]
}

/** A v1 term's v2 term. */
export const exprOf = (g: Gather, leaves: Leaves, e: Json): Expr => {
	const sub = (key: string): Expr => exprOf(g, leaves, at(e, key))
	const args = (): ReadonlyArray<Expr> => Arr.map(listAt(e, "args"), (x) => exprOf(g, leaves, x))
	switch (kindOf(e)) {
		case "var": {
			const id = textAt(e, "var")
			return Option.getOrElse(Option.fromNullishOr(leaves.vars.get(id)), () => {
				gap(g, `a variable no atom binds (${id})`)
				return noExpr
			})
		}
		case "field":
			return { kind: "field", attribute: textAt(e, "field") }
		case "value":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			if (leaves.value.kind === "arm") {
				gap(g, `the check of the arm ${leaves.value.tag} reading its whole value`)
				return noExpr
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return { kind: "value" }
		case "parent":
			return { kind: "outer", attribute: textAt(e, "column") }
		case "param":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			if (leaves.clock.has(textAt(e, "name"))) {
				approximate(
					g,
					"a parameter bound to the database's clock read as the transaction's timestamp"
				)
				return { kind: "transactionTime" }
			}
			return { kind: "param", name: textAt(e, "name") }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			return Option.match(Option.fromNullishOr(leaves.clock.get(textAt(e, "name"))), {
				onNone: (): Expr => ({ kind: "param", name: textAt(e, "name") }),
				onSome: (resolution): Expr => ({
					kind: "compute",
					fn: epochOf[resolution],
					args: [{ kind: "transactionTime" }]
				})
			})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "literal":
			return { kind: "literal", value: valueOf(g, at(e, "value")) }
		case "compute": {
			const fn = textAt(e, "fn")
			if (!isComputeFn(fn)) {
				gap(g, `the function ${fn}`)
				return noExpr
			}
			const scale = at(e, "scale")
			return {
				kind: "compute",
				fn,
				args: isNumber(scale)
					? Arr.append(args(), {
							kind: "literal",
							value: { kind: "integer", integer: scale.text }
						})
					: args()
			}
		}
		case "cast":
		case "retype":
			return { kind: "cast", to: typeOf(g, leaves.named, at(e, "to")), arg: sub("arg") }
		case "base":
			approximate(g, "a refined value read as its base (v1 base)")
			return sub("arg")
		case "guarded":
			approximate(g, "a guarded term read without its guard")
			return sub("arg")
		case "when":
			return {
				kind: "cond",
				pred: guardOf(g, at(e, "guard"), sub("subject")),
				whenTrue: sub("proved"),
				whenFalse: sub("otherwise")
			}
		case "cond":
			return { kind: "cond", pred: sub("pred"), whenTrue: sub("onTrue"), whenFalse: sub("onFalse") }
		case "cases":
			return {
				kind: "cases",
				subject: sub("subject"),
				arms: nonEmpty(
					g,
					Arr.map(listAt(e, "arms"), (arm): CaseArm => ({
						tag: textAt(arm, "handle"),
						value: exprOf(g, leaves, at(arm, "branch"))
					})),
					"cases of no arm",
					{ tag: "", value: noExpr }
				)
			}
		case "variant":
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			return variantOp(g, leaves, e, args())
=======
			return leaves.value.kind === "arm" && readsArmField(leaves.value.tag, e)
				? { kind: "field", attribute: textAt(at(e, "op"), "field") }
				: variantOp(g, leaves, e, args())
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			return leaves.value.kind === "arm" && readsArmField(leaves.value.tag, e)
				? { kind: "field", attribute: textAt(at(e, "op"), "field") }
				: variantOp(g, leaves, e, args())
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			return leaves.value.kind === "arm" && readsArmField(leaves.value.tag, e)
				? { kind: "field", attribute: textAt(at(e, "op"), "field") }
				: variantOp(g, leaves, e, args())
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "compare": {
			const op = textAt(e, "op")
			if (op === "eq" || op === "ne" || op === "lt" || op === "le" || op === "gt" || op === "ge") {
				return { kind: "compare", op, left: sub("left"), right: sub("right") }
			}
			gap(g, `the comparison ${op}`)
			return noExpr
		}
		case "between":
			return { kind: "between", arg: sub("arg"), low: sub("low"), high: sub("high") }
		case "in":
			return {
				kind: "in",
				arg: sub("arg"),
				values: nonEmpty(
					g,
					Arr.map(listAt(e, "values"), (v) => valueOf(g, v)),
					"in over no value",
					{ kind: "boolean", boolean: false }
				)
			}
		case "and":
		case "or":
			return {
				kind: kindOf(e) === "and" ? "and" : "or",
				args: nonEmpty(g, args(), "a connective of no argument", noExpr)
			}
		case "not":
			return { kind: "not", arg: sub("arg") }
		case "allen":
			return {
				kind: "compute",
				fn: "allen",
				args: [
					sub("left"),
					{ kind: "literal", value: { kind: "integer", integer: numberText(at(e, "mask")) } },
					sub("right")
				]
			}
		case "pointIn":
			return { kind: "compute", fn: "pointIn", args: [sub("point"), sub("range")] }
		case "absent":
		case "exists":
			return {
				kind: kindOf(e) === "absent" ? "antijoin" : "semijoin",
				source: sourceOf(g, leaves, at(e, "source")),
				bindings: bindingsOf(g, leaves, e, "bindings")
			}
		case "call":
			return {
				kind: "call",
				function: textAt(e, "function"),
				args: argumentsOf(g, leaves, e, "args")
			}
		case "closedAt":
			return {
				kind: "constantAt",
				relation: textAt(e, "relation"),
				attribute: textAt(e, "field"),
				key: nonEmpty(g, args(), "a constant read by no key", noExpr)
			}
		case "closedHas":
			return {
				kind: "constantHas",
				relation: textAt(e, "relation"),
				key: nonEmpty(g, args(), "a constant read by no key", noExpr)
			}
		default:
			gap(g, `a ${kindOf(e)} term`)
			return noExpr
	}
}

/** A v1 guard over a subject as the predicate it states: the subject nonzero, nonnegative, positive, finite or within bounds. */
const guardOf = (g: Gather, guard: Json, subject: Expr): Expr => {
	const zero: Expr = { kind: "literal", value: { kind: "integer", integer: "0" } }
	const infinity = (text: string): Expr => ({
		kind: "literal",
		value: { kind: "typed", type: { kind: "float8" }, text }
	})
	switch (kindOf(guard)) {
		case "nonzero":
			return { kind: "compare", op: "ne", left: subject, right: zero }
		case "nonnegative":
			return { kind: "compare", op: "ge", left: subject, right: zero }
		case "positive":
			return { kind: "compare", op: "gt", left: subject, right: zero }
		case "finite":
			return {
				kind: "and",
				args: [
					{ kind: "compare", op: "gt", left: subject, right: infinity("-Infinity") },
					{ kind: "compare", op: "lt", left: subject, right: infinity("Infinity") }
				]
			}
		case "within":
			return {
				kind: "between",
				arg: subject,
				low: { kind: "literal", value: valueOf(g, at(guard, "low")) },
				high: { kind: "literal", value: valueOf(g, at(guard, "high")) }
			}
		default:
			gap(g, `a ${kindOf(guard)} guard`)
			return zero
	}
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * Whether a v1 term is a field op of the arm `tag` over its whole value: in that arm's check, the arm's field itself,
 * the one term an arm's check reads (a field op of another arm over it, or the value read whole, is a gap where its
 * `value` leaf is read).
 */
const readsArmField = (tag: string, e: Json): boolean => {
	const op = at(e, "op")
	const args = listAt(e, "args")
	return (
		kindOf(op) === "field" &&
		textAt(op, "handle") === tag &&
		args.length === 1 &&
		Arr.every(args, (a) => kindOf(a) === "value")
	)
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A variant operation: its tag, an arm's field, or a made value; a digest has no v2 term. */
const variantOp = (g: Gather, leaves: Leaves, e: Json, args: ReadonlyArray<Expr>): Expr => {
	const op = at(e, "op")
	const first = Option.getOrElse(Arr.head(args), () => noExpr)
	switch (kindOf(op)) {
		case "tag":
			return { kind: "sumTag", arg: first }
		case "field":
			return {
				kind: "sumAttribute",
				arg: first,
				tag: textAt(op, "handle"),
				attribute: textAt(op, "field")
			}
		case "make": {
			const variant = at(op, "variant")
			const sum = typeOf(g, leaves.named, variant)
			const handle = textAt(op, "handle")
			const arm = Arr.findFirst(listAt(variant, "arms"), (a) => textAt(a, "handle") === handle)
			const names = Option.match(arm, {
				onNone: () => [],
				onSome: (a) => Arr.map(listAt(a, "fields"), (f) => textAt(f, "name"))
			})
			return {
				kind: "sumMake",
				sum: sum.kind === "sum" ? sum.name : "",
				tag: handle,
				attributes: Arr.zipWith(names, args, (name, value) => ({ name, value }))
			}
		}
		default:
			gap(g, `the variant operation ${kindOf(op)}`)
			return noExpr
	}
}

/** The v1 handles of a closed relation (a roster), in order. */
export const handlesOf = (closed: Json): ReadonlyArray<string> => textsAt(closed, "handles")
