/**
 * What propagate.test.ts reads: a learner's ledger, the box of programs whose every key the statement fixes at the
 * learner's parameter reaches its stored read only through a carried column, and the stored reads and arbitrations of a
 * compiled program that do not spell that key as the parameter.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order } from "effect"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param as queryParam, query, v } from "#compiler/public/query.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import {
	type Expr,
	type FromItem,
	type FromSource,
	type OperandBody,
	type OperandSelect,
	type SelectCore,
	sourceQualifier,
	type SqlStatement,
	type Target,
	type With
} from "#compiler/sql/ast.ts"
import { selectColumns, ctesOfWith, type Offset } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"

/** A child, a refined text as a learner's key is (edullm's learner). */
const Child = str.and(str.bytes(69), str.regex("^.+$", "su"))

/** A child's unit; each relation keyed by its child first sits in it, a stage's plan outside every unit. */
const Learner = unit("Learner", { child: Child }, "keyed")
const Session = relation("Session", { child: Child, stage: int4 }, ["child", "stage"])
const Plan = relation("Plan", { stage: int4, path: int4 }, ["stage", "path"])
const Visit = relation("Visit", { child: Child, stage: int4, path: int4 }, [
	"child",
	"stage",
	"path"
])
const Mark = relation("Mark", { child: Child, stage: int4, path: int4, n: int4 }, [
	"child",
	"stage",
	"path",
	"n"
])
const Ledger = schema("PropagateLedger", [Session, Plan, Visit, Mark], [Learner])
const l = { Session, Plan, Visit, Mark } as const

/** The tables of the relations under Learner, by their stored name: every read of one is a read at the child. */
const unitTables: ReadonlySet<string> = new Set(["session", "visit", "mark"])

/**
 * A program of the box, each a ChangeSet of the learner's whose every read and write of a relation under Learner is at
 * the parameter `child`, which reaches the key only through a column that carries it:
 *
 * - `projected`: a read-back joining Visit to a query that projects the parameter, the child a variable both bind;
 * - `navigated`: an insert whose source matches Session and Visit at a filter of the child, the write's navigation
 *   reading Visit LATERAL at the column of Session's step;
 * - `negated`: an insert of the projected rows where Visit holds none, Visit read under NOT EXISTS at their columns;
 * - `shared`: an insert of Mark from two rules, each reading one query of every visit at the child, a node both read;
 * - `unioned`: a read-back of Visit at the rows of a union both arms of which project the parameter;
 * - `pooled`: a read-back of every child's visits and sessions, a union no arm of which reads the parameter, read by two
 *   rules each filtering it at the parameter, a node two readers read, whose arms only the pass binds;
 * - `held`: the shared query of every visit read at the child by one rule filtering it at the parameter and by another
 *   joining it to the child's sessions, a query that holds its child at the parameter by its filter and so at the
 *   child's own refined text, where the filter spells it as plain text;
 * - `ranked`: a read-back of each projected row's last visit, a take correlated with the row;
 * - `delta`: a read-back of the marks at the visits the change added, read through delta.added.
 */
export type Program =
	| "projected"
	| "navigated"
	| "negated"
	| "shared"
	| "unioned"
	| "pooled"
	| "held"
	| "ranked"
	| "delta"

export const programGen: Gen<Program> = element<Program>([
	"projected",
	"navigated",
	"negated",
	"shared",
	"unioned",
	"pooled",
	"held",
	"ranked",
	"delta"
])

/** The child's stages' paths, the parameter projected as the child. */
const due = query(Ledger).rule((r) => {
	const child = queryParam("child", Child)
	const { stage } = v(l.Session, "s")
	const { path } = v(l.Plan, "p")
	return r
		.match(l.Session, { child, stage })
		.match(l.Plan, { stage, path })
		.find({ child, stage, path })
})

/** The rows of `due` and of the child's sessions' first paths, each arm projecting the parameter as the child. */
const either = query(Ledger)
	.rule((r) => {
		const d = due.bind({ child: queryParam("child", Child) })
		const { child, stage, path } = v(d, "d")
		return r.match(d, { child, stage, path }).find({ child, stage, path })
	})
	.rule((r) => {
		const child = queryParam("child", Child)
		const { stage } = v(l.Session, "s")
		return r.match(l.Session, { child, stage }).find({ child, stage, path: stage })
	})

