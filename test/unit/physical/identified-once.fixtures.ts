/** What the property of identified-once.test.ts reads: its space, the statements a sketch installs, and its model. */

import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { defined } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen, int, subarray } from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num, Option, Order } from "effect"
import { definerTrigger } from "#compiler/physical/ddl/definer.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { Expr, ObjectName, PlFunction, PlStatement, SqlStatement } from "#compiler/sql/ast.ts"
import {
	core,
	eq,
	lit,
	objectName,
	operandSelect,
	qualifiedCall,
	subquery,
	target,
	types
} from "#compiler/sql/build.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** An event a sketched trigger fires on. */
type Fired = "insert" | "update" | "delete"

const firings = ["insert", "update", "delete"] as const satisfies ReadonlyArray<Fired>

/** A call of one of s.f0 to s.f3: of NEW.c where it reads a row of its trigger's relation, else of nothing. */
interface Called {
	readonly fn: number
	readonly row: boolean
}

/** A statement of a sketched body: a PERFORM of a call, or a RAISE whose options are calls. */
type Stmt =
	| { readonly kind: "perform"; readonly call: Called }
	| { readonly kind: "raise"; readonly options: ReadonlyArray<Called> }

/** An IF's condition: TG_OP compared with an event's spelling, which the event decides, or a call, which none does. */
type Condition =
	| { readonly kind: "tgOp"; readonly event: Fired }
	| { readonly kind: "call"; readonly call: Called }

/** A branch of a sketched IF: its condition and its body. */
interface Branch {
	readonly condition: Condition
	readonly body: Block
}

/** A sketched IF: its branches and its ELSE. */
interface Branching {
	readonly branches: NonEmptyReadonlyArray<Branch>
	readonly else: Block
}

/** A sketched body: statements, an IF where it has one, statements. */
interface Block {
	readonly before: ReadonlyArray<Stmt>
	readonly branching: Branching | undefined
	readonly after: ReadonlyArray<Stmt>
}

/** How a sketched relation runs one trigger function: the events it runs it on, and by what trigger. */
interface Attachment {
	readonly events: ReadonlyArray<Fired>
	/** A capture of each event, or one constraint trigger of them all. */
	readonly form: "capture" | "constraint"
}

/**
 * An installation's PL/pgSQL functions and its triggers: one or two trigger functions, s.trig0 and s.trig1; a routine
 * no trigger runs, s.routine, where it has one; and one or two relations, s.r0 and s.r1, each with an attachment of
 * each trigger function.
 */
interface Sketch {
	readonly triggers: NonEmptyReadonlyArray<Block>
	readonly routine: Block | undefined
	readonly tables: NonEmptyReadonlyArray<ReadonlyArray<Attachment>>
}

/** A call of one of four functions, of NEW.c or of none where `rows`, the body a trigger function's, else of none. */
const calledGen =
	(rows: boolean): Gen<Called> =>
	(source) => ({ fn: source.draw(int(0, 3)), row: rows && source.draw(boolean) })

/** A PERFORM or a RAISE of up to two options. */
const stmtGen =
	(rows: boolean): Gen<Stmt> =>
	(source) =>
		source.draw(boolean)
			? { kind: "raise", options: source.draw(array(calledGen(rows), { min: 0, max: 2 })) }
			: { kind: "perform", call: source.draw(calledGen(rows)) }

/** A condition: of a trigger function's body, TG_OP's comparison or a call; of a routine's, a call. */
const conditionGen =
	(trigger: boolean): Gen<Condition> =>
	(source) => {
		const event = firings[trigger ? source.draw(int(0, firings.length)) : firings.length]
		return event === undefined
			? { kind: "call", call: source.draw(calledGen(trigger)) }
			: { kind: "tgOp", event }
	}

/** A body of up to four statements and an IF of up to three branches, IFs nested `depth` deep. */
const blockGen =
	(trigger: boolean, depth: number): Gen<Block> =>
	(source) => {
		const statements = array(stmtGen(trigger), { min: 0, max: 2 })
		const branch: Gen<Branch> = (inner) => ({
			condition: inner.draw(conditionGen(trigger)),
			body: inner.draw(blockGen(trigger, depth - 1))
		})
		return {
			before: source.draw(statements),
			branching:
				depth > 0 && source.draw(boolean)
					? {
							branches: [source.draw(branch), ...source.draw(array(branch, { min: 0, max: 2 }))],
							else: source.draw(blockGen(trigger, depth - 1))
						}
					: undefined,
			after: source.draw(statements)
		}
	}

