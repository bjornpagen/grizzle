/**
 * A query's records: the relations that hold the rows a query found, each column the query's own field, each
 * attachment, at any depth, a relation of its own, and the query that reads them back through the query's own decoder
 * (records, recordsQuery and recordsFacts, the public schema barrel's, typed by types/schema/records.ts).
 *
 * A level lists the records whole, every relation and every law (schema/schema.ts recordsListed, refused otherwise),
 * so their relations never install without their laws, and its content records them (levels.ts SchemaContent
 * `records`), which is how a read, an insert and a served file find them: their read and their insert over a level
 * refuse a level that does not list them (stateOf), and a login's served file carries the records its base's levels
 * list (servedRecordsOf).
 *
 * - records(stem, query, owner, ownerKey): the root relation `${stem}Row`, the owner's fields, then one stored field per
 *   column of the query's heading, then a drawn count under the name of each array attachment, keyed by the owner's
 *   key. A column's field is its type's (schema/field-desc.ts fieldDescOf over the column's ScalarType, the one reading of a
 *   column's type as a field's, a derived relation's among its readers), its column the query's own (core/decoder.ts
 *   Column), so a domain column is the schema's own declaration of the domain, brand and check, a variant column the
 *   schema's own declaration of the variant, its arms' checks with it, a closed id a closed
 *   id of its roster, resolved by name in the level that lists the records, a refined text the text of its patterns, a
 *   computed numeric numeric within its bound (numeric.within), numeric of no typmod at numeric's own limits
 *   numeric, and an instant a stored instant (instant.stored), which the database draws nothing of; a search document
 *   is stored by no records, its field refused as every caller-written one is (analysis/schema.ts), a search document
 *   being PostgreSQL's alone. A head literal is stored nowhere: the read writes it again, a union's arms all writing
 *   one literal at a key among them; head literals of several distinct values at one key, a union's, by their type's
 *   equality (scalar/values/convert.ts distinctLiterals), are a column whose values are exactly them (literalsField). A union of several
 *   headings or a column of a domain or a variant the schema does not declare is refused, each naming what it lacks.
 * - Each attachment's relation (types/schema/records.ts types each) is named by its path, its attachment names from the
 *   root: the stem, then each name with its first character upper case (attachmentName), as TypeScript's Capitalize
 *   spells it, so a query's `items` under its `notes` is `${stem}NotesItems`. A schema's namespace holds a name by its
 *   conversion (core/identity.ts conversionOf), so records whose two relations' names convert alike, two paths that
 *   spell one name (`line.items` and `lineItems`, or a top `row` beside the root's `Row`), are refused where they are
 *   built, naming both (distinctNames). Each is derived at its path (RelationNaming `derived`, ir/desc.ts
 *   derivedNaming), the root's among them: the schema type's key at any length, never cut short, its table and whole
 *   view hashed over the name and spelled after the stem and the path (core/identity.ts identity.derivedTable,
 *   identity.derivedWholeView), so every records compile whatever their depth.
   Its fields its parent's key carried, each name fresh beside its own columns and attachments, its place `at` for an
 *   array, its stored columns and its arrays' counts; keyed by the carried key, then its place. Its law over its
 *   parent: an array is the parent's ordered family counted at its name, so an insert nests its members in order and
 *   its places are 0 … n − 1 by grizzle's family laws; one mirrors its parent, keyed by its parent's key alone.
 * - recordsQuery(level, records), over a level that lists the records: the rows stored at one value of the owner's key, each key field a parameter of its
 *   name, read by one rule over the root, each attachment attached as the query states its delivery, over its relation
 *   keyed by its parent's delivered key and an array ordered by its place, and delivered through the query's own
 *   decoders (query/build/query.ts decodedBy): the one decoder, whose form is the query's, so its rows are the query's
 *   under either reading.
 * - recordsFacts(level, records), over a level that lists the records: the insert of found rows, each beside its owner's values, as insertAll takes it:
 *   under the root's name each row's fact, its owner's values then its stored columns, each array's members nested at
 *   its count with theirs; under each other attachment's relation its facts, its carried key's values then its own.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { orThrow } from "#compiler/core/canonical.ts"
import {
	type DecoderForm,
	type Delivery,
	decoderOf,
	formFields,
	formRosters
} from "#compiler/core/decoder.ts"
import { type CompileError, unsupported } from "#compiler/core/errors.ts"
import { hostRead } from "#compiler/core/host.ts"
import { conversionOf, type HeldName } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import { derivedNaming } from "#compiler/ir/desc.ts"
import type { Roster } from "#compiler/ir/scalar.ts"
import {
	decodedBy,
	type OrderedValue,
	type QueryValue,
	queryOver,
	varsOver
} from "#compiler/query/build/query.ts"
import { param, type RuleValue } from "#compiler/query/build/rule.ts"
import {
	type AttachedChild,
	headingOf,
	headingTypings,
	type QueryState,
	queryState
} from "#compiler/query/build/state.ts"
import { compare } from "#compiler/query/build/terms.ts"
import { type RecordsHolder, type RecordsLayout, recordsFacts } from "#compiler/runtime/records.ts"
import { naturalDescriptor } from "#compiler/scalar/natural.ts"
import { defineField, type ScalarEnv } from "#compiler/scalar/registry.ts"
import { distinctLiterals } from "#compiler/scalar/values/convert.ts"
import { type Declarations, fieldDescOf } from "#compiler/schema/field-desc.ts"
import { levelsOfContent } from "#compiler/schema/level-walk.ts"
import { type Level, levelOf } from "#compiler/schema/level.ts"
import { listsRecords, type SchemaContent } from "#compiler/schema/levels.ts"
import { literalsField } from "#compiler/schema/literals.ts"
import {
	builderLoc,
	type HeadingTyping,
	isFieldDescriptor,
	malformed,
	requireName
} from "#compiler/schema/protocol.ts"
import { recordsValue } from "#compiler/schema/record.ts"
import { drawnField, namedRelationBuilder } from "#compiler/schema/relation.ts"
import { ownRecords } from "#compiler/schema/schema.ts"
import {
	finBuilder,
	mirrorsBuilder,
	onBuilder,
	orderedBuilder
} from "#compiler/schema/statements.ts"
import type { ServedRecords } from "#compiler/served/forms.ts"
import type { Carrier, Carriers } from "#compiler/types/core/phantom.ts"
import type { Evidence } from "#compiler/types/evidence/evidence.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import type { ArmOf, HeadOf, ImmediateHeadOf, NoAttachments } from "#compiler/types/query/query.ts"
import type {
	AnyRecords,
	OwnerFacts,
	OwnerParams,
	RecordApart,
	RecordChildren,
	RecordedQuery,
	RecordFields,
	RecordLaws,
	RecordOwner,
	Records,
	RecordsInsert,
	RecordsQuery,
	RecordsRelation,
	RecordsRelations
} from "#compiler/types/schema/records.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"

/**
 * A field of a records relation's key: its name there, and the descriptor a child relation carries it by, the field's
 * own but for a place, drawn where its ordered family draws it and a plain natural where a child carries it.
 */
