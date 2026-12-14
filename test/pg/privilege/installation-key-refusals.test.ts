/**
 * An installation's key refused, typed, by `grizzle generate` and `grizzle migrate` over a PostgreSQL 19 database, the
 * database left as it was: a configuration that declares no installation (SettingRefused `keyless`), one that declares
 * an installation under a key the rule refuses (SettingRefused `key`, its InstallationKeyFault: `characters` for
 * `Qti`, PS-1280's former root level name, and for `qti_content`, a level's schema name taken for a key; `reserved` for
 * `pg` and `grizzle`; `length` for a key past installationKeyMaxBytes), and one that declares the key of an installation
 * the database holds over another history (MigrateError HistoryRefused `otherHistory`, naming the key): QTI-service's
 * inferred-root failure, and another application's installation claiming `qti`.
 *
 * Each case runs the commands in a workspace of its own over the case's database. Refused at the configuration, the
 * command reports CliError SettingRefused, connects to nothing and the database holds no schema and no role under the
 * case's allocation. Refused at the ledger, `grizzle migrate` reports MigrateStopped with outcome `nothingRan`, and the
 * schemas and roles under the key are, by OID, the installation's as it stood.
 *
 * Oracle (specification): the installation key's rule (core/identity.ts parseInstallationKey) and GRZ-2349, the key the
 * one identity of a history; PostgreSQL's catalog for what stands.
 *
 * Box, exhausted: each case. Features: each.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import type { InstallationModule } from "#adapter/types/config.ts"
import { installationKeyMaxBytes } from "#compiler/core/identity.ts"
import { quoteString } from "#compiler/core/text.ts"
import { defineConfig } from "#index.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import { ledger, shop } from "#test/support/pg/cli/fixture.ts"
import type { CliRun } from "#test/support/pg/cli/support.ts"
import {
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	workspace
} from "#test/support/pg/cli/support.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A case: no installation, a key of each fault the rule names, or a key over another history. */
const cases = [
	"no installation",
	"a key of an uppercase letter",
	"a key holding the separator",
	"the reserved key pg",
	"the reserved key grizzle",
	"a key past the bound",
	"the key of another history"
] as const
type KeyCase = (typeof cases)[number]

/** The key text each configuration-refused case declares its installation under, and the fault the rule names. */
const refusedKeys: {
	readonly [C in Exclude<KeyCase, "no installation" | "the key of another history">]: {
		readonly key: string
		readonly fault: "characters" | "reserved" | "length"
	}
} = {
	"a key of an uppercase letter": { key: "Qti", fault: "characters" },
	"a key holding the separator": { key: "qti_content", fault: "characters" },
	"the reserved key pg": { key: "pg", fault: "reserved" },
	"the reserved key grizzle": { key: "grizzle", fault: "reserved" },
	"a key past the bound": { key: `q${Str.repeat(installationKeyMaxBytes)("x")}`, fault: "length" }
}

