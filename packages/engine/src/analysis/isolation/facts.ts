/**
 * What the borrow rules read of an installation (borrows.ts): plain facts, drawn from the representation by those who
 * own it (each role's grant plan, the law model's discharge of each relation's laws, each compiled change member's
 * statements), so the rules read no compiled artifact and a search can draw the facts themselves.
 */
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { Witness } from "#compiler/analysis/theory/query.ts"
import type { FieldContainment } from "#compiler/analysis/theory/unit.ts"
import type { KeySource, ReadMode } from "#compiler/core/certificate.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { inputId } from "#compiler/ir/products.ts"

/**
 * One relation of the installation: the laws the installation's law model still discharges by deferred constraint
 * triggers that read it (laws/model/model.ts triggerLawsOver), each with its witnesses (TriggerLaw), none where every
 * law over it is native (a key, a CHECK, a domain or a foreign key); its declared keys, its primary key and each UNIQUE
 * PostgreSQL enforces, by their columns' texts (ir/law.ts columnKey): a field by its name, and a column a law
 * adds (a selected side's term, a family's drawn index) by its identifier, which starts with
 * `__` as no declared name does, so a key over law columns is a key like any other, which no read of fields alone
 * binds whole; its counted groups, each by its key's fields: the members, under one value of the key, of a family whose
 * immutable owner holds their count (a counted, ordered or fin family), a set the count law fixes once the owner is
 * written; every foreign key it holds, native or a rule lowered to one, immediate or deferred, by the columns it
 * references, by the same texts; what an insertion into it meets at its primary key (InsertsFact); and the stored
 * relations a write of it keeps (`upkept`), each the judge's upkeep re-derives at the units the write names: each
 * stored relation whose definition reads it as a holder, and each stored relation over one of those in turn, by name.
 */
export interface RelationFacts {
	readonly triggerLaws: ReadonlyArray<TriggerLaw>
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
	/**
	 * Its primary key's fields, by name, none for a relation with no primary key: what no served update changes, a put
	 * finding its row there and setting only the fields outside it, and grizzle's own upkeep of a row (a family's count,
	 * ends, successors and copies) setting only fields outside it too, so an update makes a row neither present nor absent
	 * at a value of these fields alone (borrows.ts exposed). The fields of its derived unit too (core/certificate.ts
	 * BorrowLock `rows`, borrows.ts rowsPlace) where no declared unit holds it.
	 */
	readonly primary: ReadonlyArray<string>
	/**
	 * Each range key's scalar columns (a WITHOUT OVERLAPS key's, primary or candidate), by their texts as `keys` names
	 * them: the exclusion constraint compares them by equality and its range by overlap, so an arbitration binding them
	 * whole is decided by that constraint (23P01), though no read by them is a point read.
	 */
	readonly exclusions: ReadonlyArray<ReadonlyArray<string>>
	/**
	 * Each law column PostgreSQL generates from one field of the row (GeneratedLawColumn): a selected side's guarded
	 * term, `CASE WHEN φ THEN f END`, or the field itself.
	 */
	readonly generated: ReadonlyArray<GeneratedLawColumn>
	readonly countedGroups: ReadonlyArray<ReadonlyArray<string>>
	/** Each family the relation is the member of, by its owner and group (FamilyGroup). */
	readonly families: ReadonlyArray<FamilyGroup>
	readonly references: ReadonlyArray<Reference>
	/**
	 * Each declared containment that reads every fact of the relation (analysis/theory/unit.ts FieldContainment, of no
	 * `selection`; analysis/derived/drawn.ts SchemaContainments `whole`), onto any relation: every committed row's
	 * fields at its pairs' `from` are one of the target's rows' at their `to`, as the law holds.
	 */
	readonly containments: ReadonlyArray<WholeContainment>
	readonly inserts: InsertsFact
	readonly upkept: ReadonlyArray<string>
}

/**
 * A declared containment that reads every fact of its relation (analysis/theory/unit.ts FieldContainment, of no
 * `selection`; RelationFacts `containments`): every committed row of `from` holds at each pair's `from` the value some
 * row of `to` holds at its `to`.
 */
export type WholeContainment = Pick<FieldContainment, "from" | "to" | "pairs">

/**
 * A family a relation is the member of: its owner relation, and its group, each member field with the owner field it
 * holds, in the group's order. Every write of a member, an append, a removal or a move, writes its owner at its group,
 * whose count (and ends, and accumulators) the family keeps on the owner (write/family), so a write of a member at a
 * group writes the owner's row there.
 */
export interface FamilyGroup {
	readonly owner: string
	readonly group: NonEmptyReadonlyArray<{ readonly field: string; readonly owner: string }>
	/**
	 * The member's columns the family alone writes, each a field by its name and a law column by its identifier: its
	 * successor ‹s›, its index, each fold plane's running values and every column its axes fill from the row they
	 * reference (program/isolation/input.ts keptColumns), the owner's data, which no write states. Every write of them
	 * at a group writes its owner there, so they change under the owner's unit at the group alone, and every read of them
	 * borrows that unit shared at its rows' group, whatever unit the member sits in (analysis/isolation/borrows.ts
	 * ownerDataFaults).
	 */
	readonly kept: ReadonlyArray<string>
}

