import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type Expr,
	type FromItem,
	type FromSource,
	type NameKey,
	nameKey,
	type ObjectName,
	type OperandSelect,
	type SelectCore,
	levelConditions,
	overRowsOf,
	readConditions,
	returnsSet,
	selectColumns,
	type SetOperand,
	type SqlStatement,
	statedSourceAlias
} from "#compiler/sql/ast.ts"
import {
	and,
	core as core0,
	derived as derivedItem,
	eq,
	exists,
	exprText,
	lit,
	not,
	operandSelect,
	or,
	rewrittenInside,
	target as targetOf,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import type { Alias } from "#compiler/sql/naming.ts"
import {
	type JoinedMember,
	type JoinMember,
	type PlanItem,
	type PlanLevel,
	type PlanName,
	type ReadPlan,
	scannedItems
} from "#compiler/sql/plan.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import {
	holdsPlaceholder,
	holdsVolatile,
	identityHooks,
	callsVolatile,
	Transform,
	transformQuery,
	transformStatement,
	visitLevelExpr
} from "#compiler/sql/transform.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/**
 * Print same-row: an existence test of a level's own row reads no relation for it.
 *
 * A level that reads a stored table `T` as `o`, every row of it a row of `T` (an item of its FROM list, or the first or an
 * inner or cross step of a join chain there, never a LEFT JOIN's source, whose row may be absent), may test each row by
 * an EXISTS whose query reads `T` again as `a` at `o`'s own columns: a core of the one FROM item `a` whose WHERE states,
 * for each column `c` of `a` its query reads anywhere, `a.c = o.c`, or `a.c = X` where the level's own WHERE states
 * `o.c = X`, X a placeholder or a literal (Timeback's filters, a listing's key tested by a projection of its LiveEntry
 * at the key's identifier, qti-pie filters.ts `matching`, and each of a required clause's failures at it). Every row of
 * `a` the equalities admit agrees with `o` at every column the query reads, and `o`'s row is one of them: the query
 * reads, of `a`, exactly `o`'s values, so its rows are those of the same core over no FROM item at all, each column of
 * `a` read as `o`'s, the equalities dropped (every column is NOT NULL, so each is `o.c = o.c` or one the level states).
 * Where the columns it equates so hold a unique key of `T` (Keyed), `a`'s one row is `o`'s, and it may read any column
 * of it. Each equality must be identity (Identical, sql/bind.ts ColumnPgTypes `identity`), so equal values are one
 * value; a float's (-0 = 0) is not, and a column of a view is no stored table's.
 * Only its row count may differ (one row where `T` held several at those columns), which no existence test reads: the
 * fold is made only inside a query an EXISTS reads for existence alone, through derived tables of one item, UNION and
 * UNION ALL arms and parenthesized queries of no grouping, aggregate, window, OFFSET or LIMIT (`existenceOnly`).
 *
 * The plan this saves is a read of `T` per row of the level, at its key, beneath a fence (sql/bind.ts `existing`): at
 * 4.93M rows of Timeback's items, a filter tested by two such reads per key measured 21 s where the same filter over the
 * key's own row measured 1.9 s (research SEMI-JOIN m3). A test folded whole, its query a core of no FROM item under
 * derived tables of no condition, is its WHERE itself, `EXISTS (SELECT … WHERE w)` being `w` (`collapsed`), so no
 * subplan is run for it at all.
 *
 * The fold reads the bound statement (sql/bind.ts bindStatement, `sameRowBound`), the one PostgreSQL is sent, after
 * every rewrite of the binding: every read is a bound `read`, its conditions its access's bindings and its level's
 * WHERE alike (sql/ast.ts readConditions), so a leaf the binding sought at `o`'s columns (`a.c = o.c` moved into its
 * seek, the correlation a logical leaf states only through its reader's restriction) is folded as one that states it,
 * and no later pass binds the folded read again. Its plan keeps the statement's (`sameRowBound`): the folded read's
 * item, and each level of a query the fold deleted, gone, and the driver's index read needing what it reads now.
 *
 * Each level is folded after the levels inside it (a Transform's core hook runs on its core's rebuilt children), so a
 * read correlated to a read that is itself folded is folded at the outer level next, its references renamed by then.
 * The pass changes no result: every rewrite is the equivalence above, under the level's own WHERE.
 *
 * Only a read is folded, a SELECT statement of no data-modifying WITH (`readsOnly`), whose every scan reads the
 * statement's one snapshot, every table's key
 * immediate (physical/ddl/tables.ts: no key is deferrable), so `a`'s row at `o`'s key is `o`'s very row. A write
 * (UPDATE, DELETE, MERGE, an INSERT's ON CONFLICT DO UPDATE) may re-read its rows under EvalPlanQual: a concurrent update
 * swaps the row's new version into `o` while a scan of `a` would read the snapshot's, so the two differ there and
 * no fold stands (Neon r14 c). grizzle locks no read (no FOR UPDATE or FOR SHARE).
 */

/** A read of `T` a level's every row has: its alias, its table's key, and the columns its level's WHERE fixes. */
interface Driver {
	readonly alias: string
	readonly table: NameKey
	readonly fixed: ReadonlyMap<string, string>
	/** The column of the driver that holds a column of `T`'s (DriverColumn): a stored read's every column is held. */
	readonly column: (column: string) => DriverColumn
	/**
	 * The column of the driver a fold reads a column of `T`'s at: the one that holds it, or, of a derived table's row
	 * (DerivedDriver), an output the fold adds for it (`added`).
	 */
	readonly expose: (column: string) => string
}

/**
 * Whether a driver holds a column of its table (Driver `column`): `held` under its name in the driver, `unheld` where
 * no output of a derived table's delivers it yet, which no equality of a leaf can name.
 */
type DriverColumn = { readonly kind: "held"; readonly name: string } | { readonly kind: "unheld" }

/**
 * A derived table every row of which is one row of a stored table (`derivedDriver`): its query one core reading the
 * table alone (`inner`), of no grouping, DISTINCT, aggregate or window, under clauses that keep or drop its rows (an
 * ORDER BY, a LIMIT, an OFFSET, a fence), its outputs the columns it delivers, and the outputs a fold adds to it.
 */
interface DerivedDriver {
	readonly source: Extract<FromSource, { readonly kind: "derived" }>
	readonly inner: string
	readonly added: Map<string, string>
}

/**
 * Whether the equality of a column of a stored table is identity (sql/bind.ts ColumnPgTypes `identity`, ir/scalar.ts
 * equalityIsIdentity): two values it holds equal are one value, so a row equal to the driver's at the column holds the
 * driver's very value there. False for a float's (-0 = 0), and for a column the catalog holds no table of.
 */
export type Identical = (table: NameKey, column: string) => boolean

/**
 * Whether `columns` hold a unique key of a stored table (sql/bind.ts BindTable `keys`): a row equal to the driver's at
 * every one of them by an equality that is identity is the driver's row itself, so a fold may read every column of it.
 */
export type Keyed = (table: NameKey, columns: ReadonlySet<string>) => boolean

/** What a fold reads beside its level's drivers: the identity of each column's equality (Identical). */
interface Folding {
	readonly drivers: ReadonlyArray<Driver>
	readonly identical: Identical
	readonly keyed: Keyed
	readonly equal: Equal
}

/** A qualified column of a bound statement. */
interface Column {
	readonly table: string
	readonly column: string
}

/**
 * Whether two columns hold one value in every row of the level that declares the source `at` (`equalities`): the
 * classes of the equalities its level and the levels around it state.
 */
type Equal = (at: string, a: Column, b: Column) => boolean

/** The key of a column in a class (Equal): its alias and its name, each alias minted once a statement. */
const columnKey = (c: Column): string => `${c.table}.${c.column}`

/**
 * The cores directly beneath a core: each core its expressions, its FROM's derived tables and set operations hold,
 * not the cores beneath those.
 */
class ChildCores extends Transform {
	readonly found: Array<SelectCore> = []

	constructor() {
		super(identityHooks)
	}

	override core(c: SelectCore): SelectCore {
		this.found.push(c)
		return c
	}
}

/**
 * Where a level's classes stand (Classes): the statement's top, of no enclosing level, or a level nested in another,
 * whose classes it starts from.
 */
type Scope = { readonly kind: "top" } | { readonly kind: "nested"; readonly outer: Classes }

/** The statement's top scope (Scope). */
const topScope: Scope = { kind: "top" }

/** A union-find of columns (Equal), each level's its enclosing level's and its own equalities. */
class Classes {
	readonly #parent: Map<string, string>

	constructor(scope: Scope, pairs: ReadonlyArray<readonly [string, string]>) {
		this.#parent = new Map(scope.kind === "nested" ? scope.outer.#parent : [])
		for (const [a, b] of pairs) {
			this.union(a, b)
		}
	}

	find(k: string): string {
		const p = this.#parent.get(k)
		if (p === undefined || p === k) {
			return k
		}
		const root = this.find(p)
		this.#parent.set(k, root)
		return root
	}

	union(a: string, b: string): void {
		const ra = this.find(a)
		const rb = this.find(b)
		if (ra !== rb) {
			this.#parent.set(ra, rb)
		}
	}

	/** Every column of `k`'s class. */
	classOf(k: string): ReadonlyArray<string> {
		const root = this.find(k)
		return [...this.#parent.keys(), k].filter((c) => this.find(c) === root)
	}
}

/**
 * The classes of a bound statement's equalities of identity at each source it declares (Equal). Every alias of a bound
 * statement is minted once (sql/naming.ts AdviceScope), so a column `x.c` names one column of one source wherever it is
 * read, and is read only beneath the level that declares `x`. An equality `u = v` a level states of the rows it keeps
 * (a conjunct of its WHERE, an inner join's ON, an inner read's condition, an inner probe's binding or filter) holds of
 * each of them; each expression beneath that level is read of a row it keeps or decides that row's fate under the same
 * AND (its WHERE's other conjuncts, a sub-query, a lateral source joined there, an inner step's ON, a target), so `u`
 * may stand for `v` anywhere beneath it: the level's classes are its enclosing level's joined by its own equalities,
 * never another level's. A derived table an inner place of the level reads delivers its core's target at an output, and
 * an inner probe its read column at each `as`: each output stands for every column of its target's class in the
 * derived table's own classes, since each row it delivers is one that core keeps. A source of a LEFT JOIN step, whose
 * row may be absent, states nothing.
 */
const equalities = (statement: SqlStatement, identical: Identical): Equal => {
	const sources = new Map<string, FromSource>()
	/** Each CTE of a WITH that is not recursive, by its name: a reference to it reads its query's rows. */
	const ctes = new Map<string, OperandSelect>()
	transformStatement(statement, {
		...identityHooks,
		with: (w) => {
			for (const cte of w.recursive ? [] : w.ctes) {
				if (cte.query.kind === "select") {
					ctes.set(cte.name, cte.query)
				}
			}
			return w
		},
		fromSource: (s) => {
			const alias = statedSourceAlias(s)
			if (alias !== undefined) {
				sources.set(alias, s)
			}
			if (s.kind === "probe") {
				sources.set(s.inner, {
					kind: "read",
					table: s.table,
					alias: s.inner,
					access: { kind: "whole" }
				})
			}
			return s
		}
	})
	/** Whether a column's equality is identity: a stored read's by its table, a derived output's or a probe's by what it is. */
	const identity = (c: Column, depth: number): boolean => {
		const source = sources.get(c.table)
		if (source === undefined || depth > sources.size) {
			return false
		}
		switch (source.kind) {
			case "read":
				return identical(nameKey(source.table), c.column)
			case "probe": {
				const read = source.columns.find((d) => d.as === c.column)?.read
				return read !== undefined && identical(nameKey(source.table), read)
			}
			case "derived": {
				const out = outputOf(source, c.column)
				const at = out === undefined ? undefined : qualifiedColumn(out)
				return at !== undefined && identity(at, depth + 1)
			}
			case "cte": {
				const query = ctes.get(source.name)
				const out = query === undefined ? undefined : queryOutputOf(query, c.column)
				const at = out === undefined ? undefined : qualifiedColumn(out)
				return at !== undefined && identity(at, depth + 1)
			}
			case "table":
			case "view":
			case "transition":
			case "enclosing":
			case "function":
			case "arrays":
			case "values":
			case "context":
				return false
		}
	}
	/** Each source's level's enclosing classes and own equalities, the classes at it built once asked (`classesAt`). */
	const at = new Map<
		string,
		{
			readonly scope: Scope
			readonly pairs: ReadonlyArray<readonly [string, string]>
		}
	>()
	const visit = (core: SelectCore, scope: Scope): Classes => {
		const pairs: Array<readonly [string, string]> = []
		const joined = (u: Expr, v: Expr): void => {
			const a = qualifiedColumn(u)
			const b = qualifiedColumn(v)
			if (a !== undefined && b !== undefined && identity(a, 0) && identity(b, 0)) {
				pairs.push([columnKey(a), columnKey(b)])
			}
		}
		const stated = (c: Expr): void => {
			if (c.kind === "and") {
				for (const arg of c.args) {
					stated(arg)
				}
			} else if (c.kind === "binary" && c.op === "=" && c.schema === undefined) {
				joined(c.left, c.right)
			}
		}
		for (const c of core.where) {
			stated(c)
		}
		const inner = innerSources(core.from)
		for (const item of core.from) {
			if (item.kind === "joins") {
				for (const step of item.steps) {
					if (step.kind === "on") {
						stated(step.on)
					}
				}
			}
		}
		for (const source of inner) {
			for (const c of readConditions(source)) {
				stated(c)
			}
			if (source.kind === "probe") {
				for (const c of source.by.columns) {
					if (c.key.kind === "column" && c.schema === undefined) {
						joined({ kind: "column", table: source.inner, column: c.key.column }, c.value)
					}
				}
				for (const c of source.filter) {
					stated(c)
				}
				for (const c of source.columns) {
					joined(
						{ kind: "column", table: source.alias, column: c.as },
						{ kind: "column", table: source.inner, column: c.read }
					)
				}
			}
		}
		const children = new ChildCores()
		children.coreChildren(core)
		const derivedCores = new Map<SelectCore, Extract<FromSource, { readonly kind: "derived" }>>()
		for (const source of inner) {
			if (source.kind === "derived") {
				const body = coreOf(source.query)
				if (body !== undefined) {
					derivedCores.set(body, source)
				}
			}
		}
		for (const [child, derived] of derivedCores) {
			if (!children.found.includes(child)) {
				continue
			}
			const own = visit(child, { kind: "nested", outer: new Classes(scope, pairs) })
			for (const name of selectColumns(derived.query)) {
				const target = outputOf(derived, name)
				const t = target === undefined ? undefined : qualifiedColumn(target)
				const output = { table: derived.alias, column: name }
				if (t !== undefined && identity(output, 0)) {
					for (const k of own.classOf(columnKey(t))) {
						pairs.push([columnKey(output), k])
					}
				}
			}
		}
		const classes = new Classes(scope, pairs)
		for (const child of children.found) {
			if (!derivedCores.has(child)) {
				visit(child, { kind: "nested", outer: classes })
			}
		}
		for (const item of core.from) {
			for (const source of item.kind === "joins"
				? [item.first, ...item.steps.map((s) => s.source)]
				: [item]) {
				const alias = statedSourceAlias(source)
				if (alias !== undefined) {
					at.set(alias, { scope, pairs })
				}
				if (source.kind === "probe") {
					at.set(source.inner, { scope, pairs })
				}
			}
		}
		return classes
	}
	const built = new Map<string, Classes | undefined>()
	/**
	 * The classes at a source's level without the equalities that read the source itself: the classes a fold of the
	 * source may read, whose equalities of its own columns it drops (a class joined through the source's column holds
	 * only of the rows the source's equalities keep, which the fold no longer states).
	 */
	const classesAt = (alias: string): Classes | undefined => {
		if (built.has(alias)) {
			return built.get(alias)
		}
		const level = at.get(alias)
		const own = `${alias}.`
		const classes =
			level === undefined
				? undefined
				: new Classes(
						level.scope,
						level.pairs.filter(([a, b]) => !a.startsWith(own) && !b.startsWith(own))
					)
		built.set(alias, classes)
		return classes
	}
	topCores(statement).forEach((core) => visit(core, topScope))
	return (alias, a, b) => {
		const classes = classesAt(alias)
		return classes !== undefined && classes.find(columnKey(a)) === classes.find(columnKey(b))
	}
}

/** The cores of a statement at no core's depth: each core its statement, its CTEs and set operations hold first. */
const topCores = (statement: SqlStatement): ReadonlyArray<SelectCore> => {
	const top = new ChildCores()
	top.statement(statement)
	return top.found
}

/** A query's one core, through queries of one body: none of a set operation's. */
const coreOf = (q: OperandSelect): SelectCore | undefined => {
	let body: OperandSelect["body"] = q.body
	while (body.kind === "select") {
		body = body.body
	}
	return body.kind === "core" ? body : undefined
}

/**
 * The expression a derived table delivers as its output `column`: its query's one core's target at that column's
 * position (sql/ast.ts selectColumns), through queries of no clause but a fence, ORDER BY or OFFSET, which keep each
 * row's values; none of a set operation's, or of a query that groups (a target of no row it reads).
 */
const outputOf = (
	source: Extract<FromSource, { readonly kind: "derived" }>,
	column: string
): Expr | undefined => queryOutputOf(source.query, column)

/** The target a query of one core delivers at its output `column`, none where it groups or is a set operation. */
const queryOutputOf = (query: OperandSelect, column: string): Expr | undefined => {
	const at = selectColumns(query).indexOf(column)
	const body = coreOf(query)
	if (at < 0 || body === undefined || body.groupBy.length > 0 || body.having.length > 0) {
		return undefined
	}
	return body.targets[at]?.expr
}

/** The sources of a FROM list whose row every row of its level has: each item, and each non-LEFT step of a chain. */
const innerSources = (from: ReadonlyArray<FromItem>): ReadonlyArray<FromSource> =>
	from.flatMap((item) =>
		item.kind === "joins"
			? [item.first, ...item.steps.flatMap((s) => (s.kind === "left" ? [] : [s.source]))]
			: [item]
	)

/**
 * Whether a core's rows are one for each row its FROM and WHERE keep: no target aggregates, windows or returns a set,
 * so its row count, which a fold changes, decides nothing an existence test reads.
 */
const rowPerRow = (core: SelectCore): boolean => {
	if (core.groupBy.length > 0 || core.having.length > 0) {
		return false
	}
	let many = false
	for (const t of core.targets) {
		visitLevelExpr(t.expr, (x) => {
			many ||= overRowsOf(x) !== undefined || returnsSet(x)
		})
	}
	return !many
}

/** The column of `e`, unwrapped of no cast: a qualified column reference, none for any other expression. */
const qualifiedColumn = (
	e: Expr
): { readonly table: string; readonly column: string } | undefined =>
	e.kind === "column" && e.table !== undefined ? { table: e.table, column: e.column } : undefined

/** Whether `e` is a value fixed for the statement: a placeholder or a literal. */
const fixedValue = (e: Expr): boolean => e.kind === "param" || e.kind === "literal"

/** An equality conjunct's two sides, column first where one side is a qualified column: none for any other conjunct. */
const equalitySides = (c: Expr): ReadonlyArray<readonly [Expr, Expr]> =>
	c.kind === "binary" && c.op === "=" && c.schema === undefined
		? [
				[c.left, c.right],
				[c.right, c.left]
			]
		: []

/** The drivers of a core's level (Driver): each plain table its every row reads, with the columns its WHERE fixes. */
const driversOf = (core: SelectCore, derivedOnes: Array<DerivedDriver>): ReadonlyArray<Driver> =>
	innerSources(core.from).flatMap((s): ReadonlyArray<Driver> => {
		if (s.kind === "derived") {
			return derivedDriver(s, derivedOnes)
		}
		if (s.kind !== "read") {
			return []
		}
		return [
			{
				alias: s.alias,
				table: nameKey(s.table),
				fixed: fixedOf(s, core.where),
				column: (name) => ({ kind: "held", name }),
				expose: (c) => c
			}
		]
	})

/** The columns of a read `read` its conditions and `where` fix at a placeholder or a literal, each by its text. */
const fixedOf = (
	read: Extract<FromSource, { readonly kind: "read" }>,
	where: ReadonlyArray<Expr>
): ReadonlyMap<string, string> => {
	const fixed = new Map<string, string>()
	for (const c of [...readConditions(read), ...where]) {
		for (const [side, value] of equalitySides(c)) {
			const column = qualifiedColumn(side)
			if (column !== undefined && column.table === read.alias && fixedValue(value)) {
				fixed.set(column.column, exprText(value))
			}
		}
	}
	return fixed
}

/**
 * A derived table as a driver (DerivedDriver): a page's fenced walk, `(SELECT t.k, ... FROM T AS t WHERE t.f = $1
 * ORDER BY t.k OFFSET 0) AS w`, each row of which is one row of `T`, the walk's own: its columns of `T` those its
 * outputs deliver bare, a column a fold reads past them added as an output of its own (`expose`, then
 * `withAddedOutputs`). None of any other derived table.
 */
const derivedDriver = (
	source: Extract<FromSource, { readonly kind: "derived" }>,
	derivedOnes: Array<DerivedDriver>
): ReadonlyArray<Driver> => {
	const body = coreOf(source.query)
	const [only, ...more] = body === undefined ? [] : body.from
	if (
		body === undefined ||
		only === undefined ||
		more.length > 0 ||
		only.kind !== "read" ||
		body.distinct !== false ||
		body.among.length > 0 ||
		!rowPerRow(body)
	) {
		return []
	}
	const names = selectColumns(source.query)
	const outputs = new Map<string, string>()
	body.targets.forEach((t, i) => {
		const at = qualifiedColumn(t.expr)
		const name = names[i]
		if (
			at !== undefined &&
			at.table === only.alias &&
			name !== undefined &&
			!outputs.has(at.column)
		) {
			outputs.set(at.column, name)
		}
	})
	const driver: DerivedDriver = { source, inner: only.alias, added: new Map() }
	derivedOnes.push(driver)
	const taken = new Set(names)
	return [
		{
			alias: source.alias,
			table: nameKey(only.table),
			fixed: fixedOf(only, body.where),
			column: (c) => {
				const name = outputs.get(c) ?? driver.added.get(c)
				return name === undefined ? { kind: "unheld" } : { kind: "held", name }
			},
			expose: (c) => {
				const had = outputs.get(c) ?? driver.added.get(c)
				if (had !== undefined) {
					return had
				}
				let name = c
				for (let n = 1; taken.has(name); n += 1) {
					name = `${c}_${String(n)}`
				}
				taken.add(name)
				driver.added.set(c, name)
				return name
			}
		}
	]
}

/** A derived driver's query with each output a fold added (DerivedDriver `added`) delivered after its own. */
const withAddedOutputs = (q: OperandSelect, driver: DerivedDriver): OperandSelect => {
	const body = q.body
	switch (body.kind) {
		case "select":
			return { ...q, body: withAddedOutputs(body, driver) }
		case "core":
			return body.distinct === false
				? {
						...q,
						body: {
							...body,
							targets: [
								...body.targets,
								...[...driver.added].map(([column, name]) =>
									targetAs({ kind: "column", table: driver.inner, column }, name)
								)
							]
						}
					}
				: q
		case "setOp":
			return q
	}
}

/** What a query reads of one alias: the columns it reads, and whether it reads the alias unqualified or declares it again. */
interface Reads {
	readonly columns: ReadonlySet<string>
	readonly clash: boolean
}

/**
 * The columns `core` reads of `alias` at any depth, and whether it reads a column unqualified or declares `alias` past
 * its own one FROM item, or `outer`, anywhere: a name the fold's renaming could capture.
 */
const readsOf = (core: SelectCore, alias: string, outer: string): Reads => {
	const columns = new Set<string>()
	const seen = { unqualified: false, declared: 0, outer: false }
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "column") {
				if (e.table === undefined) {
					seen.unqualified = true
				} else if (e.table === alias) {
					columns.add(e.column)
				}
			}
			return e
		},
		fromSource: (s) => {
			const name = statedSourceAlias(s)
			seen.declared += name === alias ? 1 : 0
			seen.outer ||= name === outer
			return s
		}
	}).core(core)
	return { columns, clash: seen.unqualified || seen.declared !== 1 || seen.outer }
}

