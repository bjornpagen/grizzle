import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { BorrowLock, LockFact } from "#compiler/core/certificate.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { DagTemplates } from "#compiler/ir/dag-digest.ts"
import { type Narrowing, unnarrowed } from "#compiler/ir/narrowing.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { FilledRows, LogicalQuery, PageFill, ParamDecl } from "#compiler/ir/products.ts"
import type {
	DeltaSide,
	GroupOrders,
	Heading,
	RelNode,
	TakeBound,
	ValidDag
} from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import type {
	DeliveredOrder,
	StatementRole,
	StatementRoots,
	StatementTree
} from "#compiler/runtime/lower/tree.ts"
import type {
	ArrayCheck,
	ColumnDefinition,
	Cte,
	EmittedSql,
	StatementText,
	Expr,
	FromItem,
	FromSource,
	ObjectName,
	Select,
	ValuePlaceholder
} from "#compiler/sql/ast.ts"
import type { CarrierName, NameSupplyStart } from "#compiler/sql/naming.ts"

/** One field of a delta's heading and the column of its relation (DeltaRelation) that holds it. */
export interface DeltaColumn {
	readonly field: string
	readonly column: string
}

/**
 * The relation a Delta node reads, each field of its relation's delta heading with the column that holds it, so a Delta
 * node reads the fields it delivers, whichever of them pruning leaves it (lower/optimize/prune). In a read-back: a CTE
 * of the statement the read-back rides, over the rows that statement's RETURNING returns (write/readback/deltas.ts
 * deltaCte); a carrier, read as every carrier is (sql/carriers.ts carrierReading): the one the
 * statement making the side whole fills from its RETURNING for a read-back after the last stratum
 * (write/readback/deltas.ts carriedStash), or the write oracle's conservative realization's, filled by comparing the
 * states before and after the change (test/support/oracle/write/realize.ts); or the empty relation, a side of a delta no
 * statement makes. In a rule
 * probe over its region: a CTE named by the session's delta of the relation's side, a table of pg_temp that the
 * relation's rule captures fill, which the judge reads each read of through the reader of the selection the statement
 * reads it under (physical/ddl/deltas.ts headed); or, in a rule's check over every row,
 * the relation's own table, every row of which the transaction that writes every row adds (physical/ddl/rules.ts
 * everyRow), beside the empty relation it removes.
 */
export type DeltaRelation =
	| { readonly kind: "cte"; readonly cte: string; readonly columns: ReadonlyArray<DeltaColumn> }
	| {
			readonly kind: "carrier"
			readonly carrier: CarrierName
			/** The carrier's columns, each typed as it travels (sql/carriers.ts carrierReading). */
			readonly table: ReadonlyArray<ColumnDefinition>
			readonly columns: ReadonlyArray<DeltaColumn>
	  }
	| {
			readonly kind: "table"
			readonly table: ObjectName
			readonly columns: ReadonlyArray<DeltaColumn>
	  }
	| { readonly kind: "empty" }

/**
 * One breach of an attachment's delivered type a statement detects: each row of `from` that `when` holds of is a parent
 * key, `key`, at which the attachment delivering its bare child has more than one.
 */
export interface DeliveredBreach {
	readonly from: FromItem
	readonly when: Expr
	readonly key: ReadonlyArray<{
		readonly field: string
		readonly expr: Expr
		readonly type: ScalarType
	}>
}

/**
 * A refusal CTE and the guard that raises its first row (write/refusal.ts refusalGuard), false exactly when one
 * raises: the guard built anew for each place it stands, since one subquery read in two places is two reads, each
 * place's own (sql/scope.ts, the scope walk).
 */
export interface Guarded {
	readonly cte: Cte
	readonly guard: () => Expr
}

/**
 * The CTE and the guard through which a statement raises the first of its breaches inside itself (Guarded,
 * write/refusal.ts breachGuard).
 */
export type BreachGuard = (
	cx: LowerContext,
	breaches: readonly [DeliveredBreach, ...ReadonlyArray<DeliveredBreach>]
) => Guarded

