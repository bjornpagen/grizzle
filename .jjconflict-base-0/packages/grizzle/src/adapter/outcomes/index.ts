import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import {
	type ApplyError,
	ExecutionFailure,
	TransientFailure,
	transientReason
} from "#adapter/errors/execution.ts"
import {
	Deadlock,
	InputTooLarge,
	LockTableFull,
	ParamRejected,
	type ServerError,
	UnseenOccupant
} from "#adapter/errors/failures.ts"
import {
	grizzleBreakText,
	type ViolationClassifier,
	type WrittenAt
} from "#adapter/witness/classify.ts"
import type { WriteOutcome, WrittenCounts } from "#compiler/live/index.ts"
import type {
	BrokenLaws,
	CarrierScope,
	OwnStep,
	StatementAt,
	Witness,
	WriteStep
} from "#compiler/plan/change.ts"
import {
	derivedMapMaxBytes,
	encodeFailure,
	fieldPlace,
	outcomeKind,
	sqlstates
} from "#compiler/plan/runtime.ts"

/**
 * Mapping what a write transaction's statements and its COMMIT reported onto grizzle's outcomes and errors.
 *
 * Two kinds of result leave a write transaction, and they stay distinct:
 *
 * - its outcome (live/program.ts WriteOutcome): `accepted` or `unchanged`, with counts and reads, released only after
 *   COMMIT succeeded;
 * - a failure in the error channel (ApplyError): the laws' refusal, InvariantRejected with the laws the write broke,
 *   decided as types/changeset BrokenLaws says, and its witness, or OutsideWorld naming the query entry's world an
 *   addition wrote outside of, each only after the failing transaction rolled back; TransientFailure when a concurrent
 *   transaction's work met the transaction, the one retryable error; or an operational failure: EncodingFailure,
 *   TransportFailure, ExecutionFailure, or CommitUnknown.
 *
 * The mapping reads only fields grizzle controls, never PostgreSQL's message or DETAIL prose; a failure the server
 * raised carries its whole report as given (errors/failures.ts ServerError). No outcome but the changes is read from
 * rows: a write statement that detects a refusal raises it (write/refusal.ts), so every refusal
 * arrives as a server error and the transaction is already aborted when the client learns of it.
 *
 * - Refusals a write statement raises: 23000 with a law's identity and a `k` DETAIL, a conflict, a same-key pair or a
 *   unique object's refusal, is InvariantRejected with that law and the refused key; 42Z01, a query entry's precheck,
 *   is OutsideWorld for the entry it names; 23Z01, an update's held check, is InvariantRejected with BrokenLaws
 *   `missing` and the key of the fact its relation holds no row at; 40Z01 with an `a` DETAIL, a concurrent change the statement met, is the
 *   TransientFailure of the reason it names (LookupMoved, PutTargetConflict). The installation's violation classifier
 *   converts them (packages/grizzle/src/adapter/witness). A query entry's precheck raises a key a fact outside the entry holds the same
 *   way, on that key's law at the submitted key (write/entry/precheck.ts), so an insert through an entry meets no fact
 *   its role cannot see but one committed after the precheck's snapshot: its arbiter's DO SELECT reaches that fact,
 *   which row security refuses with a 42501, and the write's diagnosis flight reads the fact at the precheck, the key's
 *   law's refusal (`hiddenOccupantAt`, apply/run.ts hiddenOccupant). Any other 42501 is a privilege refusal, an
 *   ExecutionFailure like any other.
 * - SQLSTATEs (`deadlockRefusal`, `lockTableRefusal`, `unseenOccupantRefusal`): 40P01 is a TransientFailure Deadlock; no
 *   transaction runs SERIALIZABLE, so none meets 40001; a 53200 the borrow statement raises is a TransientFailure
 *   LockTableFull, the server's shared lock table out of room for the call's borrowed keys; and a 23505 or 23P01 an insert's INSERT raises at an object its
 *   statement gates it on is a TransientFailure UnseenOccupant, a fact committed after the statement's snapshot. Every
 *   other server error goes to the installation's violation classifier (packages/grizzle/src/adapter/witness), the one
 *   reader of integrity violations: a violation of class 23 (23505 on a UNIQUE no gate covers, 23503 on a foreign key,
 *   23514 on a CHECK, a declared domain or a text refinement domain, 23P01 on a range key no gate covers) is
 *   InvariantRejected with the laws its
 *   constraint name maps to through the installation's
 *   key-law map, narrowed by the relations the failing statement writes where a shared domain's columns decide them,
 *   and a 23502 on a generated column the generated field's law; a native violation reports its key only in its
 *   message, so its witness is the host's, the key of a fact the ChangeSet states for the failing statement that breaks
 *   it (runtime/write/witness.ts hostJudgement), or `unreported` where it states none. A deferred foreign key's 23503
 *   at COMMIT, which no statement judges, takes the witness its diagnosis flight reads instead where the role's served
 *   refusals hold its witness query (apply/run.ts unmatchedWitness, witness/index.ts `unmatched`).
 *   The installation's map holds the law model's constraints and those installer extensions name, such as range
 *   storage.
 * - A 23514 on one of the installation's roster domains, a code domain or a bits domain, is grizzle's own defect:
 *   grizzle's codec writes only live handles, which those domains admit, so no statement of grizzle's raises it, and
 *   the classifier claims it as no law. The write dies with the defect, which names where in the flight it was raised,
 *   the domain, and the codes the domain admits.
 * - Anything else is never a law outcome: whatever the classifier does not claim (an integrity violation on a constraint
 *   no law names under its owner, or in another schema, and a DETAIL of grizzle's own the installation's encoding does
 *   not read, none where one is raised among them), and every other SQLSTATE (a partial operation's data exception, a
 *   privilege refusal), is ExecutionFailure with the report; a lost connection before COMMIT was sent is
 *   TransportFailure{stage: "transport"}, a driver failure TransportFailure{stage: "driver"}; a codec's refusal of a
 *   parameter is its EncodingFailure. A result text is PostgreSQL's own output and is converted without a check, so it
 *   never fails: a defect stays a defect (apply/run.ts).
 *
 * The driver's own "retryable" flag is never read, and a COMMIT whose outcome is unknown is CommitUnknown, never a
 * TransientFailure. A committed write's outcome is the public WriteOutcome (writeOutcome), its read-backs the records the
 * applied ChangeSet's reads decoder assembles.
 */

