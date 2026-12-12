import { appendAll, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { type FieldName, grizzleFieldName } from "#compiler/core/field-name.ts"
import { type Identity, identifierOf, identity } from "#compiler/core/identity.ts"
import type { NodeId, OccurrenceId, ParamId } from "#compiler/core/ids.ts"
import { Lazy } from "#compiler/core/lazy.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type NodeScope, type OuterRefs, relNode } from "#compiler/ir/dag.ts"
import {
	contextAdmits,
	type EvidenceContext,
	type Premise,
	premiseText,
	strongest,
	type TemplateContext
} from "#compiler/ir/evidence.ts"
import {
	canonicalPeeled,
	type EqualityKey,
	type ExprValue,
	ExprValues,
	exprClosure,
	nativeEqualityKey,
	readsNoRelation,
	type ScalarExpr,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import { drive } from "#compiler/ir/fold.ts"
import { comparedValue } from "#compiler/ir/injective.ts"
import type { ContainmentFact } from "#compiler/logical/attach.ts"
import { conditionColumns, pairsOf } from "#compiler/logical/join-condition.ts"

import {
	containedDependency,
	type ArmEquality,
	armsAgree,
	atMostOneRow,
	correlatedVariable,
	type Dependency,
	declaredKey,
	generationDetermines,
	type EqualWitness,
	type FixedWitness,
	distinctColumns,
	equalColumns,
	equalValuesAttribute,
	fixedColumn,
	groupKeeps,
	groupKey,
	hiddenAttribute,
	type Implication,
	implication,
	isHidden,
	type KeyAlternative,
	type KeyFactor,
	type KeyMember,
	type KeyProof,
	keyAlternative,
	keyFactor,
	keyIn,
	keyMember,
	keyWithin,
	listedKeys,
	matchBinds,
	producedFact,
	projectionCloses,
	rightKeeps,
	rowsKeep,
	rowsKey,
	type AbsentSeparation,
	type KeyedSeparation,
	type LiteralSeparation,
	type RowSource,
	type Separation,
	separated,
	soleFactor,
	unionKey,
	unionKeyDetermines,
	type ViewKey,
	numberedRow,
	pairedKeeps,
	viewAlternative,
	windowValue,
	markedBy
} from "#compiler/ir/keys.ts"

import {
	type Card,
	callNumbering,
	closedColumn,
	edgesOf,
	type Heading,
	type ChosenTelling,
	type DeclaredKey,
	type HeadingGroupOver,
	type KeySet,
	type KindOver,
	type NodeOf,
	type NodeOver,
	piecesPerBinding,
	type RelNode,
	replacedEdges,
	unchosen,
	unionArms,
	type ValueRefs,
	deltaRowKeys,
	correlationOf
} from "#compiler/ir/rel.ts"

import { baseOf, equalityIsIdentity, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import { type Absence, absencesOf } from "#compiler/logical/absence.ts"
import {
	type Attributes,
	attributesOver,
	type Bits,
	bitsAt,
	addTo,
	BitsSet,
	bitsOf,
	copyBits,
	dropFrom,
	holdsAt,
	imageOf,
	isEmpty,
	intersect,
	nameAt as attributeAt,
	namesOf as attributeNames,
	noBits,
	orInto,
	positions,
	positionsOf,
	union,
	subsetOf
} from "#compiler/logical/attributes.ts"
import {
	type Closure,
	closure,
	covers,
	derivation,
	FactorScratch,
	derivationRows,
	independentFactors,
	minimalKeys,
	type NameSource,
	type Naming,
	namesNone,
	namesNothing,
	namingOver,
	reaches,
	type Row,
	type Rows,
	rowsOf,
	stepsOf
} from "#compiler/logical/closure.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"

/** What a column is fixed to per evaluation. */
export type Fixed =
	| { readonly kind: "literal"; readonly literal: TypedLiteral; readonly key: EqualityKey }
	| { readonly kind: "param"; readonly param: ParamId }
	| { readonly kind: "outer"; readonly node: NodeId; readonly column: FieldName }
	| { readonly kind: "expr" }

/**
 * A row a column's value was read from: the scan (a region occurrence, or a Base's own occurrence), the rows it reads
 * (ir/keys.ts RowSource): a stored relation's, those fixing the fields its occurrence fixes to literals, or one node's,
 * a query a region matches; the declared keys of a stored relation, none of a node; and the field.
 */
export interface Provenance {
	readonly scan: OccurrenceId
	readonly source: RowSource
	readonly keys: ReadonlyArray<NonEmptyReadonlyArray<FieldName>>
	readonly field: FieldName
}

/** The stored relation a column was read from, none where it was read from a node's rows. */
export const storedRelationOf = (p: Provenance): string | undefined =>
	p.source.kind === "stored" ? p.source.relation : undefined

/**
 * The rows a Base's scan reads, `rows`, keyed by its declared keys, its primary key first: an ordinary relation's,
 * whose constraints hold them; none of a view's or a world's.
 */
const baseRows = (
	base: {
		readonly primaryKey: DeclaredKey
		readonly keys: ReadonlyArray<DeclaredKey>
		readonly relationKind: string
	},
	rows: RowSource & { readonly kind: "stored" }
): Pick<Provenance, "source" | "keys"> => ({
	source: rows,
	keys: base.relationKind === "relation" ? [base.primaryKey, ...base.keys] : []
})

/**
 * The rows an occurrence of `source` reads, the fields its constants fix to a literal `fixed`: a Base's, those of its
 * relation fixing them; a read-back's added side (ir/rel.ts DeltaRows netted), facts of its relation as the whole write
 * leaves it, read where every relation the read-back reads is as the whole write leaves it (write/schedule/plan.ts
 * placeReadBacks), so those of its relation fixing them, keyed by its keys; any other node's, its own, keyed by none: a
 * removed side's facts are no facts of the state, nor are a rule probe's row images, made mid-write.
 */
const occurrenceRows = (
	source: RelNode,
	fixed: ReadonlyArray<{ readonly field: FieldName; readonly literal: TypedLiteral }>
): Pick<Provenance, "source" | "keys"> => {
	if (source.kind === "Base") {
		return baseRows(source, { kind: "stored", relation: source.relation, fixed })
	}
	if (source.kind === "Delta" && source.side === "added" && source.rows.kind === "netted") {
		return { source: { kind: "stored", relation: source.relation, fixed }, keys: source.rows.keys }
	}
	return { source: { kind: "node", node: source.id }, keys: [] }
}

/**
 * The logical properties of one node: the dependencies it states over its heading and the keys they prove, relative to
 * its parameters and outer variables, its cardinality, the stored facts each column was read from, and the evidence
 * context its claims need.
 *
 * Every node states the dependencies it adds (ir/keys.ts names the rules), and a node's keys are derived from them: a
 * set of columns is a key when it determines the whole heading of a node whose rows are distinct tuples of it. A node
 * carries an input's dependency whose determinants it keeps, closed over the input, and each input key it keeps, a
 * dropped determinant column replaced by a kept column of its class, so a projection proves a key whenever the key
 * determines its output heading under its input's dependencies:
 *
 * - Base: its primary key and each declared key, immediate storage facts; a derived or world relation's view keys, as
 *   its environment names them. Closed: each column whose values are distinct, a column of one value fixed, two
 *   columns of one type holding one value in every fact equal, at most one fact; descriptor facts. Context: at most one fact. A membership's row: exactly one fact, a descriptor fact.
 *   Delta: its relation's keys, which hold in both of the states it compares. Any other InputSet, Recursive and
 *   SelfRef: none beyond the whole heading, a set.
 * - MatchRegion: a scan determines what it binds from its source's dependencies, its source columns bound to variables,
 *   fixed by a constant, or fixed in the source; shared variables join, a column bound to two variables equates them,
 *   equalities equate, a correlated variable follows from what it reads, and a variable bound to a column its lateral
 *   source fixes to a region column's value equals that column's variable.
 * - Filter: an equality with a value fixed per evaluation fixes its column; one between two columns equates them; a
 *   false conjunct leaves at most one row, none.
 * - ProjectSet: closes over its input, its computed outputs following from the columns they read.
 * - Group: the group key determines the group, and the input's dependencies among it hold.
 * - Union: a column every arm fixes alike is fixed; two columns every arm makes equal are equal, by each arm's
 *   equalities; what every arm derives from an arm's determinant, beside the literals telling every two arms apart, is
 *   derived from them; a key of every arm is a key when every two arms are told apart by a literal both fix on it, their
 *   discriminant; one heading group is a set of its whole heading.
 * - Every node that keeps its input's rows keeps its input's dependencies: Filter, Take, SemiJoin, AntiJoin,
 *   Difference and Intersect (either side), OrderedResult, ApproximateNearest, Window, Attach, Forbid; a SemiJoin also
 *   fixes a left column paired with a fixed right column, a Take its correlated columns, and take(1) has at most one
 *   row. A Window's input row determines its value.
 * - Produce: the input's dependencies among the carried columns; a producer of at most one range per input fact, an
 *   intersection or a range from its ends (ir/rel.ts piecesPerBinding), is keyed by the input's carried key,
 *   differences and packs by the carried key and the produced range.
 *
 * Every node also states which of its columns are equal in every row, by its rule or carried from an input, each pair
 * with its witness, the step by which each determines the other: they join its classes, a labelled forest whose paths
 * are the derivations that two columns are equal. The keys are searched over the classes' representatives, each found
 * key's proof listing the other columns of its classes as its members, each by its path to the key column (ir/keys.ts).
 * So a node's minimal keys are its classes' keys, as many as the representatives have, never the product of every
 * choice of a column per class.
 *
 * A node's value classes (ValueClasses) partition its attributes and the values its steps fix them to: a class holds
 * every name its attributes are fixed to, and two attributes of one base type whose equality is identity that one
 * name fixes are one class, joined by an equality the node states (sharedNames, EqualWitness `fixedAlike`), so each
 * holds the other's names. A hidden attribute holds the names the input or occurrence attribute it names is fixed to,
 * and a filter's conjunct of two named values is a value attribute fixed to both (FixedWitness `equalValues`), each
 * kept though no dependency reads it where it holds two names or more (valuedHidden). So an equality of two values
 * survives a rewrite that spells a column as one of them: a projection of `$p` over a filter whose dropped column is
 * fixed to `$p` and to `Red` holds `Red` too, the equality its arm's key in a union rests on.
 */
/** What a node's properties are relative to: its own rows, or an attachment whose child it is (relativeProps). */
export type Relative =
	| { readonly kind: "own" }
	| { readonly kind: "attachment"; readonly attach: NodeOf<"Attach"> }

/** A node's own properties' relative: no attachment's. */
const ownProps: Relative = { kind: "own" }

export interface Props {
	/** The node the properties are of. */
	readonly node: RelNode
	/**
	 * What the node's readers read of its properties once they are finished: the node, its columns' facts and fixed
	 * names, and its inputs' views (PropsView), so no node's properties hold its inputs'.
	 */
	readonly view: PropsView
	/**
	 * What these are the properties relative to: the node's own, or an attachment's (relativeProps), whose correlation
	 * fixes the node's correlated columns per parent row.
	 */
	readonly relative: Relative
	/**
	 * The columns of other nodes the node reads from outside it (ir/dag.ts nodeScopes), each one value per evaluation of
	 * the node: what a name an input gives one of its columns must name to name one of the node's values (nameAt).
	 */
	readonly outer: OuterRefs
	readonly columns: ReadonlyArray<FieldName>
	/**
	 * The dependencies the node states over its attributes, its own and those it carries from its inputs, interned
	 * (logical/closure.ts Rows): its attributes are its heading's columns, then the attributes of its rows it does not
	 * deliver, its inputs' columns and hidden attributes it reads and does not name in its heading (ir/keys.ts
	 * hiddenAttribute). Its dependencies range over them beside its heading, so its inputs' dependencies are embedded
	 * whole, and whether some columns determine others is one closure.
	 */
	readonly stated: Rows
	/**
	 * Where each of its steps reads the value it fixes each of its targets to, by row and target (logical/closure.ts
	 * Naming): the data every named closure of the node reads, its closure of nothing and each parent's closure of a
	 * determinant of it, built once with its dependencies.
	 */
	readonly naming: Naming<FixedName>
	/**
	 * Its minimal keys over its classes of equal columns and its independent factors: for rows of one heading group one
	 * proof, whose key holds one minimal key of each factor over the classes' representatives and whose alternatives are
	 * each factor's other minimal keys (KeyProof alternatives), another column of a class standing for its
	 * representative (members); for rows of several, each key a proof of its own.
	 */
	readonly keys: ReadonlyArray<KeyProof>
	/**
	 * Each column's class of the columns equal to it in every row, each determining the others: in heading order, its
	 * first the class's representative, which a key states. The partition of `forest`.
	 */
	readonly classes: ReadonlyMap<FieldName, NonEmptyReadonlyArray<FieldName>>
	/**
	 * The classes as a labelled forest, each class a tree: every column but a root with the edge to its parent, the
	 * witness that each determines the other (Edge). Two columns are equal by the path between them (pathOf).
	 */
	readonly forest: ReadonlyMap<FieldName, Edge>
	/** The proof that `columns` is a key, when the node's dependencies prove one. */
	readonly prove: (columns: ReadonlyArray<FieldName>) => KeyProof | undefined
	/**
	 * The proof that the whole heading is a key of a node whose rows are of one heading group, a set of them; a node of
	 * several heading groups (`discriminant`) has none.
	 */
	readonly whole: () => WholeKey
	/**
	 * How the node's rows are told apart (Distinctness): the equality its keys hold under, native, or none for rows told
	 * apart as a set's members alone.
	 */
	readonly distinct: Distinctness
	/**
	 * Each column of its heading that is a field of one fact of a source, with the sets of its columns that hold that
	 * fact's key (factFieldsOf): two rows natively equal on one of them read one fact, so they hold the column as one
	 * value, as a set's member is, a float's zero's sign included. The empty set: one fact every row reads.
	 */
	readonly factFields: FactFields
	readonly card: Card
	/**
	 * The rows each column of its heading was read from, those read from one or more (provenanceOf): a stored relation's
	 * and a matched query's; none for a column computed, aggregated, constant, ranked or bound by no scan, and none for a
	 * name outside the heading, which no row of the node gives.
	 */
	readonly provenance: ReadonlyMap<FieldName, ReadonlyArray<Provenance>>
	readonly context: EvidenceContext
	/**
	 * The discriminant of the heading groups this node's rows are of, when they are of several: a heterogeneous union,
	 * and every node that keeps a subset of its rows. Its heading is then only the columns common to every group, so two
	 * rows of one group may agree on all of them: the heading is no key, and a set of columns is one only when it
	 * determines a proved key. Empty for one heading group.
	 */
	readonly discriminant: ReadonlyArray<FieldName>
	/**
	 * Each heading group of the rows of a node of several (`discriminant`), in group order, its rows as one relation
	 * (GroupView): none for one heading group. Every node that keeps a subset of its rows carries them, as it carries its
	 * discriminant, so an order of the node's rows is completed over each group's (logical/annotate.ts orderSubjectOf).
	 */
	readonly groups: ReadonlyArray<GroupView>
	/**
	 * The columns fixed per evaluation, what nothing determines, in the order their closure reached them, each with every
	 * value a step fixes it to (fixedNames): one value wherever the node has a row, so each names it, whatever order the
	 * steps are stated in; none for a column only a computation fixes.
	 */
	readonly fixed: ReadonlyMap<FieldName, ReadonlyArray<NamedValue>>
	/**
	 * The type of each attribute of the node whose type it knows (attributeTypes): its heading's, and each hidden
	 * attribute's as the input, the occurrence or the conjunct it names gives it. Two attributes one value names are one
	 * class only where both are of one base type whose equality is identity (sharedNames).
	 */
	readonly types: ReadonlyMap<FieldName, ScalarType>
	/**
	 * What nothing determines at the node: the closure of the empty start, each column with the step that reached it and
	 * the value it was named by (closureOf). `fixed` is read off it, and a parent that closes the node's determinants
	 * reads the empty one's here rather than closing it again (reachedFrom).
	 */
	readonly nothing: Closure<FixedName>
}

/**
 * A heading group's rows as one relation: its one arm, or the union of its arms of one heading, which no node of the
 * DAG is (unionProps), with the keys of its rows, the columns it fixes per evaluation and how its rows are told apart:
 * what an order of the group's rows is completed over (logical/annotate.ts orderSubjectOf).
 */
export interface GroupView {
	readonly node: RelNode
	readonly keys: ReadonlyArray<KeyProof>
	readonly fixed: ReadonlyArray<FieldName>
	readonly distinct: Distinctness
}

/** The group view of a relation's properties (GroupView). */
const groupView = (props: Props): GroupView => ({
	node: props.node,
	keys: props.keys,
	fixed: fixedColumns(props),
	distinct: props.distinct
})

/** A node as the logical analysis reads it: each input replaced by that input's properties. */
export type PropsReading = NodeOver<ValueRefs<Props>>

/**
 * What a node's properties hold of it for the readers that read it after its readers are built: the node, the stored
 * facts its columns were read from, the names of its fixed columns, and its inputs' views in their places. A walk down
 * the analysis's readings to the region holding a scan reads them (logical/attach.ts scanOf), and so does a child's
 * revision relative to its parent, whose steps read what each input fixes (relativeProps); neither reads more of a
 * node's properties, so a node's properties hold its inputs' views, never their properties, and an input's properties
 * are its readers' to read only while they are built.
 */
export interface PropsView {
	readonly node: RelNode
	readonly reading: ViewReading
	readonly provenance: ReadonlyMap<FieldName, ReadonlyArray<Provenance>>
	readonly fixed: ReadonlyMap<FieldName, ReadonlyArray<NamedValue>>
	readonly types: ReadonlyMap<FieldName, ScalarType>
}

/** A node with each input replaced by that input's view (PropsView). */
export type ViewReading = NodeOver<ValueRefs<PropsView>>

/**
 * What a node's steps read of an input: the input, the names it fixes its columns to (fixedNames), and its attributes'
 * types (Props.types).
 */
interface Fixes {
	readonly node: RelNode
	readonly fixed: ReadonlyMap<FieldName, ReadonlyArray<NamedValue>>
	readonly types: ReadonlyMap<FieldName, ScalarType>
}

/** A node with each input replaced by what its steps read of it (Fixes). */
type StepsReading = NodeOver<ValueRefs<Fixes>>

/** One kind of node as its steps read it (StepsReading). */
type StepsReadingOf<K extends RelNode["kind"]> = KindOver<K, ValueRefs<Fixes>>

/** One kind of node as the logical analysis reads it. */
type ReadingOf<K extends RelNode["kind"]> = KindOver<K, ValueRefs<Props>>

/** The stored facts a column of the node was read from (Props.provenance): none for a column it holds none for. */
export const provenanceOf = (
	props: Pick<Props, "provenance">,
	column: FieldName
): ReadonlyArray<Provenance> => props.provenance.get(column) ?? noFacts

/** The facts of a column read from no stored fact, one list every such column shares. */
const noFacts: ReadonlyArray<Provenance> = Object.freeze([])

/**
 * The provenance of a node: its rule read once for each column of its heading, kept for each column read from a stored
 * fact, so a column read from none, and any other name, has none.
 */
const provenanceOver = (
	columns: ReadonlyArray<FieldName>,
	of: (column: FieldName) => ReadonlyArray<Provenance>
): ReadonlyMap<FieldName, ReadonlyArray<Provenance>> => {
	const read = new Map<FieldName, ReadonlyArray<Provenance>>()
	for (const c of columns) {
		const facts = of(c)
		if (facts.length > 0) {
			read.set(c, facts)
		}
	}
	return read
}

/** The rule of a column read from no stored fact. */
const noProvenance = (): ReadonlyArray<Provenance> => noFacts

/** The provenance of a node no column of which is read from a stored fact, one every such node shares. */
const noneRead: ReadonlyMap<FieldName, ReadonlyArray<Provenance>> = new Map()

export interface PropsEnv {
	/** The scope of a node (ir/dag.ts nodeScopes): the columns of other nodes a lateral source reads. */
	readonly scope: (node: RelNode) => NodeScope
	/** Whether a Base over a view is keyed by the keys stamped on it (ir/rel.ts ViewBase view); without them it states
	 * no key, and is keyed by its whole heading, as any set is. */
	readonly keyedViews: boolean
	/** Where the analysis's searches work (PropsScratch): made with the environment, read one node at a time. */
	/**
	 * The containments the analysis's evidence holds (logical/annotate.ts LogicalEnv), each with its laws and context,
	 * and the execution context they must hold in: a Base states the dependencies its containments give it only where
	 * its containment's evidence is among them, admitted in `context` (containedDependencies).
	 */
	readonly containments: ReadonlyArray<ContainmentFact>
	readonly context: TemplateContext
	readonly scratch: PropsScratch
}

/**
 * Where an analysis's searches over its nodes work, each array grown to the largest node it has held, so a node no
 * larger than one before it allocates none of them: the key search's (logical/closure.ts FactorScratch); and the values
 * of the expressions its projections compute (ir/expr.ts ExprValues), each expression interned once an analysis. Made
 * once an analysis (logical/annotate.ts), never held by a node's properties.
 */
export interface PropsScratch {
	readonly factors: FactorScratch
	readonly values: ExprValues
}

/** A fresh scratch for an analysis's searches (PropsScratch). */
export const propsScratch = (): PropsScratch => ({
	factors: new FactorScratch(),
	values: new ExprValues()
})

/**
 * The premise of a stored relation's declared key: the installed constraint the naming door names for it, its primary
 * key or a candidate key.
 */
export const storedKeyPremise = (relation: string, fields: KeySet, primary: boolean): Premise =>
	primary
		? {
				kind: "constraint",
				constraint: identifierOf(identity.primaryKey(relation)),
				constraintKind: "primaryKey"
			}
		: {
				kind: "constraint",
				constraint: identifierOf(identity.key(relation, fields)),
				constraintKind: "unique"
			}

/** The premise of a derived relation's inherited key: the unique index of the table `table` holds its rows in, which
 * the naming door names. */
export const derivedKeyPremise = (
	relation: string,
	table: Identity<"view">,
	fields: KeySet
): Premise => ({
	kind: "constraint",
	constraint: identifierOf(identity.derivedKey(relation, table, fields)),
	constraintKind: "uniqueIndex"
})

export const fixedEqual = (a: Fixed, b: Fixed): boolean => {
	switch (a.kind) {
		case "literal":
			return b.kind === "literal" && a.key === b.key
		case "param":
			return b.kind === "param" && a.param === b.param
		case "outer":
			return b.kind === "outer" && a.node === b.node && a.column === b.column
		case "expr":
			return false
	}
}

/**
 * What an expression is per evaluation of a node whose own rows' columns are those of `locals` (valueAt): fixed (a
 * literal, a parameter, an outer column, or a computation over those), or `local`, a function of the node's own rows,
 * which no evaluation fixes. Fixed itself is also what a fixed column holds (physical/props.ts FixedFact), where no
 * value is local, so the local arm is this union's alone.
 */
export type ValueAt = Fixed | { readonly kind: "local" }

const local: ValueAt = Object.freeze({ kind: "local" })

/** What an expression is per evaluation of a node whose own rows' columns are those of `locals` (ValueAt). */
export const valueAt = (e: ScalarExpr, locals: ReadonlySet<NodeId>): ValueAt => {
	if (e.deps.nodes.some((n) => locals.has(n))) {
		return local
	}
	switch (e.kind) {
		case "literal":
			return { kind: "literal", literal: e.value, key: nativeEqualityKey(e.value) }
		case "param":
			return { kind: "param", param: e.param }
		case "column":
			return { kind: "outer", node: e.column.node, column: e.column.name }
		case "value":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "cases":
		case "variant":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return { kind: "expr" }
	}
}

/**
 * The input column an expression a Filter or a ProjectSet evaluates over its input copies: its compared value's column.
 * Such an expression reads its input alone, since outer values enter a node only through the scope expressions of a
 * region or a take (ir/dag.ts nodeScopes), and the one constructor refuses a row expression that reads any other node
 * (ir/dag.ts relNode), so every column it names is one of its input's.
 */
const copiedColumn = (e: ScalarExpr): FieldName | undefined => {
	const u = comparedValue(e)
	return u.kind === "column" ? u.column.name : undefined
}

/** The columns of `node` an expression reads, in first-visit order of its closure (expr.ts exprClosure). */
export const readColumns = (e: ScalarExpr, node: NodeId): ReadonlyArray<FieldName> => {
	const out = new Set<FieldName>()
	for (const at of exprClosure([e])) {
		if (at.kind === "column" && at.column.node === node) {
			out.add(at.column.name)
		}
	}
	return [...out]
}

interface NodeColumn {
	readonly node: NodeId
	readonly column: FieldName
}

/** The column references an expression's closure makes to `locals`, in first-visit order (expr.ts exprClosure). */
const localRefs = (e: ScalarExpr, locals: ReadonlySet<NodeId>): ReadonlyArray<NodeColumn> => {
	const out: Array<NodeColumn> = []
	for (const at of exprClosure([e])) {
		if (at.kind === "column" && locals.has(at.column.node)) {
			out.push({ node: at.column.node, column: at.column.name })
		}
	}
	return out
}

/** The outer references among `refs` to `locals`. */
const refsTo = (refs: OuterRefs, locals: ReadonlySet<NodeId>): ReadonlyArray<NodeColumn> => {
	const out: Array<NodeColumn> = []
	for (const [node, columns] of refs) {
		appendAll(out, locals.has(node) ? [...columns].map((column) => ({ node, column })) : [])
	}
	return out
}

/**
 * The operands of a predicate's top-level connectives `fn`, each distinct one once in the order it first appears, or the
 * predicate itself. A conjunction is the set of its conjuncts and a disjunction of its disjuncts, so one an expression
 * shares in several places is one operand, and a predicate has no more operands than distinct expressions. The operands
 * wait on a heap stack, pushed last to first so the first is popped first, so a connective nests to any depth.
 */
const connectiveOperands = (e: ScalarExpr, fn: "and" | "or"): ReadonlyArray<ScalarExpr> => {
	const out: Array<ScalarExpr> = []
	const seen = new Set<ScalarExpr>()
	const stack = [e]
	for (let x = stack.pop(); x !== undefined; x = stack.pop()) {
		if (seen.has(x)) {
			continue
		}
		seen.add(x)
		if (x.kind === "op" && nativeOp(x.op)?.fn === fn) {
			appendAll(stack, x.args.toReversed())
		} else {
			out.push(x)
		}
	}
	return out
}

/** The conjuncts of a predicate: the operands of its top-level `and`s (connectiveOperands). */
export const conjuncts = (e: ScalarExpr): ReadonlyArray<ScalarExpr> => connectiveOperands(e, "and")

/** The disjuncts of a predicate: the operands of its top-level `or`s (connectiveOperands). */
export const disjuncts = (e: ScalarExpr): ReadonlyArray<ScalarExpr> => connectiveOperands(e, "or")

/** The two operands of a binary native equality, or undefined when the expression is not one. */
export const equalityOperands = (e: ScalarExpr): readonly [ScalarExpr, ScalarExpr] | undefined => {
	if (e.kind !== "op") {
		return undefined
	}
	const [x, y, ...more] = e.args
	return x !== undefined && y !== undefined && more.length === 0 && nativeOp(e.op)?.fn === "eq"
		? [x, y]
		: undefined
}

/** A node's columns and the dependencies it states over its attributes, which its closures read, with its reading
 * and attachment, which say what value each step fixes a column to. */
interface Table {
	readonly node: { readonly id: NodeId }
	readonly reading: StepsReading
	readonly relative: Relative
	readonly outer: OuterRefs
	readonly columns: ReadonlyArray<FieldName>
	readonly stated: Rows
	/** Where each row's step reads the value it fixes each of its targets to, in the row's target order (sourcesOf). */
	readonly sources: StepSources
	readonly naming: Naming<FixedName>
}

/** What a node's steps are read against: its table but what they are read into (sourcesOf, namingOf). */
type Steps = Omit<Table, "naming" | "sources">

/** A node's attributes: its heading, then its hidden attributes. */
const attributesOf = (props: Pick<Table, "stated">): Attributes => props.stated.attributes

/** A value a fixed column holds that names it: a literal, a parameter or an outer column. */
export type FixedName = Exclude<Fixed, { readonly kind: "expr" }>

/**
 * A name of the value a fixed column holds, with its derivation from nothing, whose first step to reach the column
 * names it, as the test kernel reads a derivation's value (test/support/keys/kernel.ts).
 */
export interface NamedValue {
	readonly name: FixedName
	readonly derivation: Implication
}

/** The name a value gives what it is: a literal, a parameter, an outer column; none for a computation, which names no
 * value, nor for a value of the node's own rows, which varies with them. */
const namedOf = (v: ValueAt): FixedName | undefined => {
	switch (v.kind) {
		case "literal":
		case "param":
		case "outer":
			return v
		case "expr":
		case "local":
			return undefined
	}
}

/**
 * What `start` determines at a node, under its dependencies, each column reached by a step naming its value where one
 * does: the derivation a rule stores, and a fixed column's value, are read off it, so they name the value wherever a
 * step names it.
 */
const closureOf = (props: Pick<Table, "stated" | "naming">, start: Bits): Closure<FixedName> =>
	closure(props.stated, start, props.naming)

/**
 * What `start` determines at a node, each column reached by the first step to fire: what a key determines, whose
 * derivation holds only the steps the key needs to determine the heading, whatever values they name.
 */
const coverOf = (props: Pick<Table, "stated">, start: Bits): Closure<never> =>
	closure<never>(props.stated, start, namesNothing)

/**
 * What `start` determines at a node a parent reads: for the empty start, the closure of nothing the node carries
 * (Props.nothing); for any other, its closure there (closureOf).
 */
const reachedFrom = (input: Props, start: Bits): Closure<FixedName> =>
	isEmpty(start) ? input.nothing : closureOf(input, start)

/** The columns of a node fixed per evaluation: what nothing determines. */
export const fixedColumns = (props: Props): ReadonlyArray<FieldName> => [...props.fixed.keys()]

/**
 * Whether `columns` tell a node's rows apart as facts, two rows equal on them one fact: a key (prove), or the whole
 * heading of rows told apart as a set's members alone (Distinctness `members`), no two of which hold the same values, a
 * float's -0 and +0 two values (scalar/values/identity.ts), though two may be natively equal and the node claims no key.
 */
export const identifiesFacts = (props: Props, columns: ReadonlyArray<FieldName>): boolean =>
	props.prove(columns) !== undefined ||
	(props.distinct === "members" && props.columns.every((c) => columns.includes(c)))

/** A column fixed to no name: one the node does not fix. */
const unnamed: ReadonlyArray<NamedValue> = []

/** Every name of the value a fixed column holds per evaluation, none when the column is not fixed (Props.fixed). */
export const fixedNames = (props: Fixes, column: FieldName): ReadonlyArray<NamedValue> =>
	props.fixed.get(column) ?? unnamed

/**
 * A name an input gives one of its columns, read at the node `props` are of: a literal and a parameter name one value
 * wherever they are read, and an outer column names one per evaluation of the node only where the node reads it from
 * outside (Props.outer). A column the node binds, a region's occurrence source's or a semi-join's left input's, holds
 * one value per row of the node, so it names none of the node's values, as an expression reading it names none
 * (valueAt).
 */
const nameAt = (props: Pick<Table, "outer">, name: FixedName): FixedName | undefined =>
	name.kind !== "outer" || props.outer.get(name.node)?.has(name.column) === true ? name : undefined

/**
 * The value the closure of nothing of `input` names its fixed column by, the first of its names, which the derivations
 * a parent carries from that closure read, read at the parent `props` are of (nameAt); a computation where it has none
 * or where the parent binds what it names.
 */
const firstNameAt = (
	props: Pick<Table, "outer">,
	input: Fixes,
	column: FieldName
): FixedName | undefined => {
	const first = input.fixed.get(column)?.[0]?.name
	return first === undefined ? undefined : nameAt(props, first)
}

/** The names `input` fixes its column to that name values of the node `props` are of (nameAt), in the input's order. */
const namesAt = (
	props: Pick<Table, "outer">,
	input: Fixes,
	column: FieldName
): ReadonlyArray<NamedValue> =>
	fixedNames(input, column).filter((v) => nameAt(props, v.name) !== undefined)

/**
 * Each column the closure of nothing reaches, with every name a step fixes it to: first the one the closure reached it
 * by, then each further one a step gives it, until none adds a name. A step that carries an input's column carries each
 * name the input fixes it to, by a step like it over the input's derivation of that name; an equality carries each name
 * of its other column. So the names are every value the node's steps fix the column to, in any order of its steps.
 * Each name rests on the derivation the step that gives it offers it by, the first's too (Fixing firstDerivation): the
 * steps before the step and then the step, over the input's derivation of that name alone where it carries an input's
 * column, never on everything the step's row reaches beside it, so a name rests on the same steps whichever step of
 * the node's reached the column first.
 */
const fixedOver = (props: Table, reached: Closure<FixedName>): FixedNames =>
	new FixedNames(props, reached)

/**
 * The names a step offers the column it fixes (`Fixing`), as data: its own value's name, or none where its own value
 * names nothing (`opaque`); the names of the column an equality reads, a list FixedNames grows as it goes; the names an
 * input fixes the column a rule carries to, with the step like the rule's over each name's derivation; or the names a
 * union's arms agree on, each with every arm's derivation.
 */
type Offers =
	| { readonly kind: "own"; readonly name: FixedName }
	| { readonly kind: "opaque" }
	| { readonly kind: "column"; readonly names: ReadonlyArray<NamedValue> }
	| {
			readonly kind: "input"
			readonly names: ReadonlyArray<NamedValue>
			readonly over: (derivation: Implication) => Dependency
	  }
	| {
			readonly kind: "arms"
			readonly names: ReadonlyArray<{
				readonly name: FixedName
				readonly arms: NonEmptyReadonlyArray<Implication>
			}>
	  }

/** A name's identity, as fixedEqual compares two names: a literal by its key, a parameter by its id, an outer column. */
export const fixedNameKey = (name: FixedName): string => {
	switch (name.kind) {
		case "literal":
			return `l${name.key}`
		case "param":
			return `p${name.param}`
		case "outer":
			return `o${name.node}\u0000${name.column}`
	}
}

/**
 * The names a fixed column holds so far (FixedNames), in the order they were added, and their identities (fixedNameKey): an
 * offer of a name the column holds is found in one lookup, where it was compared with every name held.
 */
class HeldNames {
	readonly list: Array<NamedValue> = []
	/** Each name's identity, in the list's order. */
	readonly keys: Array<string> = []
	readonly #keys = new Set<string>()

	has(name: FixedName): boolean {
		return this.#keys.has(fixedNameKey(name))
	}

	add(values: ReadonlyArray<NamedValue>): void {
		for (const v of values) {
			const key = fixedNameKey(v.name)
			this.list.push(v)
			this.keys.push(key)
			this.#keys.add(key)
		}
	}
}

/**
 * A step of a node that fixes `column`, a column its closure of nothing reaches, as the names it offers the column
 * (`FixedNames`): its own value's, or each name of the column an equality reads, of the input column a rule carries, or
 * that a union's arms agree on, where it reads them worked out once (stepSource). An equality offers its column's
 * names as FixedNames gives them, a list that only grows; every other step's offers are fixed when it is made. Each
 * offer is made once (`fresh`): one made adds nothing when made again, its name held from then on or its derivation
 * reaching the column before its last step for good. An offer's derivation is the steps before the step, those that
 * reach its determinants (worked out once, the first time an offer needs them) or, for a name an equality reads, the
 * name's own, and then the step that gives it.
 */
class Fixing {
	readonly column: FieldName
	/** The names `column` holds so far, which the step's offers are added to. */
	readonly held: HeldNames
	readonly #reached: Closure<FixedName>
	readonly #row: Row
	readonly #offers: Offers
	#made = 0
	/**
	 * The derivation steps that reach the step's determinants, and whether one of them reaches the column, once an offer
	 * has needed them: every offer but an equality's reads them.
	 */
	readonly #determinants = new Lazy<{
		readonly steps: ReadonlyArray<Dependency>
		readonly reach: boolean
	}>()

	constructor(
		column: FieldName,
		held: HeldNames,
		reached: Closure<FixedName>,
		row: Row,
		offers: Offers
	) {
		this.column = column
		this.held = held
		this.#reached = reached
		this.#row = row
		this.#offers = offers
	}

	/**
	 * The names the offers the step makes now give the column beside the names it holds, each offer made once from now
	 * on: those it has not made, in their order. An offer of a name the column holds gives none, nor one whose derivation
	 * reaches the column before its last step, which names it by that earlier step.
	 */
	fresh(): ReadonlyArray<NamedValue> {
		const made = this.#made
		const count = this.offered
		this.#made = count
		const added: Array<NamedValue> = []
		for (let i = made; i < count; i++) {
			const name = this.#nameAt(i)
			if (this.held.has(name)) {
				continue
			}
			const before = this.#beforeAt(i)
			if (before.reach) {
				continue
			}
			added.push({ name, derivation: implication([], [...before.steps, this.#stepAt(i)]) })
		}
		return added
	}

	/**
	 * The derivation of the step's first offer, where the step reached the column first and its closure names the column
	 * by that offer's name: the steps before the step and then the step, as every later offer's is, so the name rests on
	 * what gives it alone, never on what the step's row reaches beside it.
	 */
	firstDerivation(): Implication {
		return implication([], [...this.#beforeAt(0).steps, this.#stepAt(0)])
	}

	/** How many offers the step has made. */
	get made(): number {
		return this.#made
	}

	/** How many offers the step offers now. */
	get offered(): number {
		const offers = this.#offers
		switch (offers.kind) {
			case "own":
				return 1
			case "opaque":
				return 0
			case "column":
			case "input":
			case "arms":
				return offers.names.length
		}
	}

	#nameAt(i: number): FixedName {
		const offers = this.#offers
		switch (offers.kind) {
			case "own":
				return offers.name
			case "opaque":
				return defect("an offer the step counts: an opaque step counts none")
			case "column":
			case "input":
			case "arms":
				return defined(offers.names[i], "an offer the step counts").name
		}
	}

	/** The steps before the step an offer makes, and whether one of them reaches the column. */
	#beforeAt(i: number): { readonly steps: ReadonlyArray<Dependency>; readonly reach: boolean } {
		const offers = this.#offers
		const reaching = (steps: ReadonlyArray<Dependency>) => ({
			steps,
			reach: steps.some((step) => step.to.includes(this.column))
		})
		if (offers.kind === "column") {
			return reaching(
				defined(offers.names[i], "a name the equality's column holds").derivation.steps
			)
		}
		return this.#determinants.read(() =>
			reaching(derivation(this.#reached, positions(this.#row.from)).steps)
		)
	}

	#stepAt(i: number): Dependency {
		const offers = this.#offers
		switch (offers.kind) {
			case "own":
			case "opaque":
			case "column":
				return this.#row.dependency
			case "input":
				return offers.over(defined(offers.names[i], "an offer the step counts").derivation)
			case "arms":
				return armsAgree(this.column, defined(offers.names[i], "an offer the step counts").arms)
		}
	}
}

/** The step `row` of a node whose closure of nothing is `reached`, fixing `column`, as a Fixing. */
const fixingOf = (
	props: Table,
	reached: Closure<FixedName>,
	row: Row,
	column: FieldName,
	held: HeldNames,
	namesOf: (column: FieldName) => ReadonlyArray<NamedValue>,
	source: StepSource
): Fixing => {
	const offers = (o: Offers): Fixing => new Fixing(column, held, reached, row, o)
	switch (source.kind) {
		case "own":
			return offers({ kind: "own", name: source.name })
		case "opaque":
			return offers({ kind: "opaque" })
		case "column":
			return offers({ kind: "column", names: namesOf(source.column) })
		case "input":
			return offers({
				kind: "input",
				names: namesAt(props, source.input, source.column),
				over: source.over
			})
		case "arms":
			return offers({ kind: "arms", names: commonNames(source.arms, column) })
	}
}

/**
 * The names of the fixed columns of the node `props` are of, worked out again from its properties (FixedNames), its steps'
 * sources with them: what a reader that holds the node's properties, not its table, reads the work of.
 */
export const fixedNamesOf = (props: Props): FixedNames => {
	const steps: Steps = { ...props, reading: props.view.reading }
	return new FixedNames(
		{ ...steps, naming: props.naming, sources: sourcesOf(steps) },
		props.nothing
	)
}

/**
 * The names of each column a node's closure of nothing `reached` reaches (fixedOver), worked out semi-naively: each
 * step that fixes a reached column from reached determinants is a Fixing, made once, its source worked out once; each
 * column's first name, the one its closure names it by, is the first offer of the step that reached it, given in the
 * order the closure reached the columns, so an equality's copies its other column's first name; each round makes every
 * step's fresh offers, in the node's step order, its names added after the step's offers are read, until a round adds
 * none. A step's offers once made add nothing again, so the names are those every round re-reading every step's every
 * offer gave, in the same order, where each round worked out every step's source and made every offer again.
 */
export class FixedNames {
	readonly names: ReadonlyMap<FieldName, ReadonlyArray<NamedValue>>
	/** Each name's identity (fixedNameKey), by column, in its names' order. */
	readonly keys: ReadonlyMap<FieldName, ReadonlyArray<string>>
	/** The rounds it ran, the last adding no name. */
	readonly rounds: number
	/** The offers it made, each once. */
	readonly made: number
	/** The offers its steps offer when it is done: as many as it made. */
	readonly offered: number

	constructor(props: Table, reached: Closure<FixedName>) {
		const names = new Map<FieldName, HeldNames>()
		for (const p of reached.sequence) {
			names.set(attributeAt(props.stated.attributes, p), new HeldNames())
		}
		const namesOf = (c: FieldName): ReadonlyArray<NamedValue> => names.get(c)?.list ?? []
		/** Each row's steps, at the row's index: the row that reached a named column gives it its first name. */
		const byRow = new Map<number, ReadonlyArray<Fixing>>()
		for (const [i, { row, targets }] of props.sources.entries()) {
			if (!subsetOf(row.from, reached.reached)) {
				continue
			}
			const steps: Array<Fixing> = []
			for (const { column, source } of targets) {
				const held = names.get(column)
				if (held !== undefined) {
					steps.push(fixingOf(props, reached, row, column, held, namesOf, source))
				}
			}
			byRow.set(i, steps)
		}
		const fixings = [...byRow.values()].flat()
		for (const [k, p] of reached.sequence.entries()) {
			const first = reached.named.get(p)
			if (first === undefined) {
				continue
			}
			const column = attributeAt(props.stated.attributes, p)
			const reaching = defined(
				byRow.get((reached.steps[k] ?? 0) - 1)?.find((f) => f.column === column),
				"the step that reached a named column fixes it"
			)
			reaching.held.add([{ name: first, derivation: reaching.firstDerivation() }])
		}
		let made = 0
		let rounds = 0
		for (let changed = true; changed;) {
			changed = false
			rounds += 1
			for (const fixing of fixings) {
				const before = fixing.made
				const added = fixing.fresh()
				made += fixing.made - before
				fixing.held.add(added)
				changed = changed || added.length > 0
			}
		}
		this.names = new Map([...names].map(([column, held]) => [column, held.list]))
		this.keys = new Map([...names].map(([column, held]) => [column, held.keys]))
		this.rounds = rounds
		this.made = made
		this.offered = fixings.reduce((n, fixing) => n + fixing.offered, 0)
	}
}

/**
 * What a step reads the value it fixes `column` to from: its own value, by the name it gives it (a literal, a
 * parameter, an outer column; none for a computation or a hidden attribute); another column of the node, an equality's; an input's column, whose value it carries, with the step
 * like it that carries the column alone over another derivation of the input; or a union's arms, which agree on it.
 */
type StepSource =
	| { readonly kind: "own"; readonly name: FixedName }
	| { readonly kind: "opaque" }
	| { readonly kind: "column"; readonly column: FieldName }
	| {
			readonly kind: "input"
			readonly input: Fixes
			readonly column: FieldName
			readonly over: (derivation: Implication) => Dependency
	  }
	| { readonly kind: "arms"; readonly arms: NonEmptyReadonlyArray<Fixes> }

/**
 * Each row of a node's table with where its step reads the value it fixes each of its targets to (sourcesOf): the
 * target's position and column, in the row's target order, rows in table order.
 */
type StepSources = ReadonlyArray<{
	readonly row: Row
	readonly targets: ReadonlyArray<{
		readonly at: number
		readonly column: FieldName
		readonly source: StepSource
	}>
}>

/** A step's own value that names nothing: a computation's, and what a hidden attribute holds. */
const opaque: StepSource = { kind: "opaque" }
/** A step's own value, by the name it gives it (namedOf), opaque where it names none. */
const own = (value: ValueAt): StepSource => {
	const name = namedOf(value)
	return name === undefined ? opaque : { kind: "own", name }
}

/**
 * The attribute of the input or occurrence `scope` a node's hidden attribute names (ir/keys.ts hiddenAttribute), none
 * for an attribute of another name: an input's hidden attribute the node keeps under its own name names itself.
 */
const hiddenColumnOf = (scope: string, attribute: FieldName): FieldName | undefined => {
	const prefix = `${scope}\u0000`
	return attribute.startsWith(prefix) ? grizzleFieldName(attribute.slice(prefix.length)) : undefined
}

/**
 * The input whose rows a node keeps, whose dependencies its `kept` rule carries (an intersection's right side's are its
 * `intersected` rule's); none for a node that keeps no input's rows.
 */
const keptInputOf = <P>(reading: NodeOver<ValueRefs<P>>): P | undefined => {
	switch (reading.kind) {
		case "Filter":
		case "Take":
		case "Produce":
		case "OrderedResult":
		case "Window":
		case "Step":
			return reading.input
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
		case "Intersect":
			return reading.left
		case "ApproximateNearest":
			return reading.source
		case "Attach":
			return reading.parent
		case "Forbid":
			return reading.violation
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "ProjectSet":
		case "Union":
		case "Group":
		case "Recursive":
		case "SelfRef":
		case "OrderedSetAggregate":
		case "Call":
			return undefined
	}
}

/** The input a carried rule's derivation is held at: the kept input's, an intersection's right side's, a group's input's. */
const carriedInputOf = <P>(
	reading: NodeOver<ValueRefs<P>>,
	rule: "kept" | "intersected" | "grouped"
): P => {
	switch (rule) {
		case "kept":
			return defined(keptInputOf(reading), "a kept rule's node keeps an input's rows")
		case "intersected":
			if (reading.kind !== "Intersect") {
				defect("an intersected rule is an intersection's")
			}
			return reading.right
		case "grouped":
			if (reading.kind !== "Group" && reading.kind !== "OrderedSetAggregate") {
				defect("a grouped rule is a group's")
			}
			return reading.input
	}
}

/** The constructor of each carried rule, which carries an input's derivation of one column again. */
const carriers = {
	kept: rowsKeep,
	intersected: rightKeeps,
	grouped: groupKeeps
} as const

/** A region's occurrence as its steps read it: its bindings by the variable bound and its constants by their column. */
interface OccurrenceIndex {
	readonly occurrence: StepsReadingOf<"MatchRegion">["occurrences"][number]
	readonly bindings: ReadonlyMap<
		string,
		StepsReadingOf<"MatchRegion">["occurrences"][number]["bindings"][number]
	>
	readonly constants: ReadonlyMap<
		string,
		StepsReadingOf<"MatchRegion">["occurrences"][number]["constants"][number]
	>
}

/**
 * What a node's steps read of its reading, by name, each the first the reading lists: a projection's outputs by name, a
 * region's occurrences by their id and the locals its scope expressions read, as stepSource reads them for every target
 * of every step, so each is one lookup where it was a scan of the reading.
 */
type ReadingIndex =
	| {
			readonly kind: "projection"
			readonly node: StepsReadingOf<"ProjectSet">
			readonly outputs: ReadonlyMap<FieldName, StepsReadingOf<"ProjectSet">["out"][number]>
	  }
	| {
			readonly kind: "region"
			readonly node: StepsReadingOf<"MatchRegion">
			readonly occurrences: ReadonlyMap<OccurrenceId, OccurrenceIndex>
			readonly locals: ReadonlySet<NodeId>
	  }
	| { readonly kind: "other" }

/** The first value of each key of `items`, in their order: what a scan for the first item of a key finds. */
const firstBy = <K, V>(items: ReadonlyArray<V>, key: (item: V) => K): ReadonlyMap<K, V> => {
	const out = new Map<K, V>()
	for (const item of items) {
		const k = key(item)
		if (!out.has(k)) {
			out.set(k, item)
		}
	}
	return out
}

/** A node's reading indexed for its steps (ReadingIndex). */
const readingIndex = (props: Steps): ReadingIndex => {
	const node = props.reading
	if (node.kind === "ProjectSet") {
		return { kind: "projection", node, outputs: firstBy(node.out, (o) => o.name) }
	}
	if (node.kind === "MatchRegion") {
		return {
			kind: "region",
			node,
			occurrences: firstBy(
				node.occurrences.map((occurrence) => ({
					occurrence,
					bindings: firstBy(occurrence.bindings, (b) => b.var.name),
					constants: firstBy(occurrence.constants, (k) => k.column)
				})),
				(o) => o.occurrence.id
			),
			locals: regionLocals(props.node.id, node)
		}
	}
	return { kind: "other" }
}

/** Where step `d` reads the value it fixes `column` to at a node. */
/** The keys of a group's node, none of any other. */
const groupKeysOf = <P>(reading: NodeOver<ValueRefs<P>>): ReadonlyArray<FieldName> =>
	reading.kind === "Group" || reading.kind === "OrderedSetAggregate" ? reading.keys : []

const stepSource = (
	props: Steps,
	index: ReadingIndex,
	d: Dependency,
	column: FieldName
): StepSource => {
	const node = props.reading
	const rule = d.rule
	switch (rule.rule) {
		case "fixed":
			return own(fixedWitnessValue(props, rule.witness, column))
		case "correlated": {
			if (index.kind !== "region") {
				defect("a correlated variable is a region's")
			}
			const corr = defined(
				index.node.correlated[rule.index],
				"a correlated rule's index names a correlated variable of its region"
			)
			return own(valueAt(corr.expr, index.locals))
		}
		case "equal":
			return {
				kind: "column",
				column: defined(d.from[0], "an equality's step is determined by its one column")
			}
		case "match": {
			if (index.kind !== "region") {
				defect("a match binds a variable of its region")
			}
			const occurrence = defined(
				index.occurrences.get(rule.occurrence),
				"a match rule's occurrence is one of its region's"
			)
			/** A hidden attribute of the occurrence is bound to no variable: it holds its source column's value. */
			const sourceColumn =
				occurrence.bindings.get(column)?.column ?? hiddenColumnOf(rule.occurrence, column)
			if (sourceColumn === undefined) {
				return opaque
			}
			const constant = occurrence.constants.get(sourceColumn)
			if (constant !== undefined) {
				return own(valueAt(constant.expr, index.locals))
			}
			return {
				kind: "input",
				input: occurrence.occurrence.source,
				column: sourceColumn,
				over: (source) => matchBinds(d.from, [column], rule.occurrence, source)
			}
		}
		case "projection": {
			if (index.kind !== "projection") {
				defect("a projection's rule is a projection's")
			}
			const projection = index.node
			const input = projection.input.node.id
			/** A hidden attribute of the input is no output: it holds the input attribute it names. */
			const out = index.outputs.get(column)
			if (out === undefined) {
				return {
					kind: "input",
					input: projection.input,
					column: hiddenColumnOf(input, column) ?? column,
					over: (derived) => projectionCloses(d.from, [column], derived)
				}
			}
			const copied = copiedColumn(out.expr)
			return copied === undefined
				? own(valueAt(out.expr, new Set([input])))
				: {
						kind: "input",
						input: projection.input,
						column: copied,
						over: (derived) => projectionCloses(d.from, [column], derived)
					}
		}
		case "kept":
		case "intersected":
		case "grouped": {
			const input = carriedInputOf(node, rule.rule)
			const carry = carriers[rule.rule]
			const hidden = hiddenColumnOf(input.node.id, column)
			/**
			 * A fold of no keys has its one row over an empty input too, so a column of the input it does not deliver
			 * holds no value of its row: a group's keys, a row of the input every row of the group holds.
			 */
			const unkeyedFold = rule.rule === "grouped" && groupKeysOf(node).length === 0
			if (hidden !== undefined && unkeyedFold) {
				return opaque
			}
			return {
				kind: "input",
				input,
				column: hidden ?? column,
				over: (derived) => carry(d.from, [column], derived)
			}
		}
		case "paired": {
			if (node.kind !== "SemiJoin") {
				defect("a semi-join keeps its right side's dependencies at its pairs")
			}
			const derived = new Set([...rule.input.from, ...rule.input.steps.flatMap((s) => s.to)])
			const pair = defined(
				pairsOf(node.on, node.left.node.id, node.right.node.id).find(
					(p) => p.left === column && derived.has(p.right)
				),
				"a paired column's pair with a right column the right side's derivation reaches"
			)
			return {
				kind: "input",
				input: node.right,
				column: pair.right,
				over: (right) => pairedKeeps(d.from, [column], right)
			}
		}
		case "agreed":
			if (node.kind !== "Union") {
				defect("the arms that agree on a column are a union's")
			}
			return { kind: "arms", arms: unionArms(node.groups) }
		case "declared":
		case "contained":
		case "viewAlternative":
		case "generated":
		case "group":
		case "atMostOne":
		case "distinct":
		case "produced":
		case "ranked":
		case "marked":
		case "numbered":
		case "unionKey":
		case "separated":
			return opaque
	}
}

/**
 * The names every arm of a union fixes `column` to, in the order of their identities (fixedNameKey), each with every
 * arm's derivation of it: a shared name is one value in every arm, so the union's column holds it in every row. An
 * arm's names are a set, whatever order its steps gave them in, so the first, which names the union's column, is the
 * same in any order of the arms and of their steps.
 */
const commonNames = (
	arms: NonEmptyReadonlyArray<Fixes>,
	column: FieldName
): ReadonlyArray<{ readonly name: FixedName; readonly arms: NonEmptyReadonlyArray<Implication> }> =>
	fixedNames(arms[0], column)
		.flatMap((v) => {
			const derivations = everyArm(
				arms,
				(a) => fixedNames(a, column).find((x) => fixedEqual(x.name, v.name))?.derivation
			)
			return derivations === undefined ? [] : [{ name: v.name, arms: derivations }]
		})
		.toSorted((a, b) => compareStrings(fixedNameKey(a.name), fixedNameKey(b.name)))

/**
 * Where a step reads the name of the value it fixes `column` to at a node: a literal, a parameter or an outer column of
 * its own, or none for a computation. A rule that carries the column from an input reads the name its input's closure of
 * nothing gives it, read at the node (firstNameAt), as the derivation the rule carries does; a union's agreement reads
 * the first name its arms share, as its derivations do; an equality reads the name its other column holds when the
 * closure names one (a copy), none for a column the node lacks.
 */
const nameSourceOf = (
	props: Steps,
	source: StepSource,
	column: FieldName
): NameSource<FixedName> => {
	switch (source.kind) {
		case "own":
			return { kind: "value", value: source.name }
		case "opaque":
			return namesNone
		case "column": {
			const at = props.stated.attributes.at.get(source.column)
			return at === undefined ? namesNone : { kind: "copy", at }
		}
		case "input": {
			const name = firstNameAt(props, source.input, source.column)
			return name === undefined ? namesNone : { kind: "value", value: name }
		}
		case "arms": {
			const [first] = commonNames(source.arms, column)
			return first === undefined ? namesNone : { kind: "value", value: first.name }
		}
	}
}

/** The naming of a node's steps (Props.naming): each row's source of the name it gives each target, in its order. */
const namingOf = (props: Steps, sources: StepSources): Naming<FixedName> =>
	namingOver(
		props.stated,
		sources.map(({ targets }) => targets.map((t) => nameSourceOf(props, t.source, t.column)))
	)

/**
 * Where each row of a node reads the value its step fixes each target to (stepSource), in the row's target order: worked
 * out once per node, here alone, and read by its naming (namingOf) and by the names of its fixed columns (FixedNames).
 */
const sourcesOf = (props: Steps): StepSources => {
	const index = readingIndex(props)
	return props.stated.rows.map((row) => ({
		row,
		targets: row.to.map((at) => {
			const column = attributeAt(props.stated.attributes, at)
			return { at, column, source: stepSource(props, index, row.dependency, column) }
		})
	}))
}

/** The value a fixed column holds by the witness that fixed it at the node `props` are of, a witness of the node's own. */
const fixedWitnessValue = (props: Steps, witness: FixedWitness, column: FieldName): ValueAt => {
	const node = props.reading
	switch (witness.kind) {
		case "equalValues": {
			if (node.kind !== "Filter") {
				defect("two values a conjunct equates fix a column of its filter")
			}
			const conjunct = defined(
				conjuncts(node.pred).find((e) => e.id === witness.expr),
				"an equal values witness names a conjunct of its filter"
			)
			const operands = defined(
				equalityOperands(conjunct),
				"a conjunct of two equal values is an equality"
			)
			return valueAt(operands[witness.operand], new Set([node.input.node.id]))
		}
		case "conjunct": {
			if (node.kind !== "Filter") {
				defect("a conjunct fixes a column of its filter")
			}
			const input = node.input.node.id
			const conjunct = defined(
				conjuncts(node.pred).find((e) => e.id === witness.expr),
				"a conjunct witness names a conjunct of its filter"
			)
			const operands = defined(
				equalityOperands(conjunct),
				"a conjunct that fixes a column is an equality"
			)
			const other = defined(
				operands.find((o) => copiedColumn(o) !== column),
				"an equality that fixes a column has an operand other than the column"
			)
			return valueAt(other, new Set([input]))
		}
		case "closedValue": {
			if (node.kind !== "Closed") {
				defect("a closed value fixes a column of its closed relation")
			}
			const row = defined(node.rows[0], "a column every fact agrees on has a fact")
			const literal = defined(
				row[node.heading.findIndex((h) => h.name === column)],
				"a closed value's column is a column of its relation"
			)
			return { kind: "literal", literal, key: nativeEqualityKey(literal) }
		}
		case "correlation": {
			if (node.kind !== "Take" && node.kind !== "Group") {
				defect("a correlation fixes a column of its take or its total fold")
			}
			const corr = defined(
				correlationOf(node)[witness.index],
				"a correlation's index names one of its node's"
			)
			return valueAt(corr.expr, new Set([node.input.node.id]))
		}
		case "attachCorrelation": {
			const relative = props.relative
			if (relative.kind !== "attachment" || relative.attach.id !== witness.attach) {
				defect("an attachment's correlation fixes a column of the child it relates")
			}
			const attach = relative.attach
			const pair = defined(
				attach.correlation[witness.index],
				"an attachment correlation's index names one of its pairs"
			)
			return { kind: "outer", node: attach.parent.id, column: pair.parent }
		}
	}
}

/** The nodes a region's own expressions read: its heading and its occurrences' sources. */
const regionLocals = (
	region: NodeId,
	reading: StepsReadingOf<"MatchRegion">
): ReadonlySet<NodeId> =>
	new Set<NodeId>([region, ...reading.occurrences.map((o) => o.source.node.id)])

/** A determinant a parent may carry from a node: its columns as the node states them, and as a set of its attributes. */
interface Determinant {
	readonly columns: KeySet
	readonly at: Bits
}

/**
 * The determinants a parent may carry from a node: nothing (its fixed columns), each dependency's, and each key, each set
 * of attributes once.
 */
const determinantsOf = (props: Props): ReadonlyArray<Determinant> => {
	const attributes = attributesOf(props)
	const out: Array<Determinant> = []
	const sets = new BitsSet()
	const add = (columns: KeySet, at: Bits): void => {
		if (sets.add(at)) {
			out.push({ columns, at })
		}
	}
	add([], noBits(attributes))
	for (const row of props.stated.rows) {
		add(row.dependency.from, row.from)
	}
	for (const k of props.keys) {
		add(k.key, bitsOf(attributes, k.key))
		for (const f of k.factors) {
			for (const a of f.alternatives) {
				add(a.determines.from, bitsOf(attributes, a.determines.from))
			}
		}
	}
	return out
}

/**
 * How two columns of a node are known equal in every row: by equalities alone, each step an equal dependency, a
 * projection's copies of input columns equal so, a kept input's columns equal so, or a group's keys of input columns
 * equal so, every group's key values being one input row's, which a union reads in every arm (ir/keys.ts); or by
 * determination, a match's variables bound to one source class, a correlated variable copying another.
 */
type EqualBy = "equalities" | "determination"

/**
 * That two columns of a node are equal in every row, by one step each way at the node: `there` derives `b` from `a`, and
 * `back` `a` from `b`. `statedAt` says which table states the two steps: the node's own (`node`), which its properties
 * state for it (finish), so the equality is a class edge and two dependencies at once and no rule states one without the
 * other; or an input's (`input`), whose dependencies the node carries (carried, the projection's images of its input's
 * determinants, a region's match of a source, an attachment's child), so its closure derives each column from the other
 * already.
 */
interface Equality {
	readonly a: FieldName
	readonly b: FieldName
	readonly by: EqualBy
	readonly statedAt: "node" | "input"
	readonly there: Dependency
	readonly back: Dependency
}

/** Two columns equal by an equal dependency each way, which the node states. */
const statedEquality = (a: FieldName, b: FieldName, witness: EqualWitness): Equality => ({
	a,
	b,
	by: "equalities",
	statedAt: "node",
	there: equalColumns(a, b, witness),
	back: equalColumns(b, a, witness)
})

/** A column's edge to its parent in its class's tree: the column determines its parent by `up`, the parent it by `down`. */
export interface Edge {
	readonly parent: FieldName
	readonly by: EqualBy
	readonly up: Dependency
	readonly down: Dependency
}

/**
 * The derivation at a node that one column equals another in every row, along the path between them in their class's
 * tree: by equalities alone when every edge on it is, by determination otherwise.
 */
interface EqualPath {
	readonly by: EqualBy
	readonly derivation: Implication
}

/** A column's edges up to its class's root, each with the column below it. */
const climb = (
	forest: ReadonlyMap<FieldName, Edge>,
	column: FieldName
): ReadonlyArray<readonly [FieldName, Edge]> => {
	const out: Array<readonly [FieldName, Edge]> = []
	let at = column
	let edge = forest.get(at)
	while (edge !== undefined) {
		out.push([at, edge])
		at = edge.parent
		edge = forest.get(at)
	}
	return out
}

/** The root of a column's class's tree. */
const rootIn = (forest: ReadonlyMap<FieldName, Edge>, column: FieldName): FieldName => {
	let at = column
	for (let edge = forest.get(at); edge !== undefined; edge = forest.get(at)) {
		at = edge.parent
	}
	return at
}

/**
 * The path from `a` to `b` at a node (Props.forest): up from `a` to the lowest column it shares with `b`'s way up, then
 * down to `b`. Undefined when they are of different classes.
 */
const pathOf = (
	props: Pick<Props, "forest">,
	a: FieldName,
	b: FieldName
): EqualPath | undefined => {
	const upA = climb(props.forest, a)
	const upB = climb(props.forest, b)
	const above = (start: FieldName, edges: ReadonlyArray<readonly [FieldName, Edge]>) => [
		start,
		...edges.map(([, e]) => e.parent)
	]
	const fromA = above(a, upA)
	const fromB = above(b, upB)
	const meet = fromA.find((c) => fromB.includes(c))
	if (meet === undefined) {
		return undefined
	}
	const edges = [
		...upA.slice(0, fromA.indexOf(meet)).map(([, e]) => ({ by: e.by, step: e.up })),
		...upB
			.slice(0, fromB.indexOf(meet))
			.toReversed()
			.map(([, e]) => ({ by: e.by, step: e.down }))
	]
	return {
		by: edges.every((e) => e.by === "equalities") ? "equalities" : "determination",
		derivation: implication(
			[a],
			edges.map((e) => e.step)
		)
	}
}

/** The derivation that `b` equals `a` in every row of a node by equalities alone, when its forest joins them so. */
const equalPath = (props: Props, a: FieldName, b: FieldName): Implication | undefined => {
	const path = pathOf(props, a, b)
	return path?.by === "equalities" ? path.derivation : undefined
}

/** A column equal to itself, by no step. */
const sameColumn = (column: FieldName): EqualPath => ({
	by: "equalities",
	derivation: implication([column], [])
})

/**
 * The equalities a node carries from an input's classes among the input columns `kept` keeps under their own names:
 * every two kept columns of one input class, by the input's path between them, which the carried rule `carry` carries
 * to the node each way, by equalities when the path is.
 */
const inputEqualities = (
	input: Props,
	kept: (column: FieldName) => boolean,
	carry: (typeof carriers)[keyof typeof carriers]
): ReadonlyArray<Equality> => {
	const out: Array<Equality> = []
	for (const [column, members] of input.classes) {
		const held = members[0] === column ? members.filter(kept) : []
		for (const [i, a] of held.entries()) {
			for (const b of held.slice(i + 1)) {
				const there = pathOf(input, a, b)
				const back = pathOf(input, b, a)
				if (there !== undefined && back !== undefined) {
					out.push({
						a,
						b,
						by: there.by,
						statedAt: "input",
						there: carry([a], [b], there.derivation),
						back: carry([b], [a], back.derivation)
					})
				}
			}
		}
	}
	return out
}

/** The equalities of an input whose rows a node keeps, among the columns it keeps under their own names. */
const keptEqualities = (
	input: Props,
	kept: (column: FieldName) => boolean
): ReadonlyArray<Equality> => inputEqualities(input, kept, rowsKeep)

/**
 * The dependencies a node keeps from an input whose rows it keeps, or whose rows determine its own: each input
 * determinant, over the input's attributes, determining the rest of its closure in the input, every attribute under
 * the name `nameOf` gives it at the node (its own, a column the node delivers it as, or a hidden attribute's), by
 * `rule`. No input attribute is dropped, so the node's closure of any of them is the input's.
 */
const carried = (
	input: Props,
	nameOf: (attribute: FieldName) => FieldName,
	rule: (from: KeySet, to: KeySet, input: Implication) => Dependency
): ReadonlyArray<Dependency> =>
	determinantsOf(input).flatMap((d) => {
		const reached = reachedFrom(input, d.at)
		const to = stepsOf(reached)
		return to.length === 0
			? []
			: [
					rule(
						d.columns.map(nameOf),
						to.map((p) => nameOf(attributeAt(input.stated.attributes, p))),
						derivation(reached, to)
					)
				]
	})

/**
 * What a semi-join keeps of its right side (ir/keys.ts pairedKeeps): each right determinant of paired columns alone,
 * nothing included, determining the paired columns its closure in the right side reaches, each right column at the left
 * columns paired with it, by the right side's derivation. A left column paired with a column the right side fixes is
 * fixed so, and one paired with a column a right key determines is determined by the key's left columns: R02's
 * existence test of an arm's relation, whose declared key determined the arm's column, keeps it determined, so the arm
 * stays keyed and the union of its arms a key its order covers (public-programs, rotating 0xc1c125c3).
 */
const pairedDependencies = (
	on: ReadonlyArray<{ readonly left: FieldName; readonly right: FieldName }>,
	right: Props
): ReadonlyArray<Dependency> => {
	const attributes = right.stated.attributes
	/** The left columns paired with a right attribute: none for one no pair reads, a hidden attribute among them. */
	const leftOf = (column: FieldName): ReadonlyArray<FieldName> =>
		on.flatMap((p) => (p.right === column ? [p.left] : []))
	return determinantsOf(right).flatMap((d) => {
		const paired = d.columns.flatMap((c) => leftOf(c).slice(0, 1))
		if (paired.length < d.columns.length) {
			return []
		}
		/** Two right columns paired with one left column are that one column at the left: each once. */
		const from = [...new Set(paired)]
		const reached = reachedFrom(right, d.at)
		const to = stepsOf(reached).filter((p) => leftOf(attributeAt(attributes, p)).length > 0)
		const toLeft = [...new Set(to.flatMap((p) => leftOf(attributeAt(attributes, p))))].filter(
			(c) => !from.includes(c)
		)
		return toLeft.length === 0 ? [] : [pairedKeeps(from, toLeft, derivation(reached, to))]
	})
}

/**
 * The dependencies a Base's declared containments give it (ir/rel.ts Base determined), each stated on its grounds where
 * they hold: the containment of its pairs from the Base's relation into its target, whole on both sides and no
 * coverage, among the evidence's containments (PropsEnv `containments`) and admitted in its execution context
 * (ir/evidence.ts contextAdmits), on that containment's laws and the target key's constraint, in the containment's
 * context. Inside a transaction a containment the schema checks at COMMIT holds of no row the transaction wrote and
 * its judge has yet to meet, so a deferred one gives none there.
 */
const containedDependencies = (base: ReadingOf<"Base">, env: PropsEnv): ReadonlyArray<Dependency> =>
	base.determined.flatMap((d) => {
		const fact = env.containments.find(
			(f) =>
				f.from.relation === base.relation &&
				f.to.relation === d.target &&
				!f.coverage &&
				f.from.selection.length === 0 &&
				f.to.selection.length === 0 &&
				f.from.fields.length === d.pairs.length &&
				d.pairs.every((p) =>
					f.from.fields.some((field, i) => field === p.from && f.to.fields[i] === p.to)
				) &&
				contextAdmits(env.context, f.context)
		)
		return fact === undefined
			? []
			: [
					containedDependency(
						d.by,
						d.fields,
						[
							...fact.laws.map((law): Premise => ({ kind: "law", law })),
							storedKeyPremise(d.target, d.key, d.primary)
						],
						strongest(["immediate", fact.context])
					)
				]
	})

/**
 * The equalities a semi-join carries from its right by its pairs: two left columns the condition pairs with right
 * columns the right makes equal by equalities alone (equalPath) are equal, each left row agreeing at both with one row
 * of the right, the same at every pair, where the two right columns hold one value. Each two left columns once, by the
 * first pairs that equate them.
 */
const pairedEqualities = (
	on: ReadonlyArray<{ readonly left: FieldName; readonly right: FieldName }>,
	right: Props
): ReadonlyArray<Equality> => {
	const out: Array<Equality> = []
	const seen = new Set<string>()
	for (const [i, x] of on.entries()) {
		for (const y of on.slice(i + 1)) {
			const key = `${x.left}\u0000${y.left}`
			if (x.left === y.left || seen.has(key)) {
				continue
			}
			const there = equalPath(right, x.right, y.right)
			const back = equalPath(right, y.right, x.right)
			if (there !== undefined && back !== undefined) {
				seen.add(key)
				out.push({
					a: x.left,
					b: y.left,
					by: "equalities",
					statedAt: "node",
					there: pairedKeeps([x.left], [y.left], there),
					back: pairedKeeps([y.left], [x.left], back)
				})
			}
		}
	}
	return out
}

/** The name every attribute of an input keeps at a node keeping its rows under the input's own names. */
const sameName = (attribute: FieldName): FieldName => attribute

/**
 * The name a node that delivers some of its input's columns under their names gives each input attribute: a delivered
 * column its own, any other column a hidden attribute of the input's label, a hidden attribute its own.
 */
const hiddenUnless =
	(input: Props, delivered: (column: FieldName) => boolean) =>
	(attribute: FieldName): FieldName =>
		delivered(attribute) || isHidden(attribute)
			? attribute
			: hiddenAttribute(input.node.id, attribute)

/** The hidden attributes of a node naming its input's attributes by `nameOf`: those it does not deliver. */
const hiddenOf = (
	input: Props,
	nameOf: (attribute: FieldName) => FieldName
): ReadonlyArray<FieldName> =>
	attributesOf(input)
		.names.map(nameOf)
		.filter((a) => isHidden(a))

/** What a node's own rule says beyond its dependencies. */
interface Rest {
	/** Exactly one row, when the node's input is one and its rule keeps it: a closed fact, a group over one row. */
	readonly exactlyOne: boolean
	readonly provenance: (column: FieldName) => ReadonlyArray<Provenance>
	readonly context: EvidenceContext
	readonly discriminant: ReadonlyArray<FieldName>
	/**
	 * The keys the node's rows of several heading groups are told apart by (a kept input's): none for one heading group,
	 * whose rows are distinct tuples of its heading.
	 */
	readonly inner: ReadonlyArray<KeyProof>
	/** Its heading groups as relations, where its rows are of several (Props groups). */
	readonly groups: ReadonlyArray<GroupView>
	/**
	 * The node's columns equal in every row, each pair with its witness: those its own rule equates, whose two steps finish
	 * states beside its dependencies (Equality `statedAt` node), and those equal by an input's classes or by copying
	 * columns of one, which the dependencies it carries state.
	 */
	readonly equal: ReadonlyArray<Equality>
	/**
	 * Its attributes interned (logical/attributes.ts): its heading's columns, then the attributes of its rows it does not
	 * deliver (Props.stated).
	 */
	readonly attributes: Attributes
}

/**
 * The labelled forest of a node's classes: each equality of two of its columns joins their trees, the column `b` re-rooted
 * below `a` by the equality's steps. The equalities by equalities alone join first, so two columns they join are joined by
 * a path of them (pathOf), as a union's equal columns read in every arm.
 */
const forestOf = (
	columns: ReadonlyArray<FieldName>,
	equal: ReadonlyArray<Equality>
): ReadonlyMap<FieldName, Edge> => {
	const heading = new Set(columns)
	const forest = new Map<FieldName, Edge>()
	/** Re-roots a column's tree at it: each edge on its way up reversed. */
	const evert = (column: FieldName): void => {
		let below = column
		let edge = forest.get(column)
		forest.delete(column)
		while (edge !== undefined) {
			const next = forest.get(edge.parent)
			forest.set(edge.parent, { parent: below, by: edge.by, up: edge.down, down: edge.up })
			below = edge.parent
			edge = next
		}
	}
	for (const e of [
		...equal.filter((x) => x.by === "equalities"),
		...equal.filter((x) => x.by === "determination")
	]) {
		if (heading.has(e.a) && heading.has(e.b) && rootIn(forest, e.a) !== rootIn(forest, e.b)) {
			evert(e.b)
			forest.set(e.b, { parent: e.a, by: e.by, up: e.back, down: e.there })
		}
	}
	return forest
}

/** A forest's classes: each in heading order, its first column its representative, every column of the heading in one. */
const classesIn = (
	columns: ReadonlyArray<FieldName>,
	forest: ReadonlyMap<FieldName, Edge>
): ReadonlyMap<FieldName, NonEmptyReadonlyArray<FieldName>> => {
	const byRoot = new Map<FieldName, [FieldName, ...Array<FieldName>]>()
	const out = new Map<FieldName, NonEmptyReadonlyArray<FieldName>>()
	for (const c of columns) {
		const root = rootIn(forest, c)
		const members = byRoot.get(root)
		if (members === undefined) {
			const started: [FieldName, ...Array<FieldName>] = [c]
			byRoot.set(root, started)
			out.set(c, started)
		} else {
			members.push(c)
			out.set(c, members)
		}
	}
	return out
}

/**
 * Whether the whole heading is a key: proved for natively distinct rows of one heading group, never for rows of several,
 * nor for rows told apart as a set's members alone (Distinctness).
 */
export type WholeKey =
	| { readonly kind: "set"; readonly key: KeyProof }
	| { readonly kind: "groups" }
	| { readonly kind: "members" }

/**
 * How a node's rows are told apart. Every node's rows are a set whose members are told apart by their values, a float's
 * -0 and +0 two values (scalar/values/identity.ts), which PostgreSQL's equality holds equal. A node's rows are natively
 * distinct (`native`), no two of them natively equal, unless two may be apart in a float zero's sign alone (`members`):
 * a relation parameter's facts are delivered as they are (lower/conservative/input-set factSetSelect), so two that differ
 * in a zero's sign alone are two rows, and so are they where a node keeps them unmerged; a merge reads a float through
 * its canonical zero (check/merge.ts), and a group keys its rows natively. A key is a key under native equality, which
 * no set of columns is of rows two of which are natively equal, so a node whose rows are told apart as members alone
 * claims none.
 */
export type Distinctness = "native" | "members"

/**
 * Whether a column of a node may hold a float's -0 apart from its +0 between two rows natively equal: a column of a type
 * whose equality is no identity (ir/scalar.ts equalityIsIdentity), but for a projection's output it delivers through its
 * canonical form (check/merge.ts, ir/expr.ts canonicalPeeled), which holds +0 alone, or one value per row it delivers
 * (oneValuePerRow).
 */
const holdsZeroApart = (node: RelNode, reading: PropsReading): boolean => {
	if (node.kind !== "ProjectSet" || reading.kind !== "ProjectSet") {
		return node.heading.some((c) => !equalityIsIdentity(c.type))
	}
	const apart = node.out.filter(
		(o) => !equalityIsIdentity(o.expr.type) && !canonicalPeeled(o.expr).canonical
	)
	return apart.length > 0 && !apart.every(oneValuePerRow(node, reading.input))
}

/**
 * The columns of a projection's input `input` that each row it delivers holds one value of: those its outputs deliver
 * as they are, each output whose compared value (ir/injective.ts comparedValue) is a column of the input, and the
 * input's fixed columns (`fixedColumns`). A float of one fact whose key these hold is that fact's field in every row
 * delivered alike, so check/merge.ts pickFree leaves it as it is and `oneValuePerRow` holds it one value: the one set
 * both read.
 */
export const heldColumns = (
	out: ReadonlyArray<{ readonly expr: ScalarExpr }>,
	input: Props
): ReadonlyArray<FieldName> => [
	...out.flatMap((o) => {
		const value = comparedValue(o.expr)
		return value.kind === "column" && value.column.node === input.node.id ? [value.column.name] : []
	}),
	...fixedColumns(input)
]

/**
 * Whether a projection's output computes one value for every input row whose outputs are natively equal: it reads only
 * columns of its input that are no float and that the outputs copying a column that is no float determine, the input's
 * fixed columns among them, or a float one fact's field whose key its held columns hold (`heldColumns`), so a float
 * check/merge.ts leaves as it is never splits rows here. Two such rows hold those columns
 * natively equal, which for a column that is no float is one value (scalar/values/identity.ts), and every scalar
 * operation gives one result of one operand, its zero's sign included.
 */
const oneValuePerRow =
	(projection: NodeOf<"ProjectSet">, input: Props) =>
	(output: { readonly expr: ScalarExpr }): boolean => {
		const read = readColumns(output.expr, input.node.id)
		const columns = new Set(input.columns)
		const determinants = projection.out.flatMap((o) => {
			const column = copiedColumn(o.expr)
			return column === undefined || !equalityIsIdentity(o.expr.type) ? [] : [column]
		})
		const reached = reachedFrom(input, bitsOf(attributesOf(input), determinants))
		const held = new Set(heldColumns(projection.out, input))
		return read.every(
			(c) =>
				(input.factFields.get(c) ?? []).some((key) => key.every((k) => held.has(k))) ||
				(columns.has(c) &&
					!input.node.heading.some((h) => h.name === c && !equalityIsIdentity(h.type)) &&
					reaches(reached, c))
		)
	}

/** Each column that is a field of one fact, with the sets of columns that hold that fact's key (Props factFields). */
export type FactFields = ReadonlyMap<FieldName, ReadonlyArray<ReadonlyArray<FieldName>>>

const noFactFields: FactFields = new Map()

/** `fields` with `key` added among column `column`'s keys, a key it already holds once. */
const addFactKey = (
	fields: Map<FieldName, Array<ReadonlyArray<FieldName>>>,
	column: FieldName,
	key: ReadonlyArray<FieldName>
): void => {
	const keys = fields.get(column) ?? []
	if (!keys.some((k) => sameOrder(k, key))) {
		keys.push(key)
	}
	fields.set(column, keys)
}

/** The fact fields of a node keeping some of `input`'s rows (or all) under the input's names: those among `columns`. */
const keptFactFields = (input: FactFields, columns: ReadonlyArray<FieldName>): FactFields => {
	if (input.size === 0) {
		return noFactFields
	}
	const held = new Set(columns)
	const out = new Map<FieldName, Array<ReadonlyArray<FieldName>>>()
	for (const [column, keys] of input) {
		if (!held.has(column)) {
			continue
		}
		for (const key of keys) {
			if (key.every((k) => held.has(k))) {
				addFactKey(out, column, key)
			}
		}
	}
	return out
}

/**
 * The fact fields of a node (Props factFields): every column of a relation parameter's one row or a context's one
 * fact, keyed by nothing; a region's variable bound by an occurrence whose natively distinct source has a key the
 * occurrence binds or fixes by a literal or a parameter, keyed by the variables bound to that key's other columns, and
 * one bound to a source's fact field, keyed by the variables bound to its key there; a projection's output copying a
 * fact field whose key it copies too, under the outputs' names; a group's keys among its input's; a node keeping its
 * input's rows, its input's among its heading.
 */
const factFieldsOf = (node: RelNode, reading: PropsReading): FactFields => {
	const all = node.heading.map((c) => c.name)
	switch (reading.kind) {
		case "InputSet":
			return reading.input.kind === "row"
				? new Map(all.map((c) => [c, [[]]] as const))
				: noFactFields
		case "Context":
			return new Map(all.map((c) => [c, [[]]] as const))
		case "MatchRegion": {
			const heading = new Set(all)
			const out = new Map<FieldName, Array<ReadonlyArray<FieldName>>>()
			for (const o of reading.occurrences) {
				const fixed = new Set(
					o.constants.flatMap((k) => (readsNoRelation(k.expr) ? [k.column] : []))
				)
				const varOf = new Map<FieldName, FieldName>()
				for (const b of o.bindings) {
					if (!varOf.has(b.column)) {
						varOf.set(b.column, b.var.name)
					}
				}
				/** A key of the source's, read here: the variables bound to its columns no literal or parameter fixes. */
				const keyHere = (key: ReadonlyArray<FieldName>): ReadonlyArray<FieldName> | undefined => {
					const vars: Array<FieldName> = []
					for (const c of key) {
						if (fixed.has(c)) {
							continue
						}
						const v = varOf.get(c)
						if (v === undefined || !heading.has(v)) {
							return undefined
						}
						vars.push(v)
					}
					return vars
				}
				const sourceKeys =
					o.source.distinct === "native"
						? o.source.keys.flatMap((k) => {
								const key = keyAmong([k], (c) => keyHere([c]) !== undefined)
								const here = key === undefined ? undefined : keyHere(key)
								return here === undefined ? [] : [here]
							})
						: []
				for (const b of o.bindings) {
					const v = b.var.name
					if (!heading.has(v)) {
						continue
					}
					for (const key of sourceKeys) {
						addFactKey(out, v, key)
					}
					for (const key of o.source.factFields.get(b.column) ?? []) {
						const here = keyHere(key)
						if (here !== undefined) {
							addFactKey(out, v, here)
						}
					}
				}
			}
			return out
		}
		case "ProjectSet": {
			if (node.kind !== "ProjectSet") {
				return noFactFields
			}
			const input = reading.input.factFields
			const copyOf = new Map<FieldName, FieldName>()
			for (const o of node.out) {
				const column = copiedColumn(o.expr)
				if (column !== undefined && !copyOf.has(column)) {
					copyOf.set(column, o.name)
				}
			}
			const out = new Map<FieldName, Array<ReadonlyArray<FieldName>>>()
			for (const o of node.out) {
				const column = copiedColumn(o.expr)
				for (const key of column === undefined ? [] : (input.get(column) ?? [])) {
					const named = key.map((k) => copyOf.get(k))
					if (named.every((k) => k !== undefined)) {
						addFactKey(out, o.name, named)
					}
				}
			}
			return out
		}
		case "Group":
			return node.kind === "Group"
				? keptFactFields(reading.input.factFields, node.keys)
				: noFactFields
		case "OrderedSetAggregate":
		case "Base":
		case "Closed":
		case "Delta":
		case "Union":
		case "Recursive":
		case "SelfRef":
		case "Call":
			return noFactFields
		case "Filter":
		case "Take":
		case "Produce":
		case "OrderedResult":
		case "Window":
		case "Step":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
		case "Intersect":
		case "ApproximateNearest":
		case "Attach":
		case "Forbid": {
			const kept = keptInputOf(reading)
			return kept === undefined ? noFactFields : keptFactFields(kept.factFields, all)
		}
	}
}

/**
 * The first key of the proofs `keys` that lies among the columns `holds` admits: a proof's own key or any key its
 * factors' alternatives choose (ir/keys.ts keyIn), never its own key alone, which names one of a relation's minimal keys,
 * so a primary key beside a candidate key, the one the proof did not choose, was read as no key. The one reading of a
 * source's keys among the columns a node reads (readsOneFact, projectsOneRow, factFieldsOf).
 */
const keyAmong = (
	keys: ReadonlyArray<KeyProof>,
	holds: (column: FieldName) => boolean
): KeySet | undefined => {
	for (const k of keys) {
		const key = keyIn(k, holds)
		if (key !== undefined) {
			return key
		}
	}
	return undefined
}

/**
 * A region's rows are natively distinct where each column of its heading that may hold a float's -0 apart from its +0
 * is bound at an occurrence that reads one fact (readsOneFact): two rows natively equal agree natively at that
 * occurrence's key, so they read one fact of its natively distinct source, whose field the column holds as it is in
 * both, and every other column's equality is identity. A region whose such column no one-fact occurrence binds, a float
 * an unkeyed occurrence reads, may hold two rows apart in its zero's sign alone (Distinctness `members`).
 *
 * Whether an occurrence of a region reads one fact of its source for each binding of its variables: its source is
 * natively distinct and one of the source's keys is among the columns it binds or fixes to a constant (keyAmong), so
 * two facts it reads differ natively in a variable.
 */
const readsOneFact = (occurrence: ReadingOf<"MatchRegion">["occurrences"][number]): boolean => {
	const read = new Set([
		...occurrence.bindings.map((b) => b.column),
		...occurrence.constants.map((k) => k.column)
	])
	return (
		occurrence.source.distinct === "native" &&
		keyAmong(occurrence.source.keys, (c) => read.has(c)) !== undefined
	)
}

/**
 * Whether a projection delivers one row for each row of its input: its input is natively distinct and the outputs
 * copy one of the input's keys, so two input rows it reads differ natively in an output.
 */
const projectsOneRow = (projection: ReadingOf<"ProjectSet">): boolean => {
	const copied = new Set(
		projection.out.flatMap((o) => {
			const column = copiedColumn(o.expr)
			return column === undefined ? [] : [column]
		})
	)
	return (
		projection.input.distinct === "native" &&
		keyAmong(projection.input.keys, (c) => copied.has(c)) !== undefined
	)
}

/**
 * How a node's rows are told apart (Distinctness), from its inputs': natively wherever no column of it holds a float's
 * -0 apart (holdsZeroApart), since two members apart and natively equal hold the two zeros of one float; a relation
 * parameter's set as its members; a group's natively; a region's natively where each occurrence reads one fact of its
 * source for each binding (readsOneFact), and as its members where one may read two facts that differ only in columns
 * it leaves unbound, whose bound floats may then be the two zeros; a projection's likewise, natively where it delivers
 * one row for each of its input's (projectsOneRow), a float it delivers through the canonical zero aside
 * (holdsZeroApart); any other node's as members where an input whose rows it reads is, the input whose rows it keeps or,
 * for any other node, any input.
 */
const distinctOf = (node: RelNode, reading: PropsReading): Distinctness => {
	if (!holdsZeroApart(node, reading)) {
		return "native"
	}
	if (reading.kind === "InputSet") {
		return reading.input.kind === "row" ? "native" : "members"
	}
	if (reading.kind === "Group" || reading.kind === "OrderedSetAggregate") {
		return "native"
	}
	if (reading.kind === "MatchRegion") {
		return node.heading.every(
			(c) =>
				equalityIsIdentity(c.type) ||
				reading.occurrences.some(
					(o) => readsOneFact(o) && o.bindings.some((b) => b.var.name === c.name)
				)
		)
			? "native"
			: "members"
	}
	if (reading.kind === "ProjectSet") {
		return projectsOneRow(reading) ? "native" : "members"
	}
	const kept = keptInputOf(reading)
	const read = kept === undefined ? edgesOf<Props>(reading) : [kept]
	return read.some((input) => input.distinct === "members") ? "members" : "native"
}

/** What the closure of a key reaches: the whole heading, or a kept input's key for rows of several heading groups. */
type Reach =
	| { readonly kind: "rows"; readonly reached: Closure<never> }
	| { readonly kind: "within"; readonly reached: Closure<never>; readonly inner: KeyProof }

/**
 * What a node's properties are of: the node, its reading, its inputs' views in their places, and the attachment they
 * are relative to, if any.
 */
interface Subject extends Pick<Props, "node" | "relative" | "outer" | "distinct" | "factFields"> {
	readonly reading: PropsReading
	readonly views: ViewReading
	readonly scratch: PropsScratch
}

/**
 * What a node's properties are finished from (finish): its subject, its steps reading what its inputs fix, read from
 * their properties as the node's are built or from their views as a child is revised relative to its parent
 * (relativeProps).
 */
interface Finished extends Pick<Props, "node" | "relative" | "outer" | "distinct" | "factFields"> {
	readonly reading: StepsReading
	readonly views: ViewReading
	readonly scratch: PropsScratch
}

/** The views of a reading's inputs, each in its input's place (PropsView). */
const viewsOf = (reading: PropsReading): ViewReading =>
	drive(replacedEdges<ValueRefs<Props>, PropsView>(reading), (input) => input.view)

/**
 * The keys of a node's rows (finish): one proof over its independent factors for rows of one heading group
 * (`productKey`), each kept input's key minimized and exchanged for rows of several (`withinKeys`), each over its
 * dependencies by their classes' representatives (`exchange`). A function of its own, so what it builds to find them,
 * the exchange and its bitsets, the representatives, is unreachable once they are found: built in finish's scope, it
 * was held by the closures a node's properties keep (`prove`, `whole`), which share that scope, for the life of the
 * properties (an in-flight analysis of edullm's qti, 848K exchanged rows of 115K nodes, 382 MB).
 */
const keysOf = (
	steps: Steps,
	rest: Rest,
	classes: ReadonlyMap<FieldName, NonEmptyReadonlyArray<FieldName>>,
	reachOf: (key: Bits) => Reach | undefined,
	proofOf: (key: KeySet, reach: Reach) => KeyProof,
	membersOf: (cs: ReadonlyArray<FieldName>) => ReadonlyArray<KeyMember>,
	scratch: PropsScratch
): ReadonlyArray<KeyProof> => {
	const attributes = attributesOf(steps)
	const heading = attributes.heading
	/** Each attribute's class's representative, its first column, by position; a hidden attribute stands for itself. */
	const representativeAt = attributes.names.map((c, p) => {
		const members = classes.get(c)
		return members === undefined
			? p
			: defined(attributes.at.get(members[0]), "a class's first column is a column")
	})
	const representatives = bitsAt(
		attributes,
		representativeAt.filter((r, p) => r === p && holdsAt(heading, p))
	)
	/** The representatives of the classes of the attributes at `ps`, each once, in the order first met. */
	const represented = (ps: Iterable<number>): Array<number> => {
		const out: Array<number> = []
		for (const p of ps) {
			const r = defined(representativeAt[p], "a position is one of the node's attributes")
			if (!out.includes(r)) {
				out.push(r)
			}
		}
		return out
	}
	/** Each dependency's determinants and targets by their classes' representatives, its targets in its order. */
	const exchange = steps.stated.rows.map((row) => ({
		row,
		from: imageOf(attributes, row.from, representativeAt),
		to: represented(row.to)
	}))
	/** The keys of rows of several heading groups: each kept input's key minimized and exchanged, one proof each. */
	const withinKeys = (): ReadonlyArray<KeyProof> =>
		minimalKeys(
			representatives,
			rest.inner.map((k) => bitsAt(attributes, represented(positionsOf(attributes, k.key)))),
			(cs) => reachOf(intersect(cs, heading)),
			exchange.map((e) => ({ from: e.from, to: bitsAt(attributes, e.to) }))
		).map(({ key, witness }) => proofOf(attributeNames(attributes, key), witness))
	/**
	 * The one proof of the minimal keys of rows of one heading group, over its independent factors: read over the node's
	 * table as it stands (liveTable), whose every attribute the heading determines and every dependency the heading's
	 * closure fires, so the search reads every representative and hidden attribute, each dependency with its targets but
	 * its own determinants, and each closure the table itself, never the heading closed again to find them.
	 */
	const productKey = (): KeyProof => {
		const stated = exchange.map((e) => ({
			row: e.row,
			from: e.from,
			to: e.to.filter((c) => !holdsAt(e.from, c))
		}))
		const search = independentFactors(
			scratch.factors,
			union(representatives, bitsOf(attributes, attributes.hidden)),
			stated
		)
		/** What `cs` determine with the key columns `given` of the factors before theirs. */
		const closes = (cs: Bits, given: Bits): Closure<never> =>
			closure(steps.stated, union(cs, given), namesNothing)
		/**
		 * The classes of a factor's delivered columns `delivered` that determine one another given the key columns
		 * `before` of the factors before it, each in heading order, of two columns or more: p and q are one class when
		 * each is in the other's closure with those. One closure per column, none for a factor of one column.
		 */
		const determinationClasses = (
			delivered: Bits,
			before: Bits
		): ReadonlyArray<NonEmptyReadonlyArray<number>> => {
			const at = positions(delivered)
			if (at.length < 2) {
				return []
			}
			const reached = at.map((p) => ({
				p,
				reached: search.reached(union(bitsAt(attributes, [p]), before))
			}))
			const grouped: Array<[(typeof reached)[number], ...Array<(typeof reached)[number]>]> = []
			for (const column of reached) {
				const into = grouped.find(
					([first]) => holdsAt(column.reached, first.p) && holdsAt(first.reached, column.p)
				)
				if (into === undefined) {
					grouped.push([column])
				} else {
					into.push(column)
				}
			}
			return grouped.flatMap((members) =>
				members.length > 1 ? [mapNonEmpty(members, (m) => m.p)] : []
			)
		}
		/**
		 * Another minimal key of a factor, with its derivation of every attribute of the factor from it and the key columns
		 * `before` of the factors before it that the derivation reads: none for a factor no dependency of an earlier one
		 * reaches. So a parent closing over it reaches what the factor's key does.
		 */
		const alternativeOf = (other: Bits, factor: Bits, before: Bits): KeyAlternative => {
			const read = noBits(attributes)
			for (const row of derivationRows(closes(other, before), positions(factor))) {
				orInto(read, row.from)
			}
			return keyAlternative(
				attributeNames(attributes, other),
				derivation(closes(other, intersect(before, read)), positions(factor))
			)
		}
		/**
		 * Each factor's dependencies determining one of its columns, in table order, each with its targets in the factor:
		 * every dependency's targets read once, each told its factor by the factor holding it, so the factors' key
		 * searches together read the table once, where each read every dependency again.
		 */
		const targeting = factorTargets(attributes, search.factors, stated)
		/**
		 * The minimal keys among `among`, columns of the `i`th factor, given `before`: its keys over those columns, the first
		 * its key in the proof's key.
		 */
		const keysAmong = (among: Bits, i: number, before: Bits): ReadonlyArray<Bits> => {
			const factor = defined(search.factors[i], "a factor of the search")
			return minimalKeys(
				among,
				[among],
				(cs) => (search.covers(union(cs, before), factor) ? true : undefined),
				defined(targeting[i], "a factor's dependencies").map((x) => ({
					from: x.from,
					to: bitsAt(attributes, x.to)
				}))
			).map((k) => k.key)
		}
		const chosen = noBits(attributes)
		const found: Array<KeyFactor> = []
		/** A factor's keys `keys` among its columns, given `before`: the first chosen, the others its alternatives. */
		const choose = (
			keys: ReadonlyArray<Bits>,
			fallback: Bits,
			factor: Bits,
			before: Bits
		): void => {
			const [first, ...others] = keys
			/** Every factor's delivered columns determine it, so its search finds a key: the first, or those columns. */
			const key = first ?? fallback
			orInto(chosen, key)
			const named = attributeNames(attributes, key)
			if (isNonEmpty(named)) {
				found.push(
					keyFactor(
						named,
						others.map((other) => alternativeOf(other, factor, before))
					)
				)
			}
		}
		for (const [i, factor] of search.factors.entries()) {
			/**
			 * The key columns of the factors before it, which its closures start from beside its own columns; none for a
			 * factor leaning on no other set (FactorSearch alone), which they determine nothing of, so each factor's closures
			 * read what it leans on, never every factor before it.
			 */
			const before = search.alone[i] === true ? noBits(attributes) : copyBits(chosen)
			const delivered = intersect(factor, heading)
			const remaining = copyBits(delivered)
			const given = copyBits(before)
			for (const members of determinationClasses(delivered, before)) {
				const others = copyBits(delivered)
				for (const m of members) {
					dropFrom(others, m)
				}
				if (!search.covers(union(others, before), bitsAt(attributes, [members[0]]))) {
					const ofClass = bitsAt(attributes, members)
					choose(
						members.map((m) => bitsAt(attributes, [m])),
						ofClass,
						ofClass,
						before
					)
					for (const m of members) {
						dropFrom(remaining, m)
					}
					addTo(given, members[0])
				}
			}
			choose(keysAmong(remaining, i, given), remaining, factor, given)
		}
		const key = attributeNames(attributes, intersect(chosen, heading))
		return rowsKey(
			key,
			derivation(coverOf(steps, intersect(chosen, heading)), attributes.headingAt),
			membersOf([...key, ...found.flatMap((f) => f.alternatives.flatMap((a) => a.columns))]),
			found
		)
	}
	return rest.discriminant.length === 0 ? [productKey()] : withinKeys()
}

/**
 * The keys of a constant relation's rows: every minimal set of its columns, by index in ascending order, whose value
 * tuples no two of its `rows` rows share, each value read by equality. A closed relation is keyed by every set its rows
 * key, its declared key among them (no two of its facts share it), and by no other. The sets are searched smaller
 * first, each a set no key found holds extended by a column after its last, so every set is read once and none that
 * holds a key; a set is a key when the tuples of its columns' codes, each value numbered within its column, are
 * distinct, read row by row until one repeats.
 */
const rowKeys = (
	columns: ReadonlyArray<ReadonlyArray<EqualityKey>>,
	rows: number
): ReadonlyArray<NonEmptyReadonlyArray<number>> => {
	const codes = columns.map((values) => {
		const numbered = new Map<EqualityKey, number>()
		return values.map((value) => {
			const known = numbered.get(value)
			if (known !== undefined) {
				return known
			}
			numbered.set(value, numbered.size)
			return numbered.size - 1
		})
	})
	const keys: Array<NonEmptyReadonlyArray<number>> = []
	const holdsKey = (set: ReadonlyArray<number>): boolean =>
		keys.some((key) => key.every((i) => set.includes(i)))
	const keyed = (set: ReadonlyArray<number>): boolean => {
		const seen = new Set<string>()
		for (let row = 0; row < rows; row++) {
			const tuple = set.map((i) => defined(codes[i]?.[row], "a row's code")).join(",")
			if (seen.has(tuple)) {
				return false
			}
			seen.add(tuple)
		}
		return true
	}
	let level: ReadonlyArray<NonEmptyReadonlyArray<number>> = columns.map((_, i) => [i] as const)
	while (level.length > 0) {
		const open: Array<NonEmptyReadonlyArray<number>> = []
		for (const set of level) {
			if (holdsKey(set)) {
				continue
			}
			if (keyed(set)) {
				keys.push(set)
			} else {
				open.push(set)
			}
		}
		level = open.flatMap((set) =>
			columns.flatMap((_, j): ReadonlyArray<NonEmptyReadonlyArray<number>> =>
				j > lastNonEmpty(set) ? [[...set, j]] : []
			)
		)
	}
	return keys
}

/**
 * Each of `factors`' dependencies among `stated` determining one of its positions, in `stated`'s order, each with its
 * targets in the factor in the dependency's order: each target told its factor by the factor holding it, so each
 * dependency's targets are read once whatever the factors.
 */
const factorTargets = (
	attributes: Attributes,
	factors: ReadonlyArray<Bits>,
	stated: ReadonlyArray<{ readonly from: Bits; readonly to: ReadonlyArray<number> }>
): ReadonlyArray<ReadonlyArray<{ readonly from: Bits; readonly to: ReadonlyArray<number> }>> => {
	/** Each position's factor, plus one: none for a position of no factor. */
	const factorAt = new Int32Array(attributes.names.length)
	for (const [i, factor] of factors.entries()) {
		for (const p of positions(factor)) {
			factorAt[p] = i + 1
		}
	}
	const out = factors.map((): Array<{ readonly from: Bits; readonly to: Array<number> }> => [])
	/** Each factor's entry for the dependency read, by the dependency it was made for, plus one. */
	const madeFor = new Int32Array(factors.length)
	const open: Array<{ readonly from: Bits; readonly to: Array<number> } | undefined> = []
	for (const [d, x] of stated.entries()) {
		for (const c of x.to) {
			const f = (factorAt[c] ?? 0) - 1
			if (f < 0) {
				continue
			}
			if (madeFor[f] === d + 1) {
				defined(open[f], "the dependency's entry of the factor").to.push(c)
			} else {
				madeFor[f] = d + 1
				const entry = { from: x.from, to: [c] }
				open[f] = entry
				defined(out[f], "a factor's dependencies").push(entry)
			}
		}
	}
	return out
}

/** The dependencies reading an attribute none reads. */
const noReaders: ReadonlyArray<number> = Object.freeze([])

/**
 * The table a node's properties are worked out over (finish): its heading's columns, then each of its hidden attributes
 * a dependency its heading determines reads, and the first of those none reads that such dependencies reach, one for
 * each set of them reaching one; and each dependency its heading determines, in the node's order.
 *
 * The bound: a node's properties are worked out from its inputs' in time proportional to its own heading and keys,
 * whatever the depth beneath it. Each parent names its input's attributes again (carried, regionProps) and its
 * dependencies target what its input's keys reach, hidden attributes among them, so every attribute kept is a hidden
 * attribute of every node above it: kept whole, the attributes of a node a hundred projections high are its every
 * input's dropped columns, and each closure, key search and proof over them grows with the depth. Kept as here, a node's
 * attributes are its heading, the hidden attributes its own dependencies read, and one for each set of them reaching
 * one none reads, however deep its inputs (test/unit/analysis/logical/closure-cost.test.ts).
 *
 * What is left out is what no property can tell apart. Every closure the node's properties and its parents read starts
 * from columns of its heading or from a determinant of one of these dependencies (determinantsOf), so it reaches only
 * what the heading determines and fires only the dependencies the heading determines: a dependency the heading does not
 * determine never fires, and a hidden attribute none of them reaches is never reached. A hidden attribute none of them
 * reads is a target alone, which determines nothing: no closure fires a row by it, no copy reads its name (an equality
 * copies its determinant's), and it is of no class, which ranges over the heading; the name a closure gives it, carried
 * from its input, is read by its own image in a parent alone. Two such attributes the same dependencies reach are
 * reached together, by the same dependency, in every closure: each derivation through one is the derivation through the
 * other, each factor search reads them alike (neither leans on anything), and a parent's dependency targets both or
 * neither. Keeping the first of them keeps every key, proof, premise, derivation and name the node and its parents
 * state.
 *
 * The heading's closure is worked out over the dependencies' names, each counting its determinants not yet reached and
 * each attribute the dependencies reading it, so the work is their determinants and targets, read once.
 */
const liveTable = (
	attributes: Attributes,
	dependencies: ReadonlyArray<Dependency>,
	valued: ReadonlySet<FieldName>
): { readonly attributes: Attributes; readonly dependencies: ReadonlyArray<Dependency> } => {
	/**
	 * Whether every attribute is a column of the heading, so the heading determines every dependency and leaves none out.
	 */
	const allInHeading = attributes.hidden.length === 0
	if (allInHeading) {
		return { attributes, dependencies }
	}
	const size = attributes.names.length
	const at = (c: FieldName): number =>
		defined(attributes.at.get(c), "a dependency's determinant is an attribute of its node")
	/**
	 * Each attribute's dependencies reading it, by index, and each dependency's determinants not yet reached, each
	 * counted once: an attribute marked with the dependency it was last counted for, plus one.
	 */
	const readers: Array<Array<number> | undefined> = []
	const missing = new Int32Array(dependencies.length)
	const counted = new Int32Array(size)
	const reached = new Uint8Array(size)
	const due: Array<number> = []
	dependencies.forEach((d, i) => {
		let count = 0
		for (const c of d.from) {
			const p = at(c)
			if (counted[p] === i + 1) {
				continue
			}
			counted[p] = i + 1
			count += 1
			;(readers[p] ??= []).push(i)
		}
		missing[i] = count
		if (count === 0) {
			due.push(i)
		}
	})
	const queue: Array<number> = []
	const reach = (p: number): void => {
		if (reached[p] === 0) {
			reached[p] = 1
			queue.push(p)
		}
	}
	for (const p of attributes.headingAt) {
		reach(p)
	}
	let next = 0
	while (next < queue.length || due.length > 0) {
		const i = due.pop()
		if (i !== undefined) {
			for (const c of defined(dependencies[i], "a dependency due").to) {
				const p = attributes.at.get(c)
				if (p !== undefined) {
					reach(p)
				}
			}
			continue
		}
		const p = defined(queue[next], "an attribute reached")
		next += 1
		for (const r of readers[p] ?? noReaders) {
			const left = (missing[r] ?? 0) - 1
			missing[r] = left
			if (left === 0) {
				due.push(r)
			}
		}
	}
	const live = dependencies.filter((_, i) => missing[i] === 0)
	/** The attributes a dependency the heading determines reads, every one of them reached. */
	const read = new Uint8Array(size)
	for (const d of live) {
		for (const c of d.from) {
			read[at(c)] = 1
		}
	}
	/** Each hidden attribute none of them reads, and the ones of them reaching it, by index in the node's order. */
	const unread = new Uint8Array(size)
	for (const h of attributes.hidden) {
		const p = at(h)
		unread[p] = 1 - (read[p] ?? 0)
	}
	const reaching: Array<Array<number> | undefined> = []
	live.forEach((d, i) => {
		for (const c of d.to) {
			const p = attributes.at.get(c)
			if (p === undefined || unread[p] !== 1) {
				continue
			}
			const by = reaching[p] ?? []
			reaching[p] = by
			if (by[by.length - 1] !== i) {
				by.push(i)
			}
		}
	})
	const reachedBy = new Set<string>()
	const hidden = attributes.hidden.filter((h) => {
		const p = at(h)
		if (read[p] === 1 || valued.has(h)) {
			return true
		}
		const by = reaching[p]?.join(" ")
		if (by === undefined || reachedBy.has(by)) {
			return false
		}
		reachedBy.add(by)
		return true
	})
	return live.length === dependencies.length && hidden.length === attributes.hidden.length
		? { attributes, dependencies }
		: {
				attributes: attributesOver(
					attributes.headingAt.map((p) => attributeAt(attributes, p)),
					hidden
				),
				dependencies: live
			}
}

/**
 * The props of `node` stating `dependencies`, its keys derived from them.
 *
 * The keys are searched over the classes' representatives (classesIn): a minimal key holds at most one column of a
 * class, and another column of the class in its place gives another, so the representatives' minimal keys under the
 * dependencies, each read through the classes, are every minimal key, one per class key. k pairs of equal columns
 * over a key of their first columns give one key, where every choice of a column per pair would give 2^k.
 *
 * Rows of one heading group have one proof over the factors of their dependencies (closure.ts independentFactors),
 * read over the attributes the whole heading determines, hidden ones included, since an attribute no key reaches
 * determines nothing a key needs: each factor's minimal keys over its representatives, given the key columns of the
 * factors before it, a set of them a key of the factor when its closure with those holds every attribute of the factor.
 * The first of each is the factor's key in the proof's key and the others are its alternatives, each derived with the
 * earlier factors' key columns its derivation reads, so k independent relations of two keys each are one proof of k
 * factors of one alternative each, never 2^k proofs, however many projections, joins and views a parent closes their
 * key over: a dependency a parent closes over the product of the factors' keys determines what each factor's own
 * dependencies reach, and joins no two of them.
 *
 * A factor's columns that determine one another, given the key columns of the factors before it, are a class of its
 * own (determinationClasses): each in the other's closure, as a reference's key, path and document copied at each place
 * it is typed are, never equal but each the others' image. A minimal key holds at most one column of a class, and
 * another of it in its place gives another. A class no other columns of the factor determine is in every key of it, so
 * it is a factor of its own, given the factors before: its first column its key and each other column alone an
 * alternative, and the rest of the factor is searched given that column as well. k such classes of s columns each over
 * a key of their first columns are k factors of s - 1 alternatives each, found with k·s closures, where the factor
 * searched whole had s^k minimal keys and found each one. The keys stated are the same: each class's choices times the
 * rest's keys, the first of them each class's first column with the rest's first key, the whole search's first key.
 */
/**
 * The type of each attribute of a node it knows (Props.types): a heading column's own; a hidden attribute's as it names
 * it, a filter's value attribute (equalValuesAttribute) its conjunct's operand's, an input's or an occurrence's
 * attribute under its scope (ir/keys.ts hiddenAttribute) the input's or the occurrence source's type of it, and an
 * input's hidden attribute kept under its own name the input's type of it.
 */
const attributeTypes = (
	node: RelNode,
	reading: StepsReading,
	attributes: Attributes
): ReadonlyMap<FieldName, ScalarType> => {
	const out = new Map<FieldName, ScalarType>(node.heading.map((h) => [h.name, h.type]))
	const inputs: ReadonlyArray<Fixes> = edgesOf(reading)
	const scopes: ReadonlyArray<readonly [string, Fixes]> = [
		...inputs.map((i) => [i.node.id, i] as const),
		...(reading.kind === "MatchRegion"
			? reading.occurrences.map((o) => [o.id, o.source] as const)
			: [])
	]
	const valueTypes = new Map<FieldName, ScalarType>(
		reading.kind === "Filter"
			? conjuncts(reading.pred).flatMap((e) => {
					const operands = equalityOperands(e)
					return operands === undefined
						? []
						: [[equalValuesAttribute(e.id), operands[0].type] as const]
				})
			: []
	)
	for (const a of attributes.hidden) {
		const scoped = scopes.flatMap(([scope, input]) => {
			const column = hiddenColumnOf(scope, a)
			const type = column === undefined ? undefined : input.types.get(column)
			return type === undefined ? [] : [type]
		})
		const type = valueTypes.get(a) ?? scoped[0] ?? inputs.flatMap((i) => i.types.get(a) ?? [])[0]
		if (type !== undefined) {
			out.set(a, type)
		}
	}
	return out
}

/**
 * The equalities two attributes of a node are joined by where one value names both (ValueClasses): each attribute
 * holding a name another of its base type holds, of another class under `equal`, equals the first such attribute to
 * hold it, by both derivations of the name (EqualWitness `fixedAlike`), so each takes the other's names. Only an
 * attribute of a known type whose equality is identity (ir/scalar.ts equalityIsIdentity) joins: a name its column holds
 * by an equality of another carrier names one value of a class only where that equality tells no two values apart that
 * a reader does. Attributes `equal` joins already are one class, and a name joins no two attributes of one class, so
 * each equality joins two classes.
 */
const sharedNames = (
	named: FixedNames,
	types: ReadonlyMap<FieldName, ScalarType>,
	equal: ReadonlyArray<Equality>
): ReadonlyArray<Equality> => {
	const parent = new Map<FieldName, FieldName>()
	const find = (c: FieldName): FieldName => {
		let at = c
		for (let up = parent.get(at); up !== undefined && up !== at; up = parent.get(at)) {
			at = up
		}
		return at
	}
	const join = (a: FieldName, b: FieldName): boolean => {
		const ra = find(a)
		const rb = find(b)
		if (ra === rb) {
			return false
		}
		parent.set(rb, ra)
		return true
	}
	for (const e of equal) {
		join(e.a, e.b)
	}
	const holders = new Map<
		string,
		Array<{ readonly column: FieldName; readonly named: NamedValue; readonly base: ScalarType }>
	>()
	const out: Array<Equality> = []
	for (const [column, names] of named.names) {
		const type = types.get(column)
		if (type === undefined || !equalityIsIdentity(type)) {
			continue
		}
		const base = baseOf(type)
		const keys = named.keys.get(column) ?? []
		for (const [i, value] of names.entries()) {
			const token = defined(keys[i], "each name's identity")
			const held = holders.get(token) ?? []
			if (held.length === 0) {
				holders.set(token, held)
			}
			const first = held.find((h) => sameScalarType(h.base, base))
			if (first === undefined) {
				held.push({ column, named: value, base })
				continue
			}
			if (join(first.column, column)) {
				const there = [first.named.derivation, value.derivation] as const
				const back = [value.derivation, first.named.derivation] as const
				out.push({
					a: first.column,
					b: column,
					by: "equalities",
					statedAt: "node",
					there: equalColumns(first.column, column, { kind: "fixedAlike", fixed: there }),
					back: equalColumns(column, first.column, { kind: "fixedAlike", fixed: back })
				})
			}
		}
	}
	return out
}

/**
 * The hidden attributes of a node that hold a value class of two names or more, which the node keeps though no
 * dependency reads them (liveTable): a filter's value attribute (equalValuesAttribute), and an attribute naming an
 * input's or an occurrence source's attribute the input fixes to two names or more. Each holds an equality of two
 * values no column of the heading may hold, which a reader joins to a column that holds one of them (sharedNames).
 */
const valuedHidden = (
	reading: StepsReading,
	hidden: ReadonlyArray<FieldName>
): ReadonlySet<FieldName> => {
	const inputs: ReadonlyArray<Fixes> = edgesOf(reading)
	const scopes: ReadonlyArray<readonly [string, Fixes]> = [
		...inputs.map((i) => [i.node.id, i] as const),
		...(reading.kind === "MatchRegion"
			? reading.occurrences.map((o) => [o.id, o.source] as const)
			: [])
	]
	const values = new Set<FieldName>(
		reading.kind === "Filter" ? conjuncts(reading.pred).map((e) => equalValuesAttribute(e.id)) : []
	)
	const named = (input: Fixes, column: FieldName): boolean =>
		(input.fixed.get(column)?.length ?? 0) > 1
	return new Set(
		hidden.filter(
			(a) =>
				values.has(a) ||
				scopes.some(([scope, input]) => {
					const column = hiddenColumnOf(scope, a)
					return column !== undefined && named(input, column)
				}) ||
				inputs.some((i) => named(i, a))
		)
	)
}

/**
 * A node's table over its equalities `equal`: the rule's dependencies, then the two steps of each equality the node
 * states (Equality `statedAt`), with its closure of nothing and the names it fixes its attributes to (finish).
 */
const tableOver = (
	subject: Finished,
	dependencies: ReadonlyArray<Dependency>,
	attributes: Attributes,
	equal: ReadonlyArray<Equality>
) => {
	const node = subject.node
	const live = liveTable(
		attributes,
		[...dependencies, ...equal.flatMap((e) => (e.statedAt === "node" ? [e.there, e.back] : []))],
		valuedHidden(subject.reading, attributes.hidden)
	)
	const stated = rowsOf(live.attributes, live.dependencies)
	const steps: Steps = {
		node,
		reading: subject.reading,
		relative: subject.relative,
		outer: subject.outer,
		columns: node.heading.map((c) => c.name),
		stated
	}
	const sources = sourcesOf(steps)
	const table: Table = { ...steps, sources, naming: namingOf(steps, sources) }
	const nothing = closureOf(table, noBits(live.attributes))
	return { attributes: live.attributes, steps, table, nothing, named: fixedOver(table, nothing) }
}

const finish = (subject: Finished, dependencies: ReadonlyArray<Dependency>, rest: Rest): Props => {
	const { node } = subject
	const columns = node.heading.map((c) => c.name)
	/**
	 * What the properties' functions (prove, whole) read: the node's rows and what its rest states, never its reading or
	 * its rest's provenance, which read its inputs' properties, so the properties hold no input's.
	 */
	const { discriminant, inner } = rest
	/**
	 * The node's value classes (ValueClasses): its attributes and the values its steps fix them to, two attributes one
	 * class where one value names both, each such join an equality the node states (fixedAlike), so the names of either
	 * are the other's by its step. Each round joins two classes, so the rounds end.
	 */
	const types = attributeTypes(node, subject.reading, rest.attributes)
	const equal: Array<Equality> = [...rest.equal]
	let built = tableOver(subject, dependencies, rest.attributes, equal)
	for (
		let joins = sharedNames(built.named, types, equal);
		joins.length > 0;
		joins = sharedNames(built.named, types, equal)
	) {
		appendAll(equal, joins)
		built = tableOver(subject, dependencies, rest.attributes, equal)
	}
	const { attributes, steps, table, nothing } = built
	const fixed = built.named.names
	const heading = attributes.heading
	const stated = steps.stated
	const forest = forestOf(columns, equal)
	const classes = classesIn(columns, forest)
	/**
	 * Each other column of the classes of `cs`, in heading order, with its path to the column it stands for. A hidden
	 * attribute is of no class.
	 */
	const membersOf = (cs: ReadonlyArray<FieldName>): ReadonlyArray<KeyMember> => {
		const held = new Set(cs)
		return cs.flatMap((k) =>
			(classes.get(k) ?? []).flatMap((m) => {
				const path = held.has(m) ? undefined : pathOf({ forest }, m, k)
				return path === undefined ? [] : [keyMember(k, m, path.derivation)]
			})
		)
	}
	/**
	 * The closure of `key` and the key it reaches: the whole heading, or the first kept input's key it covers for rows
	 * of several heading groups; undefined where it reaches none.
	 */
	const reachOf = (key: Bits): Reach | undefined => {
		const reached = coverOf({ stated }, key)
		if (discriminant.length === 0) {
			return covers(reached, heading) ? { kind: "rows", reached } : undefined
		}
		const kept = inner.find((k) => k.key.every((c) => reaches(reached, c)))
		return kept === undefined ? undefined : { kind: "within", reached, inner: kept }
	}
	/** The proof of `key` from the key its closure reaches. */
	const proofOf = (key: KeySet, reach: Reach): KeyProof =>
		reach.kind === "rows"
			? rowsKey(
					key,
					derivation(reach.reached, attributes.headingAt),
					membersOf(key),
					soleFactor(key)
				)
			: keyWithin(
					key,
					derivation(reach.reached, positionsOf(attributes, reach.inner.key)),
					reach.inner,
					membersOf(key)
				)
	/** Rows told apart as a set's members alone, two of which may be natively equal, have no key (Distinctness). */
	const keyed = subject.distinct === "native"
	const prove = (cs: ReadonlyArray<FieldName>): KeyProof | undefined => {
		const key = intersect(bitsOf(attributes, cs), heading)
		const reach = keyed ? reachOf(key) : undefined
		return reach === undefined ? undefined : proofOf(attributeNames(attributes, key), reach)
	}
	/** The closure of the whole heading reaches every column of it. */
	const whole = (): WholeKey =>
		!keyed
			? { kind: "members" }
			: discriminant.length === 0
				? {
						kind: "set",
						key: proofOf(columns, { kind: "rows", reached: coverOf({ stated }, heading) })
					}
				: { kind: "groups" }
	const keys = keyed
		? keysOf(steps, rest, classes, reachOf, proofOf, membersOf, subject.scratch)
		: []
	const atMostOne = keys.some((k) => k.key.length === 0)
	const provenance = provenanceOver(columns, rest.provenance)
	return {
		columns,
		stated,
		outer: subject.outer,
		naming: table.naming,
		node,
		view: { node, reading: subject.views, provenance, fixed, types },
		relative: subject.relative,
		keys,
		classes,
		forest,
		prove,
		whole,
		distinct: subject.distinct,
		factFields: subject.factFields,
		card: atMostOne ? (rest.exactlyOne ? "one" : "atMostOne") : "many",
		provenance,
		context: rest.context,
		discriminant,
		groups: rest.groups,
		fixed,
		types,
		nothing
	}
}

/** The kept input's keys a node of several heading groups is told apart by, as its own rows are a subset of them. */
const innerOf = (input: Props): ReadonlyArray<KeyProof> =>
	input.discriminant.length === 0 ? [] : input.keys

const keptRest = (
	node: { readonly heading: Heading },
	input: Props,
	context: EvidenceContext
): Rest => {
	const attributes = attributesOver(
		node.heading.map((h) => h.name),
		input.stated.attributes.hidden
	)
	/** Whether `c` is a column of the node's heading: one of its attributes below the heading's length. */
	const kept = (c: FieldName): boolean =>
		(attributes.at.get(c) ?? Number.POSITIVE_INFINITY) < attributes.headingAt.length
	return {
		exactlyOne: false,
		provenance: (c) => (kept(c) && input.columns.includes(c) ? provenanceOf(input, c) : []),
		context,
		discriminant: input.discriminant,
		inner: innerOf(input),
		groups: input.groups,
		equal: keptEqualities(input, kept),
		attributes
	}
}

/** Dependencies a node states, and the equalities it states (Equality `statedAt` node), whose steps finish states. */
interface Stated {
	readonly dependencies: ReadonlyArray<Dependency>
	readonly equal: ReadonlyArray<Equality>
}

/** A Filter's own dependencies: its predicate's equalities and false conjuncts. */
/**
 * Whether a filter's conjunct `e` equates two values it names per evaluation (namedOf), neither reading its input
 * (`locals`), of two names: wherever the filter has a row they are one value, the two names of the conjunct's value
 * attribute (ir/keys.ts equalValuesAttribute), a value class the filter's readers carry (ValueClasses).
 */
const equalValues = (e: ScalarExpr, locals: ReadonlySet<NodeId>): boolean => {
	const operands = equalityOperands(e)
	const x = operands === undefined ? undefined : namedOf(valueAt(operands[0], locals))
	const y = operands === undefined ? undefined : namedOf(valueAt(operands[1], locals))
	return x !== undefined && y !== undefined && fixedNameKey(x) !== fixedNameKey(y)
}

/** A filter's dependencies and equalities, and the value attribute of each conjunct of two values (equalValues). */
interface Filtered extends Stated {
	readonly values: ReadonlyArray<FieldName>
}

const filterDependencies = (node: ReadingOf<"Filter">): Filtered => {
	const out: Array<Dependency> = []
	const equal: Array<Equality> = []
	const values: Array<FieldName> = []
	const input = node.input.node.id
	const locals = new Set([input])
	const heading = node.heading.map((c) => c.name)
	for (const e of conjuncts(node.pred)) {
		const c = e.id
		if (e.kind === "literal" && e.value.kind === "bool" && !e.value.value) {
			out.push(atMostOneRow(heading, { kind: "falseConjunct", expr: c }))
		}
		const operands = equalityOperands(e)
		if (operands === undefined) {
			continue
		}
		const [x, y] = operands
		const cx = copiedColumn(x)
		const cy = copiedColumn(y)
		if (cx !== undefined && cy !== undefined) {
			if (cx !== cy) {
				equal.push(statedEquality(cx, cy, { kind: "conjunct", expr: c }))
			}
			continue
		}
		if (equalValues(e, locals)) {
			const at = equalValuesAttribute(c)
			values.push(at)
			out.push(
				fixedColumn(at, { kind: "equalValues", expr: c, operand: 0 }),
				fixedColumn(at, { kind: "equalValues", expr: c, operand: 1 })
			)
			continue
		}
		if (cx !== undefined && valueAt(y, locals).kind !== "local") {
			out.push(fixedColumn(cx, { kind: "conjunct", expr: c }))
		}
		if (cy !== undefined && valueAt(x, locals).kind !== "local") {
			out.push(fixedColumn(cy, { kind: "conjunct", expr: c }))
		}
	}
	return { dependencies: out, equal, values }
}

/**
 * A view's dependencies: each of its keys determines the row, each alternative of a key's factor determines the fields
 * it stands for, and each member of a key's class and the key column it stands for determine each other, both columns
 * of the view's heading.
 */
const viewDependencies = (keys: ReadonlyArray<ViewKey>, all: KeySet): Stated => {
	const out: Array<Dependency> = [
		...keys.map((k) => declaredKey(k.fields, all, k.premises, k.context)),
		...keys.flatMap((k) =>
			k.alternatives.flatMap((a) =>
				[...a.of, ...a.columns, ...a.given].every((c) => all.includes(c)) ? viewAlternative(a) : []
			)
		)
	]
	const equal: Array<Equality> = []
	for (const m of keys.flatMap((k) => k.members)) {
		if (
			!all.includes(m.of) ||
			!all.includes(m.column) ||
			equal.some((e) => e.a === m.column && e.b === m.of)
		) {
			continue
		}
		equal.push(statedEquality(m.column, m.of, { kind: "viewMember" }))
	}
	return { dependencies: out, equal }
}

/**
 * The properties of every leaf of one reading of a relation, a Base's or a Delta's, by the schema's own object its
 * reading is anchored at and its text (leafProps): computed once, where the first node of the reading is analyzed, and
 * read by every other, of any query, the schema's lifetime long.
 */
const leaves = new WeakMap<object, Map<string, Props>>()

/** The text of a key list, each key's columns in its order. */
const keysText = (keys: ReadonlyArray<KeySet>): string =>
	keys.map((k) => k.join("\u0001")).join("\u0002")

/**
 * What a Base's properties are a function of, beside its anchor (its relation's declared key, or its view's keys): its
 * relation, the kind of it, its heading's columns, the keys it is read by, a stored relation's generated fields with
 * what each reads, and whether the view's own keys are admitted.
 */
const baseText = (
	reading: ReadingOf<"Base">,
	env: PropsEnv,
	contained: ReadonlyArray<Dependency>
): string =>
	[
		reading.relation,
		reading.relationKind,
		reading.heading.map((c) => c.name).join("\u0001"),
		keysText([reading.primaryKey, ...reading.keys]),
		reading.relationKind === "relation"
			? keysText(reading.generated.map((g) => [g.field, ...g.reads]))
			: env.keyedViews
				? "viewed"
				: "unviewed",
		contained
			.map((d) =>
				d.rule.rule === "contained"
					? [
							d.from.join("\u0001"),
							d.to.join("\u0001"),
							d.rule.context,
							d.rule.premises.map(premiseText).join("\u0001")
						].join("\u0002")
					: ""
			)
			.join("\u0003")
	].join("\u0000")

/** What a Delta's properties are a function of, beside its anchor (its rows): its relation, heading, rows and keys. */
const deltaText = (reading: ReadingOf<"Delta">): string =>
	[
		reading.relation,
		reading.heading.map((c) => c.name).join("\u0001"),
		reading.rows.kind,
		keysText(deltaRowKeys(reading.rows))
	].join("\u0000")

/**
 * A leaf's properties (a Base's or a Delta's), relative to its relation's reading: every rule a leaf states (a declared
 * key, a view's alternative or member) reads nothing of the node, and its derivations name none (ir/keys.ts
 * Implication), so the reading's keys, classes, closures and fixed columns are every such node's. The first node of a
 * reading computes them (`compute`), keyed by `anchor`, an object of the schema's own every leaf of the reading holds
 * (its relation's declared key, its view's keys, a Delta's keys), and `text`, the rest of what they are a function of;
 * every other node of it reads them and adds its own: itself, its reading, its outer columns and `provenance`, the
 * stored facts its columns are read from by its own scan.
 */
const leafProps = (
	subject: Subject,
	anchor: object,
	text: string,
	provenance: ReadonlyMap<FieldName, ReadonlyArray<Provenance>>,
	compute: () => Props
): Props => {
	const byText = leaves.get(anchor) ?? new Map<string, Props>()
	if (byText.size === 0) {
		leaves.set(anchor, byText)
	}
	const known = byText.get(text)
	const read = known ?? compute()
	if (known === undefined) {
		byText.set(text, read)
	}
	return {
		...read,
		node: subject.node,
		view: {
			node: subject.node,
			reading: subject.views,
			provenance,
			fixed: read.fixed,
			types: read.types
		},
		relative: ownProps,
		outer: subject.outer,
		provenance
	}
}

/**
 * The logical properties of a node from its inputs': `reading` is the node with each input replaced by that input's
 * properties (ir/dag.ts edgeValues). A world relation's facts are a view's, read under the view's name, which may be a
 * base relation's: no containment between stored facts speaks of them.
 */
export const logicalPropsOf = (node: RelNode, reading: PropsReading, env: PropsEnv): Props => {
	const subject: Subject = {
		node,
		reading,
		views: viewsOf(reading),
		relative: ownProps,
		outer: env.scope(node).outer,
		distinct: distinctOf(node, reading),
		factFields: factFieldsOf(node, reading),
		scratch: env.scratch
	}
	const all = node.heading.map((c) => c.name)
	/**
	 * The rest of a node's props that delivers its rows as one group, with no discriminant and no inner group, and the
	 * attributes of its rows it does not deliver `hidden`: none, unless it states them.
	 */
	const oneGroup = (
		rest: Omit<Rest, "discriminant" | "inner" | "groups" | "attributes">,
		hidden: ReadonlyArray<FieldName>
	): Rest => ({
		...rest,
		discriminant: [],
		inner: [],
		groups: [],
		attributes: attributesOver(all, hidden)
	})
	/** The rest of a leaf's props: one group of its rows, each delivered, no column carrying an input's facts. */
	const leafRest = (
		exactlyOne: boolean,
		context: EvidenceContext,
		equal: ReadonlyArray<Equality>
	): Rest => oneGroup({ exactlyOne, provenance: noProvenance, context, equal }, [])
	switch (reading.kind) {
		case "Base": {
			const relation = reading.relation
			const occurrence = reading.occurrence
			/** What the Base's containments give it under the analysis's evidence, which its memo's text holds. */
			const contained =
				reading.relationKind === "relation" ? containedDependencies(reading, env) : []
			return leafProps(
				subject,
				reading.relationKind === "relation" ? reading.primaryKey : reading.view,
				baseText(reading, env, contained),
				reading.relationKind === "world"
					? noneRead
					: provenanceOver(all, (c) => [
							{
								scan: occurrence,
								...baseRows(reading, { kind: "stored", relation, fixed: [] }),
								field: c
							}
						]),
				() => {
					const stated: Stated =
						reading.relationKind === "relation"
							? {
									dependencies: [
										...[reading.primaryKey, ...reading.keys].map((k, i) =>
											declaredKey(k, all, [storedKeyPremise(relation, k, i === 0)], "immediate")
										),
										...reading.generated.map(generationDetermines),
										...contained
									],
									equal: []
								}
							: viewDependencies(env.keyedViews ? reading.view : [], all)
					return finish(subject, stated.dependencies, leafRest(false, "immediate", stated.equal))
				}
			)
		}
		case "Context":
			return finish(
				subject,
				[atMostOneRow(all, { kind: "context" })],
				leafRest(false, "queryLocal", [])
			)
		case "Closed": {
			const rows = reading.rows
			const deps: Array<Dependency> =
				rows.length <= 1 ? [atMostOneRow(all, { kind: "singleFact" })] : []
			const equal: Array<Equality> = []
			/** Each class's first column so far, with its type and its values' identities fact by fact. */
			const firsts: Array<{
				readonly column: FieldName
				readonly type: ScalarType
				readonly values: ReadonlyArray<string>
			}> = []
			/**
			 * Each column's values fact by fact: their keys under PostgreSQL's equality, which a key is distinct by, and their
			 * identities, which a fixed column and two equal ones are one by, so a literal read for a column is its own.
			 */
			const columns = reading.heading.map((_, i) =>
				closedColumn(reading, i).map((v) => nativeEqualityKey(v))
			)
			const identities = reading.heading.map((_, i) =>
				closedColumn(reading, i).map((v) => canonicalTextOf(v))
			)
			if (rows.length > 1) {
				for (const key of rowKeys(columns, rows.length)) {
					deps.push(
						distinctColumns(
							key.map((i) => defined(reading.heading[i], "a key column").name),
							all
						)
					)
				}
			}
			for (const [i, h] of reading.heading.entries()) {
				const c = h.name
				const values = defined(identities[i], "a column's values")
				if (values.length > 0 && new Set(values).size === 1) {
					deps.push(fixedColumn(c, { kind: "closedValue" }))
				}
				const first = firsts.find(
					(f) => sameScalarType(f.type, h.type) && f.values.every((v, j) => v === values[j])
				)
				if (first === undefined) {
					firsts.push({ column: c, type: h.type, values })
					continue
				}
				equal.push(statedEquality(first.column, c, { kind: "closedColumns" }))
			}
			return finish(subject, deps, leafRest(rows.length === 1, "queryLocal", equal))
		}
		case "Call": {
			const rows = callNumbering(reading.function)
			return finish(
				subject,
				rows.kind === "numbered"
					? [numberedRow([], rows.ordinal, all)]
					: rows.kind === "one"
						? [atMostOneRow(all, { kind: "partialSplit" })]
						: [],
				leafRest(false, "queryLocal", [])
			)
		}
		case "InputSet": {
			const row = reading.input.kind === "row"
			return finish(
				subject,
				row ? [atMostOneRow(all, { kind: "row" })] : [],
				leafRest(row, "queryLocal", [])
			)
		}
		case "Recursive":
		case "SelfRef": {
			const inputs: ReadonlyArray<Props> =
				reading.kind === "Recursive" ? [reading.base, reading.step] : []
			return finish(subject, [], leafRest(false, strongest(inputs.map((p) => p.context)), []))
		}
		case "Delta": {
			const relation = reading.relation
			return leafProps(subject, reading.rows, deltaText(reading), noneRead, () => {
				const deps = deltaRowKeys(reading.rows).map((k, i) =>
					declaredKey(k, all, [storedKeyPremise(relation, k, i === 0)], "immediate")
				)
				return finish(
					subject,
					deps,
					leafRest(false, deps.length > 0 ? "immediate" : "queryLocal", [])
				)
			})
		}
		case "MatchRegion":
			return regionProps(subject, reading, env)
		case "Filter": {
			const input = reading.input
			const filtered = filterDependencies(reading)
			const rest = keptRest(reading, input, input.context)
			return finish(subject, [...carried(input, sameName, rowsKeep), ...filtered.dependencies], {
				...rest,
				exactlyOne: false,
				equal: [...rest.equal, ...filtered.equal],
				attributes: attributesOver(
					reading.heading.map((h) => h.name),
					[...rest.attributes.hidden, ...filtered.values]
				)
			})
		}
		case "ProjectSet":
			return projectProps(subject, reading)
		case "MarkJoin": {
			/**
			 * Every left row once, as it is, beside its mark: the left's dependencies, and none of the right's, whose rows
			 * meet only the rows marked true, and the left columns the condition reads determining the mark (markedBy), so a
			 * key of the left is one of the mark join, and a projection keeping those columns keeps the mark's. The mark is
			 * no column of the left, so no provenance names it.
			 */
			const left = reading.left
			return finish(
				subject,
				[
					...carried(left, sameName, rowsKeep),
					markedBy(conditionColumns(reading.on, left.node.id), reading.mark)
				],
				keptRest(reading, left, strongest([left.context, reading.right.context]))
			)
		}
		case "SemiJoin":
		case "AntiJoin":
		case "Difference": {
			const left = reading.left
			const right = reading.right
			const deps: Array<Dependency> = [...carried(left, sameName, rowsKeep)]
			const rest = keptRest(reading, left, strongest([left.context, right.context]))
			if (reading.kind !== "SemiJoin") {
				return finish(subject, deps, rest)
			}
			const pairs = pairsOf(reading.on, left.node.id, right.node.id)
			appendAll(deps, pairedDependencies(pairs, right))
			/**
			 * A left column the condition equates to a right column is read from the right's witnessing row too: every left
			 * row the semi-join keeps agrees there with one row of the right, the same row at every pair, so the right's
			 * provenance of the column is the left's, beside its own.
			 */
			const provenance = (c: FieldName): ReadonlyArray<Provenance> => [
				...rest.provenance(c),
				...pairs.flatMap((pair) => (pair.left === c ? provenanceOf(right, pair.right) : []))
			]
			const paired = pairedEqualities(pairs, right)
			return finish(subject, deps, { ...rest, provenance, equal: [...rest.equal, ...paired] })
		}
		case "Intersect": {
			const left = reading.left
			const right = reading.right
			/** The right's rows are the left's, column for column; its hidden attributes are its own rows' others. */
			const rightName = (a: FieldName) => (isHidden(a) ? hiddenAttribute(right.node.id, a) : a)
			const deps = [...carried(left, sameName, rowsKeep), ...carried(right, rightName, rightKeeps)]
			const rest = keptRest(reading, left, strongest([left.context, right.context]))
			return finish(subject, deps, {
				...rest,
				equal: [...rest.equal, ...inputEqualities(right, (c) => all.includes(c), rightKeeps)],
				attributes: attributesOver(all, [
					...rest.attributes.hidden,
					...right.stated.attributes.hidden.map(rightName)
				])
			})
		}
		case "Union":
			return unionProps(subject, reading)
		case "Take": {
			/** The take ranks the rows its correlation restricts its input to, so its card is theirs, bounded. */
			const input = reading.input
			const locals = new Set([input.node.id])
			const deps: Array<Dependency> = [
				...carried(input, sameName, rowsKeep),
				...reading.correlation.flatMap((c, index) =>
					valueAt(c.expr, locals).kind !== "local"
						? [fixedColumn(c.column, { kind: "correlation", index })]
						: []
				)
			]
			if (reading.bound.kind === "literal" && reading.bound.k === 1n) {
				deps.push(atMostOneRow(all, { kind: "takeOne" }))
			}
			return finish(subject, deps, {
				...keptRest(reading, input, input.context),
				exactlyOne: input.card === "one" && reading.correlation.length === 0
			})
		}
		case "Group":
		case "OrderedSetAggregate": {
			const input = reading.input
			const groupKeys = reading.keys
			/**
			 * Only the group key is carried from the input; an aggregate output may reuse the name of an input column
			 * that is not a key, and carries none of its facts.
			 */
			const nameOf = hiddenUnless(input, (c) => groupKeys.includes(c))
			/** A total fold's keys (ir/rel.ts FoldOver) hold its group's outer values, fixed at every evaluation. */
			const deps = [
				...carried(input, nameOf, groupKeeps),
				groupKey(groupKeys, all),
				...(reading.kind === "Group"
					? correlationOf(reading).map((k, index) =>
							fixedColumn(k.column, { kind: "correlation", index })
						)
					: [])
			]
			return finish(
				subject,
				deps,
				oneGroup(
					{
						/** A total fold (ir/rel.ts FoldOver) is one row at every evaluation, whatever its input holds. */
						exactlyOne:
							input.card === "one" || (reading.kind === "Group" && reading.over.kind === "total"),
						/** An aggregate output carries none of the facts of an input column it may share a name with. */
						provenance: (c) => (groupKeys.includes(c) ? provenanceOf(input, c) : []),
						context: input.context,
						equal: inputEqualities(input, (c) => groupKeys.includes(c), groupKeeps)
					},
					hiddenOf(input, nameOf)
				)
			)
		}
		case "Produce": {
			const input = reading.input
			const out = reading.out
			const one = piecesPerBinding[reading.producer] === "atMostOne"
			const inCarried = (c: FieldName) => reading.carried.includes(c)
			/** Each input key, by the carried columns of its class when its own are not all carried. */
			const produced = input.keys.flatMap((k) => {
				const within = keyIn(k, inCarried)
				const p = k.key.every(inCarried)
					? k
					: within === undefined
						? undefined
						: input.prove(within)
				return p === undefined ? [] : [producedFact(one ? p.key : [...p.key, out], all, p)]
			})
			const nameOf = hiddenUnless(input, inCarried)
			const deps: Array<Dependency> = [...carried(input, nameOf, rowsKeep), ...produced]
			return finish(
				subject,
				deps,
				oneGroup(
					{
						exactlyOne: false,
						provenance: (c) => (inCarried(c) ? provenanceOf(input, c) : []),
						context: input.context,
						equal: keptEqualities(input, inCarried)
					},
					hiddenOf(input, nameOf)
				)
			)
		}
		case "ApproximateNearest":
		case "OrderedResult":
		case "Window":
		case "Step": {
			const input = reading.kind === "ApproximateNearest" ? reading.source : reading.input
			const deps: Array<Dependency> = [...carried(input, sameName, rowsKeep)]
			if (
				reading.kind === "ApproximateNearest" &&
				reading.take.kind === "literal" &&
				reading.take.k === 1n
			) {
				deps.push(atMostOneRow(all, { kind: "nearestOne" }))
			}
			const windowOut = reading.kind === "Window" ? reading.out : undefined
			if (windowOut !== undefined) {
				deps.push(windowValue(input.columns, windowOut))
			}
			if (reading.kind === "Window" && reading.fn === "rowNumber") {
				deps.push(numberedRow(reading.partition, reading.out, all))
			}
			return finish(subject, deps, {
				...keptRest(reading, input, input.context),
				exactlyOne: reading.kind !== "ApproximateNearest" && input.card === "one",
				/** A window's output is ranked or aggregated over its partition: it carries no input fact. */
				provenance: (c) => (c === windowOut ? [] : provenanceOf(input, c))
			})
		}
		case "Attach":
		case "Forbid": {
			const input = reading.kind === "Attach" ? reading.parent : reading.violation
			const others = reading.kind === "Attach" ? [reading.child] : []
			return finish(subject, carried(input, sameName, rowsKeep), {
				...keptRest(reading, input, strongest([input.context, ...others.map((o) => o.context)])),
				exactlyOne: input.card === "one"
			})
		}
	}
}

/**
 * A rule region.
 *
 * The region's own nodes are its heading and its occurrences' sources: a constant is evaluated with the whole region
 * in scope, a correlated variable's expression may read it, and a lateral source reads the region's heading or an
 * earlier occurrence's source. Only a value that reads none of them is fixed per evaluation; one that does is a
 * function of the variables equal to what it reads, when each has one.
 *
 * A scan determines what it binds from its source's dependencies: each source determinant whose columns are bound to
 * variables, fixed by a constant or fixed in the source determines the variables bound to the columns its closure in
 * the source reaches. A lateral source's dependencies hold per evaluation of it, so in each row of the region they hold
 * given the variables equal to the region's columns it reads, or not at all when one of those has none.
 */
const regionProps = (subject: Subject, node: ReadingOf<"MatchRegion">, env: PropsEnv): Props => {
	const region = subject.node.id
	const deps: Array<Dependency> = []
	/** Each binding's variable with the facts its column was read from, in occurrence and binding order. */
	const bound = new Map<FieldName, Array<Provenance>>()
	/** The source attributes the region binds to no variable of its heading, each under its occurrence. */
	const hidden: Array<FieldName> = []
	const locals = regionLocals(region, node)
	const bySource = Map.groupBy(node.occurrences, (o) => o.source.node.id)
	/**
	 * The variable equal to a column of one of the region's own nodes: the variable itself for the region's heading,
	 * the variable the one occurrence over that source binds the column to otherwise.
	 */
	const heading = new Set(node.heading.map((c) => c.name))
	const varOf = (ref: NodeColumn): FieldName | undefined => {
		if (ref.node === region) {
			return heading.has(ref.column) ? ref.column : undefined
		}
		const [only, ...others] = bySource.get(ref.node) ?? []
		if (only === undefined || others.length > 0) {
			return undefined
		}
		const b = only.bindings.find((x) => x.column === ref.column)
		const v = b?.var.name
		return v !== undefined && heading.has(v) ? v : undefined
	}
	/** The variables equal to the region's own columns a value reads, or undefined when one of them has none. */
	const varsOf = (refs: ReadonlyArray<NodeColumn>): ReadonlyArray<FieldName> | undefined => {
		const vars = refs.map(varOf)
		return vars.every((v) => v !== undefined) ? [...new Set(vars)] : undefined
	}
	const contexts: Array<EvidenceContext> = []
	const equal: Array<Equality> = []
	for (const o of node.occurrences) {
		const src = o.source
		contexts.push(src.context)
		const sourceNode = src.node
		const rows = occurrenceRows(
			sourceNode,
			o.constants.flatMap((c) =>
				c.expr.kind === "literal" ? [{ field: c.column, literal: c.expr.value }] : []
			)
		)
		/** Each source column's variables, in binding order; a column bound to several equates them. */
		const varsAt = new Map<FieldName, [FieldName, ...Array<FieldName>]>()
		for (const b of o.bindings) {
			const v = b.var.name
			const facts = bound.get(v) ?? []
			appendAll(facts, [
				{ scan: o.id, ...rows, field: b.column },
				...(sourceNode.kind === "Base" ? [] : provenanceOf(src, b.column))
			])
			bound.set(v, facts)
			if (!heading.has(v)) {
				continue
			}
			const at = varsAt.get(b.column)
			if (at === undefined) {
				varsAt.set(b.column, [v])
				continue
			}
			const [first] = at
			if (first !== v) {
				equal.push(
					statedEquality(first, v, {
						kind: "sharedColumn",
						occurrence: o.id,
						column: b.column
					})
				)
			}
			at.push(v)
		}
		const lateral = refsTo(env.scope(sourceNode).outer, locals)
		if (lateral.length === 0) {
			appendAll(equal, sourceEqualities(src, o.id, varsAt))
		}
		for (const [column, [w]] of lateral.length === 0 ? [] : varsAt) {
			for (const v of fixedNames(src, column)) {
				const other =
					v.name.kind === "outer" ? varOf({ node: v.name.node, column: v.name.column }) : undefined
				if (other === undefined || other === w) {
					continue
				}
				equal.push(
					statedEquality(other, w, {
						kind: "lateralFixed",
						occurrence: o.id,
						column,
						fixed: v.derivation
					})
				)
			}
		}
		/** A source attribute bound to no variable of the heading: a hidden attribute of the region, by its occurrence. */
		const hide = (c: FieldName) => hiddenAttribute(o.id, c)
		const srcAttributes = attributesOf(src)
		/** Each source attribute's hidden attribute of the region, by its position: one bound to no variable alone has one. */
		const hiddenNames = srcAttributes.names.map((c) => (varsAt.has(c) ? undefined : hide(c)))
		const hiddenAt = (p: number): FieldName =>
			defined(hiddenNames[p], "a position of the source's attributes bound to no variable")
		for (const name of hiddenNames) {
			if (name !== undefined) {
				hidden.push(name)
			}
		}
		const reads = lateral.length === 0 ? [] : varsOf(lateral)
		if (reads === undefined) {
			continue
		}
		/** What a constant's source column follows from: nothing when it reads no region column, else those variables. */
		const constant = new Map<FieldName, ReadonlyArray<FieldName> | undefined>(
			o.constants.map((k) => [
				k.column,
				valueAt(k.expr, locals).kind !== "local" ? [] : varsOf(localRefs(k.expr, locals))
			])
		)
		const srcFixed = new Set(fixedColumns(src))
		/**
		 * What a determinant's source attribute is given by in the region: the variables its constant follows from, which
		 * fix it in every row whether or not a variable is bound to it too (a constant propagation states beside a binding,
		 * lower/optimize/propagate), the variable bound to it, nothing for an attribute fixed in the source, a column of its
		 * class the scan binds, which stands for it, or else its own hidden attribute; undefined only for a constant reading
		 * a region column no variable is equal to, bound to none.
		 */
		const givenBy = (
			c: FieldName
		):
			| { readonly given: ReadonlyArray<FieldName>; readonly from: ReadonlyArray<FieldName> }
			| undefined => {
			const needs = constant.get(c)
			if (needs !== undefined) {
				return { given: [c], from: needs }
			}
			const first = varsAt.get(c)?.[0]
			if (first !== undefined) {
				return { given: [c], from: [first] }
			}
			if (constant.has(c)) {
				return undefined
			}
			if (srcFixed.has(c)) {
				return { given: [], from: [] }
			}
			/** The other columns equal to c in every row of the source, by its class: none for a hidden attribute. */
			const member = (src.classes.get(c) ?? []).find((m) => varsAt.has(m))
			const memberVar = member === undefined ? undefined : varsAt.get(member)?.[0]
			return member === undefined || memberVar === undefined
				? { given: [c], from: [hide(c)] }
				: { given: [member], from: [memberVar] }
		}
		/**
		 * Each column a constant fixes and a variable is bound to, a determinant of its own (givenBy): the constant gives
		 * it in every row, so it gives the variables bound to it and what it determines in the source.
		 */
		const fixings: ReadonlyArray<Determinant> = o.constants.flatMap((k) =>
			varsAt.has(k.column) ? [{ columns: [k.column], at: bitsOf(srcAttributes, [k.column]) }] : []
		)
		for (const d of [...determinantsOf(src), ...fixings]) {
			const givens = d.columns.map(givenBy)
			if (!givens.every((g) => g !== undefined)) {
				continue
			}
			const given: Array<FieldName> = []
			const from = new Set<FieldName>(reads)
			for (const g of givens) {
				appendAll(given, g.given)
				for (const f of g.from) {
					from.add(f)
				}
			}
			const reached = reachedFrom(src, bitsOf(srcAttributes, given))
			/** The variables, or hidden attributes, the closure reaches past `from`, each once, in the order reached. */
			const to = new Set<FieldName>()
			for (const p of reached.sequence) {
				const vars = varsAt.get(attributeAt(srcAttributes, p))
				if (vars === undefined) {
					const h = hiddenAt(p)
					if (!from.has(h)) {
						to.add(h)
					}
					continue
				}
				for (const v of vars) {
					if (!from.has(v)) {
						to.add(v)
					}
				}
			}
			if (to.size > 0) {
				deps.push(matchBinds([...from], [...to], o.id, derivation(reached, reached.sequence)))
			}
		}
	}
	for (const [index, c] of node.correlated.entries()) {
		const v = c.var.name
		if (!heading.has(v)) {
			continue
		}
		const e = c.expr
		const copied =
			e.kind === "column" && locals.has(e.column.node)
				? varOf({ node: e.column.node, column: e.column.name })
				: undefined
		const reads = valueAt(e, locals).kind !== "local" ? [] : varsOf(localRefs(e, locals))
		const follows = reads === undefined ? undefined : correlatedVariable(reads, v, index)
		const copy =
			copied === undefined || copied === v
				? undefined
				: {
						column: copied,
						step: equalColumns(v, copied, { kind: "correlatedCopy", index })
					}
		if (copy !== undefined && follows !== undefined) {
			equal.push({
				a: v,
				b: copy.column,
				by: "determination",
				statedAt: "node",
				there: copy.step,
				back: follows
			})
		} else {
			appendAll(
				deps,
				[follows, copy?.step].filter((d) => d !== undefined)
			)
		}
	}
	for (const [index, e] of node.equalities.entries()) {
		const a = e.a.name
		const b = e.b.name
		if (a === b || !heading.has(a) || !heading.has(b)) {
			continue
		}
		equal.push(statedEquality(a, b, { kind: "regionEquality", index }))
	}
	return finish(subject, deps, {
		exactlyOne: false,
		/** A variable no occurrence binds, a correlated one, is read from no fact of the region. */
		provenance: (c) => bound.get(c) ?? [],
		context: strongest(contexts),
		discriminant: [],
		inner: [],
		groups: [],
		equal,
		attributes: attributesOver(
			node.heading.map((c) => c.name),
			hidden
		)
	})
}

/**
 * The variables an occurrence binds to columns of one class of its source, a source that reads no region column, are
 * equal: the match binds each from the other by the source's path between their columns. `varsAt` holds each source
 * column's variables, in binding order.
 */
const sourceEqualities = (
	src: Props,
	occurrence: OccurrenceId,
	varsAt: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): ReadonlyArray<Equality> => {
	const out: Array<Equality> = []
	for (const [column, members] of src.classes) {
		const [first, ...others] =
			members[0] === column
				? members.flatMap((c) => {
						const v = varsAt.get(c)?.[0]
						return v === undefined ? [] : [{ column: c, v }]
					})
				: []
		if (first === undefined) {
			continue
		}
		for (const other of others) {
			const there = pathOf(src, first.column, other.column)
			const back = pathOf(src, other.column, first.column)
			if (there !== undefined && back !== undefined) {
				out.push({
					a: first.v,
					b: other.v,
					by: "determination",
					statedAt: "input",
					there: matchBinds([first.v], [other.v], occurrence, there.derivation),
					back: matchBinds([other.v], [first.v], occurrence, back.derivation)
				})
			}
		}
	}
	return out
}

/**
 * A projection closes over its input: every input attribute is an attribute here, a copied column under its first
 * copy's name and every other one hidden (ir/keys.ts hiddenAttribute), so each input determinant, every attribute named
 * here, and each copying output alone, determines the attributes whose values its closure in the input reaches: a copy
 * of a reached column, a hidden attribute reached, or a computed or constant output reading only reached columns. No
 * dependency is dropped with a column the projection drops, and two copies of one column, or of equal columns,
 * determine each other.
 */
const projectProps = (subject: Subject, node: ReadingOf<"ProjectSet">): Props => {
	const input = node.input
	const inputId = input.node.id
	const all = node.heading.map((c) => c.name)
	/** The input column each copying output copies, and each input column's first copy. */
	const copyOf = new Map<FieldName, FieldName>()
	const copies = new Map<FieldName, FieldName>()
	/** The input columns each computed or constant output reads. */
	const reads = new Map<FieldName, ReadonlyArray<FieldName>>()
	for (const o of node.out) {
		const col = copiedColumn(o.expr)
		if (col !== undefined) {
			copyOf.set(o.name, col)
			if (!copies.has(col)) {
				copies.set(col, o.name)
			}
			continue
		}
		reads.set(o.name, readColumns(o.expr, inputId))
	}
	/** Each input attribute's name here: the output copying it first, or a hidden attribute. */
	const nameOf = (a: FieldName): FieldName =>
		copies.get(a) ?? (isHidden(a) ? a : hiddenAttribute(inputId, a))
	/** Each name here of an input attribute, but a copy's: the attribute it names. */
	const hiddenFrom = new Map(
		attributesOf(input).names.flatMap((a) => (copies.has(a) ? [] : [[nameOf(a), a] as const]))
	)
	/** The input attributes an attribute here reads: a copy's column, a computed output's, a hidden one's own. */
	const readsOf = (o: FieldName): ReadonlyArray<FieldName> => {
		const col = copyOf.get(o) ?? hiddenFrom.get(o)
		return col !== undefined ? [col] : (reads.get(o) ?? [])
	}
	const attributes = attributesOver(all, [...hiddenFrom.keys()])
	const inputAttributes = attributesOf(input)
	/** The input attributes each attribute here reads, by position. */
	const readsAt = attributes.names.map((o) => bitsOf(inputAttributes, readsOf(o)))
	/** The input attributes the attributes here of `at` read. */
	const readBy = (at: Bits): Bits => {
		const read = noBits(inputAttributes)
		let p = 0
		for (const columns of readsAt) {
			if (holdsAt(at, p)) {
				orInto(read, columns)
			}
			p++
		}
		return read
	}
	/** The images of the input's determinants, every attribute named here, then each copying output alone. */
	const deps: Array<Dependency> = []
	const seen = new BitsSet()
	for (const from of [
		...determinantsOf(input).map((d) => d.columns.map(nameOf)),
		...[...copyOf.keys()].map((o) => [o])
	]) {
		const at = bitsOf(attributes, from)
		if (!seen.add(at)) {
			continue
		}
		const reached = reachedFrom(input, readBy(at))
		const to = noBits(attributes)
		let p = 0
		for (const columns of readsAt) {
			if (!holdsAt(at, p) && subsetOf(columns, reached.reached)) {
				addTo(to, p)
			}
			p++
		}
		if (!isEmpty(to)) {
			deps.push(
				projectionCloses(
					attributeNames(attributes, at),
					attributeNames(attributes, to),
					derivation(reached, positions(readBy(to)))
				)
			)
		}
	}
	/**
	 * Copies of columns of one input class are equal, each two by the input's path between the columns they copy, none for
	 * copies of one column; copies of columns of two classes are never equal, so only the copies of one class are paired.
	 * Outputs that compute one value (ir/expr.ts ExprValues) are equal by no step of the input, as copies of one column
	 * are, each with the first of its value (witness sameValue): a term is immutable or stable (ir/expr.ts Volatility), a function
	 * of the row it reads, so two outputs of one value hold it at every row, however each spells it, one expression held
	 * by both or two built apart. So a projection that composes another's copies of its computed column (simplify's merge
	 * of two projections) and one constant propagation made of copies of a column a filter fixes to a parameter
	 * (lower/optimize/propagate) keep their copies one class. A literal is none: a reader reads its value.
	 */
	const equal: Array<Equality> = []
	const locals = new Set([inputId])
	const firstOfValue = new Map<ExprValue, FieldName>()
	for (const o of node.out) {
		if (!reads.has(o.name) || valueAt(o.expr, locals).kind === "literal") {
			continue
		}
		const value = subject.scratch.values.of(o.expr)
		const first = firstOfValue.get(value)
		if (first === undefined) {
			firstOfValue.set(value, o.name)
		} else {
			equal.push(statedEquality(first, o.name, { kind: "sameValue" }))
		}
	}
	const byClass = Map.groupBy(copyOf, ([, c]) => input.classes.get(c)?.[0] ?? c)
	for (const copying of byClass.values()) {
		for (const [i, [x, cx]] of copying.entries()) {
			for (const [y, cy] of copying.slice(i + 1)) {
				const there = cx === cy ? sameColumn(cx) : pathOf(input, cx, cy)
				const back = cx === cy ? sameColumn(cx) : pathOf(input, cy, cx)
				if (there !== undefined && back !== undefined) {
					equal.push({
						a: x,
						b: y,
						by: there.by,
						statedAt: "input",
						there: projectionCloses([x], [y], there.derivation),
						back: projectionCloses([y], [x], back.derivation)
					})
				}
			}
		}
	}
	/**
	 * The rows an output of one named value, a parameter or an outer column, is read from: those of each input column
	 * fixed to that name, whose value the output holds in every row, so its scan's field is the output's (a projection
	 * constant propagation made of a column fixed to its name, lower/optimize/propagate, reads the same row). The
	 * outputs and the input's fixed columns are indexed by name once, the first time a reader asks, so each output's
	 * rows cost a lookup however wide the projection is.
	 */
	let namedRows: Map<FieldName, ReadonlyArray<FieldName>> | undefined
	const namedProvenance = (c: FieldName): ReadonlyArray<Provenance> => {
		if (namedRows === undefined) {
			const fixedAt = new Map<string, Array<FieldName>>()
			for (const col of input.columns) {
				for (const v of fixedNames(input, col)) {
					fixedAt.getOrInsertComputed(fixedNameKey(v.name), () => []).push(col)
				}
			}
			namedRows = new Map()
			for (const o of node.out) {
				const name = copyOf.has(o.name) ? undefined : namedOf(valueAt(o.expr, new Set([inputId])))
				const at = name === undefined ? undefined : fixedAt.get(fixedNameKey(name))
				if (at !== undefined) {
					namedRows.set(o.name, at)
				}
			}
		}
		return (namedRows.get(c) ?? []).flatMap((col) => provenanceOf(input, col))
	}
	return finish(subject, deps, {
		exactlyOne: input.card === "one",
		/** A computed output is read from no fact. */
		provenance: (c) => {
			const col = copyOf.get(c)
			return col === undefined ? namedProvenance(c) : provenanceOf(input, col)
		},
		context: input.context,
		discriminant: [],
		inner: [],
		groups: [],
		equal,
		attributes
	})
}

/** Each of `sets` once, by its columns in their order, in the order of their first. */
const distinctSets = (
	sets: ReadonlyArray<ReadonlyArray<FieldName>>
): ReadonlyArray<ReadonlyArray<FieldName>> => {
	const distinct = new TupleSet<ReadonlyArray<FieldName>>()
	for (const cs of sets) {
		distinct.add(cs)
	}
	return [...distinct]
}

/** The sets of `sets` no other of them is within, each once, in their order. */
const leastSets = (
	sets: ReadonlyArray<ReadonlyArray<FieldName>>
): ReadonlyArray<ReadonlyArray<FieldName>> => {
	const unique = distinctSets(sets)
	return unique.filter(
		(cs) => !unique.some((other) => other.length < cs.length && other.every((c) => cs.includes(c)))
	)
}

/** Each arm's `f`, or undefined when some arm has none. */
const everyArm = <A, B>(
	arms: NonEmptyReadonlyArray<A>,
	f: (arm: A) => B | undefined
): NonEmptyReadonlyArray<B> | undefined => {
	const [first, ...rest] = arms
	const head = f(first)
	if (head === undefined) {
		return undefined
	}
	const tail: Array<B> = []
	for (const arm of rest) {
		const x = f(arm)
		if (x === undefined) {
			return undefined
		}
		tail.push(x)
	}
	return [head, ...tail]
}

/**
 * The properties of heading group `group` of the union `node`, of several, its rows as one relation: its arm's, where
 * it has one; else those of the union of its arms alone, of one heading group, which no node of the DAG is, read under
 * the union's own label and scope. No node holds that union's telling columns (ir/rel.ts Telling), so each analysis
 * chooses them again, among its own arms.
 */
const groupProps = (
	subject: Subject,
	node: ReadingOf<"Union">,
	group: HeadingGroupOver<Props>
): Props => {
	const [only, ...more] = group.arms
	if (more.length === 0) {
		return only
	}
	const at = subject.node
	if (at.kind !== "Union") {
		defect("a union's properties are of a union")
	}
	const alone = relNode(at.id, {
		...at,
		groups: [{ heading: group.heading, arms: mapNonEmpty(group.arms, (a) => a.node) }],
		discriminant: [],
		telling: unchosen,
		heading: group.heading
	})
	const reading: ReadingOf<"Union"> = {
		...node,
		groups: [group],
		discriminant: [],
		telling: unchosen,
		heading: group.heading
	}
	return unionProps(
		{
			node: alone,
			reading,
			views: viewsOf(reading),
			relative: subject.relative,
			outer: subject.outer,
			distinct: distinctOf(alone, reading),
			factFields: factFieldsOf(alone, reading),
			scratch: subject.scratch
		},
		reading
	)
}

/**
 * The literal an arm fixes a column to, with its derivation: the one literal among the column's names; none where they
 * hold no literal, or two, which no row of the arm holds at once.
 */
const literalAt = (
	a: Props,
	c: FieldName
): { readonly key: EqualityKey; readonly derivation: Implication } | undefined => {
	const [only, ...more] = fixedNames(a, c).flatMap((v) =>
		v.name.kind === "literal" ? [{ key: v.name.key, derivation: v.derivation }] : []
	)
	return more.length === 0 ? only : undefined
}

/**
 * Whether a column read from rows of `read` agrees with a row of `source`: a stored relation's row whose fields fix
 * every field `source` fixes, each to its literal, a row of it whatever more it fixes; or the one node's own row.
 */
const readsRow = (read: RowSource, source: RowSource): boolean => {
	switch (source.kind) {
		case "stored":
			return (
				read.kind === "stored" &&
				read.relation === source.relation &&
				source.fixed.every((f) =>
					read.fixed.some(
						(r) =>
							r.field === f.field && nativeEqualityKey(r.literal) === nativeEqualityKey(f.literal)
					)
				)
			)
		case "node":
			return read.kind === "node" && read.node === source.node
	}
}

/** The scans of a node's columns among `cs`: each scan's rows, its keys and its columns, each at the field it reads. */
const scansOf = (
	p: Props,
	cs: ReadonlyArray<FieldName>
): ReadonlyMap<
	OccurrenceId,
	Pick<Provenance, "source" | "keys"> & {
		readonly columns: ReadonlyArray<{ readonly column: FieldName; readonly field: FieldName }>
	}
> => {
	const scans = new Map<
		OccurrenceId,
		Pick<Provenance, "source" | "keys"> & {
			readonly columns: Array<{ readonly column: FieldName; readonly field: FieldName }>
		}
	>()
	for (const column of cs) {
		for (const v of provenanceOf(p, column)) {
			scans
				.getOrInsertComputed(v.scan, () => ({ source: v.source, keys: v.keys, columns: [] }))
				.columns.push({ column, field: v.field })
		}
	}
	return scans
}

/** Two arms of a union, the earlier first, each with its place among the union's arms. */
type ArmPair = readonly [number, number, Props, Props]

/** Every two arms of `arms`, the earlier first, in order. */
const armPairs = (arms: ReadonlyArray<Props>): ReadonlyArray<ArmPair> =>
	arms.flatMap((a, i) => arms.slice(i + 1).map((b, j) => [i, i + 1 + j, a, b] as const))

/** The separation of two arms on `cs`: a column each fixes to one literal, the two different. */
const literalSeparation = (
	cs: ReadonlyArray<FieldName>,
	i: number,
	j: number,
	a: Props,
	b: Props
): LiteralSeparation | undefined => {
	for (const c of cs) {
		const x = literalAt(a, c)
		const y = literalAt(b, c)
		if (x !== undefined && y !== undefined && x.key !== y.key) {
			return { kind: "literal", arms: [i, j], column: c, fixed: [x.derivation, y.derivation] }
		}
	}
	return undefined
}

/** The separations of every two arms of `pairs` on `cs` by `separate`, undefined when some two are not told apart. */
const separationsBy = <S>(
	pairs: ReadonlyArray<ArmPair>,
	cs: ReadonlyArray<FieldName>,
	separate: (
		cs: ReadonlyArray<FieldName>,
		i: number,
		j: number,
		a: Props,
		b: Props
	) => S | undefined
): ReadonlyArray<S> | undefined => {
	const out: Array<S> = []
	for (const [i, j, a, b] of pairs) {
		const s = separate(cs, i, j, a, b)
		if (s === undefined) {
			return undefined
		}
		out.push(s)
	}
	return out
}

/** Columns that tell every two arms of `pairs` apart by literals, with the separations on them; undefined otherwise. */
const toldApartBy = (
	pairs: ReadonlyArray<ArmPair>,
	cs: ReadonlyArray<FieldName>
):
	| {
			readonly columns: ReadonlyArray<FieldName>
			readonly separations: ReadonlyArray<LiteralSeparation>
	  }
	| undefined => {
	const separations = separationsBy(pairs, cs, literalSeparation)
	return separations === undefined ? undefined : { columns: cs, separations }
}

/**
 * The columns a union's keys tell its arms apart by (ir/rel.ts Telling): those it holds where its analysis chose them;
 * else the fewest columns every arm fixes to one literal, the first in heading order, that tell every two arms apart,
 * those columns each dropped from the end while the rest still do, or none where they do not. Its first analysis
 * restates the union with them (logical/annotate.ts), so every later one reads that choice.
 */
export const chosenTelling = (node: ReadingOf<"Union">): ChosenTelling => {
	if (node.telling.kind === "chosen") {
		return node.telling
	}
	const arms = unionArms(node.groups)
	const pairs = armPairs(arms)
	const separators = node.heading
		.map((c) => c.name)
		.filter((c) => arms.every((a) => literalAt(a, c) !== undefined))
	const fewest = separators.reduceRight(
		(kept, c) =>
			kept === undefined
				? undefined
				: (toldApartBy(
						pairs,
						kept.columns.filter((k) => k !== c)
					) ?? kept),
		toldApartBy(pairs, separators)
	)
	return { kind: "chosen", columns: fewest?.columns ?? [] }
}

/**
 * How the arm `a` makes `c` and `o` equal in every row (ArmEquality): a chain of its equalities from `c` to `o`, or
 * both fixed to one literal its head delivers at both (headLiteralOf), each by a derivation from nothing naming it
 * (fixedNames), the fact a literal separation reads apart read alike (ir/keys.ts LiteralFixes).
 */
const armEquality = (a: Props, c: FieldName, o: FieldName): ArmEquality | undefined => {
	const path = equalPath(a, c, o)
	if (path !== undefined) {
		return { kind: "chain", derivation: path }
	}
	const literal = headLiteralOf(a, c)
	if (literal === undefined || literal !== headLiteralOf(a, o)) {
		return undefined
	}
	const named = (column: FieldName) =>
		fixedNames(a, column).find((v) => v.name.kind === "literal" && v.name.key === literal)
	const x = named(c)
	const y = named(o)
	return x === undefined || y === undefined
		? undefined
		: { kind: "fixedAlike", fixed: [x.derivation, y.derivation] }
}

/**
 * The equality key of the literal an arm's head delivers at `column`: its projection's output there a literal; none
 * where the arm is no projection or the output is no literal, whatever else fixes the column. The arm's head is what
 * a union's separators read (unionProps, types/evidence/evidence.ts SeparatorsOf), so the arm fixes two columns alike
 * exactly where its head delivers one literal at both.
 */
const headLiteralOf = (a: Props, column: FieldName): EqualityKey | undefined => {
	const reading = a.view.reading
	if (reading.kind !== "ProjectSet") {
		return undefined
	}
	const out = reading.out.find((x) => x.name === column)
	return out?.expr.kind === "literal" ? nativeEqualityKey(out.expr.value) : undefined
}

/**
 * A union's properties. Columns equal in every row of every arm are equal in every row of the union: its classes are the
 * meet of its arms' classes by equalities alone or by both fixing them to one literal (armEquality), each column of one with the class's first column in heading order, both
 * ways, by every arm's path between them.
 */
const unionProps = (subject: Subject, node: ReadingOf<"Union">): Props => {
	const all = node.heading.map((c) => c.name)
	const attributes = attributesOver(all, [])
	/** The columns of the heading among `cs`, each once, in heading order. */
	const inHeading = (cs: Iterable<FieldName>): KeySet =>
		attributeNames(attributes, bitsOf(attributes, cs))
	const arms = unionArms(node.groups)
	/** Rows of several heading groups: the union's own groups, or one group whose arms are of several themselves. */
	const discriminant =
		node.groups.length > 1 ? node.discriminant : [...new Set(arms.flatMap((a) => a.discriminant))]
	const single = node.groups.length === 1 && discriminant.length === 0
	/** Columns every arm fixes to one value, a name they share, and columns every arm makes equal. */
	const deps: Array<Dependency> = []
	const equal: Array<Equality> = []
	for (const c of all) {
		const [shared] = commonNames(arms, c)
		if (shared !== undefined) {
			deps.push(armsAgree(c, shared.arms))
		}
	}
	for (const c of all) {
		const [first, ...others] = all.flatMap((o) => {
			const there = everyArm(arms, (a) => armEquality(a, c, o))
			const back = everyArm(arms, (a) => armEquality(a, o, c))
			return there === undefined || back === undefined ? [] : [{ o, there, back }]
		})
		if (first?.o !== c) {
			continue
		}
		for (const { o, there, back } of others) {
			const e: Equality = {
				a: c,
				b: o,
				by: "equalities",
				statedAt: "node",
				there: equalColumns(c, o, { kind: "arms", arms: there }),
				back: equalColumns(o, c, { kind: "arms", arms: back })
			}
			equal.push(e)
		}
	}
	const pairs = armPairs(arms)
	/**
	 * The separation of two arms on `cs` by an absence (ir/keys.ts AbsentSeparation): one arm's rows hold an Absence of a
	 * source at columns among `cs` (logical/absence.ts absencesOf), and the other reads each of those columns, at each
	 * of its fields, from one row of the source (its provenance, Props `provenance`, `readsRow`), so every row of the one
	 * agrees there with a row of the source and every row of the other with none. The first arm drawing, then the
	 * second; each absence in its node's order.
	 */
	const absentSeparation = (
		cs: ReadonlyArray<FieldName>,
		i: number,
		j: number,
		a: Props,
		b: Props
	): AbsentSeparation | undefined => {
		const draws = (p: Props, absence: Absence): boolean => {
			const [first, ...rest] = absence.at.flatMap((e) =>
				mapNonEmpty(
					e.fields,
					(field) =>
						new Set(
							provenanceOf(p, e.column).flatMap((v) =>
								v.field === field && readsRow(v.source, absence.source) ? [v.scan] : []
							)
						)
				)
			)
			return (
				first !== undefined && [...first].some((scan) => rest.every((scans) => scans.has(scan)))
			)
		}
		for (const [drawing, drawer, excluder] of [
			[0, a, b],
			[1, b, a]
		] as const) {
			for (const absence of absencesOf(excluder.node)) {
				if (absence.at.every((e) => cs.includes(e.column)) && draws(drawer, absence)) {
					return {
						kind: "absent",
						arms: [i, j],
						drawing,
						source: absence.source,
						at: absence.at
					}
				}
			}
		}
		return undefined
	}
	/**
	 * The separation of two arms on `cs` by a key (ir/keys.ts KeyedSeparation): each arm reads columns among `cs` from
	 * one scan of an ordinary relation, at fields holding a declared key of it, the same column at the same field in
	 * both, and the two scans fix one field to different literals, so it rests on the key's constraint. A column an arm
	 * fixes per evaluation is read from its scan still, its value the scan's field, which a projection of that value
	 * carries (projectProps namedProvenance) where a rewrite reads the value in place of the column
	 * (lower/optimize/propagate). Each scan of the first arm in its columns' order, each key in its declared order.
	 */
	const keyedSeparation = (
		cs: ReadonlyArray<FieldName>,
		i: number,
		j: number,
		a: Props,
		b: Props
	): KeyedSeparation | undefined => {
		for (const [scan, read] of scansOf(a, cs)) {
			if (read.source.kind !== "stored") {
				continue
			}
			const relation = read.source.relation
			for (const key of read.keys) {
				const at = key.map((field) => read.columns.find((e) => e.field === field))
				if (!at.every((e) => e !== undefined)) {
					continue
				}
				const drawn = mapNonEmpty(key, (field, k) =>
					defined(at[k], `the key field ${field}'s column`)
				)
				for (const [other, theirs] of scansOf(b, cs)) {
					if (
						other === scan ||
						theirs.source.kind !== "stored" ||
						theirs.source.relation !== relation ||
						!drawn.every((e) =>
							theirs.columns.some((x) => x.column === e.column && x.field === e.field)
						)
					) {
						continue
					}
					const ours = read.source.fixed
					const field = theirs.source.fixed.find((t) =>
						ours.some(
							(o) =>
								o.field === t.field && nativeEqualityKey(o.literal) !== nativeEqualityKey(t.literal)
						)
					)?.field
					if (field !== undefined) {
						return {
							kind: "keyed",
							arms: [i, j],
							relation,
							key,
							at: drawn,
							field,
							premise: storedKeyPremise(relation, key, read.keys[0] === key)
						}
					}
				}
			}
		}
		return undefined
	}
	/** The union's telling columns within its heading, with the separations on them, where they tell its arms apart. */
	const telling = toldApartBy(pairs, inHeading(chosenTelling(node).columns))
	/**
	 * What every arm derives from each determinant of an arm within the heading, with the telling columns: two rows of
	 * one arm agree on it as the arm's rows do, and rows of two arms never agree on it. So the union keeps its arms'
	 * factors, each telling column a factor of its own before them.
	 */
	const everyArmDerives: ReadonlyArray<Dependency> =
		telling === undefined
			? []
			: distinctSets(
					arms
						.flatMap(determinantsOf)
						.filter((d) => d.columns.every((c) => all.includes(c)))
						.map((d) => inHeading([...d.columns, ...telling.columns]))
				).flatMap((from) => {
					const reached = mapNonEmpty(arms, (a) => coverOf(a, bitsOf(attributesOf(a), from)))
					const to = all.filter((c) => !from.includes(c) && reached.every((r) => reaches(r, c)))
					return to.length === 0
						? []
						: [
								separated(
									from,
									to,
									mapNonEmpty(reached, (r) => derivation(r, positionsOf(r.rows.attributes, to))),
									telling.separations
								)
							]
				})
	/**
	 * The least unions of one key each arm lists (listedKeys) within the heading, each key by any columns of its classes,
	 * with the telling columns: a union key holds a key of every arm, and the least sets holding one listed key of each
	 * are where the minimization starts, keeping the columns of its classes every arm proves; the dependencies every arm
	 * derives (above) give the rest of the keys their factors choose among. Arms keyed alike give each listed key once.
	 * Then the columns each arm reads a declared key of one stored relation's row at, where a keyed separation tells arms
	 * apart however few rows each arm holds (keyedSeparation), and the whole heading: minimizing it from the end finds a
	 * key holding a key of each arm beside other separations.
	 */
	const candidates: ReadonlyArray<ReadonlyArray<FieldName>> = [
		...arms
			.map((a) =>
				a.keys.flatMap((k) =>
					listedKeys(k).flatMap((classes) =>
						classes.every((members) => members.some((c) => all.includes(c)))
							? [inHeading(classes.flat())]
							: []
					)
				)
			)
			.reduce<ReadonlyArray<ReadonlyArray<FieldName>>>(
				(sofar, listed) =>
					leastSets(sofar.flatMap((s) => listed.map((l) => inHeading([...s, ...l])))),
				[[]]
			)
			.map((cs) => [...cs, ...(telling?.columns ?? [])]),
		...arms.flatMap((a) =>
			[...scansOf(a, all).values()].flatMap((read) =>
				read.source.kind === "stored"
					? read.keys.flatMap((key) => {
							const at = key.map((field) => read.columns.find((e) => e.field === field)?.column)
							return at.every((c) => c !== undefined) ? [inHeading(at)] : []
						})
					: []
			)
		),
		all
	]
	/** The union proof of `cs`: every arm proves it, and every two arms are told apart on it. */
	const unionProof = (given: ReadonlyArray<FieldName>): KeyProof | undefined => {
		const cs = inHeading(given)
		const proofs = everyArm(arms, (a) => a.prove(cs))
		const separations = separationsBy(
			pairs,
			cs,
			(at, i, j, a, b): Separation | undefined =>
				literalSeparation(at, i, j, a, b) ??
				absentSeparation(at, i, j, a, b) ??
				keyedSeparation(at, i, j, a, b)
		)
		return proofs === undefined || separations === undefined
			? undefined
			: unionKey(cs, proofs, separations)
	}
	/** A union's keys rest on its arms' keys and its telling columns. */
	const unionKeys = minimalKeys(
		attributes.heading,
		candidates.map((cs) => bitsOf(attributes, cs)),
		(key) => unionProof(attributeNames(attributes, key)),
		[]
	).map((k) => k.witness)
	const [firstArm, ...laterArms] = arms
	const onlyArm = laterArms.length === 0 ? firstArm : undefined
	const rest: Rest = {
		exactlyOne: onlyArm?.card === "one",
		provenance: (c) => (onlyArm !== undefined ? provenanceOf(onlyArm, c) : []),
		context: strongest(arms.map((a) => a.context)),
		discriminant,
		inner: single ? [] : unionKeys,
		groups:
			node.groups.length === 1
				? []
				: node.groups.map((group) => groupView(groupProps(subject, node, group))),
		equal,
		attributes
	}
	return finish(
		subject,
		[
			...deps,
			...everyArmDerives,
			...(single ? unionKeys.map((k) => unionKeyDetermines(k, all)) : [])
		],
		rest
	)
}

/**
 * An attachment's child relative to its parent: the child's dependencies with each correlated child column fixed per
 * parent row, so its keys are reduced by them.
 */
export const relativeProps = (
	child: Props,
	attach: NodeOf<"Attach">,
	scratch: PropsScratch
): Props =>
	finish(
		{
			node: child.node,
			reading: child.view.reading,
			views: child.view.reading,
			relative: { kind: "attachment", attach },
			outer: child.outer,
			distinct: child.distinct,
			factFields: child.factFields,
			scratch
		},
		[
			...child.stated.rows.map((row) => row.dependency),
			...attach.correlation.map((pair, index) =>
				fixedColumn(pair.child, { kind: "attachCorrelation", attach: attach.id, index })
			)
		],
		{
			exactlyOne: child.card === "one",
			provenance: (c) => provenanceOf(child, c),
			context: child.context,
			discriminant: child.discriminant,
			inner: innerOf(child),
			groups: child.groups,
			equal: [...child.forest].map(([column, edge]): Equality => ({
				a: edge.parent,
				b: column,
				by: edge.by,
				statedAt: "input",
				there: edge.down,
				back: edge.up
			})),
			attributes: attributesOf(child)
		}
	)
