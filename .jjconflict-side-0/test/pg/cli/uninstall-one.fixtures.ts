/** What uninstall-one.test.ts reads: its cases, which installation each uninstalls, and the run of one. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { keyedSchema, parsedKey } from "#test/support/kernel/naming.ts"
import { noLockWaitArgs } from "#test/support/migrate/lock-wait.ts"
import {
	cli,
	type CliRun,
	commandConnections,
	configName,
	ownerOn,
	type SchemaSpec,
	workspace,
	writeConfig
} from "#test/support/pg/cli/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Which of a case's two installations it uninstalls, and how its command line spells `--schema`. */
interface UninstallCase {
	readonly dropped: 0 | 1
	readonly spelled: "--schema value" | "--schema=value"
}

export type UninstallFeature = "the first uninstalled" | "the second uninstalled"

export const uninstallCases: Gen<UninstallCase> = (source) => ({
	dropped: source.draw(element([0, 1] as const)),
	spelled: source.draw(element(["--schema value", "--schema=value"] as const))
})

/** The lines a command printed on stdout. */
const lines = (ran: CliRun): ReadonlyArray<string> =>
	Arr.filter(Str.split("\n")(ran.stdout), (line) => line.length > 0)

/**
 * A case: two installations of the shop, each its own configured schema, generated, checked and migrated into one
 * database; then `grizzle uninstall` without `--schema` is refused as a usage error and drops nothing, each drift check
 * still passing and the roles listed as before; then `grizzle uninstall --schema <one>` drops exactly that one: its
 * schema and its schema of whole views gone from the database, none of its roles left, while the other's roles are
 * all there and its drift check passes.
 */
export const uninstallOne = (c: UninstallCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const names = yield* Effect.forEach([0, 1], () =>
			substrate.schema({ create: false, label: "unone" })
		)
		const specs = Arr.map(names, (name): SchemaSpec => ({
			name,
			fixture: "shop",
			version: 1,
			workload: "none"
		}))
		const ws = yield* workspace("unone")
		yield* substrate.cluster.budget.within("a command line's run", commandConnections)
		yield* writeConfig(ws, {
			schemas: specs,
			connection: ownerOn(substrate.cluster, substrate.database)
		})
		const run = (command: string, flags: ReadonlyArray<string>) =>
			cli(ws, [command, configName, ...noLockWaitArgs(command), ...flags])
		const schemaFlag = (name: string): ReadonlyArray<string> =>
			c.spelled === "--schema value" ? ["--schema", name] : [`--schema=${name}`]
		for (const command of ["generate", "check", "migrate"]) {
			const ran = yield* run(command, [])
			assert.equal(ran.code, 0, `grizzle ${command}: ${ran.stderr}`)
		}
		const rolesOf = (name: string) =>
			Effect.map(run("roles", schemaFlag(name)), (ran) => {
				assert.equal(ran.code, 0, `grizzle roles --schema ${name}: ${ran.stderr}`)
				return lines(ran)
			})
		const before = yield* Effect.forEach(names, rolesOf)
		for (const [i, listed] of before.entries()) {
			assert.ok(listed.length > 0, `installation ${i} has roles`)
		}
		/** The schemas of `name` in the database: its level's, its internals schema and its schema of whole views. */
		const standing = (name: string) => {
			const key = parsedKey(name)
			const root = keyedSchema(key, name)
			return Effect.map(
				substrate.admin.queryValues(
					"SELECT count(*)::int4 FROM pg_catalog.pg_namespace WHERE nspname = ANY($1::text[])",
					[
						[
							identifierOf(root),
							internalsSchema(key),
							identifierOf(identity.wholeSchema(root.identifier))
						]
					]
				),
				(rows) => Number(defined(defined(rows[0], "a count")[0], "the count"))
			)
		}
		const wholes = yield* Effect.forEach(names, standing)
		const unchosen = yield* run("uninstall", [])
		assert.equal(
			unchosen.code,
			2,
			`grizzle uninstall without --schema beside two installations is a usage error: ${unchosen.stdout}`
		)
		for (const [i, name] of names.entries()) {
			const drift = yield* run("drift", schemaFlag(name))
			assert.equal(
				drift.code,
				0,
				`the refused uninstall left installation ${i} whole: ${drift.stderr}`
			)
			const roles = yield* rolesOf(name)
			assert.deepEqual(
				roles,
				defined(before[i], "its roles"),
				`the refused uninstall left installation ${i}'s roles`
			)
			const schemas = yield* standing(name)
			assert.equal(
				schemas,
				defined(wholes[i], "its schemas"),
				`the refused uninstall left installation ${i}'s schemas`
			)
		}
		const dropped = defined(names[c.dropped], "the uninstalled installation")
		const kept = defined(names[1 - c.dropped], "the kept installation")
		const keptRoles = defined(before[1 - c.dropped], "the kept installation's roles")
		const uninstalled = yield* run("uninstall", schemaFlag(dropped))
		assert.equal(
			uninstalled.code,
			0,
			`grizzle uninstall --schema ${dropped}: ${uninstalled.stderr}`
		)
		assert.deepEqual(
			Arr.filter(lines(uninstalled), Str.startsWith("dropped role ")),
			Arr.map(defined(before[c.dropped], "its roles"), (r) => `dropped role ${r}`),
			"uninstall drops exactly the named installation's roles"
		)
		const droppedRoles = yield* rolesOf(dropped)
		assert.deepEqual(droppedRoles, [], "no role of the uninstalled installation is left")
		const droppedSchemas = yield* standing(dropped)
		assert.equal(droppedSchemas, 0, "the uninstalled installation's schemas are gone")
		const keptNow = yield* rolesOf(kept)
		assert.deepEqual(keptNow, keptRoles, "the other installation's roles are all there")
		const keptSchemas = yield* standing(kept)
		assert.equal(
			keptSchemas,
			defined(wholes[1 - c.dropped], "its schemas"),
			"the other installation's schemas stand"
		)
		const drift = yield* run("drift", schemaFlag(kept))
		assert.equal(drift.code, 0, `the other installation stands whole: ${drift.stderr}`)
		const reached: UninstallFeature =
			c.dropped === 0 ? "the first uninstalled" : "the second uninstalled"
		return reached
	})
