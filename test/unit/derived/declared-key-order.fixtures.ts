/**
 * The box of test/unit/derived/declared-key-order.test.ts: a document's places under a unit of the document, a stored
 * derived relation of each place's value, keyed by (doc, at) on its definition's proof and read by a derived relation of
 * its own besides its laws, so a table serves it (analysis/derived/storage.ts DerivedReaders), and a key law over it
 * stating (doc, v), which its definition proves no key of, in a drawn order; and the unique indexes the installation
 * creates on its table, by their columns.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { parsedName } from "#test/support/kernel/naming.ts"

/**
 * The order a key law states (doc, v) in: its unit first, the order of the stored table's heading, or the other way. A
 * key over the proven key (doc, at), or one holding it, is no law (analysis/theory/laws.ts `#key`), so the law states a
 * key its definition does not prove: each document's places of one value at most.
 */
export type Order = "doc, v" | "v, doc"

const orders = ["doc, v", "v, doc"] as const satisfies ReadonlyArray<Order>

export const orderCase: Gen<Order> = (s) => s.draw(element(orders))

/** The fields of an order, in it. */
export const fieldsOf = (order: Order): ReadonlyArray<"doc" | "v"> =>
	order === "doc, v" ? ["doc", "v"] : ["v", "doc"]

/** The schema whose key law over Placed states (doc, v) in `order`, Reader reading Placed beside it. */
export const schemaOf = (order: Order) => {
	const Doc = relation("Doc", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
	const base = schema("DeclaredKeyOrder", [Doc], [unit("Document", { doc: int4 }, "keyed")])
	const Placed = derived(
		"Placed",
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
		})
	)
	const placed = schema.extend([base], "DeclaredKeyOrderPlaced", [Placed], [])
	const Reader = derived(
		"Reader",
		query(placed).rule((r) => {
			const { doc, at, v: x } = v(Placed, "p")
			return r.match(Placed, { doc, at, v: x }).where(Logic.ge(x, 1)).find({ doc, at, v: x })
		})
	)
	const [first, second] = fieldsOf(order)
	return schema.extend(
		[placed],
		"DeclaredKeyOrderTop",
		[Reader],
		[key(on(Placed, first ?? "doc", second ?? "v"))]
	)
}

/**
 * The text of a place's value in the schema of a key law over (doc, v) whose value is a text (`textSchemaOf`): the
 * wildcard, which no byte bound proves, so no B-tree entry holds it, or the wildcard bounded at a few bytes.
 */
export type ValueText = "unbounded" | "bounded"

export const valueTexts = ["unbounded", "bounded"] as const satisfies ReadonlyArray<ValueText>

/** The schema whose key law over Placed states (doc, v), v a text `text`, Reader reading Placed beside it. */
export const textSchemaOf = (text: ValueText) => {
	const free = str.regex("^.*$", "su")
	const Doc = relation(
		"Doc",
		{ doc: int4, at: int4, v: text === "unbounded" ? free : str.and(str.bytes(16), free) },
		["doc", "at"]
	)
	const base = schema("DeclaredKeyText", [Doc], [unit("Document", { doc: int4 }, "keyed")])
	const Placed = derived(
		"Placed",
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ne(x, "")).find({ doc, at, v: x })
		})
	)
	const placed = schema.extend([base], "DeclaredKeyTextPlaced", [Placed], [])
	const Reader = derived(
		"Reader",
		query(placed).rule((r) => {
			const { doc, at, v: x } = v(Placed, "p")
			return r.match(Placed, { doc, at, v: x }).where(Logic.ne(x, "a")).find({ doc, at, v: x })
		})
	)
	return schema.extend([placed], "DeclaredKeyTextTop", [Reader], [key(on(Placed, "doc", "v"))])
}

/**
 * The columns of each key the installation holds on the table `table`, in their order, as texts: its primary key and each
 * UNIQUE constraint or unique index created on it.
 */
export const keysOn = (installation: Installation, table: string): ReadonlyArray<string> =>
	Arr.flatMap(installation.statements, (s): ReadonlyArray<string> => {
		if (s.kind === "createIndex" && s.unique && s.table.name === table) {
			return [
				Arr.join(
					Arr.map(s.keys, (k) => (k.key.kind === "column" ? k.key.column : "?")),
					", "
				)
			]
		}
		if (s.kind === "alterTable" && s.table.name === table) {
			return Arr.flatMap(s.actions, (a) =>
				a.kind === "addConstraint" &&
				(a.constraint.kind === "primaryKey" || a.constraint.kind === "unique")
					? [
							Arr.join(
								Arr.map(a.constraint.columns, (c) => c.column),
								", "
							)
						]
					: []
			)
		}
		return []
	})

/** A field's column identifier. */
export const columnOf = (field: string): string => identifierOf(identity.column(parsedName(field)))
