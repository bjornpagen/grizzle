/**
 * A plan's probes into a load's session tables (test/pg/load/plans.test.ts): a scan of a session table that runs once
 * for every row of something else. PostgreSQL runs a subtree again at each rescan of its parent, so a session table is
 * scanned once a row wherever its scan sits on a Nested Loop's inner side, under a SubPlan (run again for each outer
 * row; except one whose outer side yields one row by its form, a plain Aggregate or a Result with no input), or takes a
 * parameter of a row outside it; except under a hashed node whose subtree takes no such parameter, which
 * its rescan keeps: a Hash (ExecReScanHashJoin reuses the hash table when the inner side has no changed parameters), a
 * hashed Aggregate (ExecReScanAgg reuses its hash table likewise: a DISTINCT over a twin as a Nested Loop's inner side
 * after one fenced row) or a Materialize (ExecReScanMaterial rescans its tuplestore), so its scan runs once a statement.
 * A parameter is a reference, in a node's condition, to a relation the subtree it stands in does not scan; a statement's
 * own parameters ($n) change at no rescan. An InitPlan (a CTE's among them) that takes no such parameter runs once,
 * wherever it stands.
 *
 * @module
 */
import { regex } from "arkregex"
import { Array as Arr, String as Str } from "effect"
import { type PlanNode, sessional } from "#test/support/load/explain.ts"

/** The conditions EXPLAIN (FORMAT JSON) states beside a node, each a text over the aliases its relations are scanned as. */
const conditionKeys = [
	"Filter",
	"Index Cond",
	"Recheck Cond",
	"Hash Cond",
	"Merge Cond",
	"Join Filter",
	"TID Cond"
] as const

/**
 * A node of EXPLAIN (FORMAT JSON)'s plan as the probe law reads it: the fields explain.ts reads (PlanNode, which every
 * node of a loadPlans tree is), its alias, strategy, group key, CTE name, operation and conditions, and its children as nodes of the
 * same reading.
 */
export interface Read extends Omit<PlanNode, "Plans"> {
	readonly Plans?: ReadonlyArray<Read>
	readonly Alias?: string
	readonly Strategy?: string
	readonly "Group Key"?: ReadonlyArray<string>
	readonly "CTE Name"?: string
	readonly Operation?: string
	readonly Filter?: string
	readonly "Index Cond"?: string
	readonly "Recheck Cond"?: string
	readonly "Hash Cond"?: string
	readonly "Merge Cond"?: string
	readonly "Join Filter"?: string
	readonly "TID Cond"?: string
}

/** Whether a node keeps what it built across its parent's rescans when no parameter of it changed. */
const keeps = (node: Read): boolean =>
	node["Node Type"] === "Hash" ||
	node["Node Type"] === "Materialize" ||
	(node["Node Type"] === "Aggregate" && node.Strategy === "Hashed")

/**
 * A qualified reference `alias.column` in a condition: the alias, quoted or not, before a whole column name that is no
 * call (no backtracking into a function's name to dodge its parenthesis); never
 * a cast's type (`::schema.type`) nor a name's tail, so nothing but the start of a name or a quote follows a `:`.
 */
const qualifiedIn = (text: string) =>
	Str.matchAll(
		regex(
			'(?<![:\\w$".])(?:"((?:[^"]|"")+)"|([A-Za-z_][\\w$]*))\\.(?:"(?:[^"]|"")+"|[A-Za-z_][\\w$]*)(?![\\w$]|\\s*\\()',
			"g"
		)
	)(text)

/** The aliases a node's own conditions reference. */
const referencedOf = (node: Read): ReadonlyArray<string> =>
	Arr.flatMap(conditionKeys, (key) => {
		const text = node[key]
		return text === undefined
			? []
			: Arr.map([...qualifiedIn(text)], (m) =>
					m[1] === undefined ? (m[2] ?? "") : Str.replaceAll('""', '"')(m[1])
				)
	})

/** The aliases a subtree scans its relations as. */
const aliasesOf = (node: Read): ReadonlyArray<string> => [
	...(node.Alias === undefined ? [] : [node.Alias]),
	...Arr.flatMap(node.Plans ?? [], aliasesOf)
]

