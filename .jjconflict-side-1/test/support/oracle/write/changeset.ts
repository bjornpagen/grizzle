import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { array, boolean, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { keep, type Swarm, swarm as swarmOf, weightOf } from "@bjornpagen/testing/swarm"
import { Array as Arr, Number as Num, Option, Order, Record as Rec } from "effect"
import { param, param as queryParam, query, v } from "#compiler/public/query.ts"
import type { Fact as RelationFact } from "#compiler/public/schema.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ParamMap, ParamValue, Source } from "#compiler/types/core/phantom.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import {
	changeSetOver as ChangeSet,
	type ChangeSetValue,
	type MemberInput
} from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import { argumentsOf, isList } from "#test/support/list.ts"
import {
	type Fact,
	factsOf,
	OracleChangeSet,
	type OracleState
} from "#test/support/oracle/addwins.ts"
import { elementAt, recordEntryOf } from "#test/support/oracle/pick.ts"
import {
	castValue,
	numericDecimal,
	fitsField,
	isNumericKind,
	type NumericKind,
	printValue,
	sameBase,
	type TypeKind,
	typeInfo,
	typmodRange,
	valueEquality
} from "#test/support/oracle/write/domain.ts"

import {
	factKey,
	poolValue,
	type RowSketch,
	resolveRow,
	rowSketchGen,
	type WFacts
} from "#test/support/oracle/write/facts.ts"

import { Logic } from "#compiler/public/compute.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import {
	columnOf,
	holdIn,
	type Planted,
	plantedOf,
	relationIn,
	termFields,
	type WContainment,
	type WGroup,
	type WRelation,
	type WRelationValue,
	type WSchemaValue
} from "#test/support/oracle/write/schema.ts"
import { pickFrom, pickGen, pickIndex } from "#test/support/pick.ts"

export type MemberOp = "insert" | "delete" | "put"

/**
 * A described member's head term for one field: the source's field `column` read as it is, a field of the member
 * field's own type up to its text domain; the source's numeric field `column` of another typmod, read into the member
 * field's numeric kind `into` by Type.cast under Num.within of that kind's range (domain.ts typmodRange), and as
 * the kind's first value (domain.ts typeInfo) outside it, since a member writes each field at its own type
 * (check/member.ts) and the cast rounds to the field's scale; or the parameter `param`.
 */
type HeadTerm =
	| { readonly kind: "var"; readonly column: string }
	| { readonly kind: "cast"; readonly column: string; readonly into: NumericKind }
	| { readonly kind: "param"; readonly param: string }

/** The facts of a source whose field `column` equals the parameter `param`. */
interface AtParam {
	readonly column: string
	readonly param: string
}

/**
 * Which facts of its source a read-back takes: every one (`whole`), or those at a parameter (`where`), as a read of the
 * state and an attached read do (see the header).
 */
type ReadFilter = { readonly kind: "whole" } | ({ readonly kind: "where" } & AtParam)

type WSource =
	| { readonly kind: "array"; readonly facts: ReadonlyArray<Fact> }
	| {
			readonly kind: "project"
			readonly from: string
			/** A projection reads its source at one owner. */
			readonly filter: AtParam
			/** One term per field of the member's relation. */
			readonly head: Readonly<Record<string, HeadTerm>>
	  }
	| { readonly kind: "param"; readonly param: string }
	| {
			readonly kind: "scoped"
			readonly scope: { readonly column: string; readonly param: string }
			/** The relation parameter whose keys the deletion leaves alone. */
			readonly exclude: string
	  }
	| {
			readonly kind: "top"
			readonly from: string
			readonly on: string
			readonly parents: string
			readonly k: number
	  }
	| {
			/** A field-equality deletion (ChangeSet.deleteWhere): each field it selects by, and what that field equals. */
			readonly kind: "equal"
			readonly fields: ReadonlyArray<{ readonly column: string; readonly equaled: Equaled }>
	  }

/** What a field-equality deletion's field equals: a scalar parameter, or a literal of the field's own values. */
type Equaled =
	| { readonly kind: "param"; readonly param: string }
	| { readonly kind: "literal"; readonly value: ParamValue }

/** The kind of a member's source, which a member's feature names beside its op. */
export type WSourceKind = WSource["kind"]

interface WMember {
	readonly op: MemberOp
	readonly relation: string
	readonly source: WSource
}

export type ReadSource = "added" | "removed" | "state"

/**
 * What a read-back attaches to each row: nothing, or the target of a deferred containment out of the read's relation at
 * the row's contained fields, delivered as its source allows (parentDelivery, see the header).
 */
type WParent =
	| { readonly kind: "none" }
	| { readonly kind: "attached"; readonly containment: WContainment }

/**
 * How an attached read-back delivers its rows' parents, by what its rows are: a row the committed state holds, an added
 * fact or a fact of the state, has its parent exactly once, since COMMIT refuses a write that leaves the deferred
 * containment broken, so "one"; a removed fact may lawfully have lost its parent with it, so "array", the one target
 * fact or none.
 */
export const parentDelivery = (source: ReadSource): "one" | "array" =>
	source === "removed" ? "array" : "one"

/** The slot an attached read-back delivers its parent in, which no generated field (a to d) is named. */
export const parentSlot = "parent"

/**
 * The field every relation leads its keys with and ties its containments by, its owner, the key of the unit it sits in
 * (schema.ts WSchema), which every drawn write and read binds (see the header).
 */
const owner = "a"

interface WRead {
	readonly name: string
	readonly relation: string
	readonly source: ReadSource
	readonly parent: WParent
	/** The facts of its source it reads. */
	readonly filter: ReadFilter
}

/** The parameter a read-back's filter binds, if it binds one. */
const filterParams = (filter: ReadFilter): ReadonlyArray<string> =>
	filter.kind === "where" ? [filter.param] : []

/**
 * How the ChangeSet's parameters reach its statements: passed to the call, or closed by ChangeSet.bind with each
 * relation parameter as its array of facts.
 */
export type WBinding = "passed" | "bound"

/**
 * Generated ChangeSets of one group.
 *
 * A generated ChangeSet is one to three strata (more than one only through ChangeSet.sequence), each of
 * insert, delete and put members, and up to three read-backs. A put or a deletion is of an open relation of the group,
 * mutable inside a unit (schema.ts), and an insert of any: a closed relation's facts are inserted, never changed or
 * deleted. A member is one of:
 *
 * - an array of facts, the enumerated member that is a relation parameter, which a served call supplies under its op
 *   and relation, so a ChangeSet holds one array of each op and relation: a later stratum's array of an op and
 *   relation an earlier stratum holds one of is drawn as the parameter member of those facts, the member a served
 *   file holds in its place (write/program/served-members.ts servedMembers). Its facts are biased toward
 *   the cases add-wins and the counts must get right: exact copies of stored facts,
 *   a stored key with a fresh payload, copies and key variants of facts an earlier member names (a fact both added and
 *   deleted, two puts of one key, a put and an insert of one key), fresh facts and repeats within one member;
 * - a projection: a described member reading the facts of one relation of the group at one owner, those whose owner
 *   equals a parameter, whose head gives each target field either a variable of a source field of the same base type
 *   or a parameter, the target's owner the source's owner or a parameter. Over its own relation with the key fields
 *   kept it is the shape a described put on a mutable relation realizes as UPDATE ... FROM; a head that fixes a key
 *   field to a parameter folds several facts onto one key, which the in-statement same-key check refuses;
 * - a parameter member: the facts of a relation parameter of the target's heading, a described member that reads no
 *   stored relation;
 * - the reread pair: a put of a relation parameter beside a deletion of every fact of the relation at one owner whose
 *   key is not in that parameter, a scoped replace on a mutable relation;
 * - a top member, planted only: the first k facts by key of a relation, per value of one of its columns that a
 *   relation parameter names, a take bound to the parameter's rows, whose statement chooses its form by the
 *   parameter's distinct fact count;
 * - a field-equality deletion (ChangeSet.deleteWhere), where a projection's deletion is drawn: the facts of its relation
 *   whose owner and the fields its head picks (a term of 2 or more) equal a parameter, or a literal (a term of 4), of
 *   each field's own values, the owner one a stored fact holds where one does, the delete of the query it is
 *   (write/frontend/equal.ts), a literal only of a kind whose value is a JavaScript literal deleteWhere takes
 *   (literalKind) and within its field's domain.
 *
 * Every relation is keyed by its owner first and sits in its owner's unit (schema.ts WSchema), and every write and read
 * drawn binds the owner, as an application writing under READ COMMITTED does: a projection, a scoped deletion and a
 * field-equality deletion select one owner's facts, a read of the state and an attached read read one owner's, and a
 * planted arm's facts sit at one owner where its outcome allows. A read of the added or removed facts alone reads the
 * call's own rows and binds nothing. A read or write binding no key of its unit, as a projection over a whole relation
 * or a scope at another field did, is a race another call can win, which the installation refuses as it drafts the
 * served workload (BorrowRefused), so drawing one tested that refusal rather than the write.
 *
 * Every choice among a list is a pick (test/support/pick.ts), an integer in 0..0xffff that selects without modulo
 * skew and shrinks toward the list's first element.
 *
 * The ChangeSet may close its parameters with ChangeSet.bind (its relation parameters as arrays) and be applied with no
 * parameters of the caller's: it means the same ChangeSet, so the expectation is the same. Every ChangeSet drawn is one
 * a served file holds (write/program/served-members.ts servedMembers), since a Db runs only its login's served
 * workload, which the run's installation drafts from them (run.ts installTarget).
 *
 * A read-back of a relation with a deferred containment out of it may attach the containment's target fact to each row:
 * "one" for a row the committed state holds, which COMMIT refuses to leave without its parent, and "array", the one fact
 * or none, for a removed row, whose parent the write may have removed with it (parentDelivery). Its head
 * is known only at run time, so it is built through the query builder's untyped core (query/build/query.ts
 * queryOver), the entry a JavaScript caller's description goes through.
 *
 * A planted case writes the planted group (schema.ts Planted) instead: a fixed ChangeSet over facts planted beside the
 * drawn ones, each realizing an outcome the drawn population meets too rarely to rely on (PlantedArm).
 *
 * Each member, read-back and parameter is plain data (`WChangeSet`), from which `buildChangeSet` builds the ChangeSet
 * value through the real builders and `oracleChangeSet` the add-wins calculator's ChangeSet, its described members
 * evaluated against the state before their stratum by definition.
 */
