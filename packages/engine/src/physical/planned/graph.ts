/**
 * The queries PostgreSQL executes behind an installation's statements: every SPI query a PL/pgSQL body runs and every
 * expression of it that holds a sub-query (`executed`; a simple expression runs outside the executor), every query a
 * referential action plans, and what reaches each, as data a served compile walks from a call's
 * own statements (program/planned.ts) to bound the pg_stat_statements entries one call makes, read off the installation's
 * own statements (physical/install/compile.ts Installation `statements`), never off a printed text.
 *
 * pg_stat_statements keys an entry by its user, its database, its query id and whether it ran at the top level (REL_19_0
 * contrib/pg_stat_statements pgssHashKey). A query id is the jumble of the parsed query (src/backend/nodes/
 * queryjumblefuncs.c): a constant's value is none of it, its type is; a parameter's number and type are; a relation's
 * alias is, its OID is not (parsenodes.h RangeTblEntry, `relid` query_jumble_ignore, `eref` jumbled as its alias). So the
 * graph names each query by an identity two queries share only where they share a query id:
 *
 * - **A PL/pgSQL query** is its piece of the body as the function's printed form holds it (sql/print-once.ts
 *   printedFunction), every literal in it replaced by one of the same printed type (`canonicalLiteral`), under the
 *   function's frame where the piece reads one of its variables (a PL/pgSQL variable is a parameter of its datum's number
 *   and type, which the frame fixes, pl_comp.c do_compile) and the trigger's relation where it reads a row of it (a
 *   transition table's and NEW's columns are the relation's). Two pieces of one identity print one text under one frame,
 *   so they are one query id; two of different identities may still be one (a relation of another name under the same
 *   alias), which the bound counts twice: it is an upper bound.
 * - **A referential action's query** is its foreign key's kind of query and the two sides it reads (REL_19_0
 *   src/backend/utils/adt/ri_triggers.c, each query's text built from them alone).
 *
 * What a body plans is what it can run: a trigger function's body for the event that fires it, an IF on TG_OP decided
 * by the event (`decided`), every other branch whole, a RAISE's options among them, since a refusal plans them as it
 * runs. A body is outlined once (`outlineOf`), each of its queries made canonical once and identified once on each
 * relation it reads a row of, once where it reads none, so each event a trigger of it fires for chooses what it meets
 * of the outline (`walkOutline`) and writes no query again. A PL/pgSQL RETURN of one variable plans nothing (pl_gram.y
 * make_return_stmt `retvarno`). An SQL function's or an SQL constant's body plans nothing pg_stat_statements records:
 * PostgreSQL inlines it, or runs its stored query, which is parsed with no query id (plancache.c
 * CreateCachedPlanForQuery over `prosqlbody`, parsenodes.h Query `queryId` read_as(0)). A foreign key's check of an
 * inserted or updated row probes the referenced index and plans no query (ri_triggers.c ri_FastPathCheck), but for a
 * PERIOD key's; a NO ACTION check of a removed or re-keyed referenced row plans two, ri_Check_Pk_Match's and its own, a
 * PERIOD key's one.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { PlanAdvice } from "#compiler/core/advice.ts"
import { nominal } from "#compiler/core/brand.ts"
import { canonicalTextOf, unwrap } from "#compiler/core/canonical.ts"
import { type ContentKey, contentCensus, contentDigest } from "#compiler/core/identity.ts"
import { Lazy } from "#compiler/core/lazy.ts"
import type { LiteralValue, TypeRef } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { sha256Hex } from "#compiler/core/sha256.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { RelationLocks } from "#compiler/deploy/locks/demand.ts"
import {
	addedColumn,
	type ColumnDef,
	type CreateConstant,
	type CreateDomain,
	type Delete,
	type Expr,
	type ForeignKey,
	type Insert,
	type Merge,
	type ObjectName,
	type PlFunction,
	type PlStatement,
	type SqlStatement,
	type TableConstraint,
	tableConstraints,
	type Update,
	policyFilters
} from "#compiler/sql/ast.ts"
import { domainPredicate } from "#compiler/sql/build.ts"
import type { IndexRef } from "#compiler/sql/index-ref.ts"
import { type PlanScan, type ReadPlan, scannedItems } from "#compiler/sql/plan.ts"
import { printedFunction } from "#compiler/sql/print-once.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { holdsSubquery } from "#compiler/sql/pull-up.ts"
import { type Reach, ReachOf, type WriteEvent } from "#compiler/sql/reach.ts"
import { generationColumns, identityHooks, Transform } from "#compiler/sql/transform.ts"

/** A trigger event's kind: what fires a trigger, a referential action among them. */
export type PlannedEventKind = WriteEvent["kind"]

/**
 * What a piece of the installation reaches as it runs, as the graph records it: its steps in the order it runs them
 * (PlannedStep), so a walk of a call that a refusal ended stops where the refusal stopped it (program/planned.ts).
 */
export interface PlannedReach {
	readonly steps: ReadonlyArray<PlannedStep>
}

/**
 * One step of a reach, in its order (PlannedReach): a statement (`run`), the queries it plans itself, by their numbers
 * in the graph's order of identities (see the header), the expressions of its PL/pgSQL body it plans as it runs (its
 * `sites`, each by its number in the body; none of a reach no PL/pgSQL body runs: a relation's, a domain's, an SQL
 * function's, a foreign key's), the relations it reads and the types it casts to, then the functions it calls and the
 * writes it makes, in order, each by its printed name (sql/reach.ts), where a refusal of what they run may stop the
 * walk, before its own queries end, so a refused call's statement in progress counts no execution (pg_stat_statements.c
 * pgss_ExecutorEnd); a loop over a query's rows (`loop`), its query's statement (`head`) running until its body, run
 * for each row, ends; what it reaches only where a test of the rule judge's deltas may hold (`guarded`, `when`): the
 * body of a branch of an IF whose every condition is such a test (`holdsOf`), the way a trigger's IF on TG_OP is
 * decided by its event, which a call's walk takes or leaves by the deltas its writes may fill (program/planned.ts); or
 * a refusal it may run (`refusal`, PlannedRaise).
 */
export type PlannedStep =
	| RunStep
	| { readonly kind: "loop"; readonly head: RunStep; readonly body: PlannedReachKey }
	| { readonly kind: "guarded"; readonly when: PlannedHolds; readonly reach: PlannedReachKey }
	| { readonly kind: "refusal"; readonly refusal: PlannedRaise }

/** A statement's step (PlannedStep `run`). */
export interface RunStep {
	readonly kind: "run"
	readonly queries: ReadonlyArray<number>
	readonly sites: ReadonlyArray<number>
	readonly reads: ReadonlyArray<string>
	readonly types: ReadonlyArray<string>
	readonly calls: ReadonlyArray<string>
	readonly writes: ReadonlyArray<PlannedWrite>
	/**
	 * What its statement keeps locked of each relation they scan or arbitrate an INSERT on, beside the relation
	 * itself (PlannedLock, `reachLocks`), by relation in code point order: what a call's count of the relations it locks
	 * reads (program/planned.ts lockedRelations).
	 */
	readonly locks: ReadonlyArray<PlannedLock>
}

/**
 * A refusal a reach may run: the arm of an IF that reaches a RAISE whatever it meets, walked as a reach of its own
 * (`reach`), the RAISE's options a run of it, every one of which PL/pgSQL plans as it evaluates it, a literal's among
 * them (REL_19_0 pl_exec.c exec_stmt_raise, exec_eval_expr of each option); and the RAISEs it may end in, by what a
 * refusal reports of each (RaiseIdentity). A call that succeeds runs none: no body grizzle installs catches a RAISE, so
 * the first a call runs ends it, and a refused call runs the one its refusal names (program/planned.ts).
 */
export interface PlannedRaise {
	readonly reach: PlannedReachKey
	readonly raises: NonEmptyReadonlyArray<RaiseIdentity>
}

/**
 * A RAISE as a refusal reports it (PostgreSQL's ErrorResponse): the function whose body holds it, by its printed name,
 * the innermost PL/pgSQL frame of the report's context (pl_exec.c plpgsql_exec_error_callback); its message, the report's
 * (exec_stmt_raise, a literal grizzle's RAISEs never format); and its CONSTRAINT option: a literal the report's
 * constraint field names (`named`), none (`unnamed`), or one its function is given (`given`), the refusal function's.
 */
export interface RaiseIdentity {
	readonly function: string
	readonly message: string
	readonly constraint:
		| { readonly kind: "named"; readonly name: string }
		| { readonly kind: "unnamed" }
		| { readonly kind: "given" }
}

/**
 * A rule judge's delta array as the graph reads it (physical/ddl/rules.ts addRules): the printed name of its array's
 * element type (physical/ddl/deltas.ts deltaArrayType), one a judged table's side, and the table and side whose rows
 * it holds, the table by its printed name as a write names it (PlannedWrite `relation`).
 */
export interface PlannedDelta {
	readonly type: string
	readonly table: string
	readonly side: "added" | "removed"
}

/**
 * What the graph decides the rule judge's and its captures' tests by (physical/ddl/rules.ts addRules): its delta arrays
 * (PlannedDelta), and the variable a capture reads its transaction's armed nonce into, whose test its firing's place
 * among the transaction's decides (PlannedHolds `firing`).
 */
export interface PlannedJudge {
	readonly deltas: ReadonlyArray<PlannedDelta>
	readonly capture: { readonly armed: string }
	/**
	 * The judge's parts' functions, by their printed names (physical/ddl/rules.ts, identity.ruleJudgePart): a part reads
	 * its deltas as its tables' nettings deliver them, netted, so a delta of it holds rows only where the call's writes
	 * leave some standing on its side (PlannedHolds `standing`), and its `<tag> = ANY(__tags)` holds where the call wrote
	 * the tagged table (`tags`).
	 */
	readonly parts: ReadonlyArray<string>
	/** Each judged table's tag (physical/ddl/rules.ts tagOf), as its captures log it, with the table's printed name. */
	readonly tags: ReadonlyArray<{ readonly tag: number; readonly table: string }>
	/** The variable a part reads the transaction's tags in (physical/ddl/rules.ts judgeNames `tags`). */
	readonly tagVariable: string
	/**
	 * The variable the judge's loops over the walked tags dispatch by (physical/ddl/rules.ts judgeNames `tag`,
	 * `dispatched`): each such loop runs its body once for each table the transaction wrote, at its tag, whose
	 * `<variable> < <n>` tests that tag decides.
	 */
	readonly dispatchVariable: string
}

/**
 * A test of the judge's deltas as a call decides it: that a delta of `table` on `side` holds a row (deltas.ts
 * holdsRows, `cardinality(<array>) > 0`), which it may only where the call's writes reach the table; that a rule
 * capture's firing is at least the `atLeast`th of its transaction's, from 1 (physical/ddl/rules.ts, the capture's arm):
 * its first firing finds no armed nonce and arms the judge, every later one finds the nonce, so a call's walk takes a
 * branch some firing among the call's reaches; that a
 * netted delta of `table` on `side` holds a row (`standing`), a part's, which only an insert or an update of the
 * table leaves on the added side and only a delete or an update on the removed one, a removal's rows netting the
 * added side's away; that the call wrote `table` at all (`written`), a part's test of the table's tag among the
 * transaction's; and their conjunction, disjunction and negation.
 */
