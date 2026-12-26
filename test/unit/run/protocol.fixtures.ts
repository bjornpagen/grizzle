import {
	CopyDb,
	Deadline,
	DenQueue,
	json,
	load,
	QueryDb,
	principal,
	probeCache,
	read,
	readAtSnapshot,
	write
} from "@bjornpagen/grizzle-run"
import type {
	Encoded,
	Load,
	Login,
	Read,
	Role,
	Statement,
	ViolatingRows,
	WakeRequest,
	Write,
	WriteError
} from "@bjornpagen/grizzle-run"
/**
 * What protocol.test.ts reads: a hand-written login and programs in the generated module's form (docs/generated-module.md
 * "Program data"), a fake pg connection whose every reply a drawing scripts, the drawings, and the model of
 * the outcome the contract's "Errors" table states for each.
 */
import { element, type Gen } from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Cause,
	Clock,
	Duration,
	Effect,
	Exit,
	Fiber,
	Option,
	String as Str
} from "effect"
import { TestClock } from "effect/testing"
import { backgroundOf } from "#run/lessor.ts"
import { type BackendKey, failureOf, type StatementOutcome } from "#run/pg.ts"
import type { Lease, Session } from "#run/session.ts"

const statement = (name: string, text: string, advice: string): Statement => ({
	name,
	text,
	advice,
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
})

const encodedOf = <A>(value: A): Encoded<A> => ({ tag: "Encoded", value })

