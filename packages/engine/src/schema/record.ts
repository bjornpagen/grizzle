import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type Column,
	columnForm,
	type Decoded,
	type DecoderForm,
	decoderOf,
	type FieldForm,
	Named,
	type Part,
	type RecordFieldOf,
	type Row,
	type RowDecoder,
	unionColumn
} from "#compiler/core/decoder.ts"
import { type CompileError, malformedBy } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Built, unstatedMark } from "#compiler/core/phantom.ts"
import { frozenRecordOf } from "#compiler/core/record.ts"
import { type TransitionKind, transitionFields } from "#compiler/ir/desc.ts"
import type { SqlTag } from "#compiler/scalar/registry.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import type { CallFields } from "#compiler/types/compute/call.ts"
import type {
	Carrier,
	Carriers,
	IsOneLiteral,
	Minted,
	Refusal as TypeRefusal,
	Term,
	UnionArmsOf,
	UnionHeading
} from "#compiler/types/core/phantom.ts"
import type { AnyDerived } from "#compiler/types/derived/derived.ts"
import type { HeadLiteral, HeadShape, HeadTerms, HeadValue } from "#compiler/types/query/terms.ts"
import type { AnyRecords } from "#compiler/types/schema/records.ts"
import type { AnyClosed, AnyRelation } from "#compiler/types/schema/relation.ts"
import type {
	AnySchema,
	BasesRelations,
	BasesStatements,
	Declared,
	DeclaredOver,
	FragmentsIn
} from "#compiler/types/schema/schema.ts"
import type { Statement, TransitionHeading } from "#compiler/types/schema/statements.ts"
import type {
	AnyWorld,
	EntryValue,
	RoleRelations,
	WholeEntries
} from "#compiler/types/schema/world.ts"

/** A name that is one literal: a union of names would claim keys the record does not hold. */
type OneName<N extends string> =
	IsOneLiteral<N> extends true ? unknown : TypeRefusal<"one literal name">

export const named = <const N extends string, X extends RecordFieldOf<unknown>>(
	name: N & OneName<N>,
	field: X
): Named<N, X> => new Named(name, field)

const duplicate: (key: string) => never = (key) => {
	throw malformedBy(SourceLoc(`delivered field ${key}`, []), {
		kind: "schema",
		fault: { kind: "distinctFields" }
	})
}

/** The parts' fields in key order, refused when two parts name one key. */
const fieldsOf = (
	parts: ReadonlyArray<Part>
): ReadonlyArray<readonly [string, RecordFieldOf<unknown>]> => {
	const out: Array<readonly [string, RecordFieldOf<unknown>]> = []
	const seen = new Set<string>()
	for (const part of parts) {
		const entries: ReadonlyArray<readonly [string, RecordFieldOf<unknown>]> =
			part instanceof Named ? [[part.name, part.field]] : Object.entries(part)
		for (const [key, field] of entries) {
			if (seen.has(key)) {
				duplicate(key)
			}
			seen.add(key)
			out.push([key, field])
		}
	}
	return out
}

/** A field as a decoder holds it: a column carrier's column (core/decoder.ts columnForm), or the field's own form. */
const fieldForm = (field: RecordFieldOf<unknown>): FieldForm =>
	"column" in field
		? Object.freeze({ kind: "column", column: columnForm(field.column) })
		: field.form

/**
 * The module's one assertion: a record given the type R its caller's construction states (see the header): an
 * assembled record's, or a decoder's records', whose type its builder's phantom states.
 */
const claimed = <R>(record: object): R => record as R

/**
 * A frozen null-prototype record holding each of `entries`' values under its key, at the type its caller's construction
 * gives it (see the header).
 */
const assembled = <R>(entries: ReadonlyArray<readonly [string, unknown]>): R =>
	claimed<R>(frozenRecordOf(entries))

/** A variant's case analysis at the type its handlers' terms state (see the header). */
export const casesTerm = <R>(term: Built): R => claimed<R>(term)

/** A variant's arm source at the type its handle and value state (see the header). */
export const armSource = <R>(source: Built): R => claimed<R>(source)

