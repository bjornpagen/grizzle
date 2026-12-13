/**
 * The page law over a served read run at concrete values: every scan of its plan reads within the pages the read's own
 * semantics bound it to, whatever plan grizzle's advice carries, a parameterized read's as much as one of no parameter.
 *
 * A read is run (EXPLAIN (ANALYZE, BUFFERS) of its generic plan, as every session grizzle opens plans it) at values
 * drawn from the rows it reads, so a keyed read finds its rows (`storedValues`), and at the values its program drew,
 * which the volume rows hold only where their classes meet (a key lookup at them finds no row). Each evaluation of a
 * scan is one occurrence of a relation the read reads, and the law bounds its pages (its own shared buffers, a bitmap
 * heap scan's with its bitmap's) by what the occurrence asks, never by the path the plan took:
 *
 * - A keyed read, a scan whose read conditions its rows (an index condition, a filter of its own row, a recheck, a tuple
 *   id, or the predicate of a partial index it reads through, which the planner leaves out of the quals it prints where the
 *   predicate implies them, createplan.c create_indexscan_plan) or that a Limit above it stops at the rows it returns, through nodes each reading its input lazily (Demand: a take's or a
 *   page's first rows, and each row a node between passes over among them), of a relation some index stands on: at most
 *   2 × (S × h + R) pages, S its searches (one an evaluation, one a key of an array its index condition binds), h the
 *   tallest index of its relation (its levels, root to leaf), R the rows its own conditions admit (`admitted`): those
 *   it returns, every condition of it met, or, where its filter tests each row against another relation's rows
 *   through a SubPlan (an existence test the scan is the outer input of), each row the SubPlan tested, every condition
 *   of its own row met, which the read tests whatever its plan. The constant 2 is derived from the B-tree and the heap:
 *   one search descends h pages to the leaf holding its first entry and ends on at most one leaf past its last; each
 *   row it admits is one entry on a leaf and one tuple on a heap page, so it pays at most a leaf page and a heap page.
 *   A keyed read is so within S × (h + 1) + 2R pages, and S × (h + 1) ≤ 2 × S × h for h ≥ 1, an index of one page
 *   its root and its leaf. A read that sweeps a relation for a few rows, or an index whose condition leaves its rows
 *   unbound, past them.
 * - A keyed read that searches a GiST index: R its candidates, each leaf entry its search returned, the rows it returns
 *   and those its filter removed. A GiST search descends to every leaf entry whose key its condition is consistent with
 *   and returns each (gistget.c gistScanPage), whose heap tuple is fetched before the filter tests it (an Allen arm's
 *   other atoms of its range, sql/bind.ts OneAccess `rechecks`): each candidate pays a leaf page and a heap page, as a
 *   B-tree's row does. The operator classes grizzle's GiST indexes take, range_ops, inet_ops and btree_gist's, answer
 *   exactly at a leaf (rangetypes_gist.c range_gist_consistent, network_gist.c inet_gist_consistent, btree_gist's
 *   gbt_*_consistent), so no index recheck removes a candidate. A descent whose consistent keys reach pages past its
 *   candidates' reads past them: a box over a range's (lower, upper), which no GiST key bounds (docs/open-work.md
 *   ALLEN-2D-CELLS).
 * - An arm of an OR read by its arms past its first (sql/bind.ts Binder `#armed`), a keyed read whose filter is its
 *   exclusion of the arms before it alone (sql/bind.ts excludedArm): R the rows its index condition matched, those its
 *   exclusion removed among them, each a row an earlier arm returned. An OR read by its arms so reads within the sum of
 *   each arm's own searches and matches, the rows of its arms read through at most k times its rows for k arms.
 * - A whole read, a scan that conditions nothing and is asked every row it can return, or one of a relation no index
 *   stands on (a filter that tests each row against another relation's rows through a SubPlan, an existence test the
 *   scan is the outer input of, as a Nested Loop's outer is, conditions none of its own row): at most W pages an evaluation, W the smallest structure that holds every column it reads, as pg_class's
 *   files hold them now (pg_relation_size): the heap, or a covering index read index-only, which reads its own pages
 *   and each heap page its visibility map does not prove all-visible. No state the law reads has an all-visible page,
 *   each state's rows inserted by its own open transaction, which no VACUUM marks visible to all
 *   (test/support/advice.ts PgClassState), so a covering index costs its pages and the heap's, and W is the heap's
 *   pages. An index walked for every row reads its pages beside the heap's, past W.
 *
 * Every count of rows is over the scan's loops, the most its printed averages admit (bench/harness/explain.ts
 * admittedTotals), and its bound names the part of it their rounding leaves unshown. A scan of PostgreSQL's catalogs
 * (LawScope `catalog`) is PostgreSQL's to plan and is left out, as the budget leaves it.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect"
import type { MalformedPlan, PlanNode, Totals } from "#bench/harness/explain.ts"
import { admittedText, ownPages, pagesOf, planNodes, selectedRows } from "#bench/harness/explain.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { floatLiteral, VectorText } from "#compiler/ir/carriers.ts"
import { codeOf } from "#compiler/ir/codes.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import type { Judged } from "#test/pg/physical/serving.ts"
import {
	advisedExplain,
	heightsOf,
	type HeldTransaction,
	type ServedRead
} from "#test/support/advice.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { factRecord, hostValue } from "#test/support/oracle/public/build.ts"
import type {
	Operand,
	ParentColumn,
	ProgramCase,
	ProgramField,
	ProgramQuery,
	ProgramRead,
	Rule,
	Stored
} from "#test/support/oracle/public/program.ts"
import type { SqlError } from "#test/support/pg.ts"

/** A read of the bootstrap superuser (test/support/advice.ts heightsOf): its rows. */
type SuperuserRead = (sql: string) => Effect.Effect<ReadonlyArray<ReadonlyArray<string | null>>>

