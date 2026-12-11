/** What the property of bound-flight.test.ts reads: its schemas, its space, a case's ChangeSet and its compile. */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { int4 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { key, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A pattern PostgreSQL checks beyond its base, so a caller parameter of it is admitted (write/program/admission.ts). */
const Code = str.regex("^[a-z]{1,4}$", "u")

/** A box's items, which the call writes as its own facts; the picks its query inserts; and a log of ids. */
const Item = relation("Item", { box: int4, id: int4, code: Code }, ["box", "id"])
const Pick = relation("Pick", { box: int4, item: int4, code: Code }, ["box", "item"])
const Log = relation("Log", { box: int4, id: int4 }, ["box", "id"])

/** The relations closed; or each box a unit whose items are mutable in it, which a call borrows, an item's code a
 * candidate key of its box's, so a put's displacing deletion reads the items' slot beside its insert, which stages it
 * (write/program/slot-carriers.ts). */
const Open = schema("BoundFlightOpen", [Item, Pick, Log], [])
const Boxed = schema(
	"BoundFlightBoxed",
	[Item, Pick, Log],
	[unit("Box", { box: int4 }, "keyed"), mutable(Item), key(on(Item, "box", "code"))]
)

/** Each schema's artifacts, built once when a worker loads the module and read by every case. */
const artifacts = {
	open: succeeded(testArtifacts(Open, testCompile)),
	boxed: succeeded(testArtifacts(Boxed, testCompile))
} as const

/** How the call writes its own items, a member slot of its facts: inserted, deleted, put, or not at all; a closed
 * relation's are inserted alone. */
type ItemOp = "insert" | "delete" | "put" | "none"

/** What the call's query inserts into Pick: each stored item with the caller parameter `p` as its code, or with its own
 * code, or nothing. */
type Picked = "with the parameter" | "with its own code" | "nothing"

/** A case: its schema, how the call writes its items, what it picks, whether it logs, and whether its picks are a
 * stratum after its items. */
interface FlightCase {
	readonly schema: "open" | "boxed"
	readonly items: ItemOp
	readonly picked: Picked
	readonly logged: boolean
	readonly sequenced: boolean
}

/** A case; one that writes no item and picks nothing logs, so every call writes something. */
export const flightGen: Gen<FlightCase> = (source) => {
	const at = source.draw(element(["open", "boxed"] as const))
	const items = source.draw(
		element(
			at === "open" ? (["insert", "none"] as const) : (["insert", "delete", "put", "none"] as const)
		)
	)
	const picked = source.draw(
		element(["with the parameter", "with its own code", "nothing"] as const)
	)
	const logged = source.draw(boolean)
	return {
		schema: at,
		items,
		picked,
		logged: logged || (items === "none" && picked === "nothing"),
		sequenced: source.draw(boolean)
	}
}

const facts = [
	{ box: 1, id: 1, code: "ab" },
	{ box: 1, id: 2, code: "cd" }
] as const

const logs = [
	{ box: 1, id: 1 },
	{ box: 1, id: 2 }
] as const

/** What the call's query picks into Pick over `s` (`Picked`), each stored item with `p` or its own code. */
const picksOf = (s: unknown, picked: Exclude<Picked, "nothing">): QueryValue =>
	queryOver(s).rule((r: RuleValue) => {
		const { box, id, code } = varsOver(Item, "item")
		return r.match(Item, { box, id, code }).find({
			box,
			item: id,
			code: picked === "with the parameter" ? param("p", Code) : code
		})
	})

/** A case's ChangeSet over `s`: its own facts, and its picks beside them in one stratum or sequenced after them. */
const changeSetOf = (c: FlightCase, s: unknown): ChangeSetValue => {
	const empty = ChangeSet.empty(s)
	const items =
		c.items === "insert"
			? empty.insert(Item, facts)
			: c.items === "delete"
				? empty.delete(Item, facts)
				: c.items === "put"
					? empty.put(Item, facts)
					: empty
	const first = c.logged ? items.insert(Log, logs) : items
	if (c.picked === "nothing") {
		return first
	}
	const picks = ChangeSet.empty(s).insert(Pick, picksOf(s, c.picked))
	return c.sequenced ? ChangeSet.sequence(first, picks) : ChangeSet.union(first, picks)
}

/** A case's write compiled over its schema's artifacts, its flight proved and borrowed (support/compile.ts writeOver). */
export const compiledFlight = (c: FlightCase) => {
	const s = c.schema === "open" ? Open : Boxed
	return compileWrite(checking(s), descOf(changeSetOf(c, s)), writeOver(artifacts[c.schema]))
}
