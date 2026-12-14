/**
 * The live read's handoff, pure so a model drives it as the leader and the watches do (test/unit/run/handoff.test.ts):
 * where a transaction stands in a snapshot (placement, covers), a stream's transactions assembled message by message
 * (transcribe), and the hub that turns each handed-over transaction into each watch's pending invalidation (Hub).
 *
 * A watch is told which of its keys changed, never what they hold: it reads them again (run.ts watch). So a watch is
 * never stale by more than the transactions not yet handed over, a repeated or late invalidation costs one read and
 * changes no answer, and a watch's pending work is a set of keys, at most as many as it holds (else Everything: read
 * the whole answer again), however many transactions a slow watch falls behind by.
 */
import { regex } from "arkregex"
import { Array as Arr, Result, String as Str } from "effect"
import type { Column, Message, OldImage, Tuple } from "#run/live/pgoutput.ts"
import type { LiveDependency } from "#run/program.ts"

/** A `pg_snapshot` (`xmin:xmax:xip,…`): its 64-bit transaction ids. */
export interface Snapshot {
	readonly xmin: bigint
	readonly xmax: bigint
	readonly running: ReadonlySet<bigint>
}

/** pg_snapshot_out's text: decimal ids (no sign, no leading zero) `xmin:xmax:xip,…`. */
const snapshotText = regex(
	"^(0|[1-9][0-9]*):(0|[1-9][0-9]*):((?:0|[1-9][0-9]*)(?:,(?:0|[1-9][0-9]*))*)?$"
)

/** The snapshot pg_snapshot's text states (xid8funcs.c pg_snapshot_out), or what is wrong with the text. */
export const snapshotOf = (text: string): Result.Result<Snapshot, string> => {
	const read = snapshotText.exec(text)
	if (read === null) {
		return Result.fail(`not a pg_snapshot's text: ${text}`)
	}
	const [, xmin = "", xmax = "", xip = ""] = read
	return Result.succeed({
		xmin: BigInt(xmin),
		xmax: BigInt(xmax),
		running: new Set(Arr.map(xip === "" ? [] : Str.split(",")(xip), (x) => BigInt(x)))
	})
}

/**
 * Where a transaction stands in a snapshot, as XidInMVCCSnapshot decides it: `shown`, committed before the snapshot;
 * `running`, below its xmax and in its running set; `ahead`, at or past its xmax. Only `shown` is visible.
 */
export type Placement = "shown" | "running" | "ahead"

/**
 * Where the transaction of 32-bit `xid` (pgoutput's Begin) stands in `snapshot`, for a transaction the stream decoded
 * before the snapshot was read. Its 64-bit id is the one of those low bits in [xmax - 2^31, xmax + 2^31), the one
 * transam.h's TransactionIdPrecedes compares, by one assumption, AxXidHalfSpace: every transaction id the server still
 * compares lies within 2^31 of the next one it assigns (varsup.c SetTransactionIdLimit, xidStopLimit). The transaction
 * was assigned before the read (so its id is below next, which is below its xmin's + 2^31) and is unfrozen (a logical
 * slot's catalog_xmin holds the freeze horizon at or below it, so its id is above next - 2^31): both bounds lie in that
 * window, xmin <= xmax <= next.
 */
export const placement = (snapshot: Snapshot, xid: number): Placement => {
	const full = snapshot.xmax + BigInt.asIntN(32, BigInt(xid) - snapshot.xmax)
	return full >= snapshot.xmax
		? "ahead"
		: full >= snapshot.xmin && snapshot.running.has(full)
			? "running"
			: "shown"
}

/**
 * Whether `later` shows every transaction `earlier` shows, by their 64-bit ids alone (no epoch is inferred): no id
 * `earlier` shows is in `later`'s running set or at or past its xmax (so every id in [later.xmax, earlier.xmax) is
 * one `earlier` holds running).
 */
export const covers = (later: Snapshot, earlier: Snapshot): boolean => {
	const shownBy = (s: Snapshot, x: bigint): boolean =>
		x < s.xmin || (x < s.xmax && !s.running.has(x))
	for (const x of later.running) {
		if (shownBy(earlier, x)) {
			return false
		}
	}
	if (later.xmax >= earlier.xmax) {
		return true
	}
	let held = 0n
	for (const x of earlier.running) {
		if (x >= later.xmax && x < earlier.xmax) {
			held += 1n
		}
	}
	return later.xmax >= earlier.xmin && held === earlier.xmax - later.xmax
}

