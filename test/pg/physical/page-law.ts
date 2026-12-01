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
 * - A keyed read, a scan whose read conditions its rows (an index condition, a filter, a recheck, a tuple id) of a
 *   relation some index stands on: at most 2 × (S × h + R) pages, S its searches (one an evaluation, one a key of an
 *   array its index condition binds), h the tallest index of its relation (its levels, root to leaf), R the rows it
 *   returns, every condition of it met. The constant 2 is derived from the B-tree and the heap: one search descends h
 *   pages to the leaf holding its first entry and ends on at most one leaf past its last; each row it returns is one
 *   entry on a leaf and one tuple on a heap page, so it pays at most a leaf page and a heap page. A keyed read is so
 *   within S × (h + 1) + 2R pages, and S × (h + 1) ≤ 2 × S × h for h ≥ 1, an index of one page its root and its leaf.
 *   A read that sweeps a relation for a few rows, or an index whose condition leaves its rows unbound, past them.
 * - A whole read, a scan that conditions nothing, or one of a relation no index stands on: at most W pages an
 *   evaluation, W the smallest structure that holds every column it reads, as pg_class's files hold them now
 *   (pg_relation_size): the heap, or a covering index read index-only, which reads its own pages and each heap page
 *   its visibility map does not prove all-visible. No state the law reads has an all-visible page, each state's rows
 *   inserted by its own open transaction, which no VACUUM marks visible to all (test/support/advice.ts PgClassState),
 *   so a covering index costs its pages and the heap's, and W is the heap's pages. An index walked for every row reads
 *   its pages beside the heap's, past W.
 *
 * A scan of PostgreSQL's catalogs (LawScope `catalog`) is PostgreSQL's to plan and is left out, as the budget leaves it.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect"
import type { MalformedPlan, PlanNode } from "#bench/harness/explain.ts"
import { planNodes } from "#bench/harness/explain.ts"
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
			return made.ok
				? { kind: "vector", value: made.value }
				: assert.fail(`a stored vector ${text}: ${made.error.message}`)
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
export interface RunValues {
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

/** What a relation's scans are bounded by: its heap's pages, and its tallest index's height, if any index stands on it. */
export interface RelationPages {
	readonly heap: number
	readonly height: Option.Option<number>
}

/** A scan's relation, qualified by the schema VERBOSE prints beside it, as a regclass reads it. */
const qualifiedRelation = (n: PlanNode): Option.Option<string> =>
	Option.map(
		Option.all({ schema: n.schema, relation: n.relation }),
		({ schema, relation }) => `${quoteIdent(schema)}.${quoteIdent(relation)}`
	)

/** `relation`'s heap pages and its tallest index's height (heightsOf), as pg_class's files hold them now. */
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
		const heights = yield* heightsOf(
			read,
			Arr.map(indexes, (row) => String(row[0]))
		)
		return {
			heap: Number(defined(heap[0], `the pages of ${relation}`)[0]),
			height: Arr.match([...heights.values()], {
				onEmpty: () => Option.none(),
				onNonEmpty: (hs) => Option.some(Arr.max(hs, Order.Number))
			})
		}
	})

/** A node's shared buffers, its children's among them. */
const totalPages = (n: PlanNode): number => n.buffers.sharedHit + n.buffers.sharedRead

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

/** The pages a scan read: its own buffers, and for a bitmap heap scan its bitmap's too, never a subplan's. */
const scanPages = (n: PlanNode): number =>
	totalPages(n) -
	Arr.reduce(n.children, 0, (sum, c) => (bitmapTypes.has(c.nodeType) ? sum : sum + totalPages(c)))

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

/** Whether a scan's own read conditions its rows: an index condition, a recheck, a filter, or a tuple id. */
const conditioned = (n: PlanNode): boolean =>
	Option.isSome(n.indexCond) ||
	Option.isSome(n.recheckCond) ||
	Option.isSome(n.filter) ||
	n.nodeType === "Tid Scan" ||
	n.nodeType === "Tid Range Scan"