/** The fixture's role: claims `{ sub }`, run as `r_author`. */
const author: Role<"web", "author", { readonly sub: string }, false> = {
	login: "web",
	name: "author",
	dbRole: "r_author",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	claims: () => encodedOf({ sub: "user_1" }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

/** The fixture's login, every statement named as the compiler names them. */
export const login: Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1",
	connections: 2,
	loadConnections: 1,
	slaMillis: 10_000,
	fence: {
		sqlstate: "GZ001",
		constraint: "grizzle__fence",
		diagnose: statement("s_diagnose", "SELECT diagnose($1)", "")
	},
	domains: [{ schema: "qti", domain: "ItemId", constraint: "ItemId_check" }],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: statement("s_prologue", "SELECT prologue($1, $2, $3, $4, $5)", ""),
	cacheProbe: {
		read: statement("s_probe_read", "SELECT n FROM probe", ""),
		bump: statement("s_probe_bump", "SELECT bump()", "")
	},
	handshake: statement("s_handshake", "SELECT handshake()", ""),
	lease: statement("s_lease", "SELECT lease_binding($1, $2)", ""),
	verifier: {
		lockKey: "42",
		record: statement("s_record", "SELECT record_plan_verdict($1, $2, $3, $4)", ""),
		cases: []
	},
	roles: { author }
}

/** A read of one text column, many rows, advised. */
const titles: Read<{ readonly standard: string }, ReadonlyArray<string>, "web", "author"> = {
	tag: "Read",
	name: "titles",
	logins: ["web"],
	roles: ["author"],
	patterns: [{ constraint: "pattern standard", path: ["standard"] }],
	gate: { tag: "Ungated" },
	prepared: {
		statement: statement(
			"s_titles",
			'SELECT title FROM items WHERE standard = $1::"qti"."StandardId"',
			"INDEX_SCAN(i items_standard)"
		),
		encode: (i) => encodedOf([i.standard])
	},
	cardinality: "Many",
	children: [],
	decode: (level) => Arr.map(level.rows, (cells) => cells[0] ?? "")
}

/** Each refusal's violating key: the item it names, typed by its constraint's key column. */
type AlignKeys = {
	readonly "Alignment.key": { readonly item: string }
	readonly "Alignment.item": { readonly item: string }
}

const itemJson = (key: { readonly item: string }) => json.object([["item", json.of.text(key.item)]])

const expectedArmOf = (
	constraint: string,
	sqlstate: "23505" | "23514" | "23503" | "23P01",
	name: string,
	status: 200 | 404 | 409 | 422
) => ({
	constraint,
	sqlstate,
	arm: name,
	status,
	answer: name
})

const alignExpected = [
	expectedArmOf("alignment_turn", "23505", "busy", 200),
	expectedArmOf("alignment_score_check", "23514", "badScore", 422),
	expectedArmOf("alignment_doc_fkey", "23503", "missingDoc", 404),
	expectedArmOf("alignment_period_excl", "23P01", "overlap", 409)
] as const

/**
 * A write whose function can be refused for `Alignment.key` (a Detail violating) or `Alignment.item` (a Read violating),
 * and whose expected constraint arms cover all four constraint SQLSTATEs (23505, 23514, 23503, 23P01).
 */
const align: Write<{ readonly item: string }, string, AlignKeys, "web", "author", readonly []> = {
	tag: "Write",
	name: "align",
	logins: ["web"],
	roles: ["author"],
	patterns: [{ constraint: "pattern item", path: ["item"] }],
	calls: {
		author: {
			statement: statement("s_align", "SELECT * FROM w_align($1)", ""),
			encode: (i) => encodedOf([i.item])
		}
	},
	outcome: (rows) => rows[0]?.[0] ?? "",
	expected: alignExpected,
	footprint: { fixed: 4, perRow: [] },
	wakes: [],
	refusals: [
		{
			sqlstate: "23505",
			constraint: "alignment_pkey",
			id: "Alignment.key",
			violating: { tag: "Detail", decode: (detail) => [{ item: detail }] },
			keyJson: itemJson
		},
		{
			sqlstate: "23503",
			constraint: "alignment_item_fkey",
			id: "Alignment.item",
			violating: {
				tag: "Read",
				prepared: {
					statement: statement("s_violating", "SELECT item FROM alignment WHERE item = $1", ""),
					encode: (i) => encodedOf([i.item])
				},
				decode: (cells) => ({ item: cells[0] ?? "" })
			},
			keyJson: itemJson
		}
	]
}

/** How the fake server answers one message. */
export type Reply =
	| {
			readonly tag: "Ok"
			readonly command: string
			readonly rows: ReadonlyArray<ReadonlyArray<string>>
	  }
	| {
			readonly tag: "Server"
			readonly code: string
			readonly schema: string
			readonly dataType: string
			readonly constraint: string
			readonly detail: string
			readonly fatal: boolean
	  }
	| { readonly tag: "Lost" }
	| { readonly tag: "Silent" }

/** One message the runtime sent: its statement's name (`""` for an unnamed one) or its utility text. */
export type Sent = { readonly name: string; readonly text: string }

const text = (s: string): string => s

/**
 * The handshake's row: modes Off and Off, PostgreSQL 19, generic plans, JIT off, GEQO at 12, collapse limits 8, and a
 * transaction's share of the lock table, 64 entries.
 */
const handshakeRow: ReadonlyArray<string> = [
	"Off",
	"Off",
	"190000",
	"force_generic_plan",
	"f",
	"t",
	"12",
	"8",
	"8",
	"",
	"64"
]

/** The default reply: each statement's ordinary answer. */
export const ordinary = (sent: Sent): Reply => {
	switch (sent.name) {
		case "s_handshake":
			return { tag: "Ok", command: "SELECT", rows: [handshakeRow] }
		case "s_lease":
			return { tag: "Ok", command: "SELECT", rows: [[text("t")]] }
		case "s_titles":
			return { tag: "Ok", command: "SELECT", rows: [[text("a")], [text("b")]] }
		case "s_align":
			return { tag: "Ok", command: "SELECT", rows: [[text("aligned")]] }
		case "s_diagnose":
			return { tag: "Ok", command: "SELECT", rows: [[text("Migrated")]] }
		case "s_violating":
			return { tag: "Ok", command: "SELECT", rows: [] }
		case "":
			return {
				tag: "Ok",
				command:
					sent.text === "COMMIT"
						? "COMMIT"
						: Str.startsWith("BEGIN")(sent.text)
							? "BEGIN"
							: Str.startsWith("LOCK TABLE")(sent.text)
								? "LOCK"
								: "SELECT",
				rows: []
			}
		default:
			return { tag: "Ok", command: "SELECT", rows: [[text("")]] }
	}
}

const promised = (reply: Reply): Promise<StatementOutcome> => {
	switch (reply.tag) {
		case "Ok":
			return Promise.resolve({
				tag: "Answered",
				answer: { command: reply.command, rows: reply.rows }
			})
		case "Server":
			return Promise.resolve({
				tag: "Failed",
				failure: failureOf(
					Object.assign(new Error(reply.code), {
						code: reply.code,
						schema: reply.schema,
						dataType: reply.dataType,
						constraint: reply.constraint,
						detail: reply.detail,
						severity: reply.fatal ? "FATAL" : "ERROR"
					})
				)
			})
		case "Lost":
			return Promise.resolve({
				tag: "Failed",
				failure: { tag: "Lost", message: "connection lost" }
			})
		case "Silent":
			return Effect.runPromise(Effect.never)
	}
}

/**
 * What a scripted run recorded: every message sent, each silent reply handed out, each release, each cancellation,
 * each background task.
 */
interface Trace {
	readonly sent: Array<Sent>
	readonly silences: Array<Sent>
	readonly releases: Array<"clean" | "destroy">
	readonly cancels: Array<BackendKey>
	readonly background: Array<string>
}

/** A Session over a fake transport whose server answers by `script`. */
const scripted = (script: (sent: Sent) => Reply, record: Trace): Session => {
	const answer = (sent: Sent): Promise<StatementOutcome> => {
		record.sent.push(sent)
		const reply = script(sent)
		if (reply.tag === "Silent") {
			record.silences.push(sent)
		}
		return promised(reply)
	}
	const lease: Lease = {
		origin: "Fresh",
		connection: {
			statement: (name, t) => answer({ name, text: t }),
			utility: (t) => answer({ name: "", text: t }),
			copyIn: () => Effect.void,
			key: { tag: "Backend", key: { pid: 7, secret: 11 } }
		},
		release: (how) => Effect.sync(() => record.releases.push(how))
	}
	return {
		login,
		transport: {
			mode: { tag: "Direct", cancel: (key) => Effect.sync(() => record.cancels.push(key)) },
			acquire: Effect.succeed(lease),
			acquireFresh: Effect.succeed(lease),
			background: () => Effect.sync(() => record.background.push("task")),
			deploymentId: "d_1"
		},
		state: { scope: "Shared", facts: { tag: "Unknown" } }
	}
}

/** The call a case makes. */
type Call = "read" | "write"

/** The outcome a scenario must end in: a value, or an error's tag and the one field that tells it apart. */
type Outcome =
	| { readonly tag: "Value"; readonly value: unknown }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

/** Model a JavaScript caller with a wider set of principal names than the generated declarations.
 * A rejected program must send nothing, including the login prologue. */
export const runUnserved = (mismatch: "login" | "role") =>
	Effect.gen(function* () {
		const trace: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const session = scripted(ordinary, trace)
		const role: Role<string, string, { readonly sub: string }, false> = {
			...author,
			login: mismatch === "login" ? "service" : "web",
			name: mismatch === "role" ? "reader" : "author"
		}
		const who = principal(role, { sub: "user_1" })
		const query: Read<{ readonly standard: string }, ReadonlyArray<string>, string, string> = titles
		const change: Write<{ readonly item: string }, string, AlignKeys, string, string, readonly []> =
			align
		const run = <A, E>(op: Effect.Effect<A, E, QueryDb<string> | Deadline>) =>
			op.pipe(
				Deadline.within(Duration.millis(deadlineMillis)),
				Effect.provideService(QueryDb.of(who.login), session),
				Effect.result
			)
		const inputs = { standard: "S.1" }
		const rows = yield* run(read(query, inputs, who))
		const atSnapshot = yield* run(readAtSnapshot(query, inputs, who))
		const written = yield* run(write(change, { item: "item" }, who))
		return { rows, atSnapshot, written, sent: trace.sent.length }
	})

/**
 * Runs `call` under a fresh record against `script`, with a deadline of `deadlineMillis`, on a test clock: time stands
 * still until a silent reply is handed out, so no case's outcome depends on how fast its worker ran, and then moves on
 * past the deadline and the grace after it until the call ends.
 */
export const runScripted = (
	call: Call,
	script: (sent: Sent) => Reply,
	deadlineMillis: number
): Effect.Effect<{ readonly outcome: Outcome; readonly record: Trace }> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const session = scripted(script, record)
		const who = principal(author, { sub: "user_1" })
		const effect: Effect.Effect<
			unknown,
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
		> = call === "read"
			? read(titles, { standard: "S.1" }, who)
			: write(align, { item: "i_1" }, who)
		const fiber = yield* effect.pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.provideService(QueryDb.of("web"), session),
			Effect.forkChild
		)
		while (fiber.pollUnsafe() === undefined) {
			yield* record.silences.length > 0
				? TestClock.adjust(Duration.millis(deadlineMillis))
				: Effect.yieldNow
		}
		const exit = yield* Fiber.await(fiber)
		const outcome = outcomeOfExit(exit)
		return { outcome, record }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** The leader's and the follower's ends, and whether the follower ended while the leader still waited. */
