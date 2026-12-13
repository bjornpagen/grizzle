/**
 * A live source removed and added again by the folders of one `grizzle migrate`: its decoder login holds the
 * replication right once the apply's files committed (adapter/migrate/live.ts grantReplicationRight), read as the login
 * stands then, never as the survey found it before any folder ran.
 *
 * A case installs a version whose login serves a read of Note, so the installation holds a live source and its decoder
 * login, which the install gives the replication right; then drafts the version whose login serves nothing, which drops
 * the live source and its decoder login, and the first version again, which makes the decoder login again by the same
 * name (core/identity.ts liveSource), without the right; and migrates the two drafts in one apply, or each in an apply
 * of its own.
 *
 * The migration identity is the test cluster's owner, no superuser, holding REPLICATION and CREATEROLE (as PlanetScale's
 * `postgres` does), so the right is given by a role that is no superuser, as its admin by creating the login
 * (adapter/migrate/live.ts attributeGrantColumn); the case reads that it is such a role.
 *
 * Oracle: the specification, read off PostgreSQL's catalog: every apply succeeds, its drift check admitting the
 * catalog, which judges each login's replication right (admission/roles.ts), and the decoder login, standing again,
 * holds the right.
 *
 * Box, exhausted: the two drafts in one apply, or in two. Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { decoderRole } from "#adapter/migrate/live.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { applies } from "#test/pg/migrate/decoder-again.dictionary.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { applyNext, draftNext, installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** How the drafts that remove the live source and add it again are migrated (decoder-again.dictionary.ts). */
type Applies = (typeof applies)[number]

const Note = relation("Note", { id: int4 }, ["id"])

/** The version under `name` whose login `desk` serves a read of Note (`serving`), so it holds a live source, or none. */
const versionOf = (name: string, serving: boolean): Version => {
	const base = schema(name, [Note], [])
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	return {
		schema: base,
		logins: [
			login(base, "desk", [reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: serving ? [workload(base, { note: Note })] : []
			})
		]
	}
}

/** A live source removed and added again leaves its decoder login holding the replication right, in one apply or two. */
export const aLiveSourceRemovedAndAddedAgainLeavesItsDecoderLoginHoldingTheReplicationRight =
	property.exhaust(finite(word(applies)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: applies satisfies ReadonlyArray<Reached<Applies>>,
		check:
			({ substrate }, c: Case<Applies>) =>
			(applies) =>
				Effect.gen(function* () {
					c.note(applies)
					const { m } = yield* installFirst("decoder_again", (name) => ({
						version: versionOf(name, true)
					}))
					const removed = yield* draftNext(
						m,
						m.snapshot,
						versionOf(m.declared, false),
						m.folders.length + 1,
						noDeclarations
					)
					const again = yield* draftNext(
						m,
						removed.snapshot,
						versionOf(m.declared, true),
						m.folders.length + 2,
						noDeclarations
					)
					if (applies === "two applies") {
						const first = yield* Effect.result(applyNext(m, [removed]))
						assert.ok(
							first._tag === "Success",
							`the removal applies: ${first._tag === "Failure" ? first.failure.message : ""}`
						)
					}
					const applied = yield* Effect.result(applyNext(m, [removed, again]))
					assert.ok(
						applied._tag === "Success",
						`the live source added again applies, its drift check admitting the catalog: ${applied._tag === "Failure" ? applied.failure.message : ""}`
					)
					const live = decoderRole(again.snapshot, { kind: "stems" })
					if (live.kind === "none") {
						return assert.fail("the version added again installs a live source")
					}
					const decoder = live.role
					const s = yield* Substrate
					const [identity] = yield* s.admin.queryValues(
						"SELECT r.rolsuper, r.rolreplication, r.rolcreaterole FROM pg_catalog.pg_roles AS r WHERE r.rolname = CURRENT_USER",
						[]
					)
					assert.deepEqual(
						identity,
						[false, true, true],
						"the migration identity is no superuser and holds REPLICATION and CREATEROLE"
					)
					const [held] = yield* s.admin.queryValues(
						"SELECT r.rolreplication FROM pg_catalog.pg_roles AS r WHERE r.rolname = $1::text",
						[decoder]
					)
					assert.equal(held?.[0], true, `${decoder} stands again and holds the replication right`)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's catalog: every apply succeeds, and the decoder login made again holds the replication right"
		},
		box: "the drafts that remove the live source and add it again, in one apply or in two",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\t\t\tdrop(kind, actionOf({ kind: "databaseGrants", action: "revoke", privileges: [h0, ...hs], role: name }))\n',
				replacement: "",
				why: "The decoder login keeps the CONNECT its sign-in granted it, so the drafted folder that removes the live source cannot drop it (2BP01)."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/live.ts",
				original: '\t\t\t\tC.or([self.col("rolsuper"), self.col("rolreplication")])\n',
				replacement: '\t\t\t\tself.col("rolsuper")\n',
				why: "The survey takes only a superuser for one that may give the REPLICATION attribute, so a migration identity that is no superuser but holds REPLICATION and CREATEROLE, as PlanetScale's postgres, gives the decoder login no right, and the apply is refused."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: '\t\t\t\t\t\tcondition: valueNot({ kind: "plVar", name: heldVariable }),\n',
				replacement: "\t\t\t\t\t\tcondition: lit.bool(false),\n",
				why: "The block takes the decoder login for one holding the right, whatever it holds: no login is given it, and the drift check refuses the apply."
			}
		]
	})