interface KeyField {
	readonly name: string
	readonly carried: FieldBase
}

/** How an attachment's relation holds its child's records: as an array at its place, or the one child. */
type Holding = { readonly kind: "array"; readonly place: string } | { readonly kind: "one" }

/**
 * A relation that holds records, as the attachments under it read it: the relation, its key in order, and its path, the
 * attachment names from the root to it, none for the root.
 */
interface Parent {
	readonly relation: RecordsRelation
	readonly key: ReadonlyArray<KeyField>
	readonly path: ReadonlyArray<string>
}

/**
 * A relation that holds records, as its read and its insert read it: the relation, its key in order, its stored
 * columns, each head literal's value under its key, and each attachment's records under it, in the order attached.
 */
interface Holder extends Parent {
	readonly columns: ReadonlyArray<string>
	readonly literals: ReadonlyArray<readonly [string, unknown]>
	readonly attachments: ReadonlyArray<AttachmentRecords>
}

/**
 * An attachment's records: its name, how its relation holds its child's records, each field of its relation that
 * carries its parent's key with the parent's key field it carries, in key order, and the relation as a holder.
 */
interface AttachmentRecords {
	readonly name: string
	readonly holding: Holding
	readonly carries: ReadonlyArray<readonly [string, string]>
	readonly holder: Holder
}

/**
 * What a records value holds beside its public members, read by its read and its facts: the root as a holder, the
 * owner's fields in order with their descriptors, and the relations an insert states apart from the root.
 */