/** Every child's visits and sessions' first paths, a union no arm of which reads a parameter. */
const anyVisit = query(Ledger)
	.rule((r) => {
		const { child, stage, path } = v(l.Visit, "x")
		return r.match(l.Visit, { child, stage, path }).find({ child, stage, path })
	})
	.rule((r) => {
		const { child, stage } = v(l.Session, "s")
		return r.match(l.Session, { child, stage }).find({ child, stage, path: stage })
	})

/** A child's last visit at a stage: the take of one of its visits there, the last path first. */
const lastVisit = query(Ledger)
	.rule((r) => {
		const child = queryParam("child", Child)
		const stage = queryParam("stage", int4)
		const { path } = v(l.Visit, "x")
		return r.match(l.Visit, { child, stage, path }).find({ child, stage, path })
	})
	.orderBy(["path", "desc"])
	.take(1)

const changeOf = (program: Program) => {
	switch (program) {
		case "projected":
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger).rule((r) => {
						const d = due.bind({ child: queryParam("child", Child) })
						const { child, stage, path } = v(d, "d")
						return r
							.match(d, { child, stage, path })
							.match(l.Visit, { child, stage, path })
							.find({ child, stage, path })
					})
				)
		case "navigated":
			return ChangeSet.empty(Ledger).insert(
				l.Mark,
				query(Ledger).rule((r) => {
					const { child, stage, path } = v(l.Visit, "x")
					return r
						.match(l.Session, { child, stage })
						.match(l.Visit, { child, stage, path })
						.where(Logic.eq(child, queryParam("child", Child)))
						.find({ child, stage, path, n: queryParam("n", int4) })
				})
			)
		case "negated":
			return ChangeSet.empty(Ledger).insert(
				l.Visit,
				query(Ledger).rule((r) => {
					const d = due.bind({ child: queryParam("child", Child) })
					const { child, stage, path } = v(d, "d")
					return r
						.match(d, { child, stage, path })
						.where(r.not(l.Visit, { child, stage, path }))
						.find({ child, stage, path })
				})
			)
		case "shared": {
			const visits = query(Ledger).rule((r) => {
				const { child, stage, path } = v(l.Visit, "x")
				return r
					.match(l.Visit, { child, stage, path })
					.match(l.Plan, { stage, path })
					.find({ child, stage, path })
			})
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger)
						.rule((r) => {
							const { child, stage, path } = v(visits, "w")
							return r
								.match(visits, { child, stage, path })
								.where(Logic.eq(child, queryParam("child", Child)))
								.find({ child, stage, path })
						})
						.rule((r) => {
							const { child, stage } = v(l.Session, "s")
							const { path } = v(visits, "w")
							return r
								.match(l.Session, { child, stage })
								.match(visits, { child, stage, path })
								.where(Logic.eq(child, queryParam("child", Child)))
								.find({ child, stage, path: stage })
						})
				)
		}
		case "held": {
			const visits = query(Ledger).rule((r) => {
				const { child, stage, path } = v(l.Visit, "x")
				return r
					.match(l.Visit, { child, stage, path })
					.match(l.Plan, { stage, path })
					.find({ child, stage, path })
			})
			const sessions = query(Ledger).rule((r) => {
				const { child, stage } = v(l.Session, "s")
				return r
					.match(l.Session, { child, stage })
					.where(Logic.eq(child, queryParam("child", Child)))
					.find({ child, stage })
			})
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger)
						.rule((r) => {
							const { child, stage, path } = v(visits, "w")
							return r
								.match(visits, { child, stage, path })
								.where(Logic.eq(child, queryParam("child", Child)))
								.find({ child, stage, path })
						})
						.rule((r) => {
							const mine = sessions.bind({ child: queryParam("child", Child) })
							const { child, stage: begun } = v(mine, "s")
							const { stage, path } = v(visits, "w")
							return r
								.match(mine, { child, stage: begun })
								.match(visits, { child, stage, path })
								.find({ child, stage: begun, path })
						})
				)
		}
		case "unioned":
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger).rule((r) => {
						const e = either.bind({ child: queryParam("child", Child) })
						const { child, stage, path } = v(e, "e")
						return r
							.match(e, { child, stage, path })
							.match(l.Visit, { child, stage, path })
							.find({ child, stage, path })
					})
				)
		case "pooled":
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger)
						.rule((r) => {
							const { child, stage, path } = v(anyVisit, "a")
							return r
								.match(anyVisit, { child, stage, path })
								.where(Logic.eq(child, queryParam("child", Child)))
								.find({ child, stage, path })
						})
						.rule((r) => {
							const { child, stage } = v(l.Session, "s")
							const { path } = v(anyVisit, "a")
							return r
								.match(l.Session, { child, stage })
								.match(anyVisit, { child, stage, path })
								.where(Logic.eq(child, queryParam("child", Child)))
								.find({ child, stage, path: stage })
						})
				)
		case "delta":
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", (delta) =>
					query(Ledger).rule((r) => {
						const added = delta.added(l.Visit)
						const { child, stage, path } = v(added, "added")
						const { n } = v(l.Mark, "m")
						return r
							.match(added, { child, stage, path })
							.match(l.Mark, { child, stage, path, n })
							.find({ child, stage, path, n })
					})
				)
		case "ranked":
			return ChangeSet.empty(Ledger)
				.insert(l.Visit, due)
				.read("again", () =>
					query(Ledger).rule((r) => {
						const d = due.bind({ child: queryParam("child", Child) })
						const { child, stage, path } = v(d, "d")
						const last = lastVisit.bind({ child, stage })
						const { path: latest } = v(last, "last")
						return r
							.match(d, { child, stage, path })
							.match(last, { child, stage, path: latest })
							.find({ child, stage, path: latest })
					})
				)
	}
}

