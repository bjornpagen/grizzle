/**
 * The runner of a load (engine load/types.ts, load/apply.ts): the installation's owner's session (LoadSession, minted
 * only by `openLoad`, the migration identity's connection) and `apply`, which carries a loaded member's documents into
 * the store in applies, each one transaction of the passes load/apply.ts orders, sent over Session.send.
 *
 * - Ingest. Each document is a call of the loaded member, its facts and its parameters, bound on the host as its call
 *   would be (engine load/ingest.ts bindDocument): a document its binding refuses (a same-key conflict among its facts,
 *   a value its types refuse, parameters it does not declare) is refused at its ordinal before any SQL, as a call of it
 *   would be.
 * - Cut. The documents bound and not refused are cut into applies by bytes (size.ts `cut`), each the longest
 *   run the login's SLA carries at the pace the session's last apply measured; an apply ends early where the server's
 *   cut finds two of its documents writing one key of a mutable or upkeep unit (ApplyOutcome `ended`), the rest the
 *   next apply's.
 * - Flights. An apply is the passes of load/apply.ts, each a flight of one write, each session table its statements
 *   name made by its session once, before the first flight that names it (wire/session.ts `ahead`): `opening` (BEGIN, the admission, the COPYs, the owner-apply mark, the borrow, the claims, the cut,
 *   which deletes the stages' rows of the documents from the one it answers on, and the guards); `writing` over the
 *   documents before the least a guard answered (a savepoint, the strata, the refills, the checks); where a check
 *   answers a document, `prefix` (back to the savepoint, the documents from it dropped, the writes again); then
 *   `closing` (COMMIT), or, where a guard or check answered a document, `refusedClosing` (COMMIT of the documents
 *   before it). The apply runs as the installation's owner logged in as itself (openLoad), the mark's setting local to
 *   its transaction.
 * - Outcome. Each document's verdict (LoadOutcome): stored; refused, by the host or by a guard or check; or skipped,
 *   where it writes a key of a mutable or upkeep unit a document refused before it writes (loop.ts), as the per-call
 *   loader leaves a refused unit's later documents. A refusal ends no load: the apply that refused a document commits
 *   the documents of it before it, and the documents after it are the next apply's. A set check's refusal is decided
 *   by the document's own call, a transaction of its own after the documents before it committed (calledRefusal), its
 *   first refused statement classified as the served call's. Each apply is reported (LoadApplyReport): its documents,
 *   how it ended, and its phases' milliseconds.
 * - Failure. A statement the server refuses inside an apply (a native constraint the guards did not hold, a lock, a
 *   timeout) fails the apply whole (LoadFailed), its transaction rolled back; a session lost mid-apply fails it
 *   (LoadLost), a COMMIT in flight's fate unknown. Either way no document of that apply is reported stored, and the
 *   failure carries the outcome answered before it (`answered`).
 *
 * @module
 */
import { Array as Arr, Brand, Clock, Data, Effect, Ref, Result, type Scope } from "effect"
import { installedEntry, type WriteEntry } from "#adapter/apply/entry.ts"
import { readBacks } from "#adapter/apply/readback.ts"
import {
	classifiedFailure,
	encodedInputs,
	hostRejection,
	inputApplyError,
	refusalOf,
	statementOrigin,
	witnessContext
} from "#adapter/apply/run.ts"
import type { MigrationConnection } from "#adapter/connection/config.ts"
import {
	attestedFacts,
	type Claims,
	claimsOf,
	contextOver,
	noExpiry,
	noFacts
} from "#adapter/db/claims.ts"
import { toResult } from "#adapter/engine.ts"
import { type ApplyError, ExecutionFailure } from "#adapter/errors/execution.ts"
import {
	type AttestationRefused,
	CallInputRefused,
	type DbConfigRefused,
	factsBound,
	InputTooLarge,
	type ServerError,
	stageBound
} from "#adapter/errors/failures.ts"
import {
	type FactsOf,
	type IngestStart,
	type LoadBindRefusal,
	type LoadForm,
	loadForm
} from "#adapter/load/bind.ts"
import { type IngestExit, type IngestPool, ingestPool } from "#adapter/load/ingest-pool.ts"
import { loadLoop, type Reach, type Verdict } from "#adapter/load/loop.ts"
import {
	applyBytes,
	type ApplyBudget,
	type ApplyBytes,
	type LoadLocksShort,
	locksFit,
	type Pace,
	paceOf,
	unmeasured
} from "#adapter/load/size.ts"
import type { ConnectRefused, MigrateError } from "#adapter/migrate/errors.ts"
import { connectMigration } from "#adapter/migrate/session.ts"
import { readParams } from "#adapter/reader/params.ts"
import { paramCodecs } from "#adapter/reader/relations.ts"
import { installedRoleOf } from "#adapter/served/load.ts"
import {
	copyStatement,
	enterOf,
	immediateQueries,
	oneShotStatement,
	type SessionTable,
	preparedStatement,
	prologueOf,
	sessionStatement,
	writeFrame,
	writeImmediate
} from "#adapter/wire/batch.ts"
import {
	type Answer,
	type Session,
	type SessionSecret,
	sessionSecret,
	type WireQuery
} from "#adapter/wire/session.ts"
import { servedWitness } from "#adapter/witness/index.ts"
import { type KeyLaws, noLevelAbove } from "#adapter/witness/keylaw.ts"
import type { OutputRows } from "#compiler/plan/common.ts"
import {
	type ApplyStep,
	type BoundDocument,
	closing,
	type CutKey,
	copyStages,
	type DocOrdinal,
	docOrdinal,
	type EmittedText,
	EncodingFailure,
	opening,
	prefix,
	refusedClosing,
	type Answers,
	type Refusal as LoadRefusal,
	refusalColumns,
	type ServedLoad,
	type ServedCheck,
	type ServedLoadForm,
	type ServedLoadStage,
	type ServedLoadRefill,
	type ServedLoadStatement,
	writing
} from "#compiler/plan/load.ts"
import { C, emitCatalog } from "#compiler/plan/migrate.ts"
import {
	defect,
	defined,
	rosterCodebook,
	codeNames,
	memberFactsOf,
	type DerivedBytes,
	derivedFit,
	type RoleSpace,
	textParam
} from "#compiler/plan/runtime.ts"

/**
 * The installation's owner's session a load runs on (`openLoad`): the migration identity's own connection, logged in as
 * the owner itself, outside any pool, which only `openLoad` opens, so no login's Db runs a load.
 *
 * It sends grizzle's compiled statements alone, so no login-controlled code ever runs under the owner's session (the
 * owner-apply no-op's premise: the installation's captures, guards, probes and judge yield to a session that is the
 * owner and set the apply's mark, and a login can make both true only by having the owner run its code): the texts of
 * the load file a load applies (ServedLoad, every one of them printed by grizzle's compile, EmittedText), the catalog
 * read of its open, the session's controls, and its documents' rows as COPY data, never as text of a statement. The
 * handle is opaque: it holds no method, field or wire of the session, and `apply` takes no SQL: its documents are
 * texts a facts module reads on the host into typed facts, which bind as parameters and COPY rows, and its claims are
 * typed values bound as parameters, never interpolated (test/types/api/load-session.ts holds the type to it).
 *
 * Its boundary is the load file's type: a ServedLoad is what loadFile decodes of a committed file, its texts grizzle's
 * EmittedText, a brand only a cast forges, and its fingerprint is held to the installation's snapshot by its admission
 * before anything of an apply runs. A caller who forges one holds the owner's credential already, which runs any
 * statement it likes, so the forgery grants nothing the handle withholds.
 */
