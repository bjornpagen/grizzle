import { Context, Effect, type Option, Stream, Tracer } from "effect"

/**
 * A run of an Effect to a Promise under services the runner holds, in place of any caller's: a pool's connection
 * attempt's password runs under one (wire/session.ts AttemptServices).
 */
export type Runner = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>

/**
 * A layer's own services: the context it runs in where it is built, the trace it is built in left behind, captured once.
 * What a layer does for no one caller runs under exactly these, in place of the context of whichever caller set it
 * going: the installation's live fan-out and its leader candidacy, which the first watch of a process starts and every
 * later watch shares (live/subscriptions.ts), a pool's connection attempt that no lease made (wire/pool.ts makePool),
 * and each request an HTTP handler answers (http/handler.ts httpAnswers), which comes from outside any fiber. Each
 * outlives the build and serves every caller, so it is traced under none of their traces, the build's among them, and
 * holds no caller's services: a tracer reads such work as a root of its own, or, through a tracer bridged to the
 * platform's, under the platform's trace active when it runs. What a caller asks for itself, its Db's calls, its
 * verify, its lease's connection attempt, runs in the caller's own fiber, under the caller's trace.
 *
 * The context itself is held by these operations alone, each of which replaces its work's context, so no caller can
 * merge it into its own (`Effect.provideContext`, `Context.merge`), which would keep the caller's trace: `run`, an
 * Effect run under them in its fiber; `runPromise`, one run to a Promise; `readableStream`, a Stream read as a Web
 * stream under them; and `lookup`, one service they hold.
 */
export interface OwnServices<R> {
	readonly run: <A, E>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E>
	readonly runPromise: <A, E>(effect: Effect.Effect<A, E, R>) => Promise<A>
	readonly readableStream: <A, E>(
		stream: Stream.Stream<A, E, R>,
		options: { readonly signal: AbortSignal }
	) => ReadableStream<A>
	readonly lookup: <S>(key: Context.Key<R, S>) => Option.Option<S>
}

/** The services of the context ownServices runs in, its trace left behind. */
const ownServicesOf = <R>(context: Context.Context<R>): OwnServices<R> => ({
	run: (effect) => Effect.updateContext(effect, (_: Context.Context<never>) => context),
	runPromise: (effect) => Effect.runPromiseWith(context)(effect),
	readableStream: (stream, options) => Stream.toReadableStreamWith(stream, context, options),
	lookup: (key) => Context.getOption(context, key)
})

/** The layer's own services (OwnServices), captured from the context it runs in, its trace left behind. */
export const ownServices = <R = never>(): Effect.Effect<
	OwnServices<Exclude<R, Tracer.ParentSpan>>,
	never,
	R
> =>
	Effect.map(Effect.context<R>(), (context) =>
		context.pipe(Context.omit(Tracer.ParentSpan), ownServicesOf)
	)
