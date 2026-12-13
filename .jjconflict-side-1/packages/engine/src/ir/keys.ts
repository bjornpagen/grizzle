import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { type FieldName, grizzleFieldName } from "#compiler/core/field-name.ts"
import type { ExprId, LawId, NodeId, OccurrenceId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type EvidenceContext,
	type Grounds,
	type Premise,
	premiseText,
	strongest
} from "#compiler/ir/evidence.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { DeclaredKey, HeadingColumn, KeySet } from "#compiler/ir/rel.ts"

/**
 * Keys as proofs.
 *
 * A key is a proof kept as a runtime value: the columns it is, the premises it rests on, the validity context those hold
 * in, and its derivation, built only by the constructors below, one per inference rule. The logical analysis
 * (logical/props.ts) is the search that finds them; a small kernel independent of it (test/support/keys/kernel.ts)
 * re-checks every derivation the compiler emits, in tests, by reading each rule's side condition off the DAG alone.
 *
 * A node states dependencies over its attributes: its heading, and the hidden attributes of its rows it does not
 * deliver, each an attribute of an input it reads, named by where it comes from (hiddenAttribute): `from` determines
 * `to`, by one rule. So a node embeds its inputs' dependencies whole, renamed, never a projection of them onto its
 * heading, which can need exponentially many dependencies: whether some columns determine others at a node is one
 * closure. A derivation that some attributes determine others at a node (an Implication) is the dependencies applied
 * in order, each one's determinants known by then. A key is a set of heading columns that determines the whole heading
 * of a node whose rows are distinct tuples of it (one heading group), or a proved key of a node of several heading
 * groups; a hidden attribute is never in a key.
 *
 * A key is over classes of equal columns. Columns equal in every row of a node, each determining the other, are one
 * class, and its first column in heading order is the class's representative. A minimal key holds at most one column of
 * a class, and putting another column of that class in its place gives another minimal key; so a proof states its key
 * by the representatives and lists, as its members, every other column of their classes with the derivation that it
 * determines the key column it stands for. k pairs of equal columns are one key, not 2^k.
 *
 * The rules:
 * - a declared key determines the row (a stored relation's primary key or key(), a Delta's, a view's inherited key),
 *   and a view's alternative columns and the key fields they stand for determine each other, beside the fields of
 *   the factors before theirs they need;
 * - a fixed column is determined by nothing (a filter's equality with a value fixed per evaluation, a closed column of
 *   one value, a take's correlation, an attachment's correlation);
 * - equal columns determine each other (a filter's equality, a region's equality or shared column, a correlated copy,
 *   a view's key column and a column its definition makes equal to it, two union columns every arm makes equal, two
 *   closed columns holding one value in every fact, a region's variable bound to a column its lateral source fixes to
 *   a region column's value, and that column's variable);
 * - a correlated variable follows from the variables its expression reads;
 * - a match determines what it binds from its source's dependency;
 * - a stored generated field is determined by the fields its generation reads, at a Base over its relation, where none
 *   of them is a float (GeneratedRead);
 * - a projection closes over its input, its computed and constant outputs included;
 * - a group key determines the group, and a group keeps its input's dependencies among its key;
 * - a node keeping its input's rows keeps its input's dependencies;
 * - a semi-join keeps its right side's dependencies among its paired columns, each at the left columns paired with it
 *   (a left column paired with one its right side fixes is fixed);
 * - at most one row: nothing determines the row (a context, a closed relation of at most one fact, a take(1), a nearest
 *   one, a false conjunct);
 * - a closed column distinct across its facts determines the fact;
 * - a produced fact is determined by its input's carried key, and the produced range when there may be several;
 * - a window's input row determines its value, and a row number within its partition, with the partition, the row;
 * - a union column every arm fixes alike is fixed, two union columns equal in every arm are equal, a union keeps what
 *   every arm proves where a discriminant tells any two arms apart, and what every arm derives from determinants that
 *   tell every two arms apart (separated): two rows of one arm agree as the arm's do, and two of two arms never agree
 *   on them.
 *
 * Two union columns are equal in every row only when they are equal in every row of every arm: that one determines
 * the other in every arm is not enough, since the arms may map one column's value to different values of the other. So
 * each arm's derivation that they are equal steps by equalities alone, from one column to the other: an equal
 * dependency of the arm, two outputs of a projection copying one input column or columns its input derives equal so,
 * a kept input's columns its input derives equal so, or a group's key columns its input derives equal so, every
 * group's key values being one input row's.
 */

/**
 * The name a node gives an attribute of its input it does not deliver under a name of its own: `scope` (the input's
 * label, or a region's occurrence) and the attribute. A projection, a group and a produce keep their input's hidden
 * attributes under their names, rows being their input's; a region names every source attribute it does not bind by its
 * occurrence, since two occurrences of one source are two rows. No declared name holds the separator.
 */
export const hiddenAttribute = (scope: string, attribute: FieldName): FieldName =>
	grizzleFieldName(`${scope}\u0000${attribute}`)

/**
 * The attribute a filter holds the value of its conjunct `expr` at, where the conjunct equates two values fixed per
 * evaluation (FixedWitness `equalValues`): a hidden attribute of no input's, the value both name.
 */
export const equalValuesAttribute = (expr: ExprId): FieldName => grizzleFieldName(`\u0000=${expr}`)

/** Whether an attribute is hidden: no column of a heading, an input's attribute a node holds without delivering it. */
export const isHidden = (attribute: FieldName): boolean => attribute.includes("\u0000")

/**
 * What fixes a column per evaluation. A filter's conjunct `u = v` of two values fixed per evaluation, neither reading its
 * input, fixes its value attribute (equalValuesAttribute) to each `operand` (`equalValues`): wherever the filter has a
 * row the two are one value, which the attribute holds.
 */
export type FixedWitness =
	| { readonly kind: "conjunct"; readonly expr: ExprId }
	| { readonly kind: "closedValue" }
	| { readonly kind: "correlation"; readonly index: number }
	| { readonly kind: "attachCorrelation"; readonly attach: NodeId; readonly index: number }
	| { readonly kind: "equalValues"; readonly expr: ExprId; readonly operand: 0 | 1 }

