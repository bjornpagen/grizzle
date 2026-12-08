/** The rule judge's PL/pgSQL, as an installation creates it (physical/ddl/rules.ts addRules). */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import {
	type PlanNode,
	parsePlan,
	planNodes,
	rowsGenerated,
	rowsRead,
	scannedRows
} from "#bench/harness/explain.ts"
import { type Identity, identifierOf, identity, upkeepParts } from "#compiler/core/identity.ts"
import type { IdentityKind } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { countColumn } from "#compiler/physical/ddl/deltas.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import {
	type Expr,
	type FromSource,
	functionColumnNames,
	judgeLogColumns,
	type ObjectName,
	type OperandSelect,
	type PlDeclaration,
	type PlFunction,
	type PlStatement
} from "#compiler/sql/ast.ts"
import { cast, lit, param, types } from "#compiler/sql/build.ts"
import {
	functionSource,
	printExpr,
	printObjectName,
	printPlannedQuery,
	printStatement
} from "#compiler/sql/print.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { routineAdviceHeld } from "#test/support/advice-held.ts"
import { succeeded } from "#test/support/assert.ts"
import { tableOfSource } from "#test/support/sql.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A test session's read of rows: a statement and its parameters, its rows positional. */
type Values<E> = (
	sql: string,
	params: ReadonlyArray<unknown>
) => Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, E>

/**
 * The bodies of the judge and of each of its parts and blocks, each a function of its own: the judge runs a part where
 * the transaction wrote one of its deltas, a part each block where a selection it takes holds a row, and every
 * statement that tests a rule stands in a block. A part and a block are named by their identities' stems, the judge's
 * own followed by a relation's or a law's (core/identity.ts ruleJudgePart, ruleJudgeBlock).
 */
export const judgeBodiesOf = (installation: Installation): ReadonlyArray<PlStatement> =>
	Arr.flatMap(judgeFunctionsOf(installation), (f) => f.body)

/**
 * A PL/pgSQL function of the judge's (`judgeFunctionsOf`, `upkeepFunctionsOf`): its name, its arguments, each by its
 * type, an array of its delta's row type, which names it (physical/ddl/deltas.ts deltaArrayType), and its body.
 */
export interface JudgeFunction {
	readonly fn: ObjectName
	readonly params: ReadonlyMap<string, TypeRef>
	/** Its variables' types, its arguments' and its declarations', by name. */
	readonly typed: ReadonlyMap<string, TypeRef>
	readonly body: ReadonlyArray<PlStatement>
}

/** `installation`'s PL/pgSQL function `named` (`JudgeFunction`), none where it creates none. */
const functionNamed = (installation: Installation, named: string): Option.Option<JudgeFunction> =>
	Arr.findFirst(installation.statements, (s): Option.Option<JudgeFunction> =>
		s.kind === "createFunction" && s.language === "plpgsql" && s.name.name === named
			? Option.some({
					fn: s.name,
					params: new Map(Arr.map(s.params, (p) => [p.name, p.type] as const)),
					typed: new Map(
						Arr.map([...s.params, ...s.body.declare], (d) => [d.name, d.type] as const)
					),
					body: s.body.body
				})
			: Option.none()
	)

/** The judge and each of its parts and blocks (`judgeBodiesOf`). */
export const judgeFunctionsOf = (installation: Installation): ReadonlyArray<JudgeFunction> => {
	const judge = identifierOf(identity.ruleJudge())
	return Arr.flatMap(installation.statements, (s): ReadonlyArray<JudgeFunction> =>
		s.kind === "createFunction" &&
		s.language === "plpgsql" &&
		(s.name.name === judge || Str.startsWith(`${judge}_`)(s.name.name))
			? [
					{
						fn: s.name,
						params: new Map(Arr.map(s.params, (p) => [p.name, p.type] as const)),
						typed: new Map(
							Arr.map([...s.params, ...s.body.declare], (d) => [d.name, d.type] as const)
						),
						body: s.body.body
					}
				]
			: []
	)
}

/**
 * A delta a table's capture logs (physical/ddl/rules.ts addCapture): its name, and the attributes of its row type, a side
 * of news's count among them.
 */
export interface CapturedDelta {
	readonly name: string
	readonly columns: ReadonlyArray<string>
}

/** The deltas `body` logs, at any depth of the conditions it stands under: each column of its INSERT into the delta log. */
const loggedDeltas = (body: ReadonlyArray<PlStatement>): ReadonlyArray<string> =>
	Arr.flatMap(body, (s): ReadonlyArray<string> => {
		switch (s.kind) {
			case "if":
				return [...Arr.flatMap(s.branches, (b) => loggedDeltas(b.body)), ...loggedDeltas(s.else)]
			case "into":
				return s.statement.kind === "insert" &&
					Arr.contains(s.statement.columns, judgeLogColumns.prev)
					? Arr.filter(
							s.statement.columns,
							(c) =>
								c !== judgeLogColumns.prev &&
								c !== judgeLogColumns.of &&
								c !== judgeLogColumns.locks
						)
					: []
			case "wholeReads":
				return loggedDeltas(s.body)
			case "assign":
			case "case":
			case "forQuery":
			case "perform":
			case "raise":
			case "return":
			case "returnQuery":
			case "whenFound":
			case "modify":
				return []
		}
	})

/** Each delta's row type's attributes, by the delta's name (physical/ddl/deltas.ts deltaRowTypeCreate). */
const rowTypesOf = (installation: Installation): ReadonlyMap<string, ReadonlyArray<string>> =>
	new Map(
		Arr.flatMap(installation.statements, (s) =>
			s.kind === "createRowType"
				? [[s.name.name, Arr.map(s.attributes, (a) => a.name)] as const]
				: []
		)
	)

/**
 * The deltas `relation`'s capture logs (physical/ddl/rules.ts addCapture), each once, in the order its body logs them,
 * each with its row type's attributes.
 */
export const capturedDeltasOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<CapturedDelta> => {
	const attributes = rowTypesOf(installation)
	return Option.match(functionNamed(installation, identifierOf(identity.ruleCapture(relation))), {
		onNone: () => [],
		onSome: (capture) =>
			Arr.map(Arr.dedupe(loggedDeltas(capture.body)), (name) => ({
				name,
				columns: defined(attributes.get(name), `the row type of delta ${name}`)
			}))
	})
}