/**
 * A law column generated from a field `field` of its row (ir/law.ts LawColumnValue `generated` over a field term), by
 * its identifier (`column`): `CASE WHEN φ THEN field END` under a guard φ, or the field itself under none. Where it
 * holds a value, the row's field holds that value; it holds none (NULL) only where φ fails, and no term of the
 * language is NULL, so a read that binds the column to a value the call holds binds the field to it too. Where it holds
 * a value φ holds, so the row holds each field a conjunct of φ equates with a constant at that constant (`pins`): a
 * selected side's `select(R, (r) => Logic.eq(r.series, "test"))` holds `series` at `'test'` in every row it keys. Where
 * every conjunct of φ is such an equation (`pinned`), the converse holds too: a row holding each pinned field at its
 * constant and `field` at a value holds the column at that value, so a read binding them reads the rows at the column
 * (program/isolation/extract.ts lawColumnsBound).
 */
export interface GeneratedLawColumn {
	readonly column: string
	readonly field: string
	/**
	 * The written fields of the row its value reads, by name, each once in first-read order: `field` and each field φ
	 * reads, a generated field by the written fields its own generation reads, which PostgreSQL computes the column
	 * from (physical/ddl/tables.ts lowerWrittenRow). A write that assigns none of them leaves the column as the row it
	 * updates held it; one that assigns any may change it, NULL to a value or a value to NULL, so the row it makes
	 * holds the column at no value the read that found the row bound it to (analysis/isolation/borrows.ts writtenRow).
	 */
	readonly reads: ReadonlyArray<string>
	readonly pins: ReadonlyArray<PinnedField>
	readonly pinned: boolean
}

/**
 * A field a generated law column's guard holds at a constant (GeneratedLawColumn `pins`), with the constant as a
 * statement spells it (core/certificate.ts KeySource `constant`), so a borrow keyed by it locks the key a read of the
 * field at that literal locks.
 */
export interface PinnedField {
	readonly field: string
	readonly constant: Extract<KeySource, { readonly kind: "constant" }>
}

/**
 * A rule over a query its deferred constraint triggers hold (laws/model/model.ts RuleTrigger): its law, and every shape
 * its violation takes, by the stored and closed relations each reads, one row of a match each (`rows`), rows present
 * beyond those (`present`) and rows absent (`absent`), as analysis/theory/query.ts witnesses reads them from the
 * rule's arms, the same arms its triggers' probes are built from. A write that makes a row of a relation present fires
 * the rule's trigger where the relation stands among a witness's `rows` or `present`, and one that makes a row absent
 * where it stands among its `absent`; no other write does.
 */
export interface TriggerLaw {
	readonly law: LawId
	readonly witnesses: NonEmptyReadonlyArray<Witness>
	readonly held: LawHolding
	/** The relations of sealed units its rule reads by reference (analysis/theory/query.ts WholeRule `references`): no
	 * write of one breaks a witness of it, and no call makes an occurrence of one true unseen. */
	readonly readByReference: ReadonlyArray<string>
}

/**
 * What holds a rule's occurrences at a write's key (TriggerLaw): `unit`, a whole rule (analysis/theory/query.ts
 * WholeRule) every relation of which sits in the declared unit `unit`, whose key leads the rule's unit
 * (analysis/theory/query.ts WholeRule `declared`), so every occurrence of a witness through a written row is a row of that
 * unit at the written row's key, which the write borrows exclusively and every other writer of it borrows there too;
 * or `probed`, a rule no declared unit holds, whose probes read occurrences at keys no borrow of the write holds.
 */
export type LawHolding =
	| { readonly kind: "unit"; readonly unit: string }
	| { readonly kind: "probed" }

/**
 * What an insertion meets at a stored row (ir/law.ts Inserts): `repeatable`, an exact repeat at every field it states
 * or a refusal, so once its statement commits every key it stated holds the row it proposed, at a primary key holding
 * a range too, which meets every stored row whose range overlaps the request's at the key's scalar fields, and where a
 * row another call commits after the statement's snapshot raises the exclusion constraint's 23P01, an unseen occupant
 * the call run again reads (write/insert/protocol.ts buildInsert); or `race`, at `key`, its primary key's fields, any
 * row, so only the arbitration at that key fixes the row there, and the row at another key it stated may be another
 * call's or none.
 */
export type InsertsFact =
	| { readonly kind: "repeatable" }
	| { readonly kind: "race"; readonly key: NonEmptyReadonlyArray<string> }

/**
 * One foreign key of a relation: the relation it references, its own columns that reference it, that relation's columns it references by their texts
 * (RelationFacts), a declared key of it, law columns among them where a law's key is, a PERIOD key's range left out,
 * which its check reads by overlap. Every one is NO ACTION: an update of a referenced key is refused while any row
 * references it, and no foreign key writes a referencing row (a family's copies are grizzle's own writes,
 * write/family/copies.ts). PostgreSQL checks it by reads no statement shows: an insert or update of a referencing row reads the referenced row,
 * and an update or delete of a referenced row reads the rows that reference it.
 */