/**
 * The gate's decision at one read: of `held` (decoded transactions in commit order), those `shownAt` shows, to hand
 * over, and those it does not, kept for the next read; and the end position through which every transaction is handed
 * over (the last one before the first kept), which the slot may confirm, or none where the first is kept. `locate` is
 * placement; a model passes others to show what a wrong one breaks.
 */
export const sift = (
	held: ReadonlyArray<Decoded>,
	shownAt: Snapshot,
	locate: (snapshot: Snapshot, xid: number) => Placement
): {
	readonly shown: ReadonlyArray<Decoded>
	readonly kept: ReadonlyArray<Decoded>
	readonly through: { readonly tag: "Through"; readonly endLsn: bigint } | { readonly tag: "None" }
} => {
	const shown: Array<Decoded> = []
	const kept: Array<Decoded> = []
	let through: { readonly tag: "Through"; readonly endLsn: bigint } | { readonly tag: "None" } = {
		tag: "None"
	}
	for (const decoded of held) {
		if (locate(shownAt, decoded.xid) === "shown") {
			shown.push(decoded)
			if (kept.length === 0) {
				through = { tag: "Through", endLsn: decoded.endLsn }
			}
		} else {
			kept.push(decoded)
		}
	}
	return { shown, kept, through }
}

/** A relation as its Relation message names it: `schema.table`, and its published columns in tuple order. */
export interface RelationShape {
	readonly name: string
	readonly columns: ReadonlyArray<Column>
}

/**
 * One change a transaction made to a relation: a row's whole image (`Row`: a new row, or a whole old one under
 * REPLICA IDENTITY FULL); an old row's replica identity key alone (`KeyImage`: every other column is NULL there,
 * which says nothing of it); a new row whose replica identity key the update kept, its old row not sent (`Kept`); or
 * every row (`Truncated`).
 */
export type Change =
	| { readonly tag: "Row"; readonly relation: RelationShape; readonly tuple: Tuple }
	| { readonly tag: "KeyImage"; readonly relation: RelationShape; readonly tuple: Tuple }
	| { readonly tag: "Kept"; readonly relation: RelationShape; readonly tuple: Tuple }
	| { readonly tag: "Truncated"; readonly relation: RelationShape }

/** A transaction decoded whole at its Commit: its 32-bit xid, its end position, and its changes. */
export interface Decoded {
	readonly xid: number
	readonly endLsn: bigint
	readonly changes: ReadonlyArray<Change>
}

/** The stream between transactions, or within one; each with the relations its Relation messages named. */
export type Transcript =
	| { readonly tag: "Between"; readonly relations: ReadonlyMap<number, RelationShape> }
	| {
			readonly tag: "Within"
			readonly relations: ReadonlyMap<number, RelationShape>
			readonly xid: number
			readonly changes: ReadonlyArray<Change>
	  }

/** One image of a change, before its relation is named: which kind (Change) and its tuple. */
interface Image {
	readonly tag: "Row" | "KeyImage" | "Kept"
	readonly tuple: Tuple
}

/** An update's or a delete's old image: its key alone (KeyImage), or the whole old row (Row). */
const oldImage = (previous: OldImage): Image => ({
	tag: previous.kind === "key" ? "KeyImage" : "Row",
	tuple: previous.tuple
})

/** What a message ended: nothing, or a transaction (its Commit). */
export type Ended =
	| { readonly tag: "Nothing" }
	| { readonly tag: "Committed"; readonly decoded: Decoded }

const nothing: Ended = { tag: "Nothing" }

/**
 * The transcript after `message`, and the transaction it ended; or why the stream breaks pgoutput's order (a Begin
 * within a transaction, a change or Commit outside one, a change to a relation no Relation message named).
 */
