import { Effect, type Layer, ManagedRuntime } from "effect"
import type { CallError } from "#edge/errors.ts"

/**
 * Services built once for a long-lived process (a Node server, a Vercel Fluid instance), every request mounted with
 * the same built context: the runtime's pools are the process's, never a request's. `dispose` releases them.
 */
export interface Kept<S> {
	readonly provide: <A, E>(self: Effect.Effect<A, E, S>) => Effect.Effect<A, E | CallError>
	readonly dispose: () => Promise<void>
}

/** A layer built once (ManagedRuntime): its construction's failure, a CallError, every call's that meets it. */
export const kept = <S>(layer: Layer.Layer<S, CallError>): Kept<S> => {
	const runtime = ManagedRuntime.make(layer)
	return {
		provide: (self) =>
			Effect.flatMap(runtime.contextEffect, (context) => Effect.provideContext(self, context)),
		dispose: () => runtime.dispose()
	}
}