export type LoadSession = Brand.Branded<object, "LoadSession">

/** What a LoadSession holds, its module's alone (`states`). */
interface LoadState {
	readonly session: Session
	/** The server's max_locks_per_transaction, read once at its open. */
	readonly maxLocksPerTransaction: number
	/** The pace its last apply measured (size.ts Pace), which sizes its next. */
	readonly pace: Ref.Ref<Pace>
	/** The installation's role space, its connection's (MigrationConnection `roles`), which names the roles a replay enters. */
	readonly roles: RoleSpace
	/** The machine its ingest runs on, its caller's (LoadMachine). */
	readonly machine: LoadMachine
	/** The ingest pool it holds (HeldPool): started at its first apply, reused by every apply after of the same start. */
	readonly pool: Ref.Ref<HeldPool>
}

/**
 * A LoadSession's ingest pool: none yet, or held for the start it was given (`start`: its load file's fingerprint and
 * member, the contexts its claims hold and its facts module's specifier, what its children loaded), so an apply of the
 * same start binds on the children its session started, with no child spawned and no load file decoded again, and an
 * apply of another start ends it and starts its own.
 */
type HeldPool =
	| { readonly kind: "none" }
	| { readonly kind: "held"; readonly start: string; readonly pool: IngestPool<LoadBindRefusal> }

/** What tells two starts of a pool apart: the load file's fingerprint and member, the contexts, the facts module. */
const startKey = (start: IngestStart): string =>
	Arr.join(
		[start.load.fingerprint, start.load.member, Arr.join(start.present, ","), start.facts],
		"\n"
	)

/**
 * The machine a load's ingest runs on, its caller's to state (cli/machine.ts loadMachine reads it, as the command line
 * and a deploying program do): the processors its ingest children may take, the memory they may hold between them in
 * bytes, and the exec arguments each child is forked with beside its heap bound (ingest-pool.ts IngestRoom).
 */
export interface LoadMachine {
	readonly processors: number
	readonly memoryBytes: number
	readonly execArgv: ReadonlyArray<string>
}

/** The one minting of a LoadSession, `openLoad`'s. */
const loadSession = Brand.nominal<LoadSession>()

/** Each LoadSession's state, by the handle `openLoad` minted. */
const states = new WeakMap<LoadSession, LoadState>()

/** The state of a LoadSession `openLoad` opened. */
const stateOf = (handle: LoadSession): LoadState =>
	defined(states.get(handle), "a LoadSession openLoad opened")

/**
 * Why a load stopped with an apply in flight: `failed`, the server refused a statement of it (`step`, the pass step it
 * was, and its refusal), the apply's transaction rolled back; `lost`, the session failed with the apply in flight, a
 * COMMIT it carried committed or not. `answered`, what the load answered before the apply (LoadOutcome).
 */
export class LoadFailed extends Data.TaggedError("LoadFailed")<{
	readonly answered: LoadOutcome
	readonly step: Sent["step"]
	readonly error: ServerError
}> {
	override get message(): string {
		return `a load's apply failed at its ${this.step} (${this.error.message}): it rolled back, and the ${this.answered.verdicts.length} documents before it are answered`
	}
}

/**
 * A load file compiled under another snapshot than its installation is at: the apply's admission (ServedLoad `admit`)
 * refused it before anything of it ran. `answered`, what the load answered before the apply (LoadOutcome).
 */
export class LoadStale extends Data.TaggedError("LoadStale")<{
	readonly answered: LoadOutcome
	readonly error: ServerError
}> {
	override get message(): string {
		return `a load file compiled under another snapshot than its installation is at (${this.error.message}): run grizzle generate, then load again; the ${this.answered.verdicts.length} documents before it are answered`
	}
}

/**
 * A child process of the load's ingest pool ended while it bound documents (ingest-pool.ts IngestDied: its exit code, or
 * the signal that ended it, an out-of-memory kill among them): the load ends at once, no child replaced and no run
 * retried. `answered`, what the load answered before the first document it had yet to answer (LoadOutcome).
 */
export class LoadIngestDied extends Data.TaggedError("LoadIngestDied")<{
	readonly answered: LoadOutcome
	readonly exit: IngestExit
}> {
	override get message(): string {
		const how = this.exit.kind === "code" ? `with code ${this.exit.code}` : `by ${this.exit.signal}`
		return `a child process of the load's ingest ended ${how} while it bound documents: the load stopped, and the ${this.answered.verdicts.length} documents before them are answered`
	}
}

/**
 * A defect of grizzle's in a load, the apply rolled back: a set check refused `document`, whose own call, replayed as
 * its own transaction (calledRefusal), the server refused nothing of, the check wrong about it. Report it.
 */
export class LoadDefect extends Data.TaggedError("LoadDefect")<{
	readonly document: DocOrdinal
}> {
	override get message(): string {
		return `a load's set check refused document ${this.document}, whose own call the server refuses nothing of: a defect of grizzle's check, report it`
	}
}

/** What a statement of a load the server refused fails the load with: an admission's refusal the load file stale
 * (LoadStale); any other the apply failed whole (LoadFailed). */
const refusedStatement = (
	sent: Sent,
	error: ServerError,
	answered: LoadOutcome
): LoadFailed | LoadStale =>
	sent.step === "admit"
		? new LoadStale({ answered, error })
		: new LoadFailed({ answered, step: sent.step, error })

/** The load's session failed with an apply in flight (LoadFailed's doc). */
export class LoadLost extends Data.TaggedError("LoadLost")<{
	readonly answered: LoadOutcome
	readonly committing: boolean
}> {
	override get message(): string {
		return this.committing
			? `a load's session was lost while its apply's COMMIT was in flight: the ${this.answered.verdicts.length} documents before it are answered, and whether it committed is unknown`
			: `a load's session was lost mid-apply: it rolled back, and the ${this.answered.verdicts.length} documents before it are answered`
	}
}

/**
 * What a load answers of one document (loop.ts Verdict): stored; refused, `refusal` the very error a served call of it
 * fails with (apply/run.ts ApplyError), its binding's refusal of its input or its facts' same-key conflict, or the
 * server's refusal of its own call, replayed and classified by the served path's classifier; or skipped, never applied,
 * because it writes a key of a mutable or upkeep unit that a document refused before it writes (`by`, that document), as
 * the per-call loader leaves a refused unit's later documents.
 */
export type LoadVerdict =
	| { readonly kind: "stored" }
	| { readonly kind: "refused"; readonly refusal: ApplyError }
	| { readonly kind: "skipped"; readonly by: DocOrdinal }

