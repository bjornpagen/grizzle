/**
 * A write as its one flight runs it, as data, and as an application runs it.
 *
 * `ServedWrite` is what an application of a compiled write reads (write/program/served.ts projectWrite), as data:
 * records, arrays, strings, numbers, booleans, bigints, Maps, Sets and ScalarTypes, no function, AST or Codebook, so a
 * served file holds it (served/forms.ts ServedChange) and a running layer reads nothing else. `FlightWrite` is a
 * ServedWrite loaded under the installation's codes (`loadWrite`): every encoder and identity it runs, rebuilt from the
 * data by the constructors the compile path runs it through too. Every application loads its write so, a write compiled
 * in process as much as a served one, so what the file holds is exactly what an application reads.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { CopyRows } from "#compiler/codec/binary.ts"
import type { Advice } from "#compiler/core/advice.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { NeededInput } from "#compiler/ir/needs.ts"
import type { ValueParamDecl, WriteSlot } from "#compiler/ir/products.ts"
import type { ClosedTable } from "#compiler/ir/rel.ts"
import type { LockRank, ServedSlot, WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { writeSlotOf } from "#compiler/runtime/lower/slots.ts"
import {
	type Binding,
	type PreparedBinding,
	prepareBinding
} from "#compiler/runtime/write/binding.ts"
import {
	type OutcomeContext,
	type WrittenHeading,
	writtenOutcome
} from "#compiler/runtime/write/outcome.ts"
import {
	assembled,
	type Parted,
	sentUnits,
	type WriteText
} from "#compiler/runtime/write/parted.ts"
import type { SingleStep, WholeStep } from "#compiler/runtime/write/steps.ts"
import type { PatternReads } from "#compiler/scalar/regex/matcher.ts"
import type { EmittedText, InputTransport, StageTexts } from "#compiler/sql/ast.ts"

/**
 * A statement's form as data: its text by its units, each placeholder's slot as data (parted.ts): a single statement's
 * units, or a whole statement's one unit (write/program/single.ts wholeOf).
 */
export type ServedPartedForm = Parted<ServedSlot<WriteParamSlot>>

/**
 * One statement of a write's flight: its step, which says what its rows are and when an application skips it, and its
 * form by its units: `whole`, one unit, of any step but a single statement's (steps.ts WholeStep), or `parted`, a single
 * statement's, which reads no nested rows (parted.ts).
 */
export type ServedStatement =
	| { readonly kind: "whole"; readonly step: WholeStep; readonly form: ServedPartedForm }
	| { readonly kind: "parted"; readonly step: SingleStep; readonly form: ServedPartedForm }

/**
 * What a write's flight sends last, before COMMIT: nothing, where no deferrable foreign key reads or holds a row of a
 * relation it writes; else SET CONSTRAINTS of each such key IMMEDIATE (`set`), named as a served statement is, the keys
 * in code point order, so every check its rows deferred runs before COMMIT, ahead of the rule judge's constraint
 * triggers, which a foreign key's own deferred check would otherwise run beside in no order the judge can rely on
 * (PostgreSQL 19 trigger.c afterTriggerMarkEvents: an event fired in an earlier pass of the same transaction is
 * skipped, so the judge cannot fire it itself). The borrow rules read every foreign key as checked before the judge
 * (analysis/isolation/borrows.ts).
 */
export type WriteImmediate =
	| { readonly kind: "none" }
	| { readonly kind: "set"; readonly text: Prepared<EmittedText> }

/** One COPY of a flight: its stage's texts (sql/ast.ts StageTexts), and the rows it streams into it (codec/binary.ts
 * copyRows). */
export interface StageStep {
	readonly stage: StageTexts
	readonly rows: CopyRows
}

/** A write that defers no foreign key check. */
export const noImmediate: WriteImmediate = Object.freeze({ kind: "none" })

/**
 * What a loader's call of a write runs first, after its prologue (write/borrow/counts.ts): nothing under plan advice
 * (`advised`), where every statement is planned under the advice its compiler proved whatever PostgreSQL counts; nothing
 * for a write whose flight writes no table (`unwritten`), an insert of no rows, whose count no call of it moves; else
 * the call of the count-holding function over every table the write writes (`held`), named as a served statement is,
 * and the entries of the lock table its holds take, one advisory lock a table, which a call's reserve counts.
 */
