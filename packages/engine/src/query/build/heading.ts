import type { HeldName } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { unstatedMark } from "#compiler/core/phantom.ts"
import {
	declaredRoster,
	type FieldDesc,
	levelOrder,
	type RelationDesc,
	type SchemaRelationDesc
} from "#compiler/ir/desc.ts"
import { Roster, type RosterHandles, type ScalarType } from "#compiler/ir/scalar.ts"
import type { SchemaInfo } from "#compiler/query/build/scope.ts"
import { type Typing, typed, untyped } from "#compiler/scalar/compute/term.ts"
import { commonType, compatible } from "#compiler/scalar/compute/types.ts"
import {
	describeField,
	describeFieldOrThrow,
	type ScalarEnv,
	scalarTypeOf
} from "#compiler/scalar/registry.ts"
import type { Level } from "#compiler/schema/level.ts"
import { carriersRecord, unionCarrier } from "#compiler/schema/record.ts"
import type { Carrier, Carriers } from "#compiler/types/core/phantom.ts"

/**
 * Headings as the builder knows them.
 *
 * The builder records Descriptions; typing is the checker's. It still needs each heading field's scalar
 * type where it can know it, for two reasons: a literal written against a field is a value of that field's base and
 * is checked for its host representation at construction, and the scalar catalogue types the terms it
 * builds over a variable from the variable's type. It needs each field's carrier, its column and SQL type, where the
 * field has one: v mints its variables over it, an attachment its parent variables, and a query value's typed record of
 * carriers and its records are read from it. A heading is therefore its fields, each one record of what the builder
 * knows of it (HeadingField), and the names of its attachments, which are nested sets and no scalar.
 *
 * Types and carriers come from the field descriptors of relations, closed relations, contexts, relation parameters and
 * recursive rows, and from the head terms of finished rules: a variable's, parameter's or scalar term's type, an
 * aggregate's native result type. A bare literal in a head has a carrier and no type until the checker types it. A field
 * of a query rebuilt from its Description alone has no column, typed only where its Description's descriptor says so,
 * and so has every field of an arm a head term of which has no column (such an arm delivers no records).
 *
 * A union's fields are of two kinds: those every arm delivers, the columns of every one of its records, which a reader
 * of the union names (an order, a search's distance, v's variables, an attachment's parent variables), and those only
 * some arm delivers, which a binding of a match may still name to select the arms that have them. A union's field keeps
 * a type only when every arm that has it agrees on a compatible one, and its carrier is the arms' carriers united (a
 * union retains only guarantees shared by every arm).
 *
 * - `typed`: a column of a type the builder knows;
 * - `carried`: a column whose type the checker reads from what it meets, a bare head literal, or arms that disagree;
 * - `described`: no column, a field of a query rebuilt from its Description alone, typed where its descriptor says so.
 */
export type HeadingField =
	| { readonly kind: "typed"; readonly type: ScalarType; readonly carrier: Carrier }
	| { readonly kind: "carried"; readonly carrier: Carrier }
	| { readonly kind: "described"; readonly typing: Typing }

export interface Heading {
	/** Every scalar field any arm delivers, in heading order (each name's first appearance). */
	readonly anyArm: ReadonlyMap<string, HeadingField>
	/** The fields every arm delivers, in heading order: the columns of every record, which a reader names. */
	readonly delivered: ReadonlyMap<string, HeadingField>
	/** The attachment names. */
	readonly attached: ReadonlySet<string>
}

/** A heading of fields and attachments `attached` whose fields but `armOnly` every arm delivers. */
const headingOver = (
	anyArm: ReadonlyMap<string, HeadingField>,
	armOnly: ReadonlySet<string>,
	attached: ReadonlySet<string>
): Heading =>
	Object.freeze({
		anyArm,
		delivered: new Map([...anyArm].filter(([name]) => !armOnly.has(name))),
		attached
	})

/** The heading of one arm: its fields, each delivered, and its attachments. */
export const heading = (
	fields: Iterable<readonly [string, HeadingField]>,
	attached: Iterable<string>
): Heading => headingOver(new Map(fields), new Set(), new Set(attached))