/**
 * Where a fold may read a leaf's source (`foldedLeaf`): a FROM item; a chain's first source, its next step no LEFT JOIN,
 * whose ON then states the level's WHERE; or a chain's inner or cross step, its ON the level's WHERE. A LEFT JOIN's
 * source is no row of every row of the level, and a chain's first before a LEFT JOIN is the side it preserves, which
 * no FROM-less chain states.
 */
type Place =
	| { readonly kind: "item"; readonly at: number }
	| { readonly kind: "first" | "step"; readonly at: number; readonly step: number }

/** The source at a place of `from` (Place). */
const sourceAt = (from: ReadonlyArray<FromItem>, place: Place): FromSource | undefined => {
	const item = from[place.at]
	if (item === undefined) {
		return undefined
	}
	if (place.kind === "item") {
		return item.kind === "joins" ? undefined : item
	}
	if (item.kind !== "joins") {
		return undefined
	}
	return place.kind === "first" ? item.first : item.steps[place.step]?.source
}

/** Every place of `from` a fold may read a leaf at (Place). */
const placesOf = (from: ReadonlyArray<FromItem>): ReadonlyArray<Place> =>
	from.flatMap((item, at): ReadonlyArray<Place> => {
		if (item.kind !== "joins") {
			return [{ kind: "item", at }]
		}
		const [next] = item.steps
		return [
			...(next.kind === "left" ? [] : [{ kind: "first", at, step: 0 } as const]),
			...item.steps.flatMap((step, i) =>
				step.kind === "left" ? [] : [{ kind: "step", at, step: i } as const]
			)
		]
	})