/** What one failed statement, or a refused COMMIT, means. */
export type Classified =
	| {
			readonly kind: "rejected"
			readonly refused: BrokenLaws
			readonly witness: Witness
	  }
	| { readonly kind: "outside"; readonly relation: string }
	| { readonly kind: "failed"; readonly error: ApplyError }
	| { readonly kind: "defect"; readonly what: string }

/**
 * Where in a write's flight the server raised what is classified, by its statement's index in it: the write statement
 * at `index`, an execution of its step, which is the write's own (OwnStep), never a read-back; a read-back statement,
 * which follows the write statements; or the COMMIT.
 */
export type FailureOrigin =
	| {
			readonly kind: "statement"
			readonly index: number
			readonly step: OwnStep
	  }
	| { readonly kind: "readBack"; readonly index: number }
	| { readonly kind: "commit" }

interface ClassifyContext {
	/** The installation's decoder of integrity violations (packages/grizzle/src/adapter/witness installationWitness), the layer's. */
	readonly violation: ViolationClassifier
	readonly origin: FailureOrigin
	/**
	 * What a statement wrote, as the classifier reads it: the stored relations it writes or casts into
	 * (runtime/write/witness.ts statementRelations), and the host's witness of a native refusal at it, over the facts
	 * the application's ChangeSet states for it (hostWitness).
	 */
	readonly statement: (at: StatementAt) => WrittenAt
}

/** A statement that states no fact the ChangeSet states. */
const unstated: StatementAt = Object.freeze({ kind: "unstated" })

/** What a carrier's statement states: a member's fill the facts its actions write, into their relations; any other
 * fill nothing. */
const carrierAt = (scope: CarrierScope): StatementAt => {
	switch (scope.kind) {
		case "member":
			return { kind: "write", stratum: scope.stratum, relations: scope.relations }
		case "around":
		case "stratum":
			return unstated
	}
}