/**
 * What makes two columns equal. Two columns of a union are equal by `arms`: each arm's derivation, by equalities
 * alone, from the first to the second. Two columns of a closed relation are equal by `closedColumns` when every fact
 * holds one value in both. A region's variable bound to a column its lateral source fixes to a region column's value
 * equals that column's variable by `lateralFixed`: the occurrence, the source column, and the source's derivation from
 * nothing that fixes it, whose first step naming its value names the region column. Two outputs of a projection are
 * equal by `sameValue` when they compute one value (ir/expr.ts ExprValues), however each spells it. Two attributes of a
 * node are equal by `fixedAlike` when each is fixed to one value: the first's derivation from nothing naming it, then
 * the second's (logical/props.ts ValueClasses).
 */
export type EqualWitness =
	| { readonly kind: "conjunct"; readonly expr: ExprId }
	| { readonly kind: "regionEquality"; readonly index: number }
	| { readonly kind: "sharedColumn"; readonly occurrence: OccurrenceId; readonly column: FieldName }
	| { readonly kind: "correlatedCopy"; readonly index: number }
	| { readonly kind: "viewMember" }
	| { readonly kind: "arms"; readonly arms: NonEmptyReadonlyArray<ArmEquality> }
	| { readonly kind: "closedColumns" }
	| { readonly kind: "sameValue" }
	| { readonly kind: "fixedAlike"; readonly fixed: LiteralFixes }
	| {
			readonly kind: "lateralFixed"
			readonly occurrence: OccurrenceId
			readonly column: FieldName
			readonly fixed: Implication
	  }

/**
 * Why a node has at most one row: among the rest, a call of a split that returns one row or none at its arguments
 * (`partialSplit`, ir/rel.ts CallNumbering `one`, r.rest), which holds of each evaluation, so by its arguments wherever it
 * runs.
 */
export type AtMostOneWitness =
	| { readonly kind: "context" }
	| { readonly kind: "row" }
	| { readonly kind: "singleFact" }
	| { readonly kind: "partialSplit" }
	| { readonly kind: "takeOne" }
	| { readonly kind: "nearestOne" }
	| { readonly kind: "falseConjunct"; readonly expr: ExprId }

/** The inference rule a dependency is an instance of, with what its side condition reads. */
export type Rule =
	| {
			readonly rule: "declared"
			readonly premises: ReadonlyArray<Premise>
			readonly context: EvidenceContext
	  }
	| {
			readonly rule: "contained"
			readonly premises: ReadonlyArray<Premise>
			readonly context: EvidenceContext
	  }
	| { readonly rule: "fixed"; readonly witness: FixedWitness }
	| { readonly rule: "equal"; readonly witness: EqualWitness }
	| { readonly rule: "correlated"; readonly index: number }
	| { readonly rule: "match"; readonly occurrence: OccurrenceId; readonly source: Implication }
	| { readonly rule: "generated"; readonly source: GenerationSource }
	| { readonly rule: "projection"; readonly input: Implication }
	| { readonly rule: "group" }
	| { readonly rule: "grouped"; readonly input: Implication }
	| { readonly rule: "kept"; readonly input: Implication }
	| { readonly rule: "intersected"; readonly input: Implication }
	| { readonly rule: "paired"; readonly input: Implication }
	| { readonly rule: "atMostOne"; readonly witness: AtMostOneWitness }
	| { readonly rule: "distinct" }
	| { readonly rule: "produced"; readonly input: KeyProof }
	| { readonly rule: "ranked" }
	| { readonly rule: "marked" }
	| { readonly rule: "numbered" }
	| { readonly rule: "agreed"; readonly arms: NonEmptyReadonlyArray<Implication> }
	| { readonly rule: "unionKey"; readonly proof: KeyProof }
	| {
			readonly rule: "separated"
			readonly arms: NonEmptyReadonlyArray<Implication>
			readonly separations: ReadonlyArray<LiteralSeparation>
	  }
	| {
			readonly rule: "viewAlternative"
			readonly premises: ReadonlyArray<Premise>
			readonly context: EvidenceContext
	  }

/**
 * What makes a generated field its generation's value in every row: PostgreSQL, which computes a STORED generated
 * column from its row whenever it writes the row and on whose computation no proof rests beyond the row itself
 * (`stored`); or the row CHECK `field = expr` its relation's primary key's law installs beside its PRIMARY KEY over a
 * key generation, a column grizzle writes (ir/law.ts FieldWriting keyGenerated, laws/model/plan.ts keyGenerationCheck),
 * immediate as every CHECK is, which a proof resting on the generation names by that law (`keyGeneration`).
 */
export type GenerationSource =
	| { readonly kind: "stored" }
	| { readonly kind: "keyGeneration"; readonly law: LawId }

/**
 * A generated field of a relation and the fields its generation reads, in the order it first reads them, which
 * determine it in every row: decided once where the checked schema types the relation (analysis/schema.ts
 * generatedReadsOf), and stamped on every Base over the relation (rel.ts StoredBase), which states the dependency
 * (generationDetermines), resting on what holds the field to its generation (`source`, GenerationSource). The
 * generation is an immutable expression of the row's written fields and closed relations (check/generated.ts; a stable
 * one, a money conversion's, is refused), so two rows whose reads hold one value hold one value of the field: a
 * generation whose field has a key makes its reads a key alternative, the texts a declared digest is generated from,
 * among them. A generation reading a float states nothing: a float's -0 and +0 are one value under PostgreSQL's
 * equality, which a key compares by, and two values a generation may tell apart (its text, its reciprocal), so the
 * rows of one key value of the float may hold two values of the field. Every other stored value is in its one form
 * (scalar/values/identity.ts), so its equality is its identity.
 */
export interface GeneratedRead {
	readonly field: FieldName
	readonly reads: KeySet
	readonly source: GenerationSource
}

/**
 * A dependency a declared containment gives the relation it reads (ir/law.ts RelationInfo `determined`): `by`, its
 * fields the containment maps onto a declared key of its target, determine `fields`, every field it maps. Each row's
 * mapped fields are a row of the target, which its key's value names alone, so two rows that agree on `by` agree on
 * `fields`. A side that selects reads some facts alone, and gives none. Its grounds: the containment of `pairs`, each
 * field of the relation and the field of `target` it equals, and the key `key` of `target`, its primary one where
 * `primary`, each a premise a reader states it on where the containment's evidence holds (logical/props.ts
 * containedDependencies).
 */
