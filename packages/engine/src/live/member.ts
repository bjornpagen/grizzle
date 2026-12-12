/**
 * A served program's wire shape, read off its served form once (served/forms.ts ServedMember): its input from its
 * declared parameters, its array members' facts and a page's window; its rows from its decoder bound to the typed
 * layouts of its delivered parts; its key from its served key; and a write's outcome from its read-backs. Beside
 * it, the witnesses its role's refusals may name, read off the role once (roleWitness), which every program of the role
 * shares. What generate writes into the served file (ServedWire, RoleWire) and the OpenAPI document, so the
 * server, the client and the document read one shape.
 *
 * Each leaf is a ServedLeaf: the codecs' WireScalar, and the scalar types its column holds, whose refinements the
 * document's schema states (packages/openapi/src/openapi.ts); memberWire keeps the WireScalars alone.
 */
import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { nominal } from "#compiler/core/brand.ts"
import { canonicalEquals, type Json, writeCanonicalJson } from "#compiler/core/canonical.ts"
import {
	type AttachedForm,
	type ColumnForm,
	type DecoderForm,
	type Delivery,
	formHeadings
} from "#compiler/core/decoder.ts"
import { type CompileError, unsupported } from "#compiler/core/errors.ts"
import type { StoredRelationName } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { isIntegerTypmod } from "#compiler/ir/carriers.ts"
import type { CallerParamDecl } from "#compiler/ir/products.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import {
	baseOf,
	codeHandles,
	type DomainInfo,
	type PlainType,
	sameScalarType,
	type ScalarType,
	wildcardText
} from "#compiler/ir/scalar.ts"
import type { Shape } from "#compiler/live/events.ts"
import {
	type MemberShape,
	type MemberWire,
	mapField,
	type WireColumn,
	mapShape,
	mapWitness,
	type RoleWitness,
	type WireCall,
	type WireFacts,
	type WireField,
	type WireHeading,
	type WireKeyColumn,
	type WireLevel,
	type WireNamed,
	type WireParam,
	type WireRecord
} from "#compiler/live/shape.ts"
import {
	domainIdentity,
	encodeScalar,
	type WireCarrierSpec,
	type WireDomain,
	type WireJson,
	type WireScalar
} from "#compiler/live/wire.ts"
import type { InputData } from "#compiler/runtime/write/normalize.ts"
import { isOwnedName } from "#compiler/scalar/domain.ts"
import type {
	ServedChange,
	ServedRead,
	ServedMemberForm,
	ServedRoleForm
} from "#compiler/served/forms.ts"
import {
	carried,
	type ServedAttach,
	type ServedPart,
	type ServedRoots,
	type ServedTree
} from "#compiler/served/read.ts"
import { variantChanges } from "#compiler/served/variants.ts"

/** A leaf of a member's shape as generate reads it: its codecs' scalar, and every scalar type its column holds. */
export interface ServedLeaf {
	readonly wire: WireScalar
	readonly types: NonEmptyReadonlyArray<ScalarType>
}

/**
 * The wire spec of a scalar type of the installation whose root schema is `schema`: a consumer's declared domain's, the
 * identities of the consumer's domains it is declared through (live/wire.ts WireDomain, domainWire); grizzle's own
 * natural's and instant's, their base carrier's; a carrier's, its own, and an integer numeric's, numeric(p, 0), the
 * exact integer's below 10^p, whose host value is a bigint as its field's is (scalar/values/identity.ts CarrierSpec). A
 * closed id's handles are those its values may be, its subset's where it holds one (CodeType `only`, as the codec's
 * spec reads it, codec/scalar.ts carrierSpecOf), so its schema and its parse admit no handle its admission refuses.
 */
export const wireScalarOf = (descriptor: ScalarType, schema: string): WireScalar =>
	descriptor.domain !== undefined && isOwnedName(descriptor.domain.name)
		? domainWire(descriptor.domain, schema)
		: carrierWire(baseOf(descriptor), schema)

/**
 * The wire spec of a consumer's declared domain `domain`: its identity, then those of the consumer's domains it is
 * over in turn, over the spec of the carrier under them (live/wire.ts WireDomain).
 */