/**
 * The delta of `relation`'s side `side` its capture logs (`capturedDeltasOf`), by its definition: the side of what a
 * transaction adds is the one whose row counts each image (physical/ddl/deltas.ts countColumn), the side of what it
 * removes the one that does not; none where no rule or upkeep reads that side.
 */
export const capturedDeltaOf = (
	installation: Installation,
	relation: string,
	side: "added" | "removed"
): Option.Option<CapturedDelta> =>
	Arr.findFirst(
		capturedDeltasOf(installation, relation),
		(d) => Arr.contains(d.columns, countColumn) === (side === "added")
	)

/** A RAISE of PL/pgSQL. */
type Raise = Extract<PlStatement, { readonly kind: "raise" }>

/**
 * A statement the judge tests a rule by: a whenFound (sql/build.ts) of a block, `query` the rule's query it reads whole,
 * and `raise`, what it runs where the query returns a row.
 */
export interface JudgedStatement {
	readonly query: OperandSelect
	readonly raise: Raise
}

/**
 * The statements `body` tests a rule by (`JudgedStatement`), at any depth of the guards they stand under: an IF's, or a
 * probe's guard (analysis/theory/query.ts probeGuard), a statement whose rows raise nothing but run what it guards.
 */
export const judgedStatementsIn = (
	body: ReadonlyArray<PlStatement>
): ReadonlyArray<JudgedStatement> =>
	Arr.flatMap(body, (s): ReadonlyArray<JudgedStatement> => {
		if (s.kind === "if") {
			return [
				...Arr.flatMap(s.branches, (b) => judgedStatementsIn(b.body)),
				...judgedStatementsIn(s.else)
			]
		}
		if (s.kind !== "whenFound") {
			return []
		}
		const [first] = s.body
		return first.kind === "raise" ? [{ query: s.query, raise: first }] : judgedStatementsIn(s.body)
	})

/** Every statement the judge's blocks test a rule by (`JudgedStatement`), in their bodies' order. */
export const judgedStatementsOf = (installation: Installation): ReadonlyArray<JudgedStatement> =>
	judgedStatementsIn(judgeBodiesOf(installation))

/**
 * Every statement a table's row probes test a rule by (`JudgedStatement`), the rules its own row triggers hold (physical
 * ddl/rules.ts addRowProbes): each rule's block of each side it reads, a function the installation names by its
 * identity (identity.rowProbeBlock), its raise the rule's, as a judge's block's is.
 */
export const rowProbeStatementsOf = (installation: Installation): ReadonlyArray<JudgedStatement> =>
	judgedStatementsIn(
		Arr.flatMap(installation.identities, (i) =>
			i.kind === "rowProbeBlock"
				? Arr.flatMap(Option.toArray(functionNamed(installation, identifierOf(i))), (f) => f.body)
				: []
		)
	)

/**
 * A write a PL/pgSQL body runs: an upkeep's (physical/ddl/rules.ts partCall, `upkeepWriteOf`), the DELETE of a removal,
 * its target read at the tuple ids its USING's query returns, or an INSERT.
 */
type Modified = Extract<PlStatement, { readonly kind: "modify" }>["statement"]

/**
 * A statement of an upkeep's body as the body holds it (physical/ddl/rules.ts partCall), which the judge runs as it is
 * (`judgeRun`): a write run for its effect alone (`modify`), or a removal whose rows it keeps (`into`), a SELECT that
 * aggregates the rows the DELETE of its WITH returns into the array it sets, which an INSERT after it reads (rules.ts
 * removing).
 */
export type UpkeepRun = Extract<PlStatement, { readonly kind: "modify" | "into" }>

/** Whether `named`, an identity the installation minted, is part `part` of stored relation `relation`'s upkeep. */
const isUpkeepPart = (
	named: Identity<IdentityKind>,
	relation: string,
	part: (typeof upkeepParts)[number]
): boolean => {
	if (named.kind !== "storedUpkeep" || named.parts[0] !== relation) {
		return false
	}
	const second = named.parts[1]
	return part === "units" ? second !== "lost" && second !== "gained" : second === part
}

/**
 * The functions of stored relation `relation`'s upkeep, in their parts' order: each named by its part
 * and the selections it takes (identity.storedUpkeep), found among the identities the installation minted.
 */
export const upkeepFunctionsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<JudgeFunction> =>
	Arr.flatMap(upkeepParts, (part) => {
		const named = new Set(
			Arr.flatMap(installation.identities, (i): ReadonlyArray<string> =>
				isUpkeepPart(i, relation, part) ? [identifierOf(i)] : []
			)
		)
		return Arr.flatMap([...named], (name) => Option.toArray(functionNamed(installation, name)))
	})

/**
 * `s`, a statement of the upkeep function `routine`'s body, as the run it is (`UpkeepRun`): an upkeep's body holds its
 * writes alone, so a statement of any other kind is one no measurement of the upkeep would run.
 */
const upkeepRunOf = (routine: JudgeFunction, s: PlStatement): UpkeepRun => {
	switch (s.kind) {
		case "modify":
		case "into":
			return s
		case "if":
		case "assign":
		case "forQuery":
		case "perform":
		case "whenFound":
		case "wholeReads":
		case "case":
		case "raise":
		case "return":
		case "returnQuery":
			return assert.fail(
				`${routine.fn.name}, an upkeep's function, runs writes alone, not a ${s.kind}`
			)
	}
}

/** The statements of the upkeep of stored relation `relation` (`upkeepFunctionsOf`), each with its block's function. */
const upkeepRunsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<{ readonly routine: JudgeFunction; readonly run: UpkeepRun }> =>
	Arr.flatMap(upkeepFunctionsOf(installation, relation), (routine) =>
		Arr.map(routine.body, (s) => ({ routine, run: upkeepRunOf(routine, s) }))
	)

/**
 * The write `run` makes (`UpkeepRun`): a modify's statement, or the DELETE an INTO's WITH runs, the one CTE of it, whose
 * rows the INTO keeps (physical/ddl/rules.ts removing).
 */
export const upkeepWriteOf = (run: UpkeepRun): Modified => {
	switch (run.kind) {
		case "modify":
			return run.statement
		case "into": {
			const [taken] = run.statement.with?.ctes ?? []
			return defined(
				taken?.query.kind === "delete" ? taken.query : undefined,
				`the DELETE whose rows ${run.into[0]} keeps, its INTO's one CTE`
			)
		}
	}
}

