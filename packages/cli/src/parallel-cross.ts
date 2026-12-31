/**
 * Parallel crossing executor for `-- grizzle-crossing-parallel: 1` migration folders (`01-cross.sql` and
 * `02-verify.sql`).
 *
 * Parses both files into closed-union phases (failing closed on unknown phase markers, SQL outside a phase, or
 * unterminated quotes/statements), derives worker counts and per-wave PostgreSQL session GUCs from the target server
 * without a cluster restart, and executes the crossing in two atomic synchronous transactions:
 *
 * - Phase 0 (TX #1, `synchronous_commit = on`): locks history NOWAIT, refuses `state === "migrating"` from any
 *   interrupted crossing, validates owner fence / predecessor snapshot / leases / retirement barrier, fences
 *   `ready -> migrating` via `AdminHistory.fence`, executes `prepare` fail-fast, snapshots `pg_stat_user_tables`
 *   write counters for every v1 source table, and commits.
 * - Phases 1–6 (scoped worker pool, zero retry loops):
 *   1. `copy`: LPT largest-first across `W` workers, slicing large tables by exact main-fork block count into
 *      half-open `(lo,1)..(hi,1)` `ctid` `Tid Range Scan`s (final slice unbounded `(last,1)`), capping concurrent
 *      slices on any single TOASTed table to `min(6, W)` to avoid `pg_toast_*_index` contention.
 *   2a. `indexes`: grouped by target table largest-first (sharing `synchronize_seqscans = on`) in two bounded-memory
 *       waves — Wave 1 (`heap > 256 MiB`, up to 4 concurrent builders × up to 3 maintenance workers × up to 4 GiB)
 *       followed by Wave 2 (remaining tables, up to `W` single-threaded builders × up to 1 GiB).
 *   2b. `attach-keys`: strictly after Phase 2a, metadata-only `ADD CONSTRAINT ... USING INDEX` grouped per table.
 *   3a. `attach-not-valid`: all FK `ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` serially in one short transaction
 *       (zero `SHARE ROW EXCLUSIVE` parent deadlocks).
 *   3b. `validate`: all FK `VALIDATE CONSTRAINT` in parallel across distinct child tables (1 worker per child table).
 *   4. `analyze`, `seeds`, `seed-analyze`: parallel across `W` workers.
 *   5. `refill` DAG waves `k = 0, 1, ...`: per wave, `refill-drop k` -> `refill-copy k` -> two-wave `refill-indexes k`
 *      -> `refill-analyze k`.
 *   6. `verify`: pinned `bytea_output = 'hex'`, `extra_float_digits = 1`, `TimeZone = 'UTC'`, LPT largest-table-first
 *      across `W` workers.
 * - Phase 7 (TX #2, `synchronous_commit = on`): locks history NOWAIT, verifies `state === "migrating"` and predecessor
 *   generations, executes `finalize`, clears pgstats snapshot and asserts zero v1 source table write-counter increases
 *   between Phase 0 and Phase 7, records contracts/members/generation/receipts, moves `migrating -> ready`, and commits.
 */

import {
	type AdminHistory,
	type Answer,
	type PipelinedConnection,
	type Failure,
	SqlStateCode,
	sqlStateText,
	type StatementOutcome
} from "@bjornpagen/grizzle-run"
import {
	Array as Arr,
	Deferred,
	Duration,
	Effect,
	Number as Num,
	Option,
	Order,
	Queue,
	Result,
	type Scope,
	String as Str
} from "effect"
import type { MigrateDrain } from "#cli/command.ts"
import {
	Busy,
	type CliError,
	cliError,
	ConnectNotGrantable,
	DatabaseFault,
	Diverged,
	Leased,
	OwnerBridges,
	RetirementBusy
} from "#cli/errors.ts"
import { type MigrateDrained, planLeaseDrain } from "#cli/lease-drain.ts"

/** Exact first line identifying a parallel crossing SQL file emitted by `Grizzle.Migrate.Crossing`. */
export const parallelCrossingHeader = "-- grizzle-crossing-parallel: 1\n"

const phaseMarkerPrefix = "-- grizzle-phase:"
const phaseMarkerStem = "-- grizzle-phase"
const bytesPerKib = 1024
const kibPerMib = 1024

/**
 * Default heap pages per `ctid` Tid Range Scan slice (`32768` 8 KiB pages = 256 MiB per slice at PostgreSQL's
 * `BLCKSZ = 8192`): splits the largest production heap (`10.6 GiB` on PS-1280) into ~42 balanced slices with zero
 * overhead on small tables and minimal tail straggler across 16 workers.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit heap pages (8 KiB each at PostgreSQL's default BLCKSZ)
 * @scope one `ctid` Tid Range Scan slice of one carried source table in Phase 1 (`copy`)
 * @guards without slicing into bounded page ranges, a 10+ GiB table pins one worker while siblings sit idle; tiny
 *   slices multiply statement round trips across small ranges
 * @measure cross a 10 GiB PostgreSQL 19 table with 16 workers at 8192, 16384, 32768 and 65536 pages per slice and
 *   keep the smallest slice size past which copy wall time plateaus with tail straggler under 1 s
 * @origin PS-1280 prod probe (10.6 GiB largest heap -> ~42 slices at 256 MiB per slice)
 * @recorded 2026-12-16
 */
export const defaultPagesPerSlice = 32_768

/**
 * Connections left unallocated from `max_connections - active_connections` when sizing the parallel worker pool so
 * the coordinator connection, server diagnostics, and concurrent admin/autovacuum sessions never collide with 53300.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit PostgreSQL backend connections
 * @scope connection headroom reserved on the target server while sizing one parallel crossing worker pool
 * @guards consuming every remaining connection slot causes spurious 53300 refusals for coordinator and admin sessions
 * @measure run parallel crossings on a PostgreSQL 19 server with tight `max_connections` (10, 20, 40) reserving 2, 4
 *   and 8 connections and keep the smallest reserve that yields zero 53300 refusals across concurrent probes
 * @origin initial parallel crossing executor sizing policy (`availableConnections - 4`)
 * @recorded 2026-12-16
 */
const reservedConnectionHeadroom = 4

/**
 * Maximum concurrent `ctid` copy slices allowed against any single TOASTed table (`reltoastrelid <> 0` with non-zero
 * TOAST storage) so concurrent writers do not contend heavily on its `pg_toast_*_index` B-tree right edge.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit concurrent copy slices per TOASTed table
 * @scope per-table semaphore capacity for Phase 1 (`copy`) slices targeting a single TOASTed relation
 * @guards 16 writers concurrently allocating TOAST chunk OIDs into one `pg_toast_*_index` serialize on buffer/OID locks
 * @measure copy a 10 GiB TOASTed PostgreSQL 19 table with 2, 4, 6, 8 and 16 concurrent slices and keep the smallest
 *   width past which throughput stops rising
 * @origin REVIEW-6 #9 TOAST contention cap (`min(6, workers)`)
 * @recorded 2026-12-16
 */
const maxConcurrentToastSlices = 6

/**
 * Main-fork heap byte threshold (`256 MiB`) separating Phase 2a Wave 1 (large tables built with parallel maintenance
 * workers and up to 4 GiB `maintenance_work_mem`) from Wave 2 (smaller tables built single-threaded at full `W` fanout).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit bytes of main heap fork (`pg_relation_size(rel, 'main')`)
 * @scope wave split threshold in Phase 2a (`indexes`) and `refill-indexes`
 * @guards running small tables in Wave 1 wastes parallel worker spawn latency; running multi-GiB tables in Wave 2
 *   leaves large index sorts single-threaded with 1 GiB sort buffers
 * @measure sweep thresholds 64 MiB, 128 MiB, 256 MiB and 512 MiB on the 118-table PS-1280 crossing and keep the
 *   threshold minimizing total Phase 2a wall time
 * @origin REVIEW-6 #2 two-wave index build threshold (`heap > 256 MiB`)
 * @recorded 2026-12-16
 */
const largeIndexTableBytes = 256 * kibPerMib * bytesPerKib

/**
 * Maximum concurrent Wave 1 large-table index builder sessions (`clamp(1, 4, floor(workers / 4))`), pairing with up to
 * 3 parallel maintenance workers each to yield `4 × (1 + 3) = 16` active threads on a 16-vCPU PS-1280 host.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit concurrent Wave 1 `CREATE INDEX` sessions
 * @scope upper bound on Wave 1 concurrency in Phase 2a (`indexes`)
 * @guards exceeding 4 concurrent 4 GiB Wave 1 builders risks exceeding 16 GiB peak sort RAM and oversubscribing 16 vCPUs
 * @measure run Phase 2a Wave 1 on PS-1280 at 2, 3, 4 and 6 concurrent sessions and keep the count minimizing wall time
 *   with zero swap
 * @origin REVIEW-6 #2 Wave 1 sizing (`clamp(1, 4, floor(workers / 4))`)
 * @recorded 2026-12-16
 */
const wave1IndexSlotsMax = 4

/**
 * Divisor deriving Wave 1 concurrency from `workers` (`floor(workers / 4)`).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit quarters of the worker pool
 * @scope divisor in `clamp(1, 4, floor(workers / 4))` for Phase 2a Wave 1 concurrency
 * @guards scales Wave 1 concurrent index builders proportionally to total server workers
 * @measure measured jointly with `wave1IndexSlotsMax` on 8-vCPU and 16-vCPU PostgreSQL 19 hosts
 * @origin REVIEW-6 #2 Wave 1 sizing (`floor(workers / 4)`)
 * @recorded 2026-12-16
 */
const wave1SlotDivisor = 4

/**
 * Maximum `max_parallel_maintenance_workers` per Wave 1 builder (`clamp(0, 3, floor(maxParallelWorkers / wave1Slots) - 1)`),
 * so each leader plus 3 parallel helpers uses 4 cores (`4 × 4 = 16` threads on PS-1280 with zero oversubscription).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit PostgreSQL parallel maintenance worker processes per Wave 1 session
 * @scope upper bound on `SET max_parallel_maintenance_workers` in Phase 2a Wave 1
 * @guards prevents Wave 1 index builders from oversubscribing server vCPUs and starving sibling index builds
 * @measure sweep 1, 2, 3 and 4 maintenance workers per Wave 1 session on PS-1280 and keep the fastest wall time
 * @origin REVIEW-6 #2 Wave 1 sizing (`clamp(0, 3, floor(serverMaxParallelWorkers / wave1Slots) - 1)`)
 * @recorded 2026-12-16
 */
const wave1ParallelMaintenanceMax = 3

/**
 * Smallest `work_mem` PostgreSQL 19 accepts (`64 kB`): lower floor when clamping per-worker `work_mem` on tiny
 * test clusters so `SET work_mem` is always a valid server value.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0's GUC table (`work_mem`)
 * @unit kibibytes
 * @scope lower clamp of `SET work_mem` on each parallel crossing worker session
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/backend/utils/misc/guc_parameters.dat#L3649
 * @quote min => '64',
 * @verified 2026-12-16
 */
const pgMinWorkMemKib = 64

/**
 * Upper cap on per-worker `work_mem` (`256 MiB`) during bulk crossing copy, refill, and verify phases.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit kibibytes
 * @scope upper clamp of `SET work_mem` on each parallel crossing worker session
 * @guards unbounded `work_mem` across 16 parallel hash-aggregate verify workers risks host OOM on large clusters
 * @measure run parallel crossing `verify` and `refill` on a 16-core PostgreSQL 19 server at 64 MiB, 128 MiB, 256 MiB
 *   and 512 MiB `work_mem` caps, recording peak RSS and wall time, and keep the smallest cap past which hash spills cease
 * @origin initial parallel crossing executor session GUC policy (256 MiB cap)
 * @recorded 2026-12-16
 */
const workMemMaxKib = 256 * kibPerMib

/**
 * Concurrent memory-bearing query nodes assumed per worker when deriving `work_mem` from `shared_buffers`:
 * `shared_buffers / (workers * 4)`.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit concurrent hash or sort operators per worker session
 * @scope divisor of `shared_buffers / workers` when computing per-worker `work_mem`
 * @guards allocating the whole per-worker memory share to a single sort/hash node overcommits RAM when a query holds
 *   multiple hash aggregates or joins concurrently
 * @measure profile peak per-backend RSS during parallel `refill-copy` and `verify` on PostgreSQL 19 with divisors 2, 4
 *   and 8 on 128 MiB and 24 GiB `shared_buffers` clusters and keep the smallest divisor with zero OOM pressure
 * @origin initial parallel crossing executor memory sizing policy (`sharedBuffers / (workers * 4)`)
 * @recorded 2026-12-16
 */
