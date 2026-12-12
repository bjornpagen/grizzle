import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Marked } from "#compiler/core/brand.ts"
import { builder, builderOfStatedArity } from "#compiler/core/builder.ts"
import type { Columned } from "#compiler/core/decoder.ts"
import { armRows } from "#compiler/query/build/call.ts"
import { bytesDescriptor } from "#compiler/scalar/bytes.ts"
import { closedIdField } from "#compiler/scalar/closed-id.ts"
import { compute, searchDocumentTerm } from "#compiler/scalar/compute/builders.ts"
import { type RangeSqlOver, rangeSqlFor } from "#compiler/scalar/compute/tables.ts"
import { dateDescriptor } from "#compiler/scalar/date.ts"
import { domainField } from "#compiler/scalar/domain.ts"
import { exactIntegerDescriptor, exactMoneyDescriptor } from "#compiler/scalar/exact.ts"
import { instantDescriptor } from "#compiler/scalar/instant.ts"
import { minted, type mintedRefusal } from "#compiler/scalar/minted.ts"
import { naturalDescriptor } from "#compiler/scalar/natural.ts"
import {
	bool as boolDescriptor,
	cidr as cidrDescriptor,
	float4 as float4Descriptor,
	float8 as float8Descriptor,
	inet as inetDescriptor,
	int2 as int2Descriptor,
	int4 as int4Descriptor,
	int8 as int8Descriptor,
	money as moneyDescriptor,
	numeric as numericDescriptor
} from "#compiler/scalar/pg.ts"
import { fixedRangeField, rangeField } from "#compiler/scalar/range.ts"
import { searchDescriptor } from "#compiler/scalar/search.ts"
import { enUsKeyDescriptor, enUsKeyOfDescriptor } from "#compiler/scalar/en-us-key.ts"
import { sha256Descriptor } from "#compiler/scalar/sha256.ts"
import { uuidDescriptor } from "#compiler/scalar/uuid.ts"
import type { Cidr, Inet } from "#compiler/scalar/values/net.ts"
import type { EnUsAl2Key } from "#compiler/scalar/values/en-us-key.ts"
import type { Sha256 } from "#compiler/scalar/values/sha256.ts"
import type { Uuid } from "#compiler/scalar/values/uuid.ts"
import { vector as vectorDescriptor } from "#compiler/scalar/vector.ts"
import {
	accumulatedField,
	bitField,
	bitsOf,
	clockInstant,
	closedIdOf,
	drawnField,
	generatedField,
	placeDescriptor,
	slotField
} from "#compiler/schema/relation.ts"
import { variantField } from "#compiler/schema/variant.ts"
import type { BitApi } from "#compiler/types/compute/compute.ts"
import type {
	DomainOf,
	Facts,
	OriginOfTerm,
	Predicate,
	PredicateLike,
	Refusal
} from "#compiler/types/core/phantom.ts"
import type {
	AccumulatedConstructor,
	ArmsAdmitted,
	BitConstructor,
	ClosedIdConstructor,
	ClosedIdStated,
	DomainConstructor,
	DomainStated,
	StatedHandles,
	VariantConstructor,
	DrawnConstructor,
	GeneratedConstructor,
	NotInstantBase,
	KeyApart,
	OneDomainName,
	UniqueKey,
	RangeConstructor,
	SlotConstructor
} from "#compiler/types/fields/constructors.ts"

import type { TextSearchConfiguration } from "#compiler/ir/search.ts"
import type {
	AccumulatedField,
	Bits as BitsValue,
	BitField,
	ByteaField,
	ClosedIdField,
	Domain,
	DateField,
	DrawnField,
	DrawnType,
	ExactIntegerField,
	ExactMoneyField,
	Field,
	FieldBase,
	GeneratedField,
	HandleOf,
	Infer,
	InstantField,
	MintKey,
	MoneyField,
	RangeEndpointLike,
	NaturalField,
	NoWriting,
	NumericField,
	PlaceDescriptor,
	FixedRangeField,
	RangeField,
	RangeWidthOf,
	ArmChecks,
	ArmFields,
	ArmsWithFields,
	VariantField
} from "#compiler/types/fields/field.ts"
import type {
	AnyClosedRelation,
	AnyRoster,
	DistinctMembers
} from "#compiler/types/schema/relation.ts"
import type { ClosedSlots, NaturalFieldOf, SlotField } from "#compiler/types/schema/statements.ts"
import type {
	SearchDocumentConstructor,
	SearchDocumentField,
	SearchPart
} from "#compiler/types/search/search.ts"
import type { VectorField } from "#compiler/types/vector/vector.ts"