/**
 * How one apply ended: its run held the input's last document (`input`); the server's cut ended it before `at`, the
 * next apply's first (`cut`); its bytes cut it (`sized`); it refused `at`, the documents of it before `at` stored
 * (`refused`); or a map of its change passed jsonb's bound at `at` though no document's share did, so it rolled back
 * whole and the next apply is its documents before `at` (`recut`).
 */
export type LoadApplyEnd =
	| { readonly kind: "input" }
	| { readonly kind: "cut"; readonly at: DocOrdinal }
	| { readonly kind: "sized" }
	| { readonly kind: "refused"; readonly at: DocOrdinal }
	| { readonly kind: "recut"; readonly at: DocOrdinal }

/**
 * One apply of a load: its first document, how many documents its run held, how it ended, and its milliseconds: binding
 * its documents on the ingest pool since the apply before it (`bind`), its opening, its writing, its COMMIT (the
 * prefix's, where it refused one) and, where it refused one, that document's own call replayed (`replay`).
 */
export interface LoadApplyReport {
	readonly first: DocOrdinal
	readonly documents: number
	readonly end: LoadApplyEnd
	readonly millis: {
		readonly bind: number
		readonly opening: number
		readonly writing: number
		readonly commit: number
		readonly replay: number
	}
}

/**
 * What a load did: every document's verdict, in order (`verdicts`), and each apply it ran (`applies`). A refusal ends no
 * load: the documents after it are applied, but those writing a refused document's unit skipped.
 */
export interface LoadOutcome {
	readonly verdicts: ReadonlyArray<LoadVerdict>
	readonly applies: ReadonlyArray<LoadApplyReport>
}

/** What a load answered before its first document: nothing, the outcome a failure before any apply reports. */
const noneAnswered: LoadOutcome = { verdicts: [], applies: [] }

/** The server's max_locks_per_transaction, read once at a load session's open. */
const maxLocksRead = emitCatalog(
	C.query(
		[
			C.asText(
				C.scalar(
					C.query(
						[C.from("pg_settings", "s").col("setting")],
						[C.from("pg_settings", "s").item],
						[C.eq(C.from("pg_settings", "s").col("name"), C.text("max_locks_per_transaction"))]
					)
				)
			)
		],
		[],
		[]
	)
)

/** What the session sends: a step's text, and whether its answer is read (a guard's, a check's, the cut's rows). */
interface Sent {
	readonly query: WireQuery
	readonly step:
		| ApplyStep<unknown, unknown, unknown, unknown, unknown>["kind"]
		| "open"
		| "admit"
		| "create"
		| "call"
	readonly read:
		| { readonly kind: "none" }
		| { readonly kind: "cut" }
		| { readonly kind: "measure" }
		| { readonly kind: "refusals"; readonly answers: Answers }
		| { readonly kind: "secret" }
}

const unread: Sent["read"] = { kind: "none" }

/** What one flight answered, each query by its index, or where the session failed. */
type Answered = { readonly kind: "answered"; readonly answers: ReadonlyArray<Answer> }

/** Sends `queries` as one flight of one write, and waits for every answer (Session.send); an interruption destroys
 * the session, whose transaction the server rolls back as its backend exits. */
const flight = (session: Session, queries: ReadonlyArray<WireQuery>): Effect.Effect<Answered> =>
	Effect.callback<Answered>((resume) => {
		const answers: Array<Answer> = Arr.map(queries, (): Answer => ({ _tag: "failed" }))
		session.send(
			queries,
			(index, answer) => {
				answers[index] = answer
			},
			() => {
				resume(Effect.succeed({ kind: "answered", answers }))
			},
			() => undefined,
			() => undefined
		)
		return Effect.sync(() => {
			session.destroy()
		})
	})

/** The first query of a flight the server did not answer with a result, the flight's failure; else each one's rows. */
const flightRows = (
	sent: ReadonlyArray<Sent>,
	answered: Answered,
	outcome: LoadOutcome
): Effect.Effect<ReadonlyArray<OutputRows>, LoadFailed | LoadStale | LoadLost | LoadDefect> => {
	const rows: Array<OutputRows> = []
	for (const [index, s] of sent.entries()) {
		const answer = defined(answered.answers[index], "an answer of each query")
		switch (answer._tag) {
			case "result":
				rows.push(answer.outcome.rows)
				break
			case "refused":
				return Effect.fail(refusedStatement(s, answer.error, outcome))
			case "terminated":
			case "failed":
			case "unreadable":
			case "encoding":
				return Effect.fail(
					new LoadLost({
						answered: outcome,
						committing: Arr.some(sent, (q) => q.step === "commit")
					})
				)
		}
	}
	return Effect.succeed(rows)
}

/** A refusal a guard or check answered (load/types.ts Refusal), with its document's ordinal. */
type AnsweredRefusal = { readonly document: DocOrdinal } & LoadRefusal

/** The document ordinal a statement's answer states in its first cell. */
const documentOf = (row: ReadonlyArray<string | undefined>): DocOrdinal => {
	const cell = defined(row[0], "a load's answer's document cell")
	const at = Number(cell)
	return Number.isSafeInteger(at) && at >= 0
		? docOrdinal(at)
		: defect(`a load's statement answered the document ${cell}`)
}

/** What a flight's cut answered: no document, or the least it answered (`at`), which the apply ends before. */
type FlightCut = { readonly kind: "none" } | { readonly kind: "cut"; readonly at: DocOrdinal }

/** What a flight's guards or checks answered: no refusal, or every refusal of the least document refused. */
type FlightRefused =
	| { readonly kind: "none" }
	| { readonly kind: "refused"; readonly least: Arr.NonEmptyReadonlyArray<AnsweredRefusal> }

/** What a flight's seal answered: no seal, or the secret it answered. */
type FlightSecret =
	| { readonly kind: "none" }
	| { readonly kind: "sealed"; readonly secret: SessionSecret }

/** What one flight's read steps answered (runFlight). */
interface FlightReads {
	readonly cut: FlightCut
	readonly refused: FlightRefused
	readonly secret: FlightSecret
	readonly measures: ReadonlyArray<ReadonlyArray<DerivedBytes>>
}

/** The refusals `rows` hold, each row its layout's cells in order (load/types.ts refusalColumns `answers`). */
const refusalsOf = (answers: Answers, rows: OutputRows): ReadonlyArray<AnsweredRefusal> =>
	Arr.map(rows, (row): AnsweredRefusal => {
		const columns = refusalColumns[answers]
		if (row.length !== columns.length) {
			return defect(
				`a load's ${answers} check answered ${row.length} columns, not ${columns.length}`
			)
		}
		const cell = (at: number): string => defined(row[at], "a refusal's cell")
		switch (answers) {
			case "native":
				return {
					document: documentOf(row),
					kind: "native",
					state: cell(1),
					owner: cell(2),
					constraint: cell(3),
					witness: cell(4)
				}
			case "law":
				return {
					document: documentOf(row),
					kind: "law",
					state: cell(1),
					constraint: cell(2),
					detail: cell(3)
				}
		}
	})