const workMemSlotsPerWorker = 4

/**
 * Lower bound on per-worker `maintenance_work_mem` (`64 MiB`, matching PostgreSQL 19's `boot_val`) for bulk index
 * builds during parallel crossings.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit kibibytes
 * @scope lower clamp of `SET maintenance_work_mem` in Phase 2a Waves 1 and 2
 * @guards tiny `maintenance_work_mem` on small `shared_buffers` clusters forces unnecessary external tape merges during
 *   `CREATE INDEX`
 * @measure measure `CREATE INDEX` wall time and peak RSS on PostgreSQL 19 across 16 MiB, 32 MiB, 64 MiB and 128 MiB
 *   floors and keep the smallest floor that keeps single-pass sorts on typical index tables
 * @origin REVIEW-6 #2 index-sort sizing policy (`clamp(64MB, ..., floor(sharedBuffers * 2 / 3 / slots))`)
 * @recorded 2026-12-16
 */
const maintenanceWorkMemMinKib = 64 * kibPerMib

/**
 * Upper cap on per-worker `maintenance_work_mem` in Wave 1 (`4 GiB`): combined with `wave1IndexSlotsMax = 4`, caps
 * peak Wave 1 sort RAM at `16 GiB` on a 128 GiB PS-1280 host (zero OOM).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit kibibytes
 * @scope upper clamp of `SET maintenance_work_mem` in Phase 2a Wave 1
 * @guards without a 4 GiB per-session cap, 4 concurrent Wave 1 builders could exceed 16 GiB peak sort RAM
 * @measure run Phase 2a Wave 1 on PS-1280 at 1 GiB, 2 GiB, 4 GiB and 6 GiB caps and keep the smallest cap with
 *   single-pass B-tree sorts and zero swap
 * @origin REVIEW-6 #2 Wave 1 `maintenance_work_mem` cap (`4 × 4 GiB = 16 GiB`)
 * @recorded 2026-12-16
 */
const wave1MaintenanceWorkMemMaxKib = 4 * kibPerMib * kibPerMib

/**
 * Upper cap on per-worker `maintenance_work_mem` in Wave 2 (`1 GiB`): combined with 16 workers on PS-1280, caps peak
 * Wave 2 sort RAM at `16 GiB` (zero OOM).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit kibibytes
 * @scope upper clamp of `SET maintenance_work_mem` in Phase 2a Wave 2
 * @guards without a 1 GiB per-session cap, 16 concurrent Wave 2 builders could exceed 16 GiB peak sort RAM
 * @measure run Phase 2a Wave 2 on PS-1280 at 256 MiB, 512 MiB, 1 GiB and 2 GiB caps and keep the smallest cap with
 *   zero external merges and zero swap
 * @origin REVIEW-6 #2 Wave 2 `maintenance_work_mem` cap (`16 × 1 GiB = 16 GiB`)
 * @recorded 2026-12-16
 */
const wave2MaintenanceWorkMemMaxKib = 1 * kibPerMib * kibPerMib

/**
 * Numerator of the `2/3` multiplier over `shared_buffers` sizing peak index-sort RAM (`24 GiB × 2/3 = 16 GiB` on
 * PS-1280 across either 4 Wave 1 sessions or 16 Wave 2 sessions).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit thirds of `shared_buffers`
 * @scope numerator in `floor(shared_buffers * 2 / (3 * slots))` for Wave 1 and Wave 2 `maintenance_work_mem`
 * @guards caps aggregate sort RAM at two-thirds of `shared_buffers` (~16 GiB on PS-1280) to eliminate OOM risk
 * @measure monitor host RSS during Wave 1 and Wave 2 on PS-1280 at `1/2`, `2/3` and `1` of `shared_buffers` and keep
 *   the largest share with zero swap
 * @origin REVIEW-6 #2 (`floor(sharedBuffers * 2 / 3 / waveSlots)`)
 * @recorded 2026-12-16
 */
const maintenanceWorkMemShareNumerator = 2

/**
 * Denominator paired with `maintenanceWorkMemShareNumerator` for the exact `2/3` ratio in integer arithmetic.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit thirds
 * @scope denominator paired with `maintenanceWorkMemShareNumerator`
 * @guards integer-arithmetic denominator for the `2/3` `shared_buffers` sort RAM share
 * @measure measured jointly with `maintenanceWorkMemShareNumerator`
 * @origin REVIEW-6 #2 (`2 / 3`)
 * @recorded 2026-12-16
 */
const maintenanceWorkMemShareDenominator = 3

/**
 * Maximum `max_parallel_workers_per_gather` granted to a single worker session during `refill-copy` and `verify`.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit PostgreSQL parallel gather workers per session
 * @scope upper clamp of `SET max_parallel_workers_per_gather` per worker session
 * @guards prevents one gather query from claiming the server's entire `max_parallel_workers` pool while siblings run
 * @measure sweep 1, 2, 4 and 8 gather workers during parallel `verify` on PS-1280 and keep the fastest wall time
 * @origin initial parallel crossing executor session GUC policy (`clamp(1, 4, floor(maxParallelWorkers / 2))`)
 * @recorded 2026-12-16
 */
const gatherParallelCap = 4

/**
 * Divisor of `max_parallel_workers` for `max_parallel_workers_per_gather` (`floor(max_parallel_workers / 2)`).
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit halves of `max_parallel_workers`
 * @scope divisor in `floor(max_parallel_workers / 2)` for `SET max_parallel_workers_per_gather`
 * @guards prevents one gather query from claiming the server's entire `max_parallel_workers` pool
 * @measure measured jointly with `gatherParallelCap` during parallel `verify` on PS-1280
 * @origin initial parallel crossing executor session GUC policy (`floor(serverMaxParallelWorkers / 2)`)
 * @recorded 2026-12-16
 */
const gatherParallelDivisor = 2

/**
 * Polling pause while observing closed worker backend PIDs disappearing from `pg_stat_activity` before TX #2 runs
 * `finalize`'s `loginsEnded` check, avoiding a busy spin while backends tear down.
 *
 * @limitKind provisional
 * @owner grizzle's parallel crossing executor (packages/cli/src/parallel-cross.ts)
 * @unit milliseconds
 * @scope sleep between `pg_stat_activity` exit checks after the worker pool scope closes
 * @guards without a pause, waiting for PostgreSQL backends to clear `pg_stat_activity` after TCP FIN spins the CPU
 * @measure time backend disappearance from `pg_stat_activity` after `client.end()` across 16 workers at 1, 5 and 20 ms
 *   intervals and keep the smallest pause with negligible query overhead
 * @origin connection teardown synchronization before TX #2 `loginsEnded`
 * @recorded 2026-12-16
 */
const workerDrainPollMillis = 5

/** One file of a committed folder with its content and SHA-256 digest. */
export interface CrossingFolderFile {
	readonly file: string
	readonly text: string
	readonly digest: string
}

/** Minimal folder header surface checked by `isParallelCrossing`. */
export interface ParallelHeaderFolder {
	readonly files: ReadonlyArray<Readonly<{ readonly file: string; readonly text: string }>>
}

/** One accepted contract of a crossing folder's snapshot. */
export interface CrossingContract {
	readonly id: string
	readonly members: ReadonlyArray<Readonly<{ readonly login: string; readonly member: string }>>
}

/** Committed snapshot metadata for one folder in a crossing migration. */
export interface CrossingStated {
	readonly ordinal: bigint
	readonly contract: string
	readonly accepted: ReadonlyArray<CrossingContract>
	readonly advice: "Off" | "On"
	readonly roles: ReadonlyArray<string>
}

/** A committed folder as the parallel crossing executor consumes it. */
export interface CrossingFolder {
	readonly folder: string
	readonly files: ReadonlyArray<CrossingFolderFile>
	readonly stated: CrossingStated
}

/** Non-wave crossing phase names across `01-cross.sql` and `02-verify.sql`. */
export type StaticCrossPhase =
	| "prepare"
	| "copy"
	| "indexes"
	| "attach-keys"
	| "attach-not-valid"
	| "validate"
	| "analyze"
	| "seeds"
	| "seed-analyze"
	| "verify"
	| "finalize"

/** Wave-indexed refill phase names in `01-cross.sql`. */
export type RefillPhaseKind = "refill-drop" | "refill-copy" | "refill-indexes" | "refill-analyze"

/** Closed union identifying one `-- grizzle-phase:` section. */
export type PhaseTag =
	| { readonly kind: StaticCrossPhase }
	| { readonly kind: RefillPhaseKind; readonly wave: number }

/** One parsed phase section with its ordered SQL statements. */
export interface CrossingPhase {
	readonly tag: PhaseTag
	readonly statements: ReadonlyArray<string>
}

/** A parsed `INSERT INTO <dest> (...) SELECT ... FROM <src>;` statement eligible for `ctid` slicing. */
export interface CopyInsert {
	readonly dest: string
	readonly src: string
	readonly sql: string
}

/** Closed result of parsing a statement in the `copy` phase. */
export type ParsedCopyInsert =
	| { readonly kind: "copy"; readonly copy: CopyInsert }
	| { readonly kind: "other" }

/** One executable copy slice in the global work-stealing copy queue; `toastTable` is empty when uncapped. */
export interface CopyTask {
	readonly sql: string
	readonly toastTable: string
}

/** Closed result of selecting the next runnable copy slice from the global queue without head-of-line blocking. */
export type CopyPick =
	| {
			readonly kind: "task"
			readonly task: CopyTask
			readonly remaining: ReadonlyArray<CopyTask>
	  }
	| { readonly kind: "blocked" }
	| { readonly kind: "done" }

/**
 * Picks the first pending copy slice whose destination table is either uncapped (`toastTable === ""`) or below
 * `toastSliceLimit` active slices, returning `"blocked"` only when every remaining slice belongs to a TOASTed table
 * already at its cap. Keeps all idle workers busy on subsequent tables instead of blocking behind a capped TOAST table.
 */
export const pickReadyCopyTask = (
	pending: ReadonlyArray<CopyTask>,
	activePerToast: ReadonlyMap<string, number>,
	toastSliceLimit: number
): CopyPick => {
	if (Arr.isReadonlyArrayEmpty(pending)) {
		return { kind: "done" }
	}
	const readyIdx = Arr.findFirstIndex(
		pending,
		(t) => t.toastTable === "" || (activePerToast.get(t.toastTable) ?? 0) < toastSliceLimit
	)
	if (Option.isNone(readyIdx)) {
		return { kind: "blocked" }
	}
	const picked = Arr.get(pending, readyIdx.value)
	if (Option.isNone(picked)) {
		return { kind: "done" }
	}
	return {
		kind: "task",
		task: picked.value,
		remaining: Arr.remove(pending, readyIdx.value)
	}
}

/** One disjoint `Tid Range Scan` partition of a heap table covering `[0, ∞)` without gaps or overlaps. */
export type CtidSlice =
	| { readonly kind: "whole" }
	| {
			readonly kind: "bounded"
			readonly startPage: number
			readonly endPage: number
			readonly predicate: string
	  }
	| {
			readonly kind: "tail"
			readonly startPage: number
			readonly predicate: string
	  }

/** Server settings read from PostgreSQL on the coordinator connection before opening worker sessions. */
export interface ServerCapabilities {
	readonly maxParallelWorkers: number
	readonly maxConnections: number
	readonly activeConnections: number
	readonly sharedBuffersBytes: number
}

/** Explicit worker concurrency policy: derived from the PostgreSQL server alone, or capped by the caller. */
export type WorkerLimit =
	| { readonly kind: "server" }
	| { readonly kind: "bounded"; readonly maxWorkers: number }

/** Explicit execution parameters for a parallel crossing run. */
export interface CrossingExecutionConfig {
	readonly pagesPerSlice: number
	readonly workerLimit: WorkerLimit
}

/** Production execution configuration: server-derived worker count and `defaultPagesPerSlice`. */
export const defaultCrossingExecutionConfig: CrossingExecutionConfig = {
	pagesPerSlice: defaultPagesPerSlice,
	workerLimit: { kind: "server" }
}