interface RecordsState {
	readonly root: Holder
	readonly owner: ReadonlyArray<string>
	readonly ownerFields: RecordOwner
	readonly apart: ReadonlyArray<RecordsRelation>
	/** The records' stem, which names its served form (served/forms.ts ServedFile records). */
	readonly stem: string
	/** Its query's rows' decoder form, and the schema's roster of each name a code or set column of it names. */
	readonly form: DecoderForm
	readonly roster: (name: HeldName) => Roster | undefined
}

/** Each records value's state, by the value: a WeakMap, so it holds nothing alive and is never enumerated. */
const states = new WeakMap<object, RecordsState>()

/**
 * The domains and the variants a query's level declares, by name, which its domain and variant columns are declared
 * by: those its content holds from its build (levels.ts SchemaContent domains and variants), a role's its base's. Read
 * off the content, so records own no level: ownership is the compile's, which refuses two declarations of a domain or
 * of a variant that differ.
 */
const declarationsOf = (level: Level, label: string): Result.Result<Declarations, CompileError> => {
	switch (level.kind) {
		case "schema":
			return Result.ok(contentDeclarations(level.content))
		case "role":
			return Result.ok(contentDeclarations(level.base))
		case "fragment":
			return Result.err(
				malformed(label, "a query over a schema or a role, whose records a level lists")
			)
	}
}

/** The domains and the variants a level's content declares (levels.ts SchemaContent), by name. */
const contentDeclarations = (content: SchemaContent): Declarations => ({
	domain: (name) => content.domains.get(name),
	variant: (name) => content.variants.get(name)
})

/** One column of a query's heading as its records hold it: a stored field, or a head literal's value. */
type HeadColumn =
	| { readonly kind: "stored"; readonly name: string; readonly field: FieldBase }
	| { readonly kind: "literal"; readonly name: string; readonly value: unknown }

/**
 * A column of the query's heading whose carrier is a constant, as its records hold it (see the header): a head
 * literal's value, its carrier's one constant, whatever the builder typed it as (a JavaScript value's head is typed by
 * its position alone), or the stored field of the literals it may be.
 */
const constantColumn = (
	name: string,
	carrier: Carrier,
	column: Extract<Carrier["column"], { readonly kind: "constant" }>,
	env: ScalarEnv,
	label: string
): HeadColumn => {
	const at = `${label} field ${name}`
	const { conversion } = column
	const values = distinctLiterals(column.values, conversion)
	const [value, ...others] = values
	return others.length === 0
		? { kind: "literal", name, value }
		: { kind: "stored", name, field: literalsField(values, conversion, carrier, env, at) }
}

/**
 * A column of the query's heading whose carrier is no constant, as its records hold it (see the header): the stored
 * field of the column's declared type over the column itself.
 */
const typedColumn = (
	name: string,
	typing: HeadingTyping,
	declared: Declarations,
	env: ScalarEnv,
	label: string
): HeadColumn => {
	const at = `${label} field ${name}`
	if (typing.kind === "untyped") {
		throw malformed(at, "a column the builder typed: records of a query over typed sources")
	}
	const { scalar } = typing
	const column = typing.carrier.column
	const desc = fieldDescOf(scalar, declared)
	if (!desc.ok) {
		throw unsupported(
			SourceLoc(at, []),
			`a stored field of the ${desc.error.kind} ${desc.error.name}, which the schema declares`
		)
	}
	return {
		kind: "stored",
		name,
		field: defineField({}, typing.carrier.sql, desc.value, { column }, builderLoc(at, []), env)
	}
}

/**
 * The columns of a query's or an attachment child's heading as its records hold them: a column its carrier holds a
 * constant at as the constant's (constantColumn), any other as its typing's (typedColumn).
 */
const columnsOf = (
	state: QueryState,
	declared: Declarations,
	label: string
): ReadonlyArray<HeadColumn> => {
	const carriers = headingOf(state.carriers)
	return [...headingTypings(state)].map(([name, typing]) => {
		const carrier = Object.hasOwn(carriers, name) ? carriers[name] : undefined
		if (carrier?.column.kind === "constant") {
			return constantColumn(name, carrier, carrier.column, state.schema.env, label)
		}
		return typedColumn(name, typing, declared, state.schema.env, label)
	})
}

/** The stored columns among a heading's, each under its name. */
const storedOf = (
	columns: ReadonlyArray<HeadColumn>
): ReadonlyArray<readonly [string, FieldBase]> =>
	columns.flatMap((c) => (c.kind === "stored" ? [[c.name, c.field] as const] : []))

