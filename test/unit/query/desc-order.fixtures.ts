/** What the properties of desc-order.test.ts read: its spaces, models and helpers. */

import { constant, type GenValue, map, steeredAtList, type Steered } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { caseGen } from "#test/support/oracle/public/generate.ts"

/** The keys of every object reachable from `value`, in order, by path: the key order a Description has. */
export const keyOrders = (value: unknown): ReadonlyArray<string> => {
	const out: Array<string> = []
	const pending: Array<readonly [string, unknown]> = [["", value]]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		const [path, node] = at
		if (!isRecord(node)) {
			continue
		}
		out.push(`${path}: ${Arr.join(Rec.keys(node), ",")}`)
		for (const [key, child] of Rec.toEntries(node)) {
			pending.push([`${path}.${key}`, child])
		}
	}
	return out
}

/** Every container reachable from `value` that is not frozen, by path. */
export const unfrozen = (value: unknown): ReadonlyArray<string> => {
	const out: Array<string> = []
	const pending: Array<readonly [string, unknown]> = [["", value]]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		const [path, node] = at
		if (!isRecord(node)) {
			continue
		}
		if (!Object.isFrozen(node)) {
			out.push(path)
		}
		for (const [key, child] of Rec.toEntries(node)) {
			pending.push([`${path}.${key}`, child])
		}
	}
	return out
}

/** The kind of every node a Description holds that names one: a stage's, a source's, an expression's or a term's. */
export const kindsOf = (value: unknown): ReadonlySet<string> => {
	const out = new Set<string>()
	const pending: Array<unknown> = [value]
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		if (!isRecord(node)) {
			continue
		}
		const kind = node["kind"]
		if (typeof kind === "string") {
			out.add(kind)
		}
		for (const child of Rec.values(node)) {
			pending.push(child)
		}
	}
	return out
}

/** The node kinds the property requires a Description to hold: the common kinds, rules, relation, var and compare. */
const requiredKinds = ["rules", "relation", "var", "compare"] as const

/** A node kind the property requires. */
type RequiredKind = (typeof requiredKinds)[number]

const required: ReadonlySet<string> = new Set(requiredKinds)

/** Whether a Description's node kind is one the property requires. */
export const isRequiredKind = (kind: string): kind is RequiredKind => required.has(kind)

/** A query, and a node of each required kind. */
export type OrderFeature = "a query" | `a node of kind ${RequiredKind}`

/** The property's situations: a query, and a node of each required kind. */
export const orderSituations = [
	"a query",
	...Arr.map(requiredKinds, (kind) => `a node of kind ${kind}` as const)
] as const satisfies ReadonlyArray<OrderFeature>

/** A case: a generated public program, its sketch resolved, or the query built to hold every required node kind. */
export type OrderCase =
	| { readonly kind: "drawn"; readonly c: GenValue<typeof caseGen> }
	| { readonly kind: "built" }

const Reading = relation("Reading", { id: int4, n: int4 }, ["id"])

/**
 * A query built through the public builder whose Description holds every required kind: its one rule (rules) matches
 * a stored relation (relation), binding its fields to variables (var), and compares one with a literal (compare).
 */
export const builtQuery = query(schema("Order", [Reading], [])).rule((r) => {
	const { id, n } = v(Reading, "reading")
	return r.match(Reading, { id, n }).where(Logic.eq(n, 0)).find({ id, n })
})

/**
 * The property's space: generated programs, and a steered case whose turn aims at a pending situation drawn as the
 * built query, which holds every situation, so the steered phase reaches every situation in at most as many cases as
 * there are.
 */
export const orderSpace: Steered<OrderCase, OrderFeature> = steeredAtList(
	map(caseGen, (c): OrderCase => ({ kind: "drawn", c })),
	Arr.map(
		orderSituations,
		(situation) => [situation, constant<OrderCase>({ kind: "built" })] as const
	)
)
