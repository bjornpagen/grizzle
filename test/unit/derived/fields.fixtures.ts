/** What the properties of fields.test.ts read: its spaces, models and helpers. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	subarray,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import type { OpenExpr } from "#compiler/ir/open.ts"
import { type TextSearchConfiguration, textSearchConfigurations } from "#compiler/ir/search.ts"
import { numericMaxFractionDigits, numericMaxIntegerDigits } from "#compiler/scalar/values/fault.ts"
import {
	fieldSketchGen,
	type PlainMember,
	type SketchedField
} from "#test/support/unit/schema/field-sketch.ts"
import { upTo } from "#test/support/up-to.ts"

/** A relation of drawn fields: each roster's handle count, and its fields' types, each domain named by its field. */
interface DeclaredCase {
	readonly rosters: Arr.NonEmptyReadonlyArray<number>
	readonly fields: Arr.NonEmptyReadonlyArray<SketchedField>
}

export const handlesOf = (count: number): Arr.NonEmptyReadonlyArray<string> =>
	Arr.prepend(
		Arr.map(
			upTo(count - 1, (i) => i + 1),
			(h) => `h${h}`
		),
		"h0"
	)

const declaredGen: Gen<DeclaredCase> = (source) => {
	const rosters = nonEmpty(source.draw(array(int(1, 3), { min: 1, max: 2 })), "the rosters")
	const fields = nonEmpty(
		source.draw(array(fieldSketchGen(rosters.length, constant("C")), { min: 1, max: 4 })),
		"the fields"
	)
	return {
		rosters,
		fields: Arr.map(fields, (f, i): SketchedField =>
			f.kind === "domain" ? { ...f, name: `C${i}` } : f
		)
	}
}

/**
 * A declared field's kind, a `pg` member's by its member: each member is a descriptor of its own, which its own arm of
 * declaredDescOf gives back, so a case of one member reaches no other's.
 */
export type DeclaredFeature = `kind ${Exclude<SketchedField["kind"], "pg">}` | `pg ${PlainMember}`

/**
 * Where a derived definition's cast stands: in its head; in an aggregate of its head, the ledger's LastPresence,
 * `r.max(Type.cast(…, LastBeacon))`; or in the head of a query its definition imports, a canonical relation of its own,
 * PresentTime's import, its pieces cast to PieceStart.
 */
type CastSite = "head" | "max" | "import"

/**
 * Domains over bigint, each checked or not, the ones a relation declares, the one a derived field is cast to, and
 * where the cast stands.
 */
interface DomainCase {
	readonly domains: ReadonlyArray<boolean>
	readonly declared: ReadonlyArray<number>
	readonly target: number
	readonly site: CastSite
}

/** A domain predicate VALUE >= 0, as Logic.ge records it. */
export const nonNegative: OpenExpr = {
	kind: "compare",
	op: "ge",
	left: { kind: "value" },
	right: { kind: "literal", value: 0n }
}

const domainCaseGen: Gen<DomainCase> = (source) => {
	const domains = source.draw(array(boolean, { min: 1, max: 3 }))
	return {
		domains,
		declared: source.draw(subarray(upTo(domains.length, (i) => i))),
		target: source.draw(int(0, domains.length - 1)),
		site: source.draw(element(["head", "max", "import"] as const))
	}
}

/** Where a derived field holds a variant column: its definition's head, or the head of a query the definition imports. */
export type VariantSite = "head" | "import"

/**
 * A variant a derived field holds, qti-pie's QtiValue's shape, two arms of two fields each: whether each arm states
 * the check that orders its two fields, and where the definition finds its column.
 */
export interface VariantCase {
	readonly checks: readonly [boolean, boolean]
	readonly site: VariantSite
}

export const variantCaseGen: Gen<VariantCase> = (source) => ({
	checks: [source.draw(boolean), source.draw(boolean)],
	site: source.draw(element(["head", "import"] as const))
})

/**
 * A stored field of a read's column, one of the three kinds a records relation keeps of a read's heading: a search
 * document of a configuration (tsvector), numeric of no typmod within a computed bound (numeric.within), or at
 * numeric's own limits (numeric, the bound's one descriptor), and an instant stored as it is (instant.stored).
 */
export type StoredKind =
	| { readonly kind: "search"; readonly configuration: TextSearchConfiguration }
	| { readonly kind: "bound"; readonly digits: number; readonly scale: number }
	| { readonly kind: "own limits" }
	| { readonly kind: "stored instant" }

const storedKindGen: Gen<StoredKind> = weighted<StoredKind>([
	[2, (s) => ({ kind: "search", configuration: s.draw(element(textSearchConfigurations)) })],
	[
		3,
		(s) => ({
			kind: "bound",
			digits: s.draw(int(-numericMaxFractionDigits, numericMaxIntegerDigits - 1)),
			scale: s.draw(int(0, numericMaxFractionDigits))
		})
	],
	[1, () => ({ kind: "own limits" })],
	[1, () => ({ kind: "stored instant" })]
])

/** The declared-type property's situations: each plain pg type and each other kind of field. */
export const declaredSituations = [
	"pg int2",
	"pg int4",
	"pg int8",
	"pg float4",
	"pg float8",
	"pg money",
	"pg bool",
	"kind numeric",
	"kind uuid",
	"kind text",
	"kind domain",
	"kind range",
	"kind closedId",
	"kind bits",
	"kind vector"
] as const satisfies ReadonlyArray<DeclaredFeature>