interface SharedRun {
	readonly leader: Outcome
	readonly follower: Outcome
	readonly followerFirst: boolean
	readonly followerSent: number
}

/** A call's outcome, as the runs read it. */
const outcomeOfExit = (exit: Exit.Exit<unknown, WriteError<AlignKeys>>): Outcome =>
	Exit.match(exit, {
		onSuccess: (value): Outcome => ({ tag: "Value", value }),
		onFailure: (cause): Outcome =>
			cause.pipe(
				Cause.findErrorOption,
				Option.match({
					onNone: (): Outcome => ({ tag: "Error", error: "Defect", detail: String(cause) }),
					onSome: (error): Outcome => ({
						tag: "Error",
						error: error._tag,
						detail: detailOf(error)
					})
				})
			)
	})

/**
 * A cold session's first handshake never answers. A shared follower joins it with its own
 * deadline. An isolated Worker request must make its own handshake, which succeeds.
 */
export const runOverlappingReads = (
	leaderMillis: number,
	followerMillis: number,
	scope: "Shared" | "PerRequest"
): Effect.Effect<SharedRun> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const shared = scripted(
			(sent) =>
				sent.name === "s_handshake" && (scope === "Shared" || record.silences.length === 0)
					? { tag: "Silent" }
					: ordinary(sent),
			record
		)
		const session: Session =
			scope === "Shared"
				? shared
				: {
						...shared,
						state: { scope, facts: { tag: "Unknown" } }
					}
		const who = principal(author, { sub: "user_1" })
		const call = (millis: number) =>
			read(titles, { standard: "S.1" }, who).pipe(
				Deadline.within(Duration.millis(millis)),
				Effect.provideService(QueryDb.of("web"), session),
				Effect.exit,
				Effect.forkChild
			)
		const leader = yield* call(leaderMillis)
		while (record.silences.length === 0) {
			yield* Effect.yieldNow
		}
		const sentBefore = record.sent.length
		const follower = yield* call(followerMillis)
		yield* TestClock.adjust(Duration.millis(followerMillis))
		while (follower.pollUnsafe() === undefined && leader.pollUnsafe() === undefined) {
			yield* TestClock.adjust(Duration.millis(1))
		}
		const followerFirst = follower.pollUnsafe() !== undefined && leader.pollUnsafe() === undefined
		const followerSent = record.sent.length - sentBefore
		while (leader.pollUnsafe() === undefined || follower.pollUnsafe() === undefined) {
			yield* TestClock.adjust(Duration.millis(leaderMillis))
		}
		const leaderExit = yield* Fiber.join(leader)
		const followerExit = yield* Fiber.join(follower)
		return {
			leader: outcomeOfExit(leaderExit),
			follower: outcomeOfExit(followerExit),
			followerFirst,
			followerSent
		}
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** A read at its snapshot's run: its outcome, the snapshot it answered, and every message it sent. */
interface SnapshotRun {
	readonly outcome: Outcome
	readonly snapshot: string
	readonly sent: ReadonlyArray<Sent>
}