const domainWire = (domain: DomainInfo, schema: string): WireDomain => {
	const identity = domainIdentity(schema, domain.name)
	const inner = domain.base.domain
	if (inner !== undefined && isOwnedName(inner.name)) {
		const over = domainWire(inner, schema)
		return { carrier: "domain", domains: [identity, ...over.domains], base: over.base }
	}
	return { carrier: "domain", domains: [identity], base: carrierWire(baseOf(domain.base), schema) }
}

/** The wire spec of a type of no domain (wireScalarOf). */
const carrierWire = (type: PlainType, schema: string): WireCarrierSpec => {
	switch (type.carrier) {
		case "int2":
		case "int4":
		case "int8":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "sha256":
		case "enUsAl2Key":
		case "tsvector":
			return { carrier: type.carrier }
		case "numeric":
			if (type.typmod === undefined) {
				return {
					carrier: "numeric",
					numeric: { kind: "bound", digits: type.bound.digits, scale: type.bound.scale }
				}
			}
			return isIntegerTypmod(type.typmod)
				? { carrier: "exactInteger", digits: type.typmod.precision }
				: {
						carrier: "numeric",
						numeric: { kind: "typmod", precision: type.typmod.precision, scale: type.typmod.scale }
					}
		case "exactInteger":
		case "exactMoney":
			return { carrier: type.carrier, digits: type.digits }
		case "code":
			return { carrier: "code", handles: codeHandles(type) }
		case "bits":
			return { carrier: "bits", handles: type.roster.handles }
		case "range4":
		case "range8":
		case "rangeDate":
			return {
				carrier: type.carrier,
				width:
					type.range.width === undefined
						? { kind: "free" }
						: { kind: "fixed", units: type.range.width.toString() },
				endpoint: wireScalarOf(type.range.endpoint, schema)
			}
		case "vector":
			return { carrier: "vector", dimensions: type.typmod.dims }
		case "variant":
			return {
				carrier: "variant",
				arms: type.variant.arms.map((arm) => ({
					handle: arm.handle,
					fields: arm.fields.map((f) => ({ name: f.name, spec: wireScalarOf(f.type, schema) }))
				}))
			}
	}
}

/** A leaf of one scalar type, of the installation whose root schema is `schema`. */
const leafOf = (type: ScalarType, schema: string): ServedLeaf => ({
	wire: wireScalarOf(type, schema),
	types: [type]
})

/** The wire refusal of a member `member` of role `role`: what its served form holds that the wire cannot spell. */
const refusedAt = (role: string, member: string, what: string): CompileError =>
	unsupported(SourceLoc(`served wire ${role}.${member}`, []), what)

/**
 * A delivered statement's layout, typed: each public column's type, and each attachment's child layouts with the
 * delivery the analysis proved (core/decoder.ts Layout, its positions replaced by types).
 */
interface TypedLayout {
	readonly columns: ReadonlyMap<string, ScalarType>
	readonly attachments: ReadonlyMap<
		string,
		{ readonly layouts: NonEmptyReadonlyArray<TypedLayout>; readonly proved: Delivery }
	>
}

/** Where a statement is in its program's tree (adapter reader/execution.ts Under): delivered, or under its parent. */
type Under =
	| { readonly kind: "root" }
	| { readonly kind: "attachment"; readonly attach: ServedAttach }

/**
 * The typed layout of the statement `tree` holds, placed `under`: the columns its rows deliver (an attachment's own after
 * its parent key, where its delivered child carries them), its attachment statements' layouts, and each fused
 * attachment's one layout of the columns it carries, as the runtime lays a record out (adapter reader/execution.ts
 * recordOf).
 */
