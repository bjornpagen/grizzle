/** What the property of escalation.test.ts reads: its cases, the borrow function under a drawn budget, and a run. */

import { defined } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Fiber, Option } from "effect"
import { bulkKeys } from "#adapter/migrate/locks.ts"
import { classPrefix, keyDigestBits } from "#compiler/core/certificate.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { borrowFunctionDdl } from "#compiler/write/borrow/function.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { type DirectActor, openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import type { ScheduleOutcome } from "#test/support/schedules/types.ts"
import { lockWaitOf } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A relation for the installation to hold, whose role's sessions borrow; no case reads or writes it. */
const Mark = relation("Mark", { id: int4 }, ["id"])

const Escalation = schema("Escalation", [Mark], [])

/** Escalation's full world, whose role every session of a case takes on. */
const world = fullWorld(Escalation, {}, [])

/** Escalation installed once per member with its full world's login, where a case makes its own borrow function. */
export const escalationTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "escalation",
	fixture: Escalation,
	programs: {},
	contexts: [],
	label: "escalation",
	ambient: ordinarySession
})

/** The classes of the case's two kinds, each its kind's lock's id alone: the first, whose keys the small call borrows,
 * and the other. */
const escalatingClass = 1
const plainClass = 2

/** A kind's own lock: its class field alone (write/borrow/lock.ts kindOfId). */
const kindLock = (lockClass: number): bigint => classPrefix(lockClass)

/** The key lock of `key` of a class: its class field, the key bit and the key as its digest. */
const keyLock = (lockClass: number, key: number): bigint =>
	classPrefix(lockClass) | (1n << BigInt(keyDigestBits)) | BigInt(key)

/** One borrowed lock: its id and whether exclusive. */
interface Lock {
	readonly id: bigint
	readonly exclusive: boolean
}

/**
 * A case: the call's budget, `budget`, max_locks_per_transaction less the reserve its borrow function is handed; a
 * first call's borrows of keys of the first kind, by key, each shared or exclusive, and of the other; then a second
 * call sent while the first holds its locks, a small call's one borrow of a key of the first kind; and, drawn, the first call's transaction borrowing again,
 * as its judge does at COMMIT: all its keys once more past its budget (`repeat`), or its first key of the first kind
 * alone (`oneKey`), which a kind it took exclusive covers.
 */
interface EscalationCase {
	readonly budget: number
	readonly escalating: ReadonlyArray<boolean>
	readonly plain: ReadonlyArray<boolean>
	readonly small: { readonly key: number; readonly exclusive: boolean }
	readonly again: "none" | "repeat" | "oneKey"
}

/** The modes of a call's keys: all shared, all exclusive, or drawn one by one. */
const modesGen =
	(count: Gen<number>): Gen<ReadonlyArray<boolean>> =>
	(s) => {
		const n = s.draw(count)
		const pattern = s.draw(element(["shared", "exclusive", "mixed"] as const))
		return pattern === "mixed"
			? s.draw(array(boolean, { min: n, max: n }))
			: Array.from({ length: n }, () => pattern === "exclusive")
	}

/** How many keys of the kind that escalates a first call borrows: none, a few, around a budget, or a bulk call's. */
const escalatingCount: Gen<number> = weighted([
	[1, element([0] as const)],
	[3, element([1, 2, 3, 5] as const)],
	[3, element([8, 12, 16, 20, 24] as const)],
	[2, element([200, 5000] as const)]
])

