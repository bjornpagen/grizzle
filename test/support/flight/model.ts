import { failureText } from "@bjornpagen/testing/failure"
import { Array as Arr, String as Str } from "effect"
import { Cause, Effect, Exit, Option, Result } from "effect"
import type { ConnectionLost, DriverFailure, TransactionFate } from "#adapter/errors/failures.ts"
import {
	type Alongside,
	type BatchOutcome,
	type BatchStatement,
	type FramedStatement,
	type FenceStep,
	type FlightFailure,
	type Frame,
	enterOf,
	noCounts,
	nothingImmediate,
	transactionFrameClock,
	oneShotStatement,
	type Prologue,
	preparedStatement,
	prologueOf,
	type PrologueClaims,
	readFrame,
	runAlongside,
	type Transaction,
	type Uncommitting,
	writeFrame
} from "#adapter/wire/batch.ts"
import { textArrayParam } from "#compiler/codec/recordset.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { xidRead } from "#compiler/plan/runtime.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { Interruption } from "#test/support/flight/drive.ts"
import type { PgStatement } from "#test/support/pg.ts"
import { testSql } from "#test/support/sql.ts"
import { textsOfParams } from "#test/support/wire.ts"

import {
	type Answer,
	ofControl,
	type SealedSession,
	type TxControl,
	type WireQuery
} from "#adapter/wire/session.ts"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import {
	enterStatement,
	fileNameDomainDdl,
	headTable,
	type LedgerStatements,
	ledgerStatements,
	ledgerTable
} from "#compiler/deploy/ledger/ledger.ts"
import { servedSession } from "#compiler/program/session.ts"

import {
	digestDomainDdl,
	ledgerHeadTableName,
	ledgerTableName,
	runDdl,
	snapshotGuardDdl,
	snapshotGuardName
} from "#compiler/physical/ddl/ledger.ts"
import type { EmittedText, SqlStatement } from "#compiler/sql/ast.ts"
import { emit, costChosen } from "#compiler/sql/emit.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import { framedNow } from "#test/support/deadline.ts"
import {
	type Delivered,
	type Rows,
	scriptedSecret,
	type SentFlight
} from "#test/support/flight/scripted.ts"
import { sessionFunctionsSql } from "#test/support/session-seal.ts"

/** What a statement does on the server (scripted.ts): its label is its identity in the case. */
export type Planned =
	| {
			readonly kind: "rows" | "doomed" | "nullCell" | "hold" | "late" | "stuck" | "lose"
			readonly label: string
	  }
	| { readonly kind: "refused" | "fatal"; readonly label: string; readonly sqlstate: string }

export type StatementKind = Planned["kind"]

/**
 * The schema whose ledger a framed call's prologue fences on: the server check installs the ledger and its snapshot
 * guard there, with one complete folder whose target is `flightSnapshot`.
 */
const flightSchema = "grizzle_flight"

/** A digest's hex as the ledger's digest columns take it (physical/ddl/ledger.ts digestOfHex): the SHA-256 of `text`. */
const digestHexOf = (text: string): string => sha256Hex(new TextEncoder().encode(text))

/** The snapshot every framed call's Db was admitted at: a fingerprint, as the ledger's target column holds one. */
const flightSnapshot = SchemaFingerprint(digestHexOf("flight-snapshot"))

/**
 * The frames a call is sent in: a read; a write; and an EXPLAIN, which rolls back; each as the call's role, every one
 * READ COMMITTED.
 */
const frameNames = ["read", "write", "rollback"] as const
export type FrameName = (typeof frameNames)[number]

/** The frames statements alone run in front of: those that commit nothing (wire/batch.ts Uncommitting). */
export type AlongsideFrame = Exclude<FrameName, "write">

/** The transaction of each frame statements alone run in front of. */
const alongsideTransactions: { readonly [F in AlongsideFrame]: Uncommitting } = {
	read: { access: "readOnly", end: "COMMIT" },
	rollback: { access: "readWrite", snapshot: "statement", end: "ROLLBACK" }
}

const frameOf = (name: FrameName, prologue: Prologue): Frame => {
	switch (name) {
		case "read":
			return readFrame(prologue, noAdvice)
		case "write":
			return writeFrame(prologue, nothingImmediate, noAdvice)
		case "rollback":
			return {
				access: "readWrite",
				snapshot: "statement",
				end: "ROLLBACK",
				prologue,
				counts: noCounts,
				immediate: nothingImmediate,
				advice: noAdvice,
				clock: transactionFrameClock
			}
	}
}

/**
 * The statements that install a framed call's fence in `schema`, run by the server check's administrator: the digest
 * domain the ledger's digest columns are typed by, the file name domain its names are, the ledger, its head, its run
 * (physical/ddl/ledger.ts runDdl) and the snapshot guard, as an installation's Setup creates them (physical/ddl/ledger.ts digestDomainDdl,
 * deploy/ledger/ledger.ts fileNameDomainDdl); one complete folder of no file
 * whose target is `flightSnapshot`, recorded by the apply runner's own statements (ledgerStatements recordFolder,
 * recordHead); and what `grantee`,
 * the role the checked sessions log in as, needs to take the fence: USAGE on the schema, SELECT on the ledger and its
 * head and EXECUTE on the guard.
 */
export const fenceSql = (schema: string, grantee: string): ReadonlyArray<PgStatement> => {
	const [guard, revoke] = snapshotGuardDdl(schema)
	const text = (statement: SqlStatement): string => {
		const e = emit(statement, emptyNameMap, costChosen)
		if (!e.ok) {
			throw new Error(`the fence's DDL: ${e.error.message}`)
		}
		return e.value.text
	}
	const statements = ledgerStatements(schema)
	if (!statements.ok) {
		throw new Error(`the ledger statements of ${schema}: ${statements.error.message}`)
	}
	const ledger = `${quoteIdent(schema)}.${quoteIdent(ledgerTableName)}`
	const head = `${quoteIdent(schema)}.${quoteIdent(ledgerHeadTableName)}`
	const role = quoteIdent(grantee)
	const alone = (sql: string): PgStatement => ({ sql, params: [] })
	return [
		alone(text(digestDomainDdl(schema))),
		alone(text(fileNameDomainDdl(schema))),
		alone(text(ledgerTable(schema))),
		alone(text(headTable(schema))),
		...Arr.map(runDdl(schema), (statement) => alone(text(statement))),
		alone(text(guard)),
		alone(text(revoke)),
		{
			sql: statements.value.recordFolder.text,
			params: statements.value.recordFolder.bind<string | number>({
				folder: "1_flight",
				source: digestHexOf("flight-source"),
				target: flightSnapshot,
				files: 0,
				meta: digestHexOf("flight"),
				started: 0
			})
		},
		{
			sql: statements.value.recordHead.text,
			params: statements.value.recordHead.bind<string | number>({
				folder: "1_flight",
				target: flightSnapshot,
				recorded: 0,
				files: 0
			})
		},
		alone(`GRANT USAGE ON SCHEMA ${quoteIdent(schema)} TO ${role}`),
		alone(`GRANT SELECT ON ${ledger}, ${head} TO ${role}`),
		alone(
			`GRANT EXECUTE ON FUNCTION ${quoteIdent(schema)}.${quoteIdent(snapshotGuardName)}(text) TO ${role}`
		),
		...Arr.map(sessionFunctionsSql(schema, [grantee]), alone)
	]
}