/**
 * The reads of each statement of the upkeep of stored relation `relation` (`upkeepRunsOf`), each as the query of the
 * rows its write reads (`upkeepWriteOf`): a DELETE's, the query of its USING, whose rows it reads the table at by their
 * ids alone; an INSERT's, the query its rows come from.
 */
export const upkeepReadsOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<OperandSelect> =>
	Arr.flatMap(upkeepRunsOf(installation, relation), ({ run }): ReadonlyArray<OperandSelect> => {
		const m = upkeepWriteOf(run)
		if (m.kind === "delete") {
			return Arr.flatMap(m.using, (u) => (u.kind === "derived" ? [u.query] : []))
		}
		return m.kind === "insert" && m.source.kind === "query" ? [m.source.query] : []
	})

/**
 * A judged statement as the SQL PostgreSQL plans for it: the SELECT whose keyword its PERFORM replaces, `SELECT 1 FROM
 * (<query>) AS "found"`, for all its rows (pl_exec.c exec_stmt_perform).
 */
export const plannedQueryOf = (statement: JudgedStatement): string =>
	printPlannedQuery({ kind: "found", query: statement.query })

/**
 * A query whose rows a rule breaks by, a judged statement's or a rule's check over every row (deploy/snapshot
 * violation.ts lawChecks), as a test of the state: whether it returns a row.
 */
export const foundQueryOf = (query: OperandSelect): string =>
	`SELECT EXISTS ${printExpr({ kind: "subquery", query })}`

/** The rule a judged statement raises under: its raise's CONSTRAINT, the rule's trigger name. */
export const raisedRule = (statement: JudgedStatement): Option.Option<string> =>
	Arr.findFirst(statement.raise.using, (o) => o.option === "CONSTRAINT").pipe(
		Option.flatMap((o) =>
			o.value.kind === "literal" && o.value.value.kind === "text"
				? Option.some(o.value.value.value)
				: Option.none()
		)
	)

/**
 * The delta a variable of `routine` holds rows of, `variable` by its name, an argument or a declaration of the routine:
 * its type's, an array of the delta's row type.
 */
const deltaOfVariable = (routine: JudgeFunction, variable: string): string | undefined => {
	const type = routine.typed.get(variable)
	return type?.kind === "named" ? type.name : undefined
}

/**
 * A read of a delta's array a statement of `routine` makes (physical/ddl/deltas.ts headed): the FROM item that unnests
 * one of its arguments, the delta's rows or a selection of them, `unnest(<argument>) AS <alias>(c1, ..., cn)`; the
 * delta, by its name, and each column the item names, c<i>, the delta's i-th attribute (`rowTypesOf`).
 */
export interface ArrayRead {
	readonly delta: string
	readonly columnOf: ReadonlyMap<string, string>
}

/** `source` as a read of a delta's array by `routine` of `installation` (`ArrayRead`), none where it reads none. */
export const arrayReadOf = (
	installation: Installation,
	routine: JudgeFunction,
	source: FromSource
): ArrayRead | undefined => {
	const [array] = source.kind === "function" ? source.call.args : []
	const delta = array?.kind === "plVar" ? deltaOfVariable(routine, array.name) : undefined
	const attributes = delta === undefined ? undefined : rowTypesOf(installation).get(delta)
	if (delta === undefined || attributes === undefined || source.kind !== "function") {
		return undefined
	}
	const names = functionColumnNames(source.columns)
	return {
		delta,
		columnOf: new Map(
			Arr.flatMap(names, (c, at) => {
				const attribute = attributes[at]
				return attribute === undefined ? [] : [[c, attribute] as const]
			})
		)
	}
}

/** The tables a statement reads: its deltas, by name, and its stored tables, printed (`tablesReadBy`). */
interface TablesRead {
	readonly deltas: ReadonlyArray<string>
	readonly stored: ReadonlyArray<string>
}

/**
 * The tables the statement `walk` visits reads, in the order its FROM items name them, at any depth, its subqueries'
 * among them: its deltas, each the delta of the argument of `routine` a FROM unnests (physical/ddl/deltas.ts headed),
 * and its stored tables, every table a FROM names, printed as pg_locks' regclass reads them. A write's target is no FROM
 * of it: an upkeep's DELETE or INSERT reads its stored relation's table only where a FROM of it names the table.
 */
const tablesReadBy = (
	walk: (transform: Transform) => unknown,
	routine: JudgeFunction
): TablesRead => {
	const deltas: Array<string> = []
	const stored: Array<string> = []
	walk(
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				const table = tableOfSource(source)
				if (table !== undefined) {
					stored.push(printObjectName(table))
				}
				const [array] = source.kind === "function" ? source.call.args : []
				const delta = array?.kind === "plVar" ? deltaOfVariable(routine, array.name) : undefined
				if (delta !== undefined) {
					deltas.push(delta)
				}
				return source
			}
		})
	)
	return { deltas, stored }
}

/** The stored tables `query`, a statement of the judge's block `routine`, reads (`tablesReadBy`). */
export const storedTablesReadBy = (
	routine: JudgeFunction,
	query: OperandSelect
): ReadonlySet<string> => new Set(tablesReadBy((t) => t.select(query), routine).stored)

/** A statement of the judge that tests a rule (`JudgedStatement`), in its block, with the tables it reads. */
export interface RuleStatement {
	readonly kind: "rule"
	readonly routine: JudgeFunction
	readonly statement: JudgedStatement
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
}

/**
 * A statement of a stored relation's upkeep (physical/ddl/rules.ts partCall, `UpkeepRun`), `relation` the stored
 * relation whose table it writes: its removal of the rows the relation's definition no longer derives at the units
 * the transaction wrote, or its INSERT of those it newly derives there, with the tables it reads, and `writes`, the
 * deltas its stored table's capture logs where a rule or an upkeep reads the relation (`capturedDeltasOf`), which the
 * upkeep's writes fill inside the judge, before every statement over them runs.
 */
export interface UpkeepStatement {
	readonly kind: "upkeep"
	readonly routine: JudgeFunction
	readonly relation: string
	readonly run: UpkeepRun
	readonly deltas: ReadonlySet<string>
	readonly stored: ReadonlySet<string>
	readonly writes: ReadonlySet<string>
}

