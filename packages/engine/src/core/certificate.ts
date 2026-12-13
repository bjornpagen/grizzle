/**
 * The borrow rules' vocabulary (docs/schema.md "Units"), which analysis/isolation/borrows.ts proves every change member
 * by, the lock plan places (write/borrow/plan.ts) and generate refuses a member by where a site is not proven: every
 * write runs READ COMMITTED, each lock it needs taken in one order (LockOrder) before any statement that reads or writes
 * the rows it holds, and no transaction runs SERIALIZABLE. Every term below not defined here is borrows.ts's or
 * analysis/isolation/facts.ts's.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import type { LiteralValue, TypeRef } from "#compiler/core/literal.ts"
import type { CodeSlot } from "#compiler/core/slots.ts"

/** How a read reaches its statement (analysis/isolation/facts.ts ReadFact `mode`). */
export type ReadMode = "positive" | "negated" | "counted" | "probe" | "arbiter"

/**
 * Whether a read of `mode` is one PostgreSQL's unique check decides where its group binds a whole declared key: a probe,
 * a scan at its statement's snapshot of a relation the statement inserts, at the rows its INSERTs propose, or an
 * arbitration itself (facts.ts ReadFact `mode`).
 */
export const arbitrating = (mode: ReadMode): boolean => mode === "probe" || mode === "arbiter"

/**
 * What a borrow locks: a declared unit (`unit`), by its name, at the keys its sites name, an advisory lock a key; the
 * declared series lock (`series`) of a relation, one lock for the whole relation, which takes no key; or the derived
 * unit of a relation no declared unit holds (`rows`), keyed by its primary key of scalars, at the keys its sites name,
 * an advisory lock a key as a declared unit's. Such a relation is closed, so its derived unit is borrowed only as the
 * place of a referenced row whose group of referencing rows a served member reads (WrittenBy `grouped`).
 */
export type BorrowLock =
	| { readonly kind: "unit"; readonly unit: string }
	| { readonly kind: "series"; readonly relation: string }
	| { readonly kind: "rows"; readonly relation: string }

/** Whether two locks are one: one kind, of one unit or one relation. */
export const sameLock = (a: BorrowLock, b: BorrowLock): boolean => {
	switch (a.kind) {
		case "unit":
			return b.kind === "unit" && a.unit === b.unit
		case "series":
		case "rows":
			return b.kind === a.kind && a.relation === b.relation
	}
}

/**
 * How a call borrows a lock: `shared` (&), reading the unit's rows while no other call writes them; or `exclusive`
 * (&mut), writing them while no other call reads or writes them. A call borrows each lock once, at the strongest mode
 * any of its sites needs: no borrow is ever upgraded.
 */
export type BorrowMode = "shared" | "exclusive"

/**
 * Where a call takes a borrow: `flight`, in one statement of its last flight before any statement that reads or writes
 * the unit's rows takes its snapshot; or `judge`, at COMMIT, before the deferred judge reads the rows the borrow holds.
 * A lock a call borrows in flight is never borrowed again at the judge.
 */
export type BorrowAt = "flight" | "judge"

/**
 * An input of the call whose rows a key reads (KeySource `input`), as itself: a declared relation parameter, by its
 * declared id (`parameter`); a member slot, by its reserved slot id (ir/slots.ts reservedSlot), the rows the call
 * states of the stored relation `relation` (`member`); or a stratum's host-filled rows of the stored relation
 * `relation` (ir/products.ts FilledRows), the walk's nested rows or a fresh fill's members (`filled`), its stratum by its
 * position and a family by its key, the IR's own values (ir/stratum.ts StratumAt, ir/law.ts FamilyKey) read here as
 * the number and the text they are, core reading no type of the IR. A member's and a filled input's rows are rows of
 * `relation` itself, their fields that relation's; a parameter's are no stored relation's. Its identity is
 * ir/products.ts inputId, read one way, never decoded.
 */
export type InputKey =
	| { readonly kind: "parameter"; readonly param: ParamId }
	| { readonly kind: "member"; readonly slot: ParamId; readonly relation: string }
	| {
			readonly kind: "filled"
			readonly stratum: number
			readonly relation: StoredRelationName
			readonly rows:
				| { readonly kind: "walked" }
				| { readonly kind: "fresh"; readonly family: string }
	  }

