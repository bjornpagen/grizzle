/**
 * The box of visible.test.ts: one relation T (k int4 key, g int4, v int4) an apply of up to three documents writes, as
 * an inserted relation (its twin crediting each inserted key to its document) or as a refilled one (its delta holding
 * each changed key's row as the refill wrote it, `added`, and as it stood, `removed`, and a refused row beside a key's
 * stored row, `refused`), every table built by hand in the case's schema, so the reads of load/visible.ts are judged
 * over exactly the rows the case states.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { standsAt, type Visible, withdrawn, withdrawnStandsAt } from "#compiler/load/visible.ts"
import type { Expr, FromSource, ObjectName } from "#compiler/sql/ast.ts"
import { col, derived, distinctCore, eq, objectName, select, target } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** A row of T past its key. */
interface Row {
	readonly g: number
	readonly v: number
}

/** A key of T as the store holds it before the apply, or after: no row, or one. */
type State = { readonly kind: "absent" } | { readonly kind: "present"; readonly row: Row }

/**
 * What the apply does to a key: nothing; one document's write of it, from its state before to `after`; or, of a
 * refilled relation, one document's derived row its table refuses, which leaves the key as it stood.
 */
type Change =
	| { readonly kind: "kept" }
	| { readonly kind: "changed"; readonly at: number; readonly after: State }
	| { readonly kind: "refused"; readonly at: number; readonly image: Row }

interface KeyCase {
	readonly key: number
	readonly before: State
	readonly change: Change
}

export interface VisibleCase {
	readonly kind: "inserted" | "refilled"
	readonly documents: number
	readonly keys: ReadonlyArray<KeyCase>
}

export type VisibleFeature =
	| "an inserted row"
	| "a row written at a later document"
	| "a row withdrawn"
	| "a row changed"
	| "a row withdrawn at document 0"
	| "a refused row beside its stored row"

const rowGen: Gen<Row> = (s) => ({ g: s.draw(int(0, 2)), v: s.draw(int(0, 3)) })

const stateGen: Gen<State> = (s) =>
	s.draw(int(0, 1)) === 0 ? { kind: "absent" } : { kind: "present", row: s.draw(rowGen) }

const sameState = (a: State, b: State): boolean =>
	a.kind === "absent"
		? b.kind === "absent"
		: b.kind === "present" && a.row.g === b.row.g && a.row.v === b.row.v

export const visibleGen: Gen<VisibleCase> = (s) => {
	const kind = s.draw(int(0, 1)) === 0 ? "inserted" : "refilled"
	const documents = s.draw(int(1, 3))
	const count = s.draw(int(1, 6))
	const keys = Array.from({ length: count }, (_, key): KeyCase => {
		const before = s.draw(stateGen)
		const pick = s.draw(int(0, 2))
		const at = s.draw(int(0, documents - 1))
		if (kind === "inserted") {
			return before.kind === "absent" && pick > 0
				? {
						key,
						before,
						change: { kind: "changed", at, after: { kind: "present", row: s.draw(rowGen) } }
					}
				: { key, before, change: { kind: "kept" } }
		}
		if (pick === 1) {
			const after = s.draw(stateGen)
			return sameState(before, after)
				? { key, before, change: { kind: "kept" } }
				: { key, before, change: { kind: "changed", at, after } }
		}
		if (pick === 2) {
			return { key, before, change: { kind: "refused", at, image: s.draw(rowGen) } }
		}
		return { key, before, change: { kind: "kept" } }
	})
	return { kind, documents, keys }
}

/** A key's state at document `d` as the per-call path leaves it: its write's from its document on, else as it stood. */
const stateAt = (k: KeyCase, d: number): State =>
	k.change.kind === "changed" && k.change.at <= d ? k.change.after : k.before

/** A key's state after the apply: what T holds. */
const stateAfter = (k: KeyCase): State => (k.change.kind === "changed" ? k.change.after : k.before)

const documentsOf = (c: VisibleCase): ReadonlyArray<number> =>
	Array.from({ length: c.documents }, (_, d) => d)

/** A cell of a read's row as text: an int4's number, or a text's string. */
const cell = (row: Readonly<Record<string, unknown>>, column: string): string => {
	const value = row[column]
	assert.ok(typeof value === "number" || typeof value === "string", `the read's ${column}`)
	return `${value}`
}

