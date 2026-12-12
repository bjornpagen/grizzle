/** What the property of held-before-insert.test.ts reads: its schema, its space and each case's run. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { type PlanNode, pagesOf, planNodes } from "#bench/harness/explain.ts"
import {
	attemptLabel,
	explainedUnadvised,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { countedAt } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A reference of a document by its place there, under the unit of its document, as qti-pie's XmlSlotReference is keyed
 * by its document and place: every insertion borrows the unit exclusively at the document, so its INSERT is plain
 * (write/insert/statement.ts Arbitration). Its second key, the document and the reference's start, is made after the
 * primary key's, and its leading column is one every reference of a document shares.
 */
const Ref = relation("Ref", { doc: int8, place: int8, start: int8, v: int8 }, ["doc", "place"])

const build = (name: string) =>
	schema(name, [Ref], [unit("Doc", { doc: int8 }, "keyed"), key(on(Ref, "doc", "start"))])

type Schema = ReturnType<typeof build>

/** The bytes a row an insert of Ref's references stores in its statements' tuplestores: its requests, its held
 * requests, its INSERT's RETURNING and its verdicts, each a CTE PostgreSQL stores as it reads it, past work_mem on disk
 * (qti-pie's 69k-reference publish spilled ~235 MB so): measured at 275.2 bytes a row of 800 (291.8 before a plain
 * INSERT's verdict read its RETURNING alone), a ratchet that only falls. */
const storedBytesPerRow = 276

/** The documents of one reference each stored beside the case's, so Ref fills pages a scan of it reads whole. */
const storedDocuments = 20_000

/** A case: the rows the smaller insert states of one document; the larger states four times as many. */
interface HeldCase {
	readonly rows: 200 | 400
}

export const heldGen: Gen<HeldCase> = (s) => ({ rows: s.draw(element([200, 400] as const)) })

/** What a case reaches: its two inserts, one four times the other. */
export const heldFeatures = ["a document's references inserted at two sizes"] as const

export type HeldFeature = (typeof heldFeatures)[number]

/** The references 0 to `rows` less one of document `doc`, each its own place and start. */
const refsOf = (S: Schema, doc: bigint, rows: number) =>
	ChangeSet.empty(S).insert(
		Ref,
		Arr.map(indices(rows), (i) => ({ doc, place: BigInt(i), start: BigInt(i), v: 0n }))
	)

/** The kB a plan's statement stores of its rows: each CTE's tuplestore at its most, once however many scans read it,
 * and each other storing node's (a Materialize's, a WindowAgg's). */
const storedOf = (plan: PlanNode): number => {
	const byCte = new Map<string, number>()
	let other = 0
	for (const n of planNodes(plan)) {
		const kb = Option.getOrElse(n.storedKb, () => 0)
		if (Option.isSome(n.cte)) {
			byCte.set(n.cte.value, Math.max(byCte.get(n.cte.value) ?? 0, kb))
		} else {
			other += kb
		}
	}
	return Arr.reduce([...byCte.values()], other, (a, b) => a + b)
}

/** A ChangeSet applied, accepted. */
const accepted = (db: OpenedDb, changes: unknown, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply({})
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
	})

/**
 * The pages one insert of `rows` references of a new document reads and writes, every statement of its call explained
 * with ANALYZE in its place under no plan advice and rolled back (bench/write/support/writes.ts explainedUnadvised):
 * each statement's root node's shared buffers, hit and read, which hold every node under it; and the index of each
 * node that reads one, by name, the second key's among them where the planner breaks its tie that way over a table
 * counted empty.
 */
const insertPages = (db: OpenedDb, S: Schema, rows: number) =>
	Effect.map(explainedUnadvised(db, refsOf(S, 1n, rows), {}), (explained) => ({
		pages: Arr.reduce(explained, 0, (sum, e) => sum + pagesOf(e.plan)),
		stored: Arr.reduce(explained, 0, (sum, e) => sum + storedOf(e.plan)),
		indexes: Arr.flatMap(explained, (e) =>
			Arr.flatMap([...planNodes(e.plan)], (n) => Option.toArray(n.index))
		)
	}))

/**
 * One case on a fresh installation: one reference of each of `storedDocuments` other documents stored, so Ref fills
 * pages a scan reads whole and a probe reaches through an index; Ref and its indexes
 * stood counted empty (pg_class holding their pages and no row, as a VACUUM another session runs while a load is open
 * counts them, test/support/advice.ts countedAt), so a probe binding the primary key's columns reaches the planner as a
 * tie with the second key's index, which leads with the document every reference shares; then an insert of `rows`
 * references of a new document and one of four times as many, each explained under no plan advice, as an installation
 * whose advice is `absent` plans it, and rolled back. The precondition: some node reads Ref through the second key's
 * index. The budget: the larger insert reads and writes at most 5/4 the pages a row the smaller does, so no read of a
 * row costs more for the rows the statement inserted: a read of Ref after the INSERT, through the second key's index,
 * walks every entry the INSERT made for the document, each dead to its snapshot, a cost quadratic in the call's rows.
 */
export const runHeld = (c: HeldCase, noteReached: (f: HeldFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("HeldBeforeInsert"), "heldbeforeinsert", {
				programs: {},
				writes: { Ref: "insert" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			yield* accepted(db, refsOf(S, 0n, 1), "a reference of another document")
			const substrate = yield* Substrate
			const table = fx.table("Ref")
			const col = (name: string) => fx.column("Ref", name)
			yield* substrate.admin.query(
				`INSERT INTO ${table} (${col("doc")}, ${col("place")}, ${col("start")}, ${col("v")}) SELECT -g, 0, 0, 0 FROM pg_catalog.generate_series(1, ${storedDocuments}) AS g`,
				[]
			)
			const indexes = yield* substrate.admin.queryValues(
				"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE i.indrelid = $1::pg_catalog.regclass",
				[table]
			)
			yield* Effect.forEach([table, ...Arr.map(indexes, (row) => String(row[0]))], (r) =>
				substrate.admin.query(countedAt(r, 0), [])
			)
			const smaller = yield* insertPages(db, S, c.rows)
			const larger = yield* insertPages(db, S, 4 * c.rows)
			const secondKey = (indexes: ReadonlyArray<string>) =>
				Arr.some(indexes, Str.includes("_key_doc_start_"))
			assert.ok(
				secondKey(smaller.indexes) && secondKey(larger.indexes),
				`counted empty and unadvised, some node reads Ref through the second key's index, the tie PostgreSQL breaks by the index made last: ${Arr.join(larger.indexes, ", ")}`
			)
			assert.ok(
				larger.pages <= smaller.pages * 5,
				`an insert of ${4 * c.rows} references reads and writes ${larger.pages} pages, ${larger.pages / (4 * c.rows)} a row, at most 5/4 the ${smaller.pages / c.rows} a row of an insert of ${c.rows} (${smaller.pages} pages)`
			)
			assert.ok(
				larger.stored * 1024 <= storedBytesPerRow * 4 * c.rows,
				`an insert of ${4 * c.rows} references stores ${larger.stored} kB of its rows in its statements' tuplestores, ${(larger.stored * 1024) / (4 * c.rows)} bytes a row, at most ${storedBytesPerRow}`
			)
			noteReached("a document's references inserted at two sizes")
		})
	)