export const escalationCases: Gen<EscalationCase> = (s) => {
	/** A drawn call, or one whose second kind is the larger and alone past the budget beside the first's one key:
	 * keys 1 and 3 need 1 + 3 + 2 locks, past a budget of 5, and escalating the second leaves 1 + 2. */
	const secondLarger = s.draw(
		weighted([
			[6, element([false] as const)],
			[1, element([true] as const)]
		])
	)
	const budget = secondLarger
		? 5
		: s.draw(
				weighted([
					[1, element([0, 1, 2, 4] as const)],
					[3, element([9, 16, 25, 40] as const)]
				])
			)
	const plainCount = secondLarger ? 3 : s.draw(element([0, 1, 3] as const))
	/** The keys either side of the bound bulkKeys states for the drawn budget beside the other kind's keys and lock. */
	const bound = budget - plainCount - (plainCount > 0 ? 1 : 0) - 1
	const escalating = s.draw(
		modesGen(
			secondLarger
				? element([1] as const)
				: bound >= 1
					? weighted([
							[4, escalatingCount],
							[2, element([bound, bound + 1] as const)]
						])
					: escalatingCount
		)
	)
	const plain = s.draw(
		modesGen(element([escalating.length === 0 && plainCount === 0 ? 1 : plainCount] as const))
	)
	return {
		budget,
		escalating,
		plain,
		small: {
			key: s.draw(
				weighted([
					[3, element([0, 1] as const)],
					[1, element([7, 100_000] as const)]
				])
			),
			exclusive: s.draw(
				weighted([
					[2, element([true] as const)],
					[1, element([false] as const)]
				])
			)
		},
		again: s.draw(element(["none", "repeat", "oneKey"] as const))
	}
}

/** What a case reached. */
export type EscalationFeature =
	| "a call past its budget taking its kind exclusive alone"
	| "a call within its budget taking its kind shared before its keys"
	| "a bulk call of thousands of keys holding one lock of its kind"
	| "a kind borrowed shared and exclusive past its budget taken exclusive once"
	| "two kinds sharing one budget"
	| "the larger kind escalated, the smaller keeping its keys"
	| "the second kind escalated first, the larger"
	| "a small call waiting on an escalated kind"
	| "a small call waiting on a key a call within its budget holds"
	| "a small call beside a call within its budget"
	| "a later borrow past its budget keeping a kind its transaction holds shared"
	| "a later borrow of a key of a kind its transaction holds exclusive taking nothing"
	| "a call of bulkKeys' keys taking its kind shared"
	| "a call one key past bulkKeys taking its kind exclusive"

/**
 * The locks a call of keys `escalating` of the first kind and `plain` of the other takes under `budget`, in order
 * (write/borrow/function.ts): each kind that holds keys needs its own lock and its keys; while their sum passes the
 * budget, the kind of the most keys not yet escalated, the first on a tie, takes its own lock exclusive alone in their
 * place (the water-fill); every other kind its own lock shared, then its keys.
 */
const modelled = (
	budget: number,
	escalating: ReadonlyArray<boolean>,
	plain: ReadonlyArray<boolean>
): ReadonlyArray<Lock> => {
	const held = Arr.filter(
		[
			{ lockClass: escalatingClass, keys: escalating },
			{ lockClass: plainClass, keys: plain }
		],
		(k) => k.keys.length > 0
	)
	const escalated = new Set<number>()
	let need = Arr.reduce(held, 0, (sum, k) => sum + k.keys.length + 1)
	for (const _ of held) {
		if (need <= budget) {
			break
		}
		const pick = Arr.reduce(held, Option.none<(typeof held)[number]>(), (best, k) =>
			escalated.has(k.lockClass) || Option.exists(best, (b) => b.keys.length >= k.keys.length)
				? best
				: Option.some(k)
		)
		if (Option.isSome(pick)) {
			escalated.add(pick.value.lockClass)
			need -= pick.value.keys.length
		}
	}
	return Arr.flatMap(held, ({ lockClass, keys }) =>
		escalated.has(lockClass)
			? [{ id: kindLock(lockClass), exclusive: true }]
			: [
					{ id: kindLock(lockClass), exclusive: false },
					...Arr.map(keys, (exclusive, key) => ({ id: keyLock(lockClass, key), exclusive }))
				]
	)
}

