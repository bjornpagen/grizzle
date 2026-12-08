import { Array as Arr, Option, Record as Rec } from "effect"
import type { AllenMask } from "#compiler/allen/mask.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import type { AmbientSession } from "#test/support/ambient.ts"
import type { IdentifierFeature } from "#test/support/kernel/dict.ts"
import type { StorageCarrier } from "#test/support/oracle/gen/domain.ts"
import {
	declaredParamType,
	scalarOfSpec,
	type SpelledValue
} from "#test/support/oracle/gen/domain.ts"
import type { CompareOp } from "#test/support/oracle/gen/ops.ts"
import type { Restorage } from "#test/support/oracle/gen/restorage.ts"
import type { Perturbation } from "#test/support/oracle/perturb.ts"

/**
 * The storage carriers the general draw declares a field of: every one but a set's, whose only comparison is equality
 * and whose algebra is the closed laws' (W3), a search document's, PostgreSQL's parse of its row's texts, and a
 * variant's, whose identity, order and arms test/pg/fields/variant holds to its own reference model, none of which the
 * public reference models.
 */
type DrawnCarrier = Exclude<
	StorageCarrier,
	"bits" | "bytes" | "sha256" | "date" | "rangeDate" | "tsvector" | "inet" | "cidr" | "variant"
>

/**
 * The field types the general draw declares, by the storage carrier each has (ir/scalar.ts StorageCarrier), so a
 * carrier added there without a kind fails the typecheck. Each is a public descriptor (build.ts) with the ScalarType the
 * schema compiler derives for it (generate.ts): integer, bigint, the wide numeric (gen/domain.ts wideNumericTypmod,
 * never a key), numeric(5,2), double precision, money, boolean, the generated bounded text, unbounded prose (str.regex("^.*$",
 * "su"), whose values come from the literal dictionary and include what array_out must quote), uuid, the handle of the
 * case's closed roster, smallint, real, a range over integer and over bigint, and a vector of three dimensions
 * (vector(3)), whose -0 components are its twin spellings. A field's recorded pick names an index of fieldKinds,
 * these kinds in this record's order, so a kind joins at the end and every kept pick keeps its kind. A set over a
 * roster is no drawn kind, and neither is bytes, which the reference's equality and order never read, nor inet and cidr,
 * whose values, order and containment test/pg/net holds to PostgreSQL's own, nor a digest, which the reference computes
 * none of (DrawnCarrier).
 */
const drawnKinds = {
	int4: ["int4"],
	int8: ["int8"],
	numeric: ["numeric", "fixed"],
	float8: ["float8"],
	money: ["money"],
	bool: ["bool"],
	text: ["text", "prose"],
	uuid: ["uuid"],
	code: ["handle"],
	int2: ["int2"],
	float4: ["float4"],
	range4: ["range4"],
	range8: ["range8"],
	vector: ["vector"]
} as const satisfies { readonly [C in DrawnCarrier]: Arr.NonEmptyReadonlyArray<string> }

type DrawnKind = (typeof drawnKinds)[DrawnCarrier][number]

const { int4: firstKinds, ...laterKinds } = drawnKinds

export const fieldKinds: Arr.NonEmptyReadonlyArray<DrawnKind> = [
	...firstKinds,
	...Arr.flatMap(Rec.values(laterKinds), (kinds): ReadonlyArray<DrawnKind> => kinds)
]

/**
 * A field's kind: a drawn one, or the domain Tick over bigint (domain("Tick", int8)), which only the gate of
 * its parameters adds to a relation. A gate adds a range field of the case's range kind where Allen relations or point
 * memberships are drawn.
 */
export type FieldKind = DrawnKind | "tick"

/** A kind a key may hold: one of keyKinds. */
export type KeyKind =
	| "int4"
	| "int8"
	| "fixed"
	| "bool"
	| "text"
	| "uuid"
	| "handle"
	| "float8"
	| "vector"

/**
 * The kinds a key may hold: every kind whose values a key constraint, the codec and the reference identify alike, each
 * value one form (a float's -0 is its 0, NaN equal to itself, a vector's components finite with the one zero) or coerced
 * to one by the column's typmod. A relation's
 * first field picks its kind here by its recorded pick, so a kind joins at the end and every kept pick keeps its kind.
 */
