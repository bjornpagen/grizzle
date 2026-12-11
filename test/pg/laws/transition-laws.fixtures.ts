/**
 * The transition box's schema, calls and oracle (test/pg/laws/transition-laws.test.ts): laws over entered(R), step(R)
 * and exited(R) of open relations, judged at COMMIT over each call's net change.
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import {
	check,
	contained,
	empty,
	entered,
	exited,
	key,
	mutable,
	on,
	relation,
	schema,
	select,
	step,
	unit
} from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { refusalOf } from "#test/support/substrate.ts"

/** A learner's sign at a place: its window's number and the instant it runs to, never removed. */
const Sign = relation("Sign", { child: int4, at: int4, n: int4, to: int4 }, ["child", "at"])
/** The windows opened, each a learner's number: inserted, never changed. */
const Open = relation("Open", { child: int4, n: int4 }, ["child", "n"])
/** A learner's mark at a place, never removed and never changed once made. */
const Mark = relation("Mark", { child: int4, at: int4, v: int4 }, ["child", "at"])

/**
 * The box: Sign and Mark open in the unit Learner, both kept (empty over their exits); a sign enters at window 0
 * (Starts), its `to` never falls (Grows), a step that moves its window moves it to an opened one (Rolls), a call enters
 * at most one sign of a learner (OneEntered), a mark enters only beside a sign entered at its place in the same call
 * (Marked), and a mark never changes (Still).
 */
const Transitions = schema(
	"Transitions",
	[Sign, Open, Mark],
	[
		unit("Learner", { child: int4 }, "keyed"),
		mutable(Sign),
		mutable(Mark),
		empty("SignsKept", exited(Sign)),
		empty("MarksKept", exited(Mark)),
		check("Starts", entered(Sign), (s) => Logic.eq(s.n, 0)),
		check("Grows", step(Sign), (s) => Logic.ge(s.new_to, s.old_to)),
		contained(
			on(
				select(step(Sign), (s) => Logic.ne(s.new_n, s.old_n)),
				"child",
				"new_n"
			),
			on(Open, "child", "n")
		),
		key(on(entered(Sign), "child")),
		contained(on(entered(Mark), "child", "at"), on(entered(Sign), "child", "at")),
		empty("Still", step(Mark))
	]
)