/** The head literals among a heading's, each value under its name. */
const literalsOf = (
	columns: ReadonlyArray<HeadColumn>
): ReadonlyArray<readonly [string, unknown]> =>
	columns.flatMap((c) => (c.kind === "literal" ? [[c.name, c.value] as const] : []))

/** A natural, the type a family draws its counts and places in. */
const drawnNatural = (): FieldBase => drawnField(naturalDescriptor, [])

/** The drawn count of each array attachment, under the attachment's name: the field its ordered family counts. */
const countsOf = (
	attached: ReadonlyArray<AttachedChild>
): ReadonlyArray<readonly [string, FieldBase]> =>
	attached.flatMap((a) => (a.delivery === "array" ? [[a.name, drawnNatural()] as const] : []))

/**
 * The name of the relation of records of the stem `stem` at the attachment path `path`: the stem, then each attachment
 * name with its first character upper case, as TypeScript's Capitalize spells it (types/schema/records.ts PathName).
 */
const attachmentName = (stem: string, path: ReadonlyArray<string>): string =>
	`${stem}${path.map((name) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`).join("")}`

/** The first of `base`, `${base}2`, `${base}3`, … that `taken` does not hold (types/schema/records.ts Fresh). */
const fresh = (base: string, taken: ReadonlySet<string>): string => {
	if (!taken.has(base)) {
		return base
	}
	for (let n = 2; ; n += 1) {
		const name = `${base}${n}`
		if (!taken.has(name)) {
			return name
		}
	}
}

/** How an attachment's relation holds its child's records, by its stated delivery, an array at its place. */
const holdingOf = (delivery: Delivery, place: () => string): Holding => {
	switch (delivery) {
		case "array":
			return { kind: "array", place: place() }
		case "one":
			return { kind: "one" }
	}
}

/** What the relations of a tree of attachments come to: each relation and law, in the order built. */
interface Built {
	readonly relations: Array<RecordsRelation>
	readonly laws: Array<Statement>
	readonly apart: Array<RecordsRelation>
}

/** What building the attachments' relations reads: the stem, the schema's declarations of its columns' types. */
interface Building {
	readonly stem: string
	readonly declared: Declarations
	readonly label: string
}

/**
 * The relations and laws of the attachments `attached` under the holder `parent`, at any depth, into `built`: each
 * attachment's relation (see the header) and its law over its parent; its records as a holder, in the order attached.
 */
const attachmentsUnder = (
	parent: Parent,
	attached: ReadonlyArray<AttachedChild>,
	building: Building,
	built: Built
): ReadonlyArray<AttachmentRecords> => {
	return attached.map((a) => attachmentRecords(parent, a, building, built))
}

/** One attachment's records under `parent` (see the header), its relation and law into `built`, then those under it. */
const attachmentRecords = (
	parent: Parent,
	a: AttachedChild,
	building: Building,
	built: Built
): AttachmentRecords => {
	const label = `${building.label} attachment ${a.name}`
	const columns = columnsOf(a.child, building.declared, label)
	const taken = new Set<string>([
		...columns.map((c) => c.name),
		...a.child.attached.map((c) => c.name)
	])
	const carried = parent.key.map((k): readonly [string, FieldBase] => {
		const name = fresh(k.name, taken)
		taken.add(name)
		return [name, k.carried]
	})
	const holding = holdingOf(a.delivery, () => fresh("at", taken))
	const place: ReadonlyArray<readonly [string, FieldBase]> =
		holding.kind === "array" ? [[holding.place, drawnNatural()]] : []
	const path = [...parent.path, a.name]
	const fields = [...carried, ...place, ...storedOf(columns), ...countsOf(a.child.attached)]
	const keyNames = [...carried, ...place].map(([field]) => field)
	const relation = namedRelationBuilder(
		attachmentName(building.stem, path),
		derivedNaming(building.stem, path),
		Object.fromEntries(fields),
		keyNames,
		[]
	)
	built.relations.push(relation)
	const carriedNames = carried.map(([field]) => field)
	const parentKey = parent.key.map((k) => k.name)
	switch (holding.kind) {
		case "array":
			built.laws.push(
				orderedBuilder(onBuilder(relation, keyNames), finBuilder(parent.relation, a.name, []), [])
			)
			break
		case "one":
			built.apart.push(relation)
			built.laws.push(
				mirrorsBuilder(onBuilder(relation, carriedNames), onBuilder(parent.relation, parentKey), [])
			)
			break
	}
	const key: ReadonlyArray<KeyField> = [
		...carried.map(([field, type]) => ({ name: field, carried: type })),
		...(holding.kind === "array" ? [{ name: holding.place, carried: naturalDescriptor }] : [])
	]
	return {
		name: a.name,
		holding,
		carries: carried.map(
			([field], i) => [field, defined(parentKey[i], "a carried key field")] as const
		),
		holder: {
			relation,
			key,
			path,
			columns: storedOf(columns).map(([column]) => column),
			literals: literalsOf(columns),
			attachments: attachmentsUnder({ relation, key, path }, a.child.attached, building, built)
		}
	}
}

/** What records(...) admits: the stem, the query's state and columns, and the owner's fields and key. */
interface Admitted {
	readonly stem: string
	readonly state: QueryState
	readonly columns: ReadonlyArray<HeadColumn>
	readonly owner: RecordOwner
	readonly key: ReadonlyArray<string>
	readonly declared: Declarations
	readonly label: string
}

/**
 * Refuses records of a form of several headings, at its root or at any attachment's child at any depth, naming where:
 * a relation holds one heading's rows, so a union of several, whose rows each lack the others' fields, is held by
 * none.
 */
const requireOneHeading = (form: DecoderForm, label: string): void => {
	const [fields, ...others] = formFields(form)
	if (fields === undefined || others.length > 0) {
		throw unsupported(
			SourceLoc(label, []),
			"records of a query of one heading, its own and each attachment's, which one relation holds"
		)
	}
	for (const [name, field] of fields) {
		if (field.kind === "attachment") {
			requireOneHeading(field.child, `${label} attachment ${name}`)
		}
	}
}

/** The path of each attachment of `attached` under `path`, at any depth, each before those under it. */
const attachmentPaths = (
	attached: ReadonlyArray<AttachedChild>,
	path: ReadonlyArray<string>
): ReadonlyArray<ReadonlyArray<string>> =>
	attached.flatMap((a) => {
		const at = [...path, a.name]
		return [at, ...attachmentPaths(a.child.attached, at)]
	})

/**
 * Refuses records two of whose relations' names convert alike (core/identity.ts conversionOf), which a schema's
 * namespace holds as one name: the root's `${stem}Row` and each attachment's, named by its path (attachmentName),
 * naming the two paths that spell one name, the root's spelled `Row`.
 */
const distinctNames = (
	stem: string,
	attached: ReadonlyArray<AttachedChild>,
	label: string
): void => {
	const seen = new Map<string, string>([[conversionOf(`${stem}Row`), "Row"]])
	for (const path of attachmentPaths(attached, [])) {
		const conversion = conversionOf(attachmentName(stem, path))
		const other = seen.get(conversion)
		const spelled = path.join(".")
		if (other !== undefined) {
			throw malformed(
				label,
				`records' relations named apart: the paths ${other} and ${spelled} both name ${conversion}`
			)
		}
		seen.set(conversion, spelled)
	}
}