export { Numeric } from "#compiler/scalar/values/decimal.ts"
export { Money } from "#compiler/scalar/values/money.ts"
/** The uuid host value, uuid_out's spelling as ArkRegex infers it, and its parse from a plain string. */
export { Uuid } from "#compiler/scalar/values/uuid.ts"
/**
 * The inet and cidr host values, the one text inet_out and cidr_out print of a value, and their parses from any text
 * PostgreSQL's inet_in and cidr_in read (scalar/values/net.ts).
 */
export { Cidr, Inet } from "#compiler/scalar/values/net.ts"
/** pgvector's carrier, a branded Float32Array. */
export { Vector } from "#compiler/scalar/values/vector.ts"
/** A domain's host type, its base's host type under its consumer's key, which only mintOf(key) makes. */
export type { HostMint, Marked } from "#compiler/core/brand.ts"
/**
 * The identity a term of a descriptor's type meets, its domain: a domain's, its base's under its name, apart from its
 * host type, as a function over a field's term reads it (query's TermOf<typeof Cents, P, O>).
 */
export type { DomainOf } from "#compiler/types/core/phantom.ts"

/** A SHA-256 digest, its 32 bytes, and its digests of bytes and of a text (Sha256.ofBytes, Sha256.ofText). */
export { EnUsAl2Key } from "#compiler/scalar/values/en-us-key.ts"
export { Sha256 } from "#compiler/scalar/values/sha256.ts"
export type {
	AccumulatedField,
	AnyDomain,
	BitField,
	ByteaField,
	CalendarDate,
	ClosedIdField,
	ClosedSubset,
	Domain,
	DateField,
	DrawnField,
	DrawnType,
	ExactIntegerField,
	ExactMoneyField,
	Field,
	FieldBase,
	GeneratedField,
	HandleOf,
	Infer,
	Instant,
	InstantDomain,
	InstantField,
	IntegerLike,
	RangeEndpointLike,
	LiteralOf,
	MintKey,
	MoneyField,
	OwnKeyOf,
	MintKeys,
	NaturalDomain,
	NaturalField,
	NumericBoundField,
	NumericField,
	NumericHostOf,
	NumericTypmodField,
	PatternField,
	PlaceDescriptor,
	PlaceField,
	FixedRangeField,
	RangeField,
	RangeWidthOf,
	SqlOf,
	StoredInstantField,
	SubsetHandles,
	TextField,
	ArmFields,
	VariantArms,
	VariantField,
	VariantValueOf,
	WritingTag
} from "#compiler/types/fields/field.ts"
export type { VectorField } from "#compiler/types/vector/vector.ts"
export {
	textQueryMaxBytes,
	textSearchConfigurations,
	textSearchWeights
} from "#compiler/ir/search.ts"
export type {
	SearchDocument,
	SearchDocumentField,
	SearchPart,
	TextQuery,
	TextQueryParser,
	TextSearchConfiguration,
	TextSearchWeight
} from "#compiler/types/search/search.ts"

/**
 * Public barrel: Scalar field descriptors: uuid, sha256, natural, date, bytea, exactInteger, exactMoney, PostgreSQL's
 * plain types under their pg_type names (int2, int4, int8, numeric, float4, float8, money, bool, inet, cidr, vector),
 * the generated searchDocument, domain, range and closedId, the runtime values of packages/engine/src/scalar bound to their public signatures (types/fields), with the exact carriers Numeric and Money,
 * the uuid host value Uuid, the digest Sha256 and pgvector's carrier Vector. str.regex is the text barrel's.
 *
 * The runtime descriptors carry their literal SQL names, their members and their columns (scalar/registry.ts
 * defineField), so each binding has its public type by construction: a descriptor's host type is its column's. A
 * domain is a descriptor with the domain's members and Description under its consumer's key, a value its module
 * holds, as mintOf's is, its host type its base's under the key (core/brand.ts Marked): it makes no value, its
 * consumer's mint does (mintOf), the database validates every write, and its column is its base's, read as the host
 * type (core/decoder.ts hostColumn). A JavaScript caller can pass anything, a key that is no symbol, an empty name or
 * an argument past the last included, which the admission cores refuse.
 */
export const uuid: Field<Uuid, "uuid"> = uuidDescriptor

