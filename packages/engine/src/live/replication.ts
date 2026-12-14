/**
 * The replication protocol commands the leader of an installation's live source sends on its decoder login's
 * replication connection (`replication=database`), each printed once at generate into the login's served file
 * (program/live.ts servedLiveOf) and nowhere else. A walsender reads simple Queries alone, so a command takes no bind
 * parameter, and the one thing in it no generate knows is its slot's name: the installation's live source stem under
 * the role space a layer reads at load (core/identity.ts roleInSpace), as the decoder login it connects as is. So a
 * command is served as its text around that one name (served/forms.ts SlotCommand), and the runtime fills it once its
 * layer names the slot (slotCommand), quoting it as generate quotes every identifier. Migrate's variables filler
 * (deploy/render/variables.ts resolveVariables), the one door of every drafted role-spaced text, reads the SQL lexer,
 * which no runtime module loads, so no drafted text with a variable reaches the runtime.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { nominal } from "#compiler/core/brand.ts"
import { isCanonicalNatural } from "#compiler/core/canonical.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { type LiveTextRefused, parseWalPosition, type WalPosition } from "#compiler/live/notify.ts"

declare const replicationCommandBrand: unique symbol

/** A replication protocol command, sent alone as a simple Query on a replication connection. Minted only here. */
export type ReplicationCommand = string & { readonly [replicationCommandBrand]: true }

const command = nominal<string, ReplicationCommand>()

/** A replication command's text around the slot's quoted name: served/forms.ts SlotCommand's shape. */
interface SlotText {
	readonly before: string
	readonly after: string
}

/**
 * The version of pgoutput's protocol the leader reads: 1, whose messages every later version keeps, with no streaming
 * of a transaction in progress and no two-phase commit, so each decoded transaction arrives whole at its commit.
 *
 * @formatConstant pgoutput's logical replication protocol, version 1
 */
const protocolVersion = "1"

/**
 * The pgoutput options every stream starts with besides its publication (startTemplate), closed: protocol version 1
 * alone, so the stream carries no logical message, which any role of the database may emit, and every change it
 * carries is a published table's. The type admits no other option, `messages` and `streaming` among them, on purpose:
 * no installation's change is a message, and the leader's confirmation of a keepalive's position
 * (adapter/live/leader.ts, (a) to (d)) rests on each transaction being written whole while its COMMIT record is
 * processed, which streaming transactions in progress (a `streaming` option, protocol 2 and later) breaks, so an option
 * added here meets that argument first.
 */
interface StreamOptions {
	readonly proto_version: typeof protocolVersion
}

const streamOptions: StreamOptions = { proto_version: protocolVersion }

/**
 * The option every slot of an installation holds, the one text ALTER_REPLICATION_SLOT states it by (a slot is made by
 * a copy, which holds no failover flag, armingSlotTemplate): FAILOVER true, so a standby that synchronizes slots (sync_replication_slots) keeps the slot, at its position,
 * and a promoted standby streams it on. On a primary with no such standby the slot holds the flag and nothing reads it:
 * PostgreSQL 19 (REL_19_0) reads it where a standby's slot sync fetches the primary's failover slots (slotsync.c, `WHERE
 * failover and NOT temporary`) and where a walsender of a failover slot waits for the standbys synchronized_standby_slots
 * names (walsender.c NeedToWaitForStandbys), none where that setting is empty (slot.c StandbySlotsHaveCaughtup). It
 * refuses the flag only on a standby and on a temporary slot (slot.c ReplicationSlotCreate, ReplicationSlotAlter), and
 * the installation's slot is neither: a leader reaches the primary, and the slot is permanent (its arming slot, the
 * temporary one, holds no flag).
 */
const failoverOption = "FAILOVER true"

/**
 * CREATE_REPLICATION_SLOT <arming> TEMPORARY LOGICAL pgoutput (SNAPSHOT 'use'): the slot a leader arms the
 * installation's slot through (armingSlotOf), of PostgreSQL's own output plugin, temporary, so it ends with the
 * connection that made it, and whose snapshot the transaction it is made in uses, its first command in a READ ONLY
 * REPEATABLE READ transaction (walsender.c CreateReplicationSlot), so that transaction reads what the slot's
 * consistent point counts committed: every transaction before it, one still leaving the proc array among them, which
 * no ordinary snapshot shows yet and the slot never streams (snapbuild.c SnapBuildFindSnapshot: a transaction that
 * begins after the full snapshot's running xacts and commits before the consistent one, reproduced on PostgreSQL 19
 * under a synchronous standby that holds its commit). The installation's slot is that slot copied
 * (pg_copy_logical_replication_slot, its confirmed position with it), only once an ordinary snapshot shows everything
 * the arming one shows (covers), so a slot that stands has nothing before its position no read can see.
 */
