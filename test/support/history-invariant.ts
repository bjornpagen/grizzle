/**
 * The history invariant (lane F-HISTORY): a call's cost is O(k log n), so a unit's history, the rows earlier calls of
 * the same unit wrote, enters a call's cost only through log n, the height of the B-trees it descends. Every call of a
 * world is made at two histories, fresh and grown, each on an installation of its own in the case's database, and its
 * cost vector (CallCost) at grown equals its cost vector at fresh exactly, every compared count of it, but for the index
 * blocks its descents and its page splits read, whose difference is derived from each index's height read live and
 * the split records the call wrote (`indexBlocksDerived`), never exempted. A failure names the call, the relation and
 * the counter that moved, beside every other count of the relation at both histories.
 *
 * Both installations hold three units (HistoryWorld `units`): the one history grows, a probe and a warm unit, each its
 * baseline (`baseline`) on whatever content they found first (`founding`). The grown installation's grown unit then
 * takes real writes of the unit (`grow`), through the served Db, one call each, until every table they reach holds more
 * than one heap page and every B-tree index of them that holds an entry has a level past its root (`grownEnough`),
 * read after rounds of writes that double: the
 * history a call must not read. Each call is made once at the warm unit at both histories, then measured at both. Its
 * scope types where a call runs (HistoryCall `scope`): a bounded call, whose specification returns or writes the same
 * rows whatever the unit holds (a write, a keyed or a paged read), runs at the grown unit; a whole-unit read, which
 * returns the unit's every row, runs at the probe unit, beside the grown one. So a call's output is the same at both
 * histories by construction, and the law subtracts nothing (Neon design round research/f-history/design/s-law).
 *
 * A call's cost is read on the call's own backend, the Db's one kept session: before and after the call the session
 * sends `pg_stat_force_next_flush()` alone, so its pending statistics reach shared memory at its next idle, before its
 * ReadyForQuery (pgstat.c pgstat_report_stat, called from postgres.c PostgresMain before ReadyForQuery), and a read from
 * another session then holds every count of the call, its triggers' and its commit's included. The WAL it wrote is read
 * back from pg_walinspect between the WAL positions read around it (Reading), its block references filtered to the
 * installation's relations, which no other case on the shared cluster writes; each record once (its start_lsn), by
 * relation, resource manager and record type.
 *
 * What the law compares exactly: the statements the call binds; per table n_tup_ins, n_tup_upd, n_tup_del, seq_scan,
 * seq_tup_read and idx_scan, and its heap blocks wherever the call scans it sequentially (`compared`); per index
 * idx_scan and idx_tup_read; and per relation the logical WAL records, each a row's change (`recordLaw`). Derived: each
 * index's blocks (`indexBlocksDerived`). Read and never compared, each decided by a page's state and not by the call's
 * rows (`uncompared`, `recordLaw`): n_tup_hot_upd, idx_tup_fetch, the heap blocks an index fetch reads, the B-tree
 * records, prunes, visibility bits and full-page images. Left out: WAL bytes, which a full-page image's hole decides,
 * and the relations a call locks, which its compiled program fixes.
 *
 * The work no counter states is bounded by a page, so no history grows it past a constant (Neon
 * research/f-history/design r1a, r1b): a HOT chain an index fetch walks stands on one heap page, which an on-access
 * prune empties of its dead versions once its free space falls below a tenth of the page (pruneheap.c
 * heap_page_prune_opt), at its own database's horizon (procarray.c GlobalVisDataRels), which no other case's snapshot
 * holds back; and the entries an index scan visits and discards, a non-required condition's misses or LP_DEAD entries,
 * stand on the leaf pages it reads, each past the first an index block the law derives, so they move its blocks once
 * they cross a page. A sequential scan over the dead versions history left reads every page they fill, its heap blocks
 * compared. Where a world's relations are open, its grow leaves dead versions (drawn.fixtures.ts).
 *
 * Every per-call budget holds at both histories here, in one place. The budgets a compiled program decides, the
 * relations a call locks, a first call's plans and compiles, the bytes a member serves (test/types/examples
 * locked-relations, cold-plans, served-bytes) and a statement's plan under the advice its record ships
 * (test/pg/plan-bounds), read no row, so no history moves them; the plan bounds plan each statement again with every
 * table at a million rows (observed.ts atScale). The budgets a call's run decides, its statements, the rows it reads and
 * writes, the index entries it reads and the WAL it writes, are this vector, judged at both histories by every world
 * historyCase runs: test/pg/history's, over planned-queries.fixtures.ts's drawn schemas (drawn.test.ts) and qti-pie's
 * graded history in small (graded.test.ts). qti-pie holds the same law over design T at its own scale with N-PM-LOAD's
 * per-call harness (research/f-history/qti-pie/hist-invariant.sh).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Order, Result, type Scope, String as Str } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { oneShotStatement, rowsAlone, unbounded } from "#adapter/wire/batch.ts"
import type { Json } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteString } from "#compiler/core/text.ts"
import type { AnyLogin, AnyLoginRole, AnySchema } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { isRefusal, readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded, leaseOf } from "#test/support/deadline.ts"
import { type Installed, installGenerated } from "#test/support/install-migrate.ts"
import type { SqlError } from "#test/support/pg.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { testSql } from "#test/support/sql.ts"
import { autovacuumOff, Substrate } from "#test/support/substrate/substrate.ts"
import { makeTap } from "#test/support/wire-tap.ts"

/**
 * The three units of a world: the one history grows; the probe a whole-unit read reads beside it, which nothing writes
 * past its baseline, so its rows stand on the pages they took before the grow at both histories; and the one each call
 * is made at once before any is measured (`warm`), so each session prepared its statements and cached its indexes'
 * metapages alike.
 */
