import { regex } from "arkregex"
import { Array as Arr, Data, Effect, Option, Record as Rec, Result, String as Str } from "effect"
import { type Summary, summarize } from "#bench/cold/stats.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import type { Json as JsonValue } from "#compiler/core/canonical.ts"
import { quoteString } from "#compiler/core/text.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { genericPlans } from "#compiler/physical/ddl/startup.ts"
import type { SqlError } from "#test/support/pg.ts"

/**
 * EXPLAIN capture for the performance gates, and the one reader of EXPLAIN (FORMAT JSON) output the benches and the
 * tests share: the plan's node types, edges and indexes, never a cost, a row estimate or a relation name unless a gate
 * reads it.
 *
 * Node-level EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) investigates a plan with low instrumentation, but its
 * Execution Time is not the complete request cost. Every capture here runs exactly those options, plus:
 * - SETTINGS, so a plan records the planner settings that differ from the defaults it ran under;
 * - WAL when the capture asks for it, so inserts, generated indexes and law-trigger work report their
 *   records, full-page images and bytes, with PG19's separate full-page-image bytes; a capture without it has no WAL
 *   counter on any node, never a zero;
 * - SERIALIZE when the capture asks for it, which exercises output conversion and TOAST fetches without sending the
 *   payload over the network. Under TIMING OFF it reports the output volume, not its time.
 * Every counter PostgreSQL prints for these options is read as printed and required, so a figure is never invented.
 *
 * TIMING OFF leaves every node's actual rows, loops, buffers and WAL in place and drops only the per-node clock
 * readings; Planning Time and Execution Time are still reported (explain.c). A node's buffer and WAL counters are
 * inclusive of the nodes it runs, so the totals of a statement are its root's, never a sum over the tree: inclusive
 * parent and child values are never added together. Work the root does not run is outside them:
 * AFTER triggers fire in ExecutorFinish, and a data-modifying CTE the main plan did not read to its end is completed
 * afterwards, so the transaction's WAL is read per backend (wal.ts), and the triggers are reported by call count.
 *
 * EXPLAIN ANALYZE executes the statement: an explained write writes. Deferred constraint triggers wait for the end of
 * the transaction and never appear here; COMMIT is timed separately (transaction.ts). EXPLAIN ANALYZE
 * runs here for a write: a member's explain runs only a read under EXPLAIN ANALYZE, in a READ ONLY transaction.
 */
export class MalformedPlan extends Data.TaggedError("MalformedPlan")<{
	readonly message: string
}> {}

interface Buffers {
	readonly sharedHit: number
	readonly sharedRead: number
	readonly sharedDirtied: number
	readonly sharedWritten: number
	readonly localHit: number
	readonly localRead: number
	readonly localDirtied: number
	readonly localWritten: number
	readonly tempRead: number
	readonly tempWritten: number
}

/** A node's WAL counters: present on every node of a capture made with WAL, and on none of one made without. */
type WalCounters =
	| {
			readonly kind: "captured"
			readonly records: number
			readonly fpi: number
			readonly bytes: number
			/** PG19 reports the full-page-image bytes separately from the total. */
			readonly fpiBytes: number
	  }
	| { readonly kind: "notCaptured" }

/**
 * A Memoize node's cache statistics: a cache node's presence does not mean useful reuse. PostgreSQL reports the lookups
 * only once the cache has missed, so a cache that saw no lookup has none.
 */
interface CacheStats {
	readonly key: string
	readonly lookups:
		| { readonly kind: "none" }
		| {
				readonly kind: "counted"
				readonly hits: number
				readonly misses: number
				readonly evictions: number
				readonly overflows: number
				readonly peakMemoryKb: number
		  }
}

interface HashStats {
	readonly buckets: number
	readonly batches: number
	readonly peakMemoryKb: number
}

interface SortStats {
	readonly method: string
	readonly spaceUsedKb: number
	readonly spaceType: string
}

/**
 * A join's Join Filter as EXPLAIN prints it, or none: a node of another kind, and a join conditioned only by its index
 * or hash keys, prints none.
 */
type JoinFilter =
	| { readonly kind: "none" }
	| { readonly kind: "filter"; readonly condition: string }

/** The directions an index scan walks its index in (explain.c ExplainIndexScanDetails), the one roster. */
const scanDirections = ["Forward", "Backward"] as const

type ScanDirection = (typeof scanDirections)[number]

/**
 * The per-node keys PostgreSQL prints on the node kinds that have them, estimated or run: a relation on a scan, an
 * index on an index scan, a condition where the node has one. A key EXPLAIN omits is none.
 */
interface NodeKeys {
	readonly nodeType: string
	/**
	 * How the node feeds its parent: Outer, Inner, Member, Subquery, or SubPlan and InitPlan for a subquery expression's
	 * plan, which its parent runs once per evaluation of the expression, and InitPlan too for a WITH query's plan, which
	 * the statement runs once for the CTE Scans that read it (`subplanName`); none on the root.
	 */
	readonly parentRelationship: Option.Option<string>
	/**
	 * A SubPlan's or an InitPlan's name, PostgreSQL 19's spelling of the kind of its sub-link and its number (`exists_1`,
	 * `expr_2`, `array_3`), or a CTE's (`CTE r8`), after the relationship; none on every other node.
	 */
	readonly subplanName: Option.Option<string>
	readonly operation: Option.Option<string>
	readonly joinType: Option.Option<string>
	/** An Aggregate's or a SetOp's strategy: Plain, Sorted, Hashed or Mixed. */
	readonly strategy: Option.Option<string>
	readonly relation: Option.Option<string>
	readonly schema: Option.Option<string>
	readonly alias: Option.Option<string>
	readonly index: Option.Option<string>
	readonly cte: Option.Option<string>
	readonly functionName: Option.Option<string>
	readonly indexCond: Option.Option<string>
	readonly recheckCond: Option.Option<string>
	readonly filter: Option.Option<string>
	readonly joinFilter: JoinFilter
	/** A hash join's condition its hash table is probed by, and a merge join's its inputs are merged by. */
	readonly hashCond: Option.Option<string>
	readonly mergeCond: Option.Option<string>
	readonly orderBy: Option.Option<string>
	/**
	 * The direction an Index Scan or an Index Only Scan walks its index in, as PostgreSQL 19 prints it (explain.c
	 * ExplainIndexScanDetails, `Scan Direction`, in every format but text): Backward when it reads the index's order
	 * reversed, for an ORDER BY or a max its index serves in descending order; none on every other node.
	 */
	readonly scanDirection: Option.Option<ScanDirection>
	readonly sortKey: Option.Option<ReadonlyArray<string>>
	/** The most a node that stores its rows held of them, in kB, a CTE Scan's tuplestore, a Materialize's or a
	 * WindowAgg's (PostgreSQL 19 explain.c show_storage_info, `Maximum Storage`), in memory or spilled to disk; none
	 * on every other node. */
	readonly storedKb: Option.Option<number>
	/**
	 * Whether the node is parallel-aware: one scan the processes of the Gather above it share, the leader's and each
	 * worker's, whose loops are theirs, every one of them a part of one run of the Gather.
	 */
	readonly parallelAware: boolean
}