export interface Reference {
	readonly relation: string
	/**
	 * Each column of the referencing relation (`from`) with the referenced relation's column it holds (`to`), by the
	 * same texts, in the order of the referenced key: one pair a column, so neither side is read at the other's index.
	 * None for a PERIOD key over its range alone, whose check reads its target by overlap at no key.
	 */
	readonly pairs: ReadonlyArray<ReferencePair>
	/**
	 * When PostgreSQL checks it: `immediate`, at the end of the statement that writes the referencing row, so a row it
	 * finds was committed before, or written by the call itself, by then; `deferrable`, at COMMIT where a transaction
	 * defers it, beside the rule judge's triggers.
	 */
	readonly checked: "immediate" | "deferrable"
}

/** One column of a foreign key (Reference `pairs`): the referencing relation's column `from` holds the referenced `to`. */
export interface ReferencePair {
	readonly from: string
	readonly to: string
}

/**
 * Where a body stands in its statement (StatementFacts): the statement's own body (`statement`), or its CTE instance by
 * its place in the statement's `ctes`.
 */
export type BodyPlace = number | "statement"

/** A read of a statement by the body it stands in (BodyPlace) and its place in that body's `reads`. */
export interface ReadAt {
	readonly cte: BodyPlace
	readonly read: number
}

/**
 * One way a statement's row is joined with what it reads (Joined): a read of the statement, by its body and place
 * (ReadAt), or the rows of a carrier an earlier statement filled, by its name (sql/carriers.ts carrierReading).
 */
export type JoinedWith =
	| { readonly kind: "read"; readonly at: ReadAt }
	| { readonly kind: "carrier"; readonly carrier: string }

/**
 * What every row a statement makes, a write's or a carrier fill's, is positively joined with: `joined`, clauses each of
 * which holds of every such row, a clause a non-empty set of alternatives (JoinedWith) at least one of which found a
 * row the row is made from, so a clause whose every alternative finds nothing makes it make nothing. A read every row
 * comes through, whatever else the statement reads, is a clause of its own; a read in one arm of an OR or a UNION is
 * an alternative beside one of each other arm; a read in a LEFT JOIN's source or condition, or beside a filter that
 * reads nothing under a negated conjunction (a universal's `NOT EXISTS (... WHERE a AND NOT EXISTS (<read>))`), joins
 * nothing, since a row is made where it finds nothing; a read under two negations, a universal's of a membership, is
 * joined wherever it finds nothing for a row of the universal's input (program/isolation/extract.ts joinedOf). Each
 * clause's alternatives read one relation or are one carrier's rows: a clause of two would join no group and no
 * carrier, so none is kept.
 */
export interface Joined {
	readonly joined: ReadonlyArray<NonEmptyReadonlyArray<JoinedWith>>
}

/** One relation a statement writes and how, and what every row it writes is joined with (Joined). */
export interface WriteFact extends Joined {
	readonly relation: string
	readonly op: "insert" | "update" | "delete"
	/**
	 * What finds the rows it writes: `arbiter`, its statement's arbitration of the relation, an INSERT's rows and the
	 * rows its ON CONFLICT DO UPDATE updates, which are the rows that arbitration met; `reads`, the statement's other
	 * reads of the relation, an UPDATE's, a DELETE's and a MERGE's.
	 */
	readonly keyedBy: "arbiter" | "reads"
	/**
	 * Each field the write sets in the rows it makes, with what the value it sets there is bound to (AssignedValue): an
	 * INSERT's every column it proposes (a MERGE's WHEN NOT MATCHED INSERT's too), as its arbitration's values carry them,
	 * and each field an update assigns (an UPDATE's SET, a MERGE's WHEN MATCHED UPDATE's, an ON CONFLICT DO UPDATE's);
	 * and each stored generated field of the row it makes, at its generation over that row (ReadBinding `computed`,
	 * program/isolation/extract.ts regeneratedBinding): an INSERT's every one, over the values it proposes, an update's
	 * each its assignments change. The row it makes holds that value there, whatever the row it updates held; a field it
	 * sets nothing in keeps the updated row's. None for a delete.
	 */
	readonly sets: ReadonlyArray<FieldAssigned>
	/**
	 * Whether the write makes exactly one row whatever the installation holds, by its statement's shape alone: an
	 * INSERT whose source is one row of values, a VALUES list of one row or a SELECT of one core with no FROM, WHERE,
	 * HAVING, LIMIT or OFFSET, calling outside its subqueries no set-returning function and no schema function, which
	 * may return a set (program/isolation/extract.ts oneRowOf). Its arbitration then proposes that row at the key its
	 * values bind, and inserts it or meets the one there (proposesItsKey). Any other INSERT makes the rows its source
	 * yields, which may be none, and an UPDATE, a DELETE, an ON CONFLICT DO UPDATE and a MERGE the rows their reads find.
	 */
	readonly certain: boolean
}