export interface ContainedDependency {
	readonly by: KeySet
	readonly fields: KeySet
	readonly target: string
	readonly pairs: ReadonlyArray<{ readonly from: string; readonly to: string }>
	readonly key: KeySet
	readonly primary: boolean
}

/** A dependency a node states over its heading: `from` determines `to`, by `rule`. */
export interface Dependency {
	readonly from: KeySet
	readonly to: KeySet
	readonly rule: Rule
}

/**
 * That `from` determines more of the columns of the node it is held at: the dependencies applied in order, each one's
 * determinants among `from` and the columns the earlier ones determined. What it determines is `from` with every step's
 * `to`.
 *
 * A derivation names no node: it is relative to the node whose properties hold it, and a rule that carries an input's
 * derivation holds it at the input its node reads it from, by the rule alone (a kept input's, an intersection's right
 * side's, a projection's or a group's input, a match's occurrence, a union's arms in order, a semi-join's right side).
 * So the derivations of a node read alike wherever its reading is read: a relation's keys are derived once for every
 * Base and Delta that reads it so (logical/props.ts leafProps).
 */
export interface Implication {
	readonly from: KeySet
	readonly steps: ReadonlyArray<Dependency>
}

/**
 * Two union arms told apart, no row of one agreeing with a row of the other: on a column each fixes to a literal, the
 * two different (`LiteralSeparation`); on columns one arm draws from a row of a source that the other's rows agree with
 * no row of (`AbsentSeparation`); or on columns each arm draws a key of one stored relation from, its row fixing a
 * field to a literal the other's does not (`KeyedSeparation`).
 */
export type Separation = LiteralSeparation | AbsentSeparation | KeyedSeparation

/**
 * Two derivations that columns are fixed, each from nothing, whose last step fixes its column to a literal: the one fact
 * literals fix, read apart where the two literals differ (LiteralSeparation, one column in two arms) and alike where they
 * are one (ArmEquality `fixedAlike`, two columns in one arm).
 */
export type LiteralFixes = readonly [Implication, Implication]

/** Two union arms told apart on a column: each fixes it, to literals that differ. */
export interface LiteralSeparation {
	readonly kind: "literal"
	/** The arms' indexes in the union's arm order, the first the lower. */
	readonly arms: readonly [number, number]
	readonly column: FieldName
	/** Each arm's derivation that the column is fixed, whose last step fixes it to a literal. */
	readonly fixed: LiteralFixes
}

/**
 * How one arm of a union makes two columns equal in every row: a chain of equalities from the first to the second
 * (`chain`), or both fixed to one literal (`fixedAlike`, the first column's derivation, then the second's).
 */
export type ArmEquality =
	| { readonly kind: "chain"; readonly derivation: Implication }
	| { readonly kind: "fixedAlike"; readonly fixed: LiteralFixes }

/** The derivations an arm's equality rests on (ArmEquality). */
export const armEqualityParts = (e: ArmEquality): ReadonlyArray<Implication> =>
	e.kind === "chain" ? [e.derivation] : e.fixed

/**
 * The rows a column is read from (logical/props.ts Provenance): a stored relation's, those of its rows whose fields of
 * `fixed` hold their literals (`stored`, a scan of the relation fixing those fields, or a read of each of its rows,
 * fixing none); or a query's, the rows of one node of the DAG (`node`), which the DAG holds once wherever a rule reads
 * it, so two reads of one query read one node.
 */
export type RowSource =
	| {
			readonly kind: "stored"
			readonly relation: string
			/** Each field the rows fix, and its literal, compared by PostgreSQL's equality (ir/expr.ts nativeEqualityKey). */
			readonly fixed: ReadonlyArray<{ readonly field: FieldName; readonly literal: TypedLiteral }>
	  }
	| { readonly kind: "node"; readonly node: NodeId }

/**
 * Two union arms told apart at the columns of `at`: the arm `drawing` (an index of `arms`) reads each column from one
 * row of `source`, the same row for every column, at each of the column's fields, and the other's rows are an
 * anti-join's of a complete read of `source` at those fields (logical/absence.ts Absence), so every row of the one
 * agrees there with a row of the source and every row of the other with none. A stored source's fixed fields are the
 * anti-join's read's: the drawing arm's row fixes each of them to the same literal. Keyed by column, each column once
 * with every field it is absent at. qti-pie's TestTally: each pull's count of its tests, its pulls drawn from
 * PullTest, beside 0 at each pull PullTest holds no row of; ledger's endedBy: an end by time drawn from endedByTime,
 * beside the writer's ends at each part endedByTime holds no row of.
 */
export interface AbsentSeparation {
	readonly kind: "absent"
	/** The arms' indexes in the union's arm order, the first the lower. */
	readonly arms: readonly [number, number]
	/** Which of `arms` draws the columns from the source: 0, the first, or 1, the second. */
	readonly drawing: 0 | 1
	readonly source: RowSource
	readonly at: NonEmptyReadonlyArray<{
		readonly column: FieldName
		readonly fields: NonEmptyReadonlyArray<FieldName>
	}>
}

/**
 * Two union arms told apart at the columns of `at`: each arm reads each column from one row of the stored relation
 * `relation`, at the column's field, the fields of `at` holding its declared key `key`, and the two rows fix `field` to
 * literals that differ. Two rows of the arms agreeing at `at` read one row of the relation, its one row at the key,
 * whose `field` holds one value, never both. ledger's endedBy: the writer's end by its candidate and by its event,
 * each PartEnd's one row at its part.
 */
export interface KeyedSeparation {
	readonly kind: "keyed"
	/** The arms' indexes in the union's arm order, the first the lower. */
	readonly arms: readonly [number, number]
	readonly relation: string
	readonly key: NonEmptyReadonlyArray<FieldName>
	readonly at: NonEmptyReadonlyArray<{ readonly column: FieldName; readonly field: FieldName }>
	readonly field: FieldName
	/** The key's constraint, which the separation rests on (logical/props.ts storedKeyPremise). */
	readonly premise: Premise
}

/** Why the key's columns are a key of the node. */
export type KeyBasis =
	| { readonly kind: "rows"; readonly implication: Implication }
	| {
			readonly kind: "union"
			readonly arms: NonEmptyReadonlyArray<KeyProof>
			readonly separations: ReadonlyArray<Separation>
	  }
	| { readonly kind: "within"; readonly implication: Implication; readonly inner: KeyProof }