export interface WChangeSet {
	readonly group: number
	readonly strata: Arr.NonEmptyReadonlyArray<ReadonlyArray<WMember>>
	readonly reads: ReadonlyArray<WRead>
	/** Scalar parameters by name, and relation parameters as arrays of facts. */
	readonly params: ParamMap
	readonly binding: WBinding
}

/** Whether a ChangeSet's described member reads a numeric field of another typmod into its own (HeadTerm cast). */
export const castsTypmod = (c: WChangeSet): boolean =>
	Arr.some(c.strata, (members) =>
		Arr.some(
			members,
			(m) =>
				m.source.kind === "project" && Arr.some(Rec.values(m.source.head), (t) => t.kind === "cast")
		)
	)

interface FactPick {
	/**
	 * 0, 1 fresh, or in a relation with a candidate key a fresh fact holding a stored fact's candidate key (an earlier
	 * member's when nothing is stored); 2, 3 a stored fact; 4 a stored key with a fresh payload; 5 an earlier member's
	 * fact; 6 its key with a fresh payload; 7 fresh.
	 */
	readonly mode: number
	readonly pick: number
	readonly row: RowSketch
}

interface MemberSketch {
	readonly op: number
	readonly relation: number
	/** 0-4 array, 5-7 projection, 8 parameter member, 9 the reread pair. */
	readonly source: number
	readonly facts: ReadonlyArray<FactPick>
	/** A projection reads its own relation, or another of the group. */
	readonly from: { readonly other: boolean; readonly relation: number }
	/** The owner a projection's filter and a reread pair's scope bind, a pick of ownerValue. */
	readonly owner: number
	/**
	 * Per target field: 0-3 a variable (preferring the same field), 4 a parameter; the variable's or the parameter's
	 * pick.
	 */
	readonly head: ReadonlyArray<{
		readonly term: number
		readonly value: number
	}>
}

interface ReadSketch {
	readonly relation: number
	readonly source: number
	/**
	 * Whether the read attaches a deferred containment's target, and which; and whether a read of the removed facts
	 * clears the containment's target and source in the last stratum, so every removed fact's parent is gone.
	 */
	readonly parent: { readonly on: boolean; readonly containment: number; readonly clear: boolean }
	/** The owner a read of the state or an attached read binds, a pick of ownerValue. */
	readonly owner: number
}

/**
 * The fixed ChangeSets a planted case writes on the planted group (schema.ts Planted), each over facts planted beside
 * the drawn ones (plantedFacts) and realizing one outcome:
 * - "parent present": the change adds a parent fact and, in a later stratum, three child facts at its owner, each
 *   naming it, and reads the added child facts at that owner attaching their parent, present; the parent
 *   is written in a stratum before the children's statement, which the read-back rides, since one statement writing
 *   both would read the parent as it was before it, so the compile would carry the read-back's delta to the end of the
 *   write instead (write/schedule/plan.ts placeReadBacks);
 * - "parent absent": the stored facts hold a parent fact and a child fact naming it, which the change deletes, the
 *   parent in a stratum before the child, under the deferred containment, and it reads the removed child facts at their
 *   owner attaching their parent, gone, for the same reason;
 * - "parent violated": the change adds a child fact naming no parent fact, which breaks the deferred containment at
 *   COMMIT, and reads the added child facts at its owner attaching their parents;
 * - "projected key taken": the stored facts hold a flagged fact selected at b, and the change adds a second, of another
 *   owner, selected at the same b, refused by the projected key;
 * - "projected put": the stored facts hold a selected fact selected at its owner, and the change puts a second, of
 *   another b, selected at the same owner, an ON CONFLICT DO UPDATE whose arbiter, the primary key, never meets the
 *   stored fact, so only its probe of the relation's other unique objects finds it, refused by the projected key;
 * - "scoped merge": a put of a relation parameter beside the deletion of every fact of the mutable relation at one
 *   owner whose key is not in that parameter, a scoped replace, which the compiler realizes as the scope's deletion and
 *   the put's pair; the stored facts hold a fact the put changes and one the deletion removes, and the put adds a fact
 *   at a key none holds;
 * - "toast repeat": the same scoped replace putting a stored fact holding a TOAST-sized text, exactly as stored, beside
 *   the deletion at an owner no fact holds, which changes nothing;
 * - "toast change": an enumerated put on the mutable relation alone, an ON CONFLICT DO UPDATE, of a stored fact's key
 *   with the TOAST-sized text that differs from the stored one in its last code point alone, which changes it;
 * - "described put": a put on the mutable relation of its own facts at one owner, their keys kept and their text a
 *   parameter, an UPDATE ... FROM;
 * - "wider member": an insert into the narrow relation of the wide one's facts at one owner, the wide text read into
 *   both narrow fields, where a stored wide fact holds a text past the narrow domain, which refuses it, naming some of
 *   the two fields' laws;
 * - "wider deletion": a deletion from the narrow relation of the wide one's facts at one owner, which removes the
 *   stored narrow fact a stored wide fact equals, while a wide text past the narrow domain matches no fact;
 * - "refused at bind": an insert into the narrow relation of the wide one's facts at one owner, its first text a
 *   parameter past the narrow domain, which PostgreSQL refuses as it binds it, by the parameter's own pattern domain
 *   (ParamRejected);
 * - "candidate repeated": the change adds a keyed fact at a stored fact's candidate key, its owner and c, refused by
 *   that key;
 * - "immediate violated": the change adds a member naming no fact of the pure set, refused at its statement by the
 *   immediate containment;
 * - "relation parameters": an insert and a deletion of the keyed relation, each a relation parameter's facts;
 * - "typmod cast": an insert into the rounded relation of the precise facts at one owner, their numeric(12, 4) read
 *   into numeric(5, 2) by Type.cast under Num.within of numeric(5, 2)'s range (HeadTerm cast) and rounded by the cast;
 * - "anchored deletion": a deletion of the keyed facts at the owner a parameter names, described over the keyed
 *   relation itself, so the DELETE's target plays the member's match (write/delete/anchor.ts);
 * - "single statement": an insert into the parent relation of the keyed facts at the owner a parameter names beside the
 *   anchored deletion of those facts, two writes of distinct relations whose stratum one snapshot suffices for, one
 *   statement (write/program/single.ts) where the insert's member reads the relation the deletion writes;
 * - "single statement refused": an insert into the keyed relation of a fact repeating a stored candidate key beside an
 *   insert into the parent relation, one statement, refused by the candidate key with its witness;
 * - "take per parent": an insert into the pure set of the first two child facts by key at each parent's owner a
 *   relation parameter names, a take bound to the parameter's rows, sent in its one LATERAL probe form;
 * - "take per one parent": the same insert at the first parent's owner alone;
 * - "unorderable stratum": one stratum inserting a marked fact, putting a marker and deleting another marked fact. The
 *   marked facts meet at their projected key, so the deletion runs before the insertion; the marker's put adds after
 *   the marked relation's additions and removes before its removals, by the immediate containment its pred term keeps
 *   a foreign key, so no order keeps
 *   every key at every statement and the ChangeSet is refused as it compiles (expect.ts unorderableStrata,
 *   write/frontend/schedule.ts);
 * - "deletion meeting nowhere": the stored member naming a stored pure fact put to name a fresh pure fact, which the
 *   stratum inserts, beside the stored pure fact's deletion. The pure set's facts meet nowhere, so its deletion is
 *   unordered beside its insertion of complete facts, and the keys run the insertion, the put, then the deletion; were
 *   the deletion before the insertion, as on a relation whose facts meet, no order would keep them;
 * - "added then removed": a fresh keyed fact inserted in one stratum and deleted in the next, so the change nets to
 *   none: the later stratum's removal cancels the earlier one's addition (core/zset.ts addInto);
 * - "twin replaces": a stratum replacing a stored parent fact, then one replacing a stored keyed fact, each a deletion
 *   described by its key (the relation's facts at a = p0) and an insert of an array of facts at the same key with
 *   another payload, in two statements. The parent and keyed relations share one heading, and a described deletion
 *   excepts every addition of its stratum (write/schedule/plan.ts exceptsOf), so a replace's additions are read twice,
 *   by the exact deletion and by the insert, and each is staged into a carrier of its own beside a slot of its heading,
 *   each carrier holding its own slot's facts (write/program/slot-carriers.ts). A deletion of an array's facts excepts
 *   no array's additions, so arrays on both sides stage nothing;
 * - "undigested equality": a field-equality deletion of the merged relation at its owner, which its unit's borrow
 *   binds, and its unbounded text c, which with the owner binds no key (merged is keyed by a and b), so `grizzle generate` refuses a workload holding it as UnrepresentableKey at merged.c (expect.ts
 *   undigestedReads): the refusal the drawn population meets only where a drawn field-equality deletion binds an
 *   unbounded text outside a key, too rarely to rely on.
 * The sequential realization of a stratum of several statements is "relation parameters", an insert and a deletion of
 * one relation.
 */