/**
 * The order a program states two holdings of one child in, each at a parameter of its own, `child` then `other` or
 * `other` then `child`: a filter's two conjuncts, each fixing the child of the shared query of every visit (twiceOf),
 * or a region's two sources, each a binding of the child's stages' paths (pairedOf).
 */
export type Twice = "child first" | "other first"

export const twiceGen: Gen<Twice> = element<Twice>(["child first", "other first"])

/**
 * A read-back of the shared query of every visit, Visit joined to its plan, at the rows a filter fixes the child of at
 * two parameters, `child` and `other`, in the order `order` states them: one conjunct `child = $child`, the other
 * `child = $other`, which hold together only where the two parameters are one value.
 */
const twiceOf = (order: Twice) => {
	const visits = query(Ledger).rule((r) => {
		const { child, stage, path } = v(l.Visit, "x")
		return r
			.match(l.Visit, { child, stage, path })
			.match(l.Plan, { stage, path })
			.find({ child, stage, path })
	})
	return ChangeSet.empty(Ledger)
		.insert(l.Visit, due)
		.read("again", () =>
			query(Ledger).rule((r) => {
				const { child, stage, path } = v(visits, "w")
				const [first, second] = [
					Logic.eq(child, queryParam("child", Child)),
					Logic.eq(child, queryParam("other", Child))
				]
				return r
					.match(visits, { child, stage, path })
					.where(Logic.and(order === "child first" ? [first, second] : [second, first]))
					.find({ child, stage, path })
			})
		)
}

/**
 * A read-back of Visit at the rows two bindings of the child's stages' paths, one at `child` and one at `other`, both
 * give, in the order `order` states them: each source holds the child at its own parameter, which hold together only
 * where the two parameters are one value.
 */
const pairedOf = (order: Twice) =>
	ChangeSet.empty(Ledger)
		.insert(l.Visit, due)
		.read("paired", () =>
			query(Ledger).rule((r) => {
				const a = due.bind({ child: queryParam("child", Child) })
				const b = due.bind({ child: queryParam("other", Child) })
				const { child, stage, path } = v(l.Visit, "x")
				const [first, second] = order === "child first" ? [a, b] : [b, a]
				return r
					.match(first, { child, stage, path })
					.match(second, { child, stage, path })
					.match(l.Visit, { child, stage, path })
					.find({ child, stage, path })
			})
		)