/**
 * A node of a plan that never ran (EXPLAIN without ANALYZE, such as a GENERIC_PLAN): its keys and children, with no
 * actual figure, buffer or WAL counter.
 */
export interface EstimatedNode extends NodeKeys {
	/** The rows PostgreSQL estimates the node returns. */
	readonly planRows: number
	readonly children: ReadonlyArray<EstimatedNode>
}

export interface PlanNode extends NodeKeys {
	readonly startupCost: number
	readonly totalCost: number
	readonly planRows: number
	readonly planWidth: number
	/** Per loop, as PostgreSQL prints them, each rounded: a law reads a node's totals as their print admits them. */
	readonly actualRows: number
	readonly actualLoops: number
	/**
	 * The access method of the index the node scans (`index`), as its database's catalog names it (`IndexMethods`): an
	 * Index Scan's, an Index Only Scan's or a Bitmap Index Scan's; none on a node that scans no index.
	 */
	readonly indexMethod: Option.Option<string>
	/**
	 * Over all of its loops, the totals its printed averages admit (`admittedTotals`): the rows it returned, and those its
	 * filter, its index recheck and its join filter removed. A scan whose index rechecks no row removes none by its
	 * recheck, whatever it prints (`rechecks`).
	 */
	readonly returned: Totals
	readonly removedByFilter: Totals
	readonly removedByIndexRecheck: Totals
	readonly removedByJoinFilter: Totals
	readonly rowsRemovedByFilter: number
	readonly rowsRemovedByIndexRecheck: number
	readonly rowsRemovedByJoinFilter: number
	readonly indexSearches: Option.Option<number>
	/**
	 * The heap pages an Index Only Scan visited for rows its visibility map did not prove visible; none on any other node.
	 */
	readonly heapFetches: Option.Option<number>
	/**
	 * The heap blocks a Bitmap Heap Scan read, those its bitmap held exactly, by tuple, and those it held lossily, by
	 * page, each of whose rows it rechecks; none on any other node.
	 */
	readonly heapBlocks: Option.Option<{ readonly exact: number; readonly lossy: number }>
	readonly sort: Option.Option<SortStats>
	readonly hash: Option.Option<HashStats>
	readonly cache: Option.Option<CacheStats>
	readonly workersLaunched: Option.Option<number>
	readonly buffers: Buffers
	/**
	 * The InitPlans the node's own expressions read, as VERBOSE prints them (`(InitPlan exists_1).col1`), each by its name
	 * (`subplanName`): an InitPlan hangs on the top node of its query level and runs where an expression first reads its
	 * output, its pages that node's (`ownPages`).
	 */
	readonly evaluates: ReadonlyArray<string>
	readonly wal: WalCounters
	readonly children: ReadonlyArray<PlanNode>
}

interface TriggerCalls {
	readonly name: string
	readonly constraint: Option.Option<string>
	readonly relation: string
	readonly calls: number
}

/** SERIALIZE's report: present exactly when the capture ran with it. */
type Serialization =
	| { readonly kind: "notCaptured" }
	| {
			readonly kind: "captured"
			readonly outputKb: number
			readonly format: string
			readonly buffers: Buffers
	  }

/** One EXPLAIN ANALYZE of one statement. */
export interface Explained {
	readonly plan: PlanNode
	readonly planningMs: number
	readonly executionMs: number
	readonly planningBuffers: Buffers
	/** The immediate AFTER triggers the statement fired, by call count; deferred ones fire at COMMIT, not here. */
	readonly triggers: ReadonlyArray<TriggerCalls>
	readonly serialization: Serialization
	/** The planner settings that differed from their defaults. */
	readonly settings: Readonly<Record<string, string>>
}

type SerializeFormat = "text" | "binary"

export interface ExplainOptions {
	/**
	 * SERIALIZE TEXT or BINARY: output conversion and TOAST fetches. The adapter receives every result column in binary
	 * format, so binary measures what it receives.
	 */
	readonly serialize:
		| { readonly kind: "off" }
		| { readonly kind: "on"; readonly format: SerializeFormat }
	/** WAL counters on every node. */
	readonly wal: boolean
	/** VERBOSE: each node's output columns, and every column its conditions name qualified by its relation's alias. */
	readonly verbose: boolean
}

/**
 * The EXPLAIN options of every capture: ANALYZE, BUFFERS, TIMING OFF, SETTINGS and FORMAT JSON, plus WAL, VERBOSE and
 * SERIALIZE as the options ask.
 */
const explainOptions = (options: ExplainOptions): string =>
	Arr.join(
		[
			"ANALYZE",
			"BUFFERS",
			...(options.wal ? ["WAL"] : []),
			...(options.verbose ? ["VERBOSE"] : []),
			"TIMING OFF",
			"SETTINGS",
			...(options.serialize.kind === "on"
				? [`SERIALIZE ${Str.toUpperCase(options.serialize.format)}`]
				: []),
			"FORMAT JSON"
		],
		", "
	)

export const explainStatementWith = (sql: string, options: ExplainOptions): string =>
	`EXPLAIN (${explainOptions(options)}) ${sql}`

type Json = Readonly<Record<string, unknown>>

/** A list of unknown elements, each of which its reader checks: Array.isArray would narrow to any[]. */
const isList = (value: unknown): value is ReadonlyArray<unknown> => Arr.isArray(value)

const isRecord = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !isList(value)

/** The readers below throw MalformedPlan, which parsePlan and parsePlanTree return as their failure. */
const fail = (what: string): never => {
	throw new MalformedPlan({ message: `EXPLAIN output: ${what}` })
}

const listOf = (o: Json, key: string): ReadonlyArray<unknown> => {
	const value = o[key]
	if (!isList(value)) {
		return fail(`${key} is not a list`)
	}
	return value
}

const objectAt = (o: Json, key: string): Json => {
	const value = o[key]
	if (!isRecord(value)) {
		return fail(`${key} is not an object`)
	}
	return value
}

const num = (o: Json, key: string): number => {
	const value = o[key]
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return fail(`${key} is not a number`)
	}
	return value
}

/** A number EXPLAIN may omit, read once: none when it is absent. */
const optNum = (o: Json, key: string): Option.Option<number> =>
	o[key] === undefined ? Option.none() : Option.some(num(o, key))

/**
 * PostgreSQL prints the rows a filter, an index recheck or a join filter removed only on a node that has such a filter:
 * the absence is a genuine none, so these three counters alone read it as 0.
 */
const removedRows = (o: Json, key: string): number => Option.getOrElse(optNum(o, key), () => 0)

