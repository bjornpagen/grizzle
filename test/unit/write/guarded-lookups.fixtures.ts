/** What the properties of guarded-lookups.test.ts read: their schema, their box, a case's ChangeSet and its login. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { int4, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { unstated } from "#test/support/change-login.ts"

/** A document's places, in the unit of the document's shelf. */
const Doc = relation("Doc", { shelf: int4, doc: int4, at: natural }, ["shelf", "doc", "at"])

/** What a call saw, in the unit of its tally: a tally, a count of places or a place, and the caller's number. */
const Seen = relation("Seen", { tally: natural, n: int4 }, ["tally", "n"])

const Stored = schema(
	"GuardedLookups",
	[Doc, Seen],
	[unit("Shelf", { shelf: int4 }, "keyed"), unit("Tally", { tally: natural }, "keyed")]
)

/** Each document's number of places: a stored derived relation the judge keeps under the unit Shelf, its holders'
 * unit, and which has no primary key of its own. */
const Counted = derived(
	"Counted",
	query(Stored).rule((r) => {
		const { shelf, doc, at } = v(Doc, "d")
		return r.match(Doc, { shelf, doc, at }).find({ shelf, doc, places: r.count() })
	})
)

export const Shelved = schema.extend([Stored], "GuardedLookupsLevel", [Counted], [])

/** The relation the call's lookup reads to find its tally: Counted, stored derived, or Doc, stored. */
export type Via = "Counted" | "Doc"

export const viaGen: Gen<Via> = element<Via>(["Counted", "Doc"])

/** The tally the call finds at the shelf and document it names, a count of Counted's places. */
const countedTally = () =>
	query(Shelved).rule((r) => {
		const { places } = v(Counted, "counted")
		return r
			.match(Counted, { shelf: param("shelf", int4), doc: param("doc", int4), places })
			.find({ tally: places, n: param("n", int4) })
	})

/** The tally the call finds at the shelf and document it names, a place of Doc's. */
const docTally = () =>
	query(Shelved).rule((r) => {
		const { at } = v(Doc, "doc")
		return r
			.match(Doc, { shelf: param("shelf", int4), doc: param("doc", int4), at })
			.find({ tally: at, n: param("n", int4) })
	})

/**
 * The case's ChangeSet: an insertion of a Seen at the tally the call looks up at the shelf and document it names, a
 * row of `via` held under Shelf, which every write of Doc borrows exclusively, so its borrow statement takes Shelf
 * shared at the named shelf and Tally at the tally it found there, and a guard reads the lookup again after both.
 */
export const changeOf = (via: Via): ChangeSetValue =>
	ChangeSet.empty(Shelved).insert(Seen, via === "Counted" ? countedTally() : docTally())

/**
 * The case's login: the role `counter`, which writes Seen alone and calls the case's ChangeSet (changeOf), and the role
 * `shelver`, which writes Doc, so Doc and Counted, kept under Shelf, are held relations of the installation, and the
 * counter's lookup of `via` is one its write's guard reads again, a relation the counter never writes.
 */
export const loginOf = (via: Via) => {
	const counter = role(Shelved, "counter", wholeEntriesOf(Shelved), {
		writes: { Seen: "insert" },
		contexts: [],
		scope: {}
	})
	const shelver = role(Shelved, "shelver", wholeEntriesOf(Shelved), {
		writes: { Doc: "insert" },
		contexts: [],
		scope: {}
	})
	return login(Shelved, "shelves", [counter, shelver], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(counter, {
				count: unstated(
					ChangeSet.empty(counter).insert(Seen, via === "Counted" ? countedTally() : docTally())
				)
			}),
			workload(shelver, { shelve: unstated(ChangeSet.empty(shelver).insert(Doc, [])) })
		]
	})
}
