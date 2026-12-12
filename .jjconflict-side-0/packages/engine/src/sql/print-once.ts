import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type {
	Cte,
	Dml,
	Expr,
	FromItem,
	FromSource,
	OperandSelect,
	PlBlock,
	PlFunction,
	SqlStatement,
	With,
	WithClause
} from "#compiler/sql/ast.ts"
import { clauseFree, presentItems } from "#compiler/sql/ast.ts"
import {
	assertBlockNarrowed,
	assertNarrowed,
	narrowedBlock,
	narrowedStatement
} from "#compiler/sql/narrow.ts"
import {
	assertBlockPulledUp,
	assertPulledUp,
	pulledUpBlock,
	pulledUpStatement,
	simpleCore
} from "#compiler/sql/pull-up.ts"
import { assertScoped } from "#compiler/sql/scope.ts"
import {
	type AstHooks,
	callsVolatile,
	identityHooks,
	inertVisitor,
	Transform,
	transformQuery,
	transformStatement,
	visitDml,
	visitSelect
} from "#compiler/sql/transform.ts"

/**
 * Print once: a statement's text states a CTE only where PostgreSQL plans it as one.
 *
 * PostgreSQL inlines a CTE that its query reads exactly once, that is not MATERIALIZED, not recursive, writes nothing
 * and calls no VOLATILE function, and one marked NOT MATERIALIZED so at every reference however many read it
 * (subselect.c SS_process_ctes, CTEMaterializeNever), and it inlines each such CTE by a walk of the whole
 * statement (inline_cte, inline_cte_walker): k inlined CTEs cost k walks, O(k * size), which in a megabyte statement of
 * hundreds of single-use CTEs was the larger part of its planning (lane PLANSIZE: 38-62% of a read's, 16-28% of a
 * write's). So the printer prints every such CTE in place, as the derived table PostgreSQL's inlining makes of it,
 * `(<its query>) AS "<the reference's alias>"(<its columns>)`, and PostgreSQL meets no CTE to inline: the same query,
 * the same plan, planned at O(size).
 *
 * A lowering names a sub-result by a CTE where it reads it; whether that CTE is printed as one is decided here alone,
 * by the one fact that decides it, how many references the statement holds to it after every rewrite of the statement
 * (write/program/slot-carriers.ts), and its marking. A CTE read by two references or more that is not marked NOT
 * MATERIALIZED, a MATERIALIZED one, a recursive WITH's, a data-modifying one and one whose query calls a VOLATILE
 * function (sql/ast.ts QualifiedFunctionRef and builtinFunctions volatility; a context source calls the refusal
 * function) stays a CTE, as PostgreSQL keeps it. A NOT MATERIALIZED one read twice is printed at both references, each
 * a derived table of its own, as PostgreSQL inlines it: printed as a CTE, the plan its binding carried named it a level
 * PostgreSQL never plans (test/pg/lower-shapes/read-once's classifications, inlined at the two reads of the terms).
 *
 * A CTE PostgreSQL would inline that is still printed as one is an internal compiler error (assertPrintedOnce), the
 * invariant every statement is held to before it is printed (sql/print.ts printStatement).
 */

/** Where a reference to a CTE of a statement's own WITH stands: inside one of its CTEs, by place, or in its body. */
export type ReferenceSite =
	| { readonly kind: "cte"; readonly at: number }
	| { readonly kind: "body" }

/** Whether a CTE read by `references` references is printed in place (the module header). */
const printableInPlace = (cte: Cte, references: number): boolean =>
	(cte.materialized === "NOT MATERIALIZED"
		? references >= 1
		: references === 1 && cte.materialized === "planner") &&
	cte.query.kind === "select" &&
	!callsVolatile(cte.query)

/** A statement holding a WITH of its own: a query, or a data-modifying statement. */
type Holder = OperandSelect | Exclude<Dml, { readonly kind: "select" }>

/** Every FROM item of `holder`, its own WITH's CTEs and every sub-query included. */
const visitItems = (holder: Holder, fromItem: (item: FromItem) => void): void => {
	if (holder.kind === "select") {
		visitSelect(holder, { ...inertVisitor, fromItem })
	} else {
		visitDml(holder, { ...inertVisitor, fromItem })
	}
}

/**
 * How many references `holder` holds to each CTE of its own WITH `w`: a CTE reference's (FromSource `cte`), a met rows
 * source's to its proposed rows and its insert, and an enclosing source's. A CTE that a met rows or an enclosing source
 * reads is printed by name there, so it is never printed in place, however many references read it (`pinned`).
 */