/** The integer totals over a node's loops a figure it prints admits, the least and the most (`admittedTotals`). */
export interface Totals {
	readonly least: number
	readonly most: number
}

/**
 * The totals over `loops` loops whose average PostgreSQL prints as `printed` at `digits` decimals, the one reading of a
 * node's rounded figures. A node prints each figure as its total over its loops divided by them (REL_19_0 explain.c,
 * ExplainNode's "Actual Rows" to two decimals, show_instrumentation_count's removed rows to none; ExplainPropertyFloat
 * prints "%.*f", to the nearest), so a total prints `printed` where its average lies within half a last digit of it: 5
 * rows over 2300 loops print 0.00, as every total up to 11 does. A total whose average lies on the midpoint itself is
 * admitted whichever way printf breaks the tie, so each end stands at most one total past the print's own. A node run
 * once prints its totals, exact, and one never run prints 0 over 0 loops, a total of none.
 */
const admittedTotals = (printed: number, digits: number, loops: number): Totals => {
	const twice = 2 * 10 ** digits
	const scaled = Math.round(printed * 10 ** digits)
	return {
		least: Math.max(0, Math.ceil(((2 * scaled - 1) * loops) / twice)),
		most: Math.floor(((2 * scaled + 1) * loops) / twice)
	}
}

/**
 * The access method of each index of a database, by its name: what EXPLAIN never prints of the index a scan reads
 * (`index`, explain.c ExplainIndexScanDetails), and what says whether the scan rechecks a row it reads (`rechecks`). A
 * name that two schemas of the database give indexes of two methods is none of theirs (`indexMethodsSql`), so a plan
 * that scans an index of a name it holds no method of is MalformedPlan.
 */
export type IndexMethods = ReadonlyMap<string, string>

/** Each index name of the database and its access method, a partitioned index's among them. */
const indexMethodsSql =
	"SELECT c.relname::text, min(a.amname::text) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_am AS a ON a.oid = c.relam WHERE c.relkind IN ('i', 'I') GROUP BY c.relname HAVING count(DISTINCT a.amname) = 1"

/** One statement run on a connection: its rows of values, as the driver decodes them. */
type Values<E> = (
	sql: string,
	params: ReadonlyArray<unknown>
) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, E>

/**
 * The access methods of the indexes of the database `values` runs on (`IndexMethods`), read by a statement of their
 * own, run after the EXPLAIN whose plan they read, on its connection: it reads pg_class and pg_am, catalog facts its
 * transaction's snapshot never changes, and no table a measurement counts the scans of.
 */
export const indexMethods = <E>(values: Values<E>): Effect.Effect<IndexMethods, E> =>
	Effect.map(
		values(indexMethodsSql, []),
		(rows) => new Map(trusted<ReadonlyArray<readonly [string, string]>>(rows))
	)

/**
 * Whether a scan of an index of `method` may recheck a row its index returns, and so remove it: every scan but one of a
 * B-tree's. PostgreSQL prints the count of the rows an index recheck removed for every Index Scan with an index
 * condition and every Index Only Scan with a recheck condition, the conditions it reads its index by (REL_19_0
 * explain.c ExplainNode), but counts a row only where the index's access method marks a match it returns for a recheck
 * (nodeIndexscan.c IndexNext, nodeIndexonlyscan.c IndexOnlyNext, `xs_recheck`), which a B-tree never does (nbtree.c
 * btgettuple): its scan removes none, where its print of 0 over many loops admits half a row a loop. A hash rechecks
 * every match (hash.c hashgettuple), a GiST or an SP-GiST index each one its class's consistent function asks it to
 * (rangetypes_gist.c multirange_gist_consistent; btree_gist's inet and timetz classes), and a Bitmap Heap Scan, which
 * scans no index itself, each row of a lossy page, so their prints admit what their rounding does.
 */
const rechecks = (method: Option.Option<string>): boolean => !Option.contains(method, "btree")

/** The totals of no figure: none. */
const none: Totals = { least: 0, most: 0 }

/**
 * The totals several figures admit together, the one sum of them: the least of their sum is the sum of their leasts, the
 * most the sum of their mosts.
 */
export const summed = (ts: Iterable<Totals>): Totals =>
	Iterator.from(ts).reduce(
		(sum, t) => ({ least: sum.least + t.least, most: sum.most + t.most }),
		none
	)

/**
 * Whether two figures' totals admit one count alike: some count lies between the least and the most of each, so the two
 * may have counted the same rows, and a claim that they did is refused only where no count is admitted by both.
 */
export const admitsSame = (a: Totals, b: Totals): boolean => a.least <= b.most && b.least <= a.most

/**
 * The rows a scan's own read selected over all of its loops, before its filter tested them: those it returned and those
 * its filter removed, each a leaf entry its index search matched or a row its table read reached.
 */
export const selectedRows = (n: PlanNode): Totals => summed([n.returned, n.removedByFilter])

/**
 * A total as a law's bound counts it, `what` it counts: the most its print admits, beside the part of it the print's
 * rounding leaves unshown where there is one, so a bound that grants rows no figure shows were read says so.
 */
export const admittedText = (t: Totals, what: string): string =>
	t.most > t.least
		? `${t.most} ${what}, up to ${t.most - t.least} of them its averages round away`
		: `${t.most} ${what}`

/** A text key EXPLAIN may omit, read once: none when it is absent. */
const optStr = (o: Json, key: string): Option.Option<string> => {
	const value = o[key]
	if (value === undefined) {
		return Option.none()
	}
	if (typeof value !== "string") {
		return fail(`${key} is not a string`)
	}
	return Option.some(value)
}

const str = (o: Json, key: string): string =>
	Option.getOrElse(optStr(o, key), () => fail(`${key} is missing`))

/** A list of text EXPLAIN may omit, read once: none when it is absent. */
const optStrings = (o: Json, key: string): Option.Option<ReadonlyArray<string>> => {
	const value = o[key]
	if (value === undefined) {
		return Option.none()
	}
	if (!isList(value)) {
		return fail(`${key} is not a list of text`)
	}
	return Option.some(
		Arr.map(value, (v: unknown) =>
			typeof v === "string" ? v : fail(`${key} is not a list of text`)
		)
	)
}

const buffers = (o: Json): Buffers => ({
	sharedHit: num(o, "Shared Hit Blocks"),
	sharedRead: num(o, "Shared Read Blocks"),
	sharedDirtied: num(o, "Shared Dirtied Blocks"),
	sharedWritten: num(o, "Shared Written Blocks"),
	localHit: num(o, "Local Hit Blocks"),
	localRead: num(o, "Local Read Blocks"),
	localDirtied: num(o, "Local Dirtied Blocks"),
	localWritten: num(o, "Local Written Blocks"),
	tempRead: num(o, "Temp Read Blocks"),
	tempWritten: num(o, "Temp Written Blocks")
})

