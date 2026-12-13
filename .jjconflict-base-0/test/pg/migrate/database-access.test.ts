/**
 * `grizzle migrate` closes the database to PUBLIC and lets each login of its installation in (sql/catalog.ts
 * signInBlock): after it, PUBLIC holds neither CONNECT nor TEMPORARY on the database, which PostgreSQL gives it on every
 * database it makes, and each login holds CONNECT and TEMPORARY by a grant of its own (TEMPORARY for the COPY stages it
 * makes, sql/catalog.ts StageStatement), and the drift check judges both
 * (deploy/admission/roles.ts privilegeFamilies, adapter/admission/roles.ts publicDatabaseQuery).
 *
 * A case installs a schema whose login `desk` holds one role, then, by the case, leaves the database as migrate left it,
 * grants PUBLIC TEMPORARY on it again, or revokes desk's CONNECT or TEMPORARY, each as a superuser; then checks drift,
 * which names exactly the hand change, PUBLIC's TEMPORARY unexpected or desk's CONNECT or TEMPORARY missing, and nothing
 * as migrate left it; then
 * migrates again, nothing pending, after which the database's access is migrate's again and drift names nothing.
 *
 * Oracle: the specification, read off PostgreSQL's pg_database ACL (aclexplode of datacl, PostgreSQL's default where
 * none was ever set).
 *
 * Box, exhausted: the four accesses (database-access.dictionary.ts). Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { DriftMismatch } from "#adapter/admission/drift.ts"
import { checkDrift, checkTarget } from "#adapter/migrate/apply.ts"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { accesses } from "#test/pg/migrate/database-access.dictionary.ts"
import { driftedOf } from "#test/pg/migrate/recorded-drift.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import type { Version } from "#test/support/install-migrate.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import {
	apply,
	noFurther,
	openMigrator,
	committedOf,
	refusal
} from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** What stands of the database's access (database-access.dictionary.ts). */
type Access = (typeof accesses)[number]

const Note = relation("Note", { id: int4 }, ["id"])

/** The version under `name`: Note, a reader of it, and the login `desk` holding the reader, serving nothing. */
const versionOf = (name: string) => {
	const base = schema(name, [Note], [])
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	const desk = login(base, "desk", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: []
	})
	return { version: { schema: base, logins: [desk] } satisfies Version, desk }
}

/** The hand change of each access, as a superuser types it on the database `database` and the login `role`. */
const handChange = (access: Access, database: string, role: string): Option.Option<string> => {
	switch (access) {
		case "as migrate left it":
			return Option.none()
		case "PUBLIC granted TEMPORARY again":
			return Option.some(`GRANT TEMPORARY ON DATABASE ${database} TO PUBLIC`)
		case "the login's CONNECT revoked":
			return Option.some(`REVOKE CONNECT ON DATABASE ${database} FROM ${quoteIdent(role)}`)
		case "the login's TEMPORARY revoked":
			return Option.some(`REVOKE TEMPORARY ON DATABASE ${database} FROM ${quoteIdent(role)}`)
	}
}

/** The drift facts of each access's hand change, each `<kind> <role> <privilege>`. */
const driftOf = (access: Access, role: string): Array<string> => {
	switch (access) {
		case "as migrate left it":
			return []
		case "PUBLIC granted TEMPORARY again":
			return ["unexpected PUBLIC TEMPORARY"]
		case "the login's CONNECT revoked":
			return [`missing ${role} CONNECT`]
		case "the login's TEMPORARY revoked":
			return [`missing ${role} TEMPORARY`]
	}
}

