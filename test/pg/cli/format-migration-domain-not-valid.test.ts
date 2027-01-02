/**
 * Live PostgreSQL 19 verification of unvalidated domain CHECK handling during internals format v1 -> v2 upgrade
 * (`verifySnapshotCatalogMatch` in `packages/cli/src/format-migration.ts`):
 *
 * When Grizzle widens an enum/tag domain embedded inside a composite type held by a table (online sum expansion),
 * PostgreSQL 19 refuses `ALTER DOMAIN ... VALIDATE CONSTRAINT` with `0A000`, so Grizzle intentionally leaves the
 * widened CHECK `NOT VALID` (`AlterDomainAddWidenedInComposite`).
 *
 * During v1 -> v2 upgrade, `verifySnapshotCatalogMatch` MUST:
 * - accept a `NOT VALID` domain CHECK ONLY when:
 *   1. the domain is embedded inside a composite type held by an expected snapshot table,
 *   2. the live CHECK expression and base type match the snapshot definition, AND
 *   3. reading every stored occurrence proves that no stored value breaks the domain checks;
 * - refuse (`GZ0917`, zero writes) when:
 *   - the constraint is missing,
 *   - the constraint's expression differs from the snapshot,
 *   - the unvalidated constraint is elsewhere (direct table column, or free composite not held by any table), OR
 *   - any stored value (top-level composite attribute OR nested composite array element) breaks the check.
 */

import { textOf } from "@bjornpagen/grizzle-engine/protocol"
import { AdminConnectionConfig, meteredAdminConnection } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Predicate, Result, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { verifySnapshotCatalogMatch } from "#cli/format-migration.ts"
import { decodeSnapshotText } from "#cli/snapshot.ts"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"
import {
	qtiProjectForRootWithFormat,
	rootForDb,
	runBinDirect,
	runBinDirectAs,
	writeAdminWithBuildReport
} from "#test/pg/cli/pg-wire-proxy.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the v1 -> v2 unvalidated composite domain check test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "format-migration-domain-not-valid",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const baseCommitPin = "27be2d49bdb797510a7fb887a520eb571ac7149e"

const extractBaseScript = `set -euo pipefail
checkout=$1
pin=$2
out=$3
resolve_gitdir() {
	local root=$1
	if git -C "$root" rev-parse --git-dir >/dev/null 2>&1; then
		(cd "$root" && git rev-parse --absolute-git-dir)
		return 0
	fi
	if [ -f "$root/.jj/repo" ]; then
		local jjrepo gt
		jjrepo=$(cat "$root/.jj/repo")
		case "$jjrepo" in /*) ;; *) jjrepo="$root/$jjrepo" ;; esac
		if [ -f "$jjrepo/store/git_target" ]; then
			gt=$(cat "$jjrepo/store/git_target")
			case "$gt" in /*) echo "$gt" ;; *) (cd "$jjrepo/store" && cd "$gt" && pwd) ;; esac
			return 0
		fi
	fi
	echo "no git repository at $root" >&2
	return 1
}
gitdir=$(resolve_gitdir "$checkout")
git --git-dir="$gitdir" archive "$pin" packages/cli packages/run test/fixtures/apply test/fixtures/next-gate | tar -x -C "$out"
ln -s "$checkout/node_modules" "$out/node_modules"
for pkg in edge engine schema text pg-socket; do
	ln -s "$checkout/packages/$pkg" "$out/packages/$pkg"
done
mkdir -p "$out/packages/cli/node_modules/@bjornpagen"
ln -s "../../../run" "$out/packages/cli/node_modules/@bjornpagen/grizzle-run"
for pkg in edge engine schema text; do
	ln -s "../../../$pkg" "$out/packages/cli/node_modules/@bjornpagen/grizzle-$pkg"
done
ln -s "$checkout/packages/cli/node_modules/@effect" "$out/packages/cli/node_modules/@effect"
ln -s "$checkout/packages/cli/node_modules/effect" "$out/packages/cli/node_modules/effect"
mkdir -p "$out/packages/run/node_modules/@bjornpagen"
ln -s "../../../pg-socket" "$out/packages/run/node_modules/@bjornpagen/grizzle-pg-socket"
ln -s "../../../text" "$out/packages/run/node_modules/@bjornpagen/grizzle-text"
for dep in arkregex effect pg pg-copy-streams; do
	ln -s "$checkout/packages/run/node_modules/$dep" "$out/packages/run/node_modules/$dep"
done
`

