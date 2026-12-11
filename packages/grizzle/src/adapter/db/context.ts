import type { Effect } from "effect"
import type { WireSession } from "#adapter/apply/run.ts"
import type { Expiry } from "#adapter/db/claims.ts"
import type { Subscriptions } from "#adapter/live/subscriptions.ts"
import {
	type Frame,
	type FrameClock,
	nothingImmediate,
	type Prologue,
	preparedStatement,
	readFrame,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { SessionPool } from "#adapter/wire/pool.ts"
import type { InstallationWitness } from "#adapter/witness/index.ts"
import type { WriteImmediate } from "#compiler/plan/change.ts"
import type { Advice } from "#compiler/plan/runtime.ts"

/**
 * Whose clock a Db's calls read, by the clock its served file is compiled for (types/layer.ts ServedClock):
 * `transaction`, the transaction's own, every Db's that Db.open opens; or `moved`, the instant `instant` reads at each
 * call, a Db's over a moved clock (Db.openMoved), whose served file declares the clock's stated instant in every program
 * that reads the clock (db/handles.ts statedAt).
 */
export type DbClock =
	| { readonly kind: "transaction" }
	| { readonly kind: "moved"; readonly instant: Effect.Effect<bigint> }

/** The clock of a Db that Db.open opens: the transaction's own. */
export const transactionDbClock: Extract<DbClock, { readonly kind: "transaction" }> = Object.freeze(
	{
		kind: "transaction"
	}
)

/**
 * What every operation of one opened database shares: what each of its transactions begins with, the contexts its
 * claims hold a fact of, the clock its calls read, and the session pool of its login. Db.open builds one per call over the role its layer loaded
 * from the login's served file (db/served.ts); every program a Db runs was compiled by `grizzle generate`.
 */
export interface ServedDbContext {
	/**
	 * What each of the Db's transactions begins with: the fence against the snapshot it was admitted at, then the role's
	 * PostgreSQL name and the Db's claims setting (wire/batch.ts Prologue).
	 */
	readonly prologue: Prologue
	/**
	 * The contexts the Db's claims hold a fact of, by name, which its writes into query entries fill from
	 * (write/frontend/entry.ts EntryClaims).
	 */
	readonly claims: ReadonlySet<string>
	readonly pool: SessionPool
	/**
	 * What its calls' flights are fitted under before a session is leased (apply/run.ts WireSession): the bounds of its
	 * pool's sessions' wire and the texts they send for a transaction's controls, its login's.
	 */
	readonly wire: WireSession
	/** Whose clock the Db's calls read (DbClock). */
	readonly dbClock: DbClock
	/** When the Db's token stops authorizing it, read once from its verified claims: what ends its live reads. */
	readonly expiry: Expiry
	/** The layer's live reads' registry, which each watch of the Db registers on (live/subscriptions.ts). */
	readonly subscriptions: Subscriptions
	/**
	 * A read's refusal by a domain its statement cast a value to: a parameter's pattern domain's, or a domain's or a
	 * pattern's laws (witness/classify.ts domainRefusal), which the read fails with as ParamRejected or LawRejected.
	 */
	readonly domain: InstallationWitness["domain"]
}

/**
 * The frame of a read of the Db: READ COMMITTED READ ONLY, its one statement one snapshot (engine served/read.ts
 * ServedProgram), planned under its program's `advice`.
 */
export const dbReadFrame = (ctx: Pick<ServedDbContext, "prologue">, advice: Advice): Frame =>
	readFrame(ctx.prologue, advice)

/**
 * The frame of a change of the Db: READ COMMITTED read write, its flight borrow-checked, sending last before COMMIT what
 * its write states (engine runtime/write/flight.ts WriteImmediate), every statement it may send planned under its
 * program's `advice`, its prologue stating `clock`, the instant its call states under a moved clock.
 */
export const dbChangeFrame = (
	ctx: Pick<ServedDbContext, "prologue">,
	immediate: WriteImmediate,
	advice: Advice,
	clock: FrameClock
): Frame => ({
	...writeFrame(
		ctx.prologue,
		immediate.kind === "set"
			? { kind: "set", statement: preparedStatement(immediate.text, []) }
			: nothingImmediate,
		advice
	),
	clock
})
