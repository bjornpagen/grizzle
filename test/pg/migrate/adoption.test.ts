/**
 * The migration identity ends a backend of any role its migrations create (sql/ast.ts AdoptRole): it adopts each one
 * it creates, a login and its theory roles, WITH INHERIT TRUE, so it holds the privileges of the role a backend
 * authenticated as, which PostgreSQL 19 asks of the role that ends another's backend (procarray.c
 * TerminateOtherDBBackends, which `DROP DATABASE ... WITH (FORCE)` runs, and signalfuncs.c pg_signal_backend, both by
 * has_privs_of_role). PostgreSQL grants a role's creator ADMIN alone (user.c CreateRole), so without the adoption the
 * identity, no superuser and no member of pg_signal_backend, is refused (42501).
 *
 * A case installs a login, `desk`, with a role, `scribe`, through its migration, opens a session of `desk`, resting or
 * in a transaction acting as `scribe`, and ends it as the migration identity.
 *
 * Oracle: PostgreSQL's own activity. The end succeeds and the session's backend is gone; and the drift check, which
 * expects the adoption, admits the installation.
 *
 * The box, exhausted: the session resting, or acting as its role.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Option } from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { terminationWaitMaxMillis } from "#compiler/sql/print.ts"
import { Id } from "#test/support/ids.ts"
import { noPlaceholders, type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { roleSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: Id, n: int4 }, ["id"])

/** What the session of `desk` does when the identity ends it: rests between transactions, or acts as `scribe`. */
type Doing = "resting" | "acting"

type AdoptionFeature = "a resting session ended" | "a session acting as its role ended"

const box: Gen<Doing> = (s) => s.draw(element<Doing>(["resting", "acting"]))

/** The installation under `name`: the login `desk` and its role `scribe`, which writes the notes. */
const builtOf = (name: string) => {
	const base = schema(name, [Note], [])
	const scribe = role(
		base,
		"scribe",
		{ Note },
		{ writes: { Note: "insert" }, contexts: [], scope: {} }
	)
	return {
		base,
		scribe,
		desk: login(base, "desk", [scribe], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: []
		})
	}
}

type Built = ReturnType<typeof builtOf>

const adoptionCase = (doing: Doing, c: Case<AdoptionFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const built: Array<Built> = []
		const first = (name: string): Version => {
			const b = builtOf(name)
			built.push(b)
			return { schema: b.base, logins: [b.desk] }
		}
		const m = yield* migrated({
			label: "adoption",
			schemaName: { kind: "unique" },
			first,
			later: [],
			apply: noPlaceholders,
			declared: () => noDeclarations,
			observe: Option.none()
		})
		const b = defined(built[0], "the installed version")
		const credentials = yield* substrate.login(roleNameOf(b.desk, m.key, { kind: "stems" }))
		const session = yield* substrate.session({ ...roleSession(credentials), label: "desk" })
		if (doing === "acting") {
			yield* session.begin
			yield* session.query(
				`SET LOCAL ROLE ${quoteIdent(roleNameOf(b.scribe, m.key, { kind: "stems" }))}`,
				[]
			)
		}
		const identity = yield* substrate.session({
			...roleSession(m.ambientOwner.credentials),
			label: "migration identity"
		})
		/** The end as a migration ends a session (engine sql/print.ts terminationWaitMaxMillis): it waits for the backend's
		 * exit, where a bare pg_terminate_backend answers once the signal is sent, the backend still standing. */
		const [ended] = yield* identity.values(
			"SELECT pg_catalog.pg_terminate_backend($1::int4, $2::int8)",
			[session.pid, terminationWaitMaxMillis]
		)
		assert.equal(
			defined(ended, "the end's answer")[0],
			true,
			"the migration identity ends the session"
		)
		const [standing] = yield* substrate.admin.queryValues(
			"SELECT EXISTS (SELECT FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4)",
			[session.pid]
		)
		assert.equal(
			defined(standing, "the session's activity")[0],
			false,
			"the session's backend is gone"
		)
		c.note(doing === "resting" ? "a resting session ended" : "a session acting as its role ended")
	})

/** The migration identity ends a backend of a login its migration created, resting or acting as its role. */
export const theMigrationIdentityEndsABackendOfALoginItsMigrationCreated = property.exhaust(
	finite(box),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a resting session ended",
			"a session acting as its role ended"
		] satisfies ReadonlyArray<Reached<AdoptionFeature>>,
		check:
			({ substrate }, c: Case<AdoptionFeature>) =>
			(doing) =>
				adoptionCase(doing, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's activity: pg_terminate_backend's answer as the migration identity, and the backend's absence after it"
		},
		box: "the session resting, or acting as its role",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: "TO CURRENT_USER WITH INHERIT TRUE, SET TRUE",
				replacement: "TO CURRENT_USER WITH INHERIT FALSE, SET TRUE",
				why: "The migration identity adopts each role it creates without inheriting it: it holds ADMIN and SET alone, so ending a backend of a login it created is refused (42501, permission denied to terminate process), as DROP DATABASE ... WITH (FORCE) is."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "export const terminationWaitMaxMillis = 2 ** 31 - 1",
				replacement: "export const terminationWaitMaxMillis = -1",
				why: "The end waits for no exit, a wait PostgreSQL refuses (22023, timeout cannot be negative): the migration identity cannot end a backend of a login it created."
			}
		]
	}
)