/** Whether a capture ran with WAL: its root then carries the WAL counters, and so does every node under it. */
const walCaptured = (root: Json): boolean => root["WAL Records"] !== undefined

const wal = (o: Json, captured: boolean): WalCounters =>
	captured
		? {
				kind: "captured",
				records: num(o, "WAL Records"),
				fpi: num(o, "WAL FPI"),
				bytes: num(o, "WAL Bytes"),
				fpiBytes: num(o, "WAL FPI Bytes")
			}
		: { kind: "notCaptured" }

const children = (o: Json): ReadonlyArray<Json> =>
	o["Plans"] === undefined
		? []
		: Arr.map(listOf(o, "Plans"), (c) => (isRecord(c) ? c : fail("a child plan is not an object")))

const joinFilterOf = (condition: Option.Option<string>): JoinFilter =>
	Option.match(condition, {
		onNone: () => ({ kind: "none" }),
		onSome: (c) => ({ kind: "filter", condition: c })
	})

const nodeKeys = (o: Json): NodeKeys => ({
	nodeType: str(o, "Node Type"),
	parentRelationship: optStr(o, "Parent Relationship"),
	subplanName: optStr(o, "Subplan Name"),
	operation: optStr(o, "Operation"),
	joinType: optStr(o, "Join Type"),
	strategy: optStr(o, "Strategy"),
	relation: optStr(o, "Relation Name"),
	schema: optStr(o, "Schema"),
	alias: optStr(o, "Alias"),
	index: optStr(o, "Index Name"),
	cte: optStr(o, "CTE Name"),
	functionName: optStr(o, "Function Name"),
	indexCond: optStr(o, "Index Cond"),
	recheckCond: optStr(o, "Recheck Cond"),
	filter: optStr(o, "Filter"),
	joinFilter: joinFilterOf(optStr(o, "Join Filter")),
	hashCond: optStr(o, "Hash Cond"),
	mergeCond: optStr(o, "Merge Cond"),
	orderBy: optStr(o, "Order By"),
	scanDirection: Option.map(optStr(o, "Scan Direction"), (d) =>
		Option.getOrElse(
			Arr.findFirst(scanDirections, (known) => known === d),
			() => fail(`Scan Direction ${d} is no direction an index scan walks`)
		)
	),
	sortKey: optStrings(o, "Sort Key"),
	storedKb: optNum(o, "Maximum Storage"),
	parallelAware: o["Parallel Aware"] === true
})

const cacheLookups = (o: Json): CacheStats["lookups"] =>
	o["Cache Hits"] === undefined
		? { kind: "none" }
		: {
				kind: "counted",
				hits: num(o, "Cache Hits"),
				misses: num(o, "Cache Misses"),
				evictions: num(o, "Cache Evictions"),
				overflows: num(o, "Cache Overflows"),
				peakMemoryKb: num(o, "Peak Memory Usage")
			}

/**
 * An InitPlan's output as an expression reads it (PostgreSQL 19.0 ruleutils.c get_parameter of a PARAM_EXEC an InitPlan
 * sets, `(InitPlan exists_1).col1`), the InitPlan's name (1) as it prints its own (`Subplan Name`).
 */
const initPlanOutput = regex("\\((InitPlan [^()]+)\\)\\.col[0-9]+", "g")

/**
 * The InitPlans a node's own printed expressions read (`evaluates`), its children's apart, each once: the matches of
 * `initPlanOutput` over its keys as PostgreSQL printed them, a text PostgreSQL wrote and so trusted.
 */
const evaluatedOf = (o: Json): ReadonlyArray<string> =>
	Arr.dedupe(
		Arr.flatMap(
			Arr.fromIterable(
				Str.matchAll(initPlanOutput)(jsonText(trusted<JsonValue>(Rec.remove(o, "Plans"))))
			),
			(m) => Option.toArray(Option.fromNullishOr(m[1]))
		)
	)

const parseNode = (o: Json, walCapture: boolean, methods: IndexMethods): PlanNode => {
	const keys = nodeKeys(o)
	const sortMethod = optStr(o, "Sort Method")
	const hashBuckets = optNum(o, "Hash Buckets")
	const cacheKey = optStr(o, "Cache Key")
	const loops = num(o, "Actual Loops")
	const indexMethod = Option.map(
		keys.index,
		(name) =>
			methods.get(name) ?? fail(`index ${name} is of no one method its database's catalog names`)
	)
	/**
	 * The totals a count of the rows a condition removed admits, printed to no decimals; none where the node prints no
	 * count, having no such condition (`removedRows`), not the totals a print of 0 admits over its loops.
	 */
	const removed = (key: string): Totals =>
		Option.match(optNum(o, key), {
			onNone: () => none,
			onSome: (printed) => admittedTotals(printed, 0, loops)
		})
	return {
		...keys,
		startupCost: num(o, "Startup Cost"),
		totalCost: num(o, "Total Cost"),
		planRows: num(o, "Plan Rows"),
		planWidth: num(o, "Plan Width"),
		/** Under ANALYZE PostgreSQL prints both for every node, 0 and 0 for one the executor never ran. */
		actualRows: num(o, "Actual Rows"),
		actualLoops: loops,
		indexMethod,
		returned: admittedTotals(num(o, "Actual Rows"), 2, loops),
		removedByFilter: removed("Rows Removed by Filter"),
		removedByIndexRecheck: rechecks(indexMethod) ? removed("Rows Removed by Index Recheck") : none,
		removedByJoinFilter: removed("Rows Removed by Join Filter"),
		rowsRemovedByFilter: removedRows(o, "Rows Removed by Filter"),
		rowsRemovedByIndexRecheck: removedRows(o, "Rows Removed by Index Recheck"),
		rowsRemovedByJoinFilter: removedRows(o, "Rows Removed by Join Filter"),
		indexSearches: optNum(o, "Index Searches"),
		heapFetches: optNum(o, "Heap Fetches"),
		heapBlocks: Option.map(optNum(o, "Exact Heap Blocks"), (exact) => ({
			exact,
			lossy: num(o, "Lossy Heap Blocks")
		})),
		sort: Option.map(sortMethod, (method) => ({
			method,
			spaceUsedKb: num(o, "Sort Space Used"),
			spaceType: str(o, "Sort Space Type")
		})),
		hash: Option.map(hashBuckets, (buckets) => ({
			buckets,
			batches: num(o, "Hash Batches"),
			peakMemoryKb: num(o, "Peak Memory Usage")
		})),
		cache: Option.map(cacheKey, (key) => ({ key, lookups: cacheLookups(o) })),
		workersLaunched: optNum(o, "Workers Launched"),
		buffers: buffers(o),
		evaluates: evaluatedOf(o),
		wal: wal(o, walCapture),
		children: Arr.map(children(o), (c) => parseNode(c, walCapture, methods))
	}
}

