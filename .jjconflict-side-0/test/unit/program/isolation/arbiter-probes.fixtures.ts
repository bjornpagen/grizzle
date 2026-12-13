/** What arbiter-probes.test.ts reads: its drawn login, compiled for READ COMMITTED as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { recordsFacts } from "#compiler/public/schema.ts"
import {
	login,
	records,
	relation,
	role,
	schema,
	wholeEntriesOf,
	wholeWritesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

const Source = relation("Source", { id: int4 }, ["id"])
const Base = schema("ArbiterProbes", [Source], [])

/**
 * The login of a case as its change members compile (test/support/change-login.ts changeLogin): the records of
 * Source's ids, each with every id again as an array of items, keyed by `owner`, in a level of
 * their own, and one role that inserts found rows into them (recordsFacts), its facts a relation input's. A records'
 * root holding an array is a counted family's owner, whose insert proposes only the requested facts no stored row meets
 * at its key and reads each stored one there (write/insert/protocol.ts withheld).
 */
/** The key the records' owner holds: a content digest, as den's records are keyed, or an integer. */
export type Owner = "a digest" | "an integer"

const owners = ["a digest", "an integer"] as const satisfies ReadonlyArray<Owner>

export const ownerGen: Gen<Owner> = element(owners)

/** The records' owner: a digest, as den's records are keyed, or an integer. */
const ownerOf = (owner: Owner) => (owner === "a digest" ? { key: sha256 } : { key: int4 })

export const recordsLogin = (owner: Owner) => {
	const ids = query(Base).rule((r) => {
		const { id } = v(Source, "source")
		return r.match(Source, { id }).find({ id })
	})
	const found = records(
		"Found",
		ids.attach("items", () => ids, "array"),
		ownerOf(owner),
		["key"]
	)
	const level = schema.extend([Base], "ArbiterProbesFound", [...found.relations], [...found.rules])
	const writer = role(level, "writer", wholeEntriesOf(level), {
		writes: wholeWritesOf(level),
		contexts: [],
		scope: {}
	})
	const add = ChangeSet.empty(writer).insertAll(recordsFacts(writer, found)([]))
	const value = login(level, "app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { add })]
	})
	return changeLogin(value)
}