/** Every statement the paired program's flight may send, its sources in the order `order` states (pairedOf). */
export const pairedSent = (order: Twice): ReadonlyArray<Sent> =>
	sentOfChange(`paired, ${order}`, pairedOf(order))

/** Every statement the twice program's flight may send, its filter's conjuncts in the order `order` states (twiceOf). */
export const twiceSent = (order: Twice): ReadonlyArray<Sent> =>
	sentOfChange(`twice, ${order}`, twiceOf(order))

/** One statement a program's flight may send, in one form, and what fills each of its placeholders. */
interface Sent {
	readonly ast: SqlStatement
	readonly slots: ReadonlyArray<WriteParamSlot>
}

/**
 * Every statement a program's flight may send, in every form, as the borrow checker reads them
 * (program/isolation/member-facts.ts flightStatements): its write statements and its sent read-backs.
 */
export const sentOf = (program: Program): ReadonlyArray<Sent> =>
	sentOfChange(program, changeOf(program))

/** Every statement the flight of the change `change`, the program `name`, may send (sentOf). */
const sentOfChange = (
	name: string,
	change: Parameters<typeof changeSetDesc>[0]
): ReadonlyArray<Sent> => {
	const artifact = succeeded(
		compileWrite(
			checking(Ledger),
			defined(changeSetDesc(change), `the ${name} program's Description`),
			writeOver(succeeded(testArtifacts(Ledger, testCompile)))
		),
		`the ${name} program compiles`
	).artifact
	return [
		...Arr.map(artifact.statements, (s): Sent => ({ ast: s.ast, slots: s.spec.paramSlots })),
		...Arr.flatMap(artifact.readBacks, (r): ReadonlyArray<Sent> =>
			r.carried.kind === "sent"
				? [{ ast: r.carried.statement.ast, slots: r.carried.statement.spec.paramSlots }]
				: []
		)
	]
}

/** An expression through its casts and collations, which keep its value. */
const uncast = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e)

/** The conjuncts of a condition: its AND's arguments, each split again. */
const conjunctsOf = (e: Expr | undefined): ReadonlyArray<Expr> =>
	e === undefined ? [] : e.kind === "and" ? Arr.flatMap(e.args, (a) => conjunctsOf(a)) : [e]

/** The scalar parameter whose placeholder `e` is, through casts: none for any other expression. */
const paramOf = (e: Expr, slots: ReadonlyArray<WriteParamSlot>): string | undefined => {
	const u = uncast(e)
	if (u.kind !== "param") {
		return undefined
	}
	const slot = slots[u.slot.number - 1]
	return slot?.kind === "scalar" ? slot.param : undefined
}

/** Whether `e` is the placeholder of the parameter `child`, through casts. */
const childParam = (e: Expr, slots: ReadonlyArray<WriteParamSlot>): boolean =>
	paramOf(e, slots) === "child"

/**
 * A stored read of a unit relation a FROM source is, with the name its key column `child` has where the source stands:
 * the table itself under its alias; the derived table a lowering spells a scan with, `(SELECT a.c, ... FROM table AS
 * a) AS b(x, ...)`, its column at child's place; or a derived table renaming one, `(SELECT b.x, ... FROM <such> AS b)
 * AS c(y, ...)`, which the printer spells as the scan itself. None for any other source.
 */
const storedRead = (
	source: FromSource
): { readonly table: string; readonly alias: string; readonly child: string } | undefined => {
	if (source.kind === "table" && typeof source.table !== "string") {
		return unitTables.has(source.table.name)
			? { table: source.table.name, alias: source.alias, child: "child" }
			: undefined
	}
	if (source.kind !== "derived" || source.query.body.kind !== "core") {
		return undefined
	}
	const body = source.query.body
	const [inner, ...more] = body.from
	const read =
		scanOf(body) ??
		(inner !== undefined && more.length === 0 && inner.kind !== "joins" && body.where.length === 0
			? storedRead(inner)
			: undefined)
	if (read === undefined) {
		return undefined
	}
	const at = Arr.findFirstIndex(body.targets, (t) => {
		const e = t.expr
		return e.kind === "column" && e.table === read.alias && e.column === read.child
	})
	const child = Option.isSome(at) ? selectColumns(source.query)[at.value] : undefined
	return child === undefined ? undefined : { table: read.table, alias: source.alias, child }
}

