import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { familySubject, familyText, membersSelection } from "#compiler/analysis/theory/families.ts"
import {
	fieldDatum,
	fixedSelection,
	isRangeTerm,
	type LawDetail,
	type RangeTerm,
	type ResolvedConjunct,
	type ResolvedSelection,
	type ResolvedSelector,
	type ResolvedSide,
	type ResolvedTerm,
	type TheoryLaw
} from "#compiler/analysis/theory/laws.ts"
import {
	type LawSide,
	liveReading,
	type QueryRule,
	type RelationReading,
	type RuleLaw,
	type RuleSide,
	storedSideArm,
	type StoredImports,
	violationQuery
} from "#compiler/analysis/theory/query.ts"
import { type RefillDeferral, refillDeferral } from "#compiler/analysis/theory/refill.ts"
import { type RegionFacts, wholeRule } from "#compiler/analysis/theory/unit.ts"
import {
	type KeyLedger,
	ownedText,
	refuse,
	refuseWith,
	withoutSourceLocs
} from "#compiler/core/canonical.ts"
import type { FamilyName, FoldFault, LawIndexFault } from "#compiler/core/causes.ts"
import {
	type KeyRefusal,
	type LawIndexSubject,
	lawIndexSubjectText,
	type SideSubject,
	sideSubjectText
} from "#compiler/core/errors.ts"
import type {
	DeclaredName,
	Identity,
	LawColumnStatement,
	RulePart
} from "#compiler/core/identity.ts"
import type { ColumnIdent, LawId } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { type CellSide, holdsEvery, sideOf } from "#compiler/ir/cells.ts"
import { fewestProbeIndexes, servesReverseProbe } from "#compiler/ir/chains.ts"
import {
	type CompareOp,
	descText,
	type ExprDesc,
	fieldTermsOf,
	type TermDesc,
	termText
} from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type {
	AxisKind,
	AxisPair,
	Family,
	FamilyFold,
	FoldPlane,
	TreeMembers
} from "#compiler/ir/family.ts"
import {
	type ClosedTheoryRelation,
	type NativePair,
	declaredKeyOf,
	type Drawn,
	type FamilyKey,
	familyKey,
	isRangeField,
	isPrimaryKey,
	keyFieldNames,
	relationKeys,
	type LawField,
	type NativeColumn,
	type RelationInfo,
	sameNativeColumn,
	scalarKeySet,
	type RangeField,
	type RangeKeySpec,
	rangeKeySet,
	type StoredDerivedRelation,
	type TheoryRelation,
	fieldColumn,
	type FieldColumn
} from "#compiler/ir/law.ts"
import { type CombineFn, combine, monoidSpecs } from "#compiler/ir/monoid.ts"
import { closedCell } from "#compiler/ir/rel.ts"
import {
	baseOf,
	closedHandles,
	rosterOf,
	type ScalarType,
	sameScalarType
} from "#compiler/ir/scalar.ts"
import { keyOf, literalKey } from "#compiler/laws/model/names.ts"
import { integerHostOf } from "#compiler/scalar/compute/literal.ts"
import { guardedTerm } from "#compiler/scalar/natural.ts"
import { hasCapability } from "#compiler/scalar/registry.ts"
import type { OwnedDeclaredDomain } from "#compiler/schema/own.ts"
import {
	type BtreeEntryBytes,
	btreeEntry,
	btreeEntryBytes,
	btreeMaxItemSize,
	type DatumBound,
	datumBound,
	type EntryColumn,
	type GistEntryBytes,
	gistEntry,
	exactKeyFault,
	textRoomBeside
} from "#compiler/schema/representability.ts"

/**
 * Judges an index the law model plans, `index` over `key`, by `verdict`, its entry's: one whose entry no index holds is
 * refused in `keys` as UnrepresentableKey, at `loc`, and planned all the same, so the model goes on to meet every other
 * such index and the compile refuses them all where it ends (core/canonical.ts KeyLedger).
 */
const judge = (
	keys: KeyLedger,
	loc: SourceLoc,
	index: LawIndexSubject,
	key: NonEmptyReadonlyArray<string>,
	verdict: Result.Result<unknown, LawIndexFault>
): void => {
	if (!verdict.ok) {
		keys.refuse({ kind: "lawIndex", at: loc, index, key, fault: verdict.error })
	}
}

/**
 * A column a law adds to its relation, as planned (ir/law.ts LawColumn), its name and expressions still to settle:
 *
 * - a constant a selected target fixes on its source `relation`, the value of the target's `field`;
 * - a term of a side of `relation` under the side's selection, a pred term or any term of a selected side, generated
 *   from the row;
 * - a drawn column of a family (`Drawn`), a plain column the host writes and the family's foreign keys and CHECKs
 *   prove, holding values of `field`;
 * - a counted family's ‹p›, pred of its drawn index, generated from the row.
 *
 * A field term over every fact is the field itself, never a law column (`sideColumns`).
 */
export type LawColumnPlan =
	| {
			readonly kind: "constant"
			readonly relation: RelationInfo
			readonly target: RelationInfo
			readonly field: LawField
			readonly value: TypedLiteral
	  }
	| {
			readonly kind: "term"
			readonly relation: RelationInfo
			readonly term: ResolvedTerm
			readonly selection: ResolvedSelection
	  }
	| {
			readonly kind: "drawn"
			readonly relation: RelationInfo
			/** The field whose values it holds, which types it and sizes an index entry over it. */
			readonly field: LawField
			readonly draws: Drawn
			/** What it is at the naming door: its family and what it draws, a hidden accumulator by its fold's law. */
			readonly named: DrawnStatement
	  }
	| {
			readonly kind: "indexPred"
			readonly relation: RelationInfo
			/** What it is at the naming door: its family's predecessor. */
			readonly named: DrawnStatement & { readonly kind: "predecessor" }
			/** The family's count, whose values the index and its predecessor hold. */
			readonly field: LawField
			/** The drawn index the predecessor is pred of. */
			readonly index: LawColumnPlan
	  }

/**
 * The guards of a term law column, in the order its generated value holds them (laws/model/model.ts ColumnLowering):
 * each conjunct of its side's selection, then its term's own (scalar/natural.ts guardedTerm: a pred term's x above
 * zero, which reads x), each resolved with the fields it reads, which a unique object over the column is guarded by
 * (laws/model/uniques.ts compared).
 */
export const termGuards = (
	plan: Extract<LawColumnPlan, { readonly kind: "term" }>
): ReadonlyArray<ResolvedConjunct> => [
	...plan.selection.conjuncts,
	...guardedTerm(plan.term, plan.term.column.type).guard.map((predicate): ResolvedConjunct => {
		const text = descText(predicate)
		if (!text.ok) {
			defect(`the guard of ${plan.relation.name}'s term ${plan.term.field} has a canonical text`)
		}
		return { kind: "general", predicate, text: text.value, reads: [plan.term.column] }
	})
]

/** A family's law column as the naming door states it (core/identity.ts LawColumnStatement): a drawn one's, by its
 * family and what it draws. */
export type DrawnStatement = Exclude<LawColumnStatement, { readonly kind: "constant" | "term" }>

/** A column a planned native reads: a field, or a law column. */
export type PlannedColumn = FieldColumn | PlannedLawColumn

/** A law column a planned native reads. */
interface PlannedLawColumn {
	readonly kind: "law"
	readonly column: LawColumnPlan
}

/**
 * A column a side lowers to (`sideColumns`), which a containment's target is referenced at and a reverse probe reads: a
 * field, or the law column of a term under its side's selection.
 */
type SideColumn = FieldColumn | TermLawColumn

/** The law column of a term over a field of type `F` under its side's selection (`termColumn`). */
interface TermLawColumn<F extends LawField = LawField> {
	readonly kind: "law"
	readonly column: Extract<LawColumnPlan, { readonly kind: "term" }> & {
		readonly term: { readonly column: F }
	}
}

/**
 * The column a planned range key or PERIOD reference compares by overlap (ir/law.ts NativeRangeColumn): a range field, or the
 * law column of a range term under its side's selection.
 */
export type PlannedRangeColumn = FieldColumn<RangeField> | TermLawColumn<RangeField>

/** Whether two selections are one, conjunct for conjunct in order, as a term's law column is known by its selection's
 * conjuncts (laws/model/model.ts lawColumnIdentity). */
const sameSelection = (a: ResolvedSelection, b: ResolvedSelection): boolean =>
	a.conjuncts.length === b.conjuncts.length &&
	a.conjuncts.every((c, i) => b.conjuncts[i]?.text === c.text)

/** Whether two side columns of one relation are one column: one field, or the law column of one term under one
 * selection. */
const sameSideColumn = (a: SideColumn, b: SideColumn): boolean => {
	switch (a.kind) {
		case "field":
			return b.kind === "field" && a.field === b.field
		case "law":
			return (
				b.kind === "law" &&
				a.column.term.kind === b.column.term.kind &&
				a.column.term.column === b.column.term.column &&
				sameSelection(a.column.selection, b.column.selection)
			)
	}
}

/**
 * The field a planned column's values are of, whose descriptor and type size an index entry over it: a field itself,
 * or the field a law column holds the values of (a pred term's is its natural field).
 */
const plannedField = (c: PlannedColumn): LawField =>
	c.kind === "field" ? c.field : heldField(c.column)

/** The field whose values a law column holds, its type the column's and an index entry over it sized as one of the
 * field's: a term's own field, a constant's target field, a drawn column's or a counted predecessor's count. */
export const heldField = (c: LawColumnPlan): LawField => {
	switch (c.kind) {
		case "constant":
		case "drawn":
		case "indexPred":
			return c.field
		case "term":
			return c.term.column
	}
}

/**
 * The most bytes a planned column's datum takes in an index entry (schema/representability.ts datumBound), none for
 * text of no bound. A set is its roster's bit(n), n the codes its installation has minted, which the law model does not
 * hold: it is counted at its roster's handles, the fewest codes the roster can have, so the count refuses only an entry
 * certainly past the bound.
 */
const plannedDatum = (c: PlannedColumn): DatumBound | undefined => fieldDatum(plannedField(c))

/** A planned column as a refusal names it: a field by its name, a law column by what it holds. */
const plannedText = (c: PlannedColumn): string =>
	c.kind === "field" ? c.field.name : lawColumnText(c.column)

/**
 * The B-tree entry of an index the law model plans over `columns`, a UNIQUE, proved within BTMaxItemSize for every
 * value its columns admit (schema/representability.ts btreeEntry), or its fault: over an exact field or a text of no
 * byte bound, past INDEX_MAX_KEYS columns, or over an entry that can outgrow the limit, where PostgreSQL would refuse
 * the write whose entry outgrows it (54000). A field is NOT NULL; a law column may hold NULL, which gives the entry its
 * null bitmap.
 */
const plannedEntry = (
	columns: NonEmptyReadonlyArray<PlannedColumn>
): Result.Result<BtreeEntryBytes, LawIndexFault> => {
	const entry: Array<EntryColumn> = []
	for (const c of columns) {
		const datum = plannedBound(c)
		if (!datum.ok) {
			return datum
		}
		entry.push(entryColumn(c, datum.value))
	}
	return btreeEntry(entry)
}

/**
 * A planned column's datum in an index the law model plans (`plannedDatum`), or its fault: an exact field, which no key
 * holds (schema/representability.ts exactKeyFault), or a text of no byte bound.
 */
const plannedBound = (c: PlannedColumn): Result.Result<DatumBound, LawIndexFault> => {
	const exact = exactKeyFault(plannedText(c), plannedField(c).desc)
	if (exact !== undefined) {
		return Result.err(exact)
	}
	const datum = plannedDatum(c)
	return datum === undefined
		? Result.err({ kind: "unboundedText", field: plannedText(c) })
		: Result.ok(datum)
}

/**
 * Judges a UNIQUE the law model plans over `columns` by its B-tree entry (`plannedEntry`), `index` naming it and the
 * law that plans it (`judge`).
 */
const judgeEntry = (
	keys: KeyLedger,
	columns: NonEmptyReadonlyArray<PlannedColumn>,
	index: LawIndexSubject,
	loc: SourceLoc
): void => judge(keys, loc, index, mapNonEmpty(columns, plannedText), plannedEntry(columns))

/**
 * A UNIQUE the law model plans on `relation` over `columns`, its B-tree entry judged here (`judgeEntry`), `index`
 * naming it: the one constructor of every UNIQUE the model plans but a declared key's, which ownership judged
 * (`ownedUnique`), so no planned UNIQUE goes unjudged.
 */
const judgedUnique = (
	keys: KeyLedger,
	relation: RelationInfo | StoredDerivedRelation,
	columns: NonEmptyReadonlyArray<PlannedColumn>,
	index: LawIndexSubject,
	loc: SourceLoc
): NativePlan => {
	judgeEntry(keys, columns, index, loc)
	return { kind: "Unique", relation, columns }
}

/**
 * The UNIQUE of a declared scalar candidate key over `fields`, whose entry ownership judged (schema/own.ts ownKey), its
 * index led by the key's fields its relation's primary key does not hold (`keyedApart`): a UNIQUE's rows are one set
 * whatever its columns' order, and so led, no probe of the primary key binds the index's leading column.
 */
const ownedUnique = (
	relation: RelationInfo,
	fields: NonEmptyReadonlyArray<LawField>
): NativePlan => ({
	kind: "Unique",
	relation,
	columns: mapNonEmpty(keyedApart(relation, fields), fieldColumn)
})

/**
 * A candidate key's fields in the order its index holds them: first those its relation's primary key does not hold, in
 * declared order, then those it does, in declared order. A probe of the primary key binds every field of it by
 * equality, and PostgreSQL 19, with no plan advice pinning the probe's plan, costs an index whose leading run that probe
 * binds as a range of a row or so wherever the table is of unknown size or empty: btcostestimate's estimate of the
 * rows a non-unique match of a prefix finds clamps to 1, the primary key's unique match of every column is 1
 * (numIndexTuples = 1.0), the two paths tie within compare_path_costs_fuzzily's fuzz, and add_path keeps the index
 * made last, which reads every row its prefix holds and filters the rest (PUBLISH-REGRESS: Timeback's judge of
 * xml_slot fill in xml_slot_reference took the key (xml, extractor, start, name) over its primary key (xml, extractor,
 * place), 10,000 rows filtered a probe, 4.2M buffers at 20,000 references). Led by a field the probe does not bind, the
 * index serves the probe only by skipping its unbound leading columns, which btcostestimate costs at every index tuple
 * where the column holds no statistic and at a descent a distinct value where it does, never below the primary key's
 * one row (research/f-lockcut/law2 a1-order). A key every field of which the primary key holds keeps its declared order.
 */
const keyedApart = (
	relation: RelationInfo,
	fields: NonEmptyReadonlyArray<LawField>
): NonEmptyReadonlyArray<LawField> => {
	const primary = new Set(relation.primary.fields.map((f) => f.name))
	const apart = fields.filter((f) => !primary.has(f.name))
	return isNonEmpty(apart)
		? extendNonEmpty(
				apart,
				fields.filter((f) => primary.has(f.name))
			)
		: fields
}

/** A planned column as an index entry holds it: a field NOT NULL, and a drawn law column, which the host writes on every
 * row (physical/ddl/tables.ts); a generated law column possibly NULL, outside its selection. */
const entryColumn = (c: PlannedColumn, datum: DatumBound): EntryColumn => ({
	name: plannedText(c),
	datum,
	nullable: c.kind === "law" && c.column.kind !== "drawn"
})

/** A planned column with its datum, where its datum is bounded. */
interface BoundedColumn<C extends PlannedColumn> {
	readonly column: C
	readonly datum: DatumBound
}

/**
 * The most bytes a planned column's datum takes in an index the index engine creates, for every installation: its
 * field's datumBound (schema/representability.ts), as physical/indexes/engine.ts createIndex counts each key
 * (keyDatums), a set at the most codes a roster numbers, its holes included (bitsBytes); none for text of no bound. A
 * set is its roster's bit(n), n every code the installation has minted, which the law model does not hold and a later
 * installation grows, so plannedDatum's count at the roster's handles, the fewest codes it can have, is a bound from
 * below that only refuses an entry certainly past the limit. A reverse index is chosen to fit (`btreeRun`,
 * `plannedPeriodReverse`), so its run reads this bound from above: the index engine never refuses the run it picks.
 */
const createdDatum = (c: PlannedColumn): DatumBound | undefined => datumBound(plannedField(c).desc)

/** The columns of `columns` whose datum is bounded in an index the engine creates (`createdDatum`), in their order. */
const boundedColumns = <C extends PlannedColumn>(
	columns: ReadonlyArray<C>
): ReadonlyArray<BoundedColumn<C>> =>
	columns.flatMap((column) => {
		const datum = createdDatum(column)
		return datum === undefined ? [] : [{ column, datum }]
	})

/**
 * The columns of the B-tree a reverse probe over `columns` reads (`plannedReverse`): the longest leading run of the
 * columns whose datum is bounded, in their order, whose entry btreeEntry proves, its columns and its bytes; none where
 * no bounded column's entry is.
 */
const btreeRun = <C extends PlannedColumn>(
	columns: ReadonlyArray<C>
): NonEmptyReadonlyArray<C> | undefined => {
	const bounded = boundedColumns(columns)
	for (let n = bounded.length; n > 0; n--) {
		const run = bounded.slice(0, n)
		const [first, ...rest] = run
		if (first !== undefined && btreeEntry(run.map((b) => entryColumn(b.column, b.datum))).ok) {
			return [first.column, ...rest.map((b) => b.column)]
		}
	}
	return undefined
}

/**
 * Whether PostgreSQL has a hash operator class for a column's type, its domain's base: the type's "hashing" capability
 * (scalar/registry.ts), PostgreSQL's own answer for every type, a variant's where every field of every arm hashes, since
 * hash_record hashes each attribute by its own class.
 */
const hashable = (c: PlannedColumn): boolean => hasCapability(plannedField(c).type, "hashing")

/**
 * The index a containment's reverse probe reads over its referencing columns `columns`, which binds every one of them by
 * equality: an index over a leading run of them serves it, PostgreSQL rechecking the rest on the rows it finds, so the
 * width of a referencing column never refuses a containment. The probe is PostgreSQL's RI query (ri_triggers.c,
 * RI_FKey_noaction_del), which states the referencing columns' equalities alone: its run is of columns. A B-tree over the
 * longest leading run of the columns
 * whose datum is bounded, in their order, whose entry btreeEntry proves within BTMaxItemSize; where that run is empty,
 * a hash index on one hashable column, a field before a law column, whose entry is a 4-byte hash code (a text with no
 * byte bound is hashable, texteq under pg_c_utf8 being deterministic). Only referencing columns none of which a B-tree
 * entry holds and none of which hashes, wide sets and vectors and money, are refused, as UnrepresentableKey naming
 * `index` (`judge`), their index a hash on the first of them all the same, which the index engine creates unjudged.
 */
const plannedReverse = (
	keys: KeyLedger,
	columns: NonEmptyReadonlyArray<PlannedColumn>,
	index: LawIndexSubject,
	loc: SourceLoc
): PlannedReverse => {
	const run = btreeRun(columns)
	if (run !== undefined) {
		return { method: "btree", columns: run }
	}
	const hashed = [
		...columns.filter((c) => c.kind === "field"),
		...columns.filter((c) => c.kind === "law")
	].find(hashable)
	if (hashed !== undefined) {
		return { method: "hash", columns: [hashed] }
	}
	const [widest] = boundedColumns(columns)
	const fault =
		widest === undefined ? undefined : btreeEntry([entryColumn(widest.column, widest.datum)])
	if (fault === undefined || fault.ok) {
		defect(
			`a referencing column of ${lawIndexSubjectText(index)} a B-tree entry holds or a hash index hashes`
		)
	}
	judge(keys, loc, index, mapNonEmpty(columns, plannedText), fault)
	return { method: "hash", columns: [columns[0]] }
}

/**
 * The GiST index a PERIOD reference's reverse probe reads over its referencing scalars and then its range: the longest
 * leading run of the scalars whose datum is bounded, in their order, whose entry gistEntry proves with the range, its
 * columns and its bytes within a GiST entry's limit, a quarter of a page, else the range alone, which a GiST entry
 * always holds, or else is refused (`judge`) and planned all the same.
 */
const plannedPeriodReverse = (
	keys: KeyLedger,
	scalars: ReadonlyArray<PlannedColumn>,
	range: PlannedRangeColumn,
	index: LawIndexSubject,
	loc: SourceLoc
): PlannedReverse => {
	const rangeDatum = defined(
		createdDatum(range),
		`the bounded datum of the range of ${lawIndexSubjectText(index)}`
	)
	const rangeEntry = { field: plannedText(range), datum: rangeDatum }
	const bounded = boundedColumns(scalars)
	for (let n = bounded.length; n >= 0; n--) {
		const run = bounded.slice(0, n)
		const proved = gistEntry(
			run.map((b) => ({ field: plannedText(b.column), datum: b.datum })),
			rangeEntry
		)
		if (proved.ok) {
			return { method: "gist", scalars: run.map((b) => b.column), range }
		}
	}
	judge(keys, loc, index, [plannedText(range)], gistEntry([], rangeEntry))
	return { method: "gist", scalars: [], range }
}

/**
 * The GiST entry of a range key the law model plans, its scalar columns and then its range, proved within a GiST entry's limit for
 * every value its columns admit (schema/representability.ts gistEntry), or its fault: over an exact field or a text of
 * no byte bound, past INDEX_MAX_KEYS columns, over a column btree_gist has no operator class for, or over an entry past
 * that limit.
 */
const plannedGist = (
	scalars: ReadonlyArray<PlannedColumn>,
	range: PlannedRangeColumn
): Result.Result<GistEntryBytes, LawIndexFault> => {
	const datums: Array<{ readonly field: string; readonly datum: DatumBound }> = []
	for (const c of [...scalars, range]) {
		const datum = plannedBound(c)
		if (!datum.ok) {
			return datum
		}
		datums.push({ field: plannedText(c), datum: datum.value })
	}
	return gistEntry(datums.slice(0, -1), defined(datums.at(-1), "the range's datum"))
}

/** A side as a refusal names it: its relation, every row or those its selection selects, and its terms. */
const sideSubject = (side: ResolvedSide): SideSubject => ({
	relation: side.relation,
	rows: side.selection.conjuncts.length === 0 ? "every" : "selected",
	terms: mapNonEmpty(side.terms, termText)
})

/** A side's words in a refusal (`sideSubject`). */
const sideText = (side: ResolvedSide): string => sideSubjectText(sideSubject(side))

/** A law column as a planned native reads it. */
const lawColumn = (column: LawColumnPlan): PlannedColumn => ({ kind: "law", column })

/**
 * What a leaf of a generated CHECK's predicate names beyond its relation's fields: a law column of the relation at the
 * type of the values it holds, or a literal at its type.
 */
