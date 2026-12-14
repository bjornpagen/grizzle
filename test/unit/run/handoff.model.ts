/**
 * A model of the live read's handoff (packages/run/src/live): a database of keyed rows whose transactions are assigned
 * an xid, flushed (their COMMIT record in the WAL, so the slot decodes them) and made visible (ProcArrayEndTransaction)
 * as three separate moves; a slot, made with the snapshot it exports or found; leaders that decode the slot, gate each
 * transaction on a snapshot read now and hand it to their Hub, and may fail and be followed by another; and watches
 * that subscribe, read their snapshot, then read their invalidated keys again, and may be cancelled. Every interleaving
 * of those moves is explored depth first (explore), each path replayed from the start, so the real Hub, transcribe,
 * sift, placement and covers run unchanged and none is cloned.
 *
 * After every move the model checks each watch at its catch-up boundary (nothing decoded waiting, nothing pending for
 * it, no transaction between its flush and its visibility): the rows it holds are the rows a clean read answers now.
 * At every path's end each watch has caught up, failed (its leader ended), or been cancelled; none waits for ever.
 */
import { Array as Arr, Result } from "effect"
import {
	covers,
	type Decoded,
	Hub,
	placement,
	type Placement,
	type Snapshot,
	sift,
	snapshotOf,
	type Subscription,
	type Transcript,
	transcribe
} from "#run/live/handoff.ts"
import type { Message, Tuple } from "#run/live/pgoutput.ts"
import { record, recordLiteral } from "#run/wire.ts"

/** One write of a transaction: a row upserted, a row deleted, a row's key changed, or the table truncated. */
type Op =
	| { readonly tag: "Upsert"; readonly key: string; readonly value: string }
	| { readonly tag: "Delete"; readonly key: string }
	| { readonly tag: "Rekey"; readonly from: string; readonly to: string }
	| { readonly tag: "Truncate" }

/** A scenario: the rows before any transaction, and each transaction's writes. */
interface Scenario {
	readonly name: string
	readonly initial: ReadonlyArray<readonly [string, string]>
	readonly transactions: ReadonlyArray<ReadonlyArray<Op>>
}

/** What the gate does: the real placement, none (hand over at decode), or the window anchored below xmax (ff1e89f1a). */
type GateRule = "placement" | "none" | "belowXmax"

export interface Config {
	readonly scenario: Scenario
	/** The first xid the transactions take: away from the wrap, or just before it. */
	readonly base: bigint
	readonly gate: GateRule
	/** Whether a fresh slot is copied to stand only once a snapshot covers the one its temporary slot exported. */
	readonly barrier: boolean
	/** Whether a TRUNCATE invalidates its relation (the hub's real rule) or is dropped (the leader before). */
	readonly truncates: boolean
	/** Whether a leader may fail, then another start and a second watch subscribe to it. */
	readonly failover: boolean
	/** Whether a watch may be cancelled. */
	readonly cancel: boolean
}

interface Explored {
	readonly paths: number
	readonly boundaries: number
	readonly violation:
		| { readonly tag: "None" }
		| { readonly tag: "Found"; readonly path: string; readonly what: string }
}

const relation = "qti.Item"
const oid = 16_384
const span = 1n << 32n

/** The next normal xid after `x`: PostgreSQL skips 0, 1 and 2 in every epoch (FirstNormalTransactionId). */
const nextNormal = (x: bigint): bigint => {
	const n = x + 1n
	return n % span < 3n ? n - (n % span) + 3n : n
}

/** The window ff1e89f1a widened a 32-bit xid in: the 64-bit xid at or below xmax. */
const belowXmax = (snapshot: Snapshot, xid: number): Placement => {
	const candidate = (snapshot.xmax & ~(span - 1n)) | BigInt(xid)
	const full = candidate > snapshot.xmax ? candidate - span : candidate
	return full < snapshot.xmin || (full < snapshot.xmax && !snapshot.running.has(full))
		? "shown"
		: "running"
}

const textCell = (text: string) => ({ kind: "text", text }) as const
const row = (key: string, value: string): Tuple => [textCell(key), textCell(value)]
/** An old key image (REPLICA IDENTITY DEFAULT): the key, every other column NULL. */
const keyImage = (key: string): Tuple => [textCell(key), { kind: "null" }]

type TxState = "idle" | "assigned" | "flushed" | "visible"

interface Tx {
	readonly ops: ReadonlyArray<Op>
	state: TxState
	xid: bigint
}