/**
 * A statement the judge runs over the transaction's deltas, where a selection it reads holds a row: a rule's test
 * (`RuleStatement`), or a stored relation's upkeep's write (`UpkeepStatement`), each beside the deltas it reads, by name,
 * each the delta of an argument of its block it unnests, and the stored tables it reads, printed.
 */
export type JudgeStatement = RuleStatement | UpkeepStatement

/**
 * `statement` as the judge hands it the planner, each name it reads walked by `transform` (sql/bind.ts plannedOf), and
 * each variable it sets, which a statement after it in its block reads, by the PL/pgSQL statement that sets it: a rule's
 * test, the SELECT its probe plans (`plannedQueryOf`); an upkeep's write; or an upkeep's INTO, its statement without
 * the INTO, which sets its variables.
 */
interface Planned {
	readonly sql: (transform: Transform) => string
	readonly sets: ReadonlyArray<{ readonly variable: string; readonly by: PlStatement }>
}

/** `statement` as the judge plans and runs it (`Planned`). */
const plannedOf = (statement: JudgeStatement): Planned => {
	switch (statement.kind) {
		case "rule": {
			const query = statement.statement.query
			return {
				sql: (t) => printPlannedQuery({ kind: "found", query: t.select(query) }),
				sets: []
			}
		}
		case "upkeep":
			return plannedRunOf(statement.run)
	}
}

/** An upkeep's statement as the judge plans and runs it (`Planned`). */
const plannedRunOf = (run: UpkeepRun): Planned => {
	switch (run.kind) {
		case "modify": {
			const m = run.statement
			return { sql: (t) => printStatement(t.statement(m)), sets: [] }
		}
		case "into": {
			const kept = run.statement
			return {
				sql: (t) =>
					kept.kind === "select"
						? printPlannedQuery({ kind: "query", query: t.select(kept) })
						: printStatement(t.statement(kept)),
				sets: Arr.map(run.into, (variable) => ({ variable, by: run }))
			}
		}
	}
}

/** A statement the judge tests a rule by in its block `routine`, with the tables it reads (`RuleStatement`). */
const ruleStatementOf = (routine: JudgeFunction, statement: JudgedStatement): RuleStatement => {
	const read = tablesReadBy((t) => t.select(statement.query), routine)
	return {
		kind: "rule",
		routine,
		statement,
		deltas: new Set(read.deltas),
		stored: new Set(read.stored)
	}
}

/** Every statement the judge's blocks test a rule by (`judgedStatementsOf`), each in its block, with the tables it
 * reads. */
const ruleStatementsOf = (installation: Installation): ReadonlyArray<RuleStatement> =>
	Arr.flatMap(judgeFunctionsOf(installation), (f) =>
		Arr.map(judgedStatementsIn(f.body), (statement) => ruleStatementOf(f, statement))
	)

/**
 * Every statement of every stored relation's upkeep (analysis/theory/unit.ts StoredUpkeep), each relation's in its
 * functions' order (`upkeepRunsOf`), its DELETE before its INSERT, the relations in the theory's order, each after every
 * stored relation it reads, as phase A runs them stratum by stratum (physical/ddl/rules.ts addRules), each with the
 * deltas and stored tables it reads and the deltas its stored table's capture logs.
 */
const upkeepJudgeStatementsOf = (installation: Installation): ReadonlyArray<UpkeepStatement> =>
	Arr.flatMap(installation.laws.theory.upkeeps, (upkeep) => {
		const statements = upkeepRunsOf(installation, upkeep.relation)
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(statements),
			`the upkeep of stored relation ${upkeep.relation}, its DELETE and its INSERT`
		)
		const writes = new Set(Arr.map(capturedDeltasOf(installation, upkeep.relation), (d) => d.name))
		return Arr.map(statements, ({ routine, run }): UpkeepStatement => {
			const read = tablesReadBy((t) => t.plStatement(run), routine)
			return {
				kind: "upkeep",
				routine,
				relation: upkeep.relation,
				run,
				deltas: new Set(read.deltas),
				stored: new Set(read.stored),
				writes
			}
		})
	})

/**
 * Every statement the judge runs over the transaction's deltas (`JudgeStatement`), in the order it runs them: phase A's,
 * every stored relation's upkeep (`upkeepJudgeStatementsOf`), then phase B's, every rule's (`judgedStatementsOf`). The one
 * way a property picks the statements over a delta, a rule's and an upkeep's alike.
 */
export const judgeStatementsOf = (installation: Installation): ReadonlyArray<JudgeStatement> => [
	...upkeepJudgeStatementsOf(installation),
	...ruleStatementsOf(installation)
]

/**
 * The statements of `judgeStatementsOf` that test a rule, for a property of a rule's statements, its raise or its
 * query: those of phase B alone.
 */
export const judgedDeltaReadsOf = (installation: Installation): ReadonlyArray<RuleStatement> =>
	ruleStatementsOf(installation)

/** The deltas a statement of the judge fills as it runs: an upkeep's `writes`; a rule's test writes nothing. */
export const filledBy = (statement: JudgeStatement): ReadonlySet<string> => {
	switch (statement.kind) {
		case "rule":
			return new Set()
		case "upkeep":
			return statement.writes
	}
}

/** A judged statement explained over the deltas the transaction's captures logged: the statement and its plan. */
export interface JudgedPlan {
	readonly statement: JudgedStatement
	readonly plan: PlanNode
}

/**
 * A statement of the judge explained as the judge runs it (`judgeRun`): the statement and the plan PostgreSQL ran it by
 * (`planOf`).
 */
export interface JudgePlan<S extends JudgeStatement> {
	readonly statement: S
	readonly plan: PlanNode
}

/** One EXPLAIN ANALYZE of `sql` over `params`, its plan. */
const explained = <E>(
	values: Values<E>,
	sql: string,
	params: ReadonlyArray<unknown>
): Effect.Effect<PlanNode, E> =>
	Effect.map(
		values(`EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SETTINGS, FORMAT JSON) ${sql}`, params),
		(rows) => succeeded(parsePlan(rows[0]?.[0]), "one EXPLAIN plan").plan
	)