/** The owner's descriptor of its key field `field`, which admission found among its fields. */
const ownerField = (owner: RecordOwner, field: string): FieldBase =>
	defined(owner[field], "an owner key field among the owner's fields")

/**
 * The admission core of records(...): the stem a name, the query one the builder made over typed sources, of one
 * heading, the owner a record of descriptors named apart from the query's columns and attachments, its key a nonempty
 * list of the owner's names, and no argument after it. Each relation's builder admits its name, fields and key as
 * relation's does (schema/relation.ts relationBuilder).
 */
const admitRecords = (
	stem: unknown,
	query: RecordedQuery,
	owner: unknown,
	ownerKey: unknown,
	extra: ReadonlyArray<unknown>
): Admitted => {
	const label = `records ${typeof stem === "string" ? stem : "?"}`
	if (extra.length > 0) {
		throw malformed(label, "records(stem, query, owner, ownerKey): four arguments")
	}
	const name = requireName(stem, label, "a stem, the name its relations' names start with")
	const state = queryState(query)
	if (state === undefined) {
		throw malformed(label, "a query the builder made")
	}
	requireOneHeading(query.rows.form, label)
	distinctNames(name, state.attached, label)
	const read = orThrow(
		hostRead(
			() => malformed(label, "an owner and an owner key whose reading throws nothing"),
			() =>
				Result.ok({
					owner: isRecord(owner) && !isList(owner) ? Object.entries(owner) : undefined,
					key: isList(ownerKey) ? [...ownerKey] : undefined
				})
		)
	)
	if (read.owner === undefined) {
		throw malformed(label, "an owner: a record of field descriptors")
	}
	if (read.key === undefined || read.key.length === 0) {
		throw malformed(label, "an owner key: a nonempty list of the owner's field names")
	}
	const ownerFields: RecordOwner = Object.freeze(
		Object.fromEntries(
			read.owner.map(([field, descriptor]) => {
				if (!isFieldDescriptor(descriptor)) {
					throw malformed(`${label} owner field ${field}`, "a field descriptor")
				}
				return [field, descriptor] as const
			})
		)
	)
	const key = Object.freeze(
		read.key.map((k) => {
			if (typeof k !== "string" || !Object.hasOwn(ownerFields, k)) {
				throw malformed(
					label,
					`an owner key of the owner's field names; ${JSON.stringify(k)} is not one`
				)
			}
			return k
		})
	)
	const declared = orThrow(declarationsOf(state.schema.over, label))
	const columns = columnsOf(state, declared, label)
	for (const n of [...columns.map((c) => c.name), ...state.attached.map((a) => a.name)]) {
		if (Object.hasOwn(ownerFields, n)) {
			throw malformed(
				label,
				`owner fields named apart from the query's columns and attachments; ${n} is both`
			)
		}
	}
	return {
		stem: name,
		state,
		columns,
		owner: ownerFields,
		key,
		declared,
		label
	}
}