export const keyKinds: Arr.NonEmptyReadonlyArray<KeyKind> = [
	"int4",
	"int8",
	"fixed",
	"bool",
	"text",
	"uuid",
	"handle",
	"float8",
	"vector"
]

export interface ProgramField {
	readonly name: string
	readonly kind: FieldKind
	readonly type: ScalarType
}

export interface Stored {
	readonly kind: "stored"
	readonly name: string
	readonly fields: Arr.NonEmptyReadonlyArray<ProgramField>
	readonly primaryKey: Arr.NonEmptyReadonlyArray<ProgramField>
	/** key(...) statements beside the primary key. */
	readonly candidates: ReadonlyArray<Arr.NonEmptyReadonlyArray<ProgramField>>
}

/** The case's closed roster, matchable as a relation of its handles under the field `id`. */
export interface CaseRoster {
	readonly kind: "roster"
	readonly name: string
	readonly handles: Arr.NonEmptyReadonlyArray<string>
	readonly id: ProgramField
}

/**
 * A relation-valued parameter: its name, the stored relation whose heading it takes (r.relation(name, R)), and the rows
 * the read binds, facts of that relation.
 */
export interface RelationParam {
	readonly name: string
	readonly relation: Stored
	readonly rows: ReadonlyArray<ProgramFact>
}

/**
 * How an imported query's parameter is bound by Query.bind: to a variable of the importing rule bound by an earlier
 * match, or to a parameter of the importing read.
 */
export interface ImportBind {
	readonly param: Param
	readonly to:
		| { readonly kind: "var"; readonly var: Var }
		| { readonly kind: "param"; readonly param: Param }
}

/**
 * An earlier read's query matched as a source: that read's root, its attachments kept or dropped as drawn, delivered as
 * a set, its heading each head variable's field under its head key, and every one of its parameters bound. Either way
 * the import reads only its root's rows: an attachment delivers children to a read's rows, never rows to a match.
 */
export interface Imported {
	readonly kind: "import"
	readonly read: number
	readonly query: ProgramQuery<never>
	readonly fields: Arr.NonEmptyReadonlyArray<ProgramField>
	readonly binds: ReadonlyArray<ImportBind>
}

/** An interior stage of the rule (r.interior), its heading its head variables' fields under their head keys. */
export interface Interior {
	readonly kind: "interior"
	readonly rule: Rule<never>
	readonly fields: Arr.NonEmptyReadonlyArray<ProgramField>
}

/** A relation-valued parameter matched as a source, under its relation's fields. */
export interface RelationSource {
	readonly kind: "relation param"
	readonly param: RelationParam
	readonly fields: Arr.NonEmptyReadonlyArray<ProgramField>
}

/**
 * The transitive closure of one relation's edges from field `from` to field `to`, each edge kept only where from < to
 * (so the closure is acyclic): query(S).recursive(name, ...), its heading src and dst of from's kind and type.
 */
export interface Closure {
	readonly kind: "closure"
	readonly name: string
	readonly edge: Stored
	readonly from: ProgramField
	readonly to: ProgramField
	readonly fields: readonly [ProgramField, ProgramField]
}

export type DerivedSource = Imported | Interior | RelationSource | Closure

export type ProgramSource = Stored | CaseRoster | DerivedSource

export const sourceFields = (source: ProgramSource): Arr.NonEmptyReadonlyArray<ProgramField> => {
	switch (source.kind) {
		case "stored":
			return source.fields
		case "roster":
			return [source.id]
		case "import":
		case "interior":
		case "relation param":
		case "closure":
			return source.fields
	}
}

/** How the names of a schema and its queries were drawn (kernel/dict.ts), for the suite's features. */
export type NameKind = IdentifierFeature | "fallback"

export interface ProgramSchema {
	readonly relations: Arr.NonEmptyReadonlyArray<Stored>
	readonly roster: CaseRoster
	readonly nameKinds: ReadonlySet<NameKind>
}

/** A fact's values: one literal per field, in field order, as the reference reads them and a relation parameter binds. */
export type ProgramFact = ReadonlyArray<TypedLiteral>