/**
 * One field of a unit key as a call holds it before its first snapshot, by a binding alone: a declared scalar
 * parameter, by its name; a field of a context the session's claims hold, by the context's name and the field's; a
 * field of the call's own rows (`input`), a relation parameter's, a member slot's or a stratum's filled rows, by the
 * input itself (InputKey), and a field of its heading by name, one key per distinct value among its rows; or a constant
 * the
 * statement spells, by its typed value and its type as core holds them (core/literal.ts), one value, `spelled` its text
 * as the statement prints it, which the borrow statement prints again (write/borrow/plan.ts).
 */
export type KeySource =
	| { readonly kind: "param"; readonly name: string }
	| { readonly kind: "context"; readonly context: string; readonly field: string }
	| {
			readonly kind: "input"
			readonly input: InputKey
			readonly field: string
	  }
	| {
			readonly kind: "constant"
			readonly spelled: string
			readonly value: LiteralValue
			readonly type: TypeRef
	  }

/** A field of the call's own rows (KeySource `input`). */
export type InputField = Extract<KeySource, { readonly kind: "input" }>

/** The field `field` of the call's input `input` (InputField): the one spelling of the variant. */
export const inputField = (input: InputKey, field: string): InputField => ({
	kind: "input",
	input,
	field
})

/**
 * One field of a key with what the call holds it by: the field by its name, and its source (KeyValue): a binding
 * (KeySource), a column of the row a lookup finds (FoundKey), or a generated field's value over such bindings
 * (GeneratedKey).
 */
export interface KeyField {
	readonly field: string
	readonly source: KeyValue
}

/** What a call holds a key field at (KeyField `source`). */
export type KeyValue = KeySource | FoundKey | GeneratedKey

/**
 * A key field's value as the stored generated field `field` of `relation` computes it over `inputs`, each a field its
 * generation reads, in field order, with the value the call holds it at, a binding or such a value in turn: PostgreSQL
 * computes a stored generated column from the row it writes by its generation expression, immutable, so the call holds
 * the field at that function's value of its inputs', which its borrow statement computes as the write's own row does
 * (write/borrow/plan.ts, write/insert/statement.ts requestedValue): a key of a digest field, `Crypto.sha256(row.text)`,
 * is borrowed at the digest of the text the call writes.
 */
export interface GeneratedKey {
	readonly kind: "generated"
	readonly relation: string
	readonly field: string
	readonly inputs: NonEmptyReadonlyArray<GeneratedInput>
}

/** One input of a generated key field's value (GeneratedKey `inputs`): a field its generation reads, and its value. */
export interface GeneratedInput {
	readonly field: string
	readonly value: KeySource | GeneratedKey
}

/**
 * A key field's value as the column `column` of the row a point lookup finds at a key site of its own (`site`, KeySite
 * `learned` or `held`), whose key the call holds by bindings or by such columns in turn: the call holds the field at
 * its column's value in the row the lookup finds, read where the call's borrow statement reads it and again once every
 * lock is taken (KeySite `held`).
 */
export interface FoundKey {
	readonly kind: "found"
	readonly site: LookupSite
	readonly column: string
}

/** A key site that is a point lookup (KeySite `learned` or `held`). */
export type LookupSite = Extract<KeySite, { readonly kind: "learned" | "held" }>

/**
 * A place a call holds whole keys of a borrowed unit, each lowered from bindings and point lookups alone, never from a
 * statement of the member's. Its `keys` are one key's fields (KeyField, a tuple) or several tuples of the same fields,
 * one for each arm of a UNION its fields are bound at (analysis/isolation/facts.ts ReadBinding `union`), each row of
 * which holds one arm's bindings in every field it binds, so the keys are each arm's tuple, never one arm's field beside
 * another's; the site keys the rows at every one of them:
 *
 * - `bound`: each of the unit's key fields, in key order, with its binding (KeyField), the keys of the rows the call
 *   writes or reads at bound values, a borrow's each at one key (analysis/isolation/borrows.ts take);
 * - `learned`: a point lookup of `relation` at a whole declared key of it, each of that key's fields in its order with
 *   the binding or the found column it is looked up at (`keys`, FoundKey), each unit key field the lookup's column at
 *   its place in `columns`: the borrow rules admit one only over an immutable fact (an insert-only relation, in a unit
 *   or outside every one) or a relation no role writes, so the lookup and the member's own read of it see one row;
 * - `held`: a lookup of `relation` over a relation every writer of which borrows `under` exclusively, at a key (`keys`)
 *   that covers `under`'s whole key, the call holding `under` there, the one row at a whole declared key or the set of
 *   rows at a key that is none, each row's columns one key of the lock this site keys. The call's borrow statement reads
 *   it at its snapshot, before it holds `under`, and takes `under` with the locks the rows it found key; its guard reads
 *   it again once every lock is taken, rows no other call inserts, changes or deletes while the call holds `under`, and
 *   refuses the call as transient where a row it then finds keys a lock the call does not hold at its mode
 *   (write/borrow/plan.ts, core/errors.ts TransientReason `LookupMoved`), so the call runs again;
 * - `unfounded`: a sealed unit's keys the call holds by bindings, as `bound`'s, each where the unit `unit` is not
 *   founded, no row of its founding table standing at it at the borrow statement's snapshot
 *   (analysis/isolation/borrows.ts unfounded): a founding row that stands there is another call's, committed before the
 *   statement began, or one the call's transaction wrote under this very lock, and so is every row of the unit there,
 *   none of which changes after, so a lock there would hold nothing; each key where none stands is borrowed as
 *   `bound`'s are. The probe reads the founding table alone, never a relation of the unit, so a call names no relation
 *   of the unit it states no row of;
 * - `delta`: at the judge alone, the unit key fields of the rows the call wrote to `relation`.
 */
