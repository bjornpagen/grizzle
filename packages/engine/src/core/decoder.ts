import { Defect, defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import { builtMark, type Phantom } from "#compiler/core/phantom.ts"
import type { Cell, OutputText } from "#compiler/core/wire.ts"

/**
 * The carriers whose cell text converts by its carrier alone (scalar/values/convert.ts convertByCarrier): every carrier
 * of a text cell but a closed id's and a set's, which read their roster's names, and a vector's, which reads its
 * dimensions. scalar/values/convert.ts maps each to its conversion, so a carrier named here that converts no text is a
 * type error there.
 */
export type ConvertedCarrier =
	| "int2"
	| "int4"
	| "int8"
	| "numeric"
	| "float4"
	| "float8"
	| "money"
	| "bool"
	| "uuid"
	| "date"
	| "inet"
	| "cidr"
	| "text"
	| "sha256"
	| "tsvector"
	| "range4"
	| "range8"
	| "rangeDate"
	| "exactInteger"
	| "exactMoney"

/** How a column converts its cell's text, as data: its carrier's conversion, a vector's by its dimensions. */
export type CellConversion =
	| { readonly carrier: ConvertedCarrier }
	| { readonly carrier: "vector"; readonly dimensions: number }

/**
 * The carriers of a head literal's SQL type, as the checker types a JavaScript value in a head that meets nothing
 * (query/build/terms.ts literalType): a string's text, a number's int4, a bigint's int8, a boolean's bool, a Numeric's
 * numeric and a Money's money.
 */
export type HeadCarrier = "text" | "int4" | "int8" | "bool" | "numeric" | "money"

/** A head literal's conversion (ConstantColumn): its SQL type's, one of the head carriers. */
export interface HeadConversion {
	readonly carrier: HeadCarrier
}

/** A column's conversion of its cell's text, PostgreSQL's output, by its carrier (CellConversion). */
interface ConvertColumn<out A> extends Phantom<{ readonly host: A }> {
	readonly kind: "convert"
	readonly conversion: CellConversion
}

/**
 * A closed id's column: the cell is its code's int2out text, one of its roster's live codes, which the roster's domain
 * admits alone, read as the handle the installation's names give the code (BindContext names), without a membership
 * check, under the record assembly's one claim (schema/record.ts). A hole names no handle, and no stored code is one.
 * `handles` are the values the column may deliver, its roster's handles or the literals of a head, never empty.
 */
interface CodeColumn<out A> {
	readonly kind: "code"
	readonly roster: HeldName
	readonly handles: ReadonlyArray<A>
}

/**
 * A set's column: the cell is its bit(n) text, position i code i, read into a fresh Set of the handles the
 * installation's names give its 1 bits, under the record assembly's one claim. A is the set's host type, a phantom of
 * the descriptor's roster.
 */
interface BitsColumn<out A> extends Phantom<{ readonly host: A }> {
	readonly kind: "bits"
	readonly roster: HeldName
}

/**
 * A column whose cell's text is its value, a member of a language A, read without a check under the record assembly's
 * one claim: a pattern-refined text's (str.regex), where PostgreSQL holds every stored text to the pattern (the
 * field's domain or CHECK) and A is the pattern's inferred language (ArkRegex over the same source and flags), and a
 * uuid's, whose every cell is uuid_out's canonical spelling and A its language (scalar/values/uuid.ts Uuid). A
 * overapproximates the texts PostgreSQL writes. It is a phantom of the descriptor's own pattern, and the brand keeps a
 * plain object from claiming it: textColumn, whose callers are str.regex (text/field.ts) and the uuid descriptor
 * (scalar/uuid.ts), and hostColumn are its only builders.
 */
interface TextColumn<out A> extends Phantom<{ readonly host: A }> {
	readonly kind: "text"
}

/**
 * Head literals' column: a head literal's own, or a union's whose arms deliver head literals alone at the key. Every
 * cell is the output text of one of the literals under their one SQL type (the checker types a union's column alike in
 * every arm), and is the literal equal to its conversion: `conversion` is that type's, and the literals are compared
 * by that type's equality of host values (`===` for a string, number, bigint or boolean, `equals` for a Numeric or a
 * Money), so a cell is read by its column's type and compared by its host value, never by its spelling.
 */
interface ConstantColumn<out A> {
	readonly kind: "constant"
	readonly values: NonEmptyReadonlyArray<A>
	readonly conversion: HeadConversion
}

/**
 * A bytes column's: its cell is the value itself, which its statement's delivery assembled from the chunks it travels in
 * (codec/delivery.ts), read without a copy under the record assembly's one claim. A is the bytes descriptor's host type,
 * a phantom of it, and bytesColumn its one builder.
 */
interface BytesColumn<out A> extends Phantom<{ readonly host: A }> {
	readonly kind: "bytes"
}

/** One arm of a variant's column: its handle and its fields' columns, each by name, in declared order. */
export interface VariantArmColumn {
	readonly handle: string
	readonly fields: ReadonlyArray<readonly [string, Column<unknown>]>
}

/**
 * A variant's column (ir/scalar.ts VariantType): the cell is record_out's text of its composite, its first attribute
 * its tag's code, read as the handle the installation's names give it as a closed id's is, and each field of that arm
 * read from its attribute by the field's own column, a digest's as byteaout's hex record_out writes; read without a
 * check, under the record assembly's one claim, into a frozen record of its tag and its arm's fields. A is the
 * variant's host type, a phantom of its builder's.
 */
interface VariantColumn<out A> extends Phantom<{ readonly host: A }> {
	readonly kind: "variant"
	readonly roster: HeldName
	readonly arms: ReadonlyArray<VariantArmColumn>
}

/**
 * A delivered column: data, its host type A a phantom of its builder's. What reads a cell under it is the decoder's
 * interpreter's (schema/record.ts), from its data alone.
 */
export type Column<A> =
	| ConvertColumn<A>
	| CodeColumn<A>
	| BitsColumn<A>
	| TextColumn<A>
	| ConstantColumn<A>
	| BytesColumn<A>
	| VariantColumn<A>

/** What carries a column: a field descriptor, a term, an aggregate, a producer, a parameter, a head literal. */
export interface Columned<out A> {
	readonly column: Column<A>
}

/** The column converting its cell's text by `conversion`, whose host type A its caller states (scalar/values/convert.ts). */
export const convertColumn = <A>(conversion: CellConversion): Column<A> =>
	Object.freeze({ ...builtMark, kind: "convert", conversion })

/** A closed id's column over roster `roster`, which may deliver `handles`. */
export const codeColumn = <A>(roster: HeldName, handles: ReadonlyArray<A>): Column<A> =>
	Object.freeze({ kind: "code", roster, handles })

/**
 * The column of a closed id over roster `roster` that delivers the handles its admission held, `handles`, shared, as
 * the handles H its builder's type names (scalar/closed-id.ts closedIdField, schema/variant.ts variantField): the one
 * claim of a closed id's handles, unchecked, which the admission that read them backs.
 */
export const heldCodeColumn = <H>(roster: HeldName, handles: ReadonlyArray<string>): Column<H> =>
	codeColumn(roster, nominal<ReadonlyArray<unknown>, ReadonlyArray<H>>()(handles))

/** A set's column over roster `roster`, whose values are A. */
export const bitsColumn = <A>(roster: HeldName): Column<A> =>
	Object.freeze({ ...builtMark, kind: "bits", roster })

/** The bytes descriptor's column (scalar/bytes.ts), whose cell is its assembled value. */
export const bytesColumn: Column<Uint8Array<ArrayBuffer>> = Object.freeze({
	...builtMark,
	kind: "bytes"
})

/** A variant's column over its tag's roster `roster` and its arms' columns, whose values are A. */
export const variantColumn = <A>(
	roster: HeldName,
	arms: ReadonlyArray<VariantArmColumn>
): Column<A> => Object.freeze({ ...builtMark, kind: "variant", roster, arms: Object.freeze(arms) })

/** A text column over the language A its cells are in: a refined text's pattern's (str.regex), or uuid_out's. */
export const textColumn = <A extends string>(): Column<A> =>
	Object.freeze({ ...builtMark, kind: "text" })

const constants = <A>(values: NonEmptyReadonlyArray<A>, conversion: HeadConversion): Column<A> =>
	Object.freeze({ kind: "constant", values, conversion })

/**
 * A column over its base's that delivers a host type H of the base's values A: a domain's, whose host type its
 * consumer declares (public/fields.ts domain), and an instant's (scalar/instant.ts). It is the one place grizzle
 * claims a host type over a base's column without a check: grizzle trusts its own database, whose every stored value of
 * the domain its domain admitted, and a host value of H passed its consumer's own mint before any write took it. H
 * has no runtime form, so every value the base's column holds, the handles of a closed base and the literals of head
 * literals included, is the claim's own value; a conversion and a refined text stay their base's. No domain is over a
 * set, bytes or a variant, so any of them is a defect here.
 */
export const hostColumn = <A, H extends A>(base: Column<A>): Column<H> => {
	const claim = nominal<A, H>()
	switch (base.kind) {
		case "convert":
			return convertColumn(base.conversion)
		case "code":
			return codeColumn(
				base.roster,
				base.handles.map((handle) => claim(handle))
			)
		case "bits":
			defect("no domain is over a set over a roster")
		case "bytes":
			defect("no domain is over bytea")
		case "variant":
			defect("no domain is over a variant")
		case "text":
			return Object.freeze({ ...builtMark, kind: "text" })
		case "constant":
			return constants(
				mapNonEmpty(base.values, (value) => claim(value)),
				base.conversion
			)
	}
}

/**
 * A head literal's column, a JavaScript value's in a head: read by `conversion`, the conversion of the literal's SQL
 * type, and matched by that type's equality.
 */
export const constantColumn = <A>(value: A, conversion: HeadConversion): Column<A> =>
	constants([value], conversion)

/** A refined text's column over A, built only where a column of the record assembly's claim kinds is widened. */
const claimedText = <A>(): Column<A> => Object.freeze({ ...builtMark, kind: "text" })

/**
 * The column of one key of a union of arms, over both arms' columns: a cell of the union's rows comes from either arm,
 * and is the output text of the one type the checker gave the key in every arm, so it is read by that type, whichever
 * arm wrote it. Head literals with head literals are head literals' column, read by their type's conversion; a head
 * literal with a conversion is that conversion, which reads a literal's text as the literal; head literals with a
 * closed id are that closed id with them; two closed ids of one roster read as their union, and two sets of one
 * roster as one; a refined text with a text reads as a text of either language; two conversions are one conversion.
 * A closed id's or a set's cell is its type's alone, so one beside a column of another roster, or of any other kind
 * but head literals, is a defect, as is a bytes column beside any but a bytes column: the checker gives the key one type
 * in every arm.
 */
export const unionColumn = <A, B>(a: Column<A>, b: Column<B>): Column<A | B> => {
	if (a.kind === "constant") {
		switch (b.kind) {
			case "constant":
				return constants<A | B>([...a.values, ...b.values], a.conversion)
			case "convert":
				return convertColumn(b.conversion)
			case "code":
				return codeColumn<A | B>(b.roster, [...a.values, ...b.handles])
			case "bits":
				defect("a set's column meets only a set's column of its roster")
			case "bytes":
				defect("a bytea column meets only a bytea column")
			case "variant":
				defect("a variant's column meets only a variant's column of its roster")
			case "text":
				return claimedText()
		}
	}
	if (b.kind === "constant") {
		return unionColumn(b, a)
	}
	if (a.kind === "bytes" || b.kind === "bytes") {
		if (a.kind !== "bytes" || b.kind !== "bytes") {
			defect("a bytea column meets only a bytea column")
		}
		return Object.freeze({ ...builtMark, kind: "bytes" })
	}
	if (a.kind === "code" || b.kind === "code") {
		if (a.kind !== "code" || b.kind !== "code" || a.roster !== b.roster) {
			defect("a closed id's column meets only a closed id's column of its roster")
		}
		return codeColumn<A | B>(a.roster, [...a.handles, ...b.handles])
	}
	if (a.kind === "bits" || b.kind === "bits") {
		if (a.kind !== "bits" || b.kind !== "bits" || a.roster !== b.roster) {
			defect("a set's column meets only a set's column of its roster")
		}
		return bitsColumn<A | B>(a.roster)
	}
	if (a.kind === "variant" || b.kind === "variant") {
		if (a.kind !== "variant" || b.kind !== "variant" || a.roster !== b.roster) {
			defect("a variant's column meets only a variant's column of its roster")
		}
		return variantColumn<A | B>(a.roster, a.arms)
	}
	if (a.kind === "convert") {
		return convertColumn(a.conversion)
	}
	if (b.kind === "convert") {
		return convertColumn(b.conversion)
	}
	return claimedText()
}

/**
 * One row as a decoder reads it: the heading group it belongs to (the index of its statement's layout among the
 * layouts its decoder is bound to; 0 for every statement that is not one of a heterogeneous union's heading groups),
 * the cells of its statement's row as its delivery assembled them (codec/delivery.ts), and for each attachment slot of
 * its layout the child rows delivered under it, in the child's order.
 */
export interface Row {
	readonly group: number
	readonly cells: ReadonlyArray<Cell>
	readonly children: ReadonlyArray<ReadonlyArray<Row>>
}

/**
 * How an attachment delivers its children: all of them, or exactly one. Absence is relational, a row or no row: a
 * child a parent may lack is a relation's rows, read where they hold, or a variant's arm, never an optional value.
 */
export type Delivery = "array" | "one"

/** What each delivery is, over a child of type A. */
export interface Delivered<A> {
	readonly array: ReadonlyArray<A>
	readonly one: A
}

/**
 * Each roster's names in code order, a hole the empty name, by the roster's declared name: the installation's, which
 * its codebook gives (ir/codes.ts codeNames). A closed id's cell is read as names(roster)[code].
 */
export type CodeNames = (roster: string) => ReadonlyArray<string>

/** What a decoder binds under besides its layout: the installation's names. */
export interface BindContext {
	readonly names: CodeNames
}

/**
 * A row's children under an attachment that the law its delivery rests on excludes: the database holds a state the
 * proof says it cannot, so it is a defect, never a refusal, and the read dies with it. It names the attachment
 * and how many children the row held, never a first of several taken silently.
 */
export class UnlawfulDelivery extends Defect {
	readonly _tag = "UnlawfulDelivery" as const
	readonly attachment: string
	readonly children: number

	constructor(fields: { readonly attachment: string; readonly children: number }) {
		super(
			[
				{
					at: [],
					what: `a row holds ${fields.children} children under the attachment ${fields.attachment}, which its law allows exactly one child`
				}
			],
			[]
		)
		this.attachment = fields.attachment
		this.children = fields.children
	}

	static {
		Object.defineProperty(this.prototype, "name", {
			value: "UnlawfulDelivery",
			writable: true,
			configurable: true
		})
	}
}

/**
 * Whether a delivery the analysis proved licenses the stated one: an array always; the one child only where exactly one
 * is proved.
 */
export const licenses = (proved: Delivery, stated: Delivery): boolean =>
	stated === "array" || proved === "one"

/**
 * Where a record's fields are in its statement's rows: each public column's position among a row's cells, and each
 * attachment's slot among a row's children, its child's layouts (one per heading group the child delivers, one for a
 * child of one heading), and the delivery the analysis proved for it.
 */
export interface Layout {
	readonly columns: ReadonlyMap<string, number>
	readonly attachments: ReadonlyMap<string, AttachmentLayout>
}

export interface AttachmentLayout {
	readonly slot: number
	readonly layouts: NonEmptyReadonlyArray<Layout>
	readonly proved: Delivery
}

/**
 * A column as a decoder holds it: its kind and what its interpreter reads, the conversion of a converted or head
 * literals' column, the roster of a closed id's or a set's, and head literals' values; no brand, since a decoder is
 * data a served file carries (served/forms.ts), and no handles, which only type a closed id's values.
 */
export type ColumnForm =
	| { readonly kind: "convert"; readonly conversion: CellConversion }
	| { readonly kind: "code"; readonly roster: HeldName }
	| { readonly kind: "bits"; readonly roster: HeldName }
	| { readonly kind: "text" }
	| {
			readonly kind: "constant"
			readonly values: NonEmptyReadonlyArray<unknown>
			readonly conversion: HeadConversion
	  }
	| { readonly kind: "bytes" }
	| {
			readonly kind: "variant"
			readonly roster: HeldName
			readonly arms: ReadonlyArray<{
				readonly handle: string
				readonly fields: ReadonlyArray<readonly [string, ColumnForm]>
			}>
	  }

/** The form of a column, as a decoder holds it (ColumnForm). */
export const columnForm = (column: Column<unknown>): ColumnForm => {
	switch (column.kind) {
		case "convert":
			return Object.freeze({ kind: "convert", conversion: column.conversion })
		case "code":
			return Object.freeze({ kind: "code", roster: column.roster })
		case "bits":
			return Object.freeze({ kind: "bits", roster: column.roster })
		case "text":
			return Object.freeze({ kind: "text" })
		case "constant":
			return Object.freeze({
				kind: "constant",
				values: column.values,
				conversion: column.conversion
			})
		case "bytes":
			return Object.freeze({ kind: "bytes" })
		case "variant":
			return Object.freeze({
				kind: "variant",
				roster: column.roster,
				arms: Object.freeze(
					column.arms.map((arm) =>
						Object.freeze({
							handle: arm.handle,
							fields: Object.freeze(
								arm.fields.map(([name, field]) => Object.freeze([name, columnForm(field)] as const))
							)
						})
					)
				)
			})
	}
}

/**
 * A record field as a decoder holds it: a column, read from the cell under its key; or an attachment, delivering its
 * child's records from the rows under its slot as stated.
 */
export type FieldForm =
	| { readonly kind: "column"; readonly column: ColumnForm }
	| { readonly kind: "attachment"; readonly child: DecoderForm; readonly delivery: Delivery }

/** A field that reads itself, no column: an attachment's. */
export type AttachedForm = Extract<FieldForm, { readonly kind: "attachment" }>

/**
 * A decoder of delivered records, as data: a record of fields, in key order; two decoders' records as one, each row
 * both records' fields; a union of two decoders' records, a layout binding the arm that owns the largest heading it
 * delivers; or the decoder of a query whose rows no builder can decode, which refuses every layout. Its interpreter is
 * runtime/read/record.ts recordsReader, which schema/record.ts bindGroups types, and which a served file's decoder runs
 * through as one a builder made.
 */
export type DecoderForm =
	| { readonly kind: "record"; readonly fields: ReadonlyArray<readonly [string, FieldForm]> }
	| { readonly kind: "merge"; readonly first: DecoderForm; readonly second: DecoderForm }
	| { readonly kind: "oneOf"; readonly first: DecoderForm; readonly second: DecoderForm }
	| { readonly kind: "refused" }

/** A record field that is no column, its delivered value A a phantom of its builder's: an attachment's (AttachedForm). */
export interface RecordField<out A> extends Phantom<{ readonly host: A }> {
	readonly form: AttachedForm
}

/**
 * Typed decoders of delivered rows: what a builder value carries so that the rows it delivers have its type by
 * construction.
 *
 * - A field descriptor and a term carry a Column of their host type: the conversion of a cell's text, or, for a closed
 *   id or a set over a roster, the roster whose names its cell's codes are read by.
 * - A record (a relation's facts, a query's head, a ChangeSet's read-backs) is assembled from its fields by
 *   schema/record.ts, the one place TypeScript is told a record's type: a homomorphic mapped type over a runtime record
 *   is beyond what it can check, however the record is built.
 * - An attachment delivers its child's records in the delivery its author stated, an array or the one
 *   child, read from the child statement's rows the runtime grouped under each parent row.
 *
 * Conversion trusts its input: grizzle's own SQL wrote every text, under the type the compiler declared for its column,
 * and the outermost SELECT cast it to text. So a decoder converts and checks nothing a row could break, and has no
 * failure channel. A layout that does not hold a field the decoder reads, or an attachment the analysis did not prove
 * in the stated delivery, is the binding's CompileError, once per compiled program.
 *
 * A decoder is data (DecoderForm), built once per program value, its record type A a phantom of its builder's: the same
 * data a served file carries for it. Binding it (runtime/read/record.ts recordsReader, typed by schema/record.ts
 * bindGroups) resolves it against the layout of the statement that delivers its rows, once per compiled program; the
 * bound decoder is a straight closure over one row.
 */
export interface RowDecoder<out A> extends Phantom<{ readonly host: A }> {
	readonly form: DecoderForm
}

/**
 * The headings a decoder form may deliver, each its fields under their keys in the order its record fills them
 * (runtime/read/record.ts fillsOf): a record's own; every pairing of a merge's, the first's fields then the second's;
 * both arms' of a union; and none of a refused decoder's.
 */
export const formFields = (
	form: DecoderForm
): ReadonlyArray<ReadonlyArray<readonly [string, FieldForm]>> => {
	switch (form.kind) {
		case "record":
			return [form.fields]
		case "merge": {
			const second = formFields(form.second)
			return formFields(form.first).flatMap((x) => second.map((y) => [...x, ...y]))
		}
		case "oneOf":
			return [...formFields(form.first), ...formFields(form.second)]
		case "refused":
			return []
	}
}

/** Each roster `column` reads into `out`: a closed id's and a set's, and a variant's tag's and its arms' columns'. */
const columnRosters = (column: ColumnForm, out: Set<HeldName>): void => {
	switch (column.kind) {
		case "code":
		case "bits":
			out.add(column.roster)
			return
		case "variant":
			out.add(column.roster)
			for (const arm of column.arms) {
				for (const [, field] of arm.fields) {
					columnRosters(field, out)
				}
			}
			return
		case "convert":
		case "text":
		case "constant":
		case "bytes":
			return
	}
}

/** Each roster `form` reads into `out`, at any depth of its attachments (formRosters). */
const formRostersInto = (form: DecoderForm, out: Set<HeldName>): void => {
	switch (form.kind) {
		case "record":
			for (const [, field] of form.fields) {
				switch (field.kind) {
					case "column":
						columnRosters(field.column, out)
						break
					case "attachment":
						formRostersInto(field.child, out)
						break
				}
			}
			return
		case "merge":
		case "oneOf":
			formRostersInto(form.first, out)
			formRostersInto(form.second, out)
			return
		case "refused":
			return
	}
}

/**
 * Every roster a decoder form's columns read, by its declared name, at any depth of its attachments and of its
 * variants' arms: a closed id's and a set's, whose cells are codes read by the roster's names, and a variant's tag's.
 */
export const formRosters = (form: DecoderForm): ReadonlySet<HeldName> => {
	const out = new Set<HeldName>()
	formRostersInto(form, out)
	return out
}

/** The key sets of the records a decoder form may decode, one per heading it delivers (formFields). */
export const formHeadings = (form: DecoderForm): ReadonlyArray<ReadonlyArray<string>> =>
	formFields(form).map((fields) => fields.map(([key]) => key))

/** The key sets of the records a decoder may decode (formHeadings). */
export const headingsOf = (decoder: RowDecoder<unknown>): ReadonlyArray<ReadonlyArray<string>> =>
	formHeadings(decoder.form)

/** The decoder whose records the form `form` reads, A its builder's statement of their type. */
export const decoderOf = <A>(form: DecoderForm): RowDecoder<A> =>
	Object.freeze({ ...builtMark, form })

/** An attachment delivering `child`'s records as `delivery`, licensed by the delivery the analysis proved. */
export const attachment = <A, D extends Delivery>(
	child: RowDecoder<A>,
	delivery: D
): RecordField<Delivered<A>[D]> =>
	Object.freeze({
		...builtMark,
		form: Object.freeze({ kind: "attachment", child: child.form, delivery })
	})

/**
 * Two decoders' records as one: each row is both records' fields. The keys are disjoint, which the attachment and
 * read-back builders check where they name a new key.
 */
export const merge = <A, B>(a: RowDecoder<A>, b: RowDecoder<B>): RowDecoder<A & B> =>
	decoderOf(Object.freeze({ kind: "merge", first: a.form, second: b.form }))

/**
 * A union of two decoders' records: a layout binds the arm owning the largest heading the layout delivers. A heading
 * group's layout holds exactly one arm's heading, and no two arms share a heading (the union builder keys its groups by
 * heading, query/build unionRecords), so only that arm's heading and its strict subsets are delivered by it.
 */
export const oneOf = <A, B>(a: RowDecoder<A>, b: RowDecoder<B>): RowDecoder<A | B> =>
	decoderOf(Object.freeze({ kind: "oneOf", first: a.form, second: b.form }))

/**
 * The member at a position of a positional row from PostgreSQL: a text of a delivered row or of a written statement's
 * answer row, a delivered row's children under an attachment slot, or its heading group's reader. The one site of the
 * fact that such a row holds a member at every position of the layout that names the position: the width is the
 * statement's select list and attachment slots, which PostgreSQL's row description fixes for every row of the answer
 * and the shell's assembly keeps, and a group is one of the statement's heading groups. It is a runtime length, which
 * no TypeScript type of an array carries, so a miss is a defect.
 */
export const rowSlot = <A>(members: ReadonlyArray<A>, position: number): A => {
	const member = members[position]
	if (member === undefined) {
		defect(`a positional row holds its layout's member ${position}`)
	}
	return member
}

/** The cell at a position of a delivered row (rowSlot). */
export const rowCell = (cells: ReadonlyArray<Cell>, position: number): Cell =>
	rowSlot(cells, position)

/**
 * A text column's cell as its output text. The one site of the fact that a text column's cell is its output text: a
 * column's delivery is its type's, which travels a bytes column alone in chunks (codec/delivery.ts), and a row's cells
 * are a runtime array no TypeScript type ties to its columns' types, so a value there is a defect.
 */
export const outputTextOf = (cell: Cell): OutputText => {
	if (typeof cell !== "string") {
		defect("a text column's cell is its output text")
	}
	return cell
}

/**
 * A bytes column's cell as its value, which its delivery assembled. The one site of the fact that a bytes column's cell
 * is its value, never a text (`outputTextOf`): a text there is a defect, so no bytes value is ever read from a text.
 */
export const bytesValueOf = (cell: Cell): Uint8Array<ArrayBuffer> => {
	if (typeof cell === "string") {
		defect("a bytea column's cell is its assembled value")
	}
	return cell
}

/** The text at a position of a delivered row (rowSlot): a text column's cell (`outputTextOf`). */
export const rowText = (cells: ReadonlyArray<Cell>, position: number): OutputText =>
	outputTextOf(rowSlot(cells, position))

/** One field under a name: an attachment's or a read-back's. */
export class Named<out N extends string, out X> {
	readonly name: N
	readonly field: X
	constructor(name: N, field: X) {
		this.name = name
		this.field = field
		Object.freeze(this)
	}
}

/** What a record field is: a column carrier, or a field that reads itself. */
export type RecordFieldOf<A> = Columned<A> | RecordField<A>

/** A part of a record: fields under their own keys, or one named field. */
export type Part =
	| { readonly [key: string]: RecordFieldOf<unknown> }
	| Named<string, RecordFieldOf<unknown>>

/** The host value a field decodes to. */
export type FieldHost<X> =
	X extends Columned<infer A> ? A : X extends RecordField<infer A> ? A : never

type PartHosts<P> =
	P extends Named<infer N, infer X>
		? { readonly [K in N]: FieldHost<X> }
		: { readonly [K in keyof P]: FieldHost<P[K]> }

/**
 * The record the parts Ps decode to: each part's keys with its fields' host values. It is the type of the records
 * schema/record.ts assembles, declared here so that the type layer can name it.
 */
export type Decoded<Ps> = Ps extends readonly [infer H, ...infer T]
	? PartHosts<H> & Decoded<T>
	: unknown