/**
 * A decoder bound by `reader`, the runtime's reader of its form bound to every heading group's layout, once per compiled
 * program (runtime/read/record.ts recordsReader): each delivered Row read to a record of its builder's type A. A layout
 * that does not hold a field the decoder reads, or an attachment the analysis did not prove in the stated delivery, is
 * the binding's CompileError, `reader`'s. The reading is the runtime's and the record's type this module's, its one
 * assertion, so the builders, which state the type, load none of the runtime that reads.
 */
export const bindGroups = <A>(
	decoder: RowDecoder<A>,
	reader: (
		form: DecoderForm
	) => Result.Result<(row: Row) => Readonly<Record<string, unknown>>, CompileError>
): Result.Result<(row: Row) => A, CompileError> =>
	Result.map(
		reader(decoder.form),
		(read) =>
			(row: Row): A =>
				claimed<A>(read(row))
	)

/**
 * The one place TypeScript is told a record's type.
 *
 * A record whose type is a homomorphic mapped type over a runtime record, `{ readonly [K in keyof F]: G<F[K]> }`, is
 * beyond what TypeScript can check for a record built key by key, however its keys are iterated: an index write into a
 * generic mapped type is refused, and Object.fromEntries forgets the keys. Every such record grizzle builds is built
 * here, and given its type by the module's one assertion, in `claimed`:
 *
 * - record(...parts): the decoder of delivered records. Each part is a record of fields under their own keys (a
 *   relation's descriptors, a query's head) or one Named field (an attachment, a read-back). A field is a column
 *   carrier, whose value is its column's conversion of the cell under its key (a closed handle's cell is its handle, and
 *   a pattern-refined text's its text, the text itself), or a RecordField, whose value is what it reads. The decoder is
 *   data (core/decoder.ts DecoderForm), and bindGroups reads every row of it into a record holding exactly the parts'
 *   keys, which are distinct, each with its field's value: Decoded<Ps>, its builder's phantom.
 * - mint(fields, make): a record of fresh terms, one per carrier of a heading (a descriptor or a term), each made by
 *   `make` from its carrier, its column and SQL type, which TypeScript checks as a generic function of the column's
 *   host type and the SQL type: Minted<F, Origins> (types/core/phantom.ts), whose origins and domains are phantoms.
 * - headRecord(head, literal): a head as find holds it, each entry under its own key: a JavaScript value as the head
 *   literal `literal` makes of it, which TypeScript checks as a generic function of the value's type, and every other
 *   entry, a term, an aggregate or a producer, itself: HeadTerms<H> (types/query/terms.ts).
 * - sameHeadingRecord(carriers): the records of a union whose two arms deliver one heading key set, through one
 *   statement whose rows no binding tells apart: one record over `carriers`, the union of the arms' carriers, each
 *   column reading either arm's cell by the key's type (unionColumn). Each row is one arm's record,
 *   so its type is A | B.
 *
 * - roleRelations(relations, make): a role's relations (schema/world.ts roleBuilder), one per entry of its relation
 *   record, each made by `make` from its key and value, which TypeScript checks: the base relation itself for a whole
 *   entry, the world relation of the key for a query entry: RoleRelations<Rs> (types/schema/world.ts).
 * - wholeEntries(relations): a full role's entries (schema/world.ts wholeEntriesOf), every relation of a schema's
 *   record under its own key but the closed relations, each kept or dropped by its kind, as its type keeps or drops it
 *   by its type: WholeEntries<Rs> (types/schema/world.ts).
 * - recordsValue(members): a query's records (program/records.ts), each of its members by name, as any records hold
 *   it (RecordsMembers): Records<…> (types/schema/records.ts), at the type the records' caller states.
 * - levelRecord(names) and levelRecordOver(base, names): a level's record (schema/schema.ts), each relation of
 *   the list under its own name, the one declaration of each name the level's build admitted (`names`, in list order),
 *   after the base's relations for an extension, which holds a name the base declares as the base's:
 *   Declared<Rs> and DeclaredOver<B, Rs> (types/schema/schema.ts); and levelListed(statements), its listed statements,
 *   each of a fragment of the list the level's build listed first, its own statements (Schema `listed`):
 *   FragmentsIn<Rs>["statements"][number].
 * - casesTerm(term): a variant's case analysis (schema/variant.ts variantField cases), the conditional over its tag
 *   whose every branch is the term its handler returned for that arm, so its values are the branches': each branch's
 *   own term type, Extract<ReturnType<R[keyof R]>, TermBase> (types/fields/field.ts VariantField cases), whose
 *   parameters and origins the branches' phantoms state.
 * - armSource(source): a variant's arm source (query/build/call.ts armRows), the call source whose heading is the arm
 *   `handle`'s fields, its own descriptors as its carriers, so its facts are those fields' and its parameters its value's:
 *   CallSource<FactOfFields<Arms[H]>, …> (types/fields/field.ts VariantField arm), which the handle and value state.
 *
 * Nothing else asserts a type in the repository; this file's override in oxlint.config.ts allows this one, `claimed`.
 *
 * The decoder of records assembled from `parts` (see the header).
 */
