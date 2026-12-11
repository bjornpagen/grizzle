import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { closedId, domain, mintOf, int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	closed,
	contained,
	key as candidateKey,
	login,
	mirrors,
	mutable,
	on,
	relation,
	role,
	type Schema,
	schema,
	select,
	unit,
	type Statement,
	type StatementsByName,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, workload } from "#compiler/public/workload.ts"
import { Instant } from "#test/support/fixtures/api/domains.ts"

export const QueueKind = closed.ordered("Kind", ["render", "transcode"])
export const Resource = closed.ordered("Resource", ["gpu", "cpu"])
export const Outcome = closed.ordered("Outcome", ["succeeded", "failed"])
export const Reason = closed.ordered("Reason", ["malformed", "unsupported"])
const digestKey = Symbol("Digest")
export const Digest = domain(digestKey, "Digest", str.regex("^[0-9a-f]{64}$"))
export const toDigest = mintOf(digestKey)
const slotKey = Symbol("Slot")
export const Slot = domain(slotKey, "Slot", int4, (x) => Logic.ge(x, 0))
export const toSlot = mintOf(slotKey)
const seatNoKey = Symbol("SeatNo")
export const SeatNo = domain(seatNoKey, "SeatNo", int4, (x) => Logic.ge(x, 0))
export const toSeatNo = mintOf(seatNoKey)

export const Standing = closed.ordered("Standing", ["wanted", "leased", "done", "denied"])

/**
 * The largest epoch a claim advances. An epoch counts one item's claims from 0, each claim one past the last, so only
 * the (2^63 − 1)th claim of one item would carry it past bigint's largest: a claim advances the epoch under the guard
 * that states this bound, which narrows the exact sum into the bigint field, and an item at the bound keeps its epoch.
 */
export const epochBound = 9223372036854775806n
export const QueueWork = relation(
	"Work",
	{
		key: Digest,
		kind: closedId(QueueKind),
		slot: Slot,
		standing: closedId(Standing),
		epoch: int8,
		enqueued: Instant
	},
	["key"]
)

export const Wanted = relation("Wanted", { key: Digest, due: Instant, attempts: int4 }, ["key"])

export const Leased = relation(
	"Leased",
	{ key: Digest, resource: closedId(Resource), seat: SeatNo, epoch: int8, expires: Instant },
	["key"]
)
export const Done = relation("Done", { key: Digest, outcome: closedId(Outcome) }, ["key"])
export const Denied = relation("Denied", { key: Digest, reason: closedId(Reason) }, ["key"])
export const Seat = relation("Seat", { resource: closedId(Resource), seat: SeatNo }, [
	"resource",
	"seat"
])

/** One lease a seat: Leased's candidate key on (resource, seat), which refuses a claim of a seat another lease holds. */
export const leaseSeat = candidateKey(on(Leased, "resource", "seat"))

/**
 * The work queue as facts, in public-API form: the Queue schema built by the real schema constructors, and the claim's
 * and the settlement's queries built by the real query builder through the typed facade, over Queue or any schema of
 * its relations (queueQueries).
 *
 * The queue example gives the closed relations and domains minimally, and states claimable, freeSeat and pick only in
 * prose; the rules below write them out as that prose says, in the form the IR fixture states: each arm matches Work
 * with its standing fixed and its arm relation's payload bound, filters kind, slot, its time and its side of `from` in
 * that order, and carries a literal `wrap`.
 *
 * claimable and freeSeat have parameters, and so has pick, which reads them; an import of a query with parameters takes
 * a complete `.bind(...)` map, so pick imports them through bind with its own parameters of the same names. pick is a
 * read the holder runs first; the claim is a ChangeSet of the row it returned, whose every member reads an item's
 * relations only at that row's key (claimableAt), so a claim borrows the one unit it names.
 *
 * An item's rows, keyed by it, sit in its unit, and those a claim or a settlement changes are open: Work, whose standing
 * and epoch move, Wanted, deleted at its claim, and Leased, put at its claim and deleted at its settlement.
 */
/** The work of one standing: each standing's arm row is mirrored with it, so every item has exactly one standing's row. */
const standing = (s: "wanted" | "leased" | "done" | "denied") =>
	on(
		select(QueueWork, (w) => Logic.eq(w.standing, s)),
		"key"
	)