/** The claims of a Db whose role declares no context: an empty document, and no field entered. */
export const unclaimed: PrologueClaims = {
	text: "",
	entered: { settings: textArrayParam([]), arrays: textArrayParam([]) }
}

/**
 * The prologue of a Db of `role` with `claims` at `snapshot` over a schema's ledger statements, as a layer builds it
 * (pool/registry.ts).
 */
export const ledgerPrologue = (
	schema: string,
	ledger: Pick<LedgerStatements, "seal" | "sealPlaced" | "fence">,
	role: string,
	claims: PrologueClaims,
	snapshot: SchemaFingerprint
): Prologue => {
	const enter = enterStatement(schema, "pinned", [snapshot])
	if (!enter.ok) {
		throw new Error(`the prologue entry of ${schema}: ${enter.error.message}`)
	}
	return prologueOf(
		{
			seal: {
				call: ledger.seal.text,
				placed: ledger.sealPlaced.text,
				transition: testSql("SELECT '0'::text")
			},
			fence: prepared(ledger.fence),
			enter: prepared(enter.value),
			planAdvice: "pinned"
		},
		role,
		claims,
		snapshot
	)
}

/** The prologue of a framed call over the fence `fenceSql` installs in `schema`. */
export const prologueIn = (schema: string): Prologue => {
	const ledger = ledgerStatements(schema)
	if (!ledger.ok) {
		throw new Error(`the ledger statements of ${schema}: ${ledger.error.message}`)
	}
	return ledgerPrologue(schema, ledger.value, "none", unclaimed, flightSnapshot)
}

/**
 * The prologue of every scripted framed call: the fence on `flightSchema`'s ledger at `flightSnapshot`, then the role
 * `none`, which every session may take on, so the server check's raw session runs the real prologue as itself, over
 * the fence it installs in its own schema (prologueIn); no claims.
 */
export const flightPrologue: Prologue = prologueIn(flightSchema)

/** The frames of the scripted framed calls, behind flightPrologue. */
const frames: { readonly [F in FrameName]: Frame } = {
	read: frameOf("read", flightPrologue),
	write: frameOf("write", flightPrologue),
	rollback: frameOf("rollback", flightPrologue)
}

/** Whether a frame's transaction can write: its access as the frame begins it, a read's read only. */
export const frameWrites = (name: FrameName): boolean => frames[name].access === "readWrite"

/**
 * Whether a call's transaction is sent over two flights (wire/batch.ts runOpened): statements alone in front of it
 * (runAlongside). Every framed call, a write's among them, is one flight, its end with its statements (runEntered).
 */
const twoFlights = (call: Call): boolean => call.kind === "alongside"

/**
 * How a step of the prologue fails: refused for a reason of no fence's, the fence's refusal (the lock's 55P03 or the
 * guard's 55Z02, a migration running; the guard's 55Z01, another snapshot), FATAL, or the connection lost.
 */
export type PrologueFault = "refused" | FenceFault | "fatal" | "lost"

/** The fence's refusal, as the model names it: a migration running or stopped part-way, or another snapshot. */
type FenceFault = "migrating" | "migrated"

/** What the server answers the prologue: both its steps answer, or the first that does not fails as its fault says. */
export type PrologueAnswer =
	| { readonly kind: "answered" }
	| { readonly kind: "fault"; readonly step: FenceStep; readonly fault: PrologueFault }

/** What one step of the prologue answers under `answer`: a step after the one that faults never runs. */
export type StepAnswer = "answered" | PrologueFault

export const stepAnswer = (answer: PrologueAnswer, step: FenceStep): StepAnswer =>
	answer.kind === "fault" && answer.step === step ? answer.fault : "answered"

/** The SQL text a case sends for each of its planned statements. */
export type SqlOf = (planned: Planned) => EmittedText

export type Call =
	| {
			readonly kind: "framed"
			readonly frame: FrameName
			readonly prologue: PrologueAnswer
			readonly statements: ReadonlyArray<Planned>
	  }
	| {
			readonly kind: "alongside"
			readonly frame: AlongsideFrame
			readonly alone: Arr.NonEmptyReadonlyArray<Planned>
			readonly statements: ReadonlyArray<Planned>
	  }

export interface FlightCase {
	readonly call: Call
	readonly begin: "answered" | "refused"
	/**
	 * What the transaction's end answers: it runs (`answered`); the connection is lost before COMMIT runs (`lost`); or
	 * the server refuses it, COMMIT or ROLLBACK (`refused`).
	 */
	readonly end: "answered" | "lost" | "refused"
}

/** Every statement of a call, in the order the flight sends them. */
const plannedOf = (call: Call): ReadonlyArray<Planned> =>
	call.kind === "framed" ? call.statements : [...call.alone, ...call.statements]

/**
 * The statements a call sends, each built once from its planned statement's SQL: a framed call's served, as a Db's
 * call sends them named, an alongside call's one-shot, as admission's. Each stands for its planned statement by the
 * statement it is, so a server answers it and a committed statement reads back as its label by what was sent, never by
 * its text.
 */
export interface CallStatements {
	readonly statements: ReadonlyMap<Planned, BatchStatement>
	readonly planned: ReadonlyMap<FramedStatement, Planned>
}