/**
 * The unit relation a core scans, where it is a lowering's scan of one: `SELECT a.c, ... FROM table AS a`, no condition,
 * each target a column of the table, whose reader's core holds the conditions on its rows.
 */
const scanOf = (
	core: SelectCore
): { readonly table: string; readonly alias: string; readonly child: string } | undefined => {
	const [scan, ...more] = core.from
	return scan !== undefined &&
		more.length === 0 &&
		scan.kind === "table" &&
		typeof scan.table !== "string" &&
		unitTables.has(scan.table.name) &&
		core.where.length === 0 &&
		Arr.every(core.targets, (t) => t.expr.kind === "column" && t.expr.table === scan.alias)
		? { table: scan.table.name, alias: scan.alias, child: "child" }
		: undefined
}

/** Whether a core renames a stored read (storedRead): its reader's core holds the conditions on its rows. */
const renames = (core: SelectCore): boolean => {
	const [inner, ...more] = core.from
	return (
		inner !== undefined &&
		more.length === 0 &&
		inner.kind === "derived" &&
		core.where.length === 0 &&
		storedRead(inner) !== undefined &&
		Arr.every(core.targets, (t) => t.expr.kind === "column" && t.expr.table === inner.alias)
	)
}

/** Every FROM source a core reads, a join chain's each, with the conditions its joins state. */
const sourcesOf = (
	from: ReadonlyArray<FromItem>
): { readonly sources: ReadonlyArray<FromSource>; readonly on: ReadonlyArray<Expr> } => {
	const sources: Array<FromSource> = []
	const on: Array<Expr> = []
	for (const item of from) {
		if (item.kind === "joins") {
			sources.push(item.first)
			for (const step of item.steps) {
				sources.push(step.source)
				if (step.kind !== "cross") {
					on.push(step.on)
				}
			}
		} else {
			sources.push(item)
		}
	}
	return { sources, on }
}

type Derived = Extract<FromSource, { readonly kind: "derived" }>

/** Whether an OFFSET is none or the literal 0, which keeps every row. */
const keepsEveryRow = (offset: Offset): boolean =>
	offset.kind === "none" ||
	(offset.count.kind === "literal" &&
		offset.count.value.kind === "int" &&
		offset.count.value.value === 0n)

/**
 * The cores a query's rows come through, each row one core's: its body's core, such a query's, or each arm's of a UNION
 * every arm of which is such, through no LIMIT and no OFFSET but 0; none through an INTERSECT, an EXCEPT, a LIMIT or
 * another OFFSET, which keep or drop a row by others (the borrow checker's filtersThrough, program/isolation/extract.ts).
 */
const coresThrough = (q: OperandSelect): ReadonlyArray<SelectCore> | undefined =>
	q.limit.kind === "all" && keepsEveryRow(q.offset) ? bodyCores(q.body) : undefined

const bodyCores = (body: OperandBody): ReadonlyArray<SelectCore> | undefined => {
	switch (body.kind) {
		case "core":
			return [body]
		case "select":
			return coresThrough(body)
		case "setOp": {
			if (body.op !== "UNION" && body.op !== "UNION ALL") {
				return undefined
			}
			const arms = Arr.map(body.arms, (arm) => (arm.kind === "core" ? [arm] : coresThrough(arm)))
			return Arr.every(arms, (a) => a !== undefined) ? Arr.flatten(arms) : undefined
		}
	}
}

/**
 * Whether a core keeps each row of its sources its conditions keep as one row of its own, or as one with every other of
 * the same values (DISTINCT): no GROUP BY, HAVING or DISTINCT ON, and each target a column, a placeholder or a literal
 * through casts, so a condition over its rows is a condition over its sources' (the borrow checker's coreFiltered,
 * narrowed to targets that compute nothing).
 */
