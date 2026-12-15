/**
 * Reads across installations: a publication offers a projection of one of its installation's relations to principals of
 * other installations (`g.publish`), and an installation imports a publication as a relation of its own (`g.import`).
 *
 * Every reference is a value, never a name: a publication's attributes are handles of its relation's row, its
 * recipients principals with the installation (its root layer) they belong to, and an import names the publication
 * value itself, so its attributes and key are handles of the publication's own heading and a wrong attribute is a type
 * error. A publisher names its recipients through a thunk, so the consumer's module may import the publisher's (a
 * consumer's principal and the publisher's publication reach each other). An import pins the digest of the
 * publication's definition it was written against, which its author writes (`grizzle generate` names the current one
 * when it refuses a stale pin); it is never computed.
 */

import { regex } from "arkregex"
import { recordAs } from "#schema/claim.ts"
import type * as D from "#schema/desc.ts"
import type { Principal } from "#schema/program.ts"
import type { ReadLayer } from "#schema/query.ts"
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
import {
	attributesOf,
	declInfo,
	type Field,
	type Heading,
	type HeadingOf,
	headingOf,
	here,
	type Lower,
	lowers,
	type Member,
	memberLocus,
	nonEmptyOf,
	refusedWhen,
	type Row,
	type Ty
} from "#schema/value.ts"

/** A principal of another installation a publication is offered to, with that installation's root layer. */
export interface Recipient {
	readonly installation: ReadLayer<string>
	readonly principal: Principal
}

/** `g.recipient(Web, visitor)`: principal `visitor` of the installation whose root layer is `Web`. */
export const recipient = (installation: ReadLayer<string>, principal: Principal): Recipient => ({
	installation,
	principal
})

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

/** A projection to publish, offered to its recipients by `to`. */
export interface Publishing<N extends string, H extends Heading> {
	/**
	 * The publication offered to each recipient (a set, at least one), named through a thunk: the recipients'
	 * installation imports the publication, so its layer and principals are declared after it. Its type is the
	 * projection's alone, so tsc never reads a recipient's layer to type the publication it imports.
	 */
	readonly to: (recipients: () => readonly [Recipient, ...Array<Recipient>]) => Publication<N, H>
}

/**
 * `g.publish("items", Item, (i) => [i.id, i.title]).to(() => [g.recipient(Web, visitor)])`: `Item`'s projection on its
 * attributes (holding one of its keys, which the engine checks), offered to each recipient.
 */
export const publish = <
	const N extends string,
	H extends Heading,
	const K extends keyof H & string
>(
	name: N,
	relation: Relation<string, H, Mode>,
	attributes: FieldsOf<H, K>
): Publishing<N, Pick<H, K>> => {
	const span = here()
	const named = attributesNamed(
		relation.row,
		attributes(rowProbe(relation.row)),
		span,
		`publication ${name}`
	)
	const heading = pick<H, K>(relation.heading, named.attributes)
	const listed = nonEmptyOf(named.attributes)
	return {
		to: (recipients) => ({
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
							lowers((l) => {
								const [first, ...rest] = recipients()
								const to = (r: Recipient): D.Publication["recipients"][number] => ({
									installation: l.foreign(r.installation.info, r.principal).root,
									principal: r.principal.name
								})
								return {
									kind: "publication",
									node: l.spanned(
										{
											name,
											relation: l.ref(relation),
											attributes: items,
											recipients: [to(first), ...rest.map(to)]
										},
										span
									)
								}
							}))(listed.items)
					: { kind: "refused" }
			)
		})
	}
}

/** The publication an import reads: the installation it is published by (its root layer), and the pinned definition. */
export interface ImportSource<PN extends string, PH extends Heading> {
	readonly installation: ReadLayer<string>
	readonly publication: Publication<PN, PH>
	/** The digest of the publication's definition the import was written against: 64 lowercase hexadecimal digits. */
	readonly definition: string
}

const digestText = regex("^[0-9a-f]{64}$")

const isDigest = (text: string): boolean => digestText.test(text)

/**
 * `g.import("Zone", { installation: Qti, publication: items, definition: "62bf..." }, (p) => [p.id], (z) => [z.id])`:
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
	const p = source.publication
	const named = attributesNamed(p.row, attributes(rowProbe(p.row)), span, `import ${name}`)
	const heading = pick<PH, K>(p.heading, named.attributes)
	const h = headingOf(heading, span, `import ${name}`)
	return relationValue<N, Pick<PH, K>, "imported", Declared>(
		span,
		name,
		heading,
		"imported",
		{ kind: "declared", key },
		[
			...named.refusals,
			...h.refusals,
			...refusedWhen(
				!isDigest(source.definition),
				"GZ0102",
				span,
				`import ${name}'s definition is 64 lowercase hexadecimal digits, not ${JSON.stringify(source.definition)}`
			)
		],
		h.entries.kind === "nonEmpty"
			? ((entries: HeadingOf) => ({
					kind: "lowers" as const,
					lower:
						() =>
						(l: Lower, k: Declared): D.Definition => {
							const at = l.foreign(source.installation.info, p)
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
