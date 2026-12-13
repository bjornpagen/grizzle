/**
 * The plan a bound statement carries (sql/bind.ts bindStatement): how PostgreSQL is to read each relation of it, a value
 * the compiler keeps from the binding that proved it, never one an analysis reads back off printed SQL. Its SQL is the
 * bound statement's print (sql/print.ts), its advice this plan's (sql/advice.ts printAdvice): one pass made both, so the
 * two can't disagree.
 *
 * A plan holds each level of its statements that the advice scope named (sql/naming.ts AdviceScope): a statement's top
 * level, and each level PostgreSQL plans apart under an alias or a CTE name the scope minted, a probe, a fenced or
 * non-simple derived table, a kept CTE. A level PostgreSQL names itself (a sublink's `exists_N`, `expr_N`, `array_N`,
 * `any_N`, a set operation's leaf) holds one item and no join by the binding's construction, and nothing of it is
 * carried. Each level holds its join problem as the tree PostgreSQL is told to build (`JoinMember`): its members in the
 * order they are joined, the first driving, and how each after it joins the members before it, a member an item or a
 * join of several PostgreSQL builds first and joins as one.
 *
 * A plan is staged by its index type: a read's AccessIndexRequest before index planning (`ReadPlan<AccessIndexRequest>`,
 * the only source of the requests an installation plans its indexes from, `planRequests`), and the IndexRef the plan
 * resolved it to after (`ReadPlan<IndexRef>`, `resolvePlan`), which alone prints as advice.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { unservedText } from "#compiler/core/errors.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import type {
	IndexLanding,
	IndexRef,
	PlanResolver,
	UnservedRequest
} from "#compiler/sql/index-ref.ts"
import type { Alias } from "#compiler/sql/naming.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/**
 * How a member after a join's first joins the members before it (`JoinedMember`): a nested loop, the member inner and
 * read again per row before it, a probe's, a LATERAL item's and a group's holding one, whose reads PostgreSQL plans per
 * driving row with its values as parameters, and a cross product's; a memoized nested loop, an item's alone, a LATERAL
 * derived table's read at each distinct value of what it reads of the members before it, its rows derived once a value
 * and held in a cache PostgreSQL keys by those values bit by bit (nodeMemoize.c, binary mode, so no two values an
 * equality merges share an entry), never a join's (joinpath.c get_memoize_path builds no Memoize atop a join
 * relation's path); or a hash join, the member hashed whole, a set join's of an item no index binds (a CTE's scan, a
 * fenced derived table, a function's or arrays' rows) to the members before it by an equality PostgreSQL keeps as a
 * join clause, one of a class of the level's equalities that holds no value the level fixes (sql/bind.ts keysJoin): of a
 * class that holds one, PostgreSQL states each member's equality with the value and pairs no two items, so the join is a
 * nested loop.
 */
export type JoinMethod = "nestedLoop" | "memoize" | "hash"

/**
 * Whether PostgreSQL plans the statement a level belongs to in parallel mode, which every level of one planning shares
 * (planner.c standard_planner `parallelModeOK`, the planning's): `parallel`, a SELECT of no data-modifying CTE, whose
 * reads may run under a Gather where its advice leaves one open; `serial`, an INSERT, UPDATE, DELETE or MERGE, or a
 * SELECT whose WITH holds one, which PostgreSQL plans with no partial path of any relation, so its advice holds no
 * NO_GATHER (sql/advice.ts).
 */
export type Parallelism = "parallel" | "serial"

/** A level's plan name: the statement's top level, or a level planned apart under a name the scope minted. */
export type PlanName = { readonly kind: "top" } | { readonly kind: "named"; readonly name: Alias }

/**
 * One index search of a read (PlanScan `index`, `bitmap`): its index, its request or the IndexRef it resolved to, the
 * installed columns its binding binds (`bound`), each an index condition of the search's scan, and those of them its
 * equalities bind at no value (`loose`, sql/bind.ts bindsAtValue), a float's, whose -0 = 0 reaches its rows of either
 * sign, which a condition of its scan's filter may read (Law 2); and whether its equalities hold a key of its table
 * whole, each at one value, a key lookup's (`keyed`, sql/requests.ts AccessUse), so it reaches one row at most, which a
 * join's filter of its other columns re-checks alone (Law 2).
 */
export interface IndexSearch<I> {
	readonly index: I
	readonly bound: ReadonlyArray<string>
	readonly loose: ReadonlyArray<string>
	readonly keyed: boolean
}