/**
 * `from` without the source at `place`, and the conditions its removal leaves the level's WHERE: the ON of the step
 * it stood in or that followed it, which an inner join states of the rows the level keeps as its WHERE does.
 */
const withoutPlace = (
	from: ReadonlyArray<FromItem>,
	place: Place
): { readonly from: ReadonlyArray<FromItem>; readonly freed: ReadonlyArray<Expr> } => {
	const item = from[place.at]
	if (place.kind === "item" || item?.kind !== "joins") {
		return { from: from.filter((_, i) => i !== place.at), freed: [] }
	}
	const steps = item.steps
	const removed = place.kind === "first" ? 0 : place.step
	const step = steps[removed]
	const freed = step?.kind === "on" ? [step.on] : []
	const first = place.kind === "first" ? step?.source : item.first
	const rest = steps.filter((_, i) => i !== removed)
	const replaced: FromItem | undefined =
		first === undefined ? undefined : isNonEmpty(rest) ? { ...item, first, steps: rest } : first
	return {
		from: from.flatMap((it, i) =>
			i !== place.at ? [it] : replaced === undefined ? [] : [replaced]
		),
		freed
	}
}

/**
 * A key probe of a stored table read as the read it is (FromSource `probe` `key`): `LATERAL (SELECT … FROM T AS inner
 * WHERE inner.c = v AND … AND filter LIMIT 1) AS p(as…)` reads at most one row, so it is `T AS inner` beside the level,
 * its bindings and filter conjuncts of the level's WHERE and each `p.as` its `inner.read`, with the same rows. None of a
 * probe of a computed key or of any other kind.
 */
const probeAsRead = (
	core: SelectCore,
	place: Place,
	probe: Extract<FromSource, { readonly kind: "probe" }>
):
	| { readonly core: SelectCore; readonly read: Extract<FromSource, { readonly kind: "read" }> }
	| undefined => {
	if (probe.by.kind !== "key") {
		return undefined
	}
	const bindings: Array<Expr> = []
	for (const c of probe.by.columns) {
		if (c.key.kind !== "column") {
			return undefined
		}
		bindings.push({
			kind: "binary",
			op: "=",
			left: { kind: "column", table: probe.inner, column: c.key.column },
			right: c.value,
			schema: c.schema
		})
	}
	const read = {
		kind: "read",
		table: probe.table,
		alias: probe.inner,
		access: { kind: "whole" }
	} as const satisfies FromSource
	const delivered = new Map(probe.columns.map((c) => [c.as, c.read]))
	const asRead = new Transform({
		...identityHooks,
		expr: (e) =>
			e.kind === "column" && e.table === probe.alias
				? { ...e, table: probe.inner, column: delivered.get(e.column) ?? e.column }
				: e
	})
	const from = core.from.map((item, i) => {
		if (i !== place.at) {
			return item
		}
		if (item.kind !== "joins") {
			return read
		}
		return place.kind === "first"
			? { ...item, first: read }
			: {
					...item,
					steps: mapNonEmpty(item.steps, (step, j) =>
						j === (place.kind === "step" ? place.step : -1) ? { ...step, source: read } : step
					)
				}
	})
	const renamed = asRead.core({ ...core, from })
	return {
		core: { ...renamed, where: [...renamed.where, ...bindings, ...probe.filter] },
		read
	}
}

/**
 * The core `core` folded onto one of `drivers` (the module header), or none where no driver's row is the one it reads:
 * a source at one of its places (Place) a read of a driver's table, or a key probe of it (`probeAsRead`), its
 * conditions equating every column it reads to that driver's, or (`keyedOnly`, outside a test read for existence alone)
 * a unique key of it, so its rows are exactly the driver's one. The other sources stay, each row of theirs beside the
 * driver's one row where it stood beside the table's rows at it: a per-key test of a call's list, `FROM T AS a CROSS
 * JOIN (<the list>) AS c WHERE a.k = o.k AND a.x ~ c.pattern`, is `FROM (<the list>) AS c WHERE o.x ~ c.pattern`, the
 * key's own column tested against the list, T read no more.
 */
const foldedLeaf = (core: SelectCore, folding: Folding, reach: Reach): SelectCore | undefined => {
	if (
		core.among.length > 0 ||
		(reach === "existence" && !rowPerRow(core)) ||
		[...core.where, ...core.targets.map((t) => t.expr)].some(holdsVolatile)
	) {
		return undefined
	}
	for (const place of placesOf(core.from)) {
		const source = sourceAt(core.from, place)
		const asRead =
			source?.kind === "read"
				? { core, read: source }
				: source?.kind === "probe"
					? probeAsRead(core, place, source)
					: undefined
		const folded =
			asRead === undefined ? undefined : foldedAt(asRead.core, place, asRead.read, folding, reach)
		if (folded !== undefined) {
			return folded
		}
	}
	return undefined
}

/**
 * Where a leaf stands: under a test read for existence alone (`existence`), whose row count no reader reads, so a read
 * equated at every column it reads folds; or anywhere beneath its driver's level (`exact`), where only a read the
 * equalities key folds, its rows the driver's one row exactly.
 */