export const transitionsTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "transition laws",
	content: { schema: Transitions.name, logins: [] },
	versions: [{ schema: Transitions, declarations: noDeclarations }],
	options: {
		label: "transition_laws",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The laws the box states over transitions, each by the name its oracle reports it under. */
type Law = "Starts" | "Grows" | "Rolls" | "OneEntered" | "Marked" | "Still"

/** The SQLSTATE each law raises under: a check's and an empty's 23514, a key's 23505, a containment's 23503. */
const conditionOf: { readonly [L in Law]: string } = {
	Starts: "23514",
	Grows: "23514",
	Still: "23514",
	OneEntered: "23505",
	Rolls: "23503",
	Marked: "23503"
}

/** One write of a call, by direct SQL, at a place of a learner: a sign or a mark put or removed, a window opened. */
type Op =
	| {
			readonly kind: "put sign"
			readonly child: number
			readonly at: number
			readonly n: number
			readonly to: number
	  }
	| { readonly kind: "remove sign"; readonly child: number; readonly at: number }
	| { readonly kind: "put mark"; readonly child: number; readonly at: number; readonly v: number }
	| { readonly kind: "remove mark"; readonly child: number; readonly at: number }
	| { readonly kind: "open"; readonly child: number; readonly n: number }

const small = (max: number): Gen<number> => int(0, max)

/**
 * A call's writes: one to four drawn writes; or a shape no blind draw meets often: a sign entered at window 0 with a
 * mark beside it, the one lawful way a mark enters, so later calls find marks to change; two signs of one learner
 * entered at window 0; a sign removed and put again at its key.
 */
const callGen: Gen<ReadonlyArray<Op>> = (s) =>
	s.draw(
		oneOf<ReadonlyArray<Op>>([
			array(opGen, { min: 1, max: 4 }),
			(t) => {
				const child = t.draw(int(1, 2))
				const at = t.draw(int(1, 2))
				return [
					{ kind: "put sign", child, at, n: 0, to: t.draw(small(2)) },
					{ kind: "put mark", child, at, v: t.draw(small(1)) }
				]
			},
			(t) => {
				const child = t.draw(int(1, 2))
				return [
					{ kind: "put sign", child, at: 1, n: 0, to: t.draw(small(2)) },
					{ kind: "put sign", child, at: 2, n: 0, to: t.draw(small(2)) }
				]
			},
			(t) => {
				const child = t.draw(int(1, 2))
				const at = t.draw(int(1, 2))
				return [
					{ kind: "remove sign", child, at },
					{ kind: "put sign", child, at, n: t.draw(small(2)), to: t.draw(small(2)) }
				]
			}
		])
	)

const opGen: Gen<Op> = (s) => {
	const kind = s.draw(
		element(["put sign", "remove sign", "put mark", "remove mark", "open"] as const)
	)
	const child = s.draw(int(1, 2))
	const at = s.draw(int(1, 2))
	switch (kind) {
		case "put sign":
			return { kind, child, at, n: s.draw(small(2)), to: s.draw(small(2)) }
		case "remove sign":
		case "remove mark":
			return { kind, child, at }
		case "put mark":
			return { kind, child, at, v: s.draw(small(1)) }
		case "open":
			return { kind, child, n: s.draw(small(2)) }
	}
}

/** A case: its calls in order, each a transaction's writes, judged at its COMMIT. */
interface TransitionCase {
	readonly calls: ReadonlyArray<ReadonlyArray<Op>>
}

export const caseGen: Gen<TransitionCase> = (s) => ({
	calls: s.draw(array(callGen, { min: 1, max: 5 }))
})

/** A row by its key, the box's state of one relation. */
type Rows<R> = ReadonlyMap<string, R>

interface SignRow {
	readonly child: number
	readonly at: number
	readonly n: number
	readonly to: number
}

interface MarkRow {
	readonly child: number
	readonly at: number
	readonly v: number
}

/** The box's state: each relation's rows by key. */
interface State {
	readonly signs: Rows<SignRow>
	readonly marks: Rows<MarkRow>
	readonly opened: ReadonlySet<string>
}

const keyOf = (child: number, at: number): string => `${child}:${at}`

const emptyState: State = { signs: new Map(), marks: new Map(), opened: new Set() }

/** The state one write leaves. */
const applied = (state: State, op: Op): State => {
	switch (op.kind) {
		case "put sign":
			return {
				...state,
				signs: new Map([...state.signs, [keyOf(op.child, op.at), op] as const])
			}
		case "remove sign": {
			const signs = new Map(state.signs)
			signs.delete(keyOf(op.child, op.at))
			return { ...state, signs }
		}
		case "put mark":
			return {
				...state,
				marks: new Map([...state.marks, [keyOf(op.child, op.at), op] as const])
			}
		case "remove mark": {
			const marks = new Map(state.marks)
			marks.delete(keyOf(op.child, op.at))
			return { ...state, marks }
		}
		case "open":
			return { ...state, opened: new Set([...state.opened, keyOf(op.child, op.n)]) }
	}
}

/** A relation's transitions over a call, the primary key partition of its net change: its entered rows and steps. */
const transitionsOf = <R>(
	before: Rows<R>,
	after: Rows<R>,
	same: (a: R, b: R) => boolean
): { readonly entered: ReadonlyArray<R>; readonly steps: ReadonlyArray<readonly [R, R]> } => ({
	entered: Arr.flatMap([...after], ([k, row]) => (before.has(k) ? [] : [row])),
	steps: Arr.flatMap([...after], ([k, row]): ReadonlyArray<readonly [R, R]> => {
		const old = before.get(k)
		return old === undefined || same(old, row) ? [] : [[old, row]]
	})
})

/** The laws a call from `before` to `after` breaks: the oracle, the laws restated over the two states apart. */
const brokenBy = (before: State, after: State): ReadonlySet<Law> => {
	const signs = transitionsOf(before.signs, after.signs, (a, b) => a.n === b.n && a.to === b.to)
	const marks = transitionsOf(before.marks, after.marks, (a, b) => a.v === b.v)
	const broken = new Set<Law>()
	if (Arr.some(signs.entered, (s) => s.n !== 0)) {
		broken.add("Starts")
	}
	if (Arr.some(signs.steps, ([o, n]) => n.to < o.to)) {
		broken.add("Grows")
	}
	if (Arr.some(signs.steps, ([o, n]) => n.n !== o.n && !after.opened.has(keyOf(n.child, n.n)))) {
		broken.add("Rolls")
	}
	if (new Set(Arr.map(signs.entered, (s) => s.child)).size < signs.entered.length) {
		broken.add("OneEntered")
	}
	const enteredSigns = new Set(Arr.map(signs.entered, (s) => keyOf(s.child, s.at)))
	if (Arr.some(marks.entered, (m) => !enteredSigns.has(keyOf(m.child, m.at)))) {
		broken.add("Marked")
	}
	if (marks.steps.length > 0) {
		broken.add("Still")
	}
	return broken
}

/** The SQL of one write over the state it is written at: a put an insert where its key holds no row, else an update. */
const statementOf = (installed: Installed, state: State, op: Op): Option.Option<string> => {
	const n = namesOf(installed)
	const sign = n.table(Sign)
	const mark = n.table(Mark)
	const signKey = (o: { readonly child: number; readonly at: number }) =>
		`${n.column(Sign, "child")} = ${o.child} AND ${n.column(Sign, "at")} = ${o.at}`
	const markKey = (o: { readonly child: number; readonly at: number }) =>
		`${n.column(Mark, "child")} = ${o.child} AND ${n.column(Mark, "at")} = ${o.at}`
	switch (op.kind) {
		case "put sign":
			return Option.some(
				state.signs.has(keyOf(op.child, op.at))
					? `UPDATE ${sign} SET ${n.column(Sign, "n")} = ${op.n}, ${n.column(Sign, "to")} = ${op.to} WHERE ${signKey(op)}`
					: `INSERT INTO ${sign} (${n.column(Sign, "child")}, ${n.column(Sign, "at")}, ${n.column(Sign, "n")}, ${n.column(Sign, "to")}) VALUES (${op.child}, ${op.at}, ${op.n}, ${op.to})`
			)
		case "remove sign":
			return state.signs.has(keyOf(op.child, op.at))
				? Option.some(`DELETE FROM ${sign} WHERE ${signKey(op)}`)
				: Option.none()
		case "put mark":
			return Option.some(
				state.marks.has(keyOf(op.child, op.at))
					? `UPDATE ${mark} SET ${n.column(Mark, "v")} = ${op.v} WHERE ${markKey(op)}`
					: `INSERT INTO ${mark} (${n.column(Mark, "child")}, ${n.column(Mark, "at")}, ${n.column(Mark, "v")}) VALUES (${op.child}, ${op.at}, ${op.v})`
			)
		case "remove mark":
			return state.marks.has(keyOf(op.child, op.at))
				? Option.some(`DELETE FROM ${mark} WHERE ${markKey(op)}`)
				: Option.none()
		case "open":
			return state.opened.has(keyOf(op.child, op.n))
				? Option.none()
				: Option.some(
						`INSERT INTO ${n.table(Open)} (${n.column(Open, "child")}, ${n.column(Open, "n")}) VALUES (${op.child}, ${op.n})`
					)
	}
}

export type TransitionFeature =
	| `${Law} refused`
	| "a step accepted"
	| "a sign removed and put again, judged as its step"
	| "a change undone in its call, no transition"

export const transitionFeatures: readonly [TransitionFeature, ...Array<TransitionFeature>] = [
	"Starts refused",
	"Grows refused",
	"Rolls refused",
	"OneEntered refused",
	"Marked refused",
	"Still refused",
	"a step accepted",
	"a sign removed and put again, judged as its step",
	"a change undone in its call, no transition"
]

/**
 * Each call of a case, in order, on the case's one transaction: the constraints deferred, its writes by direct SQL,
 * each against the state the call has left so far, then the judge run (SET CONSTRAINTS ALL IMMEDIATE), which judges
 * the call's net change and clears its deltas. The call is refused exactly when the oracle finds a law it breaks, under
 * the SQLSTATE of one of them; the case ends at its first refusal, which leaves its transaction aborted.
 */
export const runTransitions = (
	installed: Installed,
	connection: PgConnection,
	drawn: TransitionCase,
	c: Case<TransitionFeature>
) =>
	Effect.gen(function* () {
		let state = emptyState
		for (const [i, call] of drawn.calls.entries()) {
			const where = `${Formatter.format(drawn)}, at call ${i}`
			yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
			const before = state
			const sql: Array<string> = []
			for (const op of call) {
				const statement = statementOf(installed, state, op)
				if (Option.isSome(statement)) {
					sql.push(statement.value)
					state = applied(state, op)
				}
			}
			const broken = brokenBy(before, state)
			const refusal = yield* refusalOf(
				Effect.forEach([...sql, "SET CONSTRAINTS ALL IMMEDIATE"], (s) => connection.query(s, []), {
					discard: true
				})
			)
			assert.equal(
				Option.isSome(refusal),
				broken.size > 0,
				`the call was ${Option.isSome(refusal) ? `refused (${Formatter.format(refusal)})` : "accepted"} where it breaks ${broken.size > 0 ? Arr.join([...broken], ", ") : "no law"}, ${where}`
			)
			if (Option.isSome(refusal)) {
				assert.ok(
					Arr.some([...broken], (law) => conditionOf[law] === refusal.value.code),
					`refused under ${refusal.value.code}, the condition of a law it breaks (${Arr.join([...broken], ", ")}), ${where}`
				)
				for (const law of broken) {
					c.note(`${law} refused`)
				}
				return
			}
			const touched = Arr.flatMap(call, (op) =>
				op.kind === "put sign" ? [keyOf(op.child, op.at)] : []
			)
			if (
				Arr.some(touched, (k) => {
					const old = before.signs.get(k)
					const now = state.signs.get(k)
					return old !== undefined && now !== undefined && (old.n !== now.n || old.to !== now.to)
				})
			) {
				c.note("a step accepted")
				if (
					Arr.some(
						call,
						(op) =>
							op.kind === "remove sign" &&
							before.signs.has(keyOf(op.child, op.at)) &&
							state.signs.has(keyOf(op.child, op.at))
					)
				) {
					c.note("a sign removed and put again, judged as its step")
				}
			}
			if (
				sql.length > 1 &&
				Arr.every([...before.signs], ([k, row]) => {
					const now = state.signs.get(k)
					return now !== undefined && now.n === row.n && now.to === row.to
				}) &&
				state.signs.size === before.signs.size &&
				Arr.some(call, (op) => op.kind === "put sign" && before.signs.has(keyOf(op.child, op.at)))
			) {
				c.note("a change undone in its call, no transition")
			}
		}
	})
