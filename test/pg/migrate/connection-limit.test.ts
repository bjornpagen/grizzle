/**
 * A login's declared connection limit (login(...)'s `connections`, core/connections.ts ConnectionLimit) is what PostgreSQL
 * holds and enforces, and the session past it is refused and classified as the login's own limit.
 *
 * A case installs a schema whose login `desk` declares `first` sessions, through its generated migration, then migrates
 * to the same schema declaring `later` sessions (deploy/diff/diff.ts roleKept), each migrate ending in its drift check,
 * which reads every login's limit (adapter/admission/roles.ts attributeDifferences). After each version pg_roles holds
 * the login's rolconnlimit at the count that version declares. Then `later` sessions of `desk` are opened and held, and a
 * grizzle pool of the login asks for one more: PostgreSQL refuses its startup, 53300 too_many_connections raised in
 * InitializeSessionUserId, which a read meeting it reports as `unavailable` with the cause `loginConnectionLimit`
 * (adapter/live/call-error.ts serverCauses), never the server's `tooManyConnections`.
 *
 * Oracle: PostgreSQL's catalog (pg_roles.rolconnlimit) and its refusal of the session past the limit
 * (src/backend/utils/init/miscinit.c InitializeSessionUserId).
 *
 * Box, exhausted: every pair of a first and a later limit of one to three sessions. Features: the limit kept, raised
 * and lowered by the later version.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { ReadFailure } from "#adapter/errors/execution.ts"
import { readCallError } from "#adapter/live/call-error.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { Id } from "#test/support/ids.ts"
import { noPlaceholders, type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { sealText } from "#test/support/session-seal.ts"
import { roleSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: Id, n: int4 }, ["id"])

/** The login's limit at the first version and at the later one. */
interface Limits {
	readonly first: number
	readonly later: number
}

type LimitFeature = "limit kept" | "limit raised" | "limit lowered"

/** Every pair of limits of one to three sessions. */
const box: Gen<Limits> = (s) =>
	s.draw(
		element<Limits>(
			nonEmpty(
				Arr.flatMap([1, 2, 3], (first) => Arr.map([1, 2, 3], (later) => ({ first, later }))),
				"the pairs of limits"
			)
		)
	)

/** The version under `name` whose login `desk`, of the role `scribe`, admits `connections` sessions. */
const versionOf = (name: string, connections: number) => {
	const base = schema(name, [Note], [])
	const scribe = role(base, "scribe", { Note }, { writes: {}, contexts: [], scope: {} })
	return { base, desk: login(base, "desk", [scribe], { connections, workload: [] }) }
}

const limitCase = (limits: Limits, c: Case<LimitFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const declared = [limits.first, limits.later] as const
		const desks: Array<ReturnType<typeof versionOf>["desk"]> = []
		const at =
			(connections: number) =>
			(name: string): Version => {
				const v = versionOf(name, connections)
				desks.push(v.desk)
				return { schema: v.base, logins: [v.desk] }
			}
		const m = yield* migrated({
			label: "connlimit",
			schemaName: { kind: "unique" },
			first: at(limits.first),
			later: [at(limits.later)],
			apply: noPlaceholders,
			declared: () => noDeclarations,
			observe: Option.some((version, owner) =>
				Effect.gen(function* () {
					const desk = defined(desks[version], "the version's login")
					const [held] = yield* owner.values(
						"SELECT rolconnlimit FROM pg_catalog.pg_roles WHERE rolname = $1::text",
						[roleNameOf(desk, { kind: "stems" })]
					)
					assert.equal(
						Number(defined(held, "the login's role")[0]),
						defined(declared[version], "the version's limit"),
						`pg_roles holds the limit version ${version} declares`
					)
				})
			)
		})
		const desk = defined(desks[1], "the later version's login")
		const credentials = yield* substrate.login(roleNameOf(desk, { kind: "stems" }))
		for (const i of Array.from({ length: limits.later }, (_, at) => at + 1)) {
			yield* substrate.session({ ...roleSession(credentials), label: `desk ${i}` })
		}
		const pool = yield* poolFor(credentials, {
			...defaultPool,
			seal: sealText(m.schema),
			pool: { kind: "kept", max: 1 }
		})
		const refusal = yield* pool.lease.pipe(Effect.scoped, Effect.flip)
		assert.equal(refusal._tag, "StartupRefused", "PostgreSQL refuses the session's startup")
		if (refusal._tag !== "StartupRefused") {
			return assert.fail(`the lease was refused as ${refusal._tag}, not at its startup`)
		}
		assert.equal<string>(refusal.error.sqlstate, "53300")
		const error = readCallError(new ReadFailure({ reason: refusal }))
		assert.equal(error._tag, "unavailable")
		assert.deepEqual(
			error._tag === "unavailable" ? error.reason : undefined,
			{ _tag: "loginConnectionLimit" },
			"the refusal is the login's own limit, not the server's"
		)
		c.note(
			limits.later === limits.first
				? "limit kept"
				: limits.later > limits.first
					? "limit raised"
					: "limit lowered"
		)
	})

/** A login's declared connection limit is installed and migrated, and the session past it is the login's own refusal. */
export const aLoginsDeclaredConnectionLimitIsInstalledAndMigratedAndTheSessionPastItIsRefusedAsTheLoginsOwnLimit =
	property.exhaust(finite(box), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["limit kept", "limit raised", "limit lowered"] satisfies ReadonlyArray<
			Reached<LimitFeature>
		>,
		check:
			({ substrate }, c: Case<LimitFeature>) =>
			(limits) =>
				limitCase(limits, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_roles.rolconnlimit after each migration, and PostgreSQL's refusal of the session past a role's limit (miscinit.c InitializeSessionUserId)"
		},
		box: "every pair of a first and a later limit of one to three sessions",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\treturn \`LOGIN NOINHERIT CONNECTION LIMIT \${connectionLimitValue(attributes.connections)}\``,
				replacement: '\t\t\treturn "LOGIN NOINHERIT"',
				why: "A login is created unbounded: pg_roles holds -1 where the first version declares its count, and the session past the count is admitted."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\t\t\taction: { kind: "connectionLimit", connections: now.connections }',
				replacement:
					'\t\t\t\t\taction: { kind: "connectionLimit", connections: was.create.attributes.connections }',
				why: "A kept login's changed limit is set to the count it held: pg_roles holds the first version's count after the later one's migration."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\t\tcause: "loginConnectionLimit"',
				replacement: '\t\tcause: "tooManyConnections"',
				why: "The session past the login's limit is classified as the server's every slot taken, which no raise of the login's limit would read."
			},
			{
				file: "packages/grizzle/src/adapter/wire/failure.ts",
				original: "\t\troutine: saidOf(error.routine),",
				replacement: "\t\troutine: unsaid,",
				why: "The wire drops the routine the server raised its refusal in, so the session past the login's limit reads as the server's every slot taken."
			}
		]
	})