type Reach = "existence" | "exact"

/**
 * The conjuncts of a leaf the fold leaves no stored read, each gate (`gating`) deciding before every other: `CASE WHEN
 * <the gates> THEN <the rest> ELSE false END`, where a gate holds beside a conjunct that is not one. Over a stored read
 * the gates were a one-time filter above the read, and the rest its filters, run only on the rows it reads, none where
 * a gate is false; with the read folded every conjunct reads only the driver's row, so PostgreSQL makes each a
 * one-time test of its own, ordered by its cost (createplan.c order_qual_clauses), and a correlated test may run where
 * a gate is false: an arm of a clause kind the call sends none of read at every walked key (qti-pie's filter
 * families, MetadataFacet scanned once a key). A CASE evaluates its THEN only where its WHEN holds
 * (execExprInterp.c EEOP_JUMP_IF_NOT_TRUE), so the rest runs only where every gate holds, as it did beneath the read;
 * a NULL of either is no row, as a WHERE reads it.
 */
const gated = (conjuncts: ReadonlyArray<Expr>): ReadonlyArray<Expr> => {
	const gates = conjuncts.filter(gating)
	const rest = conjuncts.filter((c) => !gating(c))
	return isNonEmpty(gates) && isNonEmpty(rest)
		? [
				{
					kind: "case",
					whens: [{ when: and(gates), result: and(rest) }],
					else: lit.bool(false)
				}
			]
		: conjuncts
}

/**
 * Whether a conjunct gates its level: it reads no column of any source it does not declare itself (a test of the
 * call's own clause rows, `EXISTS (SELECT 1 FROM <clauses>)`), so PostgreSQL decides it once, a one-time filter above
 * the level's reads, which never run where it is false (createplan.c create_gating_plan).
 */
const gating = (conjunct: Expr): boolean => {
	const declared = new Set<string>()
	const read = new Set<string>()
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "column" && e.table !== undefined) {
				read.add(e.table)
			}
			return e
		},
		fromSource: (source) => {
			const alias = statedSourceAlias(source)
			if (alias !== undefined) {
				declared.add(alias)
			}
			if (source.kind === "probe") {
				declared.add(source.inner)
			}
			return source
		}
	}).expr(conjunct)
	return [...read].every((table) => declared.has(table))
}

/**
 * Whether a call over rows (an aggregate's or a window's) anywhere in `core` reads `alias`: the level PostgreSQL
 * evaluates an aggregate at is the lowest its arguments read (parse_agg.c check_agg_arguments), so a fold reading
 * `alias`'s columns as an outer driver's would move it to the driver's level, a sum of the leaf's rows becoming one of
 * the driver's ("aggregate functions are not allowed in FROM clause of their own query level" where it then stands in
 * a FROM). No fold stands there.
 */
const aggregatesOver = (core: SelectCore, alias: string): boolean => {
	let found = false
	const reads = (e: Expr): boolean => {
		let read = false
		new Transform({
			...identityHooks,
			expr: (x) => {
				read ||= x.kind === "column" && x.table === alias
				return x
			}
		}).expr(e)
		return read
	}
	new Transform({
		...identityHooks,
		expr: (x) => {
			found ||= overRowsOf(x) !== undefined && reads(x)
			return x
		}
	}).core(core)
	return found
}

/** `core` folded onto a driver at the read `only` at `place` (foldedLeaf): none where no driver's row is it. */
const foldedAt = (
	core: SelectCore,
	place: Place,
	only: Extract<FromSource, { readonly kind: "read" }>,
	folding: Folding,
	reach: Reach
): SelectCore | undefined => {
	const a = only.alias
	const table = nameKey(only.table)
	if (aggregatesOver(core, a)) {
		return undefined
	}
	const without = withoutPlace(core.from, place)
	const conditions = [...readConditions(only), ...without.freed, ...core.where]
	for (const o of folding.drivers) {
		if (o.table !== table || o.alias === a) {
			continue
		}
		const equated = new Set<string>()
		const dropped = new Set<Expr>()
		let correlated = false
		for (const c of conditions) {
			for (const [side, value] of equalitySides(c)) {
				const column = qualifiedColumn(side)
				if (column === undefined || column.table !== a) {
					continue
				}
				const other = qualifiedColumn(value)
				const driven = o.column(column.column)
				if (
					other !== undefined &&
					other.table !== a &&
					driven.kind === "held" &&
					folding.equal(a, other, { table: o.alias, column: driven.name })
				) {
					equated.add(column.column)
					dropped.add(c)
					correlated = true
				} else if (fixedValue(value) && o.fixed.get(column.column) === exprText(value)) {
					equated.add(column.column)
					dropped.add(c)
				}
			}
		}
		if (!correlated) {
			continue
		}
		const reads = readsOf(core, a, o.alias)
		const same = new Set([...equated].filter((c) => folding.identical(table, c)))
		if (
			reads.clash ||
			!(
				(reach === "existence" && [...reads.columns].every((c) => same.has(c))) ||
				folding.keyed(table, same)
			)
		) {
			continue
		}
		const renamed = new Transform({
			...identityHooks,
			expr: (e) =>
				e.kind === "column" && e.table === a
					? { ...e, table: o.alias, column: o.expose(e.column) }
					: e
		})
		const kept = conditions.filter((c) => !dropped.has(c))
		const where = renamed.exprs(without.from.length === 0 ? gated(kept) : kept)
		const rest = { ...core, from: without.from, where }
		const folded = renamed.core(rest)
		return folded.distinct !== false || folded.rows === "operand"
			? folded
			: { ...folded, rows: rest.from.length === 0 ? "oneRow" : "operand" }
	}
	return undefined
}

/**
 * Every core beneath a level folded onto the level's drivers where the read it folds is keyed at a driver's row
 * (`foldedLeaf`, `exact`), wherever it stands: a probe of the driver's row, a derived table's or a lateral join's read
 * of it, a sub-query's in a target. Each such core's rows are the ones it read, so where it stands decides nothing.
 */
const foldedBeneath = (core: SelectCore, folding: Folding): SelectCore => {
	/**
	 * The cores whose query reads their columns past the core itself, an ORDER BY of the query that holds the core as
	 * its body: a fold renames the core's columns alone, so it leaves none there.
	 */
	const ordered = new WeakSet<SelectCore>()
	new Transform({
		...identityHooks,
		select: (q) => {
			if (q.orderBy.length > 0 && q.body.kind === "core") {
				ordered.add(q.body)
			}
			return q
		}
	}).coreChildren(core)
	return new Transform({
		...identityHooks,
		core: (c, original) => (ordered.has(original) ? c : foldedExactly(c, folding))
	}).coreChildren(core)
}

/** A core with each of its leaves keyed at a driver's row folded (`foldedBeneath`), until none is left. */
const foldedExactly = (core: SelectCore, folding: Folding): SelectCore => {
	const folded = foldedLeaf(core, folding, "exact")
	return folded === undefined ? core : foldedExactly(folded, folding)
}

/**
 * Whether a query's clauses keep every row of its body for an existence test: no LIMIT, OFFSET or WITH; and its ORDER
 * BY, which a fold drops, reads no placeholder, whose text the statement's block of placeholders needs.
 */
const existenceOnly = (q: OperandSelect): boolean =>
	q.with.kind === "none" &&
	q.limit.kind === "all" &&
	q.offset.kind === "none" &&
	q.orderBy.every((o) => !holdsPlaceholder(o.expr))

/** A query read for existence alone, its leaves folded onto `drivers` (`foldedLeaf`): the same query where none is. */
const foldedQuery = (q: OperandSelect, folding: Folding): OperandSelect => {
	if (!existenceOnly(q)) {
		return q
	}
	const body = foldedBody(q.body, folding)
	return body === q.body ? q : { ...q, body, orderBy: [] }
}

/** A query body read for existence alone, folded (`foldedQuery`). */
const foldedBody = (body: OperandSelect["body"], folding: Folding): OperandSelect["body"] => {
	switch (body.kind) {
		case "select":
			return foldedQuery(body, folding)
		case "setOp": {
			if (body.op === "UNION ALL") {
				switch (body.rows) {
					case "disjoint":
					case "certified":
						return body
					case "oneRow":
					case "operand": {
						const arms = foldedArms(body.arms, folding)
						return arms === body.arms ? body : { ...body, arms }
					}
				}
			}
			if (body.op !== "UNION") {
				return body
			}
			const arms = foldedArms(body.arms, folding)
			return arms === body.arms ? body : { ...body, arms }
		}
		case "core":
			return foldedCore(body, folding)
	}
}

/** A set operation's arms read for existence alone, each folded (`foldedOperand`): the same arms where none is. */
const foldedArms = (
	arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>],
	folding: Folding
): readonly [SetOperand, SetOperand, ...Array<SetOperand>] => {
	const [first, second, ...rest] = arms
	const folded: readonly [SetOperand, SetOperand, ...Array<SetOperand>] = [
		foldedOperand(first, folding),
		foldedOperand(second, folding),
		...rest.map((arm) => foldedOperand(arm, folding))
	]
	return folded.every((arm, i) => arm === arms[i]) ? arms : folded
}

/** A set operation's arm read for existence alone, folded (`foldedQuery`). */
const foldedOperand = (arm: SetOperand, folding: Folding): SetOperand =>
	arm.kind === "select" ? foldedQuery(arm, folding) : foldedCore(arm, folding)

/**
 * A core read for existence alone, folded: a leaf onto a driver (`foldedLeaf`), or a derived table of one item read
 * through it, of no grouping, aggregate or window, its query folded in turn.
 */
const foldedCore = (core: SelectCore, folding: Folding): SelectCore => {
	const leaf = foldedLeaf(core, folding, "existence")
	if (leaf !== undefined) {
		return leaf
	}
	const [only, ...more] = core.from
	if (
		only === undefined ||
		more.length > 0 ||
		only.kind !== "derived" ||
		only.lateral !== false ||
		!rowPerRow(core)
	) {
		return core
	}
	const query = foldedQuery(only.query, folding)
	return query === only.query ? core : { ...core, from: [{ ...only, query }] }
}

/**
 * Whether a core's targets and DISTINCT ON, which a collapse drops, read no placeholder: each placeholder's text is one
 * of the statement's block, which a dropped one would break (sql/pull-up.ts `substitutable`).
 */