/** The snapshot text the scripted server answers `pg_current_snapshot()` with. */
export const scriptedSnapshot = "1000:1004:1001,1003"

/**
 * Runs `titles` at its snapshot on a warm session against the ordinary server, which answers the snapshot's read with
 * `scriptedSnapshot`.
 */
export const runSnapshotRead: Effect.Effect<SnapshotRun> = Effect.gen(function* () {
	const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
	const session = scripted(
		(sent) =>
			sent.name === "" && Str.startsWith("SELECT pg_catalog.pg_current_snapshot()")(sent.text)
				? { tag: "Ok", command: "SELECT", rows: [[scriptedSnapshot]] }
				: ordinary(sent),
		record
	)
	const who = principal(author, { sub: "user_1" })
	const exit = yield* readAtSnapshot(titles, { standard: "S.1" }, who).pipe(
		Deadline.within(Duration.millis(deadlineMillis)),
		Effect.provideService(QueryDb.of("web"), session),
		Effect.exit
	)
	return {
		outcome: outcomeOfExit(exit.pipe(Exit.map((r) => r.out))),
		snapshot: Exit.match(exit, { onSuccess: (r) => r.snapshot, onFailure: () => "" }),
		sent: record.sent
	}
}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

const violatingText = (violating: ViolatingRows<{ readonly item: string }>): string =>
	violating.tag === "Confirmed"
		? `Confirmed ${Arr.join(
				Arr.map(violating.rows, (row) => row.key.item),
				","
			)}`
		: "ConcurrentChange"

const detailOf = (error: WriteError<AlignKeys>): string => {
	switch (error._tag) {
		case "NotPermitted":
			return error._tag
		case "Stale":
			return error.reason
		case "Unavailable":
			return error.phase
		case "CommitUnknown":
			return error.phase
		case "DomainRefused":
			return `${error.schema}.${error.domain}`
		case "Refused":
			return `${error.constraint} ${violatingText(error.violating)}`
		case "InputRefused":
			return Arr.join(error.fault.path, ".")
		case "OverShare":
			return `${error.taking} of ${error.share}`
		case "EngineFault":
			return error.sqlstate
	}
}

/** A reply the generator draws for one message of the call's pipeline: its ordinary answer, or a failure. */
type Drawn = { readonly tag: "Ordinary" } | Reply

const failing: ReadonlyArray<Drawn> & Readonly<{ 0: Drawn }> = [
	{
		tag: "Server",
		code: "23505",
		schema: "qti",
		dataType: "",
		constraint: "alignment_pkey",
		detail: "i_1",
		fatal: false
	},
	{
		tag: "Server",
		code: "23503",
		schema: "qti",
		dataType: "",
		constraint: "alignment_item_fkey",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "ItemId",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "web",
		dataType: "ItemId",
		constraint: "ItemId_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		schema: "qti",
		dataType: "",
		constraint: "some_table_check",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "GZ001",
		schema: "",
		dataType: "",
		constraint: "grizzle__fence",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "42883",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "57014",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "25P04",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "57P01",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "42501",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "53100",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "57P05",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "25P03",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "53200",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "XX000",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "08P01",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: true
	},
	{
		tag: "Server",
		code: "23514",
		schema: "",
		dataType: "",
		constraint: "pattern item",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "2201B",
		schema: "",
		dataType: "",
		constraint: "",
		detail: "",
		fatal: false
	},
	{ tag: "Lost" },
	{ tag: "Silent" }
]

/** One drawn case: the call and the reply to each of its four messages (BEGIN, the prologue, the statement, COMMIT). */
interface Drawing {
	readonly call: Call
	readonly replies: Replies
}

type Replies = readonly [Drawn, Drawn, Drawn, Drawn]

const ordinaryReply: Drawn = { tag: "Ordinary" }

/** The replies with `at`'s replaced by `failure`. */
const failingAt = (at: 0 | 1 | 2 | 3, failure: Drawn): Replies => [
	at === 0 ? failure : ordinaryReply,
	at === 1 ? failure : ordinaryReply,
	at === 2 ? failure : ordinaryReply,
	at === 3 ? failure : ordinaryReply
]

/**
 * Every pipeline's replies the contract tells apart: all ordinary, or one failure at one of its four messages (the
 * first failure decides the outcome, so the replies after it are ordinary).
 */
const replyings: ReadonlyArray<Replies> & Readonly<{ 0: Replies }> = [
	[ordinaryReply, ordinaryReply, ordinaryReply, ordinaryReply],
	...Arr.flatMap([0, 1, 2, 3] as const, (at) => Arr.map(failing, (f) => failingAt(at, f)))
]

/** The call and its replies: every call with every pipeline's replies. */
export const drawingGen: Gen<Drawing> = (source) => ({
	call: source.draw(element(["read", "write"] as const)),
	replies: source.draw(element(replyings))
})

/** The position of a message in the call's pipeline, or -1 for a message outside it (handshake, diagnosis, violating). */
const positionOf = (sent: Sent): number =>
	sent.name === ""
		? Str.startsWith("BEGIN")(sent.text)
			? 0
			: sent.text === "COMMIT"
				? 3
				: -1
		: sent.name === "s_prologue"
			? 1
			: sent.name === "s_titles" || sent.name === "s_align"
				? 2
				: -1

/**
 * The server a drawing scripts: the call's own pipeline (the first four pipeline messages) answers as drawn; every
 * other message (the handshake, a diagnosis, a violating's transaction) answers ordinarily.
 */
export const scriptOf = (drawing: Drawing): ((sent: Sent) => Reply) => {
	const seen = { count: 0 }
	return (sent) => {
		const position = positionOf(sent)
		if (position < 0 || seen.count >= drawing.replies.length) {
			return ordinary(sent)
		}
		seen.count += 1
		const drawn = drawing.replies[position] ?? { tag: "Ordinary" }
		return drawn.tag === "Ordinary" ? ordinary(sent) : drawn
	}
}

/** The call's deadline: short, so a silent server's case ends quickly. */
export const deadlineMillis = 200

const driftCodes: ReadonlySet<string> = new Set(["3F000", "42501", "42704", "42883"])

/**
 * The model: what docs/generated-module.md "Errors" says a drawing ends in, read off the drawing alone, a second
 * statement of the classification beside run.ts's. Silence anywhere is the deadline's; else the first failure in
 * pipeline order decides.
 */
export const modelOf = (
	drawing: Drawing
): { readonly outcome: Outcome; readonly cancels: boolean } => {
	const write = drawing.call === "write"
	const replies: ReadonlyArray<Drawn> = drawing.replies
	if (Arr.some(replies, (r) => r.tag === "Silent")) {
		return {
			outcome: write
				? { tag: "Error", error: "CommitUnknown", detail: "deadline" }
				: { tag: "Error", error: "Unavailable", detail: "deadline" },
			cancels: true
		}
	}
	const at = Arr.findFirstIndex(replies, (r) => r.tag === "Server" || r.tag === "Lost")
	const failure = Arr.findFirst(replies, (r) => r.tag === "Server" || r.tag === "Lost")
	const commitUnknown: Outcome = { tag: "Error", error: "CommitUnknown", detail: "connection" }
	const outcome = Option.match(failure, {
		onNone: (): Outcome => ({ tag: "Value", value: write ? "aligned" : ["a", "b"] }),
		onSome: (f): Outcome => {
			if (f.tag !== "Server") {
				return write ? commitUnknown : { tag: "Error", error: "Unavailable", detail: "connection" }
			}
			if (f.fatal) {
				const detail = f.code === "25P04" ? "deadline" : "connection"
				return write && Option.exists(at, (i) => i === 3)
					? { tag: "Error", error: "CommitUnknown", detail }
					: { tag: "Error", error: "Unavailable", detail }
			}
			if (write && f.code === "23505" && f.constraint === "alignment_pkey") {
				return { tag: "Error", error: "Refused", detail: "Alignment.key Confirmed i_1" }
			}
			if (write && f.code === "23503" && f.constraint === "alignment_item_fkey") {
				return { tag: "Error", error: "Refused", detail: "Alignment.item ConcurrentChange" }
			}
			if (
				(f.code === "23514" && f.constraint === (write ? "pattern item" : "pattern standard")) ||
				f.code === "2201B"
			) {
				return { tag: "Error", error: "InputRefused", detail: write ? "item" : "standard" }
			}
			if (
				f.code === "23514" &&
				f.schema === "qti" &&
				f.dataType === "ItemId" &&
				f.constraint === "ItemId_check"
			) {
				return { tag: "Error", error: "DomainRefused", detail: "qti.ItemId" }
			}
			if (f.code === "GZ001" || driftCodes.has(f.code) || Str.startsWith("23")(f.code)) {
				return { tag: "Error", error: "Stale", detail: "Migrated" }
			}
			return f.code === "57014" || f.code === "25P04"
				? { tag: "Error", error: "Unavailable", detail: "deadline" }
				: { tag: "Error", error: "Unavailable", detail: "server" }
		}
	})
	return { outcome, cancels: false }
}

/** A drawing's situation: the outcome it reaches. */
export type Situation =
	| "a value"
	| "a refusal confirmed"
	| "a refusal after a concurrent change"
	| "a domain refusal"
	| "a pattern refused"
	| "a stale binding"
	| "unavailable past the deadline"
	| "unavailable, the connection lost"
	| "unavailable, the server refused"
	| "commit unknown, the connection lost"
	| "commit unknown, the server ended at COMMIT"
	| "commit unknown past the deadline"

/** Every situation, for the property's required list. */
export const situations: ReadonlyArray<Situation> & Readonly<{ 0: Situation }> = [
	"a value",
	"a refusal confirmed",
	"a refusal after a concurrent change",
	"a domain refusal",
	"a pattern refused",
	"a stale binding",
	"unavailable past the deadline",
	"unavailable, the connection lost",
	"unavailable, the server refused",
	"commit unknown, the connection lost",
	"commit unknown, the server ended at COMMIT",
	"commit unknown past the deadline"
]

/** Whether a drawing's pipeline answered ordinarily until the server ended its session at COMMIT. */
const endedAtCommit = (drawing: Drawing): boolean => {
	const [begin, prologue, statement, commit] = drawing.replies
	return (
		begin.tag === "Ordinary" &&
		prologue.tag === "Ordinary" &&
		statement.tag === "Ordinary" &&
		commit.tag === "Server" &&
		commit.fatal
	)
}

/** The situation a drawing's outcome is. */
export const situationOf = (outcome: Outcome, drawing: Drawing): Situation => {
	if (outcome.tag === "Value") {
		return "a value"
	}
	switch (outcome.error) {
		case "Refused":
			return Str.endsWith("ConcurrentChange")(outcome.detail)
				? "a refusal after a concurrent change"
				: "a refusal confirmed"
		case "DomainRefused":
			return "a domain refusal"
		case "InputRefused":
			return "a pattern refused"
		case "Stale":
			return "a stale binding"
		case "CommitUnknown":
			return outcome.detail === "deadline"
				? "commit unknown past the deadline"
				: endedAtCommit(drawing)
					? "commit unknown, the server ended at COMMIT"
					: "commit unknown, the connection lost"
		default:
			return outcome.detail === "deadline"
				? "unavailable past the deadline"
				: outcome.detail === "connection"
					? "unavailable, the connection lost"
					: "unavailable, the server refused"
	}
}

/** What the cache probe's two reads answer: two counts, one count twice, or a read of no row. */
export type ProbeReads = "a bumped count" | "one count twice" | "no row"

const probeRows: Readonly<
	Record<
		ProbeReads,
		readonly [ReadonlyArray<ReadonlyArray<string>>, ReadonlyArray<ReadonlyArray<string>>]
	>
> = {
	"a bumped count": [[["1"]], [["2"]]],
	"one count twice": [[["1"]], [["1"]]],
	"no row": [[], []]
}

/**
 * The cache probe over a server whose two reads answer `reads`: passed, refused Unavailable `cache` (the binding caches
 * reads), or a defect (a read of no row is the server's broken contract, never a probe passed).
 */
export const runProbe = (reads: ProbeReads): Effect.Effect<"passed" | "cache" | "defect"> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const [first, second] = probeRows[reads]
		let readsSeen = 0
		const session = scripted((sent) => {
			if (sent.name !== "s_probe_read") {
				return ordinary(sent)
			}
			readsSeen += 1
			return { tag: "Ok", command: "SELECT", rows: readsSeen === 1 ? first : second }
		}, record)
		const exit = yield* Effect.exit(
			probeCache("web").pipe(
				Deadline.within(Duration.millis(deadlineMillis)),
				Effect.provideService(QueryDb.of("web"), session)
			)
		)
		return Exit.match(exit, {
			onSuccess: () => "passed" as const,
			onFailure: (cause) =>
				cause.pipe(
					Cause.findErrorOption,
					Option.match({
						onNone: () => "defect" as const,
						onSome: (error) => (error.phase === "cache" ? ("cache" as const) : ("defect" as const))
					})
				)
		})
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** A write whose connection rejects with a raw Node system error (5-char errno, no PG severity). */
export const runNodeErrnoWrite = (errno: string): Effect.Effect<Outcome> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const base = scripted(ordinary, record)
		const errnoAcquire = Effect.map(base.transport.acquire, (lease) => ({
			...lease,
			connection: {
				...lease.connection,
				statement: (
					name: string,
					statementText: string,
					values: ReadonlyArray<string | Uint8Array>
				) =>
					name === "s_align"
						? Promise.resolve({
								tag: "Failed" as const,
								failure: failureOf(Object.assign(new Error(`write ${errno}`), { code: errno }))
							})
						: lease.connection.statement(name, statementText, values)
			}
		}))
		const session: Session = {
			...base,
			transport: {
				...base.transport,
				acquire: errnoAcquire,
				acquireFresh: errnoAcquire
			}
		}
		const who = principal(author, { sub: "user_1" })
		const exit = yield* write(align, { item: "i_1" }, who).pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.provideService(QueryDb.of("web"), session),
			Effect.exit
		)
		return outcomeOfExit(exit)
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