/** The statements `call` sends, its planned statements' SQL `sqlOf`'s (CallStatements). */
export const callStatements = (call: Call, sqlOf: SqlOf): CallStatements => {
	const built = (planned: Planned): BatchStatement =>
		call.kind === "framed"
			? preparedStatement(prepared({ text: sqlOf(planned), types: [] }), [])
			: oneShotStatement(sqlOf(planned), [])
	const pairs = Arr.map(plannedOf(call), (planned) => [planned, built(planned)] as const)
	return {
		statements: new Map(pairs),
		planned: new Map(Arr.map(pairs, ([planned, statement]) => [statement, planned] as const))
	}
}

/** What a query of a flight is: a statement the call plans, a step of flightPrologue, or a transaction control. */
type QueryRole =
	| { readonly role: "statement"; readonly planned: Planned }
	| { readonly role: "xid" }
	| { readonly role: "prologue"; readonly step: FenceStep }
	| { readonly role: "control"; readonly control: TxControl }

/**
 * The step of `prologue` `query` is, by the statement it is, never by its text: its fence (the lock), sent as the
 * prologue's own statement, or its enter (the guard), a served statement of the prologue's own prepared text, the one
 * Prepared it holds (wire/batch.ts enterOf); none for any other statement.
 */
export const prologueStepOf = (
	prologue: Prologue,
	query: FramedStatement
): Extract<FenceStep, "lock" | "guard"> | undefined =>
	query === prologue.fence
		? "lock"
		: query._tag === "prepared" && query.text === prologue.enter
			? "guard"
			: undefined

/**
 * What `query` is among what the call sends, by the statement it is: one of `sent`'s, a step of flightPrologue
 * (prologueStepOf), or a control; none for a statement the call does not send.
 */
export const roleOf =
	(sent: CallStatements) =>
	(query: WireQuery): QueryRole | undefined => {
		if (query._tag === "control") {
			return { role: "control", control: query.control }
		}
		if (query._tag === "prepared" && query.text === xidRead) {
			return { role: "xid" }
		}
		const planned = sent.planned.get(query)
		if (planned !== undefined) {
			return { role: "statement", planned }
		}
		const step = prologueStepOf(flightPrologue, query)
		return step === undefined ? undefined : { role: "prologue", step }
	}

/** The statement `sent` built for `planned`, or a defect of the case: a statement the call sends that it does not plan. */
const plannedFor = (sent: CallStatements, planned: Planned): BatchStatement => {
	const statement = sent.statements.get(planned)
	if (statement === undefined) {
		throw new Error(`the call plans no statement ${planned.label}`)
	}
	return statement
}
/** What one query of the flight is. */
type Slot =
	| { readonly role: "alone"; readonly planned: Planned }
	| { readonly role: "begin" }
	| { readonly role: "prologue"; readonly step: FenceStep; readonly answer: StepAnswer }
	| { readonly role: "statement"; readonly planned: Planned }
	| { readonly role: "xid" }
	| { readonly role: "end" }

/**
 * The queries the call sends, in order: a framed call with no statement still sends its frame, BEGIN, the prologue and
 * the end, so it meets the fence.
 */
export const layoutOf = (call: Call): Arr.NonEmptyReadonlyArray<Slot> => {
	const statements = Arr.map(call.statements, (planned): Slot => ({ role: "statement", planned }))
	if (call.kind === "alongside") {
		return Arr.appendAll(
			Arr.map(call.alone, (planned): Slot => ({ role: "alone", planned })),
			[{ role: "begin" } satisfies Slot, ...statements, { role: "end" } satisfies Slot]
		)
	}
	return [
		{ role: "begin" },
		{ role: "prologue", step: "lock", answer: stepAnswer(call.prologue, "lock") },
		{ role: "prologue", step: "guard", answer: stepAnswer(call.prologue, "guard") },
		...statements,
		...closingSlots(frames[call.frame]),
		{ role: "end" }
	]
}

/**
 * The queries a framed call's frame sends after its statements and before its end: a committing frame's read of its
 * xid (wire/batch.ts xidStep), none for any other.
 */
const closingSlots = (frame: Transaction): ReadonlyArray<Slot> =>
	frame.access === "readWrite" && frame.end === "COMMIT" ? [{ role: "xid" }] : []

/**
 * BEGIN as PostgreSQL reads it for `frame`: a read READ COMMITTED READ ONLY, a write READ COMMITTED, a single snapshot's
 * REPEATABLE READ.
 */
const beginText = (frame: Transaction): string => {
	if (frame.access === "readOnly") {
		return "BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY"
	}
	switch (frame.snapshot) {
		case "statement":
			return "BEGIN ISOLATION LEVEL READ COMMITTED"
		case "transaction":
			return "BEGIN ISOLATION LEVEL REPEATABLE READ"
	}
}

/**
 * How the flight frames a call, query by query: BEGIN's and the end's texts exactly, each statement as the planned
 * statement it stands for, by its label, and the prologue by what it sets, the call role's name and claims, as its
 * parameters; its text is the adapter's.
 */
export type Framed =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "statement"; readonly label: string }
	| { readonly kind: "prologue"; readonly params: ReadonlyArray<string> }

/** One query of a flight in `frame` ending with `end`, as framingOf states it. */
const framedSlot = (frame: Transaction, end: Transaction["end"], slot: Slot): Framed => {
	switch (slot.role) {
		case "begin":
			return { kind: "text", text: beginText(frame) }
		case "prologue":
			return {
				kind: "prologue",
				params: textsOfParams(
					slot.step === "lock"
						? flightPrologue.fence.params
						: enterOf(scriptedSecret, frames.read).params
				)
			}
		case "end":
			return { kind: "text", text: end }
		case "xid":
			return { kind: "text", text: xidRead.sql }
		case "alone":
		case "statement":
			return { kind: "statement", label: slot.planned.label }
	}
}

/**
 * Each flight of a call as framingOf states it, by whether it sends its transaction's end (sendsEnd) and which end it
 * sends (endOf): a framed call's one flight, a write's COMMIT among it; statements alone in front of a transaction
 * (runAlongside) send theirs and the transaction's BEGIN and statements in a first flight, and its end in a second
 * where it sends it.
 */
export const framingOf = (
	call: Call,
	endSent: boolean,
	end: Transaction["end"]
): ReadonlyArray<ReadonlyArray<Framed>> => {
	const frame = frames[call.frame]
	const framed = Arr.map(layoutOf(call), (slot) => framedSlot(frame, end, slot))
	if (!twoFlights(call)) {
		return [framed]
	}
	const opening = framed.slice(0, -1)
	return endSent ? [opening, framed.slice(-1)] : [opening]
}