/** A query read of the program, the reads that bind parameters. */
type QueryRead = Extract<ProgramRead, { readonly kind: "query" }>

/** Where a parameter's value is stored: a stored relation and the position of its field. */
interface Home {
	readonly relation: Stored
	readonly at: number
}

/**
 * The home of each parameter of `read` the program compares with a stored field, by name: one bound to a stored
 * relation's field in a match, or compared (a comparison, a connective's, a range's bound) with a variable a stored
 * relation's match binds, or bound by an import to a parameter of the imported query that has a home. A parameter
 * compared with a derived source's field alone has none, and keeps the value the program drew.
 */
const homesOf = (read: QueryRead): ReadonlyMap<string, Home> => {
	const vars = new Map<number, Home>()
	const homes = new Map<string, Home>()
	const aliases: Array<readonly [string, string]> = []
	const rules: Array<Rule<ParentColumn>> = []
	const query = (q: ProgramQuery<ParentColumn>): void => {
		for (const arm of q.arms) {
			rule(arm)
		}
		for (const attached of q.attachments) {
			query(attached.child)
		}
	}
	const rule = (r: Rule<ParentColumn>): void => {
		rules.push(r)
		for (const m of r.matches) {
			const source = m.source
			switch (source.kind) {
				case "stored":
					for (const b of m.bindings) {
						const home = { relation: source, at: source.fields.indexOf(b.field) }
						const operand: Operand<ParentColumn> = b.operand
						if (home.at >= 0 && operand.kind === "var") {
							vars.set(operand.var.id, home)
						}
						if (home.at >= 0 && operand.kind === "param") {
							homes.set(operand.param.name, home)
						}
					}
					break
				case "import":
					query(source.query)
					for (const bind of source.binds) {
						if (bind.to.kind === "param") {
							aliases.push([bind.to.param.name, bind.param.name])
						}
					}
					break
				case "interior":
					rule(source.rule)
					break
				case "roster":
				case "relation param":
				case "closure":
					break
			}
		}
	}
	query(read.query)
	const compared = (left: number, right: Operand<ParentColumn>): void => {
		const home = vars.get(left)
		if (home !== undefined && right.kind === "param" && !homes.has(right.param.name)) {
			homes.set(right.param.name, home)
		}
	}
	for (const r of rules) {
		for (const c of [...r.where, ...Arr.flatMap(r.connectives, (k) => k.args)]) {
			compared(c.left.id, c.right)
		}
		for (const b of r.between) {
			compared(b.left.id, b.low)
			compared(b.left.id, b.high)
		}
	}
	for (const [importing, imported] of aliases) {
		const home = homes.get(imported)
		if (home !== undefined && !homes.has(importing)) {
			homes.set(importing, home)
		}
	}
	return homes
}

/** A stored field's value as `fieldText` prints it, read back as the literal of its kind. */
const literalOfText = (
	field: ProgramField,
	text: string,
	handleOf: (code: number) => string
): TypedLiteral => {
	switch (field.kind) {
		case "int2":
		case "int4":
		case "int8":
		case "tick":
			return { kind: "int", value: BigInt(text) }
		case "numeric":
		case "fixed":
			return { kind: "numeric", value: Numeric.of(text) }
		case "float4":
		case "float8":
			return floatLiteral(Number(text))
		case "money":
			return { kind: "money", value: Money.of(BigInt(text)) }
		case "bool":
			return { kind: "bool", value: text === "t" }
		case "text":
		case "prose":
			return { kind: "text", value: text }
		case "uuid":
			return { kind: "uuid", value: text }
		case "handle":
			return { kind: "handle", handle: handleOf(Number(text)) }
		case "range4":
		case "range8": {
			const [start, end] = Str.split(Str.slice(1, -1)(text), ",")
			return {
				kind: "range",
				start: BigInt(defined(start, `the start of ${text}`)),
				end: BigInt(defined(end, `the end of ${text}`))
			}
		}
		case "vector": {
			const made = VectorText.of(
				Float32Array.from(Arr.map(Str.split(Str.slice(1, -1)(text), ","), Number))
			)
			return made !== undefined
				? { kind: "vector", value: made }
				: assert.fail(`a stored vector ${text}, of 1 to the most components finite`)
		}
	}
}

