/** What the property of judge-sources.test.ts reads: its space, its schemas and the judge's scans. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import {
	cteColumns,
	type Expr,
	type FromItem,
	type FromSource,
	type OperandSelect,
	type PlStatement,
	readConditions,
	selectColumns,
	sourceQualifier
} from "#compiler/sql/ast.ts"
import { inertVisitor, visitExpr, visitSelect } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import {
	arrayReadOf,
	capturedDeltasOf,
	deltaRowTypesOf,
	type JudgeFunction,
	judgedStatementsOf,
	judgeFunctionsOf
} from "#test/support/judge.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { pinnedAdvice } from "#test/support/unit/sql/advice.fixtures.ts"

/** A rule's law over D: a containment of S into it, a check over its facts, or a key over a projection of them. */
type Law = "contained" | "check" | "key"

/**
 * One case: its law; whether D's arm selects T by a literal of `a`; and its judge: whole, T and S immutable, so the
 * rule is unit-local, or probed, both mutable in their document's unit and D's arm joining W, mutable in a unit of its
 * own, so the rule reads two units.
 */
interface Shape {
	readonly law: Law
	readonly selected: boolean
	readonly judge: "whole" | "probed"
}

export const shapeGen: Gen<Shape> = (s) => ({
	law: s.draw(element<Law>(["contained", "check", "key"])),
	selected: s.draw(boolean),
	judge: s.draw(element<Shape["judge"]>(["whole", "probed"]))
})

export type Reached =
	| "a whole rule's statement"
	| "a probe's statement"
	| "a stored scan narrowed"
	| "a delta narrowed"
	| "an existence read index-only"

/**
 * T and S, each keyed by its document first, and each with a field no rule reads, `pay` and `note`; D, T's facts by
 * document and place with their `b`, selected by `a` where the shape selects, `a` an unread witness elsewhere, at a
 * document W holds where the shape is probed. The rule
 * judges D: S's references among its `b`s by document, which no key of T holds, so the judge holds it and no foreign key
 * does, its `b` at least 0, or its `b` once per document.
 */
const schemaOf = (shape: Shape) => {
	const T = relation("T", { doc: int4, at: int4, a: int4, b: int4, pay: int4 }, ["doc", "at"])
	const S = relation("S", { doc: int4, at: int4, ref: int4, note: int4 }, ["doc", "at"])
	const W = relation("W", { wdoc: int4 }, ["wdoc"])
	const probed = shape.judge === "probed"
	const Base = schema(
		"judge_sources",
		[T, S, W],
		probed
			? [
					unit("Document", { doc: int4 }, "keyed"),
					unit("Ws", { wdoc: int4 }, "keyed"),
					mutable(T),
					mutable(S),
					mutable(W)
				]
			: []
	)
	const D = derived(
		"D",
		query(Base).rule((r) => {
			const { doc, at, a, b } = v(T, "t")
			const matched = r.match(T, { doc, at, a: shape.selected ? 1 : a, b })
			return probed
				? matched.match(W, { wdoc: doc }).find({ doc, at, b })
				: matched.find({ doc, at, b })
		})
	)
	const law = (() => {
		switch (shape.law) {
			case "contained":
				return contained(on(S, "doc", "ref"), on(D, "doc", "b"))
			case "check":
				return check("Positive", D, (d) => Logic.ge(d.b, 0))
			case "key":
				return key(on(D, "doc", "b"))
		}
	})()
	return schema.extend([Base], "judge_sources_1", [D], [law])
}

/** The tables of the schema, by their names as installed. */
const tables = ["t", "s", "w"] as const
type Table = (typeof tables)[number]

/** What each table declares: its width, every field, and its primary key's columns, which a stored scan keeps. */
const declared: {
	readonly [K in Table]: { readonly width: number; readonly key: ReadonlySet<string> }
} = {
	t: { width: 5, key: new Set(["doc", "at"]) },
	s: { width: 4, key: new Set(["doc", "at"]) },
	w: { width: 1, key: new Set(["wdoc"]) }
}

/**
 * The fields the shape's rule binds of each table, its key's among them: of T every field D's arm matches, its
 * document, place, `a` and `b`; of S, which a containment alone reads, its document, place and reference; of W, which
 * a probed shape's arm alone reads, its key. Never `pay` or `note`.
 */
const readFields = (shape: Shape): { readonly [K in Table]: ReadonlySet<string> } => ({
	t: new Set(["doc", "at", "a", "b"]),
	s: new Set(shape.law === "contained" ? ["doc", "at", "ref"] : []),
	w: new Set(shape.judge === "probed" ? ["wdoc"] : [])
})