interface HistoryUnits<U> {
	readonly grown: U
	readonly probe: U
	readonly warm: U
}

/**
 * Where a call runs (see the header): a bounded call at the grown unit, its output the same whatever the unit holds;
 * a whole-unit read at the probe unit.
 */
type CallScope = "bounded" | "wholeUnit"

/** One call of a world: its program, its kind, where it runs, and its input at a unit. */
export interface HistoryCall<U> {
	readonly program: string
	readonly kind: "read" | "write"
	readonly scope: CallScope
	readonly input: (unit: U) => Readonly<Record<string, unknown>>
}

/** A world the law judges: its schema, login and programs under an installation's name, its units and calls. */
export interface HistoryWorld<U> {
	readonly built: (name: string) => {
		readonly schema: AnySchema
		readonly login: AnyLogin & { readonly roles: { readonly app: AnyLoginRole } }
		readonly programs: Readonly<Record<string, unknown>>
	}
	readonly payload: Json
	readonly units: HistoryUnits<U>
	/** The writes every unit's rows stand on, made once before any unit's baseline: content a unit reads by reference. */
	readonly founding: ReadonlyArray<HistoryCall<U>>
	/** The writes each unit holds before any call, at both histories: at least a paged read's window. */
	readonly baseline: (unit: U) => ReadonlyArray<HistoryCall<U>>
	/**
	 * The `at`th write of the grown unit's history, a real write of the unit, its keys past every call's: one write a
	 * fact, as a learner's saves are, made in rounds that double between readings of grownEnough.
	 */
	readonly grow: (unit: U, at: number) => HistoryCall<U>
	/** The calls judged, in order. */
	readonly calls: ReadonlyArray<HistoryCall<U>>
}

/** A counter of a table or an index the vector holds exactly (see the header). */
const tableCounters = [
	"n_tup_ins",
	"n_tup_upd",
	"n_tup_hot_upd",
	"n_tup_del",
	"seq_scan",
	"seq_tup_read",
	"idx_scan",
	"idx_tup_fetch",
	"heap_blks"
] as const
const indexCounters = ["idx_scan", "idx_tup_read", "idx_blks"] as const

/** One relation's counts, by counter, read once (`countsOf`). */
type Counts = ReadonlyMap<string, number>

/**
 * A reading of every relation of an installation: `relation counter` to its value, and the WAL's insert and flush
 * positions once every record before the reading is flushed. A call's WAL is read from the insert position before it
 * to the flush position after it: pg_walinspect reads no record past the flush position, and a call refused, rolled
 * back, flushes none of its own (xact.c RecordTransactionAbort), so the reading first writes a message record that
 * flushes the WAL through it (message.c LogLogicalMessage, `flush`), a record of no relation, which no call's window
 * counts.
 */
interface Reading {
	readonly counts: Counts
	readonly lsn: { readonly insert: string; readonly flush: string }
}