/**
 * What lowering a read-back adds to lowering a query: the relations its Delta nodes read, the guard each statement
 * delivering an attachment's bare child checks that type through, inside the statement, and how its
 * statements are named. A read-back runs in its write's one flight, whose COMMIT goes before the host decodes a row, so
 * a breach the host found would surface only after the write committed; raised by the statement, it aborts the write
 * instead.
 */
export interface ReadBackLowering {
	readonly kind: "readBack"
	readonly deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined
	/** Where its InputSets of the relation parameters its ChangeSet binds to queries read their rows (BoundCarrier). */
	readonly bound: BoundCarrierOf
	readonly breach: BreachGuard
	/**
	 * Where its first statement's names start: r1 and c1 for a statement of its own (sql/naming.ts freshNames), and past
	 * every name a write statement defines for a read-back riding it as a part, so no name is defined twice in that
	 * statement. Each later statement names past the one before (context.ts beginStatement).
	 */
	readonly start: NameSupplyStart
	/** The templates of its write's compile, which its keys and digests read (WriteLowering `templates`). */
	readonly templates: DagTemplates
	readonly admission: ReadBackAdmission
}

/**
 * Which statement admits the caller parameters of a read-back's write (lower/conservative/admission.ts): one before it
 * in its write's flight, a statement of the write's own its call may send first (write/program/admission.ts
 * admittedFlight) or the read-back that leads a ChangeSet of reads alone, so the read-back admits none (`write`); or the
 * read-back itself, the first statement of the flight of a ChangeSet of reads alone, which holds no statement of its own,
 * so it admits each checked parameter it holds no placeholder of, as a query's statement does (`own`), and its Bind,
 * the call's first, refuses a value outside its type before any statement runs.
 */
export type ReadBackAdmission = "write" | "own"

/**
 * What lowering a write program's members adds to lowering a query: the store of the templates every key and digest of
 * its compile reads (ir/dag-digest.ts DagTemplates), its share planning's, its own and its read-backs' (ReadBackLowering
 * `templates`), each node's written once for all of them (write/program/compile.ts compileAt).
 */
interface WriteLowering {
	readonly kind: "write"
	readonly templates: DagTemplates
	/** Where its InputSets of the relation parameters its ChangeSet binds to queries read their rows (BoundCarrier). */
	readonly bound: BoundCarrierOf
}

/**
 * Where an InputSet of a relation parameter its ChangeSet binds to a query (ir/rel.ts InputSetInput `bound`) reads its
 * rows: the write program's carrier its call fills once before the first stratum of the part that bound it, read under
 * an alias by the carrier's own reading (write/carriers carrierRead), and the carrier's column of each field of the
 * parameter's heading.
 */
export interface BoundCarrier {
	/** The carrier's name, which a read-back's kept lowering keys its surroundings by. */
	readonly carrier: CarrierName
	readonly scan: (alias: string) => FromSource
	readonly column: (field: string) => string
}

/** The carrier of each relation parameter a write's ChangeSet binds to a query, by the parameter, none for another. */
export type BoundCarrierOf = (param: ParamId) => BoundCarrier | undefined

/**
 * What lowering a rule probe over its region adds to lowering a query (analysis/theory/query.ts regionProbe): the
 * relation each of its Delta nodes reads, a CTE named by the session's delta of that relation's side, each read of which
 * the judge reads through a reader of the delta (physical/ddl/deltas.ts headed), where the rows the transaction wrote
 * of it stand as their images after each
 * statement (`added`) and before it (`removed`).
 */
export interface RegionLowering {
	readonly kind: "ruleRegion"
	readonly deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined
}

/**
 * What lowering a write filter's membership adds to lowering a query: the value of each field of the row it is asked
 * at, by the field's name, as the membership's caller names it (write/entry/render.ts): a stored row's column, a filter
 * function's argument, or a precheck's submitted value. The row's InputSet lowers to the one-row VALUES of them.
 */
export interface MembershipLowering {
	readonly kind: "membership"
	readonly row: (field: string) => Expr
	/**
	 * Where its statement's names start: r1 and c1 for a membership whose row reads no alias a lowering mints, a policy's
	 * columns, a function's arguments or a probe's r0 (write/entry/render.ts probeRow); past every name the statement
	 * that composes it has defined where its row reads that statement's aliases, so no FROM item inside the membership
	 * takes an alias its row reads (sql/naming.ts: a name is defined once and never shadowed).
	 */
	readonly start: NameSupplyStart
}

