/**
 * The levels level-content.test.ts reads: a fragment of one relation and the schemas around it, one listing it, one
 * declaring its relation itself, the listing one read back from its Description, one deciding how its relation is
 * written; and a root schema built apart over a schema's relation, as attachments.test's DeliverApart is over Deliver.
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

/** A root schema built apart over A, the relation the fragment and `inlined` declare. */
const apart = schema("Apart", [A], [])

/**
 * Each pair a level check reads: the fragment over each schema around it, or the schema built apart over `inlined`,
 * which holds its relation whole.
 */
export type Host = "listed" | "inlined" | "decoded" | "deciding" | "apart"

const hostGen: Gen<Host> = element(["listed", "inlined", "decoded", "deciding", "apart"] as const)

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
const fragmentContent: SchemaContent = contentOf(F)

/** The lower level a pair reads: the fragment's, or the schema built apart's. */
export const lowerContent = (host: Host): SchemaContent =>
	host === "apart" ? contentOf(apart) : fragmentContent

/** A pair's higher level: a built schema's, or `listed`'s read back from its Description. */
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
		case "apart":
			return contentOf(inlined)
	}
}

/**
 * Whether a pair's lower level is one of its higher's by the rule the types state (types/schema/schema.ts LevelsOf):
 * a fragment is one of the schema that lists it alone, not of one declaring its relation itself, nor of the listing
 * schema read back from a Description, which lists none; and a schema built apart is no level of another.
 */
export const holdsFragment = (host: Host): boolean => host === "listed"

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

/** Whether a level is the schema that lists the fragment: the one level of the three the other two are levels of. */
export const isListing = (l: Level | undefined): boolean =>
	l !== undefined && l.value === levelNamed("listed").value