/**
 * sha256: a SHA-256 digest, exactly 32 bytes, its host value a Sha256 (scalar/sha256.ts): what Crypto.sha256 yields, so
 * `generated(sha256, Crypto.sha256(row.text))` is a digest field, and a key, a unique, a family axis or a reference may
 * hold one, where the text itself may be too long for any index entry.
 */
export const sha256: Field<Sha256, "sha256"> = sha256Descriptor

/**
 * enUsAl2Key: a text's sort key under Aurora's en_US.UTF-8, of any length, its host value an EnUsAl2Key
 * (scalar/en-us-key.ts): what Text.enUsAl2Key yields over a text of no byte bound. No key or index entry holds one;
 * enUsAl2KeyOf(n) is the key of a text of at most n bytes, which one does.
 */
export const enUsAl2Key: Field<EnUsAl2Key, "enUsAl2Key"> = enUsKeyDescriptor

/**
 * enUsAl2KeyOf(textBytes): the sort key under Aurora's en_US.UTF-8 of a text of at most `textBytes` UTF-8 bytes, a
 * bytea of at most the bytes such a key holds, so `generated(enUsAl2KeyOf(168), Text.enUsAl2Key(row.owner))` over an
 * owner of str.bytes(168) is a field a key, a unique or an index holds, which a range compares in Aurora's order.
 */
export const enUsAl2KeyOf: (textBytes: number) => Field<EnUsAl2Key, "enUsAl2Key"> = enUsKeyOfDescriptor

/** natural: an int8 never below zero, the builtin domain over int8 that pred reads (scalar/natural.ts). */
export const natural: NaturalField = naturalDescriptor

/** date: a calendar day, 0001-01-01 to 9999-12-31, its host value its ISO 8601 text (scalar/date.ts). */
export const date: DateField = dateDescriptor

/**
 * bytea: PostgreSQL's bytea, its host value a Uint8Array over its own ArrayBuffer, written and read back whole and
 * nothing else (scalar/bytes.ts).
 */
export const bytea: ByteaField = bytesDescriptor

/**
 * exactInteger: an integer of any size, a bigint, the type integer arithmetic delivers, stored as numeric under the
 * CHECK of the integers (scalar/exact.ts).
 */
export const exactInteger: ExactIntegerField = exactIntegerDescriptor

/**
 * exactMoney: an amount of money of any size, a Money, the type money arithmetic and a money sum deliver, stored as
 * numeric under the CHECK of money's scale (scalar/exact.ts).
 */
export const exactMoney: ExactMoneyField = exactMoneyDescriptor

/** int2: PostgreSQL's two-byte integer, its host value a number. */
export const int2: Field<number, "int2"> = int2Descriptor

/** int4: PostgreSQL's four-byte integer, its host value a number. */
export const int4: Field<number, "int4"> = int4Descriptor

/** int8: PostgreSQL's eight-byte integer, its host value a bigint. */
export const int8: Field<bigint, "int8"> = int8Descriptor

/**
 * numeric: PostgreSQL's numeric of no typmod, every value numeric holds, NaN and the infinities among them, its host
 * value a Numeric: a field, a parameter, a declared function's argument or result or a domain's base of it passes each
 * value as it is (scalar/pg.ts).
 *
 * - `numeric(p, s)` is numeric with its typmod, precision and scale both declared, so every value a field of it holds
 *   has the digits its typmod states, under PostgreSQL's numerictypmodin rule: precision 1-numericMaxPrecision and scale
 *   numericMinScale-numericMaxScale (ir/carriers.ts), both integers, a scale larger than the precision permitted. Its
 *   host value follows its values: a bigint at scale 0, whose values are integers and never NaN, and a Numeric at any
 *   other scale.
 * - `numeric.within(digits, scale)` is numeric of no typmod within a computed numeric's bound, the type a stored field of
 *   a sum's or a mean's value is of, exactly.
 *
 * A malformed typmod from a JavaScript caller is CompileError MalformedDescription, thrown synchronously, the builders'
 * convention.
 */
export const numeric: NumericField = numericDescriptor

/** float4: PostgreSQL's single-precision float, its host value a number. */
export const float4: Field<number, "float4"> = float4Descriptor

/** float8: PostgreSQL's double-precision float, its host value a number. */
export const float8: Field<number, "float8"> = float8Descriptor

/** money: PostgreSQL's money, its host value a Money. */
export const money: MoneyField = moneyDescriptor