export type CheckLeaf =
	| { readonly kind: "law"; readonly column: LawColumnPlan; readonly type: ScalarType }
	| { readonly kind: "literal"; readonly literal: TypedLiteral; readonly type: ScalarType }

/**
 * A generated CHECK's predicate over one row of its relation: a predicate whose field leaves each name a field of the
 * relation, or one of `leaves`, by its name there. A leaf's name is never a field's.
 */
export interface CheckPredicate {
	readonly predicate: ExprDesc
	readonly leaves: ReadonlyMap<string, CheckLeaf>
}

/**
 * How a planned foreign key is deferred:
 * - `rule`: by the schema-wide rule, deferred on a cycle of the foreign keys that order a write's statements or into a
 *   replaceable target (laws/model/model.ts compileLaws);
 * - `cycle`: a family's owner axis, which its family's writes order, its members after their owner: deferred exactly
 *   when it lies on a cycle of the foreign keys that order a write's statements, which a law's key can close with it;
 * - `immediate`, `deferred`: as its family axis fixes it.
 */
export type ForeignKeyDeferral = "rule" | "cycle" | "immediate" | "deferred"

/**
 * How the law model discharges a rule over a query that lowers to foreign keys (analysis/theory/laws.ts RuleLowering):
 * by its foreign keys, as every installation and every login's runtime does, or by its deferred constraint triggers, as
 * the law oracle's conservative installation keeps it (program/install.ts conservativeInstallation).
 */
export type RuleDischarge = "native" | "triggers"

/** A table native as planned: the frozen TableNative kinds, with a law column still symbolic, a foreign key's deferral
 * still to decide, and a generated CHECK still to lower. */
export type NativePlan =
	| {
			readonly kind: "PrimaryKey"
			readonly relation: RelationInfo
			readonly columns: NonEmptyReadonlyArray<LawField>
			readonly named: Identity<"primaryKey">
	  }
	| {
			/**
			 * A UNIQUE, made by `judgedUnique`, its B-tree entry judged where it was planned, or by `ownedUnique`, a declared
			 * key's, judged by ownership; on a stored derived relation's table, a key over its fields (`storedKey`), which
			 * only the judge's phase A writes.
			 */
			readonly kind: "Unique"
			readonly relation: RelationInfo | StoredDerivedRelation
			readonly columns: NonEmptyReadonlyArray<PlannedColumn>
	  }
	| {
			readonly kind: "TableCheck"
			/** An authored relation's table, or a stored derived relation's, which only the judge's phase A writes. */
			readonly relation: RelationInfo | StoredDerivedRelation
			readonly name: DeclaredName
			readonly named: Identity<"check">
			/** The predicate as the check states it, which specialization lowers over the relation's row. */
			readonly predicate: ExprDesc
	  }
	| {
			/** One CHECK a law generates on `relation`: the conjunction of every row condition it states there. */
			readonly kind: "GeneratedCheck"
			readonly relation: RelationInfo
			readonly check: CheckPredicate
	  }
	| {
			/** A containment into a closed side (`#intoClosed`), its source's selection still to lower over its row. */
			readonly kind: "ClosedCheck"
			readonly relation: RelationInfo
			readonly target: ClosedTheoryRelation
			readonly side: CellSide<TypedLiteral>
			readonly keyPairs: NonEmptyReadonlyArray<NativePair<PlannedColumn, LawField>>
			readonly payloadPairs: ReadonlyArray<NativePair<PlannedColumn, LawField>>
			readonly guard: ReadonlyArray<ResolvedConjunct>
	  }
	| {
			readonly kind: "ForeignKey"
			readonly relation: RelationInfo
			readonly target: RelationInfo
			readonly pairs: NonEmptyReadonlyArray<NativePair<PlannedColumn, PlannedColumn>>
			readonly deferral: ForeignKeyDeferral
			/**
			 * The laws it discharges, the reported one first: a family axis's pairs state several (its former's and every
			 * containment that rides it), any other foreign key the one law that plans it.
			 */
			readonly laws: NonEmptyReadonlyArray<LawId>
			/** The index its reverse probe reads on its referencing side, where a write changes its target (`Reversed`). */
			readonly reverse: ReverseProbe
	  }
	| { readonly kind: "LawColumn"; readonly column: LawColumnPlan }
	| {
			readonly kind: "WithoutOverlaps"
			readonly relation: RelationInfo
			readonly key: PlannedRangeKey
	  }
	| {
			readonly kind: "PeriodForeignKey"
			readonly relation: RelationInfo
			readonly target: RelationInfo
			readonly pairs: NonEmptyReadonlyArray<NativePair<PlannedColumn, PlannedColumn>>
			readonly range: NativePair<PlannedRangeColumn, PlannedRangeColumn>
			/** The GiST index its reverse probe reads on its referencing side, where a write changes its target
			 * (`Reversed`). */
			readonly reverse: ReverseProbe
	  }

/**
 * A foreign key, plain or PERIOD, with its reverse probe (`ReverseProbe`). Before a referenced row is deleted or its key
 * updated, PostgreSQL's RI trigger (ri_triggers.c, RI_FKey_noaction_del) probes the referencing relation for a row that
 * still references it, `SELECT 1 FROM ONLY <relation> x WHERE $1 = <column> AND ... FOR KEY SHARE OF x`, once per
 * referenced row; with no index the referencing columns lead, each probe reads every row a shorter prefix selects, the
 * whole relation or a family's every member, so a statement deleting n rows reads n times as many. The law model
 * installs the index wherever a write changes the target and the referencing relation is an ordinary one
 * (`reverseIndexOf`); the index engine serves the probe by it (physical/indexes/engine.ts reverseRequests): by an index
 * whose leading columns are the referencing ones, or by a unique one all of whose columns are among them, or else
 * creates the index.
 */
export type Reversed = Extract<NativePlan, { readonly kind: "ForeignKey" | "PeriodForeignKey" }>

/**
 * A foreign key's reverse probe, decided by its target (law.ts RelationInfo `mutable`, the premise `targetChanges`
 * decides a containment's discharge by): into a target a write changes, the index its probe reads on its referencing
 * side; into one no write changes, none, since no write deletes or re-keys a row of it (a closed relation's facts are
 * inserted, never changed or deleted), so its RI trigger never probes the referencing side at a write, and PostgreSQL
 * checks the key only at a source row's insert or update, by its direct probe of the referenced key's index
 * (ri_FastPathCheck). An index drafted there served no write and was one more index a key read of the referencing
 * relation could be planned by where no advice pins its plan (qti-pie's xml_slot, whose reverse index over (slots,
 * extractor, xml) a read of its primary key's (xml, extractor) range was skip-scanned through). A migration's statement
 * under a lifted guard (physical/ddl/immutable.ts GuardLift), a data step's, a custom migration's or a Structure's,
 * that deletes or re-keys an unchanging target's rows meets the RI query planned over the referencing relation's own
 * indexes, once, at that migration.
 */
export type ReverseProbe =
	| { readonly target: "unchanging" }
	| { readonly target: "changing"; readonly index: PlannedReverse }

/** The reverse probe of a foreign key into `target`, its index planned by `plan` only where a write changes it. */
const reverseProbe = (target: RelationInfo, plan: () => PlannedReverse): ReverseProbe =>
	target.mutable ? { target: "changing", index: plan() } : { target: "unchanging" }

/** A foreign key's reverse index as the native the law model installs on its referencing relation (`reverseIndexOf`). */
export type ReverseIndexPlan = {
	readonly kind: "ReverseIndex"
	readonly relation: RelationInfo
} & PlannedReverse

/** The reverse index a foreign key carries into a target a write changes, as the native the law model installs on its
 * referencing relation: none into one no write changes (`ReverseProbe`). */
export const reverseIndexOf = (fk: Reversed): ReadonlyArray<ReverseIndexPlan> =>
	fk.reverse.target === "changing"
		? [{ kind: "ReverseIndex", relation: fk.relation, ...fk.reverse.index }]
		: []

/**
 * The index of a reverse probe as planned (ir/law.ts ReverseIndexOn): a B-tree's over a run of its columns, or a GiST's
 * over a run of its scalar columns and then its range, chosen to fit its limit, or a hash index's, whose entry is a
 * 4-byte hash code (`plannedReverse`, `plannedPeriodReverse`).
 */
export type PlannedReverse =
	| { readonly method: "btree"; readonly columns: NonEmptyReadonlyArray<PlannedColumn> }
	| {
			readonly method: "gist"
			readonly scalars: ReadonlyArray<PlannedColumn>
			readonly range: PlannedRangeColumn
	  }
	| { readonly method: "hash"; readonly columns: readonly [PlannedColumn] }

/**
 * A range key as planned (ir/law.ts RangeKeySpec): a primary key's or a declared candidate key's, as the native holds
 * it, over its own fields; or a key over a projected side's, its columns law columns where it is over a selected side,
 * which has no identity of its own: the naming door names it by its columns.
 */
export type PlannedRangeKey =
	| Extract<RangeKeySpec, { readonly kind: "primary" | "candidate" }>
	| {
			readonly kind: "projected"
			readonly scalars: ReadonlyArray<PlannedColumn>
			readonly range: PlannedRangeColumn
	  }

/** The law column natives a list of planned columns reads, each once. */
const lawColumns = (columns: ReadonlyArray<PlannedColumn>): ReadonlyArray<NativePlan> =>
	columns.flatMap((c): ReadonlyArray<NativePlan> =>
		c.kind === "law" ? [...dependencies(c.column), { kind: "LawColumn", column: c.column }] : []
	)

/** The law columns a law column's value reads, which must stand beside it: a counted predecessor reads its index. */
const dependencies = (column: LawColumnPlan): ReadonlyArray<NativePlan> =>
	column.kind === "indexPred" ? [{ kind: "LawColumn", column: column.index }] : []

/**
 * The columns a side lowers to, one per term (§ partial projections): its guarded term (`guardTerm`) under its
 * selection, and every other term over every row. A field term over every row is its field; the guarded term of a
 * selected side, and every pred term, is a law column generated `CASE WHEN φ THEN t END` (pred(x)'s own guard x > 0
 * beside φ), null wherever the side reads no tuple. One guarded column per side is exact: UNIQUE NULLS DISTINCT and
 * MATCH SIMPLE both pass over a row with any null column, so a key over the columns holds apart only the rows the side
 * reads and a reference from them references only from those, whichever of them is null there; every other term is its
 * field's own column or the one law column of its pred, which every side shares. So a relation holds one generated
 * column per selection its sides read, never one per term, and a write computes each selection once per row where it
 * would compute it once per term.
 */
const sideColumns = (side: ResolvedSide): NonEmptyReadonlyArray<SideColumn> =>
	mapNonEmpty(side.terms, sideColumnOf(side))

/** The column a term of a side lowers to (`sideColumns`), a field of type `F`'s or the law column of the term. */
type TermColumnOf = <F extends LawField>(
	term: TermDesc & { readonly column: F }
) => FieldColumn<F> | TermLawColumn<F>

/**
 * A foreign key's column pairs: each source column with the target column at its position, as a reference's sides pair
 * term by term and an axis's bases column by column. Columns of two lengths pair nothing: a defect of the plan that
 * built them.
 */
const pairColumns = (
	source: NonEmptyReadonlyArray<PlannedColumn>,
	target: NonEmptyReadonlyArray<PlannedColumn>,
	what: string
): NonEmptyReadonlyArray<NativePair<PlannedColumn, PlannedColumn>> => {
	if (source.length !== target.length) {
		defect(
			`${what}, whose ${source.length} source columns pair one to one with its target's ${target.length}`
		)
	}
	return mapNonEmpty(source, (c, i) => ({ source: c, target: defined(target[i], what) }))
}

/** The column each term of `side` lowers to (`sideColumns`), its guard chosen once. */
const sideColumnOf = (side: ResolvedSide): TermColumnOf => {
	const relation = tableOf(side.rel)
	const selected = selectionOf(relation, side)
	return (term) => termColumn(relation, term, selected(term))
}

/**
 * The selection each term of the side `side` of `relation` lowers under (`sideColumnOf`, `keyColumn`): its guarded
 * term's, the one `guardTerm` picks, its stated selection (`statedSelection`), and every other term's every row.
 */
const selectionOf = (
	relation: RelationInfo,
	side: TargetKey
): ((term: Pick<ResolvedTerm, "kind" | "column">) => ResolvedSelection) => {
	const guarded = guardTerm(relation, side.terms)
	const stated = statedSelection(side)
	return (term) =>
		term.kind === guarded.kind && term.column === guarded.column ? stated : everyRow
}

/**
 * The conjuncts of a side's selection its guarded term states (`sideColumnOf`, `keyColumn`): every conjunct but one a
 * pred term of the side states as its own guard, x above zero (scalar/natural.ts predTerm). That term's column is NULL
 * exactly where its guard fails, so a row outside the conjunct holds NULL among the side's columns already, and every
 * native over them passes it (MATCH SIMPLE, UNIQUE NULLS DISTINCT): the rows the side's columns hold whole are the
 * rest of its selection's and the pred terms' guards', its own. A selection no conjunct of which is left guards no term,
 * so it needs no law column of its own.
 */
const statedSelection = (side: TargetKey): ResolvedSelection => {
	const guarded = new Set<string>(
		side.terms.flatMap((t) =>
			t.kind === "pred"
				? guardedTerm(t, t.column.type).guard.map((g) => ownedText(g, withoutSourceLocs))
				: []
		)
	)
	return { conjuncts: side.selection.conjuncts.filter((c) => !guarded.has(c.text)) }
}

/**
 * The term a side of `relation` guards by its selection (`sideColumns`): the one over its earliest field, the primary
 * key's fields first in key order and every other field after them in field order, a field term before pred of that
 * field. So two sides of one selection over one set of terms, in whatever order, lower to one set of columns, and the
 * sides of one selection that share a primary key field, as a family's group and the keys and references over it do,
 * share that field's one generated column.
 */
const guardTerm = (
	relation: RelationInfo,
	terms: NonEmptyReadonlyArray<ResolvedTerm>
): ResolvedTerm => {
	const keyed = relation.primary.fields.length
	const rank = (t: ResolvedTerm): number => {
		const inKey = relation.primary.fields.findIndex((f) => f.name === t.column.name)
		return (inKey === -1 ? keyed + t.column.position : inKey) * 2 + (t.kind === "pred" ? 1 : 0)
	}
	return terms.reduce((held, t) => (rank(t) < rank(held) ? t : held))
}

/** The column the side `key` of `relation` lowers its term over `field` to (`sideColumns`): its guarded term's under
 * its stated selection, any other field's its own (`selectionOf`). */
const keyColumn = (relation: RelationInfo, key: TargetKey, field: LawField): SideColumn => {
	const term = { kind: "field", field: field.name, column: field } as const
	return termColumn(relation, term, selectionOf(relation, key)(term))
}

/** One term of a side over `relation` under `selection` as a column (`sideColumns`). */
const termColumn = <F extends LawField>(
	relation: RelationInfo,
	term: TermDesc & { readonly column: F },
	selection: ResolvedSelection
): FieldColumn<F> | TermLawColumn<F> =>
	term.kind === "field" && selection.conjuncts.length === 0
		? fieldColumn(term.column)
		: { kind: "law", column: { kind: "term", relation, term, selection } }

/**
 * `r` as the ordinary relation a native object is installed on. `plan` routes every law over a closed relation alone to
 * the migration (`migrationPlan`) and every containment into one to its roster's domain (`rosterPlan`) or a ClosedCheck
 * on its open source (`#intoClosed`) before it plans any other object, and the theory admits no family over a closed relation, so a closed relation here
 * is a defect.
 */
const tableOf = (r: TheoryRelation): RelationInfo => {
	switch (r.kind) {
		case "closed":
			defect(`an object of an ordinary relation; ${r.name} is closed, which plan routes elsewhere`)
		case "stored":
			defect(
				`an object of an ordinary relation; ${r.name} is a stored derived relation, whose keys plan routes to storedKey and whose containments the theory judges as rules`
			)
		case "relation":
			return r
	}
}

/**
 * The native object of a key over a stored derived relation's scalar fields (LawDetail storedKey): a UNIQUE over its
 * fields on the table its relation is installed as, which only the judge's phase A writes, so the key refuses at the
 * upkeep's insert of a second fact at one key, 23505 under the key law's constraint, and is never a rule (d11-design
 * §3.2). Its fields hold no key the relation's definition proves: such a key is no law (analysis/theory/laws.ts `#key`),
 * and its table holds an index of it already. The theory refused a key over a selection, a term or a range of a stored
 * derived relation (laws.ts projectedKeyDetail), so its fields are its columns.
 */
const storedKey = (
	keys: KeyLedger,
	d: Extract<LawDetail, { readonly kind: "storedKey" }>,
	loc: SourceLoc
): NativePlan =>
	judgedUnique(
		keys,
		d.rel,
		mapNonEmpty(d.fields, (field): PlannedColumn => ({ kind: "field", field })),
		{ kind: "key", side: sideSubject(d.side) },
		loc
	)

/** A primary key's native object as planned: a PRIMARY KEY, or a primary key WITHOUT OVERLAPS. */
export type PrimaryKeyPlan =
	| Extract<NativePlan, { readonly kind: "PrimaryKey" }>
	| (Extract<NativePlan, { readonly kind: "WithoutOverlaps" }> & {
			readonly key: Extract<RangeKeySpec, { readonly kind: "primary" }>
	  })

/**
 * The native object of the primary key `key` of `r`: a PRIMARY KEY over a scalar key, or its range field last WITHOUT
 * OVERLAPS. Ownership judged its entry (schema/own.ts ownKey): a primary key whose only field is a range, which has no
 * native lowering, PostgreSQL's PRIMARY KEY needing a column before WITHOUT OVERLAPS (42601) and an exclusion
 * constraint being no primary key, it refused (KeyFault `rangeAlone`), and it stands as a scalar key (ir/law.ts
 * primaryShapeOf), planned a PRIMARY KEY over the range all the same, so the compile goes on to meet every other
 * unrepresentable key.
 */
export const primaryKeyPlan = (r: RelationInfo, key: RelationInfo["primary"]): PrimaryKeyPlan =>
	key.kind === "scalar"
		? { kind: "PrimaryKey", relation: r, columns: key.fields, named: key.named }
		: {
				kind: "WithoutOverlaps",
				relation: r,
				key: {
					kind: "primary",
					scalars: mapNonEmpty(key.scalars, (f) => fieldColumn(f)),
					range: fieldColumn(key.range),
					named: key.named
				}
			}

/**
 * A law's plan, by where it is discharged: for a law that reads closed relations alone, once by PostgreSQL in the
 * migration that installs them, as its violation query over their rows, so it installs nothing (`migration`); for a
 * containment of a lone closed-id field into its own roster's unselected id, by the roster's domain, which types the
 * field and is installed per roster whatever laws there are, so it installs nothing either (`roster`); for a declared
 * domain, by its domain, which no table holds (`domain`); else by what the installation installs of it (`installed`): its native objects, which hold it at every write, and its rules,
 * each judged at every COMMIT as it states (PlannedRule) and once by the law's violation query in the migration that
 * adds it, a rule over a query or a containment the law model discharges to its probes (`ContainmentDischarge`), each
 * part of the law its own rule, named for the refusals it raises.
 */
export type LawPlan =
	| {
			readonly discharge: "migration" | "roster"
			readonly law: TheoryLaw
			readonly natives: readonly []
			readonly rules: readonly []
	  }
	| {
			readonly discharge: "domain"
			readonly law: TheoryLaw
			readonly domain: OwnedDeclaredDomain
			readonly natives: readonly []
			readonly rules: readonly []
	  }
	| {
			readonly discharge: "installed"
			readonly law: TheoryLaw
			readonly natives: ReadonlyArray<NativePlan>
			readonly rules: ReadonlyArray<PlannedRule>
	  }
	| {
			/**
			 * A law another law's own object or rule refuses every state breaking it of (`ImpliedBy`), so it installs no
			 * object and no rule of its own, only `natives`, the CHECKs of its own no rule holds (a riding copy's base
			 * pins): its law joins what `by` names (laws/model/model.ts), so a state breaking it is refused under it.
			 */
			readonly discharge: "implied"
			readonly law: TheoryLaw
			readonly by: ImpliedBy
			readonly natives: ReadonlyArray<NativePlan>
			readonly rules: readonly []
	  }

/**
 * What discharges an implied law (LawPlan `implied`): the UNIQUE or primary key of the key law `law`, which implies a key
 * over a projected side (`impliedKeysOf`); or the rule of the family law `law` at `part`, a judged axis's, whose probes
 * state every pair a containment riding that axis carries (`Riders`).
 */
export type ImpliedBy =
	| { readonly kind: "key"; readonly law: LawId }
	| { readonly kind: "rule"; readonly law: LawId; readonly part: RulePart }

/**
 * One rule of a law's plan, judged at every COMMIT: the rule (analysis/theory/query.ts QueryRule), where it is held
 * (RuleHolder), and the part of the law it judges (core/identity.ts RulePart), which its name, its triggers' on each
 * table it reads and the constraint its refusals name, is minted from with the law (identity.lawTrigger).
 */
export interface PlannedRule {
	readonly rule: QueryRule
	readonly holder: RuleHolder
	readonly part: RulePart
}

/**
 * Where a law judged at COMMIT is held, each the same probes of the same rule (analysis/theory/query.ts probe), so its
 * verdict is the same either way:
 *
 * - `judge`: by the set judge (physical/ddl/rules.ts addRules), which captures the rows each statement writes of every
 *   table the rule reads into the transaction's log and reads them all at COMMIT, a fixed entry each transaction pays
 *   once (its log's slot and its claims), whatever it wrote, for one read of each delta however many rows it holds;
 * - `rows`: a containment of field terms into a target a write changes (`targetChanges`), by its own deferred
 *   constraint trigger on each table it reads (physical/ddl/rules.ts addRowProbes), queued for each row an event of the
 *   table touched and run at COMMIT over that row alone, its probe one advised keyed read of the other side, the
 *   transaction no entry: the foreign key it replaces paid one direct probe per row and the judge's entry was dearer
 *   than the write (a 1-row insert of a Child under a mutable Parent: 39 pages and 6 tuples written judged, against the
 *   foreign key's 16 and 1);
 * - `probes`: a plain containment into a target no write changes, by its own triggers on its source (physical/ddl/rules.ts
 *   addStatementProbes), the transaction no entry. Its source's rows are probed by a trigger FOR EACH STATEMENT reading
 *   the statement's rows (its transition table), its target read once at each distinct key they name and locked at none
 *   (lower/optimize/dedup/policy.ts placementTarget), at the statement's end: a key found there is met for good, the
 *   target closed, its guards refusing every UPDATE, DELETE and TRUNCATE (physical/ddl/immutable.ts); a key missing is
 *   refused there where `timing` is immediate, and where it is deferred its rows are parked (one row of an UNLOGGED table
 *   of the law's, inserted and deleted at once, whose deferred constraint trigger probes the rows still standing again at
 *   COMMIT). Where the foreign key it replaces probed and locked its target once per row (ri_triggers.c
 *   ri_FastPathCheck, LockTupleKeyShare): 4,000 rows at one key, 4,000 descents and, under two writers, a MultiXact;
 *   here one descent and no lock (test/pg/laws/distinct-probes).
 */