/**
 * records(stem, query, owner, ownerKey), the public schema barrel's (see the header): the records of `query`,
 * its decoders the query's own, at the types its caller's construction states (types/schema/records.ts).
 */
export const recordsBuilder = <
	Stem extends string,
	Q extends RecordedQuery,
	Owner extends RecordOwner,
	Key extends ReadonlyArray<keyof Owner & string>
>(
	stem: Stem,
	query: Q,
	owner: Owner,
	ownerKey: Key,
	extra: ReadonlyArray<unknown>
): Records<
	Stem,
	HeadOf<Q>,
	ImmediateHeadOf<Q>,
	RecordFields<Owner, Q>,
	Owner,
	Key,
	RecordChildren<Stem, Owner, Key, Q>,
	RecordLaws<Stem, Owner, Key, Q>,
	RecordApart<Stem, Owner, Key, Q>
> => {
	const admitted = admitRecords(stem, query, owner, ownerKey, extra)
	const { state } = admitted
	const row = namedRelationBuilder(
		`${admitted.stem}Row`,
		derivedNaming(admitted.stem, []),
		Object.fromEntries([
			...Object.entries(admitted.owner),
			...storedOf(admitted.columns),
			...countsOf(state.attached)
		]),
		admitted.key,
		[]
	)
	const rootKey: ReadonlyArray<KeyField> = admitted.key.map((k) => ({
		name: k,
		carried: ownerField(admitted.owner, k)
	}))
	const built: Built = { relations: [], laws: [], apart: [] }
	const attachments = attachmentsUnder(
		{ relation: row, key: rootKey, path: [] },
		state.attached,
		{
			stem: admitted.stem,
			declared: admitted.declared,
			label: admitted.label
		},
		built
	)
	const relations = Object.freeze([row, ...built.relations] as const)
	const value = recordsValue<
		Records<
			Stem,
			HeadOf<Q>,
			ImmediateHeadOf<Q>,
			RecordFields<Owner, Q>,
			Owner,
			Key,
			RecordChildren<Stem, Owner, Key, Q>,
			RecordLaws<Stem, Owner, Key, Q>,
			RecordApart<Stem, Owner, Key, Q>
		>
	>({
		kind: "records",
		name: admitted.stem,
		row,
		relations,
		rules: Object.freeze([...built.laws]),
		apart: Object.freeze([...built.apart]),
		owner: admitted.owner,
		ownerKey: admitted.key,
		rows: decoderOf<HeadOf<Q>>(query.rows.form),
		immediate: decoderOf<ImmediateHeadOf<Q>>(query.immediate.form)
	})
	const root: Holder = {
		relation: row,
		key: rootKey,
		path: [],
		columns: storedOf(admitted.columns).map(([column]) => column),
		literals: literalsOf(admitted.columns),
		attachments
	}
	const recorded: RecordsState = {
		root,
		owner: Object.keys(admitted.owner),
		ownerFields: admitted.owner,
		apart: built.apart,
		stem: admitted.stem,
		form: query.rows.form,
		roster: (name) => state.schema.env.roster(name)
	}
	states.set(value, recorded)
	return ownRecords(
		value,
		{ name: admitted.stem, loc: builderLoc(admitted.label, []) },
		relations,
		built.laws
	)
}