/**
 * A proved key of the node whose properties hold it, in heading order (relative to it, as an Implication is): its derivation (`basis`, built rule by rule by the
 * constructors below) and the grounds the derivation rests on, collected from it once. The logical analysis builds it
 * (logical/props.ts), the consumers of a key take it (unique-index emission, db.get, db.page, attach deliveries, put
 * proofs, the lowering's rewrites), and the test kernel re-checks its derivation.
 *
 * A proof states every key of a product of factors at once (logical/closure.ts independentFactors): its factors
 * partition `key`, each factor's key one minimal key of it, and each factor lists its other minimal keys, the columns
 * that stand in place of its key, given the key columns of the factors before it. One minimal key of each factor, each
 * column then any column of its class (members), is a key, so k factors of two minimal keys each are one proof of k
 * alternatives, never 2^k proofs.
 *
 * Another key value exists, for an exact reason: a JustifiedKey (analysis/physical/fds.ts) is a key of a lowered SQL
 * fragment, proved over the fragment's physical dependencies, whose Justification adds what only that claim depends
 * on: multiplicity reasons, native equality operators, coercions and outer columns.
 */
export interface KeyProof extends Grounds {
	readonly key: KeySet
	readonly basis: KeyBasis
	/**
	 * The other columns of the classes of the key's columns and of its alternatives' columns, by the column they stand
	 * for and then in heading order: each one, put in place of the column it stands for, gives a key of the same class.
	 * Its derivation is its grounds' too.
	 */
	readonly members: ReadonlyArray<KeyMember>
	/**
	 * The key's factors: their keys disjoint, together the key, each factor after the ones whose key columns its
	 * alternatives' derivations read and otherwise in the order of its columns. Their alternatives' derivations are the
	 * grounds' too.
	 */
	readonly factors: ReadonlyArray<KeyFactor>
}

/** A column equal to a column of a proof's keys: it determines that column, so it can stand for it. */
export interface KeyMember {
	/** The column it stands for: a key column or an alternative's. */
	readonly of: FieldName
	readonly column: FieldName
	/** The derivation, at the proof's node, that `column` determines `of`. */
	readonly determines: Implication
}

/**
 * One factor of a proof's key: its columns of the key, one minimal key of the factor given the key columns of the factors
 * before it, and its other minimal keys, each a key of the factor's own columns.
 */
export interface KeyFactor {
	readonly key: NonEmptyReadonlyArray<FieldName>
	readonly alternatives: ReadonlyArray<KeyAlternative>
}

/**
 * Another minimal key of one factor of a proof's key: columns of the node that determine the factor, its key among it,
 * beside the key columns of the factors before it that their derivation reads, so the proof's key with them in place of
 * the factor's is a key.
 */
export interface KeyAlternative {
	readonly columns: KeySet
	/**
	 * The derivation, at the proof's node, that `columns`, with key columns of earlier factors, determine the factor and
	 * its key: from them, those columns first, what a parent closes over as one of the proof's determinants.
	 */
	readonly determines: Implication
}

/**
 * A column equal to a key column in every row, so it stands for that column in the key, as a key a view or a lowering
 * rewrite states lists it, without its derivation.
 */
export interface ClassMember {
	readonly of: FieldName
	readonly column: FieldName
}

/**
 * A key of a relation read as a view, with what it rests on: a derived relation's inherited key, whose premise is its
 * view's unique index, or a world relation's, whose premises are its definition's proof's. Its fields are its class
 * representatives, and its members the view's other columns of their classes, which its definition makes equal to them:
 * a column equal in every row of the definition is equal in every fact of the view.
 */
export interface ViewKey extends Grounds {
	readonly fields: DeclaredKey
	readonly members: ReadonlyArray<ClassMember>
	/**
	 * The other minimal keys of the key's factors, each with the fields it stands for, as its definition's proof lists them
	 * (KeyProof factors): what the definition derives of every row holds of every fact, on the derivation's grounds.
	 */
	readonly alternatives: ReadonlyArray<ViewAlternative>
}

/**
 * Columns of a view that, with the fields `of` they stand for, are two minimal keys of one factor of a key, so each,
 * beside the key's fields `given` of the factors before it, determines the other, on the grounds of the definition's
 * derivation.
 */
export interface ViewAlternative extends Grounds {
	readonly of: KeySet
	readonly columns: KeySet
	readonly given: KeySet
}

/**
 * A view as a Base over it reads it: its heading, its definition's, and its keys narrowest first, which the checker
 * stamps on the Base (rel.ts ViewBase).
 */
export interface ViewRead {
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
	readonly keys: ReadonlyArray<ViewKey>
	/**
	 * The dependencies its columns hold where its definition draws them, in every arm, from one row of a relation whose
	 * key determines them (analysis/derived/drawn.ts viewDependencies).
	 */
	readonly determined: ReadonlyArray<ContainedDependency>
	/** The unit key its definition proves of its heading, none where its rows are no one unit's (ir/unit.ts unitColumns). */
	readonly unit: ReadonlyArray<FieldName>
}

/** Each column a member stands for, with the members standing for it, in their order. */
const standIns = (
	members: ReadonlyArray<ClassMember>
): ReadonlyMap<FieldName, ReadonlyArray<FieldName>> => {
	const out = new Map<FieldName, Array<FieldName>>()
	for (const m of members) {
		out.getOrInsertComputed(m.of, () => []).push(m.column)
	}
	return out
}

/**
 * A proof's key as independent choices in key order, each its minimal keys: a factor of several minimal keys at its
 * first key column, its key's own first; and each column of a factor of one minimal key alone, chosen apart from the
 * others since one minimal key is the product of its columns.
 */
const choicesOf = (
	proof: Pick<KeyProof, "key" | "factors">
): ReadonlyArray<NonEmptyReadonlyArray<KeySet>> =>
	proof.factors
		.flatMap(
			(
				f
			): ReadonlyArray<{ readonly at: FieldName; readonly keys: NonEmptyReadonlyArray<KeySet> }> =>
				f.alternatives.length === 0
					? f.key.map((c) => ({ at: c, keys: [[c]] }))
					: [{ at: f.key[0], keys: [f.key, ...f.alternatives.map((a) => a.columns)] }]
		)
		.toSorted((a, b) => proof.key.indexOf(a.at) - proof.key.indexOf(b.at))
		.map((choice) => choice.keys)