export const plantedArms = [
	"parent present",
	"parent absent",
	"parent violated",
	"projected key taken",
	"projected put",
	"scoped merge",
	"toast repeat",
	"toast change",
	"described put",
	"wider member",
	"wider deletion",
	"refused at bind",
	"candidate repeated",
	"immediate violated",
	"relation parameters",
	"typmod cast",
	"anchored deletion",
	"single statement",
	"single statement refused",
	"take per parent",
	"take per one parent",
	"unorderable stratum",
	"deletion meeting nowhere",
	"added then removed",
	"twin replaces",
	"undigested equality"
] as const
export type PlantedArm = (typeof plantedArms)[number]

export interface ChangeSetSketch {
	readonly strata: Arr.NonEmptyReadonlyArray<ReadonlyArray<MemberSketch>>
	readonly reads: ReadonlyArray<ReadSketch>
	/** The case's swarm (@bjornpagen/testing/swarm) over writeFeatures. */
	readonly swarm: Swarm<WriteFeature>
}

/**
 * The features a ChangeSet's swarm turns on, off or thins: each kind of member source beyond an enumerated array, more
 * than one stratum, read-backs, the near misses of the reread pair, a projection's parameter
 * spelling a text longer than its field's domain admits, ChangeSet.bind, db.compile,
 * and field-equality deletions.
 */
const writeFeatures = [
	"projections",
	"paramMembers",
	"reread",
	"nearMisses",
	"strata",
	"reads",
	"outsideDomain",
	"bind",
	"compiled",
	"equalities"
] as const
type WriteFeature = (typeof writeFeatures)[number]

const factPickGen: Gen<FactPick> = (source) => ({
	mode: source.draw(int(0, 7)),
	pick: source.draw(pickGen),
	row: source.draw(rowSketchGen)
})

const headTermGen: Gen<MemberSketch["head"][number]> = (source) => ({
	term: source.draw(int(0, 4)),
	value: source.draw(pickGen)
})

const memberSketchGen: Gen<MemberSketch> = (source) => ({
	op: source.draw(int(0, 2)),
	relation: source.draw(pickGen),
	source: source.draw(int(0, 9)),
	facts: source.draw(array(factPickGen, { min: 0, max: 3 })),
	from: { other: source.draw(boolean), relation: source.draw(pickGen) },
	owner: source.draw(pickGen),
	head: source.draw(array(headTermGen, { min: 4, max: 4 }))
})

/**
 * Between `min` and `max` strata of up to three members each: a stratum of no member is one a ChangeSet keeps (union
 * aligns strata by position), so it has its own weight.
 */
const strataGen = (
	min: number,
	max: number
): Gen<Arr.NonEmptyReadonlyArray<ReadonlyArray<MemberSketch>>> =>
	map(array(array(memberSketchGen, { min: 0, max: 3 }), { min, max }), (strata) =>
		nonEmpty(strata, "a ChangeSet sketch's strata")
	)

const readSketchGen: Gen<ReadSketch> = (source) => ({
	relation: source.draw(pickGen),
	source: source.draw(int(0, 2)),
	parent: {
		on: source.draw(boolean),
		containment: source.draw(pickGen),
		clear: source.draw(boolean)
	},
	owner: source.draw(pickGen)
})

export const changeSetSketchGen: Gen<ChangeSetSketch> = (source) => ({
	strata: source.draw(
		weighted([
			[3, strataGen(1, 1)],
			[2, strataGen(2, 3)]
		])
	),
	reads: source.draw(array(readSketchGen, { min: 0, max: 3 })),
	swarm: source.draw(swarmOf(writeFeatures))
})

const ops: Arr.NonEmptyReadonlyArray<MemberOp> = ["insert", "delete", "put"]
const readSources: Arr.NonEmptyReadonlyArray<ReadSource> = ["added", "removed", "state"]

/** The element a pick selects from a list a generator built. */
const at = <A>(items: ReadonlyArray<A>, pick: number): A =>
	pickFrom(nonEmpty(items, "a generated list"), pick)

/**
 * Whether a kind's values are JavaScript literals deleteWhere takes as they are, whose type the checker reads from the
 * field they meet: the integers, texts, uuids, booleans and a roster's handles; never a numeric, whose value is its
 * text, or a float, whose specials are no literal.
 */
const literalKind = (kind: TypeKind): boolean => {
	switch (kind) {
		case "int4":
		case "int8":
		case "natural":
		case "text":
		case "text6":
		case "memo":
		case "uuid":
		case "bool":
		case "code":
			return true
		case "numeric(5, 2)":
		case "numeric(12, 4)":
		case "numeric(3, 0)":
		case "float8":
			return false
	}
}

/**
 * The keys a planted arm's own facts take: negative, so no drawn fact, whose values come from the domain's small
 * non-negative pools (domain.ts typeInfo), holds them, and a perturbation's copies relabel
 * them to positive ones. A parent and the child naming it share one.
 */
const armKey = -1
const otherKey = -2
const thirdKey = -3

/**
 * A planted fact's values: the wide text's value within the narrow domain and one past it; the unbounded text's first
 * TOAST-sized value and the two TOAST-sized ones that differ in their last code point alone; a numeric(12, 4) value
 * numeric(5, 2) rounds; and a numeric(5, 2) value and a decimal that rounds to it at that typmod, half away from zero.
 */
const planted = {
	narrowText: elementAt(typeInfo.text6.values, 1, "the wide text's values"),
	pastNarrow: elementAt(typeInfo.text6.values, 2, "the wide text's values"),
	toastSized: elementAt(typeInfo.memo.values, 2, "the unbounded text's values"),
	toastBefore: elementAt(typeInfo.memo.values, 3, "the unbounded text's values"),
	toastAfter: elementAt(typeInfo.memo.values, 4, "the unbounded text's values"),
	preciseValue: elementAt(typeInfo["numeric(12, 4)"].values, 2, "the numeric(12, 4) values")
} as const

/** The facts each planted arm plants beside the drawn ones `stored`, by relation. */
const plantedFactsOf = (
	p: Planted,
	arm: PlantedArm
): ReadonlyArray<readonly [WRelation, ReadonlyArray<Fact>]> => {
	const wide: readonly [WRelation, ReadonlyArray<Fact>] = [
		p.wide,
		[
			{ a: armKey, b: planted.narrowText },
			{ a: armKey, b: planted.pastNarrow }
		]
	]
	/** The keyed fact at the arm's owner whose b and c are its owner too. */
	const keyedFact: Fact = { a: armKey, b: armKey, c: armKey }
	switch (arm) {
		case "parent present":
		case "parent violated":
		case "immediate violated":
		case "unorderable stratum":
		case "added then removed":
		case "undigested equality":
			return []
		case "twin replaces":
			return [
				[p.parent, [{ a: armKey, b: 0, c: 0 }]],
				[p.keyed, [keyedFact]]
			]
		case "deletion meeting nowhere":
			return [
				[p.pure, [{ a: armKey, b: armKey }]],
				[p.member, [{ a: armKey, b: armKey, c: armKey }]]
			]
		case "parent absent":
			return [
				[p.parent, [{ a: armKey, b: 0, c: 0 }]],
				[p.child, [{ a: armKey, b: armKey }]]
			]
		case "projected key taken":
			return [[p.flagged, [{ a: armKey, b: armKey, c: true }]]]
		case "projected put":
			return [[p.selected, [{ a: armKey, b: armKey, c: true, d: armKey }]]]
		case "scoped merge":
			return [
				[
					p.merged,
					[
						{ a: armKey, b: armKey, c: "" },
						{ a: armKey, b: otherKey, c: "" }
					]
				]
			]
		case "toast repeat":
			return [[p.merged, [{ a: armKey, b: armKey, c: planted.toastSized }]]]
		case "toast change":
			return [[p.merged, [{ a: armKey, b: armKey, c: planted.toastBefore }]]]
		case "described put":
			return [[p.merged, [{ a: armKey, b: armKey, c: "" }]]]
		case "wider member":
		case "refused at bind":
			return [wide]
		case "wider deletion":
			return [wide, [p.narrow, [{ a: armKey, b: planted.narrowText, c: planted.narrowText }]]]
		case "candidate repeated":
		case "relation parameters":
		case "single statement":
		case "single statement refused":
			return [[p.keyed, [keyedFact]]]
		case "typmod cast":
			return [[p.precise, [{ a: armKey, b: planted.preciseValue }]]]
		case "anchored deletion":
			return [[p.keyed, [keyedFact, { a: otherKey, b: otherKey, c: otherKey }]]]
		case "take per parent":
		case "take per one parent":
			return [
				[p.parent, Arr.map([armKey, otherKey, thirdKey], (a) => ({ a, b: 0, c: 0 }))],
				[
					p.child,
					[
						{ a: armKey, b: -10 },
						{ a: armKey, b: -11 },
						{ a: armKey, b: -12 },
						{ a: otherKey, b: -20 },
						{ a: otherKey, b: -21 }
					]
				]
			]
	}
}

/** The stored facts a planted case writes from: the drawn ones and those its arm plants. */
export const plantedFacts = (group: WGroup, stored: WFacts, arm: PlantedArm): WFacts => {
	const out: Record<string, ReadonlyArray<Fact>> = { ...stored }
	for (const [relation, facts] of plantedFactsOf(plantedOf(group), arm)) {
		out[relation.name] = [...recordEntryOf(stored, relation.name, "the stored facts"), ...facts]
	}
	return out
}