/** An attachment: some of the events, by captures or by a constraint trigger. */
const attachmentGen: Gen<Attachment> = (source) => ({
	events: source.draw(subarray(firings)),
	form: source.draw(element(["capture", "constraint"]))
})

/** The sketches the property draws: one or two trigger functions, a routine or none, one or two relations. */
export const sketchGen: Gen<Sketch> = (source) => {
	const triggers: NonEmptyReadonlyArray<Block> = [
		source.draw(blockGen(true, 2)),
		...source.draw(array(blockGen(true, 2), { min: 0, max: 1 }))
	]
	const routine = source.draw(boolean) ? source.draw(blockGen(false, 2)) : undefined
	const attachments = array(attachmentGen, { min: triggers.length, max: triggers.length })
	return {
		triggers,
		routine,
		tables: [source.draw(attachments), ...source.draw(array(attachments, { min: 0, max: 1 }))]
	}
}

const schema = "s"

/** The function a call calls. */
const calledName = (fn: number): ObjectName => objectName(schema, `f${String(fn)}`)

/** The `k`th trigger function. */
const triggerName = (k: number): ObjectName => objectName(schema, `trig${String(k)}`)

/** The routine no trigger runs. */
export const routineName: ObjectName = objectName(schema, "routine")

/** The `t`th relation. */
const tableName = (t: number): ObjectName => objectName(schema, `r${String(t)}`)

/** TG_OP's spelling of each event. */
const tgOps: { readonly [E in Fired]: string } = {
	insert: "INSERT",
	update: "UPDATE",
	delete: "DELETE"
}

const newC: Expr = { kind: "field", record: { kind: "plSpecial", name: "NEW" }, field: "c" }

const callOf = (c: Called): Expr =>
	qualifiedCall(
		{ kind: "qualified", schema, name: calledName(c.fn).name, volatility: "VOLATILE" },
		c.row ? [newC] : []
	)

/** A call read through a sub-query, `(SELECT <call>)`: an expression PL/pgSQL runs through the executor, so a call of
 * its body makes its entry (physical/planned/graph.ts `executed`), where the bare call is a simple expression. */
const executedOf = (c: Called): Expr =>
	subquery(writtenSublink, () => operandSelect(core([target(callOf(c))], [], [])))

const statementOf = (s: Stmt): PlStatement => {
	switch (s.kind) {
		case "perform":
			return {
				kind: "perform",
				query: core([target(callOf(s.call))], [], [])
			}
		case "raise":
			return {
				kind: "raise",
				message: "refused",
				using: Arr.map(s.options, (o, i) => ({
					option: i === 0 ? "DETAIL" : "HINT",
					value: executedOf(o)
				}))
			}
	}
}

const conditionOf = (condition: Condition): Expr => {
	switch (condition.kind) {
		case "tgOp":
			return eq({ kind: "plSpecial", name: "TG_OP" }, lit.text(tgOps[condition.event], types.text))
		case "call":
			return executedOf(condition.call)
	}
}

const branchingOf = (b: Branching): PlStatement => ({
	kind: "if",
	branches: mapNonEmpty(b.branches, (branch) => ({
		condition: conditionOf(branch.condition),
		body: blockOf(branch.body)
	})),
	else: blockOf(b.else)
})

const blockOf = (b: Block): ReadonlyArray<PlStatement> => [
	...Arr.map(b.before, statementOf),
	...(b.branching === undefined ? [] : [branchingOf(b.branching)]),
	...Arr.map(b.after, statementOf)
]

const routineOf = (b: Block): PlFunction => ({
	kind: "createFunction",
	advice: noAdvice,
	language: "plpgsql",
	runsUnder: "closedPath",
	name: routineName,
	params: [],
	returns: "boolean",
	volatility: "VOLATILE",
	parallel: "UNSAFE",
	security: "DEFINER",
	body: { declare: [], body: appendNonEmpty(blockOf(b), { kind: "return", value: lit.bool(true) }) }
})