/** The field of the declared kind `situation` names, over one roster of one handle. */
const declaredOf = (situation: (typeof declaredSituations)[number]): SketchedField => {
	switch (situation) {
		case "pg int2":
		case "pg int4":
		case "pg int8":
		case "pg float4":
		case "pg float8":
		case "pg money":
		case "pg bool":
			return { kind: "pg", member: pgMemberOf[situation] }
		case "kind numeric":
			return { kind: "numeric", precision: 10, scale: 2 }
		case "kind uuid":
			return { kind: "uuid" }
		case "kind text":
			return { kind: "text", pattern: { kind: "wildcard" } }
		case "kind domain":
			return { kind: "domain", name: "C0", base: { kind: "uuid" } }
		case "kind range":
			return { kind: "range", endpoint: "integer", width: Option.none() }
		case "kind closedId":
			return { kind: "closedId", roster: 0 }
		case "kind bits":
			return { kind: "bits", roster: 0 }
		case "kind vector":
			return { kind: "vector", dimensions: 3 }
	}
}

/** The plain member each pg situation names. */
const pgMemberOf = {
	"pg int2": "int2",
	"pg int4": "int4",
	"pg int8": "int8",
	"pg float4": "float4",
	"pg float8": "float8",
	"pg money": "money",
	"pg bool": "bool"
} as const satisfies {
	readonly [S in `pg ${PlainMember}` & (typeof declaredSituations)[number]]: PlainMember
}

/**
 * The declared-type property's space: declaredGen, and a steered case whose turn aims at a pending situation drawn at
 * it, a line of the one field of the kind it names (declaredOf), so the steered phase reaches every situation in at
 * most as many cases as there are.
 */
export const declaredSpace: Aimed<DeclaredCase, DeclaredFeature> = aimed(declaredGen, {
	"pg int2": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg int2")] }),
	"pg int4": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg int4")] }),
	"pg int8": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg int8")] }),
	"pg float4": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg float4")] }),
	"pg float8": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg float8")] }),
	"pg money": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg money")] }),
	"pg bool": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("pg bool")] }),
	"kind numeric": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind numeric")] }),
	"kind uuid": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind uuid")] }),
	"kind text": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind text")] }),
	"kind domain": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind domain")] }),
	"kind range": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind range")] }),
	"kind closedId": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind closedId")] }),
	"kind bits": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind bits")] }),
	"kind vector": constant<DeclaredCase>({ rosters: [1], fields: [declaredOf("kind vector")] })
})

/** The cast-domain property's situations: who declares the domain, and where the cast stands. */
export const castSituations = [
	"by a relation",
	"by the cast alone",
	"head",
	"max",
	"import"
] as const

export type CastDomainFeature = (typeof castSituations)[number]

/** One checked domain, declared by a relation or by the cast alone, the cast at `site`. */
const castAt = (declared: boolean, site: CastSite): Gen<DomainCase> =>
	constant<DomainCase>({ domains: [true], declared: declared ? [0] : [], target: 0, site })

/** A case that reaches `situation` on every draw: the domain declared by a relation or not, or the cast at a site. */
const castAim = (situation: CastDomainFeature): Gen<DomainCase> => {
	switch (situation) {
		case "by a relation":
			return castAt(true, "head")
		case "by the cast alone":
			return castAt(false, "head")
		case "head":
		case "max":
		case "import":
			return map(domainCaseGen, (k): DomainCase => ({ ...k, site: situation }))
	}
}

/**
 * The cast-domain property's space: domainCaseGen, and a steered case whose turn aims at a pending situation drawn at
 * it (castAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const domainCaseSpace: Aimed<DomainCase, CastDomainFeature> = aimed(domainCaseGen, {
	"by a relation": castAim("by a relation"),
	"by the cast alone": castAim("by the cast alone"),
	head: castAim("head"),
	max: castAim("max"),
	import: castAim("import")
})

/** The stored-kind property's situations, each a stored kind's. */
export const storedSituations = [
	"a search document",
	"a computed numeric",
	"numeric's own limits",
	"an instant stored as it is"
] as const

export type StoredKindFeature = (typeof storedSituations)[number]

/** A stored kind that reaches `situation` on every draw. */
const storedAim = (situation: StoredKindFeature): Gen<StoredKind> => {
	switch (situation) {
		case "a search document":
			return map(element(textSearchConfigurations), (configuration): StoredKind => ({
				kind: "search",
				configuration
			}))
		case "a computed numeric":
			return constant<StoredKind>({ kind: "bound", digits: 10, scale: 2 })
		case "numeric's own limits":
			return constant<StoredKind>({ kind: "own limits" })
		case "an instant stored as it is":
			return constant<StoredKind>({ kind: "stored instant" })
	}
}

/**
 * The stored-kind property's space: storedKindGen, and a steered case whose turn aims at a pending situation drawn at
 * it (storedAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const storedKindSpace: Aimed<StoredKind, StoredKindFeature> = aimed(storedKindGen, {
	"a search document": storedAim("a search document"),
	"a computed numeric": storedAim("a computed numeric"),
	"numeric's own limits": storedAim("numeric's own limits"),
	"an instant stored as it is": storedAim("an instant stored as it is")
})