/** Every refusal of the least document `refusals` name, in the order they were answered. */
const leastRefusals = (refusals: ReadonlyArray<AnsweredRefusal>): FlightRefused => {
	let least: Array<AnsweredRefusal> = []
	for (const r of refusals) {
		const at = least[0]
		if (at === undefined || r.document < at.document) {
			least = [r]
		} else if (r.document === at.document) {
			least.push(r)
		}
	}
	return Arr.isReadonlyArrayNonEmpty(least) ? { kind: "refused", least } : { kind: "none" }
}

/** How each step of an apply of `load` is sent (load/apply.ts ApplyStep), over the batch's COPYs `copies`. */
const sentOf =
	(
		load: ServedLoad,
		form: ServedLoadForm,
		claims: ClaimsParams,
		copies: ReadonlyMap<EmittedText, WireQuery>
	) =>
	(
		step: ApplyStep<ServedLoadStage, ServedCheck, Statements, ServedLoadRefill, ServedCheck>
	): ReadonlyArray<Sent> => {
		const prepared = (statement: ServedLoadStatement, read: Sent["read"]): Sent => ({
			query: sessionStatement(statement.text, [], statement.tables),
			step: step.kind,
			read
		})
		const oneShot = (text: EmittedText): Sent => ({
			query: oneShotStatement(text, []),
			step: step.kind,
			read: unread
		})
		switch (step.kind) {
			case "begin":
				return [
					{
						query: beginQuery(tablesOf(form)),
						step: step.kind,
						read: unread
					},
					{
						query: preparedStatement(load.admit, [textParam(load.fingerprint)]),
						step: "admit",
						read: unread
					},
					...adviseOf(load, form, step.kind)
				]
			case "borrow":
				return [
					{ query: preparedStatement(form.borrow.text, []), step: step.kind, read: unread },
					{
						query: preparedStatement(load.claims, [claims.settings, claims.arrays]),
						step: step.kind,
						read: unread
					}
				]
			case "copy": {
				const copy = copies.get(step.stage.texts.copy)
				return copy === undefined ? [] : [{ query: copy, step: step.kind, read: unread }]
			}
			case "mark":
				return [{ query: preparedStatement(load.mark, []), step: step.kind, read: unread }]
			case "cut":
				return form.cut.kind === "query" ? [prepared(form.cut, { kind: "cut" })] : []
			case "guard":
				return [prepared(step.guard, { kind: "refusals", answers: step.guard.answers })]
			case "savepoint":
				return [oneShot(load.savepoint)]
			case "rollback":
				return [oneShot(load.rollback)]
			case "call":
				return defect(
					"a load's call of its refused document is sent by calledRefusal, never as a step"
				)
			case "truncate":
				return [
					{
						query: sessionStatement(
							form.truncate.text,
							[textParam(String(step.from))],
							form.truncate.tables
						),
						step: step.kind,
						read: unread
					}
				]
			case "stratum":
				return Arr.map(step.stratum, (statement) => prepared(statement, unread))
			case "refill":
				return Arr.map(step.refill.statements, (statement) => prepared(statement, unread))
			case "measure":
				return [prepared(step.refill.measure, { kind: "measure" })]
			case "check":
				return [prepared(step.check, { kind: "refusals", answers: step.check.answers })]
			case "commit":
				return [
					{
						query: { _tag: "control", control: { kind: "end", end: "COMMIT" } },
						step: step.kind,
						read: unread
					}
				]
		}
	}

/**
 * Every session table an apply of `form` names, each once (by its CREATE, SessionTable's first command): its stages',
 * its twins', its refusals' and its refills' deltas and staged rows, as its guards, strata, refills, checks, cut and
 * truncate name them. An apply states them at its BEGIN (wire/session.ts TxControl `tables`), so its session makes
 * each before the apply's first flight, once a session, and no flight of the apply after it, all inside its
 * transaction, names a table its session has not made.
 */
const tablesOf = (form: ServedLoadForm): ReadonlyArray<SessionTable> =>
	Arr.dedupeWith(
		Arr.flatMap(
			[
				...form.guards,
				...Arr.flatten(form.strata),
				...Arr.flatMap(form.refills, (r): ReadonlyArray<ServedLoadStatement> => [
					...r.statements,
					r.measure
				]),
				...form.checks,
				...(form.cut.kind === "query" ? [form.cut] : []),
				form.truncate
			],
			(statement: ServedLoadStatement) => statement.tables
		),
		(a, b) => a[0] === b[0]
	)

/** Under an installation that pins plan advice, the statement setting the form's advice as the transaction's. */
const adviseOf = (
	load: ServedLoad,
	form: ServedLoadForm,
	step: Sent["step"]
): ReadonlyArray<Sent> => {
	switch (load.advise.kind) {
		case "absent":
			return []
		case "pinned":
			return [
				{
					query: preparedStatement(load.advise.text, [textParam(form.advice)]),
					step,
					read: unread
				}
			]
	}
}

/** A served text of a load file, and a stratum's statements (load/served.ts ServedLoad's Parts). */
type Statements = Arr.NonEmptyReadonlyArray<ServedLoadStatement>

/** The claims a load enters for its statements (db/claims.ts EnteredClaims). */
type ClaimsParams = ReturnType<typeof claimsOf>["entered"]

/** The ROLLBACK that ends an apply a refused statement aborted. */
const rollbackQuery: WireQuery = { _tag: "control", control: { kind: "end", end: "ROLLBACK" } }

/**
 * A write transaction's BEGIN, at statement snapshots, stating the session tables it names (`tables`): an apply's, every
 * table of its form (tablesOf), and a refused document's own call's, none but the stages its COPYs name.
 */
const beginQuery = (tables: ReadonlyArray<SessionTable>): WireQuery => ({
	_tag: "control",
	control: { kind: "begin", access: "readWrite", snapshot: "statement", tables }
})

/**
 * A refill's measure's rows (load/types.ts SetRefill `measure`: load_document, load_side, bytes) as its maps, one a
 * side (core/wire.ts derivedFit), each document's bytes of it.
 */
const measuredMaps = (rows: OutputRows): ReadonlyArray<ReadonlyArray<DerivedBytes>> => {
	const sides = new Map<string, Array<DerivedBytes>>()
	for (const row of rows) {
		const [, side, bytes] = row
		if (row.length !== 3 || side === undefined || bytes === undefined) {
			return defect(
				`a load's measure answered a row of ${row.length} columns, not its document, side and bytes`
			)
		}
		const counted = Number(bytes)
		sides
			.getOrInsertComputed(side, () => [])
			.push({
				document: documentOf(row),
				bytes: Number.isSafeInteger(counted)
					? counted
					: defect(`a load's measure answered ${bytes} bytes, no count`)
			})
	}
	return [...sides.values()]
}

/**
 * Runs `steps` as one flight, and answers the refusals the steps it reads answered (`read: rows`): the least by
 * document, every refusal of a cut its own kind. A refused statement ends the transaction by a ROLLBACK flight, then
 * fails the apply.
 */