/** bool: PostgreSQL's boolean, its host value a boolean. */
export const bool: Field<boolean, "bool"> = boolDescriptor

/**
 * inet and cidr: PostgreSQL's network address types, an address with its network's mask and a network, each host value
 * the one text inet_out or cidr_out prints of it (scalar/values/net.ts Inet, Cidr), so '1.2.3.4/32' is the inet
 * '1.2.3.4'.
 */
export const inet: Field<Inet, "inet"> = inetDescriptor

/** cidr: a network, whose address has no bit set right of its mask (inet). */
export const cidr: Field<Cidr, "cidr"> = cidrDescriptor

/**
 * smallserial, serial, bigserial and uuidv7 are no fields but the refusal of one (scalar/minted.ts): grizzle mints no
 * ids, so a declaration that names one is a type error that names the model.
 */
export const smallserial: Refusal<typeof mintedRefusal> = minted
export const serial: Refusal<typeof mintedRefusal> = minted
export const bigserial: Refusal<typeof mintedRefusal> = minted
export const uuidv7: Refusal<typeof mintedRefusal> = minted

/** vector(1536): a model-agnostic pgvector field; the dimension count is an equality-only tag (scalar/vector.ts). */
export const vector: <const N extends number>(dimensions: N) => VectorField<N> = builder(
	"vector",
	[1, 1],
	vectorDescriptor
)

/**
 * domain(key, name, base[, predicate[, { proves }]]): PostgreSQL's DOMAIN, a type of its own over `base` under its
 * consumer's key, a unique symbol the declaring module holds: its CHECK the predicate, its host type the base's under
 * the key (core/brand.ts Marked), whose values only mintOf(key) makes on the host and the database checks on every
 * write; `proves` declares the facts the predicate implies.
 */
const domainOf = <
	const K extends symbol,
	const Name extends string,
	B extends FieldBase,
	Pr extends PredicateLike = Predicate,
	const Proved extends ReadonlyArray<keyof Facts> = readonly []
>(
	key: K,
	name: Name,
	base: B &
		NoWriting<B> &
		NotInstantBase<B> &
		UniqueKey<NoInfer<K>> &
		KeyApart<NoInfer<K>, B> &
		OneDomainName<NoInfer<Name>>,
	...stated: DomainStated<B, Pr, Proved>
): Domain<Name, B, K, Proved> => domainField<Name, B, Marked<Infer<B>, K>>(key, name, base, stated)

export const domain: DomainConstructor = builderOfStatedArity<typeof domainOf>(
	"domain",
	[3, 5],
	"Parameters of domain is never: its base's checks erase to never",
	domainOf
)

export { mintOf } from "#compiler/core/builder.ts"

/**
 * range(endpoint): PostgreSQL's range over the endpoint the admission core admitted, int4range, int8range or daterange,
 * its column converting endpoints into the endpoint's host type, of any width (scalar/range.ts rangeField);
 * range.fixed(endpoint, width), one whose every value is `width` wide (fixedRangeField).
 */
const anyWidthRange = <E extends RangeEndpointLike>(
	endpoint: E & Columned<Infer<E>> & NoWriting<E>,
	...extra: readonly []
): RangeField<Infer<E>, DomainOf<E>, RangeSqlOver[E["sql"]]> =>
	rangeField<Infer<E>, RangeSqlOver[E["sql"]]>(
		endpoint,
		() => rangeSqlFor<E["sql"]>(endpoint.sql),
		extra
	)

export const range: RangeConstructor = Object.assign(
	builder<typeof anyWidthRange>("range", [1, 1], anyWidthRange),
	{
		fixed: builder(
			"range.fixed",
			[2, 2],
			<E extends RangeEndpointLike>(
				endpoint: E & Columned<Infer<E>> & NoWriting<E>,
				width: RangeWidthOf<Infer<E>>,
				...extra: readonly []
			): FixedRangeField<Infer<E>, DomainOf<E>, RangeSqlOver[E["sql"]]> =>
				fixedRangeField<Infer<E>, RangeWidthOf<Infer<E>>, RangeSqlOver[E["sql"]]>(
					endpoint,
					width,
					() => rangeSqlFor<E["sql"]>(endpoint.sql),
					extra
				)
		)
	}
)

