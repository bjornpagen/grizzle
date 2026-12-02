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
import { tableCol } from "#compiler/sql/build.ts"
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

/** The email's ASCII case fold, a computed key of PersonEmail (sql/requests.ts ComputedKey), unqualified as CREATE INDEX
 * states it. */
const folded: Expr = { kind: "lowerAscii", expr: tableCol("email") }

/** The fold as an index key prints it. */
export const foldedText = printExpr(folded)

/** The computed key a read of PersonEmail by the email's fold binds. */
export const foldedKey: IndexKey = {
	column: {
		kind: "computed",
		expr: folded,
		text: foldedText,
		reads: [{ kind: "field", field: "email" }]
	},
	dir: "asc",
	opclass: defaultOpclass
}

/** A read of PersonEmail by an equality of the email's fold, alone or beside an equality of its org, as a binding asks it
 * (sql/bind.ts withComputedKeys): its fields first, the computed key past them. */
export const foldedLookup = (beside: "alone" | "beside the org"): AccessIndexRequest => ({
	relation: "PersonEmail",
	keys: [
		...Arr.map(beside === "alone" ? [] : ["org"], (field) => ({
			column: { kind: "field" as const, field },
			dir: "asc" as const,
			opclass: defaultOpclass
		})),
		foldedKey
	],
	method: "btree",
	fixed: beside === "alone" ? 1 : 2,
	role: "access",
	use: "equality lookup"
})

/** The installation of the people with `requests` asked of the index engine. */
export const installPeople = (requests: ReadonlyArray<AccessIndexRequest>) => {
	const owned = owning(People)
	return compileInstallation(owned, {
		...installOptions(owned),
		extensions: [requesting(requests)]
	})
}
