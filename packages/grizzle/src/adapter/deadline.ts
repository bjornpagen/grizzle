/**
 * A call's deadline: the one instant by which every wait of a served call ends, its lease's (the permit, the cooling
 * after a full role, the connection, the seal) and each of its flights' (every answer, the ReadyForQuery after the
 * last, and a write's COMMIT's), so a server that accepts and never answers, a failover's proxy that holds a
 * connection, or a half-open TCP connection ends the call at its deadline instead of holding it for good.
 *
 * - Sla. The caller's bound on one call, a duration parsed once at its boundary (Sla.parse): strictly positive and
 *   finite, and within the longest delay a Node timer keeps (connection/config.ts timerMaxMs), since a flight's expiry
 *   is one timer. No other number bounds a call: grizzle states none of its own.
 * - Deadline. An instant on Effect's monotonic clock (Clock.monotonicTimeNanos), the call's start plus its Sla, minted
 *   here alone, so a wall clock stepped by a time sync never moves it.
 * - CallDeadline. The Effect service every bounded call requires: a read's or a write's once, a write's watch, and the
 *   explains and the measure (types/db.ts). Like DbLayerService, it is a phantom whose key is this module's alone, with
 *   no Layer: only Deadline.provide and Deadline.provideStream discharge it, each minting its instant as its Effect
 *   runs, never once at a program's start; Deadline.within narrows it, never widening the deadline around it.
 * - ReadSla. The Effect service a live read's watch requires: an Sla for each read it runs (its first and every one a
 *   change wakes), each of which mints its own deadline as it starts, since a watch runs until its consumer stops it.
 *   Only Deadline.perRead discharges it.
 *
 * What a deadline's passing means is its waiter's (wire/pool.ts lease, wire/batch.ts flights): before a session is
 * had, AcquireTimedOut; before a write's COMMIT left, FlightTimedOut; after it, CommitLost (`timedOut`), the
 * transaction's fate unknown. Each reads through the one classification (live/call-error.ts).
 */
import { Clock, Context, Data, Duration, Effect, Option, Result, Stream } from "effect"
import { timerMaxMs } from "#adapter/connection/config.ts"
import { nominal } from "#compiler/plan/runtime.ts"
import { transactionTimeoutMillis } from "#compiler/plan/runtime.ts"
import type { Sla as LoginSla } from "#compiler/plan/serve.ts"

const nanosPerMilli = 1_000_000n

/** The longest Sla, in nanoseconds: the longest delay a Node timer keeps (timerMaxMs). */
const slaMaxNanos = BigInt(timerMaxMs) * nanosPerMilli

declare const slaBrand: unique symbol

/**
 * A caller's bound on one call or one read, in nanoseconds: strictly positive, and at most the longest delay a Node
 * timer keeps. Only Sla.parse makes one.
 */
export type Sla = bigint & { readonly [slaBrand]: "Sla" }

/**
 * Why a duration is no Sla: `unreadable`, no duration Effect reads; `notPositive`, zero or less, which bounds no
 * call; `infinite`, no bound at all; `pastTimerRange`, longer than the longest delay a Node timer keeps.
 */
export type SlaFault = "unreadable" | "notPositive" | "infinite" | "pastTimerRange"

/** A duration refused as an Sla, for `fault`. */
export class SlaRefused extends Data.TaggedError("SlaRefused")<{ readonly fault: SlaFault }> {
	override get message(): string {
		switch (this.fault) {
			case "unreadable":
				return "an Sla is a duration, and this is none"
			case "notPositive":
				return "an Sla is longer than zero: a call bound by none could never run"
			case "infinite":
				return "an Sla is finite: a call with no deadline waits forever on a server that never answers"
			case "pastTimerRange":
				return `an Sla is at most ${timerMaxMs} ms, the longest delay a Node timer keeps`
		}
	}
}