const extractBaseMainTree = (checkoutRoot: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const out = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-v1-dom-" })
		const [stderr, exitCode] = yield* Effect.scoped(
			Effect.gen(function* () {
				const handle = yield* spawner.spawn(
					ChildProcess.make(
						"bash",
						["-c", extractBaseScript, "bash", checkoutRoot, baseCommitPin, out],
						{ cwd: checkoutRoot, stdin: "ignore" }
					)
				)
				return yield* Effect.all(
					[handle.stderr.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
					{ concurrency: "unbounded" }
				)
			})
		)
		assert.equal(Number(exitCode), 0, `extract base main ${baseCommitPin} failed: ${stderr}`)
		return out
	})

const sqlLiteral = (s: string): string => `'${Str.replaceAll("'", "''")(s)}'`

const managedInstallerSetup = (database: string, role: string): ReadonlyArray<string> => [
	`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS PASSWORD 'pw'`,
	`GRANT pg_read_all_data, pg_write_all_data, pg_read_all_settings, pg_read_all_stats, pg_stat_scan_tables, pg_monitor, pg_signal_backend, pg_checkpoint, pg_maintain, pg_use_reserved_connections, pg_create_subscription TO "${role}" WITH ADMIN OPTION`,
	`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${role}" WITH GRANT OPTION`
]

const managedInstallerCleanDb = (database: string, role: string): string =>
	`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = ${sqlLiteral(role)}) THEN EXECUTE format('REVOKE ALL ON DATABASE %I FROM %I CASCADE', ${sqlLiteral(database)}, ${sqlLiteral(role)}); EXECUTE format('REASSIGN OWNED BY %I TO CURRENT_USER', ${sqlLiteral(role)}); EXECUTE format('DROP OWNED BY %I', ${sqlLiteral(role)}); END IF; END $$`

const managedInstallerDropRole = (role: string): string =>
	`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = ${sqlLiteral(role)}) THEN EXECUTE format('DROP ROLE %I', ${sqlLiteral(role)}); END IF; END $$`

const swapAdminToV4 = Effect.fn("swapAdminToV4")(function* (
	checkoutRoot: string,
	dir: string,
	root: string
) {
	const fs = yield* FileSystem.FileSystem
	const rawHistory = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	const historyText = Str.replaceAll("TimebackLists", root)(rawHistory)
	yield* writeAdminWithBuildReport(
		dir,
		root,
		`export const admin = { format: "grizzle.admin", version: 4, root: "${root}", internals: "__grizzle__${root}", position: 0, history: ${historyText} }\n`
	)
})

const resetDb = (member: PgMember, database: string, root: string) =>
	Effect.gen(function* () {
		yield* rows(
			member,
			database,
			`DROP SCHEMA IF EXISTS "__grizzle__${root}", "TimebackStored", "${root}" CASCADE`
		)
		yield* dropRoles(member, database, root)
	})

const scenarios = [
	"composite-embedded-unvalidated-accepted",
	"composite-embedded-unvalidated-managed-admin",
	"missing-constraint-refused",
	"different-expression-refused",
	"unvalidated-direct-column-refused",
	"unvalidated-free-composite-refused",
	"violating-top-level-composite-value-refused",
	"violating-nested-arm-array-value-refused"
] as const

type Scenario = (typeof scenarios)[number]

/**
 * Snapshot objects in schema `TimebackStored` matching Canon's composite-embedded tag domain (`EventKind` inside
 * `EventCell` and nested `EventArm[]` under domain `Event` held by table `EventLog`), plus a direct-column domain
 * (`DirectKind`) and a free-composite domain (`FreeKind`).
 */
