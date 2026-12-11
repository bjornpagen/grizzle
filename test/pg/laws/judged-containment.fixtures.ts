/** What the properties of judged-containment.test.ts read: their schemas and templates, their spaces, each case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, String as Str } from "effect"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import {
	contained,
	key,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { heightsOf, type PgClassState, standIn } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { refusalOf } from "#test/support/substrate.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"

/** A target a write changes: mutable in a unit of its own, its name a declared key of its own, open or closed. */
const T = relation("T", { t: int4, name: int4, open: int4 }, ["t"])
/** A closed source keyed apart from T, naming a T by its key. */
const A = relation("A", { a: int4, t: int4 }, ["a"])
/** A closed source naming a T by its declared key, which an update of T's name moves. */
const B = relation("B", { b: int4, name: int4 }, ["b"])
/** A mutable source, whose live rows name an open T: a containment between two selected sides. */
const C = relation("C", { c: int4, t: int4, live: int4 }, ["c"])
/** A closed source in T's own unit, keyed by T's key first. */
const D = relation("D", { t: int4, k: int4 }, ["t", "k"])
/** A closed target, which no write changes, and its closed source. */
const E = relation("E", { e: int4 }, ["e"])
const F = relation("F", { f: int4, e: int4 }, ["f"])
/** A closed source whose weighted rows name a T open by a computed value: both sides selected by a computed value. */
const G = relation("G", { g: int4, t: int4, w: int4 }, ["g"])

/**
 * The oracle's schema: four containments into T, which a write deletes from and changes in place, the rule judge's
 * (laws/model/plan.ts targetChanges), and one into the closed E, its foreign key:
 *
 * - A(t) in T(t): plain, across units, into T's primary key;
 * - B(name) in T(name): plain, into T's declared key, which an update of a T's name re-keys;
 * - C(t) where live = 1 in T(t) where open = 1: two selected sides, C mutable, so an update of either moves a row into
 *   or out of its side;
 * - D(t) in T(t): plain, inside T's unit;
 * - G(t) where w + 1 = 2 in T(t) where open + 1 = 2: both sides selected by a computed value, which a generated column
 *   would compute, so an update of a T's openness moves it out of the side;
 * - F(e) in E(e): plain, into a closed target, native.
 */
const Judged = schema(
	"JudgedContainment",
	[T, A, B, C, D, E, F, G],
	[
		unit("Tu", { t: int4 }, "keyed"),
		unit("Cu", { c: int4 }, "keyed"),
		mutable(T),
		mutable(C),
		key(on(T, "name")),
		contained(on(A, "t"), on(T, "t")),
		contained(on(B, "name"), on(T, "name")),
		contained(
			on(
				select(C, (c) => Logic.eq(c.live, 1)),
				"t"
			),
			on(
				select(T, (t) => Logic.eq(t.open, 1)),
				"t"
			)
		),
		contained(on(D, "t"), on(T, "t")),
		contained(
			on(
				select(G, (g) => Logic.eq(Num.add(g.w, 1), 2n)),
				"t"
			),
			on(
				select(T, (t) => Logic.eq(Num.add(t.open, 1), 2n)),
				"t"
			)
		),
		contained(on(F, "e"), on(E, "e"))
	]
)