/** A key over classes of equal columns: each class's columns, its key column first. */
export type KeyClasses = ReadonlyArray<NonEmptyReadonlyArray<FieldName>>

/**
 * Keys over choices and classes: each choice's minimal keys, a proof's own key first, each over its classes. One minimal
 * key of each choice, one column of each of its classes, together, are a key; none of them is the one the keys are
 * stated by.
 */
export type KeyFactors = ReadonlyArray<NonEmptyReadonlyArray<KeyClasses>>

const classesOf = (
	key: KeySet,
	members: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): KeyClasses => key.map((k): NonEmptyReadonlyArray<FieldName> => [k, ...(members.get(k) ?? [])])

/** A proof's keys over its choices and classes (KeyFactors). */
export const keyFactors = (proof: KeyProof): KeyFactors => {
	const members = standIns(proof.members)
	return choicesOf(proof).map((choice) => mapNonEmpty(choice, (k) => classesOf(k, members)))
}

/**
 * A key of `choices` whose columns `holds` holds: of each choice, its first minimal key each of whose classes holds a
 * column `holds` holds, by the class's first such column; undefined when some choice has none. The one reading of
 * whether columns hold a key: a proof's (keyIn), a node's claim's (rel.ts MetaSpec), an order's (logical/order.ts).
 */
export const heldKey = (
	choices: KeyFactors,
	holds: (column: FieldName) => boolean
): KeySet | undefined => {
	const out: Array<FieldName> = []
	for (const alternatives of choices) {
		const found = alternatives
			.map((classes): ReadonlyArray<FieldName | undefined> =>
				classes.map((members) => members.find(holds))
			)
			.find((key): key is ReadonlyArray<FieldName> => key.every((c) => c !== undefined))
		if (found === undefined) {
			return undefined
		}
		appendAll(out, found)
	}
	return out
}

/** A key of a proof whose columns `holds` holds: one over its choices and classes (heldKey). */
export const keyIn = (proof: KeyProof, holds: (column: FieldName) => boolean): KeySet | undefined =>
	heldKey(keyFactors(proof), holds)

/**
 * A key a node claims of its own heading (ir/rel.ts MetaSpec): its choices over the node's columns (KeyFactors), and
 * the proof it rests on, relative to the node it was proved at (Implication). The analysis claims each proof it makes
 * of a node over the proof's own choices (claimOf); a rewrite carries a node's claims to a node it builds of it, and
 * one narrowing the node to some of its columns keeps what they keep of each claim (claimsWithin). A claim states no
 * column a class or a choice is stated by: each column of a class, each minimal key of a choice, holds it alike.
 */
export interface KeyClaim {
	readonly choices: KeyFactors
	readonly proof: KeyProof
}

/** Each proof's claim, made once: so an analysis that claims a node's proofs again claims the very claims it did. */
const claims = new WeakMap<KeyProof, KeyClaim>()

/** The claim of a proof at the node it was proved at: the proof's own choices (keyFactors). */
export const claimOf = (proof: KeyProof): KeyClaim =>
	claims.getOrInsertComputed(proof, () => Object.freeze({ choices: keyFactors(proof), proof }))

/**
 * The claims of a node narrowed to the columns `holds` holds: of each class its columns `holds` holds, of each choice
 * its minimal keys whose every class keeps one, and each claim whose every choice keeps one, its proof carried. So the
 * narrowing keeps a key exactly when it keeps a column of each class of a minimal key of each choice: what its rows
 * still tell apart (a key of a set is a key of every projection that retains it), whichever column stood for it.
 */
export const claimsWithin = (
	of: ReadonlyArray<KeyClaim>,
	holds: (column: FieldName) => boolean
): ReadonlyArray<KeyClaim> =>
	of.flatMap((claim) => {
		const choices = claim.choices.map((alternatives): ReadonlyArray<KeyClasses> =>
			alternatives.flatMap((classes) => {
				const kept: ReadonlyArray<ReadonlyArray<FieldName>> = classes.map((members) =>
					members.filter(holds)
				)
				return kept.every(isNonEmpty) ? [kept] : []
			})
		)
		return choices.every(isNonEmpty) ? [Object.freeze({ choices, proof: claim.proof })] : []
	})

/**
 * The key with an alternative of one of its factors in place of that factor's key columns, in key order then its own:
 * a key one alternative away from the proof's.
 */
export const keyWith = (
	proof: Pick<KeyProof, "key">,
	factor: KeyFactor,
	alternative: KeyAlternative
): KeySet => [...proof.key.filter((c) => !factor.key.includes(c)), ...alternative.columns]

/**
 * The keys a proof lists one by one, each over its classes: its key, and each key one alternative away from it. Every
 * other key of the proof chooses among their factors.
 */
export const listedKeys = (proof: KeyProof): NonEmptyReadonlyArray<KeyClasses> => {
	const members = standIns(proof.members)
	return [
		classesOf(proof.key, members),
		...proof.factors.flatMap((f) =>
			f.alternatives.map((a) => classesOf(keyWith(proof, f, a), members))
		)
	]
}

/** A proof's members without their derivations, as a view's key states them. */
export const classMembers = (proof: KeyProof): ReadonlyArray<ClassMember> =>
	proof.members.map((m) => Object.freeze({ of: m.of, column: m.column }))

/**
 * A proof's factors' alternatives as a view's key states them, each with the factor's key it stands for: on the proof's
 * grounds, which hold their derivations.
 */
export const viewAlternatives = (proof: KeyProof): ReadonlyArray<ViewAlternative> =>
	proof.factors.flatMap((f) =>
		f.alternatives.map((a) =>
			Object.freeze({
				of: f.key,
				columns: a.columns,
				given: a.determines.from.filter((c) => !a.columns.includes(c)),
				premises: proof.premises,
				context: proof.context
			})
		)
	)

const dependency = (from: KeySet, to: KeySet, rule: Rule): Dependency =>
	Object.freeze({ from, to, rule })

/** A declared key determines the row. */
export const declaredKey = (
	key: KeySet,
	heading: KeySet,
	premises: ReadonlyArray<Premise>,
	context: EvidenceContext
): Dependency => dependency(key, heading, { rule: "declared", premises, context })

