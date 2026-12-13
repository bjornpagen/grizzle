/**
 * The runner of a load (engine load/types.ts, load/body.ts): a login's load session (LoadSession, minted only by
 * `openLoadSession`, one session of the login a Db config names) and `apply`, which carries a loaded member's documents into
 * the store in applies, each one transaction of one flight: the documents' COPYs and one call of the variant's
 * installed apply (physical/ddl/load-apply.ts), a SECURITY DEFINER function of the installation's apply role, which
 * holds every statement of the apply, sent over Session.send.
 *
 * - Ingest. Each document is a call of the loaded member, its facts and its parameters, bound on the host as its call
 *   would be (engine load/ingest.ts bindDocument): a document its binding refuses (a same-key conflict among its facts,
 *   a value its types refuse, parameters it does not declare) is refused at its ordinal before any SQL, as a call of it
 *   would be.
 * - Cut. The documents bound and not refused are cut into applies by bytes (size.ts `cut`), each the longest
 *   run the login's SLA carries at the pace the session's last apply measured; an apply ends early where the server's
 *   cut finds two of its documents writing one key of a mutable or upkeep unit (ApplyOutcome `ended`), the rest the
 *   next apply's.
 * - Flights. An apply is one flight: BEGIN; the login's entry, its fence and then its world role and claims entered
 *   under the session's seal (wire/batch.ts prologueOf, enterOf), as its Db enters; the COPY of each stage its documents
 *   have rows for, into the session tables the variant's installed open made once a session (`stageTexts`, wire/session.ts
 *   `ahead`); the call of the variant's installed apply, its documents' count, the load file's fingerprint and its
 *   reserve; and COMMIT. The call runs every statement of the apply (its admission, its borrow, its cut, its guards, its
 *   strata, its refills, its checks, the documents before a refused one written again) and answers one row, how the
 *   apply ended (Called).
 * - Outcome. Each document's verdict (LoadOutcome): stored; refused, by the host or by its apply; or skipped,
 *   where it writes a key of a mutable or upkeep unit a document refused before it writes (loop.ts), as the per-call
 *   loader leaves a refused unit's later documents. A refusal ends no load: the apply that refused a document commits
 *   the documents of it before it, and the documents after it are the next apply's. An apply's refusal is decided
 *   by the document's own call, the login's own, a transaction of its own after the documents before it committed
 *   (calledRefusal), its first refused statement classified as the served call's. Each apply is reported
 *   (LoadApplyReport): its documents, how it ended, and its flight's and its replay's milliseconds.
 * - Failure. A statement the server refuses inside an apply (a native constraint its guards did not hold, a lock, a
 *   timeout) fails the apply whole (LoadFailed), its transaction rolled back; an entry the snapshot refuses, the load
 *   file stale (LoadStale); a session lost mid-apply fails it
 *   (LoadLost), a COMMIT in flight's fate unknown. Either way no document of that apply is reported stored, and the
 *   failure carries the outcome answered before it (`answered`).
 *
 * @module
 */
