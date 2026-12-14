import { Deadline, QueryDb, principal, read, write } from "@bjornpagen/grizzle-run"
import type {
	Encoded,
	Login,
	Read,
	Role,
	Statement,
	ViolatingRows,
	Write,
	WriteError
} from "@bjornpagen/grizzle-run"
/**
 * What protocol.test.ts reads: a hand-written login and programs in the generated module's form (docs/generated-module.md
 * "Program data"), a fake pg connection whose every reply a drawing scripts, the drawings, and the model of
 * the outcome the contract's "Errors" table states for each.
 */
import { constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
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
import { type Answer, StatementFailed } from "#run/pg.ts"
import type { Lease, Session } from "#run/session.ts"

const statement = (name: string, text: string, advice: string): Statement => ({
	name,
	text,
	advice,
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
})

const encodedOf = <A>(value: A): Encoded<A> => ({ tag: "Encoded", value })

/** The fixture's role: claims `{ sub }`, run as `r__qti__author`. */
const author: Role<"author", { readonly sub: string }> = {
	name: "author",
	dbRole: "r__qti__author",
	claims: () => encodedOf({ sub: "user_1" }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

/** The fixture's login, every statement named as the compiler names them. */
const login: Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "f_1",
	contractId: "c_1",
	connections: 2,
	loadConnections: 1,
	slaMillis: 20,
	fence: {
		sqlstate: "GZ001",
		constraint: "grizzle__fence",
		diagnose: statement("s__diagnose", "SELECT diagnose($1)", "")
	},
	domains: [
		{ constraint: "pattern__check", domain: "ItemId" },
		{ constraint: "pattern__check", domain: "StandardId" }
	],
	prologue: statement("s__prologue", "SELECT prologue($1, $2, $3, $4, $5)", ""),
	cacheProbe: {
		read: statement("s__probe_read", "SELECT n FROM probe", ""),
		bump: statement("s__probe_bump", "SELECT bump()", "")
	},
	handshake: statement("s__handshake", "SELECT handshake()", ""),
	lease: {
		statement: statement("s__lease", "SELECT lease_binding($1, $2)", ""),
		ttlMillis: 3_600_000
	},
	verifier: {
		lockKey: "42",
		record: statement("s__record", "SELECT record_plan_verdict($1, $2, $3, $4)", ""),
		cases: []
	},
	roles: { author }
}

/** A read of one text column, many rows, advised. */
const titles: Read<{ readonly standard: string }, ReadonlyArray<string>, "author"> = {
	tag: "Read",
	name: "titles",
	roles: ["author"],
	prepared: {
		statement: statement(
			"s__titles",
			'SELECT title FROM items WHERE standard = $1::"qti"."StandardId"',
			"INDEX_SCAN(i items__standard__idx)"
		),
		encode: (i) => encodedOf([i.standard])
	},
	cardinality: "Many",
	decode: (rows) => Arr.map(rows, (cells) => cells[0] ?? "")
}

/** A write whose function can be refused for `Alignment.key` (a Detail violating) or `Alignment.item` (a Read violating). */
const align: Write<
	{ readonly item: string },
	string,
	"Alignment.key" | "Alignment.item",
	"author"
> = {
	tag: "Write",
	name: "align",
	roles: ["author"],
	calls: {
		author: {
			statement: statement("s__align", "SELECT * FROM w__align($1)", ""),
			encode: (i) => encodedOf([i.item])
		}
	},
	outcome: (rows) => rows[0]?.[0] ?? "",
	refusals: [
		{
			sqlstate: "23505",
			constraint: "alignment__pkey",
			id: "Alignment.key",
			violating: { tag: "Detail", decode: (detail) => [detail] }
		},
		{
			sqlstate: "23503",
			constraint: "item",
			id: "Alignment.item",
			violating: {
				tag: "Read",
				prepared: {
					statement: statement("s__violating", "SELECT item FROM alignment WHERE item = $1", ""),
					encode: (i) => encodedOf([i.item])
				},
				decode: (cells) => cells[0] ?? ""
			}
		}
	]
}

/** How the fake server answers one message. */
type Reply =
	| {
			readonly tag: "Ok"
			readonly command: string
			readonly rows: ReadonlyArray<ReadonlyArray<string>>
	  }
	| {
			readonly tag: "Server"
			readonly code: string
			readonly constraint: string
			readonly dataType: string
			readonly detail: string
			readonly fatal: boolean
	  }
	| { readonly tag: "Lost" }
	| { readonly tag: "Silent" }

/** One message the runtime sent: its statement's name (`""` for an unnamed one) or its utility text. */
type Sent = { readonly name: string; readonly text: string }

const text = (s: string): string => s

/** The handshake's row: modes Off and Off, PostgreSQL 19, generic plans, JIT off, GEQO at 12, collapse limits 8. */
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
	""
]

/** The default reply: each statement's ordinary answer. */
const ordinary = (sent: Sent): Reply => {
	switch (sent.name) {
		case "s__handshake":
			return { tag: "Ok", command: "SELECT", rows: [handshakeRow] }
		case "s__titles":
			return { tag: "Ok", command: "SELECT", rows: [[text("a")], [text("b")]] }
		case "s__align":
			return { tag: "Ok", command: "SELECT", rows: [[text("aligned")]] }
		case "s__diagnose":
			return { tag: "Ok", command: "SELECT", rows: [[text("Migrated")]] }
		case "s__violating":
			return { tag: "Ok", command: "SELECT", rows: [] }
		case "":
			return {
				tag: "Ok",
				command:
					sent.text === "COMMIT"
						? "COMMIT"
						: Str.startsWith("BEGIN")(sent.text)
							? "BEGIN"
							: "SELECT",
				rows: []
			}
		default:
			return { tag: "Ok", command: "SELECT", rows: [[text("")]] }
	}
}

const promised = (reply: Reply): Promise<Answer> => {
	switch (reply.tag) {
		case "Ok":
			return Promise.resolve({ command: reply.command, rows: reply.rows })
		case "Server":
			return Promise.reject(
				new StatementFailed({
					failure: {
						tag: "Server",
						code: reply.code,
						constraint: reply.constraint,
						dataType: reply.dataType,
						detail: reply.detail,
						message: reply.code,
						fatal: reply.fatal
					}
				})
			)
		case "Lost":
			return Promise.reject(
				new StatementFailed({ failure: { tag: "Lost", message: "connection lost" } })
			)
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
	readonly cancels: Array<number>
	readonly background: Array<string>
}

/** A Session over a fake transport whose server answers by `script`. */
const scripted = (script: (sent: Sent) => Reply, record: Trace): Session => {
	const answer = (sent: Sent): Promise<Answer> => {
		record.sent.push(sent)
		const reply = script(sent)
		if (reply.tag === "Silent") {
			record.silences.push(sent)
		}
		return promised(reply)
	}
	const lease: Lease = {
		connection: {
			statement: (name, t) => answer({ name, text: t }),
			utility: (t) => answer({ name: "", text: t }),
			copyIn: () => Effect.void,
			backend: 7
		},
		release: (how) => Effect.sync(() => record.releases.push(how))
	}
	return {
		login,
		transport: {
			mode: { tag: "Direct", cancel: (backend) => Effect.sync(() => record.cancels.push(backend)) },
			acquire: Effect.succeed(lease),
			background: () => Effect.sync(() => record.background.push("task")),
			deploymentId: "d_1"
		},
		state: { facts: { tag: "Unknown" }, leaseRenewedAt: Number.MAX_SAFE_INTEGER }
	}
}

/** The call a case makes. */
type Call = "read" | "write"

/** The outcome a scenario must end in: a value, or an error's tag and the one field that tells it apart. */
type Outcome =
	| { readonly tag: "Value"; readonly value: unknown }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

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
			WriteError<"Alignment.key" | "Alignment.item">,
			QueryDb | Deadline
		> = call === "read"
			? read(titles, { standard: "S.1" }, who)
			: write(align, { item: "i_1" }, who)
		const fiber = yield* effect.pipe(
			Deadline.within(Duration.millis(deadlineMillis)),
			Effect.provideService(QueryDb, session),
			Effect.forkChild
		)
		while (fiber.pollUnsafe() === undefined) {
			yield* record.silences.length > 0
				? TestClock.adjust(Duration.millis(deadlineMillis))
				: Effect.yieldNow
		}
		const exit = yield* Fiber.await(fiber)
		const outcome: Outcome = Exit.match(exit, {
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
		return { outcome, record }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)

const violatingText = (violating: ViolatingRows): string =>
	violating.tag === "Confirmed" ? `Confirmed ${Arr.join(violating.keys, ",")}` : "ConcurrentChange"

const detailOf = (error: WriteError<"Alignment.key" | "Alignment.item">): string => {
	switch (error._tag) {
		case "Stale":
			return error.reason
		case "Unavailable":
			return error.phase
		case "CommitUnknown":
			return error.phase
		case "DomainRefused":
			return error.domain
		case "Refused":
			return `${error.constraint} ${violatingText(error.violating)}`
		case "InputRefused":
			return Arr.join(error.fault.path, ".")
	}
}

/** A reply the generator draws for one message of the call's pipeline: its ordinary answer, or a failure. */
type Drawn = { readonly tag: "Ordinary" } | Reply

const failing: ReadonlyArray<Drawn> & Readonly<{ 0: Drawn }> = [
	{
		tag: "Server",
		code: "23505",
		constraint: "alignment__pkey",
		dataType: "",
		detail: "i_1",
		fatal: false
	},
	{ tag: "Server", code: "23503", constraint: "item", dataType: "", detail: "", fatal: false },
	{
		tag: "Server",
		code: "23514",
		constraint: "pattern__check",
		dataType: "ItemId",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		constraint: "pattern__check",
		dataType: "StandardId",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		constraint: "pattern__check",
		dataType: "OtherDomain",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "23514",
		constraint: "some_table__check",
		dataType: "",
		detail: "",
		fatal: false
	},
	{
		tag: "Server",
		code: "GZ001",
		constraint: "grizzle__fence",
		dataType: "",
		detail: "",
		fatal: false
	},
	{ tag: "Server", code: "42883", constraint: "", dataType: "", detail: "", fatal: false },
	{ tag: "Server", code: "57014", constraint: "", dataType: "", detail: "", fatal: false },
	{ tag: "Server", code: "25P04", constraint: "", dataType: "", detail: "", fatal: true },
	{ tag: "Server", code: "57P01", constraint: "", dataType: "", detail: "", fatal: true },
	{ tag: "Server", code: "42501", constraint: "", dataType: "", detail: "", fatal: false },
	{ tag: "Lost" },
	{ tag: "Silent" }
]

/** One drawn case: the call and the reply to each of its four messages (BEGIN, the prologue, the statement, COMMIT). */
interface Drawing {
	readonly call: Call
	readonly replies: readonly [Drawn, Drawn, Drawn, Drawn]
}

const drawnGen: Gen<Drawn> = weighted([
	[3, constant<Drawn>({ tag: "Ordinary" })],
	[1, element(failing)]
])

/** The call and its replies, mostly ordinary. */
export const drawingGen: Gen<Drawing> = (source) => ({
	call: source.draw(element(["read", "write"] as const)),
	replies: [
		source.draw(drawnGen),
		source.draw(drawnGen),
		source.draw(drawnGen),
		source.draw(drawnGen)
	]
})

/** The position of a message in the call's pipeline, or -1 for a message outside it (handshake, diagnosis, violating). */
const positionOf = (sent: Sent): number =>
	sent.name === ""
		? Str.startsWith("BEGIN")(sent.text)
			? 0
			: sent.text === "COMMIT"
				? 3
				: -1
		: sent.name === "s__prologue"
			? 1
			: sent.name === "s__titles" || sent.name === "s__align"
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

const driftCodes: ReadonlySet<string> = new Set(["42883"])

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
			if (write && f.fatal && Option.exists(at, (i) => i === 3)) {
				return commitUnknown
			}
			if (write && f.code === "23505" && f.constraint === "alignment__pkey") {
				return { tag: "Error", error: "Refused", detail: "Alignment.key Confirmed i_1" }
			}
			if (write && f.code === "23503" && f.constraint === "item") {
				return { tag: "Error", error: "Refused", detail: "Alignment.item ConcurrentChange" }
			}
			if (
				f.code === "23514" &&
				f.constraint === "pattern__check" &&
				(f.dataType === "ItemId" || f.dataType === "StandardId")
			) {
				return { tag: "Error", error: "DomainRefused", detail: f.dataType }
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
	| "a stale binding"
	| "unavailable past the deadline"
	| "unavailable, the connection lost"
	| "unavailable, the server refused"
	| "commit unknown, the connection lost"
	| "commit unknown past the deadline"

/** Every situation, for the property's required list. */
export const situations: ReadonlyArray<Situation> & Readonly<{ 0: Situation }> = [
	"a value",
	"a refusal confirmed",
	"a refusal after a concurrent change",
	"a domain refusal",
	"a stale binding",
	"unavailable past the deadline",
	"unavailable, the connection lost",
	"unavailable, the server refused",
	"commit unknown, the connection lost",
	"commit unknown past the deadline"
]

/** The situation an outcome is. */
export const situationOf = (outcome: Outcome): Situation => {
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
		case "Stale":
			return "a stale binding"
		case "CommitUnknown":
			return outcome.detail === "deadline"
				? "commit unknown past the deadline"
				: "commit unknown, the connection lost"
		default:
			return outcome.detail === "deadline"
				? "unavailable past the deadline"
				: outcome.detail === "connection"
					? "unavailable, the connection lost"
					: "unavailable, the server refused"
	}
}