export type PlannedHolds =
	| { readonly kind: "rows"; readonly table: string; readonly side: "added" | "removed" }
	| { readonly kind: "firing"; readonly atLeast: number }
	| { readonly kind: "standing"; readonly table: string; readonly side: "added" | "removed" }
	| { readonly kind: "written"; readonly table: string }
	| { readonly kind: "and" | "or"; readonly of: ReadonlyArray<PlannedHolds> }
	| { readonly kind: "not"; readonly of: PlannedHolds }
	| { readonly kind: "data"; readonly body: string }

/**
 * The indexes of a relation a transaction keeps locked to its end, as one way of meeting the relation keeps them:
 * `none`; `some`, the indexes it names, by printed name in code point order, each an index of the relation; or `all`,
 * every index the relation stands with (PlannedRelation `indexes`). Two of one relation join as sets, `all` absorbing
 * (`joinDemand`).
 */
export type IndexDemand =
	| { readonly kind: "none" }
	| { readonly kind: "some"; readonly indexes: NonEmptyReadonlyArray<string> }
	| { readonly kind: "all" }

/** No index (IndexDemand `none`). */
export const noIndexes: IndexDemand = { kind: "none" }

/** Every index (IndexDemand `all`). */
const allIndexes: IndexDemand = { kind: "all" }

/** The indexes either of two demands of one relation keeps (IndexDemand). */
export const joinDemand = (a: IndexDemand, b: IndexDemand): IndexDemand => {
	if (a.kind === "none" || b.kind === "all") {
		return b
	}
	if (b.kind === "none" || a.kind === "all") {
		return a
	}
	const [first, ...rest] = [...new Set([...a.indexes, ...b.indexes])].toSorted(compareStrings)
	return first === undefined
		? defect("a join of two demands naming indexes names none")
		: { kind: "some", indexes: [first, ...rest] }
}

/**
 * What a transaction keeps locked of a relation it meets, beside the relation itself (REL_19_0): its indexes as a
 * transaction that plans the statement meeting it keeps them (`cold`), a session's first run of the statement's or a run
 * after its plan was invalidated, and as one that runs the statement's cached plan keeps them (`warm`), every later run
 * under plan_cache_mode force_generic_plan:
 *
 * - a relation a statement scans (sql/reach.ts Scanned), a view or a table, an UPDATE's, a DELETE's and a MERGE's
 *   target among them: `cold` every index, which the planner opens of each base relation it plans a scan of and closes
 *   keeping its lock (plancat.c get_relation_info); `warm` the index the scan of its cached plan reads, which the scan
 *   opens and its end closes keeping its lock (nodeIndexscan.c ExecInitIndexScan, nodeIndexonlyscan.c
 *   ExecInitIndexOnlyScan, nodeBitmapIndexscan.c ExecInitBitmapIndexScan), as the scan's plan advice pins it
 *   (`pinsOf`, `pinnedDemand`): none of a scan read whole or at tuple ids, the one index of a scan through an index,
 *   and every index of a bitmap scan, whose advice names no index, and of a scan no advice pins, since the planner may
 *   then read it through any index or a bitmap of several;
 * - a relation an INSERT names an ON CONFLICT arbiter of: `cold` every index, which inferring the arbiter opens and keeps
 *   (plancat.c infer_arbiter_indexes); `warm` none, its cached plan holding its arbiters and the INSERT's own opening of
 *   the target's indexes released at its end (execIndexing.c ExecOpenIndices, ExecCloseIndices);
 * - a relation a foreign key's check of a referencing row probes (PlannedTrigger `locks`): the referenced key's index
 *   alone, cold and warm, which the check opens and closes keeping its lock and plans no query for (ri_triggers.c
 *   ri_FastPathCheck); a relation a foreign key's query reads (ri_PerformCheck, ri_Check_Pk_Match), every index, cold
 *   and warm, its saved plan reading it as the planner chose, which no advice pins.
 *
 * A relation an INSERT of no ON CONFLICT writes alone keeps none of its indexes, cold or warm: the planner opens none of
 * its target's, and the INSERT releases those it opens.
 */
export interface PlannedLock {
	readonly relation: string
	readonly cold: IndexDemand
	readonly warm: IndexDemand
}

/**
 * How the plan of an advice scope's statements fixes the index each scan of them reads (`pinsOf`), by the scan's alias
 * (sql/plan.ts PlanItem): what a scan of that alias keeps of its relation's indexes warm (PlannedLock `warm`). An alias
 * it holds none of, a scan of a level no plan carries or of a statement no advice plans, keeps every index.
 */
export type ScanPins = ReadonlyMap<string, IndexDemand>

/** The pins of statements no plan advice plans (ScanPins): every scan of them keeps every index of its relation warm. */
export const noPins: ScanPins = new Map()

/**
 * What a scan read as `scan` keeps of its relation's indexes warm under its plan's advice (PlannedLock `warm`): the index
 * an INDEX_SCAN or INDEX_ONLY_SCAN names, every other index of the relation disabled (pg_plan_advice
 * pgpa_planner_apply_scan_advice); none of a SEQ_SCAN or a TID_SCAN, whose scan opens no index; and every index of a
 * BITMAP_HEAP_SCAN, which names no index and disables none, so the planner may build its bitmap of any index with a
 * bitmap path, one with no clause of the level among them where an index-only scan of it is possible (indxpath.c
 * build_index_paths, get_index_paths), and of a scan the advice holds no atom of.
 */
const pinnedDemand = (scan: PlanScan<IndexRef>): IndexDemand => {
	switch (scan.kind) {
		case "index":
			return { kind: "some", indexes: [printObjectName(scan.index.name)] }
		case "seq":
		case "tid":
		case "produced":
			return noIndexes
		case "bitmap":
		case "rows":
		case "catalog":
			return allIndexes
	}
}

/**
 * The pins of `plan`, an advice scope's plan resolved (ScanPins), under an installation whose advice is `advice`
 * (core/advice.ts PlanAdvice): each item's demand by its alias, items of one alias joined (a paged read's window
 * variants', any of which a call sends), under `pinned`; none under `absent`, where the planner chooses every scan.
 */
export const pinsOf = (plan: ReadPlan<IndexRef>, advice: PlanAdvice): ScanPins => {
	switch (advice) {
		case "pinned": {
			const pins = new Map<string, IndexDemand>()
			for (const item of plan.levels.flatMap(scannedItems)) {
				pins.set(item.alias, joinDemand(pins.get(item.alias) ?? noIndexes, pinnedDemand(item.scan)))
			}
			return pins
		}
		case "absent":
			return noPins
	}
}

/**
 * What `reach`'s statements keep locked of each relation they scan or name an ON CONFLICT arbiter of (PlannedLock), its
 * scans pinned by `pins`, the plan of the advice scope they belong to, by relation in code point order.
 */
export const reachLocks = (reach: Reach, pins: ScanPins): ReadonlyArray<PlannedLock> => {
	const locks = new Map<string, PlannedLock>()
	const meet = (lock: PlannedLock): void => {
		const met = locks.get(lock.relation)
		locks.set(lock.relation, met === undefined ? lock : joinLock(met, lock))
	}
	for (const scan of reach.scans) {
		meet({ relation: scan.relation, cold: allIndexes, warm: pins.get(scan.alias) ?? allIndexes })
	}
	for (const relation of reach.arbiters) {
		meet({ relation, cold: allIndexes, warm: noIndexes })
	}
	return [...locks.values()].toSorted((a, b) => compareStrings(a.relation, b.relation))
}

/** What either of two locks of one relation keeps (PlannedLock), each count's demands joined. */
export const joinLock = (a: PlannedLock, b: PlannedLock): PlannedLock => ({
	relation: a.relation,
	cold: joinDemand(a.cold, b.cold),
	warm: joinDemand(a.warm, b.warm)
})

/** A write a piece makes: its relation's printed name, and the event it fires there (sql/reach.ts WriteEvent). */
export interface PlannedWrite {
	readonly relation: string
	readonly event: WriteEvent
}

/**
 * A reach's key in the graph's table of reaches (PlannedGraph `reaches`): the digest of its content, rendered as every
 * hashed name grizzle mints renders its digest (core/identity.ts contentDigest, digestChars characters of base32), so
 * each reach the installation holds is stored once, however many functions, triggers, relations and domains reach the
 * same, and a key names one reach where its census holds (contentCensus, refusing two of one key as DigestCollision).
 * Minted here alone (`reachKey`).
 */
export type PlannedReachKey = string & { readonly [plannedReachKeyBrand]: true }
declare const plannedReachKeyBrand: unique symbol

const mintReachKey = nominal<string, PlannedReachKey>()

/** The key of the reach whose canonical text is `canonical` (PlannedReachKey). */
const reachKey = (canonical: string): PlannedReachKey => mintReachKey(contentDigest(canonical))

/**
 * An installed function as a call of it runs: `definer`, its body run as its owner, the installation's, as every law
 * function and SQL function runs; `invoker`, its body run as its caller, as a constant runs, a row function among them;
 * each with the key of what its body reaches; or `declared`, an application's function, whose body grizzle never reads
 * (physical/ddl/functions.ts), so what it plans is no part of the graph.
 */
export type PlannedFunction =
	| {
			readonly kind: "definer" | "invoker"
			readonly reach: PlannedReachKey
			readonly body: PlannedBody
	  }
	| { readonly kind: "declared" }

/**
 * What a session's first run of a body makes PostgreSQL compile and plan (program/planned.ts coldPlans): a PL/pgSQL
 * body's (`plpgsql`), compiled once a session (pl_comp.c plpgsql_compile, cached by funccache.c per function, a trigger function's
 * per trigger), each expression of it planned as a run first evaluates it (pl_exec.c exec_prepare_plan), a query's and
 * a simple expression's alike, which the reaches its runs walk name (PlannedReach `sites`); a PL/pgSQL function's that
 * refuses whatever it meets (`refusal`, `refuses`), the refusal function a write statement calls where its check fails
 * (write/refusal.ts), which a call runs only as the refusal that ends it, compiling it and planning its every expression
 * then; or a body PostgreSQL plans without compiling (`planned`): an SQL function's statement (functions.c), a foreign key's queries (ri_triggers.c,
 * cached by constraint), its `plans`.
 */
export type PlannedBody =
	| { readonly kind: "plpgsql" }
	| { readonly kind: "refusal" }
	| { readonly kind: "planned"; readonly plans: number }

/**
 * A trigger PostgreSQL fires on a relation, a referential action's among them: the event that fires it, the columns
 * whose assignment by an update fires it (each column it names, and every column a generated one among them reads; none
 * for every update), whether it fires at the end of its statement or at COMMIT, and what it reaches there, run as the
 * installation's owner.
 */