const typedLayout = (tree: ServedTree<ServedPart>, under: Under): TypedLayout => {
	const statement = tree.statement
	const columns = new Map(
		statement.heading
			.filter((column) => under.kind === "root" || carried(under.attach, column.name))
			.map((column) => [column.name, column.type] as const)
	)
	const attachments = new Map<
		string,
		{ readonly layouts: NonEmptyReadonlyArray<TypedLayout>; readonly proved: Delivery }
	>()
	for (const child of tree.attachments) {
		attachments.set(child.attach.name, {
			layouts: [typedLayout(child, { kind: "attachment", attach: child.attach })],
			proved: child.attach.judged
		})
	}
	for (const fused of statement.fused) {
		attachments.set(fused.name, {
			layouts: [
				{
					columns: new Map(
						fused.layout.columns
							.filter(({ column }) => carried(fused.attach, column.name))
							.map(({ column }) => [column.name, column.type] as const)
					),
					attachments: new Map()
				}
			],
			proved: fused.attach.judged
		})
	}
	return { columns, attachments }
}

/** The typed layouts of a program's delivered statements, one per heading group. */
const programLayouts = (roots: ServedRoots<ServedPart>): NonEmptyReadonlyArray<TypedLayout> =>
	mapNonEmpty(roots, (tree) => typedLayout(tree, { kind: "root" }))

/**
 * What a decoder's walk reads as it binds: the member it binds for, whose refusals it names, and the root schema of its
 * installation, which its domains' identities name.
 */
interface Binding {
	readonly role: string
	readonly member: string
	readonly schema: string
}

type Bound<A> = Result.Result<A, CompileError>

/** A value's JSON with no null in it: a head literal's spelling, which a scalar's encode never writes as null. */
const literalJson = (json: WireJson): Json => {
	if (json === null) {
		defect("a head literal spelled as null")
	}
	if (typeof json !== "object") {
		return json
	}
	return Array.isArray(json)
		? json.map(literalJson)
		: Object.fromEntries(Object.entries(json).map(([key, member]) => [key, literalJson(member)]))
}

/** A column field of `type`: its scalar, or head literals' values in its scalar's spelling. */
const columnField = (
	column: ColumnForm,
	type: ScalarType,
	schema: string
): WireField<ServedLeaf> => {
	const leaf = leafOf(type, schema)
	if (column.kind !== "constant") {
		return { kind: "scalar", scalar: leaf }
	}
	return {
		kind: "constant",
		scalar: leaf,
		values: mapNonEmpty(column.values, (value) => literalJson(encodeScalar(leaf.wire, value)))
	}
}

/** The largest heading of `headings` every key of which the layout delivers (runtime/read/record.ts largestIn). */
const largestIn = (
	headings: ReadonlyArray<ReadonlyArray<string>>,
	layout: TypedLayout
): number | undefined => {
	const delivering = headings.filter((heading) =>
		heading.every((key) => layout.columns.has(key) || layout.attachments.has(key))
	)
	return delivering.length === 0
		? undefined
		: maxOf(
				delivering.map((h) => h.length),
				0
			)
}

/** A field that reads itself, under `key`, bound to its layout's attachment. */
const attachedField = (
	binding: Binding,
	key: string,
	field: AttachedForm,
	layout: TypedLayout
): Bound<WireField<ServedLeaf>> => {
	const at = layout.attachments.get(key)
	if (at === undefined) {
		return Result.err(
			refusedAt(binding.role, binding.member, `the attachment ${key} its decoder reads`)
		)
	}
	return Result.map(recordOf(binding, field.child, at.layouts), (child): WireField<ServedLeaf> => ({
		kind: "attachment",
		delivery: field.delivery,
		child
	}))
}

/**
 * The fields of `form` bound to one layout, in the order its record fills them (runtime/read/record.ts fillsOf): a
 * record's own, a merge's first's then its second's, and the arm of a union that owns the largest heading the layout
 * delivers.
 */