export const record = <const Ps extends ReadonlyArray<Part>>(
	...parts: Ps
): RowDecoder<Decoded<Ps>> => recordOf(parts)

/**
 * record(...parts) over a list of parts as one value, for a list whose length its builder knows only at run time (a
 * ChangeSet's read-backs, write/changeset/value.ts readsDecoder), which a spread would put on the call stack.
 */
export const recordOf = <const Ps extends ReadonlyArray<Part>>(
	parts: Ps
): RowDecoder<Decoded<Ps>> =>
	decoderOf(
		Object.freeze({
			kind: "record",
			fields: Object.freeze(fieldsOf(parts).map(([key, field]) => [key, fieldForm(field)] as const))
		})
	)

/**
 * A record of fresh terms over the carriers `fields` (see the header). F and the origins are the caller's phantom
 * statement of the carriers' types and of where each term came from: v states a generic source's closed ids as the
 * source's own (types/query/terms.ts ShownHeadingOf), whose carriers `fields` are.
 */
export const mint = <Origins, F extends Carriers>(
	fields: Carriers,
	make: <A, S extends SqlTag>(carrier: Carrier<A, S>, key: string) => Term<A, unknown, unknown, S>
): Minted<F, Origins> =>
	assembled<Minted<F, Origins>>(
		Object.entries(fields).map(([key, carrier]) => [key, make(carrier, key)] as const)
	)

/**
 * The record of the sources a call of a function of one row reads its fields by (query/build/call.ts callFields), each
 * of `sources` under its field's name (see the header). The arguments A and the row's fields are the caller's phantom
 * statement, as mint's carriers are: each source's heading the field's, which the call's builder made it of.
 */
export const calledFields = <A, Fields>(
	sources: ReadonlyArray<readonly [string, unknown]>
): CallFields<A, Fields> => assembled<CallFields<A, Fields>>(sources)

/**
 * The heading of a transition of kind K of the relation R, its fields each of `heading`, R's, under its own name or, a
 * step's field outside R's primary key, as old_<f> and new_<f> (ir/desc.ts transitionFields), at the type its builder
 * states (types/schema/statements.ts TransitionHeading; see the header).
 */
export const transitionHeading = <R, K extends TransitionKind>(
	kind: K,
	primaryKey: ReadonlyArray<string>,
	heading: Readonly<Record<string, unknown>>
): TransitionHeading<R, K> =>
	assembled<TransitionHeading<R, K>>(Object.entries(transitionFields(kind, primaryKey, heading)))

/** Whether a head entry is a JavaScript value: a string, a number, a bigint, a boolean, a Numeric or a Money. */
const isHeadValue = (entry: unknown) =>
	typeof entry === "string" ||
	typeof entry === "number" ||
	typeof entry === "bigint" ||
	typeof entry === "boolean" ||
	entry instanceof Numeric ||
	entry instanceof Money

/** A head as find holds it (see the header): a JavaScript value made the head literal `literal` gives it. */
export const headRecord = <const H extends HeadShape>(
	head: H,
	literal: <X extends HeadValue>(value: X, key: string) => HeadLiteral<X>
): HeadTerms<H> =>
	assembled<HeadTerms<H>>(
		Object.entries(head).map(
			([key, entry]) => [key, isHeadValue(entry) ? literal(entry, key) : entry] as const
		)
	)

