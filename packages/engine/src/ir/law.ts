import { sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import { refuseWith, unwrap } from "#compiler/core/canonical.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import type { IdentityDigest } from "#compiler/core/fingerprint.ts"
import type { DeclaredName, Identity, IndexMethod, LawStatement } from "#compiler/core/identity.ts"
import type { ColumnIdent, LawId, RelationIdent, StoredRelationName } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { IndexOpclass } from "#compiler/core/opclass.ts"
import type { Direction } from "#compiler/core/order.ts"
import {
	type CanonicalSet,
	nameSet,
	type NonEmptyCanonicalSet,
	nonEmptyNameSet
} from "#compiler/core/set.ts"
import type { WritingKind } from "#compiler/core/writings.ts"
import type { CellSide } from "#compiler/ir/cells.ts"
import {
	descIdentity,
	type ExprDesc,
	type FieldDesc,
	type PlaceOrderDesc,
	type TermDesc
} from "#compiler/ir/desc.ts"
import {
	builtExpr,
	type ExprTable,
	type LiveArgs,
	mapArgs,
	sameArgs,
	type ScalarExpr,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import type { ContainedDependency, GeneratedRead, ViewRead } from "#compiler/ir/keys.ts"
import {
	type DeclaredKey,
	type DeltaRows,
	type HeadingColumn,
	asHeadingColumn
} from "#compiler/ir/rel.ts"
import {
	baseOf,
	isRangeCarrier,
	type RegexRef,
	type ScalarType,
	type RangeCarrier
} from "#compiler/ir/scalar.ts"
import type { StoredHolding } from "#compiler/ir/unit.ts"
import type { Expr } from "#compiler/sql/ast.ts"

/** The recognized shapes. */
const lawShapes = [
	"pk",
	"key",
	"domain",
	"check",
	"contained",
	"rangeKey",
	"coverage",
	"family",
	"tree",
	"fold"
] as const
export type LawShape = (typeof lawShapes)[number]

/**
 * A field of a stored or closed relation, resolved once where the theory types its relation (analysis/theory/theory.ts):
 * the heading column a law reads it as, its name and type, and its installed column. A law that names the field carries
 * this handle, so no later pass looks the name up again.
 */
export interface LawField extends HeadingColumn {
	/** The descriptor ownership owned it with, which its type is typed from. */
	readonly desc: FieldDesc
	readonly column: ColumnIdent
	/** Its index in its relation's `fields`, their declared order, the order a closed relation's facts hold their values
	 * in and its `values` are indexed by: never its place in `heading`, whose order is canonical. */
	readonly position: number
	/** How the field is written. */
	readonly writing: FieldWriting
}

/**
 * How a stored field is written, resolved: by the caller; generated, STORED by PostgreSQL from its row by `expr`, an
 * expression over the row's caller-written fields of the field's type, typed from `desc`, the description it is written
 * by (analysis/schema.ts #generated: a cast into the field's own type its operand's); drawn by grizzle from the nested arrays it is a
 * family's index, count, start or end of; accumulated by grizzle on the host, the copy the one axis that carries it
 * gives it, `start` at the axis's base, and proved by PostgreSQL; instant, by the database's clock, stamped where it is its
 * relation's clock or a stored instant where it is a reference (analysis/theory/instants.ts); or place, by the insert
 * that adds its row, one past its group's greatest place, `order` how a migration that adds it numbers the rows it
 * finds stored (ir/desc.ts PlaceOrderDesc, ir/instant.ts PlaceOrder). Only a caller field is in an insert's head, and an instant
 * one where the insert states a stored instant into it.
 *
 * keyGenerated is a generated field its relation's primary key holds, decided once where the theory types the relation
 * (analysis/schema.ts): its `expr` reads caller fields alone, and it is no GENERATED column but one grizzle writes on
 * every insert, its generation's value (the host's fill, or insert/statement.ts requestedValue in a statement), and
 * PostgreSQL proves by a row CHECK `field = expr`, so a key the relation is known by is a column every native reads
 * as any other. Its key head is its generation's reads (`keyHeads`).
 *
 * A generation's `reads` are the handles of the fields its `expr` reads, in first-read order (ir/expr.ts fieldReads),
 * resolved once where the theory types the relation: every one a field of its relation no generation writes, which the
 * generated-field rule holds it to, so no later pass looks a read's name up again.
 */
export type FieldWriting =
	| { readonly kind: Extract<WritingKind, "caller" | "drawn" | "instant"> }
	| GenerationWriting
	| { readonly kind: Extract<WritingKind, "place">; readonly order: PlaceOrderDesc }
	| { readonly kind: Extract<WritingKind, "accumulated">; readonly start: TypedLiteral }

/** A generated or key-generated field's writing (FieldWriting): its generation and the fields it reads. */
export interface GenerationWriting {
	readonly kind: Extract<WritingKind, "generated" | "keyGenerated">
	readonly desc: ExprDesc
	readonly expr: ScalarExpr
	readonly reads: ReadonlyArray<LawField>
}

/**
 * A field's generation, the expression of its row its value is: a generated field's, which PostgreSQL computes, and a
 * key generation's, which grizzle writes and a CHECK proves; undefined for a field written any other way. What reads a
 * field's value as a function of its row reads it here; what lists the columns a statement writes or PostgreSQL
 * computes reads the writing's kind.
 */
export const generationOf = (field: Pick<LawField, "writing">): ScalarExpr | undefined => {
	switch (field.writing.kind) {
		case "generated":
		case "keyGenerated":
			return field.writing.expr
		case "caller":
		case "drawn":
		case "instant":
		case "place":
		case "accumulated":
			return undefined
	}
}

/**
 * A generation's value over `terms`, a term for each field it reads where every one has one: its expression with each
 * read of a field replaced by that field's term, so it reads what the terms read and no field of its row; undefined
 * where it reads a field `terms` gives none, whose value only its row holds. An insert's computed record closes over
 * its relation's key generations by it (write/frontend/compile.ts strataComputed): a key generation over computed
 * fields alone is one more term over the call (ir/instant.ts Computed).
 */
export const generationOver = (
	writing: GenerationWriting,
	terms: ReadonlyMap<FieldName, ScalarExpr>
): ScalarExpr | undefined =>
	writing.reads.every((r) => terms.has(r.name))
		? new Fold<ScalarExpr, ScalarExpr>(function* (e) {
				if (e.kind === "column") {
					return defined(
						terms.get(e.column.name),
						`the term of the field ${e.column.name} a generation reads`
					)
				}
				const spec = yield* mapArgs<LiveArgs, LiveArgs>(e)
				return sameArgs(e, spec) ? e : builtExpr(spec, e.id)
			}).of(writing.expr)
		: undefined

/**
 * A relation's declared text digests, each text field by its name with the field that is its SHA-256 (docs/limits.md "Keys and
 * indexes"): a field generated, or key-generated, as sha256 of a text field, or of the very term other text fields are
 * generated as (pantry's Attribute.valueDigest, `Crypto.sha256(value)` over the term its field `value` is generated
 * from), every such text field, the term compared by its identity without source locations (ir/desc.ts descIdentity).
 * Read once, where the checked schema types the relation (analysis/schema.ts), into its `digests`: one pass over its
 * text fields' generations by their identities, then one over its digests. A typed generation always has an identity, so
 * one without is a defect (core/canonical.ts unwrap), never a digest left out. A text has at most one declared digest: a
 * relation `relation`, declared at `loc`, that declares a second of one text is refused, naming both, so no declared
 * order decides which digest a read seeks by.
 */
export const textDigestsOf = (
	relation: string,
	loc: SourceLoc,
	fields: ReadonlyArray<LawField>
): ReadonlyMap<FieldName, FieldName> => {
	const texts = fields.filter((f) => baseOf(f.type).carrier === "text")
	const byName = new Map(
		texts.map((t): readonly [FieldName, ReadonlyArray<LawField>] => [t.name, [t]])
	)
	const byTerm = new Map<IdentityDigest, Array<LawField>>()
	for (const t of texts) {
		if (t.writing.kind === "generated" || t.writing.kind === "keyGenerated") {
			const term = unwrap(descIdentity(t.writing.desc))
			byTerm.set(term, [...(byTerm.get(term) ?? []), t])
		}
	}
	const digests = new Map<FieldName, FieldName>()
	for (const digest of fields) {
		const w = digest.writing
		if (
			(w.kind !== "generated" && w.kind !== "keyGenerated") ||
			w.desc.kind !== "compute" ||
			w.desc.fn !== "sha256"
		) {
			continue
		}
		const [read, ...rest] = w.desc.args
		if (read === undefined || rest.length > 0) {
			continue
		}
		const sources =
			read.kind === "field"
				? byName.get(statedFieldName(read.field))
				: byTerm.get(unwrap(descIdentity(read)))
		for (const text of sources ?? []) {
			const declared = digests.get(text.name)
			if (declared !== undefined) {
				refuseWith({
					_tag: "MalformedDescription",
					at: loc,
					what: {
						kind: "secondDigest",
						relation,
						text: text.name,
						digests: [declared, digest.name]
					}
				})
			}
			digests.set(text.name, digest.name)
		}
	}
	return digests
}

/** The digests of a relation that declares none: a closed relation's, whose fields no writing generates. */
export const noDigests: ReadonlyMap<FieldName, FieldName> = new Map()

/**
 * A stored or closed relation, resolved once where the theory types it: its declared name and its fields in declared
 * order. A law that names the relation carries this handle. A closed relation installs nothing by its name, so only a
 * installed table's handle has an installed identifier (TheoryTable `ident`).
 */
export interface LawRelation {
	readonly name: string
	readonly fields: NonEmptyReadonlyArray<LawField>
}

/**
 * An installed table of the theory, which a UNIQUE or a CHECK stands on and a rule over a query reads: an ordinary
 * relation's, its keys named by their constraints, or a stored derived relation's, its keys named by their indexes,
 * whose natives its own table's extension installs (physical/derived/objects.ts) and whose rows only the judge's phase
 * A writes.
 */
export type TheoryTable = RelationInfo | StoredDerivedRelation

/** A range field's type: a range. */
export type RangeType = Extract<ScalarType, { readonly carrier: RangeCarrier }>

/** A key's range field: its relation's own handle, of a range type. */
export interface RangeField extends LawField {
	readonly type: RangeType
}

export const isRangeField = (f: LawField): f is RangeField => isRangeCarrier(f.type.carrier)

/** A text field: its relation's own handle, of text or a domain over it, the one type a suffix key reverses
 * (SuffixColumn). */
export interface TextField extends LawField {
	readonly type: Extract<ScalarType, { readonly carrier: "text" }>
}

export const isTextField = (f: LawField): f is TextField => f.type.carrier === "text"

/** The names of fields, in their order. */
export const fieldNames = (fields: ReadonlyArray<LawField>): ReadonlyArray<FieldName> =>
	fields.map((f) => f.name)

/**
 * The statement of a key's law of shape `shape` over `relation` and its `fields` in key order, as a spelling names
 * them (analysis/theory/theory.ts lawStatement): by its shape, relation and fields, its stem the relation, `pk` or
 * `key`, then the fields.
 */
export const keyLawStatement = (
	shape: LawShape,
	relation: string,
	fields: ReadonlyArray<string>
): LawStatement => ({
	parts: [shape, relation, fields],
	stem: [relation, shape === "pk" ? "pk" : "key", ...fields],
	display: `${shape === "pk" ? "primary key" : "key"} ${relation}(${fields.join(", ")})`
})

/**
 * A key of a relation, the one representation of it every reader takes: the handles of its fields in key order, and
 * how it holds rows apart. A scalar key holds apart two rows equal at every field of it. A range key, a WITHOUT OVERLAPS
 * one, holds apart two rows equal at its scalars whose ranges overlap: its range is its one range field (ownership
 * refuses a key of two, KeyFault `ranges`), placed last by its constraint, and its scalars its other fields in key order.
 */
export type KeyShape = ScalarKey | RangeKey<ReadonlyArray<LawField>>

/** A scalar key (KeyShape). */
export interface ScalarKey {
	readonly kind: "scalar"
	readonly fields: NonEmptyReadonlyArray<LawField>
}

/** A range key (KeyShape), its scalars `S`. */
export interface RangeKey<S extends ReadonlyArray<LawField>> {
	readonly kind: "range"
	readonly fields: NonEmptyReadonlyArray<LawField>
	readonly scalars: S
	readonly range: RangeField
}

/**
 * A primary key's shape (KeyShape): a range key of one scalar at least, since PostgreSQL's PRIMARY KEY needs a column
 * before WITHOUT OVERLAPS (42601). A range key's constraint is an exclusion constraint, PRIMARY KEY (<scalars>, <range>
 * WITHOUT OVERLAPS), which no inferred ON CONFLICT arbiter and no ON CONFLICT DO UPDATE accepts: its relation's insert
 * is the named-arbiter insert, and its put is never ON CONFLICT DO UPDATE or MERGE.
 */
export type PrimaryKeyShape = ScalarKey | RangeKey<NonEmptyReadonlyArray<LawField>>

/** A key of an installed table with the identity its constraint or index is named by. */
export type NamedKey<
	Shape extends KeyShape,
	Named extends "primaryKey" | "key" | "derivedKey"
> = Shape & {
	readonly named: Identity<Named>
}

/** The shape of a candidate key over `fields`, in key order (KeyShape): a range key where one of them is a range. */
export const keyShapeOf = (fields: NonEmptyReadonlyArray<LawField>): KeyShape => {
	const [range] = fields.filter(isRangeField)
	return range === undefined
		? { kind: "scalar", fields }
		: { kind: "range", fields, scalars: fields.filter((f) => f !== range), range }
}

/**
 * The shape of a primary key over `fields`, in key order (PrimaryKeyShape). A range alone ownership refuses as a primary
 * key (KeyFault `rangeAlone`) stands as a scalar key, so the compile goes on to meet every other unrepresentable key
 * before it is refused.
 */
export const primaryShapeOf = (fields: NonEmptyReadonlyArray<LawField>): PrimaryKeyShape => {
	const shape = keyShapeOf(fields)
	if (shape.kind === "scalar") {
		return shape
	}
	const { scalars } = shape
	return isNonEmpty(scalars) ? { ...shape, scalars } : { kind: "scalar", fields }
}

/** A relation's keys, its primary key first, then its candidate keys in statement order. */
export const relationKeys = <
	R extends { readonly primary: PrimaryKeyShape; readonly candidates: ReadonlyArray<KeyShape> }
>(
	relation: R
): NonEmptyReadonlyArray<R["primary"] | R["candidates"][number]> => [
	relation.primary,
	...relation.candidates
]

/**
 * A key's field names in key order: the DeclaredKey a relational IR node (ir/rel.ts Base), a key set and a diagnostic
 * name it by. The one derivation of a key's names from its shape; a relation holds no names of its keys beside them.
 */
export const keyFieldNames = (key: KeyShape): DeclaredKey => mapNonEmpty(key.fields, (f) => f.name)

/** A relation's keys' field names (keyFieldNames), its primary key's first, then its candidate keys'. */
export const relationKeyNames = (relation: {
	readonly primary: PrimaryKeyShape
	readonly candidates: ReadonlyArray<KeyShape>
}): NonEmptyReadonlyArray<DeclaredKey> => mapNonEmpty(relationKeys(relation), keyFieldNames)

/** A key an ordinary relation's ownership declared: its primary key or a candidate key, named by its constraint. */
export type OrdinaryKey = NamedKey<PrimaryKeyShape, "primaryKey"> | NamedKey<KeyShape, "key">

/** Whether a declared key is its relation's primary key: the one ownership names by the primary key's identity. */
export const isPrimaryKey = (key: OrdinaryKey): key is NamedKey<PrimaryKeyShape, "primaryKey"> =>
	key.named.kind === "primaryKey"

/** The shape of a declared key's law: a range key's whatever declares it, else a primary key's or a key's. */
export const keyLawShape = (key: OrdinaryKey): LawShape =>
	key.kind === "range" ? "rangeKey" : isPrimaryKey(key) ? "pk" : "key"

/**
 * A stored relation of the owned schema, resolved once where the checked schema types it (analysis/schema.ts): its
 * handle (LawRelation), its fields' handles in declared order (`fields`, the installed table's column order) and in
 * canonical order (`heading`), and its declared keys as names and as handles. A query, a write and the theory's laws
 * read this one handle.
 */
interface StoredRelationOf<
	Kind extends "relation" | "closed" | "stored",
	Primary extends PrimaryKeyShape,
	Candidate extends KeyShape
> extends LawRelation {
	readonly kind: Kind
	/** Its fields in canonical order (analysis/schema.ts CheckedSchema): the heading a query reads it as and a write
	 * writes it as. */
	readonly heading: NonEmptyReadonlyArray<LawField>
	/** Its primary key (KeyShape). */
	readonly primary: Primary
	/** The additional candidate keys declared with key(), in statement order. */
	readonly candidates: ReadonlyArray<Candidate>
	/**
	 * Each text field of its heading with the field that holds its SHA-256, one per text: an ordinary relation's
	 * generated digests (`textDigestsOf`), a stored derived relation's carried by lineage (ir/digest-lineage.ts
	 * lineageDigests), a closed relation's none (`noDigests`). The one answer of what a text's digest column is, which
	 * every read that binds the text binds beside it (sql/bind.ts owedEqualities) and index planning seeks by
	 * (physical/indexes/engine.ts refusedUndigested).
	 */
	readonly digests: ReadonlyMap<FieldName, FieldName>
	/** The schema level that declares it: 0 for the root schema, n for its n-th extension. */
	readonly level: number
	readonly loc: SourceLoc
}

/**
 * What an insertion into an ordinary relation meets at its primary key, a row another insertion holds there:
 * `repeatable`, an exact repeat at every field it states, which changes nothing, else the key's law refusing it; or
 * `race`, by race(R), that row whatever it holds, which the insertion meets and leaves as it is, the first insertion
 * holding the key. Every insertion into a raced relation meets stored rows at its primary key, which holds no drawn
 * field and no range, so no other key ever decides one of its races; a put asserts its row and never races.
 */
export type Inserts = "repeatable" | "race"

/** An ordinary relation, the only kind a ChangeSet writes, with its installed table's identifier. */
export interface RelationInfo extends StoredRelationOf<
	"relation",
	NamedKey<PrimaryKeyShape, "primaryKey">,
	NamedKey<KeyShape, "key">
> {
	/** Its installed table's identifier, which a native object and a law column are installed on. */
	readonly ident: RelationIdent
	readonly name: StoredRelationName
	readonly inserts: Inserts
	/**
	 * Whether a write changes its rows in place, as ownership declared it (schema/own.ts): a mutable relation's put
	 * updates every field outside its primary key; every field of an immutable one holds the value its row was inserted
	 * with, since a closed member copies only a closed owner's columns (laws/model/plan.ts #ownerCopies), the premise a
	 * unit-local rule's judge reads the fields it reads under (analysis/theory/unit.ts wholeRule) and what its
	 * immutability guard holds against every UPDATE, the owner's included (physical/ddl/immutable.ts). Only an ordinary
	 * relation has one: no write changes a closed relation, and only the judge's phase A writes a stored derived one.
	 */
	readonly mutable: boolean
	/**
	 * Its generated fields whose generation determines them, each with the fields it reads, in field order (ir/keys.ts
	 * GeneratedRead): every generated field but one whose generation reads a float. Decided once where the checked schema
	 * types the relation (analysis/schema.ts generatedReadsOf); every Base over it carries them (rel.ts StoredBase).
	 */
	readonly generated: ReadonlyArray<GeneratedRead>
	/**
	 * Its unit's key, the fields of its primary key that hold the key of the unit it sits under (schema/own.ts unitOf),
	 * none for a relation under no unit: a read whose bound fields determine them, itself or through `determined`, reads
	 * one unit's rows, however many units the store holds (lower/optimize/cte-policy keyedRegionChain). Every Base over it
	 * carries them (rel.ts StoredBase).
	 */
	readonly unit: ReadonlyArray<FieldName>
	/**
	 * The dependencies its declared containments give it (ir/keys.ts ContainedDependency), in statement order: a
	 * declared-key prefix a read binds holds every field a dependency's `by` determines (cte-policy boundPrefix), its
	 * rows those of one key's value, as a seek of the key itself reads. Decided once where the checked schema types the
	 * relation (analysis/derived/drawn.ts declaredDependencies).
	 */
	readonly determined: ReadonlyArray<ContainedDependency>
	/** The rows a Delta of it reads (DeltaKeys), made where the checked schema types the relation. */
	readonly deltaKeys: DeltaKeys
}

/**
 * The rows a Delta of a relation reads (ir/rel.ts DeltaRows): a rule probe's row images (`images`), keyed by none, and a
 * read-back's netted side (`netted`), keyed by an ordinary relation's declared keys, the primary key first, or by none
 * of a view, whose keys are its definition's. Each is one frozen object of its relation's own, made where the checked
 * schema makes the relation's reading (analysis/schema.ts) and held by every Delta of that reading, the object by which
 * the logical analysis reads the reading's properties once for every Delta of every query (logical/props.ts leafProps).
 */
export interface DeltaKeys {
	readonly images: DeltaRows & { readonly kind: "images" }
	readonly netted: DeltaRows & { readonly kind: "netted" }
}

/**
 * The fields a caller states to name a fact of `relation` by the fields `key`, its key heads: the key's fields but each
 * key generation (FieldWriting keyGenerated), in key order, then each key generation's reads not already among them, in
 * key order and then each generation's first-read order (fieldReads). Admission holds a key generation to reading caller
 * fields alone, so every head a key generation adds is a caller field, a value a put, a delete or a get states; the key
 * itself, each key generation filled from its heads, is what a statement compares. The one reading of key heads: a
 * slot's admitted heading (write/frontend/compile.ts headsOf), a tree delete's root (types/schema KeyHeadsOf, its type).
 */
export const keyHeads = (key: ReadonlyArray<LawField>): ReadonlyArray<LawField> => {
	const heads: Array<LawField> = []
	const add = (f: LawField): void => {
		if (!heads.includes(f)) {
			heads.push(f)
		}
	}
	for (const f of key) {
		if (f.writing.kind !== "keyGenerated") {
			add(f)
		}
	}
	for (const f of key) {
		if (f.writing.kind === "keyGenerated") {
			for (const read of f.writing.reads) {
				add(read)
			}
		}
	}
	return heads
}

/**
 * A key field of a closed relation that holds one of the slots of `fin(O, n)`: O, `fin.relation`, a closed relation
 * whose key pairs with the relation's first key fields, `owner`, in order and roster for roster, and n, `fin.count`, a
 * natural field of O. Slot `at` of an owner is the code `at` of the field's roster, and an owner holds as many slots as
 * its count, each owner O holds a row for listed in `counts` by its key's values in key order; an owner O holds no row
 * for holds no slot.
 */
export interface ClosedSlot {
	readonly field: FieldName
	readonly fin: { readonly relation: string; readonly count: FieldName }
	readonly owner: NonEmptyReadonlyArray<FieldName>
	readonly counts: ReadonlyArray<{
		readonly owner: NonEmptyReadonlyArray<TypedLiteral>
		readonly count: bigint
		/** Where the owner's row states its count: what a count no slot's roster numbers is refused at. */
		readonly loc: SourceLoc
	}>
}

/**
 * A closed relation with its facts: a roster, whose one field `id` is a closed id of itself, or a relation keyed by
 * closed ids. Its heading is its key fields in key order, then its payload fields; its primary key (`primaryKey`,
 * `primary`) is its declared key, in key order, and it has no other key. It installs no table, so no key of it is named.
 */
export interface ClosedTheoryRelation extends StoredRelationOf<"closed", PrimaryKeyShape, never> {
	/** The facts as typed rows in declared field order (`fields`): none for a relation that holds no fact. */
	readonly rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>
	/**
	 * Each field's values over the facts, by its position in `fields` (ir/rel.ts closedValues): its column's distinct
	 * literals in the order the rows first hold them, every value a payload read of the field takes, worked out once
	 * where the relation is read (analysis/schema.ts), so no reader of the field reads the rows for them again.
	 */
	readonly values: ReadonlyArray<ReadonlyArray<TypedLiteral>>
	/** The key fields that are slots of a fin coordinate, in key order: none for a key that is a product of closed ids. */
	readonly slots: ReadonlyArray<ClosedSlot>
}

/**
 * A stored derived relation as the theory reads it (D11): its table, which only the judge's upkeep writes, deleting and
 * inserting its rows at the units a transaction wrote (physical/ddl/rules.ts upkeepBlock) and never updating one, so
 * no field of it changes in place; its heading's fields, each written by that upkeep alone; its primary key, its
 * narrowest proven key with the fields carrying its declared unit first (physical/derived/objects.ts unitFirst), and
 * every other proven key, each named by its index (identity.derivedKey); and the unit its rows sit under. Rules,
 * queries and programs read its rows; only its own upkeep reads its definition (analysis/theory/theory.ts).
 */
export interface StoredDerivedRelation extends StoredRelationOf<
	"stored",
	NamedKey<PrimaryKeyShape, "derivedKey">,
	NamedKey<KeyShape, "derivedKey">
> {
	/** Its installed table's identifier. */
	readonly ident: RelationIdent
	readonly name: StoredRelationName
	readonly unit: StoredHolding
	/** How a Base over its table reads it: its heading and its proven keys narrowest first, each resting on its index. */
	readonly read: ViewRead
}

/**
 * A stored relation the theory's laws read: an ordinary relation, a closed relation with its facts, or a stored derived
 * relation.
 */
export type TheoryRelation = RelationInfo | ClosedTheoryRelation | StoredDerivedRelation

/** A heading's columns as an IR node carries them: each field's name and type, never its handle. */
export const headingColumns = (
	fields: NonEmptyReadonlyArray<LawField>
): NonEmptyReadonlyArray<HeadingColumn> => mapNonEmpty(fields, asHeadingColumn)

/** A literal selector: the facts whose `column` holds `value`, as a containment's evidence states it. */
export interface Selector {
	readonly column: FieldName
	readonly value: TypedLiteral
}

/**
 * A side a statement declares (desc.ts SideDesc), as a key's and a containment's are: its relation, and a projection
 * on at least one term. Which facts it reads is its resolved selection (analysis/theory/laws.ts ResolvedSide).
 */
export interface DeclaredSide {
	readonly relation: string
	readonly terms: NonEmptyReadonlyArray<TermDesc>
}

/**
 * A containment's side as evidence states it, the one form a query's rewrite reads: a projection on fields, over the
 * facts its literal selectors pick, in field name order. A containment with a term or a selection beyond these gives no
 * evidence.
 */
export interface EvidenceSide {
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<FieldName>
	readonly selection: ReadonlyArray<Selector>
}

/**
 * What declares a law: `statement` is the index of the declaring statement in the schema description, of the relation
 * for a primary key, or of the domain for a domain. A law a series statement, a family, a tree or a fold expands
 * to is its statement's, by the statement's kind.
 */
export interface LawSource {
	readonly kind:
		| "relation"
		| "key"
		| "domain"
		| "check"
		| "contained"
		| "family"
		| "tree"
		| "fold"
		| "series"
	readonly statement: number
}

/**
 * Laws: the normalized law node and its native objects.
 *
 * Every law means a violation query that must be empty (rel.ts Forbid, laws/model/violations.ts); the public
 * constructors produce its recognized shapes. A NormalizedLaw records one recognized obligation with its source
 * identity, and the law model lowers it to native objects alone, each listing the laws it discharges
 * (TableNative.lawIds, DomainNative.law): keys, foreign keys, table CHECKs, domains and a family's drawn columns, which PostgreSQL
 * enforces on every statement or at commit. A law over closed relations alone is checked once, by its violation
 * query, in the migration that installs it.
 */
export interface NormalizedLaw {
	readonly id: LawId
	readonly source: LawSource
	readonly shape: LawShape
	/**
	 * The relations its violation query reads, which the theory's relation dependency graph joins, each once: a
	 * containment of one relation's selection in another of it reads the relation once, so the rule judge holds one
	 * table of it (laws/model/model.ts ruleTrigger) and one block of each side its writes break.
	 */
	readonly reads: ReadonlySet<string>
	/**
	 * Where the law is declared: its first declaring statement's location, or for a law no statement declares, the
	 * relation of its primary key or its domain.
	 */
	readonly loc: SourceLoc
}

/**
 * A condition a row meets to be held by a native object over a selected side: a conjunct of the side's selection, a
 * row predicate over its relation's own fields, with the fields it reads, which one printer lowers over the row.
 */
export interface RowGuard {
	readonly predicate: ScalarExpr
	readonly reads: ReadonlyArray<LawField>
}

/**
 * A column a native object reads: a field of its relation, or a law column the law model adds to it (`LawColumn`).
 */
export type NativeColumn = FieldColumn | LawColumnRef

/**
 * The native column a range key or a PERIOD reference compares by overlap: a range field, or the law column a selected
 * side's range term is.
 */
export type NativeRangeColumn = FieldColumn<RangeField> | LawColumnRef

/** A source column with the target column, or for a ClosedCheck the target field, it meets. */
export interface NativePair<S = NativeColumn, T = NativeColumn> {
	readonly source: S
	readonly target: T
}

/** A native column that is a field of its relation, of a field of type `F` (a range key's range column its RangeField). */
export interface FieldColumn<F extends LawField = LawField> {
	readonly kind: "field"
	readonly field: F
}

/** A native column that is a law column the law model adds to its relation, by its identifier (`LawColumn`). */
export interface LawColumnRef {
	readonly kind: "law"
	readonly column: ColumnIdent
}

/** The native column a field is. */
export const fieldColumn = <F extends LawField>(field: F): FieldColumn<F> => ({
	kind: "field",
	field
})

declare const columnKeyBrand: unique symbol

/**
 * A native column's key among its relation's columns: its text, a field's name or a law column's identifier, which
 * starts with `__` as no declared name does, so no two columns of a relation share one, and a field's key is its name.
 */
export type ColumnKey = string & { readonly [columnKeyBrand]: true }

/** The one minter of a ColumnKey, from a column's text: `fieldColumnKey` and `lawColumnKey` alone call it. */
const columnKeyOf = nominal<string, ColumnKey>()

/**
 * The key of a field's column: the field's name, of its handle, a heading column or any record that names the field,
 * never its installed identifier (LawField `column`), which no key holds.
 */
export const fieldColumnKey = (field: { readonly name: string }): ColumnKey =>
	columnKeyOf(field.name)

/** The key of a law column: its identifier, which starts with `__` as no declared name does. */
const lawColumnKey = (column: ColumnIdent): ColumnKey => columnKeyOf(column)

/** A native column's key, its text (ColumnKey). */
export const columnKey = (c: NativeColumn): ColumnKey =>
	c.kind === "field" ? fieldColumnKey(c.field) : lawColumnKey(c.column)

/** Whether two native columns of one relation are one column: their keys are one. */
export const sameNativeColumn = (a: NativeColumn, b: NativeColumn): boolean =>
	columnKey(a) === columnKey(b)

/**
 * A key's columns in index order: the order its B-tree or GiST index lists them, which a probe's leading columns read
 * and its readable name spells. What the key holds apart reads none of it (KeyColumnSet).
 */
export type KeyOrder = NonEmptyReadonlyArray<NativeColumn>

/**
 * What a key holds apart: its relation and its columns as a set, each by its text (`columnKey`). A scalar key
 * holds apart two rows equal at every column of it; a range key two rows equal at its scalars whose ranges overlap, its
 * range apart from them. Uniqueness reads no order, and PostgreSQL matches a foreign key's referenced columns to a
 * unique index in any order, a PERIOD one's range last (tablecmds.c transformFkeyCheckAttrs), so two keys of one
 * KeyColumnSet are one key: the law model holds one key per KeyColumnSet (laws/model/model.ts nativeIdentity), and the
 * installation one index (physical/ddl/tables.ts keyObjectOf).
 */
export type KeyColumnSet =
	| {
			readonly kind: "scalar"
			readonly relation: StoredRelationName
			readonly columns: NonEmptyCanonicalSet<ColumnKey>
	  }
	| {
			readonly kind: "range"
			readonly relation: StoredRelationName
			readonly range: ColumnKey
			readonly scalars: CanonicalSet<ColumnKey>
	  }

/** The KeyColumnSet of a scalar key of `relation` over the columns `order` lists. */
export const scalarKeySet = (relation: StoredRelationName, order: KeyOrder): KeyColumnSet => ({
	kind: "scalar",
	relation,
	columns: nonEmptyNameSet(mapNonEmpty(order, columnKey))
})

/** The KeyColumnSet of a range key of `relation` over its scalar columns and its range. */
export const rangeKeySet = (
	relation: StoredRelationName,
	scalars: ReadonlyArray<NativeColumn>,
	range: NativeRangeColumn
): KeyColumnSet => ({
	kind: "range",
	relation,
	range: columnKey(range),
	scalars: nameSet(scalars.map(columnKey))
})

/** The KeyColumnSet of a key ownership declared on `relation`: a range key's over its other fields and its range. */
const declaredKeySet = (relation: StoredRelationName, key: KeyShape): KeyColumnSet =>
	key.kind === "scalar"
		? scalarKeySet(relation, mapNonEmpty(key.fields, fieldColumn))
		: rangeKeySet(relation, key.scalars.map(fieldColumn), fieldColumn(key.range))

/** A KeyColumnSet as a TupleMap key: its kind and relation, a range key's range, then its columns in canonical order.
 * Two KeyColumnSets are one key exactly when their tuples hold equal elements in order. */
export type KeyTuple = readonly [string, string, ...Array<string>]

export const keyTuple = (k: KeyColumnSet): KeyTuple =>
	k.kind === "scalar"
		? [k.kind, k.relation, ...k.columns]
		: [k.kind, k.relation, k.range, ...k.scalars]

/** Whether two KeyColumnSets are one key. */
const sameKey = (a: KeyColumnSet, b: KeyColumnSet): boolean => sameOrder(keyTuple(a), keyTuple(b))

/**
 * The key ownership declared on `relation` whose KeyColumnSet is `key`: one at most, as ownership refuses a second key
 * over one set of fields (schema/own.ts distinctKeys).
 */
export const declaredKeyOf = <R extends TheoryTable>(
	relation: R,
	key: KeyColumnSet
): R["primary"] | R["candidates"][number] | undefined =>
	relationKeys(relation).find((k) => sameKey(declaredKeySet(relation.name, k), key))

/**
 * The suffix key of a text field (sql/suffix.ts suffixKeyOf), which a law's probe seeks a suffix it holds fixed through
 * (sql/bind.ts, a range of the key; sql/requests.ts KeyTerm): a key past its request's equalities, a B-tree's range,
 * over a text field alone, the one type its key reverses.
 */
export interface SuffixColumn {
	readonly kind: "suffix"
	readonly of: FieldColumn<TextField>
}

/**
 * A computed key a law's probe binds (sql/requests.ts ComputedKey): a function of its relation's columns alone, its
 * expression over their installed names, unqualified, as CREATE INDEX states it, its printed text, its identity, and
 * the columns it reads by their arms, in their first occurrence's order.
 */
export interface ComputedColumn {
	readonly kind: "computed"
	readonly expr: Expr
	readonly text: string
	readonly reads: NonEmptyReadonlyArray<NativeColumn>
}

/**
 * A key a law's probe binds by equality: a column of its relation by its arm or a computed key, its direction and its
 * operator class; never a suffix key, which a probe ranges.
 */
export interface LawEqualityKey {
	readonly column: NativeColumn | ComputedColumn
	readonly dir: Direction
	readonly opclass: IndexOpclass
}

/**
 * A key of a law's index request: a key its probe binds by equality (LawEqualityKey) or a text field's suffix key, its
 * direction and its operator class.
 */
export interface LawIndexKey {
	readonly column: LawEqualityKey["column"] | SuffixColumn
	readonly dir: Direction
	readonly opclass: IndexOpclass
}

/** A run of keys a law's probe binds by equality, which lead an index together in any order among themselves. */
export type LawKeyBlock = NonEmptyReadonlyArray<LawEqualityKey>

/**
 * The keys of a law's index request, in order: the blocks its probe binds by equality (`fixed`), then each key it
 * ranges within the rows they find, a range's column or a suffix key, a block of its own after them (`ranged`): its
 * index reads the range within the rows the equalities find, which no index it leads does. An equality probe binds at
 * least one block and ranges nothing; a ranged probe ranges at least one key past any blocks it binds. A led probe
 * (`led`) binds one block by equality and is served by any index one of its keys leads, as well as by an equality
 * probe's: a foreign key's reverse probe into a target no write changes (laws/model/plan.ts ReverseProbe), which
 * PostgreSQL runs only at a migration's statement under a lifted guard, an index scan of the rows of one referencing
 * value where a seq scan of the whole relation would read every row once per deleted target row.
 */
export type LawIndexKeys =
	| { readonly kind: "equality"; readonly fixed: NonEmptyReadonlyArray<LawKeyBlock> }
	| { readonly kind: "led"; readonly fixed: readonly [LawKeyBlock] }
	| {
			readonly kind: "ranged"
			readonly fixed: ReadonlyArray<LawKeyBlock>
			readonly ranged: NonEmptyReadonlyArray<LawIndexKey>
	  }

/**
 * An index a law's maintenance needs, over every row of the stored relation it names: its keys (LawIndexKeys), each a
 * column of the relation by its arm (a field by its handle, a law column by its identifier), never a name looked up
 * again; and its use, named for diagnostics (`reverse reference`). A lookup by every column binds them all, one block.
 * A read of a unit-local law (physical/ddl/rules.ts routineRequests) binds its unit's key, which its relation's primary
 * key leads with, so its first block is that key: no index another column leads serves it, and a read of that index
 * never leaves the unit.
 */
export interface LawIndexRequest {
	readonly relation: StoredRelationName
	readonly keys: LawIndexKeys
	readonly method: IndexMethod
	readonly role: "lawMaintenance"
	readonly use: string
	/** Why it is asked: a rule's law, or the upkeep of the stored derived relation it names, that relation's
	 * enforcement (ir/products.ts PhysicalReason), which the index it plans carries. */
	readonly justification:
		| { readonly kind: "law"; readonly law: LawId }
		| { readonly kind: "enforcement"; readonly of: StoredRelationName }
}

/** The fields of native columns, in their order, when every one is a field, which a declared key's columns are;
 * undefined when one is a law column. */
export const plainFields = <F extends LawField>(
	columns: NonEmptyReadonlyArray<FieldColumn<F> | { readonly kind: "law" }>
): NonEmptyReadonlyArray<F> | undefined => {
	const [first, ...rest] = columns
	if (first.kind === "law") {
		return undefined
	}
	const fields: [F, ...Array<F>] = [first.field]
	for (const c of rest) {
		if (c.kind === "law") {
			return undefined
		}
		fields.push(c.field)
	}
	return fields
}

/**
 * What a law column holds: generated from its row, a total column, its term, never null; a guarded one, its term where
 * every conjunct of its guard holds and null elsewhere; or drawn by the host, never null, proved by the foreign key or
 * CHECK that reads it.
 *
 * A constant, which a constant selection of a target places on its source, is a total term. A selected side's term is
 * guarded by the selection's conjuncts, and a pred term by x > 0 besides, its term x - 1 (scalar/natural.ts
 * guardedTerm). Every expression reads the row's own fields alone.
 */
export type LawColumnValue =
	| { readonly kind: "total"; readonly term: ScalarExpr }
	| {
			readonly kind: "guarded"
			readonly guard: NonEmptyReadonlyArray<ScalarExpr>
			readonly term: ScalarExpr
	  }
	| { readonly kind: "drawn"; readonly draws: Drawn }

/** A law column's value PostgreSQL generates from its row: a total or a guarded one. */
export type GeneratedColumnValue = Exclude<LawColumnValue, { readonly kind: "drawn" }>

/** The generated value of term `term` under the conjuncts `guard`: total under none, guarded under some. */
export const generatedColumnValue = (
	guard: ReadonlyArray<ScalarExpr>,
	term: ScalarExpr
): GeneratedColumnValue =>
	isNonEmpty(guard) ? { kind: "guarded", guard, term } : { kind: "total", term }

/** The conjuncts a generated value holds its term under: none for a total one, which every row holds. */
export const lawColumnGuard = (value: GeneratedColumnValue): ReadonlyArray<ScalarExpr> => {
	switch (value.kind) {
		case "total":
			return []
		case "guarded":
			return value.guard
	}
}

/** The expressions a generated value reads its row by: its guard's conjuncts, then its term. */
export const generatedExprs = (value: GeneratedColumnValue): NonEmptyReadonlyArray<ScalarExpr> => {
	switch (value.kind) {
		case "total":
			return [value.term]
		case "guarded":
			return [...value.guard, value.term]
	}
}

/** `value` with each expression it reads its row by mapped by `f`: a drawn value, which reads none, as it is. */
export const mapLawColumnValue = (
	value: LawColumnValue,
	f: (e: ScalarExpr) => ScalarExpr
): LawColumnValue => {
	switch (value.kind) {
		case "total":
			return { kind: "total", term: f(value.term) }
		case "guarded":
			return { kind: "guarded", guard: mapNonEmpty(value.guard, f), term: f(value.term) }
		case "drawn":
			return value
	}
}

declare const familyKeyBrand: unique symbol

/**
 * A family's key, which a map or set of families is keyed by, minted here alone (familyKey): its owner and its count
 * joined by NUL, which no relation's or field's name holds (core/identity.ts parseNameCharacters), so two families share
 * a key exactly when they share an owner and a count. One count counts one family.
 */
export type FamilyKey = string & { readonly [familyKeyBrand]: true }

const familyKeyOf = nominal<string, FamilyKey>()

/** A family's key (FamilyKey). */
export const familyKey = (id: FamilyName): FamilyKey => familyKeyOf(`${id.owner}\u0000${id.count}`)

/**
 * What a drawn law column holds, which the host draws from the nested arrays: ‹s›, each member's successor slot; a
 * counted family's index ‹i›; or a fold's accumulator, before or after the member's step of plane `plane` of the
 * family's fold `fold`, by its position among the family's folds. An after is drawn, never
 * generated, since a count's, a sum's and a max's combine is not total in its carrier: a CHECK proves it in exact
 * arithmetic.
 */
export type Drawn =
	| { readonly kind: "next" | "index"; readonly family: FamilyName }
	| {
			readonly kind: "before" | "after"
			readonly family: FamilyName
			readonly fold: number
			readonly plane: 0 | 1
	  }

/**
 * Table natives: laws the database enforces itself on a table, each on its `relation`. A native body is what the
 * object is; the object records every law it discharges besides. A declared domain's native is on no table
 * (`DomainNative`).
 */
type NativeBody =
	| {
			/** A PRIMARY KEY over its key's fields. */
			readonly kind: "PrimaryKey"
			readonly relation: RelationInfo
			readonly columns: NonEmptyReadonlyArray<LawField>
			/** The identity ownership named the primary key's constraint by. */
			readonly named: Identity<"primaryKey">
	  }
	| {
			/** A UNIQUE NULLS DISTINCT: a row any of whose columns is null is outside it. */
			readonly kind: "Unique"
			readonly relation: TheoryTable
			readonly columns: NonEmptyReadonlyArray<NativeColumn>
	  }
	| {
			readonly kind: "TableCheck"
			readonly relation: TheoryTable
			readonly check: TableCheckOrigin
			readonly predicate: ScalarExpr
	  }
	| {
			/**
			 * A containment of an open relation's side into a closed relation's: a table CHECK on `relation`, reading the
			 * target's installed constant at the mixed-radix index of the row's columns. Each pair is a source column
			 * and the target field it meets: `keyPairs` the target's key fields, in key order, and `payloadPairs` its
			 * payload fields; every key pair's source column is typed by its target key field's roster domain, so every
			 * digit of the index is in range. `side` is the target's side as a closed relation of its own, which its
			 * constant encodes, and `guard` the source side's selection, each conjunct a row predicate over `relation`,
			 * none for a side of every row.
			 */
			readonly kind: "ClosedCheck"
			readonly relation: RelationInfo
			readonly target: ClosedTheoryRelation
			readonly side: CellSide<TypedLiteral>
			readonly keyPairs: NonEmptyReadonlyArray<NativePair<NativeColumn, LawField>>
			readonly payloadPairs: ReadonlyArray<NativePair<NativeColumn, LawField>>
			readonly guard: ReadonlyArray<RowGuard>
	  }
	| {
			/** A FOREIGN KEY ... MATCH SIMPLE: a row any of whose columns is null references nothing. */
			readonly kind: "ForeignKey"
			readonly relation: RelationInfo
			readonly target: RelationInfo
			/** Each referencing column with the target column it references, in the key's order. */
			readonly pairs: NonEmptyReadonlyArray<NativePair>
			readonly deferrable: boolean
	  }
	| {
			/**
			 * A column a law adds to its relation, generated STORED from the row or drawn by the host: in no heading and no
			 * role view. `field` is the field whose values it holds, its type the column's and an index entry over it sized
			 * as one of the field's: a term's own field, x of pred(x), the field of the target a constant meets, a drawn
			 * column's or a counted predecessor's count.
			 */
			readonly kind: "LawColumn"
			readonly relation: RelationInfo
			readonly column: ColumnIdent
			readonly field: LawField
			readonly value: LawColumnValue
	  }
	| {
			readonly kind: "WithoutOverlaps"
			readonly relation: RelationInfo
			readonly key: RangeKeySpec
	  }
	| {
			/**
			 * A PERIOD foreign key from the source's scalar columns, then its range, into the target's: each scalar pair a
			 * source column with the target column it meets, a selected target's constant law column following the source's
			 * scalar fields, matched against the target's selector field, and `range` the source's range with the
			 * target's. It is always installed DEFERRABLE INITIALLY DEFERRED, checked at COMMIT: its target's range is never
			 * a plain column, so the deferral rule that decides a plain foreign key's always defers it (laws/model/model.ts).
			 */
			readonly kind: "PeriodForeignKey"
			readonly relation: RelationInfo
			readonly target: RelationInfo
			readonly pairs: ReadonlyArray<NativePair>
			readonly range: NativePair<NativeRangeColumn, NativeRangeColumn>
	  }
	| ({
			/** The index over a foreign key's referencing columns, which its reverse probe reads (ReverseIndexOn). */
			readonly kind: "ReverseIndex"
			readonly relation: RelationInfo
			/** Whether a write changes the foreign key's target (laws/model/plan.ts ReverseProbe): into one that does, its
			 * probe's own index or one serving it as such; into one none does, any index one of its columns leads
			 * (LawIndexKeys `led`). */
			readonly target: ReverseTarget
	  } & ReverseIndexOn)

/** Whether a write changes a foreign key's target, which its reverse probe runs at a delete or re-key of (plan.ts
 * ReverseProbe). */
export type ReverseTarget = "changing" | "unchanging"

/**
 * The index a reverse probe reads by its method: a B-tree over a leading run of the referencing columns whose entry is
 * bounded, or a GiST over such a run of a PERIOD reference's scalar columns and then its range, PostgreSQL rechecking
 * the other columns on the rows it finds; or, where no run is bounded, a hash index on one column, whose entry is a
 * 4-byte hash code and which serves the probe's equality on it, PostgreSQL's hash index holding one column.
 */
type ReverseIndexOn =
	| { readonly method: "btree"; readonly columns: NonEmptyReadonlyArray<NativeColumn> }
	| {
			readonly method: "gist"
			readonly scalars: ReadonlyArray<NativeColumn>
			readonly range: NativeRangeColumn
	  }
	| { readonly method: "hash"; readonly columns: readonly [NativeColumn] }

/** The columns a reverse index holds, in key order: a GiST's scalar columns, then its range. */
export const reverseColumns = (
	index: NativeOf<"ReverseIndex">
): NonEmptyReadonlyArray<NativeColumn> =>
	index.method === "gist" ? appendNonEmpty(index.scalars, index.range) : index.columns

/**
 * What a row CHECK enforces: a declared row check, its name and the identity ownership named its constraint by, or a
 * CHECK the law model generates for a law, named for its table and that law at the naming door.
 */
type TableCheckOrigin =
	| { readonly kind: "declared"; readonly name: DeclaredName; readonly named: Identity<"check"> }
	| { readonly kind: "generated" }

/**
 * A range key: its scalar columns, compared for equality before its range, which it compares by overlap, and the
 * identity its constraint is named by. A primary key's are its own fields, ownership's primary key identity naming it,
 * with one scalar at least, since PostgreSQL's PRIMARY KEY needs a column before WITHOUT OVERLAPS (42601). A declared
 * candidate key's (`candidate`) are its own fields too, with none needed before its range, the key itself beside them,
 * which ownership named. A key over a projected side's (`projected`) may read law columns where it is over a selected
 * side, named by its key identity at the naming door: it is no key of its relation.
 */
export type RangeKeySpec =
	| {
			readonly kind: "primary"
			readonly scalars: NonEmptyReadonlyArray<FieldColumn>
			readonly range: FieldColumn<RangeField>
			readonly named: Identity<"primaryKey">
	  }
	| {
			readonly kind: "candidate"
			readonly scalars: ReadonlyArray<FieldColumn>
			readonly range: FieldColumn<RangeField>
			readonly declared: NamedKey<RangeKey<ReadonlyArray<LawField>>, "key">
	  }
	| {
			readonly kind: "projected"
			readonly scalars: ReadonlyArray<NativeColumn>
			readonly range: NativeRangeColumn
			readonly named: Identity<"key">
	  }

export type TableNative = { readonly lawIds: NonEmptyReadonlyArray<LawId> } & NativeBody

/**
 * A declared domain's native, one for each, by its declared name (laws/model/model.ts LawModel.domains): the one law it
 * discharges, the domain's, its base and its CHECK. The installation names the domain it creates by its definition
 * (physical/ddl/names.ts InstallNames.domainNamed), which domains of one definition share, so the native names no
 * installed object.
 */
export interface DomainNative {
	readonly law: LawId
	readonly base: ScalarType
	readonly check: DomainCheck
}

export type NativeOf<K extends TableNative["kind"]> = Extract<TableNative, { readonly kind: K }>

/**
 * The CHECK a declared domain carries, <name>__check: none, for a brand-only domain over an unrefined base; membership
 * in its base's refined text pattern; its own predicate; or both, the pattern's membership first. A domain over a
 * domain checks only its own predicate, since the inner domain checks the rest.
 */
export type DomainCheck =
	| { readonly kind: "unchecked" }
	| { readonly kind: "pattern"; readonly regex: RegexRef }
	| { readonly kind: "predicate"; readonly predicate: ExprTable }
	| { readonly kind: "both"; readonly regex: RegexRef; readonly predicate: ExprTable }