const fieldsOf = (
	binding: Binding,
	form: DecoderForm,
	layout: TypedLayout
): Bound<ReadonlyArray<WireNamed<ServedLeaf>>> => {
	switch (form.kind) {
		case "record":
			return Result.each(form.fields, ([key, field]): Bound<WireNamed<ServedLeaf>> => {
				if (field.kind !== "column") {
					return Result.map(attachedField(binding, key, field, layout), (f) => ({
						name: key,
						field: f
					}))
				}
				const type = layout.columns.get(key)
				return type === undefined
					? Result.err(
							refusedAt(binding.role, binding.member, `the column ${key} its decoder reads`)
						)
					: Result.ok({ name: key, field: columnField(field.column, type, binding.schema) })
			})
		case "merge":
			return Result.flatMap(fieldsOf(binding, form.first, layout), (first) =>
				Result.map(fieldsOf(binding, form.second, layout), (second) => [...first, ...second])
			)
		case "oneOf": {
			const inFirst = largestIn(formHeadings(form.first), layout)
			const inSecond = largestIn(formHeadings(form.second), layout)
			return inFirst !== undefined && (inSecond === undefined || inFirst > inSecond)
				? fieldsOf(binding, form.first, layout)
				: fieldsOf(binding, form.second, layout)
		}
		case "refused":
			return Result.err(
				refusedAt(
					binding.role,
					binding.member,
					"a query whose rows a decoder reads, which no wire spells otherwise"
				)
			)
	}
}

/** Whether two fields are one on the wire: one kind, one scalar spelling, one delivery and one child. */
const sameField = (a: WireField<ServedLeaf>, b: WireField<ServedLeaf>): boolean =>
	canonicalEquals(
		mapField(a, (leaf) => leaf.wire),
		mapField(b, (leaf) => leaf.wire)
	)

/** Two leaves of one spelling joined: the first's spelling, holding every type either holds. */
const joinedLeaf = (a: ServedLeaf, b: ServedLeaf): ServedLeaf => {
	const [first, ...rest] = a.types
	const more = b.types.filter((t) => !a.types.some((u) => sameScalarType(t, u)))
	return { wire: a.wire, types: [first, ...rest, ...more] }
}

/**
 * Two columns of one name and one scalar spelling joined: their leaves joined, so a column two heading groups deliver
 * as types of one carrier spells either's values; head literals' values joined where both are head literals', and a
 * scalar where either is.
 */
const joinedColumn = (
	a: WireColumn<ServedLeaf>,
	b: WireColumn<ServedLeaf>
): WireColumn<ServedLeaf> => {
	if (a.kind === "constant" && b.kind === "constant") {
		const [first, ...rest] = a.values
		const more = b.values.filter((v) => !a.values.some((u) => canonicalEquals(u, v)))
		return {
			kind: "constant",
			scalar: joinedLeaf(a.scalar, b.scalar),
			values: [first, ...rest, ...more]
		}
	}
	return { kind: "scalar", scalar: joinedLeaf(a.scalar, b.scalar) }
}

/** Whether a field is a column: a scalar, or head literals'. */
const isColumn = (field: WireField<ServedLeaf>): field is WireColumn<ServedLeaf> =>
	field.kind === "scalar" || field.kind === "constant"

/**
 * Two fields of one name and one spelling joined (sameField): two columns' (joinedColumn); any other field is one.
 */
const joinedField = (a: WireField<ServedLeaf>, b: WireField<ServedLeaf>): WireField<ServedLeaf> =>
	isColumn(a) && isColumn(b) ? joinedColumn(a, b) : a

/**
 * The record a decoder form delivers over its layouts (core/decoder.ts DecoderForm): each layout's heading, those of one
 * key set merged, field by field, where they spell their fields alike, and refused where they do not.
 */
const recordOf = (
	binding: Binding,
	form: DecoderForm,
	layouts: NonEmptyReadonlyArray<TypedLayout>
): Bound<WireRecord<ServedLeaf>> =>
	Result.flatMap(
		Result.each(layouts, (layout) => fieldsOf(binding, form, layout)),
		(headings) => {
			const merged: Array<ReadonlyArray<WireNamed<ServedLeaf>>> = []
			for (const heading of headings) {
				const names = heading.map((named) => named.name)
				const at = merged.findIndex(
					(known) =>
						known.length === names.length && known.every((named) => names.includes(named.name))
				)
				const known = merged[at]
				if (known === undefined) {
					merged.push(heading)
					continue
				}
				const joined: Array<WireNamed<ServedLeaf>> = []
				for (const named of known) {
					const other = heading.find((h) => h.name === named.name)
					if (other === undefined || !sameField(named.field, other.field)) {
						return Result.err(
							refusedAt(
								binding.role,
								binding.member,
								`one spelling of the field ${named.name} in every heading group`
							)
						)
					}
					joined.push({ name: named.name, field: joinedField(named.field, other.field) })
				}
				merged[at] = joined
			}
			const [first, ...rest] = merged
			return first === undefined
				? Result.err(refusedAt(binding.role, binding.member, "a delivered heading"))
				: Result.ok([first, ...rest])
		}
	)