const runFlight = (
	session: Session,
	sent: ReadonlyArray<Sent>,
	outcome: LoadOutcome,
	ended: () => void
): Effect.Effect<FlightReads, LoadFailed | LoadStale | LoadLost | LoadDefect> =>
	Effect.flatMap(
		flight(
			session,
			Arr.map(sent, (s) => s.query)
		),
		(answered) =>
			flightRows(sent, answered, outcome).pipe(
				Effect.tapError((failure) =>
					failure._tag !== "LoadLost"
						? Effect.map(flight(session, [rollbackQuery]), (rolledBack) => {
								if (rolledBack.answers[0]?._tag === "result") {
									ended()
								}
							})
						: Effect.void
				),
				Effect.map((rows) => {
					if (Arr.some(sent, (q) => q.step === "commit")) {
						ended()
					}
					let cut: FlightCut = { kind: "none" }
					let secret: FlightSecret = { kind: "none" }
					const refusals: Array<AnsweredRefusal> = []
					const measures: Array<ReadonlyArray<DerivedBytes>> = []
					for (const [index, s] of sent.entries()) {
						if (s.read.kind === "none") {
							continue
						}
						const answer = defined(rows[index], "each query's rows")
						if (s.read.kind === "secret") {
							const [row, ...more] = answer
							const text = row?.[0]
							secret =
								row?.length === 1 && more.length === 0 && text !== undefined && text !== ""
									? { kind: "sealed", secret: sessionSecret(text) }
									: defect(`a load's seal answered ${answer.length} rows, not its secret`)
							continue
						}
						if (s.read.kind === "measure") {
							for (const map of measuredMaps(answer)) {
								measures.push(map)
							}
							continue
						}
						if (s.read.kind === "cut") {
							for (const row of answer) {
								if (row.length !== 1) {
									return defect(`a load's cut answered ${row.length} columns, not one`)
								}
								const at = documentOf(row)
								cut = cut.kind === "none" || at < cut.at ? { kind: "cut", at } : cut
							}
						} else {
							for (const refusal of refusalsOf(s.read.answers, answer)) {
								refusals.push(refusal)
							}
						}
					}
					return { cut, refused: leastRefusals(refusals), secret, measures } satisfies FlightReads
				})
			)
	)

/** What one apply did (engine load/types.ts ApplyOutcome), its refusal classified, its bytes and time measured. */
type ApplyEnd =
	| { readonly kind: "applied" }
	| { readonly kind: "ended"; readonly applied: DocOrdinal }
	| { readonly kind: "refused"; readonly document: DocOrdinal; readonly refusal: ApplyError }
	| { readonly kind: "recut"; readonly at: DocOrdinal }

/**
 * One apply of `batch`, bound documents in order (the module's doc, Flights): `opening`, then `writing` over the
 * documents before the least the cut or a guard answered, then, where a check answered one, `prefix`, then `closing`.
 */
const applyBatch = (
	loaded: LoadForm,
	loading: LoadState,
	held: Claims,
	replay: Replay,
	batch: Arr.NonEmptyReadonlyArray<BoundDocument>,
	outcomeTo: (at: DocOrdinal) => LoadOutcome
): Effect.Effect<Measured, LoadFailed | LoadStale | LoadLost | LoadDefect | InputTooLarge> => {
	const claims = held.entered
	/** Whether the apply's transaction ended as the server answered it, COMMIT or ROLLBACK: else the session is destroyed
	 * as the apply exits, so no transaction of it outlives an interruption, a defect or a lost answer. */
	let settled = false
	const ended = () => {
		settled = true
	}
	const began = () => {
		settled = false
	}
	const session = loading.session
	return Effect.gen(function* () {
		const { load, form } = loaded
		const flightWrite = loaded.write
		const texts = new Map(Arr.map(form.stages, (s) => [s.stage, s.texts] as const))
		const steps = yield* toResult(
			copyStages(flightWrite, batch, (name) =>
				defined(texts.get(name), `the load texts of stage ${name}`)
			)
		).pipe(Effect.fromResult, Effect.mapError(stageBound))
		/** The COPY of each stage the batch has rows for (copyStages), by its COPY's text; a stage of none is copied into by none,
		 * its table, which a statement names, made by its session as every session table is (wire/session.ts `ahead`). */
		const copies = new Map(
			Arr.map(steps, (step): readonly [EmittedText, WireQuery] => [
				step.stage.copy,
				copyStatement(step)
			])
		)
		const send = sentOf(load, form, claims, copies)
		const first = batch[0].document
		/** What the load answered before the apply, which a failure of it reports. */
		const applied = outcomeTo(first)
		const ordinals = new Set(Arr.map(batch, (d) => d.document))
		/** A document an answer names, held to the batch: an answer naming another is a defect of its statement. */
		const within = (at: DocOrdinal, what: string): DocOrdinal =>
			ordinals.has(at)
				? at
				: defect(`a load's ${what} answered the document ${at}, no document of its apply`)
		const started = yield* Clock.currentTimeNanos
		const opened = yield* runFlight(session, Arr.flatMap(opening(form), send), applied, ended)
		const openedAt = yield* Clock.currentTimeNanos
		if (opened.cut.kind === "cut" && opened.cut.at <= first) {
			return defect(
				`a load's cut answered the apply's first document ${opened.cut.at}, which no earlier document precedes`
			)
		}
		if (
			opened.refused.kind === "refused" &&
			opened.cut.kind === "cut" &&
			within(opened.refused.least[0].document, "guard") >= opened.cut.at
		) {
			return defect(
				`a load's guard answered ${opened.refused.least[0].document}, at or past its cut ${opened.cut.at}, whose rows the cut deleted`
			)
		}
		/**
		 * The cut deletes, server-side, every stage's rows of the documents from the one it answers on (ServedLoadForm
		 * `cut`), before any guard reads them: a guard's refusal names a document before it, which the writes are cut
		 * before; else the writes run over what the stages hold, the cut's documents gone already.
		 */
		const guarded =
			opened.refused.kind === "refused"
				? { kind: "refused" as const, at: within(opened.refused.least[0].document, "guard") }
				: opened.cut.kind === "cut"
					? { kind: "ended" as const, at: within(opened.cut.at, "cut") }
					: { kind: "all" as const }
		const wrote = yield* runFlight(
			session,
			Arr.flatMap(
				writing(
					form,
					guarded.kind === "refused" ? { kind: "before", refused: guarded.at } : { kind: "all" }
				),
				send
			),
			applied,
			ended
		)
		const wroteAt = yield* Clock.currentTimeNanos
		const checked = wrote.refused
		if (checked.kind === "refused") {
			within(checked.least[0].document, "check")
		}
		const closingSteps = Arr.flatMap(
			closing<ServedLoadStage, ServedCheck, Statements, ServedLoadRefill, ServedCheck>(),
			send
		)
		/** The least document a set check refused (a check of the writes, else a guard), whose own call decides its refusal. */
		const called =
			checked.kind === "refused"
				? checked.least[0].document
				: guarded.kind === "refused"
					? guarded.at
					: undefined
		/**
		 * The refills' measures decided (core/wire.ts derivedFit), each against the least document a check refused: a map
		 * past jsonb's bound at a document before it cuts the apply again, rolled back whole, its next apply its documents
		 * before that one; a document whose own share passes the bound before it is refused as InputTooLarge `derived`.
		 */
		const fit = derivedFit(wrote.measures)
		if (
			fit.kind === "recut" &&
			(called === undefined || within(docOrdinal(fit.at), "measure") < called)
		) {
			const rolledBack = yield* flight(session, [rollbackQuery])
			if (rolledBack.answers[0]?._tag !== "result") {
				return yield* new LoadLost({ answered: applied, committing: false })
			}
			ended()
			const done = yield* Clock.currentTimeNanos
			return {
				end: { kind: "recut", at: docOrdinal(fit.at) },
				nanos: done - started,
				phases: {
					opening: openedAt - started,
					writing: wroteAt - openedAt,
					commit: done - wroteAt,
					replay: 0n
				}
			} satisfies Measured
		}
		const sized =
			fit.kind === "refused" &&
			(called === undefined || within(docOrdinal(fit.document), "measure") < called)
				? fit
				: undefined
		if (sized !== undefined) {
			const at = docOrdinal(sized.document)
			yield* runFlight(
				session,
				Arr.flatMap(
					Arr.filter(prefix(form, at), (step) => step.kind !== "call"),
					send
				),
				applied,
				ended
			)
			const done = yield* Clock.currentTimeNanos
			return {
				end: {
					kind: "refused",
					document: at,
					refusal: new ExecutionFailure({
						reason: new InputTooLarge({
							bound: { kind: "derived", document: at, bytes: sized.bytes, limit: sized.limit }
						})
					})
				},
				nanos: done - started,
				phases: {
					opening: openedAt - started,
					writing: wroteAt - openedAt,
					commit: done - wroteAt,
					replay: 0n
				}
			} satisfies Measured
		}
		const refused = called
		if (refused === undefined) {
			yield* runFlight(session, closingSteps, applied, ended)
			const done = yield* Clock.currentTimeNanos
			return {
				end:
					guarded.kind === "ended" ? { kind: "ended", applied: guarded.at } : { kind: "applied" },
				nanos: done - started,
				phases: {
					opening: openedAt - started,
					writing: wroteAt - openedAt,
					commit: done - wroteAt,
					replay: 0n
				}
			} satisfies Measured
		}
		/** The documents before the refused one written and committed (load/apply.ts prefix, or, where a guard refused it
		 * and the writes before it ran already, refusedClosing), each step up to its `call`, which calledRefusal sends as a
		 * transaction of its own. */
		const stored =
			checked.kind === "none"
				? refusedClosing<ServedLoadStage, ServedCheck, Statements, ServedLoadRefill, ServedCheck>(
						refused
					)
				: prefix(form, refused)
		yield* runFlight(
			session,
			Arr.flatMap(
				Arr.filter(stored, (step) => step.kind !== "call"),
				send
			),
			applied,
			ended
		)
		const committed = yield* Clock.currentTimeNanos
		const refusal = yield* calledRefusal(replay, held, session, refused, outcomeTo(refused), {
			began,
			ended
		})
		const done = yield* Clock.currentTimeNanos
		return {
			end: { kind: "refused", document: refused, refusal },
			nanos: committed - started,
			phases: {
				opening: openedAt - started,
				writing: wroteAt - openedAt,
				commit: committed - wroteAt,
				replay: done - committed
			}
		} satisfies Measured
	}).pipe(
		Effect.onExit(() =>
			Effect.sync(() => {
				if (!settled) {
					session.destroy()
				}
			})
		)
	)
}