/** The nanoseconds of `input` as an Sla, or its fault. */
const parseSla = (input: Duration.Input): Result.Result<Sla, SlaRefused> => {
	const read = Duration.fromInput(input)
	if (Option.isNone(read)) {
		return Result.fail(new SlaRefused({ fault: "unreadable" }))
	}
	if (!Duration.isFinite(read.value)) {
		return Result.fail(new SlaRefused({ fault: "infinite" }))
	}
	const nanos = Duration.toNanosUnsafe(read.value)
	if (nanos <= 0n) {
		return Result.fail(new SlaRefused({ fault: "notPositive" }))
	}
	if (nanos > slaMaxNanos) {
		return Result.fail(new SlaRefused({ fault: "pastTimerRange" }))
	}
	return Result.succeed(slaOf(nanos))
}

/**
 * Whether a value a JavaScript caller hands a config is an Sla, as Sla.parse makes one: a count of nanoseconds above
 * zero and at most the longest Sla.
 */
export const isSla = (value: unknown): value is Sla =>
	typeof value === "bigint" && value > 0n && value <= slaMaxNanos

/** The one mint of a checked count of nanoseconds as an Sla (parseSla). */
const slaOf = nominal<bigint, Sla>()

declare const deadlineBrand: unique symbol

/**
 * The instant a call's waits end by, on Effect's monotonic clock in nanoseconds (Clock.monotonicTimeNanos). Minted here
 * alone (after), from an Sla.
 */
export interface Deadline {
	readonly [deadlineBrand]: "Deadline"
	readonly at: bigint
}

/**
 * A login's SLA (engine core/sla.ts Sla, whole milliseconds, at most mostSlaMillis, below timerMaxMs) as the Sla each
 * call of the login is narrowed by (db/context.ts dbCallDeadline, dbReadSla).
 */
export const loginSla = (sla: LoginSla): Sla => slaOf(BigInt(sla.millis) * nanosPerMilli)

/**
 * A login's role's transaction_timeout (engine sql/print.ts transactionTimeoutMillis, its SLA plus one millisecond) as
 * an Sla: how long after a transaction's start the server itself ends the backend of a transaction still running,
 * which bounds a call's abandon once its deadline passed (wire/batch.ts byDeadline). The one source of it is the SLA
 * the role's default is stored from.
 */
export const transactionTimeoutOf = (sla: LoginSla): Sla =>
	slaOf(BigInt(transactionTimeoutMillis(sla)) * nanosPerMilli)

/** The shorter of two Slas. */
const shorter = (a: Sla, b: Sla): Sla => (b < a ? b : a)

/** The deadline `sla` after now. */
export const after = (sla: Sla): Effect.Effect<Deadline> =>
	Effect.map(Clock.monotonicTimeNanos, (now) => deadlineAt(now + sla))

/** The one mint of a Deadline (after). */
const mintDeadline = nominal<{ readonly at: bigint }, Deadline>()

const deadlineAt = (at: bigint): Deadline => mintDeadline({ at })

/** The earlier of two deadlines. */
const earlier = (a: Deadline, b: Deadline): Deadline => (b.at < a.at ? b : a)

/**
 * How much of a deadline is left now: none (`expired`), or `millis`, the whole milliseconds a Node timer waits until
 * it, at least 1 and at most timerMaxMs, rounded up so the timer never fires before the deadline.
 */
export type Remaining =
	| { readonly _tag: "expired" }
	| { readonly _tag: "open"; readonly millis: number }

const expired: Remaining = { _tag: "expired" }

/** What is left of `deadline` now (Remaining). */
export const remainingOf = (deadline: Deadline): Effect.Effect<Remaining> =>
	Effect.map(Clock.monotonicTimeNanos, (now): Remaining => {
		const left = deadline.at - now
		return left <= 0n
			? expired
			: { _tag: "open", millis: Number((left + nanosPerMilli - 1n) / nanosPerMilli) }
	})

/** Done once `deadline` has passed, by the monotonic clock: at once when it has. */
export const passed = (deadline: Deadline): Effect.Effect<void> =>
	Effect.flatMap(remainingOf(deadline), (left) =>
		left._tag === "expired"
			? Effect.void
			: Duration.millis(left.millis).pipe(
					Effect.sleep,
					Effect.flatMap(() => passed(deadline))
				)
	)

/**
 * The Effect service of a bounded call's deadline (see the header), its value the call's Deadline. Its key, this class,
 * is this module's alone, exported as a type only, so only Deadline.provide and Deadline.provideStream discharge it.
 */
