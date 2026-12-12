import type { Refused } from "#compiler/core/refusals.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { type Carrier, rangeCarriers } from "#compiler/ir/scalar.ts"

/** A position's admission: `admitted`, or its refusal, a rule of the language (core/refusals.ts). */
type Admission = "admitted" | Refused

/** A carrier's positions (carrierPositions): each `admitted`, or its refusal. */
interface Positions {
	readonly domainBase: Admission
	readonly accumulated: Admission
	readonly armField: Admission
}

/** No variant arm holds a field of it (carrierPositions `armField`). */
const unarmed =
	"a variant arm's field is a value of a type that is no variant, bytea, sort key, search document, vector or money"

/** An accumulated field is of none of it (carrierPositions `accumulated`). */
const unaccumulated =
	"an accumulated field is of a value type: no range, vector or field of a writing of its own"

/** No domain is over an exact value (carrierPositions `domainBase`). */
const noExactDomain =
	"no domain is over an exact value of any size: declare it over int8, numeric(p, s) or money"

/** Every position admitted. */
const everywhere = {
	domainBase: "admitted",
	accumulated: "admitted",
	armField: "admitted"
} as const

/**
 * The positions a stored type takes, by its carrier, the one roster every admission reads, the runtime builders' and the
 * field constructors' types alike (types/fields/constructors.ts DomainConstructor, Accumulable, ArmsAdmitted): each is
 * `admitted`, or the refusal's text, a rule of the language (Refused):
 * - `domainBase`: a domain over it (scalar/registry.ts domainOver);
 * - `accumulated`: an accumulated field of it, a fold's accumulator or a copy along a family axis (schema/relation.ts
 *   accumulatedField, ir/desc.ts writingTypeHolds);
 * - `armField`: a variant arm's field of it (scalar/registry.ts armFieldRefusal), whose spec is an arm carrier's
 *   (ArmCarrier, scalar/values/identity.ts VariantFieldSpec).
 *
 * A domain takes its base's positions: each is read off its resolved carrier, through every domain, never off a
 * Description's kind. A bare uuid is no column's and no arm field's, a rule of its own (scalar/minted.ts
 * unnamedIdRefusal); the instant, the database's clock's, is apart (ir/instant.ts).
 */
export const carrierPositions = {
	int2: everywhere,
	int4: everywhere,
	int8: everywhere,
	numeric: everywhere,
	float4: everywhere,
	float8: everywhere,
	/** Money travels as numeric text its statement converts, where a record attribute is read by its own type's input. */
	money: { domainBase: "admitted", accumulated: "admitted", armField: unarmed },
	bool: everywhere,
	uuid: everywhere,
	date: everywhere,
	inet: everywhere,
	cidr: everywhere,
	text: everywhere,
	/** bytea is stored only, written and read back whole, in chunks of its own. */
	bytes: {
		domainBase:
			"bytea is stored only, written and read back whole: no key, rule, computation, parameter or filter reads them",
		accumulated:
			"bytea is stored only, written and read back whole: no key, rule, computation, parameter or filter reads them",
		armField: unarmed
	},
	sha256: {
		domainBase:
			"a digest is never a domain's base: its one predicate is its length, which its domain holds",
		accumulated: "admitted",
		armField: "admitted"
	},
	code: everywhere,
	bits: {
		domainBase:
			"no domain is over a set over a roster, whose hole and padding bits no predicate keeps apart",
		accumulated: "admitted",
		armField: "admitted"
	},
	range4: { domainBase: "admitted", accumulated: unaccumulated, armField: "admitted" },
	range8: { domainBase: "admitted", accumulated: unaccumulated, armField: "admitted" },
	rangeDate: { domainBase: "admitted", accumulated: unaccumulated, armField: "admitted" },
	/** A vector's dimensions no record text states, and a fold combines none. */
	vector: { domainBase: "admitted", accumulated: unaccumulated, armField: unarmed },
	/** A search document is PostgreSQL's parse of its row's texts, which no predicate reads and no fold makes. */
	tsvector: {
		domainBase:
			"no domain is over a search document: it is PostgreSQL's parse of its row's texts, which no predicate reads",
		accumulated:
			"a search document is PostgreSQL's parse of texts, which searchDocument's generation makes or its caller writes as a read delivered it: no accumulated field is of its type",
		armField: unarmed
	},
	exactInteger: { domainBase: noExactDomain, accumulated: "admitted", armField: "admitted" },
	exactMoney: { domainBase: noExactDomain, accumulated: "admitted", armField: unarmed },
	/** A sort key is its text's, which a generation computes: no predicate refines it and no fold or arm holds one. */
	enUsAl2Key: {
		domainBase: "no domain is over a sort key: it is its text's, which Text.enUsAl2Key computes",
		accumulated: "a sort key is its text's, which Text.enUsAl2Key computes: no accumulated field is of its type",
		armField: unarmed
	},
	/** A sum is never an arm of another, so a value has one tag; its domain holds its arms. */
	variant: {
		domainBase:
			"no domain is over a variant: its domain holds its arms, and each arm field's type holds its own predicate",
		accumulated: "admitted",
		armField: unarmed
	}
} as const satisfies { readonly [C in Carrier]: Positions }

/** A position a stored type takes (carrierPositions). */
export type Position = keyof Positions

/** The carriers a position admits. */
export type AdmittedAt<P extends Position> = {
	readonly [C in Carrier]: (typeof carrierPositions)[C][P] extends "admitted" ? C : never
}[Carrier]

/** The carriers a variant arm's field may be of (carrierPositions `armField`). */
export type ArmCarrier = AdmittedAt<"armField">

/** Whether `carrier` is admitted at `position`, as carrierPositions states it. */
export const admitsAt = <P extends Position>(
	carrier: Carrier,
	position: P
): carrier is AdmittedAt<P> => carrierPositions[carrier][position] === "admitted"

/**
 * Whether the type a FieldDesc declares is admitted at `position`, read off its kind before its rosters resolve, through
 * every domain: a pg type is its carrier, and every carrier a kind may resolve to (a range's three) is admitted alike,
 * so the reading is its resolved carrier's (admitsAt). A decoded declaration is held to it (ir/desc.ts writingTypeHolds).
 */
export const declaredAdmits = (desc: FieldDesc, position: Position): boolean => {
	switch (desc.kind) {
		case "pg":
			return admitsAt(desc.type, position)
		case "numeric":
		case "computedNumeric":
			return admitsAt("numeric", position)
		case "exact":
			return admitsAt(desc.carrier, position)
		case "uuid":
			return admitsAt("uuid", position)
		case "bytea":
			return admitsAt("bytes", position)
		case "sha256":
			return admitsAt("sha256", position)
		case "enUsAl2Key":
			return admitsAt("enUsAl2Key", position)
		case "text":
		case "pattern":
			return admitsAt("text", position)
		case "closedId":
			return admitsAt("code", position)
		case "bit":
			return admitsAt("bits", position)
		case "vector":
			return admitsAt("vector", position)
		case "search":
			return admitsAt("tsvector", position)
		case "range":
			return rangeCarriers.every((carrier) => admitsAt(carrier, position))
		case "domain":
			return declaredAdmits(desc.base, position)
		case "variant":
			return admitsAt("variant", position)
	}
}