/**
 * A described member of `relation` reading the facts of `from` whose owner is the parameter `param`, its head `head`.
 */
const described = (
	op: MemberOp,
	relation: WRelation,
	from: WRelation,
	param: string,
	head: Readonly<Record<string, HeadTerm>>
): WMember => ({
	op,
	relation: relation.name,
	source: { kind: "project", from: from.name, filter: { column: owner, param }, head }
})

/** A head term reading the source's field `column`. */
const own = (column: string): HeadTerm => ({ kind: "var", column })

/** The head of a described member of a relation of fields a, b and c reading its source's own a, b and c. */
const wholeFact: Readonly<Record<string, HeadTerm>> = { a: own("a"), b: own("b"), c: own("c") }

/**
 * A head term reading the source's numeric field `column` into the field `field` of `relation`, a numeric of another
 * typmod (HeadTerm cast).
 */
const castInto = (relation: WRelation, field: string, column: string): HeadTerm => {
	const into = columnOf(relation, field).kind
	if (!isNumericKind(into)) {
		throw new Error(`${relation.name}.${field} is ${into}, no numeric a cast reads a typmod into`)
	}
	return { kind: "cast", column, into }
}

const fromParam = (op: MemberOp, relation: WRelation, param: string): WMember => ({
	op,
	relation: relation.name,
	source: { kind: "param", param }
})

const enumerated = (op: MemberOp, relation: WRelation, facts: ReadonlyArray<Fact>): WMember => ({
	op,
	relation: relation.name,
	source: { kind: "array", facts }
})

/** The value a cast head term takes outside its kind's range: the kind's first value (HeadTerm cast). */
const castOtherwise = (into: NumericKind): unknown =>
	elementAt(typeInfo[into].values, 0, `the ${into} values`)

/**
 * The bounds a cast head's query tests its source's value within before it casts: `into`'s range (typmodRange), held to
 * what the source's own numeric type holds, so each bound is a literal of no more digits than the term it is compared
 * with, which a comparison reads as written (scalar/compute/literal.ts). A source value always lies in its own type's
 * range, so it lies within these bounds exactly when it lies within `into`'s, as headValue reads it.
 */
const withinBounds = (source: NumericKind, into: NumericKind): ReturnType<typeof typmodRange> => {
	const [lowInto, highInto] = typmodRange(into)
	const [lowSource, highSource] = typmodRange(source)
	return [
		lowInto.compare(lowSource) >= 0 ? lowInto : lowSource,
		highInto.compare(highSource) <= 0 ? highInto : highSource
	]
}

/** The numeric kind of `column` of `relation`, which a cast head reads (castHead: a numeric of another typmod). */
const columnKindOf = (relation: WRelation, column: string): NumericKind => {
	const kind = columnOf(relation, column).kind
	if (!isNumericKind(kind)) {
		throw new Error(`${relation.name}.${column} is ${kind}, no numeric a cast reads`)
	}
	return kind
}

/** The value a head term gives its field from the source's fact `fact`, as the member's query computes it. */
const headValue = (t: HeadTerm, fact: Fact, params: ParamMap): unknown => {
	switch (t.kind) {
		case "var":
			return fact[t.column]
		case "cast": {
			const value = numericDecimal(fact[t.column])
			const [low, high] = typmodRange(t.into)
			return Order.isBetween<typeof value>((x, y) => x.compare(y))(value, {
				minimum: low,
				maximum: high
			})
				? castValue(t.into, value)
				: castOtherwise(t.into)
		}
		case "param":
			return params[t.param]
	}
}

/** A head term as a printed case spells it. */
const printHead = (t: HeadTerm): string => {
	switch (t.kind) {
		case "var":
			return t.column
		case "cast":
			return `cast(${t.column}, ${t.into})`
		case "param":
			return `$${t.param}`
	}
}

/** The ChangeSet a planted arm realizes on the planted group (PlantedArm). */
export const plantedChangeSet = (group: WGroup, arm: PlantedArm): WChangeSet => {
	const p = plantedOf(group)
	/** The read of the child facts in `from` at the owner p0, attaching their parents. */
	const attached = (from: ReadSource): ReadonlyArray<WRead> => [
		{
			name: "read0",
			relation: p.child.name,
			source: from,
			parent: { kind: "attached", containment: p.containment },
			filter: { kind: "where", column: owner, param: "p0" }
		}
	]
	/** A ChangeSet of strata in ChangeSet.sequence order, reading `reads` back. */
	const sequenced = (
		strata: Arr.NonEmptyReadonlyArray<ReadonlyArray<WMember>>,
		reads: ReadonlyArray<WRead>,
		params: ParamMap
	): WChangeSet => ({
		group: group.index,
		strata,
		reads,
		params,
		binding: "passed"
	})
	const changeSet = (
		members: ReadonlyArray<WMember>,
		reads: ReadonlyArray<WRead>,
		params: ParamMap
	): WChangeSet => sequenced([members], reads, params)
	/**
	 * A put of the relation parameter rp0 on the mutable relation beside the deletion of its facts whose owner is p1 and
	 * whose key rp0 does not hold: a scoped replace.
	 */
	const scopedReplace = (put: ReadonlyArray<Fact>, scope: number): WChangeSet =>
		changeSet(
			[
				fromParam("put", p.merged, "rp0"),
				{
					op: "delete",
					relation: p.merged.name,
					source: { kind: "scoped", scope: { column: owner, param: "p1" }, exclude: "rp0" }
				}
			],
			[],
			{ rp0: put, p1: scope }
		)
	const widened = (op: MemberOp): WMember =>
		described(op, p.narrow, p.wide, "p0", { a: own("a"), b: own("b"), c: own("b") })
	/** The deletion of the keyed facts whose owner is p0, described over the keyed relation itself. */
	const anchored = described("delete", p.keyed, p.keyed, "p0", wholeFact)
	/** The insert into the pure set of the first two child facts by key per owner the relation parameter rp0 holds. */
	const take = (owners: ReadonlyArray<number>): WChangeSet =>
		changeSet(
			[
				{
					op: "insert",
					relation: p.pure.name,
					source: { kind: "top", from: p.child.name, on: owner, parents: "rp0", k: 2 }
				}
			],
			[],
			{ rp0: Arr.map(owners, (a) => ({ a })) }
		)
	switch (arm) {
		case "parent present":
			return sequenced(
				[
					[enumerated("insert", p.parent, [{ a: armKey, b: 0, c: 0 }])],
					[
						enumerated(
							"insert",
							p.child,
							Arr.map([armKey, otherKey, thirdKey], (b) => ({ a: armKey, b }))
						)
					]
				],
				attached("added"),
				{ p0: armKey }
			)
		case "parent absent":
			return sequenced(
				[
					[enumerated("delete", p.parent, [{ a: armKey, b: 0, c: 0 }])],
					[enumerated("delete", p.child, [{ a: armKey, b: armKey }])]
				],
				attached("removed"),
				{ p0: armKey }
			)
		case "parent violated":
			return changeSet(
				[enumerated("insert", p.child, [{ a: armKey, b: otherKey }])],
				attached("added"),
				{ p0: armKey }
			)
		case "projected key taken":
			return changeSet(
				[enumerated("insert", p.flagged, [{ a: otherKey, b: armKey, c: true }])],
				[],
				{}
			)
		case "projected put":
			return changeSet(
				[enumerated("put", p.selected, [{ a: armKey, b: otherKey, c: true, d: armKey }])],
				[],
				{}
			)
		case "scoped merge":
			return scopedReplace(
				[
					{ a: armKey, b: armKey, c: "x" },
					{ a: armKey, b: thirdKey, c: "y" }
				],
				armKey
			)
		case "toast repeat":
			return scopedReplace([{ a: armKey, b: armKey, c: planted.toastSized }], otherKey)
		case "toast change":
			return changeSet(
				[enumerated("put", p.merged, [{ a: armKey, b: armKey, c: planted.toastAfter }])],
				[],
				{}
			)
		case "described put":
			return changeSet(
				[
					described("put", p.merged, p.merged, "p0", {
						a: own("a"),
						b: own("b"),
						c: { kind: "param", param: "p1" }
					})
				],
				[],
				{ p0: armKey, p1: "y" }
			)
		case "wider member":
			return changeSet([widened("insert")], [], { p0: armKey })
		case "wider deletion":
			return changeSet([widened("delete")], [], { p0: armKey })
		case "refused at bind":
			return changeSet(
				[
					described("insert", p.narrow, p.wide, "p1", {
						a: own("a"),
						b: { kind: "param", param: "p0" },
						c: own("b")
					})
				],
				[],
				{ p0: planted.pastNarrow, p1: armKey }
			)
		case "candidate repeated":
			return changeSet(
				[enumerated("insert", p.keyed, [{ a: armKey, b: otherKey, c: armKey }])],
				[],
				{}
			)
		case "immediate violated":
			return changeSet(
				[enumerated("insert", p.member, [{ a: armKey, b: armKey, c: otherKey }])],
				[],
				{}
			)
		case "relation parameters":
			return changeSet(
				[fromParam("insert", p.keyed, "rp0"), fromParam("delete", p.keyed, "rp1")],
				[],
				{
					rp0: [{ a: otherKey, b: otherKey, c: otherKey }],
					rp1: [{ a: armKey, b: armKey, c: armKey }]
				}
			)
		case "typmod cast":
			return changeSet(
				[
					described("insert", p.rounded, p.precise, "p0", {
						a: own("a"),
						b: castInto(p.rounded, "b", "b")
					})
				],
				[],
				{ p0: armKey }
			)
		case "anchored deletion":
			return changeSet([anchored], [], { p0: armKey })
		case "single statement":
			return changeSet([described("insert", p.parent, p.keyed, "p0", wholeFact), anchored], [], {
				p0: armKey
			})
		case "single statement refused":
			return changeSet(
				[
					enumerated("insert", p.keyed, [{ a: armKey, b: otherKey, c: armKey }]),
					enumerated("insert", p.parent, [{ a: armKey, b: 0, c: 0 }])
				],
				[],
				{}
			)
		case "take per parent":
			return take([armKey, otherKey, thirdKey])
		case "take per one parent":
			return take([armKey])
		case "undigested equality":
			return changeSet(
				[
					{
						op: "delete",
						relation: p.merged.name,
						source: {
							kind: "equal",
							fields: [
								{ column: owner, equaled: { kind: "param", param: "p0" } },
								{ column: "c", equaled: { kind: "param", param: "p1" } }
							]
						}
					}
				],
				[],
				{ p0: armKey, p1: planted.toastSized }
			)
		case "unorderable stratum":
			return changeSet(
				[
					enumerated("insert", p.marked, [{ a: armKey, b: 1n, c: false }]),
					enumerated("put", p.marker, [{ a: otherKey, b: 2n, c: false }]),
					enumerated("delete", p.marked, [{ a: otherKey, b: 1n, c: false }])
				],
				[],
				{}
			)
		case "deletion meeting nowhere":
			return changeSet(
				[
					enumerated("put", p.member, [{ a: armKey, b: armKey, c: otherKey }]),
					enumerated("insert", p.pure, [{ a: armKey, b: otherKey }]),
					enumerated("delete", p.pure, [{ a: armKey, b: armKey }])
				],
				[],
				{}
			)
		case "added then removed":
			return sequenced(
				[
					[enumerated("insert", p.keyed, [{ a: armKey, b: armKey, c: armKey }])],
					[enumerated("delete", p.keyed, [{ a: armKey, b: armKey, c: armKey }])]
				],
				[],
				{}
			)
		case "twin replaces":
			return sequenced(
				[
					[
						described("delete", p.parent, p.parent, "p0", wholeFact),
						enumerated("insert", p.parent, [{ a: armKey, b: 1, c: 1 }])
					],
					[
						described("delete", p.keyed, p.keyed, "p0", wholeFact),
						enumerated("insert", p.keyed, [{ a: armKey, b: armKey, c: otherKey }])
					]
				],
				[],
				{ p0: armKey }
			)
	}
}