/**
 * A stored fact: one value per field, in field order, each in the input spelling the case drew (gen/domain.ts
 * SpelledValue). Facts of one relation are distinct at every key by native equality; a fact holding a twin spelling is
 * stored by a direct SQL writer (pg/oracle/public/run.ts), since db.apply stores every value in its one form, so 1.0
 * and 1.00 meet in one column.
 */
export type StoredFact = ReadonlyArray<SpelledValue>

/** A stored fact's values. */
export const storedFactValues = (fact: StoredFact): ProgramFact => Arr.map(fact, (v) => v.literal)

/**
 * A variable, typed by the field it was minted from, its id unique in its case: every read's, an imported query's
 * included, so a map by id across a read and the queries it imports names one variable per id.
 */
export interface Var {
	readonly id: number
	readonly field: ProgramField
}

/**
 * How a parameter is declared: with its compared field's base descriptor (declaredParamType), or with the field's own
 * descriptor, a domain's or a typmod's.
 */
export type ParamDeclaration =
	| { readonly kind: "base" }
	| { readonly kind: "field"; readonly field: ProgramField }

/**
 * A parameter: its name, unique in the case, the type it is bound as (a compared field's base for a base declaration,
 * the field's own type for a field declaration), the value the read binds, and how it is declared.
 */
export interface Param {
	readonly name: string
	readonly type: ScalarType
	readonly value: TypedLiteral
	readonly declaration: ParamDeclaration
}

/** A column of a heading: a head key and its type. */
export interface Column {
	readonly name: string
	readonly type: ScalarType
}

/** A column of the parent's heading, which a child query reads where it binds a field. */
export interface ParentColumn {
	readonly kind: "parent"
	readonly column: Column
}

/**
 * What a binding or a comparison's right side holds. `P` is ParentColumn in an attachment's child and never elsewhere.
 */
export type Operand<P> =
	| { readonly kind: "var"; readonly var: Var }
	| { readonly kind: "literal"; readonly literal: TypedLiteral }
	| { readonly kind: "param"; readonly param: Param }
	| P

/** A field bound in a match; a field the match leaves out is existential. */
export interface Binding<P> {
	readonly field: ProgramField
	readonly operand: Operand<P>
}

export interface Match<P> {
	readonly source: ProgramSource
	readonly bindings: Arr.NonEmptyReadonlyArray<Binding<P>>
}

export interface Comparison {
	readonly op: CompareOp
	readonly left: Var
	readonly right: Operand<never>
}

/**
 * r.not(source, bindings): no fact of the source agrees with the variables. The source is a stored relation, or an
 * earlier read's query, its attachments dropped, every parameter of it bound to a variable an earlier match binds, so
 * the negation is correlated with the rule's own bindings.
 */
export interface Negation {
	readonly source: Stored | Imported
	readonly bindings: Arr.NonEmptyReadonlyArray<{ readonly field: ProgramField; readonly var: Var }>
}

/** r.between(left, low, high): low <= left <= high. */
export interface Between {
	readonly left: Var
	readonly low: Operand<never>
	readonly high: Operand<never>
}

/** r.in(left, values): left equals one of the values; of no value, it holds of no row. */
export interface InSet {
	readonly left: Var
	readonly values: ReadonlyArray<TypedLiteral>
}

/** r.allen(left, mask, right) over two range variables: their Allen relation is one the mask holds. */
export interface AllenAtom {
	readonly left: Var
	readonly mask: AllenMask
	readonly right: Var
}

/**
 * r.pointIn(point, range): the point lies in the half-open range; the point is of the range's endpoint type.
 * r.pointIn takes a term first, so the point is a variable of the range's endpoint type, never a literal or a parameter.
 */
export interface PointIn {
	readonly point: Var
	readonly range: Var
}

/**
 * r.and([...]) or r.or([...]) over comparisons: every one holds, or at least one does. Of no comparison, r.and([]) is
 * the constant true, which holds of every row, and r.or([]) the constant false, which holds of none.
 */
export interface Connective {
	readonly kind: "and" | "or"
	readonly args: ReadonlyArray<Comparison>
}