/** A field a write sets, and what the value it sets is bound to (WriteFact `sets`). */
export interface FieldAssigned {
	readonly field: string
	readonly by: AssignedValue
}

/**
 * What an assigned value is bound to: `bound`, a binding the statement states (ReadBinding); `unbound`, a value bound
 * to nothing it states, so the written row holds there no value any binding names, and none the row it updates held;
 * or `keyed`, such a value set only in the rows whose fields hold what `at` binds them to, every other row keeping its
 * own (program/isolation/extract.ts keyedSet: `COALESCE((SELECT … WHERE target.k = s.x …), target.c)`).
 */
export type AssignedValue =
	| { readonly kind: "bound"; readonly binding: ReadBinding }
	| { readonly kind: "unbound" }
	| { readonly kind: "keyed"; readonly at: NonEmptyReadonlyArray<FieldBinding> }

/**
 * One carrier a statement fills (write/carriers/carriers.ts), by its name, and what every row it carries is joined with
 * (Joined): its fill aggregates the rows of the core it stands in into the carrier's arrays, so a later statement reading
 * the carrier reads those rows, none where that core has none.
 */
export interface FillFact extends Joined {
	readonly carrier: string
}

/**
 * One relation a statement reads and how:
 *
 * - `mode`: `positive` where the rows it finds feed the statement, `negated` where their absence does (an anti-join,
 *   NOT EXISTS, r.not) or may (a value or a branch that reads both), `counted` where their number or an aggregate over
 *   them does, `probe` where it is a probe of a relation the statement writes at no field bound otherwise than the
 *   statement's INSERTs propose there (an EXISTS or NOT EXISTS of the statement's own text, or an insert's probe at its
 *   key, sql/ast.ts ProbeBy `arbiter`), a scan at the statement's snapshot whose every row is committed before it or
 *   the call's own, and `arbiter` where it is the arbitration of a relation the statement writes (an INSERT's ON
 *   CONFLICT, one per object an ON CONFLICT with no target arbitrates, or a MERGE's NOT MATCHED), which meets a row
 *   whatever the snapshot sees, waiting for a conflicting writer in progress. PostgreSQL's unique check decides either
 *   (core/certificate.ts arbitrating) whatever the call read when its group binds a whole declared key;
 * - `bound`: the fields it binds, an ON CONFLICT arbitration's its conflict columns', each once and sorted by field,
 *   with what each is bound to, none where it reads the relation otherwise. Two reads of one relation by the same
 *   bindings read one group, and a read whose bindings on a declared key's fields are another's reads at most the row
 *   the other reads there;
 * - `columns`: the columns of its relation its statement names of the rows it finds, each a field by its name and a law
 *   column by its identifier, sorted (program/isolation/extract.ts statementColumns), a column the statement names
 *   bare among them; none for an arbitration, whose rows are its statement's to judge, or a read no statement shows;
 * - `probes`: the probes it stands beneath, outermost first, by their places in its statement's `probes`;
 * - `base`: its mode were every one of those probes a function of positive reads, which `mode` composes them over.
 *
 * A read of a derived relation is the reads of the stored relations its definition reads, each in the mode it has
 * there composed with the outer one.
 */

export interface ReadFact {
	readonly relation: string
	readonly mode: ReadMode
	readonly base: ReadMode
	readonly probes: ReadonlyArray<number>
	readonly bound: ReadonlyArray<FieldBinding>
	readonly columns: ReadonlyArray<string>
}

/**
 * A place in a statement where its reads stop reaching it by their presence alone: a negation (NOT, NOT EXISTS, NOT
 * IN, an EXCEPT's later arm, a MERGE's NOT MATCHED), a predicate in a value or a branch, or a count (a core that counts,
 * a scalar or ARRAY subquery). `gates` lists the statement's writes, by their places in its `writes`, whose source the
 * probe stands in, none for one the statement's result alone reads, as a refusal arm. `core` is the core whose rows the
 * probe filters or counts, the one it stands in, or a grouped core of its own, which yields no row from no input; `top`
 * where it stands in no core (SiteCore). `chain` is the probes a read on that core's rows stands beneath: the core's
 * own, and a grouped core's probe with them. Every place it names is its body's (BodyFacts).
 */
export interface ProbeFact<Core extends SiteCore = CorePlace> {
	readonly gates: ReadonlyArray<number>
	readonly core: Core
	readonly chain: ReadonlyArray<number>
}

/**
 * Where a probe or a use of a query CTE stands in its body: in a core of it, by its number, or at the top of the
 * statement, outside every core (`top`), which only a statement's own body holds: a probe of its own outside every core,
 * or a MERGE's source.
 */
export type CorePlace = number | "top"

/**
 * Where a probe stands: in a core of its body or at the top of the statement (CorePlace); or in the core of the site
 * that reads the CTE instance it stands in (`site`), where the instance's query opens it outside every core of its own
 * (a count of a core aggregating with no GROUP BY, an EXCEPT's later arm, a subquery in its LIMIT, OFFSET or ORDER BY),
 * judged at each use by that use's core (CteUse).
 */
