import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	bodyPositionNames,
	type Cte,
	type CteBody,
	type DrivenColumn,
	type Expr,
	type FromSource,
	isVolatileCall,
	type OperandBody,
	type OperandSelect,
	overRowsOf,
	type PlBlock,
	returnsSet,
	type Select,
	type SelectBody,
	type SelectCore,
	type SetArm,
	type SetCore,
	type SetOperand,
	type SetOperation,
	type SqlStatement,
	type Target,
	targetColumnName,
	type With
} from "#compiler/sql/ast.ts"
import { blockReads, type ReadOwner, statementReads } from "#compiler/sql/scope.ts"
import {
	type AstHooks,
	holdsPlaceholder,
	identityHooks,
	inertVisitor,
	Transform,
	visitExpr,
	visitLevelExpr
} from "#compiler/sql/transform.ts"

/**
 * Print narrow: a statement's text states a column of a derived table, a CTE or a probe only where a reference reads it.
 *
 * PostgreSQL parses, analyzes and plans every target a query states, read or not: each is a TargetEntry the parser
 * builds (parse_target.c transformTargetList), the rewriter and the planner copy and walk, and a subquery's unread one
 * is dropped only late, if at all (prepjointree.c remove_useless_result_rtes keeps a derived table's targets; a CTE's
 * are planned whole). A lowering builds a statement stage by stage, each stage carrying every column its builder might
 * read, so a column read at one stage is carried through every stage before it: a write's probe of a family member's
 * facts carried every field through four levels to a refusal that reads its key. So the printer prints each listed
 * relation with exactly the columns its references read, the scope check's binding of each reference deciding which
 * (sql/scope.ts statementReads), and a column no reference reads is never stated.
 *
 * A column is dropped only where its absence changes no row the relation delivers (`droppableAt`): a target of a core
 * that deduplicates by none of them (no DISTINCT) and counts its rows by none of them (no aggregate of no GROUP BY),
 * that calls no VOLATILE function, reads no context source, returns no set at its own level and holds no placeholder,
 * since a placeholder no text reads leaves its unit's block of placeholders broken (write/program/single.ts cutTexts);
 * a UNION ALL's column where every arm's target at its place is droppable, the arms kept aligned, never another set
 * operation's, whose rows its every column decides, nor one its own ORDER BY names; a probe's column; and a
 * data-modifying CTE's RETURNING target. Each relation keeps at least one column where a reference reads it, so its
 * rows stay rows; a data-modifying CTE no reference reads returns nothing. A recursive WITH's CTEs keep their columns:
 * each arm reads its own.
 *
 * Dropping a column drops the reads its target made, so a relation it read may lose a read in turn: narrowing repeats
 * until a round drops nothing, each round one walk of the statement and one rewrite, at most one round for each level
 * of nesting. A listed relation stating a column no reference reads, where it could drop it, is an internal compiler
 * error (assertNarrowed), the invariant every printed statement is held to beside print once's and pull-up's
 * (sql/print-once.ts printedOnce).
 */

type Reads = ReadonlyMap<ReadOwner, ReadonlySet<string>>

const none: ReadonlySet<string> = new Set()

/**
 * Whether a target's absence changes no row its core delivers: it holds no placeholder, calls no VOLATILE function and
 * reads no context source at any level, and returns no set at its own.
 */
const droppable = (e: Expr): boolean => {
	if (holdsPlaceholder(e)) {
		return false
	}
	let kept = false
	visitExpr(e, {
		...inertVisitor,
		expr: (x) => {
			kept ||= isVolatileCall(x)
		},
		fromItem: (item) => {
			kept ||= item.kind === "context"
		}
	})
	visitLevelExpr(e, (x) => {
		kept ||= returnsSet(x)
	})
	return !kept
}

/** Whether a core counts its rows by its targets: an aggregate at its own level, or a HAVING, under no GROUP BY. */
const aggregatesAll = (core: SelectCore): boolean => {
	if (core.groupBy.length > 0) {
		return false
	}
	if (core.having !== undefined) {
		return true
	}
	let found = false
	for (const t of core.targets) {
		visitLevelExpr(t.expr, (x) => {
			found ||= overRowsOf(x) === "aggregate"
		})
	}
	return found
}

/** The outputs a query's ORDER BY names unqualified: a set operation's, each an output it keeps. */
const orderedOutputs = (q: OperandSelect): ReadonlySet<string> =>
	new Set(
		q.body.kind === "core"
			? []
			: q.orderBy.flatMap((o) =>
					o.expr.kind === "column" && o.expr.table === undefined ? [o.expr.column] : []
				)
	)