/**
 * What the statement at `origin` states, as the host reads it: a write statement's action, a single statement's parts'
 * actions, at its stratum; a family statement's relations; the fill of an action's member's carrier, which casts the
 * facts the action writes into its relation's types (CarrierScope `member`); a query entry's precheck, which casts the
 * entry's facts into its target's types; nothing for another carrier's statement, the borrow statement and its guard,
 * a read-back, or the COMMIT; an update's held check, which casts the update's facts into its relation's types.
 */
const statementAt = (origin: FailureOrigin): StatementAt => {
	if (origin.kind !== "statement") {
		return unstated
	}
	const step = origin.step
	switch (step.kind) {
		case "write":
			return { kind: "actions", stratum: step.stratum, actions: [step.action] }
		case "single":
			return {
				kind: "actions",
				stratum: step.stratum,
				actions: Arr.map(step.parts, (p) => p.action)
			}
		case "familyWrite":
			return {
				kind: "write",
				stratum: step.stratum,
				relations: Arr.dedupe(Arr.map(step.parts, (p) => p.relation))
			}
		case "check":
			return { kind: "precheck", stratum: step.stratum, entry: step.entry }
		case "held":
			return { kind: "write", stratum: step.stratum, relations: [step.relation] }
		case "carrier":
			return carrierAt(step.scope)
		case "borrow":
			return unstated
	}
}

/** What the statement at `origin` wrote, as the classifier reads it (WrittenAt). */
const writtenAt = (context: ClassifyContext): WrittenAt =>
	context.statement(statementAt(context.origin))

/** What a write's step does, as a defect names the statement that raised it. */
const stepText = (step: OwnStep): string => {
	switch (step.kind) {
		case "write":
			return `a write of ${step.relation}`
		case "single":
			return `a single statement writing ${Arr.join(
				Arr.map(step.parts, (p) => p.relation),
				", "
			)}`
		case "carrier":
			return `the fill of carriers ${Arr.join(step.carriers, ", ")}`
		case "borrow":
			return step.statement === "borrow" ? "the borrow statement" : "the borrow statement's guard"
		case "check":
			return `the precheck of entry ${step.entry}`
		case "held":
			return `the held check of an update of ${step.relation}`
		case "familyWrite":
			return `the family ${step.statement} writing ${Arr.join(
				Arr.dedupe(Arr.map(step.parts, (p) => p.relation)),
				", "
			)}`
	}
}

/** Where `origin` is in its flight, as a defect names it. */
const originText = (origin: FailureOrigin): string => {
	switch (origin.kind) {
		case "statement":
			return `the write's statement ${origin.index}, ${stepText(origin.step)}`
		case "readBack":
			return `the write's statement ${origin.index}, a read-back`
		case "commit":
			return "the COMMIT"
	}
}

/** The SQLSTATEs PostgreSQL's own check of a unique or exclusion object raises at it: a unique index's, and an exclusion
 * constraint's. */
const nativeKeyViolations: ReadonlySet<string> = new Set([
	sqlstates.uniqueViolation,
	sqlstates.exclusionViolation
])

/** What one write of a statement's rows mean: a write action's result, or a family write's part's. */
type WrittenResult =
	| Extract<WriteStep, { readonly kind: "write" }>["result"]
	| Extract<WriteStep, { readonly kind: "familyWrite" }>["parts"][number]["result"]

/** The written results of the statement at `origin`: a write's, each part's of a single statement or a family write;
 * none for any other statement, or the COMMIT. */
const resultsAt = (origin: FailureOrigin): ReadonlyArray<WrittenResult> => {
	if (origin.kind !== "statement") {
		return []
	}
	const step = origin.step
	switch (step.kind) {
		case "write":
			return [step.result]
		case "single":
			return Arr.map(step.parts, (p) => p.result)
		case "familyWrite":
			return Arr.map(step.parts, (p) => p.result)
		case "carrier":
		case "check":
		case "held":
		case "borrow":
			return []
	}
}

/**
 * A deadlock's refusal of a call's transaction as its TransientFailure, from the server's report: 40P01, this
 * transaction and a concurrent one each waited for a lock the other held; undefined for any other report. No
 * transaction runs SERIALIZABLE, so none meets 40001.
 */