export type RuleHolder =
	| { readonly kind: "judge" }
	| { readonly kind: "rows" }
	| { readonly kind: "probes"; readonly timing: ProbeTiming }

/**
 * When a law its probes hold (RuleHolder `probes`) refuses a key its source names and its target lacks: as a foreign
 * key's deferral (ForeignKeyDeferral), by the schema-wide rule, immediate but on a cycle of the references that order a
 * write's statements or into a replaceable target (laws/model/model.ts compileLaws), or deferred to COMMIT.
 */
export type ProbeTiming = "rule" | "deferred"

/** The set judge (RuleHolder `judge`). */
const judgeHolder: RuleHolder = Object.freeze({ kind: "judge" })

/** Its own row triggers (RuleHolder `rows`). */
const rowsHolder: RuleHolder = Object.freeze({ kind: "rows" })

/** A law that reads closed relations alone, discharged by the migration: no native, no rule. */
const migrationPlan = (law: TheoryLaw): LawPlan => ({
	discharge: "migration",
	law,
	natives: [],
	rules: []
})

/** A containment its source's roster domains discharge (`rosterDischarges`, or a closed side holding every combination
 * of their handles, `#intoClosed`): no native, no rule. */
const rosterPlan = (law: TheoryLaw): LawPlan => ({
	discharge: "roster",
	law,
	natives: [],
	rules: []
})

/** A law `by` discharges (`ImpliedBy`), beside `natives`, the CHECKs of its own no rule holds. */
const impliedPlan = (
	law: TheoryLaw,
	by: ImpliedBy,
	natives: ReadonlyArray<NativePlan>
): LawPlan => ({
	discharge: "implied",
	law,
	by,
	natives,
	rules: []
})

/** A law held by its native objects `natives` alone. */
const nativePlan = (law: TheoryLaw, natives: ReadonlyArray<NativePlan>): LawPlan => ({
	discharge: "installed",
	law,
	natives,
	rules: []
})

/** A law judged at every COMMIT as `rule` states it, held as `holder` says, the law's one rule, beside `natives`, the
 * CHECKs of its own no rule holds (a riding copy's base pins). */
const judgedPlan = (
	law: TheoryLaw,
	rule: QueryRule,
	holder: RuleHolder,
	natives: ReadonlyArray<NativePlan>
): LawPlan => ({
	discharge: "installed",
	law,
	natives,
	rules: [{ rule, holder, part: { kind: "law" } }]
})

/** A containment law's detail. */
type ContainmentDetail = Extract<TheoryLaw["detail"], { readonly kind: "containment" }>

/**
 * How the law model discharges a scalar containment between sides of ordinary relations that rides no family axis,
 * decided once when the schema compiles (`containmentDischarge`), the law itself the same either way, its identity,
 * its evidence and its violation query the theory's:
 *
 * - `native`: at every write, by its foreign key (`#scalarContainment`), the UNIQUE it references, the reverse index
 *   over its source's columns, and the law columns either side lowers to;
 * - `judged`: at every COMMIT, by its probes of the rows a transaction wrote or its violation read over the units it
 *   wrote (analysis/theory/unit.ts wholeRule), held as `holder` says (RuleHolder), installing nothing on either relation
 *   but what holds it.
 */
type ContainmentDischarge =
	| { readonly kind: "native"; readonly target: "unchanging" }
	| { readonly kind: "native"; readonly target: "changing"; readonly unjudged: Unjudged }
	| { readonly kind: "judged"; readonly rule: QueryRule; readonly holder: RuleHolder }

/**
 * What the rows holder's probes cannot yet read of a containment into a target a write changes (`targetDischarge`),
 * which therefore stays its foreign key, PostgreSQL's RESTRICT check at each write that changes the target its RI query
 * the server plans (`targetChanges`), against FOREIGN-KEYS F1 (docs/open-work.md FK-MUTABLE-TARGETS): a PERIOD
 * coverage (`coverage`), which needs a coverage rule kind; a pred term (`pred`), which a probe can bind at its target's
 * natural only as a total value, `x - 1` being an exact integer that casts to natural only where x is above zero, so it
 * needs the probes to read the term at its stored law column ‹p›; and a family axis over law columns (`lawColumns`), a
 * predecessor's or last axis's ‹p›, ‹s› and ‹pn›, or an owner axis carrying a fold's hidden accumulator, which need the
 * probes to read a law column as a stored column. Each arm closes as the judge reads it, and with the last the type
 * goes.
 */
type Unjudged = "coverage" | "pred" | "lawColumns"

/** A containment into a target no write changes: its foreign key, which PostgreSQL checks only at a source row's
 * write, by its direct probe of the referenced key's index. */
const unchangingNative: ContainmentDischarge = Object.freeze({
	kind: "native",
	target: "unchanging"
})

/** A containment the probes cannot yet read into a target a write changes (`Unjudged`): its foreign key. */
const unjudgedNative = (unjudged: Unjudged): ContainmentDischarge => ({
	kind: "native",
	target: "changing",
	unjudged
})

/**
 * A side of a containment law as the rule judge's probes read it (query.ts RuleSide): its stored relation's one arm,
 * its variables under `prefix`, apart from the other side's.
 */
const probedSideOf = (side: LawSide, prefix: string, loc: SourceLoc): RuleSide => ({
	...side,
	arms: [storedSideArm(side.relation, side.terms, side.selection, prefix, loc)]
})

/** Whether a containment law's side reads a mutable relation, whose rows change in place (`containmentDischarge`). */
const mutableSide = (side: ResolvedSide): boolean =>
	side.rel.kind === "relation" && side.rel.mutable

/** A containment law's sides read no definition: each is a stored relation's, by its name. */
const storedSides = (relation: string): RelationReading => ({ kind: "installed", name: relation })

/** A containment law's sides import no query. */
const importsNone: StoredImports = () => undefined

/** A side of a containment law as the violation query of a rule over a query reads it (query.ts LawSide). */
const lawSideOf = (side: ResolvedSide): LawSide => ({
	relation: side.relation,
	terms: mapNonEmpty(side.terms, (t) => ({ kind: t.kind, field: t.field })),
	selection: { conjuncts: side.selection.conjuncts.map((c) => c.predicate) },
	heading: mapNonEmpty(side.rel.heading, (f) => f.name)
})

/**
 * Whether a predicate reads alike in a query and in a generated column: a field, a literal, a closed relation's
 * constants at such terms, and comparisons, ranges and literal lists of them under and, or and not. A predicate that
 * computes, casts or branches may not: a query refuses some a generated column admits, such as a pattern's match over
 * a text no pattern bounds (check/checker.ts), and a generated column some a query admits, such as an IEEE 754
 * rounding.
 */
const readsAlike = (e: ExprDesc): boolean => {
	switch (e.kind) {
		case "field":
		case "literal":
			return true
		case "compare":
			return readsAlike(e.left) && readsAlike(e.right)
		case "between":
			return readsAlike(e.arg) && readsAlike(e.low) && readsAlike(e.high)
		case "in":
		case "not":
			return readsAlike(e.arg)
		case "and":
		case "or":
		case "closedAt":
		case "closedRow":
		case "closedHas":
			return e.args.every(readsAlike)
		case "var":
		case "value":
		case "parent":
		case "param":
		case "compute":
		case "cast":
		case "base":
		case "retype":
		case "guarded":
		case "cond":
		case "cases":
		case "variant":
		case "when":
		case "allen":
		case "pointIn":
		case "absent":
		case "exists":
		case "call":
			return false
	}
}

/** Whether a containment is plain, neither side selected: its foreign key references its target's own fields and
 * adds no law column to either relation. */
const isPlain = (d: ContainmentDetail): boolean =>
	d.from.selection.conjuncts.length === 0 && d.to.selection.conjuncts.length === 0

/** Whether every term of a side is a field and every conjunct of its selection reads alike in a query and in a
 * generated column (`readsAlike`). */
const sideReadsAlike = (side: ResolvedSide): boolean =>
	side.terms.every((t) => t.kind === "field") &&
	side.selection.conjuncts.every((c) => readsAlike(c.predicate))

/**
 * Whether a containment's target side can lose, after a source row met it, the fact the row met: some served write
 * deletes a row of its relation or changes in place a field the side reads, as every write of a mutable relation
 * (law.ts RelationInfo `mutable`) but an insert may, and no write of an immutable one does: a closed member copies
 * only a closed owner's columns (`#ownerCopies`). A foreign key into such a target runs PostgreSQL's own RESTRICT
 * check at each such write, the referencing rows read by a query its RI code plans and names `x`, which no advice
 * grizzle carries can name, so its plan, and its pages, are the planner's in every statistics state (a counted-empty
 * table's 10,463 buffers for a read whose bound is 2). A target no write changes meets its foreign key only at a source
 * row's insert or update, PostgreSQL 19's direct probe of the referenced key's index (ri_FastPathCheck), which no
 * planner chooses.
 */
const targetChanges = (to: ResolvedSide): boolean => to.rel.kind === "relation" && to.rel.mutable

/**
 * The discharge of the scalar containment `d`, the detail of `law` (`ContainmentDischarge`), from what the schema
 * states, in order:
 *
 * - a coverage, a pairing of ranges, is its PERIOD foreign key (`#coverage`): into a target a write changes as what the
 *   probes cannot yet read (`targetDischarge`, Unjudged `coverage`), and into any other as PostgreSQL checks it there;
 * - into a target a write changes, a containment with a pred term is its foreign key, what the probes cannot yet read
 *   named (`targetDischarge`, Unjudged `pred`);
 * - any other containment into a target a write changes (`targetChanges`), its terms fields and its sides selected by
 *   any predicate, a computed one's too, is held by its own row triggers (RuleHolder `rows`), by its probes
 *   (`probedSideOf`), wherever its sides lie, each probe reading a selection at the probed row as the violation query
 *   does, where a foreign key read it at the law columns its generated columns computed: at COMMIT each row a
 *   transaction inserted into its source, or updated at a
 *   column the side reads, probes its target at that row's fields, through the index the target's columns lead, and
 *   each row it deleted of its target, or updated at a column the side reads, probes its source at the lost row's
 *   fields, through the source's index over its referencing columns, and its target again there, so a row deleted and
 *   inserted again at its key leaves its sources met. Each probe is one advised read of one index at the written row's
 *   keys, Laws 1-3's and the page budget's like every statement of the judge, where the foreign key's RESTRICT check
 *   was PostgreSQL's planned RI query (metis's Test, referenced by 20 containments: a delete read 7,006 buffers counted
 *   empty against a bound of 100). No column, UNIQUE or foreign key of the containment is installed: a target no key
 *   holds apart is probed through the index its columns lead, as any read is. A probe of a mutable side reads its side
 *   alone, which is exact for a containment: each side is one relation's one arm, and an update of a column the side
 *   reads, its selection's among them, is a loss of the row's old image there, so a row moved out of a side by an
 *   update in place is a loss there;
 * - a plain containment (`isPlain`) into a target a key holds apart (`keyHolds`), at a declared key's fields or a
 *   superkey's, no write changing its target, is held by its probes (RuleHolder `probes`), timed as its foreign key
 *   would be (`stated`): its source's rows probed once per statement at each distinct key they name, the target read
 *   through that key's index and locked at none, a closed target losing no row (its guards refuse every UPDATE, DELETE
 *   and TRUNCATE), so a key met at a statement's end is met at every later one. It refuses exactly the states the law's
 *   violation query finds broken, at the statement where it is immediate and at COMMIT where it is deferred
 *   (test/pg/laws/plain-native), where the foreign key it replaces probed and locked its target once per source row
 *   (test/pg/laws/distinct-probes). It adds no law column and no UNIQUE, and its existence evidence, which every
 *   evidence catalog reads (catalog.ts existenceConstraints), holds at every statement where it is immediate and at a
 *   committed snapshot where it is deferred;
 * - into a target no write changes, a containment with a pred term, or a side whose selection computes, casts or
 *   branches (`readsAlike`), is native: its law columns compute the term or the selection in a generated column, where
 *   a judged query would negate the
 *   target at a computed value, which the checker refuses, or evaluate the selection at a query's site, which may
 *   refuse it;
 * - any other containment of field terms, one with a selected side or into a target no key holds apart, is the rule
 *   judge's where its violation query is unit-local, both sides joined within one unit, and every relation it reads
 *   immutable or all of them in one declared unit (unit.ts wholeRule, whose admission it is), its law columns, their
 *   UNIQUE and their index gone with its key, and native where it is not, which `#reference` refuses into a target no
 *   key holds: no UNIQUE the law model may add holds it apart. Over immutable relations the judge reads it by its
 *   probes, key by key. Read whole, every source row of each unit written was read and the target joined beside it at
 *   the unit's key alone, the rest of its fields a filter of the pairs: LC-WRITERS' outline within its standard's
 *   children, 280,000 rows of one unit, compared with every one of 280,000 at each COMMIT (23 minutes). Over a mutable
 *   source it is read whole (unit.ts wholeRule), under its unit's exclusive borrow (test/pg/laws/rule-open-unit).
 */
const containmentDischarge = (
	law: TheoryLaw,
	d: ContainmentDetail,
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	relations: ReadonlyMap<string, TheoryRelation>,
	facts: RegionFacts,
	timing: ProbeTiming
): ContainmentDischarge => {
	const changing = targetDischarge(law, d)
	if (changing !== undefined) {
		return changing
	}
	if (d.pairing.kind === "range") {
		return unchangingNative
	}
	const stated: RuleLaw<LawSide> = {
		kind: "contained",
		from: lawSideOf(d.from),
		to: lawSideOf(d.to)
	}
	if (!(sideReadsAlike(d.from) && sideReadsAlike(d.to))) {
		return unchangingNative
	}
	if (isPlain(d) && keyHolds(projected, d.to)) {
		return { kind: "judged", rule: probedRuleOf(law, d), holder: { kind: "probes", timing } }
	}
	const whole = wholeRule(
		stated,
		violationQuery(stated, liveReading(storedSides, importsNone), law.loc),
		relations,
		facts,
		law.loc
	)
	if (whole === undefined) {
		return unchangingNative
	}
	return mutableSide(d.from)
		? { kind: "judged", rule: whole, holder: judgeHolder }
		: { kind: "judged", rule: probedRuleOf(law, d), holder: judgeHolder }
}

/** The rule the probes of the containment `d`, a law of `law`, judge it by: its sides as the probes read them. */
const probedRuleOf = (law: TheoryLaw, d: ContainmentDetail): QueryRule => ({
	kind: "contained",
	from: probedSideOf(lawSideOf(d.from), "from.", law.loc),
	to: probedSideOf(lawSideOf(d.to), "to.", law.loc)
})

/**
 * The first rung of a containment's discharge (`containmentDischarge`), the one every containment meets, a family's
 * axis among them: into a target a write changes (`targetChanges`), a scalar containment is held by its own row
 * triggers' probes (RuleHolder `rows`), its terms fields and its sides selected by any predicate, and a coverage or a
 * containment with a pred term is its foreign key, what the probes cannot yet read of it named (`Unjudged`). None into
 * an unchanging target, whose foreign key
 * PostgreSQL checks only by its direct probe of a source row's write.
 */
const targetDischarge = (
	law: TheoryLaw,
	d: ContainmentDetail
): ContainmentDischarge | undefined => {
	if (!targetChanges(d.to)) {
		return undefined
	}
	return d.pairing.kind === "range"
		? unjudgedNative("coverage")
		: [...d.from.terms, ...d.to.terms].some((t) => t.kind === "pred")
			? unjudgedNative("pred")
			: { kind: "judged", rule: probedRuleOf(law, d), holder: rowsHolder }
}

/**
 * The discharge of a family axis whose columns are law columns into `target` (`Unjudged` `lawColumns`): its foreign
 * key either way, into a target a write changes as what the probes cannot yet read.
 */
const lawColumnsDischarge = (target: RelationInfo): ContainmentDischarge =>
	target.mutable ? unjudgedNative("lawColumns") : unchangingNative

/** The handles of each declared key's fields, the primary key's first. */
const declaredFields = (r: TheoryRelation): ReadonlyArray<NonEmptyReadonlyArray<LawField>> =>
	relationKeys(r).map((k) => k.fields)

/** The declared keys of `r` with no range field. */
const scalarKeys = (r: TheoryRelation): ReadonlyArray<NonEmptyReadonlyArray<LawField>> =>
	declaredFields(r).filter((k) => !k.some(isRangeField))

/** A side of a containment into a closed relation's fields, or its refusal over a side with a pred term, which it reads
 * as fields alone. */
const fieldsOf = (side: ResolvedSide, loc: SourceLoc): NonEmptyReadonlyArray<LawField> => {
	const fields = fieldTermsOf(side.terms)
	return fields === undefined
		? refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: {
					kind: "predTerm",
					side: { relation: side.relation, terms: side.terms.map(termText) }
				}
			})
		: mapNonEmpty(fields, (t) => t.column)
}

/** A side of a containment into a closed relation's selectors, or its refusal over a side with a conjunct that fixes
 * no field. */
const literalsOf = (side: ResolvedSide, loc: SourceLoc): ReadonlyArray<ResolvedSelector> =>
	side.selection.conjuncts.map((c) =>
		c.kind === "fixed"
			? c.selector
			: refuseWith({
					_tag: "UnsupportedLawFamily",
					at: loc,
					capability: { kind: "selection", relation: side.relation }
				})
	)

/**
 * A key of a relation as a containment's target reads it, and as a generated UNIQUE's conflicts are judged against it
 * (`breaksKey`): the selection its side reads, none for a declared key, and its terms.
 */
export type TargetKey = Pick<ResolvedSide, "selection" | "terms">

/** The selection of every row, a declared key's: no conjunct. */
const everyRow: ResolvedSelection = { conjuncts: [] }

/** Whether every conjunct of `key`'s selection is one of `target`'s, which so reads only facts the key holds apart. */
const selectsWithin = (key: TargetKey, target: TargetKey): boolean =>
	key.selection.conjuncts.every((k) => target.selection.conjuncts.some((c) => c.text === k.text))

/** Whether a key over `key` keys `target`: it selects within it, and the target's terms hold every term of the key, each
 * of one kind over one field. */
const keyedBy = (key: TargetKey, target: TargetKey): boolean =>
	selectsWithin(key, target) &&
	key.terms.every((k) => target.terms.some((t) => t.kind === k.kind && t.column === k.column))

/**
 * A field a containment's target's selection fixes beyond its terms, by one conjunct: to a literal, which the source
 * meets by a constant law column; or to the target's term at `term`, which the source meets by its own column paired
 * with that term.
 */
type Fixing =
	| {
			readonly kind: "literal"
			readonly conjunct: ResolvedConjunct
			readonly field: LawField
			readonly value: TypedLiteral
	  }
	| {
			readonly kind: "term"
			readonly conjunct: ResolvedConjunct
			readonly field: LawField
			readonly term: number
	  }

/** The two fields a conjunct `left = right` equates, each way round; none for any other conjunct. */
const equatedFields = (c: ResolvedConjunct): ReadonlyArray<readonly [LawField, LawField]> => {
	const p = c.predicate
	if (
		p.kind !== "compare" ||
		p.op !== "eq" ||
		p.left.kind !== "field" ||
		p.right.kind !== "field"
	) {
		return []
	}
	const leftName = p.left.field
	const rightName = p.right.field
	const left = c.reads.find((f) => f.name === leftName)
	const right = c.reads.find((f) => f.name === rightName)
	return left === undefined || right === undefined
		? []
		: [
				[left, right],
				[right, left]
			]
}

/**
 * The field a conjunct of a target's selection fixes beyond its field terms `terms`: `field = literal` over a field
 * none of them is, or `field = term` between a field none of them is and one of them, of one type. None for any other
 * conjunct, which stays the target's guard.
 */
const fixingOf = (c: ResolvedConjunct, terms: ReadonlyArray<LawField>): ReadonlyArray<Fixing> => {
	switch (c.kind) {
		case "fixed":
			return terms.includes(c.selector.col)
				? []
				: [{ kind: "literal", conjunct: c, field: c.selector.col, value: c.selector.value }]
		case "general":
			return equatedFields(c).flatMap(([field, term]): ReadonlyArray<Fixing> => {
				const at = terms.indexOf(term)
				return at !== -1 && !terms.includes(field) && sameScalarType(field.type, term.type)
					? [{ kind: "term", conjunct: c, field, term: at }]
					: []
			})
	}
}

/**
 * The fields `to`'s selection fixes beyond its field terms `terms`, outside the conjuncts `key` selects by, which stay
 * guards: each fixed by one conjunct (fixingOf), in field order. A field two conjuncts fix stays guarded by both.
 */
const fixingsOf = (
	to: ResolvedSide,
	terms: ReadonlyArray<LawField>,
	key: TargetKey
): ReadonlyArray<Fixing> => {
	const found = to.selection.conjuncts.flatMap((c) =>
		key.selection.conjuncts.some((k) => k.text === c.text) ? [] : fixingOf(c, terms)
	)
	return found
		.filter((f) => found.filter((g) => g.field === f.field).length === 1)
		.toSorted((a, b) => a.field.position - b.field.position)
}

/**
 * The source's column that meets a fixed field: a constant law column on `fromRel` holding the literal the field is fixed
 * to, or `source`'s column paired with the term the field equals.
 */
const fixingSource = (
	f: Fixing,
	source: NonEmptyReadonlyArray<PlannedColumn>,
	fromRel: RelationInfo,
	toRel: RelationInfo
): PlannedColumn => {
	switch (f.kind) {
		case "literal":
			return lawColumn({
				kind: "constant",
				relation: fromRel,
				target: toRel,
				field: f.field,
				value: f.value
			})
		case "term":
			return defined(source[f.term], "the source's column paired with a fixed field's term")
	}
}

/** How a containment references its target: the source's columns and the target's columns each meets, in order. */
interface Reference {
	readonly columns: NonEmptyReadonlyArray<PlannedColumn>
	readonly targetColumns: NonEmptyReadonlyArray<SideColumn>
}

/** A containment from one side of an ordinary relation into another's, as `#scalarContainment` lowers it: a stated one,
 * or a part of a rule over a query. */
interface ScalarPart {
	readonly from: ResolvedSide
	readonly to: ResolvedSide
}

/** How a rule over a query is discharged (LawPlan): by the migration, by its parts' foreign keys, or by its triggers. */
type RuleRoute =
	| { readonly kind: "migration" }
	| { readonly kind: "write"; readonly parts: NonEmptyReadonlyArray<ScalarPart> }
	| { readonly kind: "trigger"; readonly rule: QueryRule }

