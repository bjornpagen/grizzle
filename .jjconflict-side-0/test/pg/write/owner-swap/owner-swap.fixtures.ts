/** What the property of owner-swap.test.ts reads: its schema, its box and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import {
	contained,
	counted,
	fin,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A test by its id, its name unique across the tests beside its key (key(on(Test, "name"))), a note, and the count of
 * its items, which grizzle draws: a family's owner, metis's Test in small. An item of a test, numbered under it, holds
 * a copy of its test's name where the case declares one (`copied`).
 */
const Test = relation("Test", { test: int8, name: int8, note: int8, items: drawn(natural) }, [
	"test"
])
const Item = relation("Item", { test: int8, item: int8, name: int8 }, ["test", "item"])

/** The schema: Test and Item mutable under the test's unit, Test's name a candidate key, Item counted under its test,
 * and, where `copied`, each item's name held to its test's. */
const build = (name: string, copied: boolean) =>
	schema(
		name,
		[Test, Item],
		[
			unit("TestUnit", { test: int8 }, "keyed"),
			mutable(Test),
			mutable(Item),
			key(on(Test, "name")),
			counted(on(Item, "test"), fin(Test, "items")),
			...(copied ? [contained(on(Item, "test", "name"), on(Test, "test", "name"))] : [])
		]
	)

type Schema = ReturnType<typeof build>

/**
 * A case: four stored tests, test i named 100 + i with note 0 and i items; whether each item copies its test's name
 * (`copied`); how many of the tests the put moves a name of, pairwise (`moved`: tests 1 and 2 swap, then 3 and 4), every
 * other changing its note; and whether the same ChangeSet appends an item to test 1 (`append`), whose family statement
 * recounts the test the put writes.
 */
interface SwapCase {
	readonly copied: boolean
	readonly moved: 0 | 2 | 4
	readonly append: boolean
}

export const swapGen: Gen<SwapCase> = (s) => ({
	copied: s.draw(element([false, true] as const)),
	moved: s.draw(element([0, 2, 4] as const)),
	append: s.draw(element([false, true] as const))
})

export type SwapFeature = "no name moved" | "names swapped" | "with copies" | "with an append"

const tests = 4

/** Test i's name after the put: its pair's where it is moved, its own otherwise. */
const nameAfter = (c: SwapCase, i: number): bigint =>
	BigInt(101 + (i >= c.moved ? i : i % 2 === 0 ? i + 1 : i - 1))

/** A ChangeSet applied, accepted. */
const applied = (db: OpenedDb, changes: unknown, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply({})
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted: ${outcome.value._tag}`)
	})

/**
 * One case on a fresh installation: the tests and their items stored; then the put of every test, the moved ones with
 * their pair's name and every other with note 1, with the append beside it where the case has one, accepted. Test then
 * holds exactly the facts put, each with its count of items, the stored count kept and test 1's raised by the append;
 * and every item holds its test's name where it copies it.
 */
export const runSwap = (c: SwapCase, noteReached: (f: SwapFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared = build("OwnerSwap", c.copied)
			const fx = yield* installWrites(declared, "ownerswap", {
				programs: {},
				writes: { Test: "write", Item: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared, c.copied)
			const db = yield* openFull(fx, S)
			const stored = Arr.makeBy(tests, (i) => ({
				test: BigInt(i + 1),
				name: BigInt(101 + i),
				note: 0n
			}))
			const items = Arr.flatMap(
				Arr.makeBy(tests, (i) => i),
				(i) =>
					Array.from({ length: i + 1 }, (_, n) => ({
						test: BigInt(i + 1),
						item: BigInt(n + 1),
						name: BigInt(101 + i)
					}))
			)
			yield* applied(
				db,
				ChangeSet.empty(S).insert(Test, stored).insert(Item, items),
				"the stored tests and items"
			)
			const put = ChangeSet.empty(S).put(
				Test,
				Arr.makeBy(tests, (i) => ({
					test: BigInt(i + 1),
					name: nameAfter(c, i),
					note: i >= c.moved ? 1n : 0n
				}))
			)
			yield* applied(
				db,
				c.append ? put.insert(Item, [{ test: 1n, item: 2n, name: nameAfter(c, 0) }]) : put,
				"the put"
			)
			const substrate = yield* Substrate
			const rows = yield* substrate.admin.queryValues(
				`SELECT test::text, name::text, note::text, items::text FROM ${fx.table("Test")} ORDER BY test`,
				[]
			)
			assert.deepEqual(
				rows,
				Arr.makeBy(tests, (i) => [
					String(i + 1),
					String(nameAfter(c, i)),
					i >= c.moved ? "1" : "0",
					String(i + 1 + (c.append && i === 0 ? 1 : 0))
				]),
				"Test holds exactly the facts put, each with its count of items"
			)
			const copies = yield* substrate.admin.queryValues(
				`SELECT i.test::text, i.item::text FROM ${fx.table("Item")} AS i JOIN ${fx.table("Test")} AS t ON t.test = i.test WHERE i.name <> t.name ORDER BY 1, 2`,
				[]
			)
			if (c.copied) {
				assert.deepEqual(copies, [], "every item holds its test's name")
				noteReached("with copies")
			}
			noteReached(c.moved === 0 ? "no name moved" : "names swapped")
			if (c.append) {
				noteReached("with an append")
			}
		})
	)