/** A column of the type `type`. */
export const typedField = (type: ScalarType, carrier: Carrier): HeadingField =>
	Object.freeze({ kind: "typed", type, carrier })

/** A field of a column: typed where the builder knows its type, carried otherwise. */
export const columnField = (typing: Typing, carrier: Carrier): HeadingField =>
	typing.kind === "typed"
		? typedField(typing.type, carrier)
		: Object.freeze({ kind: "carried", carrier })

/** A field of no column, typed as far as its Description says. */
export const descriptionField = (typing: Typing): HeadingField =>
	Object.freeze({ kind: "described", typing })

/** What the builder knows of a field's type. */
export const typingOf = (field: HeadingField): Typing => {
	switch (field.kind) {
		case "typed":
			return typed(field.type)
		case "carried":
			return untyped
		case "described":
			return field.typing
	}
}

/** A field's carrier, or undefined for a field of no column. */
export const carrierOf = (field: HeadingField): Carrier | undefined =>
	field.kind === "described" ? undefined : field.carrier

/** The carriers among `fields`, each under its field's name, in heading order. */
const carrierEntries = (
	fields: ReadonlyMap<string, HeadingField>
): ReadonlyArray<readonly [string, Carrier]> =>
	[...fields].flatMap(([name, field]) =>
		field.kind === "described" ? [] : [[name, field.carrier] as const]
	)

/**
 * The carriers a value over `h` exposes as its `heading`, which schema/record.ts carriersRecord types as its caller
 * states: every field any arm delivers that has a column, its carrier. A described query's are none.
 */
export const headingCarriers = (h: Heading): ReadonlyArray<readonly [string, Carrier]> =>
	carrierEntries(h.anyArm)

/** The carriers of the fields every arm of `h` delivers, which v and an attachment mint their variables over. */
export const deliveredCarriers = (h: Heading): Carriers =>
	carriersRecord<Carriers>(carrierEntries(h.delivered))

/**
 * Whether some field of `h` has no column: an arm a head term of which has none, or a query rebuilt from its
 * Description alone, whose rows no record decodes.
 */
export const describedHeading = (h: Heading): boolean =>
	[...h.anyArm.values()].some((field) => field.kind === "described")

/** Whether `name` is a field any arm delivers or an attachment of `h`: a name an attachment may not take. */
export const hasName = (h: Heading, name: string): boolean =>
	h.anyArm.has(name) || h.attached.has(name)

export const withAttachment = (h: Heading, name: string): Heading =>
	Object.freeze({ ...h, attached: new Set([...h.attached, name]) })

/**
 * What two arms agree on of one field's type: their common type when both are typed and compatible, nothing
 * otherwise.
 */
const agreed = (a: Typing, b: Typing): Typing =>
	a.kind === "typed" && b.kind === "typed" && compatible(a.type, b.type)
		? typed(commonType(a.type, b.type))
		: untyped

/**
 * One field `name` of two arms that both have it: its type where they agree (agreed), its carrier their carriers united
 * (schema/record.ts unionCarrier, which refuses two columns that do not meet), or the one carrier only one has, or none.
 */
const unitedField = (name: string, a: HeadingField, b: HeadingField): HeadingField => {
	const typing = agreed(typingOf(a), typingOf(b))
	const x = carrierOf(a)
	const y = carrierOf(b)
	if (x === undefined) {
		return y === undefined ? descriptionField(typing) : columnField(typing, y)
	}
	return columnField(typing, y === undefined ? x : unionCarrier(name, x, y))
}

/**
 * The heading of several arms: every field of every arm, in order of first appearance, united where several arms have
 * it (unitedField), delivered where every arm delivers it, and every arm's attachments.
 */