export const deadlockRefusal = (error: ServerError): TransientFailure | undefined =>
	error.sqlstate === sqlstates.deadlockDetected
		? new TransientFailure({ reason: new Deadlock(), error })
		: undefined

/**
 * A full lock table's refusal of a call's transaction as its TransientFailure (LockTableFull): a 53200 the borrow
 * statement at `origin` raised, never its guard; undefined for any other report. The borrow statement is the one
 * statement of a write that takes locks of its own, one advisory lock per distinct borrowed key (write/borrow/function.ts), which never
 * take the fast path, so its 53200 is the shared lock table out of room (lock.c LockAcquireExtended, "out of shared
 * memory"); a 53200 any other statement raises stays the classifier's.
 */
const lockTableRefusal = (
	error: ServerError,
	origin: FailureOrigin
): TransientFailure | undefined =>
	error.sqlstate === sqlstates.outOfMemory &&
	origin.kind === "statement" &&
	origin.step.kind === "borrow" &&
	origin.step.statement === "borrow"
		? new TransientFailure({ reason: new LockTableFull(), error })
		: undefined

/**
 * An unseen occupant's refusal of a call's transaction as its TransientFailure, from the server's report: a 23505 or
 * 23P01, PostgreSQL's own check of a unique or exclusion object, raised by the statement at `origin` at an object one of
 * its inserts gates its INSERT on (write/insert/statement.ts InsertResult `unseen`, write/put/statement.ts PutResult
 * `unseen`); undefined for any other report. It implies a concurrent commit: a call with no concurrent writer never meets
 * one, the invariant the single-writer properties hold, each a TransientFailure its case's failure, with kills that drop
 * a probed object from its statement's probe while `unseen` still names it: test/schedules/ranges/candidate-key-race.test.ts
 * anInsertOrAPutInPlaceRacingADirectWriterAtACandidateKeyInsideItsPrimaryKeyMeetsItsCommitAsAnUnseenOccupantAndAnswersSerially,
 * an insertion and a put in place beside no other session, test/pg/write/oracle/oracle.test.ts writeOracle, a lone
 * writer's generated insertions and puts in place, test/pg/write/swarm/families.test.ts
 * theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates,
 * family additions, test/pg/isolation/presence.test.ts
 * eachChildsWindowsAreTheStretchesOfItsStoredWindowsAndItsCommittedReadingsWhateverOrderItsBeaconsCommitInAndCallsAtDifferentChildrenNeverWaitOnEachOther,
 * a range key's withheld proposal, and test/pg/write/range-key-pairs/range-key-pairs.test.ts
 * aRangeKeysPairsWithinOneDescribedWriteAreRefusedByTheKeysLawByAnInsertAPutAndAReplace, a range primary key's pairs
 * within one described insert, put or replace, refused by its law, not retried.
 *
 * Every insert form the insert protocol emits gates its INSERT on such objects in the statement's snapshot, and the
 * classification is exact by exhaustion: a 23505 or 23P01 at a gated object is a row the INSERT meets there, and each
 * row it could meet but a later commit is refused before the INSERT runs. A gated object refuses every occupant that
 * snapshot holds with the object's law, grizzle's 23000: an ON CONFLICT DO SELECT at a scalar arbiter, which meets
 * every occupant at the key and raises nothing there; a put in place's ON CONFLICT DO UPDATE, likewise at its arbiter,
 * whose update sets no field another unique object reads (write/put/choose.ts movingFields); the probe of every other
 * unique object, which every insert of complete facts, every put's insert half, every put in place's insert arm and
 * every family addition's plain INSERT runs; and the probe of the stored rows a range key's proposal withholds a
 * request from, its `unstored` proposal, an insertion's and a put's insert half's alike. It refuses every pair of
 * requested facts within the one INSERT it cannot both hold, two rows the INSERT would propose at it: the host before
 * any SQL (write/normalize/normalize.ts hostPaired), at every object whose fields it holds, a range primary key's
 * overlapping ranges at one scalar key among them, or the probe at every other (write/insert/unique.ts Probed,
 * arbiterPairs), a carrier's or a described member's pairs always. And the INSERT is its statement's only write of the
 * relation (write/schedule/plan.ts realizationOf), so it meets no row a sibling write of the statement adds, one in no
 * snapshot of the statement. So a native 23505 or 23P01 there is always a fact a concurrent transaction committed after
 * the snapshot, and the call run again at READ COMMITTED reads it: a repeat answered as no change, or the object's law
 * refused, witnessed by the key the call submitted, either way the outcome of the two run one after the other. A pair the
 * exhaustion missed would read as a commit no rerun ever sees, and the call would be retried without end: no retry
 * bound stands in for the exhaustion.
 *
 * A native violation at any other object stays the classifier's, its object's law: one no gate of the statement
 * covers, a family's slot over a drawn law column, and a family removal's re-insert of the members it keeps; and so does every other report:
 * one a statement no insert protocol's result describes raised (an UPDATE, a DELETE, a put in place by UPDATE ... FROM,
 * a carrier's fill), one the COMMIT raised, a 23503 on a foreign key and a 23514 on a CHECK.
 */