/**
 * A Base's contained dependency (ContainedDependency) stated on its grounds: its containment's laws and its target's key,
 * in the containment's context.
 */
export const containedDependency = (
	by: KeySet,
	fields: KeySet,
	premises: ReadonlyArray<Premise>,
	context: EvidenceContext
): Dependency => dependency(by, fields, { rule: "contained", premises, context })

/**
 * A view's alternative columns and the key fields they stand for, two minimal keys of one factor, determine each other
 * beside the fields of the factors before it they need, on its definition's grounds: each way, so a Base over the view
 * holds each factor's keys apart from the others'.
 */
export const viewAlternative = (
	alternative: ViewAlternative
): readonly [Dependency, Dependency] => {
	const rule: Rule = {
		rule: "viewAlternative",
		premises: alternative.premises,
		context: alternative.context
	}
	return [
		dependency([...alternative.columns, ...alternative.given], alternative.of, rule),
		dependency([...alternative.of, ...alternative.given], alternative.columns, rule)
	]
}

/** A fixed column is determined by nothing. */
export const fixedColumn = (column: FieldName, witness: FixedWitness): Dependency =>
	dependency([], [column], { rule: "fixed", witness })

/** Equal columns determine each other: `a` determines `b`. */
export const equalColumns = (a: FieldName, b: FieldName, witness: EqualWitness): Dependency =>
	dependency([a], [b], { rule: "equal", witness })

/** A correlated variable follows from the region variables its expression reads. */
export const correlatedVariable = (reads: KeySet, variable: FieldName, index: number): Dependency =>
	dependency(reads, [variable], { rule: "correlated", index })

/** A match determines what it binds from its source's dependency. */
export const matchBinds = (
	from: KeySet,
	to: KeySet,
	occurrence: OccurrenceId,
	source: Implication
): Dependency => dependency(from, to, { rule: "match", occurrence, source })

/** A generated field is determined by the fields its generation reads, on what holds it to them (GeneratedRead). */
export const generationDetermines = (generation: GeneratedRead): Dependency =>
	dependency(generation.reads, [generation.field], {
		rule: "generated",
		source: generation.source
	})

export const projectionCloses = (from: KeySet, to: KeySet, input: Implication): Dependency =>
	dependency(from, to, { rule: "projection", input })

/** A group key determines the group. */
export const groupKey = (keys: KeySet, heading: KeySet): Dependency =>
	dependency(keys, heading, { rule: "group" })

/** A group keeps its input's dependencies among its key. */
export const groupKeeps = (from: KeySet, to: KeySet, input: Implication): Dependency =>
	dependency(from, to, { rule: "grouped", input })

/** A node keeping its input's rows keeps its input's dependencies. */
export const rowsKeep = (from: KeySet, to: KeySet, input: Implication): Dependency =>
	dependency(from, to, { rule: "kept", input })

/** An intersection's rows are its right side's too, so it keeps the right side's dependencies. */
export const rightKeeps = (from: KeySet, to: KeySet, input: Implication): Dependency =>
	dependency(from, to, { rule: "intersected", input })

/**
 * A semi-join keeps its right side's dependencies among its paired columns, `input` the right side's derivation over its
 * own columns, `from` and `to` the left columns paired with them: a row the semi-join keeps holds at its paired columns
 * the paired columns of a right row, and the right side reads nothing of its left (ir/rel.ts SemiJoin `right`), one
 * relation per evaluation, so two kept rows that agree at `from` pair with right rows that agree there, and so at `to`.
 */
export const pairedKeeps = (from: KeySet, to: KeySet, input: Implication): Dependency =>
	dependency(from, to, { rule: "paired", input })

/** At most one row: nothing determines the row. */
export const atMostOneRow = (heading: KeySet, witness: AtMostOneWitness): Dependency =>
	dependency([], heading, { rule: "atMostOne", witness })

/** Closed columns whose values no two of its facts share, together, determine the fact: a key of its rows. */
export const distinctColumns = (columns: KeySet, heading: KeySet): Dependency =>
	dependency(columns, heading, { rule: "distinct" })

/** A produced fact is determined by its input's carried key, and its produced range when there may be several. */
export const producedFact = (from: KeySet, heading: KeySet, input: KeyProof): Dependency =>
	dependency(from, heading, { rule: "produced", input })

/** A window's input row determines its value. */
export const windowValue = (inputHeading: KeySet, out: FieldName): Dependency =>
	dependency(inputHeading, [out], { rule: "ranked" })

/**
 * A mark join's left columns its condition reads determine its mark (rel.ts MarkJoin): whether some row of its right
 * side meets the condition is a function of them, the right side's rows one set for the whole query.
 */
export const markedBy = (tested: KeySet, mark: FieldName): Dependency =>
	dependency(tested, [mark], { rule: "marked" })

/** A row number within its partition, with the partition, determines the row it numbers. */
export const numberedRow = (partition: KeySet, out: FieldName, heading: KeySet): Dependency =>
	dependency([...partition, out], heading, { rule: "numbered" })

/** A union column every arm fixes alike is fixed. */
export const armsAgree = (
	column: FieldName,
	arms: NonEmptyReadonlyArray<Implication>
): Dependency => dependency([], [column], { rule: "agreed", arms })

/** A union's key determines its row. */
export const unionKeyDetermines = (proof: KeyProof, heading: KeySet): Dependency =>
	dependency(proof.key, heading, { rule: "unionKey", proof })

/**
 * What every arm of a union derives from `from`, which holds a column telling each two arms apart: each arm's derivation
 * of `to`, in arm order, and the separation of every two arms on a column of `from`.
 */
export const separated = (
	from: KeySet,
	to: KeySet,
	arms: NonEmptyReadonlyArray<Implication>,
	separations: ReadonlyArray<LiteralSeparation>
): Dependency => dependency(from, to, { rule: "separated", arms, separations })

/** The derivation that `from` determines more columns of the node holding it by `steps`. */
export const implication = (from: KeySet, steps: ReadonlyArray<Dependency>): Implication =>
	Object.freeze({ from, steps: Object.freeze([...steps]) })