/** Migrate closes the database to PUBLIC and grants each login CONNECT and TEMPORARY; drift judges both. */
export const migrateClosesTheDatabaseToPublicAndLetsEachLoginInAndDriftJudgesBoth =
	property.exhaust(finite(word(accesses)), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: accesses satisfies ReadonlyArray<Reached<Access>>,
		check:
			({ substrate }, c: Case<Access>) =>
			(access) =>
				Effect.gen(function* () {
					c.note(access)
					const { m, first } = yield* installFirst("access", versionOf)
					const s = yield* Substrate
					const desk = m.as(first.desk).role
					const database = quoteIdent(s.database)
					/** Each grant on the database to `grantee`, PUBLIC for PostgreSQL's 0, of CONNECT or TEMPORARY. */
					const heldAccess = () =>
						s.superuserRead((rows) =>
							rows(
								`SELECT CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END || ' ' || x.privilege_type FROM pg_catalog.pg_database AS d, pg_catalog.aclexplode(coalesce(d.datacl, pg_catalog.acldefault('d', d.datdba))) AS x WHERE d.datname = ${quoteString(s.database)} AND x.grantee <> d.datdba AND x.privilege_type IN ('CONNECT', 'TEMPORARY') ORDER BY 1`
							)
						)
					const owner = m.ambientOwner.credentials.role
					/** The grants of the installation's, the migration identity's own left out (substrate.ts ownerLogin). */
					const installation = (rows: ReadonlyArray<ReadonlyArray<unknown>>) =>
						Arr.filter(
							Arr.map(rows, (row) => String(row[0])),
							(grant) => grant !== `${owner} CONNECT`
						)
					const granted = [`${desk} CONNECT`, `${desk} TEMPORARY`]
					const installed = yield* heldAccess()
					assert.deepEqual(
						installation(installed),
						granted,
						"migrate leaves PUBLIC neither CONNECT nor TEMPORARY, and the login both"
					)
					const change = handChange(access, database, desk)
					if (Option.isSome(change)) {
						yield* s.superuser(change.value)
					}
					const session = yield* openMigrator(s, m.ambientOwner.credentials)
					const target = { snapshot: m.snapshot, folders: m.folders }
					const checked = succeeded(checkTarget(committedOf(target), session.installation))
					const drifted: ReadonlyArray<DriftMismatch> = Option.isSome(change)
						? yield* refusal(checkDrift(session, checked, { kind: "read" })).pipe(
								Effect.map(driftedOf)
							)
						: yield* Effect.as(checkDrift(session, checked, { kind: "read" }), [])
					const facts = Arr.map(drifted, (d) =>
						d.kind !== "differs" && d.kind !== "source" && d.fact.kind === "privilege"
							? `${d.kind} ${d.fact.role} ${d.fact.privilege}`
							: d.kind
					)
					assert.deepEqual(facts, driftOf(access, desk), "drift names exactly the hand change")
					yield* apply(session, target, noFurther)
					const restored = yield* heldAccess()
					assert.deepEqual(
						installation(restored),
						granted,
						"migrate again restores the database's access"
					)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's pg_database ACL: PUBLIC holds neither CONNECT nor TEMPORARY, each login both, and drift names a hand change of either"
		},
		box: "the four accesses: as migrate left it, PUBLIC granted TEMPORARY again, the login's CONNECT revoked, the login's TEMPORARY revoked",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/catalog.ts",
				original:
					'\t\tformatted("REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC", [thisDatabase]),\n',
				replacement: "",
				why: "PUBLIC keeps CONNECT and TEMPORARY: any role reaches the database and makes temporary objects in it."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: "\t\t\t? [verifierRead(step.role), set, connect, ...membership]\n",
				replacement: "\t\t\t? [verifierRead(step.role), set, ...membership]\n",
				why: "A password login holds no CONNECT of its own: closed to PUBLIC, the database refuses it."
			},
			{
				file: "packages/engine/src/sql/catalog.ts",
				original: 'export const loginDatabaseGrants = ["CONNECT", "TEMPORARY"] as const',
				replacement: 'export const loginDatabaseGrants = ["CONNECT"] as const',
				why: "A login holds no TEMPORARY: its session's first staged call is refused its stage (42501)."
			},
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original: '\t\t\t\t\tout.push(privilegeFact(d, "PUBLIC"))\n',
				replacement: "",
				why: "Drift never judges PUBLIC's privileges on the database: a hand grant to PUBLIC goes unseen."
			},
			{
				file: "packages/engine/src/deploy/admission/roles.ts",
				original: "\t\t\tprivileges: [...judged.privileges, ...loginDatabasePrivileges],\n",
				replacement: "\t\t\tprivileges: judged.privileges,\n",
				why: "Drift never expects a login's CONNECT or TEMPORARY: a revoked one goes unseen."
			}
		]
	})