/** A field's column as text its kind reads back exactly (`literalOfText`): money in minor units, a handle its code. */
const fieldText = (field: ProgramField, column: string): string => {
	switch (field.kind) {
		case "money":
			return `((${column})::pg_catalog.numeric * 100)::pg_catalog.int8::pg_catalog.text`
		case "handle":
			return `(${column})::pg_catalog.int2::pg_catalog.text`
		case "bool":
		case "fixed":
		case "float4":
		case "float8":
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
		case "prose":
		case "range4":
		case "range8":
		case "text":
		case "tick":
		case "uuid":
		case "vector":
			return `(${column})::pg_catalog.text`
	}
}

/**
 * The middle row of `relation` by its primary key, in the transaction `session` holds open: each field's value, in
 * field order.
 */
const middleRow = (
	session: HeldTransaction,
	installed: Judged,
	relation: Stored,
	handleOf: (code: number) => string
): Effect.Effect<ReadonlyArray<TypedLiteral>, SqlError> => {
	const names = installed.installation.names
	const column = (f: ProgramField) => quoteIdent(names.column(relation.name, f.name))
	const table = printObjectName(names.relation(relation.name))
	return Effect.map(
		session.values(
			`SELECT ${Arr.join(
				Arr.map(relation.fields, (f) => fieldText(f, column(f))),
				", "
			)} FROM ${table} ORDER BY ${Arr.join(Arr.map(relation.primaryKey, column), ", ")} ` +
				`LIMIT 1 OFFSET (SELECT pg_catalog.count(*) / 2 FROM ${table})`,
			[]
		),
		(rows) => {
			const row = defined(rows[0], `a stored row of ${relation.name}`)
			return Arr.map(relation.fields, (f, at) => literalOfText(f, String(row[at]), handleOf))
		}
	)
}

/** The values a read is run at, by parameter name, and what they are. */
interface RunValues {
	readonly label: string
	readonly values: Readonly<Record<string, unknown>>
}

/**
 * The values `read` is run at: drawn from the middle row of each stored relation it compares a parameter with or binds
 * a relation parameter of (`homesOf`, `middleRow`), so a keyed read finds its rows, every other parameter at its drawn
 * value; and every parameter at the value the program drew.
 */
export const runValues = (
	session: HeldTransaction,
	installed: Judged,
	c: ProgramCase,
	read: ProgramRead
): Effect.Effect<ReadonlyArray<RunValues>, SqlError> =>
	Effect.gen(function* () {
		if (read.kind !== "query") {
			return [{ label: "of no parameter", values: {} }]
		}
		const codec = defined(
			installed.installation.names.codes.rosters.get(parsedName(c.schema.roster.name)),
			"the installation's codes of the case's roster"
		)
		const byCode = new Map(Arr.map(c.schema.roster.handles, (h) => [codeOf(codec, h), h] as const))
		const handleOf = (code: number) => defined(byCode.get(code), `the handle of code ${code}`)
		const homes = homesOf(read)
		const rows = new Map<Stored, ReadonlyArray<TypedLiteral>>()
		for (const relation of [
			...Arr.map([...homes.values()], (h) => h.relation),
			...Arr.map(read.relations, (r) => r.relation)
		]) {
			if (!rows.has(relation)) {
				const row = yield* middleRow(session, installed, relation, handleOf)
				rows.set(relation, row)
			}
		}
		const drawn = (stored: boolean): Readonly<Record<string, unknown>> =>
			Rec.fromEntries([
				...Arr.map(read.params, (p): readonly [string, unknown] => {
					const home = stored ? homes.get(p.name) : undefined
					const literal =
						home === undefined
							? p.value
							: defined(rows.get(home.relation)?.[home.at], `the stored value of ${p.name}`)
					return [p.name, hostValue(literal, p.type)]
				}),
				...Arr.map(read.relations, (r): readonly [string, unknown] => [
					r.name,
					Arr.map(stored ? [defined(rows.get(r.relation), "a stored row")] : r.rows, (fact) =>
						factRecord(r.relation, fact)
					)
				])
			])
		return [
			{ label: "at stored values", values: drawn(true) },
			{ label: "at its drawn values", values: drawn(false) }
		]
	})

/**
 * What a relation's scans are bounded by: its heap's pages, and its tallest index's height, if any index stands on it;
 * its partial indexes, by name, each of whose predicate conditions a scan through it (`conditioned`); and its GiST
 * indexes, by name, a search of each paying for its candidates (`paidOf`).
 */
export interface RelationPages {
	readonly heap: number
	readonly height: Option.Option<number>
	readonly partial: ReadonlySet<string>
	readonly gist: ReadonlySet<string>
}

/** A scan's relation, qualified by the schema VERBOSE prints beside it, as a regclass reads it. */
const qualifiedRelation = (n: PlanNode): Option.Option<string> =>
	Option.map(
		Option.all({ schema: n.schema, relation: n.relation }),
		({ schema, relation }) => `${quoteIdent(schema)}.${quoteIdent(relation)}`
	)