/** A heading's columns as scalar fields: a parameter relation's or a fact's, which hold scalars alone. */
const scalarHeading = (heading: Heading, schema: string): WireHeading<ServedLeaf> =>
	heading.map((column) => ({
		name: column.name,
		field: { kind: "scalar", scalar: leafOf(column.type, schema) }
	}))

/**
 * The shape of a read's answer (live/events.ts Shape): its list where it is live, its answered list where it is
 * answered at its call's instant alone (served/forms.ts ServedReadLive).
 */
const readShapeOf = (read: ServedRead): Exclude<Shape, "write"> => {
	switch (read.live.kind) {
		case "answered":
			return "answeredList"
		case "constant":
		case "routed":
			return "list"
	}
}

/** A program's declared parameters a call supplies on the wire. */
const paramsOf = (
	params: ReadonlyArray<CallerParamDecl>,
	schema: string
): ReadonlyArray<WireParam<ServedLeaf>> =>
	params.map((p) => ({ name: p.name, param: wireParamOf(p, schema) }))

/**
 * A declared parameter as the wire carries it: a scalar's leaf, a pattern parameter's source as a text's, the text a
 * read admits as it is called, and a relation's heading.
 */
const wireParamOf = (p: CallerParamDecl, schema: string): WireParam<ServedLeaf>["param"] => {
	switch (p.kind) {
		case "scalar":
			return { kind: "scalar", scalar: leafOf(p.type, schema) }
		case "pattern":
			return { kind: "scalar", scalar: leafOf(wildcardText, schema) }
		case "relation":
			return { kind: "relation", heading: scalarHeading(p.heading, schema) }
	}
}

/**
 * A read's key columns, its key fields' own, read off its record: each a column (a scalar or head literals') of one
 * scalar spelling in every heading that holds it, joined over them (joinedColumn), and lacked where some heading does
 * not hold it, as a union's heading groups each hold their own fields (live/key.ts keyOf reads none there).
 */
const keyOf = (
	binding: Binding,
	record: WireRecord<ServedLeaf>,
	fields: ReadonlyArray<string>
): Bound<ReadonlyArray<WireKeyColumn<ServedLeaf>>> =>
	Result.each(fields, (name): Bound<WireKeyColumn<ServedLeaf>> => {
		const held = record.flatMap((heading) =>
			heading.flatMap((named) => (named.name === name ? [named.field] : []))
		)
		const columns = held.filter(isColumn)
		const [first, ...rest] = columns
		if (
			first === undefined ||
			columns.length < held.length ||
			rest.some((column) => !canonicalEquals(column.scalar.wire, first.scalar.wire))
		) {
			return Result.err(
				refusedAt(
					binding.role,
					binding.member,
					`the key field ${name}, a column of one scalar spelling in every heading that holds it`
				)
			)
		}
		const column = rest.reduce(joinedColumn, first)
		return Result.ok(held.length < record.length ? { kind: "lacked", column } : column)
	})

/**
 * A page's anchor key columns: its read's key columns (keyOf), each one every heading holds, as a page orders by fields
 * its heading groups share (lower/shapes/page/compile.ts pagedGroupsOrder), so an anchor names a value of each.
 */
const windowKeyOf = (
	binding: Binding,
	key: ReadonlyArray<WireKeyColumn<ServedLeaf>>
): Bound<ReadonlyArray<WireColumn<ServedLeaf>>> =>
	Result.each(key, (column) =>
		column.kind === "lacked"
			? Result.err(refusedAt(binding.role, binding.member, "a page key column every heading holds"))
			: Result.ok(column)
	)

/** A read's record, over its program's typed layouts. */
const readRecord = (binding: Binding, read: ServedRead): Bound<WireRecord<ServedLeaf>> =>
	recordOf(binding, read.decoder, programLayouts(read.source.roots))