/**
 * The context an at-most-one witness holds in by itself: a session's one fact, a membership's one row and a closed
 * relation of one fact are the query's own facts, which hold wherever it runs; a take or a search of one, and a false
 * conjunct, hold by the query alone as well, which the rule's premises state.
 */
const atMostOneContext = (witness: AtMostOneWitness): EvidenceContext | undefined => {
	switch (witness.kind) {
		case "context":
		case "row":
		case "singleFact":
		case "partialSplit":
			return "queryLocal"
		case "takeOne":
		case "nearestOne":
		case "falseConjunct":
			return undefined
	}
}

/**
 * The context a rule holds in by itself: a closed relation's facts (its distinct, fixed and equal columns), a session's
 * one fact and a membership's one row are the query's own facts, which hold wherever it runs; a generation holds where
 * its source does (generationGrounds).
 */
const ruleContext = (rule: Rule): EvidenceContext | undefined => {
	switch (rule.rule) {
		case "declared":
		case "contained":
		case "viewAlternative":
			return rule.context
		case "distinct":
			return "queryLocal"
		case "atMostOne":
			return atMostOneContext(rule.witness)
		case "fixed":
			return rule.witness.kind === "closedValue" ? "queryLocal" : undefined
		case "equal":
			return rule.witness.kind === "closedColumns" ? "queryLocal" : undefined
		case "generated":
			return generationGrounds(rule.source).context
		case "correlated":
		case "match":
		case "projection":
		case "group":
		case "grouped":
		case "kept":
		case "intersected":
		case "paired":
		case "produced":
		case "ranked":
		case "marked":
		case "numbered":
		case "agreed":
		case "unionKey":
		case "separated":
			return undefined
	}
}

/**
 * What a derivation rests on: the premises its rules state and those of every derivation and proof they carry, by their
 * canonical text (premiseText), and the strongest context its rules and those proofs hold in, the least demanding one
 * where none states any (strongest).
 */
interface Grounding {
	readonly premises: ReadonlyMap<string, Premise>
	readonly context: EvidenceContext
}

/**
 * Each derivation's grounds, worked out once from those of the derivations it carries and read by every proof that rests
 * on it, for as long as the derivation lives: a derivation is immutable (implication freezes it and its steps, each
 * dependency frozen), so its grounds are its own, and a derivation many proofs carry, a relation's reading's or an
 * input's, is grounded once, where each proof walked every derivation below it again.
 */
const groundings = new WeakMap<Implication, Grounding>()

/** What a rule carries that a proof resting on it rests on too: derivations, and proofs, at the nodes it reads. */
interface Carried {
	readonly implications: ReadonlyArray<Implication>
	readonly proofs: ReadonlyArray<KeyProof>
}

const carriesNothing: Carried = { implications: [], proofs: [] }

/** The derivations and proofs `rule` carries (Carried). */
const carriedBy = (rule: Rule): Carried => {
	switch (rule.rule) {
		case "equal":
			return rule.witness.kind === "arms"
				? { implications: rule.witness.arms.flatMap(armEqualityParts), proofs: [] }
				: rule.witness.kind === "lateralFixed"
					? { implications: [rule.witness.fixed], proofs: [] }
					: rule.witness.kind === "fixedAlike"
						? { implications: rule.witness.fixed, proofs: [] }
						: carriesNothing
		case "match":
			return { implications: [rule.source], proofs: [] }
		case "projection":
		case "grouped":
		case "kept":
		case "intersected":
		case "paired":
			return { implications: [rule.input], proofs: [] }
		case "produced":
			return { implications: [], proofs: [rule.input] }
		case "agreed":
			return { implications: rule.arms, proofs: [] }
		case "unionKey":
			return { implications: [], proofs: [rule.proof] }
		case "separated":
			return {
				implications: [...rule.arms, ...rule.separations.flatMap((s) => s.fixed)],
				proofs: []
			}
		case "declared":
		case "contained":
		case "viewAlternative":
		case "fixed":
		case "correlated":
		case "generated":
		case "group":
		case "atMostOne":
		case "distinct":
		case "ranked":
		case "marked":
		case "numbered":
			return carriesNothing
	}
}

/**
 * What a generation's dependency rests on by its source (GenerationSource): a stored generated column on its row
 * alone, no premise, wherever the query runs; a key generation on its primary key's law, whose row CHECK holds
 * immediately.
 */
const generationGrounds = (source: GenerationSource): Grounds => {
	switch (source.kind) {
		case "stored":
			return { premises: [], context: "queryLocal" }
		case "keyGeneration":
			return { premises: [{ kind: "law", law: source.law }], context: "immediate" }
	}
}

/**
 * The premises a rule states itself: a declared key's and a view alternative's, its definition's grounds; a key
 * generation's, its primary key's law (generationGrounds).
 */
const statedPremises = (rule: Rule): ReadonlyArray<Premise> => {
	switch (rule.rule) {
		case "declared":
		case "contained":
		case "viewAlternative":
			return rule.premises
		case "generated":
			return generationGrounds(rule.source).premises
		case "fixed":
		case "equal":
		case "correlated":
		case "match":
		case "projection":
		case "group":
		case "grouped":
		case "kept":
		case "intersected":
		case "paired":
		case "atMostOne":
		case "distinct":
		case "produced":
		case "ranked":
		case "marked":
		case "numbered":
		case "agreed":
		case "unionKey":
		case "separated":
			return []
	}
}

/** The derivations `at` carries through its steps' rules, each a derivation its grounds read. */
const carriedImplications = (at: Implication): ReadonlyArray<Implication> =>
	at.steps.flatMap((step) => carriedBy(step.rule).implications)

/** Grounds being gathered: premises by text, and the contexts they hold in. */
class GroundsOf {
	readonly premises = new Map<string, Premise>()
	readonly #contexts: Array<EvidenceContext> = []
	/** The derivations' grounds taken whole, any one of which the gathered grounds are where nothing adds to it. */
	readonly #derived: Array<Grounding> = []

	premise(p: Premise): void {
		this.premises.set(premiseText(p), p)
	}

	context(context: EvidenceContext): void {
		this.#contexts.push(context)
	}

	/** A derivation's grounds, taken whole. */
	derived(g: Grounding): void {
		this.#derived.push(g)
		for (const [text, p] of g.premises) {
			this.premises.set(text, p)
		}
		this.context(g.context)
	}