const parseEstimated = (o: Json): EstimatedNode => ({
	...nodeKeys(o),
	planRows: num(o, "Plan Rows"),
	children: Arr.map(children(o), parseEstimated)
})

const parseTrigger = (t: unknown): TriggerCalls => {
	if (!isRecord(t)) {
		return fail("a trigger is not an object")
	}
	return {
		name: str(t, "Trigger Name"),
		constraint: optStr(t, "Constraint Name"),
		relation: str(t, "Relation"),
		calls: num(t, "Calls")
	}
}

/**
 * The one object of an EXPLAIN (..., FORMAT JSON) result: the json value as the driver returns it, parsed or as text.
 */
const topOf = (value: unknown): Json => {
	const parsed: unknown = typeof value === "string" ? trustedJson<unknown>(value) : value
	if (!isList(parsed) || parsed.length !== 1) {
		return fail("not a one-element array of objects")
	}
	const [top] = parsed
	if (!isRecord(top)) {
		return fail("not a one-element array of objects")
	}
	return top
}

/** Runs a reader, returning the MalformedPlan it throws as the failure; any other throw is a defect. */
const reading = <A>(read: () => A): Result.Result<A, MalformedPlan> => {
	try {
		return Result.succeed(read())
	} catch (error) {
		if (error instanceof MalformedPlan) {
			return Result.fail(error)
		}
		throw error
	}
}

const serialized = (o: Json): Serialization => ({
	kind: "captured",
	outputKb: num(o, "Output Volume"),
	format: str(o, "Format"),
	buffers: buffers(o)
})

const readPlan = (value: unknown, methods: IndexMethods): Explained => {
	const top = topOf(value)
	const plan = objectAt(top, "Plan")
	return {
		plan: parseNode(plan, walCaptured(plan), methods),
		planningMs: num(top, "Planning Time"),
		executionMs: num(top, "Execution Time"),
		planningBuffers: buffers(objectAt(top, "Planning")),
		triggers: Arr.map(listOf(top, "Triggers"), parseTrigger),
		serialization:
			top["Serialization"] === undefined
				? { kind: "notCaptured" }
				: serialized(objectAt(top, "Serialization")),
		settings: Rec.fromEntries(
			Arr.map(Rec.toEntries(objectAt(top, "Settings")), ([k, v]): readonly [string, string] =>
				typeof v === "string" ? [k, v] : fail(`setting ${k} is not text`)
			)
		)
	}
}

/**
 * One EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SETTINGS, FORMAT JSON) result, WAL and SERIALIZE as the capture ran, read
 * exactly with `methods`, the access methods of its database's indexes (`indexMethods`): a reader never guesses at a
 * field, and anything it cannot read is MalformedPlan.
 */
export const parsePlan = (
	value: unknown,
	methods: IndexMethods
): Result.Result<Explained, MalformedPlan> => reading(() => readPlan(value, methods))

/**
 * The plan tree of one EXPLAIN (..., FORMAT JSON) result without ANALYZE, such as a GENERIC_PLAN: no actual figures,
 * buffers or timings, so only the tree is read.
 */
export const parsePlanTree = (value: unknown): Result.Result<EstimatedNode, MalformedPlan> =>
	reading(() => parseEstimated(objectAt(topOf(value), "Plan")))

/**
 * The plan tree of one EXPLAIN (FORMAT JSON) result cell, its json text or the value the driver parsed it into, with or
 * without ANALYZE. A cell that is not one plan throws its MalformedPlan: a test reading the plan fails, and a gate
 * reading it is a defect.
 */
const planTreeOf = (cell: unknown): EstimatedNode => Result.getOrThrow(parsePlanTree(cell))

/** Every node's type of a cell's plan, in plan order (a node before its children). */
export const planNodeTypes = (cell: unknown): ReadonlyArray<string> =>
	Arr.fromIterable(planNodes(planTreeOf(cell)).map((node) => node.nodeType))

/** The node types that deduplicate or group rows. */
const groupingNodeTypes: ReadonlySet<string> = new Set(["Unique", "Aggregate", "Group"])

/**
 * The deduplication and grouping steps among a plan's node types, in their order: each Unique, Aggregate (sorted, hashed
 * or plain) and Group. PostgreSQL deduplicates a DISTINCT by a Unique over ordered rows or by a hashed Aggregate,
 * whichever it costs lower, so in a plan that folds nothing each step is a deduplication, whichever form it takes.
 */
