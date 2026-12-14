import { readJson } from "@bjornpagen/grizzle-text/chunks"
import * as gLocks from "@bjornpagen/grizzle/locks"
/**
 * @bjornpagen/grizzle/locks reads a migrations directory as the commands over the committed files read it (cli/locks.ts
 * migrationLocks, committed.ts committedInstallations), so an entry those commands take for no installation adds no
 * apply lock to the demand.
 *
 * A case generates the shop (test/support/pg/cli/fixture.ts) into a migrations directory and reads its demand, then
 * plants entries beside the installation that no command takes for one: a hidden directory holding a file (an editor's
 * or an interrupted write's scratch, docs/operations.md: an entry whose name starts with `.` is none), an empty
 * directory (an installation generate has not written), or both. Oracle: the demand is the one read before the plant,
 * as migrate's own lock check counts it (one apply lock for each installation it applies). Its served demand (servedLocks)
 * is the largest reserve of any change member's variant of the login's served files, as the layer's reader reads them,
 * and the plants move it neither.
 *
 * Box, exhausted: every set of the planted entries.
 *
 * Beside it, the lock table's law as the entry exports it (adapter/migrate/locks.ts), the one a cluster's specification
 * sizes its members by instead of restating it: for drawn settings and a drawn demand, maxLocksPerTransactionFor is the
 * least max_locks_per_transaction whose lockTableCapacity holds the demand, and maxConnectionsFor the least
 * max_connections, at least the one given, that does. Oracle: lockTableCapacity, PostgreSQL's NLOCKENTS (lock.c), at
 * the answer and one below it.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, type Gen, int, subarray } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, type PlatformError, String as Str } from "effect"
import { readText } from "#adapter/boundary/files.ts"
import { migrationLocks, servedLocks } from "#cli/locks.ts"
import { servedFile, variantChanges } from "#compiler/plan/runtime.ts"
import { defineConfig } from "#index.ts"
import { shop } from "#test/support/pg/cli/fixture.ts"
import { cliOver, configName, offlineOwner, workspace } from "#test/support/pg/cli/support.ts"

/** An entry of the migrations directory no command takes for an installation. */
type Planted = "a hidden directory" | "an empty directory"

/** Any set of the planted entries: none, each, and both. */
const plants: Gen<ReadonlyArray<Planted>> = subarray<Planted>([
	"a hidden directory",
	"an empty directory"
])

/** How each entry is planted in the migrations directory `migrations`. */
const plantings: {
	readonly [P in Planted]: (
		fs: FileSystem.FileSystem,
		migrations: string
	) => Effect.Effect<void, PlatformError.PlatformError>
} = {
	"a hidden directory": (fs, migrations) =>
		Effect.andThen(
			fs.makeDirectory(`${migrations}/.scratch`),
			fs.writeFileString(`${migrations}/.scratch/notes.txt`, "scratch\n")
		),
	"an empty directory": (fs, migrations) => fs.makeDirectory(`${migrations}/later`)
}

/** The shop, its login serving one change member. */
const lockShop = shop("LocksShop", 1, "none")

/** The shop's configuration, connecting nowhere a case reaches. */
const config = defineConfig({
	installations: {
		t: () => Promise.resolve({ schema: lockShop.schema, logins: [lockShop.server] })
	},
	migrations: "migrations",
	rolePrefixBytes: 0,
	planAdvice: "pinned",
	connection: Effect.succeed(offlineOwner)
})