/** The endpoint type of a range variable: integer for a range over integer, bigint for one over bigint. */
export const endpointType = (range: Var): ScalarType =>
	range.field.type.carrier === "range8"
		? scalarOfSpec({ carrier: "int8" })
		: scalarOfSpec({ carrier: "int4" })

export const aggregateFns = ["count", "sum", "mean", "min", "max"] as const
export type AggregateFn = (typeof aggregateFns)[number]

/**
 * The padding of one numeric variable (int4, int8, numeric, numeric(5,2) or Tick) at display scale `scale`, past the
 * least scale of every value the variable holds: within paddingBounds, Num.numeric(Type.cast(v,
 * numeric(1000, scale))), its value at that display scale, which only a reading of the display scale tells from the
 * variable; elsewhere Num.numeric(v), since a typmod's cast is defined only where the value fits, which the guard
 * Num.within(v, low, high) proves.
 */
export interface Padding {
	readonly arg: Var
	readonly scale: number
}

const numericLiteral = (text: string): TypedLiteral => ({
	kind: "numeric",
	value: Numeric.of(text)
})

/** The bounds within which a padding casts its variable, -100 and 100, as literals of the variable's base. */
export const paddingBounds = (type: ScalarType): readonly [TypedLiteral, TypedLiteral] =>
	baseOf(type).carrier === "numeric"
		? [numericLiteral("-100"), numericLiteral("100")]
		: [
				{ kind: "int", value: -100n },
				{ kind: "int", value: 100n }
			]

/** The bounds within which a power is computed, 0 and 100: its base nonnegative and its result within numeric's digits. */
export const powerBounds: readonly [TypedLiteral, TypedLiteral] = [
	numericLiteral("0"),
	numericLiteral("100")
]

/** What a square root or a power is where its guard does not hold: zero. */
export const unguarded: TypedLiteral = numericLiteral("0")

/**
 * What an aggregate or a display-scale reading reads: a variable itself, or its padding. A reading's variable is a wide
 * numeric and a padding a computed numeric, so a reading's operand is always a numeric.
 */
export type ArgTerm =
	| { readonly kind: "var"; readonly var: Var }
	| { readonly kind: "padded"; readonly padding: Padding }

/**
 * A scalar term over one numeric variable (int4, int8, numeric, numeric(5,2) or Tick): Type.base(v), a domain's
 * base value and identity elsewhere; Num.numeric(v); Logic.cond(r.<op>(v, than), v, otherwise); a
 * padding; or one of the readings PostgreSQL defines over a numeric's display scale (registry.ts "displayScale"), each
 * a computed numeric, over a wide numeric variable or a padding: Num.div(a, divisor), a quotient by a nonzero literal;
 * the square root of a nonnegative value, Logic.when(Num.nonnegative(a), (a) => Num.sqrt(a), unguarded); and
 * a power of a value within powerBounds, Logic.when(Num.within(a, low, high), (a) => Num.power(a, exponent),
 * unguarded).
 */
export type ComputedTerm =
	| { readonly kind: "base"; readonly arg: Var }
	| { readonly kind: "cast numeric"; readonly arg: Var }
	| {
			readonly kind: "cond"
			readonly arg: Var
			readonly op: CompareOp
			readonly than: TypedLiteral
			readonly otherwise: TypedLiteral
	  }
	| { readonly kind: "padded"; readonly padding: Padding }
	| { readonly kind: "div"; readonly dividend: ArgTerm; readonly divisor: TypedLiteral }
	| { readonly kind: "sqrt"; readonly radicand: ArgTerm }
	| { readonly kind: "power"; readonly base: ArgTerm; readonly exponent: TypedLiteral }

/** The field kinds a head literal takes, a JavaScript value: a number, a bigint, a string or a boolean. */
export const literalKinds = ["int4", "int8", "text", "bool"] as const
export type LiteralKind = (typeof literalKinds)[number]

/**
 * A head key: a variable, an aggregate over the rule's distinct complete bindings, a scalar term, which keys an
 * aggregate's groups beside its variables, or a JavaScript value, typed as the checker types a literal that meets no
 * term (a union's arms state one each, to tell their rows apart).
 */