/** One call's cost (see the header): statements, counts by `relation counter`, WAL records by `relation rmgr type`. */
export interface CallCost {
	readonly statements: number
	readonly counts: Counts
	readonly wal: Counts
	/** Each B-tree index's level, read live after the call, and its table: what the derived index blocks read
	 * (`indexBlocksDerived`). */
	readonly levels: ReadonlyMap<string, { readonly level: number; readonly table: string }>
}

/** The schemas pg_walinspect and pageinspect stand in, each quoted, as the case's database holds them. */
interface Extensions {
	readonly walinspect: string
	readonly pageinspect: string
}

/** pg_walinspect and pageinspect in the case's database, made where it holds neither, and the schemas they stand in. */
const extensions = Effect.gen(function* () {
	const substrate = yield* Substrate
	yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_walinspect")
	yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pageinspect")
	const rows = yield* substrate.superuserRead((rows) =>
		rows(
			"SELECT e.extname::pg_catalog.text, pg_catalog.quote_ident(n.nspname) FROM pg_catalog.pg_extension AS e JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace WHERE e.extname IN ('pg_walinspect', 'pageinspect')"
		)
	)
	const at = new Map(Arr.map(rows, ([name, schema]) => [String(name), String(schema)] as const))
	return {
		walinspect: defined(at.get("pg_walinspect"), "pg_walinspect's schema"),
		pageinspect: defined(at.get("pageinspect"), "pageinspect's schema")
	} satisfies Extensions
})

/** The relations of `installed`, each by its name within its schema, which both installations share. */
const relationsSql = (installed: Installed): string =>
	`SELECT c.oid, c.relkind, c.relname::pg_catalog.text AS name FROM pg_catalog.pg_class AS c
		JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
		WHERE n.nspname = ANY (ARRAY[${Arr.join(
			Arr.map(installed.installation.names.installed.schemas, quoteString),
			", "
		)}]::pg_catalog.text[]) AND c.relkind IN ('r', 'i')`

/**
 * The B-tree indexes of `installed`, each with its name and its table's, as a CTE body every pageinspect call reads
 * MATERIALIZED, so no qualifier of the call is evaluated over a relation of another access method first.
 */
const btreesSql = (installed: Installed): string =>
	`SELECT r.oid, r.name, t.relname::pg_catalog.text AS "table" FROM (${relationsSql(installed)}) AS r
		JOIN pg_catalog.pg_index AS x ON x.indexrelid = r.oid
		JOIN pg_catalog.pg_class AS t ON t.oid = x.indrelid
		JOIN pg_catalog.pg_class AS ic ON ic.oid = r.oid
		JOIN pg_catalog.pg_am AS a ON a.oid = ic.relam
		WHERE a.amname = 'btree'`

/** Every counter of every table and index of `installed`, and the WAL insert position after them. */
const readingOf = (installed: Installed) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.superuserRead((rows) =>
			rows(`WITH r AS (${relationsSql(installed)})
				SELECT r.name || ' ' || k.counter, k.value::pg_catalog.text FROM r
				LEFT JOIN pg_catalog.pg_stat_user_tables AS t ON t.relid = r.oid
				LEFT JOIN pg_catalog.pg_statio_user_tables AS ti ON ti.relid = r.oid
				LEFT JOIN pg_catalog.pg_stat_user_indexes AS i ON i.indexrelid = r.oid
				LEFT JOIN pg_catalog.pg_statio_user_indexes AS ii ON ii.indexrelid = r.oid
				CROSS JOIN LATERAL (VALUES
					('n_tup_ins', t.n_tup_ins), ('n_tup_upd', t.n_tup_upd), ('n_tup_hot_upd', t.n_tup_hot_upd),
					('n_tup_del', t.n_tup_del),
					('seq_scan', t.seq_scan), ('seq_tup_read', t.seq_tup_read),
					('idx_scan', coalesce(t.idx_scan, i.idx_scan)), ('idx_tup_fetch', t.idx_tup_fetch),
					('idx_tup_read', i.idx_tup_read),
					('heap_blks', ti.heap_blks_hit + ti.heap_blks_read),
					('idx_blks', ii.idx_blks_hit + ii.idx_blks_read)) AS k(counter, value)
				WHERE k.value IS NOT NULL AND CASE r.relkind WHEN 'r' THEN k.counter IN (${Arr.join(
					Arr.map(tableCounters, quoteString),
					", "
				)}) ELSE k.counter IN (${Arr.join(Arr.map(indexCounters, quoteString), ", ")}) END`)
		)
		yield* substrate.superuser(
			"SELECT pg_catalog.pg_logical_emit_message(false, 'grizzle history', '', true)"
		)
		const [lsn] = yield* substrate.superuserRead((rows) =>
			rows(
				"SELECT pg_catalog.pg_current_wal_insert_lsn()::pg_catalog.text, pg_catalog.pg_current_wal_flush_lsn()::pg_catalog.text"
			)
		)
		return {
			counts: new Map(Arr.map(rows, ([k, v]) => [String(k), Number(v)] as const)),
			lsn: {
				insert: defined(lsn?.[0] ?? undefined, "the WAL insert position"),
				flush: defined(lsn?.[1] ?? undefined, "the WAL flush position")
			}
		} satisfies Reading
	})