const extraSnapshotObjects = (): ReadonlyArray<unknown> => [
	{
		deps: [{ class: "schema", parts: ["TimebackStored"] }],
		drop: 'DROP DOMAIN "TimebackStored"."EventKind"',
		key: { class: "typeRel", parts: ["TimebackStored", "EventKind"] },
		kind: "domain",
		naming: "author",
		owner: { kind: "own" },
		parts: {
			base: "int2",
			checks: [
				{
					definition: 'CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3]::int2[]))',
					name: "live_check"
				}
			],
			kind: "domain"
		},
		statements: [
			'CREATE DOMAIN "TimebackStored"."EventKind" AS int2 NOT NULL CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3]::int2[]))'
		]
	},
	{
		deps: [{ class: "schema", parts: ["TimebackStored"] }],
		drop: 'DROP DOMAIN "TimebackStored"."DirectKind"',
		key: { class: "typeRel", parts: ["TimebackStored", "DirectKind"] },
		kind: "domain",
		naming: "author",
		owner: { kind: "own" },
		parts: {
			base: "int2",
			checks: [
				{
					definition: 'CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))',
					name: "live_check"
				}
			],
			kind: "domain"
		},
		statements: [
			'CREATE DOMAIN "TimebackStored"."DirectKind" AS int2 NOT NULL CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))'
		]
	},
	{
		deps: [{ class: "schema", parts: ["TimebackStored"] }],
		drop: 'DROP DOMAIN "TimebackStored"."FreeKind"',
		key: { class: "typeRel", parts: ["TimebackStored", "FreeKind"] },
		kind: "domain",
		naming: "author",
		owner: { kind: "own" },
		parts: {
			base: "int2",
			checks: [
				{
					definition: 'CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))',
					name: "live_check"
				}
			],
			kind: "domain"
		},
		statements: [
			'CREATE DOMAIN "TimebackStored"."FreeKind" AS int2 NOT NULL CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))'
		]
	},
	{
		deps: [
			{ class: "schema", parts: ["TimebackStored"] },
			{ class: "typeRel", parts: ["TimebackStored", "EventKind"] }
		],
		drop: 'DROP TYPE "TimebackStored"."EventArm"',
		key: { class: "typeRel", parts: ["TimebackStored", "EventArm"] },
		kind: "composite",
		naming: "author",
		owner: { kind: "own" },
		parts: { kind: "composite" },
		statements: ['CREATE TYPE "TimebackStored"."EventArm" AS (nested "TimebackStored"."EventKind")']
	},
	{
		deps: [
			{ class: "schema", parts: ["TimebackStored"] },
			{ class: "typeRel", parts: ["TimebackStored", "EventKind"] },
			{ class: "typeRel", parts: ["TimebackStored", "EventArm"] }
		],
		drop: 'DROP TYPE "TimebackStored"."EventCell"',
		key: { class: "typeRel", parts: ["TimebackStored", "EventCell"] },
		kind: "composite",
		naming: "author",
		owner: { kind: "own" },
		parts: { kind: "composite" },
		statements: [
			'CREATE TYPE "TimebackStored"."EventCell" AS (tag "TimebackStored"."EventKind", arms "TimebackStored"."EventArm"[])'
		]
	},
	{
		deps: [
			{ class: "schema", parts: ["TimebackStored"] },
			{ class: "typeRel", parts: ["TimebackStored", "FreeKind"] }
		],
		drop: 'DROP TYPE "TimebackStored"."FreeComp"',
		key: { class: "typeRel", parts: ["TimebackStored", "FreeComp"] },
		kind: "composite",
		naming: "author",
		owner: { kind: "own" },
		parts: { kind: "composite" },
		statements: ['CREATE TYPE "TimebackStored"."FreeComp" AS (x "TimebackStored"."FreeKind")']
	},
	{
		deps: [
			{ class: "schema", parts: ["TimebackStored"] },
			{ class: "typeRel", parts: ["TimebackStored", "EventCell"] }
		],
		drop: 'DROP DOMAIN "TimebackStored"."Event"',
		key: { class: "typeRel", parts: ["TimebackStored", "Event"] },
		kind: "domain",
		naming: "author",
		owner: { kind: "own" },
		parts: { base: '"TimebackStored"."EventCell"', checks: [], kind: "domain" },
		statements: ['CREATE DOMAIN "TimebackStored"."Event" AS "TimebackStored"."EventCell" NOT NULL']
	},
	{
		deps: [
			{ class: "schema", parts: ["TimebackStored"] },
			{ class: "typeRel", parts: ["TimebackStored", "Event"] },
			{ class: "typeRel", parts: ["TimebackStored", "DirectKind"] }
		],
		drop: 'DROP TABLE "TimebackStored"."EventLog"',
		key: { class: "typeRel", parts: ["TimebackStored", "EventLog"] },
		kind: "table",
		naming: "author",
		owner: { kind: "own" },
		parts: {
			columns: [
				{ fill: { kind: "supplied" }, name: "id" },
				{ fill: { kind: "supplied" }, name: "event" },
				{ fill: { kind: "supplied" }, name: "direct" }
			],
			constraints: [],
			kind: "table",
			logged: true,
			primaryKey: { name: "EventLog_pkey" }
		},
		statements: [
			'CREATE TABLE "TimebackStored"."EventLog" ("id" int8 NOT NULL, "event" "TimebackStored"."Event" NOT NULL, "direct" "TimebackStored"."DirectKind" NOT NULL, CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id"))'
		]
	}
]