export type HeadItem =
	| { readonly kind: "var"; readonly name: string; readonly var: Var }
	| { readonly kind: "count"; readonly name: string; readonly type: ScalarType }
	| {
			readonly kind: "fold"
			readonly name: string
			readonly fn: Exclude<AggregateFn, "count">
			readonly arg: ArgTerm
			readonly type: ScalarType
	  }
	| {
			readonly kind: "computed"
			readonly name: string
			readonly term: ComputedTerm
			readonly type: ScalarType
	  }
	| {
			readonly kind: "literal"
			readonly name: string
			readonly literal: TypedLiteral
			readonly type: ScalarType
	  }

export interface Rule<P> {
	readonly matches: Arr.NonEmptyReadonlyArray<Match<P>>
	readonly where: ReadonlyArray<Comparison>
	readonly between: ReadonlyArray<Between>
	readonly inSets: ReadonlyArray<InSet>
	readonly allens: ReadonlyArray<AllenAtom>
	readonly pointIns: ReadonlyArray<PointIn>
	readonly connectives: ReadonlyArray<Connective>
	readonly negations: ReadonlyArray<Negation>
	readonly head: ReadonlyArray<HeadItem>
}

/**
 * Whether a rule filters its bindings by anything but its matches: a comparison, a range, a set, an Allen atom, a
 * point membership or a connective, even r.and([]), which holds of every row. The delivery proofs read it where they read
 * "no comparison".
 */
export const hasFilter = <P>(rule: Rule<P>): boolean =>
	rule.where.length > 0 ||
	rule.between.length > 0 ||
	rule.inSets.length > 0 ||
	rule.allens.length > 0 ||
	rule.pointIns.length > 0 ||
	rule.connectives.length > 0

export const isAggregate = <P>(rule: Rule<P>): boolean =>
	Arr.some(rule.head, (h) => h.kind === "count" || h.kind === "fold")

export interface OrderKey {
	readonly column: Column
	readonly dir: Direction
}

/**
 * A set, or the first k rows of a take's order: .orderBy(...).take(k), whose stated order names every column of the
 * heading or every one but one (takeOrder).
 */
export type ProgramBound =
	| { readonly kind: "set" }
	| {
			readonly kind: "take"
			readonly order: Arr.NonEmptyReadonlyArray<OrderKey>
			readonly k: number
	  }

/**
 * The total order a take ranks its rows by and delivers them in: its stated keys, then each column of the heading they
 * leave out, ascending, in heading order. A stated order leaves out at most one column, so whatever key of the rows
 * grizzle completes it by (check/order.ts), the completion appends that column, ascending, or nothing where the stated
 * keys already order the rows totally: the column left out breaks every tie the stated keys leave.
 */
export const takeOrder = (
	heading: ReadonlyArray<Column>,
	bound: Extract<ProgramBound, { readonly kind: "take" }>
): Arr.NonEmptyReadonlyArray<OrderKey> => [
	...bound.order,
	...Arr.flatMap(heading, (column): ReadonlyArray<OrderKey> =>
		Arr.some(bound.order, (k) => k.column.name === column.name) ? [] : [{ column, dir: "asc" }]
	)
]

/** Arms of one heading, bounded, named or not (.named(name) after the bound), then attached to. */
export interface ProgramQuery<P> {
	readonly heading: ReadonlyArray<Column>
	readonly arms: Arr.NonEmptyReadonlyArray<Rule<P>>
	readonly bound: ProgramBound
	readonly stage: { readonly kind: "unnamed" } | { readonly kind: "named"; readonly name: string }
	readonly attachments: ReadonlyArray<Attachment>
}

/**
 * How an attachment states its children are delivered, attach's third argument: every child as an array, at most one
 * as an Option, or exactly one as the child itself. An attachment states only a delivery the language proves of its
 * child (delivery.ts).
 */
export type StatedDelivery =
	| { readonly kind: "array" }
	| { readonly kind: "option" }
	| { readonly kind: "one" }

/**
 * An attachment: its child binds at least one parent column in a match, since the language refuses an attachment
 * correlated with nothing (AttachedParentUnbound); the generator attaches only where it can bind one.
 */