/**
 * Each B-tree index of `installed` at its fast root's level (pageinspect bt_metap), read apart from any call's reading:
 * bt_metap opens the index and reads its metapage, a block hit pg_statio counts against it (relation.c relation_open,
 * pgstat_init_relation), so the read forces its own backend's statistics to flush at its commit, before its answer, and
 * they land before the next call's reading, never inside a call's window.
 */
const levelsOf = (ext: Extensions, installed: Installed) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const rows = yield* substrate.superuserRead((rows) =>
			Effect.andThen(
				rows("SELECT pg_catalog.pg_stat_force_next_flush()"),
				rows(`WITH b AS MATERIALIZED (${btreesSql(installed)})
				SELECT b.name, (${ext.pageinspect}.bt_metap(b.oid::pg_catalog.regclass::pg_catalog.text)).fastlevel::pg_catalog.text, b."table" FROM b`)
			)
		)
		return new Map(
			Arr.map(rows, ([k, v, t]) => [String(k), { level: Number(v), table: String(t) }] as const)
		)
	})

/**
 * The WAL records between `from` and `to` whose block references name a relation of `installed`, each record once, by
 * `relation rmgr type` (walKind).
 */
const walOf = (ext: Extensions, installed: Installed, from: string, to: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const lsn = (at: string) => `${quoteString(at)}::pg_catalog.pg_lsn`
		const rows = yield* substrate.superuserRead((rows) =>
			Effect.flatMap(rows(`SELECT (${lsn(from)} < ${lsn(to)})::pg_catalog.text`), ([within]) =>
				within?.[0] === "true"
					? rows(`WITH r AS (${relationsSql(installed)}),
				b AS (SELECT DISTINCT w.start_lsn, r.name, w.resource_manager, w.record_type
					FROM ${ext.walinspect}.pg_get_wal_block_info(${lsn(from)}, ${lsn(to)}, false) AS w
					JOIN r ON r.oid = pg_catalog.pg_filenode_relation(w.reltablespace, w.relfilenode)
					WHERE w.reldatabase = (SELECT d.oid FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()))
				SELECT b.name || ' ' || b.resource_manager || ' ' || b.record_type, pg_catalog.count(*)::pg_catalog.text FROM b GROUP BY 1`)
					: Effect.succeed([])
			)
		)
		return new Map(Arr.map(rows, ([k, v]) => [String(k), Number(v)] as const))
	})

/** `after` less `before`, by key, keeping the keys that moved. */
const delta = (before: Counts, after: Counts): Counts =>
	new Map(
		Arr.filter(
			Arr.map([...after], ([k, v]) => [k, v - (before.get(k) ?? 0)] as const),
			([, v]) => v !== 0
		)
	)

/**
 * The counters the law reads but never compares, each decided by a page's state rather than the call's rows: whether an
 * update is HOT, by its page's free space; whether an index-only scan fetches a heap tuple, by its page's bit in the
 * visibility map, which an on-access prune of a page the history filled may set (pruneheap.c heap_page_prune_opt);
 * and the heap blocks a call reads, by where history placed the rows it reads and that same bit. Every heap block a
 * call reads is a tuple it reads through an index (idx_tup_read) or a scan (seq_tup_read), which the law compares.
 */
const uncompared: ReadonlySet<string> = new Set(["n_tup_hot_upd", "idx_tup_fetch"])