export type SiteCore = CorePlace | "site"

/**
 * What a field a read binds is bound to, resolved where the binding stands, so two bindings of one value are one
 * binding wherever they stand, in one statement or two:
 *
 * - a binding the call holds before its first snapshot (core/certificate.ts KeySource): a declared scalar parameter's
 *   placeholder, or a clock reading of one, by the parameter's name, one value for the call; a context's field, by the
 *   context's name and the field's, one value for the call; or a field of a relation input's rows (`input`), a relation
 *   parameter's or a member slot's, through every CTE and derived table that carries its column, one value per row;
 * - `constant`: a literal its statement spells, by its SQL spelling (sql/print.ts printExpr), one value;
 * - `own`: a column of a source of the call's own rows that carries none of those, a CTE's, a derived table's, a
 *   function's, VALUES or a stratum's nested rows, by the source's alias and the column: one value where the source is
 *   one row the call holds once (`rows`), else one per row, which another call's rows may split, some seen and some
 *   missed;
 * - `proposed`: a column of the row an ON CONFLICT proposes (EXCLUDED's) that carries none of those, one per row;
 * - `computed`: the value a stored generated column's generation expression (`spelled`, sql/print.ts printExpr over the
 *   columns it reads) computes from `inputs`, each column it reads by what the call or its own rows bind it to, in
 *   column order: PostgreSQL holds a generation expression immutable (42P17, "generation expression is not
 *   immutable"), so the value is one wherever its inputs' values are, one for the call where every input is one;
 * - `stored`: a field of the row another read of the statement finds (`at`, StoredField), by the field and that read's
 *   place: the query CTE uses it is reached through from the body the binding stands in (`uses`, each by its place in
 *   the `uses` of the body the one before it reaches, none for a read of that body itself), and its place in the
 *   `reads` of the body they reach (BodyFacts): a value no binding of the call holds, the row that read finds holds it. A query CTE's column
 *   carries such a field where it is that read's column itself, through the CTE's targets and the derived tables and
 *   CTEs beneath them, as a derived table's does; a set operation's or an aggregate's column carries none;
 * - `placed`: a `stored` field of a row a read of a statement of the member finds (`statement`, its place in the
 *   member's statements), its StoredField from that statement's own body: of an earlier statement, which a carrier
 *   setting brings to this one (program/isolation/extract.ts settingBinding), every row the carrier holds a row that
 *   statement's read found; or of this one, in a body enclosing the binding's own, a query CTE's whose WITH stands
 *   where the read's source is in scope, its query correlated to that source's column (Statement `enclosing`). Either
 *   way a key the borrow rules prove of that read holds here, where the carrier's or the CTE's own rows key nothing;
 * - `class`: the values of a column's equality class that holds no binding the call holds by itself (heldByCall) and
 *   two or more values no binding of the call names (ClassValue), each a `stored` field, a `placed` one or a UNION's
 *   column one of whose arms is such, in the order the class holds them, its anchor first
 *   (program/isolation/extract.ts bindingsOf): every one holds the column's one value, so a reader reaches each and
 *   takes whichever it can prove. No member dominates another: a stored field's read may be keyed where a UNION's arm
 *   is not, and a UNION's arms may all be keyed where the stored fields' reads are bound only to one another.
 */
export type ReadBinding =
	| KeySource
	| UnionBinding
	| {
			readonly kind: "own"
			readonly alias: string
			readonly column: string
			readonly rows: "one" | "many"
	  }
	| { readonly kind: "proposed"; readonly column: string }
	| {
			readonly kind: "computed"
			readonly relation: string
			readonly field: string
			readonly inputs: ReadonlyArray<{ readonly field: string; readonly by: ReadBinding }>
	  }
	| StoredBinding
	| PlacedBinding
	| { readonly kind: "class"; readonly members: Arms<ClassValue> }

/**
 * A column of a UNION or UNION ALL every arm of which binds it, to bindings of two or more values (ReadBinding `union`):
 * each row is one arm's, and holds that arm's binding, `arms` in the arms' order, an arm that yields no row whatever the
 * tables hold left out, none an own column or a proposed one. `rows` names the UNION's rows (UnionRows), so two fields
 * bound at one UNION's rows hold, in each row, the bindings of one arm, never one arm's and another's: a key every arm
 * binds is bound, at each arm's key.
 */
export interface UnionBinding {
	readonly kind: "union"
	readonly rows: UnionRows
	readonly arms: Arms<ReadBinding>
}

/** A field of the row another read of the statement finds (ReadBinding `stored`). */
export interface StoredBinding {
	readonly kind: "stored"
	readonly at: StoredField
}

/** A field of the row a read of a statement of the member finds, as another statement or body holds it (ReadBinding
 * `placed`). */
export interface PlacedBinding {
	readonly kind: "placed"
	readonly statement: number
	readonly at: StoredField
}

/** One value of a class no binding of the call names (ReadBinding `class`): a stored field, a placed one, or a UNION's
 * column one of whose arms is such. */
export type ClassValue = StoredBinding | PlacedBinding | UnionBinding

