/**
 * What session.test.ts reads: the protocol fixture's login as Grizzle.Emit.Session prints it (web.login.g.js), the read
 * and the write the program printers print against it (titles, align: hand-stated here, in the printed form: the
 * session's txRead/txWrite and the write's refusal switch), and a fake host transport (transport.g.d.ts) answering by
 * the same drawn script protocol.fixtures.ts gives the interpreter.
 */
import { Cause, Clock, Duration, Effect, Exit, Fiber, Option, Scope } from "effect"
import { TestClock } from "effect/testing"
import * as Web from "#test/unit/run/web.login.g.ts"
import type { PgFailure, PgLease, PgOutcome } from "#test/unit/run/transport.g.d.ts"

/** How the fake server answers one message (protocol.fixtures.ts's Reply). */
type Reply =
	| { readonly tag: "Ok"; readonly command: string; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
	| { readonly tag: "Server"; readonly code: string; readonly constraint: string; readonly detail: string; readonly fatal: boolean }
	| { readonly tag: "Lost" }
	| { readonly tag: "Silent" }

type Sent = { readonly name: string; readonly text: string }

/** What a scripted run recorded, as protocol.fixtures.ts records it. */
export interface Trace {
	readonly sent: Array<Sent>
	readonly silences: Array<Sent>
	readonly releases: Array<"clean" | "destroy">
	readonly cancels: Array<number>
}

export type Outcome =
	| { readonly tag: "Value"; readonly value: unknown }
	| { readonly tag: "Error"; readonly error: string; readonly detail: string }

const outcomeOf = (reply: Reply): Promise<PgOutcome> => {
	switch (reply.tag) {
		case "Ok":
			return Promise.resolve({ tag: "Answered", answer: { command: reply.command, rows: reply.rows } })
		case "Server": {
			const failure: PgFailure = {
				tag: "Server",
				code: reply.code,
				constraint: reply.constraint,
				detail: reply.detail,
				hint: "",
				message: reply.code,
				fatal: reply.fatal
			}
			return Promise.resolve({ tag: "Failed", failure })
		}
		case "Lost":
			return Promise.resolve({ tag: "Failed", failure: { tag: "Lost", message: "connection lost" } })
		case "Silent":
			return Effect.runPromise(Effect.never)
	}
}

/** A session over a fake Direct transport whose server answers by `script`, its lease already granted. */
const scripted = (script: (sent: Sent) => Reply, record: Trace, scope: Scope.Scope): Web.Session => {
	const answer = (sent: Sent): Promise<PgOutcome> => {
		record.sent.push(sent)
		const reply = script(sent)
		if (reply.tag === "Silent") {
			record.silences.push(sent)
		}
		return outcomeOf(reply)
	}
	const lease: PgLease = {
		connection: {
			statement: (name, text) => answer({ name, text }),
			utility: (text) => answer({ name: "", text })
		},
		release: (how) => Effect.sync(() => record.releases.push(how))
	}
	return {
		transport: {
			acquire: Effect.succeed(lease),
			reach: { tag: "Direct", cancel: () => Effect.sync(() => record.cancels.push(7)) },
			deploymentId: "d_1",
			scope
		},
		state: {
			facts: { tag: "Unknown" },
			binding: { tag: "Bound", grantedAt: Number.MAX_SAFE_INTEGER, renewal: "idle" }
		}
	}
}

const who: Web.Principal = { role: "author", dbRole: "r_author", claims: '{"sub":"user_1"}' }

/** The read `titles` as its printer prints it against the session: encode, txRead, decode. */
const titles = Effect.flatMap(Web.QueryDb, (session) =>
	Effect.map(
		Web.txRead(
			session,
			who,
			"s_titles",
			'SELECT title FROM items WHERE standard = $1::"qti"."StandardId"',
			"INDEX_SCAN(i items_standard)",
			["S.1"]
		),
		(rows) => rows.map((cells) => cells[0] ?? "")
	)
)

/** The write `align`'s refusal switch as T2-ERRORS prints it: Alignment.key by DETAIL, Alignment.item by a read after the rollback. */
const alignFailed = (session: Web.Session, failure: PgFailure, at: number) => {
	if (failure.tag === "Server" && !(failure.fatal && at === 3)) {
		switch (failure.code) {
			case "23505":
				switch (failure.constraint) {
					case "alignment_pkey":
						return Effect.fail(new Web.Refused({ constraint: "Alignment.key", violating: { tag: "Confirmed", keys: [failure.detail] } }))
				}
				break
			case "23503":
				switch (failure.constraint) {
					case "alignment_item_fkey":
						return Effect.flatMap(
							Web.txReadOutcome(session, who, "s_violating", "SELECT item FROM alignment WHERE item = $1", "", ["i_1"]),
							(read) =>
								read.tag === "Failed"
									? Web.unclaimed(session, read.failure)
									: Effect.fail(
											new Web.Refused({
												constraint: "Alignment.item",
												violating:
													read.rows.length === 0
														? { tag: "ConcurrentChange" }
														: { tag: "Confirmed", keys: read.rows.map((cells) => cells[0] ?? "") }
											})
										)
						)
				}
				break
		}
	}
	return Web.writeFailed(session, who, failure, at)
}

/** The write `align` as its printer prints it: encode, txWrite, the outcome's decoder or the refusal switch. */
const align = Effect.flatMap(Web.QueryDb, (session) =>
	Effect.flatMap(Web.txWrite(session, who, "s_align", "SELECT * FROM w_align($1)", "", ["i_1"]), (written) =>
		written.tag === "Committed" ? Effect.succeed(written.rows[0]?.[0] ?? "") : alignFailed(session, written.failure, written.at)
	)
)

const detailOf = (error: { readonly _tag: string } & Record<string, unknown>): string => {
	switch (error._tag) {
		case "Stale":
			return String(error["reason"])
		case "Unavailable":
		case "CommitUnknown":
			return String(error["phase"])
		case "DomainRefused":
			return String(error["domain"])
		case "Refused": {
			const violating = error["violating"] as Web.ViolatingRows
			return `${String(error["constraint"])} ${violating.tag === "Confirmed" ? `Confirmed ${violating.keys.join(",")}` : "ConcurrentChange"}`
		}
		case "AccessRefused": {
			const cause = error["cause"] as Web.AccessCause
			return cause.tag === "Privilege" ? `privilege ${cause.at}` : cause.tag
		}
		case "BindingRefused":
			return (error["refusal"] as Web.BindingRefusal).kind
		default:
			return error._tag
	}
}

/**
 * Runs `call` on the emitted session against `script` with a deadline of `deadlineMillis` on a test clock, as
 * protocol.fixtures.ts's runScripted runs the interpreter: time stands still until a silent reply is handed out.
 */
export const runEmitted = (
	call: "read" | "write",
	script: (sent: Sent) => Reply,
	deadlineMillis: number
): Effect.Effect<{ readonly outcome: Outcome; readonly record: Trace }> =>
	Effect.gen(function* () {
		const record: Trace = { sent: [], silences: [], releases: [], cancels: [] }
		const scope = yield* Effect.scope
		const session = scripted(script, record, scope)
		const effect: Effect.Effect<unknown, { readonly _tag: string }, Web.QueryDb | Web.Deadline> = call === "read" ? titles : align
		const fiber = yield* effect.pipe(
			Effect.provideServiceEffect(Web.Deadline, Web.deadlineIn(deadlineMillis)),
			Effect.provideService(Web.QueryDb, session),
			Effect.forkChild
		)
		while (fiber.pollUnsafe() === undefined) {
			yield* record.silences.length > 0 ? TestClock.adjust(Duration.millis(deadlineMillis)) : Effect.yieldNow
		}
		const exit = yield* Fiber.await(fiber)
		const outcome: Outcome = Exit.match(exit, {
			onSuccess: (value): Outcome => ({ tag: "Value", value }),
			onFailure: (cause): Outcome =>
				Option.match(Cause.findErrorOption(cause), {
					onNone: (): Outcome => ({ tag: "Error", error: "Defect", detail: String(cause) }),
					onSome: (error): Outcome => ({ tag: "Error", error: error._tag, detail: detailOf(error as never) })
				})
		})
		return { outcome, record }
	}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped)