/**
 * What a conservative lowering lowers: a query, which reads no delta (a Delta node in one is UnsupportedOperation), as a
 * derived relation's definition does; a write program's members (`write`), queries whose roots' rows are the facts
 * the write states (check/checker.ts RowsOf), so a union on a member's fact spine is a set of facts by their identity
 * (context.ts factSpine, LowerContext.unionOf), as every set boundary is (LowerContext.setOf); a rule's probe over its region (physical/ddl/rules.ts), which
 * reads the session's delta of its relation (RegionLowering) and no parameter; a write program's read-back; a
 * write filter's membership, which reads its row; or a law's full violation query, the migration's probe
 * (deploy/diff) of a law over closed relations alone, a query over declared values only, which types a text refinement
 * no `__text_` domain names (a domain's base pattern no stored column carries) as text, where any other query refuses
 * it.
 */
type ConservativeSubject =
	| { readonly kind: "query" }
	| WriteLowering
	| RegionLowering
	| { readonly kind: "violationProbe" }
	| ReadBackLowering
	| MembershipLowering

/**
 * Whether a lowering judges a law: a law's full violation probe or a rule's probe over its region, whose rows the
 * database reads to judge the law and whose values its relations already hold. Its outputs are no claim to a reader
 * that trusts their refinements, as a query's, a read-back's and a membership's are, which the host decodes, so a
 * judgement casts no delivered value to its domain, and types a text refinement no `__text_` domain names by its base.
 */
export const judgesLaw = (subject: ConservativeSubject): boolean => {
	switch (subject.kind) {
		case "violationProbe":
		case "ruleRegion":
			return true
		case "query":
		case "write":
		case "readBack":
		case "membership":
			return false
	}
}

export interface ConservativeOptions {
	readonly names: PhysicalNames
	/** The declared parameters: a take or page bound parameter has the type its declaration gives. */
	readonly params: ReadonlyArray<ParamDecl>
	readonly subject: ConservativeSubject
}

/**
 * The DAG the conservative lowering reads, the headings it reads of its sources and the root whose result it delivers:
 * a query's root, or one read-back of a write's DAG, which roots every read-back beside its sources.
 */
export interface ConservativeInput {
	/** Valid by construction, so every column reference it holds names a node in scope. */
	readonly dag: ValidDag
	/** The headings its statements read of the sources a prune narrowed beside the DAG (ir/narrowing.ts Narrowing). */
	readonly narrowing: Narrowing
	readonly root: RelNode
}

/** The conservative input of a query: its DAG, each source read whole (ir/narrowing.ts unnarrowed), and its root. */
export const conservativeInput = (query: Pick<LogicalQuery, "dag">): ConservativeInput => ({
	dag: query.dag,
	narrowing: unnarrowed,
	root: query.dag.root
})

/**
 * One column of a relation input: the heading column, the column of the input's arrays it travels as, given at
 * allocation, whose name is the column the input's rows deliver it under and whose type is its base type, the
 * element type of its array, and what checks its array as it is bound (sql/ast.ts ArrayCheck).
 */
export interface RelationColumn extends SlotColumn {
	readonly name: FieldName
	readonly definition: ColumnDefinition
	readonly check: ArrayCheck
}

/** A relation input's column as its placeholder's encoder reads it: the column its arrays travel as, and its type. */
export interface SlotColumn {
	readonly name: string
	readonly type: ScalarType
}

/**
 * A placeholder as a served file holds it: each column of a relation input a SlotColumn, all its encoder reads
 * (runtime/lower/slots.ts), its definition left to the compile that allocated it; an admission's as the placeholder it
 * admits.
 */
export type ServedSlot<S> = S extends { readonly columns: ReadonlyArray<RelationColumn> }
	? Omit<S, "columns"> & { readonly columns: ReadonlyArray<SlotColumn> }
	: S extends { readonly admits: infer A }
		? Omit<S, "admits"> & { readonly admits: ServedSlot<A> }
		: S