const notes = (c: VisibleCase, reached: Case<VisibleFeature>): void => {
	for (const k of c.keys) {
		const change = k.change
		if (change.kind === "changed") {
			if (c.kind === "inserted") {
				reached.note("an inserted row")
			}
			if (change.at > 0 && change.after.kind === "present") {
				reached.note("a row written at a later document")
			}
			if (k.before.kind === "present") {
				reached.note(change.after.kind === "absent" ? "a row withdrawn" : "a row changed")
				if (change.at === 0) {
					reached.note("a row withdrawn at document 0")
				}
			}
		}
		if (change.kind === "refused" && k.before.kind === "present") {
			reached.note("a refused row beside its stored row")
		}
	}
}

const values = (rows: ReadonlyArray<ReadonlyArray<number | string>>): string =>
	Arr.join(
		Arr.map(
			rows,
			(r) =>
				`(${Arr.join(
					Arr.map(r, (x) => (typeof x === "string" ? `'${x}'` : String(x))),
					", "
				)})`
		),
		", "
	)

/**
 * The nodes of an EXPLAIN (COSTS OFF) plan's text, each its lines: a node's line (the plan's first, or one holding
 * "->") then its own properties' lines ("Hash Cond: …", "Join Filter: …"), which precede its children's.
 */
const noNodes: ReadonlyArray<ReadonlyArray<string>> = []

