import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type Expr,
	type FromItem,
	type FromSource,
	type NameKey,
	nameKey,
	type OperandSelect,
	type SelectCore,
	overRowsOf,
	returnsSet,
	type SetOperand,
	type SqlStatement,
	statedSourceAlias
} from "#compiler/sql/ast.ts"
import { and, exprText, not, rewrittenInside } from "#compiler/sql/build.ts"
import {
	holdsPlaceholder,
	holdsVolatile,
	identityHooks,
	Transform,
	transformStatement,
	visitLevelExpr
} from "#compiler/sql/transform.ts"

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
const driversOf = (core: SelectCore): ReadonlyArray<Driver> =>
	innerSources(core.from).flatMap((s) => {
		if (s.kind !== "table") {
			return []
		}
		const fixed = new Map<string, string>()
		for (const c of core.where) {
			for (const [side, value] of equalitySides(c)) {
				const column = qualifiedColumn(side)
				if (column !== undefined && column.table === s.alias && fixedValue(value)) {
					fixed.set(column.column, exprText(value))
				}
			}
		}
		return [{ alias: s.alias, table: nameKey(s.table), fixed }]
	})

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
 * The core `core` folded onto one of `drivers` (the module header), or none where no driver's row is the one it reads:
 * one of its FROM items a plain table of a driver's, its WHERE equating every column it reads to that driver's. The
 * other items stay, each row of theirs beside the driver's one row where it stood beside the table's rows at it: a
 * per-key test of a call's list, `FROM T AS a CROSS JOIN (<the list>) AS c WHERE a.k = o.k AND a.x ~ c.pattern`, is
 * `FROM (<the list>) AS c WHERE o.x ~ c.pattern`, the key's own column tested against the list, T read no more.
 */
const foldedLeaf = (core: SelectCore, folding: Folding): SelectCore | undefined => {
	if (
		core.among.length > 0 ||
		!rowPerRow(core) ||
		[...core.where, ...core.targets.map((t) => t.expr)].some(holdsVolatile)
	) {
		return undefined
	}
	for (const only of core.from) {
		const folded = only.kind === "table" ? foldedAt(core, only, folding) : undefined
		if (folded !== undefined) {
			return folded
		}
	}
	return undefined
}

/** `core` folded onto a driver at its FROM item `only`, a plain table (foldedLeaf): none where no driver's row is it. */
const foldedAt = (
	core: SelectCore,
	only: Extract<FromItem, { readonly kind: "table" }>,
	folding: Folding
): SelectCore | undefined => {
	const a = only.alias
	const table = nameKey(only.table)
	for (const o of folding.drivers) {
		if (o.table !== table || o.alias === a) {
			continue
		}
		const equated = new Set<string>()
		const dropped = new Set<Expr>()
		let correlated = false
		for (const c of core.where) {
			for (const [side, value] of equalitySides(c)) {
				const column = qualifiedColumn(side)
				if (column === undefined || column.table !== a) {
					continue
				}
				const other = qualifiedColumn(value)
				if (other !== undefined && other.table === o.alias && other.column === column.column) {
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
			!([...reads.columns].every((c) => same.has(c)) || folding.keyed(table, same))
		) {
			continue
		}
		const renamed = new Transform({
			...identityHooks,
			expr: (e) => (e.kind === "column" && e.table === a ? { ...e, table: o.alias } : e)
		})
		const where = renamed.exprs(core.where.filter((c) => !dropped.has(c)))
		const rest = { ...core, from: core.from.filter((item) => item !== only), where }
		const folded = renamed.core(rest)
		return folded.distinct !== false || folded.rows === "operand"
			? folded
			: { ...folded, rows: rest.from.length === 0 ? "oneRow" : "operand" }
	}
	return undefined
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
	const leaf = foldedLeaf(core, folding)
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
 * The WHERE a folded existence test's query states, where the query is a core of no FROM item under derived tables
 * of no condition, grouping or clause: its rows are one where its WHERE holds, none else. None for any other query.
 */
const collapsed = (q: OperandSelect): ReadonlyArray<Expr> | undefined => {
	if (!existenceOnly(q)) {
		return undefined
	}
	const body = q.body
	switch (body.kind) {
		case "select":
			return collapsed(body)
		case "setOp":
			return undefined
		case "core": {
			if (!rowPerRow(body) || body.among.length > 0 || !dropsNoPlaceholder(body)) {
				return undefined
			}
			const [only, ...more] = body.from
			if (only === undefined) {
				return body.where
			}
			return more.length === 0 &&
				only.kind === "derived" &&
				only.lateral === false &&
				body.where.length === 0
				? collapsed(only.query)
				: undefined
		}
	}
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
 * An existence test of a level of `drivers`, folded (`foldedQuery`), and collapsed to its WHERE where it reduces to one:
 * EXISTS the WHERE's truth, NOT EXISTS its negation (`truthOf`), the WHERE itself where the test is a conjunct of its
 * level's (`kept`).
 */
const foldedTest = (
	e: Extract<Expr, { readonly kind: "exists" }>,
	folding: Folding,
	standing: Standing
): Expr => {
	const query = foldedQuery(e.query, folding)
	if (query === e.query) {
		return e
	}
	const where = collapsed(query)
	if (where !== undefined && isNonEmpty(where)) {
		const holds = and(where)
		return e.not ? not(truthOf(holds)) : standing === "kept" ? holds : truthOf(holds)
	}
	return { ...e, query: rewrittenInside(e.query, () => query) }
}

/**
 * An expression of a level with each existence test standing at the level itself, under its ANDs, ORs and NOTs, folded
 * onto the level's drivers (`foldedTest`), where it stands (Standing); a test inside any other expression is left as it
 * stands.
 */
const levelTests = (e: Expr, folding: Folding, standing: Standing): Expr => {
	if (e.kind === "exists") {
		return foldedTest(e, folding, standing)
	}
	if (e.kind === "not") {
		const expr = levelTests(e.expr, folding, "read")
		return expr === e.expr ? e : { ...e, expr }
	}
	if (e.kind === "and" || e.kind === "or") {
		const under = e.kind === "and" ? standing : "read"
		const args = mapNonEmpty(e.args, (a) => levelTests(a, folding, under))
		return args.every((a, i) => a === e.args[i]) ? e : { ...e, args }
	}
	return e
}

/** A level's core with each existence test of its WHERE folded onto its drivers (`levelTests`). */
const levelFolded =
	(identical: Identical, keyed: Keyed) =>
	(core: SelectCore): SelectCore => {
		const drivers = driversOf(core)
		if (drivers.length === 0 || core.where.length === 0) {
			return core
		}
		const folding = { drivers, identical, keyed }
		const where = core.where.map((c) => levelTests(c, folding, "kept"))
		return where.every((c, i) => c === core.where[i]) ? core : { ...core, where }
	}

/**
 * A statement with every existence test of a level's own row folded (the module header), by the identity of each
 * column's equality (`identical`) and the tables' unique keys (`keyed`).
 */
export const sameRowFolded = <S extends SqlStatement>(
	statement: S,
	identical: Identical,
	keyed: Keyed
): S =>
	readsOnly(statement)
		? transformStatement(statement, { ...identityHooks, core: levelFolded(identical, keyed) })
		: statement

/**
 * Whether a statement only reads (the module header): a SELECT whose WITH holds no data-modifying statement, which
 * PostgreSQL allows only at a statement's top level, so a nested WITH holds none.
 */
const readsOnly = (statement: SqlStatement): boolean =>
	statement.kind === "select" &&
	(statement.with.kind === "none" || statement.with.ctes.every((c) => c.query.kind === "select"))
