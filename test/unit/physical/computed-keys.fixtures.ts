/**
 * What the properties of computed-keys.test.ts read: a person's email, a text of no byte bound, keyed by the person, and
 * a read of it by its email's ASCII case fold, as metis's sign-in reads PersonEmail (`lower(email) = lower($1)`).
 */

import { Array as Arr } from "effect"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { natural } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { call, lit, tableCol, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import type { AccessIndexRequest, IndexKey } from "#compiler/sql/requests.ts"
import { owning } from "#test/support/policy.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"

/** Each person's email, a text no pattern bounds, and the org they sign in at. */
const PersonEmail = relation(
	"PersonEmail",
	{ person: natural, org: natural, email: str.regex("^.*$", "su") },
	["person"]
)
const People = schema("People", [PersonEmail], [])

/** A computed key of PersonEmail (sql/requests.ts ComputedKey) over its email, unqualified as CREATE INDEX states it: the
 * email's ASCII case fold, a text no bound sizes, its byte length, a bigint, or a prefix test, a boolean. */
const computedOf = (expr: Expr): IndexKey => ({
	column: {
		kind: "computed",
		expr,
		text: printExpr(expr),
		reads: [{ kind: "field", field: "email" }]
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

/** The reads of PersonEmail the property asks: by the fold alone, by the fold beside the org, by the length alone, by
 * the prefix test alone. */
export const computedReads = [
	"the fold alone",
	"the fold beside the org",
	"the length alone",
	"the prefix test alone"
] as const

export type ComputedRead = (typeof computedReads)[number]

/** The computed key a read binds. */
const keyOf = (read: ComputedRead): Expr =>
	read === "the length alone" ? length : read === "the prefix test alone" ? prefixed : folded

/** The computed key a read binds, as an index key prints it. */
export const computedText = (read: ComputedRead): string => printExpr(keyOf(read))

/** A read of PersonEmail as a binding asks it (sql/bind.ts withComputedKeys): its fields first, the computed key past
 * them. */
export const computedLookup = (read: ComputedRead): AccessIndexRequest => {
	const beside = read === "the fold beside the org" ? ["org"] : []
	return {
		relation: "PersonEmail",
		keys: [
			...Arr.map(beside, (field) => ({
				column: { kind: "field" as const, field },
				dir: "asc" as const,
				opclass: defaultOpclass
			})),
			computedOf(keyOf(read))
		],
		method: "btree",
		fixed: beside.length + 1,
		role: "access",
		use: "equality lookup"
	}
}

/** The installation of the people with `requests` asked of the index engine. */
export const installPeople = (requests: ReadonlyArray<AccessIndexRequest>) => {
	const owned = owning(People)
	return compileInstallation(owned, {
		...installOptions(owned),
		extensions: [requesting(requests)]
	})
}
