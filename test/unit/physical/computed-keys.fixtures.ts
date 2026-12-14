/**
 * What the properties of computed-keys.test.ts read: a person's email, a text of no byte bound, and their active term, a
 * range, keyed by the person, and a read of it by its email's ASCII case fold, as metis's sign-in reads PersonEmail
 * (`lower(email) = lower($1)`), or by its term's endpoints, as an Allen relation's key arm reads a range (allen/table.ts).
 */

import { Array as Arr } from "effect"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4, natural, range } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { call, lit, tableCol, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import type { AccessIndexRequest, AccessUse, IndexKey } from "#compiler/sql/requests.ts"
import { everyRow } from "#compiler/sql/requests.ts"
import { accessKeys } from "#test/support/access-keys.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"

/** Each person's email, a text no pattern bounds, the org they sign in at, and their active term, an int4range. */
const PersonEmail = relation(
	"PersonEmail",
	{ person: natural, org: natural, email: str.regex("^.*$", "su"), active: range(int4) },
	["person"]
)
const People = schema("People", [PersonEmail], [])

/** A computed key of PersonEmail (sql/requests.ts ComputedKey) over the field `field`, unqualified as CREATE INDEX
 * states it: the email's ASCII case fold, a text no bound sizes, its byte length, a bigint, a prefix test, a boolean, or
 * an endpoint of the term, an int4. */
const computedOf = (expr: Expr, field: string): IndexKey => ({
	column: {
		kind: "computed",
		expr,
		text: printExpr(expr),
		reads: [{ kind: "field", field }]
	},
	dir: "asc",
	opclass: defaultOpclass
})

/** The email's ASCII case fold. */
const folded: Expr = { kind: "lowerAscii", expr: tableCol("email") }

/** The email's byte length, cast to bigint, which a B-tree entry holds in 8 bytes. */
const length: Expr = {
	kind: "cast",
	expr: call("octet_length", [tableCol("email")]),
	type: types.bigint
}

/** Whether the email starts with "a", a builtin function's boolean (starts_with), which a B-tree entry holds in a byte. */
const prefixed: Expr = call("starts_with", [tableCol("email"), lit.text("a", types.text)])

/** The term's start and end, `lower` and `upper` of an int4range, each an int4 (sql/requests.ts rangeSubtype). */
const start: Expr = call("lower", [tableCol("active")])

const end: Expr = call("upper", [tableCol("active")])

/** The reads of PersonEmail the property asks: by the fold alone, by the fold beside the org, by the length alone, by
 * the prefix test alone, by a range of the term's start, by the start fixed beside a range of its end. */
export const computedReads = [
	"the fold alone",
	"the fold beside the org",
	"the length alone",
	"the prefix test alone",
	"the start ranged",
	"the start fixed beside the end ranged"
] as const

export type ComputedRead = (typeof computedReads)[number]

/** The computed keys a read binds, in its keys' order, each with the field it reads, and how it reads the last. */
const keysOf = (
	read: ComputedRead
): {
	readonly keys: Arr.NonEmptyReadonlyArray<readonly [Expr, string]>
	readonly use: Extract<AccessUse, "equality lookup" | "range">
} => {
	switch (read) {
		case "the fold alone":
		case "the fold beside the org":
			return { keys: [[folded, "email"]], use: "equality lookup" }
		case "the length alone":
			return { keys: [[length, "email"]], use: "equality lookup" }
		case "the prefix test alone":
			return { keys: [[prefixed, "email"]], use: "equality lookup" }
		case "the start ranged":
			return { keys: [[start, "active"]], use: "range" }
		case "the start fixed beside the end ranged":
			return {
				keys: [
					[start, "active"],
					[end, "active"]
				],
				use: "range"
			}
	}
}

/** The computed keys a read binds, as an index key prints each. */
export const computedTexts = (read: ComputedRead): ReadonlyArray<string> =>
	Arr.map(keysOf(read).keys, ([key]) => printExpr(key))

/** A read of PersonEmail as a binding asks it (sql/bind.ts withComputedKeys): its fields first, the computed keys past
 * them, every key fixed but a range's last. */
export const computedLookup = (read: ComputedRead): AccessIndexRequest => {
	const beside = read === "the fold beside the org" ? ["org"] : []
	const { keys, use } = keysOf(read)
	return {
		relation: "PersonEmail",
		keys: accessKeys(
			[
				...Arr.map(beside, (field) => ({
					column: { kind: "field" as const, field },
					dir: "asc" as const,
					opclass: defaultOpclass
				})),
				...Arr.map(keys, ([key, field]) => computedOf(key, field))
			],
			beside.length + keys.length - (use === "range" ? 1 : 0)
		),
		method: "btree",
		role: "access",
		rows: everyRow,
		use
	}
}

/** The installation of the people with `requests` asked of the index engine. */
export const installPeople = (requests: ReadonlyArray<AccessIndexRequest>) => {
	const owned = owning(People)
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting(requests)]
	})
}
