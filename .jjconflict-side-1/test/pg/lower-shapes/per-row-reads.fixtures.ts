/**
 * What per-row-reads.test.ts reads: the box of test/support/fixtures/per-row-reads.ts (a read of B bound at a column
 * of the rows of A it is read beside) installed, each read a program of the reader's workload; rows of A, B, C, D and E
 * drawn at their keys, A's g from few values so its rows repeat one; and each read run under its carried advice with
 * EXPLAIN (ANALYZE, BUFFERS), its scans of B and the Memoizes of its plan read off what PostgreSQL ran.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Number as Num, Option, Record as Rec } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import { caseTransaction, fullWorldRole, servedRead, servedRun } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import {
	A,
	B,
	C,
	chained,
	D,
	deliversEvery,
	E,
	F,
	queryOf,
	repeats,
	S,
	type Shape,
	shapes
} from "#test/support/fixtures/per-row-reads.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/** Each read of the box by the name its program is installed under, in the box's order. */
const programName = (shape: Shape): string => `read${String(shapes.indexOf(shape))}`

/** The box installed through its first migration, every read a program its reader's workload earns indexes for. */
export const perRowTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "per-row reads",
	fixture: S,
	programs: Rec.fromEntries(
		Arr.map(shapes, (shape) => [programName(shape), queryOf(shape)] as const)
	),
	contexts: [],
	label: "per_row",
	ambient: ordinarySession
})

/**
 * A case's stored rows: A's rows keyed k, 1 to `a`, each at a g of 1 to `g`, so its rows repeat a g where they
 * outnumber its values; B's rows at each g, n 1 to its count, each its x; C's at each g, m 1 to its count; D's row at a
 * g or none; E's row at an e of -2 to 3 or none. Every x and every e is of -2 to 3, so a test x > 0 rejects some of B's
 * rows and E joins some.
 */
interface Rows {
	readonly a: ReadonlyArray<{ readonly k: number; readonly g: number }>
	readonly b: ReadonlyArray<{ readonly g: number; readonly n: number; readonly x: number }>
	readonly c: ReadonlyArray<{ readonly g: number; readonly m: number }>
	readonly d: ReadonlyArray<{ readonly g: number; readonly y: number }>
	readonly e: ReadonlyArray<{ readonly e: number; readonly z: number }>
}

/** A case: a read of the box and the rows it reads. */
interface PerRowCase {
	readonly shape: Shape
	readonly rows: Rows
}

const valued = int(-2, 3)

/** 1 to `n`, none where `n` is 0. */
const upTo = (n: number): ReadonlyArray<number> =>
	Array.from({ length: n }, (_, i) => Num.increment(i))

const rowsGen: Gen<Rows> = (s) => {
	const gs = upTo(s.draw(int(1, 3)))
	const es = Arr.range(-2, 3)
	return {
		a: Arr.map(upTo(s.draw(int(1, 10))), (k) => ({ k, g: s.draw(int(1, gs.length)) })),
		b: Arr.flatMap(gs, (g) =>
			Arr.map(upTo(s.draw(int(0, 3))), (n) => ({ g, n, x: s.draw(valued) }))
		),
		c: Arr.flatMap(gs, (g) => Arr.map(upTo(s.draw(int(0, 2))), (m) => ({ g, m }))),
		d: Arr.flatMap(gs, (g) => (s.draw(int(0, 1)) === 0 ? [] : [{ g, y: s.draw(valued) }])),
		e: Arr.flatMap(es, (e) => (s.draw(int(0, 1)) === 0 ? [] : [{ e, z: s.draw(valued) }]))
	}
}

export const perRowGen: Gen<PerRowCase> = (s) => ({
	shape: s.draw(element(shapes)),
	rows: s.draw(rowsGen)
})

export type PerRowFeature =
	| "a read that delivers every row it reads at rows that repeat its value"
	| "a read that may read a row it does not deliver at rows that repeat its value"
	| "a read that may read a row it does not deliver at rows that hold its value once"
	| "rows held to one row a value through a key a row before them fixes"
	| "rows before a relation joined at the read's row"
	| "a chain's step that may read a row it does not deliver at rows that repeat its key"

/** `rows` of `table`'s `columns` inserted, none where there are none. */
const insert = (
	connection: CaseConnection,
	table: string,
	columns: ReadonlyArray<string>,
	rows: ReadonlyArray<Readonly<Record<string, number>>>
) =>
	rows.length === 0
		? Effect.void
		: connection.query(
				`INSERT INTO ${table} (${Arr.join(columns, ", ")}) VALUES ${Arr.join(
					Arr.map(
						rows,
						(r) =>
							`(${Arr.join(
								Arr.map(columns, (col) => String(r[col])),
								", "
							)})`
					),
					", "
				)}`,
				[]
			)