const alignLoad: Load<
	{ readonly batch: string },
	{ readonly item: string },
	string,
	AlignKeys,
	"web",
	"author",
	readonly []
> = {
	tag: "Load",
	name: "alignLoad",
	logins: ["web"],
	roles: ["author"],
	patterns: align.patterns,
	stagingTables: [
		{
			copy: "COPY stage FROM STDIN (FORMAT BINARY)",
			columns: [{ name: "item", type: "text" }],
			encode: () => encodedOf([new Uint8Array([1])])
		}
	],
	calls: {
		author: {
			statement: statement("s_align_load", "SELECT * FROM l_align($1)", ""),
			encode: (p) => encodedOf([p.batch])
		}
	},
	expected: align.expected,
	footprint: align.footprint,
	wakes: [],
	refusals: align.refusals
}

/**
 * Runs a two-document load whose COMMIT succeeds (document 1 Applied, document 2 Refused on a `Read`-violating
 * constraint) and whose post-COMMIT `s_violating` lookup fails with `Lost` or `Stale`.
 */
export const runPostCommitLoad = (
	postReadFault: "Lost" | "Stale"
): Effect.Effect<{ readonly outcome: Outcome; readonly sent: ReadonlyArray<Sent> }> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const session = scripted((sent) => {
			if (sent.name === "s_align_load") {
				return {
					tag: "Ok",
					command: "SELECT",
					rows: [["2", "0", "23503", "", "", "alignment_item_fkey", ""]]
				}
			}
			if (sent.name === "s_violating") {
				return postReadFault === "Lost"
					? { tag: "Lost" }
					: {
							tag: "Server",
							code: "GZ001",
							schema: "",
							dataType: "",
							constraint: "grizzle__fence",
							detail: "",
							fatal: false
						}
			}
			return ordinary(sent)
		}, record)
		const who = principal(author, { sub: "user_1" })
		const exit = yield* load(
			alignLoad,
			{ batch: "b_1" },
			[{ item: "i_1" }, { item: "i_2" }],
			who
		).pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.provideService(CopyDb.of("web"), session),
			Effect.exit
		)
		return { outcome: outcomeOfExit(exit), sent: record.sent }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** Ordered trace of a cold call's lease acquisitions, cache probes, commit, release, and deferred verifier scheduling. */