/**
 * How an item of a level is read, by the index type `I` of its stage:
 * - `seq`: a stored relation read whole;
 * - `index`: a stored relation read through an index, its one search (IndexSearch), and `needs` every installed column
 *   of it the statement reads, its bound ones among them, and a write's target's tuple id, which no index stores
 *   (sql/bind.ts writtenNeeds): what an index-only scan must store;
 * - `bitmap`: a stored relation read through the bitmap of its searches (IndexSearch), one Bitmap Index Scan each, ORed
 *   (a BitmapOr) where there are several, each search's bound columns an index condition of its scan (Law 2), and
 *   `needs` as an index read's: a GIN match, a search document's or a text's call pattern, or an OR of such matches,
 *   which GIN indexes serve by a bitmap alone; resolved where every search's bitmap is pinned to its index alone
 *   (sql/index-ref.ts PlanResolver `pinned`), which its advice names none of, else read whole;
 * - `tid`: a stored relation read at the tuple ids a probe of it found, each a TID condition of its scan: a Tid Scan,
 *   which has no partial path (tidpath.c adds one of a TID range alone), its other scans' partial paths disabled by its
 *   TID_SCAN, so its advice holds no NO_GATHER of it;
 * - `rows`: rows PostgreSQL reads by a plan of its own choosing, which no scan item names: a probe's or a derived
 *   table's, a world view's, arrays' or VALUES rows (each a sub-query, sql/print.ts printArrays), a NOT MATERIALIZED
 *   CTE's, which it may inline, or a stored relation's whose read the binding binds no index of, each a range-table
 *   entry of the level, which PostgreSQL may read through partial paths, so a Gather above it is a choice its advice
 *   closes;
 * - `input`: a write's relation input (sql/ast.ts ArraysSource `input`), read as `rows` where its call binds its
 *   arrays, and, where its call stages them, as a planned-apart select of its stage, the level of its own name, which
 *   scans the stage whole under `stage`, a temporary table no index serves (sql/advice.ts stagedAdvice);
 * - `produced`: rows PostgreSQL makes at the scan itself, a kept CTE's scan, a function's or a transition table's, each a
 *   range-table entry of the level that no scan item names and no partial path reads (allpaths.c
 *   set_function_pathlist, set_cte_pathlist, set_worktable_pathlist and set_namedtuplestore_pathlist add none), so no
 *   Gather can stand above it and its advice holds no NO_GATHER of it;
 * - `catalog`: a relation of PostgreSQL's system catalogs, its schema pg_catalog's, which PostgreSQL reads as its costs
 *   choose over the catalog's real statistics: no index of the installation's serves it and grizzle proves no plan of
 *   it, so the advice holds no item of it, neither a scan nor a NO_GATHER, and the budget bounds no scan of it. Its
 *   level reads it alone (sql/bind.ts levelJoins): a join of it to another relation would be a join no plan of
 *   grizzle's states, an internal compiler error.
 */
export type PlanScan<I> =
	| { readonly kind: "seq" }
	| ({ readonly kind: "index"; readonly needs: ReadonlyArray<string> } & IndexSearch<I>)
	| {
			readonly kind: "bitmap"
			readonly needs: ReadonlyArray<string>
			readonly searches: NonEmptyReadonlyArray<IndexSearch<I>>
	  }
	| { readonly kind: "tid" }
	| { readonly kind: "rows" }
	| { readonly kind: "input"; readonly stage: Alias }
	| { readonly kind: "produced" }
	| { readonly kind: "catalog" }

/** One item of a level: its alias, the scope's, and how it is read. */
export interface PlanItem<I> {
	readonly alias: Alias
	readonly scan: PlanScan<I>
}

/**
 * A member of a join (`JoinTree`): one item, or a join of several (`tree`) PostgreSQL builds before it joins it as one:
 * a join problem of its own, the first members of a level's FROM past join_collapse_limit (initsplan.c
 * deconstruct_recurse), or a group of items no member before them is linked to apart from the last of them, which
 * PostgreSQL's join search builds as the inner side of the join that reaches them (sql/bind.ts levelJoins). A tree
 * carries its items' aliases in the order of their range-table entries (`range`), which is the order pg_plan_advice
 * prints a join of them in where it names the join as a set, a method's target (pgpa_output.c pgpa_output_relations,
 * over a relid set).
 */
export type JoinMember<I> =
	| { readonly kind: "item"; readonly item: PlanItem<I> }
	| {
			readonly kind: "tree"
			readonly tree: JoinTree<I>
			readonly range: NonEmptyReadonlyArray<Alias>
	  }

