/**
 * An immutable owner inserted through a query entry takes its families' appends in its own stratum on the cluster as one
 * inserted whole does: the call is accepted, the owner's counts are its appended members', and every member is stored.
 * The entry's slot carries the owner's counts and ends as a whole insert's does (write/frontend/compile.ts memberSlot),
 * and the stratum counts its insert as the owner's (strataInserting), as the types count it (types/changeset Stratum
 * `inserts`, WorldWrittenName), so the typed calls here compile. Before, the call was refused: appending to an owner
 * the stratum does not insert.
 *
 * The box: the immutable Owner(o, by) owning counted families of Member and Line, Sheet owning the ordered family of
 * Line (entry-owner-append.fixtures.ts), the writer inserting an Owner whole, through MyOwner, a query entry of its
 * fields, or through Renamed, which names them otherwise, beside two Members, or a Sheet nesting two Lines, in one
 * stratum; and the Owner, by each path, and its Members inserted by queries over the call's relation parameters, the
 * entry's fill read over the query's rows (write/frontend/compile.ts describedEdits), which the family statement
 * inserts the owner from with its count drawn there. Before, an insert by a query through a query entry was refused.
 *
 * Oracle: specification, docs/schema.md ("A closed owner's family is fixed when the owner is inserted"): its count is
 * its group's members, written with its insert; docs/access.md ("Writing through a role"): an entry over a family's
 * owner writes the owner as a write of the table does.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	type AppendCase,
	appendedIds,
	appendGen,
	appendsAt,
	appendsTemplate,
	owner
} from "#test/pg/write/entry-owner-append/entry-owner-append.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Feature =
	| `the owner inserted ${AppendCase["owner"]}`
	| `appends ${AppendCase["appended"]}`
	| `from ${AppendCase["source"]}`

/** An immutable owner inserted through a query entry takes its families' appends in its stratum on the cluster as one inserted whole does. */
export const anImmutableOwnerInsertedThroughAQueryEntryTakesItsFamiliesAppendsInItsStratumAsOneInsertedWholeDoes =
	property.exhaust(finite(appendGen), {
		needs: { appends: Substrate.fresh(appendsTemplate) },
		situations: [
			"the owner inserted whole",
			"the owner inserted entry",
			"the owner inserted renamed",
			"appends members",
			"appends nested lines",
			"from arrays",
			"from queries"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ appends }, k: Case<Feature>) =>
			(c) =>
				appends.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = appendsAt(m.declared)
								const s = yield* Substrate
								const reader = yield* s.session({ ...ownerSession(), label: "appends owner" })
								const names = namesOf(m)
								const served = yield* servedFixture(m, at.login)
								const appended = Arr.map(appendedIds, (id) => ({ id, o: owner.o }))
								const sheets = [{ id: 1, count: appended }]
								const applied = yield* Effect.gen(function* () {
									/** The queries' parameters: the owner and its Members, as the arrays state them. */
									const queried = {
										owners: [{ o: owner.o, by: owner.by }],
										members: appended
									}
									switch (c.owner) {
										case "whole": {
											const db = yield* Db.open(served.login.roles.whole, {})
											if (c.source === "queries") {
												return yield* db.workload.wholeQueried
													.once({ params: queried, facts: {} })
													.pipe(writeAnswerOf, Effect.result)
											}
											return yield* (
												c.appended === "members"
													? db.workload.wholeMembers.once({
															params: {},
															facts: { insert: { Owner: [owner], Member: appended } }
														})
													: db.workload.wholeLines.once({
															params: {},
															facts: { insert: { Owner: [owner], Sheet: sheets } }
														})
											).pipe(writeAnswerOf, Effect.result)
										}
										case "entry": {
											const db = yield* Db.open(served.login.roles.entry, {})
											if (c.source === "queries") {
												return yield* db.workload.entryQueried
													.once({ params: queried, facts: {} })
													.pipe(writeAnswerOf, Effect.result)
											}
											return yield* (
												c.appended === "members"
													? db.workload.entryMembers.once({
															params: {},
															facts: { insert: { MyOwner: [owner], Member: appended } }
														})
													: db.workload.entryLines.once({
															params: {},
															facts: { insert: { MyOwner: [owner], Sheet: sheets } }
														})
											).pipe(writeAnswerOf, Effect.result)
										}
										case "renamed": {
											const db = yield* Db.open(served.login.roles.renamed, {})
											if (c.source === "queries") {
												return yield* db.workload.renamedQueried
													.once({ params: queried, facts: {} })
													.pipe(writeAnswerOf, Effect.result)
											}
											const renamed = [{ key: owner.o, author: owner.by }]
											return yield* (
												c.appended === "members"
													? db.workload.renamedMembers.once({
															params: {},
															facts: { insert: { Renamed: renamed, Member: appended } }
														})
													: db.workload.renamedLines.once({
															params: {},
															facts: { insert: { Renamed: renamed, Sheet: sheets } }
														})
											).pipe(writeAnswerOf, Effect.result)
										}
									}
								}).pipe(withLayer(served.layer))
								k.note(`the owner inserted ${c.owner}`)
								k.note(`appends ${c.appended}`)
								k.note(`from ${c.source}`)
								if (Result.isFailure(applied)) {
									return assert.fail(
										`${Formatter.format(c)}: the call failed with ${applied.failure._tag}: ${applied.failure.message}`
									)
								}
								assert.equal(
									applied.success._tag,
									"accepted",
									`${Formatter.format(c)}: its outcome, ${Formatter.format(applied.success)}`
								)
								const column = (f: "o" | "by" | "members" | "lines") => names.column(at.Owner, f)
								const owners = yield* reader.values(
									`SELECT ${Arr.join(Arr.map(["o", "by", "members", "lines"] as const, column), ", ")} FROM ${names.table(at.Owner)}`,
									[]
								)
								const counts = c.appended === "members" ? [2, 0] : [0, 2]
								assert.deepEqual(
									Arr.map(owners, (r) => Arr.map(r, String)),
									[Arr.map([owner.o, owner.by, ...counts], String)],
									`${Formatter.format(c)}: the owner's counts are its appended members'`
								)
								const appendedTable = c.appended === "members" ? at.Member : at.Line
								const stored = yield* reader.values(
									`SELECT ${names.column(appendedTable, "id")} FROM ${names.table(appendedTable)} ORDER BY 1`,
									[]
								)
								assert.deepEqual(
									Arr.map(stored, (r) => Arr.map(r, String)),
									Arr.map(appendedIds, (id) => [String(id)]),
									`${Formatter.format(c)}: every appended member is stored`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "an immutable (closed) owner's family is fixed when it is inserted, its count its group's members written with its insert (docs/schema.md \"A closed owner's family is fixed when the owner is inserted\"), and an entry over a family's owner writes the owner as a write of the table does (docs/access.md \"Writing through a role\")"
		},
		box: "the immutable Owner owning counted families of Member and Line, Sheet the ordered family of Line; the writer inserting an Owner whole, through MyOwner or through Renamed, beside two Members, or a Sheet nesting two Lines, in one stratum, from arrays or, for the Members, the Owner and its Members by queries",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: '\t\t\t\t\ttarget.kind === "whole" || !relation.mutable\n',
				replacement: '\t\t\t\t\ttarget.kind === "whole"\n',
				why: "An immutable owner's slot through a query entry carries none of its counts and ends, as a mutable owner's does, so the stratum's appends to it draw none into its slot: the owner inserted through MyOwner or Renamed is not stored with its counts its members'."
			}
		]
	})