/** Whether a subtree takes a parameter of a row outside it: a condition of a node in it references an alias it does not scan. */
const parameterized = (node: Read): boolean => {
	const own = new Set(aliasesOf(node))
	const outside = (n: Read): boolean =>
		Arr.some(referencedOf(n), (alias) => !own.has(alias)) || Arr.some(n.Plans ?? [], outside)
	return outside(node)
}

/** Where a node stands: rescanned once a row of something else (`perRow`, and why), or run once a statement. */
type Standing = { readonly kind: "once" } | { readonly kind: "perRow"; readonly why: string }

/**
 * Whether a node yields at most one row by its own form, which the plan states: a plain Aggregate (no Group Key) or a
 * Result with no input. A Nested Loop over such an outer side runs its inner side once (a Limit's count is not stated in
 * the plan, so no Limit counts).
 */
const oneRow = (node: Read): boolean =>
	(node["Node Type"] === "Aggregate" &&
		node.Strategy === "Plain" &&
		node["Group Key"] === undefined) ||
	(node["Node Type"] === "Result" && (node.Plans ?? []).length === 0)

/**
 * Whether a node reads its relation's rows: a scan (a Seq, Index, Index Only, Bitmap Heap, Tid, CTE, Function or
 * Subquery Scan), never a ModifyTable that names its relation as the target it writes.
 */
const scans = (node: Read): boolean => Str.endsWith(" Scan")(node["Node Type"])

/** Every node of a plan, itself first. */
const nodesOf = (node: Read): ReadonlyArray<Read> => [
	node,
	...Arr.flatMap(node.Plans ?? [], nodesOf)
]

/** Every relation a plan node's subtree scans (a ModifyTable's target is no scan). */
const scannedOf = (node: Read): ReadonlyArray<string> =>
	Arr.flatMap(nodesOf(node), (n) => {
		const relation = n["Relation Name"]
		return relation !== undefined && scans(n) ? [relation] : []
	})

/**
 * The CTEs of a plan whose producing subtree scans a session table, by name: each an InitPlan named `CTE <name>`. Its
 * subtree runs once, but each CTE Scan of it rereads its tuplestore at every rescan, so a CTE Scan of one is a read of
 * the session tables it holds.
 */
const sessionCtesOf = (node: Read): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(nodesOf(node), (n) => {
			const name = n["Subplan Name"]
			return n["Parent Relationship"] === "InitPlan" &&
				name !== undefined &&
				Str.startsWith("CTE ")(name) &&
				Arr.some(scannedOf(n), sessional)
				? [Str.slice(4)(name)]
				: []
		})
	)

/**
 * What a node reads of the apply's session tables, named, or none: a scan of a session table by its relation, or a CTE
 * Scan of a CTE that holds one (`CTE <name>`); never a ModifyTable's target.
 */
const readOf = (node: Read, sessionCtes: ReadonlySet<string>): string | undefined => {
	const relation = node["Relation Name"]
	const cte = node["CTE Name"]
	return relation !== undefined && sessional(relation) && scans(node)
		? relation
		: node["Node Type"] === "CTE Scan" && cte !== undefined && sessionCtes.has(cte)
			? `CTE ${cte}`
			: undefined
}

/** The standing of `child` of `parent`, which stands at `standing`. */
const childStanding = (parent: Read, child: Read, standing: Standing): Standing =>
	(keeps(child) || child["Parent Relationship"] === "InitPlan") && !parameterized(child)
		? { kind: "once" }
		: child["Parent Relationship"] === "SubPlan"
			? { kind: "perRow", why: child["Subplan Name"] ?? "SubPlan" }
			: parent["Node Type"] === "Nested Loop" &&
				  child["Parent Relationship"] === "Inner" &&
				  !Arr.some(
						parent.Plans ?? [],
						(side) => side["Parent Relationship"] === "Outer" && oneRow(side)
				  )
				? { kind: "perRow", why: "Nested Loop inner" }
				: standing

/**
 * Every probe of `node` into a session table, each named by why it runs once a row and the table: a session table's
 * scan that stands per row, or takes a parameter of a row outside it.
 */