	/** A proof's grounds, taken whole: its premises and its context. */
	proof(proof: KeyProof): void {
		for (const p of proof.premises) {
			this.premise(p)
		}
		this.context(proof.context)
	}

	/**
	 * The grounds gathered: a derivation's own where they add nothing to it, the one shared value of their
	 * context where they hold no premise, and only otherwise a value of their own, so a chain of derivations each
	 * carrying the one below keeps one value, where each kept a copy for as long as it lived.
	 */
	done(): Grounding {
		const context = strongest(this.#contexts)
		if (this.premises.size === 0) {
			return premiseless[context]
		}
		return (
			this.#derived.find((g) => g.premises.size === this.premises.size && g.context === context) ??
			ownGrounding(this.premises, context)
		)
	}
}

/** Grounds of their own: premises no carried derivation's grounds hold alone, in `context`. */
const ownGrounding = (
	premises: ReadonlyMap<string, Premise>,
	context: EvidenceContext
): Grounding => ({
	premises,
	context
})

/** The grounds of no premise, one value for each context they hold in. */
const premiseless: Readonly<Record<EvidenceContext, Grounding>> = {
	immediate: { premises: new Map(), context: "immediate" },
	committedSnapshot: { premises: new Map(), context: "committedSnapshot" },
	queryLocal: { premises: new Map(), context: "queryLocal" }
}

/**
 * The grounds of `at` from its steps' rules: each rule's own context and premises, and the grounds of every derivation
 * and proof it carries, each derivation's already worked out (groundingOf).
 */
const implicationGrounding = (at: Implication): Grounding => {
	const g = new GroundsOf()
	for (const step of at.steps) {
		const rule = step.rule
		const context = ruleContext(rule)
		if (context !== undefined) {
			g.context(context)
		}
		for (const p of statedPremises(rule)) {
			g.premise(p)
		}
		const carried = carriedBy(rule)
		for (const below of carried.implications) {
			g.derived(defined(groundings.get(below), "a carried derivation's grounds, worked out first"))
		}
		for (const proof of carried.proofs) {
			g.proof(proof)
		}
	}
	return g.done()
}

/**
 * The grounds of `at` (Grounding), worked out where they are not yet: the derivations it carries first, the deepest
 * first, each once (a postorder that enters no derivation already grounded), so a chain of any depth is grounded with no
 * deeper call stack.
 */
const groundingOf = (at: Implication): Grounding => {
	const known = groundings.get(at)
	if (known !== undefined) {
		return known
	}
	for (const below of postorder([at], (d) =>
		carriedImplications(d).filter((c) => !groundings.has(c))
	)) {
		groundings.set(below, implicationGrounding(below))
	}
	return defined(groundings.get(at), "the grounds of the derivation asked")
}

/** A proof of `key` on `basis`, with its members, its premises and context those of their derivations. */
const proved = (
	key: KeySet,
	basis: KeyBasis,
	members: ReadonlyArray<KeyMember>,
	factors: ReadonlyArray<KeyFactor>
): KeyProof => {
	const g = new GroundsOf()
	for (const m of members) {
		g.derived(groundingOf(m.determines))
	}
	for (const f of factors) {
		for (const a of f.alternatives) {
			g.derived(groundingOf(a.determines))
		}
	}
	switch (basis.kind) {
		case "rows":
			g.derived(groundingOf(basis.implication))
			break
		case "union":
			for (const arm of basis.arms) {
				g.proof(arm)
			}
			for (const s of basis.separations) {
				switch (s.kind) {
					case "literal":
						g.derived(groundingOf(s.fixed[0]))
						g.derived(groundingOf(s.fixed[1]))
						break
					case "keyed":
						g.premise(s.premise)
						g.context("immediate")
						break
					case "absent":
						break
				}
			}
			break
		case "within":
			g.derived(groundingOf(basis.implication))
			g.proof(basis.inner)
			break
	}
	const grounds = g.done()
	const premises = [...grounds.premises]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([, p]) => p)
	return Object.freeze({
		key: Object.freeze([...key]),
		premises: Object.freeze(premises),
		context: grounds.context,
		basis,
		members: Object.freeze([...members]),
		factors: Object.freeze([...factors])
	})
}

/** A column that stands for key column `of`: `determines` derives `of` from it. */
export const keyMember = (of: FieldName, column: FieldName, determines: Implication): KeyMember =>
	Object.freeze({ of, column, determines })

/** Another minimal key of a factor: `columns`, which `determines` derives the factor from, beside earlier key columns. */
export const keyAlternative = (columns: KeySet, determines: Implication): KeyAlternative =>
	Object.freeze({ columns, determines })

/** A factor of a proof's key: its key columns and its other minimal keys. */
export const keyFactor = (
	key: NonEmptyReadonlyArray<FieldName>,
	alternatives: ReadonlyArray<KeyAlternative>
): KeyFactor => Object.freeze({ key, alternatives: Object.freeze([...alternatives]) })

/** A key no factor search split: one factor of one minimal key, the key itself, and none for the empty key. */
export const soleFactor = (key: KeySet): ReadonlyArray<KeyFactor> =>
	isNonEmpty(key) ? [keyFactor(key, [])] : []

/** A key of a node of one heading group: `key`, its factors' keys together, determines its heading. */
export const rowsKey = (
	key: KeySet,
	determines: Implication,
	members: ReadonlyArray<KeyMember>,
	factors: ReadonlyArray<KeyFactor>
): KeyProof => proved(key, { kind: "rows", implication: determines }, members, factors)

/**
 * A key of a union: every arm proves it, and every two arms are told apart on it. It lists no members: the union's keys
 * over its classes, the columns every arm makes equal, are proved from it at the union.
 */
export const unionKey = (
	key: KeySet,
	arms: NonEmptyReadonlyArray<KeyProof>,
	separations: ReadonlyArray<Separation>
): KeyProof => proved(key, { kind: "union", arms, separations }, [], soleFactor(key))

/** A key of a node of several heading groups: `key` determines `inner`, a key of it or of the input whose rows it keeps. */
export const keyWithin = (
	key: KeySet,
	determines: Implication,
	inner: KeyProof,
	members: ReadonlyArray<KeyMember>
): KeyProof =>
	proved(key, { kind: "within", implication: determines, inner }, members, soleFactor(key))