/** The triggers by which relation `t` runs trigger function `k` as attachment `a` says. */
const attachedOf = (t: number, k: number, a: Attachment): ReadonlyArray<SqlStatement> => {
	const named = `${String(t)}_${String(k)}`
	switch (a.form) {
		case "capture":
			return Arr.map(a.events, (event): SqlStatement => ({
				kind: "createTransitionTrigger",
				name: `capture_${named}_${event}`,
				table: tableName(t),
				event,
				function: triggerName(k),
				twin: { kind: "alone" }
			}))
		case "constraint":
			return isNonEmpty(a.events)
				? [
						{
							kind: "createConstraintTrigger",
							name: `constraint_${named}`,
							table: tableName(t),
							events: mapNonEmpty(a.events, (event) =>
								event === "update" ? { kind: "update", columns: ["c"] } : { kind: event }
							),
							when: [],
							function: triggerName(k)
						}
					]
				: []
	}
}

/** The statements of the installation `sketch` states: its functions, then each relation's triggers. */
export const statementsOf = (sketch: Sketch): ReadonlyArray<SqlStatement> => [
	...Arr.flatMap(sketch.triggers, (b, k) => definerTrigger(triggerName(k), [], blockOf(b))),
	...(sketch.routine === undefined ? [] : [routineOf(sketch.routine)]),
	...Arr.flatMap(sketch.tables, (attachments, t) =>
		Arr.flatMap(attachments, (a, k) => attachedOf(t, k, a))
	)
]

/** What a sketch may reach: the property's situations. */
export type Feature =
	| "one function fired by several events on one table"
	| "one function on two tables"
	| "a branch an event decides against"
	| "a branch an event decides for, before what follows it"
	| "an undecided branch of a trigger's walk"
	| "a nested IF"
	| "a RAISE met"
	| "a row piece met on two tables"
	| "a piece of no row met on two tables"
	| "a capture"
	| "a constraint trigger"
	| "a trigger function no trigger runs"
	| "a routine"

/**
 * A walk of a body as the model states it: as a trigger fired by `event` runs it, or as a call runs it where `event` is
 * none; the queries it plans and each RAISE's it may run, by RAISE, each by the model's key of it; the printed names of
 * the functions it calls, each once.
 */
export interface Walk {
	readonly id: string
	readonly event: Fired | undefined
	readonly fires: "immediate" | "deferred"
	readonly queries: ReadonlySet<string>
	readonly raises: ReadonlyArray<ReadonlySet<string>>
	readonly calls: ReadonlyArray<string>
}

/**
 * What the model states of a sketch's graph: each relation's walks, in its triggers' order; the routine's; how many
 * pieces its bodies hold, each made canonical once; how many identities its walks make, a piece's once on each relation
 * it reads a row of and meets, once where it reads none; and the features the sketch reaches.
 */
interface Modeled {
	readonly tables: ReadonlyArray<{ readonly name: string; readonly walks: ReadonlyArray<Walk> }>
	readonly routine: Walk | undefined
	readonly pieces: number
	readonly identities: number
	readonly reached: ReadonlySet<Feature>
}

const sum = (counts: ReadonlyArray<number>): number => Num.sumAll(counts)

/** The pieces of a statement: a PERFORM's query, a RAISE's options'. */
const stmtPieces = (s: Stmt): number => (s.kind === "perform" ? 1 : s.options.length)

/** The statements of a list up to its first RAISE, that RAISE among them: a RAISE ends its list, so the graph outlines
 * nothing past it. */
const upToRaise = (list: ReadonlyArray<Stmt>): ReadonlyArray<Stmt> =>
	Option.match(
		Arr.findFirstIndex(list, (s) => s.kind === "raise"),
		{ onNone: () => list, onSome: (at) => list.slice(0, at + 1) }
	)

/** Whether a list holds a RAISE, which ends it. */
const raisesIn = (list: ReadonlyArray<Stmt>): boolean => Arr.some(list, (s) => s.kind === "raise")

/** The pieces of a body the graph outlines: its statements' up to a RAISE, and its IF's where no RAISE before it ends
 * the body, each condition of a call one, a test of TG_OP, a simple expression, none. */
const piecesOf = (b: Block): number =>
	raisesIn(b.before)
		? sum(Arr.map(upToRaise(b.before), stmtPieces))
		: sum(Arr.map(b.before, stmtPieces)) +
			sum(Arr.map(upToRaise(b.after), stmtPieces)) +
			(b.branching === undefined
				? 0
				: sum(
						Arr.map(
							b.branching.branches,
							(branch) => (branch.condition.kind === "call" ? 1 : 0) + piecesOf(branch.body)
						)
					) + piecesOf(b.branching.else))