/** The stored fields a binding names itself (ReadBinding `stored`), a class's each, in its order; none for any other. */
export const storedFields = (b: ReadBinding): ReadonlyArray<StoredField> =>
	b.kind === "stored"
		? [b.at]
		: b.kind === "class"
			? b.members.flatMap((m) => (m.kind === "stored" ? [m.at] : []))
			: []

/** A UNION's arms, two at least, in its order. */
export type Arms<T> = readonly [T, T, ...Array<T>]

/** Each arm of a UNION as `f` maps it, in their order. */
export const mapArms = <T, U>(arms: Arms<T>, f: (arm: T, at: number) => U): Arms<U> => [
	f(arms[0], 0),
	f(arms[1], 1),
	...arms.slice(2).map((arm, i) => f(arm, i + 2))
]

/** The arms of a UNION where `arms` holds two at least, none else. */
export const armsOf = <T>(arms: ReadonlyArray<T>): Arms<T> | undefined => {
	const [one, two, ...more] = arms
	return one === undefined || two === undefined ? undefined : [one, two, ...more]
}

/**
 * The rows of a UNION a binding's column is of (ReadBinding `union`): the UNION numbered `union` among its statement's,
 * each a number of its own, reached through the query CTE uses `uses` from the body the binding stands in, as a stored
 * field's read is (StoredField `uses`). Two bindings at one UNION's rows by one path of uses from one body are at the
 * same row of it wherever its rows are joined to a read, so the fields they bind hold one arm's bindings together; a
 * UNION no path of uses reaches, an enclosing body's or a carrier's of an earlier statement, is numbered at each place
 * it is read, so a binding there is at no other's rows.
 */
export interface UnionRows {
	readonly uses: ReadonlyArray<number>
	readonly union: number
}

/**
 * A field of the row another read of the statement finds (ReadBinding `stored`): the query CTE uses it is reached
 * through from the body the binding stands in (`uses`), its place in the `reads` of the body they reach, and the field.
 */
export interface StoredField {
	readonly uses: ReadonlyArray<number>
	readonly read: number
	readonly field: string
}

/** One field a read binds, by its name, and what it is bound to (ReadBinding). */
export interface FieldBinding {
	readonly field: string
	readonly by: ReadBinding
}

/** The fields of a group's bindings `bound`, in their order. */
export const groupFields = (
	bound: NonEmptyReadonlyArray<FieldBinding>
): NonEmptyReadonlyArray<string> => mapNonEmpty(bound, (b) => b.field)

/**
 * How many values a binding takes for the call: `one`, a declared parameter's, a context's field's, a constant's or a
 * column of an own source of one row; `many`, one per row of the call's own rows, an input's, an own source's of many or a proposed
 * row's, a union's of arms the call holds; a computed value as many as the most its inputs take; and none (`stored`)
 * for a field of a row another read finds, which no value of the call names, or a union of one.
 */
export const bindingRows = (b: ReadBinding): "one" | "many" | "stored" => {
	switch (b.kind) {
		case "param":
		case "context":
		case "constant":
			return "one"
		case "own":
			return b.rows
		case "input":
		case "proposed":
			return "many"
		case "union":
			return b.arms.some((m) => bindingRows(m) === "stored") ? "stored" : "many"
		case "computed": {
			const rows = b.inputs.map((i) => bindingRows(i.by))
			return rows.includes("stored") ? "stored" : rows.includes("many") ? "many" : "one"
		}
		case "stored":
		case "placed":
		case "class":
			return "stored"
	}
}

/** Whether a binding holds a UNION's column, itself or among a computed value's inputs, at any depth. */
const holdsUnion = (b: ReadBinding): boolean =>
	b.kind === "union" || (b.kind === "computed" && b.inputs.some((i) => holdsUnion(i.by)))

/**
 * The binding of a UNION's column at `rows` whose arms bind it to `arms`, in the arms' order (ReadBinding `union`): the
 * one arm's where every arm binds it to one binding, by its text, none of them holding a UNION's column (holdsUnion),
 * since one binding is then one value in every row whichever arm's it is; none for no arm.
 */
export const unionBinding = (
	rows: UnionRows,
	arms: ReadonlyArray<ReadBinding>
): ReadBinding | undefined => {
	const [one, two, ...more] = arms
	if (one === undefined) {
		return undefined
	}
	const text = bindingText(one)
	return two !== undefined && (arms.some(holdsUnion) || arms.some((m) => bindingText(m) !== text))
		? { kind: "union", rows, arms: [one, two, ...more] }
		: one
}

/** The texts of the bindings a UNION's rows hold (bindingText), each once, in their order, its arms' UNIONs' each. */
const unionTexts = (b: Extract<ReadBinding, { readonly kind: "union" }>): ReadonlyArray<string> => {
	const leaves = (one: ReadBinding): ReadonlyArray<string> =>
		one.kind === "union" ? one.arms.flatMap(leaves) : [bindingText(one)]
	return [...new Set(b.arms.flatMap(leaves))].toSorted(compareStrings)
}