/**
 * closedId(roster[, subset]): a reference to the roster the admission core admitted, holding the subset of its handles
 * `subset` states or every one, its column the roster's codes read as those literal handles, as the admission held
 * them: an unrestricted closed id's the admitted roster's own handles, shared, a restricted one's its subset's, so a
 * field over a roster costs nothing per handle unless it restricts it (scalar/closed-id.ts closedIdField).
 */
export const closedId: ClosedIdConstructor = builder(
	"closedId",
	[1, 2],
	<C extends AnyRoster, const Stated extends ClosedIdStated<C> = readonly []>(
		roster: C,
		...subset: Stated
	): ClosedIdField<C, StatedHandles<C, Stated>> =>
		closedIdField<C, StatedHandles<C, Stated>>(roster, closedIdOf(roster, subset))
)

/**
 * variant(name, roster, arms[, checks]): a typed sum, one arm per handle of the subset of `roster`'s handles its arms
 * name, every handle or some, each a record of typed fields; a field of it holds one arm's handle under `tag` and that
 * arm's fields (schema/variant.ts variantField). The roster is a closed relation's, admitted as closedId's is, so its
 * codes, which are history, tag the arms, and its tag is a closed id of the arms' handles, as closedId(roster, { only })
 * is of its subset's: its column delivers those, and the variant's domain's CHECK refuses the code of any other handle.
 * `checks` states at most one predicate per arm with a field, over that arm's fields alone, part of the variant's own
 * type: the variant's domain's CHECK holds it under the arm's code, so every relation holding the variant holds it. An
 * arm's source, `V.arm(value, handle)`, is the query builders' (query/build/call.ts armRows), which this binding passes.
 */
export const variant: VariantConstructor = builder(
	"variant",
	[3, 4],
	<
		const Name extends string,
		C extends AnyRoster,
		const Arms extends Readonly<Record<string, ArmFields>>,
		const Checked extends ArmsWithFields<Arms> = never
	>(
		name: Name,
		roster: C,
		arms: Arms & ArmsAdmitted<C, Arms>,
		...checks: readonly [] | readonly [checks: ArmChecks<Name, Arms, Checked>]
	): VariantField<Name, C, Arms> => variantField<Name, C, Arms>(name, roster, arms, checks, armRows)
)

/**
 * bit(roster): a set over the roster the admission core admitted, its column PostgreSQL's bit(n), one bit per code the
 * roster has minted, read as the set of its codes' handles (schema/relation.ts bitField).
 */
export const bit: BitConstructor = builder(
	"bit",
	[1, 1],
	<C extends AnyRoster>(roster: C, ...extra: readonly []): BitField<C> => bitField<C>(roster, extra)
)

/** The Bit namespace: Bit.of, a set value, and the set algebra over set terms (BitApi). */
type BitNamespace = BitApi & {
	readonly of: <C extends AnyRoster, const H extends ReadonlyArray<HandleOf<C>>>(
		roster: C,
		handles: H & DistinctMembers<H>
	) => BitsValue<C>
}

/**
 * Bit.of(roster, handles): the set of `handles`, each a handle of `roster`, each once; a fresh Set, branded by the
 * roster, which every boundary that admits it copies. A JavaScript caller's handle outside the roster, or a repeat, is MalformedDescription.
 * Beside it, the set algebra over set terms of one roster (types/compute/compute.ts BitApi), the scalar catalogue's
 * members over the bit type.
 */
export const Bit: BitNamespace = Object.freeze<BitNamespace>({
	of: builder(
		"Bit.of",
		[2, 2],
		<C extends AnyRoster, const H extends ReadonlyArray<HandleOf<C>>>(
			roster: C,
			handles: H & DistinctMembers<H>,
			...extra: readonly []
		): BitsValue<C> => bitsOf<C>(roster, handles, extra)
	),
	union: builder<BitNamespace["union"]>("Bit.union", [2, 2], (a, b) => compute.union(a, b)),
	intersection: builder<BitNamespace["intersection"]>("Bit.intersection", [2, 2], (a, b) =>
		compute.intersection(a, b)
	),
	difference: builder<BitNamespace["difference"]>("Bit.difference", [2, 2], (a, b) =>
		compute.difference(a, b)
	),
	cardinality: builder<BitNamespace["cardinality"]>("Bit.cardinality", [1, 1], (a) =>
		compute.cardinality(a)
	),
	subset: builder<BitNamespace["subset"]>("Bit.subset", [2, 2], (a, b) => compute.subset(a, b)),
	disjoint: builder<BitNamespace["disjoint"]>("Bit.disjoint", [2, 2], (a, b) =>
		compute.disjoint(a, b)
	),
	singleton: builder<BitNamespace["singleton"]>("Bit.singleton", [1, 1], (id) =>
		compute.singleton(id)
	)
})