/** Whether a body reaches a RAISE whatever it meets (graph.ts refuses): a RAISE of its own, or an IF every branch and the
 * ELSE of which does. */
const refusesBlock = (b: Block): boolean =>
	raisesIn(b.before) ||
	(b.branching !== undefined &&
		Arr.every(b.branching.branches, (branch) => refusesBlock(branch.body)) &&
		refusesBlock(b.branching.else)) ||
	raisesIn(b.after)

/** Whether a body states anything a walk could meet. */
const stated = (b: Block): boolean =>
	b.before.length > 0 || b.branching !== undefined || b.after.length > 0

/** A piece a walk met: its place among the installation's bodies, whether it reads a row, the relation it ran on. */
interface Met {
	readonly place: string
	readonly row: boolean
	readonly table: string | undefined
}

/**
 * The walk of body `block`, of the function `root` names, as a trigger fired by `event` on `table` runs it, or as a
 * call runs it where both are none: every statement before an IF and after it; each branch's condition in turn, the
 * body of each the event does not decide against, until one the event decides for; the ELSE where none is.
 */
const walkOf = (
	id: string,
	root: string,
	block: Block,
	event: Fired | undefined,
	table: string | undefined,
	fires: Walk["fires"],
	met: Array<Met>,
	reached: Set<Feature>
): Walk => {
	const queries = new Set<string>()
	const raises: Array<ReadonlySet<string>> = []
	const calls = new Set<string>()
	const meet = (place: string, kind: string, c: Called): string => {
		met.push({ place, row: c.row, table })
		calls.add(printObjectName(calledName(c.fn)))
		return `${kind} f${String(c.fn)}(${c.row ? "NEW.c" : ""})${c.row ? ` on ${table ?? "no relation"}` : ""}`
	}
	/** Where the walk adds the queries it meets: its own, or a refusing branch's, each of which is a RAISE's slot. */
	let into = queries
	const statement = (s: Stmt, place: string): void => {
		switch (s.kind) {
			case "perform":
				into.add(meet(place, "perform", s.call))
				return
			case "raise":
				if (s.options.length > 0) {
					reached.add("a RAISE met")
				}
				Arr.forEach(s.options, (o, i) => into.add(meet(`${place} option ${String(i)}`, "expr", o)))
				return
		}
	}
	const test = (condition: Condition, place: string): boolean | undefined => {
		switch (condition.kind) {
			case "tgOp":
				return event === undefined ? undefined : condition.event === event
			case "call":
				into.add(meet(place, "expr", condition.call))
				if (event !== undefined) {
					reached.add("an undecided branch of a trigger's walk")
				}
				return undefined
		}
	}
	const branching = (b: Branching, place: string, depth: number): void => {
		for (const [i, branch] of b.branches.entries()) {
			const at = `${place} branch ${String(i)}`
			const holds = test(branch.condition, `${at} test`)
			if (holds === false && stated(branch.body)) {
				reached.add("a branch an event decides against")
			}
			if (holds !== false) {
				arm(branch.body, `${at} body`, depth + 1)
			}
			if (holds === true) {
				if (i < b.branches.length - 1 || stated(b.else)) {
					reached.add("a branch an event decides for, before what follows it")
				}
				return
			}
		}
		arm(b.else, `${place} else`, depth + 1)
	}
	/** A branch's body: a RAISE's slot of its own where it refuses (refusesBlock), its every query in it, else walked. */
	const arm = (b: Block, place: string, depth: number): void => {
		if (!refusesBlock(b) || into !== queries) {
			return walk(b, place, depth)
		}
		const outer = into
		const slot = new Set<string>()
		into = slot
		walk(b, place, depth)
		into = outer
		raises.push(slot)
	}
	const walk = (b: Block, place: string, depth: number): void => {
		for (const [i, s] of upToRaise(b.before).entries()) {
			statement(s, `${place} before ${String(i)}`)
		}
		if (raisesIn(b.before)) {
			return
		}
		if (b.branching !== undefined) {
			if (depth > 0) {
				reached.add("a nested IF")
			}
			branching(b.branching, `${place} if`, depth)
		}
		for (const [i, s] of upToRaise(b.after).entries()) {
			statement(s, `${place} after ${String(i)}`)
		}
	}
	walk(block, root, 0)
	return {
		id,
		event,
		fires,
		queries,
		raises,
		calls: [...calls]
	}
}