/** The field of a row a read finds, by its uses, its read and its field. */
const storedText = (f: StoredField): string =>
	`${[...f.uses.map((u) => `use ${u}`), f.read].join(" ")}.${f.field}`

/** Whether two bindings bind one value: the same parameter, context field, input field, own column, proposed column, or
 * field of the read at one place of one body. */
export const sameBinding = (a: ReadBinding, b: ReadBinding): boolean =>
	bindingText(a) === bindingText(b)

/**
 * A binding's canonical text, which names its value once: `:name` for a parameter, as a statement spells it; a UNION's
 * column by the texts of the bindings its rows hold, each once, in their order (unionTexts), which of its rows holds
 * which aside, the one text where they hold one.
 */
export const bindingText = (b: ReadBinding): string => {
	switch (b.kind) {
		case "param":
			return `:${b.name}`
		case "context":
			return `context ${JSON.stringify([b.context, b.field])}`
		case "input":
			return `input ${JSON.stringify([inputId(b.input), b.field])}`
		case "constant":
			return `constant ${b.spelled}`
		case "own":
			return `${b.alias}.${b.column}`
		case "proposed":
			return `excluded.${b.column}`
		case "union": {
			const texts = unionTexts(b)
			const [only, ...more] = texts
			return only !== undefined && !isNonEmpty(more) ? only : `union [${texts.join(", ")}]`
		}
		case "computed":
			return `computed ${b.relation}.${b.field} [${b.inputs.map((i) => `${i.field} ${bindingText(i.by)}`).join(", ")}]`
		case "stored":
			return `read ${storedText(b.at)}`
		case "placed":
			return `statement ${b.statement} read ${storedText(b.at)}`
		case "class":
			return b.members.map(bindingText).join(" = ")
	}
}

/**
 * The shape heldByCall reads of a binding, a statement's (ReadBinding) or one a walk carries
 * (program/isolation/extract.ts CallBinding) alike: its kind, a UNION's arms and a generation's inputs.
 */
type HeldShape =
	| {
			readonly kind:
				| "param"
				| "context"
				| "input"
				| "constant"
				| "own"
				| "proposed"
				| "stored"
				| "placed"
				| "class"
	  }
	| { readonly kind: "union"; readonly arms: ReadonlyArray<HeldShape> }
	| { readonly kind: "computed"; readonly inputs: ReadonlyArray<{ readonly by: HeldShape }> }

/** Whether a binding is one the call holds by itself, whatever statement reads it: a parameter's, a context's field's,
 * a relation input's field's, a constant, or a generation's or a UNION's over such bindings alone. */
export const heldByCall = (by: HeldShape): boolean => {
	switch (by.kind) {
		case "param":
		case "context":
		case "input":
		case "constant":
			return true
		case "union":
			return by.arms.every(heldByCall)
		case "computed":
			return by.inputs.every((i) => heldByCall(i.by))
		case "own":
		case "proposed":
		case "stored":
		case "placed":
		case "class":
			return false
	}
}

/** The rank of a binding's kind in the order bindings are chosen by (leastBinding): what the call holds first. */
const bindingRank: Readonly<Record<ReadBinding["kind"], number>> = {
	param: 0,
	context: 1,
	input: 2,
	constant: 3,
	computed: 4,
	union: 5,
	placed: 6,
	own: 7,
	proposed: 8,
	stored: 9,
	class: 9
}

/**
 * The least of `bindings` by their kind's rank, then their texts (bindingText): the one a field equal to each is bound
 * to, whichever order the statement's equalities reached them in; none of none.
 */
export const leastBinding = (bindings: Iterable<ReadBinding>): ReadBinding | undefined => {
	let least: ReadBinding | undefined
	for (const b of bindings) {
		if (
			least === undefined ||
			bindingRank[b.kind] < bindingRank[least.kind] ||
			(bindingRank[b.kind] === bindingRank[least.kind] &&
				compareStrings(bindingText(b), bindingText(least)) < 0)
		) {
			least = b
		}
	}
	return least
}

/**
 * What a field equal to every one of `bindings` is bound to: the least of them the call holds by itself (heldByCall,
 * leastBinding), which keys a lock wherever it stands; else every value among them no binding of the call names
 * (ClassValue), a class's each, in their order, each once (bindingText), the one where it is one, else all of them as
 * a class (ReadBinding `class`), since none of them dominates another and a reader takes whichever it can prove; else
 * the least of the rest, an own source's column, a proposed one or a computed value of such, which names no row; none
 * of none.
 */
export const equalValues = (bindings: ReadonlyArray<ReadBinding>): ReadBinding | undefined => {
	const held = leastBinding(bindings.filter(heldByCall))
	if (held !== undefined) {
		return held
	}
	const members = new Map<string, ClassValue>()
	for (const b of bindings) {
		for (const m of classValues(b)) {
			members.getOrInsert(bindingText(m), m)
		}
	}
	const [one, two, ...more] = members.values()
	return one === undefined
		? leastBinding(bindings)
		: two === undefined
			? one
			: { kind: "class", members: [one, two, ...more] }
}