export type KeySite =
	| { readonly kind: "bound"; readonly keys: KeyTuples }
	| {
			readonly kind: "unfounded"
			readonly keys: KeyTuples
			readonly unit: string
	  }
	| {
			readonly kind: "learned"
			readonly relation: string
			readonly keys: KeyTuples
			readonly columns: NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "held"
			readonly relation: string
			readonly keys: KeyTuples
			readonly columns: NonEmptyReadonlyArray<string>
			readonly under: BorrowLock
	  }
	| { readonly kind: "delta"; readonly relation: string }

/** A key site's keys (KeySite `keys`): one tuple of its key fields, or several, each of the same fields in one order. */
export type KeyTuples = NonEmptyReadonlyArray<NonEmptyReadonlyArray<KeyField>>

/** A key site's keys (KeySite `keys`), none for a `delta` site's, which names no field. */
export const siteTuples = (site: KeySite): ReadonlyArray<NonEmptyReadonlyArray<KeyField>> =>
	site.kind === "delta" ? [] : site.keys

/**
 * One borrow of one compiled write of a change member (its variant), as the borrow rules prove the write needs it and the
 * lock plan places it, or of the judge, which borrows at COMMIT each unit a stored relation is kept under at the keys
 * its transaction wrote (physical/ddl/rules.ts judgeBorrows): what it locks, how, where, and every site whose keys it
 * locks (none for the series lock). The borrows of a compiled write are complete: its lowering takes no lock of its
 * own.
 */
export interface Borrow {
	readonly lock: BorrowLock
	readonly mode: BorrowMode
	readonly at: BorrowAt
	readonly keys: ReadonlyArray<KeySite>
}

/**
 * Each lock kind's class, the number its ids are named under (`classPrefix`): class c at position c,
 * each the live kind it names by its name (analysis/isolation/borrows.ts lockName) or the hole a kind the installation
 * no longer holds left, as a roster's codes are (ir/cells.ts RosterCodes). Classes are append-only, like a table's
 * attribute numbers: a kind keeps its class across every migration, a new kind takes the next, `length`, and a hole
 * stays one, so no change of what the installation borrows or orders moves the id of a lock it already takes. They are
 * installation history, drafted from the previous installation's (lockClasses), recorded in its snapshot's theory and
 * read back into the codebook the next draft compiles under (ir/codes.ts Codebook `locks`).
 */
export type LockClasses = ReadonlyArray<CodeSlot>

/**
 * The bits of a lock id's class field (`classPrefix`), above its digest field of the `lockDigestBits` below them: 2^16
 * classes, which an installation's history mints at most (analysis/isolation/borrows.ts lockClasses), and within a
 * class its kind's own lock, the class field alone, every bit below it 0, then a key's, its key bit (`keyDigestBits`)
 * set above a digest of 47 bits (write/borrow/lock.ts lockId), where two keys whose digests meet share one lock. So a
 * kind's lock is the least id of its class and no key's id is ever it.
 *
 * @formatConstant the lock id's layout, PostgreSQL's int8 split into a class field and a digest field
 */
export const classBits = 16

/** The bits of a lock id's field below its class field (`classBits`): its kind's lock's 0, a key's its key bit and digest. */
export const lockDigestBits = 64 - classBits

