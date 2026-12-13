/** What the properties of bytes-memory.test.ts read: its spaces, models and helpers. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Need } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { isPlainRecord } from "#compiler/core/record.ts"
import { bytea, int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"

/** The one value every fact of a case holds: 1 MiB. */
export const valueLength = 1024 * 1024

export const One = relation("One", { id: int4, body: bytea }, ["id"])

export const Two = relation("Two", { id: int4, body: bytea, more: bytea }, ["id"])

export const Large = schema("BytesMemory", [One, Two], [])

/** A case: the relation written, by its bytes columns, and how many facts the member holds. */
interface Drawn {
	readonly columns: 1 | 2
	readonly facts: number
}

export const cases: Gen<Drawn> = (s) => {
	const columns = s.draw(element([1, 2] as const))
	return { columns, facts: s.draw(int(1, columns === 1 ? 20 : 10)) }
}

export type Feature = "one bytes column" | "two bytes columns"

export const notes = (d: Drawn): ReadonlyArray<Feature> => [
	d.columns === 2 ? "two bytes columns" : "one bytes column"
]

export const reality = writeOver(succeeded(testArtifacts(Large, testCompile)))

/** What the search built once before its cases (value), now once per worker: every case on it reads them. */
export const valueNeed = {
	key: "test/unit/write/bytes-memory.fixtures.ts valueNeed",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.sync(() => {
		const value = new Uint8Array(valueLength).fill(7)
		return Effect.succeed(value)
	})
} as const satisfies Need<unknown>

/** The bytes value the first fact of a ChangeSet's one array member holds at its body, as its inputs hold it. */
export const heldBody = (inputs: ReadonlyMap<string, ReadonlyArray<unknown>>): unknown => {
	const [facts] = inputs.values()
	const fact = facts?.[0]
	return isPlainRecord(fact) ? fact["body"] : undefined
}
