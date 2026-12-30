/**
 * Reads across installations: a publication offers a projection of one of its installation's relations (`g.publish`),
 * a grant authorizes principals of other installations to read it (`g.grant`), and an installation imports a
 * publication as a relation of its own (`g.import`).
 *
 * Identity and authorization are declared apart. A publication's identity is its relation and attributes alone, so its
 * definition digest never depends on who reads it, and the publisher's module imports none of its readers'. A grant
 * names the publication and the principals it is offered to, in a module that imports both sides (the publisher's
 * authorization, beside its schema module), so no module graph between a publisher and its readers is a cycle.
 *
 * Every reference is a value, never a name: a publication's attributes are handles of its relation's row, a grant's
 * principals are the principals themselves (each installation found from the layer that declares it), and an import
 * names the publication value itself (its installation found from the layer that lists it), so its attributes and key
 * are handles of the publication's own heading and a wrong attribute is a type error. An import binds its
 * publication's definition in one of two named states: `g.sameBundle`, the definition the publisher's publication
 * resolves to in this very build (the publisher is an installation of the same request, so both bootstrap from empty
 * in one generate, which writes the resolved digest to the publisher's publications file), or
 * `g.pinnedDigest("62bf...")`, a released definition the author pins (a later build importing it; `grizzle generate`
 * refuses a stale pin, GZ1110, naming the current one).
 */