/** Whether a body's output at place `at` is droppable (the module header), in every arm that delivers it. */
const droppableAt = (body: OperandBody, at: number): boolean => {
	switch (body.kind) {
		case "core": {
			const t = body.targets[at]
			return body.distinct === false && !aggregatesAll(body) && t !== undefined && droppable(t.expr)
		}
		case "setOp":
			return body.op === "UNION ALL" && body.arms.every((arm) => droppableAt(arm, at))
		case "select": {
			const name = bodyPositionNames(body.body)[at]
			return droppableAt(body.body, at) && (name === undefined || !orderedOutputs(body).has(name))
		}
	}
}

/** `targets` but those at the places `drop` holds. */
const keptTargets = (targets: ReadonlyArray<Target>, drop: ReadonlySet<number>): Array<Target> =>
	targets.filter((_, at) => !drop.has(at))

/** A DISTINCT core's columns are every one its rows are deduplicated by: `droppableAt` drops none of them. */
const distinctKept = (): never =>
	defect("print narrow drops no column of a DISTINCT core, whose rows each of them decides")

const narrowedSetCore = (c: SetCore, drop: ReadonlySet<number>): SetCore =>
	c.distinct !== false ? distinctKept() : { ...c, targets: keptTargets(c.targets, drop) }

const narrowedCore = (c: SelectCore, drop: ReadonlySet<number>): SelectCore =>
	c.distinct !== false ? distinctKept() : { ...c, targets: keptTargets(c.targets, drop) }

const narrowedOperand = (a: SetOperand, drop: ReadonlySet<number>): SetOperand =>
	a.kind === "core" ? narrowedCore(a, drop) : narrowedQuery(a, drop)

const narrowedArm = (a: SetArm, drop: ReadonlySet<number>): SetArm =>
	a.kind === "core" ? narrowedSetCore(a, drop) : narrowedSet(a, drop)

/** A set operation without the places `drop` holds, in every arm: only a UNION ALL's are ever dropped. */
const narrowedSetOp = (s: SetOperation, drop: ReadonlySet<number>): SetOperation => {
	if (s.op !== "UNION ALL") {
		return s
	}
	switch (s.rows) {
		case "disjoint":
		case "certified": {
			const [a0, a1, ...rest] = s.arms
			return {
				...s,
				arms: [
					narrowedArm(a0, drop),
					narrowedArm(a1, drop),
					...rest.map((a) => narrowedArm(a, drop))
				]
			}
		}
		case "oneRow":
		case "operand": {
			const [a0, a1, ...rest] = s.arms
			return {
				...s,
				rows: s.rows,
				arms: [
					narrowedOperand(a0, drop),
					narrowedOperand(a1, drop),
					...rest.map((a) => narrowedOperand(a, drop))
				]
			}
		}
	}
}

const narrowedSetBody = (b: SelectBody, drop: ReadonlySet<number>): SelectBody => {
	switch (b.kind) {
		case "core":
			return narrowedSetCore(b, drop)
		case "setOp": {
			const out = narrowedSetOp(b, drop)
			return out.op === "UNION ALL" && out.rows === "operand"
				? defect("a set operation narrowed keeps its rows")
				: out
		}
		case "select":
			return narrowedSet(b, drop)
	}
}

const narrowedBody = (b: OperandBody, drop: ReadonlySet<number>): OperandBody => {
	switch (b.kind) {
		case "core":
			return narrowedCore(b, drop)
		case "setOp":
			return narrowedSetOp(b, drop)
		case "select":
			return narrowedQuery(b, drop)
	}
}

const narrowedSet = (q: Select, drop: ReadonlySet<number>): Select => ({
	...q,
	body: narrowedSetBody(q.body, drop)
})

const narrowedQuery = (q: OperandSelect, drop: ReadonlySet<number>): OperandSelect => ({
	...q,
	body: narrowedBody(q.body, drop)
})

/**
 * The places of a relation's columns `names` to drop (the module header): each no reference reads (`read`) where
 * `droppableHere` admits it, but one where every column would go, so its rows stay rows.
 */
const placesToDrop = (
	names: ReadonlyArray<string | undefined>,
	read: ReadonlySet<string>,
	droppableHere: (at: number) => boolean
): ReadonlySet<number> => {
	const drop = new Set<number>()
	for (const [at, name] of names.entries()) {
		if (name !== undefined && !read.has(name) && droppableHere(at)) {
			drop.add(at)
		}
	}
	if (drop.size === names.length && names.length > 0) {
		drop.delete(0)
	}
	return drop
}

/** A listed relation's query with only the columns its references read (`placesToDrop`), the query itself where none goes. */
const narrowedListed = (q: OperandSelect, read: ReadonlySet<string>): OperandSelect => {
	const ordered = orderedOutputs(q)
	const drop = placesToDrop(bodyPositionNames(q.body), new Set([...read, ...ordered]), (at) =>
		droppableAt(q.body, at)
	)
	return drop.size === 0 ? q : narrowedQuery(q, drop)
}