/**
 * `e` with each variable of `bound` read from the placeholder of its place: the text the session sends it at, its
 * value bound as a parameter of that type, and the values in that order.
 */
const boundOver = (
	e: Expr,
	bound: ReadonlyArray<{ readonly name: string; readonly type: TypeRef }>
): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind !== "plVar") {
				return x
			}
			const at = Arr.findFirstIndex(bound, (b) => b.name === x.name).pipe(Option.getOrUndefined)
			const b = at === undefined ? undefined : bound[at]
			return at === undefined || b === undefined ? x : param(at + 1, b.type)
		}
	}).expr(e)

/**
 * The variables `walk` reads, each once, in the order it first reads them, each with its type in `routine`: what a
 * session binds the placeholders of a query of the routine's to, PostgreSQL requiring each placeholder it is sent to be
 * one the query reads.
 */
const readVariables = (
	walk: (transform: Transform) => unknown,
	routine: JudgeFunction
): ReadonlyArray<{ readonly name: string; readonly type: TypeRef }> => {
	const read = new Set<string>()
	walk(
		new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind === "plVar") {
					read.add(x.name)
				}
				return x
			}
		})
	)
	return Arr.map([...read], (name) => ({
		name,
		type: defined(routine.typed.get(name), `the type of ${name} in ${routine.fn.name}`)
	}))
}

/** Whether `body` sets `variable`, at any depth: an assignment's or an INTO's target, or a FOR's variable. */
const sets = (body: ReadonlyArray<PlStatement>, variable: string): boolean =>
	Arr.some(body, (s) => {
		switch (s.kind) {
			case "assign":
				return s.target === variable
			case "into":
				return Arr.contains(s.into, variable)
			case "forQuery":
				return Arr.contains(s.variables, variable) || sets(s.body, variable)
			case "case":
				return Arr.some(s.whens, (w) => sets(w.body, variable))
			case "if":
				return Arr.some(s.branches, (b) => sets(b.body, variable)) || sets(s.else, variable)
			case "perform":
			case "whenFound":
			case "wholeReads":
			case "raise":
			case "return":
			case "modify":
			case "returnQuery":
				return false
		}
	})

/** The SQLSTATE an undone read of the judge's statements raises its values under (`undoneRead`): of a class PostgreSQL
 * raises none of. */
const undoneReadState = "ZJ001"

/** The settings an undone read leaves its two values in for the rest of the transaction (`undoneRead`). */
const undoneReadSettings = {
	detail: "grizzle.judge_read_detail",
	hint: "grizzle.judge_read_hint"
} as const

/** The CREATE FUNCTION of `routine`, a function of the judge's, as `installation` holds it. */
const createdOf = (installation: Installation, routine: JudgeFunction): PlFunction =>
	defined(
		Arr.findFirst(installation.statements, (s): Option.Option<PlFunction> =>
			s.kind === "createFunction" &&
			s.language === "plpgsql" &&
			s.name.schema === routine.fn.schema &&
			s.name.name === routine.fn.name
				? Option.some(s)
				: Option.none()
		).pipe(Option.getOrUndefined),
		`the CREATE FUNCTION of ${routine.fn.name}`
	)

/**
 * The DO statement that runs `body`, statements of the function `created` of the judge's, in a block of `declare`, and
 * undoes them: the block ends by raising `detail` and `hint`, as text, under undoneReadState; the block around it
 * catches that alone, so PostgreSQL rolls back the subtransaction the statements ran in, the slot a walk made where
 * none stood among them, and then sets the two values (undoneReadSettings) for the
 * transaction. One statement, so it undoes what it did on any session, a case's whose every statement is a savepoint of
 * its own among them (test/support/substrate/substrate.ts undoneAlone), whose release would end a savepoint of the
 * harness's.
 */
const undoneRead = (
	created: PlFunction,
	declare: ReadonlyArray<PlDeclaration>,
	body: ReadonlyArray<PlStatement>,
	detail: Expr,
	hint: Expr
): string => {
	const raised: PlStatement = {
		kind: "raise",
		message: "the judge's statements, read",
		using: [
			{ option: "ERRCODE", value: lit.text(undoneReadState, types.text) },
			{ option: "DETAIL", value: cast(detail, types.text) },
			{ option: "HINT", value: cast(hint, types.text) }
		]
	}
	const block = Str.trim(
		functionSource({ ...created, body: { declare, body: Arr.append(body, raised) } })
	)
	return Arr.join(
		[
			"DO $gz_judge_read$",
			"DECLARE detail text; hint text;",
			"BEGIN",
			`${block};`,
			`EXCEPTION WHEN SQLSTATE '${undoneReadState}' THEN`,
			"GET STACKED DIAGNOSTICS detail = PG_EXCEPTION_DETAIL, hint = PG_EXCEPTION_HINT;",
			`PERFORM pg_catalog.set_config('${undoneReadSettings.detail}', detail, true);`,
			`PERFORM pg_catalog.set_config('${undoneReadSettings.hint}', hint, true);`,
			"END",
			"$gz_judge_read$"
		],
		"\n"
	)
}

/** The two values the last undone read left (`undoneRead`), as text. */
const undoneValues = <E>(values: Values<E>) =>
	Effect.map(
		values(
			`SELECT pg_catalog.current_setting('${undoneReadSettings.detail}'), pg_catalog.current_setting('${undoneReadSettings.hint}')`,
			[]
		),
		(rows) => ({ detail: rows[0]?.[0] ?? null, hint: rows[0]?.[1] ?? null })
	)

/** `name`, a variable of a block of the judge's of type `type`, set to `text`, its value as text, read as its type. */
const givenIn = (name: string, type: TypeRef, text: unknown): PlStatement => ({
	kind: "assign",
	target: name,
	value: cast(lit.text(typeof text === "string" ? text : "{}", types.text), type)
})

/**
 * The value `by`, a statement of the judge's block `routine`, sets its variable `variable` to where the transaction's
 * log and its tables hold what they hold now, as text, each variable it reads given its value (`given`): the statement
 * run in one block, under the routine's advice, and undone (`undoneRead`), so the judge's run of it after reads the
 * rows this read did and sets the value it read.
 */