/** A node's rows over all of its loops. */
const rowsOf = (n: PlanNode): number => n.actualRows * n.actualLoops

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
 * How a read keys one evaluation of an occurrence: the searches a keyed path makes and the rows it matches. A scan's own
 * conditions key it by its searches (searchesOf) and the rows it returns; a join whose conditions read the occurrence
 * keys it by one search a row of the join's other input, matching at most the rows the join returns.
 */
interface Keying {
	readonly by: string
	readonly searches: number
	readonly rows: number
}

/**
 * The keyings of the scan `n` under `ancestors`, its plan's nodes from the root to its parent: its own conditions', and
 * the nearest join's above it whose conditions read its occurrence.
 */
const keyingsOf = (n: PlanNode, ancestors: ReadonlyArray<PlanNode>): ReadonlyArray<Keying> => {
	const own: ReadonlyArray<Keying> = conditioned(n)
		? [{ by: "its own conditions", searches: searchesOf(n), rows: rowsOf(n) }]
		: []
	const nearest = Option.flatMap(n.alias, (alias) =>
		Arr.findLastIndex(ancestors, (a) => Arr.some(joinConditions(a), (c) => reads(c, alias)))
	)
	return Option.match(nearest, {
		onNone: () => own,
		onSome: (at) => {
			const join = defined(ancestors[at], "the join that reads the occurrence")
			const toward = ancestors[at + 1] ?? n
			const other = Arr.filter(join.children, (c) => c !== toward)
			return [
				...own,
				{
					by: `the ${join.nodeType} that reads it`,
					searches: Arr.reduce(other, 0, (sum, c) => sum + rowsOf(c)),
					rows: rowsOf(join)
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

/** A scan's bound under the law (see the header): the pages and what they are. */
const boundOf = (
	n: PlanNode,
	ancestors: ReadonlyArray<PlanNode>,
	pages: RelationPages
): { readonly pages: number; readonly what: string } => {
	const whole = {
		pages: n.actualLoops * pages.heap,
		what: `a whole read, ${n.actualLoops} evaluations of the heap's ${pages.heap} pages`
	}
	return Option.match(pages.height, {
		onNone: () => whole,
		onSome: (height) =>
			Arr.match(keyingsOf(n, ancestors), {
				onEmpty: () => whole,
				onNonEmpty: (keyings) =>
					Arr.reduce(
						Arr.map(keyings, (k) => ({
							pages: 2 * (k.searches * height + k.rows),
							what: `a keyed read by ${k.by}, 2 × (${k.searches} searches of ${height} levels + ${k.rows} rows)`
						})),
						{ pages: 0, what: "" },
						(widest, b) => (b.pages > widest.pages ? b : widest)
					)
			})
	})
}

/** Each node of `plan` under `ancestors`, with its own ancestors, from the root to its parent. */
const placed = (
	plan: PlanNode,
	ancestors: ReadonlyArray<PlanNode>
): ReadonlyArray<readonly [PlanNode, ReadonlyArray<PlanNode>]> => [
	[plan, ancestors],
	...Arr.flatMap(plan.children, (c) => placed(c, [...ancestors, plan]))
]

/**
 * The page law over `read` run at `run`, its scope's advice in force in the transaction `session` holds open (plannedScope
 * holds it): each scan's problem (see the header), each named after the read and its values; none where every scan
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
		const problems: Array<string> = []
		for (const [n, ancestors] of placed(plan, [])) {
			if (
				!scanTypes.has(n.nodeType) ||
				n.actualLoops === 0 ||
				Option.exists(n.alias, (a) => catalog.has(a))
			) {
				continue
			}
			const relation = Option.getOrElse(qualifiedRelation(n), () =>
				assert.fail(`${read.scope.label}: a ${n.nodeType} of no relation`)
			)
			const cached = known.get(relation)
			const pages = cached ?? (yield* relationPages(session, superuser, relation))
			known.set(relation, pages)
			const bound = boundOf(n, ancestors, pages)
			if (scanPages(n) > bound.pages) {
				problems.push(
					`${read.scope.label} ${run.label}: its ${scanText(n)} read ${scanPages(n)} pages, past ${bound.pages} (${bound.what})`
				)
			}
		}
		return problems
	})