export const Queue = schema(
	"Queue",
	[Standing, QueueKind, Resource, Outcome, Reason, QueueWork, Wanted, Leased, Done, Denied, Seat],
	[
		unit("Item", { key: Digest }, "keyed"),
		mutable(QueueWork),
		mutable(Wanted),
		mutable(Leased),
		mirrors(on(Wanted, "key"), standing("wanted")),
		mirrors(on(Leased, "key"), standing("leased")),
		mirrors(on(Done, "key"), standing("done")),
		mirrors(on(Denied, "key"), standing("denied")),
		leaseSeat,
		contained(on(Leased, "resource", "seat"), on(Seat, "resource", "seat"))
	]
)

/** Queue under another name, as an installation under a unique schema name opens it. */
export type QueueNamed<N extends string> = Schema<
	N,
	(typeof Queue)["relations"],
	StatementsByName<(typeof Queue)["statements"], (typeof Queue)["relations"]>
>

/**
 * Queue's worlds over the schema they are given: the worker claims and settles, the enqueuer adds work, the operator
 * keeps the seats; full roles all, in one login. The login's workload holds the worker's calls: the empty ChangeSet a
 * worker's first call applies; pick, the item a holder claims next and its seat, a read answered at its call's instant;
 * the claim of the row pick returned and the settlement, each reading its parameters through the installed queries
 * (installedQueueQueries).
 */
export const queueWorlds = (installed: QueueNamed<string>) => {
	const worker = role(installed, "worker", wholeEntriesOf(installed), {
		writes: { Done: "insert", Denied: "insert", Work: "write", Wanted: "write", Leased: "write" },
		contexts: [],
		scope: {}
	})
	const enqueuer = role(installed, "enqueuer", wholeEntriesOf(installed), {
		writes: { Work: "write", Wanted: "write" },
		contexts: [],
		scope: {}
	})
	const operator = role(installed, "operator", wholeEntriesOf(installed), {
		writes: { Seat: "insert" },
		contexts: [],
		scope: {}
	})
	const m = installedQueueQueries(installed)
	return {
		worker,
		enqueuer,
		operator,
		server: login(installed, "server", [worker, enqueuer, operator], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(worker, {
					noop: ChangeSet.empty(installed),
					pick: answered(m.pick),
					claim: ChangeSet.empty(installed)
						.put(QueueWork, m.claimWorkPut)
						.delete(Wanted, m.claimWantedDelete)
						.put(Leased, m.claimLeasedPut),
					settle: ChangeSet.empty(installed)
						.delete(Leased, m.settleLeasedDelete)
						.insert(Done, m.settleDoneInsert)
						.put(QueueWork, m.settleWorkPut)
				})
			]
		})
	}
}

/** A schema of Queue's relations under any name and with any statements: Queue, Queue installed, or a variant. */
export type QueueShaped<St extends ReadonlyArray<Statement>> = Schema<
	string,
	(typeof Queue)["relations"],
	St
>

/**
 * The claim's and the settlement's queries over `s`, rule for rule: a ChangeSet's member queries must be written over a
 * level of its schema, so each installation of Queue, under its own name, and each variant of its statements builds
 * them over its own schema value. The settlement's Done insertion is not among them: its `outcome` parameter takes the
 * closed type it meets, which TypeScript resolves only over a concrete schema (settleDoneInsert, installedQueueQueries).
 */