/**
 * `relation`'s heap pages and its tallest index's height (heightsOf), as pg_class's files hold them now, the names of
 * its partial indexes (pg_index.indpred), and the names of its GiST indexes (pg_am.amname).
 */
const relationPages = (
	session: HeldTransaction,
	read: SuperuserRead,
	relation: string
): Effect.Effect<RelationPages, SqlError> =>
	Effect.gen(function* () {
		const heap = yield* session.values(
			"SELECT (pg_catalog.pg_relation_size($1::text::pg_catalog.regclass) / pg_catalog.current_setting('block_size')::pg_catalog.int8)::pg_catalog.text",
			[relation]
		)
		const indexes = yield* session.values(
			"SELECT pg_catalog.quote_ident(n.nspname) || '.' || pg_catalog.quote_ident(c.relname) " +
				"FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
				"JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE i.indrelid = $1::text::pg_catalog.regclass",
			[relation]
		)
		const partial = yield* session.values(
			"SELECT c.relname::text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
				"WHERE i.indrelid = $1::text::pg_catalog.regclass AND i.indpred IS NOT NULL",
			[relation]
		)
		const gist = yield* session.values(
			"SELECT c.relname::text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid " +
				"JOIN pg_catalog.pg_am AS a ON a.oid = c.relam " +
				"WHERE i.indrelid = $1::text::pg_catalog.regclass AND a.amname = 'gist'",
			[relation]
		)
		const heights = yield* heightsOf(
			read,
			Arr.map(indexes, (row) => String(row[0]))
		)
		return {
			heap: Number(defined(heap[0], `the pages of ${relation}`)[0]),
			height: Arr.match([...heights.values()], {
				onEmpty: () => Option.none(),
				onNonEmpty: (hs) => Option.some(Arr.max(hs, Order.Number))
			}),
			partial: new Set(Arr.map(partial, (row) => String(row[0]))),
			gist: new Set(Arr.map(gist, (row) => String(row[0])))
		}
	})

/** The node types of a bitmap a Bitmap Heap Scan reads, each counted in its scan. */
const bitmapTypes: ReadonlySet<string> = new Set(["Bitmap Index Scan", "BitmapAnd", "BitmapOr"])

/** The scan node types the law bounds, each one relation read; a bitmap's nodes are its heap scan's. */
const scanTypes: ReadonlySet<string> = new Set([
	"Seq Scan",
	"Index Scan",
	"Index Only Scan",
	"Bitmap Heap Scan",
	"Tid Scan",
	"Tid Range Scan"
])

/**
 * The pages a scan of `plan` read: its own (ownPages), never a subplan's or an InitPlan's, and for a bitmap heap scan
 * its bitmap's too.
 */
const scanPages = (n: PlanNode, plan: PlanNode): number =>
	ownPages(n, plan) +
	Arr.reduce(n.children, 0, (sum, c) => (bitmapTypes.has(c.nodeType) ? sum + pagesOf(c) : sum))

/** The index scans that searched for a scan: itself, or a bitmap heap scan's Bitmap Index Scans. */
const searchers = (n: PlanNode): ReadonlyArray<PlanNode> =>
	n.nodeType === "Bitmap Heap Scan"
		? Arr.filter([...planNodes(n)], (c) => c.nodeType === "Bitmap Index Scan")
		: [n]

/**
 * A scan's searches: one an evaluation, and one a key of an array its index condition binds (`= ANY`), each a descent
 * of its own.
 */
const searchesOf = (n: PlanNode): number =>
	Arr.reduce(searchers(n), 0, (sum, s) =>
		Option.exists(s.indexCond, Str.includes("= ANY ("))
			? sum +
				Math.max(
					s.actualLoops,
					Option.getOrElse(s.indexSearches, () => s.actualLoops)
				)
			: sum + s.actualLoops
	)

/**
 * The top-level conjuncts of a condition as EXPLAIN prints it (ruleutils.c get_rule_expr): an AND of its arguments
 * `((a) AND (b) ...)` is split at each ` AND ` its outer parentheses hold directly, outside a quoted literal or
 * identifier (a doubled quote inside one closes and reopens it); any other condition is its own one conjunct.
 */
const topConjuncts = (condition: string): ReadonlyArray<string> => {
	const depthAfter: Array<number> = []
	let depth = 0
	let quote: string | undefined
	for (const c of condition) {
		if (quote !== undefined) {
			quote = c === quote ? undefined : quote
		} else if (c === "'" || c === '"') {
			quote = c
		} else {
			depth += c === "(" ? 1 : c === ")" ? -1 : 0
		}
		depthAfter.push(quote === undefined ? depth : -1)
	}
	const enclosed =
		Str.startsWith("(")(condition) &&
		Option.contains(
			Arr.findFirstIndex(depthAfter, (d) => d === 0),
			condition.length - 1
		)
	const at = enclosed ? 1 : 0
	const inner = enclosed ? Str.slice(1, -1)(condition) : condition
	const conjuncts: Array<string> = []
	let start = 0
	for (let i = 0; i < inner.length; i++) {
		if (depthAfter[i + at] === at && Str.startsWith(" AND ", i)(inner)) {
			conjuncts.push(Str.slice(start, i)(inner))
			start = i + " AND ".length
		}
	}
	return [...conjuncts, Str.slice(start)(inner)]
}