/** A column as a refusal names it: a closed id's or a set's by its roster, any other by its SQL type. */
const columnText = (carrier: Carrier): string => {
	switch (carrier.column.kind) {
		case "code":
			return `closedId(${carrier.column.roster})`
		case "bits":
			return `bit(${carrier.column.roster})`
		case "variant":
			return `variant over ${carrier.column.roster}`
		case "convert":
		case "text":
		case "constant":
		case "bytes":
			return carrier.sql
	}
}

/**
 * Whether two arms' columns of one key meet: a set's only a set's of its roster, since no head literal is a set; a
 * bytes column's only a bytes column's, since no head literal is bytes and its cell is no text; a closed id's only a
 * closed id's of its roster, or a head literal, a handle; any other two by their SQL types, which the checker judges.
 */
const columnsMeet = (x: Column<unknown>, y: Column<unknown>): boolean => {
	if (x.kind === "bits" || y.kind === "bits") {
		return x.kind === "bits" && y.kind === "bits" && x.roster === y.roster
	}
	if (x.kind === "bytes" || y.kind === "bytes") {
		return x.kind === "bytes" && y.kind === "bytes"
	}
	if (x.kind === "constant" || y.kind === "constant") {
		return true
	}
	if (x.kind === "code" || y.kind === "code") {
		return x.kind === "code" && y.kind === "code" && x.roster === y.roster
	}
	if (x.kind === "variant" || y.kind === "variant") {
		return x.kind === "variant" && y.kind === "variant" && x.roster === y.roster
	}
	return true
}

/**
 * The carrier of a key both arms of a union deliver, x in one and y in the other (see the header). Two arms that
 * deliver a closed id or a set against anything but one of the same roster are a caller's union no column reads,
 * refused here, before their columns meet.
 */
export const unionCarrier = (key: string, x: Carrier, y: Carrier): Carrier => {
	if (!columnsMeet(x.column, y.column)) {
		throw malformedBy(SourceLoc(`union field ${key}`, []), {
			kind: "schema",
			fault: { kind: "armTypes", field: key, first: columnText(x), second: columnText(y) }
		})
	}
	return Object.freeze({
		...unstatedMark,
		column: unionColumn(x.column, y.column),
		sql: x.column.kind === "constant" && y.column.kind !== "constant" ? y.sql : x.sql
	})
}

/**
 * The heading of a union of two sides' headings (see the header): a's keys in order, each united with b's carrier where
 * b delivers it too, then the keys b alone delivers. Its type is the union heading of the arms each side unites
 * (UnionArmsOf), so a union of a union and an arm is typed by the arms, never by the union heading before it.
 */
export const carrierUnion = <A extends Carriers, B extends Carriers>(
	a: A,
	b: B
): UnionHeading<UnionArmsOf<A> | UnionArmsOf<B>> =>
	assembled<UnionHeading<UnionArmsOf<A> | UnionArmsOf<B>>>([
		...Object.entries(a).map(([key, x]) => {
			const y = b[key]
			return [key, y === undefined ? x : unionCarrier(key, x, y)] as const
		}),
		...Object.entries(b).flatMap(([key, y]) => (a[key] === undefined ? [[key, y] as const] : []))
	])

/**
 * The records of a union of two arms of records A and B, each decoded over its carriers, whose carriers are one key set
 * (see the header): one record over `carriers`, their union. The arms' row types are the caller's statement, as mint's
 * origins are.
 */
export const sameHeadingRecord = <A, B>(carriers: Carriers): RowDecoder<A | B> =>
	decoderOf(
		Object.freeze({
			kind: "record",
			fields: Object.freeze(
				Object.entries(carriers).map(
					([key, c]) =>
						[key, Object.freeze({ kind: "column", column: columnForm(c.column) })] as const
				)
			)
		})
	)