const dropsNoPlaceholder = (core: SelectCore): boolean =>
	core.targets.every((t) => !holdsPlaceholder(t.expr)) &&
	(typeof core.distinct === "boolean" || core.distinct.on.every((e) => !holdsPlaceholder(e)))

/**
 * The conjuncts an existence test of `q` holds by, where its rows reduce, through fences (OFFSET 0 and an unread WITH
 * keep every row) and derived tables of one item and no condition, grouping or clause, to WHEREs of cores of no FROM
 * item or to a UNION or a UNION ALL. A core of no FROM item holds a row exactly where its WHERE holds (none, `true`); a
 * set operation's test is its arms' tests ORed, `EXISTS (A UNION B)` being `EXISTS (A) OR EXISTS (B)`, each arm reduced
 * in turn or standing as its own test (`inside`, the sub-link `q` stands in, rebuilt around the arm), so no existence
 * test is ever sent over a set operation: its Append, Sort and Unique, which make a set of rows no test reads, run at
 * every row of the test's level, where each arm's own test stops at its first row. None where `q` reduces to neither:
 * its rows are read as they stand.
 */
const collapsed = (
	q: OperandSelect,
	inside: (arm: OperandSelect) => Expr
): ReadonlyArray<Expr> | undefined => {
	if (!existenceOnly(q)) {
		return undefined
	}
	const body = q.body
	switch (body.kind) {
		case "select":
			return collapsed(body, inside)
		case "setOp": {
			if (body.op !== "UNION" && body.op !== "UNION ALL") {
				return undefined
			}
			return [
				or(
					mapNonEmpty(body.arms, (arm) => {
						const query = arm.kind === "select" ? arm : operandSelect(arm)
						const where = collapsed(query, inside)
						return where === undefined
							? gatedTest(query, inside)
							: isNonEmpty(where)
								? truthOf(and(where))
								: lit.bool(true)
					})
				)
			]
		}
		case "core": {
			if (!rowPerRow(body) || body.among.length > 0 || !dropsNoPlaceholder(body)) {
				return undefined
			}
			if (body.from.length === 0) {
				return body.where
			}
			const tested = testedSource(body, inside)
			if (tested === undefined) {
				return undefined
			}
			const rest: SelectCore = {
				...body,
				targets: [targetOf(lit.int(1, types.integer))],
				from: tested.from,
				where: [...body.where, ...tested.holds]
			}
			return collapsed(operandSelect(rest), inside) ?? [gatedTest(operandSelect(rest), inside)]
		}
	}
}

/**
 * The test of a query that stands as its own sub-link (`collapsed`'s arm or core), its gates decided first: each
 * conjunct of its WHERE, or of a derived table of one item it reads whole, that reads no source outside itself
 * (`gating`, a test of the call's own clause rows) is the WHEN of one CASE whose THEN is the test of the rest, ELSE
 * false. PostgreSQL decides such a conjunct once (an InitPlan), and a CASE runs its THEN only where its WHEN holds
 * (execExprInterp.c EEOP_JUMP_IF_NOT_TRUE), so an arm whose clause kind the call sends no row of starts no sub-plan at
 * any row of its level, where beneath the sub-link it started one each row only to find its one-time filter false.
 * Exact: a gate reads nothing the query's rows bind, so `EXISTS (SELECT … WHERE g AND r)` is `g AND EXISTS (SELECT …
 * WHERE r)`, a NULL gate keeping no row either way, and only a query of one row per row it reads (`rowPerRow`) gives up
 * a gate, as an aggregate's one row stands where its WHERE holds of none.
 */
const gatedTest = (q: OperandSelect, inside: (arm: OperandSelect) => Expr): Expr => {
	const { gates, query } = ungated(q)
	return isNonEmpty(gates)
		? { kind: "case", whens: [{ when: and(gates), result: inside(query) }], else: lit.bool(false) }
		: inside(q)
}

/** A query's gates (`gatedTest`) and the query without them; none, and the query as it stands, where it has none. */
const ungated = (
	q: OperandSelect
): { readonly gates: ReadonlyArray<Expr>; readonly query: OperandSelect } => {
	const none = { gates: [], query: q }
	if (!existenceOnly(q)) {
		return none
	}
	const body = q.body
	switch (body.kind) {
		case "select": {
			const inner = ungated(body)
			return inner.gates.length === 0
				? none
				: { gates: inner.gates, query: { ...q, body: inner.query } }
		}
		case "setOp":
			return none
		case "core": {
			if (!rowPerRow(body)) {
				return none
			}
			const gates = body.where.filter(gating)
			const where = body.where.filter((c) => !gating(c))
			const [only, ...more] = body.from
			const through =
				where.length === 0 &&
				only !== undefined &&
				more.length === 0 &&
				only.kind === "derived" &&
				only.lateral === false
					? [{ source: only, ...ungated(only.query) }]
					: []
			const all = [...gates, ...through.flatMap((t) => t.gates)]
			if (all.length === 0) {
				return none
			}
			const from = through.flatMap((t): ReadonlyArray<FromItem> =>
				t.gates.length === 0 ? [] : [{ ...t.source, query: t.query }]
			)
			return {
				gates: all,
				query: { ...q, body: { ...body, where, from: from.length === 0 ? body.from : from } }
			}
		}
	}
}

/**
 * A derived table of a core read for existence alone (`collapsed`) that no expression of the core reads but its targets,
 * which an existence test drops, made a test of the core's WHERE: the core holds a row exactly where its other sources
 * hold one whose derived table holds a row, so the table's rows are an existence test of its own, collapsed in turn
 * (its WHERE where it is a core of no FROM item, read at the other sources' row through its LATERAL references). Only a
 * table whose test collapses is taken, so no read of it is left unplanned beneath a sub-link of its own; only an item
 * of the FROM list or a CROSS JOIN step, no chain's first, whose removal leaves every other source as it stood. The core's
 * FROM without it, and the conjuncts its test holds by; none where the core holds no such table.
 */
const testedSource = (
	core: SelectCore,
	inside: (arm: OperandSelect) => Expr
): { readonly from: ReadonlyArray<FromItem>; readonly holds: ReadonlyArray<Expr> } | undefined => {
	const candidates = core.from.flatMap((item) =>
		item.kind === "joins"
			? item.steps.flatMap((step) => (step.kind === "cross" ? [step.source] : []))
			: [item]
	)
	for (const source of candidates) {
		if (source.kind !== "derived") {
			continue
		}
		const from = withoutSource(core.from, source.alias)
		const rest = operandSelect({ ...core, targets: [targetOf(lit.int(1, types.integer))], from })
		if (readAliases(rest).has(source.alias)) {
			continue
		}
		const holds = collapsed(source.query, inside)
		if (holds !== undefined) {
			return { from, holds }
		}
	}
	return undefined
}

/** A FROM list without the item or CROSS JOIN step of the source `alias`, a chain left of its first alone that source. */
const withoutSource = (from: ReadonlyArray<FromItem>, alias: string): ReadonlyArray<FromItem> =>
	from.flatMap((item): ReadonlyArray<FromItem> => {
		if (item.kind !== "joins") {
			return item.kind === "derived" && item.alias === alias ? [] : [item]
		}
		const steps = item.steps.filter(
			(step) =>
				!(step.kind === "cross" && step.source.kind === "derived" && step.source.alias === alias)
		)
		return isNonEmpty(steps) ? [{ ...item, steps }] : [item.first]
	})

/** The aliases whose columns a query reads, at any of its levels. */
const readAliases = (q: OperandSelect): ReadonlySet<string> => {
	const read = new Set<string>()
	transformQuery(q, {
		...identityHooks,
		expr: (e) => {
			if (e.kind === "column" && e.table !== undefined) {
				read.add(e.table)
			}
			return e
		}
	})
	return read
}

/**
 * Whether an expression is never NULL: an existence test, or a test of truth, and the ANDs, ORs and NOTs of such. A
 * condition of a level's WHERE that is NULL keeps no row, as a false one, so an existence test of it is false; its
 * collapse (`foldedTest`) must read the condition so wherever a NULL and a false differ.
 */
const neverNull = (e: Expr): boolean =>
	e.kind === "exists" || e.kind === "isTrue" || e.kind === "isNotNull"
		? true
		: e.kind === "not"
			? neverNull(e.expr)
			: (e.kind === "and" || e.kind === "or") && e.args.every(neverNull)

/** `e` read as a WHERE reads it, NULL as false: itself where it is never NULL (`neverNull`), else `e IS TRUE`. */
const truthOf = (e: Expr): Expr => (neverNull(e) ? e : { kind: "isTrue", expr: e })

/**
 * Where an existence test stands in its level's WHERE: `kept`, a conjunct of it under ANDs alone, where a NULL rejects the
 * row as a false does; `read`, under an OR or a NOT, where the two differ.
 */
type Standing = "kept" | "read"

/**
 * An existence test of a level, folded onto its drivers where it has any (`foldedQuery`), and collapsed where its query
 * reduces to WHEREs (`collapsed`): EXISTS their truth, NOT EXISTS its negation (`truthOf`), the WHERE itself where the
 * test is a conjunct of its level's (`kept`). A collapsed test runs no subplan: each arm a sub-select of no FROM item,
 * which PostgreSQL would start at each row of its level (a Result beneath a Subquery Scan, and a Sort and a Unique for a
 * UNION), is an expression of the level's own row.
 *
 * The collapse is exact by what the statement already holds, each a fact, never a guess (Neon r22 a-exists-or):
 * - two-valued: EXISTS is never NULL, and its collapse is read as a WHERE reads it everywhere but a WHERE's own
 *   conjunct (`truthOf`), each arm of a set operation's OR so (`collapsed`), so no NOT, CASE or OR meets a NULL where
 *   the test was false;
 * - no error moved: every expression grizzle prints is total (scalar/compute/registry.ts Totality: total, exact, IEEE or
 *   proved at its node), so an arm evaluated in another order, or where its sub-select ran on no row, raises nothing;
 * - no VOLATILE call in the test (`callsVolatile`): its calls are run exactly as often under either form;
 * - structure (`collapsed`, `existenceOnly`, `rowPerRow`): only fences that keep every row, derived tables of no
 *   grouping, aggregate, window or set-returning target, and cores of no FROM item, one row each where their WHERE holds.
 */