export const queueQueries = <St extends ReadonlyArray<Statement>>(s: QueueShaped<St>) => {
	/** Wanted and due, or leased on this resource and expired, from the holder's key `from`, wrapping around. */
	const claimable = query(s)
		.rule((r) => {
			const { key, kind, slot, epoch, enqueued } = v(QueueWork, "queueWork")
			const { due, attempts } = v(Wanted, "wanted")
			return r
				.match(QueueWork, { key, kind, slot, standing: "wanted", epoch, enqueued })
				.match(Wanted, { key, due, attempts })
				.where(
					Logic.eq(kind, param("kind", QueueWork.fields.kind)),
					Logic.eq(slot, param("slot", Slot)),
					Logic.le(due, param("now", Instant)),
					Logic.ge(key, param("from", Digest))
				)
				.find({
					key,
					kind,
					slot,
					standing: Standing.handle("wanted"),
					epoch,
					enqueued,
					wrap: 0,
					due,
					attempts
				})
		})
		.rule((r) => {
			const { key, kind, slot, epoch, enqueued } = v(QueueWork, "queueWork")
			const { due, attempts } = v(Wanted, "wanted")
			return r
				.match(QueueWork, { key, kind, slot, standing: "wanted", epoch, enqueued })
				.match(Wanted, { key, due, attempts })
				.where(
					Logic.eq(kind, param("kind", QueueWork.fields.kind)),
					Logic.eq(slot, param("slot", Slot)),
					Logic.le(due, param("now", Instant)),
					Logic.lt(key, param("from", Digest))
				)
				.find({
					key,
					kind,
					slot,
					standing: Standing.handle("wanted"),
					epoch,
					enqueued,
					wrap: 1,
					due,
					attempts
				})
		})
		.rule((r) => {
			const { key, kind, slot, epoch, enqueued } = v(QueueWork, "queueWork")
			const { seat, expires } = v(Leased, "leased")
			return r
				.match(QueueWork, { key, kind, slot, standing: "leased", epoch, enqueued })
				.match(Leased, {
					key,
					resource: param("resource", Leased.fields.resource),
					seat,
					expires
				})
				.where(
					Logic.eq(kind, param("kind", QueueWork.fields.kind)),
					Logic.eq(slot, param("slot", Slot)),
					Logic.lt(expires, param("now", Instant)),
					Logic.ge(key, param("from", Digest))
				)
				.find({
					key,
					kind,
					slot,
					standing: Standing.handle("leased"),
					epoch,
					enqueued,
					wrap: 0,
					seat,
					expires
				})
		})
		.rule((r) => {
			const { key, kind, slot, epoch, enqueued } = v(QueueWork, "queueWork")
			const { seat, expires } = v(Leased, "leased")
			return r
				.match(QueueWork, { key, kind, slot, standing: "leased", epoch, enqueued })
				.match(Leased, {
					key,
					resource: param("resource", Leased.fields.resource),
					seat,
					expires
				})
				.where(
					Logic.eq(kind, param("kind", QueueWork.fields.kind)),
					Logic.eq(slot, param("slot", Slot)),
					Logic.lt(expires, param("now", Instant)),
					Logic.lt(key, param("from", Digest))
				)
				.find({
					key,
					kind,
					slot,
					standing: Standing.handle("leased"),
					epoch,
					enqueued,
					wrap: 1,
					seat,
					expires
				})
		})
		.orderBy(["wrap", "asc"], ["key", "asc"])
		.take(1)

	/** A free seat of the resource from `fromSeat`, wrapping around. */
	const freeSeat = query(s)
		.rule((r) => {
			const { resource, seat } = v(Seat, "seat")
			return r
				.match(Seat, { resource, seat })
				.where(
					Logic.eq(resource, param("resource", Seat.fields.resource)),
					Logic.ge(seat, param("fromSeat", SeatNo)),
					r.not(Leased, { resource, seat })
				)
				.find({ seat, wrap: 0 })
		})
		.rule((r) => {
			const { resource, seat } = v(Seat, "seat")
			return r
				.match(Seat, { resource, seat })
				.where(
					Logic.eq(resource, param("resource", Seat.fields.resource)),
					Logic.lt(seat, param("fromSeat", SeatNo)),
					r.not(Leased, { resource, seat })
				)
				.find({ seat, wrap: 1 })
		})
		.orderBy(["wrap", "asc"], ["seat", "asc"])
		.take(1)

	/**
	 * Wanted work takes the free seat; an expired lease keeps its own seat. claimable and freeSeat have
	 * parameters, so each is imported through bind, with the claim's own parameters of the same names.
	 */
	const pick = query(s)
		.rule((r) => {
			const items = claimable.bind({
				kind: param("kind", QueueWork.fields.kind),
				slot: param("slot", Slot),
				now: param("now", Instant),
				from: param("from", Digest),
				resource: param("resource", Leased.fields.resource)
			})
			const seats = freeSeat.bind({
				resource: param("resource", Leased.fields.resource),
				fromSeat: param("fromSeat", SeatNo)
			})
			const { key, kind, slot, epoch, enqueued } = v(items, "items")
			const { seat } = v(seats, "seats")
			return r
				.match(items, { standing: "wanted", key, kind, slot, epoch, enqueued })
				.match(seats, { seat })
				.find({ key, kind, slot, epoch, enqueued, seat })
		})
		.rule((r) => {
			const items = claimable.bind({
				kind: param("kind", QueueWork.fields.kind),
				slot: param("slot", Slot),
				now: param("now", Instant),
				from: param("from", Digest),
				resource: param("resource", Leased.fields.resource)
			})
			const { key, kind, slot, epoch, enqueued } = v(items, "items")
			const { seat } = v(Leased, "leased")
			return r
				.match(items, { standing: "leased", key, kind, slot, epoch, enqueued })
				.match(Leased, { key, seat })
				.find({ key, kind, slot, epoch, enqueued, seat })
		})

	/**
	 * The item at `key` while it is wanted at `epoch`, the epoch pick read it at, and due by `now`: its Work fields and its
	 * Wanted payload. Every read is at `key`.
	 */
	const dueAt = query(s).rule((r) => {
		const key = param("key", Digest)
		const { kind, slot, enqueued } = v(QueueWork, "queueWork")
		const { due, attempts } = v(Wanted, "wanted")
		return r
			.match(QueueWork, {
				key,
				kind,
				slot,
				standing: "wanted",
				epoch: param("epoch", int8),
				enqueued
			})
			.match(Wanted, { key, due, attempts })
			.where(Logic.le(due, param("now", Instant)))
			.find({ key, kind, slot, enqueued, due, attempts })
	})

	/**
	 * The item at `key` while it is leased on `resource` at `epoch`, the epoch pick read it at, and expired before `now`:
	 * its Work fields. Every read is at `key`.
	 */
	const expiredAt = query(s).rule((r) => {
		const key = param("key", Digest)
		const { kind, slot, enqueued } = v(QueueWork, "queueWork")
		const { seat, expires } = v(Leased, "leased")
		return r
			.match(QueueWork, {
				key,
				kind,
				slot,
				standing: "leased",
				epoch: param("epoch", int8),
				enqueued
			})
			.match(Leased, {
				key,
				resource: param("resource", Leased.fields.resource),
				seat,
				expires
			})
			.where(Logic.lt(expires, param("now", Instant)))
			.find({ key, kind, slot, enqueued })
	})

	/**
	 * The item at `key` while it is still claimable at `epoch`: due (dueAt) or expired (expiredAt), with the fields its
	 * claim keeps. A claim reads and writes only the unit of the item it names; an item a concurrent claim or settlement
	 * moved past `epoch`, or out of its claimable standing, matches no rule.
	 */
	const claimableAt = query(s)
		.rule((r) => {
			const due = dueAt.bind({
				key: param("key", Digest),
				epoch: param("epoch", int8),
				now: param("now", Instant)
			})
			const { key, kind, slot, enqueued } = v(due, "due")
			return r.match(due, { key, kind, slot, enqueued }).find({ key, kind, slot, enqueued })
		})
		.rule((r) => {
			const expired = expiredAt.bind({
				key: param("key", Digest),
				epoch: param("epoch", int8),
				now: param("now", Instant),
				resource: param("resource", Leased.fields.resource)
			})
			const { key, kind, slot, enqueued } = v(expired, "expired")
			return r.match(expired, { key, kind, slot, enqueued }).find({ key, kind, slot, enqueued })
		})

	/**
	 * The claim's members, parameters { key, epoch, seat, resource, now, expires }: the row pick returned, claimed. The
	 * put of Work is the item claimableAt holds, leased at the epoch after `epoch`; the deletion of Wanted is the payload
	 * of the item dueAt holds; the put of Leased is the lease of the Work row the claim puts, at `seat`. An item that
	 * stopped being claimable matches none of them, so the claim changes nothing and its holder picks again; the seat's
	 * exclusivity is Leased's candidate key on (resource, seat).
	 */
	const claimWorkPut = query(s).rule((r) => {
		const epoch = param("epoch", int8)
		const item = claimableAt.bind({
			key: param("key", Digest),
			epoch,
			now: param("now", Instant),
			resource: param("resource", Leased.fields.resource)
		})
		const { key, kind, slot, enqueued } = v(item, "item")
		return r.match(item, { key, kind, slot, enqueued }).find({
			key,
			kind,
			slot,
			standing: "leased",
			epoch: Logic.when(
				Num.within(epoch, 0n, epochBound),
				(current) => Type.cast(Num.add(current, 1n), int8),
				epoch
			),
			enqueued
		})
	})

	const claimWantedDelete = query(s).rule((r) => {
		const item = dueAt.bind({
			key: param("key", Digest),
			epoch: param("epoch", int8),
			now: param("now", Instant)
		})
		const { key, due, attempts } = v(item, "item")
		return r.match(item, { key, due, attempts }).find({ key, due, attempts })
	})

	const claimLeasedPut = query(s).rule((r) => {
		const claimed = claimWorkPut.bind({
			key: param("key", Digest),
			epoch: param("epoch", int8),
			now: param("now", Instant),
			resource: param("resource", Leased.fields.resource)
		})
		const { key, epoch } = v(claimed, "claimed")
		return r.match(claimed, { key, epoch }).find({
			key,
			resource: param("resource", Leased.fields.resource),
			seat: param("seat", SeatNo),
			epoch,
			/** The host computes the expiry and passes it as one Instant. */
			expires: param("expires", Leased.fields.expires)
		})
	})

	/** The settlement's members, parameters { key, epoch, outcome }: each described from the live lease. */
	const settleLeasedDelete = query(s).rule((r) => {
		const { key, resource, seat, epoch, expires } = v(Leased, "leased")
		return r
			.match(Leased, { key, resource, seat, epoch, expires })
			.where(Logic.eq(key, param("key", Digest)), Logic.eq(epoch, param("epoch", int8)))
			.find({ key, resource, seat, epoch, expires })
	})

	const settleWorkPut = query(s).rule((r) => {
		const { key, resource, seat, epoch, expires } = v(Leased, "leased")
		const { kind, slot, enqueued } = v(QueueWork, "queueWork")
		return r
			.match(Leased, { key, resource, seat, epoch, expires })
			.match(QueueWork, { key, kind, slot, epoch, enqueued })
			.where(Logic.eq(key, param("key", Digest)), Logic.eq(epoch, param("epoch", int8)))
			.find({ key, kind, slot, standing: "done", epoch, enqueued })
	})
	return {
		claimable,
		freeSeat,
		pick,
		dueAt,
		expiredAt,
		claimableAt,
		claimWorkPut,
		claimWantedDelete,
		claimLeasedPut,
		settleLeasedDelete,
		settleWorkPut
	} as const
}

export const {
	claimable,
	freeSeat,
	pick,
	dueAt,
	expiredAt,
	claimableAt,
	claimWorkPut,
	claimWantedDelete,
	claimLeasedPut,
	settleLeasedDelete,
	settleWorkPut
} = queueQueries(Queue)

export const settleDoneInsert = query(Queue).rule((r) => {
	const { key, resource, seat, epoch, expires } = v(Leased, "leased")
	return r
		.match(Leased, { key, resource, seat, epoch, expires })
		.where(Logic.eq(key, param("key", Digest)), Logic.eq(epoch, param("epoch", int8)))
		.find({ key, outcome: param("outcome", Done.fields.outcome) })
})

/** The claim's and the settlement's queries over an installation of Queue, the settlement's Done insertion among them. */
export const installedQueueQueries = (s: QueueNamed<string>) => ({
	...queueQueries(s),
	settleDoneInsert: query(s).rule((r) => {
		const { key, resource, seat, epoch, expires } = v(Leased, "leased")
		return r
			.match(Leased, { key, resource, seat, epoch, expires })
			.where(Logic.eq(key, param("key", Digest)), Logic.eq(epoch, param("epoch", int8)))
			.find({ key, outcome: param("outcome", Done.fields.outcome) })
	})
})