const setValue = <E>(
	values: Values<E>,
	installation: Installation,
	routine: JudgeFunction,
	given: ReadonlyArray<{ readonly name: string; readonly type: TypeRef; readonly text: unknown }>,
	by: PlStatement,
	variable: string
) =>
	Effect.gen(function* () {
		const created = createdOf(installation, routine)
		yield* values(
			undoneRead(
				created,
				[
					...Arr.map(created.params, (p) => ({ name: p.name, type: p.type })),
					...created.body.declare
				],
				[...Arr.map(given, (g) => givenIn(g.name, g.type, g.text)), by],
				{ kind: "plVar", name: variable },
				lit.text("", types.text)
			),
			[]
		)
		return (yield* undoneValues(values)).detail
	})

/**
 * The judge's variables that hold the walked rows' tuple ids and their tags, which every netting takes, and the netted
 * rows' tuple ids and their tags, which every part takes (rules.ts judgeNames).
 */
const walkedNames = { tids: "__tids", tags: "__tags" } as const
const nettedNames = { tids: "__netted_tids", tags: "__netted_tags" } as const

/**
 * The tuple ids of the transaction's log rows and their tables' tags as the judge's first walk takes them, as text
 * (physical/ddl/rules.ts walked): its body's statements up to the walk that sets the tags, the slot's read among them,
 * run under the judge's advice and undone (`undoneRead`), so the harness reads the log only as the judge reads it, each
 * row at its tuple id.
 * The one IF among them, a freeing walk's move of the first capture's row out of the slot (rules.ts anchorMoved), is
 * left out: undone, it would leave the walk the tuple id of a row version its rollback removed, where the row stands
 * at the one it was logged at, which the walk then reads, the same row.
 */
const walkedOf = <E>(values: Values<E>, installation: Installation) =>
	Effect.gen(function* () {
		const judge = defined(
			Arr.findFirst(
				judgeFunctionsOf(installation),
				(f) => f.fn.name === identifierOf(identity.ruleJudge())
			).pipe(Option.getOrUndefined),
			"the judge"
		)
		const walk = Arr.filter(
			judge.body.slice(
				0,
				defined(
					Arr.findFirstIndex(judge.body, (s) => sets([s], walkedNames.tags)).pipe(
						Option.getOrUndefined
					),
					"the judge's first walk"
				) + 1
			),
			(s) => s.kind !== "if"
		)
		const created = createdOf(installation, judge)
		yield* values(routineAdviceHeld(judge.fn), [])
		yield* values(
			undoneRead(
				created,
				created.body.declare,
				walk,
				{ kind: "plVar", name: walkedNames.tids },
				{ kind: "plVar", name: walkedNames.tags }
			),
			[]
		)
		const read = yield* undoneValues(values)
		return { tids: read.detail, tags: read.hint }
	})

/**
 * The function of the judge that sets `variable`, a delta it claims or a selection it makes (physical/ddl/rules.ts
 * addRules's nettings, partBody): the first among the judge's functions whose body sets it, a delta's netting, which
 * claims and nets it from the walked rows, or a part, which makes a selection; every part that claims a delta claims it
 * off the row its netting logged.
 */
const partSetting = (installation: Installation, variable: string): JudgeFunction =>
	defined(
		Arr.findFirst(judgeFunctionsOf(installation), (f) => sets(f.body, variable)).pipe(
			Option.getOrUndefined
		),
		`the part that sets ${variable}`
	)

/**
 * The judge's first walk's dispatch over the walked tags (physical/ddl/rules.ts markedDue): the FOR over the distinct
 * walked tags that marks each tag's parts due and runs its table's netting, which logs the netted row a part claims
 * from, with the judge's declarations it reads.
 */
const nettingDispatchOf = (installation: Installation) => {
	const judge = defined(
		Arr.findFirst(
			judgeFunctionsOf(installation),
			(f) => f.fn.name === identifierOf(identity.ruleJudge())
		).pipe(Option.getOrUndefined),
		"the judge"
	)
	return {
		dispatch: defined(
			Arr.findFirst(judge.body, (s) =>
				s.kind === "forQuery" && Arr.contains(s.variables, "__tag") ? Option.some(s) : Option.none()
			).pipe(Option.getOrUndefined),
			"the judge's dispatch over its first walk's tags"
		),
		declare: createdOf(installation, judge).body.declare
	}
}

/**
 * The value of `variable` of a function of the judge's (`partSetting`) as it sets it where the transaction's log holds
 * what it holds now, as text: the walked rows the judge would pass a netting (`walkedOf`), and for a part the netted
 * rows the judge's dispatch over them logs (`nettingDispatchOf`); then the function's body up to the statement that sets
 * `variable` last: a netting's claim of its deltas, each netted where it is a side of news (physical/ddl/deltas.ts
 * loggedRows, netted), or a part's claims off the netted rows and its making of its selections (deltas.ts
 * selectionsMade), never a call of a block; run in one block, under the function's advice, and undone (`undoneRead`):
 * the rows `variable` holds, the empty array where none stands.
 */
const partValue = <E>(values: Values<E>, installation: Installation, variable: string) =>
	Effect.gen(function* () {
		const part = partSetting(installation, variable)
		const walked = yield* walkedOf(values, installation)
		const created = createdOf(installation, part)
		const isPart = part.params.has(nettedNames.tids)
		const last = Arr.findLastIndex(part.body, (s) => sets([s], variable)).pipe(
			Option.getOrUndefined
		)
		const netting = isPart ? Option.some(nettingDispatchOf(installation)) : Option.none()
		const declared = [
			...Arr.map(created.params, (p) => ({ name: p.name, type: p.type })),
			...created.body.declare
		]
		const judgeDeclared = Option.match(netting, {
			onNone: () => [],
			onSome: (n) => Arr.filter(n.declare, (d) => !Arr.some(declared, (o) => o.name === d.name))
		})
		/** `name`, a variable of the block, set to `text` (`givenIn`). */
		const given = (name: string, text: unknown): PlStatement =>
			givenIn(
				name,
				defined(
					Arr.findFirst([...declared, ...judgeDeclared], (d) =>
						d.name === name ? Option.some(d.type) : Option.none()
					).pipe(Option.getOrUndefined),
					`the type of ${name}`
				),
				text
			)
		yield* values(routineAdviceHeld(part.fn), [])
		yield* values(
			undoneRead(
				created,
				[...declared, ...judgeDeclared],
				[
					given(walkedNames.tids, walked.tids),
					given(walkedNames.tags, walked.tags),
					...Option.match(netting, {
						onNone: () => [],
						onSome: (n) => [
							given(nettedNames.tids, "{}"),
							given(nettedNames.tags, "{}"),
							given("__due", "{}"),
							n.dispatch
						]
					}),
					...part.body.slice(0, defined(last, `the statement that sets ${variable}`) + 1)
				],
				{ kind: "plVar", name: variable },
				lit.text("", types.text)
			),
			[]
		)
		const read = yield* undoneValues(values)
		return read.detail
	})