export const judgedTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "judged containment",
	content: { schema: Judged.name, logins: [] },
	versions: [{ schema: Judged, declarations: noDeclarations }],
	options: {
		label: "judged_containment",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The containment law of `from` in `to` among an installation's laws. */
const containmentLaw = (installation: Installation, from: string, to: string): TheoryLaw =>
	defined(
		Arr.findFirst(
			installation.laws.theory.laws,
			(law) =>
				law.detail.kind === "containment" &&
				law.detail.from.relation === from &&
				law.detail.to.relation === to
		).pipe(Option.getOrUndefined),
		`the containment of ${from} in ${to}`
	)

/** How an installation holds a law: by the rule judge, by a native foreign key, or neither. */
const heldBy = (installation: Installation, law: TheoryLaw): "judged" | "native" | "neither" =>
	Arr.some(installation.laws.rules, (r) => r.law.id === law.id)
		? "judged"
		: Arr.some(
					installation.laws.natives,
					(n) =>
						(n.object.kind === "ForeignKey" || n.object.kind === "PeriodForeignKey") &&
						n.object.lawIds.includes(law.id)
			  )
			? "native"
			: "neither"

/**
 * A write of one statement, by direct SQL as the owner: a put of a T (INSERT ... ON CONFLICT DO UPDATE of its name and
 * openness), a T replaced at its key by a DELETE and an INSERT, an update of a T's name or openness, a delete of a T; an
 * insert of a closed source's row or of E's (ON CONFLICT DO NOTHING), which no write deletes (its table refuses a DELETE
 * with 42501); a put of a C and a delete of one.
 */
type Op =
	| { readonly kind: "put T"; readonly t: number; readonly name: number; readonly open: number }
	| {
			readonly kind: "replace T"
			readonly t: number
			readonly name: number
			readonly open: number
	  }
	| { readonly kind: "rename T"; readonly t: number; readonly name: number }
	| { readonly kind: "open T"; readonly t: number; readonly open: number }
	| { readonly kind: "delete T"; readonly t: number }
	| { readonly kind: "insert A"; readonly a: number; readonly t: number }
	| { readonly kind: "insert B"; readonly b: number; readonly name: number }
	| { readonly kind: "put C"; readonly c: number; readonly t: number; readonly live: number }
	| { readonly kind: "delete C"; readonly c: number }
	| { readonly kind: "insert D"; readonly t: number; readonly k: number }
	| { readonly kind: "insert E"; readonly e: number }
	| { readonly kind: "insert F"; readonly f: number; readonly e: number }
	| { readonly kind: "insert G"; readonly g: number; readonly t: number; readonly w: number }

/** The values every field draws from: three of T's keys and names, two of every other. */
const tKeys = [1, 2, 3] as const
const small = [1, 2] as const
const flags = [0, 1] as const

const opGen: Gen<Op> = (s) =>
	s.draw(
		weighted<Op>([
			[
				2,
				(d) => ({
					kind: "put T",
					t: d.draw(element(tKeys)),
					name: d.draw(element(tKeys)),
					open: d.draw(element(flags))
				})
			],
			[
				1,
				(d) => ({
					kind: "replace T",
					t: d.draw(element(tKeys)),
					name: d.draw(element(tKeys)),
					open: d.draw(element(flags))
				})
			],
			[2, (d) => ({ kind: "rename T", t: d.draw(element(tKeys)), name: d.draw(element(tKeys)) })],
			[2, (d) => ({ kind: "open T", t: d.draw(element(tKeys)), open: d.draw(element(flags)) })],
			[3, (d) => ({ kind: "delete T", t: d.draw(element(tKeys)) })],
			[1, (d) => ({ kind: "insert A", a: d.draw(element(small)), t: d.draw(element(tKeys)) })],
			[1, (d) => ({ kind: "insert B", b: d.draw(element(small)), name: d.draw(element(tKeys)) })],
			[
				2,
				(d) => ({
					kind: "put C",
					c: d.draw(element(small)),
					t: d.draw(element(tKeys)),
					live: d.draw(element(flags))
				})
			],
			[1, (d) => ({ kind: "delete C", c: d.draw(element(small)) })],
			[1, (d) => ({ kind: "insert D", t: d.draw(element(tKeys)), k: d.draw(element(small)) })],
			[1, (d) => ({ kind: "insert E", e: d.draw(element(small)) })],
			[1, (d) => ({ kind: "insert F", f: d.draw(element(small)), e: d.draw(element(small)) })],
			[
				1,
				(d) => ({
					kind: "insert G",
					g: d.draw(element(small)),
					t: d.draw(element(tKeys)),
					w: d.draw(element(flags))
				})
			]
		])
	)

/** The state a case's transaction holds, as the oracle keeps it: each relation's rows by their key. */
interface State {
	readonly t: ReadonlyMap<number, { readonly name: number; readonly open: number }>
	readonly a: ReadonlyMap<number, number>
	readonly b: ReadonlyMap<number, number>
	readonly c: ReadonlyMap<number, { readonly t: number; readonly live: number }>
	readonly d: ReadonlySet<string>
	readonly e: ReadonlySet<number>
	readonly f: ReadonlyMap<number, number>
	readonly g: ReadonlyMap<number, { readonly t: number; readonly w: number }>
}

/** A case: a lawful state written first, then one to five writes, the judge run after each. */
interface JudgedCase {
	readonly seed: State
	readonly ops: ReadonlyArray<Op>
}

/** A lawful state: Ts of distinct names, and every source row at a T it names, C's live rows and G's weighted rows at
 * open Ts. */
const seedGen: Gen<State> = (s) => {
	const names = s.draw(array(element(tKeys), { min: 3, max: 3 }))
	const t = new Map(
		Arr.flatMap(tKeys, (key, i) =>
			s.draw(int(0, 3)) === 0
				? []
				: [[key, { name: defined(names[i], "a name"), open: s.draw(element(flags)) }] as const]
		)
	)
	const distinct = new Map<number, { readonly name: number; readonly open: number }>()
	for (const [k, row] of t) {
		if (!Arr.some([...distinct.values()], (r) => r.name === row.name)) {
			distinct.set(k, row)
		}
	}
	const keys = [...distinct.keys()]
	const named = Arr.map([...distinct.values()], (r) => r.name)
	const open = Arr.filter(keys, (k) => distinct.get(k)?.open === 1)
	const some = <A>(of: ReadonlyArray<A>): Option.Option<A> =>
		Arr.isReadonlyArrayNonEmpty(of) && s.draw(int(0, 2)) > 0
			? Option.some(s.draw(element(of)))
			: Option.none()
	const e = new Set(Arr.filter(small, () => s.draw(int(0, 1)) === 1))
	return {
		t: distinct,
		a: new Map(
			Arr.flatMap(small, (a) =>
				some(keys).pipe(
					Option.map((k) => [a, k] as const),
					Option.toArray
				)
			)
		),
		b: new Map(
			Arr.flatMap(small, (b) =>
				some(named).pipe(
					Option.map((n) => [b, n] as const),
					Option.toArray
				)
			)
		),
		c: new Map(
			Arr.flatMap(
				small,
				(c): ReadonlyArray<readonly [number, { readonly t: number; readonly live: number }]> =>
					s.draw(int(0, 2)) === 0
						? []
						: Arr.isReadonlyArrayNonEmpty(open) && s.draw(int(0, 1)) === 1
							? [[c, { t: s.draw(element(open)), live: 1 }] as const]
							: [[c, { t: s.draw(element(tKeys)), live: 0 }] as const]
			)
		),
		d: new Set(
			Arr.flatMap(keys, (k) =>
				Arr.flatMap(small, (j) => (s.draw(int(0, 2)) === 0 ? [`${k}:${j}`] : []))
			)
		),
		e,
		f: new Map(
			Arr.flatMap(small, (f) =>
				some([...e]).pipe(
					Option.map((v) => [f, v] as const),
					Option.toArray
				)
			)
		),
		g: new Map(
			Arr.flatMap(
				small,
				(g): ReadonlyArray<readonly [number, { readonly t: number; readonly w: number }]> =>
					s.draw(int(0, 2)) === 0
						? []
						: Arr.isReadonlyArrayNonEmpty(open) && s.draw(int(0, 1)) === 1
							? [[g, { t: s.draw(element(open)), w: 1 }] as const]
							: [[g, { t: s.draw(element(tKeys)), w: 0 }] as const]
			)
		)
	}
}

export const judgedCaseGen: Gen<JudgedCase> = (s) => ({
	seed: s.draw(seedGen),
	ops: s.draw(array(opGen, { min: 1, max: 5 }))
})

/** The state after `op`, as PostgreSQL applies it: an insert ON CONFLICT DO NOTHING keeps a row standing at its key. */
const applied = (state: State, op: Op): State => {
	const without = <K, V>(rows: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> =>
		new Map(Arr.filter([...rows], ([k]) => k !== key))
	const kept = <K, V>(rows: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> =>
		rows.has(key) ? rows : new Map([...rows, [key, value]])
	switch (op.kind) {
		case "put T":
		case "replace T":
			return { ...state, t: new Map([...state.t, [op.t, { name: op.name, open: op.open }]]) }
		case "rename T": {
			const row = state.t.get(op.t)
			return row === undefined
				? state
				: { ...state, t: new Map([...state.t, [op.t, { ...row, name: op.name }]]) }
		}
		case "open T": {
			const row = state.t.get(op.t)
			return row === undefined
				? state
				: { ...state, t: new Map([...state.t, [op.t, { ...row, open: op.open }]]) }
		}
		case "delete T":
			return { ...state, t: without(state.t, op.t) }
		case "insert A":
			return { ...state, a: kept(state.a, op.a, op.t) }
		case "insert B":
			return { ...state, b: kept(state.b, op.b, op.name) }
		case "put C":
			return { ...state, c: new Map([...state.c, [op.c, { t: op.t, live: op.live }]]) }
		case "delete C":
			return { ...state, c: without(state.c, op.c) }
		case "insert D":
			return { ...state, d: new Set([...state.d, `${op.t}:${op.k}`]) }
		case "insert E":
			return { ...state, e: new Set([...state.e, op.e]) }
		case "insert F":
			return { ...state, f: kept(state.f, op.f, op.e) }
		case "insert G":
			return { ...state, g: kept(state.g, op.g, { t: op.t, w: op.w }) }
	}
}

/** The laws `state` breaks, each by the containment or key it breaks. */
type Law = "T's name" | "A in T" | "B in T" | "C in T" | "D in T" | "G in T" | "F in E"

/** The laws a state breaks, as the schema states them, restated over the oracle's rows. */
const brokenIn = (state: State): ReadonlySet<Law> => {
	const rows = [...state.t.entries()]
	const names = Arr.map(rows, ([, r]) => r.name)
	const broken = new Set<Law>()
	if (new Set(names).size !== names.length) {
		broken.add("T's name")
	}
	if (Arr.some([...state.a.values()], (t) => !state.t.has(t))) {
		broken.add("A in T")
	}
	if (Arr.some([...state.b.values()], (n) => !names.includes(n))) {
		broken.add("B in T")
	}
	if (Arr.some([...state.c.values()], (c) => c.live === 1 && state.t.get(c.t)?.open !== 1)) {
		broken.add("C in T")
	}
	if (Arr.some([...state.d], (x) => !state.t.has(Number(Str.split(":")(x)[0])))) {
		broken.add("D in T")
	}
	if (Arr.some([...state.g.values()], (g) => g.w + 1 === 2 && state.t.get(g.t)?.open !== 1)) {
		broken.add("G in T")
	}
	if (Arr.some([...state.f.values()], (e) => !state.e.has(e))) {
		broken.add("F in E")
	}
	return broken
}

/** The names the schema's tables and columns are installed under. */
const spelling = (installed: Installed) => {
	const names = namesOf(installed)
	return {
		t: {
			table: names.table(T),
			t: names.column(T, "t"),
			name: names.column(T, "name"),
			open: names.column(T, "open")
		},
		a: { table: names.table(A), a: names.column(A, "a"), t: names.column(A, "t") },
		b: { table: names.table(B), b: names.column(B, "b"), name: names.column(B, "name") },
		c: {
			table: names.table(C),
			c: names.column(C, "c"),
			t: names.column(C, "t"),
			live: names.column(C, "live")
		},
		d: { table: names.table(D), t: names.column(D, "t"), k: names.column(D, "k") },
		e: { table: names.table(E), e: names.column(E, "e") },
		f: { table: names.table(F), f: names.column(F, "f"), e: names.column(F, "e") },
		g: {
			table: names.table(G),
			g: names.column(G, "g"),
			t: names.column(G, "t"),
			w: names.column(G, "w")
		}
	}
}

type Spelling = ReturnType<typeof spelling>

/** The statements of `op`, in order: one, or a replace's DELETE and INSERT. */
const statementsOf = (n: Spelling, op: Op): ReadonlyArray<string> => {
	const putT = (t: number, name: number, open: number, upsert: boolean): string =>
		`INSERT INTO ${n.t.table} (${n.t.t}, ${n.t.name}, ${n.t.open}) VALUES (${t}, ${name}, ${open})${
			upsert
				? ` ON CONFLICT (${n.t.t}) DO UPDATE SET ${n.t.name} = EXCLUDED.${n.t.name}, ${n.t.open} = EXCLUDED.${n.t.open}`
				: ""
		}`
	switch (op.kind) {
		case "put T":
			return [putT(op.t, op.name, op.open, true)]
		case "replace T":
			return [
				`DELETE FROM ${n.t.table} WHERE ${n.t.t} = ${op.t}`,
				putT(op.t, op.name, op.open, false)
			]
		case "rename T":
			return [`UPDATE ${n.t.table} SET ${n.t.name} = ${op.name} WHERE ${n.t.t} = ${op.t}`]
		case "open T":
			return [`UPDATE ${n.t.table} SET ${n.t.open} = ${op.open} WHERE ${n.t.t} = ${op.t}`]
		case "delete T":
			return [`DELETE FROM ${n.t.table} WHERE ${n.t.t} = ${op.t}`]
		case "insert A":
			return [
				`INSERT INTO ${n.a.table} (${n.a.a}, ${n.a.t}) VALUES (${op.a}, ${op.t}) ON CONFLICT DO NOTHING`
			]
		case "insert B":
			return [
				`INSERT INTO ${n.b.table} (${n.b.b}, ${n.b.name}) VALUES (${op.b}, ${op.name}) ON CONFLICT DO NOTHING`
			]
		case "put C":
			return [
				`INSERT INTO ${n.c.table} (${n.c.c}, ${n.c.t}, ${n.c.live}) VALUES (${op.c}, ${op.t}, ${op.live}) ON CONFLICT (${n.c.c}) DO UPDATE SET ${n.c.t} = EXCLUDED.${n.c.t}, ${n.c.live} = EXCLUDED.${n.c.live}`
			]
		case "delete C":
			return [`DELETE FROM ${n.c.table} WHERE ${n.c.c} = ${op.c}`]
		case "insert D":
			return [
				`INSERT INTO ${n.d.table} (${n.d.t}, ${n.d.k}) VALUES (${op.t}, ${op.k}) ON CONFLICT DO NOTHING`
			]
		case "insert E":
			return [`INSERT INTO ${n.e.table} (${n.e.e}) VALUES (${op.e}) ON CONFLICT DO NOTHING`]
		case "insert F":
			return [
				`INSERT INTO ${n.f.table} (${n.f.f}, ${n.f.e}) VALUES (${op.f}, ${op.e}) ON CONFLICT DO NOTHING`
			]
		case "insert G":
			return [
				`INSERT INTO ${n.g.table} (${n.g.g}, ${n.g.t}, ${n.g.w}) VALUES (${op.g}, ${op.t}, ${op.w}) ON CONFLICT DO NOTHING`
			]
	}
}

/** The INSERTs of a lawful state, the targets first. */
const seeded = (n: Spelling, s: State): ReadonlyArray<string> => {
	const values = <A>(
		rows: ReadonlyArray<A>,
		table: string,
		columns: ReadonlyArray<string>,
		row: (r: A) => ReadonlyArray<number>
	): ReadonlyArray<string> =>
		Arr.isReadonlyArrayNonEmpty(rows)
			? [
					`INSERT INTO ${table} (${Arr.join(columns, ", ")}) VALUES ${Arr.join(
						Arr.map(rows, (r) => `(${Arr.join(Arr.map(row(r), String), ", ")})`),
						", "
					)}`
				]
			: []
	return [
		...values([...s.t], n.t.table, [n.t.t, n.t.name, n.t.open], ([t, r]) => [t, r.name, r.open]),
		...values([...s.e], n.e.table, [n.e.e], (e) => [e]),
		...values([...s.a], n.a.table, [n.a.a, n.a.t], ([a, t]) => [a, t]),
		...values([...s.b], n.b.table, [n.b.b, n.b.name], ([b, name]) => [b, name]),
		...values([...s.c], n.c.table, [n.c.c, n.c.t, n.c.live], ([c, r]) => [c, r.t, r.live]),
		...values([...s.d], n.d.table, [n.d.t, n.d.k], (x) => Arr.map(Str.split(":")(x), Number)),
		...values([...s.f], n.f.table, [n.f.f, n.f.e], ([f, e]) => [f, e]),
		...values([...s.g], n.g.table, [n.g.g, n.g.t, n.g.w], ([g, r]) => [g, r.t, r.w])
	]
}

/** Whether the transaction refuses the state `sql` leaves: at a statement, or at the judge PostgreSQL runs at
 * SET CONSTRAINTS ALL IMMEDIATE, as at COMMIT; a refusal is an integrity SQLSTATE. */
const refusedBy = (connection: PgConnection, sql: ReadonlyArray<string>, where: string) =>
	Effect.gen(function* () {
		const atWrite = yield* refusalOf(
			Effect.forEach(sql, (statement) => connection.query(statement, []), { discard: true })
		)
		const refusal = Option.isSome(atWrite)
			? atWrite
			: yield* refusalOf(connection.query("SET CONSTRAINTS ALL IMMEDIATE", []))
		if (Option.isSome(refusal)) {
			assert.ok(
				Arr.contains(["23503", "23505"], refusal.value.code),
				`refused under ${refusal.value.code}, a containment's or a key's SQLSTATE, ${where}`
			)
		}
		return refusal
	})

export type JudgedFeature =
	| "every containment into T judged, F in E by its probes"
	| `${Op["kind"]} accepted`
	| `refused breaking ${Law}`
	| "a T replaced at its key under its sources"

export const judgedFeatures: readonly [JudgedFeature, ...Array<JudgedFeature>] = [
	"every containment into T judged, F in E by its probes",
	"put T accepted",
	"replace T accepted",
	"rename T accepted",
	"open T accepted",
	"delete T accepted",
	"put C accepted",
	"refused breaking T's name",
	"refused breaking A in T",
	"refused breaking B in T",
	"refused breaking C in T",
	"refused breaking D in T",
	"refused breaking G in T",
	"refused breaking F in E",
	"a T replaced at its key under its sources"
]

/**
 * One case in its one transaction, which the case's end rolls back: every containment into T held by the rule judge
 * and F in E by its probes; the lawful state written and judged; then each write, the constraints deferred again
 * before it, refused exactly when the state it leaves breaks a law, until one is refused.
 */
export const runJudged = (
	installed: Installed,
	connection: PgConnection,
	drawn: JudgedCase,
	c: Case<JudgedFeature>
) =>
	Effect.gen(function* () {
		const installation = installed.installation
		for (const from of ["A", "B", "C", "D", "G"] as const) {
			assert.equal(
				heldBy(installation, containmentLaw(installation, from, "T")),
				"judged",
				`${from} in T, a target a write changes, is the rule judge's`
			)
		}
		assert.equal(
			heldBy(installation, containmentLaw(installation, "F", "E")),
			"judged",
			"F in E, a closed target, is held by its probes"
		)
		c.note("every containment into T judged, F in E by its probes")
		const n = spelling(installed)
		const first = yield* refusedBy(connection, seeded(n, drawn.seed), "its lawful state")
		assert.ok(
			Option.isNone(first),
			`the lawful state written first commits: ${Formatter.format(drawn)}`
		)
		let state = drawn.seed
		for (const [i, op] of drawn.ops.entries()) {
			yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
			const before = state
			state = applied(state, op)
			const broken = brokenIn(state)
			const where = `${Formatter.format(drawn)}, at write ${i}`
			const verdict = yield* refusedBy(connection, statementsOf(n, op), where)
			assert.equal(
				Option.isSome(verdict),
				broken.size > 0,
				`the transaction ${Option.isSome(verdict) ? "refused" : "accepted"} a state that breaks ${broken.size > 0 ? Arr.join([...broken], ", ") : "no law"}, ${where}`
			)
			if (Option.isSome(verdict)) {
				for (const law of broken) {
					c.note(`refused breaking ${law}`)
				}
				return
			}
			if (
				op.kind === "replace T" &&
				(Arr.some([...before.a.values()], (t) => t === op.t) ||
					Arr.some([...before.d], Str.startsWith(`${op.t}:`)))
			) {
				c.note("a T replaced at its key under its sources")
			}
			if (
				op.kind === "put T" ||
				op.kind === "replace T" ||
				op.kind === "rename T" ||
				op.kind === "open T" ||
				op.kind === "delete T" ||
				op.kind === "put C"
			) {
				c.note(`${op.kind} accepted`)
			}
		}
	})

/** The tests each child holds rows of beside the one the budget deletes, and the rows each child holds of each. */
const others = 200
const rowsPerTest = 50

/** A child's own field: a wide text, so its key's index is wider than the sibling index over (n, test). */
const Wide = str.and(str.bytes(96), str.regex("^[a-z0-9]{1,96}$"))

/** The budget's target: a test, mutable inside its own unit, which its children, mutable too, sit in. */
const Test = relation("Test", { test: int4, v: int4 }, ["test"])

/** A child's heading: its test, its own wide k and its n. */
const childFields = { test: int4, k: Wide, n: int4 } as const

/** The child whose containment selects both sides by a computed value, which every row the budget loads holds: its
 * probes read the selection at the probed row, by the same seeks as a plain one's. */
const computedChild = relation("Child19", childFields, ["test", "k"])

/**
 * The children, twenty, as many containments as reference metis's Test (metis packages/schema/src/catalog.ts at
 * e72f46dc1, FOREIGN-KEYS.html §03), each keyed (test, k) like metis's, with a declared key (n, test) holding test
 * second.
 */
const children = [
	relation("Child0", childFields, ["test", "k"]),
	relation("Child1", childFields, ["test", "k"]),
	relation("Child2", childFields, ["test", "k"]),
	relation("Child3", childFields, ["test", "k"]),
	relation("Child4", childFields, ["test", "k"]),
	relation("Child5", childFields, ["test", "k"]),
	relation("Child6", childFields, ["test", "k"]),
	relation("Child7", childFields, ["test", "k"]),
	relation("Child8", childFields, ["test", "k"]),
	relation("Child9", childFields, ["test", "k"]),
	relation("Child10", childFields, ["test", "k"]),
	relation("Child11", childFields, ["test", "k"]),
	relation("Child12", childFields, ["test", "k"]),
	relation("Child13", childFields, ["test", "k"]),
	relation("Child14", childFields, ["test", "k"]),
	relation("Child15", childFields, ["test", "k"]),
	relation("Child16", childFields, ["test", "k"]),
	relation("Child17", childFields, ["test", "k"]),
	relation("Child18", childFields, ["test", "k"]),
	computedChild
] as const

const Referenced = schema(
	"ReferencedTwenty",
	[Test, ...children],
	[
		unit("Exam", { test: int4 }, "keyed"),
		mutable(Test),
		...Arr.map(children, (child) => mutable(child)),
		...Arr.flatMap(children, (child) => [key(on(child, "n", "test"))]),
		...Arr.map(children.slice(0, -1), (child) => contained(on(child, "test"), on(Test, "test"))),
		contained(
			on(
				select(computedChild, (r) => Logic.ge(Num.add(r.test, 1), 1n)),
				"test"
			),
			on(
				select(Test, (r) => Logic.ge(Num.add(r.v, 1), 1n)),
				"test"
			)
		)
	]
)

export const referencedTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "referenced by twenty",
	content: { schema: Referenced.name, logins: [] },
	versions: [{ schema: Referenced, declarations: noDeclarations }],
	options: {
		label: "referenced_twenty",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The test the budget deletes: one row of every child names it, and the delete takes each first. */
const victim = 0

/** The pages a commit read of one table: of its heap, and of its indexes together. */
interface Pages {
	readonly heap: number
	readonly index: number
}

/**
 * What a budget case measured: the pages its commit's checks read of Test and of each child, and the height of each
 * child's key, the index over (test, k) its probe of the victim descends.
 */
interface Measured {
	readonly test: Pages
	readonly children: ReadonlyArray<{
		readonly child: string
		readonly read: Pages
		readonly height: number
	}>
}

/**
 * The commit of a delete of test `victim` with its one row of each child, in the case's one transaction, every table
 * stood in `state` (test/support/advice.ts standIn): the children each loaded with `others` tests of `rowsPerTest` rows,
 * each test's rows together, beside one row of the victim, its key (victim, a wide k) and its n past every other; the
 * load judged and its constraints deferred again; the victim's rows deleted, then the victim; the pages
 * SET CONSTRAINTS ALL IMMEDIATE reads of Test, the children and their indexes counted
 * (pg_stat_get_xact_blocks_fetched), each table's heap and indexes apart: the checks the commit runs and nothing else,
 * and the height of each child's key (heightsOf, by the cluster's bootstrap superuser), the index over (test, k) its
 * probe descends.
 */
export const measured = (
	installed: Installed,
	clone: {
		readonly connection: PgConnection
		readonly cluster: BudgetedCluster
		readonly database: string
	},
	state: PgClassState
) =>
	Effect.gen(function* () {
		const connection = clone.connection
		const names = namesOf(installed)
		const testTable = names.table(Test)
		const tables: Arr.NonEmptyReadonlyArray<string> = [
			testTable,
			...Arr.map(children, (child) => names.table(child))
		]
		const load = (from: number, to: number) =>
			Effect.gen(function* () {
				yield* connection.query(
					`INSERT INTO ${testTable} (${names.column(Test, "test")}, ${names.column(Test, "v")}) SELECT g, 0 FROM pg_catalog.generate_series(${from}, ${to}) AS g`,
					[]
				)
				for (const child of children) {
					yield* connection.query(
						`INSERT INTO ${names.table(child)} (${names.column(child, "test")}, ${names.column(child, "k")}, ${names.column(child, "n")}) SELECT t, pg_catalog.repeat('k', 80) || r, (t - 1) * ${rowsPerTest} + r FROM pg_catalog.generate_series(${from}, ${to}) AS t, pg_catalog.generate_series(1, ${rowsPerTest}) AS r ORDER BY t, r`,
						[]
					)
				}
			})
		yield* standIn({ values: connection.queryValues }, { tables, units: others, load }, state)
		yield* connection.query(
			`INSERT INTO ${testTable} (${names.column(Test, "test")}, ${names.column(Test, "v")}) VALUES (${victim}, 0)`,
			[]
		)
		for (const child of children) {
			yield* connection.query(
				`INSERT INTO ${names.table(child)} (${names.column(child, "test")}, ${names.column(child, "k")}, ${names.column(child, "n")}) VALUES (${victim}, 'victim', ${others * rowsPerTest + 1})`,
				[]
			)
		}
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		for (const child of children) {
			yield* connection.query(
				`DELETE FROM ${names.table(child)} WHERE ${names.column(child, "test")} = ${victim}`,
				[]
			)
		}
		yield* connection.query(
			`DELETE FROM ${testTable} WHERE ${names.column(Test, "test")} = ${victim}`,
			[]
		)
		/** The pages the transaction has fetched so far of each table and of its indexes, by the name `tables` holds it
		 * at: its heap's and its indexes' apart (pg_stat_get_xact_blocks_fetched). Each row carries back the name it was
		 * asked for, never PostgreSQL's spelling of the relation, which drops the schema its search path holds. */
		const fetched = Effect.map(
			connection.queryValues(
				`SELECT v.t, pg_catalog.pg_stat_get_xact_blocks_fetched(v.t::pg_catalog.regclass)::text, (SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_stat_get_xact_blocks_fetched(i.indexrelid)), 0) FROM pg_catalog.pg_index AS i WHERE i.indrelid = v.t::pg_catalog.regclass)::text FROM (VALUES ${Arr.join(
					Arr.map(tables, (t) => `('${t}')`),
					", "
				)}) AS v(t)`,
				[]
			),
			(rows) =>
				new Map(
					Arr.map(rows, (r) => [String(r[0]), { heap: Number(r[1]), index: Number(r[2]) }] as const)
				)
		)
		const before = yield* fetched
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const after = yield* fetched
		const read = (table: string): Pages => {
			const was = defined(before.get(table), `the pages fetched of ${table} before the checks`)
			const now = defined(after.get(table), `the pages fetched of ${table} after the checks`)
			return { heap: now.heap - was.heap, index: now.index - was.index }
		}
		const keyIndexes = yield* Effect.forEach(children, (child) =>
			Effect.map(
				connection.queryValues(
					`SELECT i.indexrelid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_index AS i WHERE i.indrelid = '${names.table(child)}'::pg_catalog.regclass AND i.indisprimary`,
					[]
				),
				(rows) => String(rows[0]?.[0])
			)
		)
		const heights = yield* superuserClient(
			clone.cluster,
			clone.database,
			"judged containment heights"
		).pipe(
			Effect.flatMap((superuser) =>
				heightsOf((sql) => Effect.orDie(superuser.query(sql, [])), keyIndexes)
			),
			Effect.scoped
		)
		return {
			test: read(testTable),
			children: Arr.map(children, (child, i) => ({
				child: child.name,
				read: read(names.table(child)),
				height: defined(
					heights.get(defined(keyIndexes[i], `the key of ${child.name}`)),
					`the height of ${child.name}'s key`
				)
			}))
		} satisfies Measured
	})

/**
 * The pages the commit's checks of the victim's delete read at most: Test's row probe fires once for the deleted row,
 * whatever the rules over it (physical/ddl/rules.ts addRowProbes), PostgreSQL fetching the row's one heap page for its
 * event; each child's probe at the deleted key descends its key's index once, root to the leaf that held the victim's
 * entry, its h pages, and reads the victim's one heap page, which the same transaction deleted, so it finds no row and
 * never probes Test again.
 *
 * @limitKind derived
 * @owner PostgreSQL 19's B-tree descent (nbtsearch.c _bt_search: one page a level, root to leaf) and its heap fetch of
 *   an index entry's tuple (one page a TID)
 * @unit pages
 * @scope one commit's checks of one deleted test with its one row of each child, all of Test and every child's heap
 *   and indexes together
 * @derivation 1 + Σ over the children of (h + 1), h each child's key's height as its metapage records it
 *   (heightsOf): the event's one fetch of Test's deleted row, then one descent and one heap page a probe, one probe a
 *   child.
 * @from {@link Measured} `children[].height`
 */
export const pageBound = (m: Measured): number =>
	Arr.reduce(m.children, 1, (sum, p) => sum + p.height + 1)

/** The pages the commit's checks read of Test and every child, heaps and indexes together. */
export const pagesRead = (m: Measured): number =>
	Arr.reduce(m.children, m.test.heap + m.test.index, (sum, p) => sum + p.read.heap + p.read.index)

/** The tests the standing budget's tables hold, each child's rows spread evenly over them. */
const standingTests = 64

/** The rows each standing budget loads into its child: two sizes, 64 times apart, so a read of the child whole is told
 * from a read at the written row's key by its count alone. */
export const standingSizes = [256, 16_384] as const

export type StandingSize = (typeof standingSizes)[number]

/** The standing budget's target: a test, mutable inside its unit, which its child's insert finds unmet. */
const StandingTest = relation("StandingTest", { test: int4 }, ["test"])

/** The standing budget's child: a member of the unit and immutable, keyed (test, k), its rows contained in tests. */
const StandingChild = relation("StandingChild", { test: int4, k: int4, v: int4 }, ["test", "k"])

const Standing = schema(
	"StandingOfNews",
	[StandingTest, StandingChild],
	[
		unit("Exam", { test: int4 }, "keyed"),
		mutable(StandingTest),
		contained(on(StandingChild, "test"), on(StandingTest, "test"))
	]
)

export const standingTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "standing of news",
	content: { schema: Standing.name, logins: [] },
	versions: [{ schema: Standing, declarations: noDeclarations }],
	options: {
		label: "standing_of_news",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** What a standing budget case read of the child: its rows, by a whole read and through an index apart, and its refusal. */
interface StandingRead {
	readonly whole: number
	readonly indexed: number
	readonly refused: string | undefined
}

/**
 * The commit of one child row whose test stands nowhere, in the case's one transaction, the child loaded with `size`
 * rows over `standingTests` tests and both tables stood in `state` (test/support/advice.ts standIn): the load judged and
 * its constraints deferred again, the row inserted, and the rows SET CONSTRAINTS ALL IMMEDIATE reads of the child
 * counted, by a whole read (pg_stat_get_xact_tuples_returned, the rows its sequential scans return) and through an index
 * (pg_stat_get_xact_tuples_fetched, the rows its index scans fetch), with the SQLSTATE it refused under, the refusal
 * undone alone by the savepoint the case's session sets around each statement, which keeps the counts. The child's row probe judges the one row the insert wrote: the containment finds no test,
 * so its check that the row still stands at COMMIT (physical/ddl/rules.ts addRowProbes `standing`) reads the child, and
 * nothing else of the commit does.
 */
export const standingRead = (
	installed: Installed,
	connection: PgConnection,
	size: StandingSize,
	state: PgClassState
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const test = names.table(StandingTest)
		const child = names.table(StandingChild)
		const perTest = size / standingTests
		const load = (from: number, to: number) =>
			Effect.andThen(
				connection.query(
					`INSERT INTO ${test} (${names.column(StandingTest, "test")}) SELECT g FROM pg_catalog.generate_series(${from}, ${to}) AS g`,
					[]
				),
				connection.query(
					`INSERT INTO ${child} (${names.column(StandingChild, "test")}, ${names.column(StandingChild, "k")}, ${names.column(StandingChild, "v")}) SELECT t, r, 0 FROM pg_catalog.generate_series(${from}, ${to}) AS t, pg_catalog.generate_series(1, ${perTest}) AS r ORDER BY t, r`,
					[]
				)
			)
		yield* standIn(
			{ values: connection.queryValues },
			{ tables: [test, child], units: standingTests, load },
			state
		)
		yield* connection.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		yield* connection.query("SET CONSTRAINTS ALL DEFERRED", [])
		yield* connection.query(
			`INSERT INTO ${child} (${names.column(StandingChild, "test")}, ${names.column(StandingChild, "k")}, ${names.column(StandingChild, "v")}) VALUES (0, 0, 0)`,
			[]
		)
		const counted = Effect.map(
			connection.queryValues(
				`SELECT pg_catalog.pg_stat_get_xact_tuples_returned('${child}'::pg_catalog.regclass)::text, pg_catalog.pg_stat_get_xact_tuples_fetched('${child}'::pg_catalog.regclass)::text`,
				[]
			),
			(rows) => ({ whole: Number(rows[0]?.[0]), indexed: Number(rows[0]?.[1]) })
		)
		const before = yield* counted
		const refusal = yield* refusalOf(connection.query("SET CONSTRAINTS ALL IMMEDIATE", []))
		const after = yield* counted
		return {
			whole: after.whole - before.whole,
			indexed: after.indexed - before.indexed,
			refused: refusal.pipe(
				Option.map((r) => r.code),
				Option.getOrUndefined
			)
		} satisfies StandingRead
	})