export type WriteCounts =
	| { readonly kind: "advised" }
	| { readonly kind: "unwritten" }
	| { readonly kind: "held"; readonly text: Prepared<EmittedText>; readonly holds: number }

/**
 * A setting a statement of a write's flight sets, local to its transaction, for a later statement of it to read: its
 * name, and `none`, the text it holds where that statement records nothing: a carrier's column's the empty array's text
 * and a carrier of no column's count 0, as a fill of no row sets them (write/carriers/carriers.ts carrierSettings), and
 * each of what a guarded flight's borrow statement records (steps.ts borrowedSettings) the empty array's, as it records
 * where it takes no lock.
 */
export interface FlightSetting {
	readonly name: string
	readonly none: "{}" | "0"
}

/**
 * The statement that sets every setting a statement of a write's flight sets for a later one to read (FlightSetting)
 * to its text where the statement that sets it records nothing, local to the transaction, printed as every statement
 * grizzle sends is (write/program/served.ts nothingRecordedOf): none where no statement of the flight sets one; else
 * the one statement (`set`). What a flight's statements are planned after wherever they are planned apart and none of
 * them runs, as an explain plans a write's statements, running its carriers' fills alone, which set theirs again over
 * it (adapter/served/explain.ts), and the plan bounds plan each statement of a flight in a frame of its own
 * (test/pg/plan-bounds/observed.ts). PostgreSQL evaluates a setting a statement reads as it plans it, to estimate the
 * function scan that unnests it: a guard reads what its borrow statement records, a read-back a delta side a planned
 * write statement carries out of itself, a stratum a carrier an earlier one fills. One the transaction never set it
 * refuses (SQLSTATE 42704), and the empty text an earlier transaction leaves it at on the session, which no array's
 * text is, as malformed (22P02).
 */
export type NothingRecorded =
	| { readonly kind: "none" }
	| { readonly kind: "set"; readonly text: EmittedText }

/**
 * A write as its flight runs it, as data: its declared parameters, which an application admits and its read-backs
 * read; what binding an application reads besides its values (binding.ts Binding); what its flight sends last, before
 * COMMIT (WriteImmediate); the rank of each lock kind its borrow statements take (lower/conservative/types.ts LockRank), its place
 * in the installation's lock order; its statements, in the order the flight sends them; and the relations it writes, in code point order,
 * whose facts its rows net by identity. No statement of it makes, alters or drops an object: every statement is a
 * query or a write of rows (sql/ast.ts Dml), and every function a statement calls is one the installation made, whose
 * body holds no statement kind that does (sql/ast.ts PlStatement), so no call of it writes the catalog.
 */
export interface ServedWrite {
	readonly params: ReadonlyArray<ValueParamDecl>
	readonly binding: Binding
	readonly immediate: WriteImmediate
	/** What a loader's call runs first (WriteCounts). */
	readonly counts: WriteCounts
	readonly ranks: ReadonlyArray<LockRank>
	/**
	 * The entries of the server's lock table one call's transaction holds beside its borrows (program/planned.ts
	 * writeReserve), which its borrow statement hands the borrow function (write/borrow/function.ts).
	 */
	readonly reserve: number
	/** Every kind its flight borrows (write/program/compile.ts CompiledWrite `bulk`). */
	readonly bulk: ReadonlyArray<string>
	readonly statements: ReadonlyArray<ServedStatement>
	/**
	 * The statements one call sends inside its transaction, its frame aside (BEGIN, the prologue and COMMIT), as the compiler states them (write/program/served.ts projectWrite): each of its statements once, its
	 * carriers' fills among them, and the statement of each read-back that runs after the last stratum, each executed
	 * once over every fact of the call, and a statement whose facts are none is not sent. No call sends another: no emptying, no carrier's own statement, no bookkeeping of the
	 * rule judge's deltas (domain C6).
	 */
	readonly sends: number
	/**
	 * The statement setting every setting a statement of its flight sets for a later one to read to its text over
	 * nothing (NothingRecorded): what an explain, which plans its statements apart and runs none of them but the
	 * carriers' fills, sends before them.
	 */
	readonly nothingRecorded: NothingRecorded
	readonly written: ReadonlyArray<WrittenHeading>
	/**
	 * What its transaction is planned under, by its call's transport (sql/advice.ts transportAdvice): the plan of every
	 * statement its flight may send, each form of each, the read-backs' and the admission among them, a single
	 * statement's every unit, one scope's, printed for a call that binds its inputs and for one that stages them.
	 */
	readonly advice: WriteAdvice
	/** The stage of each relation input its statements read, which a call that stages its inputs copies (ServedStage). */
	readonly stages: ReadonlyArray<ServedStage>
}