/**
 * A rule's route: once by the migration, where it reads no ordinary or stored derived relation, a closed relation's
 * rows changing with no write; at every write by the foreign keys of its parts, where it lowers to them, the model
 * discharges it natively (RuleDischarge) and no part's target is one a write changes (`targetChanges`), whose foreign
 * key's RESTRICT check no advice reaches; else at every COMMIT by its deferred constraint triggers.
 */
const ruleRoute = (
	law: TheoryLaw,
	d: Extract<TheoryLaw["detail"], { readonly kind: "rule" }>,
	relations: Readonly<Record<string, TheoryRelation>>,
	discharge: RuleDischarge
): RuleRoute => {
	if (
		![...law.reads].some(
			(r) => relations[r]?.kind === "relation" || relations[r]?.kind === "stored"
		)
	) {
		return { kind: "migration" }
	}
	return d.lowering.kind === "foreignKeys" &&
		discharge === "native" &&
		!d.lowering.parts.some((p) => targetChanges(p.to))
		? { kind: "write", parts: d.lowering.parts }
		: { kind: "trigger", rule: d.rule }
}

/**
 * The containments a law lowers by `#scalarContainment` (`plan`), each to a foreign key, the UNIQUE it references and
 * the reverse index over its source's columns: a stated containment of scalar pairs between ordinary relations that
 * rides no family axis and that the law model discharges natively (`containmentDischarge`), and each part of a rule
 * over a query its foreign keys discharge.
 */
const scalarParts = (
	law: TheoryLaw,
	relations: Readonly<Record<string, TheoryRelation>>,
	relationMap: ReadonlyMap<string, TheoryRelation>,
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	discharge: RuleDischarge,
	facts: RegionFacts
): ReadonlyArray<ScalarPart> => {
	const d = law.detail
	switch (d.kind) {
		case "containment":
			if (
				d.from.rel.kind === "closed" ||
				d.to.rel.kind === "closed" ||
				d.lowers.kind === "rides" ||
				d.pairing.kind === "range"
			) {
				return []
			}
			switch (containmentDischarge(law, d, projected, relationMap, facts, "deferred").kind) {
				case "native":
					return [d]
				case "judged":
					return []
			}
		case "rule": {
			const route = ruleRoute(law, d, relations, discharge)
			return route.kind === "write" ? route.parts : []
		}
		case "key":
		case "projectedKey":
		case "storedKey":
		case "check":
		case "domain":
		case "family":
		case "tree":
		case "fold":
			return []
	}
}

/**
 * Whether every two rows a UNIQUE over `columns` holds apart break `key` (laws/model/model.ts #implyingKey). Both rows hold
 * every column NULL on neither and equal: so each satisfies every conjunct of each of its law columns' selections, and
 * they agree at each field a column reads, a pred term's field among them, at each field one of those conjuncts fixes
 * to a literal, and at each field one equates to a field they agree at. They break the key where its selection's
 * conjuncts are all among those, so the key holds both apart, and they agree at each of its terms: a field term at its
 * field, a pred term where the UNIQUE reads that same pred, which is then NULL on neither.
 */
export const breaksKey = (columns: ReadonlyArray<PlannedColumn>, key: TargetKey): boolean => {
	const read = columns.flatMap((c): ReadonlyArray<ResolvedTerm> => {
		if (c.kind === "field") {
			return [{ kind: "field", field: c.field.name, column: c.field }]
		}
		return c.column.kind === "term" ? [c.column.term] : []
	})
	const conjuncts = columns.flatMap((c) =>
		c.kind === "law" && c.column.kind === "term" ? c.column.selection.conjuncts : []
	)
	const equated = conjuncts.flatMap(equatedFields)
	const closed = (known: ReadonlySet<LawField>): ReadonlySet<LawField> => {
		const more = equated.filter(([field, other]) => known.has(other) && !known.has(field))
		return more.length === 0 ? known : closed(new Set([...known, ...more.map(([field]) => field)]))
	}
	const agreed = closed(
		new Set([
			...read.map((t) => t.column),
			...conjuncts.flatMap((c) => (c.kind === "fixed" ? [c.selector.col] : []))
		])
	)
	return (
		key.selection.conjuncts.every((k) => conjuncts.some((c) => c.text === k.text)) &&
		key.terms.every((t) =>
			t.kind === "field"
				? agreed.has(t.column)
				: read.some((u) => u.kind === "pred" && u.column === t.column)
		)
	)
}

/** Whether two lists of columns are one list: the same columns in the same order. */
const sameOrder = (a: ReadonlyArray<SideColumn>, b: ReadonlyArray<SideColumn>): boolean =>
	a.length === b.length &&
	a.every((c, i) => {
		const d = b[i]
		return d !== undefined && sameSideColumn(c, d)
	})

/** Whether two lists of side columns hold one set of columns, each in the other. */
const sameColumns = (a: ReadonlyArray<SideColumn>, b: ReadonlyArray<SideColumn>): boolean =>
	a.length === b.length &&
	a.every((c) => b.some((d) => sameSideColumn(c, d))) &&
	b.every((d) => a.some((c) => sameSideColumn(c, d)))

/** A constant law column a reference's source holds (`fixingSource`). */
type ConstantColumn = Extract<LawColumnPlan, { readonly kind: "constant" }>

/** The constant law columns a reference's source holds: each value its target's selection fixes a field to. */
const constantsOf = (r: Reference): ReadonlyArray<ConstantColumn> =>
	r.columns.flatMap((c) => (c.kind === "law" && c.column.kind === "constant" ? [c.column] : []))

/** Whether two constant law columns are one: of one source and target, meeting one field, holding one value. */
const sameConstant = (a: ConstantColumn, b: ConstantColumn): boolean =>
	a.relation.name === b.relation.name &&
	a.target.name === b.target.name &&
	a.field === b.field &&
	literalKey(a.value) === literalKey(b.value)

/**
 * What a relation holds whatever reference each fixed target takes (`#reference`): the column sets its keys and the
 * references into its targets keyed by their terms hold unique, the columns each reverse probe's B-tree reads
 * (`btreeRun`), a reference's into a target a write changes alone (ReverseProbe), and the law columns some side lowers to, a key's, a containment's source's, or a target's keyed by its
 * terms.
 */
interface Planned {
	readonly uniques: ReadonlyArray<NonEmptyReadonlyArray<SideColumn>>
	readonly probes: ReadonlyArray<NonEmptyReadonlyArray<SideColumn>>
	readonly columns: ReadonlyArray<SideColumn>
}

/** A relation that plans nothing a reference's UNIQUE could reuse. */
const plansNothing: Planned = { uniques: [], probes: [], columns: [] }

/**
 * Whether a UNIQUE over `index`, in its order, serves a reverse probe over `probe`, as the index engine places a law's
 * (ir/chains.ts servesReverseProbe): every column of it bound, at most one row, or its leading columns
 * the probe's, in any order.
 */
const servesProbe = (
	index: NonEmptyReadonlyArray<SideColumn>,
	probe: NonEmptyReadonlyArray<SideColumn>
): boolean => servesReverseProbe(sameSideColumn)({ keys: index, unique: true }, probe)

/**
 * The order a UNIQUE over one column set is installed in, of the orders `orders` the plans landing on that set name, in
 * their order: the first that serves the most of its relation's distinct reverse probes `probes` (servesReverseProbe), the
 * first plan's where none serves more. A UNIQUE holds its rows apart in any order of its columns and a foreign key
 * references its column set in any order, so the order is the law model's to choose, and the one that leads a probe
 * saves the B-tree the probe would take of its own: two fixed targets over (a, b) and (b, a) under one selection land
 * on one UNIQUE, which a probe out of that selection over (a) reads only in the order (a, b). The law model installs
 * each such UNIQUE in this order (model.ts), and the reference choice counts each configuration's UNIQUEs in it
 * (`takingShared`), so the two agree.
 */
export const uniqueOrder =
	<C>(same: (a: C, b: C) => boolean) =>
	(
		orders: NonEmptyReadonlyArray<NonEmptyReadonlyArray<C>>,
		probes: ReadonlyArray<NonEmptyReadonlyArray<C>>
	): NonEmptyReadonlyArray<C> => {
		const serves = servesReverseProbe(same)
		const served = (order: NonEmptyReadonlyArray<C>): number =>
			probes.filter((probe) => serves({ keys: order, unique: true }, probe)).length
		const [first, ...rest] = orders
		return rest.reduce((best, order) => (served(order) > served(best) ? order : best), first)
	}

/** A side column's identity within its relation: a field by its name, a law column by its term and selection. */
const sideColumnKey = (c: SideColumn): string =>
	c.kind === "field"
		? keyOf("field", c.field.name)
		: keyOf(
				"law",
				c.column.term.kind,
				c.column.term.column.name,
				c.column.selection.conjuncts.map((x) => x.text)
			)

/**
 * The B-trees the index engine creates for reverse probes no index serves: the fewest whose leading columns are each
 * probe's set, as it plans every unserved chained request of a relation (ir/chains.ts fewestProbeIndexes),
 * a probe over a subset of a wider probe's columns leading that probe's index.
 */
const probeIndexes = fewestProbeIndexes(sideColumnKey)

/** The items of `items` with no earlier one `same` holds of, in their order. */
const distinct = <A>(items: ReadonlyArray<A>, same: (a: A, b: A) => boolean): ReadonlyArray<A> =>
	items.filter((a, i) => !items.slice(0, i).some((b) => same(a, b)))

/**
 * A containment into a fixed target as the choice of its reference reads it (`referenceChoice`): the target's relation,
 * its own columns, the columns of the UNIQUE its shared reference lands on, and the constants that reference adds to
 * the containment's source.
 */
interface FixedUse {
	readonly part: PartRef
	readonly relation: string
	readonly own: NonEmptyReadonlyArray<SideColumn>
	readonly shared: NonEmptyReadonlyArray<SideColumn>
	readonly constants: ReadonlyArray<ConstantColumn>
}

/**
 * A UNIQUE a reference may land on, as the choice counts what it adds to its relation beyond what the relation holds
 * (`Planned`): its columns, in the order the first reference names them, every order its references name, and its law
 * columns no side lowers to. Which reverse probes it serves is no fact of the landing: landings over one column set are
 * one UNIQUE, installed once in the order of theirs that serves the most probes (`uniqueOrder`), so only a configuration
 * knows the UNIQUEs it installs (`takingShared`).
 */
interface Landing {
	readonly columns: NonEmptyReadonlyArray<SideColumn>
	/** Every order the references landing here name, `columns` first, each once. */
	readonly orders: NonEmptyReadonlyArray<NonEmptyReadonlyArray<SideColumn>>
	readonly fresh: ReadonlyArray<SideColumn>
}

/** A fixed target of one relation: its two landings, and the constants every containment into it adds to its sources
 * where it takes the shared one. */
interface FixedTarget {
	readonly own: Landing
	readonly shared: Landing
	readonly constants: ReadonlyArray<ConstantColumn>
}

/**
 * One step of the reference choice (`takingShared`): the targets taking the shared reference after it, the objects
 * that configuration plans, and which way it moved a target, to its shared UNIQUE or back to its own columns.
 */
interface Step {
	readonly next: ReadonlySet<FixedTarget>
	readonly objects: number
	readonly toward: "shared" | "own"
}

/**
 * The fixed targets of one relation that take the shared reference: a choice by what each configuration adds to the
 * whole schema, counted exactly. A configuration's objects are the UNIQUEs it installs, one per column set its targets
 * land on that no planned UNIQUE holds, in the order of theirs that serves the most reverse probes, as the law model
 * installs them (`uniqueOrder`); the B-trees the reverse probes no planned UNIQUE and no
 * installed UNIQUE serves need, each UNIQUE serving by the order it is installed in, a chain of them over nested column
 * sets sharing one (`probeIndexes`); the distinct law columns its landings add; and the distinct constants its shared
 * references add to their sources. From every target
 * at its own columns, which is what keys restated over the targets would plan, it steps: a move of targets to their
 * shared UNIQUE, all of one shared UNIQUE's targets at once or one alone, or of one target back to its own columns,
 * taking the step that leaves the fewest objects while that is fewer than before, or as many and toward the shared
 * UNIQUE (`Step`). So it never plans more objects than the own columns would, keeps the superkey where both cost the
 * same, and stops only where no one step lowers the count: a target a group move took to the shared UNIQUE goes back
 * where its own columns cost less. Each step lowers the count or, at the same count, takes one target more to its shared
 * UNIQUE, so the steps end.
 */
const takingShared = (
	uses: ReadonlyArray<FixedUse>,
	planned: Planned
): ReadonlyArray<NonEmptyReadonlyArray<SideColumn>> => {
	const every = distinct(planned.probes, sameColumns)
	const probes = every.filter((probe) => !planned.uniques.some((u) => servesProbe(u, probe)))
	const ordered = uniqueOrder(sameSideColumn)
	const landing = (orders: NonEmptyReadonlyArray<NonEmptyReadonlyArray<SideColumn>>): Landing => ({
		columns: orders[0],
		orders,
		fresh: orders[0].filter(
			(c) => c.kind === "law" && !planned.columns.some((p) => sameSideColumn(p, c))
		)
	})
	/** `first`, then each other order of `all`, each once. */
	const ordersOf = (
		first: NonEmptyReadonlyArray<SideColumn>,
		all: ReadonlyArray<NonEmptyReadonlyArray<SideColumn>>
	): NonEmptyReadonlyArray<NonEmptyReadonlyArray<SideColumn>> => [
		first,
		...distinct(all, sameOrder).filter((o) => !sameOrder(o, first))
	]
	const owns = distinct(uses, (a, b) => sameColumns(a.own, b.own))
	const targets: ReadonlyArray<FixedTarget> = owns.map((use) => {
		const alike = uses.filter((u) => sameColumns(u.own, use.own))
		return {
			own: landing(
				ordersOf(
					use.own,
					alike.map((u) => u.own)
				)
			),
			shared: landing(
				ordersOf(
					use.shared,
					alike.map((u) => u.shared)
				)
			),
			constants: distinct(
				alike.flatMap((u) => u.constants),
				sameConstant
			)
		}
	})
	const objects = (taking: ReadonlySet<FixedTarget>): number => {
		const landed = targets.map((t) => (taking.has(t) ? t.shared : t.own))
		const installed = distinct(landed, (a, b) => sameColumns(a.columns, b.columns))
			.filter((l) => !planned.uniques.some((u) => sameColumns(u, l.columns)))
			.map((l) =>
				ordered(
					[
						l.orders[0],
						...l.orders.slice(1),
						...landed
							.filter((m) => m !== l && sameColumns(m.columns, l.columns))
							.flatMap((m) => m.orders)
					],
					every
				)
			)
		return (
			installed.length +
			probeIndexes(probes.filter((probe) => !installed.some((u) => servesProbe(u, probe)))) +
			distinct(
				landed.flatMap((l) => l.fresh),
				sameSideColumn
			).length +
			distinct(
				targets.filter((t) => taking.has(t)).flatMap((t) => t.constants),
				sameConstant
			).length
		)
	}
	const moves = (taking: ReadonlySet<FixedTarget>): ReadonlyArray<ReadonlyArray<FixedTarget>> => {
		const left = targets.filter((t) => !taking.has(t))
		const groups = distinct(left, (a, b) => sameColumns(a.shared.columns, b.shared.columns)).map(
			(g) => left.filter((t) => sameColumns(t.shared.columns, g.shared.columns))
		)
		return [...groups, ...left.map((t) => [t])]
	}
	const step = (next: ReadonlySet<FixedTarget>, toward: Step["toward"]): Step => ({
		next,
		objects: objects(next),
		toward
	})
	const steps = (taking: ReadonlySet<FixedTarget>): ReadonlyArray<Step> => [
		...moves(taking).map((move) => step(new Set([...taking, ...move]), "shared")),
		...targets
			.filter((t) => taking.has(t))
			.map((t) => step(new Set([...taking].filter((x) => x !== t)), "own"))
	]
	const improved = (taking: ReadonlySet<FixedTarget>, cost: number): ReadonlySet<FixedTarget> => {
		const [first, ...rest] = steps(taking).filter(
			(s) => s.objects < cost || (s.objects === cost && s.toward === "shared")
		)
		if (first === undefined) {
			return taking
		}
		const least = rest.reduce((a, b) => (b.objects < a.objects ? b : a), first)
		return improved(least.next, least.objects)
	}
	const empty: ReadonlySet<FixedTarget> = new Set()
	const taken = improved(empty, objects(empty))
	return targets.filter((t) => taken.has(t)).map((t) => t.own.columns)
}

/**
 * A part a law lowers by `#scalarContainment` (`scalarParts`): the law, and the part's place among its parts, 0 for a
 * stated containment and each part of a rule over a query at its place.
 */
export interface PartRef {
	readonly law: LawId
	readonly part: number
}

/**
 * The parts whose fixed targets take the shared reference, each by its law and place (`PartRef`): the reference choice
 * over the whole schema (`referenceChoice`), which the installation's law model makes once and every other law model of
 * the schema reads, as generate records it beside the foreign key cycles, through the recognizer that takes it
 * (`Recognizer`).
 */
export type ReferenceChoice = ReadonlyArray<PartRef>

/** Whether a choice takes the shared reference for `part`. */
const takesShared = (choice: ReferenceChoice, part: PartRef): boolean =>
	choice.some((c) => c.law === part.law && c.part === part.part)

/**
 * The keys a target over `to`'s relation may hold (`TargetKey`), its relation's keys over projected sides `projected`
 * by relation name: each declared scalar key, over every fact, then each key over a projected side with no range term,
 * whose WITHOUT OVERLAPS holds apart no two equal empty ranges.
 */
const keysOf = (
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	to: ResolvedSide
): ReadonlyArray<TargetKey> => [
	...scalarKeys(to.rel).map((k): TargetKey => ({
		selection: everyRow,
		terms: mapNonEmpty(k, (f): ResolvedTerm => ({ kind: "field", field: f.name, column: f }))
	})),
	...(projected.get(to.relation) ?? []).filter((k) => !k.terms.some((t) => isRangeField(t.column)))
]

/** The key of a fixed target (see the recognition table) and the fields its selection fixes beyond its terms. */
interface FixedKey {
	readonly key: TargetKey
	readonly fixings: NonEmptyReadonlyArray<Fixing>
}

/**
 * The key that holds a fixed target apart: the first key, in `keysOf` order, that selects within it and whose terms are
 * among its field terms and the fields it fixes outside the key's selection (`fixingsOf`). Undefined for a target with a
 * term no field, or one no such key holds.
 */
const fixedKeyOf = (
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	to: ResolvedSide
): FixedKey | undefined => {
	const fields = fieldTermsOf(to.terms)
	if (fields === undefined) {
		return undefined
	}
	const terms = fields.map((t) => t.column)
	const [held] = keysOf(projected, to).flatMap((key): ReadonlyArray<FixedKey> => {
		const fixed = fixingsOf(to, terms, key)
		const covered = [...terms, ...fixed.map((f) => f.field)]
		return selectsWithin(key, to) &&
			isNonEmpty(fixed) &&
			key.terms.every((k) => k.kind === "field" && covered.includes(k.column))
			? [{ key, fixings: fixed }]
			: []
	})
	return held
}

/**
 * Whether a key of `to`'s relation holds the target apart, so a UNIQUE over the columns a containment references it at
 * states exactly what the key does: a fixed target's key (`fixedKeyOf`), or a key over a selection within the target's
 * whose terms are among its terms (`keyedBy`), the target's columns that key's own or a superkey of it. A target no key
 * holds has no UNIQUE the law model may add: one over its columns would refuse facts the schema admits.
 */
const keyHolds = (
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	to: ResolvedSide
): boolean =>
	fixedKeyOf(projected, to) !== undefined || keysOf(projected, to).some((k) => keyedBy(k, to))

/**
 * A fixed target (see the recognition table) referenced at its key's columns (`fixedKeyOf`): its columns are its terms
 * under its other conjuncts, then each fixed field, the key's own column where the field is a term of the key and else
 * the field, so a target that is a projected key's side widened by its fixed fields references that key's own UNIQUE;
 * the source's are its own, then for each fixed field a constant law column of its literal or its column paired with
 * the term the field equals. The key holds apart the facts the other conjuncts keep at them, its selection among those
 * conjuncts, so the UNIQUE over them refuses nothing the key admits. Undefined for any other target.
 */
const fixedTargetOf = (
	projected: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>,
	to: ResolvedSide,
	source: NonEmptyReadonlyArray<PlannedColumn>,
	fromRel: RelationInfo,
	toRel: RelationInfo
): Reference | undefined => {
	const held = fixedKeyOf(projected, to)
	if (held === undefined) {
		return undefined
	}
	const { key, fixings } = held
	const rest: ResolvedSide = {
		...to,
		selection: {
			conjuncts: to.selection.conjuncts.filter((c) => !fixings.some((f) => f.conjunct === c))
		}
	}
	return {
		columns: extendNonEmpty(
			source,
			fixings.map((f) => fixingSource(f, source, fromRel, toRel))
		),
		targetColumns: extendNonEmpty(
			sideColumns(rest),
			fixings.map((f) => keyColumn(toRel, key, f.field))
		)
	}
}

/**
 * The keys over projected sides of ordinary relations another key of their relation implies, each by its law to the law
 * of the key whose UNIQUE discharges it: a key k implies a key `implied` where every two rows implied holds apart break
 * k (`breaksKey`, the one implication the law model reads, model.ts #implyingKey's too), the rows equal at implied's
 * columns and in its selection agreeing at each field a fixed selector or an equated field ties to them. Such a law no
 * row can break where that key holds, which its UNIQUE refuses for it, so it emits no UNIQUE of its own, and no law
 * column only that UNIQUE reads, and that UNIQUE holds its law beside its own (laws/model/model.ts), so a state breaking
 * it is refused by a constraint of its law. The discharging key is a declared key that implies it, the primary key
 * first, else the first key over a projected side in law order that implies it and is implied by none: implication is
 * transitive, so one implies it wherever any does. Of keys that imply each other, the first in law order is kept, so
 * each holds where one stands; a primary or candidate key is always kept. A key with a range term implies none: WITHOUT
 * OVERLAPS holds no equality apart. One over a projected side with one range term is implied as a scalar key is, by a
 * scalar key: every two rows its WITHOUT OVERLAPS holds apart overlap at its range, where they need not be equal, but a
 * scalar key reads no range, so they break it all the same, and it emits no WITHOUT OVERLAPS of its own, which for a
 * key of its range alone over a selected side is one the write's unique objects refuse (uniques.ts rangeObject); unless
 * a coverage references its side, where PostgreSQL's PERIOD foreign key needs a WITHOUT OVERLAPS key over exactly its
 * columns (42830, `#coverage`). One with two is never implied, so that it is planned and refused there (`rangeTermOf`),
 * and a declared range key is always kept. A foreign key that references an implied key's columns places its own UNIQUE
 * there (`#targetUnique`, `#nativeAxis`), and a read is served by the index planning its request asks for.
 */