interface Leader {
	readonly hub: Hub
	transcript: Transcript
	held: Array<Decoded>
	/** Arming a fresh slot (a temporary one made, with its exported snapshot and position), or following the slot. */
	phase:
		| { readonly tag: "Arming"; readonly exported: Snapshot; readonly position: number }
		| { readonly tag: "Following" }
	decodeAt: number
	relationSent: boolean
	opened: boolean
	ended: boolean
}

interface Watch {
	readonly leader: number
	state: "new" | "subscribed" | "ready" | "failed" | "cancelled"
	subscription: Subscription | "none"
	woken: boolean
	held: Map<string, string>
	/** What the hub was handed for it since its last take, and how many rows it held then: its pending set's cause. */
	handed: Array<string>
}

/** The rows after `ops` on `rows`. */
const applied = (rows: Map<string, string>, ops: ReadonlyArray<Op>): void => {
	for (const op of ops) {
		switch (op.tag) {
			case "Upsert":
				rows.set(op.key, op.value)
				break
			case "Delete":
				rows.delete(op.key)
				break
			case "Rekey": {
				const value = rows.get(op.from)
				if (value !== undefined) {
					rows.delete(op.from)
					rows.set(op.to, value)
				}
				break
			}
			case "Truncate":
				rows.clear()
		}
	}
}

/** The keys a transaction's writes lock (a TRUNCATE locks the table: every key). */
const locks = (ops: ReadonlyArray<Op>): ReadonlySet<string> | "all" => {
	const keys = new Set<string>()
	for (const op of ops) {
		if (op.tag === "Truncate") {
			return "all"
		}
		if (op.tag === "Rekey") {
			keys.add(op.from)
			keys.add(op.to)
		} else {
			keys.add(op.key)
		}
	}
	return keys
}

const conflict = (a: ReadonlySet<string> | "all", b: ReadonlySet<string> | "all"): boolean =>
	a === "all" || b === "all" || Arr.some([...a], (k) => b.has(k))

/** A state's check: the invariants hold, or one is broken. */
type Verdict = { readonly tag: "Holds" } | { readonly tag: "Broken"; readonly what: string }

const holds: Verdict = { tag: "Holds" }

/** Rows as text, by key. */
const rowsText = (rows: ReadonlyMap<string, string>): string =>
	Arr.join(
		Arr.map(
			Arr.sort([...rows.keys()], (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)),
			(k) => `${k}=${rows.get(k) ?? ""}`
		),
		","
	)

class World {
	readonly txs: Array<Tx>
	readonly wal: Array<number> = []
	readonly leaders: Array<Leader> = []
	readonly watches: Array<Watch> = []
	nextXid: bigint
	/** The slot: none yet, or the WAL index it streams from and the index through which it is confirmed. */
	slot: { readonly tag: "None" } | { tag: "Made"; confirmed: number } = { tag: "None" }
	boundaries = 0

	readonly config: Config

	constructor(config: Config) {
		this.config = config
		this.txs = Arr.map(config.scenario.transactions, (ops): Tx => ({ ops, state: "idle", xid: 0n }))
		this.nextXid = config.base
	}

	/** The rows a clean read answers now: the initial rows, then every visible transaction in flush order. */
	rows(): Map<string, string> {
		const rows = new Map(this.config.scenario.initial)
		for (const t of this.wal) {
			const tx = this.txs[t]
			if (tx?.state === "visible") {
				applied(rows, tx.ops)
			}
		}
		return rows
	}

	/** pg_current_snapshot() now, as its text. */
	snapshotText(): string {
		let completed = this.config.base - 1n
		for (const tx of this.txs) {
			if (tx.state === "visible" && tx.xid > completed) {
				completed = tx.xid
			}
		}
		const xmax = completed + 1n
		const running = Arr.sort(
			Arr.map(
				Arr.filter(
					this.txs,
					(tx) => (tx.state === "assigned" || tx.state === "flushed") && tx.xid < xmax
				),
				(tx) => tx.xid
			),
			(a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0)
		)
		const xmin = running[0] ?? xmax
		return `${xmin}:${xmax}:${Arr.join(Arr.map(running, String), ",")}`
	}

	snapshot(): Snapshot {
		const read = snapshotOf(this.snapshotText())
		if (Result.isFailure(read)) {
			throw new Error(read.failure)
		}
		return read.success
	}

	/** The snapshot a slot made now exports: every flushed transaction shown (snapbuild counts it committed). */
	exported(): Snapshot {
		let completed = this.config.base - 1n
		for (const tx of this.txs) {
			if ((tx.state === "flushed" || tx.state === "visible") && tx.xid > completed) {
				completed = tx.xid
			}
		}
		return { xmin: completed + 1n, xmax: completed + 1n, running: new Set() }
	}