/**
 * Whether a call over two flights (twoFlights) was decided by its first flight's answers (runOpened Next `decided`):
 * an answer alone it cannot read or a lost connection, BEGIN refused, or a step of the prologue or a statement refused
 * or its connection lost, after which its second flight carries ROLLBACK alone, whose wait cancels nothing.
 */
const firstDecides = (call: Call, delivered: ReadonlyArray<Delivered | undefined>): boolean => {
	const layout = layoutOf(call)
	return (
		twoFlights(call) &&
		Arr.some(layout.slice(0, layout.length - 1), (slot, index) => {
			const tag = delivered[index]?.answer._tag
			switch (slot.role) {
				case "alone":
					return tag !== "result" && tag !== "refused"
				case "begin":
				case "prologue":
				case "statement":
				case "xid":
					return tag !== "result" && tag !== "unreadable"
				case "end":
					return false
			}
		})
	)
}

/** The delivery that carried the answer at `index`: every query of a completed call has one. */
const ordinalAt = (delivered: ReadonlyArray<Delivered | undefined>, index: number): number => {
	const d = delivered[index]
	if (d === undefined) {
		throw new Error(`the flight completed with no answer delivered at ${index}`)
	}
	return d.ordinal
}

/**
 * The end a call sends: a call over two flights its first flight decided, or whose interruption came while that flight
 * was in flight, rolls back alone (runOpened `ended`); every other its frame's own end.
 */
export const endOf = (
	call: Call,
	delivered: ReadonlyArray<Delivered | undefined>,
	interruption: Interruption
): Transaction["end"] => {
	const lastOfFirst = layoutOf(call).length - 2
	const interruptedFirst =
		interruption.at !== undefined && interruption.at < ordinalAt(delivered, lastOfFirst)
	return twoFlights(call) && (firstDecides(call, delivered) || interruptedFirst)
		? "ROLLBACK"
		: frames[call.frame].end
}

/**
 * Whether a call over two flights sends its transaction's end, from its first flight's answers once it has drained, as
 * runOpened decides it: where the transaction stands open, BEGIN having run and the connection standing, no query of
 * the first flight having failed or ended the session; never where BEGIN did not run, or the first flight ended the
 * session, whose connection's end ended the transaction, since an ended session sends nothing.
 */
const sendsEnd = (call: Call, first: ReadonlyArray<Delivered | undefined>): boolean => {
	/** BEGIN follows the statements alone (layoutOf), and leads a framed call. */
	const begun = first[call.kind === "alongside" ? call.alone.length : 0]?.answer._tag
	return (
		(begun === "result" || begun === "unreadable") &&
		!Arr.some(first, (d) => d?.answer._tag === "failed" || d?.answer._tag === "terminated")
	)
}

/**
 * The end of a transaction a call never sent (sendsEnd): the answer its second flight would have carried, which no
 * server made, read as the lost connection's, and delivered after every answer, so an interruption came before it.
 */
const unsentEnd: Delivered = { answer: { _tag: "failed" }, ordinal: Number.POSITIVE_INFINITY }

/**
 * A call's answers by its layout's positions (layoutOf) over every flight it sent, and whether it sends its
 * transaction's end, as the model decides it: a read's or a rollback's one flight's, its end among them; a call over
 * two flights' (twoFlights) first flight's, then, where it sends its end (sendsEnd, and no interruption cancelled the
 * first), its second's one answer, the end's, and otherwise the end unsent (unsentEnd), which the server never made.
 */
export const callAnswers = (
	call: Call,
	flights: ReadonlyArray<SentFlight>,
	interruption: Interruption
): {
	readonly delivered: ReadonlyArray<Delivered | undefined>
	readonly made: ReadonlyArray<Answer | undefined>
	readonly endSent: boolean
} => {
	const [first, second] = flights
	if (!twoFlights(call) || first === undefined) {
		return { delivered: first?.delivered ?? [], made: first?.made ?? [], endSent: true }
	}
	/**
	 * An interruption before the first flight drained cancels it (wire/batch.ts abandon), and a cancelled flight's
	 * connection is destroyed once it drained, so its end is never sent.
	 */
	const cancelled =
		interruption.at !== undefined &&
		interruption.at < ordinalAt(first.delivered, first.delivered.length - 1)
	const endSent = sendsEnd(call, first.delivered) && !cancelled
	return endSent && second !== undefined
		? {
				delivered: [...first.delivered, ...second.delivered],
				made: [...first.made, ...second.made],
				endSent
			}
		: {
				delivered: [...first.delivered, unsentEnd],
				made: [...first.made, undefined],
				endSent
			}
}

/**
 * A sent query as framingOf states it, by what it is (roleOf): a control's text, a statement as the planned statement
 * it stands for, and the prologue's two statements by their parameters; a query the call does not send is a defect of
 * the run.
 */
export const framedOf =
	(sent: CallStatements): ((query: WireQuery) => Framed) =>
	(query: WireQuery): Framed => {
		const role = roleOf(sent)(query)
		switch (role?.role) {
			case "control":
				return { kind: "text", text: ofControl(servedSession, role.control) }
			case "statement":
				return { kind: "statement", label: role.planned.label }
			case "xid":
				return { kind: "text", text: xidRead.sql }
			case "prologue":
				return {
					kind: "prologue",
					params: textsOfParams(
						query._tag === "control" || query._tag === "copy" ? [] : query.params
					)
				}
			case undefined:
				throw new Error("the flight sends a query its call does not")
		}
	}

/** A failure of the wire as plain data, compared structurally. */
export type Failure =
	| {
			readonly tag: "BatchRefused" | "StaleName"
			readonly index: number
			readonly sqlstate: string
	  }
	| {
			readonly tag: "BeginRefused" | "CommitRefused" | "PrologueRefused" | "RollbackRefused"
			readonly sqlstate: string
	  }
	| { readonly tag: "StaleSnapshot"; readonly reason: FenceFault; readonly sqlstate: string }
	| { readonly tag: "AdviceUnloaded" }
	| { readonly tag: "CommitLost" }
	| { readonly tag: "FlightTimedOut" }
	| { readonly tag: "ConnectionLost"; readonly sqlstate: string | null }
	| { readonly tag: "DriverFailure" }
	| { readonly tag: "UnreadableAnswer"; readonly index: number; readonly fate: TransactionFate }
	| { readonly tag: "InputTooLarge"; readonly statement: number; readonly bytes: number }
	| { readonly tag: "StatementTooLarge"; readonly bytes: number }
	| { readonly tag: "EncodingFailure" }

