import { isObject, type Json, type JsonObject } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Cause, Effect } from "effect"
import type { EndpointProgram, HttpMethod } from "#edge/generated.ts"
import type { WorkerContext } from "#edge/runtime.ts"

/** A committed HTTP write endpoint call, delivered to a mount's post-commit hook after COMMIT. */
export interface CommittedWrite {
	readonly login: string
	readonly role: string
	readonly program: string
	readonly method: HttpMethod
	readonly path: string
	readonly input: JsonObject
	readonly output: Json
	readonly principal: JsonObject
}

/**
 * What a mount runs after an HTTP Write endpoint commits: `None` runs nothing; `Notify` schedules `run` via
 * `ctx.waitUntil` (0 ms added HTTP response latency, 0 extra DB round trips), catching and logging any failure or
 * defect without affecting the already-committed HTTP response. It runs at most once per commit, and never for a
 * write whose commit's answer was lost (`CommitUnknown`, answered 500), committed or not: it carries the write's
 * output, which that answer never held. What must follow every commit is a den flow's work, never this hook's.
 */
export type CommitHook<Env> =
	| { readonly tag: "None" }
	| {
			readonly tag: "Notify"
			readonly run: (event: CommittedWrite, env: Env, ctx: WorkerContext) => Effect.Effect<void>
	  }

/** A request-scoped post-commit sink inside `Serving`: `None` or a bound `Notify` callback. */
export type CommitSink =
	| { readonly tag: "None" }
	| { readonly tag: "Notify"; readonly notify: (event: CommittedWrite) => void }

/** The no-op commit hook. */
export const noCommitHook: CommitHook<unknown> = { tag: "None" }

/** The no-op request-scoped commit sink. */
export const noCommitSink: CommitSink = { tag: "None" }

/**
 * Whether an endpoint call whose `run` succeeded actually committed a write: reads, pages and snapshots never commit;
 * an armed `Write` carrying `commitTags` committed iff its output carries a string `tag` in `program.commitTags`; a
 * plain `Write` with no expected arms always committed; a plain `Write` with expected arms committed iff its output
 * carries `tag: "committed"` (a rolled-back 200 expected or unchanged arm carries its arm tag, never a commit tag).
 */
export const writeCommitted = (program: EndpointProgram, output: Json): boolean => {
	if (program.tag !== "Write") {
		return false
	}
	if ("commitTags" in program) {
		const tag = isObject(output) ? output.members.get("tag") : undefined
		return typeof tag === "string" && Arr.contains(program.commitTags, tag)
	}
	if (program.expected.length === 0) {
		return true
	}
	return isObject(output) && output.members.get("tag") === "committed"
}

/**
 * Binds a mount's `CommitHook<Env>` to a request's `(env, ctx)`: invokes `hook.run` inside `ctx.waitUntil`,
 * isolating and logging any failure or defect so the already-committed HTTP response never breaks and no promise
 * rejects unhandled.
 */
export const commitSinkOf = <Env>(
	hook: CommitHook<Env>,
	env: Env,
	ctx: WorkerContext
): CommitSink =>
	hook.tag === "None"
		? noCommitSink
		: {
				tag: "Notify",
				notify: (event) => {
					const work = Effect.runPromise(
						Effect.suspend(() => hook.run(event, env, ctx)).pipe(
							Effect.catchCause((cause) =>
								Effect.logError("grizzle-edge: onCommit failed", {
									login: event.login,
									role: event.role,
									program: event.program,
									method: event.method,
									path: event.path,
									cause: Cause.pretty(cause)
								})
							)
						)
					)
					ctx.waitUntil(work)
				}
			}