/**
 * What replaying a refused document's own call needs (`calledRefusal`): the load and its form, the member's per-call
 * write as an entry the served path's binding and classifier read (apply/entry.ts, proof `load`), the caller's facts
 * module, and the documents' texts.
 */
interface Replay {
	readonly loaded: LoadForm
	readonly entry: WriteEntry
	readonly factsOf: FactsOf
	readonly documents: ReadonlyArray<string>
	/** The roles the call enters as the installation installs them (served/load.ts installedRoleOf): the login's, its world's. */
	readonly installed: { readonly login: string; readonly world: string }
}

/**
 * The refusal of document `document`, which a set check refused, as its own call meets it (the module's doc, Refusal),
 * the documents before it committed already: the call the served path sends for it, a transaction of its own, so every
 * judge keyed on its transaction (a sealed unit's founder, a clock's stamper and instant) meets the documents before it
 * as another transaction's, as the serial path's call does. It is bound by the served path's own binding over the load
 * file's per-call forms (apply/run.ts encodedInputs): BEGIN, the login's role and session settings entered (`enter`, its
 * role the installation's), its prologue (its seal's secret read in the first flight, its fence and admission in the
 * second), the call's COPYs and statements, its deferred keys made immediate, and ROLLBACK. The first statement the
 * server refuses is the document's refusal, classified as the served call's (apply/run.ts refusalOf); a call no
 * statement of which refuses is a defect of the set check that refused it (LoadDefect).
 */
const calledRefusal = (
	replay: Replay,
	held: Claims,
	session: Session,
	document: DocOrdinal,
	applied: LoadOutcome,
	transaction: { readonly began: () => void; readonly ended: () => void }
): Effect.Effect<ApplyError, LoadFailed | LoadStale | LoadLost | LoadDefect> =>
	Effect.gen(function* () {
		const { loaded, entry } = replay
		const { load, form } = loaded
		const call = load.call
		const input = replay.factsOf(defined(replay.documents[document], "the refused document"))
		const read = readParams(load.member, form.write.params, input.params)
		const members = toResult(memberFactsOf(input.facts, form.members))
		if (Result.isFailure(read) || Result.isFailure(members)) {
			return defect(
				`a load's document ${document}, which its binding admitted, refused as a call's input`
			)
		}
		const inputs = yield* encodedInputs(entry, {
			params: read.success,
			bound: form.bound,
			members: members.success
		}).pipe(
			Effect.catch((failure) =>
				Effect.die(
					`a load's document ${document}, which its binding admitted, refused as a call's: ${failure.message}`
				)
			)
		)
		if (inputs.kind === "rejected") {
			return hostRejection(inputs)
		}
		transaction.began()
		const opened = yield* runFlight(
			session,
			[
				{ query: beginQuery([]), step: "call", read: unread },
				{
					query: preparedStatement(call.enter, [textParam(replay.installed.login)]),
					step: "call",
					read: unread
				},
				{ query: oneShotStatement(call.prologue.seal, []), step: "call", read: { kind: "secret" } }
			],
			applied,
			transaction.ended
		)
		const secret =
			opened.secret.kind === "sealed"
				? opened.secret.secret
				: defect("a load's call answered no seal's secret, which its flight reads")
		const frame = writeFrame(
			prologueOf(
				call.prologue,
				replay.installed.world,
				{ text: held.text, entered: held.entered },
				load.fingerprint
			),
			writeImmediate(loaded.write.immediate),
			form.write.advice
		)
		const statements = inputs.written.statements
		/**
		 * The call's end as the served call's: its write's own SET CONSTRAINTS of the deferrable keys its rows touch, as its
		 * served flight sends it before COMMIT (wire/batch.ts immediateQueries, writeImmediate), then the load file's SET CONSTRAINTS ALL
		 * IMMEDIATE in place of the COMMIT it never sends, which fires what remains of the deferred queue in the order
		 * COMMIT fires it (PostgreSQL 19, trigger.c AfterTriggerFireDeferred, AfterTriggerSetState): each refused as the
		 * served call's COMMIT is.
		 */
		const ending: ReadonlyArray<WireQuery> = [
			...immediateQueries(frame.immediate),
			oneShotStatement(call.immediate, [])
		]
		const queries: ReadonlyArray<WireQuery> = [
			preparedStatement(call.prologue.fence, []),
			enterOf(secret, frame),
			...statements,
			...ending,
			rollbackQuery
		]
		const answered = yield* flight(session, queries)
		const answerAt = (index: number): Answer =>
			defined(answered.answers[index], "an answer of each query")
		const lost = (): LoadLost => new LoadLost({ answered: applied, committing: false })
		/** The entry's two statements' positions, the fence's and the admission's, which run as the login before the call's. */
		const entered = [0, 1] as const
		for (const at of entered) {
			const answer = answerAt(at)
			if (answer._tag === "refused") {
				return yield* new LoadFailed({ answered: applied, step: "call", error: answer.error })
			}
			if (answer._tag !== "result") {
				return yield* lost()
			}
		}
		const context = witnessContext(entry, () => inputs.again().stated)
		let refusal: ApplyError | undefined
		for (let at = 0; at < statements.length + ending.length && refusal === undefined; at += 1) {
			const answer = answerAt(2 + at)
			if (answer._tag === "refused") {
				const classified =
					at < statements.length
						? refusalOf(answer.error, statementOrigin(inputs.written.sent, at), context)
						: refusalOf(answer.error, { kind: "commit" }, context)
				refusal = yield* Effect.flip(classifiedFailure(classified))
			} else if (answer._tag !== "result") {
				return yield* lost()
			}
		}
		/** The call's ROLLBACK, whatever it met: its transaction, and everything it wrote, gone. */
		const rolledBack = answerAt(queries.length - 1)
		if (rolledBack._tag === "refused") {
			return yield* new LoadFailed({ answered: applied, step: "call", error: rolledBack.error })
		}
		if (rolledBack._tag !== "result") {
			return yield* lost()
		}
		transaction.ended()
		return refusal ?? (yield* new LoadDefect({ document }))
	})

