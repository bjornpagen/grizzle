/** What the properties of boundless-lookups.test.ts read: a stored derived relation of two bytes columns of no byte bound. */

import { Array as Arr } from "effect"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { bytea, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import { everyRow } from "#compiler/sql/requests.ts"
import { accessKeys } from "#test/support/access-keys.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"

/** Each account's notes, keyed by the account first, sealed at founding, so a relation over them stands in the unit. */
const Note = relation("Note", { account: Id, at: natural, body: bytea, label: bytea }, [
	"account",
	"at"
])
const Book = unit.sealed("Book", { account: Id }, "keyed")
const Notes = schema("Notes", [Note], [Book])

/** Every note counted, as a derived relation the installation stores (no copy of Note: its count is no field of Note),
 * its body and label bytes of no byte bound. */
const AccountNote = derived(
	"AccountNote",
	query(Notes).rule((r) => {
		const { account, at, body, label } = v(Note, "note")
		return r
			.match(Note, { account, at, body, label })
			.find({ account, at, body, label, notes: r.count() })
	})
)

/** The notes' level, holding AccountNote. */
const Noted = schema.extend([Notes], "Noted", [AccountNote], [])

/** The bytes columns a lookup of AccountNote binds by equality, and nothing else. */
export const boundlessColumns = ["body", "label"] as const

/** A lookup of AccountNote binding `columns` alone, by equality of each, or of their row (AccessUse `row equality`), as
 * a read asks it. */
export const boundlessLookup = (
	columns: ReadonlyArray<string>,
	use: "equality lookup" | "row equality"
): AccessIndexRequest => ({
	relation: "AccountNote",
	keys: accessKeys(
		Arr.map(columns, (field) => ({
			column: { kind: "field" as const, field },
			dir: "asc" as const,
			opclass: defaultOpclass
		})),
		columns.length
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use
})

/** The installation of the notes with `requests` asked of the index engine. */
export const installNoted = (requests: ReadonlyArray<AccessIndexRequest>) => {
	const owned = owning(Noted)
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting(requests)]
	})
}