export interface Attachment {
	readonly name: string
	readonly child: ProgramQuery<ParentColumn>
	readonly delivery: StatedDelivery
}

/**
 * How the root is delivered past its bound: as its rows are, in its take's order or as a set where it takes none, or
 * under a final orderBy, total over its heading, and then also paged.
 */
export type Delivery =
	| { readonly kind: "set" }
	| {
			readonly kind: "ordered"
			readonly order: Arr.NonEmptyReadonlyArray<OrderKey>
			readonly pageSize: number
	  }

export interface Root extends ProgramQuery<never> {
	readonly delivery: Delivery
}

/**
 * The order a root's rows arrive in: its final orderBy's, else the order its take ranks by (takeOrder), as a query that
 * ends in `.orderBy(...).take(k)` is delivered; none for a set.
 */
export const deliveredOrder = (root: Root): Option.Option<Arr.NonEmptyReadonlyArray<OrderKey>> => {
	if (root.delivery.kind === "ordered") {
		return Option.some(root.delivery.order)
	}
	return root.bound.kind === "take"
		? Option.some(takeOrder(root.heading, root.bound))
		: Option.none()
}

/**
 * A refusal the read provokes besides its answer, at the public boundary: a parameter of the wrong host type (encode),
 * a window size that is no safe integer of at least 1 (page size), or an anchor key of another length than its order's
 * (anchor). Each must be its typed error, and the read after it must answer as before.
 */
export type Probe =
	| { readonly kind: "none" }
	| { readonly kind: "encode"; readonly param: Param }
	| { readonly kind: "page size"; readonly size: number }
	| { readonly kind: "anchor" }

/**
 * A heterogeneous union at the root: arms of more than one head key set, each arm in the heading group of its key set,
 * the groups in the order their first arm appears, every arm stating the discriminant, a head key bound to a literal in
 * every arm whose literals tell the groups apart (check/checker.ts MissingDiscriminant). It is delivered as a set:
 * nothing attaches to it, which the language refuses ("an attached heterogeneous union"), and it reads no parameter.
 */
export interface MixedRoot {
	/** Each group's heading: the head columns its arms find, in their head's order. */
	readonly groups: Arr.NonEmptyReadonlyArray<ReadonlyArray<Column>>
	/** The arms in the order the query states them, each in its group. */
	readonly arms: Arr.NonEmptyReadonlyArray<{ readonly group: number; readonly rule: Rule<never> }>
	readonly discriminant: Arr.NonEmptyReadonlyArray<string>
}

export type ProgramRead =
	| {
			readonly kind: "query"
			readonly query: Root
			readonly params: ReadonlyArray<Param>
			/** The relation-valued parameters its root's matches read. */
			readonly relations: ReadonlyArray<RelationParam>
			readonly probe: Probe
	  }
	| { readonly kind: "mixed"; readonly root: MixedRoot }
	| {
			readonly kind: "key"
			readonly relation: Stored
			readonly key: Arr.NonEmptyReadonlyArray<ProgramField>
			readonly candidate: boolean
			readonly values: Arr.NonEmptyReadonlyArray<TypedLiteral>
	  }
	| { readonly kind: "handle"; readonly handle: string }

/**
 * The program language of the public-boundary differential: what an application writes against grizzle's public API,
 * held as a value.
 *
 * A case is a schema, the facts its relations hold, the planner settings one side runs under, and reads. A read is a
 * query or a keyed lookup. A query is the builder's language: rules of matches, comparisons, negations and a head; arms
 * of one heading; an ordered take; attachments of correlated child queries, nested once; and a final order the root may
 * be delivered and paged in. Two interpretations read the same value, which is the point of the suite:
 *
 * - build.ts calls the public builders, whose Descriptions grizzle checks, lowers, runs and decodes;
 * - meaning.ts translates the program to IR by its own rules, for the reference evaluator, never through grizzle's
 *   checker.
 *
 * So a builder or checker that mistranslates (records `lt` as `gt`, binds the wrong field, groups by the wrong
 * columns) and an adapter that assembles results wrongly (stitches children by spelling, decodes a value wrongly,
 * wraps get's row wrongly) both meet an independent answer.
 *
 * The representation holds only programs the language admits: a parent column can occur only in an attachment's child
 * (ProgramQuery<ParentColumn>, never the root's ProgramQuery<never>), a negation binds variables only, a comparison's left side is a
 * variable, a match binds at least one field, an ordered delivery and its page size exist together, and a refusal
 * probe carries what it needs (a parameter to mistype, an ordered root to page).
 *
 * Besides stored relations and the roster, a root rule's later matches may read a derived source: an earlier read's
 * query imported through Query.bind, an interior stage of the rule (r.interior), a relation-valued parameter
 * (r.relation) or an acyclic closure (query(S).recursive); a rule filters by comparisons, ranges (r.between), sets
 * (r.in), Allen relations (r.allen) and point memberships (r.pointIn); a head may hold scalar terms; and a query may
 * be named (Query.named).
 */