const keepsRows = (core: SelectCore): boolean =>
	core.groupBy.length === 0 &&
	core.having.length === 0 &&
	typeof core.distinct === "boolean" &&
	Arr.every(core.targets, (t) => {
		const u = uncast(t.expr)
		return u.kind === "column" || u.kind === "param" || u.kind === "literal"
	})

/** The conditions a core states of the sources it joins inner or crosswise: its WHERE's and each inner join's ON's. */
const innerConditionsOf = (core: SelectCore): ReadonlyArray<Expr> => [
	...Arr.flatMap(core.where, conjunctsOf),
	...Arr.flatMap(core.from, (item) =>
		item.kind === "joins"
			? Arr.flatMap(item.steps, (s) => (s.kind === "on" ? conjunctsOf(s.on) : []))
			: []
	)
]

/**
 * The equalities of `conditions` over a derived table's columns, carried into one core its rows come through
 * (coresThrough, keepsRows): each `x = y` exactly one side of which is a column of the derived table whose target at
 * its place in `core` is a column through casts, that side read as that column and the other kept, as the borrow checker
 * keys a read (program/isolation/extract.ts pushedInto).
 */
const carriedInto = (
	source: Derived,
	core: SelectCore,
	conditions: ReadonlyArray<Expr>
): ReadonlyArray<Expr> => {
	if (!keepsRows(core)) {
		return []
	}
	const names = selectColumns(source.query)
	const lineage = (e: Expr): Expr | undefined => {
		if (e.kind !== "column" || e.table !== source.alias) {
			return undefined
		}
		const target: Target | undefined = core.targets[names.indexOf(e.column)]
		const value = target === undefined ? undefined : uncast(target.expr)
		return value?.kind === "column" ? value : undefined
	}
	return Arr.flatMap(conditions, (c): ReadonlyArray<Expr> => {
		if (c.kind !== "binary" || c.op !== "=") {
			return []
		}
		const left = lineage(c.left)
		const right = lineage(c.right)
		if (left !== undefined && right === undefined) {
			return [{ ...c, left }]
		}
		return right !== undefined && left === undefined ? [{ ...c, right }] : []
	})
}

/**
 * The conditions each core of a statement is read under beyond its own: those of the core a derived table stands in,
 * its own and those carried into it, carried into each core the derived table's rows come through (carriedInto), level
 * by level, a UNION's every arm among them, as the borrow checker keys each read beneath a filter; none into a core
 * read from more than one place, beneath a LEFT JOIN, or anywhere but a FROM list.
 */
const carriedOf = (statement: SqlStatement): ((core: SelectCore) => ReadonlyArray<Expr>) => {
	const readers = new Map<
		SelectCore,
		Array<{ readonly reader: SelectCore; readonly source: Derived }>
	>()
	transformStatement(statement, {
		...identityHooks,
		core: (core, original) => {
			const joined = Arr.flatMap(original.from, (item): ReadonlyArray<FromSource> =>
				item.kind === "joins"
					? [item.first, ...Arr.flatMap(item.steps, (s) => (s.kind === "left" ? [] : [s.source]))]
					: [item]
			)
			for (const source of joined) {
				if (source.kind === "derived") {
					for (const inner of coresThrough(source.query) ?? []) {
						readers.getOrInsertComputed(inner, () => []).push({ reader: original, source })
					}
				}
			}
			return core
		}
	})
	const known = new Map<SelectCore, ReadonlyArray<Expr>>()
	const carried = (core: SelectCore): ReadonlyArray<Expr> => {
		const found = known.get(core)
		if (found !== undefined) {
			return found
		}
		const [one, ...more] = readers.get(core) ?? []
		const out =
			one === undefined || more.length > 0
				? []
				: carriedInto(one.source, core, [...innerConditionsOf(one.reader), ...carried(one.reader)])
		known.set(core, out)
		return out
	}
	return carried
}

/**
 * The stored reads of a unit relation in `core` whose key `child` no condition of the core, its own or one its reader
 * carries into it (carriedOf), equates with the parameter `child` where it stands: each a description of the read. A
 * write's probe binds its key in its own `by`.
 */