export const armingSlotTemplate: SlotText = {
	before: "CREATE_REPLICATION_SLOT ",
	after: " TEMPORARY LOGICAL pgoutput (SNAPSHOT 'use')"
}

/**
 * The temporary slot the installation's slot `slot` is armed through (armingSlotTemplate): its name and `_arming`, 35
 * bytes beside the slot's 28 (core/identity.ts liveSlotOf), within a name's 63.
 */
export const armingSlotOf = (slot: string): string => `${slot}_arming`

/**
 * ALTER_REPLICATION_SLOT <slot> (FAILOVER true): the installation's slot, where it stands, made a failover slot
 * (failoverOption) where it is not one, at the position it stands at, whoever made it: PostgreSQL 19 sets the flag on the
 * slot it acquires and saves it, and changes nothing where it is set (slot.c ReplicationSlotAlter). It acquires the slot
 * waiting for a walsender that still holds it to release it (ReplicationSlotAcquire, nowait false), as the walsender of
 * a leader that ended does from the moment its advisory lock is released until its slot is (before_shmem_exit runs
 * ShutdownPostgres, which releases advisory locks, before ReplicationSlotShmemExit), so the stream started after it
 * finds the slot free; and it refuses a slot invalidated since the leader's check, which the next candidacy's check
 * finds invalidated.
 */
export const alterSlotTemplate: SlotText = {
	before: "ALTER_REPLICATION_SLOT ",
	after: ` (${failoverOption})`
}

/**
 * DROP_REPLICATION_SLOT <slot>: the installation's slot dropped where it stands invalidated, so the leader makes it
 * again; it waits for no walsender, since an invalidated slot streams to none, and the leader holds the leadership.
 */
export const dropSlotTemplate: SlotText = { before: "DROP_REPLICATION_SLOT ", after: "" }

/**
 * START_REPLICATION SLOT <slot> LOGICAL 0/0 (...): the slot's decoded changes from the position it last confirmed, which
 * 0/0 asks for, over the publication `publication`, in pgoutput's protocol version 1 (streamOptions).
 */
export const startTemplate = (publication: string): SlotText => ({
	before: "START_REPLICATION SLOT ",
	after: ` LOGICAL 0/0 (proto_version ${quoteString(streamOptions.proto_version)}, publication_names ${quoteString(quoteIdent(publication))})`
})

/** The served command `template` over the slot `slot` (served/forms.ts SlotCommand). */
export const slotCommand = (template: SlotText, slot: string): ReplicationCommand =>
	command(`${template.before}${quoteIdent(slot)}${template.after}`)

/**
 * A replication stream's deadline, its walsender's own wal_sender_timeout: half of it after the last message its
 * reader sent, the walsender sends a keepalive that asks a reply, and the whole of it after, it ends the connection;
 * so a reader that answers each keepalive hears from the server, a change or a keepalive, within the timeout, and a
 * stream silent that long is no longer connected. `none` where the timeout is 0, which disables both, so a silence says
 * nothing.
 */
export type SenderDeadline =
	| { readonly kind: "none" }
	| { readonly kind: "after"; readonly millis: number }

const noDeadline: SenderDeadline = { kind: "none" }

/**
 * The deadline the live source's sender timeout query's cell states (served/forms.ts ServedLive `senderTimeout`) (SenderDeadline): the timeout's milliseconds, as PostgreSQL's integer
 * output writes them, 0 `none`; any other text is refused.
 */
export const parseSenderDeadline = (
	cell: string
): Result.Result<SenderDeadline, LiveTextRefused> => {
	const millis = Number(cell)
	if (!isCanonicalNatural(cell, 0) || !Number.isSafeInteger(millis)) {
		return Result.err({
			text: cell,
			expected: "a count of milliseconds: decimal digits, the first no 0 but a lone one"
		})
	}
	return Result.ok(millis === 0 ? noDeadline : { kind: "after", millis })
}

/**
 * What the live source's slot check reads of the installation's slot (served/forms.ts ServedLive `check`): `stands` at
 * its position, its confirmed_flush_lsn, where it is not invalidated; `invalidated`, where it stands invalidated, which
 * its leader drops and makes again; `absent`, where none stands, which its leader makes.
 */
export type SlotState =
	| { readonly kind: "stands"; readonly at: WalPosition }
	| { readonly kind: "invalidated" }
	| { readonly kind: "absent" }

/** The check's cell for a slot that does not stand at a position: words no position's decimal digits spell. */
export const slotStateWords = { invalidated: "invalidated", absent: "absent" } as const