/** A probe's columns its references read (`placesToDrop`), the probe itself where none goes. */
const narrowedProbe = (
	probe: Extract<FromSource, { readonly kind: "probe" }>,
	read: ReadonlySet<string>
): FromSource => {
	const drop = placesToDrop(
		probe.columns.map((c) => c.as),
		read,
		() => true
	)
	if (drop.size === 0) {
		return probe
	}
	const columns: Array<DrivenColumn> = probe.columns.filter((_, at) => !drop.has(at))
	return isNonEmpty(columns) ? { ...probe, columns } : defect("a probe narrowed keeps a column")
}

/**
 * A CTE with only the columns its references read: a query's (`narrowedListed`), or a data-modifying statement's
 * RETURNING targets, none where no reference reads the CTE (`read` undefined).
 */
const narrowedCte = (c: Cte, read: ReadonlySet<string> | undefined): Cte => {
	const body: CteBody = c.query
	if (body.kind === "select") {
		const query = narrowedListed(body, read ?? none)
		return query === body ? c : { ...c, query }
	}
	const returning = body.returning
	const drop =
		read === undefined
			? new Set(returning.keys())
			: placesToDrop(returning.map(targetColumnName), read, (at) => {
					const t = returning[at]
					return t !== undefined && droppable(t.expr)
				})
	if (drop.size === 0) {
		return c
	}
	return { ...c, query: { ...body, returning: keptTargets(returning, drop) } }
}

/** The hooks of one round of print narrow over a statement whose references read `reads` (the module header). */
const narrowHooks = (reads: Reads): AstHooks => ({
	...identityHooks,
	fromSource: (source, original) => {
		if (source.kind === "derived" && original.kind === "derived") {
			const query = narrowedListed(source.query, reads.get(original) ?? none)
			return query === source.query ? source : { ...source, query }
		}
		if (source.kind === "probe" && original.kind === "probe") {
			return narrowedProbe(source, reads.get(original) ?? none)
		}
		return source
	},
	with: (w: With, original: With): With => {
		if (w.recursive) {
			return w
		}
		const ctes = mapNonEmpty(w.ctes, (c, at) =>
			narrowedCte(c, reads.get(defined(original.ctes[at], "a WITH rebuilt keeps its CTEs")))
		)
		return ctes.every((c, at) => c === w.ctes[at]) ? w : { ...w, ctes }
	}
})

/** `subject` narrowed until a round drops nothing (the module header), each round reading it afresh by `readsOf`. */
const narrowedFully = <S>(
	subject: S,
	readsOf: (s: S) => Reads,
	rewrite: (s: S, hooks: AstHooks) => S
): S => {
	let current = subject
	for (;;) {
		const next = rewrite(current, narrowHooks(readsOf(current)))
		if (next === current) {
			return current
		}
		current = next
	}
}

/** A statement printed narrow (the module header). */
export const narrowedStatement = (statement: SqlStatement): SqlStatement =>
	narrowedFully(statement, statementReads, (s, hooks) => new Transform(hooks).statement(s))

/** A PL/pgSQL block printed narrow (the module header). */
export const narrowedBlock = (block: PlBlock): PlBlock =>
	narrowedFully(block, blockReads, (b, hooks) => new Transform(hooks).plBlock(b))

/**
 * The invariant every printed statement is held to: no listed relation of it states a column no reference reads where
 * print narrow drops it. A statement that breaks it is a defect of the printer, never a property of its lowering.
 */
export const assertNarrowed = (statement: SqlStatement): void => {
	if (
		narrowHooksChange(
			statementReads(statement),
			(hooks) => new Transform(hooks).statement(statement),
			statement
		)
	) {
		defect(
			"print narrow: a derived table, a CTE or a probe states a column no reference reads, which the printer drops (sql/narrow.ts)"
		)
	}
}

/** assertNarrowed of a PL/pgSQL block. */
export const assertBlockNarrowed = (block: PlBlock): void => {
	if (narrowHooksChange(blockReads(block), (hooks) => new Transform(hooks).plBlock(block), block)) {
		defect(
			"print narrow: a derived table, a CTE or a probe of a PL/pgSQL block states a column no reference reads, which the printer drops (sql/narrow.ts)"
		)
	}
}

/** Whether one round of print narrow over `reads` rewrites `subject`. */
const narrowHooksChange = <S>(reads: Reads, rewrite: (hooks: AstHooks) => S, subject: S): boolean =>
	rewrite(narrowHooks(reads)) !== subject