export const unionHeading = (arms: ReadonlyArray<Heading>): Heading => {
	const anyArm = new Map<string, HeadingField>()
	for (const arm of arms) {
		for (const [name, field] of arm.anyArm) {
			const before = anyArm.get(name)
			anyArm.set(name, before === undefined ? field : unitedField(name, before, field))
		}
	}
	return headingOver(
		anyArm,
		new Set([...anyArm.keys()].filter((name) => arms.some((arm) => !arm.delivered.has(name)))),
		new Set(arms.flatMap((a) => [...a.attached]))
	)
}

/**
 * The roster environment of a schema, fragment or role at its level: every closed relation of the schema, or of the
 * role's base, and of the levels below it, or of the fragment, by name, so a closedId field described only by its
 * Description still resolves its handles.
 */
export const schemaInfo = (over: Level): SchemaInfo => {
	const rosters = new Map<string, RosterHandles>()
	const declared = (relations: Iterable<RelationDesc | SchemaRelationDesc>): void => {
		for (const r of relations) {
			if (r.kind === "closed" && !rosters.has(r.name)) {
				rosters.set(r.name, declaredRoster(r))
			}
		}
	}
	if (over.kind === "fragment") {
		declared(over.content.relations.values())
	} else {
		for (const at of levelOrder(over.kind === "schema" ? over.desc : over.desc.base).toReversed()) {
			declared(at.relations)
		}
	}
	return Object.freeze({
		over,
		env: Object.freeze({
			kind: "builder",
			roster: (name: HeldName) => {
				const roster = rosters.get(name)
				return roster === undefined ? undefined : Roster.of(name, roster.order, roster.handles)
			}
		})
	})
}

/**
 * What the builder knows of a field's type: the descriptor registry's own reading of a descriptor it defined,
 * otherwise its reading of the field's Description under the schema's rosters, otherwise nothing.
 */
const fieldTyping = (descriptor: unknown, desc: FieldDesc, env: ScalarEnv): Typing => {
	if (descriptor !== undefined) {
		const described = describeField(descriptor, SourceLoc("field", []))
		if (described.ok) {
			return typed(described.value.scalar)
		}
	}
	const scalar = scalarTypeOf(desc, env, SourceLoc("field", []))
	return scalar.ok ? typed(scalar.value) : untyped
}

/**
 * The heading of fields `descs` whose descriptors are `descriptors`, each described where the registry reads it: a
 * column of the descriptor's type and carrier. A field with no descriptor has no column, typed by its Description
 * under the schema's rosters (fieldTyping): a context's fields where its value holds none, a recursive row rebuilt from
 * its Description alone. A descriptor the registry refuses is refused here.
 */
export const descriptorHeading = (
	descs: Iterable<readonly [string, FieldDesc]>,
	descriptors: Readonly<Record<string, unknown>>,
	env: ScalarEnv,
	label: string
): Heading =>
	heading(
		[...descs].map(([name, desc]): readonly [string, HeadingField] => {
			if (!Object.hasOwn(descriptors, name)) {
				return [name, descriptionField(fieldTyping(undefined, desc, env))]
			}
			const described = describeFieldOrThrow(descriptors[name], SourceLoc(`${label} ${name}`, []))
			return [
				name,
				typedField(
					described.scalar,
					Object.freeze({ ...unstatedMark, column: described.column, sql: described.sql })
				)
			]
		}),
		[]
	)

/**
 * The heading of fields `descs` carried by the descriptors `carriers` themselves, a relation parameter's, a recursive
 * row's or a call's rows' heading of descriptors: each field carried by its descriptor and typed by it (fieldTyping),
 * a field `carriers` holds no descriptor for a field of no column.
 */
export const carriersHeading = (
	descs: Iterable<readonly [string, FieldDesc]>,
	carriers: Carriers,
	env: ScalarEnv
): Heading =>
	heading(
		[...descs].map(([name, desc]): readonly [string, HeadingField] => {
			const carrier = Object.hasOwn(carriers, name) ? carriers[name] : undefined
			return [
				name,
				carrier === undefined
					? descriptionField(fieldTyping(undefined, desc, env))
					: columnField(fieldTyping(carrier, desc, env), carrier)
			]
		}),
		[]
	)