export const transcribe = (
	transcript: Transcript,
	message: Message
): Result.Result<{ readonly transcript: Transcript; readonly ended: Ended }, string> => {
	const relations = transcript.relations
	const same = (t: Transcript) => Result.succeed({ transcript: t, ended: nothing })
	const added = (
		what: string,
		oids: ReadonlyArray<number>,
		change: (relation: RelationShape, at: number) => Change
	) => {
		if (transcript.tag !== "Within") {
			return Result.fail(`${what} outside a transaction`)
		}
		const changes = [...transcript.changes]
		for (const [at, oid] of oids.entries()) {
			const relation = relations.get(oid)
			if (relation === undefined) {
				return Result.fail(`${what} of relation ${oid}, which no Relation message named`)
			}
			changes.push(change(relation, at))
		}
		return same({ ...transcript, changes })
	}
	const images = (oid: number, all: ReadonlyArray<Image>) =>
		added(
			"a change",
			Arr.map(all, () => oid),
			(relation, at): Change => {
				const image = all[at] ?? { tag: "Row", tuple: [] }
				return { tag: image.tag, relation, tuple: image.tuple }
			}
		)
	switch (message.kind) {
		case "begin":
			return transcript.tag === "Within"
				? Result.fail("a Begin within a transaction")
				: same({ tag: "Within", relations, xid: message.xid, changes: [] })
		case "relation":
			return same({
				...transcript,
				relations: new Map(relations).set(message.relation, {
					name: message.name,
					columns: message.columns
				})
			})
		case "insert":
			return images(message.relation, [{ tag: "Row", tuple: message.next }])
		case "update":
			return images(
				message.relation,
				message.previous.kind === "keptKey"
					? [{ tag: "Kept", tuple: message.next }]
					: [oldImage(message.previous), { tag: "Row", tuple: message.next }]
			)
		case "delete":
			return images(message.relation, [oldImage(message.previous)])
		case "truncate":
			return added("a Truncate", message.relations, (relation): Change => ({
				tag: "Truncated",
				relation
			}))
		case "commit":
			return transcript.tag === "Within"
				? Result.succeed({
						transcript: { tag: "Between", relations },
						ended: {
							tag: "Committed",
							decoded: { xid: transcript.xid, endLsn: message.endLsn, changes: transcript.changes }
						}
					})
				: Result.fail("a Commit outside a transaction")
		case "skipped":
			return same(transcript)
	}
}

/**
 * What a watch reads of the hub: the relations its read depends on (LiveDependency), `keyOf`, the key text the watch
 * keys its rows by, from its key's server texts in key order (the generated module's, the same column readers and key
 * parts the watch's own keyOf composes, so a change and a row key alike), and how many rows it holds now (the bound
 * past which it reads its whole answer again rather than its keys).
 */
export interface Interest {
	readonly dependencies: ReadonlyArray<LiveDependency>
	readonly keyOf: (texts: ReadonlyArray<string>) => string
	readonly holding: () => number
}

/** What a watch must read again: these keys, or its whole answer. */
export type Invalidation =
	| { readonly tag: "Keys"; readonly keys: ReadonlySet<string> }
	| { readonly tag: "Everything" }

/** A subscription's pending invalidation: none, some keys, or the whole answer. */
type Pending = { readonly tag: "Clean" } | Invalidation

const clean: Pending = { tag: "Clean" }

const everything: Invalidation = { tag: "Everything" }

/**
 * The key a change invalidates through a dependency: none but Everything for a Whole one; for a Keyed one, its texts
 * read at its columns' positions in the relation's tuple, or Everything where the change does not say them: a column
 * the relation does not publish, a column not sent (TOASTed and unchanged), a key image (KeyImage) or a kept key (Kept)
 * where the columns are not within the replica identity's (the old row's then unsent), a TRUNCATE, or texts `keyOf`
 * cannot read (a generated reader that refuses a text): a key it cannot name invalidates every key.
 */
