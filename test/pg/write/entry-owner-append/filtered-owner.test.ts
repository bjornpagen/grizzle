/**
 * A role writing a closed owner through a query entry that fixes its `by` to the session's claim, and the members of
 * its counted family whole, is installed, and a call of it that inserts the owner beside members ends on the cluster as
 * one of a role writing the owner whole does: a member of the fresh owner is accepted, the owner stored with its count
 * its members'; a member of a stored owner or of none is refused on the family's law alone, whether the role sees that
 * owner or not, and changes nothing. A closed owner's family is fixed when it is inserted, so, its members copying none
 * of its columns, the entry's own policy holds the role on it alone (physical/ddl/roles.ts `readsOwnerRows`), and the
 * host leaves the claimed `by` to the statement that writes the owner (write/frontend/compile.ts freshFillOf, SlotGroup
 * `claimed`). Before, the installation was
 * refused (UnsupportedOperation: the role writes Owner through an entry whose filter does not state the rows its
 * members' writes touch), as for an open owner, and, that refusal lifted, the call through the entry died: the host
 * read `by` off the owner's row, which holds none (grizzle internal invariant: the caller's by of Owner, admitted).
 * metis's blueprint level writes this shape (BP-LEVEL "grizzle findings" item 4).
 *
 * The box: the closed Owner(o, by) owning the counted family of Member(o, m) (filtered-owner.fixtures.ts), stored
 * owners of ann's and bob's, one of each holding a member; the writer inserting ann's fresh owner whole, through
 * MyOwner leaving `by` to the claim, or through MyOwner stating it, beside one Member: of the fresh owner, of a stored
 * owner holding members or none, ann's or bob's, or of no owner.
 *
 * Oracle: specification, docs/schema.md ("A closed owner's family is fixed when the owner is inserted": a member naming
 * a stored closed owner is refused `every` on the family's law alone, witnessed by its key) and docs/access.md
 * ("Writing through a role": an entry over a family's owner writes the owner as a write of the table does), the
 * witness `unreported` where a deferred foreign key refuses at the commit and the role reads its target through a query
 * entry (docs/errors-and-concurrency.md "Errors and outcomes", Witness). Kills: the entry's filter held to cover its
 * members' as an open owner's is; the claimed fields not left to the statement.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import {
	type FilteredCase,
	filteredAt,
	filteredGen,
	filteredTemplate,
	fresh,
	memberOf,
	outcomeOf,
	storedMembers,
	storedOwners,
	type Target,
	type Writer
} from "#test/pg/write/entry-owner-append/filtered-owner.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

type Feature =
	| `written ${Writer}`
	| `the member into ${Target}`
	| "refused in the statement"
	| "refused at the commit"

/** A closed owner written through a query entry filtered by a claim, its members whole, is installed and written as one written whole is. */
export const aClosedOwnerWrittenThroughAClaimsEntryBesideItsMembersWholeIsInstalledAndWrittenAsOneWrittenWholeIs =
	property.exhaust(finite(filteredGen), {
		needs: { filtered: Substrate.fresh(filteredTemplate) },
		situations: [
			"written whole",
			"written entry",
			"written stated",
			"the member into the fresh owner",
			"the member into ann's stored owner",
			"the member into ann's empty owner",
			"the member into bob's stored owner",
			"the member into bob's empty owner",
			"the member into no owner",
			"refused in the statement",
			"refused at the commit"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ filtered }, k: Case<Feature>) =>
			(c: FilteredCase) =>
				filtered.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = filteredAt(m.declared)
								const s = yield* Substrate
								const reader = yield* s.session({ ...ownerSession(), label: "filtered owner" })
								const names = namesOf(m)
								const served = yield* servedFixture(m, at.login)
								const member = memberOf(c.target)
								const applied = yield* Effect.gen(function* () {
									const whole = yield* Db.open(served.login.roles.whole, {})
									const seeded = yield* writeAnswerOf(
										whole.workload.wholeWrite.once({
											params: {},
											facts: { insert: { Owner: [...storedOwners], Member: [...storedMembers] } }
										})
									)
									assert.equal(seeded._tag, "accepted", "the stored owners and members are seeded")
									const ann = { token: tokenOf({ sub: "ann" }) }
									switch (c.writer) {
										case "whole":
											return yield* whole.workload.wholeWrite
												.once({
													params: {},
													facts: { insert: { Owner: [fresh], Member: [member] } }
												})
												.pipe(writeAnswerOf, Effect.result)
										case "entry": {
											const db = yield* Db.open(served.login.roles.entry, ann)
											return yield* db.workload.entryWrite
												.once({
													params: {},
													facts: { insert: { MyOwner: [{ o: fresh.o }], Member: [member] } }
												})
												.pipe(writeAnswerOf, Effect.result)
										}
										case "stated": {
											const db = yield* Db.open(served.login.roles.stated, ann)
											return yield* db.workload.statedWrite
												.once({
													params: {},
													facts: { insert: { MyOwner: [fresh], Member: [member] } }
												})
												.pipe(writeAnswerOf, Effect.result)
										}
									}
								}).pipe(withLayer(served.layer))
								k.note(`written ${c.writer}`)
								k.note(`the member into ${c.target}`)
								const label = Formatter.format(c)
								if (Result.isFailure(applied)) {
									return assert.fail(
										`${label}: the call failed with ${applied.failure._tag}: ${applied.failure.message}`
									)
								}
								const answer = applied.success
								const outcome = outcomeOf(c.target)
								const added = outcome === "accepted"
								if (added) {
									assert.equal(
										answer._tag,
										"accepted",
										`${label}: its outcome, ${Formatter.format(answer)}`
									)
								} else {
									k.note(
										outcome === "statement" ? "refused in the statement" : "refused at the commit"
									)
									if (answer._tag !== "refused") {
										return assert.fail(
											`${label}: refused on the family's law, not ${Formatter.format(answer)}`
										)
									}
									const refused = namedLaws(answer.refused)
									assert.deepEqual(
										{
											kind: answer.refused.kind,
											laws: Arr.map(refused, (r) => r.law),
											by: Arr.map(refused, (r) => r.by.kind)
										},
										{
											kind: "every",
											laws: [names.described(names.lawOf(at.family))],
											by: [outcome === "statement" ? "statement" : "constraint"]
										},
										`${label}: refused on the family's law alone, where the specification refuses it`
									)
									assert.deepEqual(
										answer.witness,
										outcome === "commit" && c.writer !== "whole"
											? { kind: "unreported" }
											: { kind: "key", relation: "Member", values: member },
										`${label}: the witness is the member's key, unreported at the commit through an entry`
									)
								}
								const owners = yield* reader.values(
									`SELECT ${Arr.join(
										Arr.map(["o", "by", "members"] as const, (f) => names.column(at.Owner, f)),
										", "
									)} FROM ${names.table(at.Owner)} ORDER BY 1`,
									[]
								)
								const members = yield* reader.values(
									`SELECT ${names.column(at.Member, "o")}, ${names.column(at.Member, "m")} FROM ${names.table(at.Member)} ORDER BY 1, 2`,
									[]
								)
								const counted = (o: number) =>
									Arr.length(Arr.filter(storedMembers, (x) => x.o === o))
								assert.deepEqual(
									Arr.map(owners, (r) => Arr.map(r, String)),
									Arr.map(
										[
											...Arr.map(storedOwners, (x) => [x.o, x.by, counted(x.o)] as const),
											...(added ? [[fresh.o, fresh.by, 1] as const] : [])
										],
										(r) => Arr.map(r, String)
									),
									`${label}: the stored owners, each count its members'`
								)
								assert.deepEqual(
									Arr.map(members, (r) => Arr.map(r, String)),
									Arr.map([...storedMembers, ...(added ? [member] : [])], (x) => [
										String(x.o),
										String(x.m)
									]),
									`${label}: the stored members`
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
			name: `a closed owner's family is fixed when it is inserted, a member naming a stored one refused on the family's law alone (docs/schema.md "A closed owner's family is fixed when the owner is inserted"), and an entry over a family's owner writes the owner as a write of the table does (docs/access.md "Writing through a role"), its witness at the commit unreported (docs/errors-and-concurrency.md "Errors and outcomes")`
		},
		box: "the closed Owner(o, by) owning the counted family of Member(o, m), stored owners of ann's and bob's, one of each holding a member; ann's fresh owner inserted whole, through MyOwner leaving by to the claim or through MyOwner stating it, beside one Member of the fresh owner, of a stored owner holding members or none, or of no owner",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t\t} else if (readsOwnerRows(hold) && !covers(own.membership, membership)) {\n",
				replacement: "\t\t} else if (!covers(own.membership, membership)) {\n",
				why: "A closed owner's entry held to cover its members' filters as an open owner's is: the role writing Owner through MyOwner and Member whole is refused at its installation, metis's blueprint level among them."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\t\t\t\t...r.claimed.map((c) => [fieldColumnKey(c), claimedLater] as const)\n",
				replacement: "",
				why: "The field MyOwner fixes to the claim is not left to the statement: the host reads the fresh owner's by off its row, which holds none, and the call through MyOwner dies."
			}
		]
	})