/** How an apply ended as its report states it (LoadApplyEnd), `reach` how far its run reached where it stored all. */
const applyEnd = (end: ApplyEnd, reach: Reach): LoadApplyEnd => {
	switch (end.kind) {
		case "applied":
			return { kind: reach }
		case "ended":
			return { kind: "cut", at: end.applied }
		case "refused":
			return { kind: "refused", at: end.document }
		case "recut":
			return { kind: "recut", at: end.at }
	}
}

/**
 * An apply's end; its round trip in nanoseconds, from its opening's write to its COMMIT's answer, the session's pace
 * (`nanos`); and each phase's nanoseconds (LoadApplyReport `millis`).
 */
interface Measured {
	readonly end: ApplyEnd
	readonly nanos: bigint
	readonly phases: {
		readonly opening: bigint
		readonly writing: bigint
		readonly commit: bigint
		readonly replay: bigint
	}
}

/**
 * Opens the installation owner's load session for the scope (LoadSession): the migration identity's connection
 * (connection/config.ts MigrationConnection), the server's max_locks_per_transaction, read once, and the machine its
 * ingest runs on (`machine`).
 */
export const openLoad = (
	connection: MigrationConnection,
	machine: LoadMachine
): Effect.Effect<
	LoadSession,
	MigrateError<ConnectRefused> | LoadFailed | LoadStale | LoadLost | LoadDefect,
	Scope.Scope
> =>
	Effect.gen(function* () {
		const session = yield* connectMigration(connection)
		const read: Sent = { query: oneShotStatement(maxLocksRead, []), step: "open", read: unread }
		const answered = yield* flight(session, [read.query])
		const [rows] = yield* flightRows([read], answered, noneAnswered)
		const cell = rows?.[0]?.[0]
		const maxLocksPerTransaction = Number(cell)
		if (cell === undefined || !Number.isSafeInteger(maxLocksPerTransaction)) {
			return defect(`max_locks_per_transaction read as ${String(cell)}`)
		}
		const pace = yield* Ref.make<Pace>(unmeasured)
		const pool = yield* Ref.make<HeldPool>({ kind: "none" })
		yield* Effect.addFinalizer(() => Ref.get(pool).pipe(Effect.flatMap(closeHeld)))
		const handle = loadSession(Object.freeze({}))
		states.set(handle, {
			session,
			maxLocksPerTransaction,
			pace,
			roles: connection.roles,
			machine,
			pool
		})
		return handle
	})

/**
 * How many of the next documents, from `from`, to bind for the next apply's cut (loop.ts LoopParts `toBind`): one where
 * the session is unmeasured; else as many as the cut's bytes not yet bound ahead (`ahead`) read in their texts, the
 * text's length the estimate of its rows' bytes, at least one. A cut the bound bytes do not reach binds again.
 */
const toBind =
	(documents: ReadonlyArray<string>) =>
	(bytes: ApplyBytes, ahead: number, from: number): number => {
		switch (bytes.kind) {
			case "one":
				return 1
			case "bytes": {
				const wanted = bytes.bytes - ahead
				let n = 0
				let sum = 0
				for (let at = from; at < documents.length && (n === 0 || sum <= wanted); at += 1) {
					sum += defined(documents[at], "a document of the load").length
					n += 1
				}
				return n
			}
		}
	}

/** Ends a held pool's children; none held, nothing. */
const closeHeld = (held: HeldPool): Effect.Effect<void> =>
	held.kind === "held" ? held.pool.close : Effect.void

/** A session's pool dropped where a child of it died: its next apply starts a pool of its own. */
const dropPool = (loading: LoadState): Effect.Effect<void> =>
	Ref.getAndSet(loading.pool, { kind: "none" }).pipe(Effect.flatMap(closeHeld))

/**
 * The ingest pool of `loading`'s session for `start` (HeldPool): the one it holds where its start is the same, else
 * the one it held ended and one started for `start`, its children as many as the machine's processors take and its
 * memory the machine's (ingest-pool.ts IngestRoom), held until the session ends.
 */
const sessionPool = (
	loading: LoadState,
	start: IngestStart
): Effect.Effect<IngestPool<LoadBindRefusal>> =>
	Effect.gen(function* () {
		const key = startKey(start)
		const held = yield* Ref.get(loading.pool)
		if (held.kind === "held" && held.start === key) {
			return held.pool
		}
		yield* closeHeld(held)
		const machine = loading.machine
		const pool = yield* ingestPool<LoadBindRefusal>(
			new URL("./ingest-worker.ts", import.meta.url),
			start,
			{
				processors: machine.processors,
				bytes: machine.memoryBytes,
				execArgv: machine.execArgv
			}
		)
		yield* Ref.set(loading.pool, { kind: "held", start: key, pool })
		return pool
	})