/**
 * The rows before a case's read, as its query joins them: A's, each joined to D's row at its g (`A and D at k`) or to
 * C's rows at its g (`A and C at k`); and the distinct values among A's rows of the column the read is bound at, g for
 * `A at g`, else k, at least those of any rows before it, whichever PostgreSQL joins before it.
 */
const before = (c: PerRowCase): { readonly rows: number; readonly values: number } => {
	const { a, c: cs, d } = c.rows
	const joined =
		c.shape.beside === "A and D at k"
			? Arr.filter(a, (r) => Arr.some(d, (x) => x.g === r.g))
			: c.shape.beside === "A and C at k"
				? Arr.flatMap(a, (r) =>
						Arr.map(
							Arr.filter(cs, (x) => x.g === r.g),
							() => r
						)
					)
				: a
	const at = (r: { readonly k: number; readonly g: number }): number =>
		c.shape.beside === "A at g" || c.shape.beside === "F at f, at g" ? r.g : r.k
	return { rows: joined.length, values: new Set(Arr.map(a, at)).size }
}

/**
 * A case run in its one transaction, which the case's end rolls back: its rows stored, its read run under its carried
 * advice (test/support/advice.ts servedRun). Each scan of B runs at most once for each row before the read (or of A,
 * where PostgreSQL joins it before the rows A's are joined to), and, where the read may read a row it does not deliver,
 * at most once for each distinct value of the column of A it is bound at, however many rows before it carry the value:
 * read once a value (under a Memoize, or at a key set) where those rows may repeat it, again for each row only where
 * they hold each once, so a read the lowering judged at rows holding each value once whose rows repeat one runs its
 * scans past that count. Where the rows before the read hold each value once no Memoize stands in the plan PostgreSQL
 * ran: it could never hit.
 */
export const runPerRow = (
	installed: Installed,
	connection: CaseConnection,
	c: PerRowCase,
	k: Case<PerRowFeature>
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		yield* insert(connection, names.table(A), ["k", "g"], c.rows.a)
		yield* insert(connection, names.table(B), ["g", "n", "x"], c.rows.b)
		yield* insert(connection, names.table(C), ["g", "m"], c.rows.c)
		yield* insert(connection, names.table(D), ["g", "y"], c.rows.d)
		yield* insert(connection, names.table(E), ["e", "z"], c.rows.e)
		yield* insert(
			connection,
			names.table(F),
			["f", "k", "g"],
			Arr.map(c.rows.a, (r) => ({ f: 1, ...r }))
		)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, S, []),
			queryOf(c.shape),
			`the ${c.shape.read} read beside ${c.shape.beside}`
		)
		const plan = yield* servedRun(
			caseTransaction(connection),
			read,
			chained(c.shape.beside) ? { q: 1 } : {}
		)
		const table = regex('\\."([^"]+)"$').exec(names.table(B))?.[1]
		const nodes = Iterator.from(planNodes(plan)).toArray()
		const loops = Arr.map(
			Arr.filter(nodes, (n) => Option.getOrUndefined(n.relation) === table),
			(n) => n.actualLoops
		)
		const memoized = Arr.filter(nodes, (n) => n.nodeType === "Memoize").length
		const rows = before(c)
		const bound = deliversEvery(c.shape.read) ? Math.max(rows.rows, c.rows.a.length) : rows.values
		const shown = `${Formatter.format(c)}\n${read.statement.sql}\n${outline(plan, 0)}`
		assert.ok(
			Arr.every(loops, (l) => l <= bound),
			`the ${c.shape.read} read beside ${c.shape.beside} ran its scans of B ${Arr.join(Arr.map(loops, String), ", ")} times, past ${String(bound)}: ${String(rows.rows)} rows before it, ${String(rows.values)} distinct values it is bound at\n${shown}`
		)
		assert.ok(
			(repeats(c.shape.beside) && !chained(c.shape.beside)) || memoized === 0,
			`the ${c.shape.read} read beside ${c.shape.beside}, ${chained(c.shape.beside) ? "a step of its region's chain, read at its key set" : "at rows holding each value once"}, ran under ${String(memoized)} Memoize\n${shown}`
		)
		const repeated = rows.rows > rows.values
		if (deliversEvery(c.shape.read) && repeated) {
			k.note("a read that delivers every row it reads at rows that repeat its value")
		}
		if (!deliversEvery(c.shape.read) && rows.rows > 0) {
			k.note(
				repeated
					? "a read that may read a row it does not deliver at rows that repeat its value"
					: "a read that may read a row it does not deliver at rows that hold its value once"
			)
		}
		if (c.shape.beside === "A and D at k" && rows.rows > 0) {
			k.note("rows held to one row a value through a key a row before them fixes")
		}
		if (c.shape.beside === "A at k, E after" && rows.rows > 0) {
			k.note("rows before a relation joined at the read's row")
		}
		if (chained(c.shape.beside) && !deliversEvery(c.shape.read) && repeated) {
			k.note("a chain's step that may read a row it does not deliver at rows that repeat its key")
		}
	})
