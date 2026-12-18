/**
 * A call's deadline: the one moment, on Effect's monotonic clock, by which every wait of a call ends: the lease,
 * each answer, and a write's settling. Deadline.within mints it as its Effect starts, from the caller's bound; nothing
 * else makes one, and a call with none does not typecheck (`run` requires the service).
 */
import { Clock, Context, Duration, Effect } from "effect"

/** The moment a call must end by, in monotonic nanoseconds. */
export class Deadline extends Context.Service<Deadline, { readonly at: bigint }>()(
	"@bjornpagen/grizzle-run/deadline"
) {
	/** Runs `self` under a deadline `bound` from now. */
	static within(
		bound: Duration.Input
	): <A, E, R>(self: Effect.Effect<A, E, R>) => Effect.Effect<A, E, Exclude<R, Deadline>> {
		const nanos = Duration.toNanosUnsafe(Duration.fromInputUnsafe(bound))
		return (self) =>
			Effect.flatMap(Clock.monotonicTimeNanos, (now) =>
				Effect.provideService(self, Deadline, { at: now + nanos })
			)
	}

	/**
	 * Runs `self` under the tighter of the active deadline and `bound` from now: a caller's tighter deadline stands, and
	 * a looser one never outlives `bound`.
	 */
	static clamp(
		bound: Duration.Input
	): <A, E, R>(
		self: Effect.Effect<A, E, R>
	) => Effect.Effect<A, E, Exclude<R, Deadline> | Deadline> {
		const nanos = Duration.toNanosUnsafe(Duration.fromInputUnsafe(bound))
		return (self) =>
			Effect.gen(function* () {
				const { at } = yield* Deadline
				const now = yield* Clock.monotonicTimeNanos
				const ceiling = now + nanos
				return yield* Effect.provideService(self, Deadline, { at: at < ceiling ? at : ceiling })
			})
	}
}

/** What remains of the call's deadline: zero once it passed. */
export const remaining: Effect.Effect<Duration.Duration, never, Deadline> = Effect.gen(
	function* () {
		const { at } = yield* Deadline
		const now = yield* Clock.monotonicTimeNanos
		return Duration.nanos(at > now ? at - now : 0n)
	}
)