const foldedTest = (
	e: Extract<Expr, { readonly kind: "exists" }>,
	folding: Folding,
	standing: Standing
): Expr => {
	const query = folding.drivers.length === 0 ? e.query : foldedQuery(e.query, folding)
	const where = callsVolatile(query)
		? undefined
		: collapsed(query, (arm) => ({
				kind: "exists",
				query: rewrittenInside(e.query, () => arm),
				not: false
			}))
	if (where !== undefined) {
		const holds = isNonEmpty(where) ? and(where) : lit.bool(true)
		return e.not ? not(truthOf(holds)) : standing === "kept" ? holds : truthOf(holds)
	}
	return query === e.query ? e : { ...e, query: rewrittenInside(e.query, () => query) }
}

/**
 * An expression of a level with each existence test standing at the level itself, under its ANDs, ORs, NOTs, tests of
 * truth and CASE arms, folded onto the level's drivers and collapsed (`foldedTest`), where it stands (Standing); a test
 * inside any other expression is left as it stands.
 */
const levelTests = (e: Expr, folding: Folding, standing: Standing): Expr => {
	if (e.kind === "exists") {
		return foldedTest(e, folding, standing)
	}
	if (e.kind === "isTrue" && standing === "kept" && e.expr.kind === "exists") {
		const test = foldedTest(e.expr, folding, "kept")
		return test.kind === "exists" ? (test === e.expr ? e : { ...e, expr: test }) : apart(test)
	}
	if (e.kind === "not" || e.kind === "isTrue") {
		const expr = levelTests(e.expr, folding, "read")
		return expr === e.expr ? e : { ...e, expr }
	}
	if (e.kind === "and" || e.kind === "or") {
		const under = e.kind === "and" ? standing : "read"
		const args = mapNonEmpty(e.args, (a) => levelTests(a, folding, under))
		return args.every((a, i) => a === e.args[i]) ? e : { ...e, args }
	}
	if (e.kind === "case") {
		const whens = mapNonEmpty(e.whens, (w) => {
			const when = levelTests(w.when, folding, "read")
			const result = levelTests(w.result, folding, "read")
			return when === w.when && result === w.result ? w : { when, result }
		})
		const otherwise = levelTests(e.else, folding, "read")
		return otherwise === e.else && whens.every((w, i) => w === e.whens[i])
			? e
			: { ...e, whens, else: otherwise }
	}
	return e
}

/**
 * A collapsed test standing as a conjunct of its level's WHERE in place of `(EXISTS (Q)) IS TRUE` (the held row's test,
 * heldTest): the collapse itself, so each equality of it reads as the conjunct it is (an index condition of the level's
 * read where its column is the read's key, as the held read's binding sought it), and each existence test among its
 * conjuncts kept under its IS TRUE, as heldTest kept Q's, so PostgreSQL pulls none of them up and the plan's levels
 * stand. `x IS TRUE` and `x` keep the same rows as a WHERE's conjunct.
 */
const apart = (holds: Expr): Expr =>
	holds.kind === "and"
		? { ...holds, args: mapNonEmpty(holds.args, apart) }
		: holds.kind === "exists"
			? { kind: "isTrue", expr: holds }
			: holds

/** A level's core with each existence test of its WHERE folded onto its drivers (`levelTests`). */
const levelFolded =
	(identical: Identical, keyed: Keyed, equal: Equal) =>
	(core: SelectCore): SelectCore => {
		const derivedOnes: Array<DerivedDriver> = []
		const drivers = driversOf(core, derivedOnes)
		if (drivers.length === 0) {
			return core
		}
		const folding = { drivers, identical, keyed, equal }
		const where = core.where.map((c) => levelTests(c, folding, "kept"))
		const folded = foldedBeneath(
			where.every((c, i) => c === core.where[i]) ? core : { ...core, where },
			folding
		)
		const grown = derivedOnes.filter((d) => d.added.size > 0)
		if (grown.length === 0) {
			return folded
		}
		const sourceOf = (source: FromSource): FromSource => {
			const driver = grown.find((d) => d.source.alias === statedSourceAlias(source))
			return driver === undefined || source.kind !== "derived"
				? source
				: { ...source, query: withAddedOutputs(source.query, driver) }
		}
		return {
			...folded,
			from: folded.from.map((item) =>
				item.kind === "joins"
					? {
							...item,
							first: sourceOf(item.first),
							steps: mapNonEmpty(item.steps, (step) => ({ ...step, source: sourceOf(step.source) }))
						}
					: sourceOf(item)
			)
		}
	}

/**
 * A level's core with each existence test of its WHERE collapsed where its query reduces to WHEREs (`foldedTest` of no
 * driver): run over the whole statement once the fold is done, since a fold at an outer level (`foldedBeneath`) leaves
 * a core of no FROM item in a level it has passed.
 */
const levelCollapsed =
	(identical: Identical, keyed: Keyed, equal: Equal) =>
	(core: SelectCore): SelectCore => {
		const folding = { drivers: [], identical, keyed, equal }
		const where = core.where.map((c) => levelTests(c, folding, "kept"))
		return where.every((c, i) => c === core.where[i]) ? core : { ...core, where }
	}

/**
 * A bound statement with every existence test of a level's own row folded (the module header), by the identity of each
 * column's equality (`identical`) and the tables' unique keys (`keyed`), then every test whose query the fold reduced to
 * cores of no FROM item collapsed to their WHEREs (`levelCollapsed`), so no test of a level's row starts a sub-select an
 * arm at each of its rows.
 */
export const sameRowFolded = <S extends SqlStatement>(
	statement: S,
	identical: Identical,
	keyed: Keyed
): S => {
	if (!readsOnly(statement)) {
		return statement
	}
	const equal = equalities(statement, identical)
	const folded = transformStatement(statement, {
		...identityHooks,
		core: levelFolded(identical, keyed, equal)
	})
	return transformStatement(folded, {
		...identityHooks,
		core: levelCollapsed(identical, keyed, equal)
	})
}

/**
 * The row a query's every row reads (`heldAt`): a read of the stored table `table` at a unique key of it, each key
 * column equal to a value its reader holds (`values`, a placeholder, a literal, or a column of a source the query does
 * not declare), and the aliases of the reads that read it (`reads`), one an arm.
 */
interface Held {
	readonly table: ObjectName
	readonly values: ReadonlyMap<string, Expr>
	readonly reads: ReadonlyArray<string>
}

/** Whether two holds read one table at one row: the same table, each key column at the same value. */
const sameHeld = (a: Held, b: Held): boolean =>
	nameKey(a.table) === nameKey(b.table) &&
	a.values.size === b.values.size &&
	[...a.values].every(([c, v]) => {
		const w = b.values.get(c)
		return w !== undefined && exprText(w) === exprText(v)
	})

/**
 * The rows of tables every row of `q` reads (Held), each at a key: every arm of it (a UNION's or a UNION ALL's, through
 * queries of one body) a core that reads each, through an inner source (a stored read of the table bound at a unique key,
 * a key probe of it, or a derived table whose every row reads it) or an EXISTS conjunct of its WHERE whose query reads it.
 * Each row of `q` is then some arm's, beside that row: `q` has a row only where the table holds it.
 */
const heldAt = (q: OperandSelect, keyed: Keyed, inside: ReadonlySet<string>): ReadonlyArray<Held> =>
	heldBody(q.body, keyed, inside)

/** `heldAt` of a query's body: of a union, the rows every arm reads. */
const heldBody = (
	body: OperandSelect["body"],
	keyed: Keyed,
	inside: ReadonlySet<string>
): ReadonlyArray<Held> => {
	switch (body.kind) {
		case "select":
			return heldAt(body, keyed, inside)
		case "setOp": {
			if (body.op !== "UNION" && body.op !== "UNION ALL") {
				return []
			}
			const [first, ...rest] = body.arms.map((arm) =>
				arm.kind === "select" ? heldAt(arm, keyed, inside) : heldCore(arm, keyed, inside)
			)
			return (first ?? []).flatMap((h) => {
				const others = rest.map((arm) => arm.find((o) => sameHeld(h, o)))
				return others.every((o) => o !== undefined)
					? [
							{
								...h,
								reads: [...h.reads, ...others.flatMap((o) => o.reads)]
							}
						]
					: []
			})
		}
		case "core":
			return heldCore(body, keyed, inside)
	}
}

/**
 * `heldAt` of one core that keeps a row for each row it reads (`rowPerRow`: an aggregate's one row stands where no row
 * is read): each row an inner source of it reads (a stored read of a table at a unique key, a key probe,
 * a derived table's), or an EXISTS conjunct of its WHERE reads, each value read through the core's own equalities to
 * one its reader holds where it reads a column the query declares (`settledValue`), each at its narrowest key
 * (`narrowest`).
 */
const heldCore = (
	core: SelectCore,
	keyed: Keyed,
	inside: ReadonlySet<string>
): ReadonlyArray<Held> => {
	if (!rowPerRow(core)) {
		return []
	}
	const conditions = [...levelConditions(core.from), ...core.where]
	const settled = (held: Held): Held => ({
		...held,
		values: new Map(
			[...held.values].map(([column, value]) => [column, settledValue(value, conditions, inside)])
		)
	})
	const own = innerSources(core.from).flatMap((source): ReadonlyArray<Held> => {
		switch (source.kind) {
			case "derived":
				return heldAt(source.query, keyed, inside)
			case "probe": {
				if (source.by.kind !== "key") {
					return []
				}
				const values = new Map<string, Expr>(
					source.by.columns.flatMap((c) =>
						c.key.kind === "column" && c.schema === undefined && valueOf(c.value)
							? [[c.key.column, c.value] as const]
							: []
					)
				)
				return narrowest({ table: source.table, values, reads: [source.inner] }, keyed)
			}
			case "read": {
				/** Each column's value: of its equalities, the first its reader holds once read through the core's. */
				const values = new Map<string, Expr>()
				for (const c of conditions) {
					for (const [side, value] of equalitySides(c)) {
						const at = qualifiedColumn(side)
						const had = at === undefined ? undefined : values.get(at.column)
						if (
							at !== undefined &&
							at.table === source.alias &&
							valueOf(value) &&
							(had === undefined ||
								(!holdsOutside(settledValue(had, conditions, inside), inside) &&
									holdsOutside(settledValue(value, conditions, inside), inside)))
						) {
							values.set(at.column, value)
						}
					}
				}
				return narrowest({ table: source.table, values, reads: [source.alias] }, keyed)
			}
			case "table":
			case "view":
			case "cte":
			case "transition":
			case "enclosing":
			case "function":
			case "arrays":
			case "values":
			case "context":
				return []
		}
	})
	const tested = core.where.flatMap((c) => {
		const test = c.kind === "isTrue" ? c.expr : c
		return test.kind === "exists" && !test.not ? heldAt(test.query, keyed, inside) : []
	})
	return [...own, ...tested].map(settled)
}