/**
 * Whether the law compares counter key `k` at `fresh` and `grown`: every counter but those a page's state decides
 * (`uncompared`), and a table's heap blocks only where the call scans the table sequentially at either history. A
 * sequential scan reads every page of its table, live and dead versions alike (heapam.c heapgetpage), so its blocks
 * are the table's size, which history grows, where seq_tup_read counts its live tuples alone: the dead versions the
 * unit's history left are counted here. A heap block read through an index is a tuple the index returned
 * (idx_tup_read), on a page history placed, and the law leaves its page to idx_tup_read.
 */
const compared = (k: string, fresh: CallCost, grown: CallCost): boolean => {
	const [relation, counter] = Str.split(k, " ")
	return counter === "heap_blks"
		? (fresh.counts.get(`${relation} seq_scan`) ?? 0) +
				(grown.counts.get(`${relation} seq_scan`) ?? 0) >
				0
		: !uncompared.has(counter ?? "")
}

/**
 * Each WAL record type by what the law does with it (see the header). A logical record is a row's change, the same
 * at every history for the same call, so its count is compared exactly, under the name of the change it makes: a heap
 * insert whether or not it begins a page (INSERT+INIT), an update whether or not it stays on its page (HOT_UPDATE); a
 * row lock, which no statistic counts. A B-tree record is structural: the entry a call inserts into an index is an
 * INSERT_LEAF or an INSERT_POST, or the split of a full leaf that carries it (SPLIT_L, SPLIT_R), which its page's state
 * decides, and the entries themselves are its table's inserts and updates that were not HOT, which the counters compare.
 * A structural record is a page's own change, which the page's state at the call decides, not the call's rows: a
 * B-tree page split, its parent's new downlink and a new root, each read below into the index blocks the call may read
 * (`structuralPages`), and a deduplication or deletion pass, a prune, a visibility bit, a full-page image (a
 * checkpoint's timing decides it), none of which the law compares, since every read that history would make them
 * follow is a tuple read the counters compare.
 */
const recordLaw = (
	rmgr: string,
	type: string
): { readonly kind: "logical"; readonly as: string } | { readonly kind: "structural" } => {
	switch (`${rmgr} ${type}`) {
		case "Heap INSERT":
		case "Heap INSERT+INIT":
			return { kind: "logical", as: "Heap INSERT" }
		case "Heap UPDATE":
		case "Heap HOT_UPDATE":
		case "Heap UPDATE+INIT":
		case "Heap HOT_UPDATE+INIT":
			return { kind: "logical", as: "Heap UPDATE" }
		case "Heap DELETE":
		case "Heap LOCK":
		case "Heap HEAP_CONFIRM":
		case "Heap TRUNCATE":
		case "Heap2 MULTI_INSERT":
		case "Heap2 MULTI_INSERT+INIT":
		case "Heap2 LOCK_UPDATED":
			return { kind: "logical", as: `${rmgr} ${Str.replace("+INIT", "")(type)}` }
		default:
			return { kind: "structural" }
	}
}

/**
 * The index pages each structural B-tree record makes its call read (nbtinsert.c): a split's right sibling, whose left
 * link it moves, and a downlink's parent, which _bt_getstackbuf reads again; a new root's metapage. A page a split or a
 * new root allocates is an extension, no buffer read pg_statio counts.
 */
const structuralPages: Readonly<Record<string, number>> = {
	"Btree SPLIT_L": 1,
	"Btree SPLIT_R": 1,
	"Btree INSERT_UPPER": 1,
	"Btree NEWROOT": 1
}

/** A call's WAL as the law reads it: its logical records by relation and change, and its structural pages by relation. */
const walLaw = (wal: Counts) => {
	const logical = new Map<string, number>()
	const pages = new Map<string, number>()
	for (const [key, n] of wal) {
		const [relation, rmgr, type] = Str.split(key, " ")
		const law = recordLaw(rmgr ?? "", type ?? "")
		if (law.kind === "logical") {
			logical.set(`${relation} ${law.as}`, (logical.get(`${relation} ${law.as}`) ?? 0) + n)
		} else {
			pages.set(
				relation,
				(pages.get(relation) ?? 0) + n * (structuralPages[`${rmgr} ${type}`] ?? 0)
			)
		}
	}
	return { logical, pages }
}