export const groupingSteps = (nodeTypes: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.filter(nodeTypes, (t) => groupingNodeTypes.has(t))

/**
 * A plan node as a plan feature reads it: its type, refined by its join type or its aggregate or set operation
 * strategy where EXPLAIN prints one.
 */
export interface PlanLabel {
	readonly nodeType: string
	readonly joinType: Option.Option<string>
	readonly strategy: Option.Option<string>
}

/** Every node's label of a cell's plan, in plan order (a node before its children). */
export const planLabels = (cell: unknown): ReadonlyArray<PlanLabel> =>
	Arr.fromIterable(
		planNodes(planTreeOf(cell)).map((node) => ({
			nodeType: node.nodeType,
			joinType: node.joinType,
			strategy: node.strategy
		}))
	)

/**
 * The one EXPLAIN ANALYZE result of `rows`, which `values` ran, read with the access methods of its database's indexes
 * that `values` reads after it (`indexMethods`).
 */
export const explainedOn = <E>(
	values: Values<E>,
	rows: ReadonlyArray<ReadonlyArray<unknown>>
): Effect.Effect<Explained, E | MalformedPlan> =>
	Effect.flatMap(indexMethods(values), (methods) =>
		Effect.fromResult(parsePlan(rows[0]?.[0], methods))
	)

/**
 * Runs `sql` under EXPLAIN on `session`, with `params` bound as the statement's own parameters: a custom plan for those
 * values, read with the methods of the indexes it scans, read on `session` after it (`explainedOn`).
 */
export const explain = (
	session: BenchSession,
	sql: string,
	params: ReadonlyArray<unknown>,
	options: ExplainOptions
): Effect.Effect<Explained, SqlError | MalformedPlan> =>
	Effect.flatMap(session.values(explainStatementWith(sql, options), params), (rows) =>
		explainedOn(session.values, rows)
	)

export type PlanMode = "generic" | "custom"

/**
 * `use` run on `session` under the generic plans every session grizzle opens plans its statements under
 * (physical/ddl/startup.ts genericPlans, the setting ownerStartupOptions and every login's defaults state), applied by
 * reference and reset after, however it ends: the one way a measurement reads a generic plan, since a generic plan run
 * needs EXPLAIN ANALYZE, which EXPLAIN (GENERIC_PLAN) cannot combine with, and a statement's parameters bound over the
 * extended protocol, the one every session here speaks, EXPLAIN (GENERIC_PLAN) plans at their values. No other
 * planner setting is ever set beside it. A reset that fails leaves the session in a state no later measurement may run
 * on, so it is a defect.
 */
const underGenericPlans = <A, E, R>(
	session: BenchSession,
	use: Effect.Effect<A, E, R>
): Effect.Effect<A, E | SqlError, R> =>
	Effect.acquireUseRelease(
		session.values(`SET ${genericPlans.parameter} = ${quoteString(genericPlans.value)}`, []),
		() => use,
		() => Effect.orDie(session.values(`RESET ${genericPlans.parameter}`, []))
	)

/** A statement's EXECUTE arguments: none, or each of `terms` in order. */
const executeArguments = (terms: ReadonlyArray<string>): string =>
	terms.length === 0 ? "" : `(${Arr.join(terms, ", ")})`

/**
 * `sql` PREPAREd on `session` as `name`, `explain` of its EXECUTE with the arguments `args` run under `mode`, and the
 * statement released before the effect ends, however it ends: a generic plan under grizzle's own generic plans
 * (`underGenericPlans`), a custom one as the first execution of a statement just prepared, which PostgreSQL plans at
 * its values (plancache.c choose_custom_plan, its first five executions). A release that fails is a defect.
 */
const preparedExplain = (
	session: BenchSession,
	name: string,
	sql: string,
	args: string,
	mode: PlanMode,
	explain: (execute: string) => string
): Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError> => {
	const explained = session.values(explain(`EXECUTE ${name}${args}`), [])
	return Effect.acquireUseRelease(
		session.values(`PREPARE ${name} AS ${sql}`, []),
		() => (mode === "generic" ? underGenericPlans(session, explained) : explained),
		() => Effect.orDie(session.values(`DEALLOCATE ${name}`, []))
	)
}

/**
 * A server statement planned as `mode`: R04 "test generic and custom plans separately". The statement is PREPAREd
 * with its own casts typing its parameters and EXPLAIN EXECUTEd once with `params` as literals (`preparedExplain`). Its
 * name is the mode's alone: the statement is released before the effect ends, so no two are prepared on a session at
 * once. Like every EXPLAIN here it executes the statement, and its plan is read with the methods of the indexes it
 * scans, read on `session` after it (`explainedOn`). The session must not be in a failed transaction.
 */
export const explainServerStatement = (
	session: BenchSession,
	sql: string,
	params: ReadonlyArray<string>,
	mode: PlanMode,
	options: ExplainOptions
): Effect.Effect<Explained, SqlError | MalformedPlan> =>
	Effect.flatMap(
		preparedExplain(
			session,
			`gz_bench_${mode}`,
			sql,
			executeArguments(Arr.map(params, quoteString)),
			mode,
			(execute) => explainStatementWith(execute, options)
		),
		(rows) => explainedOn(session.values, rows)
	)

/**
 * Every node of a plan, depth first, the root first.
 *
 * @yields each node, the root, then each child's nodes in turn
 */
export function* planNodes<N extends { readonly children: ReadonlyArray<N> }>(
	node: N
): Generator<N> {
	yield node
	for (const child of node.children) {
		yield* planNodes(child)
	}
}

/** The shared buffers a node's loops hit or read, every node run within it among them. */
export const pagesOf = (n: PlanNode): number => n.buffers.sharedHit + n.buffers.sharedRead

/**
 * The pages `n`, a node of `plan`, read itself: its shared buffers, less those of each node run within it, each input
 * it reads rows of (every child but an InitPlan hung on it) and each InitPlan its own expressions read, wherever it
 * hangs (`evaluates`). An InitPlan runs once, where an expression first reads it (execExprInterp.c ExecEvalParamExec
 * calling nodeSubplan.c ExecSetParamPlan), not on the node it hangs on: a Seq Scan whose filter reads an EXISTS's
 * InitPlan hung on the Sort above it counts the InitPlan's pages among its own. Two nodes reading one InitPlan, an
 * equality a class derives at each side of a join, count it out of both, one of them never having read it: what this
 * gives is the least `n` read.
 */
export const ownPages = (n: PlanNode, plan: PlanNode): number =>
	pagesOf(n) -
	Arr.reduce(
		[
			...Arr.filter(n.children, (c) => !Option.contains(c.parentRelationship, "InitPlan")),
			...Iterator.from(planNodes(plan)).filter(
				(c) =>
					Option.contains(c.parentRelationship, "InitPlan") &&
					Option.exists(c.subplanName, (name) => n.evaluates.includes(name))
			)
		],
		0,
		(sum, c) => sum + pagesOf(c)
	)

/**
 * What a scan node read over all of its loops: what it returned and what its filter and its index recheck removed.
 * A scan that read at most one row in all is a probe its parent starts with and stops after: a hash or merge join's
 * first row of one side, read before it finds the other side empty, or an EXISTS's one row. The planner takes or
 * skips such a probe by its estimates, whatever a write's size, so it is no read that grows with the write and counts
 * nothing; every other scan counts what it read. Each end of the totals its print admits is counted so, a count that
 * never falls as the rows read rise, so the totals hold what every read the print admits counts.
 */
const readByScan = (n: PlanNode): Totals => {
	const read = summed([selectedRows(n), n.removedByIndexRecheck])
	const counted = (rows: number): number => (rows > 1 ? rows : 0)
	return { least: counted(read.least), most: counted(read.most) }
}

/**
 * The totals of the rows a plan read and paired, as its nodes' printed averages admit them (`admittedTotals`): each
 * scan's rows over all of its loops (`readByScan`), a scan of a stored relation's, of a carrier's, of a CTE's, of a
 * recursion's worktable or of a function's; and every pair a join examined and its join filter removed. A sort, a hash,
 * a window or an aggregate reads rows a scan below it counted, and so does a Subquery Scan, which passes on the rows of
 * the plan beneath it and which the planner keeps or elides by the plan it picks for that subquery, so whichever of
 * them the planner chooses for a step, the figure is the same; a scan run again for each row of another, a worktable
 * reread at every step, a join examining pairs past its keys, or a nested loop pairing its outer rows with an inner
 * side no counted scan reads (`loopPairs`) is counted every time. A law over the figure refuses only what its totals
 * prove: the rows a plan truly read and paired lie between their least and their most.
 */
export const rowsScannedAndPaired = (plan: PlanNode): Totals =>
	summed(
		planNodes(plan).flatMap((n) => [
			countedScan(n) ? readByScan(n) : none,
			n.removedByJoinFilter,
			loopPairs(n)
		])
	)

/**
 * The pairs a nested loop forms from an inner side that is no counted scan (a Materialize, a sort, a function's rows, a
 * sub-plan's result): every row the inner side hands it over all of its loops, each one pair of an outer row and an
 * inner one; none for any other node. A counted scan on the inner side counts those rows already (`readByScan`), each
 * the pair its loop's key bound; any other inner side reads its rows once and hands them up again at every loop, so a
 * cross product's pairs, which no scan rereads and no join filter removes, are counted here.
 */
const loopPairs = (n: PlanNode): Totals => {
	const inner = n.nodeType === "Nested Loop" ? n.children[1] : undefined
	return inner === undefined || countedScan(inner) ? none : inner.returned
}

/** Whether `rowsScannedAndPaired` counts a node's reads: a scan, but a bitmap's index half and a Subquery Scan. */
const countedScan = (n: PlanNode): boolean =>
	Str.endsWith(" Scan")(n.nodeType) &&
	n.nodeType !== "Bitmap Index Scan" &&
	n.nodeType !== "Subquery Scan"

export const findNodes = (
	plan: PlanNode,
	test: string | ((node: PlanNode) => boolean)
): ReadonlyArray<PlanNode> =>
	planNodes(plan)
		.filter(typeof test === "string" ? (n) => n.nodeType === test : test)
		.toArray()

const nodeTypeCounts = (plan: PlanNode): Readonly<Record<string, number>> => {
	const counts: Record<string, number> = {}
	for (const n of planNodes(plan)) {
		const seen = counts[n.nodeType]
		counts[n.nodeType] = seen === undefined ? 1 : seen + 1
	}
	return counts
}

/**
 * The plan's shape: node types and the relations and indexes they read, nested, without any figure. Two executions with
 * the same shape ran the same plan (R22: "plan shape is independent of input size except through estimates").
 */
const planShape = (node: PlanNode): string => {
	const label = Arr.join(
		[
			node.nodeType,
			...Option.toArray(node.relation),
			...Option.toArray(node.index),
			...Option.toArray(node.cte)
		],
		" "
	)
	return node.children.length === 0
		? label
		: `${label}(${Arr.join(Arr.map(node.children, planShape), ", ")})`
}

/**
 * The nodes that read a stored relation: Seq Scan, Index Scan, Index Only Scan, Bitmap Heap Scan, Tid and Tid Range
 * Scan, Sample Scan, each naming its relation. A Bitmap Index Scan yields TIDs for its heap scan, which reads the rows;
 * a CTE Scan, Subquery Scan, WorkTable Scan or Named Tuplestore Scan re-reads rows another node of the same plan
 * produced, whose own scans are counted; a ModifyTable names the relation it writes. None of them is counted, so no row
 * is counted twice.
 */
export const storedScan = (n: PlanNode): boolean =>
	Option.isSome(n.relation) && Option.isNone(n.operation) && n.nodeType !== "Bitmap Index Scan"

/** The nodes that generate rows rather than read them: a set-returning function, a table function, a VALUES list. */
const generatingScan = (n: PlanNode): boolean =>
	n.nodeType === "Function Scan" ||
	n.nodeType === "Table Function Scan" ||
	n.nodeType === "Values Scan"

/** A scan's rows a loop: its output plus what its filter and index recheck removed. */
export const loopRows = (n: PlanNode): number =>
	n.actualRows + n.rowsRemovedByFilter + n.rowsRemovedByIndexRecheck

/** A scan's rows over all of its loops (loopRows). */
export const scannedRows = (n: PlanNode): number => loopRows(n) * n.actualLoops

/** The rows scans read over all of their loops (scannedRows). */
const scanned = (nodes: Iterable<PlanNode>): number =>
	Iterator.from(nodes).reduce((sum, n) => sum + scannedRows(n), 0)

/** The scans that descend an index themselves and read their relation's rows, each counting its descents under ANALYZE. */
const indexScanning: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan"])

/**
 * The descents an Index Scan, an Index Only Scan or a Bitmap Index Scan made over all of its loops: PostgreSQL's own
 * (Index Searches), which a skip scan or an array of keys makes more than one a loop, else one a loop.
 */
const searches = (n: PlanNode): number => Option.getOrElse(n.indexSearches, () => n.actualLoops)

/** The nodes that combine the bitmaps their children built. */
const bitmapCombining: ReadonlySet<string> = new Set(["BitmapAnd", "BitmapOr"])

/**
 * The descents a bitmap made: its Bitmap Index Scans', through each BitmapAnd and BitmapOr that combines them; none for
 * any other node, as an InitPlan or a SubPlan a Bitmap Heap Scan's expressions run, whose scans count themselves.
 */
const bitmapDescents = (n: PlanNode): number =>
	n.nodeType === "Bitmap Index Scan"
		? searches(n)
		: bitmapCombining.has(n.nodeType)
			? Arr.reduce(n.children, 0, (sum, child) => sum + bitmapDescents(child))
			: 0

/**
 * The descents a node made into its relation's indexes, the one count of them: an index scan's own (`searches`); a
 * Bitmap Heap Scan's, those of the bitmap index scans its bitmap combines, which name no relation themselves and sit
 * beneath exactly one heap scan, so each is counted once, at the scan of the relation it reads; none for any other node,
 * a sequential scan, a bitmap index scan and a BitmapAnd or BitmapOr among them.
 */
const descentsOf = (n: PlanNode): number =>
	indexScanning.has(n.nodeType)
		? searches(n)
		: n.nodeType === "Bitmap Heap Scan"
			? Arr.reduce(n.children, 0, (sum, child) => sum + bitmapDescents(child))
			: 0

/** The descents a whole plan made into indexes, each counted once (`descentsOf`). */
export const planDescents = (plan: PlanNode): number =>
	Iterator.from(planNodes(plan)).reduce((sum, n) => sum + descentsOf(n), 0)

/** The descents a plan made into `relation`'s indexes, each counted once (`descentsOf`). */
export const relationDescents = (plan: PlanNode, relation: string): number =>
	Iterator.from(planNodes(plan)).reduce(
		(sum, n) => sum + (Option.contains(n.relation, relation) ? descentsOf(n) : 0),
		0
	)

/** Rows the plan read from stored relations. */
export const rowsRead = (plan: PlanNode): number => scanned(planNodes(plan).filter(storedScan))

/**
 * Every row a plan's nodes handled, over all of their loops: each node's output, and the rows its filter, its index
 * recheck and its join filter removed, so a join counts every pair it examined. A row is counted at each node it passes,
 * a worktable's rows at every step that rereads them and a subquery's at every run of it, so the figure prices the
 * plan's work by rows, where rowsRead counts what it read from stored relations once.
 */
export const rowsTouched = (plan: PlanNode): number =>
	Math.round(
		Iterator.from(planNodes(plan)).reduce(
			(sum, n) =>
				sum +
				(n.actualRows +
					n.rowsRemovedByFilter +
					n.rowsRemovedByIndexRecheck +
					n.rowsRemovedByJoinFilter) *
					n.actualLoops,
			0
		)
	)

/** Rows the plan generated from functions and VALUES lists, a figure kept apart from the rows it read. */
const rowsGenerated = (plan: PlanNode): number => scanned(planNodes(plan).filter(generatingScan))

/**
 * The rows the plan's CTE Scans read again: a WITH query's plan runs once, as an InitPlan of the statement named for its
 * CTE (`CTE name`), its rows counted where its own scans read them, and the CTE Scans that read it read each row it
 * yields once among them, as it yields it. Every row they read past those is one read again, at a later loop of a
 * correlated scan or by another scan of the same CTE, as a CTE the compiler holds always has (sql/print-once.ts). A CTE
 * whose plan yielded rows no scan read, a data-modifying one run to its end, rereads none of them.
 */
const rowsRescanned = (plan: PlanNode): number => {
	const read = new Map<string, number>()
	const yielded = new Map<string, number>()
	for (const n of planNodes(plan)) {
		if (n.nodeType === "CTE Scan" && Option.isSome(n.cte)) {
			read.set(n.cte.value, (read.get(n.cte.value) ?? 0) + scannedRows(n))
		}
		if (Option.contains(n.parentRelationship, "InitPlan") && Option.isSome(n.subplanName)) {
			yielded.set(n.subplanName.value, n.actualRows * n.actualLoops)
		}
	}
	const yieldOf = (cte: string): number => yielded.get(`CTE ${cte}`) ?? 0
	return Iterator.from(read).reduce((sum, [cte, rows]) => sum + Math.max(rows - yieldOf(cte), 0), 0)
}

/**
 * A plan's work by the rows its scans read, over all of their loops, the one figure a bound on a statement's work reads:
 * every row a scan of a stored relation reads (rowsRead), each a function or a VALUES list yields, a delta's array read
 * among them (rowsGenerated), and each a CTE's scans read again past the rows its plan yielded (rowsRescanned). A row is counted where
 * a scan reads it, never again at a node it passes through: PostgreSQL sorted a touched group's two attempts read by
 * (child, n) beside a few hundred groups, and read them in order by the primary key beside a thousand, the same two rows
 * read either way (test/pg/laws/rule-aggregate.test.ts's locality). A table the plan reads whole counts every row it
 * reads, as any other read does: under its carried advice the plan is the compiler's proof, and a whole read is one it
 * proved (test/support/advice.ts).
 */
export const readWork = (plan: PlanNode): number =>
	rowsRead(plan) + rowsGenerated(plan) + rowsRescanned(plan)

interface AccessCondition {
	readonly nodeType: string
	readonly relation: Option.Option<string>
	readonly index: string
	readonly indexCond: Option.Option<string>
	readonly orderBy: Option.Option<string>
	readonly filter: Option.Option<string>
}

/** Every index access in the plan with its access conditions and residual filter. */
export const indexAccesses = (plan: PlanNode): ReadonlyArray<AccessCondition> =>
	planNodes(plan)
		.flatMap((n) =>
			n.index.pipe(
				Option.toArray,
				Arr.map((index) => ({
					nodeType: n.nodeType,
					relation: n.relation,
					index,
					indexCond: n.indexCond,
					orderBy: n.orderBy,
					filter: n.filter
				}))
			)
		)
		.toArray()

export interface PlanSummary {
	readonly samples: number
	readonly planningMs: Summary
	readonly executionMs: Summary
	/** Root-inclusive counters per execution. */
	readonly sharedHit: Summary
	readonly sharedRead: Summary
	readonly tempWritten: Summary
	readonly wal:
		| { readonly kind: "notCaptured" }
		| {
				readonly kind: "captured"
				readonly records: Summary
				readonly bytes: Summary
				readonly fpiBytes: Summary
		  }
	readonly rowsRead: Summary
	readonly rowsGenerated: Summary
	readonly serializationKb:
		| { readonly kind: "notCaptured" }
		| { readonly kind: "captured"; readonly kb: Summary }
	/** Whether every sample ran one plan shape, and that shape. */
	readonly shapeStable: boolean
	readonly shape: string
	readonly nodeTypes: Readonly<Record<string, number>>
	readonly indexAccesses: ReadonlyArray<AccessCondition>
	readonly triggers: ReadonlyArray<TriggerCalls>
	readonly settings: Readonly<Record<string, string>>
	/** The first sample's plan, every figure included. */
	readonly plan: PlanNode
}

/**
 * The samples of one summary are captures of one statement with one set of options, so they all carry WAL and
 * serialization, or none does; a mix is a defect of the caller.
 */
const capturedOf = <A>(
	samples: ReadonlyArray<Explained>,
	read: (e: Explained) => A | undefined,
	what: string
): ReadonlyArray<A> => {
	const values = Arr.flatMap(samples, (s) => {
		const value = read(s)
		return value === undefined ? [] : [value]
	})
	if (values.length > 0 && values.length !== samples.length) {
		throw new RangeError(
			`summarizePlans: ${values.length} of ${samples.length} samples captured ${what}`
		)
	}
	return values
}

export const summarizePlans = (samples: ReadonlyArray<Explained>): PlanSummary => {
	const first = samples[0]
	if (first === undefined) {
		throw new Error("summarizePlans: no samples")
	}
	const shapes = new Set(Arr.map(samples, (s) => planShape(s.plan)))
	const of = (f: (e: Explained) => number): Summary => summarize(Arr.map(samples, f))
	const wals = capturedOf(
		samples,
		(s) => (s.plan.wal.kind === "captured" ? s.plan.wal : undefined),
		"WAL"
	)
	const outputKb = capturedOf(
		samples,
		(s) => (s.serialization.kind === "captured" ? s.serialization.outputKb : undefined),
		"serialization"
	)
	return {
		samples: samples.length,
		planningMs: of((s) => s.planningMs),
		executionMs: of((s) => s.executionMs),
		sharedHit: of((s) => s.plan.buffers.sharedHit),
		sharedRead: of((s) => s.plan.buffers.sharedRead),
		tempWritten: of((s) => s.plan.buffers.tempWritten),
		wal:
			wals.length === 0
				? { kind: "notCaptured" }
				: {
						kind: "captured",
						records: summarize(Arr.map(wals, (w) => w.records)),
						bytes: summarize(Arr.map(wals, (w) => w.bytes)),
						fpiBytes: summarize(Arr.map(wals, (w) => w.fpiBytes))
					},
		rowsRead: of((s) => rowsRead(s.plan)),
		rowsGenerated: of((s) => rowsGenerated(s.plan)),
		serializationKb:
			outputKb.length === 0
				? { kind: "notCaptured" }
				: { kind: "captured", kb: summarize(outputKb) },
		shapeStable: shapes.size === 1,
		shape: planShape(first.plan),
		nodeTypes: nodeTypeCounts(first.plan),
		indexAccesses: indexAccesses(first.plan),
		triggers: first.triggers,
		settings: first.settings,
		plan: first.plan
	}
}
