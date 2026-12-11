/**
 * A family's members are inserted through a query entry that fixes a field of theirs to the session's claim, beside
 * their owner, inserted whole or through an entry of its own, in one stratum: the host draws the owner's count from the
 * call's rows, and the family's statement writes each member from the entry's fill over them (write/frontend/compile.ts
 * MemberSource `filled`), its claimed field read from the claims, after the entry's precheck and under its row policy,
 * so the database holds every member to the session. metis's blueprint level writes this shape: a Version and its
 * VersionFrameworks, a Conflict and its ConflictMembers, each member through an entry (MyVersionFramework,
 * MyConflictMember) fixing `by` to the session's subject and gated on its power. Before, the compile refused every
 * write of a family's member through a query entry (UnsupportedOperation, "grizzle draws its family's values from its
 * rows on the host"), and, that refusal lifted alone, the additions statement held no column for the claimed `by` (an
 * internal defect).
 *
 * The box: the closed Owner(o, by) owning the counted family of Member(o, m, by), a member's `by` held to its owner's,
 * and Editor(sub), ann alone (member-entry.fixtures.ts); MyMember holding a member to the session's subject, an editor;
 * the session ann's or carl's; the writer `split`, inserting Owner whole stating `by`, the session's or bob's,
 * `entries`, inserting it through MyOwner, each beside one or two Members through MyMember, `queried`, writing as
 * `entries` does by queries over the call's relation parameters, each entry's fill read over the query's rows
 * (write/frontend/compile.ts describedEdits; before, refused as an insert by a query through a query entry), or `direct`, a session of
 * `split`'s role inserting Member rows of bob's by SQL.
 *
 * Oracle: specification, docs/reads-and-writes.md ("Writes": a family's member is written from an array, whole or through
 * a query entry) and docs/access.md ("Writing through a role": an entry's
 * fixed fields are the claims', an addition outside it is refused `outsideWorld`, and its table is under row security):
 * the outcome `outcomeOf` names; accepted with the owner's count its members' and each member's `by` the session's; a
 * member of an owner of bob's refused by the database at the commit by the one foreign key Member(o, by) to Owner(o, by)
 * the family's law and the containment share, so its refusal names both (`some`), its witness unreported; a direct
 * writer's row refused by MyMember's row policy, 42501; nothing stored but where accepted. Kills: the family statement
 * reading the slot raw, the host reading the members' facts in the target's words, the member precheck judging the claims alone, and the entry's grants holding no drawn column.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import {
	editors,
	freshOwner,
	type MemberEntryCase,
	memberEntryAt,
	memberEntryGen,
	memberEntryTemplate,
	memberRows,
	outcomeOf,
	ownerByOf,
	subjectOf
} from "#test/pg/write/entry-owner-append/member-entry.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate, worldSession } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

type Feature =
	| `written ${MemberEntryCase["writer"]}`
	| `the session ${MemberEntryCase["session"]}`
	| `the owner ${MemberEntryCase["owner"]}`
	| `${MemberEntryCase["members"]} members`
	| `ended ${ReturnType<typeof outcomeOf>}`

/** A family's members inserted through a query entry fixing their `by` to the claim are written beside their owner, held to the session by the database. */
export const aFamilysMembersInsertedThroughAClaimsEntryAreWrittenBesideTheirOwnerHeldToTheSessionByTheDatabase =
	property.exhaust(finite(memberEntryGen), {
		needs: { installed: Substrate.fresh(memberEntryTemplate) },
		situations: [
			"written split",
			"written entries",
			"written queried",
			"written direct",
			"the session an editor",
			"the session no editor",
			"the owner the session's",
			"the owner another's",
			"1 members",
			"2 members",
			"ended accepted",
			"ended outsideWorld",
			"ended commit",
			"ended row policy"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ installed }, k: Case<Feature>) =>
			(c: MemberEntryCase) =>
				installed.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const at = memberEntryAt(m.declared)
								const s = yield* Substrate
								const reader = yield* s.session({ ...ownerSession(), label: "member entry" })
								const names = namesOf(m)
								const served = yield* servedFixture(m, at.login)
								const members = memberRows(c.members)
								const subject = subjectOf(c)
								const ownerBy = ownerByOf(c)
								const session = { token: tokenOf({ sub: subject }) }
								const outcome = outcomeOf(c)
								const label = Formatter.format(c)
								k.note(`written ${c.writer}`)
								k.note(`the session ${c.session}`)
								k.note(`the owner ${c.owner}`)
								k.note(`${c.members} members`)
								k.note(`ended ${outcome}`)
								const seeded = yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.whole, {})
									return yield* writeAnswerOf(
										db.workload.seed.once({
											params: {},
											facts: { insert: { Editor: [...editors] } }
										})
									)
								}).pipe(withLayer(served.layer))
								assert.equal(seeded._tag, "accepted", "the editors are seeded")
								const writer = c.writer
								if (writer === "direct") {
									const direct = yield* s.session({
										...worldSession(m.world(at.split), {
											kind: "document",
											text: jsonText({ Session: { sub: subject } })
										}),
										label: "a direct member insert"
									})
									const columns = Arr.join(
										Arr.map(["o", "m", "by"] as const, (f) => names.column(at.Member, f)),
										", "
									)
									yield* direct.begin
									const sent = yield* Effect.result(
										direct.query(
											`INSERT INTO ${names.table(at.Member)} (${columns}) VALUES ${Arr.join(
												Arr.map(members, (x) => `(${x.owner}, ${x.m}, '${ownerBy}')`),
												", "
											)}`,
											[]
										)
									)
									yield* direct.rollback
									const fields = sent._tag === "Failure" ? pgErrorFields(sent.failure) : undefined
									assert.equal(fields?.code, "42501", `${label}: refused by PostgreSQL`)
									assert.ok(
										Str.startsWith("new row violates row-level security policy")(
											fields?.message ?? ""
										),
										`${label}: refused by MyMember's row policy: ${fields?.message ?? ""}`
									)
								} else {
									const applied = yield* Effect.gen(function* () {
										switch (writer) {
											case "split": {
												const db = yield* Db.open(served.login.roles.split, session)
												return yield* db.workload.splitWrite
													.once({
														params: {},
														facts: {
															insert: {
																Owner: [{ o: freshOwner, by: ownerBy }],
																MyMember: [...members]
															}
														}
													})
													.pipe(writeAnswerOf, Effect.result)
											}
											case "entries": {
												const db = yield* Db.open(served.login.roles.entries, session)
												return yield* db.workload.entriesWrite
													.once({
														params: {},
														facts: {
															insert: { MyOwner: [{ o: freshOwner }], MyMember: [...members] }
														}
													})
													.pipe(writeAnswerOf, Effect.result)
											}
											case "queried": {
												const db = yield* Db.open(served.login.roles.entries, session)
												return yield* db.workload.queriedWrite
													.once({
														params: { owners: [{ o: freshOwner }], members: [...members] },
														facts: {}
													})
													.pipe(writeAnswerOf, Effect.result)
											}
										}
									}).pipe(withLayer(served.layer))
									if (Result.isFailure(applied)) {
										return assert.fail(
											`${label}: the call failed with ${applied.failure._tag}: ${applied.failure.message}`
										)
									}
									const answer = applied.success
									switch (outcome) {
										case "accepted":
										case "outsideWorld":
											assert.equal(
												answer._tag,
												outcome,
												`${label}: its outcome, ${Formatter.format(answer)}`
											)
											break
										case "row policy":
											return assert.fail(
												`${label}: a served call is prechecked before its row policy`
											)
										case "commit": {
											if (answer._tag !== "refused") {
												return assert.fail(
													`${label}: refused at the commit, not ${Formatter.format(answer)}`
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
													kind: "some",
													laws: [
														names.described(names.lawOf(at.family)),
														names.described(names.lawOf(at.members))
													],
													by: ["constraint", "constraint"]
												},
												`${label}: refused by the database at the commit, by the one foreign key the family's law and the containment share`
											)
											assert.deepEqual(
												answer.witness,
												{ kind: "unreported" },
												`${label}: its witness`
											)
										}
									}
								}
								const added = outcome === "accepted"
								const owners = yield* reader.values(
									`SELECT ${Arr.join(
										Arr.map(["o", "by", "members"] as const, (f) => names.column(at.Owner, f)),
										", "
									)} FROM ${names.table(at.Owner)} ORDER BY 1`,
									[]
								)
								const stored = yield* reader.values(
									`SELECT ${Arr.join(
										Arr.map(["o", "m", "by"] as const, (f) => names.column(at.Member, f)),
										", "
									)} FROM ${names.table(at.Member)} ORDER BY 1, 2`,
									[]
								)
								assert.deepEqual(
									Arr.map(owners, (r) => Arr.map(r, String)),
									added ? [[String(freshOwner), subject, String(c.members)]] : [],
									`${label}: the stored owner, its count its members'`
								)
								assert.deepEqual(
									Arr.map(stored, (r) => Arr.map(r, String)),
									added ? Arr.map(members, (x) => [String(x.owner), String(x.m), subject]) : [],
									`${label}: the stored members, each by the session's subject`
								)
							}).pipe(bounded),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: `a family's member is written from an array, whole or through a query entry (docs/reads-and-writes.md "Writes"), an entry's claim-fixed fields read from the session's claims, an addition outside it refused outsideWorld, its table under row security (docs/access.md "Writing through a role"); a law the commit refuses is witnessed unreported through an entry (docs/errors-and-concurrency.md "Errors and outcomes")`
		},
		box: "the closed Owner(o, by) owning the counted family of Member(o, m, by), a member's by held to its owner's, Editor holding ann; MyMember holding members to the session's subject, an editor; the session ann's or carl's; the owner inserted whole stating by, the session's or bob's, or through MyOwner, beside one or two Members through MyMember, or Member rows of bob's inserted by SQL under split's role",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\t\t\tconst filled = substitute(entry.fill, entryRowsParam, (input) =>\n\t\t\t\t\t\t\tsourceOf({ kind: "described", roots }, entry.entry.entry, input)\n\t\t\t\t\t\t)\n',
				replacement:
					'\t\t\t\t\t\tconst filled = sourceOf({ kind: "described", roots }, relation.name, heading)\n',
				why: "The queried write's members are read as MyMember's rows in its own words, never through its fill: their `by`, the session's claim, is no column the family statement reads, and the write fails where it compiles or writes."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\t\t\t\t\t\t\t\tentry: Object.freeze({ kind: "entry", entry: entry.entry }),\n\t\t\t\t\t\t\t\t\tclaims: heldClaims(claims, { kind: "described", node: filled })\n',
				replacement:
					'\t\t\t\t\t\t\t\t\tentry: wholeVia,\n\t\t\t\t\t\t\t\t\tclaims: heldClaims(claims, { kind: "described", node: filled })\n',
				why: "The queried write's members are checked as whole rows, not against MyMember: a session no editor's call is not refused outsideWorld before any write, its rows meeting MyMember's row policy in the database instead."
			},
			{
				file: "packages/engine/src/write/family/written.ts",
				original:
					"export const filledSlot = (slot: MemberSlot, filled: FilledSlots): MemberSlot => {\n",
				replacement:
					"export const filledSlot = (slot: MemberSlot, filled: FilledSlots): MemberSlot => {\n\treturn slot\n",
				why: "The family statement reads a member slot written through MyMember as the slot states it, in the entry's words, never through the entry's fill: no row it appends holds the claimed `by`, and the program dies compiling (an internal defect)."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: "\t\t\tfactsChecks(c).map((check) => ({\n",
				replacement: '\t\t\tfactsChecks({ ...c, entry: { kind: "whole" } }).map((check) => ({\n',
				why: "A member's facts through MyMember are judged by the role's claims alone, never by the entry's membership: a session that is no editor reaches the family statement, which MyMember's row policy refuses with 42501, so the call fails instead of ending outsideWorld."
			},
			{
				file: "packages/engine/src/runtime/write/bind.ts",
				original:
					"\t\t\t\t\t\t\ta.relation === relation ? [factsSegment(a.stated, columns, normal.slot(a.slot))] : []",
				replacement:
					'\t\t\t\t\t\t\ta.relation === relation ? [factsSegment({ kind: "relation" }, columns, normal.slot(a.slot))] : []',
				why: "The host reads a member slot's facts through MyMember by Member's field names, not the entry's: MyMember's `owner`, binding `o`, is read as no field, so the host draws no group of the fresh owner and the call dies on a row a reader reads."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original:
					'\t\t...columnsGrant(relation, "SELECT", [...fields.map((f) => f.column), ...drawn]),\n',
				replacement:
					'\t\t...columnsGrant(\n\t\t\trelation,\n\t\t\t"SELECT",\n\t\t\tfields.map((f) => f.column)\n\t\t),\n',
				why: "A role writing Member through MyMember holds no SELECT on the family's drawn index, which its family statement reads at its group's last member: the program is refused compiling, a statement reading what its grants do not hold."
			}
		]
	})
