/**
 * GRADE's sessions on the shared PostgreSQL 19 server (`systemctl --user start postgres`, its socket under
 * $XDG_RUNTIME_DIR/postgresql): a session as any role, held open across a case's steps so a race, a held lock or a
 * crash is a real backend, and every outcome read as the server's SQLSTATE, never as a message's text.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import {
	Array as Arr,
	Duration,
	Effect,
	Predicate,
	Record as Rec,
	Scope,
	String as Str
} from "effect"
import * as Pg from "pg"

/** Where a run's sessions connect: the server's socket directory and its bootstrap superuser. */
export interface Server {
	readonly socket: string
	readonly superuser: string
}

/** A statement's end: its rows, or the server's refusal with its SQLSTATE and constraint. */
export type Outcome =
	| { readonly tag: "Done"; readonly rows: ReadonlyArray<ReadonlyArray<unknown>> }
	| {
			readonly tag: "Refused"
			readonly code: string
			readonly constraint: string
			readonly message: string
	  }

/** One open session: its statements, and its backend's process id. */
export interface Session {
	readonly pid: number
	readonly run: (text: string, values: ReadonlyArray<unknown>) => Effect.Effect<Outcome>
	/** Runs `text`, failing the case with the server's refusal. */
	readonly rows: (
		text: string,
		values: ReadonlyArray<unknown>
	) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, DevtoolFailure>
}

const isDatabaseError = (e: unknown): e is Pg.DatabaseError => e instanceof Pg.DatabaseError

const outcomeOf = (e: unknown): Outcome =>
	isDatabaseError(e)
		? {
				tag: "Refused",
				code: e.code ?? "",
				constraint: e.constraint ?? "",
				message: e.message
			}
		: { tag: "Refused", code: "connection", constraint: "", message: String(e) }

/** A session to `database` as `user`, closed when its scope ends (a backend killed under it closes quietly). */
export const session = (
	server: Server,
	database: string,
	user: string
): Effect.Effect<Session, DevtoolFailure, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => {
				const client = new Pg.Client({ host: server.socket, port: 5432, user, database })
				client.on("error", () => undefined)
				return client
					.connect()
					.then(() => client.query<{ p: number }>("SELECT pg_backend_pid() AS p"))
					.then((pid) => ({ client, pid: pid.rows[0]?.p ?? 0 }))
			},
			catch: (e) =>
				DevtoolFailure.make({ detail: `no session to ${database} as ${user}: ${String(e)}` })
		}),
		({ client }) => Effect.promise(() => client.end().catch(() => undefined))
	).pipe(
		Effect.map(({ client, pid }): Session => {
			const run = (text: string, values: ReadonlyArray<unknown>): Effect.Effect<Outcome> =>
				Effect.promise(() =>
					client.query({ text, values: [...values], rowMode: "array" }).then(
						(r): Outcome => ({ tag: "Done", rows: r.rows }),
						(e: unknown) => outcomeOf(e)
					)
				)
			return {
				pid,
				run,
				rows: (text, values) =>
					Effect.flatMap(run(text, values), (o) =>
						o.tag === "Done"
							? Effect.succeed(o.rows)
							: Effect.fail(
									DevtoolFailure.make({
										detail: `${Str.slice(0, 120)(text)}: refused ${o.code} ${o.constraint} ${o.message}`
									})
								)
					)
			}
		})
	)

/** The one value of a one-row, one-column answer, as text. */
export const scalar = (rows: ReadonlyArray<ReadonlyArray<unknown>>): string => String(rows[0]?.[0])

/** Requires `outcome` to be the server's refusal with SQLSTATE `code`, answering what it refused. */
export const refusedWith = (
	outcome: Outcome,
	code: string,
	what: string
): Effect.Effect<string, DevtoolFailure> =>
	outcome.tag === "Refused" && outcome.code === code
		? Effect.succeed(
				`${what} refused ${code}${outcome.constraint === "" ? "" : ` (${outcome.constraint})`}`
			)
		: Effect.fail(
				DevtoolFailure.make({
					detail: `${what} should be refused ${code}, ${
						outcome.tag === "Done"
							? "but it succeeded"
							: `but was refused ${outcome.code} ${outcome.constraint}: ${outcome.message}`
					}`
				})
			)

/** The milliseconds `effect` took, beside its answer. */
export const timed = <A, E, R>(
	effect: Effect.Effect<A, E, R>
): Effect.Effect<readonly [A, number], E, R> =>
	effect.pipe(
		Effect.timed,
		Effect.map(([took, a]) => [a, Math.round(Duration.toMillis(took))] as const)
	)

/**
 * A value as text for a case's detail: arrays bracketed, records braced with their keys, every other value as
 * String gives it, so a row or a program's answer reads in a verdict without a JSON writer that can throw.
 */
export const show = (value: unknown): string => {
	if (Arr.isArray(value)) {
		return `[${Arr.join(Arr.map(value, show), ",")}]`
	}
	if (Predicate.isObject(value)) {
		return `{${Arr.join(
			Arr.map(Rec.toEntries(value), ([k, v]) => `${k}:${show(v)}`),
			","
		)}}`
	}
	return String(value)
}