type AloneResult =
	| { readonly kind: "rows"; readonly rows: Rows }
	| { readonly kind: "refused"; readonly sqlstate: string }

type FramedResult =
	| { readonly kind: "outcomes"; readonly rows: ReadonlyArray<Rows> }
	| { readonly kind: "failure"; readonly failure: Failure }

export type Value =
	| { readonly kind: "outcomes"; readonly rows: ReadonlyArray<Rows> }
	| {
			readonly kind: "alongside"
			readonly alone: ReadonlyArray<AloneResult>
			readonly framed: FramedResult
	  }

type Ending =
	| { readonly kind: "value"; readonly value: Value }
	| { readonly kind: "failure"; readonly failure: Failure }
	| { readonly kind: "interrupted" }

const failureData = (failure: FlightFailure | ConnectionLost | DriverFailure): Failure => {
	switch (failure._tag) {
		case "BatchRefused":
			return { tag: failure._tag, index: failure.index, sqlstate: failure.failure.sqlstate }
		case "BeginRefused":
		case "CommitRefused":
		case "PrologueRefused":
		case "RollbackRefused":
			return { tag: failure._tag, sqlstate: failure.failure.sqlstate }
		case "StaleSnapshot":
			return {
				tag: failure._tag,
				reason: failure.reason._tag === "Migrating" ? "migrating" : "migrated",
				sqlstate: failure.error.sqlstate
			}
		case "CommitLost":
			return { tag: failure._tag }
		case "ConnectionLost":
			return {
				tag: "ConnectionLost",
				sqlstate: failure.ended.by === "server" ? failure.ended.error.sqlstate : null
			}
		case "DriverFailure":
			return { tag: "DriverFailure" }
		case "UnreadableAnswer":
			return { tag: "UnreadableAnswer", index: failure.index, fate: failure.fate }
		case "InputTooLarge": {
			const bound = failure.bound
			return bound.kind === "message"
				? { tag: "InputTooLarge", statement: bound.statement, bytes: bound.bytes }
				: { tag: "InputTooLarge", statement: -1, bytes: -1 }
		}
		case "StatementTooLarge":
			return { tag: "StatementTooLarge", bytes: failure.bytes }
		case "FlightTimedOut":
			return { tag: "FlightTimedOut" }
		case "EncodingFailure":
			return { tag: "EncodingFailure" }
	}
}

const outcomeRows = (outcomes: ReadonlyArray<BatchOutcome>): ReadonlyArray<Rows> =>
	Arr.map(outcomes, (o) => o.rows)

const alongsideValue = (ran: Alongside<undefined, never>): Value => {
	/** The transaction's outcomes over its two flights: the first's, then the second's, which carries its end alone. */
	const framed = Result.flatMap(ran.framed, (opened) =>
		Result.flatMap(opened.made, (made) =>
			Result.map(made.second, (second) => [...opened.first, ...second])
		)
	)
	return {
		kind: "alongside",
		alone: Arr.map(ran.alone, (r): AloneResult =>
			Result.isSuccess(r)
				? { kind: "rows", rows: r.success.rows }
				: { kind: "refused", sqlstate: r.failure.sqlstate }
		),
		framed: Result.isSuccess(framed)
			? { kind: "outcomes", rows: outcomeRows(framed.success) }
			: { kind: "failure", failure: failureData(framed.failure) }
	}
}

/**
 * The call on `session`, a framed one behind `prologue`, its value and failure as plain data. A framed call is a Db's,
 * whose statements a served login sends named; statements alongside a transaction are admission's, sent one-shot.
 */
export const callOf = (
	session: SealedSession,
	call: Call,
	sent: CallStatements,
	prologue: Prologue
): Effect.Effect<Value, Failure> => {
	const frame = frameOf(call.frame, prologue)
	const statement = (planned: Planned): BatchStatement => plannedFor(sent, planned)
	if (call.kind === "framed") {
		return Effect.mapBoth(framedNow(session, frame, Arr.map(call.statements, statement)), {
			onSuccess: (outcomes): Value => ({ kind: "outcomes", rows: outcomeRows(outcomes) }),
			onFailure: failureData
		})
	}
	return Effect.mapBoth(
		runAlongside(
			session,
			Arr.map(call.alone, statement),
			Arr.map(call.statements, statement),
			() => Result.succeed({ statements: [], value: undefined }),
			alongsideTransactions[call.frame]
		),
		{
			onSuccess: alongsideValue,
			onFailure: failureData
		}
	)
}

/** The ending an exit reports: its value, its failure, or the interruption alone. */
const endingOf = (exit: Exit.Exit<Value, Failure>): Ending => {
	if (Exit.isSuccess(exit)) {
		return { kind: "value", value: exit.value }
	}
	const cause = exit.cause
	const failure = Cause.findErrorOption(cause)
	if (Option.isSome(failure)) {
		return { kind: "failure", failure: failure.value }
	}
	if (Cause.hasInterrupts(cause)) {
		return { kind: "interrupted" }
	}
	throw new Error(`the call died: ${failureText(cause)}`)
}

/** What a call left behind, as the model predicts it and as a run observes it. */
export interface Observation {
	readonly ending: Ending
	/** The labels of the statements that committed, in commit order. */
	readonly committed: ReadonlyArray<string>
	readonly retired: boolean
	readonly cancelled: boolean
}

interface Judged {
	readonly ending: Exclude<Ending, { readonly kind: "interrupted" }>
	readonly retired: boolean
}

const fails = (failure: Failure, retired: boolean): Judged => ({
	ending: { kind: "failure", failure },
	retired
})

const succeeds = (value: Value): Judged => ({ ending: { kind: "value", value }, retired: false })

/**
 * A statement alone: its result, its unreadable rows (it committed at its own Sync), its refusal, or a session the
 * server or the transport ended.
 */
const judgeAlone = (answer: Answer): Judged => {
	switch (answer._tag) {
		case "result":
			return succeeds({ kind: "outcomes", rows: [answer.outcome.rows] })
		case "unreadable":
			return fails({ tag: "UnreadableAnswer", index: 0, fate: "committed" }, false)
		case "refused":
			return fails({ tag: "BatchRefused", index: 0, sqlstate: answer.error.sqlstate }, false)
		case "terminated":
			return fails({ tag: "ConnectionLost", sqlstate: answer.error.sqlstate }, true)
		case "failed":
		case "encoding":
			return fails({ tag: "ConnectionLost", sqlstate: null }, true)
	}
}