/**
 * The rows of the delta `delta` a part of the judge claims from the transaction's log as it holds them now, as text,
 * netted where it is a side of news (`partValue`): what the part passes each block that reads the delta whole.
 */
export const nettedValue = <E>(
	values: Values<E>,
	installation: Installation,
	delta: string
): Effect.Effect<unknown, E> => partValue(values, installation, delta)

/**
 * The value of the argument `variable` of a block of the judge's as its part passes it where the transaction's log holds
 * what it holds now, as text (`partValue`): a delta the part claims, or a selection it makes of one.
 */
const argumentValue = <E>(
	values: Values<E>,
	installation: Installation,
	variable: string
): Effect.Effect<unknown, E> => partValue(values, installation, variable)

/**
 * `query`, a query of the judge's routine `routine`, as a session sends it where the transaction's log holds what it
 * holds now: its text, each variable it reads a placeholder of its type, and each one's value as the judge would pass it
 * (`argumentValue`), so a measurement runs the routine's query over the rows the judge would read, read before anything
 * runs the judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, whose claim empties the log.
 */
export const boundQuery = <E>(
	values: Values<E>,
	installation: Installation,
	routine: JudgeFunction,
	query: OperandSelect
): Effect.Effect<{ readonly sql: string; readonly params: ReadonlyArray<unknown> }, E> =>
	Effect.gen(function* () {
		const bound = readVariables((t) => t.select(query), routine)
		const params = yield* Effect.forEach(bound, (b) => argumentValue(values, installation, b.name))
		const transform = new Transform({
			...identityHooks,
			expr: (x) => (x.kind === "plVar" ? boundOver(x, bound) : x)
		})
		return { sql: printPlannedQuery({ kind: "query", query: transform.select(query) }), params }
	})

/**
 * Whether the judge runs `statement` over the transaction's log as it holds it now: where an argument of its block
 * holds a row (`argumentValue`), since a part calls each block where one does (physical/ddl/rules.ts partBody). Read
 * before anything runs the judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, whose claim empties the log.
 */
export const runsNow = <E>(
	values: Values<E>,
	installation: Installation,
	statement: JudgeStatement
): Effect.Effect<boolean, E> =>
	Effect.map(
		Effect.forEach([...statement.routine.params.keys()], (name) =>
			argumentValue(values, installation, name)
		),
		(held) => Arr.some(held, (a) => a !== "{}")
	)

/**
 * Each of `statements` the judge runs over the transaction's deltas, in their order, explained (EXPLAIN ANALYZE) as it
 * runs it: each statement whose block's arguments hold a row at its turn (physical/ddl/rules.ts partBody), each argument
 * its value as the judge would pass it over the log as it stands then (`argumentValue`), and each variable of its block
 * it reads the value a statement of the block before it set it to (`setValue`), read before that statement ran, under
 * its block's advice (test/support/advice-held.ts routineAdviceHeld). An upkeep's write runs, as EXPLAIN ANALYZE runs a
 * write, an INTO's WITH's among them, so its stored table's captures log the rows it writes into the deltas it `writes`,
 * which the statements after it read, as phase A's writes do for phase B (rules.ts addRules); its writes stand after
 * the measurement, as the judge's would, so a case that measures again first ends the transaction or runs the judge,
 * and measures over a write of its own. Explained before anything runs the judge, SET CONSTRAINTS ALL IMMEDIATE or
 * COMMIT, whose claim deletes the log's rows, so a statement explained after it reads no row. A case writes through the
 * captures of `installation`, explains, and only then runs the judge, or defers it to a COMMIT it never reaches. The one
 * measurement of the judge's statements every property makes: one where no explained statement's arguments hold a row
 * is refused, so no bound over the judge's work holds over a log the judge claimed.
 */
export const judgeRun = <S extends JudgeStatement, E>(
	values: Values<E>,
	installation: Installation,
	statements: ReadonlyArray<S>
): Effect.Effect<ReadonlyArray<JudgePlan<S>>, E> =>
	Effect.gen(function* () {
		const plans: Array<JudgePlan<S>> = []
		/** The values the statements measured so far set their blocks' variables to, by block and variable. */
		const set = new Map<string, Map<string, unknown>>()
		for (const statement of statements) {
			const routine = statement.routine
			const block = printObjectName(routine.fn)
			const names = [...routine.params.keys()]
			const held = yield* Effect.forEach(names, (name) => argumentValue(values, installation, name))
			if (!Arr.some(held, (a) => a !== "{}")) {
				continue
			}
			const known = new Map([...Arr.zip(names, held), ...(set.get(block) ?? [])])
			const planned = plannedOf(statement)
			const given = Arr.map(readVariables(planned.sql, routine), (b) => {
				assert.ok(
					known.has(b.name),
					`${b.name}, which a statement of ${routine.fn.name} reads, an argument of it or a variable a statement before it sets`
				)
				return { ...b, text: known.get(b.name) }
			})
			const transform = new Transform({
				...identityHooks,
				expr: (x) => (x.kind === "plVar" ? boundOver(x, given) : x)
			})
			yield* values(routineAdviceHeld(routine.fn), [])
			const sets = yield* Effect.forEach(planned.sets, ({ variable, by }) =>
				Effect.map(
					setValue(values, installation, routine, given, by, variable),
					(text) => [variable, text] as const
				)
			)
			plans.push({
				statement,
				plan: yield* explained(
					values,
					planned.sql(transform),
					Arr.map(given, (g) => g.text)
				)
			})
			set.set(block, new Map([...(set.get(block) ?? []), ...sets]))
		}
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(plans),
			"a judged statement reads a delta the transaction's captures logged a row into (explain before SET CONSTRAINTS ALL IMMEDIATE or COMMIT runs the judge, whose claim empties the log)"
		)
		return plans
	})