/** A declared scalar parameter's placeholder, cast to `sqlType`: the base type for a comparison, the domain for a write or an emitted refined value. */
export interface ScalarParamSlot extends ValuePlaceholder {
	readonly kind: "scalar"
	readonly param: ParamId
	readonly type: ScalarType
	readonly sqlType: TypeRef
}

/**
 * Which array of a relation input one of its placeholders carries: the values of the input's column at `index`, one
 * per fact in the input's fact order; or, for an input of no column, its count of facts.
 */
export type ArrayPart =
	| { readonly kind: "column"; readonly index: number }
	| { readonly kind: "count" }

/**
 * One placeholder of a declared relation-valued parameter: one array of the input over `columns`, the columns every
 * placeholder of the parameter in its statement reads, in their order (sql/ast.ts ArraysSource). The placeholders of
 * one input in one statement are allocated together, one per column or one count, and share `columns`.
 */
export interface RelationParamSlot extends ValuePlaceholder {
	readonly kind: "relation"
	readonly param: ParamId
	readonly columns: ReadonlyArray<RelationColumn>
	readonly part: ArrayPart
}

/**
 * One placeholder of a write's enumerated member slot, one array of its facts over `columns`, as a relation
 * parameter's is; `relation` names the written relation an encoding refusal names.
 */
export interface MemberParamSlot extends ValuePlaceholder {
	readonly kind: "member"
	readonly slot: ParamId
	readonly relation: string
	readonly columns: ReadonlyArray<RelationColumn>
	readonly part: ArrayPart
}

/**
 * One placeholder of a stratum's host-filled rows of `relation` (ir/products.ts FilledRows), one array of the rows over
 * `columns`, their layout's columns, key first: the walk's nested rows' sent layout (nesting.ts sentLayout), or a fresh
 * fill's members' fresh layout (write/program/decide.ts freshLayoutOf). Its rows are an input of the call's
 * (core/certificate.ts InputKey `filled`), whose every column binds a read one value per row.
 */
export interface NestedRowsParamSlot extends ValuePlaceholder {
	readonly kind: "nestedRows"
	readonly stratum: StratumAt
	readonly relation: StoredRelationName
	readonly rows: FilledRows
	readonly columns: ReadonlyArray<RelationColumn>
	readonly part: ArrayPart
}

/**
 * A placeholder the page request fills with one of `F`, cast where the page compiler places it
 * (lower/shapes/page/seek.ts CountSlot, BoundarySlots): a size or an offset to bigint, a boundary to its comparator's
 * base type. A plain request's statement holds size fills alone, so no binding of it reads a boundary or an offset.
 */
export interface PageParamSlot<F extends PageFill = PageFill> extends ValuePlaceholder {
	readonly kind: "page"
	readonly fill: F
}

/**
 * A declared pattern parameter's placeholder (ir/products.ts ParamDecl `pattern`), text: the ARE of the source the call
 * states, admitted where the call's parameters are read (scalar/regex/admit.ts admitCallPattern), whose encoder takes
 * only that admission's value, so no source reaches PostgreSQL unadmitted.
 */
export interface PatternParamSlot extends ValuePlaceholder {
	readonly kind: "pattern"
	readonly param: ParamId
}

/**
 * A declared pattern parameter's seek placeholder (sql/bind.ts SeekMint), bool, which a statement's binding allocates
 * beside the pattern's placeholder where it splits a read of the pattern's matches by its seek: true where the call's
 * pattern is Seekable (scalar/regex/admit.ts AdmittedCallPattern `seek`), so the arm that reads the matches through
 * their trigram indexes runs, false where it is Unseekable, so the arm that reads them as filters runs. Its encoder
 * reads the admission's variant, never the caller's value, so no call chooses its arm.
 */
export interface SeekParamSlot extends ValuePlaceholder {
	readonly kind: "seek"
	readonly param: ParamId
}

/** A declared parameter's placeholder, which every lowering allocates: every placeholder of a query's statement. */
export type DeclaredParamSlot =
	| ScalarParamSlot
	| PatternParamSlot
	| SeekParamSlot
	| RelationParamSlot

