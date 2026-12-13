/**
 * A role whose owner update rewrites its members' copies writes the member's table under its own policy there, every
 * row, whenever another role's filtered entry puts that table under row security (physical/ddl/roles.ts tableWriters: a
 * writer for every table the role's grants let it write, roleTableGrants, the list its GRANTs print), on PostgreSQL
 * 19: `editor` renames a show whose tickets `seller` sold, and the rename rewrites every ticket's copy of the name
 * though Ticket is under row security for `buyer`'s filtered entry.
 *
 * Schema (copy-policy.fixtures.ts). The box, exhausted: one or two tickets sold under show 1, then the rename of show
 * 1 from 10 to 20.
 *
 * Properties, per case: the sale is accepted, its tickets' inputs copied into its session's stages, temporary tables of
 * its own, never into Ticket, which PostgreSQL 19 refuses a COPY FROM into for a role under its row security (0A000,
 * copy.c DoCopy), as it refuses `seller`'s own; the rename is accepted; every ticket of show 1 holds showName 20; Ticket
 * is under row security and editor holds a policy on it.
 *
 * Oracle: the specification, docs/access.md (a role writes exactly the rows its grants and its policies admit, and a
 * family's copies follow their owner). Red at grizzle be82bc08 (neon-cutover mig-roles-ddl#own-3): editor held column
 * UPDATE of Ticket's copy and no policy on it, so its copy write under buyer's row security matched no row and the
 * containment Ticket(id, showName) in Show(id, name) refused the rename at COMMIT. Kill: no writer for a table the role
 * writes through no entry and no owner hold.
 *
 * Features: one ticket, two tickets.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { Db } from "#adapter/public/db.ts"
import { showsAt, showsTemplate } from "#test/pg/write/copy-policy/copy-policy.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import {
	claimsOfNoFact,
	ownerSession,
	Substrate,
	worldSession
} from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Reached = "one ticket" | "two tickets"

const counts = [1, 2] as const

/** An owner's rename rewrites its members' copies under the renaming role's own policy on the members' table. */
export const anOwnersUpdateRewritesItsMembersCopiesUnderTheRolesOwnPolicyOnTheMembersTable =
	property.exhaust(
		finite((s) => s.draw(element(counts))),
		{
			needs: { shows: Substrate.fresh(showsTemplate) },
			situations: ["one ticket", "two tickets"] satisfies ReadonlyArray<ReachedOf<Reached>>,
			check:
				({ shows }, c: Case<Reached>) =>
				(count: 1 | 2) =>
					shows.pipe(
						Effect.flatMap((taken) =>
							Effect.provideService(
								Effect.gen(function* () {
									c.note(count === 1 ? "one ticket" : "two tickets")
									const m = taken.value
									const s0 = showsAt(m.declared)
									const s = yield* Substrate
									const owner = yield* s.session({ ...ownerSession(), label: "shows owner" })
									const names = namesOf(m)
									const show = names.table(s0.Show)
									const ticket = names.table(s0.Ticket)
									const sc = (f: "id" | "name" | "tickets") => names.column(s0.Show, f)
									const served = yield* servedFixture(m, s0.login)
									yield* owner.query(
										`INSERT INTO ${show} (${sc("id")}, ${sc("name")}, ${sc("tickets")}) VALUES (1, 10, 0)`,
										[]
									)
									/** The stages the substrate's sessions hold, each a temporary table a call copied its inputs into. */
									const stages = Effect.map(
										owner.values(
											"SELECT count(*)::int8 FROM pg_catalog.pg_class WHERE relpersistence = 't' AND relname LIKE 'grizzle\\_s\\_%'",
											[]
										),
										(rows) => Number(rows[0]?.[0])
									)
									const sold = yield* Effect.gen(function* () {
										const db = yield* Db.open(served.login.roles.seller, {})
										const answer = yield* db.workload.sell
											.once({
												params: {},
												facts: {
													insert: {
														Ticket: Array.from({ length: count }, (_, i) => ({
															id: 1,
															seat: i + 1
														}))
													}
												}
											})
											.pipe(writeAnswerOf)
										return { answer, stages: yield* stages }
									}).pipe(withLayer(served.layer))
									assert.equal(
										sold.answer._tag,
										"accepted",
										"the sale under Ticket's row security is accepted"
									)
									assert.ok(
										sold.stages > 0,
										"the sale copied its tickets into its session's stages"
									)
									const direct = yield* s.session({
										...worldSession(m.world(s0.seller), claimsOfNoFact),
										label: "seller's own COPY"
									})
									const copied = yield* Effect.result(
										direct.query(
											`COPY ${ticket} (${names.column(s0.Ticket, "id")}, ${names.column(s0.Ticket, "seat")}) FROM STDIN (FORMAT binary)`,
											[]
										)
									)
									const refused =
										copied._tag === "Failure" ? pgErrorFields(copied.failure) : undefined
									assert.equal(
										refused?.code,
										"0A000",
										"a COPY into Ticket itself, under its row security, is refused"
									)
									yield* Effect.gen(function* () {
										const db = yield* Db.open(served.login.roles.editor, {})
										return yield* db.workload.rename
											.once({ params: {}, facts: { put: { Show: [{ id: 1, name: 20 }] } } })
											.pipe(writeAnswerOf)
									}).pipe(withLayer(served.layer))
									const copies = yield* owner.values(
										`SELECT ${names.column(s0.Ticket, "showName")} FROM ${ticket} ORDER BY 1`,
										[]
									)
									assert.deepEqual(
										Arr.map(copies, (r) => Number(r[0])),
										Array.from({ length: count }, () => 20),
										"every ticket of show 1 holds the renamed show's name"
									)
									const secured = yield* owner.values(
										`SELECT relrowsecurity FROM pg_class WHERE oid = '${ticket}'::regclass`,
										[]
									)
									assert.equal(
										secured[0]?.[0],
										true,
										"Ticket is under row security for buyer's entry"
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
				name: "docs/access.md: a role writes exactly the rows its grants and policies admit, and a family's copies follow their owner"
			},
			box: "one or two tickets sold under show 1, then show 1 renamed from 10 to 20",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/roles.ts",
					original: "\t\t!writers.some((w) => w.relation === relation)\n",
					replacement: "\t\tfalse\n",
					why: "A table the role writes through no entry and no owner hold has no writer, so no policy: editor's copy write under buyer's row security matches no ticket, and the containment refuses the rename at COMMIT."
				}
			]
		}
	)