/** Computed worker pool width, TOAST slice cap, and per-wave PostgreSQL session GUC settings. */
export interface WorkerSizing {
	readonly workers: number
	readonly toastSliceLimit: number
	readonly workMemKib: number
	readonly workMem: string
	readonly wave1Slots: number
	readonly wave1ParallelMaintenanceWorkers: number
	readonly wave1MaintenanceWorkMemKib: number
	readonly wave1MaintenanceWorkMem: string
	readonly wave2Slots: number
	readonly wave2MaintenanceWorkMemKib: number
	readonly wave2MaintenanceWorkMem: string
	readonly maxParallelWorkersPerGather: number
}

/** Telemetry returned by `executeParallelCrossingPhases` for verification in tests. */
export interface ParallelCrossingReport {
	readonly workers: number
	readonly maxConcurrentWorkers: number
	readonly copySlices: number
	readonly sizing: WorkerSizing
}

/**
 * True iff the folder holds both `01-cross.sql` and `02-verify.sql` and `01-cross.sql` starts with the parallel
 * crossing header (`-- grizzle-crossing-parallel: 1\n`).
 */
export const isParallelCrossing = (f: ParallelHeaderFolder): boolean => {
	const cross = Arr.findFirst(f.files, (x) => x.file === "01-cross.sql")
	const hasVerify = Arr.some(f.files, (x) => x.file === "02-verify.sql")
	return (
		hasVerify && Option.isSome(cross) && Str.startsWith(parallelCrossingHeader)(cross.value.text)
	)
}

const isAsciiDigit = (c: string): boolean => c >= "0" && c <= "9"
const isAsciiLetter = (c: string): boolean => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z")
const isIdentStart = (c: string): boolean => isAsciiLetter(c) || c === "_"
const isIdentChar = (c: string): boolean =>
	isAsciiLetter(c) || isAsciiDigit(c) || c === "_" || c === "$"
const isWhitespace = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r"
const isHighByte = (c: string): boolean => Option.exists(Str.charCodeAt(0)(c), (n) => n >= 0x80)

const indexOfFrom = (text: string, needle: string, start: number): Option.Option<number> =>
	Option.map(Str.indexOf(needle)(Str.slice(start)(text)), (offset) => start + offset)

const isCanonicalNonNegativeInt = (text: string): boolean =>
	text === "0" ||
	(text !== "" &&
		!Str.startsWith("0")(text) &&
		Arr.every(Arr.fromIterable(text), isAsciiDigit) &&
		Number.isSafeInteger(Number(text)))

const isStaticPhase = (name: string): name is StaticCrossPhase =>
	name === "prepare" ||
	name === "copy" ||
	name === "indexes" ||
	name === "attach-keys" ||
	name === "attach-not-valid" ||
	name === "validate" ||
	name === "analyze" ||
	name === "seeds" ||
	name === "seed-analyze" ||
	name === "verify" ||
	name === "finalize"

const isRefillPhaseKind = (name: string): name is RefillPhaseKind =>
	name === "refill-drop" ||
	name === "refill-copy" ||
	name === "refill-indexes" ||
	name === "refill-analyze"

const parsePhaseMarker = (line: string): Result.Result<PhaseTag, string> => {
	if (!Str.startsWith(phaseMarkerPrefix)(line)) {
		return Result.fail(`malformed phase marker: ${line}`)
	}
	const body = Str.trim(Str.slice(phaseMarkerPrefix.length)(line))
	if (body === "") {
		return Result.fail(`empty phase marker: ${line}`)
	}
	if (isStaticPhase(body)) {
		return Result.succeed({ kind: body })
	}
	const parts = Arr.filter(Str.split(body, " "), Str.isNonEmpty)
	const [kind = "", waveText = "", ...extra] = parts
	if (extra.length === 0 && isRefillPhaseKind(kind) && isCanonicalNonNegativeInt(waveText)) {
		return Result.succeed({ kind, wave: Number(waveText) })
	}
	return Result.fail(`unknown crossing phase: ${body}`)
}

const dollarTagAt = (text: string, start: number): Option.Option<string> => {
	if (text[start] !== "$") {
		return Option.none()
	}
	const next = text[start + 1]
	if (next === "$") {
		return Option.some("$$")
	}
	if (next === undefined || (!isIdentStart(next) && !isHighByte(next))) {
		return Option.none()
	}
	let j = start + 2
	while (j < text.length) {
		const ch = text[j] ?? ""
		if (ch === "$") {
			return Option.some(Str.slice(start, j + 1)(text))
		}
		if (!isIdentStart(ch) && !isAsciiDigit(ch) && !isHighByte(ch)) {
			return Option.none()
		}
		j += 1
	}
	return Option.none()
}

const skipBlockComment = (text: string, start: number): Option.Option<number> => {
	let depth = 1
	let i = start + 2
	while (i < text.length && depth > 0) {
		const a = text[i]
		const b = text[i + 1]
		if (a === "/" && b === "*") {
			depth += 1
			i += 2
		} else if (a === "*" && b === "/") {
			depth -= 1
			i += 2
		} else {
			i += 1
		}
	}
	return depth === 0 ? Option.some(i) : Option.none()
}

const skipSingleQuoted = (text: string, start: number, escape: boolean): Option.Option<number> => {
	let i = start + 1
	while (i < text.length) {
		const ch = text[i]
		if (escape && ch === "\\") {
			i += 2
			continue
		}
		if (ch === "'") {
			if (text[i + 1] === "'") {
				i += 2
				continue
			}
			return Option.some(i + 1)
		}
		i += 1
	}
	return Option.none()
}

const skipDoubleQuoted = (text: string, start: number): Option.Option<number> => {
	let i = start + 1
	while (i < text.length) {
		if (text[i] === '"') {
			if (text[i + 1] === '"') {
				i += 2
				continue
			}
			return Option.some(i + 1)
		}
		i += 1
	}
	return Option.none()
}

const lineEndOf = (text: string, start: number): number => {
	const nl = indexOfFrom(text, "\n", start)
	return Option.isSome(nl) ? nl.value : text.length
}

const isEscapeQuotePrefix = (text: string, quoteAt: number, stmtStart: number): boolean => {
	if (quoteAt <= stmtStart) {
		return false
	}
	const prev = text[quoteAt - 1]
	if (prev !== "E" && prev !== "e") {
		return false
	}
	const before = quoteAt - 2 >= stmtStart ? text[quoteAt - 2] : undefined
	return before === undefined || !isIdentChar(before)
}

const parseFail = (fileName: string, detail: string): Result.Result<never, CliError> =>
	new Diverged({ at: fileName, detail }).pipe(cliError, Result.fail)

/**
 * Splits a parallel crossing SQL file into typed closed-union phases and individual SQL statements, preserving
 * `DO $grizzle$ ... END $grizzle$;` blocks verbatim and failing closed on unknown `-- grizzle-phase:` markers,
 * statements outside any phase, or unterminated SQL literals/blocks.
 */
export const parseCrossingPhases = (
	fileName: string,
	text: string
): Result.Result<ReadonlyArray<CrossingPhase>, CliError> => {
	const phases: Array<CrossingPhase> = []
	let activeTag: { readonly kind: "none" } | { readonly kind: "active"; readonly tag: PhaseTag } = {
		kind: "none"
	}
	let currentStatements: Array<string> = []
	let stmtStart = -1
	let i = 0

	const flushPhase = (): void => {
		if (activeTag.kind === "active") {
			phases.push({ tag: activeTag.tag, statements: currentStatements })
			currentStatements = []
		}
	}

	while (i < text.length) {
		const ch = text[i] ?? ""
		const next = text[i + 1]

		if (stmtStart === -1) {
			if (isWhitespace(ch)) {
				i += 1
				continue
			}
			if (ch === "-" && next === "-") {
				const end = lineEndOf(text, i)
				const line = Str.trim(Str.slice(i, end)(text))
				if (Str.startsWith(phaseMarkerStem)(line)) {
					const parsed = parsePhaseMarker(line)
					if (Result.isFailure(parsed)) {
						return parseFail(fileName, parsed.failure)
					}
					flushPhase()
					activeTag = { kind: "active", tag: parsed.success }
				}
				i = end < text.length ? end + 1 : end
				continue
			}
			if (ch === "/" && next === "*") {
				const after = skipBlockComment(text, i)
				if (Option.isNone(after)) {
					return parseFail(fileName, "unterminated block comment")
				}
				i = after.value
				continue
			}
			if (activeTag.kind === "none") {
				return parseFail(fileName, "SQL statement outside any -- grizzle-phase: section")
			}
			if (ch === ";") {
				i += 1
				continue
			}
			stmtStart = i
			continue
		}

		if (ch === "-" && next === "-") {
			const end = lineEndOf(text, i)
			const line = Str.trim(Str.slice(i, end)(text))
			if (Str.startsWith(phaseMarkerStem)(line)) {
				return parseFail(fileName, `phase marker inside unterminated statement: ${line}`)
			}
			i = end < text.length ? end + 1 : end
			continue
		}
		if (ch === "/" && next === "*") {
			const after = skipBlockComment(text, i)
			if (Option.isNone(after)) {
				return parseFail(fileName, "unterminated block comment inside statement")
			}
			i = after.value
			continue
		}
		if (ch === "'") {
			const after = skipSingleQuoted(text, i, isEscapeQuotePrefix(text, i, stmtStart))
			if (Option.isNone(after)) {
				return parseFail(fileName, "unterminated string literal")
			}
			i = after.value
			continue
		}
		if (ch === '"') {
			const after = skipDoubleQuoted(text, i)
			if (Option.isNone(after)) {
				return parseFail(fileName, "unterminated quoted identifier")
			}
			i = after.value
			continue
		}
		if (ch === "$") {
			const tag = dollarTagAt(text, i)
			if (Option.isSome(tag)) {
				const close = indexOfFrom(text, tag.value, i + tag.value.length)
				if (Option.isNone(close)) {
					return parseFail(fileName, `unterminated dollar-quoted block ${tag.value}`)
				}
				i = close.value + tag.value.length
				continue
			}
		}
		if (ch === ";") {
			const stmt = Str.trim(Str.slice(stmtStart, i + 1)(text))
			if (stmt !== "") {
				currentStatements.push(stmt)
			}
			stmtStart = -1
			i += 1
			continue
		}
		i += 1
	}

	if (stmtStart !== -1) {
		return parseFail(fileName, "unterminated SQL statement at end of file")
	}
	flushPhase()
	return Result.succeed(phases)
}

const skipSpaces = (text: string, start: number): number => {
	let i = start
	while (i < text.length && isWhitespace(text[i] ?? "")) {
		i += 1
	}
	return i
}

const matchKeywordAt = (text: string, start: number, keyword: string): Option.Option<number> => {
	const at = skipSpaces(text, start)
	const end = at + keyword.length
	if (end > text.length) {
		return Option.none()
	}
	if (Str.toUpperCase(Str.slice(at, end)(text)) !== keyword) {
		return Option.none()
	}
	const after = text[end]
	return after === undefined || !isIdentChar(after) ? Option.some(end) : Option.none()
}

type IdentRead =
	| { readonly kind: "ident"; readonly text: string; readonly next: number }
	| { readonly kind: "none" }

const readSingleIdent = (text: string, start: number): IdentRead => {
	const at = skipSpaces(text, start)
	const first = text[at]
	if (first === undefined) {
		return { kind: "none" }
	}
	if (first === '"') {
		const after = skipDoubleQuoted(text, at)
		return Option.isSome(after)
			? { kind: "ident", text: Str.slice(at, after.value)(text), next: after.value }
			: { kind: "none" }
	}
	if (!isIdentStart(first)) {
		return { kind: "none" }
	}
	let j = at + 1
	while (j < text.length && isIdentChar(text[j] ?? "")) {
		j += 1
	}
	return { kind: "ident", text: Str.slice(at, j)(text), next: j }
}

const readQualifiedIdent = (text: string, start: number): IdentRead => {
	const first = readSingleIdent(text, start)
	if (first.kind === "none") {
		return first
	}
	const afterFirst = skipSpaces(text, first.next)
	if (text[afterFirst] !== ".") {
		return first
	}
	const second = readSingleIdent(text, afterFirst + 1)
	if (second.kind === "none") {
		return { kind: "none" }
	}
	return { kind: "ident", text: `${first.text}.${second.text}`, next: second.next }
}

