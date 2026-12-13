/** What repeat.test.ts reads: its shape, a publish's statements, and the sessions its witnesses script. */

import { defined } from "@bjornpagen/testing/assert"
import { Effect, Fiber, Formatter, Option } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { bytea, generated, int4, sha256 } from "#compiler/public/fields.ts"
import {
	contained,
	login,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { Sha256 } from "#compiler/scalar/values/sha256.ts"
import {
	callStatements,
	type InstalledShape,
	type Shape,
	shapeTemplate,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { type DirectActor, openActors } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import type { DirectAction } from "#test/support/schedules/types.ts"
import { blockedBefore } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * qti-pie's TitleBytes beside the version that names it (timeback/src/schema.ts): a title's bytes, stored once by the
 * SHA-256 PostgreSQL computes of them, its key, in the sealed unit T keyed by that digest, as TimebackTitle is; and a
 * version, keyed by its own key k in the unit K, naming its title by digest, contained in Title there.
 */
const Title = relation.generated("Title", { bytes: bytea }, ["d"], (b) => ({
	d: generated(sha256, Crypto.sha256(b.bytes))
}))
const Version = relation("Version", { k: int4, d: sha256 }, ["k"])

const repeatShape = (name: string): Shape => {
	const S = schema(
		name,
		[Title, Version],
		[
			unit.sealed("T", { d: sha256 }),
			unit("K", { k: int4 }),
			contained(on(Version, "d"), on(Title, "d"))
		]
	)
	const loader = role(S, "loader", wholeEntriesOf(S), {
		writes: { Title: "insert", Version: "insert" },
		contexts: [],
		scope: {}
	})
	return {
		schema: S,
		roles: { loader },
		login: login(S, "app", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(loader, {
					publish: ChangeSet.empty(loader).insert(Title, []).insert(Version, [])
				})
			]
		})
	}
}

/** The shape installed as `grizzle generate` drafts and serves it (race.ts shapeTemplate). */
export const repeatTemplate = shapeTemplate(import.meta, "repeat", repeatShape)

/**
 * The statements of one publish of version `k` naming the title `title`, as its served write's one flight sends them
 * (race.ts callStatements), in the session `session`: the title's bytes inserted, an exact repeat inserting nothing, and
 * the version.
 */
const publishStatements = (s: InstalledShape, session: string, k: number, title: Uint8Array) =>
	callStatements(s, {
		session,
		role: "loader",
		member: "publish",
		input: {
			kind: "facts",
			facts: {
				insert: {
					Title: [{ bytes: title }],
					Version: [{ k, d: Sha256.ofBytes(title) }]
				}
			},
			params: {}
		}
	})

/**
 * The witnesses (repeat.test.ts), each from no row stored, every publish a direct transaction of a loader session of its
 * own, begun READ COMMITTED as its served write is (race.ts writeBegin), sending its served write's one flight:
 *
 * - `repeat`: a title committed, then two publishes of it, each a version of its own, both open at once: the second
 *   waits on nothing, and neither holds a lock of T;
 * - `miss`: two publishes of one title not yet stored, both open: the second waits on the first's advisory lock of T,
 *   and once the first commits it inserts nothing;
 * - `stale`: a founder of a title open, a second publish of it waiting on the founder's lock (it found the title absent),
 *   the founder committed, so the second holds T exclusively and stays open; a third publish of the title, which finds
 *   it committed, waits on nothing, never queued behind the second.
 */
export const witnesses = ["repeat", "miss", "stale"] as const
type Witness = (typeof witnesses)[number]

export type RepeatFeature =
	| `witness ${Witness}`
	| "a publish that waited on an advisory lock of T"
	| "a repeat of a committed title that waited on nothing"
	| "one title row however many publishes"

/** The bytes of the title a witness publishes. */
const titleOf = (w: Witness): Uint8Array => new TextEncoder().encode(`the ${w} title`)

/**
 * The advisory locks of keys backend $1 holds, granted: those whose id sets the key bit, bit 47 (core/certificate.ts
 * keyPrefix), bit 15 of pg_locks' classid, the id's high word, of the one-key form (objsubid 1); a kind's own lock, the
 * two-key form (objsubid 2), which every borrow takes shared before
 * its keys (write/borrow/function.ts), is none of them.
 */
const advisoryHeld = `SELECT count(*)::int4 FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND granted AND pid = $1::int4 AND objsubid = 1 AND (classid::pg_catalog.int8 & 32768) <> 0`