/**
 * A row read at `held`'s values at the narrowest key they hold, each column past it dropped in column order: none where
 * they hold no key of its table.
 */
const narrowest = (held: Held, keyed: Keyed): ReadonlyArray<Held> => {
	const table = nameKey(held.table)
	if (!keyed(table, new Set(held.values.keys()))) {
		return []
	}
	const kept = new Map(held.values)
	for (const column of [...kept.keys()].sort()) {
		const without = new Set([...kept.keys()].filter((c) => c !== column))
		if (keyed(table, without)) {
			kept.delete(column)
		}
	}
	return [{ ...held, values: kept }]
}

/** Whether an expression is a value a key column may be equal to: a placeholder, a literal, or a qualified column. */
const valueOf = (e: Expr): boolean => fixedValue(e) || qualifiedColumn(e) !== undefined

/**
 * A value read through `conditions`' equalities (each a conjunct of the level that states it, so it holds of every row
 * the level keeps) to one no source `inside` declares: itself where it is one, else the other side of the first
 * equality of it to a placeholder, a literal or a column, so read in turn; itself where none is.
 */
const settledValue = (
	value: Expr,
	conditions: ReadonlyArray<Expr>,
	inside: ReadonlySet<string>
): Expr => {
	const seen = new Set<string>()
	let at = value
	for (;;) {
		const column = qualifiedColumn(at)
		if (column === undefined || !inside.has(column.table) || seen.has(exprText(at))) {
			return at
		}
		seen.add(exprText(at))
		const next = conditions
			.flatMap((c) => equalitySides(c))
			.find(
				([side, other]) =>
					exprText(side) === exprText(at) && valueOf(other) && !seen.has(exprText(other))
			)
		if (next === undefined) {
			return at
		}
		at = next[1]
	}
}

/** Whether a value is one a query's reader holds: no column a source `inside` the query declares. */
const holdsOutside = (v: Expr, inside: ReadonlySet<string>): boolean => {
	const column = qualifiedColumn(v)
	return column === undefined || !inside.has(column.table)
}

/** Whether a held row's every value is one its reader holds (`holdsOutside`). */
const heldOutside = (held: Held, inside: ReadonlySet<string>): boolean =>
	[...held.values.values()].every((v) => holdsOutside(v, inside))

/** Every alias a query declares, at any depth. */
const declaredIn = (q: OperandSelect): ReadonlySet<string> => {
	const aliases = new Set<string>()
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			const alias = statedSourceAlias(source)
			if (alias !== undefined) {
				aliases.add(alias)
			}
			if (source.kind === "probe") {
				aliases.add(source.inner)
			}
			return source
		}
	}).select(q)
	return aliases
}

/** The aliases a query's own level reads (its top cores' FROM): its entries where its sub-link is a join of its reader. */
const entriesOf = (q: OperandSelect): ReadonlyArray<string> => {
	const top = new ChildCores()
	top.select(q)
	return top.found.flatMap((core) =>
		core.from.flatMap((item) =>
			(item.kind === "joins" ? [item.first, ...item.steps.map((s) => s.source)] : [item]).flatMap(
				(source) => {
					const alias = statedSourceAlias(source)
					return alias === undefined ? [] : [alias]
				}
			)
		)
	)
}

/** An existence test held onto its row (`heldTest`): the test as it stood, the reads of its row it held (Held
 * `reads`), its new read, the derived table holding it, the plan's index read of that row its read is sought as
 * (PlannedRead), and the entries of its query. */
interface HeldTest {
	readonly test: Expr
	readonly reads: ReadonlyArray<string>
	readonly read: Alias
	readonly holder: Alias
	readonly planned: PlannedRead
	readonly entries: ReadonlyArray<string>
}

/** A read of the plan by an index, bound at every column of a held row's key, and the level it stands in. */
interface PlannedRead {
	readonly level: PlanLevel<AccessIndexRequest>
	readonly item: PlanItem<AccessIndexRequest>
}

/**
 * Where a test may be held (`heldTest`): at a row its plan reads by an index at the row's key, which the held read is
 * sought as (`planned`), and no read around the test reads already at its own columns, as the fold reads the test's
 * reads as that read's row (`unread`); a row of neither is held nowhere.
 */
type Holding = (
	held: Held
) => { readonly kind: "held"; readonly planned: PlannedRead } | { readonly kind: "unheld" }

/**
 * An existence test whose every row reads one row of a table (`heldAt`), the row read once beside it: `EXISTS (Q)` is
 * `(EXISTS (SELECT 1 FROM (SELECT 1 FROM T AS e WHERE e.K = V AND (EXISTS (Q)) IS TRUE) AS d)) IS TRUE`, `NOT EXISTS (Q)`
 * its negation. Exact: `T` holds at most one row at `K = V`, and `Q` has a row only where `T` holds it, so the outer
 * test holds exactly where `Q` has a row, `T` absent at `V` and `Q` empty alike. Each `IS TRUE` (never NULL, an
 * existence test's truth) keeps PostgreSQL from making either test a join of its level (prepjointree.c pull_up_sublinks
 * reads an EXISTS only as a qual itself), so the plan's levels stand as the binding planned them: the derived table's,
 * its one read, and `Q`'s own, `Q` no longer an entry of the level it stood in. The fold (`sameRowFolded`) then reads
 * each of `Q`'s reads of that row as `e`: one read of `T` the test, where each arm read it again.
 */
const heldTest = (
	e: Extract<Expr, { readonly kind: "exists" }>,
	given: Expr,
	keyed: Keyed,
	alias: () => Alias,
	holding: Holding,
	made: Array<HeldTest>
): Expr => {
	const inside = declaredIn(e.query)
	const all = heldAt(e.query, keyed, inside)
	const chosen = all
		.filter((h) => heldOutside(h, inside))
		.flatMap((h) => {
			const at = holding(h)
			return at.kind === "held" ? [{ held: h, planned: at.planned }] : []
		})
		.reduce<{ readonly held: Held; readonly planned: PlannedRead } | undefined>(
			(best, h) => (best === undefined || h.held.reads.length > best.held.reads.length ? h : best),
			undefined
		)
	const held = chosen?.held
	const [first, ...more] = held === undefined ? [] : [...held.values]
	if (chosen === undefined || held === undefined || first === undefined) {
		return e
	}
	const read = alias()
	const holder = alias()
	const bound = [first, ...more].map(([column, value]) => ({
		column,
		condition: eq({ kind: "column", table: read, column }, value)
	}))
	const [b0, ...bs] = bound
	if (b0 === undefined) {
		return e
	}
	const holds: OperandSelect = {
		...operandSelect(
			core0(
				[targetAs(lit.int(1, types.integer), "c1")],
				[
					{
						kind: "read",
						table: held.table,
						alias: read,
						access: { kind: "seek", bound: [b0, ...bs] }
					}
				],
				[{ kind: "isTrue", expr: { ...e, not: false } }]
			)
		),
		fence: "barrier"
	}
	const test: Expr = {
		kind: "isTrue",
		expr: exists(writtenSublink, () =>
			operandSelect(
				core0([targetOf(lit.int(1, types.integer))], [derivedItem(holds, holder, false)], [])
			)
		)
	}
	made.push({
		test: given,
		reads: held.reads,
		read,
		holder,
		planned: chosen.planned,
		entries: entriesOf(e.query)
	})
	return e.not ? not(test) : test
}

/**
 * A level's existence tests, under its ANDs, ORs and NOTs, each held onto its row (`heldTest`) but those `kept`. `x` is
 * the condition as the walk rebuilt it, its nested queries' tests already held, and `given` the same condition in the
 * statement the holding started from, of one shape with it: a test is named by its node in `given`, which no holding
 * rebuilds, so a test kept stays kept however its nested tests were held (foldedHolding's measure).
 */
const heldTests = (
	x: Expr,
	given: Expr,
	keyed: Keyed,
	alias: () => Alias,
	holding: Holding,
	kept: ReadonlySet<Expr>,
	made: Array<HeldTest>
): Expr => {
	if (x.kind === "exists") {
		return kept.has(given) ? x : heldTest(x, given, keyed, alias, holding, made)
	}
	if (x.kind === "not") {
		const was =
			given.kind === "not" ? given : defect("a NOT the walk rebuilt is a NOT the statement gave")
		const expr = heldTests(x.expr, was.expr, keyed, alias, holding, kept, made)
		return expr === x.expr ? x : { ...x, expr }
	}
	if (x.kind === "and" || x.kind === "or") {
		const was =
			(given.kind === "and" || given.kind === "or") && given.kind === x.kind
				? given
				: defect("an AND or OR the walk rebuilt is one the statement gave")
		const args = mapNonEmpty(x.args, (a, i) =>
			heldTests(
				a,
				defined(was.args[i], "a condition's argument as the statement gave it"),
				keyed,
				alias,
				holding,
				kept,
				made
			)
		)
		return args.every((a, i) => a === x.args[i]) ? x : { ...x, args }
	}
	return x
}

/**
 * A bound statement and its plan with each existence test whose every row reads one row of a table held onto that row
 * (`heldTest`), but the tests `kept` as they stand, and its plan the statement's: each new test's derived table a level
 * of its one read, sought as a read of the plan of that row was, at the parallelism of that read's level; each entry the
 * test's query was of the level it stood in gone from it. None held where no read of the plan reads the row by an index.
 * The tests it held (`made`), each its own.
 */