const unseenOccupantRefusal = (
	failure: ServerError,
	origin: FailureOrigin
): TransientFailure | undefined => {
	if (failure.constraint._tag === "Unnamed" || !nativeKeyViolations.has(failure.sqlstate)) {
		return undefined
	}
	const constraint = failure.constraint.name
	const insert = Arr.findFirst(
		resultsAt(origin),
		(r) => (r.kind === "insert" || r.kind === "upsert") && r.unseen.includes(constraint)
	)
	return Option.isNone(insert)
		? undefined
		: new TransientFailure({
				reason: new UnseenOccupant({ relation: insert.value.relation, constraint }),
				error: failure
			})
}

/**
 * A served write's upkeep's refusal of its change past what one map of a stored relation's rows holds (physical/ddl/
 * rules.ts derivedCounted, grizzle's own 54Z01), as InputTooLarge `derived` at the call's one document, its DETAIL the
 * change's measure: the refusal a load's apply makes of the same document (core/wire.ts derivedFit). Undefined for any
 * other report.
 */
const derivedRefusal = (failure: ServerError): InputTooLarge | undefined => {
	if (failure.sqlstate !== sqlstates.grizzleDerivedBound) {
		return undefined
	}
	const bytes = failure.detail._tag === "Said" ? Number(failure.detail.text) : Number.NaN
	return new InputTooLarge({
		bound: {
			kind: "derived",
			document: 0,
			bytes: Number.isSafeInteger(bytes) ? bytes : derivedMapMaxBytes + 1,
			limit: derivedMapMaxBytes
		}
	})
}

/**
 * A server error's meaning (see the header): an abort first, then the classifier's law outcome, and otherwise an
 * operational failure.
 */
export const classifyServerError = (failure: ServerError, context: ClassifyContext): Classified => {
	const derived = derivedRefusal(failure)
	if (derived !== undefined) {
		return { kind: "failed", error: new ExecutionFailure({ reason: derived }) }
	}
	const transient =
		deadlockRefusal(failure) ??
		lockTableRefusal(failure, context.origin) ??
		unseenOccupantRefusal(failure, context.origin)
	if (transient !== undefined) {
		return { kind: "failed", error: transient }
	}
	const violation = context.violation(failure, writtenAt(context))
	if (violation === undefined) {
		return { kind: "failed", error: new ExecutionFailure({ reason: failure }) }
	}
	switch (violation.kind) {
		case "rejected":
		case "outside":
			return violation
		case "aborted":
			return {
				kind: "failed",
				error: new TransientFailure({ reason: transientReason(violation.reason), error: failure })
			}
		case "defect":
			return {
				kind: "defect",
				what: grizzleBreakText(violation.broken, originText(context.origin))
			}
		case "param":
			return {
				kind: "failed",
				error: new ExecutionFailure({
					reason: new ParamRejected({ param: violation.param, patterns: violation.patterns })
				})
			}
		case "textNotNfc":
			return {
				kind: "failed",
				error: new ExecutionFailure({
					reason: encodeFailure("textNotNfc", fieldPlace(violation.at.relation, violation.at.field))
				})
			}
	}
}

/**
 * Where a write's INSERT may have met a fact its role cannot see (`hiddenOccupantAt`): the stratum of the statement
 * that raised it, and the relations its arbitrated inserts write.
 */