const skipBalancedParens = (text: string, openAt: number): Option.Option<number> => {
	if (text[openAt] !== "(") {
		return Option.none()
	}
	let depth = 1
	let i = openAt + 1
	while (i < text.length && depth > 0) {
		const ch = text[i] ?? ""
		if (ch === "'") {
			const after = skipSingleQuoted(text, i, isEscapeQuotePrefix(text, i, openAt))
			if (Option.isNone(after)) {
				return Option.none()
			}
			i = after.value
		} else if (ch === '"') {
			const after = skipDoubleQuoted(text, i)
			if (Option.isNone(after)) {
				return Option.none()
			}
			i = after.value
		} else if (ch === "(") {
			depth += 1
			i += 1
		} else if (ch === ")") {
			depth -= 1
			i += 1
		} else {
			i += 1
		}
	}
	return depth === 0 ? Option.some(i) : Option.none()
}

/**
 * Extracts `{ dest, src, sql }` from a simple `INSERT INTO <dest> (<cols>) SELECT <exprs> FROM <src>;` statement,
 * skipping nested `FROM` clauses inside correlated subqueries in `<exprs>` and handling quoted schema-qualified names.
 */
export const parseCopyInsert = (sql: string): ParsedCopyInsert => {
	const trimmed = Str.trim(sql)
	const afterInsert = matchKeywordAt(trimmed, 0, "INSERT")
	if (Option.isNone(afterInsert)) {
		return { kind: "other" }
	}
	const afterInto = matchKeywordAt(trimmed, afterInsert.value, "INTO")
	if (Option.isNone(afterInto)) {
		return { kind: "other" }
	}
	const dest = readQualifiedIdent(trimmed, afterInto.value)
	if (dest.kind === "none") {
		return { kind: "other" }
	}
	const openCols = skipSpaces(trimmed, dest.next)
	const afterCols = skipBalancedParens(trimmed, openCols)
	if (Option.isNone(afterCols)) {
		return { kind: "other" }
	}
	const afterSelect = matchKeywordAt(trimmed, afterCols.value, "SELECT")
	if (Option.isNone(afterSelect)) {
		return { kind: "other" }
	}
	let depth = 0
	let i = afterSelect.value
	let fromAfter = -1
	while (i < trimmed.length) {
		const ch = trimmed[i] ?? ""
		const next = trimmed[i + 1]
		if (ch === "'") {
			const after = skipSingleQuoted(trimmed, i, isEscapeQuotePrefix(trimmed, i, afterSelect.value))
			if (Option.isNone(after)) {
				return { kind: "other" }
			}
			i = after.value
			continue
		}
		if (ch === '"') {
			const after = skipDoubleQuoted(trimmed, i)
			if (Option.isNone(after)) {
				return { kind: "other" }
			}
			i = after.value
			continue
		}
		if (ch === "-" && next === "-") {
			i = lineEndOf(trimmed, i)
			continue
		}
		if (ch === "/" && next === "*") {
			const after = skipBlockComment(trimmed, i)
			if (Option.isNone(after)) {
				return { kind: "other" }
			}
			i = after.value
			continue
		}
		if (ch === "$") {
			const tag = dollarTagAt(trimmed, i)
			if (Option.isSome(tag)) {
				const close = indexOfFrom(trimmed, tag.value, i + tag.value.length)
				if (Option.isNone(close)) {
					return { kind: "other" }
				}
				i = close.value + tag.value.length
				continue
			}
		}
		if (ch === "(") {
			depth += 1
			i += 1
			continue
		}
		if (ch === ")") {
			if (depth === 0) {
				return { kind: "other" }
			}
			depth -= 1
			i += 1
			continue
		}
		if (depth === 0 && isIdentStart(ch)) {
			const prev = i > 0 ? trimmed[i - 1] : undefined
			if (prev === undefined || !isIdentChar(prev)) {
				const kw = matchKeywordAt(trimmed, i, "FROM")
				if (Option.isSome(kw)) {
					fromAfter = kw.value
					break
				}
			}
		}
		i += 1
	}
	if (fromAfter === -1) {
		return { kind: "other" }
	}
	const src = readQualifiedIdent(trimmed, fromAfter)
	if (src.kind === "none") {
		return { kind: "other" }
	}
	const tail = Str.trim(Str.slice(src.next)(trimmed))
	if (tail !== ";") {
		return { kind: "other" }
	}
	return { kind: "copy", copy: { dest: dest.text, src: src.text, sql: trimmed } }
}

/**
 * Partitions a heap table of `totalPages` exact main-fork blocks into disjoint half-open `Tid Range Scan` slices
 * (`ctid >= '(lo,1)'::tid AND ctid < '(hi,1)'::tid`, final slice unbounded `ctid >= '(last,1)'::tid`) covering
 * `[0, ∞)` with zero gaps and zero overlaps.
 */
export const ctidSlicesOf = (
	src: string,
	totalPages: number,
	pagesPerSlice: number
): Arr.NonEmptyReadonlyArray<CtidSlice> => {
	const step = pagesPerSlice < 1 ? 1 : Math.floor(pagesPerSlice)
	const pages = totalPages < 0 ? 0 : Math.floor(totalPages)
	if (pages <= step) {
		return [{ kind: "whole" }]
	}
	const slices: Array<CtidSlice> = []
	let start = 0
	while (start + step < pages) {
		const end = start + step
		slices.push({
			kind: "bounded",
			startPage: start,
			endPage: end,
			predicate: `WHERE ${src}.ctid >= '(${String(start)},1)'::tid AND ${src}.ctid < '(${String(end)},1)'::tid`
		})
		start = end
	}
	const tail: CtidSlice = {
		kind: "tail",
		startPage: start,
		predicate: `WHERE ${src}.ctid >= '(${String(start)},1)'::tid`
	}
	const [head, ...rest] = slices
	return head === undefined ? [tail] : [head, ...rest, tail]
}

/** Applies a `CtidSlice` predicate to a parsed `CopyInsert` statement. */
export const sliceCopySql = (copy: CopyInsert, slice: CtidSlice): string => {
	if (slice.kind === "whole") {
		return copy.sql
	}
	const withoutSemi = Str.endsWith(";")(copy.sql) ? Str.slice(0, -1)(copy.sql) : copy.sql
	return `${withoutSemi} ${slice.predicate};`
}

const formatKibGuc = (kib: number): string =>
	kib % kibPerMib === 0 ? `${String(kib / kibPerMib)}MB` : `${String(kib)}kB`

/**
 * Derives the parallel worker pool width, per-table TOAST slice cap, and two-wave Phase 2a index-build sizing from
 * the target PostgreSQL server's capabilities and the caller's `WorkerLimit`.
 *
 * - Wave 1 (large tables `heap > 256 MiB`): `wave1Slots = clamp(1, 4, floor(workers / 4))`,
 *   `max_parallel_maintenance_workers = clamp(0, 3, floor(serverMaxParallelWorkers / wave1Slots) - 1)`,
 *   `maintenance_work_mem = clamp(64 MiB, 4 GiB, floor(shared_buffers * 2 / (3 * wave1Slots)))`.
 * - Wave 2 (smaller tables): `wave2Slots = workers`, `max_parallel_maintenance_workers = 0`,
 *   `maintenance_work_mem = clamp(64 MiB, 1 GiB, floor(shared_buffers * 2 / (3 * workers)))`.
 */
export const computeWorkerSizing = (
	server: ServerCapabilities,
	workerLimit: WorkerLimit
): WorkerSizing => {
	const availableConnections = Math.max(0, server.maxConnections - server.activeConnections)
	const connectionCap = Math.max(1, availableConnections - reservedConnectionHeadroom)
	const parallelCap = Math.max(1, Math.floor(server.maxParallelWorkers))
	const serverWorkers = Num.clamp(parallelCap, { minimum: 1, maximum: connectionCap })
	const workers =
		workerLimit.kind === "server"
			? serverWorkers
			: Num.clamp(Math.floor(workerLimit.maxWorkers), { minimum: 1, maximum: serverWorkers })
	const toastSliceLimit = Num.clamp(workers, { minimum: 1, maximum: maxConcurrentToastSlices })
	const sharedBuffersKib = Math.max(0, Math.floor(server.sharedBuffersBytes / bytesPerKib))
	const workMemKib = Num.clamp(Math.floor(sharedBuffersKib / (workers * workMemSlotsPerWorker)), {
		minimum: pgMinWorkMemKib,
		maximum: workMemMaxKib
	})
	const wave1Slots = Num.clamp(Math.floor(workers / wave1SlotDivisor), {
		minimum: 1,
		maximum: wave1IndexSlotsMax
	})
	const wave1ParallelMaintenanceWorkers = Num.clamp(
		Math.floor(server.maxParallelWorkers / wave1Slots) - 1,
		{ minimum: 0, maximum: wave1ParallelMaintenanceMax }
	)
	const wave1MaintenanceWorkMemKib = Num.clamp(
		Math.floor(
			(sharedBuffersKib * maintenanceWorkMemShareNumerator) /
				(maintenanceWorkMemShareDenominator * wave1Slots)
		),
		{ minimum: maintenanceWorkMemMinKib, maximum: wave1MaintenanceWorkMemMaxKib }
	)
	const wave2MaintenanceWorkMemKib = Num.clamp(
		Math.floor(
			(sharedBuffersKib * maintenanceWorkMemShareNumerator) /
				(maintenanceWorkMemShareDenominator * workers)
		),
		{ minimum: maintenanceWorkMemMinKib, maximum: wave2MaintenanceWorkMemMaxKib }
	)
	const maxParallelWorkersPerGather = Num.clamp(
		Math.floor(server.maxParallelWorkers / gatherParallelDivisor),
		{ minimum: 1, maximum: gatherParallelCap }
	)
	return {
		workers,
		toastSliceLimit,
		workMemKib,
		workMem: formatKibGuc(workMemKib),
		wave1Slots,
		wave1ParallelMaintenanceWorkers,
		wave1MaintenanceWorkMemKib,
		wave1MaintenanceWorkMem: formatKibGuc(wave1MaintenanceWorkMemKib),
		wave2Slots: workers,
		wave2MaintenanceWorkMemKib,
		wave2MaintenanceWorkMem: formatKibGuc(wave2MaintenanceWorkMemKib),
		maxParallelWorkersPerGather
	}
}

/** Extracts the target table from `ALTER TABLE [IF EXISTS] [ONLY] <tbl> ...`. */
export const extractAlterTableTarget = (
	sql: string
): { readonly kind: "table"; readonly table: string } | { readonly kind: "none" } => {
	const afterAlter = matchKeywordAt(sql, 0, "ALTER")
	if (Option.isNone(afterAlter)) {
		return { kind: "none" }
	}
	const afterTable = matchKeywordAt(sql, afterAlter.value, "TABLE")
	if (Option.isNone(afterTable)) {
		return { kind: "none" }
	}
	let cursor = afterTable.value
	const afterIf = matchKeywordAt(sql, cursor, "IF")
	if (Option.isSome(afterIf)) {
		const afterExists = matchKeywordAt(sql, afterIf.value, "EXISTS")
		if (Option.isNone(afterExists)) {
			return { kind: "none" }
		}
		cursor = afterExists.value
	}
	const afterOnly = matchKeywordAt(sql, cursor, "ONLY")
	if (Option.isSome(afterOnly)) {
		cursor = afterOnly.value
	}
	const tbl = readQualifiedIdent(sql, cursor)
	return tbl.kind === "ident" ? { kind: "table", table: tbl.text } : { kind: "none" }
}

/** Extracts the target table from `CREATE [UNIQUE] INDEX ... ON [ONLY] <tbl> ...`. */
export const extractCreateIndexTable = (
	sql: string
): { readonly kind: "table"; readonly table: string } | { readonly kind: "none" } => {
	const afterCreate = matchKeywordAt(sql, 0, "CREATE")
	if (Option.isNone(afterCreate)) {
		return { kind: "none" }
	}
	let cursor = afterCreate.value
	const afterUnique = matchKeywordAt(sql, cursor, "UNIQUE")
	if (Option.isSome(afterUnique)) {
		cursor = afterUnique.value
	}
	const afterIndex = matchKeywordAt(sql, cursor, "INDEX")
	if (Option.isNone(afterIndex)) {
		return { kind: "none" }
	}
	cursor = afterIndex.value
	while (cursor < sql.length) {
		const ch = sql[cursor] ?? ""
		if (ch === '"') {
			const after = skipDoubleQuoted(sql, cursor)
			if (Option.isNone(after)) {
				return { kind: "none" }
			}
			cursor = after.value
			continue
		}
		if (ch === "'") {
			const after = skipSingleQuoted(sql, cursor, isEscapeQuotePrefix(sql, cursor, 0))
			if (Option.isNone(after)) {
				return { kind: "none" }
			}
			cursor = after.value
			continue
		}
		if (isIdentStart(ch)) {
			const prev = cursor > 0 ? sql[cursor - 1] : undefined
			if (prev === undefined || !isIdentChar(prev)) {
				const afterOn = matchKeywordAt(sql, cursor, "ON")
				if (Option.isSome(afterOn)) {
					const afterOnly = matchKeywordAt(sql, afterOn.value, "ONLY")
					const tbl = readQualifiedIdent(
						sql,
						Option.getOrElse(afterOnly, () => afterOn.value)
					)
					return tbl.kind === "ident" ? { kind: "table", table: tbl.text } : { kind: "none" }
				}
			}
		}
		cursor += 1
	}
	return { kind: "none" }
}