/** A join of two members or more in the order PostgreSQL is told to join them: its first driving, the rest joined in
 * order, each on the inner side of the join that joins it to the members before it, by its method. */
export interface JoinTree<I> {
	readonly first: JoinMember<I>
	readonly joined: NonEmptyReadonlyArray<JoinedMember<I>>
}

/** A member after a join's first, with how it joins the members before it: memoized an item alone (JoinMethod). */
export type JoinedMember<I> =
	| { readonly member: JoinMember<I>; readonly join: Exclude<JoinMethod, "memoize"> }
	| { readonly member: Extract<JoinMember<I>, { readonly kind: "item" }>; readonly join: "memoize" }

/**
 * One level the scope named (see the header), by its name, with the parallelism of the planning it belongs to:
 * - `joins`: a join problem (`problem`), one item or a tree of them; and the members of a UNION ALL one of its items
 *   reads, which PostgreSQL flattens into that item's append relation (prepjointree.c
 *   pull_up_simple_union_all), each the one item of an arm it pulls up (`appended`): scanned at the level, in no join
 *   order;
 * - `append`: a UNION ALL's query alone, which PostgreSQL flattens into an append relation of its own level
 *   (prepjointree.c flatten_simple_union_all), the relation it scans in no join problem, its members the one item of
 *   each arm, each pulled up into the level: the relation PostgreSQL makes of the set operation's first arm stands for
 *   the whole, under a name of its own, and no plan names it.
 */
export type PlanLevel<I> =
	| {
			readonly kind: "joins"
			readonly name: PlanName
			readonly parallelism: Parallelism
			readonly problem: JoinMember<I>
			readonly appended: ReadonlyArray<PlanItem<I>>
	  }
	| {
			readonly kind: "append"
			readonly name: PlanName
			readonly parallelism: Parallelism
			readonly members: NonEmptyReadonlyArray<PlanItem<I>>
	  }

/**
 * A plan of the statements of one advice scope, or of one of them (see the header): its levels, and the instances of
 * world views past each view's first that its reads read through (sql/bind.ts Binder #world), each a view its
 * installation creates beside the first, whose levels are named apart from the first's (`instances`).
 */
export interface ReadPlan<I> {
	readonly levels: ReadonlyArray<PlanLevel<I>>
	readonly instances: ReadonlyArray<ObjectName>
}

/** The plan of several statements of one scope: their levels, in order, and the world view instances they read. */
export const joinPlans = <I>(plans: ReadonlyArray<ReadPlan<I>>): ReadPlan<I> => ({
	levels: plans.flatMap((p) => p.levels),
	instances: plans.flatMap((p) => p.instances)
})

/** The items of a join member, in join order. */
export const memberItems = <I>(member: JoinMember<I>): ReadonlyArray<PlanItem<I>> =>
	member.kind === "item"
		? [member.item]
		: [
				...memberItems(member.tree.first),
				...member.tree.joined.flatMap((j) => memberItems(j.member))
			]

/** The items of a level's join problem, in join order; none of an append level's. */
export const levelItems = <I>(level: PlanLevel<I>): ReadonlyArray<PlanItem<I>> =>
	level.kind === "joins" ? memberItems(level.problem) : []

/** Every item a level scans: its join problem's, then its append relations' members. */
export const scannedItems = <I>(level: PlanLevel<I>): ReadonlyArray<PlanItem<I>> =>
	level.kind === "joins" ? [...levelItems(level), ...level.appended] : level.members

/** Every index a scan reads through: an index read's one, a bitmap read's every search's, no other's. */
export const scanIndexes = <I>(scan: PlanScan<I>): ReadonlyArray<I> => {
	switch (scan.kind) {
		case "index":
			return [scan.index]
		case "bitmap":
			return scan.searches.map((s) => s.index)
		case "seq":
		case "tid":
		case "rows":
		case "input":
		case "produced":
		case "catalog":
			return []
	}
}

/** Every request a plan's index reads make, in plan order, each as often as a read makes it. */
export const planRequests = (
	plan: ReadPlan<AccessIndexRequest>
): ReadonlyArray<AccessIndexRequest> =>
	plan.levels.flatMap((level) => scannedItems(level).flatMap((item) => scanIndexes(item.scan)))

/**
 * An item with its index read resolved by `resolve`, read with the columns it reads: a bitmap read's search to its
 * index, the read whole where its bitmap is not pinned to it (PlanResolver `pinned`), its request resolved first, so a
 * missed index is never a read made whole; or the request no index serves.
 */