	/** The messages the slot sends for the transaction at WAL index `at`. */
	messages(leader: Leader, at: number): Array<Message> {
		const tx = this.txs[this.wal[at] ?? -1]
		if (tx === undefined) {
			throw new Error("no transaction at the WAL index")
		}
		const messages: Array<Message> = [{ kind: "begin", xid: Number(tx.xid % span) }]
		if (!leader.relationSent) {
			leader.relationSent = true
			messages.push({
				kind: "relation",
				relation: oid,
				name: relation,
				columns: [
					{ name: "id", key: true },
					{ name: "title", key: false }
				]
			})
		}
		for (const op of tx.ops) {
			switch (op.tag) {
				case "Upsert":
					messages.push({ kind: "insert", relation: oid, next: row(op.key, op.value) })
					break
				case "Delete":
					messages.push({
						kind: "delete",
						relation: oid,
						previous: { kind: "key", tuple: keyImage(op.key) }
					})
					break
				case "Rekey":
					messages.push({
						kind: "update",
						relation: oid,
						previous: { kind: "key", tuple: keyImage(op.from) },
						next: row(op.to, "moved")
					})
					break
				case "Truncate":
					if (this.config.truncates) {
						messages.push({ kind: "truncate", relations: [oid] })
					}
			}
		}
		messages.push({ kind: "commit", endLsn: BigInt(at + 1) })
		return messages
	}

	/**
	 * Every move enabled now, each a name and its effect. A slot is made only while no transaction is assigned and
	 * unflushed (CREATE_REPLICATION_SLOT waits out every running transaction before its consistent point); a watch takes
	 * when woken or once its leader ended (its next takes before it waits on its wake, leader.ts Live.subscribe).
	 */
	moves(): Array<readonly [string, () => void]> {
		const moves: Array<readonly [string, () => void]> = []
		Arr.forEach(this.txs, (tx, i) => {
			if (tx.state === "idle") {
				moves.push([
					`assign T${i}`,
					() => {
						tx.state = "assigned"
						tx.xid = this.nextXid
						this.nextXid = nextNormal(this.nextXid)
					}
				])
			} else if (tx.state === "assigned") {
				const mine = locks(tx.ops)
				const waits = Arr.some(
					this.txs,
					(other) => other !== tx && other.state === "flushed" && conflict(mine, locks(other.ops))
				)
				if (!waits) {
					moves.push([
						`flush T${i}`,
						() => {
							tx.state = "flushed"
							this.wal.push(i)
						}
					])
				}
			} else if (tx.state === "flushed") {
				moves.push([
					`visible T${i}`,
					() => {
						tx.state = "visible"
					}
				])
			}
		})
		const live = Arr.findFirstIndex(this.leaders, (l) => !l.ended).pipe((o) =>
			o._tag === "Some" ? o.value : -1
		)
		const leaderBudget = this.config.failover ? 2 : 1
		if (live < 0 && this.leaders.length < leaderBudget) {
			const canMake =
				this.slot.tag === "Made" || Arr.every(this.txs, (tx) => tx.state !== "assigned")
			if (canMake) {
				moves.push([`leader ${this.leaders.length} starts`, () => this.startLeader()])
			}
		}
		const leader = this.leaders[live]
		if (leader?.phase.tag === "Arming") {
			const exported = leader.phase.exported
			if (!this.config.barrier || covers(this.snapshot(), exported)) {
				moves.push([`leader ${live} arms the slot`, () => this.arm(leader)])
			}
		}
		if (leader?.phase.tag === "Following") {
			if (leader.decodeAt < this.wal.length) {
				moves.push([`leader ${live} decodes`, () => this.decode(leader)])
			}
			if (this.gateWouldChange(leader)) {
				moves.push([`leader ${live} gates`, () => this.gate(leader)])
			}
		}
		if (leader !== undefined && this.config.failover && this.leaders.length === 1) {
			moves.push([
				`leader ${live} fails`,
				() => {
					leader.ended = true
					leader.hub.end("the stream failed")
				}
			])
		}
		Arr.forEach(this.leaders, (l, i) => {
			if (l.opened && !Arr.some(this.watches, (w) => w.leader === i)) {
				moves.push([
					`watch on leader ${i} starts`,
					() => {
						this.watches.push({
							leader: i,
							state: "new",
							subscription: "none",
							woken: false,
							held: new Map(),
							handed: []
						})
					}
				])
			}
		})
		Arr.forEach(this.watches, (w, i) => {
			const hub = this.leaders[w.leader]?.hub
			if (hub === undefined) {
				return
			}
			switch (w.state) {
				case "new":
					moves.push([
						`watch ${i} subscribes`,
						() => {
							w.subscription = hub.subscribe(
								{
									dependencies: [{ tag: "Keyed", relation, columns: ["id"] }],
									keyOf: recordLiteral,
									holding: () => w.held.size
								},
								() => {
									w.woken = true
								}
							)
							w.state = "subscribed"
						}
					])
					break
				case "subscribed":
					moves.push([
						`watch ${i} reads its snapshot`,
						() => {
							w.held = this.rows()
							w.state = "ready"
						}
					])
					break
				case "ready":
					if (w.woken || this.leaders[w.leader]?.ended === true) {
						moves.push([`watch ${i} takes`, () => this.take(w)])
					}
					break
				case "failed":
				case "cancelled":
			}
			if (this.config.cancel && (w.state === "subscribed" || w.state === "ready")) {
				moves.push([
					`watch ${i} cancelled`,
					() => {
						if (w.subscription !== "none") {
							w.subscription.close()
						}
						w.state = "cancelled"
					}
				])
			}
		})
		return moves
	}

