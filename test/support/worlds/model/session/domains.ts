import { Array as Arr, Number as Num, Record as Rec } from "effect"
import type { LawId } from "#compiler/core/ids.ts"
import { isRange } from "#test/support/laws/model.ts"
import { rosterMembers } from "#test/support/worlds/model/rosters.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import type {
	BaseSpec,
	FieldDomain,
	HostFact,
	InstalledNames,
	SqlState,
	HostValue
} from "#test/support/worlds/model/types.ts"

import { regex } from "arkregex"
import { isStorableText } from "#test/support/storable.ts"
/**
 * A domain PostgreSQL installs as a DOMAIN whose CHECK is a law of its own: a domain keeps its integers in
 * [min, max], a refined text its pattern.
 */
export type LawDomain = Extract<FieldDomain, { readonly kind: "domain" | "text" }>

/**
 * The key `InstalledNames.domains` holds a law domain's CHECK law under, as the base declares the domain: a domain's
 * name, a refined text's regex literal `/pattern/flags`. A domain's name is an identifier, so no domain's key
 * begins with the slash every text's does.
 */
export const domainLawKey = (domain: LawDomain): string =>
	domain.kind === "domain" ? domain.name : `/${domain.pattern}/${domain.flags}`

/**
 * A fault of a value's base type: a value of another type altogether, an integer or a range past its type's range, a
 * handle outside its roster, or a text PostgreSQL cannot hold. grizzle's encoder refuses it before any SQL, and
 * PostgreSQL's input function as it reads a direct writer's literal.
 */
type EncodingFault = "type" | "range" | "roster" | "unholdable"

/**
 * Why a value is not one of its field's domain: a fault of its base type, or a value of the base type that its law
 * domain's CHECK refuses, an integer past its domain's bounds or a text past its pattern. grizzle's encoder checks
 * the base type alone and admits such a value; the domain's CHECK refuses it as a statement casts it.
 */
type DomainFault =
	| { readonly kind: "encoding"; readonly fault: EncodingFault }
	| { readonly kind: "check"; readonly domain: LawDomain }

const typeFault: DomainFault = { kind: "encoding", fault: "type" }
const rangeFault: DomainFault = { kind: "encoding", fault: "range" }
const rosterFault: DomainFault = { kind: "encoding", fault: "roster" }
const unholdableFault: DomainFault = { kind: "encoding", fault: "unholdable" }

/** Whether a number is an integer of `bits` bits: every safe integer is a 64-bit one. */
const fits = (value: number, bits: 16 | 32 | 64): boolean =>
	Number.isSafeInteger(value) &&
	(bits === 64 || (value >= -(2 ** (bits - 1)) && value < 2 ** (bits - 1)))

const uuidPattern = regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", "i")

/** What a field's domain, of `base`, makes of a value: undefined when it admits it. */
const domainFault = (
	base: BaseSpec,
	domain: FieldDomain,
	value: HostValue
): DomainFault | undefined => {
	switch (domain.kind) {
		case "uuid":
			return typeof value === "string" && uuidPattern.test(value) ? undefined : typeFault
		case "text":
			if (typeof value !== "string") {
				return typeFault
			}
			if (!isStorableText(value)) {
				return unholdableFault
			}
			return domain.matcher.test(value) ? undefined : { kind: "check", domain }
		case "integer":
			if (typeof value !== "number") {
				return typeFault
			}
			return fits(value, domain.bits) ? undefined : rangeFault
		case "domain":
			if (typeof value !== "number") {
				return typeFault
			}
			if (!fits(value, domain.bits)) {
				return rangeFault
			}
			return Num.between(value, { minimum: domain.min, maximum: domain.max })
				? undefined
				: { kind: "check", domain }
		case "boolean":
			return typeof value === "boolean" ? undefined : typeFault
		case "handle":
			return typeof value === "string" && rosterMembers(base, domain.closed).includes(value)
				? undefined
				: rosterFault
		case "range":
			if (!isRange(value)) {
				return typeFault
			}
			return fits(value.start, domain.bits) &&
				fits(value.end, domain.bits) &&
				value.start < value.end
				? undefined
				: rangeFault
	}
}

/**
 * Whether a value is one of its field's domain, domainFault admitting it: what grizzle admits as a literal of the field
 * in a query, its builder refusing a fault of the base type (MalformedDescription: a uuid of another form, an integer
 * past its type, a handle outside its roster, a text holding U+0000) and its compile a value the field's law domain
 * refuses (DomainLiteral: a text past its pattern, an integer past its domain).
 */
export const inFieldDomain = (base: BaseSpec, domain: FieldDomain, value: HostValue): boolean =>
	domainFault(base, domain, value) === undefined

/**
 * One value a statement writes, at a field of the relation it writes, of the field's domain; none where the statement
 * leaves the field out.
 */
export interface Cell {
	readonly field: string
	readonly domain: FieldDomain
	readonly value: HostValue | undefined
}