const referencesOf = (
	holder: Holder,
	w: WithClause
): { readonly counts: ReadonlyMap<string, number>; readonly pinned: ReadonlySet<string> } => {
	const counts = new Map<string, number>(w.ctes.map((c) => [c.name, 0]))
	const pinned = new Set<string>()
	const read = (name: string, byName: boolean): void => {
		const n = counts.get(name)
		if (n !== undefined) {
			counts.set(name, n + 1)
			if (byName) {
				pinned.add(name)
			}
		}
	}
	visitItems(holder, (item) => {
		if (item.kind === "cte") {
			read(item.name, false)
		} else if (item.kind === "enclosing") {
			read(item.name, true)
		}
	})
	return { counts, pinned }
}

/** The CTEs of `holder`'s own WITH printed in place, by name (printableInPlace), none in a recursive WITH. */
const inPlaceCtes = (holder: Holder, w: WithClause): ReadonlyMap<string, Cte> => {
	if (w.recursive) {
		return new Map()
	}
	const { counts, pinned } = referencesOf(holder, w)
	return new Map(
		w.ctes
			.filter((c) => !pinned.has(c.name) && printableInPlace(c, counts.get(c.name) ?? 0))
			.map((c) => [c.name, c])
	)
}

/**
 * The hooks that print each CTE of `chosen` at each of its references: the derived table of its query, the references
 * that query makes to others of `chosen` printed in place in it too, under the reference's alias, or its name where the
 * reference has none, and its columns. A NOT MATERIALIZED CTE read twice is printed at its second reference as a copy
 * of its own, as PostgreSQL's inlining copies it (subselect.c inline_cte), so each place is a read of its own that the
 * binding binds apart, never one subtree printed twice (sql/scope.ts, Law 3).
 */
const inPlaceHooks = (chosen: ReadonlyMap<string, Cte>): AstHooks => {
	/** The CTEs printed in place at a reference so far, a later reference of each printed as a copy of its own. */
	const printed = new Set<string>()
	const hooks: AstHooks = {
		...identityHooks,
		replaceSource: (source: FromSource): FromSource | undefined => {
			if (source.kind !== "cte") {
				return undefined
			}
			const cte = chosen.get(source.name)
			if (cte?.query.kind !== "select") {
				return undefined
			}
			const query = printed.has(cte.name) ? structuredClone(cte.query) : cte.query
			printed.add(cte.name)
			return {
				kind: "derived",
				query: transformQuery(query, hooks),
				alias: source.alias.kind === "as" ? source.alias.alias : cte.name,
				lateral: false
			}
		}
	}
	return hooks
}

/** `w` without the CTEs of `chosen`: none, where it held no other. */
const withoutChosen = (w: WithClause, chosen: ReadonlyMap<string, Cte>): With => {
	const kept = w.ctes.filter((c) => !chosen.has(c.name))
	return isNonEmpty(kept) ? { ...w, ctes: kept } : { kind: "none" }
}

/** A query whose own WITH holds no CTE printed in place: each printed at its reference. */
const queryPrintedOnce = (query: OperandSelect): OperandSelect => {
	const w = query.with
	if (w.kind === "none") {
		return query
	}
	const chosen = inPlaceCtes(query, w)
	return chosen.size === 0
		? query
		: transformQuery({ ...query, with: withoutChosen(w, chosen) }, inPlaceHooks(chosen))
}

/**
 * The statement as it is printed (the module header): every CTE PostgreSQL would inline printed in place, its
 * sub-queries' first, then its own WITH's, a data-modifying statement's among them, and then every simple sub-query of
 * a FROM list flattened into its reader, as PostgreSQL pulls it up (sql/pull-up.ts), an inlined CTE among them. The
 * statement as the lowering built it is held to the scope every name it reads is bound in (sql/scope.ts assertScoped),
 * since scope is the lowering's meaning and an escape a flatten happened to remove is still the lowering's defect,
 * visible the day its sub-query is not flattenable; the printed statement to assertPrintedOnce and assertPulledUp,
 * inlining and the flatten keeping every name in its scope. A PL/pgSQL function is its printed form (printedFunction),
 * made once. A statement every step left as it is, a printed one bound again among them (sql/bind.ts, which binds the
 * printed form, then sql/print.ts commandsOf, which prints the bound one), is held to both invariants by those steps
 * themselves: each query's CTEs were counted and none chosen (queryPrintedOnce, dmlPrintedOnce), and each core's FROM
 * list read and no sub-query flattened (sql/pull-up.ts pullUpHooks), over the same statement, its facts and its
 * clauses, which is all either assertion reads; so they are read again only of a statement the printer changed.
 */