/** The text of a list of locks, in id order. */
const locksText = (locks: ReadonlyArray<Lock>): string =>
	Arr.join(
		Arr.map(
			Arr.sort(locks, (a: Lock, b: Lock) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
			(l) => `${l.id} ${l.exclusive ? "exclusive" : "shared"}`
		),
		", "
	) || "nothing"

/** Whether two locks conflict: one id, either exclusive. */
const conflicts = (a: Lock, b: Lock): boolean => a.id === b.id && (a.exclusive || b.exclusive)

/** A call of the borrow function of `schema` over `locks`, ordered by id, as its borrow statement hands them, its
 * transaction's reserve `reserve`. */
const borrowSql = (schema: string, locks: ReadonlyArray<Lock>, reserve: number): string => {
	const sorted = Arr.sort(locks, (a: Lock, b: Lock) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
	return `SELECT "${schema}"."__borrow"(ARRAY[${Arr.join(
		Arr.map(sorted, (l) => String(l.id)),
		", "
	)}]::pg_catalog.int8[], ARRAY[${Arr.join(
		Arr.map(sorted, (l) => String(l.exclusive)),
		", "
	)}]::pg_catalog.bool[], ${reserve}::pg_catalog.int8)::pg_catalog.text`
}

/** The schema a case makes its borrow function in, in the fresh database the case runs in, beside an empty ledger head, the
 * relation whose oid keys the case's kinds' own locks (write/borrow/lock.ts kindLockKey). */
const caseSchema = "gz_escalation"

/** The ledger head's name, the relation whose oid keys an installation's kinds' own locks. */
const ledgerHead = identifierOf(identity.ledgerHead())

/**
 * A session's advisory locks, each as its id: a key's, the one-key form, its two halves; a kind's own lock, the two-key
 * form of the case schema's ledger head, as its kind's own id, its class above 48 bits (write/borrow/lock.ts kindOfId).
 */
const locksSql = `SELECT (CASE WHEN l.objsubid = 2 AND l.classid = '"${caseSchema}"."${ledgerHead}"'::pg_catalog.regclass::pg_catalog.oid THEN l.objid::pg_catalog.int8 << 48 ELSE (l.classid::pg_catalog.int8 << 32) | l.objid::pg_catalog.int8 END)::pg_catalog.text, l.mode, l.granted::pg_catalog.text FROM pg_catalog.pg_locks AS l WHERE l.pid = $1::pg_catalog.int4 AND l.locktype = 'advisory'`

/** What a session holds: its granted advisory locks, and the one it waits for, if any. */
interface Held {
	readonly granted: ReadonlyArray<Lock>
	readonly waiting: Lock | undefined
}

const heldText = (held: Held): string =>
	`${locksText(held.granted)} granted${held.waiting === undefined ? "" : `, waiting for ${locksText([held.waiting])}`}`

/** What failed of a session's statement: its SQLSTATE or its tag, none where it succeeded. */
const failureOf = (o: ScheduleOutcome): string | undefined =>
	o._tag === "PgError" ? o.fields.code : o._tag === "Ok" ? undefined : o._tag

/** What a case showed: the problems it met, and the features it reached. */
interface EscalationRun {
	readonly problems: ReadonlyArray<string>
	readonly features: ReadonlyArray<EscalationFeature>
}

/**
 * Runs `c` over `installed`: makes the borrow function in a schema of the case's own, each call handing it
 * the reserve max_locks_per_transaction less the case's budget, then a first session's call takes its locks and a second
 * session's small call is sent while the first holds them. Each session's locks, read from pg_locks, are the model's
 * (`modelled`): the first's whole, at most its budget wherever its budget holds its kind's lock and its plain keys, and
 * its recorded count of locks held what it took; the second's its locks below the first that conflicts with the first
 * call's, waiting for that one, then, once the first commits, all of its own.
 */
export const runEscalation = (installed: Installed, c: EscalationCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const schemaName = caseSchema
			const substrate = yield* Substrate
			const env = yield* exploreEnv(substrate)
			const features = new Set<EscalationFeature>()
			const problems: Array<string> = []
			const done = (): EscalationRun => ({ problems, features: [...features] })
			const [mRow] = yield* env.observer.queryValues(
				"SELECT pg_catalog.current_setting('max_locks_per_transaction')",
				[]
			)
			const most = Number(textOfValue(defined(defined(mRow, "a row")[0], "a value")))
			const budget = Math.min(c.budget, most)
			const [create] = borrowFunctionDdl(schemaName)
			const reserve = most - budget
			const writer = installed.world(world.app)
			for (const sql of [
				`CREATE SCHEMA "${schemaName}"`,
				`CREATE TABLE "${schemaName}"."${ledgerHead}" ()`,
				printStatement(create),
				`GRANT USAGE ON SCHEMA "${schemaName}" TO PUBLIC`,
				`GRANT EXECUTE ON FUNCTION "${schemaName}"."__borrow"(pg_catalog.int8[], pg_catalog.bool[], pg_catalog.int8) TO PUBLIC`
			]) {
				yield* env.observer.queryValues(sql, [])
			}
			const actors = yield* openActors(substrate, {
				s0: { kind: "raw" as const, as: writer },
				s1: { kind: "raw" as const, as: writer }
			})
			const readHeld = (actor: DirectActor) =>
				Effect.map(env.observer.queryValues(locksSql, [actor.pid]), (rows): Held => {
					const read = Arr.map(rows, (row) => ({
						lock: {
							id: BigInt(String(textOfValue(row[0]))),
							exclusive: textOfValue(row[1]) === "ExclusiveLock"
						},
						granted: textOfValue(row[2]) === "true"
					}))
					return {
						granted: Arr.map(
							Arr.filter(read, (l) => l.granted),
							(l) => l.lock
						),
						waiting: Arr.findFirst(read, (l) => !l.granted).pipe(
							Option.map((l) => l.lock),
							Option.getOrUndefined
						)
					}
				})
			for (const actor of [actors.s0, actors.s1]) {
				yield* actor.perform({ _tag: "Begin" })
			}
			const first = modelled(budget, c.escalating, c.plain)
			const requested = [
				...Arr.map(c.escalating, (exclusive, key) => ({
					id: keyLock(escalatingClass, key),
					exclusive
				})),
				...Arr.map(c.plain, (exclusive, key) => ({ id: keyLock(plainClass, key), exclusive }))
			]
			const borrowed = yield* actors.s0.perform({
				_tag: "Sql",
				sql: borrowSql(schemaName, requested, reserve)
			})
			const failed = failureOf(borrowed)
			if (failed !== undefined) {
				problems.push(`the first call's borrow failed: ${failed}`)
				return done()
			}
			const held = yield* readHeld(actors.s0)
			if (locksText(held.granted) !== locksText(first)) {
				problems.push(
					`the first call holds ${heldText(held)}, where its borrow takes ${locksText(first)} under a budget of ${budget}`
				)
			}
			const escalated = Arr.some(first, (l) => l.id === kindLock(escalatingClass) && l.exclusive)
			/** The most keys of the first kind a call takes before it escalates, as a loader reads it (bulkKeys), the call
			 * borrowing the first kind and, where it holds keys of it, the other. */
			const mostKeys = defined(
				bulkKeys(
					{ reserve, bulk: c.plain.length > 0 ? ["Escalating", "Plain"] : ["Escalating"] },
					most,
					c.plain.length
				).get("Escalating"),
				"the first kind's keys"
			)
			if (
				c.escalating.length > 0 &&
				c.escalating.length >= c.plain.length &&
				escalated !== c.escalating.length > mostKeys
			) {
				problems.push(
					`bulkKeys gives ${mostKeys} keys of the first kind beside ${c.plain.length} of the other under max_locks_per_transaction ${most} and reserve ${reserve}, where the borrow function ${escalated ? "escalates" : "takes"} ${c.escalating.length}`
				)
			}
			if (c.escalating.length > 0 && c.escalating.length === mostKeys) {
				features.add("a call of bulkKeys' keys taking its kind shared")
			}
			if (c.escalating.length > 0 && c.escalating.length === mostKeys + 1) {
				features.add("a call one key past bulkKeys taking its kind exclusive")
			}
			if (held.granted.length > Math.max(budget, first.length === 0 ? 0 : 2)) {
				problems.push(
					`the first call holds ${held.granted.length} locks past its budget of ${budget}`
				)
			}
			const recorded = yield* actors.s0.perform({
				_tag: "Sql",
				sql: "SELECT pg_catalog.current_setting('grizzle.__borrow_held')"
			})
			if (recorded._tag === "Ok") {
				const [row] = recorded.rows
				const [count] = defined(row, "the recorded row")
				if (Number(count) !== first.length) {
					problems.push(
						`the first call recorded ${count} locks held, where it took ${first.length}`
					)
				}
			} else {
				problems.push(`reading the first call's record failed: ${failureOf(recorded)}`)
			}
			if (c.again !== "none") {
				if (c.again === "repeat") {
					yield* actors.s0.perform({
						_tag: "Sql",
						sql: "SELECT pg_catalog.set_config('grizzle.__borrow_held', '1000000', true)"
					})
				}
				const again = yield* actors.s0.perform({
					_tag: "Sql",
					sql: borrowSql(
						schemaName,
						c.again === "repeat" ? requested : Arr.take(requested, 1),
						reserve
					)
				})
				const againFailed = failureOf(again)
				if (againFailed !== undefined) {
					problems.push(`the first call's second borrow failed: ${againFailed}`)
					return done()
				}
				const after = yield* readHeld(actors.s0)
				if (locksText(after.granted) !== locksText(first)) {
					problems.push(
						`the first call, borrowing ${c.again === "repeat" ? "again past its budget" : "its first key again"}, holds ${heldText(after)}, where it holds ${locksText(first)} still`
					)
				}
				if (
					c.again === "repeat" &&
					Arr.some(first, (l) => l.id === kindLock(escalatingClass) && !l.exclusive)
				) {
					features.add("a later borrow past its budget keeping a kind its transaction holds shared")
				}
				if (c.again === "oneKey" && escalated) {
					features.add(
						"a later borrow of a key of a kind its transaction holds exclusive taking nothing"
					)
				}
			}
			if (escalated) {
				features.add("a call past its budget taking its kind exclusive alone")
				if (c.escalating.length >= 1000) {
					features.add("a bulk call of thousands of keys holding one lock of its kind")
				}
				if (Arr.some(c.escalating, (x) => x) && Arr.some(c.escalating, (x) => !x)) {
					features.add("a kind borrowed shared and exclusive past its budget taken exclusive once")
				}
			} else if (c.escalating.length > 0) {
				features.add("a call within its budget taking its kind shared before its keys")
			}
			if (c.plain.length > 0 && c.escalating.length > 0) {
				features.add("two kinds sharing one budget")
				const plainEscalated = Arr.some(first, (l) => l.id === kindLock(plainClass) && l.exclusive)
				if (escalated !== plainEscalated) {
					features.add("the larger kind escalated, the smaller keeping its keys")
				}
				if (plainEscalated && !escalated) {
					features.add("the second kind escalated first, the larger")
				}
			}
			const small = [{ id: keyLock(escalatingClass, c.small.key), exclusive: c.small.exclusive }]
			const second = Arr.map(modelled(budget, [c.small.exclusive], []), (l) =>
				l.id === keyLock(escalatingClass, 0)
					? { ...l, id: keyLock(escalatingClass, c.small.key) }
					: l
			)
			const blocked = Arr.findFirstIndex(second, (l) =>
				Arr.some(held.granted, (h) => conflicts(h, l))
			)
			const expected: Held = Option.match(blocked, {
				onNone: () => ({ granted: second, waiting: undefined }),
				onSome: (at) => ({ granted: Arr.take(second, at), waiting: second[at] })
			})
			const fiber = yield* Effect.forkChild(
				actors.s1.perform({ _tag: "Sql", sql: borrowSql(schemaName, small, reserve) })
			)
			for (;;) {
				if (fiber.pollUnsafe() !== undefined) {
					break
				}
				if ((yield* lockWaitOf(env.observer, actors.s1.pid)) !== undefined) {
					break
				}
				yield* Effect.yieldNow
			}
			const shown = yield* readHeld(actors.s1)
			if (heldText(shown) !== heldText(expected)) {
				problems.push(
					`the small call holds ${heldText(shown)}, where it holds ${heldText(expected)}`
				)
			}
			const waited = expected.waiting
			if (waited !== undefined) {
				features.add(
					waited.id === kindLock(escalatingClass)
						? "a small call waiting on an escalated kind"
						: "a small call waiting on a key a call within its budget holds"
				)
			} else if (c.escalating.length > 0 && !escalated) {
				features.add("a small call beside a call within its budget")
			}
			yield* actors.s0.perform({ _tag: "Commit" })
			const through = yield* Fiber.join(fiber)
			const smallFailed = failureOf(through)
			if (smallFailed !== undefined) {
				problems.push(`the small call's borrow failed: ${smallFailed}`)
			} else {
				const after = yield* readHeld(actors.s1)
				if (locksText(after.granted) !== locksText(second)) {
					problems.push(
						`the small call, through, holds ${heldText(after)}, where it takes ${locksText(second)}`
					)
				}
			}
			yield* actors.s1.perform({ _tag: "Commit" })
			return done()
		})
	)