	startLeader(): void {
		const leader: Leader = {
			hub: new Hub(),
			transcript: { tag: "Between", relations: new Map() },
			held: [],
			phase:
				this.slot.tag === "None"
					? { tag: "Arming", exported: this.exported(), position: this.wal.length }
					: { tag: "Following" },
			decodeAt: this.slot.tag === "Made" ? this.slot.confirmed : this.wal.length,
			relationSent: false,
			opened: this.slot.tag === "Made",
			ended: false
		}
		this.leaders.push(leader)
	}

	/** The arming slot copied to the persistent one: it stands at the temporary slot's position. */
	arm(leader: Leader): void {
		if (leader.phase.tag !== "Arming") {
			return
		}
		this.slot = { tag: "Made", confirmed: leader.phase.position }
		leader.decodeAt = leader.phase.position
		leader.phase = { tag: "Following" }
		leader.opened = true
	}

	decode(leader: Leader): void {
		for (const message of this.messages(leader, leader.decodeAt)) {
			const next = transcribe(leader.transcript, message)
			if (Result.isFailure(next)) {
				throw new Error(next.failure)
			}
			leader.transcript = next.success.transcript
			if (next.success.ended.tag === "Committed") {
				if (this.config.gate === "none") {
					this.publish(leader, next.success.ended.decoded)
					this.confirm(next.success.ended.decoded.endLsn)
				} else {
					leader.held.push(next.success.ended.decoded)
				}
			}
		}
		leader.decodeAt += 1
	}

	locate(): (snapshot: Snapshot, xid: number) => Placement {
		return this.config.gate === "belowXmax" ? belowXmax : placement
	}

	gateWouldChange(leader: Leader): boolean {
		return sift(leader.held, this.snapshot(), this.locate()).shown.length > 0
	}

	gate(leader: Leader): void {
		const at = this.snapshot()
		const sifted = sift(leader.held, at, this.locate())
		for (const decoded of sifted.shown) {
			this.publish(leader, decoded)
		}
		if (sifted.through.tag === "Through") {
			this.confirm(sifted.through.endLsn)
		}
		leader.held = [...sifted.kept]
	}

	publish(leader: Leader, decoded: Decoded): void {
		const at = this.leaders.indexOf(leader)
		for (const w of this.watches) {
			if (w.leader === at && w.state !== "new" && w.state !== "cancelled") {
				w.handed.push(`${decoded.xid}@${w.held.size}`)
			}
		}
		leader.hub.publish(decoded.changes)
	}

	/** The state, as a text two paths reach alike exactly when every later move and check runs alike on both. */
	fingerprint(): string {
		const txs = Arr.map(this.txs, (tx) => `${tx.state}${tx.xid}`)
		const leaders = Arr.map(this.leaders, (l) => {
			const phase = l.phase.tag === "Arming" ? `A${l.phase.position}@${l.phase.exported.xmax}` : "F"
			const held = Arr.join(
				Arr.map(l.held, (d) => String(d.xid)),
				"."
			)
			return `${phase}/${held}/${l.decodeAt}/${l.relationSent}/${l.opened}/${l.ended}`
		})
		const watches = Arr.map(
			this.watches,
			(w) => `${w.leader}/${w.state}/${w.woken}/${rowsText(w.held)}/${Arr.join(w.handed, ".")}`
		)
		const slot = this.slot.tag === "Made" ? `M${this.slot.confirmed}` : "N"
		return Arr.join(
			[
				Arr.join(txs, ","),
				Arr.join(Arr.map(this.wal, String), ","),
				String(this.nextXid),
				slot,
				Arr.join(leaders, ";"),
				Arr.join(watches, ";")
			],
			"|"
		)
	}