/**
 * The state of a records value records(...) made, which `level` lists: one of its levels, or a fragment one of them
 * lists, lists the records (levels.ts listsRecords), so their relations and laws are its own. Any other value is
 * refused, and so are records `level` does not list, whose read or insert over it would name relations it does not
 * declare.
 */
const stateOf = (level: unknown, records: AnyRecords, label: string): RecordsState => {
	const state = states.get(records)
	if (state === undefined) {
		throw malformed(label, "records that records(...) made")
	}
	const at = levelOf(level)
	if (at === undefined || !listsRecords(contentOfLevel(at), records)) {
		throw malformed(label, `a level that lists the records ${state.stem}`)
	}
	return state
}

/** The content a level's records are listed in: a schema's or a fragment's own, a role's its base's. */
const contentOfLevel = (level: Level): SchemaContent => {
	switch (level.kind) {
		case "schema":
		case "fragment":
			return level.content
		case "role":
			return level.base
	}
}

/** The delivery an attachment's read states: an array's or the one child's. */
const deliveryOf = (holding: Holding): Delivery => holding.kind

/**
 * The read of a holder's attachments over `parent`, its query (see the header): each attached as the query states its
 * delivery, its child one rule over its relation keyed by the parent's delivered key, finding its own key, its stored
 * columns and its head literals, with its own attachments, and an array ordered by its place. An array's members
 * match their carried key by variables of their own, each held to the parent's by an equality, so they deliver their
 * whole key from their own relation, which their children's laws read it as; the one child matches
 * its at the parent's variables themselves, the binding their delivery's proof reads (a containment of the parent's
 * key into the child's).
 */
const attachedReads = (parent: QueryValue, holder: Holder, level: unknown): QueryValue =>
	holder.attachments.reduce(
		(q, a) =>
			q.attach(
				a.name,
				(p: Readonly<Record<string, unknown>>) => childRead(a, p, level),
				deliveryOf(a.holding)
			),
		parent
	)

/** `rule` filtered by each of `predicates`, one where at a time, so a list of any length is no spread argument. */
const whereEach = (rule: RuleValue, predicates: ReadonlyArray<unknown>): RuleValue =>
	predicates.reduce<RuleValue>((filtered, predicate) => filtered.where(predicate), rule)

/** The read of one attachment's records, its parent variables `p` (attachedReads). */
const childRead = (
	a: AttachmentRecords,
	p: Readonly<Record<string, unknown>>,
	level: unknown
): QueryValue | OrderedValue => {
	const { holder } = a
	const rule = queryOver(level).rule((r: RuleValue) => {
		const { match } = r
		const vars = varsOver(holder.relation, "row")
		const found = [...holder.key.slice(a.carries.length).map((k) => k.name), ...holder.columns].map(
			(c) => [c, vars[c]] as const
		)
		if (a.holding.kind === "array") {
			const carried = a.carries.map(([field]) => [field, vars[field]] as const)
			return whereEach(
				match(holder.relation, Object.fromEntries([...carried, ...found])),
				a.carries.map(([field, from]) => compare("eq")(vars[field], p[from]))
			).find(Object.fromEntries([...carried, ...found, ...holder.literals]))
		}
		const carried = a.carries.map(([field, from]) => [field, p[from]] as const)
		return match(holder.relation, Object.fromEntries([...carried, ...found])).find(
			Object.fromEntries([...carried, ...found, ...holder.literals])
		)
	})
	const attached = attachedReads(rule, holder, level)
	return a.holding.kind === "array" ? attached.orderBy([a.holding.place, "asc"]) : attached
}

/**
 * recordsQuery(level, records), the public schema barrel's (see the header): one rule over the root, each owner key
 * field its variable held to the parameter of its name, finding the key, the columns and the head literals, its
 * attachments attached (attachedReads), delivered through the records' decoders, the query's own.
 */