/**
 * The bits of a key's digest within its lock id (write/borrow/lock.ts lockId), every bit below its key bit, bit 47,
 * which every key's and series' id sets and its kind's lock's (`classPrefix` alone) does not.
 */
export const keyDigestBits = lockDigestBits - 1

/**
 * The class field of the lock ids of the kind of class `lockClass` (LockClasses), as the int8 every id of the kind has
 * in its top `classBits` bits, `lockClass << 48`: the kind's identity, which no order of the kinds reads, so a lock's id
 * is the same in every installation that numbers its kind alike, whatever else it borrows. The class field of a class
 * past 2^15 sets the sign bit, which nothing reads: a call orders its locks by rank, then id.
 */
export const classPrefix = (lockClass: number): bigint => {
	if (!Number.isInteger(lockClass) || lockClass < 0 || lockClass >= 2 ** classBits) {
		return defect(`a lock class ${lockClass} is one of the 2^${classBits} the class field holds`)
	}
	return BigInt.asIntN(64, BigInt(lockClass) << BigInt(lockDigestBits))
}

/**
 * The prefix every key's lock id of the kind of class `lockClass` is named under (write/borrow/lock.ts lockId): its class
 * field (`classPrefix`) with the key bit, bit 47, set, so no key's id is its kind's own lock, the class field alone.
 */
export const keyPrefix = (lockClass: number): bigint =>
	classPrefix(lockClass) | (1n << BigInt(keyDigestBits))

/**
 * The facts of a lock kind a statement reads of it, each its own placeholder of a write that borrows the kind
 * (lower/conservative/types.ts LockParamSlot): its key prefix, `prefix`, which its ids are named under
 * (`keyPrefix`), and its rank, `rank`, its place in the installation's lock order (LockOrder `ranked`), which its
 * locks are taken in. Each is a placeholder, never a literal, since a write's statement is compiled before
 * certification numbers and orders the installation's kinds, so its text names neither and plans once whatever they
 * are.
 */
export const lockFactRoster = ["prefix", "rank"] as const

/** A fact of a lock kind a statement reads of it (lockFactRoster). */
export type LockFact = (typeof lockFactRoster)[number]

/**
 * Every lock kind of an installation in the one order every call takes them in (`ranked`), each kind's rank its place
 * there: a topological order of the edges from each lock a call borrows in flight to each it borrows at the judge, over
 * every change member of every login, ties broken by name; and every kind's class (`classes`, LockClasses), the
 * kind's identity, which its ids are named under and which no order reads. A call takes every lock it borrows in one
 * statement, ordered by its kind's rank, then its id, so its locks come in rank order and no edge orders two of one
 * statement. Certification refuses an installation whose edges cycle (LockOrderCycle), so the order exists; the lock
 * plan reads a kind's rank and class and orders by nothing else. And the kinds a call may escalate (`escalable`,
 * analysis/isolation/borrows.ts escalableKinds), in name order, every served write's own, which the installation's
 * escalating borrow function takes a kind's own lock of in place of keys past a call's budget.
 */
export interface LockOrder {
	readonly ranked: ReadonlyArray<BorrowLock>
	readonly classes: LockClasses
	readonly escalable: ReadonlyArray<BorrowLock>
}

/** The site of a fault in a member's flight: a statement by its place, and the relation it reads, writes or checks. */
export interface FaultSite {
	readonly statement: number
	readonly relation: string
}

/**
 * Why a site of a member is not proven (analysis/isolation/borrows.ts memberBorrows), which generate refuses the member
 * by (core/errors.ts BorrowRefused):
 *
 * - `update`, `delete`: it changes rows of a relation outside every declared unit, which no unit holds;
 * - `key`: it reads or writes a unit's rows at no key it can borrow: the unit's key fields are not all bound to the
 *   call's bindings (`missing`, the unit's fields it does not bind), nor determined by a declared key from the fields it
 *   binds to them (`binds`, analysis/isolation/borrows.ts determinedSite);
 * - `borrow`: it reads rows another call can write, outside every unit, by no whole key of an immutable fact;
 * - `direct`: it reads rows outside every unit at a group whose lock every served write of them would borrow (WrittenBy
 *   `grouped`), but roles write them by direct SQL (`roles`, WrittenBy `direct`), whose writes borrow nothing (`mode`,
 *   the read's);
 * - `absence`: it reads the absence or a count of a relation a role inserts, outside every unit, or arbitrates no
 *   whole declared key of it (`mode`);
 * - `gate`: a write of it is not joined with an immutable fact its statement reads, or follows a statement that read
 *   one without a row its call wrote, or comes before a fact the member reads only later (`why`);
 * - `law`: a law a trigger holds over a relation it writes reads another occurrence some role can make true, joined to
 *   the written row at `joined` (JoinedField), none where no field of the two is of one class;
 * - `check`: its foreign key check reads a unit's row some role changes at no key it borrows;
 * - `sweep`: it reads a sealed unit's rows at no key of it (SealedSweep), and a member that founds the unit, `founder`,
 *   reads a relation it writes, `edge`: the founding it misses then can follow it in no serial order;
 * - `facts`: it reads or writes a relation the installation states no fact of, which no rule can judge.
 */