/** The schemas and roles PostgreSQL holds whose names lead with `lead`, `<kind> <OID> <name>`, sorted. */
const standingUnder = (lead: string) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT 'schema ' || n.oid::text || ' ' || n.nspname FROM pg_catalog.pg_namespace AS n
					WHERE pg_catalog.starts_with(n.nspname, ${quoteString(lead)}) OR n.nspname = ${quoteString(`__grizzle_${lead}`)}
				UNION ALL SELECT 'role ' || r.oid::text || ' ' || r.rolname FROM pg_catalog.pg_roles AS r
					WHERE pg_catalog.starts_with(r.rolname, ${quoteString(lead)})
				ORDER BY 1`
			)
		)
	).pipe(Effect.map((rows) => Arr.map(rows, (row) => String(row[0]))))

/** The configuration over the case's database declaring `installations`, as a configuration file exports it, the
 * keys as text, as a configuration file states them, so the rule is judged where the command reads them. */
const configOver = (installations: Readonly<Record<string, () => Promise<InstallationModule>>>) =>
	Effect.map(Substrate, (s) =>
		defineConfig({
			installations,
			migrations: "migrations",
			rolePrefixBytes: 0,
			planAdvice: "pinned",
			connection: Effect.succeed(connectionOf(s.cluster, ownerOn(s.cluster, s.database)))
		})
	)

/** Runs `command` in `dir` over `config`. */
const run = (dir: string, config: unknown, command: string) =>
	cliOver(dir, config, [command, configName, ...noLockWaitArgs(command)])

/** Requires `ran` refused at the configuration as SettingRefused of `fault`, and returns the fault's text. */
const settingRefused = (
	ran: CliRun,
	fault: "keyless" | "characters" | "reserved" | "length",
	what: string
) => {
	const report = ran.report
	assert.ok(
		report.outcome === "refused",
		`${what}: refused, not ${report.outcome}: ${ran.stdout}${ran.stderr}`
	)
	const refusal = report.refusal
	assert.ok(
		refusal._tag === "CliError",
		`${what}: refused by its configuration: ${refusal.message}`
	)
	const reason = refusal.reason
	assert.ok(
		reason._tag === "SettingRefused",
		`${what}: SettingRefused, not ${reason._tag}: ${refusal.message}`
	)
	const named = reason.fault.kind === "key" ? reason.fault.fault.kind : reason.fault.kind
	assert.equal(named, fault, `${what}: refused as ${fault}: ${refusal.message}`)
}

/** Configurations declaring no installation or a key the rule refuses are refused typed, before any SQL; a key over another history is refused typed at the ledger; the database is left as it was. */
export const installationKeysRefusedByTheRuleOrByAnotherHistoryAreRefusedTypedAndLeaveTheDatabaseAsItWas =
	property.exhaust(
		finite((source) => source.draw(element(cases))),
		{
			box: "each case",
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: cases,
			check:
				({ substrate }, c: Case<KeyCase>) =>
				(k) =>
					Effect.gen(function* () {
						c.note(k)
						const s = yield* Substrate
						const key = yield* s.schema({ create: false, label: "keys" })
						const dir = yield* workspace("keys")
						if (k === "the key of another history") {
							const held = shop(key, 1, "none")
							const holds = yield* configOver({
								[key]: () => Promise.resolve({ schema: held.schema, logins: [held.server] })
							})
							for (const command of ["generate", "migrate"]) {
								const ran = yield* run(dir, holds, command)
								assert.equal(
									ran.code,
									0,
									`the installation of ${key}: grizzle ${command}: ${ran.stderr}`
								)
							}
							const before = yield* standingUnder(key)
							assert.ok(before.length > 0, `the installation of ${key} stands`)
							const other = yield* workspace("keys-other")
							const claimed = ledger(key)
							const claims = yield* configOver({
								[key]: () => Promise.resolve({ schema: claimed.schema, logins: [claimed.server] })
							})
							const drafted = yield* run(other, claims, "generate")
							assert.equal(
								drafted.code,
								0,
								`another history under ${key}: grizzle generate: ${drafted.stderr}`
							)
							const ran = yield* run(other, claims, "migrate")
							const report = ran.report
							assert.ok(
								report.outcome === "refused",
								`another history under ${key} is refused: ${ran.stdout}`
							)
							const refusal = report.refusal
							assert.ok(
								refusal._tag === "CommandRefused" && refusal.reason._tag === "MigrateStopped",
								`refused by migrate: ${refusal.message}`
							)
							const stopped = refusal.reason
							assert.equal(stopped.outcome, "nothingRan", `nothing ran: ${refusal.message}`)
							const reason = stopped.error.reason
							assert.ok(
								reason._tag === "HistoryRefused" &&
									reason.fault.kind === "otherHistory" &&
									reason.key === key,
								`HistoryRefused otherHistory naming ${key}: ${refusal.message}`
							)
							const after = yield* standingUnder(key)
							assert.deepEqual(
								after,
								before,
								"the schemas and roles under the key stand as they were, by OID"
							)
							return
						}
						const declared =
							k === "no installation"
								? {}
								: {
										[refusedKeys[k].key]: () =>
											Promise.resolve({ schema: shop(key, 1, "none").schema, logins: [] })
									}
						const config = yield* configOver(declared)
						for (const command of ["generate", "migrate"]) {
							const ran = yield* run(dir, config, command)
							settingRefused(
								ran,
								k === "no installation" ? "keyless" : refusedKeys[k].fault,
								`${k}: grizzle ${command}`
							)
						}
						const standing = yield* standingUnder(key)
						assert.deepEqual(standing, [], `${k}: nothing stands under ${key}`)
					}).pipe(
						Effect.scoped,
						Effect.provideServiceEffect(
							Substrate,
							Effect.map(substrate, (taken) => taken.substrate)
						)
					),
			oracle: {
				kind: "specification",
				name: "parseInstallationKey's rule and GRZ-2349 (the key the one identity of a history), judged by PostgreSQL's catalog"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/cli/config.ts",
					original: "\t\tif (!key.ok) {\n",
					replacement: "\t\tif (false) {\n",
					why: "A key the rule refuses is taken as a key: no SettingRefused `key` names its fault."
				},
				{
					file: "packages/grizzle/src/cli/config.ts",
					original: "\treturn Arr.isArrayNonEmpty(read)\n",
					replacement: "\treturn true\n",
					why: "A configuration of no installation is admitted: no SettingRefused `keyless`."
				}
			]
		}
	)