export interface PlannedTrigger {
	readonly event: PlannedEventKind
	readonly columns: ReadonlyArray<string>
	readonly fires: "immediate" | "deferred"
	/** Whether it is a rule capture (TriggerShape `capture`), whose firings a call counts (PlannedHolds `firing`). */
	readonly capture: boolean
	readonly reach: PlannedReachKey
	/**
	 * What its firing keeps locked to the transaction's end that its reach states none of (PlannedLock): a foreign key's,
	 * which its query or probe reads as the table's owner with no row security, so no role's read of it (PlannedRelation
	 * `read`) runs: the referenced table a written referencing row's check probes, with its key's index alone (REL_19_0
	 * ri_triggers.c ri_FastPathCheck, closing both NoLock), a PERIOD key's check querying it (ri_PerformCheck); and the
	 * referencing table a NO ACTION check of a removed or re-keyed referenced row queries, beside the referenced table
	 * its search for a replacement row queries (ri_Check_Pk_Match), a PERIOD key's querying the referencing table alone;
	 * none for every other trigger.
	 */
	readonly locks: ReadonlyArray<PlannedLock>
	/**
	 * Whether each row it checks costs a probe beside what its body plans: a descent of the referenced key's index and a
	 * FOR KEY SHARE lock of the row it finds, a foreign key's check of a written referencing row, but for a PERIOD key's,
	 * which plans its query instead (REL_19_0 ri_triggers.c ri_FastPathCheck's index_beginscan, ri_LockPKTuple's
	 * table_tuple_lock at LockTupleKeyShare). It plans no query, so no pg_stat_statements entry counts it, and runs once
	 * for each written row: the work a statement's check of the same rows does once for each distinct key it names.
	 */
	readonly probes: boolean
	/**
	 * The trigger as PostgreSQL compiles or caches its body, by which a session's first firing of it compiles and plans
	 * it once (PlannedBody): a PL/pgSQL trigger's name on its table, each of whose events it fires for running one
	 * compile (funccache.c keys a trigger function's compile by the trigger); a foreign key's constraint, whose queries
	 * ri_triggers.c caches by it whatever event fires them.
	 */
	readonly unit: string
	/** No trigger's body is a refusal function's: a trigger runs whatever its event, so its body is PL/pgSQL or a foreign
	 * key's (PlannedBody). */
	readonly body: Exclude<PlannedBody, { readonly kind: "refusal" }>
}

/**
 * A relation the installation holds as a statement meets it: what a role's read of it reaches beyond its rows (`read`: a
 * view's query and a table's policies), what a row written into it reaches as its writer (`row`: its CHECKs, its
 * generations and its columns' domains), its triggers, and what a statement over it locks beside it to the
 * transaction's end (deploy/locks/demand.ts RelationLocks; program/planned.ts lockedRelations): how many indexes it
 * stands with (`indexes`, a view's none), every one of which the planner opens where a statement scans or modifies it,
 * and how many TOAST relations a write of it may store a value in or delete one from (`toast`, its TOAST table and its
 * index, or none).
 */
export interface PlannedRelation extends RelationLocks {
	readonly read: PlannedReachKey
	readonly row: PlannedReachKey
	readonly triggers: ReadonlyArray<PlannedTrigger>
}

/**
 * The installation's planned queries as data (see the header): every reach its functions, triggers, relations and
 * domains reach, once, by its key (PlannedReachKey); each function by its printed name, each relation a statement may
 * read or write by its printed name, the rule judge's marker among them, and each domain by its printed name with the key of what its checks reach.
 */
export interface PlannedGraph {
	readonly reaches: Readonly<Record<string, PlannedReach>>
	readonly functions: Readonly<Record<string, PlannedFunction>>
	readonly relations: Readonly<Record<string, PlannedRelation>>
	readonly domains: Readonly<Record<string, PlannedReachKey>>
}

/**
 * Whether PL/pgSQL runs expression `e` through the executor, which pg_stat_statements counts a call of: one that holds a
 * sub-query at its own level. Every other expression a body evaluates is a simple expression (REL_19_0
 * src/pl/plpgsql/src/pl_exec.c exec_simple_check_plan, exec_eval_simple_expr), evaluated outside the executor, so it
 * makes no call, only its planning's entry, which the bound does not count (program/planned.ts): a variable, a
 * constant, an operator or a function call over them, FOUND, a RAISE's literal option.
 */
const executed = (e: Expr): boolean => holdsSubquery(e)

/**
 * A literal in place of `value` that prints as a constant of the same type: PostgreSQL's parse of a printed literal
 * depends on its value only through its sign and, for an integer, whether int4, int8 or numeric holds it (scan.l,
 * parse_node.c make_const), so every literal of one class is one jumble.
 */
const canonicalLiteral = (value: LiteralValue): LiteralValue => {
	switch (value.kind) {
		case "int": {
			const negative = value.value < 0n
			const magnitude = negative ? -value.value : value.value
			const held = magnitude < 2n ** 31n ? 1n : magnitude < 2n ** 63n ? 2n ** 31n : 2n ** 63n
			return { kind: "int", value: negative ? -held : held }
		}
		case "decimal":
			return { kind: "decimal", value: value.value.startsWith("-") ? "-1" : "1" }
		case "text":
			return { kind: "text", value: "" }
		case "bits":
			return { kind: "bits", hex: "" }
		case "bool":
		case "float":
		case "floatSpecial":
			return value
	}
}

/** What a piece of a body reads of its function's frame: a variable, and a row of its trigger's relation. */
interface FrameReads {
	variable: boolean
	row: boolean
	/** Whether it reads a record's field (`field`), a datum PL/pgSQL makes as its parse first meets it. */
	field: boolean
	/** The variables and special records it reads by name (`plVar`, `plSpecial`), each a datum of its function's. */
	readonly datums: Set<string>
}

/**
 * The system columns of every table, each at the one attribute number it holds in all of them (REL_19_0
 * src/include/access/sysattr.h: ctid -1, xmin -2, cmin -3, xmax -4, cmax -5, tableoid -6), so a read of one jumbles alike
 * whatever relation it reads (`canonicalPiece`).
 */
const systemColumns: ReadonlySet<string> = new Set([
	"ctid",
	"xmin",
	"cmin",
	"xmax",
	"cmax",
	"tableoid"
])

/** A piece of a body a query states (`canonicalPiece`). */
type Piece = (t: Transform, named: (alias: string) => boolean) => unknown

/**
 * What a body's query is keyed by beside the datums its piece reads (`outlineOf` bodyQuery): nothing more; `datum`, the
 * variable PL/pgSQL builds it over (an assignment's target); or its function's whole `frame`, for a query over a datum
 * PL/pgSQL numbers as its parse meets it (a CASE's hidden operand).
 */
type Own =
	| { readonly kind: "read" }
	| { readonly kind: "datum"; readonly variable: string }
	| { readonly kind: "frame" }

/**
 * A trigger function's special variables, the datums PL/pgSQL's compile makes after its parameters and before FOUND, in
 * their order (REL_19_0 src/pl/plpgsql/src/pl_comp.c do_compile, its trigger arm).
 */
const triggerDatums: ReadonlyArray<string> = [
	"new",
	"old",
	"tg_name",
	"tg_when",
	"tg_level",
	"tg_op",
	"tg_relid",
	"tg_relname",
	"tg_table_name",
	"tg_table_schema",
	"tg_nargs",
	"tg_argv"
]

/** The relation a source reads by its alias alone, which is all PostgreSQL jumbles of it (`canonicalPiece`). */
const unnamed: ObjectName = { schema: "", name: "" }

/**
 * A piece of a body with every literal canonical (`canonicalLiteral`), every relation it reads by its alias alone where
 * that is all its jumble holds of it (`unnamed`), and what it reads of its frame, over every expression and FROM source
 * the Transform meets, a sub-query's included. PostgreSQL jumbles a relation by its alias (parsenodes.h RangeTblEntry
 * `eref`) and each column of it by its attribute number (primnodes.h Var `varattno`, its type ignored): so a relation of
 * which the piece reads no column, or only system columns (`systemColumns`), is its alias alone. A relation read under an alias the piece gives two relations, or
 * with a column of no alias anywhere in the piece, keeps its name. `piece` reads whether a DELETE's own alias is named,
 * to unname its target.
 */
const canonicalPiece = <A>(
	piece: (t: Transform, named: (alias: string) => boolean) => A,
	datumName: (variable: string) => string
): { readonly value: A; readonly reads: FrameReads } => {
	const columns = new Map<string, Set<string>>()
	const tables = new Map<string, Set<string>>()
	let unqualified = false
	const collect = (map: Map<string, Set<string>>, key: string, value: string): void => {
		const known = map.get(key)
		if (known === undefined) {
			map.set(key, new Set([value]))
		} else {
			known.add(value)
		}
	}
	piece(
		new Transform({
			...identityHooks,
			expr: (e) => {
				if (e.kind === "column" && !systemColumns.has(e.column)) {
					if (e.table === undefined) {
						unqualified = true
					} else {
						collect(columns, e.table, e.column)
					}
				}
				return e
			},
			fromSource: (source) => {
				if (source.kind === "table") {
					collect(tables, source.alias, printObjectName(source.table))
				}
				return source
			}
		}),
		() => true
	)
	/** Whether the piece names a column of `alias`, every alias where it names a column of none. */
	const isNamed = (alias: string): boolean => unqualified || columns.has(alias)
	const reads: FrameReads = { variable: false, row: false, field: false, datums: new Set() }
	const t = new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "literal") {
				return { ...e, value: canonicalLiteral(e.value) }
			}
			reads.variable ||=
				e.kind === "plVar" || e.kind === "param" || e.kind === "plSpecial" || e.kind === "field"
			reads.field ||= e.kind === "field"
			if (e.kind === "plVar" || e.kind === "plSpecial") {
				reads.datums.add(e.name)
			}
			if (e.kind === "plVar") {
				return { ...e, name: datumName(e.name) }
			}
			reads.row ||=
				(e.kind === "plSpecial" && (e.name === "NEW" || e.name === "OLD")) ||
				(e.kind === "field" && e.record.kind === "plSpecial")
			return e
		},
		fromSource: (source) => {
			reads.row ||= source.kind === "transition" && isNamed(source.alias)
			return source.kind === "table" && !isNamed(source.alias)
				? { ...source, table: unnamed }
				: source
		}
	})
	return { value: piece(t, isNamed), reads }
}

/** A data-modifying statement with its target unnamed where it is a DELETE no column of whose alias its piece names. */
const unnamedTarget = (
	s: Insert | Update | Delete | Merge,
	named: (alias: string) => boolean
): Insert | Update | Delete | Merge =>
	s.kind === "delete" && !named(s.alias) ? { ...s, table: unnamed } : s

/** A trigger event's kind as TG_OP spells it. */
const tgOp: { readonly [K in PlannedEventKind]: string } = {
	insert: "INSERT",
	update: "UPDATE",
	delete: "DELETE",
	truncate: "TRUNCATE"
}

/**
 * How a body runs (see the header): as a trigger fired by `event` on `table` when it `fires`, or as a call, where no
 * event decides its tests of TG_OP, no firing its tests of pg_trigger_depth(), and no row of a relation is the
 * trigger's.
 */
type Runner =
	| {
			readonly kind: "trigger"
			readonly event: PlannedEventKind
			readonly table: string
			readonly fires: PlannedTrigger["fires"]
	  }
	| { readonly kind: "call" }