const keyOfChange = (
	change: Change,
	dependency: LiveDependency,
	keyOf: (texts: ReadonlyArray<string>) => string
): { readonly tag: "Key"; readonly key: string } | Invalidation => {
	if (change.tag === "Truncated" || dependency.tag === "Whole") {
		return everything
	}
	const positions: Array<number> = []
	for (const name of dependency.columns) {
		const position = Arr.findFirstIndex(change.relation.columns, (c) => c.name === name)
		if (position._tag === "None") {
			return everything
		}
		positions.push(position.value)
	}
	if (
		change.tag !== "Row" &&
		!Arr.every(positions, (p) => change.relation.columns[p]?.key === true)
	) {
		return everything
	}
	const texts: Array<string> = []
	for (const p of positions) {
		const cell = change.tuple[p]
		if (cell?.kind !== "text") {
			return everything
		}
		texts.push(cell.text)
	}
	const key = Result.try(() => keyOf(texts))
	return Result.isSuccess(key) ? { tag: "Key", key: key.success } : everything
}

/** What a subscription's take answers: an invalidation, nothing yet, or the leader's end. */
export type Taken =
	| Invalidation
	| { readonly tag: "Clean" }
	| { readonly tag: "Ended"; readonly reason: string }

/** One watch's subscription: `take` empties its pending invalidation; `close` unsubscribes. */
export interface Subscription {
	readonly take: () => Taken
	readonly close: () => void
}

interface Subscriber {
	readonly interest: Interest
	readonly wake: () => void
	/** Its pending invalidation, or its own end: a relation it depends on renamed (Hub.renamed). */
	pending: Pending | { readonly tag: "Ended"; readonly reason: string }
}

/**
 * The leader's subscribers. `publish` adds a handed-over transaction's changed keys to each subscriber's pending set
 * and wakes it: a change whose key is not sent (a column TOASTed and unchanged), a TRUNCATE, or more pending keys than
 * the watch holds makes it Everything. `end` answers every take after it with the reason.
 */
export class Hub {
	readonly #subscribers = new Set<Subscriber>()
	#state: { readonly tag: "Live" } | { readonly tag: "Ended"; readonly reason: string } = {
		tag: "Live"
	}

	/** Subscribes `interest`; `wake` is called whenever its pending invalidation grows, and at the leader's end. */
	subscribe(interest: Interest, wake: () => void): Subscription {
		const subscriber: Subscriber = { interest, wake, pending: clean }
		this.#subscribers.add(subscriber)
		return {
			take: () => {
				if (this.#state.tag === "Ended") {
					return this.#state
				}
				const taken = subscriber.pending
				if (taken.tag !== "Ended") {
					subscriber.pending = clean
				}
				return taken
			},
			close: () => {
				this.#subscribers.delete(subscriber)
			}
		}
	}

	/** Hands a transaction's changes to every subscriber: each change through every dependency of its relation. */
	publish(changes: ReadonlyArray<Change>): void {
		for (const s of this.#subscribers) {
			if (s.pending.tag === "Ended") {
				continue
			}
			let pending: Pending = s.pending
			for (const change of changes) {
				for (const dependency of s.interest.dependencies) {
					if (pending.tag === "Everything" || dependency.relation !== change.relation.name) {
						continue
					}
					const keyed = keyOfChange(change, dependency, s.interest.keyOf)
					if (keyed.tag !== "Key") {
						pending = everything
						continue
					}
					const keys = pending.tag === "Keys" ? new Set(pending.keys) : new Set<string>()
					keys.add(keyed.key)
					pending = keys.size > s.interest.holding() ? everything : { tag: "Keys", keys }
				}
			}
			if (pending !== s.pending) {
				s.pending = pending
				s.wake()
			}
		}
	}

	/**
	 * A relation's Relation message named it anew (ALTER TABLE ... RENAME, or SET SCHEMA): every subscription depending
	 * on its old name ends with the reason, since no later change names that relation as it does.
	 */
	renamed(from: string, to: string): void {
		for (const s of this.#subscribers) {
			if (
				s.pending.tag !== "Ended" &&
				Arr.some(s.interest.dependencies, (d) => d.relation === from)
			) {
				s.pending = {
					tag: "Ended",
					reason: `the relation ${from} the watch depends on is now ${to}`
				}
				s.wake()
			}
		}
	}

	/** Ends every subscription, now and later, with `reason`. */
	end(reason: string): void {
		if (this.#state.tag === "Live") {
			this.#state = { tag: "Ended", reason }
		}
		for (const s of this.#subscribers) {
			s.wake()
		}
	}
}