/** A field whose value its law domain's CHECK refuses, with that domain. */
export interface CheckedField {
	readonly field: string
	readonly domain: LawDomain
}

/**
 * What the values a statement writes meet: a fault of a base type first, which the encoder (a Db) or the literal's
 * input function (a direct writer) meets before the statement runs; else the fields whose law domain's CHECK refuses a
 * value, each once, all met as the statement casts its values, in an order the model leaves open. PostgreSQL names the
 * domain alone; a Db names a pattern's refusal by the field.
 */
export type RowFault =
	| { readonly kind: "encoding"; readonly fault: EncodingFault }
	| { readonly kind: "checks"; readonly fields: Arr.NonEmptyReadonlyArray<CheckedField> }

/** The fault of the cells a statement writes; a cell the statement leaves out is a value of no type. */
export const rowFault = (base: BaseSpec, cells: ReadonlyArray<Cell>): RowFault | undefined => {
	const checks = new Map<string, CheckedField>()
	for (const cell of cells) {
		const fault = cell.value === undefined ? typeFault : domainFault(base, cell.domain, cell.value)
		if (fault?.kind === "encoding") {
			return fault
		}
		if (fault !== undefined) {
			checks.set(cell.field, { field: cell.field, domain: fault.domain })
		}
	}
	const [first, ...rest] = checks.values()
	return first === undefined ? undefined : { kind: "checks", fields: [first, ...rest] }
}

/** The cells of a fact written into a relation, at the fields it carries, in the relation's field order. */
export const factCells = (
	base: BaseSpec,
	relation: string,
	fact: HostFact,
	carried: ReadonlyArray<string>
): ReadonlyArray<Cell> =>
	Arr.flatMap(relationSpecOf(base, relation)?.fields ?? [], (field) =>
		carried.includes(field.name)
			? [{ field: field.name, domain: field.domain, value: fact[field.name] }]
			: []
	)

/** Whether a field's domain is a law domain: a domain or a refined text. */
export const lawDomainOf = (domain: FieldDomain): LawDomain | undefined =>
	domain.kind === "domain" || domain.kind === "text" ? domain : undefined

/** The law domains of a base's relation fields, each once. */
export const lawDomainsOf = (base: BaseSpec): ReadonlyArray<LawDomain> => [
	...new Map(
		Arr.flatMap(base.relations, (r) =>
			Arr.flatMap(r.fields, (f) => {
				const domain = lawDomainOf(f.domain)
				return domain === undefined ? [] : [[domainLawKey(domain), domain] as const]
			})
		)
	).values()
]

/**
 * The laws a law domain's CHECK names where PostgreSQL alone reports it, to a direct writer or reader, by the domain and
 * never the column: every law the installation's constraint map gives the DOMAIN's CHECK. Every domain has its one; a
 * refined text has them where the installation installs a DOMAIN for it that types a stored field, and none for a
 * pattern that admits every text or one only a context field carries.
 */
export const installedCheck = (
	names: InstalledNames,
	domain: LawDomain
): Arr.NonEmptyReadonlyArray<LawId> | undefined => {
	const key = domainLawKey(domain)
	return Rec.has(names.domains, key) ? names.domains[key] : undefined
}

/** The CHECK laws of a law domain a value breaks: a domain that refuses a value has a CHECK, so the installation names
 * its laws. */
export const checkLaws = (
	names: InstalledNames,
	domain: LawDomain
): Arr.NonEmptyReadonlyArray<LawId> => {
	const law = installedCheck(names, domain)
	if (law === undefined) {
		throw new Error(
			`the installation names no CHECK law of the domain ${domainLawKey(domain)}, which refuses a value`
		)
	}
	return law
}

/**
 * The law a Db's refusal names for a field of `relation` whose law domain's CHECK refuses its value: a domain's law,
 * or the field's own pattern law, which the host decides by the column, never another field the pattern's domain types.
 */
export const fieldLaw = (names: InstalledNames, relation: string, checked: CheckedField): LawId => {
	if (checked.domain.kind === "domain") {
		const [law, ...more] = checkLaws(names, checked.domain)
		if (more.length > 0) {
			throw new Error(
				`the domain ${checked.domain.name}'s domain names ${more.length + 1} laws, where it states one`
			)
		}
		return law
	}
	const law = names.patterns[relation]?.[checked.field]
	if (law === undefined) {
		throw new Error(
			`the installation names no pattern law of ${relation}.${checked.field}, whose domain refuses a value`
		)
	}
	return law
}

/**
 * The SQLSTATE PostgreSQL meets a base type's fault with as it reads a direct writer's literal: a handle outside its
 * roster or a malformed value is invalid text for its type (22P02), an integer past its type out of range (22003), and
 * a text PostgreSQL cannot hold an encoding error.
 */
export const encodingState = (fault: EncodingFault): SqlState => {
	switch (fault) {
		case "roster":
		case "type":
			return "22P02"
		case "range":
			return "22003"
		case "unholdable":
			return "other"
	}
}