/**
 * What a transaction did, from BEGIN's, its statements' and its end's answers: BEGIN refused, so none ran; a statement
 * refused, so it aborted; its end's answer once every statement ran, readably or not; unknown once an answer that would
 * say failed to come.
 */
const fateOf = (begin: Answer, statements: ReadonlyArray<Answer>, end: Answer): TransactionFate => {
	switch (begin._tag) {
		case "refused":
		case "terminated":
		case "encoding":
			return "noTransaction"
		case "failed":
			return "unknown"
		case "result":
		case "unreadable":
			break
	}
	for (const answer of statements) {
		switch (answer._tag) {
			case "refused":
			case "terminated":
			case "encoding":
				return "aborted"
			case "failed":
				return "unknown"
			case "result":
			case "unreadable":
				break
		}
	}
	switch (end._tag) {
		case "result":
			return end.outcome.command === "COMMIT" ? "committed" : "rolledBack"
		case "unreadable":
			return end.command === "COMMIT" ? "committed" : "rolledBack"
		case "refused":
		case "encoding":
			return "rolledBack"
		case "terminated":
		case "failed":
			return "unknown"
	}
}

/**
 * Why the fence refused a prologue step, by the SQLSTATE it answered: the lock's 55P03 and the guard's 55Z02, a
 * migration running; the guard's 55Z01, another snapshot; undefined for any other refusal (docs/operations.md
 * "Deploying").
 */
const fenceOf = (step: FenceStep, sqlstate: string): FenceFault | undefined => {
	switch (step) {
		case "lock":
			return sqlstate === lockNotAvailable ? "migrating" : undefined
		case "guard":
			return sqlstate === guardMigrating
				? "migrating"
				: sqlstate === guardMigrated
					? "migrated"
					: undefined
	}
}

/**
 * A transaction from BEGIN's, its prologue's (none for the login's), its statements', its frame's closing queries'
 * (closingSlots, each refused as COMMIT's checks are, wire/batch.ts failureAt) and its end's answers: the first query
 * answered neither with a result nor with an unreadable one decides; once none did, a statement's unreadable rows are
 * UnreadableAnswer at the first.
 */
const judgeTransaction = (
	begin: Answer,
	prologue: ReadonlyArray<{ readonly step: FenceStep; readonly answer: Answer }>,
	statements: ReadonlyArray<Answer>,
	closing: ReadonlyArray<Answer>,
	end: Answer,
	frame: Transaction,
	commitSent: boolean
): { readonly result: FramedResult; readonly retired: boolean } => {
	/**
	 * Only a write's COMMIT may leave its commit unknown (`commitSent`, endOf): it rides the write's one flight, so once
	 * that flight was sent, any loss before a refusal decided is CommitLost; a read's or a rollback's end commits no
	 * write.
	 */
	const commits = frame.access === "readWrite" && commitSent
	const failure = (f: Failure, retired: boolean) => ({
		result: { kind: "failure", failure: f } as const,
		retired
	})
	const lostQuery = (sqlstate: string | null) => failure({ tag: "ConnectionLost", sqlstate }, true)
	const lost = () => (commits ? failure({ tag: "CommitLost" }, true) : lostQuery(null))
	/**
	 * Once COMMIT was sent, the first answer that decides, wherever it lands, says whether the transaction may have
	 * committed: a failed connection, a FATAL, or a class 08 report (a router's word on a link it lost) is CommitLost,
	 * since a router answers for queries the server may have run.
	 */
	const deciding = Arr.findFirst(
		[begin, ...Arr.map(prologue, (p) => p.answer), ...statements, ...closing, end],
		(a): a is Exclude<Answer, { readonly _tag: "result" | "unreadable" }> =>
			a._tag !== "result" && a._tag !== "unreadable"
	)
	if (
		commits &&
		Option.isSome(deciding) &&
		deciding.value._tag !== "encoding" &&
		(deciding.value._tag !== "refused" || Str.startsWith("08")(deciding.value.error.sqlstate))
	) {
		return failure({ tag: "CommitLost" }, true)
	}
	switch (begin._tag) {
		case "result":
		case "unreadable":
			break
		case "refused":
			return failure({ tag: "BeginRefused", sqlstate: begin.error.sqlstate }, true)
		case "terminated":
			return lostQuery(begin.error.sqlstate)
		case "failed":
			return lost()
		case "encoding":
			return failure({ tag: "EncodingFailure" }, false)
	}
	for (const { step, answer } of prologue) {
		switch (answer._tag) {
			case "result":
			case "unreadable":
				continue
			case "refused": {
				const sqlstate = answer.error.sqlstate
				const reason = fenceOf(step, sqlstate)
				return failure(
					reason === undefined
						? { tag: "PrologueRefused", sqlstate }
						: { tag: "StaleSnapshot", reason, sqlstate },
					false
				)
			}
			case "terminated":
				return lostQuery(answer.error.sqlstate)
			case "failed":
				return lost()
			case "encoding":
				return failure({ tag: "EncodingFailure" }, false)
		}
	}
	const rows: Array<Rows> = []
	/** The statements that ran and answered rows the client cannot read, in order. */
	const unreadable: Array<number> = []
	for (const [index, answer] of statements.entries()) {
		switch (answer._tag) {
			case "result":
				rows.push(answer.outcome.rows)
				break
			case "unreadable":
				unreadable.push(index)
				break
			case "refused":
				return failure({ tag: "BatchRefused", index, sqlstate: answer.error.sqlstate }, false)
			case "terminated":
				return lostQuery(answer.error.sqlstate)
			case "failed":
				return lost()
			case "encoding":
				return failure({ tag: "EncodingFailure" }, false)
		}
	}
	for (const answer of closing) {
		switch (answer._tag) {
			case "result":
			case "unreadable":
				continue
			case "refused":
				return failure({ tag: "CommitRefused", sqlstate: answer.error.sqlstate }, false)
			case "terminated":
				return lostQuery(answer.error.sqlstate)
			case "failed":
				return lost()
			case "encoding":
				return failure({ tag: "EncodingFailure" }, false)
		}
	}
	/** Nothing decided: the statements' rows, or the first unreadable statement with what the transaction did. */
	const undecided = () => {
		const [first] = unreadable
		return first === undefined
			? { result: { kind: "outcomes", rows } as const, retired: false }
			: failure(
					{ tag: "UnreadableAnswer", index: first, fate: fateOf(begin, statements, end) },
					false
				)
	}
	switch (end._tag) {
		case "result":
			return !commits || end.outcome.command === "COMMIT"
				? undecided()
				: failure({ tag: "CommitLost" }, true)
		case "unreadable":
			return commits ? failure({ tag: "CommitLost" }, true) : undecided()
		case "refused":
			return frame.end === "COMMIT"
				? failure({ tag: "CommitRefused", sqlstate: end.error.sqlstate }, false)
				: failure({ tag: "RollbackRefused", sqlstate: end.error.sqlstate }, false)
		case "terminated":
			return commits ? failure({ tag: "CommitLost" }, true) : lostQuery(end.error.sqlstate)
		case "failed":
			return lost()
		case "encoding":
			return failure({ tag: "EncodingFailure" }, false)
	}
}