const extractAnalyzeTable = (
	sql: string
): { readonly kind: "table"; readonly table: string } | { readonly kind: "none" } => {
	const afterAnalyze = matchKeywordAt(sql, 0, "ANALYZE")
	if (Option.isNone(afterAnalyze)) {
		return { kind: "none" }
	}
	const tbl = readQualifiedIdent(sql, afterAnalyze.value)
	return tbl.kind === "ident" ? { kind: "table", table: tbl.text } : { kind: "none" }
}

const extractFromTables = (sql: string): ReadonlyArray<string> => {
	const tables: Array<string> = []
	let i = 0
	while (i < sql.length) {
		const ch = sql[i] ?? ""
		if (ch === "'") {
			const after = skipSingleQuoted(sql, i, isEscapeQuotePrefix(sql, i, 0))
			if (Option.isNone(after)) {
				break
			}
			i = after.value
			continue
		}
		if (ch === '"') {
			const after = skipDoubleQuoted(sql, i)
			if (Option.isNone(after)) {
				break
			}
			i = after.value
			continue
		}
		if (isIdentStart(ch)) {
			const prev = i > 0 ? sql[i - 1] : undefined
			if (prev === undefined || !isIdentChar(prev)) {
				const afterFrom = matchKeywordAt(sql, i, "FROM")
				if (Option.isSome(afterFrom)) {
					const tbl = readQualifiedIdent(sql, afterFrom.value)
					if (tbl.kind === "ident" && Str.includes(".")(tbl.text)) {
						tables.push(tbl.text)
						i = tbl.next
						continue
					}
				}
			}
		}
		i += 1
	}
	return Arr.dedupe(tables)
}

/** A sequential batch of statements targeting one table. */
export interface StatementGroup {
	readonly tables: ReadonlyArray<string>
	readonly statements: ReadonlyArray<string>
}

/**
 * Groups `ALTER TABLE` statements by target table so statements touching the same table execute sequentially in
 * original order (1 worker per child table in Phase 3b FK `validate` and Phase 2b `attach-keys`) while statements on
 * distinct tables run concurrently across workers.
 */
export const groupStatementsByTable = (
	statements: ReadonlyArray<string>
): ReadonlyArray<StatementGroup> => {
	const order: Array<string> = []
	const byKey = new Map<string, Array<string>>()
	for (const stmt of statements) {
		const target = extractAlterTableTarget(stmt)
		const key = target.kind === "table" ? target.table : ""
		const existing = byKey.get(key)
		if (existing === undefined) {
			order.push(key)
			byKey.set(key, [stmt])
		} else {
			existing.push(stmt)
		}
	}
	return Arr.map(order, (key) => ({
		tables: key === "" ? [] : [key],
		statements: byKey.get(key) ?? []
	}))
}

/**
 * Groups `CREATE [UNIQUE] INDEX` statements by target table, sorted largest-table-first, and splits them into Wave 1
 * (`mainBytes > largeIndexTableBytes`) and Wave 2 (smaller tables + unparsed) so sibling indexes of a table run
 * adjacently and share `synchronize_seqscans = on`.
 */
export const partitionIndexWaves = (
	statements: ReadonlyArray<string>,
	tableSizes: ReadonlyMap<
		string,
		Readonly<{ readonly mainBytes: number; readonly totalBytes: number }>
	>
): Readonly<{
	readonly wave1: ReadonlyArray<string>
	readonly wave2: ReadonlyArray<string>
}> => {
	const order: Array<string> = []
	const byTable = new Map<string, Array<string>>()
	for (const stmt of statements) {
		const target = extractCreateIndexTable(stmt)
		const key = target.kind === "table" ? target.table : ""
		const list = byTable.get(key)
		if (list === undefined) {
			order.push(key)
			byTable.set(key, [stmt])
		} else {
			list.push(stmt)
		}
	}
	const sortedTables = sortWeightedDescending(
		Arr.map(order, (table) => ({
			item: table,
			weight: table === "" ? 0 : (tableSizes.get(table)?.totalBytes ?? 0)
		}))
	)
	const wave1: Array<string> = []
	const wave2: Array<string> = []
	for (const table of sortedTables) {
		const stmts = byTable.get(table) ?? []
		const mainBytes = table === "" ? 0 : (tableSizes.get(table)?.mainBytes ?? 0)
		const dest = mainBytes > largeIndexTableBytes ? wave1 : wave2
		for (const stmt of stmts) {
			dest.push(stmt)
		}
	}
	return { wave1, wave2 }
}

interface RefillWave {
	readonly wave: number
	readonly drop: ReadonlyArray<string>
	readonly copy: ReadonlyArray<string>
	readonly indexes: ReadonlyArray<string>
	readonly analyze: ReadonlyArray<string>
}

interface CrossingPlan {
	readonly prepare: ReadonlyArray<string>
	readonly copy: ReadonlyArray<string>
	readonly indexes: ReadonlyArray<string>
	readonly attachKeys: ReadonlyArray<string>
	readonly attachNotValid: ReadonlyArray<string>
	readonly validate: ReadonlyArray<string>
	readonly analyze: ReadonlyArray<string>
	readonly seeds: ReadonlyArray<string>
	readonly seedAnalyze: ReadonlyArray<string>
	readonly refillWaves: ReadonlyArray<RefillWave>
	readonly verify: ReadonlyArray<string>
	readonly finalize: ReadonlyArray<string>
}

const phaseLabel = (tag: PhaseTag): string =>
	tag.kind === "refill-drop" ||
	tag.kind === "refill-copy" ||
	tag.kind === "refill-indexes" ||
	tag.kind === "refill-analyze"
		? `${tag.kind} ${String(tag.wave)}`
		: tag.kind

const buildCrossingPlan = (
	at: string,
	crossText: string,
	verifyText: string
): Result.Result<CrossingPlan, CliError> => {
	const crossFile = `${at}/01-cross.sql`
	const verifyFile = `${at}/02-verify.sql`
	if (!Str.startsWith(parallelCrossingHeader)(crossText)) {
		return parseFail(crossFile, "missing -- grizzle-crossing-parallel: 1 header")
	}
	if (!Str.startsWith(parallelCrossingHeader)(verifyText)) {
		return parseFail(verifyFile, "missing -- grizzle-crossing-parallel: 1 header")
	}
	const parsedCross = parseCrossingPhases(crossFile, crossText)
	if (Result.isFailure(parsedCross)) {
		return Result.fail(parsedCross.failure)
	}
	const parsedVerify = parseCrossingPhases(verifyFile, verifyText)
	if (Result.isFailure(parsedVerify)) {
		return Result.fail(parsedVerify.failure)
	}
	const prepare: Array<string> = []
	const copy: Array<string> = []
	const indexes: Array<string> = []
	const attachKeys: Array<string> = []
	const attachNotValid: Array<string> = []
	const validate: Array<string> = []
	const analyze: Array<string> = []
	const seeds: Array<string> = []
	const seedAnalyze: Array<string> = []
	const waves = new Map<
		number,
		{
			readonly drop: Array<string>
			readonly copy: Array<string>
			readonly indexes: Array<string>
			readonly analyze: Array<string>
		}
	>()
	const waveOf = (k: number) => {
		const held = waves.get(k)
		if (held !== undefined) {
			return held
		}
		const fresh = { drop: [], copy: [], indexes: [], analyze: [] }
		waves.set(k, fresh)
		return fresh
	}
	const pushAll = (target: Array<string>, items: ReadonlyArray<string>): void => {
		for (const item of items) {
			target.push(item)
		}
	}

	for (const phase of parsedCross.success) {
		switch (phase.tag.kind) {
			case "prepare":
				pushAll(prepare, phase.statements)
				break
			case "copy":
				pushAll(copy, phase.statements)
				break
			case "indexes":
				pushAll(indexes, phase.statements)
				break
			case "attach-keys":
				pushAll(attachKeys, phase.statements)
				break
			case "attach-not-valid":
				pushAll(attachNotValid, phase.statements)
				break
			case "validate":
				pushAll(validate, phase.statements)
				break
			case "analyze":
				pushAll(analyze, phase.statements)
				break
			case "seeds":
				pushAll(seeds, phase.statements)
				break
			case "seed-analyze":
				pushAll(seedAnalyze, phase.statements)
				break
			case "refill-drop":
				pushAll(waveOf(phase.tag.wave).drop, phase.statements)
				break
			case "refill-copy":
				pushAll(waveOf(phase.tag.wave).copy, phase.statements)
				break
			case "refill-indexes":
				pushAll(waveOf(phase.tag.wave).indexes, phase.statements)
				break
			case "refill-analyze":
				pushAll(waveOf(phase.tag.wave).analyze, phase.statements)
				break
			case "verify":
			case "finalize":
				return parseFail(
					crossFile,
					`phase ${phaseLabel(phase.tag)} belongs in 02-verify.sql, not 01-cross.sql`
				)
		}
	}

	const verify: Array<string> = []
	const finalize: Array<string> = []
	for (const phase of parsedVerify.success) {
		switch (phase.tag.kind) {
			case "verify":
				pushAll(verify, phase.statements)
				break
			case "finalize":
				pushAll(finalize, phase.statements)
				break
			case "prepare":
			case "copy":
			case "indexes":
			case "attach-keys":
			case "attach-not-valid":
			case "validate":
			case "analyze":
			case "seeds":
			case "seed-analyze":
			case "refill-drop":
			case "refill-copy":
			case "refill-indexes":
			case "refill-analyze":
				return parseFail(
					verifyFile,
					`phase ${phaseLabel(phase.tag)} belongs in 01-cross.sql, not 02-verify.sql`
				)
		}
	}

	const waveNumbers = Arr.sort(Arr.fromIterable(waves.keys()), Order.Number)
	const refillWaves = Arr.map(waveNumbers, (wave): RefillWave => {
		const w = waveOf(wave)
		return { wave, drop: w.drop, copy: w.copy, indexes: w.indexes, analyze: w.analyze }
	})
	return Result.succeed({
		prepare,
		copy,
		indexes,
		attachKeys,
		attachNotValid,
		validate,
		analyze,
		seeds,
		seedAnalyze,
		refillWaves,
		verify,
		finalize
	})
}

const faultOf = (what: string, failure: Failure): CliError =>
	cliError(
		new DatabaseFault({
			detail: `${what}: ${failure.tag === "Lost" ? failure.message : `${sqlStateText(failure.code)} ${failure.message}`}`
		})
	)

const settled = (run: () => Promise<StatementOutcome>): Effect.Effect<Answer, Failure> =>
	Effect.flatMap(Effect.promise(run), (outcome) =>
		outcome.tag === "Answered" ? Effect.succeed(outcome.answer) : Effect.fail(outcome.failure)
	)

const runUtility = (db: PipelinedConnection, what: string, text: string) =>
	settled(() => db.utility(text)).pipe(Effect.mapError((failure) => faultOf(what, failure)))

const runStatement = (
	db: PipelinedConnection,
	what: string,
	text: string,
	values: ReadonlyArray<string>
) =>
	settled(() => db.statement("", text, values)).pipe(
		Effect.mapError((failure) => faultOf(what, failure))
	)

const isLockNotAvailable = (failure: Failure): boolean =>
	failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable

const bytea = (hex: string): string => `\\x${hex}`
const hexOf = (cell: string): string => (Str.startsWith("\\x")(cell) ? Str.slice(2)(cell) : cell)

const snippetOf = (sql: string): string => {
	const single = Str.replaceAll("\n", " ")(Str.trim(sql))
	return single.length <= 120 ? single : `${Str.slice(0, 120)(single)}...`
}

interface TableSize {
	readonly mainBytes: number
	readonly totalBytes: number
	readonly hasToast: boolean
}