const unboundIn = (
	core: SelectCore,
	slots: ReadonlyArray<WriteParamSlot>,
	carried: ReadonlyArray<Expr>
): ReadonlyArray<string> => {
	if (scanOf(core) !== undefined || renames(core)) {
		return []
	}
	const { sources, on } = sourcesOf(core.from)
	const conditions = [
		...Arr.flatMap(core.where, conjunctsOf),
		...Arr.flatMap(on, (c) => conjunctsOf(c)),
		...carried
	]
	return Arr.flatMap(sources, (source) => {
		if (source.kind === "probe") {
			const by = Arr.findFirst(
				source.by.columns,
				(c) => c.key.kind === "column" && c.key.column === "child"
			).pipe(Option.getOrUndefined)
			return unitTables.has(source.table.name) && (by === undefined || !childParam(by.value, slots))
				? [
						`a probe of ${source.table.name} at ${by === undefined ? "no child" : "a child no parameter spells"}`
					]
				: []
		}
		const read = storedRead(source)
		if (read === undefined) {
			return []
		}
		const bound = Arr.some(conditions, (c) => {
			if (c.kind !== "binary" || c.op !== "=") {
				return false
			}
			const at = (x: Expr, y: Expr): boolean => {
				const u = uncast(x)
				return (
					u.kind === "column" &&
					u.table === read.alias &&
					u.column === read.child &&
					childParam(y, slots)
				)
			}
			return at(c.left, c.right) || at(c.right, c.left)
		})
		return bound
			? []
			: [`a read of ${read.table} whose child no condition of its core spells as the parameter`]
	})
}

/** What a name a query reads its rows from is defined as: a CTE's or a derived table's query and its column names. */
type Defined = ReadonlyMap<
	string,
	{ readonly query: OperandSelect; readonly columns: ReadonlyArray<string> }
>

/** The CTEs of a WITH, each a query, by name, over `outer`. */
const withDefined = (w: With, outer: Defined): Defined => {
	const out = new Map(outer)
	for (const cte of ctesOfWith(w)) {
		if (cte.query.kind === "select") {
			out.set(cte.name, { query: cte.query, columns: selectColumns(cte.query) })
		}
	}
	return out
}

/** Whether the `at`-th target of every arm of `body` carries the parameter `child` (carries). */
const bodyCarries = (
	body: OperandBody,
	at: number,
	defined: Defined,
	slots: ReadonlyArray<WriteParamSlot>
): boolean => {
	switch (body.kind) {
		case "core": {
			const target: Target | undefined = body.targets[at]
			const scope = new Map(defined)
			for (const source of sourcesOf(body.from).sources) {
				if (source.kind === "derived") {
					scope.set(source.alias, { query: source.query, columns: selectColumns(source.query) })
				} else if (source.kind === "cte") {
					const d = defined.get(source.name)
					if (d !== undefined) {
						scope.set(sourceQualifier(source), d)
					}
				}
			}
			return target !== undefined && carries(target.expr, scope, slots)
		}
		case "setOp":
			return Arr.every(body.arms, (arm) =>
				arm.kind === "core"
					? bodyCarries(arm, at, defined, slots)
					: bodyCarries(arm.body, at, withDefined(arm.with, defined), slots)
			)
		case "select":
			return bodyCarries(body.body, at, withDefined(body.with, defined), slots)
	}
}

/**
 * Whether `e` carries the parameter `child`: it is the placeholder, through casts, or a column of a CTE or derived table
 * in `defined` whose query's target at that column carries it in every arm, as the borrow checker follows an INSERT's
 * values to an arbitration through its own CTEs.
 */
const carries = (e: Expr, defined: Defined, slots: ReadonlyArray<WriteParamSlot>): boolean => {
	const u = uncast(e)
	if (childParam(u, slots)) {
		return true
	}
	if (u.kind !== "column" || u.table === undefined) {
		return false
	}
	const d = defined.get(u.table)
	const at = d === undefined ? -1 : d.columns.indexOf(u.column)
	return (
		d !== undefined &&
		at >= 0 &&
		bodyCarries(d.query.body, at, withDefined(d.query.with, defined), slots)
	)
}

/**
 * Every place a statement reads or writes a unit relation without the parameter `child` at its key (the oracle): each
 * stored read whose core spells no `child = $child`, of its own or carried into it from the core above (unboundIn), and
 * each INSERT into one with ON CONFLICT whose child value carries no parameter (carries).
 */
