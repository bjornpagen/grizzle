/**
 * What each statement of a write's flight is, as an application reads its rows: the step a statement realizes (a write
 * action's, a carrier's, a family statement's, a read-back's), the result its rows are read by, and the order of the
 * strata its statements belong to. The compiled artifact (write/program/artifact.ts) places the steps; an application
 * reads them from its loaded write (flight.ts), so nothing here reaches the compiler.
 */
import { indices, maxOf } from "@bjornpagen/grizzle-text/base/array"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { EntryName, StoredRelationName } from "#compiler/core/ids.ts"
import type { OutputText } from "#compiler/core/wire.ts"
import { always, type Needs } from "#compiler/ir/needs.ts"
import type { ActionAt, StratumAt } from "#compiler/ir/stratum.ts"
import type { RemovedTag } from "#compiler/runtime/write/net.ts"
import type { CarrierName } from "#compiler/sql/naming.ts"
import type { FamilyPart } from "#compiler/write/family/written.ts"
import type { DeleteResult, InsertResult } from "#compiler/write/insert/statement.ts"
import type { PutResult } from "#compiler/write/put/statement.ts"

/** The result of a write statement: rows of facts it made present or absent. */
export type WriteStepResult = InsertResult | DeleteResult | PutResult

/** The tag of each fact a deletion's rows make absent: a delete member's, or the occupants a put displaced. */
export const removedTag = (result: DeleteResult): RemovedTag => {
	switch (result.mode) {
		case "exact":
			return "delete"
		case "displacing":
			return "displaced"
	}
}

/**
 * Where a carrier's statement runs among the strata, and what it casts into stored relations' types: `around`, around
 * the strata, a staged member slot's fill (write/program/slot-carriers.ts), a snapshot's or a delta's, or a bound
 * input's evaluated after the last stratum (ir/write.ts BoundInput `stratum`), casting nothing a ChangeSet states;
 * `stratum`, in its stratum, casting nothing a ChangeSet states: a bound input's fill, an admission's, a shared
 * sub-query's alone; `member`, in its stratum, a fill of its actions' members, each of which it
 * writes into a carrier typed by its action's relation's columns, so it casts the facts the actions write, a domain's
 * CHECK among the casts, into `relations`, each once.
 */
export type CarrierScope =
	| { readonly kind: "around" }
	| { readonly kind: "stratum"; readonly stratum: StratumAt }
	| {
			readonly kind: "member"
			readonly stratum: StratumAt
			readonly relations: NonEmptyReadonlyArray<StoredRelationName>
	  }

/** A write action as a statement writes it: its place among its stratum's actions, the relation it writes, the result
 * its rows are read by, and what they need of the call's inputs. */
interface WriteAction {
	/** The action's index in its stratum (ir.strata[stratum].actions). */
	readonly action: ActionAt
	readonly relation: StoredRelationName
	readonly result: WriteStepResult
	/** What its rows need of the call's inputs (ir/needs.ts): where they hold no such fact, the runtime sends neither
	 * the statement nor, in a single statement, its part. The flight's first statement also needs where a parameter it
	 * admits may hold a refused value, where no statement is sent there else (write/program/admission.ts): its rows are
	 * none there. */
	readonly needs: Needs
}

/** A write action's own statement, at its stratum. */
interface ActionStep extends WriteAction {
	readonly kind: "write"
	readonly stratum: StratumAt
}

/** One write action of a single statement, at the statement's stratum: its rows are the statement's rows tagged with
 * the part's index, each the tag and then the action's `width` columns, the rest of the row padding. */
interface SinglePart extends WriteAction {
	readonly width: number
}