/**
 * A count the law refused: the call, the count's key (`statements`, `<relation> <counter>`, or `<relation> <rmgr>
 * <change>` of the logical WAL), its value at both histories, what the law admitted of their difference, and every
 * count of the relation and its table at both: what else the call did there.
 */
interface HistoryProblem {
	readonly call: string
	readonly key: string
	readonly fresh: number
	readonly grown: number
	readonly admitted: number
	readonly beside: string
}

/** A problem as a failure states it. */
const problemText = (p: HistoryProblem): string =>
	`${p.call}: ${p.key} ${String(p.fresh)} fresh, ${String(p.grown)} grown${p.admitted === 0 ? "" : `, ${String(p.admitted)} more admitted`}${p.beside}`

/**
 * The law: `grown` costs exactly what `fresh` does, its statements, its compared counters and its logical WAL, but
 * each index's blocks, which differ by exactly its descents times the levels it gained and the pages its structural
 * records read (indexBlocksDerived). Each count that moved, with what the law admitted of it.
 */
export const historyProblems = (
	call: string,
	fresh: CallCost,
	grown: CallCost
): ReadonlyArray<HistoryProblem> => {
	const keys = (a: Counts, b: Counts) =>
		Arr.filter(Arr.sort(new Set([...a.keys(), ...b.keys()]), Order.String), (k) =>
			compared(k, fresh, grown)
		)
	const walFresh = walLaw(fresh.wal)
	const walGrown = walLaw(grown.wal)
	const moved = (a: Counts, b: Counts, admittedOf: (k: string) => number) =>
		Arr.flatMap(keys(a, b), (key): ReadonlyArray<HistoryProblem> => {
			const x = a.get(key) ?? 0
			const y = b.get(key) ?? 0
			const admitted = admittedOf(key)
			const relation = Arr.headNonEmpty(Str.split(key, " "))
			/** Its table, where the relation is an index. */
			const table = fresh.levels.get(relation)?.table ?? relation
			/** Every count of the relation and its table at one history. */
			const beside = (c: CallCost) =>
				Arr.join(
					Arr.filterMap([...c.counts, ...c.wal], ([k, n]) =>
						Str.startsWith(`${relation} `)(k) || Str.startsWith(`${table} `)(k)
							? Result.succeed(`${k} ${String(n)}`)
							: Result.failVoid
					),
					", "
				)
			return y - x === admitted
				? []
				: [
						{
							call,
							key,
							fresh: x,
							grown: y,
							admitted,
							beside: ` (fresh: ${beside(fresh)}; grown: ${beside(grown)})`
						}
					]
		})
	return [
		...(fresh.statements === grown.statements
			? []
			: [
					{
						call,
						key: "statements",
						fresh: fresh.statements,
						grown: grown.statements,
						admitted: 0,
						beside: ""
					}
				]),
		...moved(fresh.counts, grown.counts, (k) =>
			indexBlocksDerived(k, fresh, grown, walFresh.pages, walGrown.pages)
		),
		...moved(walFresh.logical, walGrown.logical, () => 0)
	]
}

/**
 * The index blocks a grown call reads past the fresh one's, for counter key `k`: the index's descents at fresh, its
 * scans and the entries inserted into it (its table's inserts and its updates that were not HOT, each a new entry in
 * every index), times the levels it gained (bt_metap fastlevel), and the pages its structural records read at grown
 * past those at fresh (`structuralPages`); zero for every other counter. The rightmost-leaf fastpath is armed only at
 * a level of 2 and more (nbtinsert.c BTREE_FASTPATH_MIN_LEVEL), where a rejected probe of it reads one page more:
 * grownEnough grows an index to a level of 1, where neither history arms it.
 */
const indexBlocksDerived = (
	k: string,
	fresh: CallCost,
	grown: CallCost,
	pagesFresh: Counts,
	pagesGrown: Counts
): number => {
	const [relation, counter] = Str.split(k, " ")
	const at = fresh.levels.get(relation)
	const then = grown.levels.get(relation)
	if (counter !== "idx_blks" || at === undefined || then === undefined) {
		return 0
	}
	const count = (key: string) => fresh.counts.get(key) ?? 0
	const descents =
		count(`${relation} idx_scan`) +
		count(`${at.table} n_tup_ins`) +
		count(`${at.table} n_tup_upd`) -
		count(`${at.table} n_tup_hot_upd`)
	return (
		descents * (then.level - at.level) +
		(pagesGrown.get(relation) ?? 0) -
		(pagesFresh.get(relation) ?? 0)
	)
}