/** The lock demand of a migrations directory counts no entry the commands take for no installation. */
export const theLockDemandOfAMigrationsDirectoryCountsNoEntryTheCommandsTakeForNoInstallation =
	property.exhaust(finite(plants), {
		box: "a hidden directory holding a file, an empty directory, and both, beside a generated installation",
		needs: {},
		situations: ["a hidden directory", "an empty directory"] satisfies ReadonlyArray<
			Reached<Planted>
		>,
		check: (_, c: Case<Planted>) => (planted) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.noteAll(planted)
					const fs = yield* FileSystem.FileSystem
					const ws = yield* workspace("locks")
					const generated = yield* cliOver(ws, config, ["generate", configName])
					assert.equal(generated.code, 0, `generate: ${generated.stderr}`)
					const migrations = `${ws}/migrations`
					const before = yield* migrationLocks(migrations)
					const servedBefore = yield* servedLocks(migrations)
					const names = yield* fs.readDirectory(migrations, { recursive: true })
					const reserves: Array<number> = []
					const servedFiles = Arr.filter(names, (name) => {
						const parts = Str.split("/")(name)
						return Str.endsWith(".json")(name) && parts[parts.length - 2] === "served"
					})
					for (const name of servedFiles) {
						const text = yield* readText(`${migrations}/${name}`)
						const json = readJson(text)
						assert.ok(json.ok, `${name} reads as JSON`)
						const file = servedFile(json.value)
						assert.ok(file.ok, `${name} reads as a served file`)
						for (const role of file.value.roles) {
							for (const member of role.members) {
								if (member.kind === "change") {
									for (const variant of variantChanges(member.variants)) {
										reserves.push(variant.program.reserve)
									}
								}
							}
						}
					}
					assert.ok(reserves.length > 0, "the shop's login serves a change member")
					assert.equal(
						servedBefore,
						Arr.reduce(reserves, 0, (most, r) => Math.max(most, r)),
						"the served demand is the largest reserve of any change member's variant of the shop's served files"
					)
					for (const p of planted) {
						yield* plantings[p](fs, migrations)
					}
					const after = yield* migrationLocks(migrations)
					assert.equal(
						after,
						before,
						`${Arr.join(planted, " and ")} beside the installation adds no lock to its demand`
					)
					const servedAfter = yield* servedLocks(migrations)
					assert.equal(
						servedAfter,
						servedBefore,
						`${Arr.join(planted, " and ")} beside the installation adds no served demand`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "the commands' reading of the migrations directory: a hidden entry or an empty directory is no installation"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/files.ts",
				original: 'const visible = (name: string): boolean => !Str.startsWith(".")(name)\n',
				replacement: "const visible = (name: string): boolean => name.length >= 0\n",
				why: "The migrations directory's listing takes a hidden directory for an installation, so the lock report reads the scratch as a schema's directory."
			},
			{
				file: "packages/engine/src/served/reserve.ts",
				original:
					"\t\t\t\t\t\t\t\t? variantChanges(member.variants).map((change) => change.program.reserve)\n",
				replacement: "\t\t\t\t\t\t\t\t? []\n",
				why: "servedLocks reads no change member's reserve: a cluster sized by it holds no room for a served call's relation locks beside its keys."
			}
		]
	})

/** A server's six lock-table settings and a demand, each within what a server sets. */
const sized: Gen<{ readonly settings: gLocks.LockTableSettings; readonly locks: number }> = (
	source
) => ({
	settings: {
		maxLocksPerTransaction: source.draw(int(10, 4096)),
		maxConnections: source.draw(int(1, 2000)),
		autovacuumWorkerSlots: source.draw(int(0, 64)),
		maxWorkerProcesses: source.draw(int(0, 64)),
		maxWalSenders: source.draw(int(0, 64)),
		maxPreparedTransactions: source.draw(int(0, 64))
	},
	locks: source.draw(int(1, 10_000_000))
})

/** The entry's sizing functions answer the least setting at which the lock table holds the demand. */
export const theLockTablesSizingFunctionsAnswerTheLeastSettingAtWhichItsCapacityHoldsTheDemand =
	property.explore(sized, {
		needs: {},
		situations: [],
		check:
			() =>
			({ settings, locks }) =>
				Effect.sync(() => {
					const perTransaction = gLocks.maxLocksPerTransactionFor(locks, settings)
					assert.ok(
						gLocks.lockTableCapacity({ ...settings, maxLocksPerTransaction: perTransaction }) >=
							locks,
						`max_locks_per_transaction ${perTransaction} holds ${locks}`
					)
					assert.ok(
						gLocks.lockTableCapacity({ ...settings, maxLocksPerTransaction: perTransaction - 1 }) <
							locks,
						`max_locks_per_transaction ${perTransaction - 1} does not hold ${locks}`
					)
					const connections = gLocks.maxConnectionsFor(locks, settings)
					assert.ok(connections >= settings.maxConnections, "never fewer connections than given")
					assert.ok(
						gLocks.lockTableCapacity({ ...settings, maxConnections: connections }) >= locks,
						`max_connections ${connections} holds ${locks}`
					)
					assert.ok(
						connections === settings.maxConnections ||
							gLocks.lockTableCapacity({ ...settings, maxConnections: connections - 1 }) < locks,
						`max_connections ${connections - 1} does not hold ${locks}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "lockTableCapacity, PostgreSQL's NLOCKENTS, at the answer and one below it"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/locks.ts",
				original:
					"): number => Math.ceil(locks / lockedBackends({ ...t, maxLocksPerTransaction: 0 }))\n",
				replacement:
					"): number => Math.floor(locks / lockedBackends({ ...t, maxLocksPerTransaction: 0 }))\n",
				why: "The least max_locks_per_transaction is rounded down, so a cluster sized by it holds fewer locks than its demand."
			}
		]
	})