/** A refused binding (bind.ts LoadBindRefusal) as the load answers it. */
const boundRefusal = (laws: KeyLaws, refusal: LoadBindRefusal): ApplyError => {
	switch (refusal.kind) {
		case "rejected":
			return hostRejection({
				kind: "rejected",
				refused: laws.hostRefused({ relation: refusal.relation, law: refusal.law }),
				witness: refusal.witness
			})
		case "undeclared":
			return inputApplyError(new CallInputRefused({ fault: refusal.fault }))
		case "encoding":
			return inputApplyError(EncodingFailure.make({ reason: refusal.reason, place: refusal.place }))
		case "facts":
			return inputApplyError(
				factsBound({ _tag: "FactsBound", count: refusal.count, limit: refusal.limit })
			)
		case "keys":
			return inputApplyError(
				new InputTooLarge({
					bound: {
						kind: "keys",
						document: refusal.document,
						bytes: refusal.bytes,
						limit: refusal.bound
					}
				})
			)
	}
}

/**
 * A load's documents: each its caller's text of one call of the loaded member, read into its call's input by its
 * caller's facts reader (bind.ts FactsOf): `read`, which the load reads a refused document's input by, and the module
 * that exports it as `facts`, by its `specifier`, which each ingest child imports, a child taking no function.
 */
export interface LoadDocuments {
	readonly facts: { readonly specifier: string; readonly read: FactsOf }
	readonly documents: ReadonlyArray<string>
}

/** How one round of a load's loop fails: its bind's child died, or its apply failed. */
type RoundFailure = LoadFailed | LoadStale | LoadLost | LoadDefect | LoadIngestDied | InputTooLarge

/**
 * Applies `input`'s documents, calls of the loaded member `load`, in order, on `loading`, under `claims`, its role's
 * contexts' facts, each context's by its name (the module's doc): each document's verdict, stored, refused or skipped
 * behind a refused unit, and each apply's report. Its documents are bound by an ingest pool (ingest-pool.ts) for the call, the next apply's while
 * the last runs. A load whose apply holds more of the lock table than the server gives one transaction is refused
 * before any document (size.ts LoadLocksShort).
 */
export const apply = (
	handle: LoadSession,
	load: ServedLoad,
	input: LoadDocuments,
	claims: Readonly<Record<string, unknown>>
): Effect.Effect<
	LoadOutcome,
	| LoadFailed
	| LoadStale
	| LoadLost
	| LoadDefect
	| LoadIngestDied
	| LoadLocksShort
	| AttestationRefused
	| InputTooLarge
	| DbConfigRefused
> =>
	Effect.gen(function* () {
		const loading = stateOf(handle)
		const documents = input.documents
		const codes = rosterCodebook(load.rosters)
		const witness = servedWitness(load.refusals, noLevelAbove, codes)
		const laws = witness.laws
		const contexts = Arr.map(load.contexts, (c) =>
			contextOver({ name: c.name, source: { kind: "attested" } }, c.fields, codes)
		)
		const attested = yield* Effect.fromResult(attestedFacts(contexts, claims))
		const held = claimsOf(contexts, noFacts, attested, noExpiry)
		const loaded = loadForm(load, held.present)
		const login = yield* Effect.fromResult(installedRoleOf(loading.roles, load.call.loginRole))
		const world = yield* Effect.fromResult(installedRoleOf(loading.roles, load.call.worldRole))
		const replay: Replay = {
			installed: { login, world },
			loaded,
			entry: installedEntry({ kind: "load", form: loaded.form }, () => ({
				program: loaded.write,
				witness,
				readBacks: readBacks([], codes),
				codecs: paramCodecs(loaded.form.write.params, codes),
				bind: { names: codeNames(codes) }
			})),
			factsOf: input.facts.read,
			documents
		}
		const fits = locksFit(load.member, loaded.form.borrow.entries, loading.maxLocksPerTransaction)
		if (fits.kind === "short") {
			return yield* fits.refusal
		}
		const start: IngestStart = { load, present: [...held.present], facts: input.facts.specifier }
		const pool = yield* sessionPool(loading, start)
		const budget: ApplyBudget = { slaNanos: BigInt(load.sla.millis) * 1_000_000n }
		/** The nanoseconds binding took since the last apply, which the next apply's report states. */
		let binding = 0n
		const applies: Array<LoadApplyReport> = []
		const millis = (nanos: bigint): number => Number(nanos) / 1e6
		/** What the load answered of the documents `verdicts` holds, and the applies so far. */
		const outcomeOf = (
			verdicts: ReadonlyArray<Verdict<LoadBindRefusal, ApplyError>>
		): LoadOutcome => ({
			verdicts: Arr.map(verdicts, (verdict): LoadVerdict => {
				switch (verdict.kind) {
					case "stored":
					case "skipped":
					case "refused":
						return verdict
					case "bound":
						return { kind: "refused", refusal: boundRefusal(laws, verdict.refusal) }
				}
			}),
			applies: [...applies]
		})
		const verdicts = yield* loadLoop<
			BoundDocument,
			CutKey,
			LoadBindRefusal,
			ApplyError,
			RoundFailure
		>({
			count: documents.length,
			bytes: loading.pace.pipe(
				Ref.get,
				Effect.map((pace) => applyBytes(budget, pace))
			),
			toBind: toBind(documents),
			bind: (from, count, answered) =>
				Effect.gen(function* () {
					const began = yield* Clock.currentTimeNanos
					const bound = yield* pool.bind(from, documents.slice(from, from + count)).pipe(
						Effect.tapError(() => dropPool(loading)),
						Effect.mapError(
							(died): RoundFailure =>
								new LoadIngestDied({ answered: outcomeOf(answered), exit: died.exit })
						)
					)
					binding += (yield* Clock.currentTimeNanos) - began
					return bound
				}),
			ordinalOf: (d) => d.document,
			keysOf: (d) => d.cutKeys,
			apply: (run, reach, answeredTo) =>
				Effect.gen(function* () {
					const first = run[0].document
					const { end, nanos, phases } = yield* applyBatch(
						loaded,
						loading,
						held,
						replay,
						run,
						(at) => outcomeOf(answeredTo(at))
					)
					const sent = Arr.reduce(run, 0, (n, d) => n + d.bytes)
					/** Whether the apply wrote what it sent: a recut rolled it back, so its time is no pace of the session's. */
					const paced = sent > 0 && end.kind !== "recut"
					if (paced) {
						yield* Ref.set(loading.pace, paceOf({ bytes: sent, nanos }))
					}
					applies.push({
						first,
						documents: run.length,
						end: applyEnd(end, reach),
						millis: {
							bind: millis(binding),
							opening: millis(phases.opening),
							writing: millis(phases.writing),
							commit: millis(phases.commit),
							replay: millis(phases.replay)
						}
					})
					binding = 0n
					switch (end.kind) {
						case "applied":
							return { kind: "applied" } as const
						case "ended":
							return { kind: "ended", at: end.applied } as const
						case "refused":
							return { kind: "refused", at: end.document, refusal: end.refusal } as const
						case "recut":
							return { kind: "recut", at: end.at } as const
					}
				})
		})
		return outcomeOf(verdicts)
	}).pipe(Effect.scoped)