const tableNamed = (name: string): Table | undefined =>
	Option.getOrUndefined(Arr.findFirst(tables, (t) => t === name))

/** A table a scan reads: a stored table of the installation, or a delta of one, an array of its rows. */
interface Scanned {
	readonly kind: "stored" | "delta"
	readonly table: Table
}

/** Each table's relation, as the schema declares it. */
const relationOf: { readonly [K in Table]: string } = { t: "T", s: "S", w: "W" }

/**
 * The table each delta `installation` captures holds a side of, by the delta's name: every delta its relation's capture
 * logs (support/judge.ts capturedDeltasOf), by definition, never by a spelling of its name.
 */
const deltaTables = (installation: Installation): ReadonlyMap<string, Table> =>
	new Map(
		Arr.flatMap(tables, (table) =>
			Arr.map(capturedDeltasOf(installation, relationOf[table]), (d) => [d.name, table] as const)
		)
	)

/** A read of a delta's array a judged statement holds (physical/ddl/deltas.ts headed): the FROM item that unnests an
 * argument of its block, the delta's rows or a selection of them, or a CTE over one; the delta's table, and each of the
 * read's columns' column of the delta. */
interface Head {
	readonly table: Table
	readonly columnOf: ReadonlyMap<string, string>
}

/** The reads of a delta's array the statements of `routine` make (support/judge.ts arrayReadOf). */
type ArrayReads = (source: FromSource | undefined) => Head | undefined

/** `installation`'s reads of a delta's array in `routine` (`ArrayReads`), each as its delta's table's (`deltaTables`). */
const arrayReadsIn = (installation: Installation, routine: JudgeFunction): ArrayReads => {
	const deltas = deltaTables(installation)
	const rowTypes = deltaRowTypesOf(installation)
	return (source) => {
		const read = source === undefined ? undefined : arrayReadOf(rowTypes, routine, source)
		const table = read === undefined ? undefined : deltas.get(read.delta)
		return read === undefined || table === undefined
			? undefined
			: { table, columnOf: read.columnOf }
	}
}

/** Each CTE of `statement` that reads a delta's array, by its name (`Head`). */
const headsOf = (statement: OperandSelect, arrays: ArrayReads): ReadonlyMap<string, Head> => {
	const heads = new Map<string, Head>()
	visitSelect(statement, {
		...inertVisitor,
		with: (w) => {
			for (const cte of w.ctes) {
				const body = cte.query
				if (body.kind !== "select" || body.body.kind !== "core") {
					continue
				}
				const [from] = body.body.from
				const head = from?.kind === "joins" ? undefined : arrays(from)
				if (head !== undefined) {
					heads.set(cte.name, {
						table: head.table,
						columnOf: new Map(
							Arr.flatMap(cteColumns(cte), (c, at) => {
								const target = body.body.kind === "core" ? body.body.targets[at] : undefined
								const column =
									target?.expr.kind === "column" ? head.columnOf.get(target.expr.column) : undefined
								return column === undefined ? [] : [[c, column] as const]
							})
						)
					})
				}
			}
		}
	})
	return heads
}

/**
 * The table a FROM source reads, where it reads one of the installation's, bound as every stored read of a statement the
 * judge sends is (sql/ast.ts FromSource `read`), or a delta of one, which a judged statement reads as an unnest of an
 * argument of its block or a CTE over one (`heads`).
 */
const scannedBy = (
	source: FromSource,
	heads: ReadonlyMap<string, Head>,
	arrays: ArrayReads
): Scanned | undefined => {
	if (source.kind === "cte") {
		const head = heads.get(source.name)
		return head === undefined ? undefined : { kind: "delta", table: head.table }
	}
	if (source.kind === "function") {
		const head = arrays(source)
		return head === undefined ? undefined : { kind: "delta", table: head.table }
	}
	if (source.kind !== "read" && source.kind !== "probe") {
		return undefined
	}
	const { schema: holder, name } = source.table
	const table = tableNamed(name)
	return table !== undefined && Str.startsWith("judge_sources")(holder)
		? { kind: "stored", table }
		: undefined
}

/** The conjuncts of a WHERE, none where it states none. */
const conjunctsIn = (where: Expr | undefined): ReadonlyArray<Expr> =>
	where === undefined ? [] : where.kind === "and" ? Arr.flatMap(where.args, conjunctsIn) : [where]

