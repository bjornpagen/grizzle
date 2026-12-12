/**
 * What borrowed-locks.test.ts reads: den's census of Hour, in no declared unit, compiled under its login's snapshot, its
 * negation at the inserted row's key or at another, alone or beside an insert of a tally in the declared unit Desk; and
 * the lock kinds each change variant's served write takes, as the runtime reads them off the served file DbLayer loads.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Order } from "effect"
import { compileServed, statementsOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { type BorrowLock, sameLock } from "#compiler/core/certificate.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { ServedVariants } from "#compiler/served/forms.ts"
import { variantChanges } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"

const Name = str.regex("^[a-z]{1,8}$")

/** An hour a bell chimes at, keyed by both, insert-only and in no declared unit: its derived unit's lock is `rows`. */
const Hour = relation("Hour", { at: int8, bell: Name }, ["at", "bell"])

/** A tally of a desk, in the declared unit Desk. */
const Tally = relation("Tally", { desk: int8, n: int8 }, ["desk", "n"])

/**
 * The census drawn: where its negation of Hour stands, at the inserted row's own key (sealed by the insert's
 * arbitration, so no lock) or at another (Hour's derived unit borrowed); and whether it also inserts a tally, which
 * borrows Desk.
 */
export interface Census {
	readonly negated: "the inserted row's own key" | "another key of the relation"
	readonly tally: boolean
}

export const censusGen: Gen<Census> = element<Census>([
	{ negated: "the inserted row's own key", tally: false },
	{ negated: "another key of the relation", tally: false },
	{ negated: "the inserted row's own key", tally: true },
	{ negated: "another key of the relation", tally: true }
])

/** The census's login and its one workload. */
const censusLogin = (c: Census) => {
	const base = schema(
		"BorrowedLocks",
		[Hour, Tally],
		[unit("Desk", { desk: int8 }, "keyed"), mutable(Tally)]
	)
	const den = role(
		base,
		"den",
		{ Hour, Tally },
		{ writes: { Hour: "insert", Tally: "insert" }, contexts: [], scope: {} }
	)
	const hourOf = query(schema.empty).rule((r) =>
		r.find({ at: param("at", int8), bell: param("bell", Name) })
	)
	const hours = ChangeSet.empty(den).insert(
		Hour,
		query(den).rule((r) => {
			const derived = hourOf.bind({ at: param("hourAt", int8), bell: param("hourBell", Name) })
			const { at, bell } = v(derived, "derived")
			return r
				.match(derived, { at, bell })
				.where(
					r.not(Hour, {
						at: c.negated === "the inserted row's own key" ? at : param("otherAt", int8),
						bell
					})
				)
				.find({ at, bell })
		})
	)
	const census = c.tally
		? hours.insert(
				Tally,
				query(den).rule((r) => r.find({ desk: param("desk", int8), n: param("n", int8) }))
			)
		: hours
	const workloads = [workload(den, { census })]
	return {
		app: login(base, "desk", [den], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: workloads
		}),
		workloads
	}
}

/** Each variant's lock kinds, by both doors, in the order each gives them. */
interface BorrowedBy {
	readonly statementsOf: ReadonlyArray<ReadonlyArray<BorrowLock>>
	readonly runtime: ReadonlyArray<ReadonlyArray<BorrowLock>>
}

/** Lock ranks in their order, as the installation's lock order ranks them. */
const byRank: Order.Order<{ readonly rank: bigint }> = Order.mapInput(Order.BigInt, (r) => r.rank)

/**
 * The lock kinds one variant's flight takes as the runtime reads them: each lock kind a placeholder of its borrow
 * statement names, once, ordered by the rank the runtime binds it to (runtime/lower/slots.ts lockSlotOf, the served
 * write's rank of that kind).
 */
const runtimeLocks = (variants: ServedVariants): ReadonlyArray<ReadonlyArray<BorrowLock>> =>
	Arr.map(variantChanges(variants), ({ program: write }) => {
		const slots = Arr.flatMap(write.statements, (s) =>
			s.kind === "whole" && s.step.kind === "borrow"
				? Arr.flatMap(s.form.units, (unit) => unit.params)
				: []
		)
		const named = Arr.flatMap(slots, (slot) =>
			slot.kind === "lock" && slot.fact === "rank" ? [slot.lock] : []
		)
		const bound = Arr.map(Arr.dedupeWith(named, sameLock), (lock) => ({
			lock,
			rank: Option.getOrThrow(Arr.findFirst(write.ranks, (r) => sameLock(r.lock, lock))).rank
		}))
		return Arr.map(Arr.sort(bound, byRank), (b) => b.lock)
	})

/** The census compiled under its login's snapshot, each of its variants' lock kinds by statementsOf and by the runtime. */
export const borrowedBy = (c: Census): Effect.Effect<BorrowedBy> =>
	Effect.gen(function* () {
		const { app, workloads } = censusLogin(c)
		const built = defined(builtLogin(app), "a login built by login(...)")
		const owned = succeeded(built.base.content.owned(), "the login's base")
		const snapshot = yield* compiledSnapshot(built, owned, firstCodebook(rostersOf(owned)))
		const served = yield* compileServed(app, snapshot, workloads)
		const calls = defined(
			(yield* statementsOf(app, snapshot, workloads)).get("den")?.get("census"),
			"the census's calls"
		)
		const servedRole = Option.getOrThrow(Arr.findFirst(served.file.roles, (r) => r.name === "den"))
		const member = Option.getOrThrow(Arr.findFirst(servedRole.members, (m) => m.name === "census"))
		return {
			statementsOf: Arr.flatMap(calls, (call) =>
				call.call.kind === "change" ? [call.call.locks] : []
			),
			runtime: member.kind === "change" ? runtimeLocks(member.variants) : []
		}
	}).pipe(Effect.orDie)