export type WriteStep =
	| ActionStep
	| {
			/**
			 * A fill of carriers (write/carriers/carriers.ts buildFillCarriers), by their names: the transaction-local
			 * settings their columns travel in, written to their rows. No step makes or empties a carrier: a setting is
			 * the transaction's own.
			 */
			readonly kind: "carrier"
			readonly carriers: NonEmptyReadonlyArray<CarrierName>
			/** Where it runs among the strata, and what it casts into stored relations' types (CarrierScope). */
			readonly scope: CarrierScope
	  }
	| { readonly kind: "readBack"; readonly name: string }
	| {
			/** An update's held check (write/put/statement.ts buildHeldCheck): where its needs hold over the call's inputs,
			 * at the start of its stratum. */
			readonly kind: "held"
			readonly stratum: StratumAt
			readonly relation: StoredRelationName
			readonly needs: Needs
	  }
	| {
			readonly kind: "check"
			readonly stratum: StratumAt
			readonly entry: EntryName
			/** What the facts it checks need of the call's inputs: where they hold none, it is not sent. The flight's
			 * first statement's also needs its admission's, as a write's does. */
			readonly needs: Needs
	  }
	| {
			readonly kind: "single"
			readonly stratum: StratumAt
			readonly parts: NonEmptyReadonlyArray<SinglePart>
	  }
	| FamilyWriteStep
	| BorrowStep

/**
 * A call's borrow statement or its guard (write/borrow/statement.ts), before every statement that reads or writes a unit
 * the call borrows (write/borrow/plan.ts): the borrow statement takes every lock the call borrows in flight, in the
 * order of their ids; its guard, right after it where a site reads a row held under a lock, reads each such site's keys
 * again and refuses the call as a concurrent change (core/errors.ts TransientReason `LookupMoved`) where one names a
 * lock the borrow statement did not take at its borrow's mode. It belongs to no stratum, it is sent in every call, and
 * its one row carries nothing to decode.
 */
export interface BorrowStep {
	readonly kind: "borrow"
	readonly statement: "borrow" | "guard"
}

/**
 * The settings a borrow statement records the locks it took in (write/borrow/statement.ts borrowQuery): `ids`, the ids
 * in the order it took them, and `exclusive`, whether it took the id at each subscript exclusive, the arrays it hands
 * the borrow function, each as its text, which a guarded flight's guard reads back right after it, `{}` where a guarded
 * flight's borrow takes no lock (write/program/served.ts); `held`, the count of locks every borrow of the
 * transaction took so far, which sizes the next one's budget; `sharedKinds`, the kinds' own locks every borrow of the
 * transaction took shared, which a later borrow of the transaction, its judge's, never escalates, taking their keys in
 * place of an exclusive lock over a shared one it holds, so no lock is ever taken shared and then exclusive; and
 * `exclusiveKinds`, the kinds' own locks every borrow of the transaction took exclusive, whose keys a later borrow takes
 * none of, its kind's lock covering them. Each is local to the call's transaction, and no statement reads one to skip a
 * lock: the borrow function takes a kind they name again in its mode (write/borrow/function.ts), so a value a caller
 * sets before a borrow only moves that transaction's own budget. grizzle's own custom settings, beside grizzle.claims (sql/print.ts) and the carriers'
 * (sql/carriers.ts carrierSetting), none of whose names they are.
 */
export const borrowedSettings = {
	ids: "grizzle.__borrowed",
	exclusive: "grizzle.__borrowed_exclusive",
	held: "grizzle.__borrow_held",
	sharedKinds: "grizzle.__borrow_shared_kinds",
	exclusiveKinds: "grizzle.__borrow_exclusive_kinds"
} as const

/**
 * A stratum's family additions or removals as one statement (write/family/additions.ts, removals.ts), or its deletes of
 * whole units (write/delete/unit.ts): its rows are each part's
 * behind the part's tag, as a single statement's are, each part's facts of its relation as its result says, a recount's
 * an owner's key, counts and ends after and before. It is sent once, and its violations are the family laws' natives,
 * which the installation's classifier names; it aborts nothing.
 */
export interface FamilyWriteStep {
	readonly kind: "familyWrite"
	readonly stratum: StratumAt
	readonly statement: "additions" | "removals" | "unit"
	readonly parts: NonEmptyReadonlyArray<FamilyPart>
}

/** What a statement's rows are read as: the relation they are facts of, and their result. */
export type RowsStep = Pick<WriteAction, "relation" | "result">

/** A part of a statement with its rows of the statement's tagged rows (`partRows`). */
interface PartRows<P> {
	readonly part: P
	readonly rows: ReadonlyArray<ReadonlyArray<OutputText>>
}