import { regex } from "arkregex"
import { recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import type { Principal } from "#schema/program.ts"
import {
	attributesNamed,
	rowProbe,
	fieldRow,
	type Declared,
	type KeyOf,
	type Mode,
	type Relation,
	relationValue
} from "#schema/schema.ts"
import type { SourceSpan } from "#schema/span.ts"
import {
	attributesOf,
	type Decl,
	declInfo,
	type Field,
	givenKind,
	type Heading,
	type HeadingOf,
	headingOf,
	here,
	isDecl,
	type Lower,
	lowers,
	type Member,
	memberLocus,
	nonEmptyOf,
	type Refusal,
	refusedWhen,
	type Row,
	type Ty
} from "#schema/value.ts"

/** A publication: a member of its layer, typed by the heading it offers (its attributes of its relation's heading). */
export interface Publication<N extends string, H extends Heading> extends Member {
	readonly publication: true
	readonly name: N
	readonly heading: H
	/** Its heading's row: each attribute's field, for an import's attributes and key. */
	readonly row: Row<H>
}

/** At least one field of a row of `H`, whose attributes are `K`. */
export type FieldsOf<H extends Heading, K extends keyof H & string> = (
	row: Row<H>
) => readonly [Field<Ty, K>, ...Array<Field<Ty, K>>]

/** The heading `heading` holds at `attributes`, in their order. */
const pick = <H extends Heading, K extends keyof H & string>(
	heading: H,
	attributes: ReadonlyArray<string>
): Pick<H, K> =>
	recordAs(
		Object.fromEntries(
			attributes.flatMap((a) => (Object.hasOwn(heading, a) ? [[a, heading[a]]] : []))
		)
	)

/**
 * `g.publish("items", Item, (i) => [i.id, i.title])`: `Item`'s projection on its attributes (holding one of its keys,
 * which the engine checks), offered to the principals every `g.grant` of it names (at least one; a publication no
 * grant names is refused GZ0105).
 */
export const publish = <
	const N extends string,
	H extends Heading,
	const K extends keyof H & string
>(
	name: N,
	relation: Relation<string, H, Mode>,
	attributes: FieldsOf<H, K>
): Publication<N, Pick<H, K>> => {
	const span = here()
	const strays = [
		...givenRelation(relation, span, `publication ${name}`),
		...givenFunction(attributes, span, `publication ${name}'s attributes`, "(r) => [r.a, ...]")
	]
	const named =
		strays.length > 0
			? { attributes: [], refusals: strays }
			: attributesNamed(
					relation.row,
					attributes(rowProbe(relation.row)),
					span,
					`publication ${name}`
				)
	const heading =
		strays.length > 0 ? recordAs<Pick<H, K>>({}) : pick<H, K>(relation.heading, named.attributes)
	const listed = nonEmptyOf(named.attributes)
	const self: Publication<N, Pick<H, K>> = {
		member: true,
		publication: true,
		name,
		heading,
		row: fieldRow(heading),
		decl: declInfo(
			"publication",
			memberLocus,
			name,
			span,
			named.refusals,
			listed.kind === "nonEmpty"
				? ((items: D.NonEmpty<string>) =>
						lowers((l) => ({
							kind: "publication",
							node: l.spanned(
								{
									name,
									relation: l.ref(relation),
									attributes: items,
									recipients: l.recipients(self)
								},
								span
							)
						})))(listed.items)
				: { kind: "refused" }
		)
	}
	return self
}

/**
 * An external consumer installation's principal named by installation root and principal name for decoupled `g.grant`
 * offers when the publisher compiles independently of the consumer's TypeScript schema module.
 */
export interface ExternalPrincipal {
	readonly externalPrincipal: true
	readonly installation: string
	readonly name: string
	readonly span: SourceSpan
	readonly refusals: ReadonlyArray<Refusal>
}

/** Whether a value is an `ExternalPrincipal` built by `g.externalPrincipal`. */
export const isExternalPrincipal = (v: unknown): v is ExternalPrincipal =>
	typeof v === "object" &&
	v !== null &&
	Reflect.get(v, "externalPrincipal") === true &&
	typeof Reflect.get(v, "installation") === "string" &&
	typeof Reflect.get(v, "name") === "string"

/**
 * `g.externalPrincipal("AlphaTest", "visitor")`: names a principal of an independently compiled consumer installation
 * so a publisher can declare `g.grant(items, [g.externalPrincipal("AlphaTest", "visitor")])` without importing the
 * consumer's TypeScript schema module.
 */
export const externalPrincipal = (installation: string, principal: string): ExternalPrincipal => {
	const span = here()
	const instVal: unknown = installation
	const prinVal: unknown = principal
	const refusals = [
		...refusedWhen(
			typeof instVal !== "string" || instVal.length === 0,
			"GZ0102",
			span,
			`g.externalPrincipal takes a non-empty installation root name, not ${givenKind(instVal)}`
		),
		...refusedWhen(
			typeof prinVal !== "string" || prinVal.length === 0,
			"GZ0102",
			span,
			`g.externalPrincipal takes a non-empty principal name, not ${givenKind(prinVal)}`
		)
	]
	return {
		externalPrincipal: true,
		installation: typeof instVal === "string" ? instVal : "",
		name: typeof prinVal === "string" ? prinVal : "",
		span,
		refusals
	}
}

/**
 * An external publisher's publication shape (`g.externalPublication`) for decoupled `g.import(..., g.pinnedDigest(...))`
 * without importing the publisher's TypeScript schema module; every column, type pin, key, and digest is verified by the
 * compiler against the external catalog declared in `grizzle.config.ts`.
 */
export interface ExternalPublication<N extends string, H extends Heading> {
	readonly externalPublication: true
	readonly installation: string
	readonly publicationSchema: string
	readonly name: N
	readonly heading: H
	/** Its heading's row: each attribute's field, for an import's attributes and key. */
	readonly row: Row<H>
	readonly span: SourceSpan
	readonly refusals: ReadonlyArray<Refusal>
}

/** Whether a value is an `ExternalPublication` built by `g.externalPublication`. */
const isExternalPublication = (v: unknown): v is ExternalPublication<string, Heading> =>
	typeof v === "object" &&
	v !== null &&
	Reflect.get(v, "externalPublication") === true &&
	typeof Reflect.get(v, "installation") === "string" &&
	typeof Reflect.get(v, "publicationSchema") === "string" &&
	typeof Reflect.get(v, "name") === "string" &&
	typeof Reflect.get(v, "row") === "object" &&
	Reflect.get(v, "row") !== null &&
	typeof Reflect.get(v, "heading") === "object" &&
	Reflect.get(v, "heading") !== null

/**
 * `g.externalPublication("Qti", "Qti", "items", { id: g.int4, title: g.int4 })`: declares the typed heading of a
 * publication exported by an independently compiled installation so a consumer can `g.import` it with
 * `g.pinnedDigest(...)` without importing the publisher's TypeScript schema source.
 */
export const externalPublication = <const N extends string, const H extends Heading>(
	installation: string,
	publicationSchema: string,
	name: N,
	heading: H
): ExternalPublication<N, H> => {
	const span = here()
	const instVal: unknown = installation
	const schVal: unknown = publicationSchema
	const nameVal: unknown = name
	const headVal: unknown = heading
	const strays = [
		...refusedWhen(
			typeof instVal !== "string" || instVal.length === 0,
			"GZ0102",
			span,
			`g.externalPublication takes a non-empty installation root name, not ${givenKind(instVal)}`
		),
		...refusedWhen(
			typeof schVal !== "string" || schVal.length === 0,
			"GZ0102",
			span,
			`g.externalPublication takes a non-empty publication schema name, not ${givenKind(schVal)}`
		),
		...refusedWhen(
			typeof nameVal !== "string" || nameVal.length === 0,
			"GZ0102",
			span,
			`g.externalPublication takes a non-empty publication name, not ${givenKind(nameVal)}`
		),
		...refusedWhen(
			typeof headVal !== "object" || headVal === null || Array.isArray(headVal),
			"GZ0102",
			span,
			`g.externalPublication takes a heading record of fields, not ${givenKind(headVal)}`
		)
	]
	const checked =
		strays.length > 0
			? { refusals: strays }
			: headingOf(heading, span, `external publication ${name}`)
	const cleanHeading: H = strays.length > 0 ? recordAs<H>({}) : heading
	return {
		externalPublication: true,
		installation: typeof instVal === "string" ? instVal : "",
		publicationSchema: typeof schVal === "string" ? schVal : "",
		name,
		heading: cleanHeading,
		row: fieldRow(cleanHeading),
		span,
		refusals: checked.refusals
	}
}

/** A recipient principal accepted by `g.grant`: a same-bundle `Principal` or a decoupled `ExternalPrincipal`. */
export type GrantTarget = Principal | ExternalPrincipal

/**
 * A grant as its call decoded it: the publication and the principals of other installations it is offered to, or the
 * refusals of what its JavaScript caller gave that is none (refused GZ0102 at the grant, never read by describe).
 */
export interface Grant {
	readonly grant: true
	readonly span: SourceSpan
	readonly given:
		| {
				readonly kind: "granted"
				readonly publication: Decl
				readonly principals: ReadonlyArray<GrantTarget>
		  }
		| { readonly kind: "refused"; readonly refusals: ReadonlyArray<Refusal> }
}

/** Whether a caller's value is a declaration of `kind` this surface made. */
const isDeclOf = (kind: string, v: unknown): v is Decl => isDecl(v) && v.decl.kind === kind

/** Whether a caller's value is a valid grant target (`Principal` or `ExternalPrincipal`). */
const isGrantTarget = (v: unknown): v is GrantTarget =>
	isDeclOf("principal", v) || isExternalPrincipal(v)

/**
 * `g.grant(items, [visitor, auditor])`: the publication `items` offered to each principal (a set; each same-bundle
 * principal's installation is found from its layer, and each `g.externalPrincipal` names its consumer installation and
 * principal directly). Exported from a schema module that imports the publisher's module (and same-bundle readers'
 * modules where used).
 */
export const grant = <PN extends string, PH extends Heading>(
	publication: Publication<PN, PH>,
	principals: readonly [GrantTarget, ...Array<GrantTarget>]
): Grant => {
	const span = here()
	const given: unknown = publication
	const offered: unknown = principals
	const listed: ReadonlyArray<unknown> = Array.isArray(offered) ? offered : []
	const strays = listed.filter((p) => !isGrantTarget(p))
	const targetRefusals = listed.flatMap((p) => (isExternalPrincipal(p) ? p.refusals : []))
	const refusals = [
		...refusedWhen(
			!isDeclOf("publication", given),
			"GZ0102",
			span,
			`g.grant takes a publication, and was given ${givenKind(given)}: write g.grant(items, [visitor])`
		),
		...refusedWhen(
			!Array.isArray(offered) || listed.length === 0 || strays.length > 0,
			"GZ0102",
			span,
			`g.grant takes a non-empty list of principals, and was given ${Array.isArray(offered) ? (strays.length > 0 ? strays.map(givenKind).join(", ") : "none") : givenKind(offered)}: write g.grant(items, [visitor])`
		),
		...targetRefusals
	]
	return {
		grant: true,
		span,
		given:
			refusals.length > 0
				? { kind: "refused", refusals }
				: { kind: "granted", publication, principals }
	}
}

/** Whether an exported value is a grant (desc-of.ts collects every one the schema modules export). */
export const isGrant = (v: unknown): v is Grant => {
	const given: unknown = typeof v === "object" && v !== null ? Reflect.get(v, "given") : undefined
	return (
		typeof v === "object" &&
		v !== null &&
		Reflect.get(v, "grant") === true &&
		typeof given === "object" &&
		given !== null &&
		["granted", "refused"].includes(String(Reflect.get(given, "kind")))
	)
}

/** `definition: g.sameBundle`: the definition the publisher's publication resolves to in this build. */
export const sameBundle: D.ImportPin = { kind: "sameBundle" }

/** A pinned definition digest (`g.pinnedDigest("62bf...")`), 64 lowercase hexadecimal digits. */
export type PinnedDefinition = Extract<D.ImportPin, { readonly kind: "pinnedDigest" }>

/** `definition: g.pinnedDigest("62bf...")`: a released definition, 64 lowercase hexadecimal digits. */
export const pinnedDigest = (digest: string): PinnedDefinition => ({ kind: "pinnedDigest", digest })

/**
 * The publication an import reads and the definition it binds: either a same-bundle `Publication` (with `g.sameBundle`
 * or `g.pinnedDigest(...)`) or a decoupled `ExternalPublication` (which always requires `g.pinnedDigest(...)`).
 */
export type ImportSource<PN extends string, PH extends Heading> =
	| {
			readonly publication: Publication<PN, PH>
			readonly definition: D.ImportPin
	  }
	| {
			readonly publication: ExternalPublication<PN, PH>
			readonly definition: PinnedDefinition
	  }

const digestText = regex("^[0-9a-f]{64}$")

const isDigest = (text: string): boolean => digestText.test(text)

/** A pinned digest that is not 64 lowercase hexadecimal digits, refused at the import's line; external publications require pinnedDigest. */
const pinRefusals = (
	name: string,
	pin: unknown,
	externalOnly: boolean,
	span: SourceSpan
): ReadonlyArray<Refusal> => {
	const kind: unknown =
		typeof pin === "object" && pin !== null ? Reflect.get(pin, "kind") : undefined
	const digest: unknown =
		typeof pin === "object" && pin !== null ? Reflect.get(pin, "digest") : undefined
	return kind === "sameBundle"
		? externalOnly
			? [
					{
						code: "GZ0102",
						span,
						message: `import ${name} reads an external publication and requires g.pinnedDigest("..."), not g.sameBundle`
					}
				]
			: []
		: kind === "pinnedDigest"
			? refusedWhen(
					typeof digest !== "string" || !isDigest(digest),
					"GZ0102",
					span,
					`import ${name}'s pinned digest is 64 lowercase hexadecimal digits, not ${typeof digest === "string" ? JSON.stringify(digest) : givenKind(digest)}`
				)
			: [
					{
						code: "GZ0102",
						span,
						message: `import ${name}'s definition is ${givenKind(pin)}, no definition: write g.sameBundle or g.pinnedDigest("...")`
					}
				]
}

/** Whether a caller's value is a relation this surface made: its row, its heading and its declaration. */
const isRelationGiven = (v: unknown): boolean =>
	isDecl(v) &&
	typeof Reflect.get(v, "row") === "object" &&
	Reflect.get(v, "row") !== null &&
	typeof Reflect.get(v, "heading") === "object" &&
	Reflect.get(v, "heading") !== null

/** `site` given what is no relation, refused GZ0102 where it was called, naming what was given. */
const givenRelation = (v: unknown, span: SourceSpan, site: string): ReadonlyArray<Refusal> =>
	refusedWhen(
		!isRelationGiven(v),
		"GZ0102",
		span,
		`${site} takes a relation, and was given ${givenKind(v)}: write a relation of a layer`
	)

/** `site` given what is no function where a callback goes, refused GZ0102 where it was called. */
const givenFunction = (
	v: unknown,
	span: SourceSpan,
	site: string,
	form: string
): ReadonlyArray<Refusal> =>
	refusedWhen(
		typeof v !== "function",
		"GZ0102",
		span,
		`${site} are ${givenKind(v)}, no function: write ${form}`
	)

/**
 * `g.import("Zone", { publication: items, definition: g.sameBundle }, (p) => [p.id], (z) => [z.id])`:
 * a relation of this installation whose tuples are the publication's, on the attributes it reads (each at the
 * publication's type), keyed by `key` (a key of the publication, which the engine checks). No program writes it.
 */
export const importRelation = <
	const N extends string,
	PN extends string,
	PH extends Heading,
	const K extends keyof PH & string
>(
	name: N,
	source: ImportSource<PN, PH>,
	attributes: FieldsOf<PH, K>,
	key: KeyOf<Pick<PH, K>>
): Relation<N, Pick<PH, K>, "imported"> => {
	const span = here()
	const given: unknown = source
	const publication: unknown =
		typeof given === "object" && given !== null ? Reflect.get(given, "publication") : undefined
	const definition: unknown =
		typeof given === "object" && given !== null ? Reflect.get(given, "definition") : undefined
	const isLocalPub = isDeclOf("publication", publication) && isRelationGiven(publication)
	const isExternalPub = isExternalPublication(publication)
	const strays = [
		...refusedWhen(
			!isLocalPub && !isExternalPub,
			"GZ0102",
			span,
			`import ${name} reads ${givenKind(publication)}, no publication: write { publication: items, definition: g.sameBundle }`
		),
		...givenFunction(attributes, span, `import ${name}'s attributes`, "(p) => [p.a, ...]"),
		...givenFunction(key, span, `import ${name}'s key`, "(z) => [z.a, ...]")
	]
	const named =
		strays.length > 0
			? { attributes: [], refusals: strays }
			: attributesNamed(
					source.publication.row,
					attributes(rowProbe(source.publication.row)),
					span,
					`import ${name}`
				)
	const heading =
		strays.length > 0
			? recordAs<Pick<PH, K>>({})
			: pick<PH, K>(source.publication.heading, named.attributes)
	const h = headingOf(heading, span, `import ${name}`)
	const pubRefusals = isExternalPub ? publication.refusals : []
	return relationValue<N, Pick<PH, K>, "imported", Declared>(
		span,
		name,
		heading,
		"imported",
		{ kind: "declared", key: strays.length > 0 ? () => [] : key },
		[
			...pubRefusals,
			...named.refusals,
			...(strays.length > 0 ? [] : h.refusals),
			...pinRefusals(name, definition, isExternalPub, span)
		],
		h.entries.kind === "nonEmpty"
			? ((entries: HeadingOf) => ({
					kind: "lowers" as const,
					lower:
						() =>
						(l: Lower, k: Declared): D.Definition => {
							const p = source.publication
							const at = isExternalPublication(p)
								? { root: p.installation, layer: p.publicationSchema }
								: l.foreign(p)
							return {
								kind: "imported",
								key: k.attributes,
								heading: attributesOf(entries, l),
								source: {
									installation: at.root,
									publicationSchema: at.layer,
									publication: p.name,
									definition: source.definition
								}
							}
						}
				}))(h.entries.items)
			: { kind: "refused" }
	)
}