export const printedOnce = (statement: SqlStatement): SqlStatement => {
	if (statement.kind === "createFunction" && statement.language === "plpgsql") {
		return printedFunction(statement)
	}
	const known = printedStatements.get(statement)
	if (known !== undefined) {
		return known
	}
	assertScoped(statement)
	const printed = printedForm(statement)
	if (printed !== statement) {
		assertPrintedOnce(printed)
		assertPulledUp(printed)
		assertNarrowed(printed)
	}
	printedStatements.set(statement, printed)
	return printed
}

/**
 * A statement printed narrow (sql/narrow.ts), once and pulled up, round after round until a round changes nothing: each
 * law's rewrite may leave work for another, a column dropped leaving a sub-query simple or a CTE read once, and a
 * sub-query flattened or a CTE printed in place leaving a column its reader no longer reads. Each round only removes,
 * so the rounds end.
 */
const printedForm = (statement: SqlStatement): SqlStatement => {
	let current = statement
	for (;;) {
		const nested = transformStatement(narrowedStatement(current), {
			...identityHooks,
			select: queryPrintedOnce
		})
		const next = pulledUpStatement(isDmlWithWith(nested) ? dmlPrintedOnce(nested) : nested)
		if (next === current) {
			return current
		}
		current = next
	}
}

/**
 * Each statement's printed form (printedOnce), by the statement it prints, made once: the binding binds each statement in
 * its printed form (sql/bind.ts), and the printer prints the bound one.
 */
const printedStatements = new WeakMap<SqlStatement, SqlStatement>()

/** Each PL/pgSQL function's printed form (printedFunction), by the function it prints and by itself. */
const printedFunctions = new WeakMap<PlFunction, PlFunction>()

/**
 * A PL/pgSQL function as it is printed: its body printed as every block is (printedBlock), made once per function, a
 * printed function its own form. The one form its text is printed from, so its CREATE FUNCTION's body and the source
 * its snapshot records the digest of (sql/print.ts functionSource) are one print of one body, never a print of the
 * body as it was lowered beside the printed one's.
 */
export const printedFunction = (fn: PlFunction): PlFunction => {
	const known = printedFunctions.get(fn)
	if (known !== undefined) {
		return known
	}
	assertScoped(fn)
	const body = printedBlock(fn.body)
	const printed: PlFunction = body === fn.body ? fn : { ...fn, body }
	printedFunctions.set(fn, printed)
	printedFunctions.set(printed, printed)
	return printed
}

/** Whether a target is plain: a column, a constant, a cast of one, or a composite of them. */
const plainTarget = (e: Expr): boolean =>
	e.kind === "column" || e.kind === "param" || e.kind === "literal" || e.kind === "clock"
		? true
		: e.kind === "cast" || e.kind === "collate"
			? plainTarget(e.expr)
			: e.kind === "composite" && presentItems(e.items).every(plainTarget)

/**
 * What a parenthesized query is (print once's taxonomy of derivations): a `read`, no derivation, of one relation as it
 * stands, `SELECT [DISTINCT] <plain targets> FROM <a table, a CTE or such a read> AS <alias>`, or a constant row of no
 * FROM; `pulled`, a query PostgreSQL pulls up into the query whose FROM reads it (sql/pull-up.ts simpleCore), each site's restriction
 * entering it; else a `derivation`, which PostgreSQL computes where it stands: a VALUES list, a fold, a set operation, a
 * bound, a DISTINCT over a join or a filter, any query a fence keeps apart. Where it stands (a FROM, a CTE's body, a
 * sub-link) is its site's to say, never its form's.
 */
const subqueryForm = (q: OperandSelect): "read" | "pulled" | "derivation" => {
	const body = q.body
	if (
		clauseFree(q) &&
		body.kind === "core" &&
		body.where.length === 0 &&
		body.among.length === 0 &&
		body.groupBy.length === 0 &&
		body.having.length === 0 &&
		(body.distinct === false || body.distinct === true) &&
		body.targets.every((t) => plainTarget(t.expr))
	) {
		const [only, ...more] = body.from
		if (
			more.length === 0 &&
			(only === undefined ||
				only.kind === "table" ||
				only.kind === "cte" ||
				(only.kind === "derived" && only.lateral === false && subqueryForm(only.query) === "read"))
		) {
			return "read"
		}
	}
	if (
		body.kind === "core" &&
		body.from.length === 0 &&
		q.with.kind === "none" &&
		body.where.length === 0 &&
		body.among.length === 0 &&
		body.targets.every((t) => plainTarget(t.expr))
	) {
		return "read"
	}
	return simpleCore(q) === undefined ? "derivation" : "pulled"
}