/** The input a member's slot's facts are admitted by (runtime/write/normalize.ts InputData): the one naming the slot. */
const inputOfSlot = (change: ServedChange, slot: string): InputData | undefined =>
	change.program.binding.groups
		.flatMap((group) => group.inputs)
		.find((input) => input.members.includes(slot))

/**
 * The fact of a member's input, as its levels: a single input's admitted heading; or a nested input's levels, the fact's own first, wherever its own rows stand,
 * then each sequence its nesting reaches, at its place among them plus one (runtime/write/nesting.ts NestingData): each
 * level with the families its relation owns, a family's count field holding its members, facts of that family's level.
 */
const factOf = (input: InputData, schema: string): NonEmptyReadonlyArray<WireLevel<ServedLeaf>> => {
	switch (input.kind) {
		case "single":
			return [{ headings: [scalarHeading(input.admitted, schema)], families: [] }]
		case "nested": {
			const nesting = input.nesting
			const familiesOf = (relation: StoredRelationName): WireLevel<ServedLeaf>["families"] =>
				nesting.sequences.flatMap((family, at) =>
					family.owner === relation ? [{ count: family.count, level: at + 1 }] : []
				)
			return [
				{
					headings: [scalarHeading(nesting.own, schema)],
					families: familiesOf(nesting.relation)
				},
				...nesting.sequences.map((family): WireLevel<ServedLeaf> => ({
					headings: [scalarHeading(family.heading, schema)],
					families: familiesOf(family.member)
				}))
			]
		}
	}
}

/** A change's input: its declared parameters, and each array member's facts, in its members' order. */
const changeInput = (binding: Binding, change: ServedChange): Bound<WireCall<ServedLeaf>> =>
	Result.map(
		Result.each(change.members, (member): Bound<WireFacts<ServedLeaf>> => {
			const input = inputOfSlot(change, member.slot)
			if (input === undefined) {
				return Result.err(
					refusedAt(binding.role, binding.member, `the input of the member slot ${member.slot}`)
				)
			}
			return Result.ok({
				op: member.op,
				relation: member.relation,
				levels: factOf(input, binding.schema)
			})
		}),
		(facts) => ({ kind: "call", params: paramsOf(change.program.params, binding.schema), facts })
	)

/** A change's read-backs' record: one attachment per read-back, delivering every row its program delivers. */
const readsOf = (binding: Binding, change: ServedChange): Bound<WireRecord<ServedLeaf>> => {
	const layout: TypedLayout = {
		columns: new Map(),
		attachments: new Map(
			change.readBacks.map(
				(readBack) =>
					[
						readBack.name,
						{
							layouts: programLayouts(readBack.carried.source.roots),
							proved: "array"
						}
					] as const
			)
		)
	}
	return recordOf(binding, change.decoder, [layout])
}

/** A change's wire: its input and outcome over one of its variants' compiles. */
const changeShape = (binding: Binding, change: ServedChange): Bound<MemberShape<ServedLeaf>> =>
	Result.flatMap(changeInput(binding, change), (input) =>
		Result.map(readsOf(binding, change), (reads): MemberShape<ServedLeaf> => ({
			shape: "write",
			input,
			outcome: {
				kind: "change",
				relations: change.program.written.map((written) => written.relation),
				reads
			}
		}))
	)

/** A member shape's codecs' form, as JSON: its leaves' WireScalars alone. */
const shapeWire = (shape: MemberShape<ServedLeaf>): MemberWire =>
	mapShape(shape, (leaf) => leaf.wire)

/** What a role's wire reads of it: its refusals, whose relations its witnesses name. */
export type WireRole = Pick<ServedRoleForm, "refusals">

/**
 * The relations a refusal's witness may name for a role (adapter witness/index.ts statedWitness), typed by heading: one
 * for the role, which every program of it reads.
 */