/**
 * Each of `statements`, rules' tests, the judge runs over the transaction's deltas, explained (`judgeRun`): the
 * measurement of a property of a rule's statements, which reads each plan beside its raise or its query.
 */
export const judgedPlans = <E>(
	values: Values<E>,
	installation: Installation,
	statements: ReadonlyArray<JudgedStatement>
): Effect.Effect<ReadonlyArray<JudgedPlan>, E> => {
	const functions = judgeFunctionsOf(installation)
	/** The block whose body tests a rule by `statement`. */
	const routineOf = (statement: JudgedStatement): JudgeFunction =>
		defined(
			Arr.findFirst(functions, (f) =>
				Arr.some(judgedStatementsIn(f.body), (s) => s.query === statement.query)
			).pipe(Option.getOrUndefined),
			"the judge's block holding a judged statement"
		)
	return Effect.map(
		judgeRun(
			values,
			installation,
			Arr.map(statements, (statement) => ruleStatementOf(routineOf(statement), statement))
		),
		(plans) =>
			Arr.map(plans, (p): JudgedPlan => ({ statement: p.statement.statement, plan: p.plan }))
	)
}

/**
 * Each statement of the upkeep of stored relation `relation` (`upkeepRunsOf`) explained (EXPLAIN ANALYZE) over the
 * transaction's log as the judge would run it (`judgeRun`), in its body's order, the removal's effect before the INSERT,
 * its writes standing after: what a case whose transaction rolls back whole explains itself, before anything runs the
 * judge, SET CONSTRAINTS ALL IMMEDIATE or COMMIT, whose claim empties the log.
 */
export const upkeepRuns = <E>(
	values: Values<E>,
	installation: Installation,
	relation: string
): Effect.Effect<ReadonlyArray<PlanNode>, E> =>
	Effect.map(
		judgeRun(
			values,
			installation,
			Arr.filter(upkeepJudgeStatementsOf(installation), (s) => s.relation === relation)
		),
		(plans) => Arr.map(plans, (p) => p.plan)
	)

/** The rows a scan reads a loop: its output and what its filters removed. */
export const scannedRowsOf = (n: PlanNode): number =>
	n.actualRows + n.rowsRemovedByFilter + n.rowsRemovedByIndexRecheck

/**
 * The table a plan node reads rows of, when it scans one: a sequential, index, index-only, bitmap heap or TID scan's
 * relation. A bitmap index scan's entries are its heap scan's rows, but those that rolled-back cases left in the
 * database's indexes besides, which no visible row answers.
 */
export const scannedTableOf = (n: PlanNode): Option.Option<string> =>
	n.nodeType !== "Bitmap Index Scan" && Str.endsWith(" Scan")(n.nodeType)
		? n.relation
		: Option.none()

/**
 * A read's work: its work as its scans read it (`scannedWork`) and every row each scan of a CTE reads over all of its
 * loops, its output and what its filter removed, where a CTE read at a correlated row's value is scanned whole for each
 * such row. A table the read's plan reads whole counts every row it reads, as any other read does: under its carried
 * advice the plan is the compiler's proof, and a whole read is one it proved (test/support/advice.ts).
 */
export const readWork = (plan: PlanNode): number =>
	scannedWork(plan) +
	Arr.reduce(
		Arr.filter(Arr.fromIterable(planNodes(plan)), (n) => n.nodeType === "CTE Scan"),
		0,
		(sum, n) => sum + scannedRows(n)
	)

/**
 * A plan's work as its scans read it: every row each scan of a stored relation reads (rowsRead) and each read of a
 * delta's array yields (rowsGenerated), over all of their loops. A row is counted where a scan reads it, never again at
 * a node it passes through: PostgreSQL sorted a touched group's two attempts read by (child, n) beside a few hundred
 * groups, and read them in order by the primary key beside a thousand, the same two rows read either way
 * (rule-aggregate.test.ts's locality).
 */
export const scannedWork = (plan: PlanNode): number => rowsRead(plan) + rowsGenerated(plan)

/**
 * The judge's work at COMMIT of `sqls`, run in order on `session` in a transaction rolled back, before the judge reads
 * its deltas (`judgeRun`): each statement it runs over them, every judge statement of `installation`'s
 * (`judgeStatementsOf`), as phase A runs them, explained with ANALYZE and BUFFERS.
 */
export const judgeWorkOf = (
	installation: Installation,
	session: Pick<RawSession, "begin" | "query" | "values" | "rollback">,
	sqls: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		yield* session.begin
		const work = yield* Effect.onError(
			Effect.gen(function* () {
				for (const sql of sqls) {
					yield* session.query(sql, [])
				}
				return yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installation,
					judgeStatementsOf(installation)
				)
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		return work
	})

/** How a report names a rule's test: each by the rule it raises under (`raisedRule`), or all alike. */
export type RuleTestNaming = "by its rule" | "alike"

/** A statement of the judge, named for a report: an upkeep's write by its relation, a rule's test as `rules` names it. */
export const judgeStatementName = (statement: JudgeStatement, rules: RuleTestNaming): string => {
	switch (statement.kind) {
		case "upkeep":
			return `the ${upkeepWriteOf(statement.run).kind} of ${statement.relation}'s upkeep`
		case "rule":
			switch (rules) {
				case "by its rule":
					return `a test of rule ${Formatter.format(raisedRule(statement.statement))}`
				case "alike":
					return "a rule's test"
			}
	}
}

/** Each statement of a judge's run, named (`judgeStatementName`), with its work (`scannedWork`). */
export const measuredWork = (
	plans: ReadonlyArray<JudgePlan<JudgeStatement>>,
	rules: RuleTestNaming
) =>
	Arr.map(plans, (p) => ({
		statement: judgeStatementName(p.statement, rules),
		rows: scannedWork(p.plan)
	}))

/** Statements run as one transaction committed on `session`, the judge run at its COMMIT, rolled back where one fails. */
export const committedJudged = (
	session: Pick<RawSession, "begin" | "query" | "commit" | "rollback">,
	statements: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		yield* session.begin
		for (const sql of statements) {
			yield* Effect.onError(session.query(sql, []), () => Effect.ignore(session.rollback))
		}
		yield* session.commit
	})