/**
 * Whether an IF condition holds of a body run by `runner`: true or false where a trigger runs it and it compares TG_OP
 * with a text literal; false where a trigger deferred to COMMIT runs it and it tests `pg_trigger_depth() > 1`, as a
 * deferred trigger a call's COMMIT fires runs at depth 1 (trigger.c AfterTriggerFireDeferred, outside every statement:
 * a served call sets no deferred trigger IMMEDIATE but a named deferrable foreign key, so the rule judge's arm fires
 * at COMMIT; physical/ddl/rules.ts judgeRun's nested branch runs only under a standing SET CONSTRAINTS ALL IMMEDIATE,
 * which no call the graph counts sends); none where neither decides it or a call runs it.
 */
const decided = (condition: Expr, runner: Runner): boolean | undefined => {
	if (runner.kind === "call" || condition.kind !== "binary") {
		return undefined
	}
	if (
		condition.op === "=" &&
		condition.left.kind === "plSpecial" &&
		condition.left.name === "TG_OP" &&
		condition.right.kind === "literal" &&
		condition.right.value.kind === "text"
	) {
		return condition.right.value.value === tgOp[runner.event]
	}
	if (
		runner.fires === "deferred" &&
		condition.op === ">" &&
		condition.left.kind === "call" &&
		condition.left.fn.kind === "builtin" &&
		condition.left.fn.name === "pg_trigger_depth" &&
		condition.right.kind === "literal" &&
		condition.right.value.kind === "int" &&
		condition.right.value.value === 1n
	) {
		return false
	}
	return undefined
}

/** A body's or a constant's walk: its steps in the order it runs them (PlannedReach), its queries' identities not yet
 * numbered. */
interface Walked {
	readonly steps: ReadonlyArray<WalkedStep>
}

/** A step walked (PlannedStep): a run's queries by their identities, a guarded branch's walk, a refusal's arm's. */
type WalkedStep =
	| {
			readonly kind: "run"
			readonly identities: ReadonlyArray<string>
			readonly sites: ReadonlyArray<number>
			readonly reach: Reach
	  }
	| { readonly kind: "guarded"; readonly when: PlannedHolds; readonly walked: Walked }
	| {
			readonly kind: "loop"
			readonly head: Extract<WalkedStep, { readonly kind: "run" }>
			readonly walked: Walked
	  }
	| {
			readonly kind: "refusal"
			readonly walked: Walked
			readonly raises: NonEmptyReadonlyArray<RaiseIdentity>
	  }

/** A walk of one run of no PL/pgSQL expression: `identities` and `reach` alone. */
const unguarded = (identities: ReadonlyArray<string>, reach: Reach): Walked => ({
	steps: [{ kind: "run", identities, sites: [], reach }]
})

/** One query's identity: its parts' canonical text's digest. */
const identityOf = (parts: ReadonlyArray<unknown>): string => sha256Hex(canonicalTextOf(parts))

/**
 * A query a PL/pgSQL body plans, made canonical once (`canonicalPiece`): the parts of its identity but the relation of
 * a trigger its body runs for, whether it reads a row of that relation, and its identity on each relation, each written
 * once, one on every relation where it reads no row.
 */
class BodyQuery {
	readonly #parts: ReadonlyArray<unknown>
	readonly #value: unknown
	readonly #row: boolean
	/** Its identity where it reads no row of a trigger's relation, or a call runs it: one on every relation. */
	readonly #unrowed = new Lazy<string>()
	/** Its identity on each relation a trigger that runs it is on, where it reads a row of it. */
	readonly #rowed = new Map<string, string>()

	constructor(parts: ReadonlyArray<unknown>, value: unknown, row: boolean) {
		this.#parts = parts
		this.#value = value
		this.#row = row
	}