export const roleWitness = (role: WireRole, schema: string): RoleWitness<ServedLeaf> =>
	[...role.refusals.relations].map(([relation, heading]) => {
		const entry = role.refusals.entries.get(relation)
		if (entry === undefined) {
			return { relation, fields: scalarHeading(heading, schema) }
		}
		const typeOf = new Map<string, ScalarType>(
			heading.map((column) => [column.name, column.type] as const)
		)
		return {
			relation: entry.entry,
			fields: [...entry.head].flatMap(([head, field]) => {
				const type = typeOf.get(field)
				return type === undefined
					? []
					: [{ name: head, field: { kind: "scalar" as const, scalar: leafOf(type, schema) } }]
			})
		}
	})

/**
 * The wire shape of a member of the role named `role` (see the module's header): refused, a CompileError naming the
 * member, where its served form holds what no wire spells: a decoder no layout binds, a key field no heading holds as a
 * column of one scalar spelling, or a page key column some heading lacks.
 */
export const memberShape = (
	member: ServedMemberForm,
	role: string,
	schema: string
): Bound<MemberShape<ServedLeaf>> => {
	const binding: Binding = { role, member: member.name, schema }
	switch (member.kind) {
		case "read":
		case "key": {
			const read = member.read
			return Result.flatMap(readRecord(binding, read), (record) =>
				Result.map(keyOf(binding, record, read.key.fields), (key): MemberShape<ServedLeaf> => ({
					shape: readShapeOf(read),
					fields: read.key.fields,
					input: { kind: "call", params: paramsOf(read.params, schema), facts: [] },
					record,
					key
				}))
			)
		}
		case "paged": {
			const read = member.read
			return Result.flatMap(readRecord(binding, read), (record) =>
				Result.flatMap(keyOf(binding, record, read.key.fields), (key) =>
					Result.map(windowKeyOf(binding, key), (anchor): MemberShape<ServedLeaf> => ({
						shape: readShapeOf(read),
						fields: read.key.fields,
						input: { kind: "window", params: paramsOf(read.params, schema), key: anchor },
						record,
						key
					}))
				)
			)
		}
		case "change": {
			const [first, ...rest] = variantChanges(member.variants)
			return Result.flatMap(changeShape(binding, first), (shape) =>
				Result.flatMap(
					Result.each(rest, (change) => changeShape(binding, change)),
					(others) =>
						others.every((other) => canonicalEquals(shapeWire(other), shapeWire(shape)))
							? Result.ok(shape)
							: Result.err(
									refusedAt(
										binding.role,
										binding.member,
										"one input and one outcome in every compile of its fill contexts"
									)
								)
				)
			)
		}
	}
}

declare const wireDigestBrand: unique symbol

/** The SHA-256 of a member's canonical wire text, lowercase hex: what a client names the wire it was built for by. */
export type WireDigest = string & { readonly [wireDigestBrand]: true }

const wireDigest = nominal<string, WireDigest>()

/**
 * A served member's wire, as the served file and the document carry it: its shape, and the digest of its text with its
 * role's witness, which its errors are decoded by too.
 */
export interface ServedWire {
	readonly digest: WireDigest
	readonly member: MemberWire
}

/**
 * A served role's wire, as the served file and the document carry it: its witness over the codecs' leaves, once for all
 * its members.
 */
export interface RoleWire {
	readonly witness: RoleWitness<WireScalar>
}

/** A role's wire, its leaves its codecs' scalars (RoleWire). */
export const roleWire = (role: WireRole, schema: string): RoleWire => ({
	witness: mapWitness(roleWitness(role, schema), (leaf) => leaf.wire)
})

/**
 * A member of the role named `role`, whose wire is `wire`: the member's wire, its leaves its codecs' scalars, with its
 * digest (ServedWire), or the refusal of its shape. The digest is of the canonical text of the member's shape with the
 * role's witness as its `witness`, so a client built for one witness names a stale wire once the witness changes.
 */
export const memberWire = (
	member: ServedMemberForm,
	role: string,
	schema: string,
	wire: RoleWire
): Bound<ServedWire> =>
	Result.flatMap(memberShape(member, role, schema), (shape) => {
		const own = shapeWire(shape)
		return Result.map(writeCanonicalJson({ ...own, witness: wire.witness }), (text) => ({
			digest: wireDigest(sha256Hex(text)),
			member: own
		}))
	})