export const unboundOf = (sent: Sent): ReadonlyArray<string> => {
	const found: Array<string> = []
	const carried = carriedOf(sent.ast)
	transformStatement(sent.ast, {
		...identityHooks,
		core: (core, original) => {
			for (const read of unboundIn(original, sent.slots, carried(original))) {
				found.push(read)
			}
			return core
		}
	})
	const inserts = (statement: SqlStatement, outer: Defined): void => {
		if (statement.kind !== "insert" && statement.kind !== "select") {
			return
		}
		const defined = withDefined(statement.with, outer)
		for (const cte of ctesOfWith(statement.with)) {
			if (cte.query.kind === "insert") {
				inserts(cte.query, defined)
			}
		}
		if (statement.kind !== "insert" || statement.onConflict.kind === "none") {
			return
		}
		const table = statement.table
		const name = typeof table === "string" ? undefined : table.name
		const at = statement.columns.indexOf("child")
		if (
			name === undefined ||
			!unitTables.has(name) ||
			at < 0 ||
			statement.source.kind !== "query"
		) {
			return
		}
		const query = statement.source.query
		if (!bodyCarries(query.body, at, withDefined(query.with, defined), sent.slots)) {
			found.push(`an arbitration of ${name} whose child carries no parameter`)
		}
	}
	inserts(sent.ast, new Map())
	return found
}

/**
 * The parameters each stored read of a unit relation in `core` is read at its child by, but where the core is a
 * lowering's scan or its renaming (scanOf, renames): each stored read with each parameter a condition of the core's own
 * equates its child with, `visit at other`. The restriction the constant-column pass adds stands so in the core reading
 * the relation (propagate.restrict).
 */
const childReadsIn = (
	core: SelectCore,
	slots: ReadonlyArray<WriteParamSlot>
): ReadonlyArray<string> => {
	if (scanOf(core) !== undefined || renames(core)) {
		return []
	}
	const { sources, on } = sourcesOf(core.from)
	const conditions = [
		...Arr.flatMap(core.where, conjunctsOf),
		...Arr.flatMap(on, (c) => conjunctsOf(c))
	]
	return Arr.flatMap(sources, (source) => {
		const read = storedRead(source)
		if (read === undefined) {
			return []
		}
		const at = (x: Expr, y: Expr): ReadonlyArray<string> => {
			const u = uncast(x)
			const param = paramOf(y, slots)
			return u.kind === "column" &&
				u.table === read.alias &&
				u.column === read.child &&
				param !== undefined
				? [`${read.table} at ${param}`]
				: []
		}
		return Arr.flatMap(conditions, (c) =>
			c.kind === "binary" && c.op === "=" ? [...at(c.left, c.right), ...at(c.right, c.left)] : []
		)
	})
}

/** The parameters every stored read of a unit relation in a statement is read at its child by (childReadsIn), in order. */
export const childReadsOf = (sent: Sent): ReadonlyArray<string> => {
	const found: Array<ReadonlyArray<string>> = []
	transformStatement(sent.ast, {
		...identityHooks,
		core: (core, original) => {
			found.push(childReadsIn(original, sent.slots))
			return core
		}
	})
	return Arr.sort(Arr.flatten(found), Order.String)
}

/**
 * The parameters the columns of a statement's cores deliver in their place, in order: each target a placeholder is,
 * through casts, with the parameter that fills it, `child as other`. The substitution the constant-column pass makes
 * stands so where a reference read a column its node holds at a parameter (propagate.substitute).
 */
export const deliveredParamsOf = (sent: Sent): ReadonlyArray<string> => {
	const found: Array<ReadonlyArray<string>> = []
	transformStatement(sent.ast, {
		...identityHooks,
		core: (core, original) => {
			found.push(
				Arr.flatMap(original.targets, (t) => {
					const param = paramOf(t.expr, sent.slots)
					return param === undefined
						? []
						: [`${t.name.kind === "as" ? t.name.alias : "a column"} as ${param}`]
				})
			)
			return core
		}
	})
	return Arr.sort(Arr.flatten(found), Order.String)
}