/** The values a binding the call does not hold by itself names no binding of the call by (ClassValue): itself, a stored
 * field, a placed one or a UNION's column; a class's members; none for any other. */
const classValues = (b: ReadBinding): ReadonlyArray<ClassValue> => {
	switch (b.kind) {
		case "stored":
		case "placed":
		case "union":
			return [b]
		case "class":
			return b.members
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "computed":
			return []
	}
}

/**
 * One source every row of a body's core comes through, the core's FROM sources joined inner or crosswise: a table read,
 * by its place in the body's `reads`; a derived table's one core, by its number in `cores`; a UNION's, UNION ALL's
 * among them, by its arms, each its own row sources, every row of the UNION one arm's; or a query CTE's rows, by the
 * place of the body's use of it in `uses`, which come through the rows of the instance it reads (CteFacts.rows).
 */
export type CoreSource =
	| { readonly kind: "read"; readonly read: number }
	| { readonly kind: "core"; readonly core: number }
	| {
			readonly kind: "union"
			readonly arms: NonEmptyReadonlyArray<ReadonlyArray<CoreSource>>
	  }
	| { readonly kind: "use"; readonly use: number }

/**
 * Where a body reads a query CTE: the instance it reads (`cte`, by its place in the statement's `ctes`), the probes of
 * the body the site stands beneath (`probes`), the core of the body it stands in (`core`, CorePlace), `top` for a MERGE's source,
 * and how many of the body's reads it found before it (`at`), so the instance's reads stand, for that site, between the
 * body's reads before it and after it.
 */
export interface CteUse {
	readonly cte: number
	readonly probes: ReadonlyArray<number>
	readonly core: CorePlace
	readonly at: number
}

/**
 * What one body of a statement reads: its reads, the probes among them and each of its cores' row sources by its
 * number, a core's before those of the derived tables and subqueries it holds, each by its place in the body; and the
 * query CTEs it reads (`uses`). A source no allowed step reaches is no row source: a LATERAL one, a function's rows,
 * VALUES, a relation input's arrays, a context's fact, the call's own rows of a data-modifying or a recursive CTE, an
 * INTERSECT, an EXCEPT, and every source of a core aggregating with no GROUP BY, which yields a row over no input.
 */
export interface BodyFacts<Core extends SiteCore> {
	readonly reads: ReadonlyArray<ReadFact>
	readonly probes: ReadonlyArray<ProbeFact<Core>>
	readonly cores: ReadonlyArray<ReadonlyArray<CoreSource>>
	readonly uses: ReadonlyArray<CteUse>
}

/**
 * One instance of a query CTE: its query walked once for every site that reads it where it arrives alike, at one
 * polarity, counted or not, feeding the same writes (program/isolation/extract.ts), its reads, probes and cores its own
 * (BodyFacts), none of them beneath a probe of a site that reads it; `rows`, the row sources every row of its query
 * comes through, by its own cores, reads and uses; and `query`, the query CTE it walks, by a number the statement gives
 * each of its query CTEs. The instances of one query read the same reads, in the same order, each at its own arrival: a read of a
 * query CTE is one read of the statement, however many sites read the CTE and however they arrive. A probe its query
 * opens outside every core of its own stands in the core of the site that reads it (SiteCore `site`).
 *
 * At each site that reads it (CteUse), it stands for the reads, probes and cores its walk at that site would find: each
 * of its reads beneath the site's probes and its own, each of its probes chained beneath the site's, and its `site`
 * probes in the site's core. A statement's facts so name each query CTE's reads once, however many sites read it.
 */
export interface CteFacts extends BodyFacts<number | "site"> {
	readonly rows: ReadonlyArray<CoreSource>
	readonly query: number
}

/**
 * One statement of a change member's flight: what it writes, and what its own body reads (BodyFacts), with the
 * instances of the query CTEs its bodies read (`ctes`), each by its place.
 */
export interface StatementFacts extends BodyFacts<CorePlace> {
	readonly writes: ReadonlyArray<WriteFact>
	readonly fills: ReadonlyArray<FillFact>
	readonly ctes: ReadonlyArray<CteFacts>
	/** Whether it sets a setting a later statement of its member may read (program/isolation/extract.ts
	 * Statement.stash), the one way its rows reach a later statement. */
	readonly stashes: boolean
}

/**
 * Whether a statement's write, by its place in the statement's `writes`, proposes its key for certain: it makes exactly
 * one row whatever the installation holds (WriteFact `certain`), so its arbitration inserts the row at the key its
 * values bind or meets the one there (seals.ts placementsOf). An insert of the rows a read finds, the call's own or the
 * rows it holds among them, of a carrier's, of a relation input's or a set-returning function's, or past a filter or a
 * probe, proposes none where they are none.
 */
export const proposesItsKey = (s: StatementFacts, write: number): boolean =>
	s.writes[write]?.certain ?? false

/** One change member of a role, by its name, with its statements in flight order: a change sends one at least. */
export interface MemberFacts {
	readonly name: string
	readonly statements: NonEmptyReadonlyArray<StatementFacts>
}