const impliedKeysOf = (laws: ReadonlyArray<TheoryLaw>): ReadonlyMap<LawId, LawId> => {
	/** A key as implication reads it: the key two rows break, and the columns its UNIQUE holds them apart at. */
	interface Keyed {
		readonly law: LawId
		readonly key: TargetKey
		readonly columns: ReadonlyArray<PlannedColumn>
	}
	const implies = (k: Keyed, implied: Keyed): boolean => breaksKey(implied.columns, k.key)
	const declared = new Map<string, Array<Keyed>>()
	const projected = new Map<string, Array<Keyed>>()
	const ranged = new Map<string, Array<Keyed>>()
	const covered = laws.flatMap((law) =>
		law.detail.kind === "containment" && law.detail.pairing.kind === "range" ? [law.detail.to] : []
	)
	for (const law of laws) {
		const d = law.detail
		if (d.kind === "key" && d.rel.kind === "relation" && !d.key.fields.some(isRangeField)) {
			const keys = declared.getOrInsertComputed(d.relation, () => [])
			const keyed: Keyed = {
				law: law.id,
				key: {
					selection: everyRow,
					terms: mapNonEmpty(d.key.fields, (f): ResolvedTerm => ({
						kind: "field",
						field: f.name,
						column: f
					}))
				},
				columns: d.key.fields.map(fieldColumn)
			}
			if (isPrimaryKey(d.key)) {
				keys.unshift(keyed)
			} else {
				keys.push(keyed)
			}
		} else if (d.kind === "projectedKey" && d.side.rel.kind === "relation") {
			const side = d.side
			const ranges = side.terms.filter((t) => isRangeField(t.column)).length
			const keyed: Keyed = { law: law.id, key: side, columns: sideColumns(side) }
			if (ranges === 0) {
				projected.getOrInsertComputed(side.relation, () => []).push(keyed)
			} else if (ranges === 1 && !covered.some((to) => sameSide(side, to))) {
				ranged.getOrInsertComputed(side.relation, () => []).push(keyed)
			}
		}
	}
	return new Map(
		[...new Set([...projected.keys(), ...ranged.keys()])].flatMap((relation) => {
			const kept = declared.get(relation) ?? []
			const keys = projected.get(relation) ?? []
			const isImplied = (key: Keyed, at: number): boolean =>
				kept.some((k) => implies(k, key)) ||
				keys.some((other, j) => j !== at && implies(other, key) && (!implies(key, other) || j < at))
			const standing = keys.filter((key, at) => !isImplied(key, at))
			const implying = (key: Keyed): Keyed | undefined =>
				kept.find((k) => implies(k, key)) ?? standing.find((k) => implies(k, key))
			return [
				...keys.flatMap((key, at): ReadonlyArray<readonly [LawId, LawId]> => {
					if (!isImplied(key, at)) {
						return []
					}
					const by = defined(implying(key), `a key implying ${key.law} that no other key implies`)
					return [[key.law, by.law]]
				}),
				...(ranged.get(relation) ?? []).flatMap((key): ReadonlyArray<readonly [LawId, LawId]> => {
					const by = implying(key)
					return by === undefined ? [] : [[key.law, by.law]]
				})
			]
		})
	)
}

/**
 * Each relation's keys over projected sides, by relation name: the keys no other key implies first, each installing its
 * UNIQUE, then those `implied` names, which install none (`impliedKeysOf`), each part in law order. A target a standing
 * key holds apart is so held before an implied key is read (`keysOf`), and every such target an implied key holds, the
 * key implying it holds too, so a fixed target lands on a UNIQUE the installation holds wherever one serves it.
 */
const projectedKeysOf = (
	laws: ReadonlyArray<TheoryLaw>,
	implied: ReadonlyMap<LawId, LawId>
): ReadonlyMap<string, ReadonlyArray<ResolvedSide>> => {
	const keys = new Map<string, Array<ResolvedSide>>()
	for (const standing of [true, false]) {
		for (const law of laws) {
			if (law.detail.kind === "projectedKey" && implied.has(law.id) !== standing) {
				const side = law.detail.side
				keys.getOrInsertComputed(side.relation, () => []).push(side)
			}
		}
	}
	return keys
}

/**
 * The reference choice of a whole schema's `laws` (`ReferenceChoice`): what each relation holds whatever the choices
 * (`Planned`), read off its keys, a key over a projected side another key implies none (`impliedKeysOf`), since it
 * installs nothing, and every part a law lowers by `#scalarContainment`, then each relation's choice over
 * the parts into its fixed targets (`takingShared`), each part whose target takes its superkey listed by its law and
 * place. Made once, by the installation's law model, over every law of the schema.
 */
export const referenceChoice = (
	laws: ReadonlyArray<TheoryLaw>,
	relations: Readonly<Record<string, TheoryRelation>>,
	discharge: RuleDischarge,
	facts: RegionFacts
): ReferenceChoice => {
	const implied = impliedKeysOf(laws)
	const projected = projectedKeysOf(laws, implied)
	const planned = new Map<
		string,
		{
			uniques: Array<NonEmptyReadonlyArray<SideColumn>>
			probes: Array<NonEmptyReadonlyArray<SideColumn>>
			columns: Array<SideColumn>
		}
	>()
	const at = (relation: string) => {
		const known = planned.get(relation)
		const held = known ?? { uniques: [], probes: [], columns: [] }
		if (known === undefined) {
			planned.set(relation, held)
		}
		return held
	}
	for (const [name, r] of Object.entries(relations)) {
		for (const k of scalarKeys(r)) {
			at(name).uniques.push(mapNonEmpty(k, fieldColumn))
		}
	}
	for (const law of laws) {
		const d = law.detail
		if (
			d.kind !== "projectedKey" ||
			implied.has(law.id) ||
			d.side.rel.kind === "closed" ||
			d.side.terms.some((t) => isRangeField(t.column))
		) {
			continue
		}
		const columns = sideColumns(d.side)
		at(d.side.relation).uniques.push(columns)
		appendAll(at(d.side.relation).columns, columns)
	}
	const fixed: Array<FixedUse> = []
	const relationMap = new Map(Object.entries(relations))
	for (const law of laws) {
		for (const [i, part] of scalarParts(
			law,
			relations,
			relationMap,
			projected,
			discharge,
			facts
		).entries()) {
			const source = sideColumns(part.from)
			appendAll(at(part.from.relation).columns, source)
			const run = targetChanges(part.to) ? btreeRun(source) : undefined
			if (run !== undefined) {
				at(part.from.relation).probes.push(run)
			}
			const own = sideColumns(part.to)
			const shared = fixedTargetOf(
				projected,
				part.to,
				source,
				tableOf(part.from.rel),
				tableOf(part.to.rel)
			)
			if (shared === undefined) {
				at(part.to.relation).uniques.push(own)
				appendAll(at(part.to.relation).columns, own)
			} else {
				fixed.push({
					part: { law: law.id, part: i },
					relation: part.to.relation,
					own,
					shared: shared.targetColumns,
					constants: constantsOf(shared)
				})
			}
		}
	}
	return distinct(
		fixed.map((u) => u.relation),
		(a, b) => a === b
	).flatMap((relation) => {
		const uses = fixed.filter((u) => u.relation === relation)
		const taking = takingShared(uses, planned.get(relation) ?? plansNothing)
		return uses.flatMap((u) => (taking.some((own) => sameColumns(own, u.own)) ? [u.part] : []))
	})
}

/** Whether `key` is exactly `side`: the same conjuncts and the same terms, each of one kind over one field. */
const sameSide = (key: ResolvedSide, side: ResolvedSide): boolean =>
	keyedBy(key, side) &&
	key.selection.conjuncts.length === side.selection.conjuncts.length &&
	key.terms.length === side.terms.length

/**
 * The range field term of a key over a side, if it has one. A key holding two has no native lowering: it is refused in
 * `keys` (`judge`), and its first range stands as its range all the same.
 */
const rangeTermOf = (
	keys: KeyLedger,
	side: ResolvedSide,
	loc: SourceLoc
): RangeTerm | undefined => {
	const ranges = side.terms.filter(isRangeTerm)
	if (ranges.length > 1) {
		judge(
			keys,
			loc,
			{ kind: "key", side: sideSubject(side) },
			mapNonEmpty(side.terms, termText),
			Result.err({ kind: "ranges", fields: ranges.map((t) => t.field) })
		)
	}
	return ranges[0]
}

/** A literal expression of a small natural, which every comparison of a family's drawn naturals reads. */
const naturalLiteral = (value: 0n | 1n): ExprDesc => ({ kind: "literal", value })

const cmp = (op: CompareOp, left: ExprDesc, right: ExprDesc): ExprDesc => ({
	kind: "compare",
	op,
	left,
	right
})

const or = (args: NonEmptyReadonlyArray<ExprDesc>): ExprDesc =>
	args.length === 1 ? args[0] : { kind: "or", args }

const and = (args: NonEmptyReadonlyArray<ExprDesc>): ExprDesc =>
	args.length === 1 ? args[0] : { kind: "and", args }

/**
 * The CHECK a primary key holding key generations installs with its PRIMARY KEY (ir/law.ts FieldWriting keyGenerated):
 * each such field equal to its generation over its row, `field = expr`, the generation PostgreSQL would have computed
 * for a GENERATED column, so the column grizzle writes holds exactly its generation's value; none where the key holds
 * no generation. The key's law owns it: a fact is known by its key, a key generation by its generation's reads.
 */
const keyGenerationCheck = (rel: RelationInfo): NativePlan | undefined => {
	const conditions = new RowConditions(rel)
	for (const f of rel.primary.fields) {
		if (f.writing.kind === "keyGenerated") {
			conditions.add(cmp("eq", conditions.column(fieldColumn(f)), f.writing.desc))
		}
	}
	return conditions.native()
}

/**
 * The row conditions one law states on one relation, gathered into the one generated CHECK the law installs there: each
 * column it reads a leaf, a field by its name and every other by a name no field has.
 */
class RowConditions {
	readonly relation: RelationInfo
	readonly #leaves = new Map<string, CheckLeaf>()
	readonly #conjuncts: Array<ExprDesc> = []

	constructor(relation: RelationInfo) {
		this.relation = relation
	}

	/** A column of the relation, a field by its name and a law column as a leaf of the type of the values it holds. */
	column(c: PlannedColumn): ExprDesc {
		if (c.kind === "field") {
			return { kind: "field", field: c.field.name }
		}
		return this.#leaf({ kind: "law", column: c.column, type: heldField(c.column).type })
	}

	literal(literal: TypedLiteral, type: ScalarType): ExprDesc {
		return this.#leaf({ kind: "literal", literal, type })
	}

	add(conjunct: ExprDesc): void {
		this.#conjuncts.push(conjunct)
	}

	native(): NativePlan | undefined {
		const [first, ...rest] = this.#conjuncts
		return first === undefined
			? undefined
			: {
					kind: "GeneratedCheck",
					relation: this.relation,
					check: {
						predicate: and([first, ...rest]),
						leaves: new Map(this.#leaves)
					}
				}
	}

	#leaf(leaf: CheckLeaf): ExprDesc {
		const name = `‹${this.#leaves.size}›`
		if (this.relation.fields.some((f) => f.name === name)) {
			defect(`a leaf name no field of ${this.relation.name} has; ${name} is one`)
		}
		this.#leaves.set(name, leaf)
		return { kind: "field", field: name }
	}
}

/** The type of the values a law column holds: its field's. */

/**
 * One axis of a family as planned: the natives either side reads, and how it is held: natively, by its foreign key and
 * the UNIQUE over its target's columns it references, which states every law its pairs state; or judged, its target
 * one a write changes (`targetDischarge`), with no foreign key, UNIQUE or law column of its own: by the
 * family's law's rule over the containment of its own pairs, none where every pair it carries is a riding
 * containment's, and each riding containment by its own discharge (`#containment`).
 */
type AxisPlan = { readonly natives: ReadonlyArray<NativePlan> } & (
	| {
			readonly kind: "native"
			readonly foreignKey: Extract<NativePlan, { readonly kind: "ForeignKey" }>
	  }
	| {
			readonly kind: "judged"
			readonly rules: ReadonlyArray<PlannedRule>
			readonly riders: Riders
	  }
)

/**
 * Which containments riding a judged owner axis its family's own rules imply (`#containment`), so each is planned
 * `implied` by that rule and judged by no rule of its own: one carrying no pair beyond the axis's key, every member's
 * group in its owner's key, by the holding axis's rule at `base`, which states it over the owners that hold a member,
 * every owner a member names; one carrying pairs by its entry in `carrying`, the owner axis's rule where that rule states
 * every pair it carries (each pair's laws holding the family's own), none where some pair it carries no rule of the
 * family states, so it is judged by itself, as a containment that rides no axis is. `base` is none where the holding
 * axis is no rule.
 */
interface Riders {
	readonly base: Riding
	readonly carrying: ReadonlyMap<LawId, Riding>
}

/** How a containment riding a judged axis is judged: implied by a rule of its family, or by itself. */
type Riding = { readonly kind: "implied"; readonly part: RulePart } | { readonly kind: "alone" }

/** A containment riding a judged axis that no rule of its family implies. */
const alone: Riding = { kind: "alone" }

/** An axis held by its foreign key (`AxisPlan`). */
type NativeAxis = Extract<AxisPlan, { readonly kind: "native" }>

/** A carried pair as planned: its two columns, each with its key in its row, and the laws it states. */
interface CarriedPair {
	readonly from: PlannedColumn
	readonly to: PlannedColumn
	readonly fromKey: string
	readonly toKey: string
	readonly laws: NonEmptyReadonlyArray<LawId>
	/** The column its base pin holds at its start: `from`, or the running value whose digest `from` is. */
	readonly pinned: PlannedColumn
}

/**
 * A family's natives as planned once for every law that reads them: its axes, its key, and every row condition each
 * law states on each relation of the family.
 */
interface FamilyPlan {
	readonly family: Family
	readonly law: TheoryLaw
	readonly member: RelationInfo
	readonly owner: RelationInfo
	/** The family's own natives: its law columns, its key and its three axes' natives. */
	readonly natives: ReadonlyArray<NativePlan>
	/** Its axes: the owner axis held natively or judged (`AxisPlan`), the predecessor and last axes by their foreign keys. */
	readonly axes: {
		readonly owner: AxisPlan
		readonly predecessor: NativeAxis
		readonly last: NativeAxis
	}
	/** The rules of the family's law, its judged axes' (`AxisPlan` `judged`). */
	readonly rules: ReadonlyArray<PlannedRule>
	/** Each law's row conditions, by relation name, the family's own law's among them. */
	readonly conditions: ReadonlyMap<LawId, ReadonlyMap<string, RowConditions>>
	/** Each hidden fold accumulator's law column natives, by fold. */
	readonly folds: ReadonlyArray<ReadonlyArray<NativePlan>>
}

/**
 * Whether its roster's domain discharges a containment into a closed relation (`rosterPlan`): a lone closed-id field
 * contained in its own roster's unselected id, whatever rows the source selects (`#intoClosed`).
 */
const rosterDischarges = (
	d: Extract<TheoryLaw["detail"], { readonly kind: "containment" }>,
	toRel: ClosedTheoryRelation,
	toSelection: ReadonlyArray<ResolvedSelector>
): boolean => {
	const [only, ...more] = d.pairs
	return (
		more.length === 0 &&
		only.to.column.name === "id" &&
		toSelection.length === 0 &&
		rosterOf(baseOf(only.from.column.type))?.closed === toRel.name
	)
}

/** A closed relation's side as the containments into it read it, by its relation, its fields and its fixed selection. */
const closedSideKey = (
	toRel: ClosedTheoryRelation,
	toFields: ReadonlyArray<LawField>,
	toSelection: ReadonlyArray<ResolvedSelector>
): string =>
	keyOf(
		toRel.name,
		toFields.map((f) => f.name),
		toSelection.map((s) => keyOf(String(s.col.position), literalKey(s.value)))
	)

/**
 * The side of `toRel` on `toFields` as a closed relation of its own (ir/cells.ts sideOf), its rows the facts its fixed
 * selection `toSelection` keeps.
 */
const closedSide = (
	toRel: ClosedTheoryRelation,
	toFields: NonEmptyReadonlyArray<LawField>,
	toSelection: ReadonlyArray<ResolvedSelector>
): CellSide<TypedLiteral> => {
	const selected = toSelection.map((s) => ({
		position: s.col.position,
		value: literalKey(s.value)
	}))
	const rows = toRel.rows.filter((row) =>
		selected.every((s) => literalKey(closedCell(row, s.position)) === s.value)
	)
	return sideOf(
		{ fields: mapNonEmpty(toRel.fields, (f) => f.name), keys: [keyFieldNames(toRel.primary)] },
		mapNonEmpty(toFields, (f) => f.name),
		rows,
		literalKey
	)
}

/** A closed side's content as two sides are one: its key and payload fields, and each row's key texts and payload. */
const sideContent = (side: CellSide<TypedLiteral>): string =>
	keyOf(
		side.key,
		side.payload,
		[...side.rows].map(([key, split]) => keyOf(key, split.payload.map(literalKey)))
	)

/**
 * The sides of closed relations the containments into them read: each by `closedSideKey`, and each distinct content
 * once, numbered in the order first built (`ordinals`), so two sides of one content are one side and one number.
 */
interface ClosedSides {
	readonly byKey: ReadonlyMap<string, CellSide<TypedLiteral>>
	readonly ordinals: ReadonlyMap<CellSide<TypedLiteral>, number>
}

/**
 * Each distinct side of a closed relation the containments into it read, by `closedSideKey`, each built once over its
 * relation's rows however many laws read it, and each of one content one side: every containment of an ordinary
 * relation's fields into a closed relation's, selected by literals, but one its roster's domain discharges. A
 * containment of any other shape reads no side, and its plan refuses it.
 */
const closedSidesOf = (laws: ReadonlyArray<TheoryLaw>): ClosedSides => {
	const sides = new Map<string, CellSide<TypedLiteral>>()
	const contents = new Map<string, CellSide<TypedLiteral>>()
	const ordinals = new Map<CellSide<TypedLiteral>, number>()
	for (const law of laws) {
		const d = law.detail
		if (
			d.kind !== "containment" ||
			d.from.rel.kind === "closed" ||
			d.to.rel.kind !== "closed" ||
			d.pairing.kind !== "scalar"
		) {
			continue
		}
		const toRel = d.to.rel
		const terms = fieldTermsOf(d.to.terms)
		const fixed = fixedSelection(d.to.selection)
		if (terms === undefined || fixed === undefined) {
			continue
		}
		const toFields = mapNonEmpty(terms, (t) => t.column)
		const toSelection = fixed.conjuncts.map((c) => c.selector)
		const key = closedSideKey(toRel, toFields, toSelection)
		if (rosterDischarges(d, toRel, toSelection) || sides.has(key)) {
			continue
		}
		const side = closedSide(toRel, toFields, toSelection)
		const content = sideContent(side)
		const known = contents.get(content)
		if (known !== undefined) {
			sides.set(key, known)
			continue
		}
		contents.set(content, side)
		ordinals.set(side, ordinals.size)
		sides.set(key, side)
	}
	return { byKey: sides, ordinals }
}

/**
 * The recognition table: each normalized law to its plan of native objects. Laws are database obligations.
 *
 * A shape the recognizer does not know is rejected, never interpreted. Each case below states the row it implements;
 * everything else is refused with UnsupportedLawFamily, naming what the compiler admits. A plan is pure data: law
 * column names, foreign key deferral and the generated CHECK predicates are settled afterwards, over every plan at once
 * (`compileLaws`), because they depend on the whole schema.
 *
 * The rules it implements, the partial projections first:
 *
 * - A side lowers to one column per term (`sideColumns`): its guarded term (`guardTerm`), the one over its earliest
 *   field, its primary key's first, under its selection, every other over every row. A field term over every row is
 *   its field, and the guarded term of a selected side and every pred term is a law column generated `CASE WHEN φ₁
 *   AND … THEN t END` STORED over its selection's conjuncts, pred(x) being `CASE WHEN x > 0 THEN x - 1 END`
 *   (scalar/natural.ts guardedTerm). A row whose side reads no tuple holds a null in the guarded column, which is all
 *   the next two rules read: one guarded column per side is exact.
 * - A key over a side is UNIQUE NULLS DISTINCT over its columns, which holds apart only the rows the side reads; one
 *   whose terms hold a range field is WITHOUT OVERLAPS over them, the range last.
 * - A containment is FOREIGN KEY MATCH SIMPLE from the source's columns, which references nothing from a row whose side
 *   reads no tuple, into a UNIQUE over exactly the target's columns, and its source's columns are indexed. The target
 *   must contain a key (`TargetKey`): a declared scalar key of its relation, or a projected key with no range term, whose
 *   conjuncts are among the target's and whose terms are among its terms. Its UNIQUE is that key's when the columns are
 *   exactly a declared key's, and otherwise a generated superkey, exact because a superkey of a key is unique.
 * - - A fixed target (`fixedTargetOf`): a target of field terms whose selection fixes fields beyond them, each by one
 *   conjunct outside a key's selection (`Fixing`), `f = literal` or `f = t` with t one of its terms, where the key's
 *   conjuncts are among the target's and its terms among the target's terms and fixed fields. The target's columns are
 *   its terms under its other conjuncts, then its fixed fields in field order, each the key's own column where it is a
 *   term of the key; the source meets each fixed field by a constant law column holding the literal or by its own
 *   column paired with t, listed again. The key implies the UNIQUE, and every containment into the same fixed fields
 *   shares it. Tried before a target keyed by its terms alone. The key implies a UNIQUE over the target's own columns
 *   too, which its selection keeps the key's fields at, with no constant on the source; a containment references
 *   whichever adds fewer indexes and columns to the whole schema, the superkey where both cost the same
 *   (`referenceChoice`, `#reference`), so a target a reverse probe out of its selection reads at its own columns, whose
 *   UNIQUE serves that probe, and a target whose superkey costs a column or a constant more, take their own columns.
 * - A coverage, a containment pairing a range field of each side, is a PERIOD foreign key from the source's columns into
 *   the target's, which must be keyed WITHOUT OVERLAPS over exactly its terms: a declared range key, or a key over its
 *   projected side. A target whose ranges may overlap within a key is refused.
 * - A family is its three axes (`#familyPlan`): the owner axis, member to an owner that holds a member, deferred, and
 *   where it carries copies the containment of the copies in their sources (`#ownerCopies`), which grizzle's own writes
 *   write, a tree's from its plain parent, its root referencing itself; the predecessor axis, each member to the one before it, whose successor ‹s›
 *   it is; and the last axis, the owner to its last member, which no member follows. A containment that rides an axis
 *   has no native of its own: its pairs and its law are on the axis's foreign key. A tree adds its interval laws as CHECKs and its copies as pairs, and a fold its accumulators' CHECK and pins.
 * - A key containing a range field is a pointwise nonoverlap rule: facts may share its scalar fields provided their
 *   ranges share no point. Its native lowering places the range last WITHOUT OVERLAPS, as the primary key or as
 *   `UNIQUE (..., range WITHOUT OVERLAPS)` for a candidate key, both under the key's own constraint name; every scalar
 *   component needs a btree_gist operator class, which Setup creates if absent and verifies. A key whose only field is
 *   a range needs none: it is `EXCLUDE USING gist (range WITH &&)` under the same name, and since an exclusion constraint
 *   is no primary key, every range-only key is a candidate key. A key with two range fields, and a primary key whose
 *   only field is a range, have no native lowering and are UnrepresentableKey at recognition.
 * - Every writer meets a range key's overlap as SQLSTATE 23P01 under the key's constraint name, which the
 *   constraint-to-LawId map turns into the range key law. A range key is no ON CONFLICT ... DO SELECT arbiter:
 *   PostgreSQL refuses an exclusion constraint there. */