import { Array as Arr, Brand, Clock, Data, Effect, Option, Ref, Result, type Scope } from "effect"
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
import {
	attestedFacts,
	type Claims,
	claimsOf,
	contextOver,
	noExpiry,
	noFacts
} from "#adapter/db/claims.ts"
import { toResult } from "#adapter/engine.ts"
import { type ApplyError, ExecutionFailure, type OpenError } from "#adapter/errors/execution.ts"
import { applyCallError } from "#adapter/live/call-error.ts"
import type { FailureOf } from "#compiler/live/index.ts"
import {
	type AttestationRefused,
	CallInputRefused,
	type ConnectRefusal,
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
import { loginConnection, parseServedConfig } from "#adapter/pool/served.ts"
import { readParams } from "#adapter/reader/params.ts"
import { paramCodecs } from "#adapter/reader/relations.ts"
import { installedRoleOf, loadServed } from "#adapter/served/load.ts"
import type { DbConfigShape } from "#adapter/types/layer.ts"
import {
	copyStatement,
	enterOf,
	fenceReason,
	immediateQueries,
	oneShotStatement,
	preparedStatement,
	prologueOf,
	writeFrame,
	writeImmediate
} from "#adapter/wire/batch.ts"
import {
	type Answer,
	connectLoginSession,
	type Session,
	type SessionSecret,
	sessionSecret,
	type WireQuery
} from "#adapter/wire/session.ts"
import { servedWitness } from "#adapter/witness/index.ts"
import { type KeyLaws, noLevelAbove } from "#adapter/witness/keylaw.ts"
import type { StageTexts } from "#compiler/plan/change.ts"
import type { AnyLogin, OutputRows } from "#compiler/plan/common.ts"
import {
	type BoundDocument,
	type CutKey,
	copyStages,
	type DocOrdinal,
	docOrdinal,
	EncodingFailure,
	type ServedLoad,
	type ServedLoadForm,
	type ServedLoadStage
} from "#compiler/plan/load.ts"
import { C, countParam, emitCatalog } from "#compiler/plan/migrate.ts"
import {
	defect,
	defined,
	rosterCodebook,
	codeNames,
	memberFactsOf,
	derivedMapMaxBytes,
	type RoleSpace,
	textParam,
	trustedJson
} from "#compiler/plan/runtime.ts"

/**
 * A login's load session (`openLoadSession`): one session of the login, outside its Db pool, sealed once, its applies entered
 * as the login's Db enters, its world role and claims (wire/batch.ts prologueOf). Every statement of an apply runs inside
 * the variant's installed apply, a SECURITY DEFINER function of the installation's apply role (physical/ddl/load-apply.ts),
 * which alone sets the apply's mark: what the login sends is its entry, its documents' rows as COPY data into tables the
 * apply role made and owns, and one call, so no statement the login sends acts under the mark (load-apply.ts, the
 * mark's unforgeability). The handle is opaque: it holds no method, field or wire of the session, and `apply` takes no
 * SQL: its documents are texts a facts module reads on the host into typed facts, which bind as COPY rows, and its
 * claims are typed values its entry binds as parameters, never interpolated (test/types/api/load-session.ts holds the
 * type to it).
 *
 * Its boundary is the load file's type: a ServedLoad is what loadFile decodes of a committed file, its texts grizzle's
 * EmittedText, a brand only a cast forges, and its fingerprint is held to the installation's snapshot by its entry and
 * by the apply's admission before anything of an apply writes. A forged file calls only functions the login may call
 * already, so the forgery grants nothing the login's grants withhold.
 */
export type LoadSession = Brand.Branded<object, "LoadSession">

/** What a LoadSession holds, its module's alone (`states`). */
interface LoadState {
	readonly session: Session
	/** The session's seal's secret, read once at its open, which every apply's entry enters its claims under. */
	readonly secret: SessionSecret
	/** The server's max_locks_per_transaction, read once at its open. */
	readonly maxLocksPerTransaction: number
	/** The pace its last apply measured (size.ts Pace), which sizes its next. */
	readonly pace: Ref.Ref<Pace>
	/** The installation's role space, its login's connection's (ParsedConnection `roles`), which names the role a load enters. */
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

/** The one minting of a LoadSession, `openLoadSession`'s. */
const loadSession = Brand.nominal<LoadSession>()

/** Each LoadSession's state, by the handle `openLoadSession` minted. */
const states = new WeakMap<LoadSession, LoadState>()

/** The state of a LoadSession `openLoadSession` opened. */
const stateOf = (handle: LoadSession): LoadState =>
	defined(states.get(handle), "a LoadSession openLoadSession opened")

/**
 * Why a load stopped with an apply in flight: `failed`, the server refused a statement of it (`step`, the pass step it
 * was, and its refusal), the apply's transaction rolled back; `lost`, the session failed with the apply in flight, a
 * COMMIT it carried committed or not. `answered`, what the load answered before the apply (LoadOutcome).
 */
export class LoadFailed extends Data.TaggedError("LoadFailed")<{
	readonly answered: LoadOutcome
	readonly step: FlightStep
	readonly error: ServerError
}> {
	override get message(): string {
		return `a load's apply failed at its ${this.step} (${this.error.message}): it rolled back, and the ${this.answered.verdicts.length} documents before it are answered`
	}
}

/**
 * A load file compiled under another snapshot than its installation is at: the apply's entry or admission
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
 * What a load answers of one document (loop.ts Verdict): stored; refused, `refusal` the very CallError a served call of
 * it answers (live/call-error.ts applyCallError of apply/run.ts ApplyError, converted here at the boundary, so a load's
 * refusal and a call's are one shape), its binding's refusal of its input or its facts' same-key conflict, or the
 * server's refusal of its own call, replayed and classified by the served path's classifier; or skipped, never applied,
 * because it writes a key of a mutable or upkeep unit that a document refused before it writes (`by`, that document), as
 * the per-call loader leaves a refused unit's later documents.
 */
export type LoadVerdict =
	| { readonly kind: "stored" }
	| { readonly kind: "refused"; readonly refusal: FailureOf<"apply"> }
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
 * its documents on the ingest pool since the apply before it (`bind`), its one flight, BEGIN to COMMIT (`apply`), and,
 * where it refused one, that document's own call replayed (`replay`).
 */
export interface LoadApplyReport {
	readonly first: DocOrdinal
	readonly documents: number
	readonly end: LoadApplyEnd
	readonly millis: {
		readonly bind: number
		readonly apply: number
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

/** The step of an apply's flight a refusal names (LoadFailed `step`): its entry (fence and claims), a COPY, the call
 * of its installed apply, or its COMMIT; or a refused document's own call. */
type FlightStep = "entry" | "copy" | "apply" | "commit" | "call" | "open"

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

/**
 * What a statement of a load the server refused fails the load with: the fence's or the entry's refusal that the
 * snapshot explains (wire/batch.ts fenceReason: a migration holds the ledger, or the installation moved past the load
 * file's snapshot) the load file stale (LoadStale); any other the apply failed whole (LoadFailed).
 */
const refusedStatement = (
	step: FlightStep,
	error: ServerError,
	answered: LoadOutcome
): LoadFailed | LoadStale => {
	const stale =
		step === "entry"
			? Option.orElse(fenceReason("lock", error), () => fenceReason("guard", error))
			: step === "apply"
				? fenceReason("guard", error)
				: Option.none()
	return Option.isSome(stale)
		? new LoadStale({ answered, error })
		: new LoadFailed({ answered, step, error })
}

/** Each query's rows of a flight `steps` names, the first not answered with a result the flight's failure. */
const flightRows = (
	steps: ReadonlyArray<FlightStep>,
	answered: Answered,
	outcome: LoadOutcome
): Effect.Effect<ReadonlyArray<OutputRows>, LoadFailed | LoadStale | LoadLost> => {
	const rows: Array<OutputRows> = []
	for (const [index, step] of steps.entries()) {
		const answer = defined(answered.answers[index], "an answer of each query")
		switch (answer._tag) {
			case "result":
				rows.push(answer.outcome.rows)
				break
			case "refused":
				return Effect.fail(refusedStatement(step, answer.error, outcome))
			case "terminated":
			case "failed":
			case "unreadable":
			case "encoding":
				return Effect.fail(
					new LoadLost({ answered: outcome, committing: Arr.contains(steps, "commit") })
				)
		}
	}
	return Effect.succeed(rows)
}

/** The ROLLBACK that ends a refused document's own call. */
const rollbackQuery: WireQuery = { _tag: "control", control: { kind: "end", end: "ROLLBACK" } }

/** The COMMIT that ends an apply. */
const commitQuery: WireQuery = { _tag: "control", control: { kind: "end", end: "COMMIT" } }

/** A write transaction's BEGIN, at statement snapshots: its session tables are made by the variant's installed open,
 * the stages' own (`stageTexts`), so it states none. */
const beginQuery: WireQuery = {
	_tag: "control",
	control: { kind: "begin", access: "readWrite", snapshot: "statement", tables: [] }
}

/**
 * The texts the session copies a stage of `form` by (StageTexts): its COPY, and, as the command that makes it, the call
 * of the variant's installed open (load/served.ts ServedLoadForm `open`), which makes every session table of the
 * variant, the apply role's, and grants the load's role INSERT on its stages: the session sends it once, before the
 * first flight that copies into one of them (wire/session.ts `ahead`), so a session opens each variant it loads once,
 * outside any transaction, and never runs DDL inside an apply.
 */
const stageTexts = (form: ServedLoadForm, stage: ServedLoadStage): StageTexts => ({
	create: form.open.sql,
	copy: stage.copy
})

/** How an apply's installed function ended (load/served.ts `apply`, its row): its end and the document it names. */
type Called =
	| { readonly kind: "input" }
	| { readonly kind: "cut"; readonly at: DocOrdinal }
	| { readonly kind: "refused"; readonly at: DocOrdinal }
	| { readonly kind: "recut"; readonly at: DocOrdinal; readonly bytes: number }

/** The document ordinal an answer's cell states. */
const ordinalOf = (cell: string, what: string): DocOrdinal => {
	const at = Number(cell)
	return Number.isSafeInteger(at) && at >= 0
		? docOrdinal(at)
		: defect(`a load's apply answered ${what} ${cell}, no document`)
}

/** A recut's refusals as its call answers them (`__refusals`): the one document it cut at, with its share's bytes, in
 * a JSON array grizzle's own function prints (load-apply.ts measured), so read as trusted JSON. */
type RecutRefusals = Arr.NonEmptyReadonlyArray<{
	readonly document: number
	readonly bytes: number
}>

/** The bytes a recut's one refusal states, read once at the wire. */
const recutBytes = (cell: string): number => trustedJson<RecutRefusals>(cell)[0].bytes

/** The ends an apply's call answers (`__load_end`'s values, physical/ddl/load-apply.ts loadEnds). */
const loadEnds = ["input", "cut", "refused", "recut"] as const

/** The one row of an apply's call ("__end", "__at", "__refusals"), its end decoded once at the wire. */
const calledOf = (rows: OutputRows): Called => {
	const [row, ...more] = rows
	if (row === undefined || more.length > 0 || row.length !== 3) {
		return defect(`a load's apply answered ${rows.length} rows, not its one end`)
	}
	const [end, at, refusals] = row
	const ordinal = ordinalOf(defined(at, "the apply's __at"), "__at")
	const decoded = Arr.findFirst(loadEnds, (known) => known === end)
	if (Option.isNone(decoded)) {
		return defect(`a load's apply answered the end ${String(end)}, none of __load_end's`)
	}
	switch (decoded.value) {
		case "input":
			return { kind: "input" }
		case "cut":
			return { kind: "cut", at: ordinal }
		case "refused":
			return { kind: "refused", at: ordinal }
		case "recut":
			return {
				kind: "recut",
				at: ordinal,
				bytes: recutBytes(defined(refusals, "the apply's __refusals"))
			}
	}
}

/** What one apply did, its refusal classified, its bytes and time measured. */
type ApplyEnd =
	| { readonly kind: "applied" }
	| { readonly kind: "ended"; readonly applied: DocOrdinal }
	| { readonly kind: "refused"; readonly document: DocOrdinal; readonly refusal: ApplyError }
	| { readonly kind: "recut"; readonly at: DocOrdinal }

/**
 * The Db prologue a load's apply and a refused document's own call enter by, as the login's Db enters (wire/batch.ts
 * prologueOf): its world role, its claims, the load file's snapshot.
 */
const loadFrame = (replay: Replay, held: Claims) =>
	writeFrame(
		prologueOf(
			replay.loaded.load.call.prologue,
			replay.installed.world,
			{ text: held.text, entered: held.entered },
			replay.loaded.load.fingerprint
		),
		writeImmediate(replay.loaded.write.immediate),
		replay.loaded.form.write.advice
	)

/**
 * One apply of `batch`, bound documents in order (the module's doc, Flights): one flight of BEGIN, the login's entry
 * (its fence, then its role and claims entered under the session's seal), the COPY of each stage the batch has rows
 * for, the call of the variant's installed apply, and COMMIT. The call answers how the apply ended (Called): every
 * document stored; the documents before the server's cut stored; the documents before a refused one stored, which
 * that document's own call then classifies (calledRefusal); or none, its change's map past jsonb's bound at a document,
 * rolled back inside the call, a recut, which at the apply's first document is that document's own share past it,
 * refused as InputTooLarge `derived` with no call.
 */
const applyBatch = (
	loaded: LoadForm,
	loading: LoadState,
	held: Claims,
	replay: Replay,
	batch: Arr.NonEmptyReadonlyArray<BoundDocument>,
	outcomeTo: (at: DocOrdinal) => LoadOutcome
): Effect.Effect<Measured, LoadFailed | LoadStale | LoadLost | LoadDefect | InputTooLarge> => {
	/** Whether the apply's transaction ended as the server answered it: else the session is destroyed as the apply
	 * exits, so no transaction of it outlives an interruption, a defect or a lost answer. */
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
		const stages = new Map(Arr.map(form.stages, (s) => [s.stage, stageTexts(form, s)] as const))
		const steps = yield* toResult(
			copyStages(loaded.write, batch, (name) =>
				defined(stages.get(name), `the load texts of stage ${name}`)
			)
		).pipe(Effect.fromResult, Effect.mapError(stageBound))
		const first = batch[0].document
		/** What the load answered before the apply, which a failure of it reports. */
		const applied = outcomeTo(first)
		const ordinals = new Set(Arr.map(batch, (d) => d.document))
		/** A document an answer names, held to the batch: an answer naming another is a defect of the apply. */
		const within = (at: DocOrdinal, what: string): DocOrdinal =>
			ordinals.has(at)
				? at
				: defect(`a load's ${what} answered the document ${at}, no document of its apply`)
		const frame = loadFrame(replay, held)
		const queries: ReadonlyArray<readonly [FlightStep, WireQuery]> = [
			["entry", beginQuery],
			["entry", preparedStatement(load.call.prologue.fence, [])],
			["entry", enterOf(loading.secret, frame)],
			...Arr.map(steps, (step): readonly [FlightStep, WireQuery] => ["copy", copyStatement(step)]),
			[
				"apply",
				preparedStatement(form.apply, [
					countParam(batch.length),
					textParam(load.fingerprint),
					countParam(form.reserve)
				])
			],
			["commit", commitQuery]
		]
		const started = yield* Clock.currentTimeNanos
		began()
		const answered = yield* flight(
			session,
			Arr.map(queries, ([, query]) => query)
		)
		const rows = yield* flightRows(
			Arr.map(queries, ([step]) => step),
			answered,
			applied
		)
		ended()
		const done = yield* Clock.currentTimeNanos
		const called = calledOf(defined(rows[queries.length - 2], "the apply's answer"))
		const nanos = done - started
		switch (called.kind) {
			case "input":
				return {
					end: { kind: "applied" },
					nanos,
					phases: { apply: nanos, replay: 0n }
				} satisfies Measured
			case "cut":
				return {
					end: { kind: "ended", applied: within(called.at, "cut") },
					nanos,
					phases: { apply: nanos, replay: 0n }
				} satisfies Measured
			case "recut": {
				const at = within(called.at, "recut")
				return at === first
					? ({
							end: {
								kind: "refused",
								document: at,
								refusal: new ExecutionFailure({
									reason: new InputTooLarge({
										bound: {
											kind: "derived",
											document: at,
											bytes: called.bytes,
											limit: derivedMapMaxBytes
										}
									})
								})
							},
							nanos,
							phases: { apply: nanos, replay: 0n }
						} satisfies Measured)
					: ({
							end: { kind: "recut", at },
							nanos,
							phases: { apply: nanos, replay: 0n }
						} satisfies Measured)
			}
			case "refused": {
				const at = within(called.at, "refusal")
				const refusal = yield* calledRefusal(replay, held, loading, at, outcomeTo(at), {
					began,
					ended
				})
				const replayed = yield* Clock.currentTimeNanos
				return {
					end: { kind: "refused", document: at, refusal },
					nanos,
					phases: { apply: nanos, replay: replayed - done }
				} satisfies Measured
			}
		}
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
 * module, the documents' texts, and the world role the load's login enters, as the installation installs it.
 */
interface Replay {
	readonly loaded: LoadForm
	readonly entry: WriteEntry
	readonly factsOf: FactsOf
	readonly documents: ReadonlyArray<string>
	readonly installed: { readonly world: string }
}

/**
 * The refusal of document `document`, which its apply refused, as its own call meets it (the module's doc, Refusal),
 * the documents before it committed already: the login's own served call of it, a transaction of its own, so every
 * judge keyed on its transaction meets the documents before it as another transaction's, as the serial path's call
 * does. It is bound by the served path's own binding over the load file's per-call forms (apply/run.ts
 * encodedInputs), and sent as the login's Db sends it, in one flight: BEGIN, its entry (fence, then its role and
 * claims under the session's seal), its COPYs and statements, its deferred keys made immediate, and ROLLBACK. The
 * first statement the server refuses is the document's refusal, classified as the served call's (apply/run.ts
 * refusalOf); a call no statement of which refuses is a defect of the apply that refused it (LoadDefect).
 */
const calledRefusal = (
	replay: Replay,
	held: Claims,
	loading: LoadState,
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
		const frame = loadFrame(replay, held)
		const statements = inputs.written.statements
		/**
		 * The call's end as the served call's: its write's own SET CONSTRAINTS of the deferrable keys its rows touch, as its
		 * served flight sends it before COMMIT (wire/batch.ts immediateQueries, writeImmediate), then the load file's SET
		 * CONSTRAINTS ALL IMMEDIATE in place of the COMMIT it never sends, which fires what remains of the deferred queue
		 * in the order COMMIT fires it (PostgreSQL 19, trigger.c AfterTriggerFireDeferred, AfterTriggerSetState): each
		 * refused as the served call's COMMIT is.
		 */
		const ending: ReadonlyArray<WireQuery> = [
			...immediateQueries(frame.immediate),
			oneShotStatement(call.immediate, [])
		]
		const queries: ReadonlyArray<WireQuery> = [
			beginQuery,
			preparedStatement(call.prologue.fence, []),
			enterOf(loading.secret, frame),
			...statements,
			...ending,
			rollbackQuery
		]
		transaction.began()
		const answered = yield* flight(loading.session, queries)
		const answerAt = (index: number): Answer =>
			defined(answered.answers[index], "an answer of each query")
		const lost = (): LoadLost => new LoadLost({ answered: applied, committing: false })
		/** The entry's statements' positions, BEGIN's, the fence's and the entry's, which run as the login before the call's. */
		const entryAt = [0, 1, 2] as const
		for (const at of entryAt) {
			const answer = answerAt(at)
			if (answer._tag === "refused") {
				return yield* refusedStatement("entry", answer.error, applied)
			}
			if (answer._tag !== "result") {
				return yield* lost()
			}
		}
		const context = witnessContext(entry, () => inputs.again().stated)
		const answers = Array.from({ length: statements.length + ending.length }, (_, at) =>
			answerAt(entryAt.length + at)
		)
		const refusedAt = Arr.findFirstIndex(answers, (answer) => answer._tag !== "result")
		/** The call's ROLLBACK, whatever it met: its transaction, and everything it wrote, gone. */
		const rolledBack = answerAt(queries.length - 1)
		if (rolledBack._tag === "refused") {
			return yield* new LoadFailed({ answered: applied, step: "call", error: rolledBack.error })
		}
		if (rolledBack._tag !== "result") {
			return yield* lost()
		}
		transaction.ended()
		if (refusedAt._tag === "None") {
			return yield* new LoadDefect({ document })
		}
		const refused = defined(answers[refusedAt.value], "the call's refused answer")
		if (refused._tag !== "refused") {
			return yield* lost()
		}
		const classified =
			refusedAt.value < statements.length
				? refusalOf(refused.error, statementOrigin(inputs.written.sent, refusedAt.value), context)
				: refusalOf(refused.error, { kind: "commit" }, context)
		return yield* Effect.flip(classifiedFailure(classified))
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
 * An apply's end; its round trip in nanoseconds, its one flight's, the session's pace (`nanos`); and each phase's
 * nanoseconds (LoadApplyReport `millis`): the apply's flight, and a refused document's own call.
 */
interface Measured {
	readonly end: ApplyEnd
	readonly nanos: bigint
	readonly phases: {
		readonly apply: bigint
		readonly replay: bigint
	}
}

/**
 * Opens a login's load session for the scope (LoadSession): one session of the login `config` names, as its Db pool
 * connects one (pool/served.ts: its served file loaded, its connection, its startup options and controls), sealed once
 * (the session's secret, which every apply's entry enters its claims under), the server's max_locks_per_transaction,
 * read once, and the machine its ingest runs on (`machine`).
 */
export const openLoadSession = <L extends AnyLogin>(
	config: DbConfigShape<L>,
	machine: LoadMachine
): Effect.Effect<
	LoadSession,
	OpenError | ConnectRefusal | LoadFailed | LoadStale | LoadLost,
	Scope.Scope
> =>
	Effect.gen(function* () {
		const parsed = yield* Effect.fromResult(parseServedConfig(config))
		const login = yield* Effect.fromResult(
			loadServed(parsed.login.file, parsed.login.name, parsed.roles)
		)
		const session = yield* connectLoginSession({
			...loginConnection(parsed, login.role),
			startup: { kind: "login", options: login.startup },
			controls: login.controls
		})
		const opening: ReadonlyArray<FlightStep> = ["open", "open"]
		const answered = yield* flight(session, [
			oneShotStatement(login.prologue.seal, []),
			oneShotStatement(maxLocksRead, [])
		])
		const [sealed, locks] = yield* flightRows(opening, answered, noneAnswered)
		const secretText = sealed?.[0]?.[0]
		const lockCell = locks?.[0]?.[0]
		const maxLocksPerTransaction = Number(lockCell)
		if (secretText === undefined || secretText === "") {
			return defect("a load session's seal answered no secret")
		}
		if (lockCell === undefined || !Number.isSafeInteger(maxLocksPerTransaction)) {
			return defect(`max_locks_per_transaction read as ${String(lockCell)}`)
		}
		const pace = yield* Ref.make<Pace>(unmeasured)
		const pool = yield* Ref.make<HeldPool>({ kind: "none" })
		yield* Effect.addFinalizer(() => Ref.get(pool).pipe(Effect.flatMap(closeHeld)))
		const handle = loadSession(Object.freeze({}))
		states.set(handle, {
			session,
			secret: sessionSecret(secretText),
			maxLocksPerTransaction,
			pace,
			roles: parsed.roles,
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
		const world = yield* Effect.fromResult(installedRoleOf(loading.roles, load.call.worldRole))
		const replay: Replay = {
			installed: { world },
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
		const fits = locksFit(load.member, loaded.form.entries, loading.maxLocksPerTransaction)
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
						return verdict
					case "refused":
						return { kind: "refused", refusal: applyCallError(verdict.refusal) }
					case "bound":
						return { kind: "refused", refusal: applyCallError(boundRefusal(laws, verdict.refusal)) }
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
							apply: millis(phases.apply),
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