/**
 * The column of the table a scan reads under `alias` that one of its conditions equates to `value`, a column of a source
 * outside the scan, which the scan delivers in that column's place, as the binding delivers a column its read binds by
 * equality to a value its level fixes: the column it reads, none where no condition equates one to it.
 */
const equatedColumn = (
	conditions: ReadonlyArray<Expr>,
	alias: string,
	value: Extract<Expr, { readonly kind: "column" }>
): string | undefined => {
	const isValue = (e: Expr): boolean =>
		e.kind === "column" && e.table === value.table && e.column === value.column
	const ownColumn = (e: Expr): string | undefined =>
		e.kind === "column" && e.table === alias ? e.column : undefined
	return Option.getOrUndefined(
		Arr.findFirst(conditions, (c) =>
			c.kind !== "binary" || c.op !== "="
				? Option.none()
				: Option.fromUndefinedOr(
						isValue(c.right) ? ownColumn(c.left) : isValue(c.left) ? ownColumn(c.right) : undefined
					)
		)
	)
}

/** One column a scan reads of its table, and the output of its derived table that delivers it. */
interface ScanColumn {
	readonly read: string
	readonly output: string
}

/**
 * A scan of a table: a derived table whose query reads that table alone, each of its targets a column of it, or a probe
 * of a stored table (sql/ast.ts FromSource `probe`), each of its columns one it reads; its alias, its columns, and the
 * columns of its table its own conditions read, a conjunct of the statement's the binding pushed into it among them
 * (sql/bind.ts), where the statement reads them in no reference to its outputs.
 */
interface Scan {
	readonly scanned: Scanned
	readonly alias: string
	readonly columns: ReadonlyArray<ScanColumn>
	/** The columns of its table the values it computes over it read, a group's aggregates' arguments. */
	readonly computed: ReadonlySet<string>
	readonly conditioned: ReadonlySet<string>
	/**
	 * The advice target of the stored read an existence test makes (`<alias>@<level>`, sql/advice.ts), a derived table
	 * whose every target is a literal, which reads its table only for whether a row its conditions hold stands, where
	 * those conditions read no column but those its seek binds, which the seek's index holds; none for any other scan.
	 */
	readonly existence: string | undefined
}

/** Each scan of a table in `statement`, at any depth, each column a delta's CTE delivers read as the delta's own. */
const scansOf = (
	statement: OperandSelect,
	heads: ReadonlyMap<string, Head>,
	arrays: ArrayReads
): ReadonlyArray<Scan> => {
	const scans: Array<Scan> = []
	const source = (item: FromSource): void => {
		if (item.kind === "probe") {
			const scanned = scannedBy(item, heads, arrays)
			if (scanned !== undefined) {
				scans.push({
					scanned,
					alias: item.alias,
					columns: Arr.map(item.columns, (c) => ({ read: c.read, output: c.as })),
					computed: new Set(),
					conditioned: new Set(),
					existence: undefined
				})
			}
			return
		}
		if (item.kind !== "derived" || item.query.body.kind !== "core") {
			return
		}
		const [from, ...more] = item.query.body.from
		if (
			from === undefined ||
			more.length > 0 ||
			(from.kind !== "read" && from.kind !== "cte" && from.kind !== "function")
		) {
			return
		}
		const scanned = scannedBy(from, heads, arrays)
		if (scanned === undefined) {
			return
		}
		const alias = sourceQualifier(from)
		const columnOf =
			from.kind === "cte"
				? heads.get(from.name)?.columnOf
				: from.kind === "function"
					? arrays(from)?.columnOf
					: undefined
		const outputs = selectColumns(item.query)
		const conditions = [
			...readConditions(from),
			...Arr.flatMap(item.query.body.where, (e) => conjunctsIn(e))
		]
		const targets = item.query.body.targets
		const literals = Arr.filter(targets, (t) => t.expr.kind === "literal").length
		/** The columns of the table each target that is no column reads, an aggregate's arguments, none of a literal. */
		const computed = new Set<string>()
		for (const t of targets) {
			if (t.expr.kind === "column") {
				continue
			}
			visitExpr(t.expr, {
				...inertVisitor,
				expr: (e) => {
					if (e.kind !== "column") {
						return
					}
					assert.equal(e.table, alias, `the scan ${item.alias} computes over its table alone`)
					const column = columnOf === undefined ? e.column : columnOf.get(e.column)
					if (column !== undefined) {
						computed.add(column)
					}
				}
			})
		}
		const columns = Arr.flatMap(targets, (t, i) => {
			const output = outputs[i]
			const own =
				t.expr.kind !== "column"
					? undefined
					: t.expr.table === alias
						? t.expr.column
						: equatedColumn(conditions, alias, t.expr)
			const read = own === undefined ? undefined : columnOf === undefined ? own : columnOf.get(own)
			return output !== undefined && read !== undefined ? [{ read, output }] : []
		})
		assert.equal(
			columns.length + Arr.filter(targets, (t) => t.expr.kind !== "column").length,
			outputs.length,
			`the scan ${item.alias} delivers columns of its table, values it computes over it and literals alone`
		)
		const conditioned = new Set<string>()
		for (const condition of conditions) {
			visitExpr(condition, {
				...inertVisitor,
				expr: (e) => {
					const column =
						e.kind !== "column" || e.table !== alias
							? undefined
							: columnOf === undefined
								? e.column
								: columnOf.get(e.column)
					if (column !== undefined) {
						conditioned.add(column)
					}
				}
			})
		}
		scans.push({
			scanned,
			alias: item.alias,
			columns,
			computed,
			conditioned,
			existence:
				from.kind === "read" &&
				from.access.kind === "seek" &&
				literals === targets.length &&
				Arr.every([...conditioned], (c) =>
					Arr.some(from.access.kind === "seek" ? from.access.bound : [], (b) => b.column === c)
				)
					? `${from.alias}@${item.alias}`
					: undefined
		})
	}
	const item = (i: FromItem): void => {
		if (i.kind === "joins") {
			source(i.first)
			for (const step of i.steps) {
				source(step.source)
			}
			return
		}
		source(i)
	}
	visitSelect(statement, { ...inertVisitor, fromItem: item })
	return scans
}