const nodesOf = (lines: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.reduce(lines, noNodes, (nodes, line) => {
		const last = Arr.last(nodes)
		return Str.includes("->")(line) || last._tag === "None"
			? [...nodes, [line]]
			: [...Arr.dropRight(nodes, 1), [...last.value, line]]
	})

/**
 * The case's tables built in its schema, then each read of load/visible.ts against the per-call model:
 *
 * - every (document, key) pair probed: the table's row of the key standing at the document (`standsAt`), and of a
 *   refilled relation its withdrawn row standing there (`withdrawnStandsAt`), each joined on the key's equality, are
 *   together the key's state at that document (`stateAt`), never two rows of one key;
 * - the plan reads the change by a hash anti join on the key, the document in its join filter alone.
 */
export const visibleRun = (
	c: VisibleCase,
	held: RolledBack<void>,
	reached: Case<VisibleFeature>
): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		notes(c, reached)
		const schema = yield* held.schema("visible")
		const q = (sql: string) => held.session.query(sql, [])
		const name = (table: string): ObjectName => objectName(schema, table)
		const at = (table: string): string => `${quoteIdent(schema)}.${quoteIdent(table)}`
		yield* q(`CREATE SCHEMA ${quoteIdent(schema)}`)
		yield* q(`CREATE TABLE ${at("t")} (k int4 PRIMARY KEY, g int4 NOT NULL, v int4 NOT NULL)`)
		yield* q(`CREATE TABLE ${at("twin")} (load_document int4 NOT NULL, k int4 NOT NULL)`)
		yield* q(
			`CREATE TABLE ${at("delta")} (load_document int4 NOT NULL, load_side text NOT NULL, k int4 NOT NULL, g int4 NOT NULL, v int4 NOT NULL)`
		)
		yield* q(`CREATE TABLE ${at("probes")} (load_document int4 NOT NULL, k int4 NOT NULL)`)
		const stored = Arr.flatMap(c.keys, (k) => {
			const after = stateAfter(k)
			return after.kind === "present" ? [[k.key, after.row.g, after.row.v]] : []
		})
		const twin = Arr.flatMap(c.keys, (k) =>
			k.change.kind === "changed" ? [[k.change.at, k.key]] : []
		)
		const delta = Arr.flatMap(c.keys, (k): ReadonlyArray<ReadonlyArray<number | string>> => {
			const change = k.change
			switch (change.kind) {
				case "kept":
					return []
				case "refused":
					return [[change.at, "refused", k.key, change.image.g, change.image.v]]
				case "changed":
					return [
						...(change.after.kind === "present"
							? [[change.at, "added", k.key, change.after.row.g, change.after.row.v]]
							: []),
						...(k.before.kind === "present"
							? [[change.at, "removed", k.key, k.before.row.g, k.before.row.v]]
							: [])
					]
			}
		})
		const documents = documentsOf(c)
		const probes = Arr.flatMap(documents, (d) => Arr.map(c.keys, (k) => [d, k.key]))
		for (const [table, rows] of [
			["t", stored],
			["twin", c.kind === "inserted" ? twin : []],
			["delta", c.kind === "refilled" ? delta : []],
			["probes", probes]
		] as const) {
			if (Arr.isReadonlyArrayNonEmpty(rows)) {
				yield* q(`INSERT INTO ${at(table)} VALUES ${values(rows)}`)
			}
		}
		const base = { table: name("t"), key: ["k"] as const }
		const w: Visible =
			c.kind === "inserted"
				? { kind: "inserted", ...base, twin: name("twin") }
				: {
						kind: "refilled",
						...base,
						relation: { heading: [{ column: "k" }, { column: "g" }, { column: "v" }] as const },
						delta: name("delta")
					}
		const probed = (
			source: FromSource,
			alias: string,
			on: Expr,
			stands: ReadonlyArray<Expr>
		): string =>
			printStatement(
				select(
					distinctCore(
						[
							target(col("p", "load_document")),
							target(col("p", "k")),
							target(col(alias, "g")),
							target(col(alias, "v"))
						],
						[
							{
								kind: "joins",
								first: { kind: "table", table: name("probes"), alias: "p" },
								steps: [{ kind: "on", source, on }]
							}
						],
						stands
					)
				)
			)
		const standing = probed(
			{ kind: "table", table: name("t"), alias: "t" },
			"t",
			eq(col("t", "k"), col("p", "k")),
			[standsAt(w, "t", { alias: "p", column: "load_document" })]
		)
		const reads = [
			standing,
			...(w.kind === "refilled"
				? [
						probed(
							derived(withdrawn(w), "r", false),
							"r",
							withdrawnStandsAt("r", { alias: "p", column: "load_document" }, [
								{ column: "k", equals: { alias: "p", column: "k" } }
							]),
							[]
						)
					]
				: [])
		]
		const read: Array<string> = []
		for (const text of reads) {
			const rows = yield* q(text)
			for (const r of rows.rows) {
				read.push(
					Arr.join(
						Arr.map(["load_document", "k", "g", "v"], (c_) => cell(r, c_)),
						":"
					)
				)
			}
		}
		const expected = Arr.flatMap(documents, (d) =>
			Arr.flatMap(c.keys, (k) => {
				const state = stateAt(k, d)
				return state.kind === "present" ? [`${d}:${k.key}:${state.row.g}:${state.row.v}`] : []
			})
		)
		assertThat(
			read,
			setOf(expected),
			"each key's row standing at each document is its state at that document"
		)
		assert.equal(
			Arr.dedupe(Arr.map(read, (r) => Arr.join(Arr.take(Str.split(":")(r), 2), ":"))).length,
			read.length,
			"no key stands twice at a document: the table's row and a withdrawn row of one key never both"
		)
		const plan = yield* q(`EXPLAIN (COSTS OFF) ${standing}`)
		const lines = Arr.map(plan.rows, (r) => cell(r, "QUERY PLAN"))
		const anti = Arr.filter(nodesOf(lines), (node) =>
			Arr.some(node, (l) => Str.includes("Anti Join")(l))
		)
		assert.ok(
			Arr.isReadonlyArrayNonEmpty(anti),
			`the change is read by an anti join:\n${Arr.join(lines, "\n")}`
		)
		for (const node of anti) {
			const hashCond = Arr.findFirst(node, (l) => Str.includes("Hash Cond:")(l))
			const joinFilter = Arr.findFirst(node, (l) => Str.includes("Join Filter:")(l))
			assert.ok(
				Arr.some(
					Arr.take(node, 1),
					(l) => Str.includes("Hash ")(l) && Str.includes("Anti Join")(l)
				) &&
					hashCond._tag === "Some" &&
					Str.includes(".k")(hashCond.value) &&
					!Str.includes("load_document")(hashCond.value) &&
					joinFilter._tag === "Some" &&
					Str.includes("load_document")(joinFilter.value),
				`the anti join hashes the change on the key, the document in its join filter alone:\n${Arr.join(lines, "\n")}`
			)
		}
	})