/**
 * Where an interruption came: none, or before the completed call; while a statement the call waits for was in flight
 * (a statement alone, a framed call's last statement or BEGIN when it has none, or for a call over two flights,
 * statements alone in front of a transaction, both its flights, or its first alone where that decided the call); while
 * a framed call awaited COMMIT's answer, every statement answered; or while the flight drained after a refusal decided
 * it.
 */
export type InterruptionPoint = "none" | "in flight" | "awaiting COMMIT" | "draining"

export const interruptionPoint = (
	call: Call,
	delivered: ReadonlyArray<Delivered | undefined>,
	interruption: Interruption
): InterruptionPoint => {
	const at = interruption.at
	if (at === undefined) {
		return "none"
	}
	const layout = layoutOf(call)
	const beginAt = Arr.findFirstIndex(layout, (slot) => slot.role === "begin")
	const endAt = layout.length - 1
	/** A framed call waits on its last statement, the frame's closing queries (closingSlots) behind it never awaited. */
	const lastStatementAt = endAt - 1 - closingSlots(frames[call.frame]).length
	/** A call over two flights waits on its first flight, and its second, whose end it sends, unless the first decided. */
	const awaited = twoFlights(call)
		? firstDecides(call, delivered)
			? endAt - 1
			: endAt
		: Option.isNone(beginAt)
			? 0
			: lastStatementAt
	if (at < ordinalAt(delivered, awaited)) {
		return "in flight"
	}
	const statementsAnswered = Arr.every(layout, (slot, index) => {
		const tag = delivered[index]?.answer._tag
		return slot.role === "end" || tag === "result" || tag === "unreadable"
	})
	return !twoFlights(call) && frames[call.frame].end === "COMMIT" && statementsAnswered
		? "awaiting COMMIT"
		: "draining"
}

/**
 * What the fuzzers note of a run: how it ended, its retirement, where the interruption came, the call's form, and what
 * its flight met.
 */
export type FlightFeature =
	| "ending value"
	| "ending interrupted"
	| `ending ${Failure["tag"]}`
	| "retired"
	| `interrupted ${Exclude<InterruptionPoint, "none">}`
	| `call ${Call["kind"]} ${FrameName}`
	| "cancel sent"
	| "committed after an interruption"
	| "drained by its destruction"
	| "blocked without an interruption"
	| "begin refused"
	| `prologue ${FenceStep} ${PrologueFault}`
	| "statement refused"

/**
 * Flights as values, and the domain they keep (packages/grizzle/src/adapter/wire/batch.ts; docs/errors-and-concurrency.md "Errors and outcomes" and "Transactions and concurrency"), as a
 * model the unit fuzzer (test/unit/adapter/batch.test.ts) and the server check (test/pg/adapter/flight.test.ts) share.
 *
 * A case is a call and what the server does with each statement of it: a Db's flight framed as a read, a write or an
 * EXPLAIN's rollback (runFramed), whose prologue takes on the Db's role right after BEGIN, or the login's statements
 * alone in front of a transaction (runAlongside, admission's form), which has no prologue; each statement answers rows,
 * rows that doom the transaction at COMMIT, a row with a NULL cell, a refusal, a FATAL report or a lost connection, or
 * runs until a CancelRequest (a hold, or one that finishes late), or, on a server no CancelRequest reaches, until the
 * connection is destroyed (stuck); BEGIN
 * may be refused, the prologue may be refused, answer FATAL or lose the connection, and the connection may be lost
 * before COMMIT runs.
 *
 * The model reads what the server answered, query by query, and when the interruption came, and says what the call
 * must report. Without an interruption, the first query of the transaction the server answered neither with a result
 * nor with an unreadable one decides: a refused statement is BatchRefused at its index among the caller's statements
 * and nothing commits; a prologue step the fence refuses is StaleSnapshot and one refused otherwise PrologueRefused,
 * nothing ran and the session stays; a refused BEGIN is
 * ConnectionLost and retires the session; a refusal at COMMIT is CommitRefused; a lost connection or a FATAL report
 * retires the session, as CommitLost once COMMIT was sent and no refusal decided the transaction first, and still
 * retires it when a refusal decided before the connection ended; a statement alone meets no COMMIT. A statement that
 * ran and answered a NULL cell decides nothing: once nothing else decided, the call is UnreadableAnswer at the first
 * such statement, with what its transaction did. With an interruption:
 *
 * - the exit is the interruption exactly when the call had not completed when it came;
 * - the session is retired as interrupted and sends CancelRequests, round after round, exactly when a statement the call
 *   waits for was still in flight, and keeps its connection until the server has ended the flight, which runs the rest
 *   of the flight past the statement a CancelRequest stopped; otherwise it is retired only as the answers say;
 * - a statement on a server no CancelRequest reaches (stuck) is severed: the connection is destroyed at the round
 *   whose request was unreached, and the exit is the interruption, the outcome unknown;
 * - what commits is all of a transaction or none of it, as the server's answer to COMMIT says, whatever the
 *   interruption: an answer the destroyed connection never delivered is still what the server did;
 * - the server ends idle, and a session not retired ends healthy, with nothing owed.
 *
 * The model's observation of a run: the case, the answers the client was delivered by pipeline position (every one,
 * since a call completes only once its flight drains), the answers the server made, which a severed connection never
 * delivered, and when the interruption came.
 */
