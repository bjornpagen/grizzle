/** What skew.test.ts reads: its shapes, each a real READ COMMITTED anomaly, and each member's faults. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import type { BorrowFault } from "#compiler/core/certificate.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { natural, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

const Booked = relation("Booked", { room: int4, who: int4 }, ["room", "who"])
const Blocked = relation("Blocked", { room: int4, who: int4 }, ["room", "who"])

/**
 * The exclusion shape under the name `name`: a room is booked by whoever books it while no one blocked it, and blocked by
 * whoever blocks it while no one booked it, the role `desk`'s two members `book` and `block`, each an insert of its row
 * at the room and the caller its parameters name where a negation finds the other relation's rows at the room absent.
 * At READ COMMITTED a booking and a block of one room at once both commit, a write skew on an absence: each member's
 * negation reads a relation the role inserts, outside every unit, at a group no declared key holds.
 */
const exclusionShape = (name: string) => {
	const base = schema(name, [Booked, Blocked], [])
	const desk = role(
		base,
		"desk",
		{ Booked, Blocked },
		{ writes: { Booked: "insert", Blocked: "insert" }, contexts: [], scope: {} }
	)
	const mine = desk.relations
	const book = ChangeSet.empty(desk).insert(
		mine.Booked,
		query(desk).rule((r) =>
			r
				.where(r.not(mine.Blocked, { room: param("room", int4) }))
				.find({ room: param("room", int4), who: param("who", int4) })
		)
	)
	const block = ChangeSet.empty(desk).insert(
		mine.Blocked,
		query(desk).rule((r) =>
			r
				.where(r.not(mine.Booked, { room: param("room", int4) }))
				.find({ room: param("room", int4), who: param("who", int4) })
		)
	)
	return login(base, "app", [desk], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(desk, { book, block })]
	})
}

const Doc = relation("Doc", { node: int4 }, ["node"])
const Pool = relation("Pool", { doc: int4, pool: int4 }, ["doc", "pool"])
const Sitting = relation("Sitting", { id: int4, doc: int4, pools: natural }, ["id"])
const Served = relation("Served", { sitting: int4, doc: int4, pool: int4 }, ["sitting", "pool"])

/**
 * The sitting shape under the name `name`, QTI's learner in small, its importer's extension and its learner's start one
 * role, `learner`, every relation outside every unit, a Pool naming its Doc by value alone: `extend` adds a Pool to a
 * stored Doc, and `start` begins a Sitting of a Doc holding the count of its Pools, then serves the Sitting each Pool of
 * its Doc in a later statement. At READ COMMITTED a Pool committed between a start's two statements leaves a Sitting
 * that counts one Pool and is served two, a read of no one snapshot: the start counts and reads Pool, which the role
 * inserts, outside every unit, at a group no row's place holds, its Pools referencing no Doc. The extension reads Doc
 * alone, which no role writes, and is proven. With each Pool contained in its Doc the same learner is proven, Doc's
 * derived unit holding its Pools, which the start borrows shared at its doc and the extension exclusively (docs/schema.md
 * "Units": every other relation sits in its derived unit), as it is under the Doc's declared unit
 * (test/support/pg/isolation/support/shapes.ts).
 */