const invalidatedState: SlotState = { kind: "invalidated" }
const absentState: SlotState = { kind: "absent" }

/**
 * The slot state the check's cell states (SlotState): `invalidated`, `absent`, or the position the slot stands at, as
 * program/live.ts positionText writes one; any other text is refused.
 */
export const parseSlotState = (cell: string): Result.Result<SlotState, LiveTextRefused> => {
	switch (cell) {
		case slotStateWords.invalidated:
			return Result.ok(invalidatedState)
		case slotStateWords.absent:
			return Result.ok(absentState)
		default:
			return Result.map(parseWalPosition(cell), (at) => ({ kind: "stands", at }))
	}
}

/**
 * A snapshot as the live leader reads it (served/forms.ts ServedLive `snapshot`, pg_current_snapshot): its horizon, its
 * xmax, the first transaction id it holds unended, and the ids below the horizon it holds running, its xip, each a
 * 64-bit id.
 */
export interface Snapshot {
	readonly horizon: bigint
	readonly running: ReadonlySet<bigint>
}

/** The text of pg_snapshot's output (xid8funcs.c pg_snapshot_out). */
const snapshotExpected = "pg_snapshot's text: xmin:xmax:xip,... of decimal transaction ids"

/** The ids of a list `a,b,...` of decimal transaction ids, none where it is empty, or none at all where one is no id. */
const transactionIds = (list: string): ReadonlyArray<bigint> | undefined => {
	if (list.length === 0) {
		return []
	}
	const ids: Array<bigint> = []
	for (const id of list.split(",")) {
		if (!isCanonicalNatural(id, 0)) {
			return undefined
		}
		ids.push(BigInt(id))
	}
	return ids
}

/**
 * The snapshot pg_snapshot's output text `xmin:xmax:xip,...` states (Snapshot), each id decimal as PostgreSQL's integer
 * output writes one; any other text is refused.
 */
export const parseSnapshot = (cell: string): Result.Result<Snapshot, LiveTextRefused> => {
	const [xmin, xmax, xip, ...rest] = cell.split(":")
	const running = xip === undefined ? undefined : transactionIds(xip)
	if (
		xmin === undefined ||
		xmax === undefined ||
		running === undefined ||
		rest.length > 0 ||
		!isCanonicalNatural(xmin, 0) ||
		!isCanonicalNatural(xmax, 0)
	) {
		return Result.err({ text: cell, expected: snapshotExpected })
	}
	return Result.ok({ horizon: BigInt(xmax), running: new Set(running) })
}

/**
 * Where a committed transaction stands in a snapshot, as PostgreSQL's XidInMVCCSnapshot places it: `seen`, below its
 * horizon and not running in it, so every snapshot taken after it sees the transaction's commit too; `running`, below
 * its horizon and held running, its commit not yet visible to it; `ahead`, at or past its horizon, an id it holds
 * unended whatever its running set says.
 */
export type Placement = "seen" | "running" | "ahead"

/**
 * Where the transaction of 32-bit id `xid`, as pgoutput's Begin carries it, stands in `snapshot` (Placement). Its full
 * id is the one of those low 32 bits nearest the snapshot's horizon, `(int32) (xid - xmax)` from it as transam.h's
 * TransactionIdPrecedes compares them, since PostgreSQL keeps every id it still compares within 2^31 of the next one.
 */
export const placement = (snapshot: Snapshot, xid: number): Placement => {
	const full = snapshot.horizon + BigInt.asIntN(32, BigInt(xid) - snapshot.horizon)
	if (full >= snapshot.horizon) {
		return "ahead"
	}
	return snapshot.running.has(full) ? "running" : "seen"
}

/** Whether `snapshot` shows the transaction of 64-bit id `xid`: below its horizon and not running in it. */
const shows = (snapshot: Snapshot, xid: bigint): boolean =>
	xid < snapshot.horizon && !snapshot.running.has(xid)

/**
 * Whether `later` shows every transaction `earlier` shows, by their 64-bit ids alone: none `later` holds running is
 * one `earlier` shows, and every id from `later`'s horizon up to `earlier`'s is one `earlier` holds running.
 */
export const covers = (later: Snapshot, earlier: Snapshot): boolean => {
	for (const xid of later.running) {
		if (shows(earlier, xid)) {
			return false
		}
	}
	if (later.horizon >= earlier.horizon) {
		return true
	}
	let held = 0n
	for (const xid of earlier.running) {
		if (xid >= later.horizon && xid < earlier.horizon) {
			held += 1n
		}
	}
	return held === earlier.horizon - later.horizon
}