/**
 * generated(type, term): a field PostgreSQL writes from its row, of `type`, whose value is `term`; it stands in the
 * record relation.generated's callback returns (schema/relation.ts generatedField).
 */
export const generated: GeneratedConstructor = builder(
	"generated",
	[2, 2],
	<F extends FieldBase, T>(
		type: F & NoWriting<F>,
		term: T,
		...extra: readonly []
	): GeneratedField<F, OriginOfTerm<T>> => generatedField<F, OriginOfTerm<T>>(type, term, extra)
)

/**
 * searchDocument(configuration, [weight, text], ...): a generated field PostgreSQL parses from its row's texts under
 * `configuration`, one of pg_catalog's text search configurations, each text's positions labelled by its weight, A to
 * D, and the parts concatenated in their order: `setweight(to_tsvector(configuration, text), weight) || ...`, a
 * tsvector it stores and a GIN index serves the matches of. It stands in the record relation.generated's callback
 * returns, over the row's text fields; a query matches and ranks it with Search.matches, textRank and textRankCd.
 */
export const searchDocument: SearchDocumentConstructor = builder(
	"searchDocument",
	[2],
	<const C extends TextSearchConfiguration>(
		configuration: C,
		...parts: NonEmptyReadonlyArray<SearchPart>
	): GeneratedField<SearchDocumentField<C>> => {
		const descriptor = searchDescriptor(configuration)
		return generatedField<SearchDocumentField<C>>(
			descriptor,
			searchDocumentTerm(descriptor, parts),
			[]
		)
	}
)

/**
 * instant: microseconds since the Unix epoch on the database's clock, written only by the database: an insert stamps
 * its relation's clock from its scope's head, its unit's or its child's, and a reference holds a stored instant a
 * containment carries it to
 * (scalar/instant.ts, analysis/theory/instants.ts). Installed as natural's domain. A read delivers its values as
 * Instant, which `instant.stored`, a field of its type its caller writes, stores as it is, the database drawing
 * nothing (schema/relation.ts clockInstant).
 */
export const instant: InstantField = clockInstant(instantDescriptor)

/**
 * drawn(type): a value of `type`, natural or a domain over an integer type, grizzle draws from the nested arrays its
 * caller writes (schema/relation.ts drawnField); a consumer's domain under its key, drawn(C, key).
 */
export const drawn: DrawnConstructor = builder(
	"drawn",
	[1],
	<const F extends FieldBase>(
		type: F & NoWriting<F> & DrawnType<F>,
		...key: MintKey<F>
	): DrawnField<F> => drawnField<F>(type, key)
)

/**
 * place: a row's place in its group, its primary key's fields before it, a natural the insert that adds the row stamps
 * one past the group's greatest, 0 for its first; `place.by(field)` is the place whose stored rows a migration that adds
 * it numbers in `field`'s order (schema/relation.ts placeDescriptor, analysis/theory/instants.ts).
 */
export const place: PlaceDescriptor = placeDescriptor

/**
 * slot(type, slots(C, n)): a closed relation's key field of `type`, a closed id, whose codes are slots(C, n)'s slots, C
 * a closed relation whose key pairs with the key's first fields: each owner's slots are the codes 0 to its count n - 1,
 * so the relation's constant holds each owner's block after the blocks before it instead of the key's full product
 * (schema/relation.ts slotField).
 */
export const slot: SlotConstructor = builder(
	"slot",
	[2, 2],
	<
		F extends ClosedIdField<AnyRoster>,
		O extends AnyClosedRelation,
		const N extends NaturalFieldOf<O>
	>(
		type: F,
		slots: ClosedSlots<O, N>,
		...extra: readonly []
	): SlotField<F, ClosedSlots<O, N>> => slotField(type, slots, extra)
)

/**
 * accumulated(type, start): a field grizzle fills on the host, `start` at its axis's base (schema/relation.ts
 * accumulatedField); a consumer's domain under its key, accumulated(C, start, key).
 */
export const accumulated: AccumulatedConstructor = builder(
	"accumulated",
	[2],
	<const F extends FieldBase>(type: F, start: Infer<F>, ...key: MintKey<F>): AccumulatedField<F> =>
		accumulatedField<F>(type, start, key)
)