const queryTableSizes = (
	db: PipelinedConnection,
	at: string,
	tables: ReadonlyArray<string>
): Effect.Effect<ReadonlyMap<string, TableSize>, CliError> => {
	const unique = Arr.dedupe(tables)
	if (Arr.isReadonlyArrayEmpty(unique)) {
		return Effect.succeed(new Map())
	}
	const placeholders = Arr.join(
		Arr.map(unique, (_, idx) => `($${String(idx + 1)})`),
		", "
	)
	const sql = `SELECT t.name,
       COALESCE(pg_catalog.pg_relation_size(c.oid, 'main'), 0)::text,
       COALESCE(pg_catalog.pg_total_relation_size(c.oid), 0)::text,
       CASE WHEN c.reltoastrelid <> 0 AND COALESCE(pg_catalog.pg_relation_size(c.reltoastrelid), 0) > 0 THEN 't' ELSE 'f' END
  FROM (VALUES ${placeholders}) AS t(name)
  LEFT JOIN pg_catalog.pg_class c ON c.oid = pg_catalog.to_regclass(t.name)`
	return Effect.map(runStatement(db, `${at}: reading table sizes`, sql, unique), (ans) => {
		const out = new Map<string, TableSize>()
		for (const [name = "", main = "0", total = "0", toast = "f"] of ans.rows) {
			out.set(name, {
				mainBytes: Number(main),
				totalBytes: Number(total),
				hasToast: toast === "t"
			})
		}
		return out
	})
}

const sourceTablesOf = (plan: CrossingPlan): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.flatMap(plan.copy, (sql) => {
			const parsed = parseCopyInsert(sql)
			return parsed.kind === "copy" ? [parsed.copy.src] : []
		})
	)

const snapshotSourceWriteCounters = (
	db: PipelinedConnection,
	at: string,
	tables: ReadonlyArray<string>
): Effect.Effect<ReadonlyMap<string, bigint>, CliError> => {
	if (Arr.isReadonlyArrayEmpty(tables)) {
		return Effect.succeed(new Map())
	}
	const placeholders = Arr.join(
		Arr.map(tables, (_, idx) => `($${String(idx + 1)})`),
		", "
	)
	const sql = `SELECT t.name,
       COALESCE(s.n_tup_ins + s.n_tup_upd + s.n_tup_del, 0)::bigint::text
  FROM (VALUES ${placeholders}) AS t(name)
  LEFT JOIN pg_catalog.pg_stat_user_tables s ON s.relid = pg_catalog.to_regclass(t.name)`
	return Effect.gen(function* () {
		yield* runUtility(
			db,
			`${at}: clearing pgstats snapshot`,
			"SELECT pg_catalog.pg_stat_clear_snapshot()::text"
		)
		const ans = yield* runStatement(
			db,
			`${at}: snapshotting source table write counters`,
			sql,
			tables
		)
		const out = new Map<string, bigint>()
		for (const [name = "", count = "0"] of ans.rows) {
			out.set(name, BigInt(count))
		}
		return out
	})
}

const queryServerCapabilities = (
	db: PipelinedConnection,
	at: string
): Effect.Effect<Readonly<{ capabilities: ServerCapabilities; blockSize: number }>, CliError> =>
	Effect.map(
		runUtility(
			db,
			`${at}: reading target server parallel capabilities`,
			`SELECT pg_catalog.current_setting('max_parallel_workers')::text,
       pg_catalog.current_setting('max_connections')::text,
       (SELECT pg_catalog.count(*)::int::text FROM pg_catalog.pg_stat_activity),
       pg_catalog.pg_size_bytes(pg_catalog.current_setting('shared_buffers'))::text,
       pg_catalog.current_setting('block_size')::text`
		),
		(ans) => {
			const [
				maxParallel = "1",
				maxConns = "20",
				active = "1",
				sharedBytes = "134217728",
				block = "8192"
			] = ans.rows[0] ?? []
			return {
				capabilities: {
					maxParallelWorkers: Number(maxParallel),
					maxConnections: Number(maxConns),
					activeConnections: Number(active),
					sharedBuffersBytes: Number(sharedBytes)
				},
				blockSize: Math.max(1, Number(block))
			}
		}
	)

const configureWorkerSession = (
	conn: PipelinedConnection,
	at: string,
	sizing: WorkerSizing
): Effect.Effect<void, CliError> =>
	Effect.asVoid(
		runUtility(
			conn,
			`${at}: configuring parallel worker session GUCs`,
			Arr.join(
				[
					"SET synchronous_commit = off;",
					"SET synchronize_seqscans = on;",
					`SET work_mem = '${sizing.workMem}';`,
					`SET maintenance_work_mem = '${sizing.wave2MaintenanceWorkMem}';`,
					"SET max_parallel_maintenance_workers = '0';",
					`SET max_parallel_workers_per_gather = '${String(sizing.maxParallelWorkersPerGather)}';`
				],
				"\n"
			)
		)
	)

const cancelWorkerBackends = (
	db: PipelinedConnection,
	pids: ReadonlyArray<number>
): Effect.Effect<void> => {
	if (Arr.isReadonlyArrayEmpty(pids)) {
		return Effect.void
	}
	const list = Arr.join(Arr.map(pids, String), ", ")
	return Effect.ignore(
		runUtility(
			db,
			"canceling parallel crossing worker backends",
			`SELECT pg_catalog.pg_cancel_backend(p)::text FROM pg_catalog.unnest(ARRAY[${list}]::int4[]) AS p`
		)
	)
}

const waitForWorkersToExit = (
	db: PipelinedConnection,
	at: string,
	pids: ReadonlyArray<number>
): Effect.Effect<void, CliError> => {
	if (Arr.isReadonlyArrayEmpty(pids)) {
		return Effect.void
	}
	const list = Arr.join(Arr.map(pids, String), ", ")
	const checkSql = `SELECT pg_catalog.count(*)::text FROM pg_catalog.pg_stat_activity WHERE pid = ANY (ARRAY[${list}]::int4[])`
	return Effect.gen(function* () {
		let remaining = pids.length
		while (remaining > 0) {
			const ans = yield* runUtility(db, `${at}: observing worker session exit`, checkSql)
			remaining = Number(ans.rows[0]?.[0] ?? "0")
			if (remaining > 0) {
				yield* Effect.sleep(Duration.millis(workerDrainPollMillis))
			}
		}
	})
}

const descendingNumber: Order.Order<number> = Order.flip(Order.Number)

const sortWeightedDescending = <A>(
	items: ReadonlyArray<Readonly<{ item: A; weight: number }>>
): ReadonlyArray<A> =>
	Arr.map(
		Arr.sort(
			items,
			Order.mapInput(descendingNumber, (x: Readonly<{ item: A; weight: number }>) => x.weight)
		),
		(x) => x.item
	)