/**
 * Resolves a sketch against a group and its stored facts. The sketch's swarm thins its features place by place, each
 * place a decision of the case drawn as the resolution meets it, so a ChangeSet is resolved once, where its case is
 * drawn.
 */
export const resolveChangeSet =
	(group: WGroup, stored: WFacts, sketch: ChangeSetSketch): Gen<WChangeSet> =>
	(source) => {
		const swarm = sketch.swarm
		const kept = (feature: WriteFeature): boolean => source.draw(keep(swarm, feature))
		const params: Record<string, ParamValue> = {}
		let nextParam = 0
		const scalar = (value: ParamValue): string => {
			const name = `p${nextParam++}`
			params[name] = value
			return name
		}
		const relationParam = (facts: ReadonlyArray<Fact>): string => {
			const name = `rp${nextParam++}`
			params[name] = facts
			return name
		}
		/**
		 * The owner a pick selects for `relation`: one a stored fact of it holds, or any of its owner's values, so a
		 * filter at it mostly reads stored facts.
		 */
		const ownerValue = (relation: WRelation, pick: number): ParamValue => {
			const values = typeInfo[columnOf(relation, owner).kind].values
			const held = Arr.filter(values, (x) =>
				Arr.some(recordEntryOf(stored, relation.name, "the stored facts"), (f) =>
					equalOn(relation, owner, f[owner], x)
				)
			)
			return at([...held, ...values], pick)
		}
		/** A filter at `relation`'s owner, the value `pick` selects (ownerValue) its parameter. */
		const atOwner = (relation: WRelation, pick: number): AtParam => ({
			column: owner,
			param: scalar(ownerValue(relation, pick))
		})
		/** Facts named by earlier members, by relation. */
		const named = new Map<string, Array<Fact>>()
		const drawn: Arr.NonEmptyReadonlyArray<ReadonlyArray<MemberSketch>> =
			weightOf(swarm, "strata") > 0 ? sketch.strata : [Arr.headNonEmpty(sketch.strata)]
		const factOf = (relation: WRelation, p: FactPick): Fact => {
			const fresh = resolveRow(relation, p.row)
			const storedFacts = stored[relation.name] ?? []
			const earlier = named.get(relation.name) ?? []
			const withKeyOf = (keyed: Fact, key: ReadonlyArray<string>): Fact => {
				for (const k of key) {
					fresh[k] = keyed[k]
				}
				return fresh
			}
			switch (p.mode) {
				case 0:
				case 1: {
					const holders = storedFacts.length > 0 ? storedFacts : earlier
					if (relation.keys.length === 0 || holders.length === 0) {
						return fresh
					}
					const key = at(relation.keys, p.row.target)
					const twin = withKeyOf(at(holders, p.pick), key)
					/**
					 * At a primary key no stored or earlier fact holds, where the pools allow one, so the candidate key
					 * alone collides: its primary key fields outside the candidate key move through their pools.
					 */
					const held = new Set(Arr.map([...storedFacts, ...earlier], (f) => factKey(relation, f)))
					/** The twin with its primary key fields outside the candidate key moved through their pools by `shift`. */
					const shifted = (shift: number): Fact => {
						const moved: Record<string, unknown> = { ...twin }
						for (const k of Arr.filter(relation.primaryKey, (f) => !key.includes(f))) {
							const i = Option.getOrThrowWith(
								Arr.findFirstIndex(relation.columns, (c) => c.name === k),
								() => new Error(`${relation.name} has no primary key field ${k}`)
							)
							moved[k] = poolValue(
								relation,
								i,
								elementAt(p.row.values, i % p.row.values.length, "the row sketch's values"),
								shift
							)
						}
						return moved
					}
					const moved = Arr.findFirst(
						Arr.makeBy(8, (shift) => shift),
						(shift) => {
							const candidate = shifted(shift)
							return held.has(factKey(relation, candidate)) ? Option.none() : Option.some(candidate)
						}
					)
					return Option.getOrElse(moved, () => twin)
				}
				case 2:
				case 3:
					return storedFacts.length > 0 ? at(storedFacts, p.pick) : fresh
				case 4:
					return storedFacts.length > 0
						? withKeyOf(at(storedFacts, p.pick), relation.primaryKey)
						: fresh
				case 5:
					return earlier.length > 0 ? at(earlier, p.pick) : fresh
				case 6:
					return earlier.length > 0 ? withKeyOf(at(earlier, p.pick), relation.primaryKey) : fresh
				default:
					return fresh
			}
		}
		/** Remembers the facts a member names. */
		const remember = (relation: WRelation, facts: ReadonlyArray<Fact>) => {
			const list = named.get(relation.name) ?? []
			appendAll(list, facts)
			named.set(relation.name, list)
		}
		/** `facts` with distinct keys, each key's first, as a relation parameter carries them: no same-key pair of its own. */
		const distinctKeys = (relation: WRelation, facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> => {
			const keys = new Set<string>()
			return Arr.filter(facts, (f) => {
				const k = factKey(relation, f)
				const fresh = !keys.has(k)
				keys.add(k)
				return fresh
			})
		}
		/** The facts of a relation parameter: distinct keys, so the parameter carries no same-key pair of its own. */
		const paramFacts = (relation: WRelation, picks: ReadonlyArray<FactPick>): ReadonlyArray<Fact> =>
			distinctKeys(
				relation,
				Arr.map(picks, (p) => factOf(relation, p))
			)
		/** The stratum of each op and relation's array member, its first: the one array a served call supplies for it. */
		const arrayStratum = new Map<string, number>()
		/**
		 * An enumerated member of `facts` in `stratum`: their array, where no earlier stratum holds an array of its op and
		 * relation, or else the member of a relation parameter holding them (see the header).
		 */
		const enumeratedIn = (
			stratum: number,
			op: MemberOp,
			relation: WRelation,
			facts: ReadonlyArray<Fact>
		): WMember =>
			arrayStratum.getOrInsert(`${op} ${relation.name}`, stratum) < stratum
				? fromParam(op, relation, relationParam(distinctKeys(relation, facts)))
				: enumerated(op, relation, facts)
		/** A near miss's further fact of `relation` beside the put in `stratum`, as an enumerated insert. */
		const nearMissInsert = (
			stratum: number,
			relation: WRelation,
			m: MemberSketch
		): ReadonlyArray<WMember> => {
			const extra = Arr.map(m.facts, (p) => factOf(relation, { ...p, mode: 7 }))
			remember(relation, extra)
			return [enumeratedIn(stratum, "insert", relation, extra)]
		}
		/**
		 * A projection member. One `outside` its target's domain gives every text field outside a put's kept key a value
		 * the field's domain may refuse: where its source has a wide text field, half the time that field, whose stored
		 * values past three code points the domain's law refuses at the statement; otherwise a parameter spelling a wide
		 * text's value of more than three code points, which the bind refuses before any SQL. It reads a relation holding
		 * stored facts where the group has one (its target first), so its facts are not empty.
		 */
		const project = (
			target: WRelation,
			m: MemberSketch,
			op: MemberOp,
			outside: boolean
		): WSource => {
			const held = Arr.filter(
				group.relations,
				(r) => recordEntryOf(stored, r.name, "the stored facts").length > 0
			)
			const drawnFrom = m.from.other ? at(group.relations, m.from.relation) : target
			const from = ((): WRelation => {
				if (!outside || held.includes(drawnFrom)) {
					return drawnFrom
				}
				if (held.includes(target)) {
					return target
				}
				const [first] = held
				return first ?? drawnFrom
			})()
			const filter = atOwner(from, m.owner)
			const head: Record<string, HeadTerm> = {}
			for (const [i, c] of target.columns.entries()) {
				const h = elementAt(m.head, i, "a member's head")
				/**
				 * The target's owner reads only the source's owner, which the filter binds, as it is: of the same kind, or
				 * of the same base outside the numerics, which read another typmod through a cast; otherwise it is a
				 * parameter.
				 */
				const candidates = Arr.filter(from.columns, (s) =>
					c.name === owner
						? s.name === owner &&
							(s.kind === c.kind || (sameBase(s.kind, c.kind) && !isNumericKind(c.kind)))
						: sameBase(s.kind, c.kind)
				)
				const same =
					from === target ? Arr.findFirst(candidates, (s) => s.name === c.name) : Option.none()
				/** A put over its own relation keeps its key fields most of the time: UPDATE ... FROM's shape. */
				const keepKey =
					op === "put" && Option.isSome(same) && target.primaryKey.includes(c.name) && h.term < 4
				if (keepKey) {
					head[c.name] = { kind: "var", column: same.value.name }
				} else if (outside && c.kind === "text") {
					const wide = Arr.findFirst(candidates, (s) => s.kind === "text6")
					head[c.name] =
						Option.isSome(wide) && pickIndex(h.term, 2) === 0
							? { kind: "var", column: wide.value.name }
							: {
									kind: "param",
									param: scalar(
										elementAt(
											typeInfo.text6.values,
											2 + pickIndex(h.value, 2),
											"the wide text's values past three code points"
										)
									)
								}
				} else if (h.term < 3 && Option.isSome(same)) {
					head[c.name] = { kind: "var", column: same.value.name }
				} else if (h.term < 4 && candidates.length > 0) {
					const read = at(candidates, h.value)
					head[c.name] =
						isNumericKind(c.kind) && read.kind !== c.kind
							? { kind: "cast", column: read.name, into: c.kind }
							: { kind: "var", column: read.name }
				} else {
					head[c.name] = {
						kind: "param",
						param: scalar(at(typeInfo[c.kind].values, h.value))
					}
				}
			}
			return { kind: "project", from: from.name, filter, head }
		}
		/**
		 * The group's open relations, the only ones a member puts or deletes (schema.ts WRelation `mutable`, a unit's
		 * mutable relation): a put or a deletion the sketch draws is of an open relation, and where the group holds none
		 * the member inserts into the relation it draws, as every member of a closed relation does.
		 */
		const open = Arr.filter(group.relations, (r) => r.mutable)
		const strata: Arr.NonEmptyArray<Array<WMember>> = Arr.map(drawn, (members, stratum) => {
			const out: Array<WMember> = []
			for (const m of members) {
				const drawnOp = elementAt(ops, m.op, "the member ops")
				const changed =
					drawnOp === "insert" || !Arr.isReadonlyArrayNonEmpty(open)
						? undefined
						: pickFrom(open, m.relation)
				const relation = changed ?? at(group.relations, m.relation)
				const op: MemberOp = changed === undefined ? "insert" : drawnOp
				if (m.source >= 9 && kept("reread") && Arr.isReadonlyArrayNonEmpty(open)) {
					const relation = pickFrom(open, m.relation)
					const facts = paramFacts(relation, m.facts)
					remember(relation, facts)
					const input = relationParam(facts)
					const scope = atOwner(relation, m.owner)
					/**
					 * A near miss of the reread pair (a deletion that is exactly "every fact of r in a scope whose key is not in
					 * the put input", and nothing else added to r): the deletion excludes the keys of another relation
					 * parameter (its facts reversed, the last dropped), or the stratum adds a further fact to r beside the put.
					 */
					const miss = kept("nearMisses") ? m.op : 0
					const other =
						miss === 1
							? relationParam(Arr.reverse([...facts]).slice(0, Math.max(0, facts.length - 1)))
							: input
					out.push({ op: "put", relation: relation.name, source: { kind: "param", param: input } })
					out.push({
						op: "delete",
						relation: relation.name,
						source: { kind: "scoped", scope, exclude: other }
					})
					appendAll(out, miss === 2 ? nearMissInsert(stratum, relation, m) : [])
					continue
				}
				if (m.source === 8 && kept("paramMembers")) {
					const facts = paramFacts(relation, m.facts)
					remember(relation, facts)
					out.push({
						op,
						relation: relation.name,
						source: { kind: "param", param: relationParam(facts) }
					})
					continue
				}
				if (op === "delete" && m.source >= 5 && m.source <= 7 && kept("equalities")) {
					out.push({
						op,
						relation: relation.name,
						source: {
							kind: "equal",
							fields: Arr.flatMap(relation.columns, (c, i) => {
								const h = elementAt(m.head, i, "a member's head")
								if (h.term < 2 && c.name !== owner) {
									return []
								}
								const value =
									c.name === owner
										? ownerValue(relation, h.value)
										: at(typeInfo[c.kind].values, h.value)
								const equaled: Equaled =
									h.term === 4 && literalKind(c.kind) && fitsField(c.kind, value)
										? { kind: "literal", value }
										: { kind: "param", param: scalar(value) }
								return [{ column: c.name, equaled }]
							})
						}
					})
					continue
				}
				/** A member adding to a relation with a text field may be a projection outside that field's domain. */
				const outside =
					op !== "delete" &&
					Arr.some(relation.columns, (c) => c.kind === "text") &&
					kept("outsideDomain")
				if (outside || (Num.between(m.source, { minimum: 5, maximum: 7 }) && kept("projections"))) {
					out.push({
						op,
						relation: relation.name,
						source: project(relation, m, op, outside)
					})
					continue
				}
				const facts = Arr.map(m.facts, (p) => factOf(relation, p))
				remember(relation, facts)
				out.push(enumeratedIn(stratum, op, relation, facts))
			}
			return out
		})
		const reads: Array<WRead> = []
		/**
		 * The deferred containments, whose target a read of their source may attach, binding it at the source's fields: an
		 * immediate one targets a pure set, whose attached child would find no field, and a pred term binds no field
		 * (the planted marker's, immediate too).
		 */
		const deferred = Arr.filter(
			group.containments,
			(x) => holdIn(group, x) !== "immediate" && Arr.every(x.from.terms, (t) => t.kind === "field")
		)
		const addRead = (r: ReadSketch): void => {
			/**
			 * A read attaching a parent reads the source of a deferred containment, the facts it removed where it clears.
			 */
			const attached =
				r.parent.on && deferred.length > 0 ? at(deferred, r.parent.containment) : undefined
			const relation =
				attached === undefined ? at(group.relations, r.relation).name : attached.from.relation
			const source =
				attached !== undefined && r.parent.clear
					? "removed"
					: elementAt(readSources, r.source, "the read-back sources")
			if (Arr.some(reads, (x) => x.relation === relation && x.source === source)) {
				return
			}
			const parent: WParent =
				attached === undefined ? { kind: "none" } : { kind: "attached", containment: attached }
			/**
			 * A read of the state, or one attaching a parent, which looks the parent up in the state, reads at one owner; a
			 * read of the added or removed facts alone reads the call's own rows, whole.
			 */
			const filter: ReadFilter =
				source === "state" || parent.kind === "attached"
					? { kind: "where", ...atOwner(relationIn(group, relation), r.owner) }
					: { kind: "whole" }
			reads.push({ name: `read${reads.length}`, relation, source, parent, filter })
			/**
			 * A read of the removed facts attaching their parents may clear the containment's target, then its source, at
			 * the read's owner in the last stratum: each removed fact it reads, whose parent shares its owner, then lacks its
			 * parent, and a source fact the stratum keeps or adds there violates the deferred containment.
			 */
			const lastStratum = Arr.lastNonEmpty(strata)
			if (
				parent.kind === "attached" &&
				source === "removed" &&
				r.parent.clear &&
				relationIn(group, parent.containment.to.relation).mutable &&
				relationIn(group, parent.containment.from.relation).mutable
			) {
				for (const cleared of [parent.containment.to.relation, parent.containment.from.relation]) {
					const of = relationIn(group, cleared)
					lastStratum.push({
						op: "delete",
						relation: of.name,
						source: {
							kind: "project",
							from: of.name,
							filter: atOwner(relationIn(group, relation), r.owner),
							head: Rec.fromEntries(Arr.map(of.columns, (c) => [c.name, own(c.name)] as const))
						}
					})
				}
			}
		}
		for (const r of weightOf(swarm, "reads") > 0 ? sketch.reads : []) {
			addRead(r)
		}
		const binding: WBinding = kept("bind") ? "bound" : "passed"
		return {
			group: group.index,
			strata,
			reads,
			params,
			binding
		}
	}

/**
 * The facts a delta makes present or absent, as a source a read-back matches. A Source is a phantom type, which the
 * runtime's delta source value has by construction (core/phantom.ts).
 */
const deltaSource = (
	d: DeltaValue,
	side: "added" | "removed",
	relation: WRelationValue
): Source<RelationFact<WRelationValue>> => d[side](relation)

/**
 * The ChangeSet value and the parameters its call passes, built by the real builders over the schema value `schema` and
 * its relation values. A generated ChangeSet's members are known only at run time, so it is built through the runtime
 * ChangeSet, which takes members as a JavaScript caller passes them and checks them; each described member is a query
 * of the typed builder. A bound ChangeSet closes every parameter, so its call passes none.
 */
interface Built {
	readonly changes: ChangeSetValue
	readonly params: ParamMap
}

export const buildChangeSet = (
	schema: WSchemaValue,
	relations: Readonly<Record<string, WRelationValue>>,
	group: WGroup,
	c: WChangeSet
): Built => {
	const rel = (name: string): WRelationValue => {
		const r = relations[name]
		if (r === undefined) {
			throw new Error(`no relation value ${name}`)
		}
		return r
	}
	/** The descriptor of a relation's column, which a parameter compared with or written into it is declared with. */
	const descriptorOf = (relation: string, column: string): FieldBase =>
		field(rel(relation).fields, column)
	const field = <T>(vars: Readonly<Record<string, T>>, column: string): T => {
		const term = vars[column]
		if (term === undefined) {
			throw new Error(`no variable for ${column}`)
		}
		return term
	}
	const bindAll = <T>(relation: WRelation, vars: Readonly<Record<string, T>>): Record<string, T> =>
		Rec.fromEntries(Arr.map(relation.columns, (col) => [col.name, field(vars, col.name)]))
	/**
	 * `r` matching `source`, facts of `relation`, at its variables `vars`: every one where `filter` is whole, else those
	 * whose field `filter.column` equals the parameter `filter.param`.
	 */
	const matchedIn = (
		r: RuleValue,
		source: unknown,
		relation: WRelation,
		vars: Readonly<Record<string, unknown>>,
		filter: ReadFilter
	): RuleValue => {
		const matched = r.match(source, bindAll(relation, vars))
		return filter.kind === "whole"
			? matched
			: matched.where(
					logicValue.eq(
						field(vars, filter.column),
						queryParam(filter.param, descriptorOf(relation.name, filter.column))
					)
				)
	}
	const sourceValue = (
		target: WRelation,
		source: Exclude<WSource, { readonly kind: "equal" }>
	): MemberInput => {
		switch (source.kind) {
			case "array":
				return source.facts
			case "project": {
				const from = relationIn(group, source.from)
				return queryOver(schema).rule((r: RuleValue): FinishedValue => {
					const vars = varsOver(rel(from.name), "from")
					const q = matchedIn(r, rel(from.name), from, vars, { kind: "where", ...source.filter })
					const head: Record<string, unknown> = {}
					for (const col of target.columns) {
						const t = source.head[col.name]
						if (t === undefined) {
							continue
						}
						switch (t.kind) {
							case "var":
								head[col.name] = field(vars, t.column)
								break
							case "cast": {
								const [low, high] = withinBounds(columnKindOf(from, t.column), t.into)
								const into = descriptorOf(target.name, col.name)
								head[col.name] = computeCore.when(
									computeCore.within(field(vars, t.column), low, high),
									(x: unknown) => computeCore.cast(x, into),
									computeCore.literal(into, castOtherwise(t.into))
								)
								break
							}
							case "param":
								head[col.name] = queryParam(t.param, descriptorOf(target.name, col.name))
						}
					}
					return q.find(head)
				})
			}
			case "param":
				return query(schema).rule((r) => {
					const vars = v(rel(target.name), "target")
					const all = bindAll(target, vars)
					return r.match(r.relation(source.param, rel(target.name).fields), all).find(all)
				})
			case "scoped":
				return query(schema).rule((r) => {
					const vars = v(rel(target.name), "target")
					const all = bindAll(target, vars)
					const key: Readonly<Record<string, (typeof vars)[string]>> = Rec.fromEntries(
						Arr.map(target.primaryKey, (k) => [k, field(vars, k)])
					)
					return r
						.match(rel(target.name), all)
						.where(
							Logic.eq(
								field(vars, source.scope.column),
								queryParam(source.scope.param, descriptorOf(target.name, source.scope.column))
							)
						)
						.where(r.not(r.relation(source.exclude, rel(target.name).fields), key))
						.find(all)
				})
			case "top": {
				/**
				 * Its head is known only at run time, so it is built through the untyped core, as attachedReadBack is.
				 */
				const from = relationIn(group, source.from)
				const termOf = (terms: Readonly<Record<string, unknown>>, name: string): unknown => {
					const term = terms[name]
					if (term === undefined) {
						throw new Error(`no term for ${name}`)
					}
					return term
				}
				/**
				 * The first k facts at the parameter's parent, ordered by their key past the parent's column, which the
				 * parameter fixes.
				 */
				const first = queryOver(schema)
					.rule((r: RuleValue): FinishedValue => {
						const vars = varsOver(rel(from.name), "from")
						/** The parent's column is fixed to the parameter, so the head carries the other columns. */
						const others = Rec.fromEntries(
							Arr.map(
								Arr.filter(from.columns, (col) => col.name !== source.on),
								(col) => [col.name, termOf(vars, col.name)]
							)
						)
						return r
							.match(rel(from.name), {
								...others,
								[source.on]: queryParam("parent", descriptorOf(from.name, source.on))
							})
							.find(others)
					})
					.orderBy(
						...argumentsOf(
							Arr.map(
								Arr.filter(from.primaryKey, (k) => k !== source.on),
								(k) => [k, "asc"]
							)
						)
					)
					.take(source.k)
				return queryOver(schema).rule((r: RuleValue): FinishedValue => {
					const named = r.relation(source.parents, {
						[source.on]: descriptorOf(from.name, source.on)
					})
					const parent = termOf(varsOver(rel(from.name), "parent"), source.on)
					const top = first.bind({ parent })
					const vars = varsOver(top, "top")
					const others = Rec.fromEntries(
						Arr.map(
							Arr.filter(from.columns, (col) => col.name !== source.on),
							(col) => [col.name, termOf(vars, col.name)]
						)
					)
					return r
						.match(named, { [source.on]: parent })
						.match(top, others)
						.find(
							Rec.fromEntries(
								Arr.map(target.columns, (col) => [
									col.name,
									termOf({ ...others, [source.on]: parent }, col.name)
								])
							)
						)
				})
			}
		}
	}
	const strata = Arr.map(c.strata, (members) => {
		let value: ChangeSetValue = ChangeSet.empty(schema)
		for (const m of members) {
			const source = m.source
			value =
				source.kind === "equal"
					? value.deleteWhere({
							[m.relation]: Rec.fromEntries(
								Arr.map(source.fields, (f) => [
									f.column,
									f.equaled.kind === "param"
										? param(f.equaled.param, descriptorOf(m.relation, f.column))
										: f.equaled.value
								])
							)
						})
					: value[m.op](rel(m.relation), sourceValue(relationIn(group, m.relation), source))
		}
		return value
	})
	const [first, ...rest] = strata
	let value: ChangeSetValue = Arr.reduce(rest, first, (acc, stratum) =>
		ChangeSet.sequence(acc, stratum)
	)
	for (const read of c.reads) {
		const relation = relationIn(group, read.relation)
		const sourceOf = (d: DeltaValue) =>
			read.source === "state" ? rel(relation.name) : deltaSource(d, read.source, rel(relation.name))
		const parent = read.parent
		const filter = read.filter
		const readBack: (delta: DeltaValue) => unknown =
			parent.kind === "none"
				? (d) =>
						query(schema).rule((r) => {
							const vars = v(rel(relation.name), "relation")
							const all = bindAll(relation, vars)
							const matched = r.match(sourceOf(d), all)
							return (
								filter.kind === "whole"
									? matched
									: matched.where(
											Logic.eq(
												field(vars, filter.column),
												queryParam(filter.param, descriptorOf(relation.name, filter.column))
											)
										)
							).find(all)
						})
				: (d) =>
						attachedReadBack(
							schema,
							rel,
							group,
							relation,
							parent.containment,
							parentDelivery(read.source),
							(r, vars) => matchedIn(r, sourceOf(d), relation, vars, filter)
						)
		value = value.read(read.name, readBack)
	}
	switch (c.binding) {
		case "passed":
			return { changes: value, params: c.params }
		case "bound":
			return { changes: value.bind(c.params), params: {} }
	}
}

/**
 * A read-back of `relation`'s facts `matched` matches at the relation's variables attaching, delivered `delivery`, the
 * target facts of `containment` at each row's contained fields: its fields outside the referenced key. Built through the
 * untyped core (see the header), whose attachment child receives the parent row's variables by field name.
 */
const attachedReadBack = (
	schema: WSchemaValue,
	rel: (name: string) => WRelationValue,
	group: WGroup,
	relation: WRelation,
	containment: WContainment,
	delivery: "one" | "array",
	matched: (r: RuleValue, vars: Readonly<Record<string, unknown>>) => RuleValue
): QueryValue => {
	const target = relationIn(group, containment.to.relation)
	const termOf = (terms: Readonly<Record<string, unknown>>, name: string): unknown => {
		const term = terms[name]
		if (term === undefined) {
			throw new Error(`no term for ${name}`)
		}
		return term
	}
	return queryOver(schema)
		.rule((r: RuleValue): FinishedValue => {
			const vars = varsOver(rel(relation.name), "relation")
			const all = Rec.fromEntries(Arr.map(relation.columns, (c) => [c.name, termOf(vars, c.name)]))
			return matched(r, vars).find(all)
		})
		.attach(
			parentSlot,
			(row: Readonly<Record<string, unknown>>) =>
				queryOver(schema).rule((r: RuleValue): FinishedValue => {
					const vars = varsOver(rel(target.name), "target")
					const bindings: Record<string, unknown> = {}
					const head: Record<string, unknown> = {}
					for (const c of target.columns) {
						const i = containment.to.fields.indexOf(c.name)
						if (i >= 0) {
							bindings[c.name] = termOf(
								row,
								elementAt(containment.from.terms, i, "the contained terms").field
							)
						} else {
							bindings[c.name] = termOf(vars, c.name)
							head[c.name] = termOf(vars, c.name)
						}
					}
					return r.match(rel(target.name), bindings).find(head)
				}),
			delivery
		)
}

/**
 * Whether `a` and `b`, values of `relation`'s `column`, are equal under PostgreSQL's `=`, which a filter, a scope and a
 * field-equality deletion read (domain.ts valueEquality): a float's -0 equals 0, though the two are two facts.
 */
const equalOn = (relation: WRelation, column: string, a: unknown, b: unknown): boolean => {
	const kind = columnOf(relation, column).kind
	return valueEquality(kind, a) === valueEquality(kind, b)
}

/** Whether the read-back `read` of `c` reads `fact` of its source: any, or one at its filter's owner (WRead filter). */
export const readHolds = (group: WGroup, c: WChangeSet, read: WRead, fact: Fact): boolean =>
	read.filter.kind === "whole" ||
	equalOn(
		relationIn(group, read.relation),
		read.filter.column,
		fact[read.filter.column],
		c.params[read.filter.param]
	)

/** The parameters a member's source reads, by name. */
const sourceParams = (source: WSource): ReadonlyArray<string> => {
	switch (source.kind) {
		case "array":
			return []
		case "param":
			return [source.param]
		case "project":
			return [
				source.filter.param,
				...Arr.flatMap(Rec.values(source.head), (h) => (h.kind === "param" ? [h.param] : []))
			]
		case "scoped":
			return [source.scope.param, source.exclude]
		case "top":
			return [source.parents]
		case "equal":
			return Arr.flatMap(source.fields, (f) =>
				f.equaled.kind === "param" ? [f.equaled.param] : []
			)
	}
}

/**
 * `c` without its read-back `name`, and without the parameter its owner's filter binds where no member or other
 * read-back reads it: that parameter is the read's own (see the header), and ChangeSet.bind refuses a value for a
 * parameter nothing reads.
 */
export const withoutRead = (c: WChangeSet, name: string): WChangeSet => {
	const reads = Arr.filter(c.reads, (r) => r.name !== name)
	const read = Arr.findFirst(c.reads, (r) => r.name === name)
	const own = Option.flatMap(read, (r) => Arr.head(filterParams(r.filter)))
	const used = new Set([
		...Arr.flatMap(Arr.flatten(c.strata), (m) => sourceParams(m.source)),
		...Arr.flatMap(reads, (r) => filterParams(r.filter))
	])
	return {
		...c,
		reads,
		params: Option.match(own, {
			onNone: () => c.params,
			onSome: (param) =>
				used.has(param)
					? c.params
					: Rec.fromEntries(Arr.filter(Rec.toEntries(c.params), ([k]) => k !== param))
		})
	}
}

/** A relation parameter's value: the facts the case binds it to, each a record of field values. */
export const isFact = (value: unknown): value is Fact =>
	typeof value === "object" && value !== null && !Arr.isArray(value)

const factsParam = (params: ParamMap, name: string): ReadonlyArray<Fact> => {
	const value = params[name]
	if (!isList(value)) {
		throw new Error(`the relation parameter ${name} is no list of facts`)
	}
	return Arr.map(value, (fact: unknown) => {
		if (!isFact(fact)) {
			throw new Error(`the relation parameter ${name} holds a value that is no fact`)
		}
		return fact
	})
}

/** A described member's facts, by definition, against `state`, the state before its stratum. */
export const evaluateSource = (
	group: WGroup,
	target: WRelation,
	source: WSource,
	params: ParamMap,
	state: OracleState
): ReadonlyArray<Fact> => {
	switch (source.kind) {
		case "array":
			return source.facts
		case "project": {
			const from = relationIn(group, source.from)
			const filter = source.filter
			const kept = Arr.filter(factsOf(state, from.name), (fact) =>
				equalOn(from, filter.column, fact[filter.column], params[filter.param])
			)
			return Arr.map(kept, (fact): Fact =>
				Rec.fromEntries(
					Arr.flatMap(target.columns, (c) => {
						const t = source.head[c.name]
						return t === undefined ? [] : [[c.name, headValue(t, fact, params)] as const]
					})
				)
			)
		}
		case "param":
			return factsParam(params, source.param)
		case "scoped": {
			const excluded = new Set(
				Arr.map(factsParam(params, source.exclude), (f) => factKey(target, f))
			)
			return Arr.filter(
				factsOf(state, target.name),
				(f) =>
					equalOn(
						target,
						source.scope.column,
						f[source.scope.column],
						params[source.scope.param]
					) && !excluded.has(factKey(target, f))
			)
		}
		case "equal":
			return Arr.filter(factsOf(state, target.name), (f) =>
				Arr.every(source.fields, ({ column, equaled }) =>
					equalOn(
						target,
						column,
						f[column],
						equaled.kind === "param" ? params[equaled.param] : equaled.value
					)
				)
			)
		case "top": {
			/** The planted top members order an int4 key, each field of which compares as a number, in key order. */
			const from = relationIn(group, source.from)
			const byKey = Order.combineAll(
				Arr.map(from.primaryKey, (k) => Order.mapInput(Order.Number, (f: Fact) => Number(f[k])))
			)
			const parents = Arr.map(factsParam(params, source.parents), (p) => p[source.on])
			return Arr.reduce(
				Arr.filter(factsOf(state, from.name), (f) =>
					Arr.some(parents, (p) => equalOn(from, source.on, f[source.on], p))
				),
				new Map<unknown, Array<Fact>>(),
				(groups, f) => {
					const value = Option.getOrThrowWith(
						Arr.findFirst(parents, (p) => equalOn(from, source.on, f[source.on], p)),
						() => new Error("a kept fact matches no parent")
					)
					const byParent = groups.get(value) ?? []
					byParent.push(f)
					groups.set(value, byParent)
					return groups
				}
			)
				.values()
				.flatMap((byParent) => Arr.sort(byParent, byKey).slice(0, source.k))
				.toArray()
		}
	}
}

/** The add-wins calculator's ChangeSet: the same strata and members, described members as functions of the state. */
export const oracleChangeSet = (group: WGroup, c: WChangeSet): OracleChangeSet => {
	const strata = Arr.map(c.strata, (members) => {
		let value = OracleChangeSet.empty()
		for (const m of members) {
			const target = relationIn(group, m.relation)
			const facts =
				m.source.kind === "array"
					? m.source.facts
					: (state: OracleState) => evaluateSource(group, target, m.source, c.params, state)
			value = value[m.op](m.relation, facts)
		}
		return value
	})
	const [first, ...rest] = strata
	return rest.length === 0 ? first : OracleChangeSet.sequence(first, ...argumentsOf(rest))
}

/** A printable form of a ChangeSet, for failure reports. */
export const printFact = (fact: Fact): string =>
	`{ ${Arr.join(
		Arr.map(Rec.toEntries(fact), ([k, x]) => `${k}: ${printValue(x)}`),
		", "
	)} }`

const printSource = (s: WSource): string => {
	switch (s.kind) {
		case "array":
			return `[${Arr.join(Arr.map(s.facts, printFact), ", ")}]`
		case "project":
			return `project ${s.from} where ${s.filter.column} = $${s.filter.param} find { ${Arr.join(
				Arr.map(Rec.toEntries(s.head), ([k, t]) => `${k}: ${printHead(t)}`),
				", "
			)} }`
		case "param":
			return `param $${s.param}`
		case "scoped":
			return `scoped where ${s.scope.column} = $${s.scope.param} and key not in $${s.exclude}`
		case "top":
			return `first ${s.k} of ${s.from} by key per ${s.on} in $${s.parents}`
		case "equal":
			return `where { ${Arr.join(
				Arr.map(
					s.fields,
					(f) =>
						`${f.column}: ${f.equaled.kind === "param" ? `$${f.equaled.param}` : printValue(f.equaled.value)}`
				),
				", "
			)} }`
	}
}

export const printChangeSet = (c: WChangeSet): string =>
	Arr.join(
		[
			...Arr.map(c.strata, (members, i) =>
				Arr.join(
					[
						`stratum ${i}:`,
						...Arr.map(members, (m) => `  ${m.op} ${m.relation} ${printSource(m.source)}`)
					],
					"\n"
				)
			),
			...Arr.map(
				c.reads,
				(r) =>
					`read ${r.name}: ${r.source} ${r.relation}${r.filter.kind === "whole" ? "" : ` where ${r.filter.column} = $${r.filter.param}`}${r.parent.kind === "attached" ? ` attaching ${r.parent.containment.to.relation} by ${Arr.join(termFields(r.parent.containment), ", ")}` : ""}`
			),
			`params: { ${Arr.join(
				Arr.map(
					Rec.toEntries(c.params),
					([k, x]) =>
						`${k}: ${
							isList(x)
								? `[${Arr.join(
										Arr.map(x, (f) => (isFact(f) ? printFact(f) : printValue(f))),
										", "
									)}]`
								: printValue(x)
						}`
				),
				", "
			)} }`,
			`parameters ${c.binding}`
		],
		"\n"
	)

export const printFacts = (facts: WFacts): string =>
	Arr.join(
		Arr.map(
			Rec.toEntries(facts),
			([r, list]) => `${r}: [${Arr.join(Arr.map(list, printFact), ", ")}]`
		),
		"\n"
	)