/**
 * A PL/pgSQL block as it is printed, a function's body (printedFunction) or a DO statement's (sql/print.ts
 * writeDoBlock), a migration's violation and zone checks among them: every query of it printed once
 * (queryPrintedOnce), then pulled up (sql/pull-up.ts pulledUpBlock), held to both invariants, by those steps where
 * they left it as it is (printedOnce). The one route every block is printed by, so no block's query is printed past
 * either.
 */
export const printedBlock = (block: PlBlock): PlBlock => {
	let printed = block
	for (;;) {
		const next = pulledUpBlock(
			new Transform({ ...identityHooks, select: queryPrintedOnce }).plBlock(narrowedBlock(printed))
		)
		if (next === printed) {
			break
		}
		printed = next
	}
	if (printed !== block) {
		assertBlockPrintedOnce(printed)
		assertBlockPulledUp(printed)
		assertBlockNarrowed(printed)
	}
	return printed
}

/** A data-modifying statement whose own WITH holds no CTE printed in place: each printed at its reference. */
const dmlPrintedOnce = (
	statement: Exclude<Dml, { readonly kind: "select" }> & { readonly with: WithClause }
): SqlStatement => {
	const chosen = inPlaceCtes(statement, statement.with)
	return chosen.size === 0
		? statement
		: transformStatement(
				{ ...statement, with: withoutChosen(statement.with, chosen) },
				inPlaceHooks(chosen)
			)
}

/** A data-modifying statement with a WITH of its own. */
const isDmlWithWith = (
	statement: SqlStatement
): statement is Exclude<Dml, { readonly kind: "select" }> & { readonly with: WithClause } =>
	(statement.kind === "insert" ||
		statement.kind === "update" ||
		statement.kind === "delete" ||
		statement.kind === "merge") &&
	statement.with.kind === "ctes"

/**
 * Where each CTE of a single statement's own WITH that is printed in place has its one reference (ReferenceSite):
 * inside which of its CTEs, by place, or in its body. A single statement's units read it to keep each such CTE's text in
 * the unit that reads it (write/program/single.ts partedOf).
 */
export const inPlaceSites = (query: OperandSelect): ReadonlyMap<string, ReferenceSite> => {
	const w = query.with
	if (w.kind === "none") {
		return new Map()
	}
	const chosen = inPlaceCtes(query, w)
	const sites = new Map<string, ReferenceSite>()
	let site: ReferenceSite = { kind: "body" }
	const note = (item: FromItem): void => {
		if (item.kind === "cte" && chosen.has(item.name)) {
			sites.set(item.name, site)
		}
	}
	w.ctes.forEach((c, at) => {
		site = { kind: "cte", at }
		visitItems(c.query, note)
	})
	site = { kind: "body" }
	visitItems({ ...query, with: { kind: "none" } }, note)
	return sites
}

/**
 * The invariant every printed statement is held to: no query or data-modifying statement of it holds in its own WITH a
 * CTE PostgreSQL would inline (printableInPlace). A statement that breaks it is a defect of the printer, which prints
 * every such CTE in place (printedOnce), never a property of the lowering's input.
 */
export const assertPrintedOnce = (statement: SqlStatement): void => {
	transformStatement(statement, refusingHooks)
	if (isDmlWithWith(statement)) {
		refuseInlinable(statement, statement.with)
	}
}

/** assertPrintedOnce of a PL/pgSQL block, a function's body or a DO statement's (printedBlock). */
const assertBlockPrintedOnce = (block: PlBlock): void => {
	new Transform(refusingHooks).plBlock(block)
}

/** A refusal of `holder`'s WITH `w`, where it holds a CTE PostgreSQL would inline (the module header). */
const refuseInlinable = (holder: Holder, w: WithClause): void => {
	for (const cte of inPlaceCtes(holder, w).values()) {
		defect(
			`print once: the CTE ${cte.name} is read once and not MATERIALIZED, or marked NOT MATERIALIZED, and writes nothing and calls no VOLATILE function, so PostgreSQL would inline it by a walk of the whole statement; the printer prints it in place (sql/print-once.ts)`
		)
	}
}

/** The hooks that refuse each query whose own WITH holds a CTE PostgreSQL would inline (refuseInlinable). */
const refusingHooks: AstHooks = {
	...identityHooks,
	select: (query) => {
		if (query.with.kind === "ctes") {
			refuseInlinable(query, query.with)
		}
		return query
	}
}