/** A write's advice by its call's transport (ServedWrite `advice`). */
export type WriteAdvice = { readonly [T in InputTransport]: Advice }

/**
 * A relation input's copy into its stage, of a served write (write/program/stages.ts): its stage's name, its texts, the
 * stage's creation and its copy's COPY, printed at generate (sql/emit.ts stageTexts), its input as a refusal names it,
 * and the placeholder that fills each field the stage holds, in the copy's order, by its statement's position among
 * the served statements and its own among that statement's, whose encoder writes that field's columns of the call's
 * rows (write/program/artifact.ts StagedInput).
 */
export interface ServedStage {
	readonly stage: string
	readonly texts: StageTexts
	readonly input: string
	readonly fills: NonEmptyReadonlyArray<{ readonly statement: number; readonly param: number }>
}

/** A stage of a loaded write (ServedStage): its texts, its input's name, and each column's placeholder with its encoder. */
export interface FlightStage {
	readonly texts: StageTexts
	readonly input: string
	readonly fills: NonEmptyReadonlyArray<WriteSlot>
}

/**
 * A form of a statement as an application sends it: its named text, the encoder of each placeholder, and the names of
 * the stages it reads (parted.ts assembled), each of the loaded write's (FlightWrite `stages`), whose rows a call that
 * stages its inputs copies before the first statement that reads it.
 */
export interface FlightForm {
	readonly text: Prepared<WriteText>
	readonly paramSlots: ReadonlyArray<WriteSlot>
	readonly stages: ReadonlyArray<string>
}

/**
 * A statement's form loaded: the form a call sends under its transport where `holdsFact` says which of its inputs hold
 * a fact, of the units it sends (parted.ts sentUnits), none where it sends none.
 */
interface PartedFlight {
	/** Every placeholder of the statement, its units' in order, each with its encoder. */
	readonly slots: ReadonlyArray<WriteSlot>
	readonly sentFor: (
		holdsFact: (input: NeededInput) => boolean,
		transport: InputTransport
	) => FlightForm | undefined
}

/**
 * The loaded form of `parted`, its units each placeholder with its encoder: each set of units a call sends assembles
 * under each transport into its form (parted.ts assembled), named as every served text is (core/prepared.ts), once,
 * the first time a call sends it, and kept for every later call that sends the same units under the same transport.
 */
const partedFlight = (parted: Parted<WriteSlot>): PartedFlight => {
	const forms = new Map<string, FlightForm>()
	return Object.freeze({
		slots: parted.units.flatMap((unit) => unit.params),
		sentFor: (
			holdsFact: (input: NeededInput) => boolean,
			transport: InputTransport
		): FlightForm | undefined => {
			const sent = sentUnits(parted, holdsFact)
			if (sent === undefined) {
				return undefined
			}
			const key = `${transport}:${sent.key}`
			const known = forms.get(key)
			if (known !== undefined) {
				return known
			}
			const sentText = assembled(sent.units, transport)
			const form: FlightForm = Object.freeze({
				text: prepared(sentText),
				paramSlots: sentText.params,
				stages: sentText.stages
			})
			forms.set(key, form)
			return form
		}
	})
}

/** A statement of a loaded write: its position in the flight, its step, and its form with its encoders (ServedStatement). */
export type FlightStatement =
	| {
			readonly kind: "whole"
			readonly index: number
			readonly step: WholeStep
			readonly form: PartedFlight
	  }
	| {
			readonly kind: "parted"
			readonly index: number
			readonly step: SingleStep
			readonly form: PartedFlight
	  }

/**
 * A ServedWrite loaded under the installation's codes: its declared parameters, its binding and the binding's closures
 * (binding.ts prepareBinding), what its flight sends last (WriteImmediate), the codes its values are parsed and encoded
 * under, its statements with their encoders, and what reads its rows.
 */