/** The plans of the SubPlans a node runs, each the plan of a subquery expression of its conditions or its output. */
const subplanRoots = (n: PlanNode): ReadonlyArray<PlanNode> =>
	Arr.filter(n.children, (c) => Option.contains(c.parentRelationship, "SubPlan"))

/** The names of the SubPlans a node runs (`SubPlan exists_1`), the subquery expressions of its conditions. */
const subplansOf = (n: PlanNode): ReadonlyArray<string> =>
	Arr.flatMap(subplanRoots(n), (c) => Option.toArray(c.subplanName))

/** Whether `conjunct` runs the SubPlan named `name` (`SubPlan exists_1`, never `SubPlan exists_10`). */
const runs = (conjunct: string, name: string): boolean =>
	Arr.some(Str.split(name)(conjunct).slice(1), (after) =>
		Option.match(Str.charAt(0)(after), {
			onNone: () => true,
			onSome: (c) => !identifierCharacter(c)
		})
	)

/**
 * Whether a scan's filter conditions its own row: a top-level conjunct that runs none of its SubPlans (topConjuncts).
 * A conjunct that runs one tests the row against another relation's rows, a join the scan is the outer input of, as a
 * Nested Loop's outer is, its condition the SubPlan's index conditions: the scan reads every row to ask it.
 */
const filtersOwnRow = (n: PlanNode): boolean =>
	Option.exists(n.filter, (filter) =>
		Arr.some(topConjuncts(filter), (c) => !Arr.some(subplansOf(n), (s) => runs(c, s)))
	)

/**
 * Whether a scan's own read conditions its rows: an index condition, a recheck, a filter of its own row
 * (filtersOwnRow), a tuple id, or the predicate of a partial index of `partial` it searches through (`searchers`), a
 * condition of the read the plan prints none of where the predicate implies it (createplan.c create_indexscan_plan
 * drops each qual the predicate implies).
 */
const conditioned = (n: PlanNode, partial: ReadonlySet<string>): boolean =>
	Option.isSome(n.indexCond) ||
	Option.isSome(n.recheckCond) ||
	filtersOwnRow(n) ||
	n.nodeType === "Tid Scan" ||
	n.nodeType === "Tid Range Scan" ||
	Arr.some(searchers(n), (s) => Option.exists(s.index, (i) => partial.has(i)))

/** Whether a top-level conjunct of a filter (topConjuncts) is an arm's exclusion (sql/bind.ts excludedArm). */
const excludesArm = (conjunct: string): boolean =>
	Arr.every(topConjuncts(conjunct), Str.endsWith(" IS NOT TRUE"))

/**
 * Whether a scan reads an arm of an OR read by its arms past its first (sql/bind.ts Binder `#armed`): through an index
 * condition (`searchers`), its filter each arm before it excluded alone (`excludesArm`), which no index condition
 * holds. The rows its filter removes are rows its index condition matched that an earlier arm holds, each read by that
 * arm.
 */
const excludesEarlierArms = (n: PlanNode): boolean =>
	Arr.some(searchers(n), (s) => Option.isSome(s.indexCond)) &&
	Option.exists(n.filter, (filter) => Arr.every(topConjuncts(filter), excludesArm))

/** A join's conditions: its Join Filter, its hash keys and its merge keys. */
const joinConditions = (n: PlanNode): ReadonlyArray<string> => [
	...(n.joinFilter.kind === "filter" ? [n.joinFilter.condition] : []),
	...Option.toArray(n.hashCond),
	...Option.toArray(n.mergeCond)
]

/** Whether `condition` reads a column of the occurrence aliased `alias` (`alias.column`, as VERBOSE qualifies it). */
const reads = (condition: string, alias: string): boolean =>
	Arr.some(Str.split(`${alias}.`)(condition).slice(0, -1), (before) =>
		Option.match(Str.charAt(before.length - 1)(before), {
			onNone: () => true,
			onSome: (c) => !identifierCharacter(c)
		})
	)

/** Whether `c` may stand inside an unquoted identifier VERBOSE prints: a letter, a digit, `_` or `$`. */
const identifierCharacter = (c: string): boolean =>
	(c >= "A" && c <= "Z") ||
	(c >= "a" && c <= "z") ||
	(c >= "0" && c <= "9") ||
	c === "_" ||
	c === "$"

/**
 * How a read keys one evaluation of an occurrence: the searches a keyed path makes and the rows it pays for, `of` what
 * they are, the rows it matches or a GiST search's candidates (`paidOf`). A scan's own read keys it by its searches
 * (searchesOf) and the rows it pays for; a Nested Loop whose conditions read the occurrence on its inner side keys it by
 * one search a row of the join's other input, matching at most the rows the join returns (`drivesInner`).
 */
interface Keying extends Paid {
	readonly by: string
	readonly searches: number
}