/** Every column reference of `statement`, as `<alias>.<column>`. */
const referencesOf = (statement: OperandSelect): ReadonlySet<string> => {
	const out = new Set<string>()
	visitSelect(statement, {
		...inertVisitor,
		expr: (e) => {
			if (e.kind === "column" && e.table !== undefined) {
				out.add(`${e.table}.${e.column}`)
			}
		}
	})
	return out
}

/** The plan advice each routine of `installation` carries (sql/ast.ts CreateFunction `advice`), by its name. */
const advicesIn = (installation: Installation): ReadonlyMap<string, string> =>
	new Map(
		Arr.flatMap(installation.statements, (s): ReadonlyArray<readonly [string, string]> =>
			s.kind === "createFunction" && s.security === "DEFINER"
				? [[s.name.name, pinnedAdvice(s.advice)]]
				: []
		)
	)

/**
 * Judges the scans of each statement of the judge of `shape`'s installation, the judge's and its parts', where its rules
 * stand (support/judge.ts judgedStatementsOf): each reads only fields its rule binds of its relation (`readFields`), and
 * delivers each column it reads to some reference of the statement, reads it in a condition of its own, or keeps it as a
 * stored table's key; and each read an existence test makes, which needs no column but those its seek binds, all of
 * which the seek's index holds, is advised as an index-only scan in the routine that runs it (sql/advice.ts), never as
 * an index scan that fetches the rows a column it reads for nothing would need.
 */
export const judged = (shape: Shape, note: (r: Reached) => void): void => {
	const owned = owning(schemaOf(shape))
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
	const read = readFields(shape)
	const advices = advicesIn(installation)
	for (const { routine, query: statement } of judgedStatementsOf(installation)) {
		note(shape.judge === "whole" ? "a whole rule's statement" : "a probe's statement")
		const references = referencesOf(statement)
		const name = routine.created.name.name
		const advice = defined(advices.get(name), `the advice of ${name}`)
		const arrays = arrayReadsIn(installation, routine)
		for (const scan of scansOf(statement, headsOf(statement, arrays), arrays)) {
			const { kind, table } = scan.scanned
			if (scan.existence !== undefined) {
				const target = scan.existence
				assert.ok(
					Str.includes(`INDEX_ONLY_SCAN(${target} `)(advice),
					`the existence read ${target} of ${table} is advised an index-only scan in ${name}: ${advice}`
				)
				note("an existence read index-only")
			}
			for (const column of scan.computed) {
				assert.ok(
					read[table].has(column),
					`a scan of ${table} computes over ${column}, a field its rule binds`
				)
			}
			for (const { read: column, output } of scan.columns) {
				assert.ok(
					read[table].has(column),
					`a scan of ${table} reads ${column}, a field its rule binds`
				)
				assert.ok(
					references.has(`${scan.alias}.${output}`) ||
						scan.conditioned.has(column) ||
						(kind === "stored" && declared[table].key.has(column)),
					`a scan of ${table} delivers ${column} to a reference of the statement, reads it in a condition of its own, or keeps it as its key`
				)
			}
			if (scan.columns.length < declared[table].width) {
				note(kind === "stored" ? "a stored scan narrowed" : "a delta narrowed")
			}
		}
	}
}