export interface FlightWrite {
	readonly params: ReadonlyArray<ValueParamDecl>
	/** How one call holds the server's lock table (CallLocks). */
	readonly locks: CallLocks
	readonly binding: Binding
	readonly immediate: WriteImmediate
	/** What a loader's call runs first (ServedWrite `counts`). */
	readonly counts: WriteCounts
	readonly prepared: PreparedBinding
	readonly codes: Codebook
	readonly statements: ReadonlyArray<FlightStatement>
	/** The statements one call sends inside its transaction, its frame aside (ServedWrite `sends`). */
	readonly sends: number
	/** What an explain sends before its statements (ServedWrite `nothingRecorded`). */
	readonly nothingRecorded: NothingRecorded
	/** What its transaction is planned under by its call's transport (ServedWrite `advice`), which every call's prologue
	 * sets. */
	readonly advice: WriteAdvice
	/** Its stages by their names (ServedStage). */
	readonly stages: ReadonlyMap<string, FlightStage>
	readonly outcome: OutcomeContext
}

/**
 * How one call of a write holds the server's lock table (PostgreSQL 19 lock.c, max_locks_per_transaction entries for
 * every backend): `reserve`, the entries its transaction holds beside its borrows (ServedWrite `reserve`), and `bulk`,
 * every kind it borrows (ServedWrite `bulk`), in name order. Every kind is borrowed one way: its borrow statement takes
 * each kind's own lock shared before its keys, but where the kinds' keys and own locks pass M - reserve, M the server's
 * max_locks_per_transaction, it escalates the kinds of the most keys, largest first, each its own lock exclusive alone,
 * until the rest fit (write/borrow/function.ts): a loader keeps each call's keys within that room
 * (adapter/migrate/locks.ts bulkKeys) so no call of it escalates.
 */
export interface CallLocks {
	readonly reserve: number
	readonly bulk: ReadonlyArray<string>
}

/** A served write as an application runs it under the installation's codes, closed table and patterns: its binding's
 * closures, each placeholder with its encoder (runtime/lower/slots.ts writeSlotOf), each written relation with its facts'
 * identity. */
export const loadWrite = (
	served: ServedWrite,
	codes: Codebook,
	closed: ClosedTable,
	patterns: PatternReads
): FlightWrite => {
	const slotOf = writeSlotOf(codes, served.ranks, served.reserve)
	const loadedParted = (form: ServedPartedForm): PartedFlight =>
		partedFlight(
			Object.freeze({
				units: mapNonEmpty(form.units, (unit) =>
					Object.freeze({ ...unit, params: Object.freeze(unit.params.map(slotOf)) })
				)
			})
		)
	/** A served statement at `index` of its flight, loaded: its form with its encoders. */
	const loadedStatement = (s: ServedStatement, index: number): FlightStatement => {
		switch (s.kind) {
			case "whole":
				return Object.freeze({
					kind: "whole",
					index,
					step: s.step,
					form: loadedParted(s.form)
				})
			case "parted":
				return Object.freeze({
					kind: "parted",
					index,
					step: s.step,
					form: loadedParted(s.form)
				})
		}
	}
	const statements = Object.freeze(served.statements.map(loadedStatement))
	return Object.freeze({
		params: served.params,
		locks: Object.freeze({
			reserve: served.reserve,
			bulk: served.bulk
		}),
		binding: served.binding,
		immediate: served.immediate,
		counts: served.counts,
		prepared: prepareBinding(served.binding, served.params, codes, closed, patterns),
		codes,
		statements,
		sends: served.sends,
		nothingRecorded: served.nothingRecorded,
		advice: served.advice,
		stages: new Map(
			served.stages.map((stage) => [
				stage.stage,
				Object.freeze({
					texts: stage.texts,
					input: stage.input,
					fills: mapNonEmpty(stage.fills, ({ statement, param }) =>
						defined(
							statements[statement]?.form.slots[param],
							"a stage's fill is a placeholder of its write's statement"
						)
					)
				})
			])
		),
		outcome: Object.freeze({
			written: Object.freeze(served.written.map(writtenOutcome(codes))),
			codes
		})
	})
}