/** The rows a keyed read pays for, over all of its loops as its print admits them, and what they are (see the header). */
interface Paid {
	readonly rows: Totals
	readonly of: "rows" | "candidates"
}

/**
 * The rows a scan's own conditions admitted over all of its loops (see the header): those it returns, or, where a
 * SubPlan of it ran more often, as many as that SubPlan's runs. A filter tests its conjuncts cheapest first
 * (createplan.c order_qual_clauses), its own row's operators before a SubPlan, which costs its plan's run, and a
 * SubPlan runs once a row it tests (nodeSubplan.c ExecScanSubPlan): the first a row of the filter reaches ran once for
 * each row every condition of the scan's own row met, each a leaf entry and a heap tuple the scan read to test it
 * against another relation's rows, which no plan of the read tests fewer of. A SubPlan of its output runs at most once
 * a row it returns; a hashed one, which fills its table (nodeSubplan.c buildSubPlanHash), and one of its index
 * condition (nodeIndexscan.c ExecIndexEvalRuntimeKeys) run once an evaluation, at most one row an evaluation past them.
 */
const admitted = (n: PlanNode): Totals => {
	const tested = Arr.reduce(subplanRoots(n), 0, (most, s) => Math.max(most, s.actualLoops))
	return { least: Math.max(n.returned.least, tested), most: Math.max(n.returned.most, tested) }
}

/**
 * What a scan's own read pays for (see the header), its relation's GiST indexes `gist`: where it searches one
 * (`searchers`), its candidates, the rows its search matched (selectedRows); else the rows its own conditions admitted
 * (`admitted`).
 */
const paidOf = (n: PlanNode, gist: ReadonlySet<string>): Paid =>
	Arr.some(searchers(n), (s) => Option.exists(s.index, (i) => gist.has(i)))
		? { rows: selectedRows(n), of: "candidates" }
		: { rows: admitted(n), of: "rows" }

/**
 * How many of a node's rows the plan above it asks for: `every` one, or `taken`, as many as a Limit above it takes,
 * each node between reading its input lazily (asksOf), which stops the node at the rows it has returned when the Limit
 * has its count: a take's or a page's first rows, and each row a node between passes over (a Unique's duplicates among
 * them). The statement asks every row of its plan.
 */
type Demand = "every" | "taken"

/**
 * How a node, asked `asked` itself, asks its input `input` for rows, as PostgreSQL 19's executor runs it
 * (src/backend/executor/node*.c).
 */
type Asks = (asked: Demand, n: PlanNode, input: PlanNode) => Demand

/** A node that reads its input a row at a time as it returns rows, so it stops when the plan above stops asking. */
const lazily: Asks = (asked) => asked

/** A node that reads its input through, before it returns its first row or past the rows the plan above takes. */
const through: Asks = () => "every"

/** A Limit, which reads its input until it has returned its count (nodeLimit.c ExecLimit). */
const takes: Asks = () => "taken"

/**
 * A Nested Loop, which reads its outer input lazily and its inner through for each outer row, but for a semi-join's
 * or an anti-join's first match (nodeNestloop.c ExecNestLoop).
 */
const outerLazily: Asks = (asked, _, input) =>
	Option.contains(input.parentRelationship, "Outer") ? asked : "every"

/**
 * An Aggregate or a SetOp, which reads its input lazily under its Sorted strategy, a group at a time (nodeAgg.c
 * agg_retrieve_direct, nodeSetOp.c setop_retrieve_sorted), and through under any other: a hash table's of every row
 * (agg_fill_hash_table, setop_fill_hash_table), and a Plain aggregate's one group of them all.
 */
const sortedLazily: Asks = (asked, n) => (Option.contains(n.strategy, "Sorted") ? asked : "every")

/**
 * How each PostgreSQL 19 plan node that reads an input asks it for rows (Asks), by its node type (explain.c
 * ExplainNode); a scan of no input asks none. ExecProcNode runs a node for its next row, and a lazy node reads its
 * inputs only as far as that row needs: a Result, a ProjectSet, a LockRows and a Subquery Scan the next input row; an
 * Append its members in turn; a Merge Append and a Gather Merge the next row of the input whose row they returned last;
 * a Gather its workers' queues and its own plan; a Merge Join each input as far as its merge reaches; a Hash Join the
 * next row of its outer input, its inner the Hash; a Materialize and a Memoize the row past those they hold; a Unique
 * rows up to one unequal to the last it returned; a Group and an Incremental Sort the next presorted group; a Recursive
 * Union each term's next row. A node read through: a Sort, which sorts every row before it returns its first; a Hash,
 * which builds its table of every row (nodeHash.c MultiExecPrivateHash); a Bitmap Heap Scan, a BitmapAnd and a
 * BitmapOr, each reading a bitmap built whole; a ModifyTable, which the statement runs to its input's end; a WindowAgg,
 * which reads its partition as far as its window functions' frames ask (nodeWindowAgg.c spool_tuples), the whole
 * partition for some, which its plan leaves unshown; and a Foreign Scan or a Custom Scan, an extension's to run.
 */