export const recordsQueryOver = <L, R extends AnyRecords>(
	level: L,
	records: R,
	extra: ReadonlyArray<unknown>
): RecordsQuery<L, R> => {
	const label = "recordsQuery"
	if (extra.length > 0) {
		throw malformed(label, "recordsQuery(level, records): two arguments")
	}
	const state = stateOf(level, records, label)
	const { root } = state
	const built = queryOver(level).rule((r: RuleValue) => {
		const { match } = r
		const vars = varsOver(root.relation, "row")
		const keyNames = root.key.map((k) => k.name)
		const found = [...keyNames, ...root.columns].map((c) => [c, vars[c]] as const)
		return whereEach(
			match(root.relation, Object.fromEntries(found)),
			keyNames.map((k) => compare("eq")(vars[k], param(k, ownerField(state.ownerFields, k))))
		).find(Object.fromEntries([...found, ...root.literals]))
	})
	return decodedBy<
		L,
		HeadOf<R>,
		Evidence.Unknown,
		OwnerParams<R>,
		ImmediateHeadOf<R>,
		never,
		readonly [ArmOf<HeadOf<R>, Carriers>],
		NoAttachments,
		RecordsRelations<R>
	>(attachedReads(built, root, level), {
		rows: decoderOf<HeadOf<R>>(records.rows.form),
		immediate: decoderOf<ImmediateHeadOf<R>>(records.immediate.form)
	})
}

/** A holder as its records' insert reads it (runtime/records.ts RecordsHolder): its relation's name, its key's field names, its stored columns and each attachment's, by its holding's kind. */
const holderLayout = (holder: Holder): RecordsHolder => ({
	relation: holder.relation.name,
	key: holder.key.map((k) => k.name),
	columns: holder.columns,
	attachments: holder.attachments.map((a) => ({
		name: a.name,
		holding: a.holding.kind,
		holder: holderLayout(a.holder)
	}))
})

/**
 * A records' layout (runtime/records.ts RecordsLayout), read off its state: what its insert is worked out from, by the
 * compile's recordsFacts and, carried in a served file (served/forms.ts ServedRecords), by a served login's recordedOf.
 */
const layoutOf = (state: RecordsState): RecordsLayout => ({
	owner: state.owner,
	root: holderLayout(state.root),
	apart: state.apart.map((relation) => relation.name)
})

/**
 * recordsFacts(level, records), the public schema barrel's (see the header): for found rows, each beside its owner's
 * values, the insert of them all, under the root's name each row's fact, its owner's values then its stored columns
 * with each array's members nested, and under each apart relation's name its facts (runtime/records.ts recordsFacts,
 * over the records' layout, as a served login's recordedOf works it out over the layout its file carries).
 */
export const recordsFactsOver = <L, R extends AnyRecords>(
	level: L,
	records: R,
	extra: ReadonlyArray<unknown>
): ((entries: Iterable<readonly [OwnerFacts<R>, HeadOf<R>]>) => RecordsInsert<L, R>) => {
	const label = "recordsFacts"
	if (extra.length > 0) {
		throw malformed(label, "recordsFacts(level, records): two arguments")
	}
	return recordsFacts<RecordsInsert<L, R>>(layoutOf(stateOf(level, records, label)), (what) => {
		throw malformed(label, what)
	})
}

/** A records as a served file carries it (served/forms.ts ServedRecords): its form, the rosters it names, its layout. */
const servedRecords = (recorded: RecordsState): ServedRecords => ({
	form: recorded.form,
	rosters: new Map(
		[...formRosters(recorded.form)].toSorted(compareStrings).map((name) => {
			const roster = recorded.roster(name)
			if (roster === undefined) {
				defect(`a column's roster ${name} is one its records' schema declares`)
			}
			return [name, { order: roster.order, handles: roster.handles }] as const
		})
	),
	layout: layoutOf(recorded)
})

/**
 * The records a served file carries (served/forms.ts ServedFile records): each records a login's base, of content
 * `base`, lists, read off its own levels (each level of it and the fragments each lists, levels.ts SchemaContent
 * `records`), whose root relation is among `footprint`, the relations the login's statements read and write, by its
 * stem, in stem order, each once.
 */
export const servedRecordsOf = (
	base: SchemaContent,
	footprint: ReadonlySet<string>
): ReadonlyMap<string, ServedRecords> => {
	const carried = new Set<RecordsState>()
	for (const at of levelsOfContent(base)) {
		for (const records of [at, ...at.fragments].flatMap((level) => level.records)) {
			const recorded = states.get(records)
			if (recorded !== undefined && footprint.has(recorded.root.relation.name)) {
				carried.add(recorded)
			}
		}
	}
	return new Map(
		[...carried]
			.toSorted((a, b) => compareStrings(a.stem, b.stem))
			.map((recorded) => [recorded.stem, servedRecords(recorded)] as const)
	)
}