/** The model of the graph of the installation `sketch` states (Modeled). */
export const modelOf = (sketch: Sketch): Modeled => {
	const met: Array<Met> = []
	const reached = new Set<Feature>()
	const tables = Arr.map(sketch.tables, (attachments, t) => {
		const name = printObjectName(tableName(t))
		return {
			name,
			/** Its walks in the order PostgreSQL fires its triggers, by their names (attachedOf), a trigger's events in
			 * their order. */
			walks: Arr.map(
				Arr.sort(
					Arr.flatMap(attachments, (a, k) =>
						Arr.map(a.events, (event) => ({
							a,
							k,
							event,
							trigger:
								a.form === "capture"
									? `capture_${String(t)}_${String(k)}_${event}`
									: `constraint_${String(t)}_${String(k)}`
						}))
					),
					Order.mapInput(Order.String, (w: { readonly trigger: string }) => w.trigger)
				),
				({ a, k, event }) => {
				const block = defined(sketch.triggers[k], "the attachment's trigger function")
				if (a.events.length > 0) {
					reached.add(a.form === "capture" ? "a capture" : "a constraint trigger")
				}
				if (a.events.length > 1) {
					reached.add("one function fired by several events on one table")
				}
				return walkOf(
					`${name} trig${String(k)} ${event}`,
					`trig${String(k)}`,
					block,
					event,
					name,
					a.form === "capture" ? "immediate" : "deferred",
					met,
					reached
				)
			}
			)
		}
	})
	const routine =
		sketch.routine === undefined
			? undefined
			: walkOf(
					"routine",
					"routine",
					sketch.routine,
					undefined,
					undefined,
					"immediate",
					met,
					reached
				)
	if (routine !== undefined) {
		reached.add("a routine")
	}
	for (const k of sketch.triggers.keys()) {
		const on = Arr.filter(
			sketch.tables,
			(attachments) => (attachments[k]?.events.length ?? 0) > 0
		).length
		if (on === 0) {
			reached.add("a trigger function no trigger runs")
		}
		if (on > 1) {
			reached.add("one function on two tables")
		}
	}
	const places = new Map<
		string,
		{ readonly row: boolean; readonly tables: Set<string | undefined> }
	>()
	for (const m of met) {
		const known = places.get(m.place)
		if (known === undefined) {
			places.set(m.place, { row: m.row, tables: new Set([m.table]) })
		} else {
			known.tables.add(m.table)
		}
	}
	for (const place of places.values()) {
		if (place.tables.size > 1) {
			reached.add(
				place.row ? "a row piece met on two tables" : "a piece of no row met on two tables"
			)
		}
	}
	return {
		tables,
		routine,
		pieces:
			sum(Arr.map(sketch.triggers, piecesOf)) +
			(sketch.routine === undefined ? 0 : piecesOf(sketch.routine)),
		identities: sum(Arr.map([...places.values()], (place) => (place.row ? place.tables.size : 1))),
		reached
	}
}

/** A walk's slots of queries: its own, and each RAISE's, by RAISE. */
export const slotsOf = <K>(walk: {
	readonly id: string
	readonly queries: Iterable<K>
	readonly raises: ReadonlyArray<Iterable<K>>
}): ReadonlyArray<readonly [K, string]> => [
	...Arr.map([...walk.queries], (q) => [q, `${walk.id} queries`] as const),
	...Arr.flatMap(walk.raises, (raise, i) =>
		Arr.map([...raise], (q) => [q, `${walk.id} raise ${String(i)}`] as const)
	)
]

/** Which slots each query is in, the queries named by nothing but the slots they share: a signature of numbering. */
export const signatureOf = (
	slots: ReadonlyArray<readonly [unknown, string]>
): ReadonlyArray<string> => {
	const by = new Map<unknown, Array<string>>()
	for (const [query, slot] of slots) {
		const known = by.get(query)
		if (known === undefined) {
			by.set(query, [slot])
		} else {
			known.push(slot)
		}
	}
	return Arr.map([...by.values()], (each) => Arr.join(Arr.sort(each, Order.String), " | "))
}