/** Each of `parts` with its rows of `rows`, a statement's tagged rows, read in one pass: those behind the tag of its
 * index, each cut to its `width` columns after the tag. A row behind a tag past the parts, a riding read-back's
 * (write/program/artifact.ts RidingPart), is no part's. */
const partRows = <P extends { readonly width: number }>(
	parts: ReadonlyArray<P>,
	rows: ReadonlyArray<ReadonlyArray<OutputText>>
): ReadonlyArray<PartRows<P>> => {
	const read = parts.map((part) => ({ part, rows: new Array<ReadonlyArray<OutputText>>() }))
	const byTag = new Map<string | undefined, (typeof read)[number]>(
		read.map((r, tag) => [String(tag), r])
	)
	for (const row of rows) {
		const at = byTag.get(row[0])
		if (at === undefined) {
			continue
		}
		at.rows.push(row.slice(1, 1 + at.part.width))
	}
	return read
}

/** The write steps a statement's rows are read as, each with its own rows: a write step's are the statement's, a single
 * statement's and a family write's parts' are its rows of their tag, cut to their width (`partRows`); no other step has
 * rows the outcome reads. */
export const writeRows = (
	step: WriteStep,
	rows: ReadonlyArray<ReadonlyArray<OutputText>>
): ReadonlyArray<{
	readonly step: RowsStep
	readonly rows: ReadonlyArray<ReadonlyArray<OutputText>>
}> => {
	switch (step.kind) {
		case "write":
			return [{ step, rows }]
		case "single":
			return partRows(step.parts, rows).map(({ part, rows: own }) => ({ step: part, rows: own }))
		case "familyWrite":
			return partRows(step.parts, rows).map(({ part, rows: own }) => ({ step: part, rows: own }))
		case "carrier":
		case "readBack":
		case "check":
		case "held":
		case "borrow":
			return []
	}
}

/** The step of a statement of the write program's own: every step but a read-back's. */
export type OwnStep = Exclude<WriteStep, { readonly kind: "readBack" }>

/** A stratum's single statement's step, its write actions as the parts of one statement, sent by its units
 * (parted.ts). */
export type SingleStep = Extract<WriteStep, { readonly kind: "single" }>

/** The step of a statement of the program's own sent whole: every own step but a single statement's. */
export type WholeStep = Exclude<OwnStep, SingleStep>

/** The stratum a carrier's statement runs in, none for one around the strata. */
const scopeStratum = (scope: CarrierScope): StratumAt | undefined => {
	switch (scope.kind) {
		case "around":
			return undefined
		case "stratum":
		case "member":
			return scope.stratum
	}
}

/** The stratum a step belongs to, none for a carrier around the strata, a read-back's statement and a borrow. */
const stratumOf = (step: WriteStep): StratumAt | undefined => {
	switch (step.kind) {
		case "readBack":
		case "borrow":
			return undefined
		case "carrier":
			return scopeStratum(step.scope)
		case "write":
		case "check":
		case "held":
		case "single":
		case "familyWrite":
			return step.stratum
	}
}

/**
 * Where a call sends a statement of `step`, sent whole: a write's or a check's where its needs hold over the call's
 * inputs (ir/needs.ts holds), any other's in every call. A single statement is sent by its units (parted.ts
 * sentUnits).
 */
export const sentWhere = (step: WholeStep): Needs => {
	switch (step.kind) {
		case "write":
		case "check":
		case "held":
			return step.needs
		case "carrier":
		case "familyWrite":
		case "borrow":
			return always
	}
}

/** Per stratum, up to the last any statement names, the statements in it, in their order. */
export const byStratum = <S extends { readonly step: WriteStep }>(
	statements: ReadonlyArray<S>
): ReadonlyArray<ReadonlyArray<S>> => {
	const placed = statements.flatMap((statement) => {
		const stratum = stratumOf(statement.step)
		return stratum === undefined ? [] : [{ stratum, statement }]
	})
	return indices(
		maxOf(
			placed.map((p) => p.stratum + 1),
			0
		)
	).map((s) => placed.filter((p) => p.stratum === s).map((p) => p.statement))
}
