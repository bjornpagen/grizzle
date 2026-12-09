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
 * stratum.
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
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Feature = `the owner inserted ${AppendCase["owner"]}` | `appends ${AppendCase["appended"]}`

/** An immutable owner inserted through a query entry takes its families' appends in its stratum on the cluster as one inserted whole does. */
export const anImmutableOwnerInsertedThroughAQueryEntryTakesItsFamiliesAppendsInItsStratumAsOneInsertedWholeDoes =
	property.exhaust(finite(appendGen), {
		needs: { appends: Substrate.fresh(appendsTemplate) },
		situations: [
			"the owner inserted whole",
			"the owner inserted entry",
			"the owner inserted renamed",
			"appends members",
			"appends nested lines"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ appends }, k: Case<Feature>) =>
			(c) =>
				Effect.scoped(
					Effect.flatMap(appends, (taken) =>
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
									switch (c.owner) {
										case "whole": {
											const db = yield* Db.open(served.login.roles.whole, {})
											return yield* Effect.result(
												writeAnswerOf(
													c.appended === "members"
														? db.workload.wholeMembers.once({
																params: {},
																facts: { insert: { Owner: [owner], Member: appended } }
															})
														: db.workload.wholeLines.once({
																params: {},
																facts: { insert: { Owner: [owner], Sheet: sheets } }
															})
												)
											)
										}
										case "entry": {
											const db = yield* Db.open(served.login.roles.entry, {})
											return yield* Effect.result(
												writeAnswerOf(
													c.appended === "members"
														? db.workload.entryMembers.once({
																params: {},
																facts: { insert: { MyOwner: [owner], Member: appended } }
															})
														: db.workload.entryLines.once({
																params: {},
																facts: { insert: { MyOwner: [owner], Sheet: sheets } }
															})
												)
											)
										}
										case "renamed": {
											const db = yield* Db.open(served.login.roles.renamed, {})
											const renamed = [{ key: owner.o, author: owner.by }]
											return yield* Effect.result(
												writeAnswerOf(
													c.appended === "members"
														? db.workload.renamedMembers.once({
																params: {},
																facts: { insert: { Renamed: renamed, Member: appended } }
															})
														: db.workload.renamedLines.once({
																params: {},
																facts: { insert: { Renamed: renamed, Sheet: sheets } }
															})
												)
											)
										}
									}
								}).pipe(withLayer(served.layer))
								k.note(`the owner inserted ${c.owner}`)
								k.note(`appends ${c.appended}`)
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
					)
				),
		oracle: {
			kind: "specification",
			name: "an immutable (closed) owner's family is fixed when it is inserted, its count its group's members written with its insert (docs/schema.md \"A closed owner's family is fixed when the owner is inserted\"), and an entry over a family's owner writes the owner as a write of the table does (docs/access.md \"Writing through a role\")"
		},
		box: "the immutable Owner owning counted families of Member and Line, Sheet the ordered family of Line; the writer inserting an Owner whole, through MyOwner or through Renamed, beside two Members, or a Sheet nesting two Lines, in one stratum",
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