export const expected = (
	c: FlightCase,
	delivered: ReadonlyArray<Delivered | undefined>,
	made: ReadonlyArray<Answer | undefined>,
	interruption: Interruption,
	endSent: boolean
): Observation => {
	const layout = layoutOf(c.call)
	const at = (index: number): Delivered => {
		const d = delivered[index]
		if (d === undefined) {
			throw new Error(`the flight completed with no answer delivered at ${index}`)
		}
		return d
	}
	const answers = Arr.map(layout, (_slot, index) => at(index).answer)
	const frame = frames[c.call.frame]
	const beginAt = Arr.findFirstIndex(layout, (slot) => slot.role === "begin")
	const endAt = layout.length - 1
	/** The flight lost its connection: a query it sent failed, or the server ended the session. */
	const lostConnection = Arr.some(
		endSent ? answers : answers.slice(0, -1),
		(a) => a._tag === "failed" || a._tag === "terminated"
	)
	/** The ending and the retirement the answers alone decide. */
	const judged = ((): Judged => {
		const first = Arr.headNonEmpty(answers)
		if (Option.isNone(beginAt)) {
			return judgeAlone(first)
		}
		const begin = answers[beginAt.value]
		const end = answers[endAt]
		if (begin === undefined || end === undefined) {
			throw new Error("a transaction's flight has its BEGIN and its end")
		}
		/** A framed call's prologue, its two steps, follows BEGIN; the login's transaction has none. */
		const prologue = Arr.flatMap(layout, (slot, index) => {
			const answer = answers[index]
			return slot.role === "prologue" && answer !== undefined ? [{ step: slot.step, answer }] : []
		})
		const firstStatement = beginAt.value + 1 + prologue.length
		const closingAt = endAt - closingSlots(frame).length
		const transaction = judgeTransaction(
			begin,
			prologue,
			answers.slice(firstStatement, closingAt),
			answers.slice(closingAt, endAt),
			end,
			frame,
			endSent && endOf(c.call, delivered, interruption) === "COMMIT"
		)
		const framed = transaction.result
		if (c.call.kind === "framed") {
			return framed.kind === "outcomes"
				? { ending: { kind: "value", value: framed }, retired: transaction.retired }
				: { ending: framed, retired: transaction.retired }
		}
		const alone: Array<AloneResult> = []
		for (const answer of answers.slice(0, beginAt.value)) {
			switch (answer._tag) {
				case "result":
					alone.push({ kind: "rows", rows: answer.outcome.rows })
					break
				case "refused":
					alone.push({ kind: "refused", sqlstate: answer.error.sqlstate })
					break
				case "terminated":
					return fails({ tag: "ConnectionLost", sqlstate: answer.error.sqlstate }, true)
				case "unreadable":
					return fails(
						lostConnection ? { tag: "ConnectionLost", sqlstate: null } : { tag: "DriverFailure" },
						true
					)
				case "failed":
				case "encoding":
					return fails({ tag: "ConnectionLost", sqlstate: null }, true)
			}
		}
		if (
			framed.kind === "failure" &&
			(framed.failure.tag === "ConnectionLost" || framed.failure.tag === "DriverFailure")
		) {
			return { ending: framed, retired: transaction.retired }
		}
		return {
			ending: { kind: "value", value: { kind: "alongside", alone, framed } },
			retired: transaction.retired
		}
	})()
	/** The answers' own retirement stands first; a lost connection retires the session whatever decided. */
	const retired: boolean = judged.retired || lostConnection

	/** The query ran on the server: it made a result, readable or not, whether or not the client read it. */
	const serverRanAt = (index: number): boolean => {
		const tag = made[index]?._tag
		return tag === "result" || tag === "unreadable"
	}
	/**
	 * What committed, as the server made it: each statement alone that ran; a transaction's statements all at once when
	 * COMMIT answered COMMIT; and, when BEGIN was refused, each of its statements that ran, on its own.
	 */
	const closing = made[endAt]
	const transactionCommitted =
		frame.end === "COMMIT" && closing?._tag === "result" && closing.outcome.command === "COMMIT"
	const committed = Arr.flatMap(layout, (slot, index): ReadonlyArray<string> => {
		if (
			slot.role === "begin" ||
			slot.role === "prologue" ||
			slot.role === "xid" ||
			slot.role === "end" ||
			!serverRanAt(index)
		) {
			return []
		}
		if (
			slot.role === "alone" ||
			Option.isNone(beginAt) ||
			!serverRanAt(beginAt.value) ||
			transactionCommitted
		) {
			return [slot.planned.label]
		}
		return []
	})

	const point = interruptionPoint(c.call, delivered, interruption)
	if (point === "none" || interruption.at === undefined) {
		return { ending: judged.ending, committed, retired, cancelled: false }
	}
	const inFlight = point === "in flight"
	return {
		ending: { kind: "interrupted" },
		committed,
		retired: inFlight || retired,
		cancelled: inFlight
	}
}

/** The observation of a run of a call over its session. */
export const observed = (
	exit: Exit.Exit<Value, Failure>,
	committed: ReadonlyArray<string>,
	retired: boolean,
	cancels: number
): Observation => ({
	ending: endingOf(exit),
	committed,
	retired,
	cancelled: cancels > 0
})

/** The SQLSTATEs a drawn refusal carries: none a stale name, none that ends the session. */
export const refusalStates = ["23505", "23000", "40P01", "22012", "42501", "40Z01"] as const

/** The SQLSTATEs of a FATAL report: an administrator's shutdown or a crash's. */
export const fatalStates = ["57P01", "57P02"] as const

/** The SQLSTATE of a refused BEGIN: a read-only server refusing a transaction that may write. */
export const beginRefusal = "25006"

/** The SQLSTATE of a refused end, COMMIT's or ROLLBACK's: the transaction is in a state that admits neither. */
export const endRefusal = "25000"

/** What a refused prologue answers: the role is no role the session may take on. */
export const prologueRefusal = "22023"

/** The fence's refusals: the lock's NOWAIT, the guard's unfinished folder, and the guard's other snapshot. */
const lockNotAvailable = "55P03"
const guardMigrating = "55Z02"
const guardMigrated = "55Z01"

/** The SQLSTATE a prologue step answers for a fence's fault. */
export const fenceRefusal = (step: FenceStep, fault: FenceFault): string =>
	step === "lock" ? lockNotAvailable : fault === "migrating" ? guardMigrating : guardMigrated