	/** Its identity where `runner` runs its body (see the header). */
	identity(runner: Runner): string {
		if (!this.#row || runner.kind === "call") {
			return this.#unrowed.read(() => identityOf([...this.#parts, this.#value]))
		}
		const known = this.#rowed.get(runner.table)
		if (known !== undefined) {
			return known
		}
		const made = identityOf([...this.#parts, ["row", runner.table], this.#value])
		this.#rowed.set(runner.table, made)
		return made
	}
}

/**
 * A run of a body's statements no IF parts: the queries they plan, the RAISE that ends it where one does, and what they
 * reach. A run holds at most one statement that calls or writes, its last (PlannedStep `run`).
 */
interface Run {
	readonly kind: "run"
	readonly queries: ReadonlyArray<BodyQuery>
	/** How it ends: on to what follows it, or in a RAISE (RunRaise), past which nothing of its list runs. */
	readonly end: { readonly kind: "continues" } | ({ readonly kind: "raises" } & RunRaise)
	readonly reach: Reach
	/** The expressions it plans, by their numbers in their body (`outlineOf` siteOf), a RAISE's options apart. */
	readonly sites: ReadonlyArray<number>
}

/** A RAISE a run ends in (Run `raise`): its options' queries, every option's site, what they reach, and what a refusal
 * reports of it (RaiseIdentity). */
interface RunRaise {
	readonly queries: ReadonlyArray<BodyQuery>
	readonly sites: ReadonlyArray<number>
	readonly reach: Reach
	readonly identity: RaiseIdentity
}

/** An IF of a body: each branch's condition, the run of its condition's query (conditionRun) and its body; its ELSE. */
interface Branching {
	readonly kind: "if"
	readonly branches: ReadonlyArray<{
		readonly condition: Expr
		readonly conditionRun: Run
		readonly body: Outline
	}>
	readonly else: Outline
}

/**
 * An IF whose every condition is a test of the judge's deltas (`holdsOf`): each branch's test, the run of its
 * condition's query (conditionRun) and its body; its ELSE.
 */
interface DeltasBranching {
	readonly kind: "deltas"
	readonly branches: ReadonlyArray<{
		readonly holds: PlannedHolds
		readonly conditionRun: Run
		readonly body: Outline
	}>
	readonly else: Outline
}

/**
 * The firing a capture's test of its transaction's armed nonce decides (PlannedHolds `firing`): `num_nonnulls(x) = 0`
 * of the nonce, which only the first finds, every later one finding the nonce the first set; none for any other test.
 */
const firingOf = (
	condition: Extract<Expr, { readonly kind: "binary" }>,
	capture: PlannedJudge["capture"]
): PlannedHolds | undefined => {
	const tested = condition.left
	if (
		tested.kind !== "call" ||
		tested.fn.kind !== "builtin" ||
		tested.fn.name !== "num_nonnulls" ||
		condition.op !== "=" ||
		condition.right.kind !== "literal" ||
		condition.right.value.kind !== "int" ||
		condition.right.value.value !== 0n
	) {
		return undefined
	}
	const [x] = tested.args
	return x?.kind === "plVar" && x.name === capture.armed
		? {
				kind: "and",
				of: [
					{ kind: "firing", atLeast: 1 },
					{ kind: "not", of: { kind: "firing", atLeast: 2 } }
				]
			}
		: undefined
}

/** The key a delta array's type is known by (PlannedDelta `type`): its element type's schema and name; none for a type
 * of no array or no name. */
export const deltaTypeKey = (type: TypeRef): string | undefined =>
	type.kind === "named" && type.array ? `${type.schema}.${type.name}` : undefined

/**
 * The test of the judge's deltas `condition` is (PlannedHolds), where every variable it tests is a delta array of
 * `deltas`, by its name: `cardinality(<array>) > 0` (physical/ddl/deltas.ts holdsRows), and AND, OR and NOT of such
 * tests; none for any other condition.
 */
/**
 * Which of the judge's functions a body is, as its tests are decided (`holdsOf`): a rule capture's, whose test of its
 * armed nonce its firing decides; a part's, which reads its deltas netted and tests a table's tag among the
 * transaction's in the variable `tags`, each tag the table of `tagged`; any other's, the judge's among them, whose loops
 * over the walked tags dispatch by `variable` (`dispatchedAt`), each tag walked where `walked` holds of it: a side of
 * its table holds rows, so its capture logged one.
 */
type Within =
	| { readonly kind: "capture"; readonly capture: PlannedJudge["capture"] }
	| { readonly kind: "part"; readonly tags: string; readonly tagged: ReadonlyMap<bigint, string> }
	| {
			readonly kind: "other"
			readonly variable: string
			readonly walked: ReadonlyMap<bigint, PlannedHolds>
	  }

const holdsOf = (
	condition: Expr,
	deltas: ReadonlyMap<string, PlannedDelta>,
	within: Within
): PlannedHolds | undefined => {
	if (condition.kind === "and" || condition.kind === "or") {
		const of = condition.args.map((a) => holdsOf(a, deltas, within))
		return of.every((h) => h !== undefined) ? { kind: condition.kind, of } : undefined
	}
	if (condition.kind === "not") {
		const of = holdsOf(condition.expr, deltas, within)
		return of === undefined ? undefined : { kind: "not", of }
	}
	if (
		within.kind === "part" &&
		condition.kind === "equalsAny" &&
		condition.expr.kind === "literal" &&
		condition.expr.value.kind === "int" &&
		condition.array.kind === "plVar" &&
		condition.array.name === within.tags
	) {
		const table = within.tagged.get(condition.expr.value.value)
		return table === undefined ? undefined : { kind: "written", table }
	}
	if (condition.kind !== "binary") {
		return undefined
	}
	const placed = within.kind === "capture" ? firingOf(condition, within.capture) : undefined
	if (placed !== undefined) {
		return placed
	}
	const counted = condition.left
	if (
		condition.op !== ">" ||
		condition.right.kind !== "literal" ||
		condition.right.value.kind !== "int" ||
		condition.right.value.value !== 0n ||
		counted.kind !== "call" ||
		counted.fn.kind !== "builtin" ||
		counted.fn.name !== "cardinality"
	) {
		return undefined
	}
	const [array] = counted.args
	const delta = array?.kind === "plVar" ? deltas.get(array.name) : undefined
	return delta === undefined
		? undefined
		: { kind: within.kind === "part" ? "standing" : "rows", table: delta.table, side: delta.side }
}

/**
 * A PL/pgSQL body as its walks meet it (`outlineOf`): its runs and its IFs in its order, so the walk of each event a
 * trigger of it fires for chooses the runs it meets (`walkOutline`), every query of them canonical already.
 */
type Outline = ReadonlyArray<Run | Branching | DeltasBranching | Loop>

/**
 * A loop over a query's rows (a FOR over a query): the run of its query (`head`), whose execution runs until its last
 * row has run its body, so pg_stat_statements counts it only as the loop ends (pg_stat_statements.c pgss_ExecutorEnd);
 * and its body's outline, run for each row, none or more; a judge's loop over its walked tags, each tag's body a
 * branch guarded by its tag's walk (`dispatchedAt`).
 */
interface Loop {
	readonly kind: "loop"
	readonly head: Run
	readonly body: Outline
}

/** The tag a judge's loop over the walked tags runs a body at (`dispatchedAt`), or "undispatched" outside such a loop. */
type Dispatch = bigint | "undispatched"

/** Whether a RETURN of `value` plans an expression: none of one variable (pl_gram.y make_return_stmt `retvarno`). */
const returnPlans = (value: Expr): boolean => value.kind !== "plVar" && value.kind !== "plSpecial"

/**
 * The outline of PL/pgSQL function `fn`'s printed body (`Outline`): every query it may plan (see the header), each made
 * canonical once, a CASE's numbered by its place among the body's CASEs, as PostgreSQL numbers the variable it holds
 * the operand in, in the order it parses the body (pl_gram.y make_case `__Case__Variable_%d__`), whatever event a
 * trigger runs the body for.
 */
const outlineOf = (
	fn: PlFunction,
	deltas: ReadonlyMap<string, PlannedDelta>,
	within: Within
): Outline => {
	const printed = printedFunction(fn)
	/** Each of its parameters and variables that holds a judge's delta array, by its name (PlannedDelta). */
	const deltaVariables = new Map(
		[
			...printed.params.map((p) => [p.name, p.type] as const),
			...printed.body.declare.map((d) => [d.name, d.type] as const)
		].flatMap(([name, type]) => {
			const key = deltaTypeKey(type)
			const delta = key === undefined ? undefined : deltas.get(key)
			return delta === undefined ? [] : [[name, delta] as const]
		})
	)
	const frame = [
		printed.returns === "trigger",
		printed.params.map((p) => p.type),
		printed.body.declare.map((d) => [d.name, d.type])
	]
	/**
	 * Each named datum of the function by its datum number, as PL/pgSQL's compile numbers them (REL_19_0
	 * src/pl/plpgsql/src/pl_comp.c do_compile): its parameters, a trigger's special variables, FOUND, then its
	 * declarations in order. A query reads a variable as a PARAM_EXTERN Param numbered by its datum (pl_exec.c
	 * plpgsql_param_ref), which PostgreSQL jumbles by that number and its type (primnodes.h Param), never its name.
	 */
	const datums = new Map<string, { readonly dno: number; readonly type: unknown }>(
		[
			...printed.params.map((p) => [p.name, p.type] as const),
			...(printed.returns === "trigger"
				? triggerDatums.map((name): readonly [string, unknown] => [name, ["special", name]])
				: []),
			["found", ["special", "found"]] as const,
			...printed.body.declare.map((d) => [d.name, d.type] as const)
		].map(([name, type], dno) => [name.toLowerCase(), { dno, type }] as const)
	)
	/** A datum's name in a canonical piece: its number, as PostgreSQL jumbles it; a name no datum holds, itself. */
	const datumName = (variable: string): string => {
		const datum = datums.get(variable.toLowerCase())
		return datum === undefined ? variable : `$${String(datum.dno + 1)}`
	}
	let cases = 0
	/**
	 * Each expression of the body PL/pgSQL plans, by the node it plans from (a statement, or a condition, a CASE's WHEN):
	 * its number in the body, the same however many outlines meet it, a loop's body outlined once a tag among them.
	 */
	const numbered = new Map<object, number>()
	const siteOf = (node: object): number => {
		const known = numbered.get(node)
		if (known !== undefined) {
			return known
		}
		numbered.set(node, numbered.size)
		return numbered.size - 1
	}
	/**
	 * One query the body plans: its kind and its piece, canonical, keyed by each datum it reads, its number and its type,
	 * and by `own`, the datum PL/pgSQL builds it over where it is one (an assignment's target), as PostgreSQL jumbles
	 * each (primnodes.h Param), so two functions' alike statements over alike datums are one query. A piece that reads a
	 * record's field, or a CASE's hidden operand, whose datums PL/pgSQL numbers as its parse meets them, is keyed by the
	 * function's whole frame.
	 */
	const bodyQuery = (kind: string, piece: Piece, own: Own): BodyQuery => {
		const { value, reads } = canonicalPiece(piece, datumName)
		const read = [...reads.datums, ...(own.kind === "datum" ? [own.variable] : [])]
		const keyed =
			own.kind === "frame" || reads.field
				? [["frame", frame]]
				: reads.variable || read.length > 0
					? [
							[
								"datums",
								[...new Set(read.map((v) => v.toLowerCase()))]
									.map((v): readonly [string, unknown] => [datumName(v), datums.get(v)?.type ?? v])
									.toSorted(([a], [b]) => compareStrings(a, b))
							]
						]
					: []
		return new BodyQuery(["plpgsql", kind, ...keyed], value, reads.row)
	}
	/** The outline of statements `list`: each of its IFs, and each run of the statements between them. */
	/**
	 * The tag a judge's loop over the walked tags runs its body at, which decides each of its `<variable> < <n>` tests
	 * (rules.ts dispatched), or "undispatched" outside such a loop.
	 */
	const dispatchedAt = (condition: Expr, tag: Dispatch): boolean | undefined =>
		tag !== "undispatched" &&
		within.kind === "other" &&
		condition.kind === "binary" &&
		condition.op === "<" &&
		condition.left.kind === "plVar" &&
		condition.left.name === within.variable &&
		condition.right.kind === "literal" &&
		condition.right.value.kind === "int"
			? tag < condition.right.value.value
			: undefined
	const outline = (list: ReadonlyArray<PlStatement>, dispatchTag: Dispatch): Outline => {
		const steps: Array<Run | Branching | DeltasBranching | Loop> = []
		let queries: Array<BodyQuery> = []
		let reach = new ReachOf()
		let sites: Array<number> = []
		/** The RAISE the list met, past which none of its statements runs, and so none is outlined. */
		let raised: Run["end"] = { kind: "continues" }
		/** Whether the run that ends in `raised` is pushed, past which the list holds no run. */
		let closed = false
		/** The run of the statements met since the last IF or the last statement, ended. */
		const ended = (): void => {
			if (closed) {
				return
			}
			steps.push({ kind: "run", queries, end: raised, reach: reach.reach(), sites })
			closed = raised.kind === "raises"
			queries = []
			reach = new ReachOf()
			sites = []
		}
		/** An expression the run plans, PL/pgSQL's of `node` (siteOf). */
		const plans = (node: object): void => {
			sites.push(siteOf(node))
		}
		/** One query the body plans, under the frame where its piece reads a variable. */
		const query = (
			kind: string,
			piece: (t: Transform, named: (alias: string) => boolean) => unknown
		): void => {
			queries.push(bodyQuery(kind, piece, { kind: "read" }))
		}
		/**
		 * One query PL/pgSQL builds over a datum of its own, `own`, keyed by it whatever its piece reads: an assignment's,
		 * to its target; a CASE's test of its hidden operand, under the frame (`bodyQuery`).
		 */
		const ownQuery = (kind: string, own: Own, piece: Piece): void => {
			queries.push(bodyQuery(kind, piece, own))
		}
		/** Each statement of `each` in turn, each its own run, so a run's call or write is its last (Run). */
		const statements = (each: ReadonlyArray<PlStatement>): void => {
			for (const s of each) {
				if (raised.kind === "raises") {
					return
				}
				statement(s)
				ended()
			}
		}
		const statement = (s: PlStatement): void => {
			switch (s.kind) {
				case "if": {
					const [only, ...more] = s.branches
					const taken = more.length > 0 ? undefined : dispatchedAt(only.condition, dispatchTag)
					if (taken !== undefined) {
						if (executed(only.condition)) {
							query("expr", (t) => t.expr(only.condition))
						}
						plans(only.condition)
						reach.expr(only.condition)
						return statements(taken ? only.body : s.else)
					}
					ended()
					const branches = s.branches.map((branch) => ({
						condition: branch.condition,
						conditionRun: {
							kind: "run" as const,
							queries: executed(branch.condition)
								? [bodyQuery("expr", (t) => t.expr(branch.condition), { kind: "read" })]
								: [],
							end: { kind: "continues" } as const,
							reach: new ReachOf().expr(branch.condition).reach(),
							sites: [siteOf(branch.condition)]
						},
						body: outline(branch.body, dispatchTag)
					}))
					const tested = branches.flatMap(({ condition, conditionRun, body }) => {
						const holds = holdsOf(condition, deltaVariables, within)
						return holds === undefined ? [] : [{ holds, conditionRun, body }]
					})
					const otherwise = outline(s.else, dispatchTag)
					steps.push(
						tested.length === branches.length
							? { kind: "deltas", branches: tested, else: otherwise }
							: { kind: "if", branches, else: otherwise }
					)
					return
				}
				case "assign":
					if (executed(s.value)) {
						ownQuery("assign", { kind: "datum", variable: s.target }, (t) => t.expr(s.value))
					}
					plans(s)
					reach.expr(s.value)
					return
				case "return":
					if (executed(s.value)) {
						query("expr", (t) => t.expr(s.value))
					}
					if (returnPlans(s.value)) {
						plans(s)
					}
					reach.expr(s.value)
					return
				case "forQuery": {
					ended()
					query("select", (t) => t.setQuery(s.query))
					plans(s)
					reach.setQuery(s.query)
					const head: Run = { kind: "run", queries, end: { kind: "continues" }, reach: reach.reach(), sites }
					queries = []
					reach = new ReachOf()
					sites = []
					steps.push({
						kind: "loop",
						head,
						body:
							within.kind !== "other" || s.variables[0] !== within.variable
								? outline(s.body, dispatchTag)
								: [...within.walked].map(
										([tag, holds]): DeltasBranching => ({
											kind: "deltas",
											branches: [
												{
													holds,
													conditionRun: {
														kind: "run",
														queries: [],
														end: { kind: "continues" },
														reach: new ReachOf().reach(),
														sites: []
													},
													body: outline(s.body, tag)
												}
											],
											else: []
										})
									)
					})
					return
				}
				case "forRange":
					for (const bound of [s.from, s.to]) {
						if (executed(bound)) {
							query("expr", (t) => t.expr(bound))
						}
						plans(bound)
						reach.expr(bound)
					}
					return statements(s.body)
				case "perform":
					query("perform", (t) => t.core(s.query))
					plans(s)
					reach.perform(s.query)
					return
				case "modify":
					query("dml", (t, named) => unnamedTarget(t.modified(s.statement), named))
					plans(s)
					reach.dml(s.statement)
					return
				case "returnQuery":
					query("select", (t) => t.select(s.query))
					plans(s)
					reach.query(s.query)
					return
				case "setConstraints":
					plans(s)
					return
				case "whenFound": {
					/** PERFORM <probe>; IF FOUND THEN <body> END IF (sql/print.ts): the probe and the test of FOUND, each an
					 * expression PL/pgSQL plans, the body run where the probe found a row. */
					query("found probe", (t) => t.select(s.query))
					plans(s)
					reach.query(s.query)
					ended()
					steps.push({
						kind: "if",
						branches: [
							{
								condition: { kind: "plVar", name: "found" },
								conditionRun: {
									kind: "run",
									queries: [],
									end: { kind: "continues" },
									reach: new ReachOf().reach(),
									sites: [siteOf(s.body)]
								},
								body: outline(s.body, dispatchTag)
							}
						],
						else: []
					})
					return
				}
				case "wholeReads":
					return statements(s.body)
				case "case": {
					const at = cases
					cases += 1
					if (executed(s.operand)) {
						query("expr", (t) => t.expr(s.operand))
					}
					plans(s)
					reach.expr(s.operand)
					for (const when of s.whens) {
						plans(when)
						if (executed(s.operand) || when.values.some(executed)) {
							ownQuery(`case ${String(at)} when`, { kind: "frame" }, (t) => [
								t.expr(s.operand),
								when.values.map((v) => t.expr(v))
							])
						}
						for (const v of when.values) {
							reach.expr(v)
						}
						statements(when.body)
					}
					return
				}
				case "raise": {
					const options = new ReachOf()
					for (const option of s.using) {
						options.expr(option.value)
					}
					const constraint = s.using.find((o) => o.option === "CONSTRAINT")?.value
					raised = {
						kind: "raises",
						queries: s.using.flatMap((option) =>
							executed(option.value)
								? [bodyQuery("expr", (t) => t.expr(option.value), { kind: "read" })]
								: []
						),
						sites: s.using.map(siteOf),
						reach: options.reach(),
						identity: {
							function: printObjectName(fn.name),
							message: s.message,
							constraint:
								constraint === undefined
									? { kind: "unnamed" }
									: constraint.kind === "literal" && constraint.value.kind === "text"
										? { kind: "named", name: constraint.value.value }
										: { kind: "given" }
						}
					}
					return
				}
				case "into": {
					const into = s.statement
					plans(s)
					if (into.kind === "select") {
						query("select into", (t) => t.select(into))
						reach.query(into)
					} else {
						query("dml into", (t, named) => unnamedTarget(t.modified(into), named))
						reach.dml(into)
					}
					return
				}
			}
		}
		statements(list)
		ended()
		return steps
	}
	return outline(printed.body.body, "undispatched")
}

/**
 * Whether an outline, entered, reaches a RAISE whatever it meets: a run of it ends in one, or an IF of it every branch
 * and the ELSE of which does. A call that succeeds never enters such an outline (PlannedRaise).
 */
const refuses = (outline: Outline): boolean =>
	outline.some((step) => {
		switch (step.kind) {
			case "run":
				return step.end.kind === "raises"
			case "if":
			case "deltas":
				return step.branches.every((b) => refuses(b.body)) && refuses(step.else)
			case "loop":
				return false
		}
	})

/** Every RAISE an outline may end in, by what a refusal reports of it (RaiseIdentity), in its order. */
const raisesOf = (outline: Outline): ReadonlyArray<RaiseIdentity> =>
	outline.flatMap((step) => {
		switch (step.kind) {
			case "run":
				return step.end.kind === "raises" ? [step.end.identity] : []
			case "if":
			case "deltas":
				return [...step.branches.flatMap((b) => raisesOf(b.body)), ...raisesOf(step.else)]
			case "loop":
				return raisesOf(step.body)
		}
	})

/** Whether a run walks to nothing: no query, no site and no reach, a statement's that plans none. */
const emptyRun = (identities: ReadonlyArray<string>, sites: ReadonlyArray<number>, reach: Reach): boolean =>
	identities.length === 0 &&
	sites.length === 0 &&
	reach.calls.size === 0 &&
	reach.relations.size === 0 &&
	reach.types.size === 0 &&
	reach.writes.length === 0 &&
	reach.scans.length === 0 &&
	reach.arbiters.size === 0

/**
 * The walk of an outlined body as a trigger fired by `event` on `table` runs it, or as a call runs it where `event` is
 * none (see the header), its steps in the body's order (Walked): every run it meets, a RAISE's options a run after the
 * run the RAISE ends; an IF's branches tested in turn, the body of each the event does not decide against, until one
 * the event decides holds, and its ELSE where none does; a branch only the data decides guarded as the data's
 * (PlannedHolds `data`); each branch that refuses (`refuses`) a refusal of its own, entered by no call that succeeds.
 */
const walkOutline = (outline: Outline, runner: Runner, dataBody: string): Walked => {
	const steps: Array<WalkedStep> = []
	/** A run met: its own step, and its RAISE's options', where it ends in one. */
	const ran = (run: Run): void => {
		const identities = run.queries.map((q) => q.identity(runner))
		if (!emptyRun(identities, run.sites, run.reach)) {
			steps.push({ kind: "run", identities, sites: run.sites, reach: run.reach })
		}
		if (run.end.kind === "raises") {
			steps.push({
				kind: "run",
				identities: run.end.queries.map((q) => q.identity(runner)),
				sites: run.end.sites,
				reach: run.end.reach
			})
		}
	}
	/**
	 * An ELSIF's condition, tested only where every condition before it failed: run where nothing guards it (`when`
	 * none), the first branch's or one after conditions the runner decided false, else guarded by those conditions'
	 * failing, their deltas' negation or the data's (PlannedHolds `data`).
	 */
	const tested = (conditionRun: Run, when: PlannedHolds | undefined): void => {
		if (when === undefined) {
			return ran(conditionRun)
		}
		const identities = conditionRun.queries.map((q) => q.identity(runner))
		if (!emptyRun(identities, conditionRun.sites, conditionRun.reach)) {
			steps.push({
				kind: "guarded",
				when,
				walked: { steps: [{ kind: "run", identities, sites: conditionRun.sites, reach: conditionRun.reach }] }
			})
		}
	}
	/** A branch the walk may enter: a refusal where it refuses, else walked as `enter` walks it. */
	const branch = (body: Outline, enter: (body: Outline) => void): void => {
		const [raise, ...more] = raisesOf(body)
		if (raise !== undefined && refuses(body)) {
			steps.push({ kind: "refusal", walked: walkOutline(body, runner, dataBody), raises: [raise, ...more] })
			return
		}
		enter(body)
	}
	const walk = (outline: Outline): void => {
		for (const step of outline) {
			switch (step.kind) {
				case "run":
					ran(step)
					break
				case "if":
					branching(step)
					break
				case "deltas":
					decidedByDeltas(step)
					break
				case "loop":
					steps.push({
						kind: "loop",
						head: {
							kind: "run",
							identities: step.head.queries.map((q) => q.identity(runner)),
							sites: step.head.sites,
							reach: step.head.reach
						},
						walked: walkOutline(step.body, runner, dataBody)
					})
					break
			}
		}
	}
	/**
	 * An IF whose every condition tests the judge's deltas (`holdsOf`): each branch's body guarded by its condition and
	 * the negation of every condition before it, the ELSE by the negation of them all, so a call takes the bodies whose
	 * guard its writes may make hold (PlannedStep `guarded`); a branch that refuses a refusal of the IF's walk.
	 */
	const decidedByDeltas = (step: DeltasBranching): void => {
		const negated: Array<PlannedHolds> = []
		for (const b of step.branches) {
			tested(b.conditionRun, negated.length === 0 ? undefined : { kind: "and", of: [...negated] })
			const when: PlannedHolds = { kind: "and", of: [...negated, b.holds] }
			branch(b.body, (body) => {
				steps.push({ kind: "guarded", when, walked: walkOutline(body, runner, dataBody) })
			})
			negated.push({ kind: "not", of: b.holds })
		}
		const otherwise: PlannedHolds = { kind: "and", of: negated }
		branch(step.else, (body) => {
			steps.push({ kind: "guarded", when: otherwise, walked: walkOutline(body, runner, dataBody) })
		})
	}
	/**
	 * An IF the runner decides branch by branch (`decided`): each branch it may take walked, until one it takes; the
	 * ELSE where it takes none. A branch it cannot decide is the data's (PlannedHolds `data`), guarded so a bound's walk
	 * takes it and a walk of a call as it ran meets it undecided, never as though it ran.
	 */
	const branching = (step: Branching): void => {
		/** A branch only the data decides, guarded as the data's where it reaches anything: an empty one, an IF's ELSE of
		 * no statement, is the same taken or not. */
		const undecided = (body: Outline): void => {
			const walked = walkOutline(body, runner, dataBody)
			if (walked.steps.length > 0) {
				steps.push({ kind: "guarded", when: { kind: "data", body: dataBody }, walked })
			}
		}
		let open = false
		for (const b of step.branches) {
			tested(b.conditionRun, open ? { kind: "data", body: dataBody } : undefined)
			const holds = decided(b.condition, runner)
			open = open || holds === undefined
			if (holds !== false) {
				branch(b.body, open ? undecided : walk)
			}
			if (holds === true) {
				return
			}
		}
		branch(step.else, open ? undecided : walk)
	}
	walk(outline)
	return { steps }
}

/** Every identity a walk names, its guarded branches' and its refusals' among them. */
const identitiesOf = (walked: Walked): ReadonlyArray<string> =>
	walked.steps.flatMap((step) => {
		switch (step.kind) {
			case "run":
				return step.identities
			case "loop":
				return [...step.head.identities, ...identitiesOf(step.walked)]
			case "guarded":
			case "refusal":
				return identitiesOf(step.walked)
		}
	})

/**
 * A PL/pgSQL constant's walk: the RETURN of its body, one query under its parameters (sql/ast.ts ConstantLanguage
 * `plpgsql`), none where its body is a parameter alone, and what it reaches; an SQL constant's, its body's reach alone.
 */
const walkConstant = (c: CreateConstant): Walked => {
	const reach = new ReachOf().expr(c.body).reach()
	if (c.language === "sql" || c.body.kind === "param") {
		return unguarded([], reach)
	}
	const { value } = canonicalPiece(
		(t) => t.expr(c.body),
		(variable) => variable
	)
	return {
		steps: [
			{
				kind: "run",
				identities: [
					identityOf(["plpgsql", "expr", ["frame", [false, c.params.map((p) => p.type), []]], value])
				],
				sites: [0],
				reach
			}
		]
	}
}

/** A constant's walk and its body (walkConstant, constantBody). */
const constant = (c: CreateConstant): { readonly walked: Walked; readonly body: PlannedBody } => {
	const walked = walkConstant(c)
	return { walked, body: constantBody(c) }
}

/**
 * What a constant's first run compiles and plans (PlannedBody): a PL/pgSQL constant's body, its RETURN one expression
 * where it is no parameter alone (walkConstant); an SQL constant's statement.
 */
const constantBody = (c: CreateConstant): PlannedBody =>
	c.language === "sql" ? { kind: "planned", plans: 1 } : { kind: "plpgsql" }

/** A table as the graph reads it: its columns, its CHECKs, the foreign keys it holds, and its keys' indexes, each by
 * its name and its columns (`keys`), a PRIMARY KEY's and each UNIQUE's. */
interface TableShape {
	readonly columns: Array<ColumnDef>
	readonly checks: Array<Expr>
	readonly references: Array<ForeignKey>
	readonly keys: Array<{ readonly index: string; readonly columns: ReadonlyArray<string> }>
}

/** A trigger the installation creates, before its function's body is walked for its events. */
interface TriggerShape {
	/**
	 * Which of grizzle's triggers it is: a rule capture (sql/ast.ts CreateTransitionTrigger) or an immutability guard
	 * (CreateImmutableGuardTrigger), both fired at the end of their statement;
	 * or a constraint trigger (CreateConstraintTrigger), the rule judge's arm's among them, deferred to COMMIT.
	 */
	readonly kind: "capture" | "immutable" | "constraint"
	/** Its name on its table, which its CREATE TRIGGER gives it. */
	readonly name: string
	readonly table: string
	readonly events: ReadonlyArray<{
		readonly event: PlannedEventKind
		readonly columns: ReadonlyArray<string>
	}>
	readonly function: ObjectName
}

/** When a trigger of `kind` fires: at the end of its statement, or at COMMIT. */
const firesOf = (kind: TriggerShape["kind"]): PlannedTrigger["fires"] => {
	switch (kind) {
		case "capture":
		case "immutable":
			return "immediate"
		case "constraint":
			return "deferred"
	}
}

/** A trigger walked, its identities not yet numbered. */
interface WalkedTrigger {
	readonly event: PlannedEventKind
	readonly columns: ReadonlyArray<string>
	readonly fires: PlannedTrigger["fires"]
	readonly capture: boolean
	readonly walked: Walked
	readonly locks: ReadonlyArray<PlannedLock>
	readonly probes: boolean
	readonly unit: string
	readonly body: PlannedTrigger["body"]
	/** The pins of its function's plan (ScanPins), by which its reach's scans keep their indexes. */
	readonly pins: ScanPins
}

/**
 * The installation's tables, domains, views, policies, triggers and functions as the graph reads them off its
 * statements, each by its printed name: every statement kind named, so a new one is a decision here.
 */
class Indexed {
	readonly plFunctions = new Map<string, PlFunction>()
	readonly sqlFunctions = new Map<string, Reach>()
	readonly constants = new Map<string, { readonly walked: Walked; readonly body: PlannedBody }>()
	readonly declared = new Set<string>()
	readonly tables = new Map<string, TableShape>()
	readonly domains = new Map<string, CreateDomain>()
	/** What a role's read of each relation reaches beyond its rows: a view's query and a table's policies' filters. */
	readonly reads = new Map<string, ReachOf>()
	readonly triggers: Array<TriggerShape> = []

	/** The columns of the table of printed name `table`, none where the graph holds no shape of it. */
	columnsOf(table: string): ReadonlyArray<ColumnDef> {
		return this.tables.get(table)?.columns ?? []
	}

	shape(name: ObjectName): TableShape {
		const key = printObjectName(name)
		const known = this.tables.get(key)
		if (known !== undefined) {
			return known
		}
		const made: TableShape = { columns: [], checks: [], references: [], keys: [] }
		this.tables.set(key, made)
		return made
	}

	constraint(table: ObjectName, c: TableConstraint): void {
		switch (c.kind) {
			case "check":
				this.shape(table).checks.push(c.predicate)
				return
			case "foreignKey":
				this.shape(table).references.push(c)
				return
			case "primaryKey":
			case "unique":
				this.shape(table).keys.push({
					index: printObjectName({ schema: table.schema, name: c.name }),
					columns: c.columns.map((k) => k.column)
				})
				return
			case "exclude":
				return
		}
	}

	/** What a role's read of `name` reaches (`reads`), gathered as the statements state it. */
	read(name: ObjectName): ReachOf {
		const key = printObjectName(name)
		const known = this.reads.get(key)
		if (known !== undefined) {
			return known
		}
		const made = new ReachOf()
		this.reads.set(key, made)
		return made
	}

	statement(s: SqlStatement): void {
		switch (s.kind) {
			case "createFunction":
				if (s.language === "plpgsql") {
					this.plFunctions.set(printObjectName(s.name), s)
				} else {
					this.sqlFunctions.set(printObjectName(s.name), new ReachOf().expr(s.body).reach())
				}
				return
			case "createConstant":
				this.constants.set(printObjectName(s.name), constant(s))
				return
			case "replaceConstant":
				this.constants.set(printObjectName(s.constant.name), constant(s.constant))
				return
			case "createDeclaredFunction":
				this.declared.add(printObjectName(s.name))
				return
			case "createTable": {
				const shape = this.shape(s.table)
				for (const column of s.columns) {
					shape.columns.push(column)
				}
				for (const c of tableConstraints(s)) {
					this.constraint(s.table, c)
				}
				return
			}
			case "alterTable":
				for (const a of s.actions) {
					const column = addedColumn(a)
					if (column !== undefined) {
						this.shape(s.table).columns.push(column)
					}
					if (a.kind === "addConstraint") {
						this.constraint(s.table, a.constraint)
					}
				}
				return
			case "createStoredTable":
			case "storedTableShape":
				this.shape(s.name)
				return
			case "createJudgeMarker":
				this.shape(s.table)
				return
			case "createDomain":
				this.domains.set(printObjectName(s.name), s)
				return
			case "createView":
				this.read(s.name).setQuery(s.query)
				return
			case "createPolicy":
				for (const filter of policyFilters(s.admits)) {
					this.read(s.table).expr(filter)
				}
				return
			case "createTransitionTrigger":
				this.triggers.push({
					kind: "capture",
					name: s.name,
					table: printObjectName(s.table),
					events: [{ event: s.event, columns: [] }],
					function: s.function
				})
				return
			case "createConstraintTrigger":
				this.triggers.push({
					kind: "constraint",
					name: s.name,
					table: printObjectName(s.table),
					events: s.events.map((e) =>
						e.kind === "update"
							? { event: "update", columns: e.columns }
							: { event: e.kind, columns: [] }
					),
					function: s.function
				})
				return
			case "createImmutableGuardTrigger":
				this.triggers.push({
					kind: "immutable",
					name: s.name,
					table: printObjectName(s.table),
					events:
						s.on === "rows"
							? [
									{ event: "update", columns: [] },
									{ event: "delete", columns: [] }
								]
							: [{ event: "truncate", columns: [] }],
					function: s.function
				})
				return
			case "select":
			case "insert":
			case "update":
			case "delete":
			case "merge":
			case "createSchema":
			case "rename":
			case "renameColumn":
			case "renameConstraint":
			case "alterDomain":
			case "createIndex":
			case "dropIndex":
			case "dropPolicy":
			case "drop":
			case "dropFunction":
			case "dropTrigger":
			case "handOverFunction":
			case "createRowType":
			case "alterRowType":
			case "revokeConnect":
			case "adoptRole":
			case "endHolders":
			case "packConstant":
			case "stubConstant":
			case "createPublication":
			case "dropPublication":
			case "alterPublication":
			case "createSecret":
			case "guardBracket":
			case "swapCaptures":
			case "createRole":
			case "alterRole":
			case "grantRole":
			case "revokeRole":
			case "grant":
			case "revoke":
			case "grantColumns":
			case "alterDefaultPrivileges":
			case "createExtension":
			case "lockTable":
			case "comment":
			case "begin":
			case "commit":
			case "rollback":
			case "setConstraintsImmediate":
			case "fillStored":
				return
		}
	}
}

/**
 * The columns of a table of columns `shaped` (Indexed `columnsOf`) whose assignment can change one of `columns`: each,
 * and every column a generated one reads.
 */
const assignedThrough = (
	shaped: ReadonlyArray<ColumnDef>,
	columns: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const out = new Set(columns)
	for (const c of shaped) {
		if (columns.includes(c.name)) {
			for (const read of generationColumns(c.generated)) {
				out.add(read)
			}
		}
	}
	return [...out].toSorted(compareStrings)
}

/**
 * The index a foreign key's check of a referencing row probes of the referenced table `parent`, its key over
 * `columns` (PlannedLock): the one key of `parent` over exactly those columns, the unique index PostgreSQL records as
 * the constraint's (pg_constraint `conindid`, tablecmds.c transformFkeyCheckAttrs); every index where the graph holds no
 * one such key.
 */
const keyIndex = (parent: TableShape | undefined, columns: ReadonlyArray<string>): IndexDemand => {
	const keys = (parent?.keys ?? []).filter(
		(k) => k.columns.length === columns.length && k.columns.every((c) => columns.includes(c))
	)
	const [only, ...more] = keys
	return only === undefined || more.length > 0
		? allIndexes
		: { kind: "some", indexes: [only.index] }
}

/**
 * The referential actions PostgreSQL fires for foreign key `fk` of the table `child`, each on the table it fires on
 * (see the header): the check of a written referencing row, a PERIOD key's alone, and the NO ACTION check of a removed
 * or re-keyed referenced row, each with its queries' identities and what it keeps locked of the other end (PlannedTrigger
 * `locks`), the referenced table's key `parentShape` holds probed by the check of a key with no PERIOD.
 */
const referenceTriggers = (
	child: string,
	childShape: TableShape,
	fk: ForeignKey,
	parentShape: TableShape | undefined
): ReadonlyArray<{ readonly table: string; readonly trigger: WalkedTrigger }> => {
	const parent = printObjectName(fk.references)
	const fkColumns = fk.columns.map((c) => c.column)
	const pkColumns = fk.referencedColumns.map((c) => c.column)
	const sides = [child, fkColumns, parent, pkColumns]
	const temporal = fk.columns.some((c) => c.period)
	const fires = fk.deferrable === "INITIALLY DEFERRED" ? "deferred" : "immediate"
	const plain = (identities: ReadonlyArray<string>): Walked =>
		unguarded(identities, {
			calls: new Set(),
			relations: new Set(),
			types: new Set(),
			writes: [],
			scans: [],
			arbiters: new Set()
		})
	const check = plain(temporal ? [identityOf(["ri", "check", ...sides])] : [])
	/** The constraint, by which ri_triggers.c caches its queries' plans (ri_query_cache), whatever event fires them. */
	const unit = `${child} ${quoteIdent(fk.name)}`
	const noAction = plain(
		temporal
			? [identityOf(["ri", "noAction period", ...sides])]
			: [
					identityOf(["ri", "pk match", parent, pkColumns]),
					identityOf(["ri", "noAction", ...sides])
				]
	)
	/** A table a foreign key's query reads, every index of it, cold and warm (PlannedLock). */
	const queried = (relation: string): PlannedLock => ({
		relation,
		cold: allIndexes,
		warm: allIndexes
	})
	const probed = keyIndex(parentShape, pkColumns)
	const checkLocks: ReadonlyArray<PlannedLock> = temporal
		? [queried(parent)]
		: [{ relation: parent, cold: probed, warm: probed }]
	const noActionLocks: ReadonlyArray<PlannedLock> = temporal
		? [queried(child)]
		: [queried(child), queried(parent)]
	const parentColumns = parentShape?.columns ?? []
	return [
		{
			table: child,
			trigger: {
				event: "insert",
				columns: [],
				fires,
				capture: false,
				walked: check,
				locks: checkLocks,
				probes: !temporal,
				unit,
				body: { kind: "planned", plans: identitiesOf(check).length },
				pins: noPins
			}
		},
		{
			table: child,
			trigger: {
				event: "update",
				columns: assignedThrough(childShape.columns, fkColumns),
				fires,
				capture: false,
				walked: check,
				locks: checkLocks,
				probes: !temporal,
				unit,
				body: { kind: "planned", plans: identitiesOf(check).length },
				pins: noPins
			}
		},
		{
			table: parent,
			trigger: {
				event: "delete",
				columns: [],
				fires,
				capture: false,
				walked: noAction,
				locks: noActionLocks,
				probes: false,
				unit,
				body: { kind: "planned", plans: identitiesOf(noAction).length },
				pins: noPins
			}
		},
		{
			table: parent,
			trigger: {
				event: "update",
				columns: assignedThrough(parentColumns, pkColumns),
				fires,
				capture: false,
				walked: noAction,
				locks: noActionLocks,
				probes: false,
				unit,
				body: { kind: "planned", plans: identitiesOf(noAction).length },
				pins: noPins
			}
		}
	]
}

/** The planned graph of an installation's statements (see the header), what a statement over each relation locks beside
 * it as `locks` holds it, by its printed name (deploy/locks/demand.ts installedLocks), which holds every relation the
 * statements and the deployment's bookkeeping tables make, and the pins of each routine's plan (ScanPins), by its
 * printed name, every function the statements create (physical/install/compile.ts Installation `routines`). */
export const plannedGraph = (
	statements: ReadonlyArray<SqlStatement>,
	judge: PlannedJudge,
	locks: ReadonlyMap<string, RelationLocks>,
	routines: ReadonlyMap<string, ScanPins>
): PlannedGraph => {
	const deltaTypes = new Map(judge.deltas.map((d) => [d.type, d] as const))
	const parts = new Set(judge.parts)
	const tagged = new Map(judge.tags.map((t) => [BigInt(t.tag), t.table] as const))
	/** Each tag's walk: where a side of its table holds rows (PlannedHolds `rows`), its capture logging one. */
	const walkedTags = new Map(
		judge.tags.map((t): readonly [bigint, PlannedHolds] => [
			BigInt(t.tag),
			{
				kind: "or",
				of: judge.deltas.flatMap((d): ReadonlyArray<PlannedHolds> =>
					d.table === t.table ? [{ kind: "rows", table: d.table, side: d.side }] : []
				)
			}
		])
	)
	const indexed = new Indexed()
	for (const s of statements) {
		indexed.statement(s)
	}
	const functions = new Map<
		string,
		{
			readonly kind: "definer" | "invoker"
			readonly walked: Walked
			readonly body: PlannedBody
			readonly pins: ScanPins
		}
	>()
	/** The pins of the routine of printed name `name` (`routines`). */
	const routinePins = (name: string): ScanPins =>
		defined(routines.get(name), `the plan of the routine ${name}, a function the statements create`)
	const outlines = new Map<string, Outline>()
	/** The functions a rule capture runs, whose test of its armed nonce its firing decides (PlannedJudge `capture`). */
	const captured = new Set(
		indexed.triggers.flatMap((t) => (t.kind === "capture" ? [printObjectName(t.function)] : []))
	)
	for (const [name, fn] of indexed.plFunctions) {
		const outline = outlineOf(
			fn,
			deltaTypes,
			captured.has(name)
				? { kind: "capture", capture: judge.capture }
				: parts.has(name)
					? { kind: "part", tags: judge.tagVariable, tagged }
					: { kind: "other", variable: judge.dispatchVariable, walked: walkedTags }
		)
		outlines.set(name, outline)
		if (fn.returns !== "trigger") {
			const walked = walkOutline(outline, { kind: "call" }, name)
			functions.set(name, {
				kind: "definer",
				walked,
				pins: routinePins(name),
				body: refuses(outline) ? { kind: "refusal" } : { kind: "plpgsql" }
			})
		}
	}
	for (const [name, reach] of indexed.sqlFunctions) {
		functions.set(name, {
			kind: "definer",
			walked: unguarded([], reach),
			body: { kind: "planned", plans: 1 },
			pins: routinePins(name)
		})
	}
	for (const [name, { walked, body }] of indexed.constants) {
		functions.set(name, { kind: "invoker", walked, body, pins: noPins })
	}
	const triggers = new Map<string, Array<WalkedTrigger>>()
	const attach = (table: string, trigger: WalkedTrigger): void => {
		const list = triggers.get(table)
		if (list === undefined) {
			triggers.set(table, [trigger])
		} else {
			list.push(trigger)
		}
	}
	const walkedTrigger = (shape: TriggerShape): void => {
		const name = printObjectName(shape.function)
		const outline = outlines.get(name)
		if (outline === undefined) {
			return
		}
		const fires = firesOf(shape.kind)
		const walks = shape.events.map(({ event, columns }) => ({
			event,
			columns,
			walked: walkOutline(
				outline,
				{ kind: "trigger", event, table: shape.table, fires },
				`${shape.table} ${quoteIdent(shape.name)}`
			)
		}))
		/** One compile of the function for the trigger, whatever event fires it, each event's walk planning its own sites
		 * (PlannedReach `sites`) under the trigger's unit. */
		const body: PlannedTrigger["body"] = { kind: "plpgsql" }
		for (const { event, columns, walked } of walks) {
			attach(shape.table, {
				event,
				columns: assignedThrough(indexed.columnsOf(shape.table), columns),
				fires,
				capture: shape.kind === "capture",
				locks: [],
				probes: false,
				walked,
				unit: `${shape.table} ${quoteIdent(shape.name)}`,
				body,
				pins: routinePins(name)
			})
		}
	}
	for (const shape of indexed.triggers) {
		walkedTrigger(shape)
	}
	for (const [child, shape] of indexed.tables) {
		for (const fk of shape.references) {
			for (const { table, trigger } of referenceTriggers(
				child,
				shape,
				fk,
				indexed.tables.get(printObjectName(fk.references))
			)) {
				attach(table, trigger)
			}
		}
	}
	const rows = new Map<string, Reach>()
	for (const [name, shape] of indexed.tables) {
		const row = new ReachOf()
		for (const check of shape.checks) {
			row.expr(check)
		}
		for (const column of shape.columns) {
			row.type(column.type)
			switch (column.generated.kind) {
				case "stored":
					row.expr(column.generated.expr)
					break
				case "partial":
					row.expr(column.generated.when).expr(column.generated.expr)
					break
				case "plain":
					break
			}
		}
		rows.set(name, row.reach())
	}
	const domainReach = new Map<string, Reach>()
	for (const [name, domain] of indexed.domains) {
		const r = new ReachOf().type(domain.base)
		for (const c of domain.constraints) {
			r.expr(domainPredicate(c))
		}
		domainReach.set(name, r.reach())
	}
	const numbered = numbering([
		...[...functions.values()].flatMap((f) => identitiesOf(f.walked)),
		...[...triggers.values()].flatMap((list) => list.flatMap((t) => identitiesOf(t.walked)))
	])
	const numbers = (list: ReadonlyArray<string>): ReadonlyArray<number> =>
		[...new Set(list.map(numbered))].toSorted((a, b) => a - b)
	const reaches = new Map<PlannedReachKey, PlannedReach>()
	const keys: Array<ContentKey> = []
	/** A run walked as the graph holds it (PlannedStep `run`). */
	const runOf = (run: Extract<WalkedStep, { readonly kind: "run" }>, pins: ScanPins): RunStep => ({
		kind: "run",
		queries: numbers(run.identities),
		sites: [...new Set(run.sites)].toSorted((a, b) => a - b),
		reads: [...run.reach.relations].toSorted(compareStrings),
		types: [...run.reach.types].toSorted(compareStrings),
		calls: [...run.reach.calls].toSorted(compareStrings),
		writes: uniqueWrites(run.reach.writes),
		locks: reachLocks(run.reach, pins)
	})
	/** The steps of `walked` as the graph holds them (PlannedStep), one a statement, in order, its scans pinned by `pins`. */
	const stepsOf = (walked: Walked, pins: ScanPins): ReadonlyArray<PlannedStep> =>
		walked.steps.map((step): PlannedStep => {
			switch (step.kind) {
				case "run":
					return runOf(step, pins)
				case "loop":
					return { kind: "loop", head: runOf(step.head, pins), body: planned(step.walked, pins) }
				case "guarded":
					return { kind: "guarded", when: step.when, reach: planned(step.walked, pins) }
				case "refusal":
					return { kind: "refusal", refusal: { reach: planned(step.walked, pins), raises: step.raises } }
			}
		})
	/**
	 * What `walked` reaches, its scans pinned by `pins`, its routine's plan's, stored once in the table of reaches, by its
	 * key, its key held in the census.
	 */
	const planned = (walked: Walked, pins: ScanPins): PlannedReachKey => {
		const reach: PlannedReach = { steps: stepsOf(walked, pins) }
		const canonical = canonicalTextOf(["planned-reach", reach])
		const key = reachKey(canonical)
		if (!reaches.has(key)) {
			reaches.set(key, reach)
		}
		keys.push({ key, canonical, display: `the planned reach ${canonical}` })
		return key
	}
	/** What a role's read, a row check or a domain's checks reach, planned as the statement that meets them is, by no
	 * advice of their own: every scan of them keeps every index (`noPins`). */
	const reached = (reach: Reach): PlannedReachKey => planned(unguarded([], reach), noPins)
	const relationNames = new Set([
		...indexed.tables.keys(),
		...indexed.reads.keys(),
		...triggers.keys(),
		...locks.keys()
	])
	const functionsOf: Readonly<Record<string, PlannedFunction>> = Object.fromEntries(
		[
			...[...functions].map(([name, f]): readonly [string, PlannedFunction] => [
				name,
				{ kind: f.kind, reach: planned(f.walked, f.pins), body: f.body }
			]),
			...[...indexed.declared].map((name): readonly [string, PlannedFunction] => [
				name,
				{ kind: "declared" }
			])
		].toSorted(([a], [b]) => compareStrings(a, b))
	)
	const relationsOf: Readonly<Record<string, PlannedRelation>> = Object.fromEntries(
		[...relationNames].toSorted(compareStrings).map(
			(name) =>
				[
					name,
					{
						read: reached((indexed.reads.get(name) ?? new ReachOf()).reach()),
						row: reached(rows.get(name) ?? new ReachOf().reach()),
						triggers: (triggers.get(name) ?? []).toSorted(firingOrder).map((t): PlannedTrigger => ({
							event: t.event,
							columns: t.columns,
							fires: t.fires,
							capture: t.capture,
							reach: planned(t.walked, t.pins),
							locks: t.locks,
							probes: t.probes,
							unit: t.unit,
							body: t.body
						})),
						...defined(locks.get(name), `${name}, a relation the installation's statements make`)
					}
				] as const
		)
	)
	const domainsOf: Readonly<Record<string, PlannedReachKey>> = Object.fromEntries(
		[...domainReach]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([name, r]) => [name, reached(r)] as const)
	)
	unwrap(contentCensus(keys))
	return {
		reaches: Object.fromEntries([...reaches].toSorted(([a], [b]) => compareStrings(a, b))),
		functions: functionsOf,
		relations: relationsOf,
		domains: domainsOf
	}
}

/**
 * The order PostgreSQL fires a relation's triggers of one event in, by their names' bytes (trigger.c
 * RelationBuildTriggers reads them by pg_trigger_tgrel_tgname_index): a foreign key's first, its triggers named
 * RI_ConstraintTrigger_*, below every name grizzle gives, each of whose starts with "__"; then grizzle's, by name, its
 * unit holding its table and its name (WalkedTrigger `unit`). Two foreign keys' order among themselves, by their OIDs, is
 * no walk's: neither plans past what the other's check decides.
 */
const firingOrder = (a: WalkedTrigger, b: WalkedTrigger): number =>
	a.body.kind === b.body.kind
		? compareStrings(a.unit, b.unit)
		: a.body.kind === "planned"
			? -1
			: b.body.kind === "planned"
				? 1
				: compareStrings(a.unit, b.unit)

/** Every identity's number in the order of identities: the graph's numbering of the queries it names. */
const numbering = (identities: ReadonlyArray<string>): ((identity: string) => number) => {
	const order = new Map(
		[...new Set(identities)].toSorted(compareStrings).map((identity, at) => [identity, at] as const)
	)
	return (identity) => defined(order.get(identity), `the number of planned query ${identity}`)
}

/** Writes each once, in the order of their canonical text. */
const uniqueWrites = (writes: ReadonlyArray<PlannedWrite>): ReadonlyArray<PlannedWrite> =>
	[...new Map(writes.map((w) => [canonicalTextOf(w), w] as const))]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([, w]) => w)