export const probesOf = (node: Read): ReadonlyArray<string> => {
	const sessionCtes = sessionCtesOf(node)
	const walk = (n: Read, standing: Standing): ReadonlyArray<string> => {
		const relation = readOf(n, sessionCtes)
		const own =
			relation === undefined
				? []
				: standing.kind === "perRow"
					? [`${standing.why} over ${relation}`]
					: parameterized(n)
						? [`parameterized scan of ${relation}`]
						: []
		return [
			...own,
			...Arr.flatMap(n.Plans ?? [], (child) => walk(child, childStanding(n, child, standing)))
		]
	}
	return walk(node, { kind: "once" })
}

/** A schema of the server's own catalog, which no load reads as a stored relation. */
const catalogs: ReadonlySet<string> = new Set(["pg_catalog", "information_schema"])

/**
 * Every whole read of a stored relation in a plan: a Seq Scan of a relation that is neither a session table nor the
 * server's catalog (a Hash over one included), named by its relation. A load reads the store by its keys, each an index
 * probe; a read of a whole stored relation costs the relation's size, not the load's (L2's ruling: strict, no read
 * whole by design until the load file states one).
 */
export const wholeReadsOf = (node: Read): ReadonlyArray<string> => {
	const relation = node["Relation Name"]
	const schema = node.Schema
	const own =
		node["Node Type"] === "Seq Scan" &&
		relation !== undefined &&
		!sessional(relation) &&
		!(schema !== undefined && catalogs.has(schema))
			? [`whole read of ${relation}`]
			: []
	return [...own, ...Arr.flatMap(node.Plans ?? [], wholeReadsOf)]
}

/** A plan's reads the load laws refuse: its probes into session tables and its whole reads of stored relations. */
export const refusedReadsOf = (node: Read): ReadonlyArray<string> => [
	...probesOf(node),
	...wholeReadsOf(node)
]

/**
 * How each DELETE of a stored relation in a plan reads its target, by relation: the node type of the scan under it of
 * its own target as its own alias (`Tid Scan` where it deletes WHERE CURRENT OF a cursor, as a stored relation's deleter
 * does, physical/ddl/tid-delete.ts, which a refill and a served upkeep call).
 */
export const deleteTargetReadsOf = (plan: Read): ReadonlyArray<string> =>
	Arr.flatMap(nodesOf(plan), (node) => {
		const target = node["Relation Name"]
		return node["Node Type"] === "ModifyTable" &&
			node.Operation === "Delete" &&
			target !== undefined &&
			!sessional(target)
			? Arr.map(
					Arr.filter(
						Arr.drop(nodesOf(node), 1),
						(n) => scans(n) && n["Relation Name"] === target && n.Alias === node.Alias
					),
					(n) => `${n["Node Type"]} of ${target}`
				)
			: []
	})

/** The scans a deleter's cursor may read its relation by: an index's, alone or by a bitmap of it. */
const keyedScans: ReadonlySet<string> = new Set([
	"Index Scan",
	"Index Only Scan",
	"Bitmap Heap Scan"
])

/** The nodes a cursor's plan may hold between its LockRows and its read of the relation: the join and its fence. */
const passing: ReadonlySet<string> = new Set(["Nested Loop", "Subquery Scan"])

/**
 * How a deleter's cursor plan breaks its shape, each a path of node types: its top a LockRows, and every read of
 * `relation` under it an index's (keyedScans) with no node but a Nested Loop or its probe's fence (a Subquery Scan)
 * between them, so the rows it locks are read by their keys, each where the cursor stands, never materialized, sorted or
 * hashed first; and at least one such read.
 */
export const cursorBreaksOf = (plan: Read, relation: string): ReadonlyArray<string> => {
	const walk = (n: Read, path: ReadonlyArray<string>): ReadonlyArray<string> => {
		const here = [...path, n["Node Type"]]
		const own =
			n["Relation Name"] === relation && scans(n)
				? keyedScans.has(n["Node Type"]) && Arr.every(path, (t) => passing.has(t))
					? []
					: [Arr.join(here, " > ")]
				: []
		return [...own, ...Arr.flatMap(n.Plans ?? [], (child) => walk(child, here))]
	}
	const reads = Arr.filter(nodesOf(plan), (n) => n["Relation Name"] === relation && scans(n))
	return [
		...(plan["Node Type"] === "LockRows" ? [] : [`${plan["Node Type"]} at the top, not LockRows`]),
		...(reads.length === 0 ? [`no read of ${relation}`] : []),
		...Arr.flatMap(plan.Plans ?? [], (child) => walk(child, []))
	]
}