/**
 * A guarded case: Value, a learner's scores of a package's nodes, keyed by the learner first, then by its package and
 * place in either order, so a probe of a write of Bound or Node reads it under a guard (analysis/theory/query.ts
 * probeGuard): the judge runs the probe only where a value of the written package stands, an existence read of Value at
 * the package; and the rule's check, a score at most its node's bound or at least it.
 */
interface Guarded {
	readonly order: "package first" | "place first"
	readonly check: "le" | "ge"
}

export const guardedGen: Gen<Guarded> = (s) => ({
	order: s.draw(element<Guarded["order"]>(["package first", "place first"])),
	check: s.draw(element<Guarded["check"]>(["le", "ge"]))
})

export type GuardReached = "a guard over a write of Bound" | "a guard over a write of Node"

/** rule-guard's Scored in small (test/pg/laws/rule-guard.fixtures.ts): Value beside each bounded node of its package. */
const guardedSchemaOf = (g: Guarded) => {
	const Node = relation("Node", { pkg: int4, start: int4, parent: int4, kind: int4 }, [
		"pkg",
		"start"
	])
	const Bound = relation("Bound", { pkg: int4, kind: int4, bound: int4 }, ["pkg", "kind"])
	const Value = relation(
		"Value",
		{ child: int4, pkg: int4, start: int4, score: int4 },
		g.order === "package first" ? ["child", "pkg", "start"] : ["child", "start", "pkg"]
	)
	const Base = schema("judge_guards", [Node, Bound, Value], [])
	const bounded = query(Base).rule((r) => {
		const { pkg, start } = v(Node, "n")
		const { kind } = v(Node, "child")
		const { bound } = v(Bound, "b")
		return r
			.match(Node, { pkg, start, kind: 10 })
			.match(Node, { pkg, parent: start, kind })
			.match(Bound, { pkg, kind, bound })
			.find({ pkg, start, bound })
	})
	const Scored = derived(
		"Scored",
		query(Base).rule((r) => {
			const { child, pkg, start, score } = v(Value, "value")
			const { bound } = v(bounded, "node")
			return r
				.match(Value, { child, pkg, start, score })
				.match(bounded, { pkg, start, bound })
				.find({ bound, child, pkg, score, start })
		})
	)
	return schema.extend(
		[Base],
		"judge_guards_1",
		[Scored],
		[
			check("Within", Scored, (sc) =>
				g.check === "le" ? Logic.le(sc.score, sc.bound) : Logic.ge(sc.score, sc.bound)
			)
		]
	)
}

/** Each IF EXISTS a routine of `installation` runs, the query it tests, by its routine's name: a probe's guard among
 * them, and a dispatcher's test of whether a delta holds a row. */
const guardsIn = (
	installation: Installation
): ReadonlyArray<{ readonly routine: string; readonly query: OperandSelect }> => {
	const guards: Array<{ readonly routine: string; readonly query: OperandSelect }> = []
	const walk = (routine: string, body: ReadonlyArray<PlStatement>): void => {
		for (const statement of body) {
			if (statement.kind !== "if") {
				continue
			}
			for (const branch of statement.branches) {
				if (branch.condition.kind === "exists" && !branch.condition.not) {
					guards.push({ routine, query: branch.condition.query })
				}
				walk(routine, branch.body)
			}
		}
	}
	for (const s of installation.statements) {
		if (s.kind === "createFunction" && s.language === "plpgsql") {
			walk(s.name.name, s.body.body)
		}
	}
	return guards
}

/** A read of Value a guard makes: its advice target, and the derived table it stands in, its level, and that table's
 * columns. */
interface ValueRead {
	readonly target: string
	readonly outputs: ReadonlyArray<string>
	readonly level: string
}