export const v1ToV2UnvalidatedCompositeDomainChecks = property.exhaust(
	finite((source) => source.draw(element(scenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check:
			({ db, checkout }, c: Case<Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const root = rootForDb("DomNv", target.name)
						const internalsName = `__grizzle__${root}`
						const managedAdmin = scenario === "composite-embedded-unvalidated-managed-admin"
						const installerRole = `inst_${Str.toLowerCase(root)}`

						yield* resetDb(target.member, target.name, root)
						yield* Effect.addFinalizer(() =>
							Effect.gen(function* () {
								if (managedAdmin) {
									yield* Effect.ignore(
										rows(
											target.member,
											target.name,
											managedInstallerCleanDb(target.name, installerRole)
										)
									)
									yield* Effect.ignore(
										rows(target.member, target.name, managedInstallerDropRole(installerRole))
									)
								}
								yield* Effect.ignore(resetDb(target.member, target.name, root))
							})
						)

						if (managedAdmin) {
							yield* rows(
								target.member,
								target.name,
								managedInstallerCleanDb(target.name, installerRole)
							)
							yield* rows(target.member, target.name, managedInstallerDropRole(installerRole))
							for (const sql of managedInstallerSetup(target.name, installerRole)) {
								yield* rows(target.member, target.name, sql)
							}
						}

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-domnv-${scenario}-` })
						const proj = yield* qtiProjectForRootWithFormat(
							baseTree,
							baseTree,
							checkoutRoot,
							dir,
							root,
							3
						)
						if (managedAdmin) {
							const cfg = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
							yield* fs.writeFileString(
								`${dir}/grizzle.config.ts`,
								Str.replace('"bootstrapSuperuser"', '"managedAdministrator"')(cfg)
							)
						}

						const runMigrate = (treeRoot: string) =>
							managedAdmin
								? runBinDirectAs(
										treeRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										target.member,
										target.name,
										installerRole,
										"pw"
									)
								: runBinDirect(
										treeRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										target.member,
										target.name
									)

						const init = yield* runMigrate(baseTree)
						assert.equal(init.status, 0, `v1 init failed: ${Arr.join(init.lines, "; ")}`)

						const setupSqls: Array<string> = [
							'CREATE DOMAIN "TimebackStored"."EventKind" AS int2 NOT NULL',
							'CREATE DOMAIN "TimebackStored"."DirectKind" AS int2 NOT NULL CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))',
							'CREATE DOMAIN "TimebackStored"."FreeKind" AS int2 NOT NULL CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[]))',
							'CREATE TYPE "TimebackStored"."EventArm" AS (nested "TimebackStored"."EventKind")',
							'CREATE TYPE "TimebackStored"."EventCell" AS (tag "TimebackStored"."EventKind", arms "TimebackStored"."EventArm"[])',
							'CREATE TYPE "TimebackStored"."FreeComp" AS (x "TimebackStored"."FreeKind")',
							'CREATE DOMAIN "TimebackStored"."Event" AS "TimebackStored"."EventCell" NOT NULL',
							'CREATE TABLE "TimebackStored"."EventLog" ("id" int8 NOT NULL, "event" "TimebackStored"."Event" NOT NULL, "direct" "TimebackStored"."DirectKind" NOT NULL, CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id"))',
							`INSERT INTO "TimebackStored"."EventLog" ("id", "event", "direct") VALUES
								(1, ROW(0::"TimebackStored"."EventKind", ARRAY[ROW(1::"TimebackStored"."EventKind")::"TimebackStored"."EventArm"])::"TimebackStored"."EventCell"::"TimebackStored"."Event", 0::"TimebackStored"."DirectKind"),
								(2, ROW(2::"TimebackStored"."EventKind", ARRAY[]::"TimebackStored"."EventArm"[])::"TimebackStored"."EventCell"::"TimebackStored"."Event", 1::"TimebackStored"."DirectKind")`
						]

						if (scenario === "violating-top-level-composite-value-refused") {
							setupSqls.push(
								`INSERT INTO "TimebackStored"."EventLog" ("id", "event", "direct") VALUES (3, ROW(99::"TimebackStored"."EventKind", ARRAY[]::"TimebackStored"."EventArm"[])::"TimebackStored"."EventCell"::"TimebackStored"."Event", 0::"TimebackStored"."DirectKind")`
							)
						} else if (scenario === "violating-nested-arm-array-value-refused") {
							setupSqls.push(
								`INSERT INTO "TimebackStored"."EventLog" ("id", "event", "direct") VALUES (3, ROW(0::"TimebackStored"."EventKind", ARRAY[ROW(77::"TimebackStored"."EventKind")::"TimebackStored"."EventArm"])::"TimebackStored"."EventCell"::"TimebackStored"."Event", 0::"TimebackStored"."DirectKind")`
							)
						}

						if (scenario === "different-expression-refused") {
							setupSqls.push(
								'ALTER DOMAIN "TimebackStored"."EventKind" ADD CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3, 4]::int2[])) NOT VALID'
							)
						} else if (scenario !== "missing-constraint-refused") {
							setupSqls.push(
								'ALTER DOMAIN "TimebackStored"."EventKind" ADD CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1, 2, 3]::int2[])) NOT VALID'
							)
						}

						if (scenario === "unvalidated-direct-column-refused") {
							setupSqls.push(
								'ALTER DOMAIN "TimebackStored"."DirectKind" DROP CONSTRAINT "live_check"',
								'ALTER DOMAIN "TimebackStored"."DirectKind" ADD CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[])) NOT VALID'
							)
						}
						if (scenario === "unvalidated-free-composite-refused") {
							setupSqls.push(
								'ALTER DOMAIN "TimebackStored"."FreeKind" DROP CONSTRAINT "live_check"',
								'ALTER DOMAIN "TimebackStored"."FreeKind" ADD CONSTRAINT "live_check" CHECK (VALUE = ANY (ARRAY[0, 1]::int2[])) NOT VALID'
							)
						}

						if (managedAdmin) {
							setupSqls.push(
								`ALTER DOMAIN "TimebackStored"."EventKind" OWNER TO "${installerRole}"`,
								`ALTER DOMAIN "TimebackStored"."DirectKind" OWNER TO "${installerRole}"`,
								`ALTER DOMAIN "TimebackStored"."FreeKind" OWNER TO "${installerRole}"`,
								`ALTER TYPE "TimebackStored"."EventArm" OWNER TO "${installerRole}"`,
								`ALTER TYPE "TimebackStored"."EventCell" OWNER TO "${installerRole}"`,
								`ALTER TYPE "TimebackStored"."FreeComp" OWNER TO "${installerRole}"`,
								`ALTER DOMAIN "TimebackStored"."Event" OWNER TO "${installerRole}"`,
								`ALTER TABLE "TimebackStored"."EventLog" OWNER TO "${installerRole}"`
							)
						}

						for (const sql of setupSqls) {
							yield* rows(target.member, target.name, sql)
						}

						const snapPath = `${proj.folders}/1_init/snapshot.json`
						const parsedSnap: unknown = JSON.parse(yield* fs.readFileString(snapPath))
						if (
							!Predicate.isObject(parsedSnap) ||
							!Predicate.hasProperty(parsedSnap, "objects") ||
							!Arr.isArray(parsedSnap.objects)
						) {
							return assert.fail("expected snapshot JSON with objects array")
						}
						const updatedSnap = {
							...parsedSnap,
							objects: [...parsedSnap.objects, ...extraSnapshotObjects()]
						}
						yield* fs.writeFileString(snapPath, textOf(updatedSnap))

						yield* swapAdminToV4(checkoutRoot, dir, root)
						const result = yield* runMigrate(checkoutRoot)

						const internalsCols = yield* rows(
							target.member,
							target.name,
							`SELECT a.attname FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attname`
						)

						if (
							scenario === "composite-embedded-unvalidated-accepted" ||
							scenario === "composite-embedded-unvalidated-managed-admin"
						) {
							assert.equal(
								result.status,
								0,
								`${scenario} must upgrade v1 -> v2 cleanly: ${Arr.join(result.lines, "; ")}`
							)
							assert.ok(
								Arr.contains(internalsCols, "internals_version") &&
									!Arr.contains(internalsCols, "state"),
								`${scenario} must complete v2 internals upgrade, got columns: ${Arr.join(internalsCols, ", ")}`
							)
						} else {
							assert.equal(
								result.status,
								1,
								`${scenario} must refuse exit 1: ${Arr.join(result.lines, "; ")}`
							)
							assert.ok(
								Arr.some(result.lines, Str.includes("GZ0917")),
								`${scenario} must refuse with GZ0917: ${Arr.join(result.lines, "; ")}`
							)
							assert.ok(
								Arr.contains(internalsCols, "state") &&
									!Arr.contains(internalsCols, "internals_version"),
								`${scenario} must leave internals untouched at v1, got columns: ${Arr.join(internalsCols, ", ")}`
							)
							if (scenario === "missing-constraint-refused") {
								assert.ok(
									Arr.some(result.lines, Str.includes("TimebackStored.EventKind.live_check")),
									`must name TimebackStored.EventKind.live_check: ${Arr.join(result.lines, "; ")}`
								)
							} else if (scenario === "different-expression-refused") {
								assert.ok(
									Arr.some(result.lines, Str.includes("TimebackStored.EventKind.live_check")),
									`must name TimebackStored.EventKind.live_check: ${Arr.join(result.lines, "; ")}`
								)
							} else if (scenario === "unvalidated-direct-column-refused") {
								assert.ok(
									Arr.some(result.lines, Str.includes("TimebackStored.DirectKind.live_check")),
									`must name TimebackStored.DirectKind.live_check: ${Arr.join(result.lines, "; ")}`
								)
							} else if (scenario === "unvalidated-free-composite-refused") {
								assert.ok(
									Arr.some(result.lines, Str.includes("TimebackStored.FreeKind.live_check")),
									`must name TimebackStored.FreeKind.live_check: ${Arr.join(result.lines, "; ")}`
								)
							} else {
								assert.ok(
									Arr.some(
										result.lines,
										(l) =>
											Str.includes("TimebackStored.EventLog")(l) &&
											Str.includes("TimebackStored.EventKind")(l)
									),
									`must name violating table TimebackStored.EventLog and domain TimebackStored.EventKind: ${Arr.join(result.lines, "; ")}`
								)
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "v1 -> v2 upgrade accepts unvalidated domain CHECK iff composite-embedded in snapshot table, expression matches snapshot, and no stored value violates it"
		},
		box: "v1 -> v2 upgrade with composite-embedded NOT VALID domain CHECK (superuser & managedAdmin), missing, different expression, direct column, free composite, and violating top-level & nested arm stored values",
		show: (scenario) => scenario,
		kept: [],
		kills: []
	}
)

const compilerSumSchema = (
	expanded: boolean
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const EventKind = g.unorderedEnumeration("EventKind", ${expanded ? `["a", "t", "f", "b"]` : `["a", "t", "f"]`})

export const Event = g.sum(
	"Event",
	EventKind,
	{
		a: { n: g.natural },
		t: { s: g.str.bytes(8) },
		f: {}${expanded ? ",\n\t\tb: { n: g.natural }" : ""}
	},
	{
		a: g.noCheck,
		t: g.noCheck,
		f: g.noCheck${expanded ? ",\n\t\tb: g.noCheck" : ""}
	}
)

export const Item = g.relation("Item", { id: g.int8, event: Event }, (r) => [r.id])

export const CompSum = g.schema("CompSum", [Item], [])

export const addItems = g.updateProgram(
	"addItems",
	CompSum,
	g.call,
	g
		.transition(CompSum)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	CompSum,
	[],
	[],
	[addItems],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)

export const writers = g.loginRole("writers", CompSum, [writer], 4, 10_000)
`

const txModes = ["outside-tx", "inside-tx"] as const
type TxMode = (typeof txModes)[number]

/**
 * Drives the REAL compiler's online sum expansion (`AlterDomainAddWidenedInComposite` -> `NOT VALID`) and verifies
 * `verifySnapshotCatalogMatch` directly against the compiler's own `2_expand/snapshot.json` both outside and inside
 * an open transaction.
 */
export const compilerExpandedSumSnapshotVerification = property.exhaust(
	finite((source) => source.draw(element(txModes))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...txModes] satisfies ReadonlyArray<Reached<TxMode>>,
		check:
			({ db, checkout }, c: Case<TxMode>) =>
			(txMode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(txMode)
						const checkoutRoot = yield* checkout
						const target = yield* db
						const fs = yield* FileSystem.FileSystem

						yield* rows(
							target.member,
							target.name,
							'DROP SCHEMA IF EXISTS "__grizzle__CompSum", "CompSum" CASCADE'
						)
						yield* dropRoles(target.member, target.name, "CompSum")
						yield* Effect.addFinalizer(() =>
							Effect.gen(function* () {
								yield* Effect.ignore(
									rows(
										target.member,
										target.name,
										'DROP SCHEMA IF EXISTS "__grizzle__CompSum", "CompSum" CASCADE'
									)
								)
								yield* Effect.ignore(dropRoles(target.member, target.name, "CompSum"))
							})
						)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-compsum-${txMode}-` })
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["event.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
						)
						yield* fs.writeFileString(`${dir}/event.schema.ts`, compilerSumSchema(false))

						const run = (args: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, args, target.member, target.name, asSuperuser)

						const v1New = yield* run(["migrate", "new", "grizzle.config.ts", "v1"])
						assert.equal(v1New.status, 0, `migrate new v1: ${Arr.join(v1New.lines, "; ")}`)
						const v1Gen = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(v1Gen.status, 0, `generate v1: ${Arr.join(v1Gen.lines, "; ")}`)
						const v1Mig = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.equal(v1Mig.status, 0, `migrate v1: ${Arr.join(v1Mig.lines, "; ")}`)

						const [baseType = ""] = yield* rows(
							target.member,
							target.name,
							`SELECT pg_catalog.format_type(t.typbasetype, t.typtypmod) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'CompSum' AND t.typname = 'Event'`
						)
						const cols = yield* rows(
							target.member,
							target.name,
							`SELECT pg_catalog.format_type(a.atttypid, a.atttypmod) FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace JOIN pg_catalog.pg_type bt ON bt.oid = t.typbasetype JOIN pg_catalog.pg_attribute a ON a.attrelid = bt.typrelid WHERE n.nspname = 'CompSum' AND t.typname = 'Event' AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`
						)
						const armExprs = Arr.map(Arr.drop(cols, 1), (ty) => `ARRAY[]::${ty}`)
						const cellExpr = `ROW(1::"CompSum"."EventKind"${armExprs.length > 0 ? `, ${Arr.join(armExprs, ", ")}` : ""})::${baseType}::"CompSum"."Event"`
						yield* rows(
							target.member,
							target.name,
							`INSERT INTO "CompSum"."Item" ("id", "event") VALUES (1, ${cellExpr})`
						)

						yield* fs.writeFileString(`${dir}/event.schema.ts`, compilerSumSchema(true))
						const v2New = yield* run(["migrate", "new", "grizzle.config.ts", "expand"])
						assert.equal(v2New.status, 0, `migrate new expand: ${Arr.join(v2New.lines, "; ")}`)
						const v2Gen = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(v2Gen.status, 0, `generate expand: ${Arr.join(v2Gen.lines, "; ")}`)
						const v2Mig = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.equal(v2Mig.status, 0, `migrate expand: ${Arr.join(v2Mig.lines, "; ")}`)

						const validFlag = yield* rows(
							target.member,
							target.name,
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'CompSum' AND t.typname = 'EventKind' AND c.contype = 'c'`
						)
						assert.deepEqual(
							validFlag,
							["false"],
							"PG19 leaves expanded sum tag domain check NOT VALID"
						)

						const snapBytes = yield* fs.readFile(
							`${dir}/migrations/CompSum/2_expand/snapshot.json.gz`
						)
						const snapDecoded = decodeSnapshotText(snapBytes)
						if (Result.isFailure(snapDecoded)) {
							return assert.fail(`unreadable compressed snapshot: ${snapDecoded.failure.detail}`)
						}
						const snapValue: unknown = JSON.parse(snapDecoded.success)

						const metered = yield* meteredAdminConnection.pipe(
							Effect.provideService(AdminConnectionConfig, {
								tag: "Explicit",
								reach: {
									tag: "Socket",
									directory: target.member.socket,
									port: target.member.port,
									database: target.name
								},
								role: bootstrapSuperuser(),
								credential: { tag: "Peer" }
							})
						)

						if (txMode === "inside-tx") {
							const beg = yield* Effect.promise(() =>
								metered.connection.utility("BEGIN ISOLATION LEVEL READ COMMITTED")
							)
							assert.equal(beg.tag, "Answered", "BEGIN must succeed")
						}

						const verified = yield* verifySnapshotCatalogMatch(
							metered,
							"CompSum",
							"2_expand",
							snapValue,
							{ kind: "none" }
						).pipe(Effect.result)

						if (txMode === "inside-tx") {
							const rb = yield* Effect.promise(() => metered.connection.utility("ROLLBACK"))
							assert.equal(rb.tag, "Answered", "outer transaction must stay healthy for ROLLBACK")
						}

						assert.ok(
							Result.isSuccess(verified),
							`verifySnapshotCatalogMatch (${txMode}) must accept compiler's real expanded sum snapshot: ${Result.isFailure(verified) ? JSON.stringify(verified.failure) : "ok"}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "compiler's real online sum expansion snapshot passes verifySnapshotCatalogMatch inside and outside a transaction"
		},
		box: "real compiler online sum expansion (`AlterDomainAddWidenedInComposite`) verified outside-tx and inside-tx",
		show: (m) => m,
		kept: [],
		kills: []
	}
)