/** A role's relations (see the header). */
export const roleRelations = <const Rs extends Readonly<Record<string, EntryValue>>>(
	relations: Rs,
	make: (key: string, value: EntryValue) => AnyRelation | AnyClosed | AnyDerived | AnyWorld
): RoleRelations<Rs> =>
	assembled<RoleRelations<Rs>>(
		Object.entries(relations).map(([key, value]) => [key, make(key, value)] as const)
	)

/** A full role's entries over a schema's record of relations (see the header). */
export const wholeEntries = <const Rs extends AnySchema["relations"]>(
	relations: Rs
): WholeEntries<Rs> =>
	assembled<WholeEntries<Rs>>(
		Object.entries(relations).flatMap(([key, relation]) =>
			relation.kind === "closedRelation" || relation.kind === "derived"
				? []
				: [[key, relation] as const]
		)
	)

/** rowsOf's record of whole-relation queries, each under its relation's key (see the header). */
export const rowsRecord = <R>(entries: ReadonlyArray<readonly [string, unknown]>): R =>
	assembled<R>(entries)

/** A root level's record over its list (see the header): `names` each declaration's name and value, in list order. */
export const levelRecord = <Rs extends ReadonlyArray<unknown>>(
	names: ReadonlyArray<readonly [string, unknown]>
): Declared<Rs> => assembled<Declared<Rs>>(names)

/**
 * A level's listed statements (see the header): `statements` those of each fragment its list lists first, in list
 * order.
 */
export const levelListed = <Rs extends ReadonlyArray<unknown>>(
	statements: ReadonlyArray<Statement>
): ReadonlyArray<FragmentsIn<Rs>["statements"][number]> =>
	claimed<ReadonlyArray<FragmentsIn<Rs>["statements"][number]>>(statements)

/**
 * The record of a level's bases (see the header): each base's relations under their names, a name two bases hold the
 * one relation a level below both declares (schema/schema.ts basesDeclared), at the type BasesRelations states.
 */
export const basesRecord = <Base extends AnySchema, More extends ReadonlyArray<AnySchema>>(
	bases: readonly [Base, ...More]
): BasesRelations<Base, More> =>
	assembled<BasesRelations<Base, More>>([
		...new Map(bases.flatMap((base) => Object.entries(base.relations))).entries()
	])

/**
 * The statements of a level's bases (see the header): each base's, each once, in the order the bases hold them, a
 * statement two bases hold being one of a level below both, at the type BasesStatements states.
 */
export const basesStatements = <Base extends AnySchema, More extends ReadonlyArray<AnySchema>>(
	bases: readonly [Base, ...More]
): BasesStatements<Base, More> =>
	claimed<BasesStatements<Base, More>>(
		Object.freeze([...new Set(bases.flatMap((base) => base.statements))])
	)

/**
 * An extension's record (see the header): the base's relations, then each declaration `names` holds of a name the base
 * does not, in list order.
 */
export const levelRecordOver = <
	B extends AnySchema["relations"],
	Rs extends ReadonlyArray<unknown>
>(
	base: B,
	names: ReadonlyArray<readonly [string, unknown]>
): DeclaredOver<B, Rs> =>
	assembled<DeclaredOver<B, Rs>>([
		...Object.entries(base),
		...names.flatMap(([name, value]) => (Object.hasOwn(base, name) ? [] : [[name, value] as const]))
	])

/** The members of any query's records by name, as records(...) builds them (types/schema/records.ts Records). */
type RecordsMembers = {
	readonly [K in keyof AnyRecords as K extends string ? K : never]: AnyRecords[K]
}

/** A query's records (see the header): `members`, each of the records' members by name, at the type its caller states. */
export const recordsValue = <A extends AnyRecords>(members: RecordsMembers): A =>
	claimed<A>({ ...members })

/**
 * The heading of carriers a builder's value exposes as its `heading`, each of `entries`' carriers under its field's
 * name, at the type its caller states: read from the builder's own heading (query/build/heading.ts headingCarriers), whose
 * fields of a column every one of them is, so a value's typed record is no second record of its fields.
 */
export const carriersRecord = <C extends Carriers>(
	entries: ReadonlyArray<readonly [string, Carrier]>
): C => assembled<C>(entries)