const heldOnce = <S extends SqlStatement>(
	bound: { readonly statement: S; readonly plan: ReadPlan<AccessIndexRequest> },
	keyed: Keyed,
	alias: () => Alias,
	kept: ReadonlySet<Expr>
): {
	readonly statement: S
	readonly plan: ReadPlan<AccessIndexRequest>
	readonly made: ReadonlyArray<HeldTest>
} => {
	if (!readsOnly(bound.statement)) {
		return { ...bound, made: [] }
	}
	const items = bound.plan.levels.flatMap((level) =>
		scannedItems(level).map((item) => ({ level, item }))
	)
	/** Each stored read of the statement by its alias: a held row one of them reads at its own key is that read's row. */
	const tables = new Map<string, NameKey>()
	transformStatement(bound.statement, {
		...identityHooks,
		fromSource: (source) => {
			if (source.kind === "read") {
				tables.set(source.alias, nameKey(source.table))
			}
			return source
		}
	})
	/**
	 * Whether a held row is a row a read around the test reads already, at its own columns: the fold reads the test's
	 * reads as that read's row (a page's walk of the table itself), so a read of its own would be one read more.
	 */
	const readsOwn = (held: Held): boolean =>
		[...held.values].some(([column, value]) => {
			const at = qualifiedColumn(value)
			return at?.column === column && tables.get(at.table) === nameKey(held.table)
		})
	const holding: Holding = (held) => {
		const at = readsOwn(held)
			? undefined
			: items.find(
					({ item }) =>
						held.reads.includes(item.alias) &&
						item.scan.kind === "index" &&
						[...held.values.keys()].every(
							(c) => item.scan.kind === "index" && item.scan.bound.includes(c)
						)
				)
		return at === undefined ? { kind: "unheld" } : { kind: "held", planned: at }
	}
	const made: Array<HeldTest> = []
	const statement = transformStatement(bound.statement, {
		...identityHooks,
		core: (core, original) => {
			const where = core.where.map((c, i) =>
				heldTests(
					c,
					defined(original.where[i], "a core's condition as the statement gave it"),
					keyed,
					alias,
					holding,
					kept,
					made
				)
			)
			return where.every((c, i) => c === core.where[i]) ? core : { ...core, where }
		}
	})
	if (made.length === 0) {
		return { ...bound, made }
	}
	const levels = made.map((m): PlanLevel<AccessIndexRequest> => ({
		kind: "joins",
		name: { kind: "named", name: m.holder },
		parallelism: m.planned.level.parallelism,
		problem: { kind: "item", item: { alias: m.read, scan: m.planned.item.scan } },
		appended: []
	}))
	const moved = new Set(made.flatMap((m) => m.entries))
	return {
		statement,
		plan: {
			...bound.plan,
			levels: [...withoutItems(bound.plan.levels, moved), ...levels]
		},
		made
	}
}

/**
 * What a statement states that its plan names (sql/plan.ts): the alias of each source it reads, a probe's inner one
 * among them, and the columns it reads of each.
 */
interface Stated {
	readonly aliases: ReadonlySet<string>
	readonly columns: ReadonlyMap<string, ReadonlySet<string>>
}

/** What `statement` states (Stated). */
const statedOf = (statement: SqlStatement): Stated => {
	const aliases = new Set<string>()
	const columns = new Map<string, Set<string>>()
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			if (e.kind === "column" && e.table !== undefined) {
				const read = columns.get(e.table) ?? new Set<string>()
				read.add(e.column)
				columns.set(e.table, read)
			}
			return e
		},
		fromSource: (s) => {
			const alias = statedSourceAlias(s)
			if (alias !== undefined) {
				aliases.add(alias)
			}
			if (s.kind === "probe") {
				aliases.add(s.inner)
			}
			return s
		}
	})
	return { aliases, columns }
}

/**
 * A bound statement and its plan (sql/bind.ts BoundStatement) with every existence test of a level's own row folded
 * (`sameRowFolded`), on the statement PostgreSQL is sent, after every rewrite of the binding, so no later pass reads
 * the folded relation again; and its plan kept the statement's: each item of a read the fold deleted, and each level
 * of a query it deleted, gone from it (a level left of no item gone with them), and each driver's index read needing
 * the columns the fold reads of its row now (PlanScan `needs`), so the advice names exactly the reads the statement
 * makes and an index-only scan is asked only of an index that stores what the read reads.
 *
 * A test stays held onto its row (heldOnce) only where the fold then reads every read of that row in it as the held
 * row (`foldedHolding`): one the fold leaves standing would read the row twice, its holder's read and its own.
 */
export const sameRowBound = <S extends SqlStatement>(
	given: { readonly statement: S; readonly plan: ReadPlan<AccessIndexRequest> },
	identical: Identical,
	keyed: Keyed,
	mint: () => Alias
): { readonly statement: S; readonly plan: ReadPlan<AccessIndexRequest> } => {
	const { bound, statement } = foldedHolding(given, identical, keyed, mint, new Set())
	if (statement === bound.statement) {
		return { statement, plan: bound.plan }
	}
	const was = statedOf(bound.statement)
	const is = statedOf(statement)
	const gone = new Set([...was.aliases].filter((a) => !is.aliases.has(a)))
	const needs = (alias: string, had: ReadonlyArray<string>): ReadonlyArray<string> => {
		const now = [...(is.columns.get(alias) ?? [])].filter(
			(c) => !(was.columns.get(alias)?.has(c) ?? false) && !had.includes(c)
		)
		return now.length === 0 ? had : [...had, ...now.sort()]
	}
	return {
		statement,
		plan: { ...bound.plan, levels: prunedLevels(bound.plan.levels, gone, gone, needs) }
	}
}

/**
 * The statement `given` with its tests held onto their rows (heldOnce), but those `kept` as they stood, and then folded
 * (sameRowFolded): where the fold leaves one of a held test's own reads of its row standing, that test is kept as it
 * stood too and the holding made again, until every held test's reads of its row are folded into its held read, so no
 * holding reads a row twice (test/pg/plan-bounds/statement-size.test.ts). Each test is named by its node in `given`
 * (heldTests), which no holding rebuilds, and a kept test is never held, so `kept` grows each round by a test of `given`
 * it lacked and ends: a test named by its rebuilt node, new each round its nested tests were held again, never grew it.
 */
const foldedHolding = <S extends SqlStatement>(
	given: { readonly statement: S; readonly plan: ReadPlan<AccessIndexRequest> },
	identical: Identical,
	keyed: Keyed,
	mint: () => Alias,
	kept: ReadonlySet<Expr>
): {
	readonly bound: { readonly statement: S; readonly plan: ReadPlan<AccessIndexRequest> }
	readonly statement: S
} => {
	const bound = heldOnce(given, keyed, mint, kept)
	const statement = sameRowFolded(bound.statement, identical, keyed)
	const standing = statedOf(statement).aliases
	const unfolded = bound.made.filter((m) => m.reads.some((r) => standing.has(r)))
	return unfolded.length === 0
		? { bound, statement }
		: foldedHolding(
				given,
				identical,
				keyed,
				mint,
				new Set([...kept, ...unfolded.map((m) => m.test)])
			)
}

/**
 * Plan levels with each item of an alias of `gone` gone, each level named by an alias of `named` gone, and each level
 * left of no item; each index read's `needs` as `needs` grows it, the columns a fold reads of a driver's row now.
 */
const prunedLevels = <I>(
	levels: ReadonlyArray<PlanLevel<I>>,
	gone: ReadonlySet<string>,
	named: ReadonlySet<string>,
	needs: (alias: string, had: ReadonlyArray<string>) => ReadonlyArray<string>
): ReadonlyArray<PlanLevel<I>> => {
	const item = (i: PlanItem<I>): PlanItem<I> | undefined => {
		if (gone.has(i.alias)) {
			return undefined
		}
		const scan = i.scan
		switch (scan.kind) {
			case "index":
			case "bitmap": {
				const grown = needs(i.alias, scan.needs)
				return grown === scan.needs ? i : { ...i, scan: { ...scan, needs: grown } }
			}
			case "seq":
			case "tid":
			case "rows":
			case "produced":
			case "catalog":
			case "input":
				return i
		}
	}
	const joinedKept = (j: JoinedMember<I>): ReadonlyArray<JoinedMember<I>> => {
		if (j.join === "memoize") {
			const kept = item(j.member.item)
			return kept === undefined ? [] : [{ member: { kind: "item", item: kept }, join: "memoize" }]
		}
		const kept = member(j.member)
		return kept === undefined ? [] : [{ member: kept, join: j.join }]
	}
	/** A join member, its deleted reads gone: none where none is left, its one member where one is, first joined first. */
	const member = (m: JoinMember<I>): JoinMember<I> | undefined => {
		if (m.kind === "item") {
			const kept = item(m.item)
			return kept === undefined ? undefined : kept === m.item ? m : { kind: "item", item: kept }
		}
		const first = member(m.tree.first)
		const joined = m.tree.joined.flatMap(joinedKept)
		const [next, ...after] = joined
		const head = first ?? next?.member
		if (head === undefined) {
			return undefined
		}
		const tail = first === undefined ? after : joined
		const range = m.range.filter((a) => !gone.has(a))
		if (!isNonEmpty(tail)) {
			return head
		}
		return isNonEmpty(range)
			? { kind: "tree", tree: { first: head, joined: tail }, range }
			: defect("a join tree of two members or more whose range holds none")
	}
	return levels.flatMap((level): ReadonlyArray<PlanLevel<I>> => {
		if (level.name.kind === "named" && named.has(level.name.name)) {
			return []
		}
		switch (level.kind) {
			case "joins": {
				const problem = member(level.problem)
				const appended = level.appended.flatMap((i) => {
					const kept = item(i)
					return kept === undefined ? [] : [kept]
				})
				return problem === undefined
					? appended.length === 0
						? []
						: defect(`the level ${planNameText(level.name)} appended members of no join problem`)
					: [{ ...level, problem, appended }]
			}
			case "append": {
				const members = level.members.flatMap((i) => {
					const kept = item(i)
					return kept === undefined ? [] : [kept]
				})
				return isNonEmpty(members) ? [{ ...level, members }] : []
			}
		}
	})
}

/**
 * Plan levels with each item of an alias of `moved` gone (`prunedLevels`): the entries a held test's query was of the
 * level it stood in, its derived tables' own levels kept.
 */
const withoutItems = <I>(
	levels: ReadonlyArray<PlanLevel<I>>,
	moved: ReadonlySet<string>
): ReadonlyArray<PlanLevel<I>> => prunedLevels(levels, moved, new Set(), (_, had) => had)

/** A level's name as a message names it. */
const planNameText = (name: PlanName): string => (name.kind === "top" ? "top" : name.name)

/**
 * Whether a statement only reads (the module header): a SELECT whose WITH holds no data-modifying statement, which
 * PostgreSQL allows only at a statement's top level, so a nested WITH holds none.
 */
const readsOnly = (statement: SqlStatement): boolean =>
	statement.kind === "select" &&
	(statement.with.kind === "none" || statement.with.ctes.every((c) => c.query.kind === "select"))