/** What a declared parameter's placeholder carries, its number aside: a scalar's value, or one array of a relation
 * parameter's. A pattern parameter's is admitted by its read alone, never by a write's admission, so none is here. */
export type DeclaredValue =
	| Omit<ScalarParamSlot, keyof ValuePlaceholder>
	| Omit<RelationParamSlot, keyof ValuePlaceholder>

/**
 * A placeholder of a write statement's admission (write/program/admission.ts): `admits`, what the declared parameter's
 * placeholder there carries, a checked scalar's value or one array of a relation parameter's refined columns, which the
 * unreferenced entry leading the statement binds through its type. Nothing reads it, so it reads no fact of the call and
 * makes no row: the statement's one execution binds it whole, and its Bind admits the whole parameter.
 */
export interface AdmissionParamSlot extends ValuePlaceholder {
	readonly kind: "admission"
	readonly admits: DeclaredValue
}

/**
 * The placeholder of a lock kind's fact `fact` (LockFact) in a write's borrow statement or guard, cast to bigint, which
 * certification writes into the served write (LockRank) and the binding fills, so no text holds a class or a rank and
 * an installation that numbers or orders a kind otherwise changes no write's text. A statement holds one per kind and
 * fact it reads.
 */
export interface LockParamSlot extends ValuePlaceholder {
	readonly kind: "lock"
	readonly lock: BorrowLock
	readonly fact: LockFact
}

/**
 * The placeholder of a write's reserve in its borrow statement, cast to bigint: the entries of the server's lock table
 * one call of it holds beside its borrows (runtime/write/flight.ts ServedWrite `reserve`), which the served compile
 * counts from what the call's transaction reaches and the binding fills, so the escalating borrow function sizes the
 * call's budget by its own transaction (write/borrow/function.ts). A statement holds at most one.
 */
export interface ReserveParamSlot extends ValuePlaceholder {
	readonly kind: "reserve"
}

/**
 * The facts of a lock kind a write borrows, as its served write holds them (runtime/write/flight.ts ServedWrite), each
 * as the int8 its placeholders bind (LockFact): its class field (core/certificate.ts classPrefix) of its class among
 * the installation's lock classes (core/certificate.ts LockClasses) and its rank, its place in the installation's lock
 * order (LockOrder `ranked`), which certification writes (program/isolation/certification.ts) and each of the write's
 * lock placeholders reads.
 */
export type LockRank = { readonly lock: BorrowLock } & { readonly [F in LockFact]: bigint }

/** A placeholder only its own lowering allocates: a write statement's member slot, nested rows, admission or lock fact,
 * a page statement's fill. */
export type OwnParamSlot =
	| MemberParamSlot
	| NestedRowsParamSlot
	| AdmissionParamSlot
	| LockParamSlot
	| ReserveParamSlot
	| PageParamSlot

/** A placeholder of a relation input's arrays: a relation parameter's, a write's member slot's or its nested rows'. */
export type ArraySlot = RelationParamSlot | MemberParamSlot | NestedRowsParamSlot

/**
 * What fills one column of a write's relation input's stage (write/program/stages.ts): one array of a relation
 * parameter's, a member slot's or a stratum's host-filled rows' (ArraySlot), as its placeholder carried it before the
 * write was staged, the placeholder itself gone. A call encodes it into the stage's COPY; no statement binds it.
 */
export type StageFill =
	| Omit<RelationParamSlot, keyof ValuePlaceholder>
	| Omit<MemberParamSlot, keyof ValuePlaceholder>
	| Omit<NestedRowsParamSlot, keyof ValuePlaceholder>

/** The placeholders of a write statement: its declared parameters', its member slots', its nested rows', its
 * admission's and its lock facts'. */
export type WriteParamSlot =
	| DeclaredParamSlot
	| MemberParamSlot
	| NestedRowsParamSlot
	| AdmissionParamSlot
	| LockParamSlot
	| ReserveParamSlot

/** The placeholders of a page statement: its declared parameters' and the page request's fills, each one of `F`. */
export type PageStatementSlot<F extends PageFill = PageFill> = DeclaredParamSlot | PageParamSlot<F>

/** What fills one placeholder $n of a statement of any lowering. */
export type ConservativeParamSlot = DeclaredParamSlot | OwnParamSlot