export interface HiddenOccupant {
	readonly stratum: Extract<WriteStep, { readonly kind: "check" }>["stratum"]
	readonly relations: Arr.NonEmptyReadonlyArray<
		Extract<WriteStep, { readonly kind: "write" }>["relation"]
	>
}

/**
 * Whether the server's report `failure`, raised by the statement at `origin` with the steps `before` sent ahead of it
 * in its flight, may be a hidden occupant's refusal, and where: a 42501 raised by a write or single statement that
 * inserts through ON CONFLICT at its primary key DO SELECT (InsertResult `variant` protocol or pureSet,
 * write/insert/protocol.ts), behind a query entry's precheck of its stratum.
 *
 * The precheck refuses, on its key's law, a fact outside its entry at a key the addition proposes that its snapshot
 * holds. A fact another transaction commits at the key after that snapshot, whoever writes it, is one the arbiter waits
 * for and its DO SELECT then reaches, and row security refuses the DO SELECT where the role cannot see the fact, with a
 * 42501 that names no table or constraint. Serially the precheck would have read that fact and refused the key's law,
 * which the borrow rules hold of the precheck's key probe (program/isolation/extract.ts CallReads `nothing`). The
 * report alone does not tell it from a privilege refusal of the statement, so the write's diagnosis flight decides
 * (`hiddenOccupantRefusal`); undefined for any other report, origin or flight, which stays the classifier's.
 */
export const hiddenOccupantAt = (
	failure: ServerError,
	origin: FailureOrigin,
	before: ReadonlyArray<WriteStep>
): HiddenOccupant | undefined => {
	if (failure.sqlstate !== sqlstates.insufficientPrivilege || origin.kind !== "statement") {
		return undefined
	}
	const step = origin.step
	if (step.kind !== "write" && step.kind !== "single") {
		return undefined
	}
	const stratum = step.stratum
	const relations = Arr.dedupe(
		Arr.flatMap(resultsAt(origin), (r) =>
			r.kind === "insert" && (r.variant === "protocol" || r.variant === "pureSet")
				? [r.relation]
				: []
		)
	)
	return Arr.isReadonlyArrayNonEmpty(relations) &&
		Arr.some(before, (s) => s.kind === "check" && s.stratum === stratum)
		? { stratum, relations }
		: undefined
}

/**
 * The refusal a hidden occupant's diagnosis confirms (`hiddenOccupantAt`, apply/run.ts hiddenOccupant): `classified`,
 * what the diagnosis flight, the write sent again in a transaction that ends ROLLBACK, was refused with at `origin`,
 * where it is a query entry's precheck of `hidden`'s stratum refusing the primary-key law of a relation its arbitrated
 * inserts write, every law it names: a fact outside the entry at a key the write proposes, which the write's arbiter
 * met, the refusal the write and that fact run one after the other give. Undefined for any other refusal, the diagnosis
 * met another state or the same 42501, a privilege refusal, which the write's report stays.
 */
export const hiddenOccupantRefusal = (
	hidden: HiddenOccupant,
	classified: Classified,
	origin: FailureOrigin
): Extract<Classified, { readonly kind: "rejected" }> | undefined => {
	if (
		classified.kind !== "rejected" ||
		classified.refused.kind === "above" ||
		classified.refused.kind === "missing" ||
		origin.kind !== "statement" ||
		origin.step.kind !== "check" ||
		origin.step.stratum !== hidden.stratum
	) {
		return undefined
	}
	const relations: ReadonlyArray<string> = hidden.relations
	return Arr.every(classified.refused.laws, (refused) => {
		const law = refused.law
		return law.kind === "primaryKey" && Arr.contains(relations, law.relation)
	})
		? classified
		: undefined
}

/**
 * A committed application's outcome, frozen, built only here: `accepted` with each written relation's counts where some
 * count is nonzero (runtime/write/net.ts outcomeKind), else `unchanged`, each with `reads`, the record the reads decoder
 * assembled.
 */
export const writeOutcome = <R>(counts: WrittenCounts<string>, reads: R): WriteOutcome<R, string> =>
	outcomeKind(counts) === "accepted"
		? Object.freeze({ _tag: "accepted", counts, reads })
		: Object.freeze({ _tag: "unchanged", reads })