const sittingShape = (name: string) => {
	const relations = { Doc, Pool, Sitting, Served } as const
	const base = schema(name, Rec.values(relations), [
		contained(on(Sitting, "doc"), on(Doc, "node")),
		contained(on(Served, "sitting", "doc"), on(Sitting, "id", "doc")),
		contained(on(Served, "doc", "pool"), on(Pool, "doc", "pool"))
	])
	const learner = role(base, "learner", relations, {
		writes: { Pool: "insert", Sitting: "insert", Served: "insert" },
		contexts: [],
		scope: {}
	})
	const mine = learner.relations
	const extend = ChangeSet.empty(learner).insert(
		mine.Pool,
		query(learner).rule((r) =>
			r
				.match(mine.Doc, { node: param("doc", int4) })
				.find({ doc: param("doc", int4), pool: param("pool", int4) })
		)
	)
	const counted = query(learner).rule((r) => {
		const { pool } = v(mine.Pool, "pool")
		return r.match(mine.Pool, { doc: param("doc", int4), pool }).find({ pools: r.count() })
	})
	const start = ChangeSet.sequence(
		ChangeSet.empty(learner).insert(
			mine.Sitting,
			query(learner).rule((r) => {
				const count = counted.bind({ doc: param("doc", int4) })
				const { pools } = v(count, "count")
				return r
					.match(mine.Doc, { node: param("doc", int4) })
					.match(count, { pools })
					.find({ id: param("id", int4), doc: param("doc", int4), pools })
			})
		),
		ChangeSet.empty(learner).insert(
			mine.Served,
			query(learner).rule((r) => {
				const { id, doc } = v(mine.Sitting, "sitting")
				const { pool } = v(mine.Pool, "pool")
				return r
					.match(mine.Sitting, { id, doc })
					.match(mine.Pool, { doc, pool })
					.where(Logic.eq(id, param("id", int4)))
					.find({ sitting: id, doc, pool })
			})
		)
	)
	return login(base, "app", [learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(learner, { extend, start })]
	})
}

const Came = relation("Came", { who: int4 }, ["who"])
const Met = relation("Met", { who: int4, friend: int4 }, ["who", "friend"])

/**
 * The meeting shape under the name `name`: the role `visitor`'s members `arrive` and `arriveInTurn` each record that their
 * caller came, and that it met its friend where its friend came already, a point read of Came at its key; `arrive` in
 * one statement, beside the insert of the caller's own, `arriveInTurn` in two, the caller's own first. At READ
 * COMMITTED two callers arriving at once, each awaiting the other, both come and neither meets the other, a write skew
 * through a row written before or beside the read that misses the other's: `arrive` writes rows its statement's read
 * of Came is not joined with, and `arriveInTurn` writes its caller's before its first read of Came.
 */
const meetingShape = (name: string) => {
	const base = schema(name, [Came, Met], [])
	const visitor = role(
		base,
		"visitor",
		{ Came, Met },
		{ writes: { Came: "insert", Met: "insert" }, contexts: [], scope: {} }
	)
	const mine = visitor.relations
	const came = query(visitor).rule((r) => r.find({ who: param("who", int4) }))
	const met = query(visitor).rule((r) =>
		r
			.match(mine.Came, { who: param("friend", int4) })
			.find({ who: param("who", int4), friend: param("friend", int4) })
	)
	const arrive = ChangeSet.empty(visitor).insert(mine.Came, came).insert(mine.Met, met)
	const arriveInTurn = ChangeSet.sequence(
		ChangeSet.empty(visitor).insert(mine.Came, came),
		ChangeSet.empty(visitor).insert(mine.Met, met)
	)
	return login(base, "app", [visitor], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(visitor, { arrive, arriveInTurn })]
	})
}

/** A shape: the exclusion, sitting or meeting shape. */
export type SkewShape = "exclusion" | "sitting" | "meeting"

const skewShapes = ["exclusion", "sitting", "meeting"] as const satisfies ReadonlyArray<SkewShape>

/** The box: each shape. */
export const skewShapeGen: Gen<SkewShape> = element(skewShapes)

/** The login of `shape`, under a schema name of its own. */
const loginOf = (shape: SkewShape): unknown => {
	switch (shape) {
		case "exclusion":
			return exclusionShape("SkewExclusion")
		case "sitting":
			return sittingShape("SkewSitting")
		case "meeting":
			return meetingShape("SkewMeeting")
	}
}

/** Each member of `shape`'s login, by name, with its faults, compiled as generate compiles it, in the login's order. */
export const memberFaults = (
	shape: SkewShape
): ReadonlyArray<readonly [string, ReadonlyArray<BorrowFault>]> =>
	Arr.map(
		compiledMembers(changeLogin(loginOf(shape))),
		({ member, entry }) => [member, entry.compiled.locks.faults] as const
	)