const asksOf: Readonly<Record<string, Asks>> = {
	Result: lazily,
	ProjectSet: lazily,
	ModifyTable: through,
	Append: lazily,
	"Merge Append": lazily,
	"Recursive Union": lazily,
	BitmapAnd: through,
	BitmapOr: through,
	"Nested Loop": outerLazily,
	"Merge Join": lazily,
	"Hash Join": lazily,
	Gather: lazily,
	"Gather Merge": lazily,
	"Bitmap Heap Scan": through,
	"Subquery Scan": lazily,
	"Foreign Scan": through,
	"Custom Scan": through,
	Materialize: lazily,
	Memoize: lazily,
	Sort: through,
	"Incremental Sort": lazily,
	Group: lazily,
	Aggregate: sortedLazily,
	WindowAgg: through,
	Unique: lazily,
	SetOp: sortedLazily,
	LockRows: lazily,
	Limit: takes,
	Hash: through
}

/**
 * What `n`, asked `asked`, asks its input `input` for: every row of a subquery expression's plan, a SubPlan's or an
 * InitPlan's, which the expression reads as its sub-link needs (an EXISTS its first row, an ARRAY every row), else as
 * `n`'s node type asks (asksOf).
 */
const inputDemand = (n: PlanNode, input: PlanNode, asked: Demand): Demand =>
	Option.exists(input.parentRelationship, (r) => r === "SubPlan" || r === "InitPlan")
		? "every"
		: defined(asksOf[n.nodeType], `how a ${n.nodeType} reads its input`)(asked, n, input)

/**
 * What keys the scan `n`'s own read, asked `asked`, its relation's partial indexes `partial`: the conditions it reads its
 * rows by (`conditioned`), or the Limit above it, which stops it at the rows it returns (`taken`), so it asks one search
 * an evaluation and those rows; nothing where it conditions none and is asked every row.
 */
const ownKey = (n: PlanNode, asked: Demand, partial: ReadonlySet<string>): Option.Option<string> =>
	conditioned(n, partial)
		? Option.some("its own conditions")
		: asked === "taken"
			? Option.some("the Limit above it")
			: Option.none()

/**
 * Whether the join `join` evaluates its input `toward` once a row of its other input, so its conditions key each of
 * those evaluations: a Nested Loop's inner input, run again for each outer row (nodeNestloop.c ExecNestLoop, its
 * parameters the outer row's values). A Hash Join's inner input its Hash reads through once, every row of it
 * (nodeHash.c MultiExecPrivateHash), and a Hash Join's or a Merge Join's outer input is read once, a row at a time: the
 * join's conditions pair the rows each read returns and key no read of either, so a scan beneath is bounded by its own
 * read (`ownKey`), a whole read where it conditions none.
 */
const drivesInner = (join: PlanNode, toward: PlanNode): boolean =>
	join.nodeType === "Nested Loop" && Option.contains(toward.parentRelationship, "Inner")

/**
 * The keyings of the scan `n` under `ancestors`, its plan's nodes from the root to its parent, asked `asked`, its
 * relation's `pages`: its own read's (`ownKey`), by what it pays for (`paidOf`); an arm's past the first of an OR read
 * by its arms (`excludesEarlierArms`), by the rows its index condition matched, those its exclusion of the arms before
 * it removed among them; and the nearest join's above it whose conditions read its occurrence, where that join evaluates
 * the scan's side once a row of its other input (`drivesInner`).
 */
const keyingsOf = (
	n: PlanNode,
	ancestors: ReadonlyArray<PlanNode>,
	asked: Demand,
	pages: RelationPages
): ReadonlyArray<Keying> => {
	const own: ReadonlyArray<Keying> = [
		...Option.match(ownKey(n, asked, pages.partial), {
			onNone: () => [],
			onSome: (by) => [{ by, searches: searchesOf(n), ...paidOf(n, pages.gist) }]
		}),
		...(excludesEarlierArms(n)
			? [
					{
						by: "its index condition, its exclusion of the arms before it past it",
						searches: searchesOf(n),
						rows: selectedRows(n),
						of: "rows" as const
					}
				]
			: [])
	]
	const nearest = Option.flatMap(n.alias, (alias) =>
		Arr.findLastIndex(ancestors, (a) => Arr.some(joinConditions(a), (c) => reads(c, alias)))
	)
	return Option.match(nearest, {
		onNone: () => own,
		onSome: (at) => {
			const join = defined(ancestors[at], "the join that reads the occurrence")
			const toward = ancestors[at + 1] ?? n
			if (!drivesInner(join, toward)) {
				return own
			}
			const other = Arr.filter(join.children, (c) => c !== toward)
			return [
				...own,
				{
					by: `the ${join.nodeType} that reads it`,
					searches: Arr.reduce(other, 0, (sum, c) => sum + c.returned.most),
					rows: join.returned,
					of: "rows"
				}
			]
		}
	})
}

/** A scan as a problem names it: its type, its occurrence's alias and its index. */
const scanText = (n: PlanNode): string =>
	`${n.nodeType}${Option.match(n.alias, { onNone: () => "", onSome: (a) => ` of ${a}` })}${Option.match(
		n.index,
		{ onNone: () => "", onSome: (i) => ` using ${i}` }
	)}`