export class Recognizer {
	/** Each relation's keys over projected sides, by relation name, which a containment's target may contain. */
	readonly #projectedKeys: ReadonlyMap<string, ReadonlyArray<ResolvedSide>>
	/** The keys over projected sides another key implies (`impliedKeysOf`), each by its law to the law of the key
	 * whose UNIQUE discharges it, each planned `implied` (LawPlan). */
	readonly #impliedKeys: ReadonlyMap<LawId, LawId>
	readonly #relations: Readonly<Record<string, TheoryRelation>>
	/** The same relations by name, as a containment's discharge reads them (`containmentDischarge`). */
	readonly #relationMap: ReadonlyMap<string, TheoryRelation>
	readonly #families: ReadonlyMap<FamilyKey, Family>
	/** Each family's or tree's own law, by family key. */
	readonly #familyLaws: ReadonlyMap<FamilyKey, TheoryLaw>
	/** Each family's fold laws, by family key, each at its fold's position. */
	readonly #foldLaws: ReadonlyMap<FamilyKey, ReadonlyMap<number, FoldLaw>>
	/** Each family's plan, built once for every law that reads it. */
	readonly #planned = new Map<FamilyKey, FamilyPlan>()
	/** The family axes a refill writes around, deferred whatever else decides them (analysis/theory/refill.ts). */
	readonly #refill: RefillDeferral
	/** Each closed relation's sides the containments into it read (closedSidesOf), each built once. */
	readonly #closedSides: ClosedSides
	/** How a rule over a query that lowers to foreign keys is discharged (model.ts RuleDischarge). */
	readonly #discharge: RuleDischarge
	/** The whole schema's reference choice (`referenceChoice`), which the recognizer reads and never makes: what a law
	 * model records for every model of its schema. */
	readonly references: ReferenceChoice
	/** The containments a whole containment's region reads (analysis/theory/unit.ts RegionFacts). */
	readonly #facts: RegionFacts
	/** The unrepresentable keys the model has met, each index the recognizer plans judged into it (`judge`). */
	readonly keys: KeyLedger
	/** The level of each statement of the owned schema, by its index (schema/own.ts StatedStatement `level`). */
	readonly #statedAt: ReadonlyArray<number>

	constructor(
		laws: ReadonlyArray<TheoryLaw>,
		families: ReadonlyArray<Family>,
		relations: Readonly<Record<string, TheoryRelation>>,
		discharge: RuleDischarge,
		references: ReferenceChoice,
		facts: RegionFacts,
		keys: KeyLedger,
		statedAt: ReadonlyArray<number>
	) {
		this.keys = keys
		this.#statedAt = statedAt
		const familyLaws = new Map<FamilyKey, TheoryLaw>()
		const foldLaws = new Map<FamilyKey, Map<number, FoldLaw>>()
		for (const law of laws) {
			const d = law.detail
			switch (d.kind) {
				case "family":
				case "tree":
					familyLaws.set(familyKey(d.family.id), law)
					break
				case "fold": {
					const own = foldLaws.getOrInsertComputed(
						familyKey(d.family),
						() => new Map<number, FoldLaw>()
					)
					own.set(d.fold, { law, detail: d })
					break
				}
				case "key":
				case "projectedKey":
				case "storedKey":
				case "check":
				case "domain":
				case "containment":
				case "rule":
					break
			}
		}
		this.#impliedKeys = impliedKeysOf(laws)
		this.#projectedKeys = projectedKeysOf(laws, this.#impliedKeys)
		this.#relations = relations
		this.#relationMap = new Map(Object.entries(relations))
		this.#facts = facts
		this.#families = new Map(families.map((f) => [familyKey(f.id), f] as const))
		this.#familyLaws = familyLaws
		this.#foldLaws = foldLaws
		this.#refill = refillDeferral(families)
		this.#closedSides = closedSidesOf(laws)
		this.#discharge = discharge
		this.references = references
	}

	/**
	 * The number of a closed side a containment's plan reads (closedSidesOf), one per content: what a ClosedCheck's
	 * identity reads of its side.
	 */
	closedSideOrdinal(side: CellSide<TypedLiteral>): number {
		return defined(
			this.#closedSides.ordinals.get(side),
			"a ClosedCheck's side, one the recognizer built"
		)
	}

	/** Whether a refill writes around `family`'s `axis`, its owner or its predecessor axis, so it is deferred. */
	refillDeferred(axis: "owner" | "predecessor", family: Family): boolean {
		return (axis === "owner" ? this.#refill.owner : this.#refill.predecessor).has(
			familyKey(family.id)
		)
	}

	plan(law: TheoryLaw): LawPlan {
		const loc = law.loc
		const d = law.detail
		const done = (natives: ReadonlyArray<NativePlan>): LawPlan => nativePlan(law, natives)
		switch (d.kind) {
			case "key":
				switch (d.rel.kind) {
					case "closed":
						return migrationPlan(law)
					case "stored":
						defect(
							`a candidate key over ${d.rel.name}: ownership owns a key over a derived relation projected`
						)
					case "relation":
						return done(this.#key(d, d.rel))
				}
			case "projectedKey":
				switch (d.side.rel.kind) {
					case "closed":
						return migrationPlan(law)
					case "relation": {
						const by = this.#impliedKeys.get(law.id)
						return by === undefined
							? done(this.#projectedKey(d.side, loc))
							: impliedPlan(law, { kind: "key", law: by }, [])
					}
				}
			case "storedKey":
				return done([storedKey(this.keys, d, loc)])

			case "check":
				return d.rel.kind === "closed"
					? migrationPlan(law)
					: done([
							{
								kind: "TableCheck",
								relation: d.rel,
								name: d.name,
								named: d.named,
								predicate: d.predicate
							}
						])
			case "domain":
				return { discharge: "domain", law, domain: d.owned, natives: [], rules: [] }
			case "containment":
				return this.#containment(law, d, loc, done)
			case "rule":
				return this.#rule(law, ruleRoute(law, d, this.#relations, this.#discharge), loc, done)
			case "family":
			case "tree": {
				const planned = this.#familyPlan(d.family.id, loc)
				return {
					discharge: "installed",
					law,
					natives: this.#familyNatives(planned, law.id),
					rules: planned.rules
				}
			}
			case "fold": {
				const planned = this.#familyPlan(d.family, loc)
				return done([
					...defined(planned.folds[d.fold], `the columns of fold ${d.fold} of its family`),
					planned.axes.predecessor.foreignKey,
					planned.axes.last.foreignKey,
					...this.#axisNatives(planned, ["predecessor", "last"]),
					...conditionsOf(planned, law.id)
				])
			}
		}
	}

	/** A rule over a query, as its route discharges it: by the migration, by its parts' foreign keys, each a containment
	 * deferred to COMMIT, which its triggers judged there, or by its triggers. */
	#rule(
		law: TheoryLaw,
		route: RuleRoute,
		loc: SourceLoc,
		done: (natives: ReadonlyArray<NativePlan>) => LawPlan
	): LawPlan {
		switch (route.kind) {
			case "migration":
				return migrationPlan(law)
			case "write":
				return done(
					route.parts.flatMap((p, i) =>
						this.#scalarContainment(p.from, p.to, "deferred", loc, { law: law.id, part: i })
					)
				)
			case "trigger":
				return judgedPlan(law, route.rule, judgeHolder, [])
		}
	}

	/** A scalar key is PRIMARY KEY or UNIQUE; a range key places its range field last
	 * WITHOUT OVERLAPS, or, alone, is an exclusion constraint under the key's name. */
	#key(
		d: Extract<TheoryLaw["detail"], { readonly kind: "key" }>,
		rel: RelationInfo
	): ReadonlyArray<NativePlan> {
		const key = d.key
		if (isPrimaryKey(key)) {
			const generations = keyGenerationCheck(rel)
			return [primaryKeyPlan(rel, key), ...(generations === undefined ? [] : [generations])]
		}
		if (key.kind === "scalar") {
			return [ownedUnique(rel, key.fields)]
		}
		return [
			{
				kind: "WithoutOverlaps",
				relation: rel,
				key: {
					kind: "candidate",
					scalars: key.scalars.map((f) => fieldColumn(f)),
					range: fieldColumn(key.range),
					declared: key
				}
			}
		]
	}

	/** A key over a projected side: UNIQUE NULLS DISTINCT over its columns, or WITHOUT OVERLAPS over them where one term
	 * is a range field, its law column last. */
	#projectedKey(side: ResolvedSide, loc: SourceLoc): ReadonlyArray<NativePlan> {
		const relation = tableOf(side.rel)
		const columns = sideColumns(side)
		const range = rangeTermOf(this.keys, side, loc)
		const subject: LawIndexSubject = { kind: "key", side: sideSubject(side) }
		if (range === undefined) {
			return [...lawColumns(columns), judgedUnique(this.keys, relation, columns, subject, loc)]
		}
		const column = sideColumnOf(side)
		const rangeColumn = column(range)
		const scalars = side.terms.filter((t) => t !== range).map(column)
		judge(
			this.keys,
			loc,
			subject,
			mapNonEmpty(appendNonEmpty(scalars, rangeColumn), plannedText),
			plannedGist(scalars, rangeColumn)
		)
		return [
			...lawColumns(columns),
			{
				kind: "WithoutOverlaps",
				relation,
				key: { kind: "projected", scalars, range: rangeColumn }
			}
		]
	}

	#containment(
		law: TheoryLaw,
		d: Extract<TheoryLaw["detail"], { readonly kind: "containment" }>,
		loc: SourceLoc,
		done: (natives: ReadonlyArray<NativePlan>) => LawPlan
	): LawPlan {
		const fromRel = d.from.rel
		const toRel = d.to.rel
		if (fromRel.kind === "stored" || toRel.kind === "stored") {
			defect(
				`a containment between ${d.from.relation} and ${d.to.relation} planned natively: the theory judges one with a stored derived side as a rule over a query (analysis/theory/laws.ts readByRule)`
			)
		}
		if (fromRel.kind === "closed") {
			if (toRel.kind !== "closed") {
				return refuseWith({
					_tag: "UnsupportedLawFamily",
					at: loc,
					capability: { kind: "openTarget", from: d.from.relation, to: d.to.relation }
				})
			}
			return migrationPlan(law)
		}
		if (toRel.kind === "closed") {
			switch (d.pairing.kind) {
				case "range":
					return refuseWith({
						_tag: "UnsupportedLawFamily",
						at: loc,
						capability: { kind: "coverageIntoClosed", to: d.to.relation }
					})
				case "scalar":
					return this.#intoClosed(law, d, fromRel, toRel, loc, done)
			}
		}
		const lowers = d.lowers
		/** A copy riding a family axis states its base pins on the axis's source (`#pin`) whichever way the axis is
		 * discharged: the pin holds the copy at its start where the axis begins, a row the containment selects none
		 * of, so a judged axis's probes hold it no more than its foreign key would. */
		const ridden =
			lowers.kind === "rides"
				? { planned: this.#familyPlan(lowers.family, loc), axis: lowers.axis }
				: undefined
		const pins = ridden === undefined ? [] : conditionsOf(ridden.planned, law.id)
		const axis = ridden?.planned.axes[ridden.axis]
		if (ridden !== undefined && axis !== undefined) {
			switch (axis.kind) {
				case "native":
					return done([
						axis.foreignKey,
						...this.#axisNatives(ridden.planned, [ridden.axis]),
						...pins
					])
				case "judged": {
					const riding = axis.riders.carrying.get(law.id) ?? axis.riders.base
					if (riding.kind === "implied") {
						return impliedPlan(
							law,
							{ kind: "rule", law: ridden.planned.law.id, part: riding.part },
							pins
						)
					}
				}
			}
		}
		const discharge = containmentDischarge(
			law,
			d,
			this.#projectedKeys,
			this.#relationMap,
			this.#facts,
			this.#statedDeferral(law, d)
		)
		switch (discharge.kind) {
			case "native":
				return done([
					...(d.pairing.kind === "range"
						? this.#coverage(d, d.pairing, loc)
						: this.#scalarContainment(d.from, d.to, this.#statedDeferral(law, d), loc, {
								law: law.id,
								part: 0
							})),
					...pins
				])
			case "judged":
				return judgedPlan(law, discharge.rule, discharge.holder, pins)
		}
	}

	/**
	 * A containment of an open relation's side into a closed relation's: a lone closed-id field contained in its own
	 * roster's unselected id is discharged by the roster's domain, which types the field, whatever rows the source
	 * selects (`rosterPlan`), and so is one whose target side holds a row at every combination of the handles its source
	 * fields can be (ir/scalar.ts closedHandles) and states no payload, which every value the source's types admit meets; every other is a
	 * ClosedCheck, a table CHECK on the source reading the target side's constant at the row's codes, holding vacuously
	 * outside the source's selection. The target side is a closed relation of its own
	 * (ir/cells.ts sideOf), its rows the target's facts its fixed selection keeps, keyed by the smallest declared key it
	 * contains or else by all its fields. Each of its key fields is a closed id, and its source a field of that
	 * roster's type, so every digit of its mixed-radix index is a code its column's roster domain proves in range; a
	 * side keyed by an open-typed field has no such index, and is refused.
	 */
	#intoClosed(
		law: TheoryLaw,
		d: Extract<TheoryLaw["detail"], { readonly kind: "containment" }>,
		fromRel: RelationInfo,
		toRel: ClosedTheoryRelation,
		loc: SourceLoc,
		done: (natives: ReadonlyArray<NativePlan>) => LawPlan
	): LawPlan {
		const what = "a containment into a closed relation"
		const fromFields = fieldsOf(d.from, loc)
		const toFields = fieldsOf(d.to, loc)
		const toSelection = literalsOf(d.to, loc)
		if (rosterDischarges(d, toRel, toSelection)) {
			return rosterPlan(law)
		}
		const side = defined(
			this.#closedSides.byKey.get(closedSideKey(toRel, toFields, toSelection)),
			"the side of a containment into a closed relation, built once for every law that reads it"
		)
		/** The source field each target field meets, by the containment's pairs. */
		const sourceOf = (target: LawField): LawField =>
			fromFields[toFields.indexOf(target)] ??
			refuse("MalformedDescription", loc, `${what} pairing every field of ${d.to.relation}`)
		const targetField = (name: string): LawField =>
			toFields.find((f) => f.name === name) ??
			refuse("MalformedDescription", loc, `${what} over fields of ${d.to.relation}, not ${name}`)
		const keyPairs = mapNonEmpty(side.key, (name) => {
			const target = targetField(name)
			const source = sourceOf(target)
			const targetRoster = rosterOf(baseOf(target.type))
			if (targetRoster === undefined) {
				return refuseWith({
					_tag: "UnsupportedLawFamily",
					at: loc,
					capability: {
						kind: "openKeyed",
						to: d.to.relation,
						fields: toFields.map((f) => f.name),
						field: name
					}
				})
			}
			if (rosterOf(baseOf(source.type))?.closed !== targetRoster.closed) {
				return refuseWith({
					_tag: "UnsupportedLawFamily",
					at: loc,
					capability: {
						kind: "rosterApart",
						from: d.from.relation,
						field: source.name,
						roster: targetRoster.closed
					}
				})
			}
			return {
				source: fieldColumn(source),
				target,
				handles: defined(
					closedHandles(source.type),
					"a containment's source field of a closed-id target's roster, a closed id"
				)
			}
		})
		const payloadPairs = side.payload.map((name) => {
			const target = targetField(name)
			return { source: fieldColumn(sourceOf(target)), target }
		})
		/** The source's key fields' types prove the law where the side holds a row at every combination of the handles
		 * they can be (ir/scalar.ts closedHandles; ir/cells.ts holdsEvery) and states no payload: every row of the source
		 * holds it, so no object checks it. */
		const proved =
			payloadPairs.length === 0 &&
			holdsEvery(
				side.rows.size,
				(key) => side.rows.has(key),
				mapNonEmpty(
					keyPairs,
					(pair) => new Set(pair.handles.map((handle) => literalKey({ kind: "handle", handle })))
				)
			)
		if (proved) {
			return rosterPlan(law)
		}
		return done([
			{
				kind: "ClosedCheck",
				relation: fromRel,
				target: toRel,
				side,
				keyPairs: mapNonEmpty(keyPairs, ({ source, target }) => ({ source, target })),
				payloadPairs,
				guard: d.from.selection.conjuncts
			}
		])
	}

	/**
	 * The deferral of a stated containment's foreign key: the schema-wide rule's where the level that states it is the
	 * level of one of its sides' relations, whose writes a compile over that level orders by it; deferred where it is
	 * neither's, a law of a level above both (schema/own.ts checkLevels), which no compile of either relation's level
	 * knows, so none orders its writes by it, and a write of that level making both sides in two statements, the
	 * source's first, meets it only at the COMMIT, as a write of its own level would where its statements were ordered.
	 */
	#statedDeferral(
		law: TheoryLaw,
		d: Extract<LawDetail, { readonly kind: "containment" }>
	): "rule" | "deferred" {
		const at = defined(
			this.#statedAt[defined(law.statements[0], "a stated law's first statement")],
			"a statement's level"
		)
		const own = [d.from.relation, d.to.relation].some((r) => this.#relationMap.get(r)?.level === at)
		return own ? "rule" : "deferred"
	}

	/**
	 * A containment from one side into another: a foreign key MATCH SIMPLE from the source's columns into the target's
	 * (`#reference`), the UNIQUE over the target's columns it references, the law columns either side reads, and the index
	 * over the source's columns. A fixed target referenced at its fixed fields too is met by constant law columns and by
	 * the source's own columns listed again, so the index over its columns alone serves every probe. Its deferral is the
	 * schema-wide rule's for a stated containment, and deferred for a part of a lowered rule over a query, which its
	 * triggers judged at COMMIT.
	 */
	#scalarContainment(
		from: ResolvedSide,
		to: ResolvedSide,
		deferral: "rule" | "deferred",
		loc: SourceLoc,
		part: PartRef
	): ReadonlyArray<NativePlan> {
		const fromRel = tableOf(from.rel)
		const toRel = tableOf(to.rel)
		const sourceColumns = sideColumns(from)
		const reference = this.#reference(to, sourceColumns, fromRel, toRel, loc, part)
		const containment = `the containment of ${sideText(from)} in ${sideText(to)}`
		const sides = { from: sideSubject(from), to: sideSubject(to) }
		return [
			...lawColumns(reference.columns),
			...lawColumns(reference.targetColumns),
			...this.#targetUnique(toRel, reference.targetColumns, sides, loc),
			{
				kind: "ForeignKey",
				relation: fromRel,
				target: toRel,
				pairs: pairColumns(reference.columns, reference.targetColumns, containment),
				deferral,
				laws: [part.law],
				reverse: reverseProbe(toRel, () =>
					plannedReverse(
						this.keys,
						sourceColumns,
						{ kind: "containmentIndex", relation: fromRel.name, ...sides },
						loc
					)
				)
			}
		]
	}

	/**
	 * The UNIQUE a reference into `columns` of `r` needs, `sides` the containment's that references it: none where their
	 * KeyColumnSet is a declared scalar key's, whose own key law installs it, else a generated one, whose entry is
	 * bounded as a key's is. A generated one over a KeyColumnSet another plan states is that one key (model.ts
	 * nativeIdentity).
	 */
	#targetUnique(
		r: RelationInfo,
		columns: NonEmptyReadonlyArray<PlannedColumn>,
		sides: { readonly from: SideSubject; readonly to: SideSubject },
		loc: SourceLoc
	): ReadonlyArray<NativePlan> {
		const fields = columns.flatMap((c): ReadonlyArray<NativeColumn> =>
			c.kind === "field" ? [c] : []
		)
		const declared =
			isNonEmpty(fields) &&
			fields.length === columns.length &&
			declaredKeyOf(r, scalarKeySet(r.name, fields)) !== undefined
		if (declared) {
			return []
		}
		return [
			judgedUnique(
				this.keys,
				r,
				columns,
				{ kind: "containmentUnique", relation: r.name, ...sides },
				loc
			)
		]
	}

	/**
	 * How the part `part` references its target, a target a key of its relation holds apart (`keyHolds`), into a UNIQUE
	 * that key implies: a fixed target (`fixedTargetOf`) at its terms and fixed fields where the whole schema's choice
	 * takes that shared UNIQUE for the part (`references`), else at its own columns, which the key holding it implies
	 * too, since its selection holds the key's and fixes each of the key's fields beyond its terms, or its terms hold
	 * the key's. A target no key holds is refused, a containment the judge does not hold whole: no UNIQUE the law model
	 * may add holds it apart.
	 */
	#reference(
		to: ResolvedSide,
		source: NonEmptyReadonlyArray<PlannedColumn>,
		fromRel: RelationInfo,
		toRel: RelationInfo,
		loc: SourceLoc,
		part: PartRef
	): Reference {
		if (!keyHolds(this.#projectedKeys, to)) {
			return refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: {
					kind: "unkeyedTarget",
					target: toRel.name,
					side: { relation: to.relation, terms: to.terms.map(termText) }
				}
			})
		}
		const fixed = fixedTargetOf(this.#projectedKeys, to, source, fromRel, toRel)
		return fixed !== undefined && takesShared(this.references, part)
			? fixed
			: { columns: source, targetColumns: sideColumns(to) }
	}

	/**
	 * A coverage: each source fact's range covered by the union of the ranges of the target facts it meets at its scalar
	 * terms. Each selected side's terms are law columns (`sideColumns`); the target must be keyed WITHOUT OVERLAPS over
	 * exactly its terms, by a declared range key of an unselected target or by a key over its projected side, so the
	 * target facts one source fact meets hold disjoint ranges; and the law is `FOREIGN KEY (f…, PERIOD s) REFERENCES B
	 * (g…, PERIOD t)`, NO ACTION, deferred by the schema-wide rule, with the index over its referencing columns. A target
	 * whose ranges may overlap within a key is refused. Grouped by at least one scalar term: PostgreSQL's PERIOD foreign
	 * key compares a scalar column before its period.
	 */
	#coverage(
		d: Extract<TheoryLaw["detail"], { readonly kind: "containment" }>,
		pairing: {
			readonly from: RangeTerm
			readonly to: RangeTerm
			readonly pair: (typeof d.pairs)[number]
		},
		loc: SourceLoc
	): ReadonlyArray<NativePlan> {
		const from = d.from
		const to = d.to
		const fromRel = tableOf(from.rel)
		const toRel = tableOf(to.rel)
		if (!d.pairs.includes(pairing.pair)) {
			return refuse(
				"MalformedDescription",
				loc,
				"a coverage law whose range pair is one of its pairs"
			)
		}
		const sourceColumn = sideColumnOf(from)
		const targetColumn = sideColumnOf(to)
		const range = { source: sourceColumn(pairing.from), target: targetColumn(pairing.to) }
		const scalars = d.pairs.flatMap((p) =>
			p === pairing.pair ? [] : [{ source: sourceColumn(p.from), target: targetColumn(p.to) }]
		)
		if (!isNonEmpty(scalars)) {
			return refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: { kind: "ungroupedCoverage", from: from.relation, to: to.relation }
			})
		}
		const toKey = rangeKeySet(
			toRel.name,
			to.terms.flatMap((t) => (t.column === pairing.to.column ? [] : [fieldColumn(t.column)])),
			fieldColumn(pairing.to.column)
		)
		const declared =
			to.selection.conjuncts.length === 0 &&
			to.terms.every((t) => t.kind === "field") &&
			declaredKeyOf(toRel, toKey) !== undefined
		const projected = (this.#projectedKeys.get(to.relation) ?? []).some((k) => sameSide(k, to))
		if (!declared && !projected) {
			return refuseWith({
				_tag: "UnsupportedLawFamily",
				at: loc,
				capability: { kind: "unkeyedCoverage" }
			})
		}
		return [
			...lawColumns(sideColumns(from)),
			...lawColumns(sideColumns(to)),
			{
				kind: "PeriodForeignKey",
				relation: fromRel,
				target: toRel,
				pairs: scalars,
				range,
				reverse: reverseProbe(toRel, () =>
					plannedPeriodReverse(
						this.keys,
						mapNonEmpty(scalars, (p) => p.source),
						range.source,
						{
							kind: "coverageIndex",
							relation: fromRel.name,
							from: sideSubject(from),
							to: sideSubject(to)
						},
						loc
					)
				)
			}
		]
	}

	/** The relation a family names, an ordinary one: the theory admits no family over a closed relation. */
	relation(name: string): RelationInfo {
		const r = this.#relations[name]
		if (r === undefined) {
			defect(`the relation ${name} a family names, which the theory typed`)
		}
		return tableOf(r)
	}

	/** The fold law at `fold` of the family `key`, which the theory states for every fold it resolves. */
	foldLaw(key: FamilyKey, fold: number): FoldLaw {
		return defined(
			this.#foldLaws.get(key)?.get(fold),
			`the law of fold ${fold} of the family ${key}`
		)
	}

	/** The natives of the family's own law: everything the family plans, and its own row conditions. */
	#familyNatives(planned: FamilyPlan, law: LawId): ReadonlyArray<NativePlan> {
		return [...planned.natives, ...conditionsOf(planned, law)]
	}

	/** The law column and UNIQUE natives the named axes' foreign keys read. */
	#axisNatives(planned: FamilyPlan, axes: ReadonlyArray<AxisKind>): ReadonlyArray<NativePlan> {
		return axes.flatMap((a) => planned.axes[a].natives)
	}

	/**
	 * A family's natives, planned once:
	 *
	 * - its columns: the index, a field when ordered and a drawn ‹i› when counted; the drawn successor ‹s› on each
	 *   member, the slot after its own where a member follows it and its own slot at its group's last; ‹p›, the
	 *   generated pred of the index; ‹pn›, the generated pred of the count on the owner; ‹k⁺›, the owner's first key
	 *   field where its count is above 0, the one guarded column of the holding reference's target; and for a tree ‹parent₀›,
	 *   its parent where its start is above 0, the one guarded group column, after its root fields. One guarded column
	 *   per side is exact: MATCH SIMPLE and UNIQUE NULLS DISTINCT both pass over a row with any null column;
	 * - its key, `UNIQUE (g…, i)` over its planned group, with `CHECK (‹i› >= 0)` for a counted index, which as a law
	 *   column has no natural domain to keep it there;
	 * - no successor key: each member is the predecessor of at most one because its key is unique and ‹p›, the index's
	 *   pred, NULL at slot 0, is injective, so `UNIQUE (g…, ‹p›)` would state nothing the key does not; and the
	 *   predecessor axis's reverse probe binds the member's own key, (g…, i), which the key's index serves, one row;
	 * - its three axes (`#axis`), each carrying its pairs: the former's (a tree's interval copies, a fold's
	 *   accumulators) and every containment's that rides it. The owner axis is its holding reference
	 *   (`#holdingReference`), (g…) into (‹k⁺›, k…), deferred, which holds every member's owner to one with a member, its
	 *   count above 0, and where it carries copies, their foreign key from (g…) and the copies into the owner's key and
	 *   their sources, which a key WITHOUT OVERLAPS never is, as the owner's key alone may be (42830). The predecessor
	 *   axis, (g…, ‹p›, i) into (g…, i, ‹s›), holds each member's predecessor to one it follows, whose successor is its
	 *   slot; the last axis, (k…, ‹pn›, ‹pn›) into (g…, i, ‹s›), holds the owner's last slot to a member that none
	 *   follows, its successor its own slot. So a member past the last slot is refused: the member at n names the one at
	 *   n − 1 its predecessor, whose successor the last axis holds at n − 1, and with the slots' key and the predecessor
	 *   axis's closure each owner's members are exactly 0 … n − 1. No member holds its owner's count, so no edit of a
	 *   family rewrites the members it does not move: an append writes its owner, its appended members and the one
	 *   member before them, whose successor it becomes;
	 * - every base pin of a carried copy, the copy's first law's: `i > 0 OR f = s` on a predecessor copy, `n > 0 OR
	 *   f = s` on a last copy and `start > 0 OR f = s` on a tree's owner copy, `s` the copy's start: an accumulated
	 *   field's, or a hidden accumulator's identity;
	 * - a tree's owner axis copies from its guarded group, (r…, ‹parent₀›) and the copies into its primary key
	 *   (r…, start) and their sources, so it names each member's parent and no root, which is its axis's base: a root's
	 *   copies are their starts, by their pins, and its ‹s› its own slot, by the tree's CHECK: a tree is written whole
	 *   and rewritten by deletion, its copies drawn with its nodes (`#ownerCopies`);
	 * - for a tree, the CHECK of T2, the root pin (each root, outside the family, holds `at = 0` and its successor
	 *   `at`), T3 and T6; its primary key (r…, start) is T1;
	 * - for each fold, its hidden accumulators and the CHECK of its combine, `after = combine(before, x)` where its step
	 *   selection holds and `after = before` where it does not, compared in exact arithmetic: an after is drawn, never
	 *   generated, since a count's, a sum's and a max's combine is not total in its carrier.
	 */
	#familyPlan(id: FamilyName, loc: SourceLoc): FamilyPlan {
		const key = familyKey(id)
		const known = this.#planned.get(key)
		if (known !== undefined) {
			return known
		}
		const family = defined(
			this.#families.get(key),
			`the family ${id.owner}.${id.count}, which the theory resolved`
		)
		const law = defined(this.#familyLaws.get(key), `the law of the family ${id.owner}.${id.count}`)
		const planned = new FamilyPlanner(this, family, law, loc).plan()
		this.#planned.set(key, planned)
		return planned
	}
}