export interface ProgramCase {
	readonly schema: ProgramSchema
	readonly facts: ReadonlyMap<string, ReadonlyArray<StoredFact>>
	/** The planner settings one side of every read runs under (perturb.ts): plan diversity without large data. */
	readonly perturbation: Perturbation
	/** The defaults the case's installation's owner sessions start under (test/support/ambient.ts). */
	readonly ambient: AmbientSession
	/**
	 * How the case's second reading stores its facts (gen/restorage.ts): every read of it is read again over its facts
	 * stored otherwise, through a fresh load, and must answer exactly as it first did.
	 */
	readonly restorage: Restorage
	readonly reads: Arr.NonEmptyReadonlyArray<ProgramRead>
}

/**
 * The field kinds a constructed read binds a parameter at: each value of them one form, met by plain equality, and each
 * one the reference compares (a handle's code values it does not).
 */
export const plainKinds: ReadonlySet<FieldKind> = new Set<FieldKind>([
	"int4",
	"int8",
	"bool",
	"text",
	"uuid"
])

/**
 * A read a suite constructs to reach a requirement its drawn cases seldom meet: `stored`'s facts whose `bound` fields
 * are each a parameter bound to the value beside it, declared with the field's base as the generator declares a bound
 * parameter (declaredParamType), every other field in the head under its own name. A read binding a key whole delivers
 * at most one row, and one binding fields no key is within selects by their correlation.
 */
export const boundRead = (
	stored: Stored,
	bound: ReadonlyMap<string, TypedLiteral>
): Extract<ProgramRead, { readonly kind: "query" }> => {
	const params = Arr.map(
		Arr.flatMap(stored.fields, (field): ReadonlyArray<readonly [ProgramField, TypedLiteral]> =>
			Option.match(Option.fromNullishOr(bound.get(field.name)), {
				onNone: () => [],
				onSome: (value): ReadonlyArray<readonly [ProgramField, TypedLiteral]> => [[field, value]]
			})
		),
		([field, value], at): readonly [string, Param] => [
			field.name,
			{
				name: `p0_${at}`,
				type: declaredParamType(field.type),
				value,
				declaration: { kind: "base" }
			}
		]
	)
	const byField = new Map(params)
	const bindings = Arr.map(stored.fields, (field, id): Binding<never> => {
		const param = byField.get(field.name)
		return param === undefined
			? { field, operand: { kind: "var", var: { id, field } } }
			: { field, operand: { kind: "param", param } }
	})
	const free = Arr.flatMap(stored.fields, (field, id): ReadonlyArray<Var> =>
		byField.has(field.name) ? [] : [{ id, field }]
	)
	return {
		kind: "query",
		query: {
			heading: Arr.map(free, (v): Column => ({ name: v.field.name, type: v.field.type })),
			arms: [
				{
					matches: [{ source: stored, bindings }],
					where: [],
					between: [],
					inSets: [],
					allens: [],
					pointIns: [],
					connectives: [],
					negations: [],
					head: Arr.map(free, (v): HeadItem => ({ kind: "var", name: v.field.name, var: v }))
				}
			],
			bound: { kind: "set" },
			stage: { kind: "unnamed" },
			attachments: [],
			delivery: { kind: "set" }
		},
		params: Arr.map(params, ([, param]) => param),
		relations: [],
		probe: { kind: "none" }
	}
}