/** Runs witness `w` over `s` (see `witnesses`); `note` sees what it reached. Dies where a claim fails. */
export const runRepeat = (s: InstalledShape, w: Witness, note: (f: RepeatFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const loader = s.installed.world(defined(s.shape.roles["loader"], "loader"))
			const actors = yield* openActors(substrate, {
				w1: { kind: "raw", as: loader },
				w2: { kind: "raw", as: loader },
				w3: { kind: "raw", as: loader }
			})
			const env = yield* exploreEnv(substrate)
			const title = titleOf(w)
			const ok = (actor: DirectActor, action: DirectAction) =>
				actor.perform(action).pipe(
					Effect.filterOrElse(
						(outcome) => outcome._tag === "Ok",
						(outcome) => Effect.die(new Error(`${actor.name}: ${Formatter.format(outcome)}`))
					)
				)
			/** A publish of version `k`, begun and every statement sent, left open. */
			const publish = (actor: DirectActor, k: number) =>
				Effect.gen(function* () {
					const statements = yield* publishStatements(s, actor.name, k, title)
					yield* ok(actor, writeBegin(s))
					for (const sql of statements) {
						yield* ok(actor, { _tag: "Sql", sql })
					}
				})
			/**
			 * `actor`'s publish of `k`, which must end without waiting on any lock, beside `open`'s open transaction: dies
			 * where it waits, once `open` has rolled back, so the waiter ends and the case's sessions close.
			 */
			const unwaited = (actor: DirectActor, k: number, open: DirectActor) =>
				Effect.gen(function* () {
					const call = yield* Effect.forkChild(publish(actor, k))
					const waited = yield* Effect.raceFirst(
						call.pipe(Fiber.join, Effect.as(undefined)),
						substrate.awaitLockWait(actor.pid, Option.none())
					)
					if (waited !== undefined) {
						yield* open.perform({ _tag: "Rollback" })
						yield* Fiber.await(call)
						return yield* Effect.die(
							new Error(
								`${actor.name}'s publish of a committed title waited on ${Formatter.format(waited)}`
							)
						)
					}
					note("a repeat of a committed title that waited on nothing")
				})
			/** `waiter`'s publish of `k`, forked, once it waits on `holder`'s advisory lock. */
			const waitingOn = (waiter: DirectActor, holder: DirectActor, k: number) =>
				Effect.gen(function* () {
					const call = yield* Effect.forkChild(publish(waiter, k))
					const wait = yield* blockedBefore(
						substrate.awaitLockWait(waiter.pid, Option.some(holder.pid)),
						call
					)
					if (wait.locktype !== "advisory") {
						return yield* Effect.die(
							new Error(`${waiter.name} waited on ${Formatter.format(wait)}, not T's advisory lock`)
						)
					}
					note("a publish that waited on an advisory lock of T")
					return call
				})
			const advisory = (actor: DirectActor) =>
				Effect.map(env.observer.queryValues(advisoryHeld, [actor.pid]), ([row]) =>
					Number(defined(row?.[0], "the count's one row"))
				)
			const { w1, w2, w3 } = actors
			switch (w) {
				case "repeat": {
					yield* publish(w1, 1)
					yield* ok(w1, { _tag: "Commit" })
					yield* publish(w2, 2)
					const held = yield* advisory(w2)
					yield* unwaited(w3, 3, w2)
					for (const [actor, count] of [
						[w2, held],
						[w3, yield* advisory(w3)]
					] as const) {
						if (count !== 1) {
							return yield* Effect.die(
								new Error(
									`${actor.name} holds ${count} advisory locks of keys, its version's alone expected`
								)
							)
						}
					}
					yield* ok(w2, { _tag: "Commit" })
					yield* ok(w3, { _tag: "Commit" })
					break
				}
				case "miss": {
					yield* publish(w1, 1)
					const second = yield* waitingOn(w2, w1, 2)
					yield* ok(w1, { _tag: "Commit" })
					yield* Fiber.join(second)
					yield* ok(w2, { _tag: "Commit" })
					break
				}
				case "stale": {
					yield* publish(w1, 1)
					const stale = yield* waitingOn(w2, w1, 2)
					yield* ok(w1, { _tag: "Commit" })
					yield* Fiber.join(stale)
					yield* unwaited(w3, 3, w2)
					yield* ok(w2, { _tag: "Commit" })
					yield* ok(w3, { _tag: "Commit" })
					break
				}
			}
			const t = s.names
			const counted = (table: string) =>
				Effect.map(env.observer.queryValues(`SELECT count(*)::int4 FROM ${table}`, []), ([row]) =>
					Number(defined(row?.[0], "the count's one row"))
				)
			const [titles, versions] = yield* Effect.all([
				counted(t.table(Title)),
				counted(t.table(Version))
			])
			const expected = w === "miss" ? 2 : 3
			if (titles !== 1 || versions !== expected) {
				return yield* Effect.die(
					new Error(`${titles} title rows and ${versions} versions, 1 and ${expected} expected`)
				)
			}
			note("one title row however many publishes")
		})
	)
