/**
 * The levels level-content.test.ts reads: a fragment of one relation and the schemas that hold it, by listing it, by
 * declaring its relation themselves, read back from a Description, or beside a statement of their own that decides how
 * its relation is written.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { int4 } from "#compiler/public/fields.ts"
import { fragment, key, on, relation, schema } from "#compiler/public/schema.ts"
import { type Level, levelOf } from "#compiler/schema/level.ts"
import { contentOfDesc, type SchemaContent } from "#compiler/schema/levels.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"

const A = relation("A", { id: int4, n: int4 }, ["id"])
const B = relation("B", { id: int4 }, ["id"])

/** The fragment of A alone. */
const F = fragment([A], [])

/** The schema that lists the fragment beside B. */
const listed = schema("S", [F, B], [])

/** The schema that declares A itself beside B: one content with `listed`. */
const inlined = schema("S", [A, B], [])

/** A schema of A and B whose own key on A decides how A is written, which no fragment of A alone states. */
const deciding = schema("S", [A, B], [key(on(A, "n"))])

/** Each way a schema holds the fragment's relation, or holds it under a statement deciding its writes. */
export type Host = "listed" | "inlined" | "decoded" | "deciding"

const hostGen: Gen<Host> = element(["listed", "inlined", "decoded", "deciding"] as const)

export const hosts = finite(hostGen)

const level = (value: unknown): Level => defined(levelOf(value), "a built level")

/** A schema's or a fragment's content. */
const contentOf = (value: unknown): SchemaContent => {
	const l = level(value)
	switch (l.kind) {
		case "schema":
		case "fragment":
			return l.content
		case "role":
			return assert.fail("a schema or a fragment, not a role")
	}
}

/** The fragment's content. */
export const fragmentContent: SchemaContent = contentOf(F)

/** A host's content: a built schema's, or `listed`'s read back from its Description. */
export const hostContent = (host: Host): SchemaContent => {
	switch (host) {
		case "listed":
			return contentOf(listed)
		case "inlined":
			return contentOf(inlined)
		case "decoded":
			return contentOfDesc(defined(schemaDescOf(listed), "a built schema's Description"))
		case "deciding":
			return contentOf(deciding)
	}
}

/** Whether the fragment is a level of the host by the rule: every host but the one deciding A's writes. */
export const holdsFragment = (host: Host): boolean => host !== "deciding"

/** The three levels highestLevel reads, in each order a ChangeSet's union could meet them. */
const orders = [
	["fragment", "listed", "inlined"],
	["fragment", "inlined", "listed"],
	["listed", "fragment", "inlined"],
	["listed", "inlined", "fragment"],
	["inlined", "fragment", "listed"],
	["inlined", "listed", "fragment"]
] as const
export type Order = (typeof orders)[number]

const orderGen: Gen<Order> = element(orders)

export const levelOrders = finite(orderGen)

/** A name of the order's levels. */
type Named = Order[number]

const levelNamed = (name: Named): Level => {
	switch (name) {
		case "fragment":
			return level(F)
		case "listed":
			return level(listed)
		case "inlined":
			return level(inlined)
	}
}

/** The levels of an order, as highestLevel takes them. */
export const levelsOf = (order: Order): readonly [Level, Level, Level] => [
	levelNamed(order[0]),
	levelNamed(order[1]),
	levelNamed(order[2])
]

/** Whether a level is one of the two schemas of one content. */
export const isSchemaS = (l: Level | undefined): boolean =>
	l !== undefined &&
	(l.value === levelNamed("listed").value || l.value === levelNamed("inlined").value)