/** Each read of Value in `query`, a derived table whose one source is a bound read of the guarded schema's Value. */
const valueReadsOf = (query: OperandSelect): ReadonlyArray<ValueRead> => {
	const reads: Array<ValueRead> = []
	visitSelect(query, {
		...inertVisitor,
		fromItem: (item) => {
			const sources =
				item.kind === "joins" ? [item.first, ...Arr.map(item.steps, (st) => st.source)] : [item]
			for (const source of sources) {
				if (source.kind !== "derived" || source.query.body.kind !== "core") {
					continue
				}
				const [from, ...more] = source.query.body.from
				if (
					from?.kind !== "read" ||
					more.length > 0 ||
					from.table.name !== "value" ||
					!Str.startsWith("judge_guards")(from.table.schema)
				) {
					continue
				}
				reads.push({
					target: `${from.alias}@${source.alias}`,
					outputs: selectColumns(source.query),
					level: source.alias
				})
			}
		}
	})
	return reads
}

/** The relations whose deltas a guard reads, by the arguments of its block it unnests, a delta's array or a selection
 * of it (physical/ddl/deltas.ts headed), each delta `arrays` reads named by the relation `relationOfDelta` holds it of:
 * a probe's guard reads a written relation's, a dispatcher's test none. */
const deltasRead = (
	query: OperandSelect,
	arrays: (source: FromSource) => string | undefined,
	relationOfDelta: ReadonlyMap<string, string>
): ReadonlySet<string> => {
	const read = new Set<string>()
	visitSelect(query, {
		...inertVisitor,
		fromItem: (item) => {
			const sources =
				item.kind === "joins" ? [item.first, ...Arr.map(item.steps, (st) => st.source)] : [item]
			for (const source of sources) {
				const delta = arrays(source)
				const relation = delta === undefined ? undefined : relationOfDelta.get(delta)
				if (relation !== undefined) {
					read.add(relation)
				}
			}
		}
	})
	return read
}

/**
 * Judges each guard of `g`'s installation: each read of Value it makes whose derived table no reference of the guard
 * reads a column of, its existence read, is advised an index-only scan in its routine. Its table delivers Value's key,
 * as every scan of a stored relation does (ir/narrowing.ts narrowedSource), which PostgreSQL never reads, no
 * reference reading it (allpaths.c remove_unused_subquery_outputs): what the read reads of Value is its conditions'
 * columns, the package, which an index holds (sql/bind.ts Needs `read`), never a column of its table's targets, nor
 * one another statement of its routine reads under the same alias (sql/bind.ts `planned`, each query PL/pgSQL hands
 * the planner its own needs).
 */
export const guarded = (g: Guarded, note: (r: GuardReached) => void): void => {
	const owned = owning(guardedSchemaOf(g))
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
	const advices = advicesIn(installation)
	const routines = new Map(
		Arr.map(judgeFunctionsOf(installation), (f) => [f.created.name.name, f] as const)
	)
	const rowTypes = deltaRowTypesOf(installation)
	/** Bound's and Node's deltas, by their definitions (support/judge.ts capturedDeltasOf), by name. */
	const relationOfDelta = new Map(
		Arr.flatMap(
			[
				["bound", "Bound"],
				["node", "Node"]
			] as const,
			([named, relation]) =>
				Arr.map(capturedDeltasOf(installation, relation), (d) => [d.name, named] as const)
		)
	)
	const deltasOf = (guard: { readonly routine: string; readonly query: OperandSelect }) => {
		const routine = routines.get(guard.routine)
		return deltasRead(
			guard.query,
			(source) =>
				routine === undefined ? undefined : arrayReadOf(rowTypes, routine, source)?.delta,
			relationOfDelta
		)
	}
	const guards = Arr.filter(guardsIn(installation), (guard) => deltasOf(guard).size > 0)
	assert.ok(guards.length > 0, "the judge guards a probe of Value")
	for (const guard of guards) {
		const advice = defined(advices.get(guard.routine), `the advice of ${guard.routine}`)
		const references = referencesOf(guard.query)
		const deltas = deltasOf(guard)
		if (deltas.has("bound")) {
			note("a guard over a write of Bound")
		}
		if (deltas.has("node")) {
			note("a guard over a write of Node")
		}
		const reads = valueReadsOf(guard.query)
		assert.ok(reads.length > 0, `the guard of ${guard.routine} reads Value`)
		for (const read of reads) {
			if (Arr.some(read.outputs, (o) => references.has(`${read.level}.${o}`))) {
				continue
			}
			assert.ok(
				Str.includes(`INDEX_ONLY_SCAN(${read.target} `)(advice),
				`the guard's existence read ${read.target} is advised an index-only scan in ${guard.routine}: ${advice}`
			)
		}
	}
}