const executePlanPhases = (
	db: PipelinedConnection,
	at: string,
	plan: CrossingPlan,
	config: CrossingExecutionConfig,
	openWorker: Effect.Effect<PipelinedConnection, CliError, Scope.Scope>
): Effect.Effect<ParallelCrossingReport, CliError> =>
	Effect.gen(function* () {
		const { capabilities, blockSize } = yield* queryServerCapabilities(db, at)
		const sizing = computeWorkerSizing(capabilities, config.workerLimit)
		const workerPids: Array<number> = []
		let activeWorkers = 0
		let maxConcurrentWorkers = 0
		let copySlices = 0

		yield* Effect.scoped(
			Effect.gen(function* () {
				const idle = yield* Queue.bounded<PipelinedConnection>(sizing.workers)
				const workers: Array<PipelinedConnection> = []
				for (let w = 0; w < sizing.workers; w += 1) {
					const conn = yield* openWorker
					if (conn.key.tag === "Backend") {
						workerPids.push(conn.key.key.pid)
					}
					yield* configureWorkerSession(conn, at, sizing)
					workers.push(conn)
					yield* Queue.offer(idle, conn)
				}

				const withWorker = <A>(
					fn: (conn: PipelinedConnection) => Effect.Effect<A, CliError>
				): Effect.Effect<A, CliError> =>
					Effect.acquireUseRelease(
						Queue.take(idle),
						(conn) =>
							Effect.acquireUseRelease(
								Effect.sync(() => {
									activeWorkers += 1
									if (activeWorkers > maxConcurrentWorkers) {
										maxConcurrentWorkers = activeWorkers
									}
								}),
								() => fn(conn),
								() =>
									Effect.sync(() => {
										activeWorkers -= 1
									})
							),
						(conn) => Queue.offer(idle, conn)
					)

				const runStatementOnWorker = (
					conn: PipelinedConnection,
					file: string,
					phase: string,
					sql: string
				): Effect.Effect<void, CliError> =>
					Effect.asVoid(runUtility(conn, `${at}/${file} (${phase}: ${snippetOf(sql)})`, sql))

				const runStatementsParallel = (
					file: string,
					phase: string,
					statements: ReadonlyArray<string>,
					concurrency: number
				): Effect.Effect<void, CliError> =>
					Arr.isReadonlyArrayEmpty(statements)
						? Effect.void
						: Effect.forEach(
								statements,
								(sql) => withWorker((conn) => runStatementOnWorker(conn, file, phase, sql)),
								{ concurrency, discard: true }
							)

				const runGroupsParallel = (
					file: string,
					phase: string,
					groups: ReadonlyArray<StatementGroup>
				): Effect.Effect<void, CliError> =>
					Arr.isReadonlyArrayEmpty(groups)
						? Effect.void
						: Effect.forEach(
								groups,
								(group) =>
									withWorker((conn) =>
										Effect.forEach(
											group.statements,
											(sql) => runStatementOnWorker(conn, file, phase, sql),
											{ discard: true }
										)
									),
								{ concurrency: sizing.workers, discard: true }
							)

				const applyToAllWorkers = (phase: string, gucSql: string): Effect.Effect<void, CliError> =>
					Effect.forEach(
						workers,
						(conn) => Effect.asVoid(runUtility(conn, `${at}: setting ${phase} GUCs`, gucSql)),
						{ concurrency: sizing.workers, discard: true }
					)

				const runIndexesTwoWave = (
					phase: string,
					statements: ReadonlyArray<string>
				): Effect.Effect<void, CliError> =>
					Effect.gen(function* () {
						if (Arr.isReadonlyArrayEmpty(statements)) {
							return
						}
						const targets = Arr.flatMap(statements, (sql) => {
							const target = extractCreateIndexTable(sql)
							return target.kind === "table" ? [target.table] : []
						})
						const sizes = yield* queryTableSizes(db, at, targets)
						const { wave1, wave2 } = partitionIndexWaves(statements, sizes)
						if (Arr.isReadonlyArrayNonEmpty(wave1)) {
							yield* applyToAllWorkers(
								`${phase} wave 1`,
								Arr.join(
									[
										"SET synchronize_seqscans = on;",
										`SET maintenance_work_mem = '${sizing.wave1MaintenanceWorkMem}';`,
										`SET max_parallel_maintenance_workers = '${String(sizing.wave1ParallelMaintenanceWorkers)}';`
									],
									"\n"
								)
							)
							yield* runStatementsParallel("01-cross.sql", phase, wave1, sizing.wave1Slots)
						}
						if (Arr.isReadonlyArrayNonEmpty(wave2)) {
							yield* applyToAllWorkers(
								`${phase} wave 2`,
								Arr.join(
									[
										"SET synchronize_seqscans = on;",
										`SET maintenance_work_mem = '${sizing.wave2MaintenanceWorkMem}';`,
										"SET max_parallel_maintenance_workers = '0';"
									],
									"\n"
								)
							)
							yield* runStatementsParallel("01-cross.sql", phase, wave2, sizing.wave2Slots)
						}
					})

				const runPhases = Effect.gen(function* () {
					if (Arr.isReadonlyArrayNonEmpty(plan.copy)) {
						const parsedCopies = Arr.map(plan.copy, (sql) => ({
							sql,
							parsed: parseCopyInsert(sql)
						}))
						const srcTables = Arr.flatMap(parsedCopies, ({ parsed }) =>
							parsed.kind === "copy" ? [parsed.copy.src] : []
						)
						const sizes = yield* queryTableSizes(db, at, srcTables)
						const orderedEntries = sortWeightedDescending(
							Arr.map(parsedCopies, (entry) => ({
								item: entry,
								weight:
									entry.parsed.kind === "copy"
										? (sizes.get(entry.parsed.copy.src)?.totalBytes ?? 0)
										: 0
							}))
						)
						const tasks: Array<CopyTask> = []
						for (const { sql, parsed } of orderedEntries) {
							if (parsed.kind === "copy") {
								const size = sizes.get(parsed.copy.src) ?? {
									mainBytes: 0,
									totalBytes: 0,
									hasToast: false
								}
								const totalPages = Math.floor(size.mainBytes / blockSize)
								const slices = ctidSlicesOf(parsed.copy.src, totalPages, config.pagesPerSlice)
								copySlices += slices.length
								const useToastCap = size.hasToast && slices.length > 1
								for (const slice of slices) {
									tasks.push({
										sql: sliceCopySql(parsed.copy, slice),
										toastTable: useToastCap ? parsed.copy.dest : ""
									})
								}
							} else {
								copySlices += 1
								tasks.push({ sql, toastTable: "" })
							}
						}
						let pending: ReadonlyArray<CopyTask> = tasks
						const activeToast = new Map<string, number>()
						let wake = yield* Deferred.make<void>()
						const signalWake = Effect.gen(function* () {
							const previous = wake
							wake = yield* Deferred.make<void>()
							yield* Deferred.succeed(previous, undefined)
						})
						const workerLoop: Effect.Effect<void, CliError> = Effect.gen(function* () {
							for (;;) {
								const picked = pickReadyCopyTask(pending, activeToast, sizing.toastSliceLimit)
								if (picked.kind === "done") {
									return
								}
								if (picked.kind === "blocked") {
									yield* Deferred.await(wake)
									continue
								}
								pending = picked.remaining
								const table = picked.task.toastTable
								if (table !== "") {
									activeToast.set(table, (activeToast.get(table) ?? 0) + 1)
								}
								yield* withWorker((conn) =>
									runStatementOnWorker(conn, "01-cross.sql", "copy", picked.task.sql)
								).pipe(
									Effect.ensuring(
										Effect.gen(function* () {
											if (table !== "") {
												const nextActive = (activeToast.get(table) ?? 1) - 1
												if (nextActive <= 0) {
													activeToast.delete(table)
												} else {
													activeToast.set(table, nextActive)
												}
											}
											yield* signalWake
										})
									)
								)
							}
						})
						yield* Effect.forEach(
							Array.from({ length: sizing.workers }, (_, i) => i),
							() => workerLoop,
							{
								concurrency: sizing.workers,
								discard: true
							}
						)
					}

					yield* runIndexesTwoWave("indexes", plan.indexes)

					if (Arr.isReadonlyArrayNonEmpty(plan.attachKeys)) {
						yield* runGroupsParallel(
							"01-cross.sql",
							"attach-keys",
							groupStatementsByTable(plan.attachKeys)
						)
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.analyze)) {
						const targets = Arr.map(plan.analyze, (sql) => ({
							sql,
							target: extractAnalyzeTable(sql)
						}))
						const sizes = yield* queryTableSizes(
							db,
							at,
							Arr.flatMap(targets, ({ target }) => (target.kind === "table" ? [target.table] : []))
						)
						const ordered = sortWeightedDescending(
							Arr.map(targets, ({ sql, target }) => ({
								item: sql,
								weight: target.kind === "table" ? (sizes.get(target.table)?.totalBytes ?? 0) : 0
							}))
						)
						yield* runStatementsParallel("01-cross.sql", "analyze", ordered, sizing.workers)
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.attachNotValid)) {
						const rollbackAttach = Effect.ignore(
							runUtility(db, `${at}: rolling back attach-not-valid`, "ROLLBACK")
						)
						yield* Effect.gen(function* () {
							yield* runUtility(
								db,
								`${at}: beginning attach-not-valid`,
								"BEGIN ISOLATION LEVEL READ COMMITTED"
							)
							for (const sql of plan.attachNotValid) {
								yield* runUtility(
									db,
									`${at}/01-cross.sql (attach-not-valid: ${snippetOf(sql)})`,
									sql
								)
							}
							const committed = yield* runUtility(
								db,
								`${at}: committing attach-not-valid`,
								"COMMIT"
							)
							if (committed.command !== "COMMIT") {
								return yield* cliError(
									new DatabaseFault({
										detail: `${at}: committing attach-not-valid: COMMIT answered ${committed.command}`
									})
								)
							}
						}).pipe(Effect.tapError(() => rollbackAttach))
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.validate)) {
						yield* applyToAllWorkers(
							"validate",
							Arr.join(
								[
									`SET work_mem = '${sizing.workMem}';`,
									`SET max_parallel_workers_per_gather = '${String(sizing.maxParallelWorkersPerGather)}';`
								],
								"\n"
							)
						)
						const groups = groupStatementsByTable(plan.validate)
						const sizes = yield* queryTableSizes(
							db,
							at,
							Arr.flatMap(groups, (g) => g.tables)
						)
						const ordered = sortWeightedDescending(
							Arr.map(groups, (group) => ({
								item: group,
								weight: Arr.reduce(
									group.tables,
									0,
									(acc, t) => acc + (sizes.get(t)?.totalBytes ?? 0)
								)
							}))
						)
						yield* runGroupsParallel("01-cross.sql", "validate", ordered)
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.seeds)) {
						yield* runStatementsParallel("01-cross.sql", "seeds", plan.seeds, sizing.workers)
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.seedAnalyze)) {
						yield* runStatementsParallel(
							"01-cross.sql",
							"seed-analyze",
							plan.seedAnalyze,
							sizing.workers
						)
					}

					for (const wave of plan.refillWaves) {
						const suffix = String(wave.wave)
						yield* runStatementsParallel(
							"01-cross.sql",
							`refill-drop ${suffix}`,
							wave.drop,
							sizing.workers
						)
						yield* runStatementsParallel(
							"01-cross.sql",
							`refill-copy ${suffix}`,
							wave.copy,
							sizing.workers
						)
						yield* runIndexesTwoWave(`refill-indexes ${suffix}`, wave.indexes)
						yield* runStatementsParallel(
							"01-cross.sql",
							`refill-analyze ${suffix}`,
							wave.analyze,
							sizing.workers
						)
					}

					if (Arr.isReadonlyArrayNonEmpty(plan.verify)) {
						yield* applyToAllWorkers(
							"verify",
							Arr.join(
								[
									"SET bytea_output = 'hex';",
									"SET extra_float_digits = 1;",
									"SET TimeZone = 'UTC';",
									`SET work_mem = '${sizing.workMem}';`,
									`SET max_parallel_workers_per_gather = '${String(sizing.maxParallelWorkersPerGather)}';`
								],
								"\n"
							)
						)
						const extracted = Arr.map(plan.verify, (sql) => ({
							sql,
							tables: extractFromTables(sql)
						}))
						const sizes = yield* queryTableSizes(
							db,
							at,
							Arr.flatMap(extracted, (x) => x.tables)
						)
						const ordered = sortWeightedDescending(
							Arr.map(extracted, ({ sql, tables }) => ({
								item: sql,
								weight: Arr.reduce(tables, 0, (best, t) =>
									Math.max(best, sizes.get(t)?.totalBytes ?? 0)
								)
							}))
						)
						yield* runStatementsParallel("02-verify.sql", "verify", ordered, sizing.workers)
					}
				})

				yield* runPhases.pipe(
					Effect.onError(() => cancelWorkerBackends(db, workerPids)),
					Effect.onInterrupt(() => cancelWorkerBackends(db, workerPids))
				)
			})
		)

		yield* waitForWorkersToExit(db, at, workerPids)

		return {
			workers: sizing.workers,
			maxConcurrentWorkers,
			copySlices,
			sizing
		}
	})

/**
 * Executes Phases 1–6 (`copy` through `verify`) of a parallel crossing folder over a scoped pool of worker
 * connections derived from the target PostgreSQL server and `config`. Intended for direct verification in PG tests.
 */
export const executeParallelCrossingPhases = (
	db: PipelinedConnection,
	at: string,
	crossText: string,
	verifyText: string,
	config: CrossingExecutionConfig,
	openWorker: Effect.Effect<PipelinedConnection, CliError, Scope.Scope>
): Effect.Effect<ParallelCrossingReport, CliError> =>
	Effect.gen(function* () {
		const plan = yield* Effect.fromResult(buildCrossingPlan(at, crossText, verifyText))
		return yield* executePlanPhases(db, at, plan, config, openWorker)
	})

const lockHistory = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory
): Effect.Effect<"locked" | "held" | "fresh", CliError> =>
	Effect.gen(function* () {
		yield* runUtility(db, `${root}: marking the lock's savepoint`, "SAVEPOINT grizzle__lock")
		const asked = yield* settled(() => db.utility(h.lock.utility)).pipe(
			Effect.as<"locked" | "held" | "fresh">("locked"),
			Effect.catch((failure) => {
				if (isLockNotAvailable(failure)) {
					return Effect.succeed<"held" | "fresh">("held")
				}
				if (
					failure.tag === "Server" &&
					(failure.code.tag === SqlStateCode.InvalidSchemaName ||
						failure.code.tag === SqlStateCode.UndefinedTable)
				) {
					return Effect.succeed<"held" | "fresh">("fresh")
				}
				return Effect.fail(faultOf(`${root}: taking the history lock`, failure))
			})
		)
		if (asked !== "locked") {
			yield* runUtility(
				db,
				`${root}: undoing a refused lock`,
				"ROLLBACK TO SAVEPOINT grizzle__lock"
			)
		}
		yield* runUtility(
			db,
			`${root}: releasing the lock's savepoint`,
			"RELEASE SAVEPOINT grizzle__lock"
		)
		return asked
	})

const checkOwnerFence = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const foreign = yield* runStatement(
			db,
			`${root}: reading what its role owns outside it`,
			h.ownerForeign.text,
			[]
		)
		const schemas = Arr.map(foreign.rows, (row) => row[0] ?? "")
		if (Arr.isReadonlyArrayNonEmpty(schemas)) {
			return yield* cliError(new OwnerBridges({ at: root, foreign: schemas }))
		}
	})

const checkMembers = (
	db: PipelinedConnection,
	h: AdminHistory,
	at: string,
	stated: CrossingStated
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const missing = new Map<string, Map<string, string>>()
		const differs = (id: string) =>
			cliError(
				new Diverged({ at, detail: `contract ${id}'s members differ from the committed snapshot` })
			)
		for (const c of stated.accepted) {
			missing.set(c.id, new Map(Arr.map(c.members, (m) => [m.login, m.member] as const)))
		}
		const held = yield* runStatement(db, `${at}: reading the contract members`, h.members.text, [])
		for (const [contract, login, member] of held.rows) {
			if (contract === undefined || login === undefined || member === undefined) {
				return yield* cliError(new Diverged({ at, detail: "incomplete contract member" }))
			}
			const id = hexOf(contract)
			const members = missing.get(id)
			if (members !== undefined) {
				if (members.get(login) !== hexOf(member)) {
					return yield* differs(id)
				}
				members.delete(login)
			}
		}
		for (const [id, members] of missing) {
			if (members.size !== 0) {
				return yield* differs(id)
			}
		}
	})

const sameTexts = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(Arr.zip(a, b), ([x, y]) => x === y)

const verifyEarlierGenerations = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory,
	at: string,
	earlier: ReadonlyArray<CrossingFolder>
): Effect.Effect<
	Readonly<{ previous: CrossingFolder; rows: ReadonlyArray<ReadonlyArray<string>> }>,
	CliError
> =>
	Effect.gen(function* () {
		const recorded = yield* runStatement(
			db,
			`${root}: reading the generations`,
			h.generations.text,
			[]
		)
		const gap = Arr.findFirstIndex(recorded.rows, ([, , ordinal = ""], n) => ordinal !== String(n))
		if (Option.isSome(gap)) {
			return yield* cliError(
				new Diverged({
					at,
					detail: `the history's generations are not numbered 0 to ${String(recorded.rows.length - 1)} in order: the one in position ${String(gap.value)} is numbered ${recorded.rows[gap.value]?.[2] ?? ""}`
				})
			)
		}
		const folders = Arr.map(recorded.rows, ([, folder = ""]) => folder)
		const expected = Arr.map(earlier, (e) => e.folder)
		if (!sameTexts(folders, expected)) {
			return yield* cliError(
				new Diverged({
					at,
					detail: `the history holds ${String(folders.length)} generations that do not match the folders before this crossing`
				})
			)
		}
		const previous = Arr.last(earlier)
		if (Option.isNone(previous)) {
			return yield* cliError(
				new Diverged({ at, detail: "a crossing requires an installed predecessor folder" })
			)
		}
		return { previous: previous.value, rows: recorded.rows }
	})

