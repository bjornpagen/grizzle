/** What the property of lookup-entries.test.ts reads: its space, its model of a lookup's entry and each case's schema. */

import { defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	element,
	type Gen,
	int,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import type { EntryRole } from "#compiler/core/identity.ts"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import type { IndexRequest } from "#compiler/ir/products.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { keyBuilder, onBuilder } from "#compiler/schema/statements.ts"
import type { AccessUse } from "#compiler/sql/requests.ts"
import { everyRow } from "#compiler/sql/requests.ts"
import { accessKeys } from "#test/support/access-keys.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"
import {
	btreeTupleBytes,
	type Datum,
	datumOf,
	Kind,
	keyFieldDescriptor,
	keyFieldGen,
	type KeyFieldSketch,
	ownValue,
	postgresBtreeMaxItem
} from "#test/support/unit/schema/representability.fixtures.ts"

/**
 * The uses a workload's B-tree request is drawn under, each with what it does with its keys: a lookup binds each by
 * equality; a range binds every key but its last, which it reads in its order; a prefix search every key but its last,
 * a prefix of which it matches; a page and a take seek bind a prefix of its keys, those its equalities fix, and read
 * every key after it in its order.
 */
const uses = [
	"equality lookup",
	"range",
	"prefix search",
	"page seek",
	"take seek"
] as const satisfies ReadonlyArray<AccessUse>

type Use = (typeof uses)[number]

/**
 * A case: the request's keys, each a field of R drawn over pg_type's sizes (a fixed-width type, numeric(p, s), a text
 * bounded by its pattern or a domain, or of no byte bound), its use, and whether R declares a candidate key over the
 * same fields, refused where it could outgrow BTMaxItemSize.
 */
interface LookupSketch {
	readonly fields: Arr.NonEmptyReadonlyArray<KeyFieldSketch>
	readonly use: Use
	/** How many of its keys, from the first, it binds by equality (AccessPath `fixed`), as its use allows. */
	readonly fixed: number
	readonly keyed: boolean
}

/** How many of `keys` keys a request of `use` binds by equality: a seek's drawn prefix, before at least one it orders. */
const fixedGen =
	(use: Use, keys: number): Gen<number> =>
	(source) => {
		switch (use) {
			case "equality lookup":
				return keys
			case "range":
			case "prefix search":
				return keys - 1
			case "page seek":
			case "take seek":
				return source.draw(int(0, keys - 1))
		}
	}

const drawnGen: Gen<LookupSketch> = (source) => {
	const [first, ...rest] = source.draw(array(keyFieldGen, { min: 1, max: 4 }))
	const fields: Arr.NonEmptyReadonlyArray<KeyFieldSketch> = [first ?? { kind: "wildcard" }, ...rest]
	const use = source.draw(element(uses))
	return {
		fields,
		use,
		fixed: source.draw(fixedGen(use, fields.length)),
		keyed: source.draw(boolean)
	}
}

/**
 * A seek whose fixed prefix leads with a text of no byte bound, then any keys it fixes or orders: no entry holds the
 * fixed text, and R declares no digest of it to seek by, so the request is refused naming it.
 */
const seekGen: Gen<LookupSketch> = (source) => {
	const others = source.draw(array(keyFieldGen, { min: 1, max: 3 }))
	const fields: Arr.NonEmptyReadonlyArray<KeyFieldSketch> = [{ kind: "wildcard" }, ...others]
	const use = source.draw(element(["page seek", "take seek"] as const))
	return { fields, use, fixed: source.draw(int(1, fields.length - 1)), keyed: false }
}

/** A text of an octet bound past what any entry holds, even alone. */
const pastLimit: Gen<KeyFieldSketch> = (source) => ({
	kind: "octet domain",
	bytes: source.draw(int(2700, 2800))
})

/**
 * A request of one key, a text of an octet bound past any entry, which it reads in its order or matches a prefix of
 * under `use`: left out, it leaves no column, so the request is refused naming it.
 */
const pastGen =
	(use: Use): Gen<LookupSketch> =>
	(source) => ({ fields: [source.draw(pastLimit)], use, fixed: 0, keyed: false })

/**
 * A request of one key, a text of no byte bound, which it reads in its order or matches a prefix of: left out, it
 * leaves no column, and no entry holds it, so the request is refused as unbounded.
 */
const unboundedGen: Gen<LookupSketch> = (source) => ({
	fields: [{ kind: "wildcard" }],
	use: source.draw(element(["range", "prefix search", "page seek", "take seek"] as const)),
	fixed: 0,
	keyed: false
})

/**
 * A range whose equality prefix of keys of fixed width fits an entry and whose ranged key, last, is a text past any
 * entry, of an octet bound or of none, as qti-pie's Str(doc, path, value) is read by `value >= bound` at a (doc, path):
 * the ranged text is left out, a filter beside the prefix's index.
 */
const rangedGen: Gen<LookupSketch> = (source) => {
	const prefix = source.draw(
		array(
			element([
				{ kind: "fixed", type: "integer" } as const,
				{ kind: "fixed", type: "bigint" } as const
			]),
			{
				min: 1,
				max: 2
			}
		)
	)
	const last = source.draw(
		weighted([
			[1, pastLimit],
			[1, (): KeyFieldSketch => ({ kind: "wildcard" })]
		])
	)
	const fields = Arr.append(prefix, last)
	return {
		fields,
		use: source.draw(element(["range", "prefix search"] as const)),
		fixed: prefix.length,
		keyed: false
	}
}

/**
 * An equality lookup over two bounded texts whose entries fit alone and pass BTMaxItemSize together, beside any keys of
 * fixed width: the index leaves the wider out, a filter beside it, and holds the rest.
 */
const wideGen: Gen<LookupSketch> = (source) => {
	const others = source.draw(
		array(element([{ kind: "fixed", type: "integer" } as const]), { min: 0, max: 2 })
	)
	const fields: Arr.NonEmptyReadonlyArray<KeyFieldSketch> = [
		{ kind: "octet domain", bytes: source.draw(int(1400, 1600)) },
		{ kind: "octet domain", bytes: source.draw(int(1400, 1600)) },
		...others
	]
	return { fields, use: "equality lookup", fixed: fields.length, keyed: false }
}

export const lookupGen: Steered<LookupSketch, LookupFeature> = steeredAt(
	weighted([
		[5, drawnGen],
		[1, wideGen]
	]),
	{
		"refused naming an ordered text": pastGen("page seek"),
		"refused naming a prefixed text": pastGen("prefix search"),
		"an ordered key left out": rangedGen,
		"refused as unbounded": unboundedGen,
		"a seek's fixed text refused undigested": seekGen
	}
)

/** What each use does with a key past those it binds by equality, stated from the use alone. */
const pastRole: Readonly<Record<Use, EntryRole>> = {
	"equality lookup": "equality",
	range: "order",
	"prefix search": "prefix",
	"page seek": "order",
	"take seek": "order"
}

/** What each of a request's keys is to its entry: an equality for each it fixes, then its use's (`pastRole`). */
const rolesOf = (s: LookupSketch): ReadonlyArray<EntryRole> =>
	Array.from({ length: s.fields.length }, (_, at) => (at < s.fixed ? "equality" : pastRole[s.use]))

/**
 * The model's verdict on the request's created index, restated from PostgreSQL's B-tree item limit (BTMaxItemSize,
 * 2,704 bytes) and pg_type's sizes, every key as itself in any order (`btreeTupleBytes`): a request that binds a text of
 * no byte bound by equality is refused naming each such text, since no entry holds one and R declares no digest of it to
 * seek by (docs/limits.md "Keys and indexes"; DigestFault `undeclaredDigest`), and it binds none of R's keys; where its keys fit an entry,
 * every key; otherwise a key left out, the widest first (a key of no byte bound widest of all), the first of two as wide,
 * of those whose leaving takes no other key's order with it: each it binds by equality, and the last it holds, whatever
 * it does with it; until the rest fit, each left out a filter beside the index. A request left no key is refused by the
 * widest it binds: one of no byte bound as unbounded, one it reads in its order or matches a prefix of naming it, and
 * an equality for its bytes.
 */
type LookupVerdict =
	| { readonly kind: "undigested"; readonly fields: ReadonlyArray<string> }
	| { readonly kind: "installed"; readonly held: ReadonlyArray<number> }
	| { readonly kind: "unbounded" }
	| { readonly kind: "ordered"; readonly fields: ReadonlyArray<string> }
	| { readonly kind: "entry" }

/** A key's width where the index leaves keys out: its datum's bytes, a key of no byte bound the widest of all. */
const widthOf = (d: Datum | undefined): number => d?.bytes ?? Number.POSITIVE_INFINITY

export const lookupVerdict = (s: LookupSketch): LookupVerdict => {
	const roles = rolesOf(s)
	const own = Arr.map(s.fields, datumOf)
	const undigested = Arr.flatMap(s.fields, (f, i) =>
		roles[i] === "equality" && f.kind === "wildcard" ? [fieldName(i)] : []
	)
	if (undigested.length > 0) {
		return { kind: "undigested", fields: undigested }
	}
	const fits = (held: ReadonlyArray<number>): boolean => {
		const datums = Arr.map(held, (i) => own[i])
		const bounded = Arr.filter(datums, (d): d is Datum => d !== undefined)
		return bounded.length === datums.length && btreeTupleBytes(bounded) <= postgresBtreeMaxItem
	}
	let held: ReadonlyArray<number> = Arr.map(s.fields, (_, i) => i)
	while (!fits(held)) {
		const [first, ...rest] = Arr.filter(
			held,
			(i, place) => roles[i] === "equality" || place === held.length - 1
		)
		if (first === undefined) {
			break
		}
		const widest = Arr.reduce(rest, first, (w, i) => (widthOf(own[i]) > widthOf(own[w]) ? i : w))
		held = Arr.filter(held, (i) => i !== widest)
	}
	if (held.length > 0 && fits(held)) {
		return { kind: "installed", held }
	}
	const blame =
		held.length > 0
			? held
			: [
					Arr.reduce(
						Arr.map(s.fields, (_, i) => i),
						0,
						(w, i) => (widthOf(own[i]) > widthOf(own[w]) ? i : w)
					)
				]
	if (Arr.some(blame, (i) => own[i] === undefined)) {
		return { kind: "unbounded" }
	}
	const ordered = Arr.flatMap(blame, (i) =>
		roles[i] !== "equality" && !defined(own[i], "a bounded key").fixed ? [fieldName(i)] : []
	)
	return ordered.length > 0 ? { kind: "ordered", fields: ordered } : { kind: "entry" }
}

/** Whether a candidate key over the drawn fields fits its entry, every field as itself in any order. */
export const keyAdmitted = (s: LookupSketch): boolean => {
	const own = Arr.map(s.fields, datumOf)
	const bounded = Arr.filter(own, (d): d is Datum => d !== undefined)
	return bounded.length === own.length && btreeTupleBytes(bounded) <= postgresBtreeMaxItem
}

/** The name of R's field at `i`, a key of the request. */
export const fieldName = (i: number): string => `k${i}`

/** R, its key `id` and a field for each drawn key, and the candidate key over them where the case draws one, owned. */
export const lookupSchema = (s: LookupSketch) => {
	const fields = Rec.fromEntries(
		Arr.map(s.fields, (f, i) => [fieldName(i), keyFieldDescriptor(f, i)])
	)
	const names = Rec.keys(fields)
	const R = relation("R", { id: Id, ...fields }, ["id"], [])
	return ownValue(
		schema("Lookups", [Kind, R], s.keyed ? [keyBuilder(onBuilder(R, names), [])] : [], [])
	)
}

/** The case's one access request, over R's drawn fields in their order, under its use. */
const lookupRequest = (s: LookupSketch): IndexRequest => ({
	relation: "R",
	keys: accessKeys(
		Arr.map(s.fields, (_, i) => ({
			column: { kind: "field" as const, field: fieldName(i) },
			dir: "asc" as const,
			opclass: defaultOpclass
		})),
		s.fixed
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: s.use
})

/**
 * The installation of the case's schema with its request, stated twice, as two programs that read alike contribute it
 * (the workload extension): the index created for the first serves the second, by the keys that fit its entry where it
 * leaves some out.
 */
export const installLookup = (s: LookupSketch) => {
	const owned = succeeded(lookupSchema(s), "the case's schema owned")
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting([lookupRequest(s), lookupRequest(s)])]
	})
}

export type LookupFeature =
	| "every key held"
	| "an equality left out"
	| "a text of no bound refused undigested"
	| "an ordered key held beside a filter"
	| "refused naming an ordered text"
	| "refused naming a prefixed text"
	| "an ordered key left out"
	| "refused as unbounded"
	| "served by the key's index"
	| "a seek's fixed text refused undigested"