/** The SQL a kept session sends alone so its pending statistics flush at its next idle (see the header). */
const flushText = "SELECT pg_catalog.pg_stat_force_next_flush()"

/** A world installed at one history: its installation, and a call made at a unit, measured or not. */
interface AtHistory<U> {
	readonly installed: Installed
	/** A write of the history, a baseline's or the grow's, which the world states lawful: a refusal of it is a defect. */
	readonly write: (call: HistoryCall<U>, unit: U) => Effect.Effect<void>
	/** A call of the world, a refusal of a write its answer. */
	readonly run: (call: HistoryCall<U>, unit: U) => Effect.Effect<void>
	/** The kept session's pending statistics flushed (see the header). */
	readonly flushed: Effect.Effect<void>
	readonly measure: (call: HistoryCall<U>, unit: U) => Effect.Effect<CallCost, SqlError, Substrate>
}

/**
 * `world` installed under `label` as generate drafts and serves it, autovacuum kept out of its tables, its login's Db
 * on one kept session through a protocol tap, and each unit's baseline written.
 */
const installedAt = <U>(ext: Extensions, world: HistoryWorld<U>, label: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const generated = yield* installGenerated(
			(name) => {
				const b = world.built(name)
				return { schema: b.schema, logins: [b.login] }
			},
			{ label, ambient: ordinarySession }
		)
		const installed = generated.installed
		yield* substrate.superuser(
			autovacuumOff(
				`(SELECT pg_catalog.array_agg(c.oid::pg_catalog.regclass) FROM (${relationsSql(installed)}) AS c WHERE c.relkind = 'r')`
			)
		)
		const b = world.built(installed.declared)
		const tap = makeTap(substrate.cluster)
		const db = yield* Effect.orDie(openServedDb(installed, b.login.roles.app, world.payload))
		const loaded = yield* Effect.orDie(db.load(b.programs))
		const pool = yield* poolFor(installed.as(b.login), {
			...defaultPool,
			seal: db.ctx.pool.seal,
			transport: { kind: "given", transport: tap.transport },
			pool: { kind: "kept", max: 1 }
		})
		/** `call` at `unit`, a refusal of a write its answer where the world judges it (`judged`), else a defect. */
		const made = (call: HistoryCall<U>, unit: U, judged: boolean): Effect.Effect<void> => {
			const calls = memberCalls({ ...db.ctx, pool }, member(loaded, call.program))
			const input = call.input(unit)
			return (
				call.kind === "read"
					? readOnce(calls)(input).pipe(Effect.asVoid)
					: writeOnce(calls)(input).pipe(
							Effect.asVoid,
							Effect.catchIf(
								(e) => judged && isRefusal(e),
								() => Effect.void
							)
						)
			).pipe(Effect.orDie, bounded)
		}
		const write = (call: HistoryCall<U>, unit: U) => made(call, unit, false)
		const run = (call: HistoryCall<U>, unit: U) => made(call, unit, true)
		/** The kept session's pending statistics flushed: it is the session every call of the Db runs on. */
		const flushed = leaseOf(pool).pipe(
			Effect.flatMap((session) =>
				rowsAlone(session, oneShotStatement(testSql(flushText), []), unbounded)
			),
			Effect.scoped,
			Effect.orDie,
			Effect.asVoid
		)
		const measure = (call: HistoryCall<U>, unit: U) =>
			Effect.gen(function* () {
				yield* flushed
				const before = yield* readingOf(installed)
				const mark = tap.mark()
				yield* run(call, unit)
				const statements = Arr.filter(
					tap.since(mark).frontend,
					(m) => m.type === "B" && m.name !== ""
				).length
				yield* flushed
				const after = yield* readingOf(installed)
				return {
					statements,
					counts: delta(before.counts, after.counts),
					wal: yield* walOf(ext, installed, before.lsn.insert, after.lsn.flush),
					levels: yield* levelsOf(ext, installed)
				} satisfies CallCost
			})
		yield* Effect.forEach(world.founding, (call) => write(call, world.units.grown), {
			discard: true
		})
		for (const unit of [world.units.grown, world.units.probe, world.units.warm]) {
			yield* Effect.forEach(world.baseline(unit), (call) => write(call, unit), { discard: true })
		}
		return { installed, write, run, flushed, measure } satisfies AtHistory<U>
	})