export type BorrowFault = FaultSite &
	(
		| { readonly kind: "update" | "delete" }
		| {
				readonly kind: "key"
				readonly unit: string
				readonly missing: NonEmptyReadonlyArray<string>
				readonly binds: ReadonlyArray<string>
		  }
		| { readonly kind: "facts" }
		| { readonly kind: "borrow"; readonly detail: string }
		| {
				readonly kind: "direct"
				readonly mode: ReadMode
				readonly roles: NonEmptyReadonlyArray<string>
		  }
		| { readonly kind: "absence"; readonly mode: ReadMode }
		| { readonly kind: "gate"; readonly why: "unjoined" | "unowned" | "early" }
		| {
				readonly kind: "law"
				readonly law: string
				readonly occurrence: string
				readonly joined: ReadonlyArray<JoinedField>
		  }
		| { readonly kind: "check"; readonly unit: string }
		| {
				readonly kind: "sweep"
				readonly unit: string
				readonly founder: MemberAt
				readonly edge: string
		  }
	)

/**
 * A read of a sealed unit's rows at no key of it, which no borrow holds (BorrowFault `sweep`): every package of a
 * lesson, say. Each unit at a key is founded whole by one transaction and never changes after (schema/api.ts sealed),
 * so one statement sees each founding whole or not at all, and a founding it misses follows its call in a serial order
 * unless the founder reads a relation the call writes. Certification admits it where no member that founds the unit
 * reads one (analysis/isolation/borrows.ts sweepFaults), else refuses it naming the edge; `missing` and `binds` are its
 * `key` fault's (BorrowFault `key`), the fault it is where no certification sees the unit's founders.
 */
export interface SealedSweep extends FaultSite {
	readonly unit: string
	readonly missing: NonEmptyReadonlyArray<string>
	readonly binds: ReadonlyArray<string>
}

/**
 * What certification judges a member's sealed sweeps by (SealedSweep), as its proof records it: its sweeps; the sealed
 * units it founds, writing their rows; and the relations its flight reads and those it writes (`written`), each once,
 * in code point order.
 */
export interface SweepFacts {
	readonly sweeps: ReadonlyArray<SealedSweep>
	readonly founds: ReadonlyArray<string>
	readonly reads: ReadonlyArray<string>
	readonly written: ReadonlyArray<string>
}

/**
 * A field of a law fault's written row (BorrowFault `law`) of one class with a field of the occurrence another call can
 * make true unseen, in the witness the fault is of: the written relation's field (`field`) and the occurrence's
 * (`occurrence`). Where the fault names some, the witness joins the two rows at these fields and no single row both
 * reference holds that group, so only a unit declared over them, holding both relations there, orders their writes.
 */
export interface JoinedField {
	readonly field: string
	readonly occurrence: string
}

/**
 * A change by what it is of its role: a member of the login's workloads, by its name, or a ChangeSet compiled now
 * through the role (a Db's apply of a value no workload holds), which is no workload's and has no name.
 */
export type MemberName =
	| { readonly kind: "workload"; readonly name: string }
	| { readonly kind: "compiledNow" }

/** A change by its place in the installation: its login's name, its role's, and what it is of the role (MemberName). */
export interface MemberAt {
	readonly login: string
	readonly role: string
	readonly member: MemberName
}

/** A change member generate refuses (core/errors.ts BorrowRefused): where it is, and every site of it no borrow proves. */
export interface RefusedMember {
	readonly member: MemberAt
	readonly faults: NonEmptyReadonlyArray<BorrowFault>
}

/**
 * One edge of the lock order (LockOrder), as a member's borrows need it: `from` ranks before `to`, a lock `by` borrows in
 * flight before one it borrows at the judge.
 */