const verifyStateForCrossing = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory,
	at: string,
	previous: CrossingStated,
	generationRows: ReadonlyArray<ReadonlyArray<string>>,
	expectedState: "ready" | "migrating_crossing"
): Effect.Effect<void, CliError> =>
	Effect.gen(function* () {
		const installation = yield* runStatement(
			db,
			`${root}: reading the installation`,
			h.installation.text,
			[]
		)
		const [state = "", mode = ""] = installation.rows[0] ?? []
		if (expectedState === "ready" && state === "migrating_crossing") {
			return yield* cliError(
				new Diverged({
					at,
					detail:
						"installation is in migrating_crossing state from an interrupted crossing; restore a fresh empty target before crossing again"
				})
			)
		}
		const accepted = yield* runStatement(
			db,
			`${root}: reading the accepted contracts`,
			h.accepted.text,
			[]
		)
		const [contract = ""] = Arr.lastNonEmpty([[], ...generationRows])
		const ids = Arr.map(accepted.rows, ([id = ""]) => hexOf(id))
		const wanted = Arr.sort(
			Arr.map(previous.accepted, (c) => c.id),
			Order.String
		)
		const differs = [
			...(hexOf(contract) === previous.contract
				? []
				: [`its generation's contract is ${hexOf(contract)}, not ${previous.contract}`]),
			...(sameTexts(ids, wanted)
				? []
				: [`the accepted contracts are ${Arr.join(ids, ", ")}, not ${Arr.join(wanted, ", ")}`]),
			...(state === expectedState && mode === previous.advice
				? []
				: [
						`the installation is ${state} under ${mode}, not ${expectedState} under ${previous.advice}`
					])
		]
		if (Arr.isReadonlyArrayNonEmpty(differs)) {
			return yield* cliError(
				new Diverged({
					at,
					detail: `the previous folder is applied, but the database differs from the committed snapshot: ${Arr.join(differs, "; ")}`
				})
			)
		}
		yield* checkMembers(db, h, at, previous)
	})

/**
 * Applies a parallel crossing folder (`-- grizzle-crossing-parallel: 1`) through the atomic 2-TX lifecycle:
 *
 * 1. TX #1 (`synchronous_commit = on`): locks history NOWAIT, refuses `state === "migrating"` from any interrupted
 *    crossing, checks owner fence, predecessor snapshot, retirement barrier, `connectGrantable`, and `live` leases,
 *    fences `ready -> migrating` via `h.fence`, runs Phase 0 (`prepare`) fail-fast, snapshots `pg_stat_user_tables`
 *    write counters for every v1 source table, and commits.
 * 2. Phases 1–6 run across the server-sized scoped worker pool with zero retries.
 * 3. TX #2 (`synchronous_commit = on`): locks history NOWAIT, verifies `state === "migrating"` and predecessor
 *    generations, runs `finalize`, clears pgstats snapshot and verifies zero v1 source write-counter increases since
 *    Phase 0, writes contracts/members/generation/receipts, moves `migrating -> ready`, sets advice mode, swaps
 *    accepted contracts, checks members, and commits.
 */
export const applyParallelCrossing = (
	db: PipelinedConnection,
	root: string,
	h: AdminHistory,
	earlier: ReadonlyArray<CrossingFolder>,
	folder: CrossingFolder,
	withLock: <A>(
		transaction: (lockTimeoutMillis: number) => Effect.Effect<A, CliError>
	) => Effect.Effect<A, CliError>,
	config: CrossingExecutionConfig,
	openWorker: Effect.Effect<PipelinedConnection, CliError, Scope.Scope>,
	migrateDrain: MigrateDrain
): Effect.Effect<
	Readonly<{
		readonly report: ParallelCrossingReport
		readonly drained: ReadonlyArray<MigrateDrained>
	}>,
	CliError
> =>
	Effect.gen(function* () {
		const at = `migrations/${root}/${folder.folder}`
		const crossFile = Arr.findFirst(folder.files, (x) => x.file === "01-cross.sql")
		const verifyFile = Arr.findFirst(folder.files, (x) => x.file === "02-verify.sql")
		if (Option.isNone(crossFile) || Option.isNone(verifyFile) || folder.files.length !== 2) {
			return yield* cliError(
				new Diverged({
					at,
					detail: "a parallel crossing folder must hold exactly 01-cross.sql and 02-verify.sql"
				})
			)
		}
		const plan = yield* Effect.fromResult(
			buildCrossingPlan(at, crossFile.value.text, verifyFile.value.text)
		)
		const sourceTables = sourceTablesOf(plan)
		const rollback = Effect.gen(function* () {
			const rolledBack = yield* runUtility(db, `${root}: rolling back crossing tx`, "ROLLBACK")
			if (rolledBack.command !== "ROLLBACK") {
				return yield* cliError(
					new DatabaseFault({ detail: `${root}: crossing ROLLBACK answered ${rolledBack.command}` })
				)
			}
		})

		const prepare = Effect.fn("crossing.prepare")(function* (lockTimeoutMillis: number) {
			yield* runUtility(
				db,
				`${root}: beginning crossing phase 0`,
				"BEGIN ISOLATION LEVEL READ COMMITTED"
			)
			yield* runUtility(
				db,
				`${root}: enforcing synchronous commit for crossing phase 0`,
				"SET LOCAL synchronous_commit = on"
			)
			yield* runUtility(
				db,
				`${root}: bounding crossing phase 0 lock wait`,
				`SET LOCAL lock_timeout = '${String(lockTimeoutMillis)}ms'`
			)
			const locked = yield* lockHistory(db, root, h)
			if (locked === "held") {
				return yield* cliError(new Busy({ root, refusals: 1 }))
			}
			if (locked === "fresh") {
				return yield* cliError(
					new Diverged({
						at,
						detail:
							"the database holds no installation, though the folders before this one are applied"
					})
				)
			}
			yield* checkOwnerFence(db, root, h)
			const { previous, rows: genRows } = yield* verifyEarlierGenerations(db, root, h, at, earlier)
			yield* verifyStateForCrossing(db, root, h, at, previous.stated, genRows, "ready")

			const retired = Arr.filter(
				previous.stated.accepted,
				(c) => !Arr.some(folder.stated.accepted, (n) => n.id === c.id)
			)
			if (Arr.isReadonlyArrayNonEmpty(retired)) {
				yield* settled(() => db.utility(h.retirement.lock.utility)).pipe(
					Effect.catch((failure) =>
						isLockNotAvailable(failure)
							? cliError(new RetirementBusy({ at, contracts: Arr.map(retired, (c) => c.id) }))
							: Effect.fail(faultOf(`${root}: taking the retirement barrier`, failure))
					)
				)
			}

			const grantable = yield* runStatement(
				db,
				`${root}: reading whether CONNECT is grantable`,
				h.connectGrantable.text,
				[]
			)
			if (grantable.rows[0]?.[0] !== "t") {
				return yield* cliError(new ConnectNotGrantable({ at }))
			}

			const live = yield* runStatement(db, `${root}: reading the leases`, h.live.text, [])
			const leasePlan = planLeaseDrain(folder.stated.accepted, live.rows, migrateDrain)
			if (leasePlan.kind === "refused") {
				return yield* cliError(new Leased({ at, deployments: leasePlan.deployments }))
			}
			const drained: Array<MigrateDrained> = []
			for (const d of leasePlan.toDrain) {
				yield* runStatement(db, `${root}: draining ${d.deployment}`, h.drain.text, [d.deployment])
				drained.push({ root, deployment: d.deployment, leases: d.leases })
			}

			yield* runStatement(db, `${root}: fencing ${folder.folder}`, h.fence.text, [])
			for (const sql of plan.prepare) {
				yield* settled(() => db.utility(sql)).pipe(
					Effect.catch((failure) =>
						isLockNotAvailable(failure)
							? cliError(new Busy({ root, refusals: 1 }))
							: Effect.fail(faultOf(`${at}/01-cross.sql (prepare)`, failure))
					)
				)
			}

			const counts = yield* snapshotSourceWriteCounters(db, at, sourceTables)

			const committed = yield* runUtility(db, `${root}: committing crossing phase 0`, "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `${root}: committing crossing phase 0: COMMIT answered ${committed.command}`
					})
				)
			}
			return { counts, drained }
		})

		const { counts: beforeSourceWrites, drained } = yield* withLock((millis) =>
			prepare(millis).pipe(Effect.tapError(() => rollback))
		)
		const report = yield* executePlanPhases(db, at, plan, config, openWorker)

		const finalize = Effect.fn("crossing.finalize")(function* (lockTimeoutMillis: number) {
			yield* runUtility(
				db,
				`${root}: beginning crossing finalize`,
				"BEGIN ISOLATION LEVEL READ COMMITTED"
			)
			yield* runUtility(
				db,
				`${root}: enforcing synchronous commit for crossing finalize`,
				"SET LOCAL synchronous_commit = on"
			)
			yield* runUtility(
				db,
				`${root}: bounding crossing finalize lock wait`,
				`SET LOCAL lock_timeout = '${String(lockTimeoutMillis)}ms'`
			)
			const locked = yield* lockHistory(db, root, h)
			if (locked === "held") {
				return yield* cliError(new Busy({ root, refusals: 1 }))
			}
			if (locked === "fresh") {
				return yield* cliError(
					new Diverged({
						at,
						detail: "the installation vanished before crossing finalize"
					})
				)
			}
			yield* checkOwnerFence(db, root, h)
			const { previous, rows: genRows } = yield* verifyEarlierGenerations(db, root, h, at, earlier)
			yield* verifyStateForCrossing(db, root, h, at, previous.stated, genRows, "migrating_crossing")

			const applied = yield* runStatement(
				db,
				`${root}: reading the applied receipts`,
				h.applied.text,
				[]
			)
			const first = applied.rows.length

			for (const sql of plan.finalize) {
				yield* runUtility(db, `${at}/02-verify.sql (finalize)`, sql)
			}

			const afterSourceWrites = yield* snapshotSourceWriteCounters(db, at, sourceTables)
			const modified: Array<string> = []
			for (const table of sourceTables) {
				const before = beforeSourceWrites.get(table) ?? 0n
				const after = afterSourceWrites.get(table) ?? 0n
				if (after > before) {
					modified.push(`${table} (${String(before)} -> ${String(after)})`)
				}
			}
			if (Arr.isReadonlyArrayNonEmpty(modified)) {
				return yield* cliError(
					new Diverged({
						at,
						detail: `v1 source table write counters increased during parallel crossing: ${Arr.join(modified, ", ")}; restore a fresh empty target and re-cross offline`
					})
				)
			}

			const { stated } = folder
			for (const c of stated.accepted) {
				yield* runStatement(db, `${root}: holding the contract ${c.id}`, h.contract.text, [
					bytea(c.id)
				])
				for (const m of c.members) {
					yield* runStatement(
						db,
						`${root}: holding ${m.login}'s member of ${c.id}`,
						h.member.text,
						[bytea(c.id), m.login, bytea(m.member)]
					)
				}
			}
			yield* runStatement(
				db,
				`${root}: recording ${folder.folder}'s generation`,
				h.generation.text,
				[String(stated.ordinal), folder.folder, bytea(stated.contract)]
			)
			for (const [n, f] of folder.files.entries()) {
				yield* runStatement(db, `${root}: recording ${f.file}`, h.receipt.text, [
					String(first + n),
					folder.folder,
					f.file,
					bytea(f.digest)
				])
			}
			yield* runStatement(db, `${root}: serving ${folder.folder}`, h.serveRetry.text, [])
			yield* runStatement(db, `${root}: setting the advice mode`, h.adviceMode.text, [
				stated.advice
			])
			yield* runStatement(db, `${root}: withdrawing the accepted contracts`, h.withdraw.text, [])
			for (const c of stated.accepted) {
				yield* runStatement(db, `${root}: accepting ${c.id}`, h.accept.text, [bytea(c.id)])
			}
			yield* checkMembers(db, h, at, stated)

			const committed = yield* runUtility(db, `${root}: committing crossing finalize`, "COMMIT")
			if (committed.command !== "COMMIT") {
				return yield* cliError(
					new DatabaseFault({
						detail: `${root}: committing crossing finalize: COMMIT answered ${committed.command}`
					})
				)
			}
		})

		yield* withLock((millis) => finalize(millis).pipe(Effect.tapError(() => rollback)))
		return { report, drained }
	})