/**
 * Whether the grown unit's history is grown enough (see the header): each table the grow's writes reached since
 * `baseline` (a table the grow inserted into: one it only updates in place, a unit's head, prunes its dead versions on
 * its one page and never grows) holds more than one heap page, and each B-tree
 * index of those tables whose entries moved holds a level past its root (pageinspect bt_metap); an index the grow never
 * reaches (a partial index its rows miss) is no index of the history. Read with the levels' own flush (levelsOf).
 */
const grownEnough = <U>(ext: Extensions, at: AtHistory<U>, baseline: Reading) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const installed = at.installed
		yield* at.flushed
		const now = yield* readingOf(installed)
		const moved = delta(baseline.counts, now.counts)
		const reached = new Set(
			Arr.flatMap([...moved.keys()], (k) => {
				const [relation, counter] = Str.split(k, " ")
				return counter === "n_tup_ins" ? [relation] : []
			})
		)
		const short = yield* substrate.superuserRead((rows) =>
			Effect.andThen(
				rows("SELECT pg_catalog.pg_stat_force_next_flush()"),
				rows(`WITH r AS (${relationsSql(installed)}), b AS MATERIALIZED (${btreesSql(installed)})
				SELECT t.name FROM r AS t WHERE t.relkind = 'r' AND t.name = ANY (ARRAY[${Arr.join(
					Arr.map([...reached], quoteString),
					", "
				)}]::pg_catalog.text[])
					AND pg_catalog.pg_relation_size(t.oid) <= pg_catalog.current_setting('block_size')::pg_catalog.int8
				UNION ALL
				SELECT m.name FROM (SELECT b.name, (${ext.pageinspect}.bt_metap(b.oid::pg_catalog.regclass::pg_catalog.text)).level,
						(${ext.pageinspect}.bt_page_stats(b.oid::pg_catalog.regclass::pg_catalog.text, 1)).live_items
					FROM b WHERE b."table" = ANY (ARRAY[${Arr.join(
						Arr.map([...reached], quoteString),
						", "
					)}]::pg_catalog.text[])) AS m
				WHERE m.level = 0 AND m.live_items > 0`)
			)
		)
		return { reached, short: Arr.map(short, ([name]) => String(name)) }
	})

/**
 * The law over `world` (see the header): both histories installed, the grown unit grown until grownEnough, each
 * call made at both and its costs compared (historyProblems). Its problems, each a count that moved, named; none
 * where the call's cost is its history's alone through log n.
 */
export const historyCase = <U>(
	world: HistoryWorld<U>
): Effect.Effect<ReadonlyArray<string>, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const ext = yield* extensions
		const fresh = yield* installedAt(ext, world, "history_fresh")
		const grown = yield* installedAt(ext, world, "history_grown")
		yield* grown.flushed
		const baseline = yield* readingOf(grown.installed)
		for (let written = 0, round = 1; ; written += round, round *= 2) {
			yield* Effect.forEach(
				Array.from({ length: round }, (_, i) => world.grow(world.units.grown, written + i)),
				(call) => grown.write(call, world.units.grown),
				{ discard: true }
			)
			const enough = yield* grownEnough(ext, grown, baseline)
			assert.ok(enough.reached.size > 0, "the grow's writes reach a table of the unit")
			if (enough.short.length === 0) {
				break
			}
		}
		/**
		 * The calls judged, each made once at the warm unit at both histories before any is measured, so each session has
		 * prepared every statement and cached every index's metapage the calls reach (nbtpage.c _bt_getroot,
		 * rd_amcache) alike.
		 */
		const calls = world.calls
		for (const call of calls) {
			yield* fresh.run(call, world.units.warm)
			yield* grown.run(call, world.units.warm)
		}
		const problems: Array<string> = []
		for (const [at, call] of calls.entries()) {
			const unit = call.scope === "bounded" ? world.units.grown : world.units.probe
			const a = yield* fresh.measure(call, unit)
			const b = yield* grown.measure(call, unit)
			for (const problem of historyProblems(`${call.program} (call ${String(at)})`, a, b)) {
				problems.push(problemText(problem))
			}
		}
		return problems
	})