/** A fold's law with its detail, which names its step side. */
interface FoldLaw {
	readonly law: TheoryLaw
	readonly detail: Extract<TheoryLaw["detail"], { readonly kind: "fold" }>
}

/** The row conditions `law` states over a family, one generated CHECK per relation. */
const conditionsOf = (planned: FamilyPlan, law: LawId): ReadonlyArray<NativePlan> =>
	[...(planned.conditions.get(law)?.values() ?? [])].flatMap((c) => {
		const native = c.native()
		return native === undefined ? [] : [native]
	})

/** The literal one a count's combine adds, and the application of a combine's operation, as a description. */
const combineBuild = {
	one: naturalLiteral(1n),
	apply: (fn: CombineFn, left: ExprDesc, right: ExprDesc): ExprDesc => ({
		kind: "compute",
		fn,
		args: [left, right]
	})
} as const

/** The start of a carried copy's source: an accumulated field's, or a hidden accumulator's identity; none for any other. */
interface CopyStart {
	readonly start: TypedLiteral
	readonly type: ScalarType
}

/** A fold's accumulator an axis carries: the column, its fold and plane, and whether it is the step's before or after. */
interface CarriedAccumulator {
	readonly column: PlannedColumn
	readonly fold: FamilyFold
	/** The fold's number among its family's folds, which names its law. */
	readonly at: number
	readonly plane: FoldPlane
	readonly side: "before" | "after"
}

/** The part of a family's law its holding axis's rule judges. */
const holdingPart: RulePart = { kind: "axis", axis: "holding" }

/** The part of a family's law its owner axis's rule judges, where that axis carries copies. */
const ownerPart: RulePart = { kind: "axis", axis: "owner" }

/** One family's natives as `Recognizer.#familyPlan` states them, planned by one walk. */
class FamilyPlanner {
	readonly #recognizer: Recognizer
	readonly #family: Family
	readonly #law: TheoryLaw
	readonly #loc: SourceLoc
	readonly #member: RelationInfo
	readonly #owner: RelationInfo
	/** Each drawn law column of the family, by its identifier. */
	readonly #drawn = new Map<ColumnIdent, LawColumnPlan>()
	/** Each hidden fold accumulator's start, its plane's identity, by its identifier. */
	readonly #hidden = new Map<ColumnIdent, CopyStart>()
	readonly #conditions = new Map<LawId, Map<string, RowConditions>>()
	/** The recognizer's ledger, each index the family plans judged into it (`judge`). */
	readonly #keys: KeyLedger

	constructor(recognizer: Recognizer, family: Family, law: TheoryLaw, loc: SourceLoc) {
		this.#recognizer = recognizer
		this.#keys = recognizer.keys
		this.#family = family
		this.#law = law
		this.#loc = loc
		this.#member = recognizer.relation(family.member.name)
		this.#owner = recognizer.relation(family.owner.name)
	}