/**
 * A lowered statement whose placeholders are of `Slot`: a query's declared parameters', a write's or a page's own
 * besides; its text `T`, its print, or none where another statement composes it.
 */
export interface ConservativeStatement<
	Slot extends ConservativeParamSlot = DeclaredParamSlot,
	T extends StatementText = EmittedSql
> {
	readonly role: StatementRole
	/** The AST, for post-processing; `sql` is its emission, where it is printed. */
	readonly ast: Select
	readonly sql: T
	/** Its slots in number order: params[n - 1] is the slot of number n, which each placeholder $n of `ast` holds. */
	readonly params: ReadonlyArray<Slot>
	/**
	 * The heading of the relation the statement delivers, the rows or an attachment's child, whose columns are its
	 * output columns after the ones its role puts first (statementOutput). A zero-column relation, of no columns here,
	 * delivers one private boolean column `true` named __unit, one row for the unit tuple.
	 */
	readonly heading: Heading
	/** The output columns its ORDER BY orders by (DeliveredOrder), which its executable form orders by (lower/template.ts). */
	readonly order: DeliveredOrder
}

/**
 * A program's statements in part order, the order its one statement holds them as parts (shapes/index.ts
 * partedConservative) and every part's position names: each delivered statement, then the attachment statements under
 * it, depth first in emission order.
 */
export const flight = <S>(roots: StatementRoots<S>): NonEmptyReadonlyArray<S> => {
	const [first, ...rest] = roots
	const out: [S, ...Array<S>] = [first.statement]
	const under = (tree: StatementTree<S>): void => {
		for (const attached of tree.attachments) {
			out.push(attached.statement)
			under(attached)
		}
	}
	under(first)
	for (const tree of rest) {
		out.push(tree.statement)
		under(tree)
	}
	return out
}

/**
 * A program's statements, its delivered ones each with the attachment statements under it.
 *
 * The conservative lowering's inputs and products.
 *
 * The conservative lowering is the oracle baseline: it deduplicates at every set boundary and uses no rewrite
 * certificate. Its product is a program of SQL statements, each kept as its AST beside the emitted text,
 * so the mutant suite can post-process the AST and reprint it, and the runner can execute the text and compare
 * raw text multisets. Codecs are not part of it: a statement says which parameter fills each placeholder and what its
 * output columns are, and the caller encodes and decodes.
 *
 * The physical names of relations, columns, domains and closed constants, and the installation's codes, come from the
 * caller through PhysicalNames, because the naming door (core/identity.ts) mints them and the snapshot records them.
 */
export interface ConservativeProgram<Slot extends ConservativeParamSlot = DeclaredParamSlot> {
	readonly roots: StatementRoots<ConservativeStatement<Slot>>
	readonly delivery: ProgramDelivery
}

/**
 * How the runtime combines the heading-group statements of a heterogeneous union: every group's facts, unordered; or
 * in `orders`, one per group (ir/rel.ts GroupOrders), each group statement delivering its rows in its group's, and rows
 * of two groups compared by the run every group's order begins with (mergeOrder). With a take, each group statement
 * holds its first k under its group's of `take`, the runtime merges the groups on `take` and keeps the first k overall,
 * delivered in that order, or in `orders` where the query's orders differ from the take's.
 */
export type GroupMerge =
	| { readonly kind: "concat" }
	| { readonly kind: "order"; readonly orders: GroupOrders }
	| { readonly kind: "take"; readonly bound: TakeBound; readonly take: GroupOrders }
	| {
			readonly kind: "takeThenOrder"
			readonly bound: TakeBound
			readonly take: GroupOrders
			readonly orders: GroupOrders
	  }

/**
 * How the runtime delivers a program's result: the rows of its one delivering statement, or the heading-group
 * statements of a heterogeneous union, which it merges; `heading` is the union's, the columns common to every group,
 * each of the one type every group delivers it as.
 */
export type ProgramDelivery =
	| { readonly kind: "rows" }
	| {
			readonly kind: "headingGroups"
			readonly discriminant: ReadonlyArray<string>
			readonly heading: Heading
			readonly merge: GroupMerge
	  }