export interface OrderEdge {
	readonly from: BorrowLock
	readonly to: BorrowLock
	readonly by: MemberAt
}

/** A served write's borrows, by the member it is a variant of (MemberAt), which the installation's lock order is over. */
export interface BorrowsAt {
	readonly at: MemberAt
	readonly borrows: ReadonlyArray<Borrow>
}

/** The privileges that write a relation's rows, in the one order an installation's writes list them. */
export const writePrivileges = ["INSERT", "UPDATE", "DELETE"] as const

/**
 * What some role of the installation may write of one relation (program/isolation/borrows.ts installationWrites): the
 * privileges that write it any role holds, in writePrivileges' order, and how its calls write it (WrittenBy).
 */
export interface InstalledWrite {
	readonly relation: string
	readonly privileges: ReadonlyArray<(typeof writePrivileges)[number]>
	readonly by: WrittenBy
}

/**
 * How an installation's calls write one relation: `direct`, where a role with no change member holds a privilege that
 * writes it, so any write that privilege permits, by SQL grizzle never sees, each such role by name (`roles`, in code
 * point order); or `served`, every write of it a served change member's ChangeSet states, each family write it implies
 * among them: whether one inserts a row of it (`inserts`, an insert of it or of an owner of a sequence it is the member
 * of, whose rows travel nested with the owner's, or a put of an owner of a family it is the member of), whether one updates one (`updates`, a put of it or of such an owner, or any
 * write of a member of a family it owns, which writes its row at the member's group), each deletion of it
 * (ServedDeletion), and each foreign key of it at whose groups some served member reads its rows (`grouped`,
 * GroupedReference), which every served write of it borrows the referenced row's unit at.
 */
export type WrittenBy =
	| { readonly kind: "direct"; readonly roles: NonEmptyReadonlyArray<string> }
	| {
			readonly kind: "served"
			readonly inserts: boolean
			readonly updates: boolean
			readonly deletes: ReadonlyArray<ServedDeletion>
			readonly grouped: ReadonlyArray<GroupedReference>
	  }

/**
 * A foreign key of a relation at whose groups some served member reads its rows (analysis/isolation/borrows.ts
 * MemberBorrows `groups`): the relation it references, at a whole declared key of it, its referencing fields and the
 * columns they reference, by their texts (analysis/isolation/facts.ts Reference); or the relation itself at its own
 * derived unit's key, its primary key's fields referencing themselves, where a member reads its row there. Every served write of the
 * relation's rows borrows the referenced row's unit exclusively at the group its rows hold, so a read of the group
 * borrowing it shared sees every write there that committed before and none commits until it ends.
 */
export interface GroupedReference {
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<string>
	readonly columns: NonEmptyReadonlyArray<string>
}

/** A group a member reads (GroupedReference), with the relation whose rows it reads there (`child`). */
export interface GroupRead extends GroupedReference {
	readonly child: string
}

/**
 * One served change member's deletion of a relation: `whole`, every row of it whose fields `fields` equal values its
 * call holds once (a delete by a selection, ir/desc.ts deleteSelectionOf: ChangeSet.deleteWhere's, or a delete of a query of
 * that shape), each by its text (EqualedField), with every other relation its ChangeSet
 * deletes so and writes no row of (`with`), each at its own such fields, so that once its call commits no row of those
 * is left at those values; or `rows`, any other, some rows of it.
 */
export type ServedDeletion =
	| { readonly kind: "rows" }
	| {
			readonly kind: "whole"
			readonly fields: NonEmptyReadonlyArray<EqualedField>
			readonly with: ReadonlyArray<{
				readonly relation: string
				readonly fields: NonEmptyReadonlyArray<EqualedField>
			}>
	  }

/**
 * One write a served ChangeSet makes of a relation, as WrittenBy `served` holds it: an insert of a row, an update of
 * one, or one of its deletions (ServedDeletion).
 */
export type RelationWrite =
	| { readonly kind: "insert" | "update" }
	| { readonly kind: "delete"; readonly deletion: ServedDeletion }

/**
 * A field a whole deletion equates to a value its call holds once, by the value's text: `:name` for a parameter, as a
 * statement spells it, and `literal <text>` for a literal, `<text>` its canonical text (core/canonical.ts
 * canonicalTextOf), so two fields of one call equated to one value carry one text.
 */
export interface EqualedField {
	readonly field: string
	readonly value: string
}