	plan(): FamilyPlan {
		const f = this.#family
		const member = this.#member
		const owner = this.#owner
		const tree = f.shape.kind === "tree" ? f.shape : undefined
		const next = lawColumn(
			this.#draw(f.next, member, f.count, { kind: "next", family: f.id }, this.#familyNamed("next"))
		)
		const index: PlannedColumn =
			f.shape.index.kind === "field"
				? fieldColumn(f.shape.index.field)
				: lawColumn(
						this.#draw(
							f.shape.index.column,
							member,
							f.count,
							{ kind: "index", family: f.id },
							this.#familyNamed("index")
						)
					)
		const folds = f.folds.map((fold, i) => this.#foldColumns(fold, i))
		const group: NonEmptyReadonlyArray<PlannedColumn> =
			tree === undefined
				? mapNonEmpty(f.group, (g) => fieldColumn(g.member))
				: appendNonEmpty(
						tree.root.map(fieldColumn),
						lawColumn({
							kind: "term",
							relation: member,
							term: { kind: "field", field: tree.parent.name, column: tree.parent },
							selection: this.#members(tree.start)
						})
					)
		const ownerKey = mapNonEmpty(f.group, (g) => fieldColumn(g.owner))
		const pred: PlannedColumn =
			index.kind === "field"
				? lawColumn({
						kind: "term",
						relation: member,
						term: { kind: "pred", field: index.field.name, column: index.field },
						selection: { conjuncts: [] }
					})
				: lawColumn({
						kind: "indexPred",
						relation: member,
						named: { kind: "predecessor", owner: f.id.owner, count: f.id.count, family: f.law },
						field: f.count,
						index: index.column
					})
		const lastPred = lawColumn({
			kind: "term",
			relation: owner,
			term: { kind: "pred", field: f.count.name, column: f.count },
			selection: { conjuncts: [] }
		})
		const familyKeyColumns = appendNonEmpty(group, index)
		const predecessorSlot = appendNonEmpty(group, pred)
		const lastBase = appendNonEmpty(ownerKey, lastPred)
		const ownerTargets = ownerKey
		/** Each member at its slot and its successor, which the predecessor axis references by the member after it, its
		 * successor's slot its index, and the last axis by the owner's last slot, its successor that slot again. */
		const successors = appendNonEmpty(familyKeyColumns, next)
		const predecessorBase = appendNonEmpty(predecessorSlot, index)
		const lastSlots = appendNonEmpty(lastBase, lastPred)
		const carried = {
			owner: this.#carried("owner", f.axes.owner, group, ownerTargets),
			predecessor: this.#carried("predecessor", f.axes.predecessor, predecessorBase, successors),
			last: this.#carried("last", f.axes.last, lastSlots, successors)
		}
		const memberGroup = mapNonEmpty(f.group, (g) => fieldColumn(g.member))
		const keyed = tree === undefined ? memberGroup : group
		const holding = this.#holdingAxis(group, keyed, ownerKey)
		/** The owner axis where it carries copies, which grizzle's own writes write on the members (write/family/copies.ts):
		 * the containment of each member's group and copies in its owner's key and their sources (`#ownerCopies`). Where
		 * it carries none it is no axis of its own: the holding axis names each member's owner, and a reference into the
		 * owner's key would prove nothing it does not. */
		const [copied] = carried.owner
		if (copied !== undefined && tree === undefined && owner.mutable && !member.mutable) {
			refuseWith({
				_tag: "UnsupportedLawFamily",
				at: this.#loc,
				capability: {
					kind: "closedCopies",
					member: member.name,
					owner: owner.name,
					column: plannedText(copied.to),
					family: familyText(this.#shape())
				}
			})
		}
		const copies = isNonEmpty(carried.owner)
			? this.#ownerCopies(
					carried.owner,
					{ relation: member, base: group, keyed },
					{ relation: owner, base: ownerTargets },
					holding
				)
			: undefined
		const axes: FamilyPlan["axes"] = {
			owner: copies ?? holding,
			predecessor: this.#axis(
				"predecessor",
				carried.predecessor,
				{ relation: member, base: predecessorBase, keyed: familyKeyColumns },
				{ relation: member, base: successors },
				index.kind === "field" && !this.#recognizer.refillDeferred("predecessor", f)
					? "immediate"
					: "deferred"
			),
			last: this.#axis(
				"last",
				carried.last,
				{ relation: owner, base: lastSlots, keyed: lastBase },
				{ relation: member, base: successors },
				"deferred"
			)
		}

		const own = this.#conditionsFor(this.#law.id, member)
		if (tree !== undefined) {
			this.#treeConditions(own, tree, index, next)
		} else if (index.kind === "law") {
			own.add(cmp("ge", own.column(index), naturalLiteral(0n)))
		}
		for (const kind of ["owner", "predecessor", "last"] as const) {
			for (const p of carried[kind]) {
				this.#pin(kind, p, index)
			}
		}
		for (const [i, fold] of f.folds.entries()) {
			this.#combine(fold, i)
		}

		const natives: ReadonlyArray<NativePlan> = [
			...lawColumns([next, index, pred, ...group, lastPred]),
			judgedUnique(
				this.#keys,
				member,
				familyKeyColumns,
				{ kind: "numbering", relation: member.name, family: familySubject(this.#shape()) },
				this.#loc
			),
			...holding.natives,
			...(holding.kind === "native" ? [holding.foreignKey] : []),
			...(copies === undefined
				? []
				: [...copies.natives, ...(copies.kind === "native" ? [copies.foreignKey] : [])]),
			...axes.predecessor.natives,
			axes.predecessor.foreignKey,
			...axes.last.natives,
			axes.last.foreignKey
		]
		return {
			family: f,
			law: this.#law,
			member,
			owner,
			natives,
			axes,
			rules: [holding, ...(copies === undefined ? [] : [copies])].flatMap((axis) =>
				axis.kind === "judged" ? axis.rules : []
			),
			conditions: this.#conditions,
			folds
		}
	}

	/** A drawn law column of the family, `ident` the identifier the theory named it by, `named` what it is at the
	 * naming door. */
	#draw(
		ident: ColumnIdent,
		relation: RelationInfo,
		field: LawField,
		draws: Drawn,
		named: DrawnStatement
	): LawColumnPlan {
		const column: LawColumnPlan = { kind: "drawn", relation, field, draws, named }
		this.#drawn.set(ident, column)
		return column
	}

	/** A drawn column of the family that is no fold's, at the naming door. */
	#familyNamed(kind: "next" | "index"): DrawnStatement {
		const { id, law } = this.#family
		return { kind, owner: id.owner, count: id.count, family: law }
	}

	/**
	 * The family's owner axis where it carries copies: each member's group, a tree's root fields and its parent where its
	 * start is above 0, with each copy it carries, contained in its owner's key, a tree's parent's root fields and start,
	 * with each copy's source, every column a field. No foreign key writes a copy: a write that changes a source its owner
	 * axis carries writes its members' copies itself, in the statement that changes it (write/family/copies.ts), and a
	 * tree's are drawn as its nodes are. Where a write changes its target (`targetDischarge`), a mutable owner, or
	 * one whose copies its own owner axis rewrites in place, the axis is judged, with no foreign key, UNIQUE or law
	 * column of its own: the family's law holds the containment of the pairs it states itself, its formers' (`ruleOf`),
	 * by its row probes, and each containment that rides the axis is discharged by itself (`#containment`), as one that
	 * rides no axis is. Into a target no write changes it is its foreign key, NO ACTION, deferred where a refill writes
	 * around it: no row it references is ever updated, so no copy is rewritten (pantry's Node and learning-commons'
	 * Outline among them). A copy of a law column, a fold's hidden accumulator, is no field a containment of terms states,
	 * so such an axis stays its foreign key, NO ACTION, which PostgreSQL checks at the end of the statement that changes
	 * its target, by which the statement's own write of the copies stands.
	 */
	#ownerCopies(
		pairs: NonEmptyReadonlyArray<CarriedPair>,
		source: {
			readonly relation: RelationInfo
			readonly base: NonEmptyReadonlyArray<PlannedColumn>
			readonly keyed: NonEmptyReadonlyArray<PlannedColumn>
		},
		target: {
			readonly relation: RelationInfo
			readonly base: NonEmptyReadonlyArray<PlannedColumn>
		},
		holding: AxisPlan
	): AxisPlan {
		const f = this.#family
		const owner = this.#owner
		/** Its foreign key's deferral: deferred where a refill writes around it, a tree's immediate, any other's by the
		 * cycles of the foreign keys that order a write's statements. */
		const deferral: ForeignKeyDeferral = this.#recognizer.refillDeferred("owner", f)
			? "deferred"
			: f.shape.kind === "tree"
				? "immediate"
				: "cycle"
		const native = (): AxisPlan => this.#axis("owner", pairs, source, target, deferral)
		const termOf = (field: LawField): ResolvedTerm => ({
			kind: "field",
			field: field.name,
			column: field
		})
		const fieldOf = (c: PlannedColumn): LawField | undefined =>
			c.kind === "field" ? c.field : undefined
		const groupPairs = mapNonEmpty(f.group, (g) => ({
			from: termOf(g.member),
			to: termOf(g.owner)
		}))
		/** Each carried pair as a containment of terms states it, none where one copies a law column (`lawColumns`). */
		const terms = pairs.map((p) => {
			const from = fieldOf(p.from)
			const to = fieldOf(p.to)
			return from === undefined || to === undefined
				? undefined
				: { from: termOf(from), to: termOf(to), laws: p.laws }
		})
		const copied = terms.flatMap((t) => (t === undefined ? [] : [t]))
		const members: ResolvedSelection =
			f.shape.kind === "tree" ? this.#members(f.shape.start) : { conjuncts: [] }
		/** The containment of the group and the copies `carried`. */
		const containmentOf = (carried: ReadonlyArray<(typeof copied)[number]>): ContainmentDetail => {
			const all = extendNonEmpty(
				groupPairs,
				carried.map((c) => ({ from: c.from, to: c.to }))
			)
			return {
				kind: "containment",
				from: {
					relation: this.#member.name,
					rel: this.#member,
					terms: mapNonEmpty(all, (p) => p.from),
					selection: members
				},
				to: {
					relation: owner.name,
					rel: owner,
					terms: mapNonEmpty(all, (p) => p.to),
					selection: { conjuncts: [] }
				},
				pairs: all,
				pairing: { kind: "scalar" },
				lowers: { kind: "own" }
			}
		}
		const discharge =
			copied.length < terms.length
				? lawColumnsDischarge(owner)
				: (targetDischarge(this.#law, containmentOf(copied)) ?? unchangingNative)
		if (discharge.kind === "native") {
			return native()
		}
		const own = copied.filter((c) => c.laws.includes(this.#law.id))
		const ruled = isNonEmpty(own) ? targetDischarge(this.#law, containmentOf(own)) : undefined
		const rules: ReadonlyArray<PlannedRule> =
			ruled?.kind === "judged" ? [{ rule: ruled.rule, holder: ruled.holder, part: ownerPart }] : []
		/** Each law a carried pair states, by the rule that states every pair it carries, the owner axis's, or none. */
		const carrying = new Map<LawId, Riding>()
		for (const law of new Set(copied.flatMap((c) => c.laws))) {
			const stated =
				isNonEmpty(rules) &&
				copied.every((c) => !c.laws.includes(law) || c.laws.includes(this.#law.id))
			carrying.set(law, stated ? { kind: "implied", part: ownerPart } : alone)
		}
		return {
			kind: "judged",
			natives: [],
			rules,
			riders: { base: holding.kind === "judged" ? holding.riders.base : alone, carrying }
		}
	}

	/**
	 * The family's holding axis, the owner axis where it carries no copy: the containment of each member's group, a
	 * tree's root fields and its parent where its start is above 0, in the owner's key where its count is above 0, every
	 * side's terms its fields and its selection a comparison with a literal, so it reads alike in a query and a generated
	 * column. Its target is the owner, whose count an append rewrites in place, so where the owner is mutable a write
	 * changes it, and the family's law holds the axis by its rule's probes (`targetDischarge`), installing no
	 * foreign key, no ‹k⁺› and no UNIQUE over it: PostgreSQL's RESTRICT check of an owner's delete or update would be its
	 * planned RI query. Into an owner no write changes, its holding reference (`#holdingReference`).
	 */
	#holdingAxis(
		group: NonEmptyReadonlyArray<PlannedColumn>,
		keyed: NonEmptyReadonlyArray<PlannedColumn>,
		ownerKey: NonEmptyReadonlyArray<PlannedColumn>
	): AxisPlan {
		const f = this.#family
		const termOf = (field: LawField): ResolvedTerm => ({
			kind: "field",
			field: field.name,
			column: field
		})
		const memberTerms = mapNonEmpty(f.group, (g) => termOf(g.member))
		const ownerTerms = mapNonEmpty(f.group, (g) => termOf(g.owner))
		/** The owners that hold a member, every one whose count is above 0. */
		const holds = this.#holding()
		const d: ContainmentDetail = {
			kind: "containment",
			from: {
				relation: this.#member.name,
				rel: this.#member,
				terms: memberTerms,
				selection: f.shape.kind === "tree" ? this.#members(f.shape.start) : { conjuncts: [] }
			},
			to: { relation: this.#owner.name, rel: this.#owner, terms: ownerTerms, selection: holds },
			pairs: mapNonEmpty(f.group, (g) => ({ from: termOf(g.member), to: termOf(g.owner) })),
			pairing: { kind: "scalar" },
			lowers: { kind: "own" }
		}
		const changing = targetDischarge(this.#law, d)
		return changing?.kind === "judged"
			? {
					kind: "judged",
					natives: [],
					rules: [{ rule: changing.rule, holder: changing.holder, part: holdingPart }],
					riders: { base: { kind: "implied", part: holdingPart }, carrying: new Map() }
				}
			: this.#holdingReference(group, keyed, ownerKey)
	}

	/**
	 * The family's holding reference, the owner axis where it carries no copy: every member names an owner that holds a
	 * member, its count above 0, by a foreign key from its group into the owner's key where the count is above 0,
	 * (‹k⁺›, k…), ‹k⁺› its first key field under that selection, a generated column NULL at an owner of none, and a
	 * UNIQUE over them; NO ACTION, deferred to COMMIT, where the family's counts and members stand as the write leaves
	 * them, so it orders no statement, and its reverse probe reads the index over the group. With the predecessor and
	 * last axes it bounds every slot below its owner's count: a member of an owner of count 0 names none, and one past a
	 * positive count meets the last slot's own successor. Its target is never a key WITHOUT OVERLAPS, which no plain
	 * foreign key may reference (42830), since ‹k⁺› is no field. It is apart from an owner axis that carries copies, whose
	 * sources are the owner's columns, never its absent key, a NULL.
	 */
	#holdingReference(
		group: NonEmptyReadonlyArray<PlannedColumn>,
		keyed: NonEmptyReadonlyArray<PlannedColumn>,
		ownerKey: NonEmptyReadonlyArray<PlannedColumn>
	): NativeAxis {
		const f = this.#family
		const [, ...rest] = ownerKey
		const holding: NonEmptyReadonlyArray<PlannedColumn> = [
			lawColumn({
				kind: "term",
				relation: this.#owner,
				term: { kind: "field", field: f.group[0].owner.name, column: f.group[0].owner },
				selection: this.#holding()
			}),
			...rest
		]
		return {
			kind: "native",
			natives: [
				...lawColumns([...group, ...holding]),
				judgedUnique(
					this.#keys,
					this.#owner,
					holding,
					{
						kind: "holdingUnique",
						relation: this.#owner.name,
						family: familySubject(this.#shape())
					},
					this.#loc
				)
			],
			foreignKey: {
				kind: "ForeignKey",
				relation: this.#member,
				target: this.#owner,
				pairs: pairColumns(group, holding, `the holding reference of ${familyText(this.#shape())}`),
				deferral: "deferred",
				laws: [this.#law.id],
				reverse: reverseProbe(this.#owner, () =>
					plannedReverse(
						this.#keys,
						keyed,
						{
							kind: "holdingIndex",
							relation: this.#member.name,
							family: familySubject(this.#shape())
						},
						this.#loc
					)
				)
			}
		}
	}

	/** The owner's rows that hold a member as a resolved selection: every row whose count is above 0, which its guarded
	 * key ‹k⁺› reads. */
	#holding(): ResolvedSelection {
		const count = this.#family.count
		const predicate: ExprDesc = {
			kind: "compare",
			op: "gt",
			left: { kind: "field", field: count.name },
			right: { kind: "literal", value: integerHostOf(baseOf(count.type).carrier, 0n) }
		}
		const text = descText(predicate)
		if (!text.ok) {
			defect("an owner's count above 0 has a canonical text")
		}
		return { conjuncts: [{ kind: "general", predicate, text: text.value, reads: [count] }] }
	}

	/** A tree's members as a resolved selection: every row whose start is above 0 (φ₀). */
	#members(start: LawField): ResolvedSelection {
		const conjuncts = membersSelection({
			...this.#family,
			owner: this.#owner,
			member: this.#member
		})
		return {
			conjuncts: conjuncts.map((predicate): ResolvedConjunct => {
				const text = descText(predicate)
				if (!text.ok) {
					defect("a tree's member selection has a canonical text")
				}
				return { kind: "general", predicate, text: text.value, reads: [start] }
			})
		}
	}

	/** A fold's hidden accumulators, drawn law columns of the member, each holding its plane's end's values. */
	#foldColumns(fold: FamilyFold, at: number): ReadonlyArray<NativePlan> {
		const id = this.#family.id
		return fold.planes.flatMap((plane, p) => {
			const index: 0 | 1 = p === 0 ? 0 : 1
			return (["before", "after"] as const).flatMap((kind): ReadonlyArray<NativePlan> => {
				const c = plane[kind]
				if (c.kind === "field") {
					return []
				}
				const column = this.#draw(
					c.column,
					this.#member,
					plane.end,
					{ kind, family: id, fold: at, plane: index },
					{
						kind,
						owner: id.owner,
						count: id.count,
						family: this.#family.law,
						fold: fold.law,
						plane: index
					}
				)
				if (kind === "before") {
					this.#hidden.set(c.column, { start: plane.identity, type: plane.end.type })
				}
				return [{ kind: "LawColumn", column }]
			})
		})
	}

	/** A native column of the family as planned: a field, or one of the family's drawn law columns. */
	#planned(c: NativeColumn): PlannedColumn {
		if (c.kind === "field") {
			return fieldColumn(c.field)
		}
		const column = this.#drawn.get(c.column)
		if (column === undefined) {
			return refuseWith({
				_tag: "UnsupportedLawFamily",
				at: this.#loc,
				capability: { kind: "familyColumn", family: familyText(this.#shape()), column: c.column }
			})
		}
		return lawColumn(column)
	}

	/**
	 * Every fold accumulator among `columns`, each with its fold, plane and side: a plane's before or after as the family
	 * plans it (`#planned`), a field by its name, a drawn law column by its plan, which is that one plane's.
	 */
	#foldsCarried(columns: ReadonlyArray<PlannedColumn>): ReadonlyArray<CarriedAccumulator> {
		return this.#family.folds.flatMap((fold, at) =>
			fold.planes.flatMap((plane) =>
				(["before", "after"] as const).flatMap((side): ReadonlyArray<CarriedAccumulator> => {
					const planned = this.#planned(plane[side])
					const column = columns.find((c) =>
						planned.kind === "field"
							? c.kind === "field" && c.field.name === planned.field.name
							: c.kind === "law" && c.column === planned.column
					)
					return column === undefined ? [] : [{ column, fold, at, plane, side }]
				})
			)
		)
	}

	/**
	 * The refusal of the fold `carried` is an accumulator of, where its axes' UNIQUE over `columns` fits but for that
	 * accumulator, its other columns an entry that fits (`plannedEntry`), a numeric of no precision or a text whose bound passes what the entry leaves it: the author declares
	 * the fold, never the UNIQUE grizzle keys its running values by, so the refusal names the fold, at the fold's own
	 * statement whichever law planned the family first, the field it steps and the bound its fields declare (FoldFault):
	 * a numeric's precision, or a text's byte bound of at most the bytes a text holds beside the axes'
	 * other columns (textRoomBeside), or its digests' carriage, in place of the UNIQUE's own. None where the entry fits,
	 * or where columns overfill it without the accumulator, a text's header among them, or for an accumulator of any
	 * other carrier, each the UNIQUE's own refusal (`judgeEntry`).
	 */
	#unboundedFold(
		carried: CarriedAccumulator,
		columns: ReadonlyArray<PlannedColumn>
	): KeyRefusal | undefined {
		const entryOf = (of: ReadonlyArray<PlannedColumn>): ReadonlyArray<EntryColumn> =>
			of.flatMap((c) => {
				const datum = plannedDatum(c)
				return datum === undefined ? [] : [entryColumn(c, datum)]
			})
		const others = columns.filter((c) => c !== carried.column)
		if (!isNonEmpty(others) || !plannedEntry(others).ok) {
			return undefined
		}
		const rest = entryOf(others)
		const datum = plannedDatum(carried.column)
		const bytes = btreeEntryBytes(entryOf(columns))
		if (datum !== undefined && bytes <= btreeMaxItemSize) {
			return undefined
		}
		const { fold, plane } = carried
		const accumulator = plannedText(carried.column)
		const fault = ((): FoldFault | undefined => {
			if (datum?.family === "numeric") {
				return { kind: "precision", accumulator, bytes, limit: btreeMaxItemSize }
			}
			if (datum !== undefined && datum.family !== "text") {
				return undefined
			}
			const room = textRoomBeside(
				rest.map((c) => c.datum),
				rest.some((c) => c.nullable)
			)
			if (!room.ok) {
				return undefined
			}
			const text = {
				accumulator,
				limit: btreeMaxItemSize,
				largest: room.value,
				running: {
					before: plannedText(this.#planned(plane.before)),
					after: plannedText(this.#planned(plane.after)),
					end: plane.end.name
				}
			}
			return datum === undefined
				? { kind: "unboundedText", ...text }
				: { kind: "boundedText", bytes, ...text }
		})()
		if (fault === undefined) {
			return undefined
		}
		return {
			kind: "fold",
			at: this.#recognizer.foldLaw(familyKey(this.#family.id), carried.at).law.loc,
			fold: {
				monoid: fold.monoid,
				step:
					fold.step.kind === "value"
						? { kind: "value", relation: this.#member.name, field: fold.step.field.name }
						: { kind: "one" },
				owner: this.#owner.name,
				end: plane.end.name
			},
			fault
		}
	}

	/** The family as its refusals describe it. */
	#shape() {
		return { ...this.#family, owner: this.#owner, member: this.#member }
	}

	/**
	 * The pairs `axis` carries beyond its key columns `base` → `targetBase`, each once, in their axis's order
	 * (analysis/theory/families.ts PairRank), which reads their target columns' places alike on every axis, so two axes
	 * carrying one set reference one UNIQUE, and no name, so a rename keeps it. A pair that repeats a key column is the
	 * key itself; a target column carried twice, or a key column carried from another source, is refused: a reference
	 * names each referenced column once.
	 */
	#carried(
		axis: AxisKind,
		pairs: ReadonlyArray<AxisPair>,
		base: NonEmptyReadonlyArray<PlannedColumn>,
		targetBase: NonEmptyReadonlyArray<PlannedColumn>
	): ReadonlyArray<CarriedPair> {
		const textOf = plannedText
		const carriedKey = (c: PlannedColumn): string =>
			`${c.kind === "field" ? "f" : "l"} ${textOf(c)}`
		const baseKeys = base.map(carriedKey)
		const targetKeys = targetBase.map(carriedKey)
		const out: Array<CarriedPair> = []
		for (const p of pairs) {
			const native = this.#carrier(axis, p)
			const from = this.#planned(native.from)
			const to = this.#planned(native.to)
			const fromKey = carriedKey(from)
			const toKey = carriedKey(to)
			const at = targetKeys.indexOf(toKey)
			if (at !== -1 && baseKeys[at] === fromKey) {
				continue
			}
			if (at !== -1 || out.some((q) => q.toKey === toKey)) {
				return refuseWith({
					_tag: "UnsupportedLawFamily",
					at: this.#loc,
					capability: {
						kind: "axisTwice",
						axis,
						family: familyText(this.#shape()),
						column: textOf(to)
					}
				})
			}
			out.push({ from, to, fromKey, toKey, laws: p.laws, pinned: this.#planned(p.from) })
		}
		return out
	}

	/**
	 * The columns `axis` pairs for the pair `p`: its own, or, where `p` is a fold plane's copy whose axes carry its
	 * running values by their SHA-256 digests (ir/family.ts FoldCarrier), those digests: a member's before's to its
	 * predecessor's after's on the predecessor axis, the owner's end's to its last member's after's on the last axis.
	 */
	#carrier(
		axis: AxisKind,
		p: AxisPair
	): { readonly from: NativeColumn; readonly to: NativeColumn } {
		for (const fold of this.#family.folds) {
			for (const plane of fold.planes) {
				const c = plane.carrier
				if (c.kind === "values" || !sameNativeColumn(p.to, plane.after)) {
					continue
				}
				if (axis === "predecessor" && sameNativeColumn(p.from, plane.before)) {
					return { from: fieldColumn(c.before), to: fieldColumn(c.after) }
				}
				if (axis === "last" && sameNativeColumn(p.from, fieldColumn(plane.end))) {
					return { from: fieldColumn(c.end), to: fieldColumn(c.after) }
				}
			}
		}
		return p
	}

	/**
	 * One axis's foreign key, its law columns and the UNIQUE over its target columns, which the foreign key references:
	 * a key like any declared one, so INDEX_MAX_KEYS bounds its columns and its B-tree entry must be representable for
	 * every value they admit (`plannedEntry`), or the axis is UnrepresentableKey, a column past INDEX_MAX_KEYS among its
	 * faults, naming the one fold whose accumulator alone overfills it (`#unboundedFold`), else the UNIQUE; PostgreSQL would refuse the write that outgrows it (54000). The foreign key carries the index of its
	 * reverse probe (`Reversed`), as every foreign key does, over its base's columns `keyed`: the rows equal there
	 * reference one target row, or are one row, and every column it carries beyond them is a copy of that row's, equal on
	 * all of them, so an index over the copies too would narrow nothing and could outgrow a B-tree entry.
	 * Deleting a family's members probes the predecessor axis once per member, and a tree's nodes the owner axis, each
	 * probe reading every member of the family, or node of the tree, without that index.
	 */
	#axis(
		kind: AxisKind,
		pairs: ReadonlyArray<CarriedPair>,
		source: {
			readonly relation: RelationInfo
			readonly base: NonEmptyReadonlyArray<PlannedColumn>
			/**
			 * The columns of its base its reverse probe's index holds, which the probe binds: those that pair with a key
			 * of its target, the owner's primary key or the family key, so that the rows equal at them are exactly the
			 * rows that reference one target row; or, on the predecessor axis, the member's own family key, (g…, i), its
			 * i paired with the target's successor, so that one row is equal at them and the family key's index serves
			 * the probe.
			 */
			readonly keyed: NonEmptyReadonlyArray<PlannedColumn>
		},
		target: {
			readonly relation: RelationInfo
			readonly base: NonEmptyReadonlyArray<PlannedColumn>
		},
		deferral: ForeignKeyDeferral
	): NativeAxis {
		const columns = extendNonEmpty(
			source.base,
			pairs.map((p) => p.from)
		)
		const targetColumns = extendNonEmpty(
			target.base,
			pairs.map((p) => p.to)
		)
		const carried = this.#foldsCarried(targetColumns)
		const fold = carried
			.map((c) => this.#unboundedFold(c, targetColumns))
			.find((r) => r !== undefined)
		if (fold === undefined) {
			judgeEntry(
				this.#keys,
				targetColumns,
				{
					kind: "axisUnique",
					relation: target.relation.name,
					axis: kind,
					family: familySubject(this.#shape()),
					carried: carried.map((c) => ({
						side: c.side,
						accumulator: plannedText(c.column),
						monoid: c.fold.monoid,
						owner: this.#owner.name,
						end: c.plane.end.name
					}))
				},
				this.#loc
			)
		} else {
			this.#keys.refuse(fold)
		}
		const own = this.#law.id
		const laws = [...new Set(pairs.flatMap((p) => p.laws))].filter((l) => l !== own)
		return {
			kind: "native",
			foreignKey: {
				kind: "ForeignKey",
				relation: source.relation,
				target: target.relation,
				pairs: extendNonEmpty(
					pairColumns(source.base, target.base, `the ${kind} axis of ${familyText(this.#shape())}`),
					pairs.map((p) => ({ source: p.from, target: p.to }))
				),
				deferral,
				laws: [own, ...laws],
				reverse: reverseProbe(target.relation, () =>
					plannedReverse(
						this.#keys,
						source.keyed,
						{
							kind: "axisIndex",
							relation: source.relation.name,
							axis: kind,
							family: familySubject(this.#shape())
						},
						this.#loc
					)
				)
			},
			natives: [
				...lawColumns(columns),
				...lawColumns(targetColumns),
				{ kind: "Unique", relation: target.relation, columns: targetColumns }
			]
		}
	}

	/** The row conditions `law` states on `relation`, gathered into its one CHECK there. */
	#conditionsFor(law: LawId, relation: RelationInfo): RowConditions {
		const own = this.#conditions.getOrInsertComputed(law, () => new Map<string, RowConditions>())
		const known = own.get(relation.name)
		if (known !== undefined) {
			return known
		}
		const made = new RowConditions(relation)
		own.set(relation.name, made)
		return made
	}

	/**
	 * A tree's own CHECK conjuncts on its relation: T2, the root pin (its slot 0 and its successor that slot, as at a
	 * group's last, outside every family), T3 and T6, each over its row, its parent the parent's start that the owner
	 * axis proves.
	 */
	#treeConditions(
		own: RowConditions,
		tree: TreeMembers,
		index: PlannedColumn,
		next: PlannedColumn
	): void {
		const field = (f: LawField): ExprDesc => own.column(fieldColumn(f))
		const start = field(tree.start)
		const end = field(tree.end)
		const parent = field(tree.parent)
		const at = own.column(index)
		const successor = own.column(next)
		const children = field(this.#family.count)
		const zero = naturalLiteral(0n)
		const one = naturalLiteral(1n)
		const plus = (x: ExprDesc): ExprDesc => ({ kind: "compute", fn: "add", args: [x, one] })
		own.add(or([cmp("gt", start, zero), cmp("eq", successor, at)]))
		own.add(
			or([
				and([cmp("eq", parent, start), cmp("eq", start, zero)]),
				and([cmp("ne", parent, start), cmp("gt", start, zero)])
			])
		)
		own.add(or([cmp("gt", start, zero), cmp("eq", at, zero)]))
		own.add(or([cmp("eq", start, zero), cmp("gt", at, zero), cmp("eq", start, plus(parent))]))
		own.add(
			and([cmp("gt", end, start), or([cmp("gt", children, zero), cmp("eq", end, plus(start))])])
		)
	}

	/**
	 * The base pin of a carried copy, where its source has a start: on its axis's source relation, under the copy's
	 * first law, `at > 0 OR f = s` (predecessor, the index at its first slot, a tree's root included, which the root
	 * pin holds at slot 0), `n > 0 OR f = s` (last, an empty family) or `start > 0 OR f = s` (a tree's owner axis, its
	 * root, which the axis's foreign key leaves out). Any other owner axis has no base: every member has an owner.
	 */
	#pin(axis: AxisKind, pair: CarriedPair, index: PlannedColumn): void {
		const start = this.#startOf(pair.pinned)
		const shape = this.#family.shape
		const at = ((): PlannedColumn | undefined => {
			switch (axis) {
				case "predecessor":
					return index
				case "last":
					return fieldColumn(this.#family.count)
				case "owner":
					return shape.kind === "tree" ? fieldColumn(shape.start) : undefined
			}
		})()
		if (start === undefined || at === undefined) {
			return
		}
		const relation = axis === "last" ? this.#owner : this.#member
		const conditions = this.#conditionsFor(pair.laws[0], relation)
		conditions.add(
			or([
				cmp("gt", conditions.column(at), naturalLiteral(0n)),
				cmp("eq", conditions.column(pair.pinned), conditions.literal(start.start, start.type))
			])
		)
	}

	/** A copy source's start: an accumulated field's, or a hidden accumulator's identity. */
	#startOf(c: PlannedColumn): CopyStart | undefined {
		if (c.kind === "field") {
			const w = c.field.writing
			return w.kind === "accumulated" ? { start: w.start, type: c.field.type } : undefined
		}
		const column = c.column
		if (column.kind !== "drawn" || column.draws.kind !== "before") {
			return undefined
		}
		const plane = defined(
			this.#family.folds[column.draws.fold]?.planes[column.draws.plane],
			`plane ${column.draws.plane} of fold ${column.draws.fold}, a drawn column of its own family`
		)
		return { start: plane.identity, type: plane.end.type }
	}

	/**
	 * A fold's combine CHECK on the member, under the fold's law: every plane's after is `combine(befores, x)` where the
	 * step side's selection holds, and its before where it does not, compared in exact arithmetic. The selection holds
	 * only where it is true: `CASE WHEN φ THEN after = combine ELSE after = before END`, so a member a closed read at an
	 * absent key leaves unknown is off the step side, as a law column's `CASE WHEN φ` and the host's fill read it.
	 */
	#combine(fold: FamilyFold, at: number): void {
		const { law, detail } = this.#recognizer.foldLaw(familyKey(this.#family.id), at)
		const conditions = this.#conditionsFor(law.id, this.#member)
		const befores = mapNonEmpty(fold.planes, (p) => conditions.column(this.#planned(p.before)))
		const afters = mapNonEmpty(fold.planes, (p) => conditions.column(this.#planned(p.after)))
		const step =
			fold.step.kind === "one"
				? { kind: "one" as const }
				: { kind: "value" as const, expr: conditions.column(fieldColumn(fold.step.field)) }
		const combined = combine(monoidSpecs[fold.monoid], befores, step, combineBuild)
		const stepped = and(
			mapNonEmpty(afters, (a, p) => cmp("eq", a, defined(combined[p], "a combine per plane")))
		)
		const where = detail.step.selection.conjuncts.map((c) => c.predicate)
		if (!isNonEmpty(where)) {
			conditions.add(stepped)
			return
		}
		conditions.add({
			kind: "cond",
			pred: and(where),
			onTrue: stepped,
			onFalse: and(
				mapNonEmpty(afters, (a, p) => cmp("eq", a, defined(befores[p], "a before per plane")))
			)
		})
	}
}

/** A law column's plan as a key within its relation: what it is, each handle by its name. */
const lawColumnText = (c: LawColumnPlan): string => {
	switch (c.kind) {
		case "constant":
			return `constant ${c.target.name}.${c.field.name}`
		case "term":
			return `${c.term.kind} ${c.term.field} ${c.selection.conjuncts.map((k) => k.text).join(" and ")}`
		case "drawn":
			return `${c.draws.kind} ${c.draws.family.owner}.${c.draws.family.count}${
				c.draws.kind === "before" || c.draws.kind === "after"
					? ` ${c.draws.fold} ${c.draws.plane}`
					: ""
			}`
		case "indexPred":
			return `indexPred ${c.named.owner}.${c.named.count}`
	}
}