class CallDeadline extends Context.Service<CallDeadline, Deadline>()(
	"@bjornpagen/grizzle/adapter/deadline/CallDeadline"
) {}

/**
 * The Effect service of a live read's Sla for each read it runs (see the header). Its key, this class, is this
 * module's alone, exported as a type only, so only Deadline.perRead discharges it.
 */
class ReadSla extends Context.Service<ReadSla, Sla>()(
	"@bjornpagen/grizzle/adapter/deadline/ReadSla"
) {}

export type { CallDeadline, ReadSla }

/** The deadline of the call this Effect runs in. */
export const callDeadline: Effect.Effect<Deadline, never, CallDeadline> =
	Effect.service(CallDeadline)

/** The Sla each read of the live read this Effect runs in is bound by, its deadline minted as the read starts (after). */
const readSla: Effect.Effect<Sla, never, ReadSla> = Effect.service(ReadSla)

/** The deadline of the call this Effect runs in, or `sla` from now where that is earlier: never later than either. */
export const callDeadlineWithin = (sla: Sla): Effect.Effect<Deadline, never, CallDeadline> =>
	Effect.zipWith(callDeadline, after(sla), earlier)

/** The Sla of the live read this Effect runs in, or `sla` where that is shorter: never longer than either. */
export const readSlaWithin = (sla: Sla): Effect.Effect<Sla, never, ReadSla> =>
	Effect.map(readSla, (outer) => shorter(outer, sla))

/**
 * The deadline `sla` after now, or the enclosing call's where that is earlier: a deadline provided inside another
 * never outlasts it.
 */
const bounded = (sla: Sla): Effect.Effect<Deadline> =>
	Effect.zipWith(after(sla), Effect.serviceOption(CallDeadline), (own, enclosing) =>
		Option.match(enclosing, { onNone: () => own, onSome: (outer) => earlier(outer, own) })
	)

/** `sla`, or the enclosing live read's where that is shorter: a read's Sla provided inside another never outlasts it. */
const readBounded = (sla: Sla): Effect.Effect<Sla> =>
	ReadSla.pipe(
		Effect.serviceOption,
		Effect.map((enclosing) =>
			Option.match(enclosing, { onNone: () => sla, onSome: (outer) => shorter(outer, sla) })
		)
	)

/**
 * The combinators that bound a call (see the header), each taking an Sla parsed at the caller's boundary:
 *
 * - `provide(sla)`: discharges CallDeadline from an Effect, its deadline `sla` after the moment the Effect runs, each
 *   time it runs, or an enclosing one where that is earlier;
 * - `provideStream(sla)`: the same for a Stream, its deadline minted as the Stream starts;
 * - `within(sla)`: narrows the deadline of the call an Effect runs in to `sla` from now, where that is earlier, and
 *   keeps the requirement, so a part of a call is bounded tighter and never looser;
 * - `perRead(sla)`: discharges ReadSla from a live read's Stream, each read it runs bound by `sla` from its start, or
 *   by an enclosing one's where that is shorter.
 */
export const Deadline = {
	provide:
		(sla: Sla) =>
		<A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, Exclude<R, CallDeadline>> =>
			Effect.provideServiceEffect(self, CallDeadline, bounded(sla)),
	provideStream:
		(sla: Sla) =>
		<A, E, R>(self: Stream.Stream<A, E, R>): Stream.Stream<A, E, Exclude<R, CallDeadline>> =>
			Stream.provideServiceEffect(self, CallDeadline, bounded(sla)),
	within:
		(sla: Sla) =>
		<A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | CallDeadline> =>
			Effect.provideServiceEffect(self, CallDeadline, callDeadlineWithin(sla)),
	perRead:
		(sla: Sla) =>
		<A, E, R>(self: Stream.Stream<A, E, R>): Stream.Stream<A, E, Exclude<R, ReadSla>> =>
			Stream.provideServiceEffect(self, ReadSla, readBounded(sla))
} as const

/**
 * Sla.parse(input): a caller's bound on one call or one read, read once at its boundary from any duration Effect reads
 * (`"200 millis"`, `Duration.seconds(2)`, a count of milliseconds), or the SlaRefused fault it breaks.
 */
export const Sla = { parse: parseSla } as const