	confirm(endLsn: bigint): void {
		if (this.slot.tag === "Made" && Number(endLsn) > this.slot.confirmed) {
			this.slot.confirmed = Number(endLsn)
		}
	}

	take(w: Watch): void {
		w.woken = false
		w.handed = []
		if (w.subscription === "none") {
			return
		}
		const taken = w.subscription.take()
		const now = this.rows()
		switch (taken.tag) {
			case "Clean":
				return
			case "Ended":
				w.state = "failed"
				return
			case "Everything":
				w.held = now
				return
			case "Keys":
				for (const literal of taken.keys) {
					const key = record(literal)[0] ?? ""
					const value = now.get(key)
					if (value === undefined) {
						w.held.delete(key)
					} else {
						w.held.set(key, value)
					}
				}
		}
	}

	/** The first broken invariant now, or none. `final`: no move is enabled. */
	check(final: boolean): Verdict {
		const now = this.rows()
		const limbo = Arr.some(this.txs, (tx) => tx.state === "flushed")
		for (const [i, w] of this.watches.entries()) {
			const leader = this.leaders[w.leader]
			if (w.state !== "ready" || leader === undefined) {
				if (final && (w.state === "new" || w.state === "subscribed") && leader?.ended !== true) {
					return { tag: "Broken", what: `watch ${i} never became ready` }
				}
				continue
			}
			if (leader.ended) {
				if (final) {
					return { tag: "Broken", what: `watch ${i} waits on a leader that ended` }
				}
				continue
			}
			const drained =
				leader.decodeAt === this.wal.length && leader.held.length === 0 && leader.opened
			if (final || (!w.woken && drained && !limbo)) {
				this.boundaries += 1
				const same =
					w.held.size === now.size && Arr.every([...now], ([k, v]) => w.held.get(k) === v)
				if (!same) {
					return {
						tag: "Broken",
						what: `watch ${i} holds ${rowsText(w.held)}, a clean read ${rowsText(now)}`
					}
				}
			}
		}
		return holds
	}
}

/**
 * Every interleaving of `config`'s moves, depth first over the states they reach, each state reached once (by its
 * fingerprint) and replayed from the start along the path that first reached it.
 */
export const explore = (config: Config): Explored => {
	let paths = 0
	let boundaries = 0
	const seen = new Set<string>()
	const stack: Array<ReadonlyArray<number>> = [[]]
	while (stack.length > 0) {
		const path = stack.pop() ?? []
		const world = new World(config)
		const names: Array<string> = []
		for (const choice of path) {
			const move = world.moves()[choice]
			if (move === undefined) {
				throw new Error("a replayed path chose a move that is not enabled")
			}
			names.push(move[0])
			move[1]()
		}
		const fingerprint = world.fingerprint()
		if (seen.has(fingerprint)) {
			continue
		}
		seen.add(fingerprint)
		const moves = world.moves()
		const broken = world.check(moves.length === 0)
		if (moves.length === 0) {
			paths += 1
		}
		boundaries += world.boundaries
		if (broken.tag === "Broken") {
			return {
				paths,
				boundaries,
				violation: { tag: "Found", path: Arr.join(names, ", "), what: broken.what }
			}
		}
		for (let i = moves.length - 1; i >= 0; i -= 1) {
			stack.push([...path, i])
		}
	}
	return { paths, boundaries, violation: { tag: "None" } }
}

/** The scenarios every configuration runs: two transactions each, over the keys a, b and c. */
export const scenarios: Arr.NonEmptyReadonlyArray<Scenario> = [
	{
		name: "two commits on one key",
		initial: [["a", "0"]],
		transactions: [
			[{ tag: "Upsert", key: "a", value: "1" }],
			[{ tag: "Upsert", key: "a", value: "2" }]
		]
	},
	{
		name: "an insert and a delete",
		initial: [["a", "0"]],
		transactions: [[{ tag: "Upsert", key: "b", value: "1" }], [{ tag: "Delete", key: "a" }]]
	},
	{
		name: "a changed key, then its old key again",
		initial: [["a", "0"]],
		transactions: [
			[{ tag: "Rekey", from: "a", to: "c" }],
			[{ tag: "Upsert", key: "a", value: "3" }]
		]
	},
	{
		name: "a truncate and an insert",
		initial: [
			["a", "0"],
			["b", "0"]
		],
		transactions: [[{ tag: "Truncate" }], [{ tag: "Upsert", key: "c", value: "2" }]]
	}
]