const resolvedItem = (
	item: PlanItem<AccessIndexRequest>,
	resolve: PlanResolver
): Result.Result<PlanItem<IndexRef>, UnservedRequest> => {
	const scan = item.scan
	switch (scan.kind) {
		case "index":
			return Result.map(landed(resolve.index(scan.index, scan.needs)), (index) => ({
				alias: item.alias,
				scan: {
					kind: "index",
					index,
					bound: scan.bound,
					loose: scan.loose,
					keyed: scan.keyed,
					needs: scan.needs
				}
			}))
		case "bitmap":
			return Result.map(
				Result.eachNonEmpty(scan.searches, (search) =>
					Result.map(landed(resolve.index(search.index, scan.needs)), (index) => ({
						index,
						bound: search.bound,
						loose: search.loose,
						keyed: search.keyed
					}))
				),
				(searches) => ({
					alias: item.alias,
					scan: scan.searches.every((search) => resolve.pinned(search.index, scan.needs))
						? { kind: "bitmap", searches, needs: scan.needs }
						: { kind: "seq" }
				})
			)
		case "seq":
		case "tid":
		case "rows":
		case "input":
		case "produced":
		case "catalog":
			return Result.ok({ alias: item.alias, scan })
	}
}

/** The index a landing lands on, or the request no index serves. */
const landed = (landing: IndexLanding): Result.Result<IndexRef, UnservedRequest> =>
	landing.kind === "served" ? Result.ok(landing.index) : Result.err(landing)

/** A join member with each of its items' index reads resolved by `resolve`. */
const resolvedMember = (
	member: JoinMember<AccessIndexRequest>,
	resolve: PlanResolver
): Result.Result<JoinMember<IndexRef>, UnservedRequest> => {
	if (member.kind === "item") {
		return Result.map(resolvedItem(member.item, resolve), (item) => ({ kind: "item", item }))
	}
	return Result.flatMap(resolvedMember(member.tree.first, resolve), (first) =>
		Result.map(
			Result.eachNonEmpty(
				member.tree.joined,
				(j): Result.Result<JoinedMember<IndexRef>, UnservedRequest> =>
					j.join === "memoize"
						? Result.map(resolvedItem(j.member.item, resolve), (item) => ({
								member: { kind: "item", item },
								join: j.join
							}))
						: Result.map(resolvedMember(j.member, resolve), (joined) => ({
								member: joined,
								join: j.join
							}))
			),
			(joined): JoinMember<IndexRef> => ({
				kind: "tree",
				tree: { first, joined },
				range: member.range
			})
		)
	)
}

/** A level with each of its items' index reads resolved by `resolve`. */
const resolvedLevel = (
	level: PlanLevel<AccessIndexRequest>,
	resolve: PlanResolver
): Result.Result<PlanLevel<IndexRef>, UnservedRequest> => {
	switch (level.kind) {
		case "joins":
			return Result.flatMap(resolvedMember(level.problem, resolve), (problem) =>
				Result.map(
					Result.each(level.appended, (item) => resolvedItem(item, resolve)),
					(appended): PlanLevel<IndexRef> => ({
						kind: "joins",
						name: level.name,
						parallelism: level.parallelism,
						problem,
						appended
					})
				)
			)
		case "append":
			return Result.map(
				Result.eachNonEmpty(level.members, (item) => resolvedItem(item, resolve)),
				(members): PlanLevel<IndexRef> => ({
					kind: "append",
					name: level.name,
					parallelism: level.parallelism,
					members
				})
			)
	}
}

/**
 * The plan with each index read's request resolved by `resolve` to the IndexRef the installation planned for it, read
 * with the columns the read reads; or the first request, in plan order, no index of the installation serves.
 */
export const resolvePlan = (
	plan: ReadPlan<AccessIndexRequest>,
	resolve: PlanResolver
): Result.Result<ReadPlan<IndexRef>, UnservedRequest> =>
	Result.map(
		Result.each(plan.levels, (level) => resolvedLevel(level, resolve)),
		(levels) => ({ instances: plan.instances, levels })
	)

/**
 * The plan resolved by `resolve` (resolvePlan), the resolver of an installation planning planned for every read it
 * resolves: a request no index of it serves is a missed index, the internal compiler error of the compile that planned
 * it, never an index guessed.
 */
export const plannedPlan = (
	plan: ReadPlan<AccessIndexRequest>,
	resolve: PlanResolver
): ReadPlan<IndexRef> => {
	const resolved = resolvePlan(plan, resolve)
	return resolved.ok
		? resolved.value
		: defect(
				`a missed index: the ${resolved.error.label} is served by no index ${unservedText(resolved.error.relation, resolved.error.why)}`
			)
}