interface ColdCallRun {
	readonly outcome: Outcome
	readonly acquires: number
	readonly probeStatements: number
	readonly events: ReadonlyArray<string>
}

/**
 * Runs a cold read or write on a `PerRequest` or `Shared` session over `Hyperdrive` or direct `Pooled` transport with
 * one plan-verifier case under mode `Off`, recording the exact order of acquire, probe, commit, release, and background
 * verifier scheduling.
 */
export const runColdCall = (
	scope: "PerRequest" | "Shared",
	pooler: "Hyperdrive" | "Pooled",
	call: Call
): Effect.Effect<ColdCallRun> =>
	Effect.gen(function* () {
		const events: Array<string> = []
		let acquires = 0
		let probeStatements = 0
		let probeReads = 0
		const answer = (sent: Sent): Promise<StatementOutcome> => {
			if (sent.name === "s_probe_read" || sent.name === "s_probe_bump") {
				probeStatements += 1
				events.push("probe")
				if (sent.name === "s_probe_read") {
					probeReads += 1
					return promised({ tag: "Ok", command: "SELECT", rows: [[String(probeReads)]] })
				}
				return promised({ tag: "Ok", command: "SELECT", rows: [["1"]] })
			}
			if (sent.name === "s_handshake") {
				events.push("handshake")
				return promised(ordinary(sent))
			}
			if (sent.name === "s_lease") {
				events.push("lease")
			}
			if (sent.name === "" && sent.text === "COMMIT") {
				events.push("commit")
			}
			return promised(ordinary(sent))
		}
		const acquireLease: Effect.Effect<Lease> = Effect.sync(() => {
			acquires += 1
			events.push("acquire")
			return {
				origin: "Fresh" as const,
				connection: {
					statement: (name, text) => answer({ name, text }),
					utility: (text) => answer({ name: "", text }),
					copyIn: () => Effect.void,
					key: { tag: "Pooled" as const }
				},
				release: (how) =>
					Effect.sync(() => {
						events.push(`release:${how}`)
					})
			}
		})
		const loginWithVerifier: Login<"web", { readonly author: typeof author }> = {
			...login,
			verifier: {
				...login.verifier,
				cases: [
					{
						statement: "s_titles",
						prepare: "PREPARE v_titles AS SELECT 1",
						explain: { On: "EXPLAIN SELECT 1", Off: "EXPLAIN SELECT 1" },
						deallocate: "DEALLOCATE v_titles",
						verdictOf: () => ({ tag: "Agrees" as const })
					}
				]
			}
		}
		const session: Session = {
			login: loginWithVerifier,
			transport: {
				mode: { tag: pooler },
				acquire: acquireLease,
				acquireFresh: acquireLease,
				background: () =>
					Effect.sync(() => {
						events.push("verify")
					}),
				deploymentId: "d_cold"
			},
			state:
				scope === "PerRequest"
					? { scope: "PerRequest", facts: { tag: "Unknown" } }
					: { scope: "Shared", facts: { tag: "Unknown" } }
		}
		const who = principal(author, { sub: "user_1" })
		const effect: Effect.Effect<
			unknown,
			WriteError<AlignKeys>,
			QueryDb<"web"> | Deadline
		> = call === "read"
			? read(titles, { standard: "S.1" }, who)
			: write(align, { item: "i_1" }, who)
		const exit = yield* effect.pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.provideService(QueryDb.of("web"), session),
			Effect.exit
		)
		return {
			outcome: outcomeOfExit(exit),
			acquires,
			probeStatements,
			events
		}
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

/** A waking case: the call, how it ends, and its wake/queue mode (non-empty wakes statically require DenQueue). */
export interface WakingCase {
	readonly call: "write" | "load"
	readonly ending: "committed" | "expected conflict" | "refused" | "commit unknown"
	readonly mode: WakingMode
}

export const wakingCalls = ["write", "load"] as const
export const wakingEndings = [
	"committed",
	"expected conflict",
	"refused",
	"commit unknown"
] as const
export const wakingModes = [
	"two flows with queue",
	"two flows with dying queue",
	"none with queue",
	"none without queue",
	"none with dying queue"
] as const

type WakingMode = (typeof wakingModes)[number]

/** The flows the waking programs name, as the compiler orders them. */
export const wakingFlows = ["Grading", "Intake"] as const

/** The moment a waking case's call is made at, and the UTC minute it falls in. */
const wakingAtMillis = 125_000
export const wakingMinuteMillis = 120_000

const serverError = (code: string, constraint: string): Reply => ({
	tag: "Server",
	code,
	schema: "",
	dataType: "",
	constraint,
	detail: "",
	fatal: false
})

/** The fake server of a waking case: the call's own statement or its COMMIT answered as the ending says. */
const wakingScript =
	(ending: WakingCase["ending"]) =>
	(sent: Sent): Reply => {
		const own = sent.name === "s_align" || sent.name === "s_align_load"
		if (own && ending === "expected conflict") {
			return serverError("23505", "alignment_turn")
		}
		if (own && ending === "refused") {
			return serverError("23503", "alignment_item_fkey")
		}
		if (sent.name === "s_align_load") {
			return {
				tag: "Ok",
				command: "SELECT",
				rows: [["2", "0", "23503", "", "", "alignment_item_fkey", ""]]
			}
		}
		if (sent.name === "" && sent.text === "COMMIT" && ending === "commit unknown") {
			return { tag: "Silent" }
		}
		return ordinary(sent)
	}

/**
 * Runs a waking case: the write or the load, its program's `wakes` as the case says, at `wakingAtMillis` on a test
 * clock, on a session whose background work is the runtime's own (`backgroundOf` on a freezable host, every task awaited
 * before the run answers), under the case's `DenQueue`. Answers the call's outcome, every statement its session was
 * sent, and every ring the queue was handed.
 */
export const runWaking = (
	c: WakingCase
): Effect.Effect<{
	readonly outcome: Outcome
	readonly sent: ReadonlyArray<Sent>
	readonly rings: ReadonlyArray<ReadonlyArray<WakeRequest>>
}> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [], background: [] }
		const tasks: Array<Promise<unknown>> = []
		const rings: Array<ReadonlyArray<WakeRequest>> = []
		const base = scripted(wakingScript(c.ending), record)
		const session: Session = {
			...base,
			transport: {
				...base.transport,
				background: backgroundOf({ tag: "Freezable", waitUntil: (task) => void tasks.push(task) })
			}
		}
		const who = principal(author, { sub: "user_1" })
		const queueOf = (dies: boolean) => ({
			ring: (rung: ReadonlyArray<WakeRequest>) =>
				dies ? Effect.die("the queue is down") : Effect.sync(() => void rings.push(rung))
		})
		const runQuiet = (): Effect.Effect<unknown, WriteError<AlignKeys>, Deadline> =>
			c.call === "write"
				? write(align, { item: "i_1" }, who).pipe(Effect.provideService(QueryDb.of("web"), session))
				: load(alignLoad, { batch: "b_1" }, [{ item: "i_1" }, { item: "i_2" }], who).pipe(
						Effect.provideService(CopyDb.of("web"), session)
					)
		const runWakingCall = (): Effect.Effect<unknown, WriteError<AlignKeys>, Deadline | DenQueue> =>
			c.call === "write"
				? write({ ...align, wakes: wakingFlows }, { item: "i_1" }, who).pipe(
						Effect.provideService(QueryDb.of("web"), session)
					)
				: load(
						{ ...alignLoad, wakes: wakingFlows },
						{ batch: "b_1" },
						[{ item: "i_1" }, { item: "i_2" }],
						who
					).pipe(Effect.provideService(CopyDb.of("web"), session))
		const queued: Effect.Effect<unknown, WriteError<AlignKeys>, Deadline> = (() => {
			switch (c.mode) {
				case "two flows with queue":
					return runWakingCall().pipe(Effect.provideService(DenQueue, queueOf(false)))
				case "two flows with dying queue":
					return runWakingCall().pipe(Effect.provideService(DenQueue, queueOf(true)))
				case "none with queue":
					return runQuiet().pipe(Effect.provideService(DenQueue, queueOf(false)))
				case "none with dying queue":
					return runQuiet().pipe(Effect.provideService(DenQueue, queueOf(true)))
				case "none without queue":
					return runQuiet()
			}
		})()
		yield* TestClock.adjust(Duration.millis(wakingAtMillis))
		const fiber = yield* queued.pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.forkChild
		)
		while (fiber.pollUnsafe() === undefined) {
			yield* record.silences.length > 0
				? TestClock.adjust(Duration.millis(deadlineMillis))
				: Effect.yieldNow
		}
		const exit = yield* Fiber.await(fiber)
		yield* Effect.forEach(tasks, (task) => Effect.promise(() => task))
		return { outcome: outcomeOfExit(exit), sent: record.sent, rings }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)