/** A scan's bound under the law (see the header), asked `asked`: the pages and what they are. */
const boundOf = (
	n: PlanNode,
	ancestors: ReadonlyArray<PlanNode>,
	asked: Demand,
	pages: RelationPages
): { readonly pages: number; readonly what: string } => {
	const whole = {
		pages: n.actualLoops * pages.heap,
		what: `a whole read, ${n.actualLoops} evaluations of the heap's ${pages.heap} pages`
	}
	return Option.match(pages.height, {
		onNone: () => whole,
		onSome: (height) =>
			Arr.match(keyingsOf(n, ancestors, asked, pages), {
				onEmpty: () => whole,
				onNonEmpty: (keyings) =>
					Arr.reduce(
						Arr.map(keyings, (k) => ({
							pages: 2 * (k.searches * height + k.rows.most),
							what: `a keyed read by ${k.by}, 2 × (${k.searches} searches of ${height} levels + ${admittedText(k.rows, k.of)})`
						})),
						{ pages: 0, what: "" },
						(widest, b) => (b.pages > widest.pages ? b : widest)
					)
			})
	})
}

/** A node of a plan: its ancestors, from the root to its parent, and what the plan above asks of it. */
interface Placed {
	readonly node: PlanNode
	readonly ancestors: ReadonlyArray<PlanNode>
	readonly asked: Demand
}

/** Each node of `plan`, under `ancestors` and asked `asked`, with what each asks of its inputs (inputDemand). */
const placed = (
	plan: PlanNode,
	ancestors: ReadonlyArray<PlanNode>,
	asked: Demand
): ReadonlyArray<Placed> => [
	{ node: plan, ancestors, asked },
	...Arr.flatMap(plan.children, (c) => placed(c, [...ancestors, plan], inputDemand(plan, c, asked)))
]

/**
 * The scans of `plan` the law bounds, placed (`placed`): each of one relation (`scanTypes`) evaluated at least once,
 * but a scan of PostgreSQL's catalogs, its alias among `catalog` (LawScope `catalog`).
 */
const boundedScans = (plan: PlanNode, catalog: ReadonlySet<string>): ReadonlyArray<Placed> =>
	Arr.filter(
		placed(plan, [], "every"),
		({ node: n }) =>
			scanTypes.has(n.nodeType) &&
			n.actualLoops > 0 &&
			!Option.exists(n.alias, (a) => catalog.has(a))
	)

/** The relation a scan reads, qualified (`qualifiedRelation`); a scan of none fails, named after `label`. */
const relationOf = (n: PlanNode, label: string): string =>
	Option.getOrElse(qualifiedRelation(n), () =>
		assert.fail(`${label}: a ${n.nodeType} of no relation`)
	)

/**
 * The page law over `plan`, a run of a read as EXPLAIN (ANALYZE, BUFFERS, VERBOSE) printed it, named `label`: the
 * problem of each scan it bounds (`boundedScans`, `catalog` the aliases of the catalogs it reads) that reads past its
 * bound (see the header), `pages` each relation's by its qualified name; none where every scan reads within its bound.
 */
export const scanProblems = (
	plan: PlanNode,
	label: string,
	catalog: ReadonlySet<string>,
	pages: ReadonlyMap<string, RelationPages>
): ReadonlyArray<string> =>
	Arr.flatMap(boundedScans(plan, catalog), ({ node: n, ancestors, asked }) => {
		const relation = relationOf(n, label)
		const bound = boundOf(
			n,
			ancestors,
			asked,
			defined(pages.get(relation), `the pages of ${relation}`)
		)
		return scanPages(n, plan) > bound.pages
			? [
					`${label}: its ${scanText(n)} read ${scanPages(n, plan)} pages, past ${bound.pages} (${bound.what})`
				]
			: []
	})

/**
 * The page law over `read` run at `run`, its scope's advice in force in the transaction `session` holds open (plannedScope
 * holds it): each scan's problem (`scanProblems`), each named after the read and its values; none where every scan
 * reads within its bound. `known` caches each relation's pages for the state the transaction stands in.
 */
export const pageLaw = (
	session: HeldTransaction,
	superuser: SuperuserRead,
	read: ServedRead,
	run: RunValues,
	known: Map<string, RelationPages>
): Effect.Effect<ReadonlyArray<string>, SqlError | MalformedPlan> =>
	Effect.gen(function* () {
		const plan = yield* advisedExplain(
			session,
			read.scope.statements[0].sql,
			read.params(run.values)
		)
		const catalog = new Set(read.scope.catalog)
		const label = `${read.scope.label} ${run.label}`
		for (const relation of new Set(
			Arr.map(boundedScans(plan, catalog), ({ node }) => relationOf(node, label))
		)) {
			known.set(
				relation,
				known.get(relation) ?? (yield* relationPages(session, superuser, relation))
			)
		}
		return scanProblems(plan, label, catalog, known)
	})
