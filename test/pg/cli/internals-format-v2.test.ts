/**
 * Live PostgreSQL 19 verification of internals format v1 -> v2 (Step 1 of `online-lock-split`):
 *
 * 1. `v1ToV2FormatMigrationEqualsFreshV2OnFullOracle`: fuzzer installing real v1 (`27be2d49bd`) QTI databases with
 *    generated data, advice mode Off AND On, 1 or 2 generations, optional live `binding_lease`, optional extra DBA
 *    index and view, and both `bootstrapSuperuser` and `managedAdministrator` installers; runs v2 `grizzle migrate`,
 *    verifies zero table rewrite (`installation` and `generation` `relfilenode`s unchanged), and proves byte-for-byte
 *    equality against a fresh v2 install on the FULL oracle for BOTH advice Off and advice On.
 * 2. `liveTrafficAndBootingHandshakesSurviveCutoverOnOldAndNewRuntime`: runs concurrent warm gated calls AND cold
 *    booting handshakes across the two-transaction v1 -> v2 cutover on real `27be2d49bd`, latest `main` (`f278d92378`),
 *    and new v2 runtimes, observing in `pg_locks` that both a warm gated call (`accepted_contract`) and a cold booting
 *    handshake (`binding_lease`) were genuinely queued on TX 1's `ACCESS EXCLUSIVE` lock: zero errors, zero `GZ001`.
 * 3. `formatMigrationConcurrencyKillBoundariesAndMultiInstallation`: two CLIs racing on v1; counted wire-proxy RTT
 *    assertions proving pre-lock catalog verification + 2 RTTs under `ACCESS EXCLUSIVE` in TX 1 and 2 RTTs in TX 2;
 *    frame-accurate TCP sever at EVERY statement boundary across BOTH TX 1 and TX 2 (including TX 2's `BEGIN`, locks,
 *    `DROP COLUMN state`, and `COMMIT`); and kill between two installations (`Alpha` v2, `Beta` v1).
 * 4. `compatibilityMatrixHoldsAgainstRealOldCli`: tests EVERY cell of the v1/v2 compatibility matrix against BOTH
 *    `27be2d49bd` and latest `main` (`f278d92378`): old single-tx/online/parallel-crossing `migrate`, old `ready`,
 *    old `drain`, old `migrate cross` (read-only, no `42703`, 0 writes), and new `ready`/`drain`/`migrate cross`/`migrate`
 *    verifying 0 writes across user schemas, internals tables, and cluster roles.
 * 5. `v1RefusalsM1HalfStatesAndMigratingCrossingOnlineRetry`: v1 `state = 'migrating'`, M1 half states with pending
 *    folder, no-pending DBA dropped index (actionable restore message), policy command/role drift, DBA extra objects,
 *    and `Retry` from `migrating_crossing` for single-tx and online (`CREATE INDEX CONCURRENTLY`) successors.
 * 6. `lifecycleArmsHelpersAndDomainCheckInvariants`: drives the lifecycle sum cell exclusively through compiled helpers
 *    across all 5 arms and verifies domain CHECK refuses every invalid value including subscripted gap-fill NULL arrays.
 * 7. `v1DraftedFoldersRunAgainstV1InternalsBeforeUpgrade`: fresh v1 chain replacing `diagnose`/`fence`/`lease_binding`,
 *    installed v1 DB with pending v1 folder adding a login, and already-v2 DB refusing a pending v1 folder.
 * 8. `drainBarrierIgnoresWalsenderAndEnforcesPreCutoverLoginTransactions`: active logical-replication `walsender`
 *    ignored, `LOGIN CREATEROLE NOSUPERUSER` installer (zero `pg_read_all_stats`) holding TX 2 for open pre-cutover
 *    login transactions with accurate `GZ0916`/`GZ0941` messages, and `ready` passing on `v2DrainingState`.
 */

import { contractId, readCanonical, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { bundleDigest } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Cause,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Option,
	Order,
	Predicate,
	Queue,
	Result,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { migrate } from "#cli/apply.ts"
import { readyInstallationsOf } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import { sha256 } from "#cli/sha256.ts"
import { type AdminConnection, AdminConnectionConfig } from "#run/layers.ts"
import { dropRoles, rows } from "#test/pg/cli/cli.fixtures.ts"
import {
	parseSnapshot,
	pgUnixWireProxy,
	pgWireProxy,
	qtiProjectForRoot,
	qtiProjectForRootWithFormat,
	retargetSnapshotText,
	rootForDb,
	runBinDirect,
	runBinDirectAs,
	runBinOverProxy,
	writeAdminWithBuildReport
} from "#test/pg/cli/pg-wire-proxy.fixtures.ts"
import { copyTree } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the internals format v2 suite (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const baseCommitPin = "27be2d49bdb797510a7fb887a520eb571ac7149e"
const latestMainCommitPin = "f278d92378d02b8f5fc1104b2e1b21e64baea6cd"

const empty = Template.database({
	declaredIn: import.meta,
	name: "internals-format-v2",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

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
			case "$gt" in /*) printf '%s\\n' "$gt" ;; *) printf '%s\\n' "$jjrepo/store/$gt" ;; esac
			return 0
		fi
	fi
	if [ -f "$root/.jj/repo/store/git_target" ]; then
		local gt
		gt=$(cat "$root/.jj/repo/store/git_target")
		case "$gt" in /*) printf '%s\\n' "$gt" ;; *) printf '%s\\n' "$root/.jj/repo/store/$gt" ;; esac
		return 0
	fi
	return 1
}
gitdir=$(resolve_gitdir "$checkout") || {
	pnpm_real=$(readlink -f "$checkout/node_modules/.pnpm")
	orig=$(dirname "$(dirname "$pnpm_real")")
	gitdir=$(resolve_gitdir "$orig")
}
git --git-dir="$gitdir" archive "$pin" -- packages/cli packages/run package.json test/fixtures/apply test/fixtures/next-gate compiler/test/lower/golden/shop/shop.ddl.sql | tar -x -C "$out"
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

/** Extracts an unmodified `main` commit (`pin`) `packages/cli`, `packages/run`, and v1 fixtures into a scoped directory. */
const extractBaseMainTreeAt = (checkoutRoot: string, pin: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const out = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-v1-${Str.slice(0, 8)(pin)}-` })
		const [stderr, exitCode] = yield* Effect.scoped(
			Effect.gen(function* () {
				const handle = yield* spawner.spawn(
					ChildProcess.make("bash", ["-c", extractBaseScript, "bash", checkoutRoot, pin, out], {
						cwd: checkoutRoot,
						stdin: "ignore"
					})
				)
				return yield* Effect.all(
					[handle.stderr.pipe(Stream.decodeText, Stream.mkString), handle.exitCode],
					{ concurrency: "unbounded" }
				)
			})
		)
		assert.equal(Number(exitCode), 0, `extract base main ${pin} failed: ${stderr}`)
		return out
	})

const extractBaseMainTree = (checkoutRoot: string) =>
	extractBaseMainTreeAt(checkoutRoot, baseCommitPin)

const pgClientAs = (member: PgMember, database: string, user: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user,
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			c.on("error", () => undefined)
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

const pgClient = (member: PgMember, database: string) =>
	pgClientAs(member, database, bootstrapSuperuser())

const cellText = (cell: unknown): string => {
	if (cell === null) {
		return "<NULL>"
	}
	if (typeof cell === "string") {
		return cell
	}
	if (typeof cell === "number" || typeof cell === "boolean" || typeof cell === "bigint") {
		return String(cell)
	}
	return textOf(cell)
}

const queryRowsParams = (c: Pg.Client, sql: string, values: ReadonlyArray<unknown>) =>
	Effect.promise(() =>
		c
			.query({ text: sql, values: [...values], rowMode: "array" })
			.then((r) =>
				Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, cellText), "|"))
			)
	)

const queryRows = (c: Pg.Client, sql: string) => queryRowsParams(c, sql, [])

const queryOutcomeParams = (c: Pg.Client, sql: string, values: ReadonlyArray<unknown>) =>
	Effect.promise(() =>
		c.query({ text: sql, values: [...values], rowMode: "array" }).then(
			(r) => ({
				ok: true as const,
				rows: Arr.map(r.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(Arr.map(row, cellText), "|")
				)
			}),
			(e: unknown) => ({
				ok: false as const,
				code: Predicate.isObject(e) && Predicate.hasProperty(e, "code") ? String(e.code) : "?",
				constraint:
					Predicate.isObject(e) && Predicate.hasProperty(e, "constraint")
						? String(e.constraint)
						: "",
				message:
					Predicate.isObject(e) && Predicate.hasProperty(e, "message")
						? String(e.message)
						: String(e)
			})
		)
	)

const queryOutcome = (c: Pg.Client, sql: string) => queryOutcomeParams(c, sql, [])

const sqlLiteral = (s: string): string => `'${Str.replaceAll("'", "''")(s)}'`

const resetDatabase = (
	member: PgMember,
	database: string,
	roots: ReadonlyArray<string>
): Effect.Effect<void> =>
	Effect.gen(function* () {
		const schemas = yield* rows(
			member,
			database,
			`SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema' AND nspname <> 'public' AND nspname <> 'pageinspect_ext' AND nspname <> 'vector_ext' ORDER BY 1`
		)
		for (const schema of schemas) {
			yield* rows(
				member,
				database,
				`DROP SCHEMA IF EXISTS "${Str.replaceAll('"', '""')(schema)}" CASCADE`
			)
		}
		for (const r of roots) {
			yield* dropRoles(member, database, r)
		}
	})

const waitNoOtherBackends = (member: PgMember, database: string): Effect.Effect<void> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* pgClient(member, database)
			yield* queryRows(
				c,
				`SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE datname = current_database() AND pid <> pg_catalog.pg_backend_pid()`
			).pipe(
				Effect.map((found) => (found[0] === "0" ? Option.some(true as const) : Option.none())),
				awaitFact
			)
		})
	)

/**
 * Full Step 1 catalog + owner + ACL + policy + trigger + sequence + enum/domain + dependency + comment +
 * function-definition + `pg_attrdef` + `atthasmissing` + sorted-row oracle over `schemas`.
 */
const fullV2Oracle = (
	member: PgMember,
	database: string,
	schemas: ReadonlyArray<string>,
	internalsSchema: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* pgClient(member, database)
			const names = Arr.join(Arr.map(schemas, sqlLiteral), ", ")

			const schemaMeta = yield* queryRows(
				c,
				`SELECT n.nspname || ' ' || pg_catalog.pg_get_userbyid(n.nspowner)::text || ' ' || coalesce(pg_catalog.obj_description(n.oid, 'pg_namespace'), '')
				FROM pg_catalog.pg_namespace n
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const classes = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' ' || c.relpersistence::text || ' ' || pg_catalog.pg_get_userbyid(c.relowner)::text || ' ' || c.relrowsecurity::text || ' ' || c.relforcerowsecurity::text || ' ' || c.relreplident::text || ' ' || coalesce(c.reloptions::text, '') || ' ' || coalesce(pg_catalog.obj_description(c.oid, 'pg_class'), '') || ' ' ||
					coalesce((SELECT string_agg(a.attname || ':' || pg_catalog.format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':' || a.attgenerated::text || ':' || a.atthasmissing::text || ':' || a.atthasdef::text || ':' || a.attstorage::text || ':' || a.attidentity::text || ':' || coalesce(coll.collname, '') || ':' || coalesce(pg_catalog.col_description(c.oid, a.attnum), ''), ',' ORDER BY a.attnum)
						FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_collation coll ON coll.oid = a.attcollation WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '')
				FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname IN (${names}) AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'c')
				ORDER BY 1`
			)
			const sequences = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || ' ' || s.seqtypid::pg_catalog.regtype::text || ' ' || s.seqstart::text || ' ' || s.seqincrement::text || ' ' || s.seqmin::text || ' ' || s.seqmax::text || ' ' || s.seqcache::text || ' ' || s.seqcycle::text
				FROM pg_catalog.pg_sequence s
				JOIN pg_catalog.pg_class c ON c.oid = s.seqrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const attrDefs = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || '.' || a.attname || '=' || pg_catalog.pg_get_expr(d.adbin, d.adrelid)
				FROM pg_catalog.pg_attrdef d
				JOIN pg_catalog.pg_class c ON c.oid = d.adrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				JOIN pg_catalog.pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
				WHERE n.nspname IN (${names}) AND NOT a.attisdropped
				ORDER BY 1`
			)
			const constraints = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || coalesce(c.relname, t.typname) || '.' || x.conname || ' ' || x.contype::text || ' ' || x.convalidated::text || ' ' || pg_catalog.pg_get_constraintdef(x.oid) || ' ' || coalesce(pg_catalog.obj_description(x.oid, 'pg_constraint'), '')
				FROM pg_catalog.pg_constraint x
				JOIN pg_catalog.pg_namespace n ON n.oid = x.connamespace
				LEFT JOIN pg_catalog.pg_class c ON c.oid = x.conrelid
				LEFT JOIN pg_catalog.pg_type t ON t.oid = x.contypid
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const indexes = yield* queryRows(
				c,
				`SELECT i.schemaname || '.' || i.indexname || ' ' || pg_catalog.pg_get_userbyid(ic.relowner)::text || ' ' || coalesce(ic.reloptions::text, '') || ' ' || i.indexdef || ' ' || coalesce(pg_catalog.obj_description(ic.oid, 'pg_class'), '')
				FROM pg_catalog.pg_indexes i
				JOIN pg_catalog.pg_namespace n ON n.nspname = i.schemaname
				JOIN pg_catalog.pg_class ic ON ic.relnamespace = n.oid AND ic.relname = i.indexname
				WHERE i.schemaname IN (${names})
				ORDER BY 1`
			)
			const types = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || t.typname || ' ' || t.typtype::text || ' ' || pg_catalog.pg_get_userbyid(t.typowner)::text || ' ' || pg_catalog.format_type(t.typbasetype, t.typtypmod) || ' ' || t.typnotnull::text || ' ' || coalesce(t.typdefault, '') || ' ' || coalesce(pg_catalog.obj_description(t.oid, 'pg_type'), '')
				FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
				WHERE n.nspname IN (${names}) AND t.typtype IN ('d', 'c', 'e')
				ORDER BY 1`
			)
			const enumLabels = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || t.typname || ':' || e.enumsortorder::text || ':' || e.enumlabel
				FROM pg_catalog.pg_enum e
				JOIN pg_catalog.pg_type t ON t.oid = e.enumtypid
				JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
				WHERE n.nspname IN (${names})
				ORDER BY n.nspname, t.typname, e.enumsortorder`
			)
			const policies = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || '.' || p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' ||
					coalesce((SELECT string_agg(CASE WHEN r = 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(r)::text END, ',' ORDER BY 1) FROM unnest(p.polroles) AS r), '') || ' ' ||
					coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
					coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
				FROM pg_catalog.pg_policy p
				JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const triggers = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || '.' || tg.tgname || ' ' || tg.tgenabled::text || ' ' || pg_catalog.pg_get_triggerdef(tg.oid)
				FROM pg_catalog.pg_trigger tg
				JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname IN (${names}) AND NOT tg.tgisinternal
				ORDER BY 1`
			)
			const functions = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') ' || pg_catalog.pg_get_userbyid(p.proowner)::text || ' ' || pg_catalog.pg_get_functiondef(p.oid) || ' ' || coalesce(pg_catalog.obj_description(p.oid, 'pg_proc'), '')
				FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const schemaAcls = yield* queryRows(
				c,
				`SELECT n.nspname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_namespace n, LATERAL pg_catalog.aclexplode(n.nspacl) a
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const relAcls = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace,
				LATERAL pg_catalog.aclexplode(c.relacl) a
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const colAcls = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || c.relname || '.' || att.attname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_attribute att
				JOIN pg_catalog.pg_class c ON c.oid = att.attrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace,
				LATERAL pg_catalog.aclexplode(att.attacl) a
				WHERE n.nspname IN (${names}) AND att.attnum > 0 AND NOT att.attisdropped
				ORDER BY 1`
			)
			const procAcls = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || '):' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace,
				LATERAL pg_catalog.aclexplode(p.proacl) a
				WHERE n.nspname IN (${names})
				ORDER BY 1`
			)
			const typeAcls = yield* queryRows(
				c,
				`SELECT n.nspname || '.' || t.typname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace,
				LATERAL pg_catalog.aclexplode(t.typacl) a
				WHERE n.nspname IN (${names}) AND t.typtype IN ('d', 'c', 'e')
				ORDER BY 1`
			)
			const defaultAcls = yield* queryRows(
				c,
				`SELECT pg_catalog.pg_get_userbyid(d.defaclrole)::text || ':' || coalesce(n.nspname, '') || ':' || d.defaclobjtype::text || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_default_acl d
				LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace,
				LATERAL pg_catalog.aclexplode(d.defaclacl) a
				WHERE d.defaclnamespace = 0 OR n.nspname IN (${names})
				ORDER BY 1`
			)
			const dependencies = yield* queryRows(
				c,
				`SELECT o.type || ':' || coalesce(o.identity, '') || '->' || r.type || ':' || coalesce(r.identity, '') || ':' || d.deptype::text
				FROM pg_catalog.pg_depend d
				CROSS JOIN LATERAL pg_catalog.pg_identify_object(d.classid, d.objid, d.objsubid) o
				CROSS JOIN LATERAL pg_catalog.pg_identify_object(d.refclassid, d.refobjid, d.refobjsubid) r
				WHERE d.deptype IN ('n', 'a', 'i')
					AND (o.schema IN (${names}) OR r.schema IN (${names}))
					AND o.type <> 'rewrite rule'
				ORDER BY 1`
			)
			const tables = yield* queryRows(
				c,
				`SELECT n.nspname, c.relname
				FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname IN (${names}) AND c.relkind = 'r'
				ORDER BY 1, 2`
			)
			const tableRows: Array<readonly [string, ReadonlyArray<string>]> = []
			for (const entry of tables) {
				const parts = Str.split("|")(entry)
				const s = parts[0]
				const t = parts[1] ?? ""
				if (s === internalsSchema && t === "migration_history") {
					const postInit = yield* queryRows(
						c,
						`SELECT folder || '|' || file || '|' || encode(digest, 'hex') FROM "${s}"."${t}" WHERE folder <> '1_init' ORDER BY ordinal`
					)
					tableRows.push([`${s}.${t}:postInit`, postInit])
					continue
				}
				const data = yield* queryRows(c, `SELECT t::text FROM "${s}"."${t}" AS t ORDER BY 1`)
				tableRows.push([`${s}.${t}`, data])
			}
			return {
				schemaMeta,
				classes,
				sequences,
				attrDefs,
				constraints,
				indexes,
				types,
				enumLabels,
				policies,
				triggers,
				functions,
				schemaAcls,
				relAcls,
				colAcls,
				procAcls,
				typeAcls,
				defaultAcls,
				dependencies,
				tableRows
			}
		})
	)

const adminTables = [
	"accepted_contract",
	"binding_lease",
	"cache_probe",
	"contract",
	"contract_member",
	"format_history",
	"generation",
	"installation",
	"migration_history",
	"plan_verdict"
] as const

const adminTypes = [
	"applying_arm",
	"digest32",
	"installation_lifecycle",
	"lifecycle_cell",
	"lifecycle_tag",
	"nfc_ident",
	"staging_arm"
] as const

const adminFunctions = [
	"advance_applying",
	"advance_staging",
	"cache_probe_bump",
	"diagnose",
	"enter_applying",
	"fence",
	"finish_applying",
	"handshake",
	"lease_binding",
	"record_plan_verdict",
	"transition"
] as const

const sqlList = (xs: ReadonlyArray<string>): string => Arr.join(Arr.map(xs, sqlLiteral), ", ")

/**
 * Full byte-for-byte PG19 oracle over every Grizzle internals infrastructure object in `internalsSchema`
 * (all 10 tables, `call_gate`, all 7 types/domains, all 11 admin functions, their `pg_attrdef`, `atthasmissing`,
 * constraints, indexes, functiondefs, owners, ACLs, and `installation`/`format_history`/`cache_probe`/`plan_verdict`/
 * `binding_lease` rows).
 */
const adminInternalsOracle = (member: PgMember, database: string, internalsSchema: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* pgClient(member, database)
			const tbls = sqlList([...adminTables, "call_gate"])
			const tys = sqlList(adminTypes)
			const fns = sqlList(adminFunctions)
			const ns = sqlLiteral(internalsSchema)

			const schemaMeta = yield* queryRows(
				c,
				`SELECT n.nspname || ' ' || pg_catalog.pg_get_userbyid(n.nspowner)::text || ' ' || coalesce(pg_catalog.obj_description(n.oid, 'pg_namespace'), '')
				FROM pg_catalog.pg_namespace n
				WHERE n.nspname = ${ns}
				ORDER BY 1`
			)
			const classes = yield* queryRows(
				c,
				`SELECT c.relname || ' ' || c.relkind::text || ' ' || c.relpersistence::text || ' ' || pg_catalog.pg_get_userbyid(c.relowner)::text || ' ' || c.relrowsecurity::text || ' ' || c.relforcerowsecurity::text || ' ' || c.relreplident::text || ' ' || coalesce(c.reloptions::text, '') || ' ' || coalesce(pg_catalog.obj_description(c.oid, 'pg_class'), '') || ' ' ||
					coalesce((SELECT string_agg(a.attname || ':' || pg_catalog.format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull::text || ':' || a.attgenerated::text || ':' || a.atthasmissing::text || ':' || a.atthasdef::text || ':' || a.attstorage::text || ':' || a.attidentity::text || ':' || coalesce(coll.collname, '') || ':' || coalesce(pg_catalog.col_description(c.oid, a.attnum), ''), ',' ORDER BY a.attnum)
						FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_collation coll ON coll.oid = a.attcollation WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped), '')
				FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls}, ${tys})
				ORDER BY 1`
			)
			const attrDefs = yield* queryRows(
				c,
				`SELECT c.relname || '.' || a.attname || '=' || pg_catalog.pg_get_expr(d.adbin, d.adrelid)
				FROM pg_catalog.pg_attrdef d
				JOIN pg_catalog.pg_class c ON c.oid = d.adrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				JOIN pg_catalog.pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls}) AND NOT a.attisdropped
				ORDER BY 1`
			)
			const constraints = yield* queryRows(
				c,
				`SELECT coalesce(c.relname, t.typname) || '.' || x.conname || ' ' || x.contype::text || ' ' || x.convalidated::text || ' ' || pg_catalog.pg_get_constraintdef(x.oid) || ' ' || coalesce(pg_catalog.obj_description(x.oid, 'pg_constraint'), '')
				FROM pg_catalog.pg_constraint x
				JOIN pg_catalog.pg_namespace n ON n.oid = x.connamespace
				LEFT JOIN pg_catalog.pg_class c ON c.oid = x.conrelid
				LEFT JOIN pg_catalog.pg_type t ON t.oid = x.contypid
				WHERE n.nspname = ${ns} AND (c.relname IN (${tbls}) OR t.typname IN (${tys}))
				ORDER BY 1`
			)
			const indexes = yield* queryRows(
				c,
				`SELECT i.indexname || ' ' || pg_catalog.pg_get_userbyid(ic.relowner)::text || ' ' || coalesce(ic.reloptions::text, '') || ' ' || i.indexdef || ' ' || coalesce(pg_catalog.obj_description(ic.oid, 'pg_class'), '')
				FROM pg_catalog.pg_indexes i
				JOIN pg_catalog.pg_namespace n ON n.nspname = i.schemaname
				JOIN pg_catalog.pg_class ic ON ic.relnamespace = n.oid AND ic.relname = i.indexname
				WHERE i.schemaname = ${ns} AND i.tablename IN (${tbls})
				ORDER BY 1`
			)
			const types = yield* queryRows(
				c,
				`SELECT t.typname || ' ' || t.typtype::text || ' ' || pg_catalog.pg_get_userbyid(t.typowner)::text || ' ' || pg_catalog.format_type(t.typbasetype, t.typtypmod) || ' ' || t.typnotnull::text || ' ' || coalesce(t.typdefault, '') || ' ' || coalesce(pg_catalog.obj_description(t.oid, 'pg_type'), '')
				FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
				WHERE n.nspname = ${ns} AND t.typname IN (${tys})
				ORDER BY 1`
			)
			const policies = yield* queryRows(
				c,
				`SELECT c.relname || '.' || p.polname || ' ' || p.polcmd::text || ' ' || p.polpermissive::text || ' ' ||
					coalesce((SELECT string_agg(CASE WHEN r = 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(r)::text END, ',' ORDER BY 1) FROM unnest(p.polroles) AS r), '') || ' ' ||
					coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
					coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
				FROM pg_catalog.pg_policy p
				JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls})
				ORDER BY 1`
			)
			const triggers = yield* queryRows(
				c,
				`SELECT c.relname || '.' || tg.tgname || ' ' || tg.tgenabled::text || ' ' || pg_catalog.pg_get_triggerdef(tg.oid)
				FROM pg_catalog.pg_trigger tg
				JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls}) AND NOT tg.tgisinternal
				ORDER BY 1`
			)
			const functions = yield* queryRows(
				c,
				`SELECT p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') ' || pg_catalog.pg_get_userbyid(p.proowner)::text || ' ' || pg_catalog.pg_get_functiondef(p.oid) || ' ' || coalesce(pg_catalog.obj_description(p.oid, 'pg_proc'), '')
				FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
				WHERE n.nspname = ${ns} AND p.proname IN (${fns})
				ORDER BY 1`
			)
			const relAcls = yield* queryRows(
				c,
				`SELECT c.relname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace,
				LATERAL pg_catalog.aclexplode(c.relacl) a
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls})
				ORDER BY 1`
			)
			const colAcls = yield* queryRows(
				c,
				`SELECT c.relname || '.' || att.attname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_attribute att
				JOIN pg_catalog.pg_class c ON c.oid = att.attrelid
				JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace,
				LATERAL pg_catalog.aclexplode(att.attacl) a
				WHERE n.nspname = ${ns} AND c.relname IN (${tbls}) AND att.attnum > 0 AND NOT att.attisdropped
				ORDER BY 1`
			)
			const procAcls = yield* queryRows(
				c,
				`SELECT p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || '):' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace,
				LATERAL pg_catalog.aclexplode(p.proacl) a
				WHERE n.nspname = ${ns} AND p.proname IN (${fns})
				ORDER BY 1`
			)
			const typeAcls = yield* queryRows(
				c,
				`SELECT t.typname || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace,
				LATERAL pg_catalog.aclexplode(t.typacl) a
				WHERE n.nspname = ${ns} AND t.typname IN (${tys})
				ORDER BY 1`
			)
			const defaultAcls = yield* queryRows(
				c,
				`SELECT pg_catalog.pg_get_userbyid(d.defaclrole)::text || ':' || coalesce(n.nspname, '') || ':' || d.defaclobjtype::text || ':' || pg_catalog.pg_get_userbyid(a.grantee)::text || ':' || a.privilege_type || ':' || a.is_grantable::text
				FROM pg_catalog.pg_default_acl d
				LEFT JOIN pg_catalog.pg_namespace n ON n.oid = d.defaclnamespace,
				LATERAL pg_catalog.aclexplode(d.defaclacl) a
				WHERE d.defaclnamespace = 0 OR n.nspname = ${ns}
				ORDER BY 1`
			)
			const fixedRows = {
				installation: yield* queryRows(
					c,
					`SELECT t::text FROM "${internalsSchema}".installation AS t ORDER BY 1`
				),
				format_history: yield* queryRows(
					c,
					`SELECT t::text FROM "${internalsSchema}".format_history AS t ORDER BY 1`
				),
				cache_probe: yield* queryRows(
					c,
					`SELECT t::text FROM "${internalsSchema}".cache_probe AS t ORDER BY 1`
				),
				plan_verdict: yield* queryRows(
					c,
					`SELECT t::text FROM "${internalsSchema}".plan_verdict AS t ORDER BY 1`
				),
				binding_lease: yield* queryRows(
					c,
					`SELECT t::text FROM "${internalsSchema}".binding_lease AS t ORDER BY 1`
				)
			}
			return {
				schemaMeta,
				classes,
				attrDefs,
				constraints,
				indexes,
				types,
				policies,
				triggers,
				functions,
				relAcls,
				colAcls,
				procAcls,
				typeAcls,
				defaultAcls,
				fixedRows
			}
		})
	)

const managedInstallerSetup = (database: string, role: string): ReadonlyArray<string> => [
	`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS PASSWORD 'pw'`,
	`GRANT pg_read_all_data, pg_write_all_data, pg_read_all_settings, pg_read_all_stats, pg_stat_scan_tables, pg_monitor, pg_signal_backend, pg_checkpoint, pg_maintain, pg_use_reserved_connections, pg_create_subscription TO "${role}" WITH ADMIN OPTION`,
	`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${role}" WITH GRANT OPTION`
]

const managedInstallerCleanDb = (database: string, role: string): string =>
	`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = ${sqlLiteral(role)}) THEN EXECUTE format('REVOKE ALL ON DATABASE %I FROM %I CASCADE', ${sqlLiteral(database)}, ${sqlLiteral(role)}); EXECUTE format('REASSIGN OWNED BY %I TO CURRENT_USER', ${sqlLiteral(role)}); EXECUTE format('DROP OWNED BY %I', ${sqlLiteral(role)}); END IF; END $$`

const managedInstallerDropRole = (role: string): string =>
	`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = ${sqlLiteral(role)}) THEN EXECUTE format('DROP ROLE %I', ${sqlLiteral(role)}); END IF; END $$`

/**
 * Writes `grizzle.generated.json`, lightweight `<m>.schema.g.js` + `<m>.schema.g.d.ts` bindings matching
 * `snap.own.members`, and (when `withBuildReports` is true) self-consistent `reports/<root>/build.json` (`grizzle.build`
 * v1 with exact `admin`, `modules`, and `bundleDigest`) so `ready` passes full pre-import verification and reaches
 * PostgreSQL without spawning `grizzle-compile`.
 */
const writeReadyArtifacts = Effect.fn("writeReadyArtifacts")(function* (
	dir: string,
	entries: ReadonlyArray<{
		readonly root: string
		readonly storedModuleJs: string
		readonly listsModuleJs: string
		readonly snap: ParsedSnap
	}>,
	withBuildReports: boolean
) {
	const fs = yield* FileSystem.FileSystem
	const files: Array<string> = []
	const encoder = new TextEncoder()
	const dtsOf = (jsPath: string): string =>
		`${Str.slice(0, jsPath.length - ".g.js".length)(jsPath)}.g.d.ts`
	const srcModuleOf = (jsPath: string): string =>
		`${Str.slice(0, jsPath.length - ".g.js".length)(jsPath)}.ts`
	const dtsStub = "export {}\n"
	const dtsDigest = sha256(encoder.encode(dtsStub)).toHex()
	const modulesByRoot = new Map<
		string,
		Array<{ readonly module: string; readonly js: string; readonly dts: string }>
	>()

	for (const e of entries) {
		const storedText = "export {}\n"
		yield* fs.writeFileString(`${dir}/${e.storedModuleJs}`, storedText)
		const own = e.snap.own
		const members =
			Predicate.isObject(own) && Predicate.hasProperty(own, "members") && Arr.isArray(own.members)
				? own.members
				: assert.fail("expected members array in snapshot")
		const prefix = `l__${e.root}__`
		const gateSql = `LOCK TABLE "__grizzle__${e.root}".call_gate IN ACCESS SHARE MODE`
		const lines: Array<string> = []
		for (const m of members) {
			if (
				!Predicate.isObject(m) ||
				!Predicate.hasProperty(m, "login") ||
				typeof m.login !== "string" ||
				!Predicate.hasProperty(m, "member") ||
				typeof m.member !== "string"
			) {
				continue
			}
			const exportName = Str.startsWith(prefix)(m.login)
				? Str.slice(prefix.length)(m.login)
				: assert.fail(`unexpected login ${m.login}`)
			lines.push(
				`export const ${exportName} = { bindingFormatVersion: 1, name: ${JSON.stringify(m.login)}, contractId: ${JSON.stringify(m.member)}, callGate: { utility: ${JSON.stringify(gateSql)} } };`
			)
		}
		const listsText = `${Arr.join(lines, "\n")}\n`
		yield* fs.writeFileString(`${dir}/${e.listsModuleJs}`, listsText)
		if (withBuildReports) {
			const storedDts = dtsOf(e.storedModuleJs)
			const listsDts = dtsOf(e.listsModuleJs)
			yield* fs.writeFileString(`${dir}/${storedDts}`, dtsStub)
			yield* fs.writeFileString(`${dir}/${listsDts}`, dtsStub)
			files.push(
				`admin/${e.root}.ts`,
				`reports/${e.root}/build.json`,
				e.storedModuleJs,
				storedDts,
				e.listsModuleJs,
				listsDts
			)
			const modEntries = Arr.sort(
				[
					{
						module: srcModuleOf(e.storedModuleJs),
						js: sha256(encoder.encode(storedText)).toHex(),
						dts: dtsDigest
					},
					{
						module: srcModuleOf(e.listsModuleJs),
						js: sha256(encoder.encode(listsText)).toHex(),
						dts: dtsDigest
					}
				],
				Order.mapInput(Order.String, (x: { readonly module: string }) => x.module)
			)
			modulesByRoot.set(e.root, modEntries)
		} else {
			files.push(`admin/${e.root}.ts`, e.storedModuleJs, e.listsModuleJs)
		}
	}

	if (withBuildReports) {
		const engineId = Str.repeat(64)("0")
		const project = yield* Effect.orDie(loadProject(`${dir}/grizzle.config.ts`))
		const preInsts = yield* Effect.orDie(readyInstallationsOf(project))
		for (const inst of preInsts) {
			const headFolder = Arr.last(inst.folders)
			if (Option.isNone(headFolder)) {
				continue
			}
			const headPath = `${dir}/migrations/${inst.root}/${headFolder.value}/snapshot.json`
			const headText = yield* fs.readFileString(headPath)
			const descParsed = readCanonical(inst.descriptionText)
			const headParsed = readCanonical(headText)
			if (
				descParsed.kind === "read" &&
				headParsed.kind === "read" &&
				Predicate.isObject(headParsed.value)
			) {
				yield* fs.writeFileString(
					headPath,
					textOf({ ...headParsed.value, description: descParsed.value })
				)
			}
		}
		const installations = yield* Effect.orDie(readyInstallationsOf(project))
		const expectedBundle = bundleDigest(
			engineId,
			Arr.map(installations, (inst) => ({
				root: inst.root,
				planAdvice: project.planAdvice,
				installer: project.installer,
				descriptionText: inst.descriptionText,
				emitText: inst.emitText,
				historyText: inst.historyText
			}))
		)
		for (const e of entries) {
			const adminBytes = yield* fs.readFile(`${dir}/admin/${e.root}.ts`)
			yield* fs.makeDirectory(`${dir}/reports/${e.root}`, { recursive: true })
			yield* fs.writeFileString(
				`${dir}/reports/${e.root}/build.json`,
				`${textOf({
					admin: sha256(adminBytes).toHex(),
					bundle: expectedBundle,
					clients: [],
					documents: [],
					engine: engineId,
					format: "grizzle.build",
					modules: modulesByRoot.get(e.root) ?? [],
					publications: { kind: "none" },
					root: e.root,
					version: 1
				})}\n`
			)
		}
	}
	const manifest = `${textOf({ files: Arr.sort(files, Order.String), format: "grizzle.generated", version: 1 })}\n`
	yield* fs.writeFileString(`${dir}/grizzle.generated.json`, manifest)
})

/**
 * Runs `packages/cli/src/main.ts` (`runCli`) from `treeRoot` with a placeholder engine / absent engine identity so
 * commands that do not invoke `grizzle-compile` (`ready`, `migrate cross` refusing before compile) run directly
 * against mutant trees without reading gitignored `packages/engine/targets/`.
 */
const runCliNoEngine = (
	treeRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	user: string,
	legacyTransport: boolean
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const engineDecl = legacyTransport
				? `const engineSource = Effect.succeed({ executable: "/bin/true", args: [] })`
				: `const engineSource = {
	engine: Effect.succeed({
		executable: "/bin/true",
		args: [],
		exchange: () => Effect.die("unexpected engine exchange")
	}),
	identity: Effect.succeed({ kind: "absent" })
}`
			const code = `
import { NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { runCli } from ${JSON.stringify(`file://${treeRoot}/packages/cli/src/main.ts`)}
${engineDecl}
const status = await Effect.runPromise(runCli(${JSON.stringify(argv)}, ${JSON.stringify(dir)}, engineSource).pipe(Effect.provide(NodeServices.layer)))
process.exit(status)
`
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", code], {
					cwd: treeRoot,
					extendEnv: false,
					env: {
						PGHOST: member.socket,
						PGPORT: String(member.port),
						PGUSER: user,
						PGDATABASE: database
					},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

const runCrossDirect = (
	treeRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string,
	legacyTransport: boolean
) => runCliNoEngine(treeRoot, dir, argv, member, database, bootstrapSuperuser(), legacyTransport)

const shopTillMemberHex = "362910a07368e06916bc6f5808264e529fb717a08afd5d3bded4556c3eff3dc0"

/**
 * Materializes a self-contained v1 Shop installation (from `27be2d49bd`'s committed `shop.ddl.sql`, retargeted to
 * `root`) plus v3 and v4 admin texts, without spawning `grizzle-compile`.
 */
const writeShopV1Project = Effect.fn("writeShopV1Project")(function* (
	checkoutRoot: string,
	baseTree: string,
	dir: string,
	root: string
) {
	const fs = yield* FileSystem.FileSystem
	const internalsName = `__grizzle__${root}`
	const loginName = `l__${root}__till`
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	yield* fs.writeFileString(
		`${dir}/shop.schema.ts`,
		`import * as g from "@bjornpagen/grizzle/schema"
export const Sku = g.refinement("Sku", g.str.bytes(32))
export const Product = g.relation("Product", { name: g.str.bytes(120), sku: Sku }, (p) => [p.sku])
export const ${root} = g.schema("${root}", [Product], [])
export const products = g.query("products", ${root}).scans(Product).rule((r) => {
	const { p } = r.vars({ p: Product })
	return r.atom(Product, { name: p.name, sku: p.sku }).project({ name: p.name, sku: p.sku })
})
export const clerk = g.principal("clerk", ${root}, [], [products], [], [], [], [g.policy(Product, g.allTuples)], [], [])
export const till = g.loginRole("till", ${root}, [clerk], 10, 1000)
`
	)
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		`import type * as gConfig from "@bjornpagen/grizzle"
export default {
	modules: ["shop.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`
	)
	yield* fs.makeDirectory(`${dir}/admin`, { recursive: true })
	const rawHistV1 = yield* fs.readFileString(`${baseTree}/test/fixtures/apply/history.json`)
	const v1Hist = Str.replaceAll(
		"TimebackStored",
		root
	)(Str.replaceAll("TimebackLists", root)(rawHistV1))
	const v3AdminText = `export const admin = { format: "grizzle.admin", version: 3, root: "${root}", internals: "${internalsName}", position: 0, history: ${v1Hist} }\n`
	const rawHistV2 = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	const v2Hist = Str.replaceAll(
		"TimebackStored",
		root
	)(Str.replaceAll("TimebackLists", root)(rawHistV2))
	const v4AdminText = `export const admin = { format: "grizzle.admin", version: 4, root: "${root}", internals: "${internalsName}", position: 0, history: ${v2Hist} }\n`
	yield* writeAdminWithBuildReport(dir, root, v3AdminText)

	const initDir = `${dir}/migrations/${root}/1_init`
	yield* fs.makeDirectory(initDir, { recursive: true })
	const ddlRaw = yield* fs.readFileString(
		`${baseTree}/compiler/test/lower/golden/shop/shop.ddl.sql`
	)
	const ddlLines = Arr.filter(
		Arr.map(Str.split("\n")(ddlRaw), (l) => Str.trim(l)),
		Str.isNonEmpty
	)
	for (let i = 0; i < ddlLines.length; i += 1) {
		const stmt = Str.replaceAll("Shop", root)(ddlLines[i] ?? "")
		yield* fs.writeFileString(`${initDir}/${Str.padStart(3, "0")(String(i + 1))}.sql`, `${stmt}\n`)
	}
	const baseSnapRaw = yield* fs.readFileString(`${baseTree}/test/fixtures/apply/a/snapshot.json`)
	const baseSnapParsed = readCanonical(Str.replaceAll("TimebackLists", root)(baseSnapRaw))
	const baseDesc =
		baseSnapParsed.kind === "read" &&
		Predicate.isObject(baseSnapParsed.value) &&
		Predicate.hasProperty(baseSnapParsed.value, "description")
			? baseSnapParsed.value.description
			: assert.fail("expected base snapshot description")
	const baseInstObj =
		baseSnapParsed.kind === "read" &&
		Predicate.isObject(baseSnapParsed.value) &&
		Predicate.hasProperty(baseSnapParsed.value, "objects") &&
		Arr.isArray(baseSnapParsed.value.objects)
			? Arr.findFirst(
					baseSnapParsed.value.objects,
					(o) =>
						Predicate.isObject(o) &&
						Predicate.hasProperty(o, "kind") &&
						o.kind === "table" &&
						Predicate.hasProperty(o, "key") &&
						Predicate.isObject(o.key) &&
						Predicate.hasProperty(o.key, "parts") &&
						Arr.isArray(o.key.parts) &&
						o.key.parts[0] === internalsName &&
						o.key.parts[1] === "installation"
				)
			: Option.none()
	const instObj = Option.getOrElse(baseInstObj, () =>
		assert.fail("expected v1 installation table object in base snapshot")
	)
	const cid = contractId([{ login: loginName, member: Uint8Array.fromHex(shopTillMemberHex) }])
	const snapText = textOf({
		accepted: [{ id: cid, members: [{ login: loginName, member: shopTillMemberHex }] }],
		adviceMode: "off",
		codebook: [],
		description: baseDesc,
		format: "grizzle.snapshot",
		generation: { contract: cid, ordinal: 0 },
		objects: [
			{
				deps: [],
				drop: `DROP SCHEMA "${root}"`,
				key: { class: "schema", parts: [root] },
				kind: "schema",
				naming: "author",
				owner: { kind: "own" },
				parts: { kind: "none" },
				statements: [`CREATE SCHEMA "${root}"`]
			},
			instObj
		],
		root,
		version: 5,
		window: { kind: "initial" }
	})
	yield* fs.writeFileString(`${initDir}/snapshot.json`, snapText)
	return { v3AdminText, v4AdminText, loginName, internalsName }
})

/** Upgrades `dir/admin/<root>.ts` from v3 (27be2d49bd) to v4 (current checkout) keeping the committed folders on disk. */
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

type ParsedSnap = ReturnType<typeof parseSnapshot>

const writeSyntheticFolder = Effect.fn("writeSyntheticFolder")(function* (
	folders: string,
	folderName: string,
	ordinal: number,
	snapBase: ParsedSnap,
	accepted: ReadonlyArray<unknown>,
	window: { readonly kind: "alone"; readonly why: "same" } | { readonly kind: "adjacent" },
	files: ReadonlyArray<readonly [string, string]>
) {
	const fs = yield* FileSystem.FileSystem
	const dir = `${folders}/${folderName}`
	yield* fs.makeDirectory(dir, { recursive: true })
	yield* fs.writeFileString(
		`${dir}/snapshot.json`,
		textOf({
			...snapBase.snapshot,
			generation: { ordinal, contract: snapBase.serving },
			accepted,
			window
		})
	)
	for (const [name, sql] of files) {
		yield* fs.writeFileString(`${dir}/${name}`, sql)
	}
})

type FuzzSituation =
	| "adviceOff"
	| "adviceOn"
	| "withExtraDbaObjects"
	| "multiGeneration"
	| "withLiveLease"
	| "managedAdministrator"

interface FormatFuzzCase {
	readonly adviceMode: "Off" | "On"
	readonly extraDbaObjects: boolean
	readonly generationCount: 1 | 2
	readonly withLease: boolean
	readonly managedAdmin: boolean
	readonly rowCount: number
	readonly seedBase: number
}

/**
 * Property 1 (Fuzzer): a v1 database installed by real `27be2d49bd` with generated rows, advice mode, generations,
 * optional live lease, optional extra DBA objects, and bootstrapSuperuser or managedAdministrator, migrated v1 -> v2,
 * equals a fresh v2 database with the same data on the FULL oracle (`pg_attrdef`, `atthasmissing`, `pg_type`,
 * `pg_constraint`, `pg_get_functiondef`, `aclexplode`, sorted rows) AND keeps `installation` & `generation`
 * `relfilenode`s unchanged.
 */
export const v1ToV2FormatMigrationEqualsFreshV2OnFullOracle = property.explore(
	(source): FormatFuzzCase => ({
		adviceMode: source.draw(element(["Off", "On"] as const)),
		extraDbaObjects: source.draw(boolean),
		generationCount: source.draw(element([1, 2] as const)),
		withLease: source.draw(boolean),
		managedAdmin: source.draw(boolean),
		rowCount: source.draw(int(1, 3)),
		seedBase: source.draw(int(10, 900))
	}),
	{
		needs: {
			dbMig: Database.fresh(empty),
			dbFresh: Database.fresh(empty),
			checkout: Checkout.dir
		},
		situations: [
			"adviceOff",
			"adviceOn",
			"withExtraDbaObjects",
			"multiGeneration",
			"withLiveLease",
			"managedAdministrator"
		] satisfies ReadonlyArray<Reached<FuzzSituation>>,
		check:
			({ dbMig, dbFresh, checkout }, c: Case<FuzzSituation>) =>
			(tc) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const migDb = yield* dbMig
						const freshDb = yield* dbFresh
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("FmtFuzz", migDb.name)
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`
						const installerRole = `inst_${Str.toLowerCase(root)}`

						c.note(tc.adviceMode === "Off" ? "adviceOff" : "adviceOn")
						if (tc.extraDbaObjects) {
							c.note("withExtraDbaObjects")
						}
						if (tc.generationCount === 2) {
							c.note("multiGeneration")
						}
						if (tc.withLease) {
							c.note("withLiveLease")
						}
						if (tc.managedAdmin) {
							c.note("managedAdministrator")
						}

						yield* resetDatabase(migDb.member, migDb.name, [root])
						yield* resetDatabase(freshDb.member, freshDb.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.gen(function* () {
								if (tc.managedAdmin) {
									yield* Effect.ignore(
										rows(
											migDb.member,
											migDb.name,
											managedInstallerCleanDb(migDb.name, installerRole)
										)
									)
									yield* Effect.ignore(
										rows(
											freshDb.member,
											freshDb.name,
											managedInstallerCleanDb(freshDb.name, installerRole)
										)
									)
									yield* Effect.ignore(
										rows(migDb.member, migDb.name, managedInstallerDropRole(installerRole))
									)
								}
								yield* Effect.ignore(resetDatabase(migDb.member, migDb.name, [root]))
								yield* Effect.ignore(resetDatabase(freshDb.member, freshDb.name, [root]))
							})
						)

						const seedSqls = (extraDba: boolean): ReadonlyArray<string> => {
							const out: Array<string> = []
							for (let i = 0; i < tc.rowCount; i += 1) {
								const ext = `png${String(i)}`
								const hash = Str.padStart(64, "a")(String(tc.seedBase + i))
								out.push(
									`INSERT INTO "TimebackStored"."MediaFile" ("extension", "mediaDigest") VALUES ('${ext}', decode('${hash}', 'hex'))`
								)
							}
							if (extraDba) {
								out.push(
									`CREATE INDEX "dba_extra_media_idx" ON "TimebackStored"."MediaFile" ("extension")`,
									`CREATE VIEW "TimebackStored"."dba_extra_media_v" AS SELECT "mediaDigest", "extension" FROM "TimebackStored"."MediaFile"`
								)
							}
							return out
						}

						const runSideMigrate = (
							treeRoot: string,
							dir: string,
							member: PgMember,
							dbName: string,
							asManaged: boolean
						) =>
							asManaged
								? runBinDirectAs(
										treeRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										member,
										dbName,
										installerRole,
										"pw"
									)
								: runBinDirect(
										treeRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										member,
										dbName
									)

						const setupSide = (
							treeRoot: string,
							member: PgMember,
							dbName: string,
							version: 3 | 4
						) =>
							Effect.gen(function* () {
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: `grizzle-fmt-v${String(version)}-`
								})
								const proj = yield* qtiProjectForRootWithFormat(
									treeRoot,
									treeRoot,
									checkoutRoot,
									dir,
									root,
									version
								)
								if (tc.managedAdmin) {
									yield* rows(member, dbName, managedInstallerCleanDb(dbName, installerRole))
									yield* rows(member, dbName, managedInstallerDropRole(installerRole))
									for (const sql of managedInstallerSetup(dbName, installerRole)) {
										yield* rows(member, dbName, sql)
									}
									const cfg = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
									yield* fs.writeFileString(
										`${dir}/grizzle.config.ts`,
										Str.replace('"bootstrapSuperuser"', '"managedAdministrator"')(cfg)
									)
								}
								if (tc.adviceMode === "On") {
									const initDir = `${proj.folders}/1_init`
									const initSnap = yield* fs.readFileString(`${initDir}/snapshot.json`)
									yield* fs.writeFileString(
										`${initDir}/snapshot.json`,
										Str.replace('"adviceMode":"off"', '"adviceMode":"on"')(initSnap)
									)
									for (const f of yield* fs.readDirectory(initDir)) {
										if (!Str.endsWith(".sql")(f)) {
											continue
										}
										const sql = yield* fs.readFileString(`${initDir}/${f}`)
										if (
											Str.includes(`CREATE FUNCTION ${internals}.`)(sql) &&
											Str.includes("SECURITY DEFINER")(sql) &&
											!Str.includes("pg_plan_advice.advice")(sql)
										) {
											yield* fs.writeFileString(
												`${initDir}/${f}`,
												Str.replace(
													"SET plan_cache_mode = force_generic_plan ",
													"SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' "
												)(sql)
											)
										}
									}
									const cfgAdvice = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
									yield* fs.writeFileString(
										`${dir}/grizzle.config.ts`,
										Str.replace('planAdvice: "off"', 'planAdvice: "on"')(cfgAdvice)
									)
								}
								if (tc.generationCount === 2) {
									const bothOwn = Arr.sort(
										[proj.aSnap.own, proj.bSnap.own],
										Order.mapInput(Order.String, (e) =>
											Predicate.isObject(e) &&
											Predicate.hasProperty(e, "id") &&
											typeof e.id === "string"
												? e.id
												: ""
										)
									)
									const bSnapForAdvice =
										tc.adviceMode === "On"
											? parseSnapshot(
													Str.replace(
														'"adviceMode":"off"',
														'"adviceMode":"on"'
													)(textOf(proj.bSnap.snapshot))
												)
											: proj.bSnap
									yield* writeSyntheticFolder(
										proj.folders,
										"2_b",
										1,
										bSnapForAdvice,
										bothOwn,
										{ kind: "adjacent" },
										[["0001.sql", "SELECT 1;\n"]]
									)
								}
								const ran = yield* runSideMigrate(treeRoot, dir, member, dbName, tc.managedAdmin)
								assert.equal(
									ran.status,
									0,
									`v${String(version)} install failed: ${Arr.join(ran.lines, "; ")}`
								)
								for (const sql of seedSqls(tc.extraDbaObjects)) {
									yield* rows(member, dbName, sql)
								}
								if (tc.withLease) {
									const memberHex = Str.repeat(64)("4")
									yield* rows(
										member,
										dbName,
										`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-carry', '${proj.reader}', decode('${memberHex}', 'hex'))`
									)
								}
								return { dir, proj }
							})

						const migSide = yield* setupSide(baseTree, migDb.member, migDb.name, 3)

						const userBefore = yield* fullV2Oracle(
							migDb.member,
							migDb.name,
							["TimebackStored", root],
							internalsName
						)
						const v1HistoryBefore = {
							generations: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT ordinal::text || '|' || folder || '|' || encode(contract, 'hex') FROM ${internals}.generation ORDER BY ordinal`
							),
							receipts: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT ordinal::text || '|' || folder || '|' || file || '|' || encode(digest, 'hex') FROM ${internals}.migration_history ORDER BY ordinal`
							),
							accepted: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
							),
							members: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT encode(contract, 'hex') || '|' || login || '|' || encode(member, 'hex') FROM ${internals}.contract_member ORDER BY 1`
							)
						}

						const rfnBefore = yield* rows(
							migDb.member,
							migDb.name,
							`SELECT c.relname || ':' || c.relfilenode::text
							FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
							WHERE n.nspname = '${internalsName}' AND c.relname IN ('installation', 'generation')
							ORDER BY c.relname`
						)

						yield* swapAdminToV4(checkoutRoot, migSide.dir, root)
						const upgraded = yield* runSideMigrate(
							checkoutRoot,
							migSide.dir,
							migDb.member,
							migDb.name,
							tc.managedAdmin
						)
						assert.equal(
							upgraded.status,
							0,
							`v1 -> v2 upgrade failed (advice=${tc.adviceMode}): ${Arr.join(upgraded.lines, "; ")}`
						)

						const rfnAfter = yield* rows(
							migDb.member,
							migDb.name,
							`SELECT c.relname || ':' || c.relfilenode::text
							FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
							WHERE n.nspname = '${internalsName}' AND c.relname IN ('installation', 'generation')
							ORDER BY c.relname`
						)
						assert.deepEqual(
							rfnAfter,
							rfnBefore,
							"v1 -> v2 format migration must NOT rewrite installation or generation (relfilenode unchanged)"
						)

						const userAfter = yield* fullV2Oracle(
							migDb.member,
							migDb.name,
							["TimebackStored", root],
							internalsName
						)
						assert.deepEqual(
							userAfter,
							userBefore,
							"v1 -> v2 format migration must leave all user catalog objects, ACLs, DBA extras, and rows byte-identical"
						)
						const v2HistoryAfter = {
							generations: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT generation_ordinal::text || '|' || folder || '|' || encode(contract, 'hex') FROM ${internals}.generation ORDER BY generation_ordinal`
							),
							receipts: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT ordinal::text || '|' || folder || '|' || file || '|' || encode(digest, 'hex') FROM ${internals}.migration_history ORDER BY ordinal`
							),
							accepted: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
							),
							members: yield* rows(
								migDb.member,
								migDb.name,
								`SELECT encode(contract, 'hex') || '|' || login || '|' || encode(member, 'hex') FROM ${internals}.contract_member ORDER BY 1`
							)
						}
						assert.deepEqual(
							v2HistoryAfter,
							v1HistoryBefore,
							"v1 -> v2 must preserve generation, migration_history, accepted_contract, and contract_member rows verbatim"
						)

						const cleanupMig = Effect.gen(function* () {
							if (tc.managedAdmin) {
								yield* rows(
									migDb.member,
									migDb.name,
									managedInstallerCleanDb(migDb.name, installerRole)
								)
								yield* rows(migDb.member, migDb.name, managedInstallerDropRole(installerRole))
							}
							yield* resetDatabase(migDb.member, migDb.name, [root])
						})

						const migOracle = yield* adminInternalsOracle(migDb.member, migDb.name, internalsName)
						if (tc.adviceMode === "On") {
							const onDef = yield* rows(
								migDb.member,
								migDb.name,
								`SELECT pg_catalog.pg_get_functiondef('${internals}.fence(bytea)'::pg_catalog.regprocedure)`
							)
							assert.ok(
								Str.includes("pg_plan_advice.advice")(onDef[0] ?? ""),
								`advice_mode = On must select functionsOn proconfig during v1 -> v2, got: ${onDef[0] ?? ""}`
							)
						}
						yield* cleanupMig
						yield* setupSide(checkoutRoot, freshDb.member, freshDb.name, 4)
						const freshOracle = yield* adminInternalsOracle(
							freshDb.member,
							freshDb.name,
							internalsName
						)
						assert.deepEqual(
							migOracle,
							freshOracle,
							`migrated v1 internals (advice=${tc.adviceMode}) must equal fresh v2 internals byte-for-byte on full PG19 oracle`
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "migrated v1 database vs fresh v2 database on full PG19 catalog, ACL, pg_attrdef, atthasmissing, functiondef, and sorted-row oracle"
		},
		kept: [],
		kills: [
			{
				file: "packages/cli/src/format-migration.ts",
				original: '...(lockedAdvice === "On" ? u.functionsOn : u.functionsOff),',
				replacement: "...u.functionsOff,",
				why: "Ignoring advice_mode during v1 -> v2 leaves AdviceOn installations with AdviceOff function proconfig."
			}
		]
	}
)

const runtimeModes = ["oldMain27be2d49bd", "oldMainLatest", "newV2"] as const
type RuntimeMode = (typeof runtimeModes)[number]

/**
 * Property 2 (Items 5, 6 & 7): live gated calls AND booting pools running cold handshakes outside `call_gate` suffer
 * zero errors and zero `GZ001` across the v1 -> v2 cutover and after commit, on BOTH real old runtimes
 * (`27be2d49bd` and latest `main` `f278d92378`) AND the new v2 runtime — with a hard `pg_locks` observation proving
 * both a warm gated call (`accepted_contract`) and a cold booting handshake (`binding_lease`) were genuinely in
 * flight and queued on TX 1's `ACCESS EXCLUSIVE` lock when the cutover committed.
 */
export const liveTrafficAndBootingHandshakesSurviveCutoverOnOldAndNewRuntime = property.exhaust(
	finite((source) => source.draw(element(runtimeModes))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...runtimeModes] satisfies ReadonlyArray<Reached<RuntimeMode>>,
		check:
			({ db, checkout }, c: Case<RuntimeMode>) =>
			(runtimeMode) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(runtimeMode)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const latestMainTree =
							runtimeMode === "oldMainLatest"
								? yield* extractBaseMainTreeAt(checkoutRoot, latestMainCommitPin)
								: baseTree
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
						const root = rootForDb("Cutover", target.name)
						const internalsName = `__grizzle__${root}`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-cutover-${runtimeMode}-`
						})
						const shopProj = yield* writeShopV1Project(checkoutRoot, baseTree, dir, root)
						const initRan = yield* runBinDirect(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name
						)
						assert.equal(initRan.status, 0, `v1 init failed: ${Arr.join(initRan.lines, "; ")}`)
						yield* writeAdminWithBuildReport(dir, root, shopProj.v4AdminText)

						yield* rows(
							target.member,
							target.name,
							`INSERT INTO "${root}"."Product" ("name", "sku") VALUES ('cutover-live', 'sku-1')`
						)

						const runImportPath =
							runtimeMode === "oldMain27be2d49bd"
								? `${baseTree}/packages/run/src/index.ts`
								: runtimeMode === "oldMainLatest"
									? `${latestMainTree}/packages/run/src/index.ts`
									: `${checkoutRoot}/packages/run/src/index.ts`
						const generatedRaw = yield* fs.readFileString(
							`${checkoutRoot}/compiler/test/lower/golden/shop/shop.schema.g.ts`
						)
						const rewrittenBinding = Str.replaceAll(
							"slaMillis: 1000",
							"slaMillis: 600000"
						)(
							Str.replaceAll(
								"@bjornpagen/grizzle/run",
								`file://${runImportPath}`
							)(Str.replaceAll("Shop", root)(generatedRaw))
						)
						yield* fs.writeFileString(`${dir}/binding.ts`, rewrittenBinding)

						const readyFile = `${dir}/before-ready.txt`
						const upgradedFile = `${dir}/upgraded.txt`
						const stopFile = `${dir}/stop.txt`
						const afterReadyFile = `${dir}/after-ready.txt`
						const tx1PausedFile = `${dir}/tx1-paused.txt`
						const tx2PausedFile = `${dir}/tx2-paused.txt`

						const workerScript = `
import { existsSync, watch, writeFileSync } from "node:fs"
import { Effect, Fiber, Logger } from "effect"
import * as R from "file://${runImportPath}"
import { products, till } from "./binding.ts"

const reach = {
	tag: "Socket",
	directory: ${JSON.stringify(target.member.socket)},
	port: ${String(target.member.port)},
	database: ${JSON.stringify(target.name)}
}
const credential = { tag: "Peer" }
const role = R.principal(till.roles.clerk, {})

const makeLayer = (dep) => R.NodeDb.layer({
	login: till,
	deploymentId: dep,
	reach,
	credential,
	host: { tag: "LongLived" }
})

const runOne = (layer) =>
	R.read(products, {}, role).pipe(
		R.Deadline.within("600 seconds"),
		Effect.provide(layer),
		Effect.provide(Logger.layer([]))
	)

const main = Effect.gen(function* () {
	const warmLayer = makeLayer("warm-cutover")
	let callsBefore = 0
	let callsAfter = 0
	let handshakesBefore = 0
	let handshakesAfter = 0
	const errors = []

	const checkSignals = () => {
		if (errors.length >= 2) {
			if (!existsSync(${JSON.stringify(readyFile)})) {
				writeFileSync(${JSON.stringify(readyFile)}, "err")
			}
			if (!existsSync(${JSON.stringify(afterReadyFile)})) {
				writeFileSync(${JSON.stringify(afterReadyFile)}, "err")
			}
			return true
		}
		if (callsBefore >= 3 && handshakesBefore >= 2 && !existsSync(${JSON.stringify(readyFile)})) {
			writeFileSync(${JSON.stringify(readyFile)}, "ok")
		}
		if (callsAfter >= 3 && handshakesAfter >= 2 && !existsSync(${JSON.stringify(afterReadyFile)})) {
			writeFileSync(${JSON.stringify(afterReadyFile)}, "ok")
		}
		return false
	}

	const txColdPromises = []
	const triggeredCold = new Set()
	const maybeSpawnPausedCold = (triggerFile, dep) => {
		if (triggeredCold.has(dep) || !existsSync(triggerFile)) {
			return
		}
		triggeredCold.add(dep)
		txColdPromises.push(
			Effect.runPromise(
				Effect.result(runOne(makeLayer(dep))).pipe(
					Effect.tap((outcome) =>
						Effect.sync(() => {
							if (outcome._tag === "Failure") {
								errors.push({ after: existsSync(${JSON.stringify(upgradedFile)}), err: JSON.stringify(outcome.failure), kind: dep })
							} else if (outcome.success.length !== 1) {
								errors.push({ after: existsSync(${JSON.stringify(upgradedFile)}), count: outcome.success.length, kind: dep + "-rows" })
							} else {
								handshakesAfter += 1
							}
							checkSignals()
						})
					)
				)
			)
		)
	}
	const watcher = watch(${JSON.stringify(dir)}, () => {
		maybeSpawnPausedCold(${JSON.stringify(tx1PausedFile)}, "cold-during-tx1")
		maybeSpawnPausedCold(${JSON.stringify(tx2PausedFile)}, "cold-during-tx2")
	})
	maybeSpawnPausedCold(${JSON.stringify(tx1PausedFile)}, "cold-during-tx1")
	maybeSpawnPausedCold(${JSON.stringify(tx2PausedFile)}, "cold-during-tx2")

	const warmFiber = yield* Effect.forkChild(
		Effect.gen(function* () {
			const warmCall = () => R.read(products, {}, role).pipe(R.Deadline.within("600 seconds"))
			while (!existsSync(${JSON.stringify(stopFile)})) {
				const after = existsSync(${JSON.stringify(upgradedFile)})
				const warmOutcome = yield* Effect.result(warmCall())
				if (warmOutcome._tag === "Failure") {
					errors.push({ after, err: JSON.stringify(warmOutcome.failure), kind: "warm" })
				} else if (warmOutcome.success.length !== 1) {
					errors.push({ after, count: warmOutcome.success.length, kind: "warm-rows" })
				} else {
					if (after) { callsAfter += 1 } else { callsBefore += 1 }
				}
				if (checkSignals()) {
					break
				}
			}
		}).pipe(Effect.provide(warmLayer), Effect.provide(Logger.layer([])))
	)

	const coldFiber = yield* Effect.forkChild(
		Effect.gen(function* () {
			let iter = 0
			while (!existsSync(${JSON.stringify(stopFile)})) {
				iter += 1
				const after = existsSync(${JSON.stringify(upgradedFile)})
				const coldOutcome = yield* Effect.result(runOne(makeLayer("cold-" + String(iter))))
				if (coldOutcome._tag === "Failure") {
					errors.push({ after, err: JSON.stringify(coldOutcome.failure), kind: "cold" })
				} else if (coldOutcome.success.length !== 1) {
					errors.push({ after, count: coldOutcome.success.length, kind: "cold-rows" })
				} else {
					if (after) { handshakesAfter += 1 } else { handshakesBefore += 1 }
				}
				if (checkSignals()) {
					break
				}
			}
		})
	)

	yield* Fiber.await(warmFiber)
	yield* Fiber.await(coldFiber)
	watcher.close()
	yield* Effect.promise(() => Promise.all(txColdPromises))
	console.log(JSON.stringify({ callsAfter, callsBefore, errors, handshakesAfter, handshakesBefore }))
})

Effect.runPromise(main).catch((e) => {
	console.error(String(e))
	process.exit(1)
})
`
						yield* fs.writeFileString(`${dir}/worker.mjs`, workerScript)

						const rfnBefore = yield* rows(
							target.member,
							target.name,
							`SELECT relfilenode::text FROM pg_catalog.pg_class WHERE oid = '"${internalsName}".installation'::pg_catalog.regclass`
						)

						let observedTx1QueuedWarm = false
						let observedTx1QueuedCold = false
						let observedTx2QueuedWarm = false
						let observedTx2QueuedCold = false

						const workerReport = yield* Effect.scoped(
							Effect.gen(function* () {
								const handle = yield* spawner.spawn(
									ChildProcess.make(process.execPath, [`${dir}/worker.mjs`], {
										cwd: dir,
										stdin: "ignore"
									})
								)
								const stdoutFiber = yield* Effect.forkChild(
									handle.stdout.pipe(Stream.decodeText, Stream.mkString)
								)
								const stderrFiber = yield* Effect.forkChild(
									handle.stderr.pipe(Stream.decodeText, Stream.mkString)
								)
								const workerState = { done: false }
								const exitFiber = yield* Effect.forkChild(
									handle.exitCode.pipe(
										Effect.ensuring(
											Effect.sync(() => {
												workerState.done = true
											})
										)
									)
								)

								const waitFileOrExit = (filePath: string) =>
									fs.exists(filePath).pipe(
										Effect.map((ok) =>
											ok || workerState.done ? Option.some(true as const) : Option.none()
										),
										awaitFact
									)

								yield* waitFileOrExit(readyFile)

								if (!workerState.done) {
									const obsConn = yield* pgClient(target.member, target.name)
									const runWith = Effect.runPromiseWith(yield* Effect.context())
									const waitForQueuedWarmAndCold = (
										onWarm: () => void,
										onCold: () => void,
										bothSeen: () => boolean
									) =>
										runWith(
											queryRows(
												obsConn,
												`SELECT c.relname || ':' || l.pid::text
												FROM pg_catalog.pg_locks l
												JOIN pg_catalog.pg_class c ON c.oid = l.relation
												JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
												JOIN pg_catalog.pg_stat_activity a ON a.pid = l.pid
												WHERE n.nspname = '${internalsName}'
													AND c.relname IN ('accepted_contract', 'binding_lease', 'installation')
													AND NOT l.granted
													AND a.usename = '${shopProj.loginName}'`
											).pipe(
												Effect.map((waitingRows) => {
													const pids = new Set<string>()
													for (const entry of waitingRows) {
														const [rel, pid = ""] = Str.split(":")(entry)
														if (pid !== "") {
															pids.add(pid)
														}
														if (rel === "accepted_contract") {
															onWarm()
														}
														if (rel === "binding_lease" || rel === "installation") {
															onCold()
														}
													}
													return (bothSeen() && pids.size >= 2) || workerState.done
														? Option.some(true as const)
														: Option.none()
												}),
												awaitFact
											)
										).then(() => undefined)
									const proxy = yield* pgWireProxy(
										target.member,
										{ kind: "fast" },
										{
											kind: "pauseOnQueries",
											hooks: [
												{
													matchSql: `CREATE DOMAIN "${internalsName}".digest32`,
													onMatched: () =>
														runWith(fs.writeFileString(tx1PausedFile, "1")).then(() =>
															waitForQueuedWarmAndCold(
																() => {
																	observedTx1QueuedWarm = true
																},
																() => {
																	observedTx1QueuedCold = true
																},
																() => observedTx1QueuedWarm && observedTx1QueuedCold
															)
														)
												},
												{
													matchSql: `DROP COLUMN state`,
													onMatched: () =>
														runWith(fs.writeFileString(tx2PausedFile, "1")).then(() =>
															waitForQueuedWarmAndCold(
																() => {
																	observedTx2QueuedWarm = true
																},
																() => {
																	observedTx2QueuedCold = true
																},
																() => observedTx2QueuedWarm && observedTx2QueuedCold
															)
														)
												}
											]
										}
									)
									const migrated = yield* runBinOverProxy(
										checkoutRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "600"],
										proxy.port,
										target.name
									)
									assert.equal(
										migrated.status,
										0,
										`v1 -> v2 across live ${runtimeMode} traffic failed: ${Arr.join(migrated.lines, "; ")}`
									)

									yield* fs.writeFileString(upgradedFile, "done")
									yield* waitFileOrExit(afterReadyFile)
									yield* fs.writeFileString(stopFile, "stop")
								}

								const [codeExit, stdout, stderr] = yield* Effect.all(
									[Fiber.await(exitFiber), Fiber.await(stdoutFiber), Fiber.await(stderrFiber)],
									{ concurrency: "unbounded" }
								)
								const code = codeExit._tag === "Success" ? Number(codeExit.value) : 1
								const stderrText = stderr._tag === "Success" ? stderr.value : String(stderr)
								assert.equal(code, 0, `${runtimeMode} traffic worker failed: stderr=${stderrText}`)
								return stdout._tag === "Success" ? stdout.value : ""
							})
						)

						assert.equal(
							observedTx1QueuedWarm,
							true,
							`${runtimeMode}: must observe a warm gated call genuinely queued in pg_locks on accepted_contract across TX 1`
						)
						assert.equal(
							observedTx1QueuedCold,
							true,
							`${runtimeMode}: must observe a cold booting handshake genuinely queued in pg_locks on binding_lease across TX 1`
						)
						assert.equal(
							observedTx2QueuedWarm,
							true,
							`${runtimeMode}: must observe a warm gated call genuinely queued in pg_locks across TX 2 DROP COLUMN state`
						)
						assert.equal(
							observedTx2QueuedCold,
							true,
							`${runtimeMode}: must observe a cold booting handshake genuinely queued in pg_locks across TX 2 DROP COLUMN state`
						)

						const rfnAfter = yield* rows(
							target.member,
							target.name,
							`SELECT relfilenode::text FROM pg_catalog.pg_class WHERE oid = '"${internalsName}".installation'::pg_catalog.regclass`
						)
						assert.deepEqual(
							rfnAfter,
							rfnBefore,
							"installation relfilenode unchanged across cutover"
						)

						const parsedResult = readCanonical(Str.trim(workerReport))
						assert.equal(parsedResult.kind, "read", `worker report canonical JSON: ${workerReport}`)
						const parsed =
							parsedResult.kind === "read" && Predicate.isObject(parsedResult.value)
								? parsedResult.value
								: assert.fail(`worker report object: ${workerReport}`)
						const errors =
							Predicate.hasProperty(parsed, "errors") && Arr.isArray(parsed.errors)
								? parsed.errors
								: assert.fail("expected errors array")
						const callsAfter =
							Predicate.hasProperty(parsed, "callsAfter") && typeof parsed.callsAfter === "number"
								? parsed.callsAfter
								: 0
						const handshakesAfter =
							Predicate.hasProperty(parsed, "handshakesAfter") &&
							typeof parsed.handshakesAfter === "number"
								? parsed.handshakesAfter
								: 0
						assert.deepEqual(
							errors,
							[],
							`${runtimeMode} runtime must suffer ZERO errors across cutover & post-cutover: ${textOf(errors)}`
						)
						assert.ok(callsAfter >= 3, `${runtimeMode} executed post-cutover gated calls`)
						assert.ok(handshakesAfter >= 2, `${runtimeMode} executed post-cutover cold handshakes`)
					})
				),
		oracle: {
			kind: "specification",
			name: "zero-error in-flight gated calls and booting handshakes across v1 -> v2 cutover on 27be2d49bd, latest main (f278d92378), and v2 runtimes"
		},
		box: "27be2d49bd, latest main (f278d92378), and new v2 runtimes with concurrent warm gated calls + cold booting handshakes proven queued on TX 1 and TX 2 ACCESS EXCLUSIVE",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/format-migration.ts",
				original: '\t\t\t\t\t\t...(lockedAdvice === "On" ? u.functionsOn : u.functionsOff),',
				replacement: "\t\t\t\t\t\t...[],",
				why: "Dropping function replacement leaves fence/lease_binding reading removed installation.state so live runtimes fail post-cutover."
			}
		]
	}
)

const concurrencyScenarios = [
	"twoClisRacing",
	"callGateHeldRefusesGz0931",
	"killAtEveryStatementBoundary",
	"killBetweenTwoInstallations"
] as const
type ConcurrencyScenario = (typeof concurrencyScenarios)[number]

/**
 * Property 3 (Item 8 + bullets 3 & 4): two concurrent CLIs on v1 (never both migrating, never a raw PG error),
 * TCP kill at EVERY statement boundary of v1 -> v2 (DB is v1 whole or v2 whole, rerun finishes), and kill between
 * two installations in one database (`Alpha` v2, `Beta` v1 -> `ready`/`drain`/`cross` refuse `GZ0941` naming `Beta`
 * with 0 writes, rerun finishes `Beta`).
 */
export const formatMigrationConcurrencyKillBoundariesAndMultiInstallation = property.exhaust(
	finite((source) => source.draw(element(concurrencyScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...concurrencyScenarios] satisfies ReadonlyArray<Reached<ConcurrencyScenario>>,
		check:
			({ db, checkout }, c: Case<ConcurrencyScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem

						if (scenario === "twoClisRacing") {
							const root = rootForDb("RaceV2", target.name)
							const internalsName = `__grizzle__${root}`
							const internals = `"${internalsName}"`
							yield* resetDatabase(target.member, target.name, [root])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [root]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-race-v2-" })
							yield* qtiProjectForRootWithFormat(baseTree, baseTree, checkoutRoot, dir, root, 3)
							const initRan = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(initRan.status, 0, `v1 init: ${Arr.join(initRan.lines, "; ")}`)
							yield* swapAdminToV4(checkoutRoot, dir, root)

							const runWith = Effect.runPromiseWith(yield* Effect.context())
							let cli2OverlappedDuringCli1Tx1 = false
							const [r1, r2] = yield* Effect.scoped(
								Effect.gen(function* () {
									const proxy2 = yield* pgWireProxy(
										target.member,
										{ kind: "fast" },
										{ kind: "observe" }
									)
									const startCli2 = yield* Deferred.make<void>()
									const cli2Fiber = yield* Effect.forkScoped(
										Effect.gen(function* () {
											yield* Deferred.await(startCli2)
											return yield* runBinOverProxy(
												checkoutRoot,
												dir,
												["migrate", "grizzle.config.ts", "--lock-wait", "600"],
												proxy2.port,
												target.name
											)
										})
									)
									const proxy1 = yield* pgWireProxy(
										target.member,
										{ kind: "fast" },
										{
											kind: "pauseBeforeQuery",
											matchSql: `LOCK TABLE "${internalsName}".installation`,
											onMatched: () =>
												runWith(
													Effect.gen(function* () {
														yield* Deferred.succeed(startCli2, undefined)
														yield* Effect.sync(() => {
															const qs = proxy2.stats().queries
															const advIdx = Arr.findFirstIndex(
																qs,
																Str.includes("pg_try_advisory_xact_lock")
															)
															return Option.isSome(advIdx) &&
																Arr.some(Arr.drop(qs, advIdx.value + 1), Str.includes("ROLLBACK"))
																? Option.some(true as const)
																: Option.none()
														}).pipe(awaitFact)
														cli2OverlappedDuringCli1Tx1 = true
													})
												).then(() => undefined)
										}
									)
									const first = yield* runBinOverProxy(
										checkoutRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "600"],
										proxy1.port,
										target.name
									)
									yield* Deferred.succeed(startCli2, undefined)
									const second = yield* Fiber.join(cli2Fiber)
									return [first, second] as const
								})
							)
							assert.equal(
								cli2OverlappedDuringCli1Tx1,
								true,
								"CLI 2 must genuinely contend on pg_try_advisory_xact_lock while CLI 1 holds TX 1 locks"
							)
							const okExit = (r: {
								readonly status: number
								readonly lines: ReadonlyArray<string>
							}) => r.status === 0 || (r.status === 1 && Arr.some(r.lines, Str.includes("GZ0916")))
							assert.ok(
								okExit(r1),
								`CLI 1 unexpected result: ${String(r1.status)} ${Arr.join(r1.lines, "; ")}`
							)
							assert.ok(
								okExit(r2),
								`CLI 2 unexpected result: ${String(r2.status)} ${Arr.join(r2.lines, "; ")}`
							)
							assert.ok(
								r1.status === 0 && r2.status === 0,
								`both overlapping CLIs must converge cleanly: r1=${String(r1.status)} r2=${String(r2.status)}`
							)
							assert.ok(
								!Arr.some([...r1.lines, ...r2.lines], Str.includes("GZ0922")),
								"racing CLIs must NEVER hit a raw PostgreSQL error (GZ0922)"
							)
							const ver = yield* rows(
								target.member,
								target.name,
								`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${internals}.installation`
							)
							assert.deepEqual(ver, ["ready|2"])
							return
						}

						if (scenario === "callGateHeldRefusesGz0931") {
							const root = rootForDb("GateV2", target.name)
							const internals = `"__grizzle__${root}"`
							yield* resetDatabase(target.member, target.name, [root])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [root]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-gate-v2-" })
							yield* qtiProjectForRootWithFormat(baseTree, baseTree, checkoutRoot, dir, root, 3)
							const initRan = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(initRan.status, 0, `v1 init: ${Arr.join(initRan.lines, "; ")}`)
							yield* swapAdminToV4(checkoutRoot, dir, root)
							const gateProject = yield* Effect.orDie(loadProject(`${dir}/grizzle.config.ts`))
							const gateConn = {
								tag: "Explicit" as const,
								reach: {
									tag: "Socket" as const,
									directory: target.member.socket,
									port: target.member.port,
									database: target.name
								},
								role: bootstrapSuperuser(),
								credential: { tag: "Peer" as const }
							}

							const holder = yield* pgClient(target.member, target.name)
							yield* queryRows(holder, "BEGIN")
							yield* queryRows(holder, `LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`)
							const blocked = yield* migrate(
								gateProject,
								{ nanos: 1n },
								{ kind: "none" },
								{ kind: "all" }
							).pipe(Effect.provideService(AdminConnectionConfig, gateConn), Effect.result)
							yield* queryRows(holder, "ROLLBACK")
							assert.ok(Result.isFailure(blocked), "held call_gate must refuse format upgrade")
							if (Result.isFailure(blocked)) {
								assert.equal(
									blocked.failure.reason._tag,
									"RetirementBusy",
									`held call_gate must refuse RetirementBusy (GZ0931): ${blocked.failure.message}`
								)
								assert.ok(
									Str.includes("GZ0931")(blocked.failure.message),
									`held call_gate must refuse GZ0931: ${blocked.failure.message}`
								)
							}
							const stillV1 = yield* rows(
								target.member,
								target.name,
								`SELECT state || '|' || EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${root}' AND c.relname = 'installation' AND a.attname = 'internals_version' AND a.attnum > 0 AND NOT a.attisdropped)::text FROM ${internals}.installation`
							)
							assert.deepEqual(
								stillV1,
								["ready|false"],
								"refused format upgrade left DB untouched at v1 (0 Phase 1 writes)"
							)
							const afterRelease = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								afterRelease.status,
								0,
								`upgrade after release: ${Arr.join(afterRelease.lines, "; ")}`
							)
							return
						}

						if (scenario === "killAtEveryStatementBoundary") {
							const root = rootForDb("KillBnd", target.name)
							const internalsName = `__grizzle__${root}`
							yield* resetDatabase(target.member, target.name, [root])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [root]))
							)
							const v1Dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-kill-v1-" })
							const v4Dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-kill-v4-" })
							const shopV1Proj = yield* writeShopV1Project(checkoutRoot, baseTree, v1Dir, root)
							yield* writeAdminWithBuildReport(v1Dir, root, shopV1Proj.v3AdminText)
							const shopV4Proj = yield* writeShopV1Project(checkoutRoot, baseTree, v4Dir, root)
							yield* writeAdminWithBuildReport(v4Dir, root, shopV4Proj.v4AdminText)
							const v4Project = yield* Effect.orDie(loadProject(`${v4Dir}/grizzle.config.ts`))
							const directConn: AdminConnection = {
								tag: "Explicit",
								reach: {
									tag: "Socket",
									directory: target.member.socket,
									port: target.member.port,
									database: target.name
								},
								role: bootstrapSuperuser(),
								credential: { tag: "Peer" }
							}

							const runnerScriptPath = `${v1Dir}/v1-runner.mjs`
							yield* fs.writeFileString(
								runnerScriptPath,
								`import { createInterface } from "node:readline"
import { AdminTlsConfig } from "file://${baseTree}/packages/run/src/index.ts"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect } from "effect"
import { packagedEngine } from "file://${baseTree}/packages/cli/src/engine.ts"
import { runCli } from "file://${baseTree}/packages/cli/src/main.ts"
const rl = createInterface({ input: process.stdin })
for await (const line of rl) {
	if (line === "quit") {
		break
	}
	const status = await Effect.runPromise(
		runCli(
			["migrate", "grizzle.config.ts", "--lock-wait", "60"],
			process.cwd(),
			packagedEngine(process.platform, process.arch)
		).pipe(
			Effect.provideService(AdminTlsConfig, { tag: "Default" }),
			Effect.catch((detail) => Console.error(detail).pipe(Effect.as(1))),
			Effect.provide(NodeServices.layer)
		)
	)
	process.stdout.write("DONE:" + String(status) + "\\n")
}
`
							)
							const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
							const encoder = new TextEncoder()
							const runnerStdin = yield* Queue.unbounded<Uint8Array, Cause.Done>()
							const runnerOut = yield* Queue.unbounded<string>()
							const runnerHandle = yield* spawner.spawn(
								ChildProcess.make(process.execPath, [runnerScriptPath], {
									cwd: v1Dir,
									extendEnv: false,
									env: {
										PGHOST: target.member.socket,
										PGPORT: String(target.member.port),
										PGUSER: bootstrapSuperuser(),
										PGDATABASE: target.name
									},
									stdin: Stream.fromQueue(runnerStdin)
								})
							)
							yield* Effect.forkScoped(
								runnerHandle.stdout.pipe(
									Stream.decodeText,
									Stream.splitLines,
									Stream.runForEach((line) =>
										Str.startsWith("DONE:")(line) ? Queue.offer(runnerOut, line) : Effect.void
									)
								)
							)
							yield* Effect.addFinalizer(() =>
								Effect.ignore(
									Queue.offer(runnerStdin, encoder.encode("quit\n")).pipe(
										Effect.andThen(Queue.end(runnerStdin))
									)
								)
							)

							const setupV1 = Effect.gen(function* () {
								yield* resetDatabase(target.member, target.name, [root])
								yield* Queue.offer(runnerStdin, encoder.encode("go\n"))
								const doneLine = yield* Queue.take(runnerOut)
								assert.equal(doneLine, "DONE:0", `v1 init failed: ${doneLine}`)
							})

							yield* setupV1
							const observedStats = yield* Effect.scoped(
								Effect.gen(function* () {
									const sockDir = yield* fs.makeTempDirectoryScoped({
										prefix: "grizzle-kill-obs-sock-"
									})
									const proxy = yield* pgUnixWireProxy(
										target.member,
										sockDir,
										5432,
										{ kind: "fast" },
										{ kind: "observe" }
									)
									const ran = yield* migrate(
										v4Project,
										{ nanos: 60_000_000_000n },
										{ kind: "none" },
										{ kind: "all" }
									).pipe(
										Effect.provideService(AdminConnectionConfig, {
											tag: "Explicit",
											reach: {
												tag: "Socket",
												directory: sockDir,
												port: proxy.port,
												database: target.name
											},
											role: bootstrapSuperuser(),
											credential: { tag: "Peer" }
										}),
										Effect.exit
									)
									assert.ok(
										Exit.isSuccess(ran),
										`observe upgrade failed: ${Exit.isFailure(ran) ? String(ran.cause) : ""}`
									)
									return proxy.stats()
								})
							)
							const killSchemas = [root, internalsName]
							const cleanOracle = yield* fullV2Oracle(
								target.member,
								target.name,
								killSchemas,
								internalsName
							)
							const observedQueries = observedStats.queries
							const observedRts = observedStats.queryRoundTrips
							const startIdx = Arr.findFirstIndex(observedQueries, (q) =>
								Str.includes("pg_try_advisory_xact_lock")(q)
							)
							const start = Option.getOrElse(startIdx, () =>
								assert.fail("expected format upgrade TX 1")
							)
							const tx1Begin = Math.max(0, start - 2)
							const tx1AeLockOpt = Arr.findFirstIndex(Arr.drop(observedQueries, tx1Begin), (q) =>
								Str.includes("ACCESS EXCLUSIVE")(q)
							)
							const tx1AeLockIdx =
								tx1Begin +
								Option.getOrElse(tx1AeLockOpt, () => assert.fail("expected TX 1 ACCESS EXCLUSIVE"))
							const tx1CommitOpt = Arr.findFirstIndex(
								Arr.drop(observedQueries, tx1AeLockIdx),
								(q) => q === "COMMIT"
							)
							const tx1CommitIdx =
								tx1AeLockIdx +
								Option.getOrElse(tx1CommitOpt, () => assert.fail("expected TX 1 COMMIT"))

							const tx2BeginOpt = Arr.findFirstIndex(
								Arr.drop(observedQueries, tx1CommitIdx + 1),
								(q) => Str.startsWith("BEGIN")(q)
							)
							const tx2BeginIdx =
								tx1CommitIdx +
								1 +
								Option.getOrElse(tx2BeginOpt, () => assert.fail("expected TX 2 BEGIN"))
							const tx2AeLockOpt = Arr.findFirstIndex(Arr.drop(observedQueries, tx2BeginIdx), (q) =>
								Str.includes("ACCESS EXCLUSIVE")(q)
							)
							const tx2AeLockIdx =
								tx2BeginIdx +
								Option.getOrElse(tx2AeLockOpt, () => assert.fail("expected TX 2 ACCESS EXCLUSIVE"))
							const tx2CommitOpt = Arr.findFirstIndex(
								Arr.drop(observedQueries, tx2AeLockIdx),
								(q) => q === "COMMIT"
							)
							const tx2CommitIdx =
								tx2AeLockIdx +
								Option.getOrElse(tx2CommitOpt, () => assert.fail("expected TX 2 COMMIT"))

							const tx1AeStartRt = observedRts[tx1AeLockIdx] ?? 0
							const tx1DistinctAeRts = Arr.dedupe(
								Arr.take(Arr.drop(observedRts, tx1AeLockIdx), tx1CommitIdx - tx1AeLockIdx + 1)
							)
							assert.equal(
								tx1DistinctAeRts.length,
								2,
								`TX 1 ACCESS EXCLUSIVE window must hold exactly 2 pipelined RTTs (locks+recheck, upgrade+COMMIT), got ${String(tx1DistinctAeRts.length)} (RTs: ${Arr.join(Arr.map(tx1DistinctAeRts, String), ",")})`
							)
							const tx2DistinctAeRts = Arr.dedupe(
								Arr.take(Arr.drop(observedRts, tx2AeLockIdx), tx2CommitIdx - tx2AeLockIdx + 1)
							)
							assert.equal(
								tx2DistinctAeRts.length,
								2,
								`TX 2 ACCESS EXCLUSIVE window must hold exactly 2 pipelined RTTs (locks+recheck, DROP COLUMN+COMMIT), got ${String(tx2DistinctAeRts.length)} (RTs: ${Arr.join(Arr.map(tx2DistinctAeRts, String), ",")})`
							)
							const driftQueries = Arr.filterMap(
								Arr.take(Arr.drop(observedQueries, tx1Begin), tx1CommitIdx - tx1Begin + 1),
								(q, rel) =>
									Str.includes("pg_catalog.pg_namespace")(q) && Str.includes("ANY ($1::text[])")(q)
										? Result.succeed(observedRts[tx1Begin + rel] ?? 0)
										: Result.failVoid
							)
							assert.ok(
								driftQueries.length >= 1 && Arr.every(driftQueries, (rt) => rt < tx1AeStartRt),
								`applied-snapshot catalog drift check must run strictly BEFORE TX 1 ACCESS EXCLUSIVE (drift RTs=${Arr.join(Arr.map(driftQueries, String), ",")}, tx1AeStartRt=${String(tx1AeStartRt)})`
							)

							const cutIndices: Array<number> = []
							for (let absIdx = tx1Begin; absIdx <= tx2CommitIdx; absIdx += 1) {
								cutIndices.push(absIdx)
							}
							assert.ok(
								cutIndices.length >= 25,
								`expected >= 25 statement boundaries across TX 1 + barrier + TX 2, got ${String(cutIndices.length)}`
							)
							assert.ok(
								tx2CommitIdx - tx2BeginIdx >= 7,
								`expected TX 2 to have >= 8 statements (BEGIN, SET LOCAL, advisory, locks, detect, DROP COLUMN, COMMIT), got ${String(tx2CommitIdx - tx2BeginIdx + 1)}`
							)

							yield* setupV1
							let tx2CutsExecuted = 0
							let tx2CommitCutExecuted = false
							for (const absIdx of cutIndices) {
								const matchSql = observedQueries[absIdx] ?? ""
								if (absIdx >= tx2BeginIdx) {
									tx2CutsExecuted += 1
								}
								if (absIdx === tx2CommitIdx) {
									tx2CommitCutExecuted = true
								}
								const cutExit = yield* Effect.scoped(
									Effect.gen(function* () {
										const sockDir = yield* fs.makeTempDirectoryScoped({
											prefix: "grizzle-kill-cut-sock-"
										})
										const proxy = yield* pgUnixWireProxy(
											target.member,
											sockDir,
											5432,
											{ kind: "fast" },
											{ kind: "severOnQueryIndex", targetIndex: absIdx }
										)
										return yield* migrate(
											v4Project,
											{ nanos: 60_000_000_000n },
											{ kind: "none" },
											{ kind: "all" }
										).pipe(
											Effect.provideService(AdminConnectionConfig, {
												tag: "Explicit",
												reach: {
													tag: "Socket",
													directory: sockDir,
													port: proxy.port,
													database: target.name
												},
												role: bootstrapSuperuser(),
												credential: { tag: "Peer" }
											}),
											Effect.exit
										)
									})
								)
								assert.ok(
									Exit.isFailure(cutExit),
									`sever at index ${String(absIdx)} ("${Str.slice(0, 40)(matchSql)}") must fail client`
								)
								yield* waitNoOtherBackends(target.member, target.name)
								const stateCheck = yield* rows(
									target.member,
									target.name,
									`SELECT
										EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped)::text
										|| '|' ||
										EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'internals_version' AND a.attnum > 0 AND NOT a.attisdropped)::text`
								)
								if (absIdx < tx1CommitIdx) {
									assert.equal(
										stateCheck[0],
										"true|false",
										`cut BEFORE TX 1 COMMIT at index ${String(absIdx)} ("${Str.slice(0, 40)(matchSql)}") must leave DB strictly at v1 (true|false), got ${stateCheck[0]}`
									)
								} else if (absIdx === tx1CommitIdx) {
									assert.ok(
										stateCheck[0] === "true|false" || stateCheck[0] === "true|true",
										`cut AT TX 1 COMMIT at index ${String(absIdx)} must leave DB at v1 (true|false) or v2DrainingState (true|true), got ${stateCheck[0] ?? ""}`
									)
								} else if (absIdx < tx2CommitIdx) {
									assert.equal(
										stateCheck[0],
										"true|true",
										`cut AFTER TX 1 COMMIT and BEFORE TX 2 COMMIT at index ${String(absIdx)} ("${Str.slice(0, 40)(matchSql)}") must leave DB strictly in v2DrainingState (true|true), got ${stateCheck[0]}`
									)
								} else {
									assert.ok(
										stateCheck[0] === "true|true" || stateCheck[0] === "false|true",
										`cut AT TX 2 COMMIT at index ${String(absIdx)} must leave DB at v2DrainingState (true|true) or v2 (false|true), got ${stateCheck[0] ?? ""}`
									)
								}
								const rerunExit = yield* migrate(
									v4Project,
									{ nanos: 60_000_000_000n },
									{ kind: "none" },
									{ kind: "all" }
								).pipe(Effect.provideService(AdminConnectionConfig, directConn), Effect.exit)
								assert.ok(
									Exit.isSuccess(rerunExit),
									`rerun after cut at index ${String(absIdx)} ("${Str.slice(0, 40)(matchSql)}") failed: ${Exit.isFailure(rerunExit) ? String(rerunExit.cause) : ""}`
								)
								const rerunOracle = yield* fullV2Oracle(
									target.member,
									target.name,
									killSchemas,
									internalsName
								)
								assert.deepEqual(
									rerunOracle,
									cleanOracle,
									`rerun after cut at index ${String(absIdx)} ("${Str.slice(0, 40)(matchSql)}") must equal clean upgrade on full oracle`
								)
								if (absIdx < tx2CommitIdx) {
									yield* setupV1
								}
							}
							assert.ok(
								tx2CutsExecuted >= 8,
								`must cut every TX 2 statement, cut ${String(tx2CutsExecuted)}`
							)
							assert.equal(tx2CommitCutExecuted, true, "must individually cut TX 2 COMMIT")

							const pendingSnapRaw = yield* fs.readFileString(
								`${v4Dir}/migrations/${root}/1_init/snapshot.json`
							)
							const pendingSnap = parseSnapshot(pendingSnapRaw)
							const pendingSnap2 = snapWithObjects(pendingSnap, [
								...snapshotObjectsOf(pendingSnap),
								simpleTableSnapshotObj(root, "pending_cut_tbl")
							])
							yield* writeSyntheticFolder(
								`${v4Dir}/migrations/${root}`,
								"2_pending_v1",
								1,
								pendingSnap2,
								[pendingSnap.own],
								{ kind: "alone", why: "same" },
								[["001.sql", `${simpleTableSql(root, "pending_cut_tbl")};\n`]]
							)
							const v4WithPendingProject = yield* Effect.orDie(
								loadProject(`${v4Dir}/grizzle.config.ts`)
							)
							yield* setupV1
							const cleanPendingExit = yield* migrate(
								v4WithPendingProject,
								{ nanos: 60_000_000_000n },
								{ kind: "none" },
								{ kind: "all" }
							).pipe(Effect.provideService(AdminConnectionConfig, directConn), Effect.exit)
							assert.ok(
								Exit.isSuccess(cleanPendingExit),
								`clean upgrade with pending v1 folder failed: ${Exit.isFailure(cleanPendingExit) ? String(cleanPendingExit.cause) : ""}`
							)
							const cleanPendingOracle = yield* fullV2Oracle(
								target.member,
								target.name,
								killSchemas,
								internalsName
							)
							for (const cutSql of [
								`CREATE DOMAIN "${internalsName}".digest32`,
								"DROP COLUMN state"
							]) {
								yield* setupV1
								const pendingCutExit = yield* Effect.scoped(
									Effect.gen(function* () {
										const sockDir = yield* fs.makeTempDirectoryScoped({
											prefix: "grizzle-kill-pend-sock-"
										})
										const proxy = yield* pgUnixWireProxy(
											target.member,
											sockDir,
											5432,
											{ kind: "fast" },
											{ kind: "severOnQuery", matchSql: cutSql }
										)
										return yield* migrate(
											v4WithPendingProject,
											{ nanos: 60_000_000_000n },
											{ kind: "none" },
											{ kind: "all" }
										).pipe(
											Effect.provideService(AdminConnectionConfig, {
												tag: "Explicit",
												reach: {
													tag: "Socket",
													directory: sockDir,
													port: proxy.port,
													database: target.name
												},
												role: bootstrapSuperuser(),
												credential: { tag: "Peer" }
											}),
											Effect.exit
										)
									})
								)
								assert.ok(Exit.isFailure(pendingCutExit), `cut on ${cutSql} with pending v1 folder`)
								yield* waitNoOtherBackends(target.member, target.name)
								const pendRerun = yield* migrate(
									v4WithPendingProject,
									{ nanos: 60_000_000_000n },
									{ kind: "none" },
									{ kind: "all" }
								).pipe(Effect.provideService(AdminConnectionConfig, directConn), Effect.exit)
								assert.ok(
									Exit.isSuccess(pendRerun),
									`rerun with pending v1 folder after cut on ${cutSql} failed: ${Exit.isFailure(pendRerun) ? String(pendRerun.cause) : ""}`
								)
								const pendOracle = yield* fullV2Oracle(
									target.member,
									target.name,
									killSchemas,
									internalsName
								)
								assert.deepEqual(
									pendOracle,
									cleanPendingOracle,
									`rerun with pending v1 folder after cut on ${cutSql} must equal clean upgrade`
								)
							}
							return
						}

						const alphaRoot = rootForDb("AInst", target.name)
						const betaRoot = rootForDb("BInst", target.name)
						yield* resetDatabase(target.member, target.name, [alphaRoot, betaRoot])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [alphaRoot, betaRoot]))
						)

						const dirA = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-multi-a-" })
						const dirB = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-multi-b-" })
						const projA = yield* qtiProjectForRootWithFormat(
							baseTree,
							baseTree,
							checkoutRoot,
							dirA,
							alphaRoot,
							3
						)
						const projB = yield* qtiProjectForRootWithFormat(
							baseTree,
							baseTree,
							checkoutRoot,
							dirB,
							betaRoot,
							3
						)

						const rawHistV1 = yield* fs.readFileString(
							`${baseTree}/test/fixtures/apply/history.json`
						)
						const patchOwnerV1 = (r: string, other: string) =>
							Str.replaceAll(
								`E'${r}'`,
								`E'${r}', E'${other}', E'__grizzle__${other}'`
							)(Str.replaceAll("TimebackLists", r)(rawHistV1))
						yield* writeAdminWithBuildReport(
							dirA,
							alphaRoot,
							`export const admin = { format: "grizzle.admin", version: 3, root: "${alphaRoot}", internals: "__grizzle__${alphaRoot}", position: 0, history: ${patchOwnerV1(alphaRoot, betaRoot)} }\n`
						)
						yield* writeAdminWithBuildReport(
							dirB,
							betaRoot,
							`export const admin = { format: "grizzle.admin", version: 3, root: "${betaRoot}", internals: "__grizzle__${betaRoot}", position: 0, history: ${patchOwnerV1(betaRoot, alphaRoot)} }\n`
						)
						const initA = yield* runBinDirect(
							baseTree,
							dirA,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(initA.status, 0, `Alpha v1 init: ${Arr.join(initA.lines, "; ")}`)

						const bSqlDir = `${dirB}/migrations/${betaRoot}/1_init`
						for (const file of yield* fs.readDirectory(bSqlDir)) {
							if (Str.endsWith(".sql")(file)) {
								const txt = yield* fs.readFileString(`${bSqlDir}/${file}`)
								yield* fs.writeFileString(
									`${bSqlDir}/${file}`,
									Str.replaceAll("TimebackStored", "TimebackStoredB")(txt)
								)
							}
						}
						const bSnapTxt = yield* fs.readFileString(`${bSqlDir}/snapshot.json`)
						yield* fs.writeFileString(
							`${bSqlDir}/snapshot.json`,
							Str.replaceAll("TimebackStored", "TimebackStoredB")(bSnapTxt)
						)
						const bStoredSchema = yield* fs.readFileString(`${dirB}/qti/TimebackStored.schema.ts`)
						yield* fs.remove(`${dirB}/qti/TimebackStored.schema.ts`)
						yield* fs.writeFileString(
							`${dirB}/qti/TimebackStoredB.schema.ts`,
							Str.replaceAll("TimebackStored", "TimebackStoredB")(bStoredSchema)
						)
						const bListsSchema = yield* fs.readFileString(`${dirB}/qti/TimebackLists.schema.ts`)
						yield* fs.writeFileString(
							`${dirB}/qti/TimebackLists.schema.ts`,
							Str.replaceAll("TimebackStored", "TimebackStoredB")(bListsSchema)
						)
						const bCfg = yield* fs.readFileString(`${dirB}/grizzle.config.ts`)
						yield* fs.writeFileString(
							`${dirB}/grizzle.config.ts`,
							Str.replaceAll("TimebackStored.schema.ts", "TimebackStoredB.schema.ts")(bCfg)
						)
						const patchOwnerV1B = Str.replaceAll(
							`E'TimebackStored'`,
							`E'TimebackStored', E'TimebackStoredB'`
						)(patchOwnerV1(betaRoot, alphaRoot))
						yield* writeAdminWithBuildReport(
							dirB,
							betaRoot,
							`export const admin = { format: "grizzle.admin", version: 3, root: "${betaRoot}", internals: "__grizzle__${betaRoot}", position: 0, history: ${patchOwnerV1B} }\n`
						)
						const initB = yield* runBinDirect(
							baseTree,
							dirB,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(initB.status, 0, `Beta v1 init: ${Arr.join(initB.lines, "; ")}`)

						const memberHex = Str.repeat(64)("7")
						yield* rows(
							target.member,
							target.name,
							`INSERT INTO "__grizzle__${alphaRoot}".binding_lease (deployment, login, member) VALUES ('dep-mix', '${projA.reader}', decode('${memberHex}', 'hex'))`
						)
						yield* rows(
							target.member,
							target.name,
							`INSERT INTO "__grizzle__${betaRoot}".binding_lease (deployment, login, member) VALUES ('dep-mix', '${projB.reader}', decode('${memberHex}', 'hex'))`
						)

						const bundleDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-multi-bundle-" })
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${bundleDir}/node_modules`)
						yield* fs.makeDirectory(`${bundleDir}/qtiA`, { recursive: true })
						yield* fs.makeDirectory(`${bundleDir}/qtiB`, { recursive: true })
						yield* fs.makeDirectory(`${bundleDir}/admin`, { recursive: true })
						yield* fs.makeDirectory(`${bundleDir}/migrations`, { recursive: true })
						for (const f of yield* fs.readDirectory(`${dirA}/qti`)) {
							yield* fs.copyFile(`${dirA}/qti/${f}`, `${bundleDir}/qtiA/${f}`)
						}
						for (const f of yield* fs.readDirectory(`${dirB}/qti`)) {
							yield* fs.copyFile(`${dirB}/qti/${f}`, `${bundleDir}/qtiB/${f}`)
						}
						yield* fs.writeFileString(
							`${bundleDir}/grizzle.config.ts`,
							`import type * as gConfig from "@bjornpagen/grizzle"
export default {
	modules: [
		"qtiA/TimebackStored.schema.ts",
		"qtiA/TimebackLists.schema.ts",
		"qtiB/TimebackStoredB.schema.ts",
		"qtiB/TimebackLists.schema.ts"
	],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`
						)
						const rawHistV2 = yield* fs.readFileString(
							`${checkoutRoot}/test/fixtures/apply/history.json`
						)
						const patchOwnerV2 = (r: string, other: string) =>
							Str.replaceAll(
								`E'TimebackStored'`,
								`E'TimebackStored', E'TimebackStoredB'`
							)(
								Str.replaceAll(
									`E'${r}'`,
									`E'${r}', E'${other}', E'__grizzle__${other}'`
								)(Str.replaceAll("TimebackLists", r)(rawHistV2))
							)
						yield* writeAdminWithBuildReport(
							bundleDir,
							alphaRoot,
							`export const admin = { format: "grizzle.admin", version: 4, root: "${alphaRoot}", internals: "__grizzle__${alphaRoot}", position: 0, history: ${patchOwnerV2(alphaRoot, betaRoot)} }\n`
						)
						yield* writeAdminWithBuildReport(
							bundleDir,
							betaRoot,
							`export const admin = { format: "grizzle.admin", version: 4, root: "${betaRoot}", internals: "__grizzle__${betaRoot}", position: 1, history: ${patchOwnerV2(betaRoot, alphaRoot)} }\n`
						)
						yield* fs.symlink(
							`${dirA}/migrations/${alphaRoot}`,
							`${bundleDir}/migrations/${alphaRoot}`
						)
						yield* fs.symlink(
							`${dirB}/migrations/${betaRoot}`,
							`${bundleDir}/migrations/${betaRoot}`
						)
						yield* writeReadyArtifacts(
							bundleDir,
							[
								{
									root: alphaRoot,
									storedModuleJs: "qtiA/TimebackStored.schema.g.js",
									listsModuleJs: "qtiA/TimebackLists.schema.g.js",
									snap: projA.aSnap
								},
								{
									root: betaRoot,
									storedModuleJs: "qtiB/TimebackStoredB.schema.g.js",
									listsModuleJs: "qtiB/TimebackLists.schema.g.js",
									snap: projB.aSnap
								}
							],
							true
						)

						const cutRan = yield* Effect.scoped(
							Effect.gen(function* () {
								const proxy = yield* pgWireProxy(
									target.member,
									{ kind: "fast" },
									{
										kind: "cutAfterCommits",
										afterMarkerSql: `"__grizzle__${alphaRoot}".format_history`,
										commitCount: 2
									}
								)
								return yield* runBinOverProxy(
									checkoutRoot,
									bundleDir,
									["migrate", "grizzle.config.ts", "--lock-wait", "5"],
									proxy.port,
									target.name
								)
							})
						)
						assert.notEqual(cutRan.status, 0, "kill between Alpha and Beta must interrupt migrate")
						yield* waitNoOtherBackends(target.member, target.name)

						const alphaVer = yield* rows(
							target.member,
							target.name,
							`SELECT internals_version::text FROM "__grizzle__${alphaRoot}".installation`
						)
						assert.deepEqual(alphaVer, ["2"], "Alpha committed v2")
						const betaState = yield* rows(
							target.member,
							target.name,
							`SELECT state FROM "__grizzle__${betaRoot}".installation`
						)
						assert.deepEqual(betaState, ["ready"], "Beta is still v1")

						const readyMixed = yield* runCliNoEngine(
							checkoutRoot,
							bundleDir,
							["ready", "grizzle.config.ts"],
							target.member,
							target.name,
							bootstrapSuperuser(),
							false
						)
						assert.equal(readyMixed.status, 1)
						assert.ok(
							Arr.some(
								readyMixed.lines,
								(l) => Str.includes("GZ0941")(l) && Str.includes(betaRoot)(l)
							),
							`ready on mixed DB must refuse GZ0941 naming Beta: ${Arr.join(readyMixed.lines, "; ")}`
						)

						const drainMixed = yield* runBinDirect(
							checkoutRoot,
							bundleDir,
							["drain", "grizzle.config.ts", "dep-mix"],
							target.member,
							target.name
						)
						assert.equal(
							drainMixed.status,
							0,
							`drain operates across mixed v2 + v1 roots (v1Lock on Beta, v2 lock on Alpha): ${Arr.join(drainMixed.lines, "; ")}`
						)
						const leasesA = yield* rows(
							target.member,
							target.name,
							`SELECT count(*)::text FROM "__grizzle__${alphaRoot}".binding_lease`
						)
						const leasesB = yield* rows(
							target.member,
							target.name,
							`SELECT count(*)::text FROM "__grizzle__${betaRoot}".binding_lease`
						)
						assert.deepEqual(
							[leasesA, leasesB],
							[["0"], ["0"]],
							"drain removes leases atomically across both v2 Alpha and v1 Beta"
						)

						const v1DummyDir = `${bundleDir}/v1-dummy`
						yield* fs.makeDirectory(v1DummyDir, { recursive: true })
						yield* fs.writeFileString(
							`${v1DummyDir}/snapshot.json`,
							JSON.stringify({
								format: "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
								levels: [{ name: "L", schema: "L" }],
								derived: { tables: {} },
								rosters: {}
							})
						)
						const crossMixed = yield* runCrossDirect(
							checkoutRoot,
							bundleDir,
							["migrate", "cross", "grizzle.config.ts", alphaRoot, "--from", v1DummyDir],
							target.member,
							target.name,
							false
						)
						assert.equal(
							crossMixed.status,
							1,
							`migrate cross on mixed DB must exit 1: ${Arr.join(crossMixed.lines, "; ")}`
						)
						assert.ok(
							Arr.some(
								crossMixed.lines,
								(l) => Str.includes("GZ0941")(l) && Str.includes(betaRoot)(l)
							),
							`migrate cross on mixed DB must refuse GZ0941 naming Beta: ${Arr.join(crossMixed.lines, "; ")}`
						)

						const finishMixed = yield* runBinDirect(
							checkoutRoot,
							bundleDir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(
							finishMixed.status,
							0,
							`rerun on mixed DB must finish Beta: ${Arr.join(finishMixed.lines, "; ")}`
						)
						const betaVer = yield* rows(
							target.member,
							target.name,
							`SELECT internals_version::text FROM "__grizzle__${betaRoot}".installation`
						)
						assert.deepEqual(betaVer, ["2"], "Beta upgraded to v2 on rerun")

						const readyAfter = yield* runCliNoEngine(
							checkoutRoot,
							bundleDir,
							["ready", "grizzle.config.ts"],
							target.member,
							target.name,
							bootstrapSuperuser(),
							false
						)
						assert.equal(
							readyAfter.status,
							0,
							`ready succeeds after both Alpha and Beta are v2: ${Arr.join(readyAfter.lines, "; ")}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "v1 -> v2 concurrency atomicity, every-statement crash recovery, and multi-installation partial-upgrade refusal/recovery"
		},
		box: "two CLIs racing on v1, TCP kill at every format-upgrade statement boundary, and kill between two installations in one database",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/format-migration.ts",
				original:
					'\t\t\tif (\n\t\t\t\t(fmt === "v1" && command !== "drain") ||\n\t\t\t\t(fmt === "v2DrainingState" && command !== "ready")\n\t\t\t) {\n\t\t\t\toutdated.push({ root: target.root, format: fmt })\n\t\t\t}',
				replacement:
					'\t\t\tif (false) {\n\t\t\t\toutdated.push({ root: target.root, format: "v1" })\n\t\t\t}',
				why: "Skipping v1 detection in assertInternalsV2 lets ready and cross proceed on a mixed v2 + v1 database."
			},
			{
				file: "packages/cli/src/format-migration.ts",
				original:
					'\t\t\t\t\t\t{ kind: "utility", sql: u.v1Lock.utility },\n\t\t\t\t\t\t{ kind: "utility", sql: h.retirement.lock.utility },',
				replacement:
					'\t\t\t\t\t\t{ kind: "utility", sql: u.v1Lock.utility },\n\t\t\t\t\t\t{ kind: "utility", sql: "SELECT 1" },',
				why: "Skipping the retirement barrier during v1 -> v2 lets format upgrade run while call_gate is held."
			},
			{
				file: "packages/cli/src/format-migration.ts",
				original: "\t\t\t\t\tconst commitOutcomes = yield* runFormatFlight(metered, commitSteps)",
				replacement:
					"\t\t\t\t\tconst commitOutcomes: Array<StatementOutcome> = []\n\t\t\t\t\tfor (const cs of commitSteps) {\n\t\t\t\t\t\tcommitOutcomes.push(...(yield* runFormatFlight(metered, [cs])))\n\t\t\t\t\t}",
				why: "Sending TX 1 upgrade statements sequentially instead of pipelining inflates the ACCESS EXCLUSIVE window from 2 RTTs to ~40 RTTs."
			}
		]
	}
)

const matrixCells = [
	"old27beSingleTxMigrateOnV2",
	"old27beOnlineMigrateOnV2",
	"old27beParallelCrossingOnV2",
	"old27beReadyOnV2",
	"old27beDrainOnV2",
	"old27beMigrateCrossOnV2",
	"oldLatestSingleTxMigrateOnV2",
	"oldLatestOnlineMigrateOnV2",
	"oldLatestParallelCrossingOnV2",
	"oldLatestReadyOnV2",
	"oldLatestDrainOnV2",
	"oldLatestMigrateCrossOnV2",
	"newCliReadyOnV1",
	"newCliDrainOnV1",
	"newCliDrainOnV2DrainingState",
	"newCliCrossOnV1",
	"newCliMigrateOnV1WithPendingV2Folder"
] as const
type MatrixCell = (typeof matrixCells)[number]

/**
 * Property 4 (Items 1, 6 & 8): tests EVERY cell of the v1/v2 compatibility matrix against BOTH real `27be2d49bd`
 * AND latest `main` (`f278d92378`, carrying pipelined `migrate` and updated runtime), proving old single-tx, online,
 * parallel-crossing, and `ready` fail closed `42703` before any user DDL (0 writes across user schemas, internals,
 * and roles), old `migrate cross` does not fail `42703` and writes nothing to PostgreSQL, old `drain` works cleanly,
 * and new `ready`/`drain`/`migrate cross` refuse `GZ0941` on v1 while new `migrate` upgrades and applies pending v2
 * folders.
 */
export const compatibilityMatrixHoldsAgainstRealOldCli = property.exhaust(
	finite((source) => source.draw(element(matrixCells))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...matrixCells] satisfies ReadonlyArray<Reached<MatrixCell>>,
		check:
			({ db, checkout }, c: Case<MatrixCell>) =>
			(cell) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(cell)
						const checkoutRoot = yield* checkout
						const useLatestOld = Str.startsWith("oldLatest")(cell)
						const oldTree = yield* extractBaseMainTreeAt(
							checkoutRoot,
							useLatestOld ? latestMainCommitPin : baseCommitPin
						)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("MatV2", target.name)
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-mat-${cell}-` })
						const projV1 = yield* qtiProjectForRootWithFormat(
							oldTree,
							oldTree,
							checkoutRoot,
							dir,
							root,
							3
						)

						const initV1 = yield* runBinDirect(
							oldTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(initV1.status, 0, `v1 init: ${Arr.join(initV1.lines, "; ")}`)

						const needsV2Db = Str.startsWith("old")(cell)
						if (needsV2Db) {
							const v2Dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-mat-up-" })
							yield* qtiProjectForRootWithFormat(oldTree, oldTree, checkoutRoot, v2Dir, root, 3)
							yield* swapAdminToV4(checkoutRoot, v2Dir, root)
							const up = yield* runBinDirect(
								checkoutRoot,
								v2Dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								target.member,
								target.name
							)
							assert.equal(up.status, 0, `upgrade to v2: ${Arr.join(up.lines, "; ")}`)
						}

						const snapshotUserState = (isV2: boolean) =>
							Effect.scoped(
								Effect.gen(function* () {
									const conn = yield* pgClient(target.member, target.name)
									return {
										policies: yield* queryRows(
											conn,
											`SELECT n.nspname, c.relname, p.polname, p.polcmd::text, coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 1, 2, 3`
										),
										indexes: yield* queryRows(
											conn,
											`SELECT n.nspname, c.relname, ix.indisvalid::text FROM pg_catalog.pg_index ix JOIN pg_catalog.pg_class c ON c.oid = ix.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 1, 2`
										),
										classes: yield* queryRows(
											conn,
											`SELECT n.nspname, c.relname, c.relkind::text, pg_catalog.pg_get_userbyid(c.relowner)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 1, 2`
										),
										columns: yield* queryRows(
											conn,
											`SELECT c.relname, a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull::text FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND a.attnum > 0 AND NOT a.attisdropped ORDER BY 1, a.attnum`
										),
										functions: yield* queryRows(
											conn,
											`SELECT n.nspname, p.proname, pg_catalog.pg_get_functiondef(p.oid) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('TimebackStored', '${root}', '${internalsName}') ORDER BY 1, 2, 3`
										),
										relAcls: yield* queryRows(
											conn,
											`SELECT n.nspname, c.relname, pg_catalog.pg_get_userbyid(a.grantee)::text, a.privilege_type FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace, LATERAL pg_catalog.aclexplode(c.relacl) a WHERE n.nspname IN ('TimebackStored', '${internalsName}') ORDER BY 1, 2, 3, 4`
										),
										mediaRows: yield* queryRows(
											conn,
											`SELECT t::text FROM "TimebackStored"."MediaFile" t ORDER BY 1`
										),
										internalsInstallation: isV2
											? yield* queryRows(
													conn,
													`SELECT (lifecycle).tag::text, advice_mode, internals_version::text FROM ${internals}.installation`
												)
											: yield* queryRows(
													conn,
													`SELECT state, advice_mode FROM ${internals}.installation`
												),
										internalsGenerations: isV2
											? yield* queryRows(
													conn,
													`SELECT generation_ordinal::text, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY generation_ordinal`
												)
											: yield* queryRows(
													conn,
													`SELECT ordinal::text, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY ordinal`
												),
										internalsReceipts: yield* queryRows(
											conn,
											`SELECT ordinal::text, folder, file, encode(digest, 'hex') FROM ${internals}.migration_history ORDER BY ordinal`
										),
										internalsAccepted: yield* queryRows(
											conn,
											`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
										),
										internalsLeases: yield* queryRows(
											conn,
											`SELECT deployment, login, encode(member, 'hex') FROM ${internals}.binding_lease ORDER BY 1, 2, 3`
										),
										internalsFormatHistory: isV2
											? yield* queryRows(
													conn,
													`SELECT version::text, encode(digest::bytea, 'hex') FROM ${internals}.format_history ORDER BY version`
												)
											: [],
										roles: yield* queryRows(
											conn,
											`SELECT rolname, rolsuper::text, rolcreaterole::text, rolcanlogin::text, rolbypassrls::text, rolconnlimit::text FROM pg_catalog.pg_roles WHERE rolname LIKE '%${root}%' ORDER BY 1`
										),
										memberships: yield* queryRows(
											conn,
											`SELECT pg_catalog.pg_get_userbyid(m.roleid)::text, pg_catalog.pg_get_userbyid(m.member)::text, m.inherit_option::text, m.set_option::text FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles r ON r.oid = m.roleid OR r.oid = m.member WHERE r.rolname LIKE '%${root}%' ORDER BY 1, 2`
										)
									}
								})
							)

						switch (cell) {
							case "old27beSingleTxMigrateOnV2":
							case "oldLatestSingleTxMigrateOnV2": {
								yield* writeSyntheticFolder(
									projV1.folders,
									"2_single",
									1,
									projV1.aSnap,
									[projV1.aSnap.own],
									{ kind: "alone", why: "same" },
									[
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."old_single_should_not_exist" (id int4 PRIMARY KEY);\n`
										]
									]
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runBinDirect(
									oldTree,
									dir,
									["migrate", "grizzle.config.ts", "--lock-wait", "5"],
									target.member,
									target.name
								)
								assert.equal(ran.status, 70, `old single-tx migrate on v2 must fail closed 70`)
								assert.ok(
									Arr.some(ran.lines, Str.includes("42703")),
									`must fail 42703: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(true),
									before,
									"0 writes across user schemas, internals, and roles on v2"
								)
								return
							}
							case "old27beOnlineMigrateOnV2":
							case "oldLatestOnlineMigrateOnV2": {
								yield* rows(
									target.member,
									target.name,
									`INSERT INTO "TimebackStored"."MediaFile" ("extension", "mediaDigest") VALUES ('png', decode('${Str.repeat(64)("2")}', 'hex'))`
								)
								yield* rows(
									target.member,
									target.name,
									`CREATE INDEX "keep_online_idx" ON "TimebackStored"."MediaFile" ("extension")`
								)
								yield* rows(
									target.member,
									target.name,
									`CREATE POLICY "keep_online_pol" ON "TimebackStored"."MediaFile" FOR SELECT USING (true)`
								)
								yield* writeSyntheticFolder(
									projV1.folders,
									"2_online",
									1,
									projV1.aSnap,
									[projV1.aSnap.own],
									{ kind: "alone", why: "same" },
									[
										[
											"0001.sql",
											`DROP POLICY "keep_online_pol" ON "TimebackStored"."MediaFile";\n`
										],
										[
											"0002.sql",
											`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY "TimebackStored"."keep_online_idx";\n`
										],
										[
											"0003.sql",
											`-- grizzle: new-transaction\nCREATE TABLE "TimebackStored"."old_online_should_not_exist" (id int4 PRIMARY KEY);\n`
										]
									]
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runBinDirect(
									oldTree,
									dir,
									["migrate", "grizzle.config.ts", "--lock-wait", "5"],
									target.member,
									target.name
								)
								assert.equal(ran.status, 70, `old online migrate on v2 must fail closed 70`)
								assert.ok(
									Arr.some(ran.lines, Str.includes("42703")),
									`must fail 42703: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(true),
									before,
									"old online migrate on v2 must leave user schemas, internals, and roles 100% unchanged"
								)
								const directGenRes = yield* Effect.scoped(
									Effect.gen(function* () {
										const conn = yield* pgClient(target.member, target.name)
										return yield* queryOutcome(
											conn,
											`SELECT g__0.contract AS contract, g__0.folder AS folder, g__0.ordinal AS ordinal FROM ${internals}.generation AS g__0 ORDER BY g__0.ordinal`
										)
									})
								)
								assert.equal(
									directGenRes.ok,
									false,
									"old CLI applyOnlineFolder's own first internals query (h.generations) must fail closed on v2 before any user DDL"
								)
								if (!directGenRes.ok) {
									assert.equal(directGenRes.code, "42703")
								}
								return
							}
							case "old27beParallelCrossingOnV2":
							case "oldLatestParallelCrossingOnV2": {
								yield* writeSyntheticFolder(
									projV1.folders,
									"2_crossing",
									1,
									projV1.aSnap,
									[projV1.aSnap.own],
									{ kind: "alone", why: "same" },
									[
										[
											"01-cross.sql",
											"-- grizzle-crossing-parallel: 1\n-- grizzle-phase: prepare\nSELECT 1;\n"
										],
										[
											"02-verify.sql",
											"-- grizzle-crossing-parallel: 1\n-- grizzle-phase: finalize\nSELECT 1;\n"
										]
									]
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runBinDirect(
									oldTree,
									dir,
									["migrate", "grizzle.config.ts", "--lock-wait", "5"],
									target.member,
									target.name
								)
								assert.equal(ran.status, 70)
								assert.ok(
									Arr.some(ran.lines, Str.includes("42703")),
									`old parallel crossing on v2 must fail 42703: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(true),
									before,
									"0 writes across user schemas, internals, and roles on v2"
								)
								return
							}
							case "old27beReadyOnV2":
							case "oldLatestReadyOnV2": {
								const rawHistV1 = yield* fs.readFileString(
									`${oldTree}/test/fixtures/apply/history.json`
								)
								yield* writeAdminWithBuildReport(
									dir,
									root,
									`export const admin = { format: "grizzle.admin", version: 3, root: "${root}", internals: "${internalsName}", position: 0, history: ${Str.replaceAll("TimebackLists", root)(rawHistV1)} }\n`
								)
								yield* writeReadyArtifacts(
									dir,
									[
										{
											root,
											storedModuleJs: "qti/TimebackStored.schema.g.js",
											listsModuleJs: "qti/TimebackLists.schema.g.js",
											snap: projV1.aSnap
										}
									],
									useLatestOld
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runCliNoEngine(
									oldTree,
									dir,
									["ready", "grizzle.config.ts"],
									target.member,
									target.name,
									bootstrapSuperuser(),
									!useLatestOld
								)
								assert.equal(
									ran.status,
									70,
									`old ready on v2 must fail closed 70: ${Arr.join(ran.lines, "; ")}`
								)
								assert.ok(Arr.some(ran.lines, Str.includes("42703")))
								assert.deepEqual(yield* snapshotUserState(true), before, "old ready is read-only")
								return
							}
							case "old27beDrainOnV2":
							case "oldLatestDrainOnV2": {
								const mHex = Str.repeat(64)("9")
								yield* rows(
									target.member,
									target.name,
									`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-old-drain', '${projV1.reader}', decode('${mHex}', 'hex'))`
								)
								const ran = yield* runBinDirect(
									oldTree,
									dir,
									["drain", "grizzle.config.ts", "dep-old-drain"],
									target.member,
									target.name
								)
								assert.equal(
									ran.status,
									0,
									`old drain works on v2 (binding_lease unchanged, serialized via h.lock): ${Arr.join(ran.lines, "; ")}`
								)
								const left = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM ${internals}.binding_lease WHERE deployment = 'dep-old-drain'`
								)
								assert.deepEqual(left, ["0"])
								return
							}
							case "old27beMigrateCrossOnV2":
							case "oldLatestMigrateCrossOnV2": {
								const v1DummyDir = `${dir}/v1-src`
								yield* fs.makeDirectory(v1DummyDir, { recursive: true })
								yield* fs.writeFileString(
									`${v1DummyDir}/snapshot.json`,
									JSON.stringify({
										format: "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
										levels: [{ name: "L", schema: "L" }],
										derived: {
											tables: {
												MissingRel: {
													layer: "L",
													schema: "L",
													table: "MissingTbl"
												}
											}
										},
										rosters: {}
									})
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runCrossDirect(
									oldTree,
									dir,
									["migrate", "cross", "grizzle.config.ts", root, "--from", v1DummyDir],
									target.member,
									target.name,
									!useLatestOld
								)
								assert.equal(
									ran.status,
									1,
									`old migrate cross on missing v1 source must exit 1 (GZ0926): ${Arr.join(ran.lines, "; ")}`
								)
								assert.ok(
									Arr.some(ran.lines, Str.includes("GZ0926")) &&
										!Arr.some(ran.lines, Str.includes("42703")),
									`old migrate cross reads only pg_catalog (never installation/generation), so it must refuse GZ0926 and NOT 42703: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(true),
									before,
									"old migrate cross writes nothing to the v2 database"
								)
								return
							}
							case "newCliReadyOnV1": {
								yield* swapAdminToV4(checkoutRoot, dir, root)
								yield* writeReadyArtifacts(
									dir,
									[
										{
											root,
											storedModuleJs: "qti/TimebackStored.schema.g.js",
											listsModuleJs: "qti/TimebackLists.schema.g.js",
											snap: projV1.aSnap
										}
									],
									true
								)
								const before = yield* snapshotUserState(false)
								const ran = yield* runCliNoEngine(
									checkoutRoot,
									dir,
									["ready", "grizzle.config.ts"],
									target.member,
									target.name,
									bootstrapSuperuser(),
									false
								)
								assert.equal(ran.status, 1)
								assert.ok(
									Arr.some(ran.lines, Str.includes("GZ0941")),
									`new ready on v1 must refuse GZ0941: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(false),
									before,
									"new ready refusal on v1 writes nothing"
								)
								return
							}
							case "newCliDrainOnV1": {
								const mHex = Str.repeat(64)("8")
								yield* rows(
									target.member,
									target.name,
									`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-v1', '${projV1.reader}', decode('${mHex}', 'hex'))`
								)
								yield* swapAdminToV4(checkoutRoot, dir, root)
								const ran = yield* runBinDirect(
									checkoutRoot,
									dir,
									["drain", "grizzle.config.ts", "dep-v1"],
									target.member,
									target.name
								)
								assert.equal(
									ran.status,
									0,
									`new drain operates on v1 via v1Lock to break GZ0918/GZ0941 loop: ${Arr.join(ran.lines, "; ")}`
								)
								const left = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM ${internals}.binding_lease WHERE deployment = 'dep-v1'`
								)
								assert.deepEqual(left, ["0"], "drain removes v1 lease cleanly")
								const stillV1 = yield* rows(
									target.member,
									target.name,
									`SELECT state FROM ${internals}.installation`
								)
								assert.deepEqual(stillV1, ["ready"], "drain leaves v1 database at v1")
								yield* rows(
									target.member,
									target.name,
									`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-v1-a', '${projV1.reader}', decode('${mHex}', 'hex')), ('dep-v1-b', '${projV1.reader}', decode('${mHex}', 'hex'))`
								)
								const ranAll = yield* runBinDirect(
									checkoutRoot,
									dir,
									["drain", "grizzle.config.ts", "--all"],
									target.member,
									target.name
								)
								assert.equal(
									ranAll.status,
									0,
									`new drain --all operates on v1 via v1Lock: ${Arr.join(ranAll.lines, "; ")}`
								)
								const leftAll = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM ${internals}.binding_lease`
								)
								assert.deepEqual(leftAll, ["0"], "drain --all removes all v1 leases cleanly")
								return
							}
							case "newCliDrainOnV2DrainingState": {
								yield* swapAdminToV4(checkoutRoot, dir, root)
								const cut = yield* Effect.scoped(
									Effect.gen(function* () {
										const proxy = yield* pgWireProxy(
											target.member,
											{ kind: "fast" },
											{ kind: "severOnQuery", matchSql: "DROP COLUMN state" }
										)
										return yield* runBinOverProxy(
											checkoutRoot,
											dir,
											["migrate", "grizzle.config.ts", "--lock-wait", "60"],
											proxy.port,
											target.name
										)
									})
								)
								assert.notEqual(
									cut.status,
									0,
									"sever before DROP COLUMN state leaves v2DrainingState"
								)
								yield* waitNoOtherBackends(target.member, target.name)
								const mHex = Str.repeat(64)("8")
								yield* rows(
									target.member,
									target.name,
									`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-draining', '${projV1.reader}', decode('${mHex}', 'hex'))`
								)
								const before = yield* snapshotUserState(true)
								const ran = yield* runBinDirect(
									checkoutRoot,
									dir,
									["drain", "grizzle.config.ts", "dep-draining"],
									target.member,
									target.name
								)
								assert.equal(ran.status, 1)
								assert.ok(
									Arr.some(
										ran.lines,
										(l) => Str.includes("GZ0941")(l) && Str.includes("upgrade is incomplete")(l)
									),
									`new drain on v2DrainingState must refuse GZ0941 upgrade is incomplete: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(true),
									before,
									"refused drain on v2DrainingState writes nothing and deletes zero leases"
								)
								return
							}
							case "newCliCrossOnV1": {
								const v1DummyDir = `${dir}/v1-src`
								yield* fs.makeDirectory(v1DummyDir, { recursive: true })
								yield* fs.writeFileString(
									`${v1DummyDir}/snapshot.json`,
									JSON.stringify({
										format: "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04",
										levels: [{ name: "L", schema: "L" }],
										derived: { tables: {} },
										rosters: {}
									})
								)
								const before = yield* snapshotUserState(false)
								const ran = yield* runCrossDirect(
									checkoutRoot,
									dir,
									["migrate", "cross", "grizzle.config.ts", root, "--from", v1DummyDir],
									target.member,
									target.name,
									false
								)
								assert.equal(
									ran.status,
									1,
									`new migrate cross on v1 must exit 1: ${Arr.join(ran.lines, "; ")}`
								)
								assert.ok(
									Arr.some(ran.lines, Str.includes("GZ0941")),
									`new migrate cross on v1 must refuse GZ0941: ${Arr.join(ran.lines, "; ")}`
								)
								assert.deepEqual(
									yield* snapshotUserState(false),
									before,
									"new migrate cross refusal on v1 writes nothing"
								)
								return
							}
							case "newCliMigrateOnV1WithPendingV2Folder": {
								yield* swapAdminToV4(checkoutRoot, dir, root)
								const v2SnapRaw = yield* fs.readFileString(
									`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`
								)
								const v2SnapObj = parseSnapshot(
									Str.replaceAll("TimebackLists", root)(v2SnapRaw)
								).snapshot
								const v2InstObj =
									Predicate.isObject(v2SnapObj) &&
									Predicate.hasProperty(v2SnapObj, "objects") &&
									Arr.isArray(v2SnapObj.objects)
										? Arr.findFirst(
												v2SnapObj.objects,
												(o) =>
													Predicate.isObject(o) &&
													Predicate.hasProperty(o, "kind") &&
													o.kind === "table" &&
													Predicate.hasProperty(o, "key") &&
													Predicate.isObject(o.key) &&
													Predicate.hasProperty(o.key, "parts") &&
													Arr.isArray(o.key.parts) &&
													o.key.parts[0] === internalsName &&
													o.key.parts[1] === "installation"
											)
										: Option.none()
								const v2Inst = Option.getOrElse(v2InstObj, () =>
									assert.fail("expected v2 installation object")
								)
								const v2PendingSnap = parseSnapshot(
									textOf({
										...projV1.aSnap.snapshot,
										objects: [v2Inst]
									})
								)
								yield* writeSyntheticFolder(
									projV1.folders,
									"2_pending",
									1,
									v2PendingSnap,
									[projV1.aSnap.own],
									{ kind: "alone", why: "same" },
									[
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."after_v2_upgrade" (id int4 PRIMARY KEY);\n`
										]
									]
								)
								const ran = yield* runBinDirect(
									checkoutRoot,
									dir,
									["migrate", "grizzle.config.ts", "--lock-wait", "5"],
									target.member,
									target.name
								)
								assert.equal(
									ran.status,
									0,
									`new migrate on v1 with pending v2 folder must upgrade v1->v2 then apply pending: ${Arr.join(ran.lines, "; ")}`
								)
								const ver = yield* rows(
									target.member,
									target.name,
									`SELECT internals_version::text FROM ${internals}.installation`
								)
								assert.deepEqual(ver, ["2"])
								const tbl = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'after_v2_upgrade'`
								)
								assert.deepEqual(tbl, ["1"])
								return
							}
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "Rev 4 §2.4 + Item 1 & Item 6 compatibility matrix against BOTH real 27be2d49bd AND latest main (f278d92378) CLI"
		},
		box: "every cell of old-CLI (27be2d49bd & f278d92378) vs v2-DB and new-CLI vs v1-DB compatibility matrix",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tyield* assertInternalsV2(\n\t\t\t\tdb,\n\t\t\t\tproject.configFile,\n\t\t\t\t"ready",\n\t\t\t\tArr.map(byRoot, (l) => ({ root: l.root, internals: l.admin.internals }))\n\t\t\t)',
				replacement: "\t\t\tvoid byRoot",
				why: "Removing assertInternalsV2 from ready lets ready fail with raw 42703 instead of GZ0941 on v1."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\tconst observedFormats = yield* assertInternalsV2(db, project.configFile, "drain", byRoot)',
				replacement: '\t\t\tconst observedFormats = new Map<string, "v1" | "v2">()',
				why: "Removing assertInternalsV2 from drain lets drain silently mutate an incomplete v2DrainingState database instead of refusing GZ0941."
			},
			{
				file: "packages/cli/src/cross.ts",
				original:
					'\t\t\t\tyield* assertInternalsV2(\n\t\t\t\t\tdb,\n\t\t\t\t\tproject.configFile,\n\t\t\t\t\t"cross",\n\t\t\t\t\tArr.map(installations, (i) => ({ root: i.root, internals: `__grizzle__${i.root}` }))\n\t\t\t\t)',
				replacement: "\t\t\t\tvoid installations",
				why: "Removing assertInternalsV2 from migrate cross skips GZ0941 refusal on a v1 database."
			}
		]
	}
)

const refusalRetryScenarios = [
	"v1MigratingRefused",
	"m1CaseA_droppedIndex",
	"m1CaseB1_droppedPolicyAndRevoke",
	"m1CaseC_droppedTable",
	"noPendingFolderDroppedIndexActionableRefusal",
	"policyRoleDriftRefused",
	"dbaExtraIndexAccepted",
	"migratingCrossingSingleTxRetry",
	"migratingCrossingOnlineCicRetry"
] as const
type RefusalRetryScenario = (typeof refusalRetryScenarios)[number]

/**
 * Property 5 (Items 3 & 4 + bullet 6): v1 `migrating` refused `GZ0917` (0 writes); M1 half states (cases a, b1, c)
 * refused `GZ0917` naming each missing object and `"finish folder X with the grizzle that started it"` with DB
 * byte-identical before and after; extra DBA index/view accepted; and `Retry` from `migrating_crossing` succeeds for
 * both single-tx and online (`CREATE INDEX CONCURRENTLY`) pending successors.
 */
export const v1RefusalsM1HalfStatesAndMigratingCrossingOnlineRetry = property.exhaust(
	finite((source) => source.draw(element(refusalRetryScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...refusalRetryScenarios] satisfies ReadonlyArray<Reached<RefusalRetryScenario>>,
		check:
			({ db, checkout }, c: Case<RefusalRetryScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("RefV2", target.name)
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-ref-${scenario}-` })
						if (
							scenario === "migratingCrossingSingleTxRetry" ||
							scenario === "migratingCrossingOnlineCicRetry"
						) {
							const proj = yield* qtiProjectForRoot(checkoutRoot, dir, root)
							const init = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								target.member,
								target.name
							)
							assert.equal(init.status, 0, `v2 init: ${Arr.join(init.lines, "; ")}`)
							yield* rows(
								target.member,
								target.name,
								`SELECT ${internals}.transition('ready', 'migrating_crossing')`
							)
							const files: ReadonlyArray<readonly [string, string]> =
								scenario === "migratingCrossingSingleTxRetry"
									? [
											[
												"0001.sql",
												`CREATE TABLE "TimebackStored"."from_cross_tx" (id int4 PRIMARY KEY);\n`
											]
										]
									: [
											[
												"0001.sql",
												`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "from_cross_cic_idx" ON "TimebackStored"."MediaFile" ("extension");\n`
											],
											["0002.sql", `-- grizzle: new-transaction\nSELECT 1;\n`]
										]
							yield* writeSyntheticFolder(
								proj.folders,
								"2_after_cross",
								1,
								proj.aSnap,
								[proj.aSnap.own],
								{ kind: "alone", why: "same" },
								files
							)
							const retried = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								target.member,
								target.name
							)
							assert.equal(
								retried.status,
								0,
								`${scenario} must succeed via h.serveRetry: ${Arr.join(retried.lines, "; ")}`
							)
							const tagAfter = yield* rows(
								target.member,
								target.name,
								`SELECT (lifecycle).tag::text FROM ${internals}.installation`
							)
							assert.deepEqual(tagAfter, ["ready"])
							if (scenario === "migratingCrossingOnlineCicRetry") {
								const idx = yield* rows(
									target.member,
									target.name,
									`SELECT ix.indisvalid FROM pg_catalog.pg_index ix JOIN pg_catalog.pg_class c ON c.oid = ix.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'from_cross_cic_idx'`
								)
								assert.deepEqual(idx, ["t"], "concurrent index built valid from migrating_crossing")
							}
							return
						}

						const projV1 = yield* qtiProjectForRootWithFormat(
							baseTree,
							baseTree,
							checkoutRoot,
							dir,
							root,
							3
						)
						const initV1 = yield* runBinDirect(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(initV1.status, 0, `v1 init: ${Arr.join(initV1.lines, "; ")}`)
						yield* swapAdminToV4(checkoutRoot, dir, root)

						if (scenario === "dbaExtraIndexAccepted") {
							yield* rows(
								target.member,
								target.name,
								`CREATE INDEX "dba_manual_idx" ON "TimebackStored"."MediaFile" ("extension")`
							)
							yield* rows(
								target.member,
								target.name,
								`CREATE VIEW "TimebackStored"."dba_manual_v" AS SELECT "mediaDigest" FROM "TimebackStored"."MediaFile"`
							)
							const ran = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								target.member,
								target.name
							)
							assert.equal(
								ran.status,
								0,
								`extra DBA index/view must be accepted: ${Arr.join(ran.lines, "; ")}`
							)
							const extras = yield* rows(
								target.member,
								target.name,
								`SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname IN ('dba_manual_idx', 'dba_manual_v') ORDER BY 1`
							)
							assert.deepEqual(extras, ["dba_manual_idx", "dba_manual_v"])
							return
						}

						const schemas = ["TimebackStored", root, internalsName]
						const expectedSubstrings: Array<string> = []
						let pendingFolderName = ""

						if (scenario === "v1MigratingRefused") {
							yield* rows(
								target.member,
								target.name,
								`SELECT ${internals}.transition('ready', 'migrating')`
							)
						} else if (scenario === "m1CaseA_droppedIndex") {
							pendingFolderName = "2_contract_idx"
							const firstIdx = yield* rows(
								target.member,
								target.name,
								`SELECT ic.relname FROM pg_catalog.pg_index ix JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = ic.relnamespace WHERE n.nspname = 'TimebackStored' AND NOT ix.indisprimary AND NOT ix.indisunique ORDER BY 1 LIMIT 1`
							)
							const idxName = firstIdx[0] ?? assert.fail("expected non-key index in next-gate")
							expectedSubstrings.push(idxName)
							yield* rows(
								target.member,
								target.name,
								`DROP INDEX CONCURRENTLY "TimebackStored"."${idxName}"`
							)
							yield* writeSyntheticFolder(
								projV1.folders,
								pendingFolderName,
								1,
								projV1.aSnap,
								[projV1.aSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)
						} else if (scenario === "m1CaseB1_droppedPolicyAndRevoke") {
							pendingFolderName = "2_contract_pol"
							const firstPol = yield* rows(
								target.member,
								target.name,
								`SELECT c.relname || '|' || p.polname FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 1 LIMIT 1`
							)
							const polParts = Str.split("|")(
								firstPol[0] ?? assert.fail("expected RLS policy in next-gate")
							)
							const tbl = polParts[0]
							const pol = polParts[1] ?? ""
							expectedSubstrings.push(pol)
							const readerDbRole = `r__${root}__timeback_reader_app_reader`
							expectedSubstrings.push(readerDbRole)
							yield* rows(
								target.member,
								target.name,
								`DROP POLICY "${pol}" ON "TimebackStored"."${tbl}"`
							)
							yield* rows(
								target.member,
								target.name,
								`REVOKE SELECT ("extension") ON TABLE "TimebackStored"."MediaFile" FROM "${readerDbRole}"`
							)
							yield* writeSyntheticFolder(
								projV1.folders,
								pendingFolderName,
								1,
								projV1.aSnap,
								[projV1.aSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)
						} else if (scenario === "noPendingFolderDroppedIndexActionableRefusal") {
							const firstIdx = yield* rows(
								target.member,
								target.name,
								`SELECT ic.relname FROM pg_catalog.pg_index ix JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = ic.relnamespace WHERE n.nspname = 'TimebackStored' AND NOT ix.indisprimary AND NOT ix.indisunique ORDER BY 1 LIMIT 1`
							)
							const idxName = firstIdx[0] ?? assert.fail("expected non-key index in next-gate")
							expectedSubstrings.push(idxName, "no folder is pending; restore the named objects")
							yield* rows(
								target.member,
								target.name,
								`DROP INDEX CONCURRENTLY "TimebackStored"."${idxName}"`
							)
						} else if (scenario === "policyRoleDriftRefused") {
							const firstPol = yield* rows(
								target.member,
								target.name,
								`SELECT c.relname || '|' || p.polname FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid = p.polrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' ORDER BY 1 LIMIT 1`
							)
							const polParts = Str.split("|")(
								firstPol[0] ?? assert.fail("expected RLS policy in next-gate")
							)
							const tbl = polParts[0]
							const pol = polParts[1] ?? ""
							expectedSubstrings.push(pol, "no folder is pending; restore the named objects")
							yield* rows(
								target.member,
								target.name,
								`DROP POLICY "${pol}" ON "TimebackStored"."${tbl}"`
							)
							yield* rows(
								target.member,
								target.name,
								`CREATE POLICY "${pol}" ON "TimebackStored"."${tbl}" AS PERMISSIVE FOR DELETE TO PUBLIC USING (true)`
							)
						} else {
							pendingFolderName = "2_breaking_drop"
							expectedSubstrings.push("MediaAbsent")
							yield* rows(
								target.member,
								target.name,
								`DROP TABLE "TimebackStored"."MediaAbsent" CASCADE`
							)
							yield* writeSyntheticFolder(
								projV1.folders,
								pendingFolderName,
								1,
								projV1.aSnap,
								[projV1.aSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)
						}

						const beforeSnapshot = yield* fullV2Oracle(
							target.member,
							target.name,
							schemas,
							internalsName
						)
						const refused = yield* runBinDirect(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(
							refused.status,
							1,
							`${scenario} must refuse exit 1: ${Arr.join(refused.lines, "; ")}`
						)
						assert.ok(
							Arr.some(refused.lines, Str.includes("GZ0917")),
							`${scenario} must refuse GZ0917: ${Arr.join(refused.lines, "; ")}`
						)
						if (pendingFolderName !== "") {
							assert.ok(
								Arr.some(
									refused.lines,
									(l) =>
										Arr.every(expectedSubstrings, (sub) => Str.includes(sub)(l)) &&
										Str.includes(
											`finish folder ${pendingFolderName} with the grizzle that started it`
										)(l)
								),
								`${scenario} must name ${Arr.join(expectedSubstrings, ", ")} and folder ${pendingFolderName}: ${Arr.join(refused.lines, "; ")}`
							)
						} else if (expectedSubstrings.length > 0) {
							assert.ok(
								Arr.some(
									refused.lines,
									(l) =>
										Arr.every(expectedSubstrings, (sub) => Str.includes(sub)(l)) &&
										!Str.includes("with the grizzle that started it")(l)
								),
								`${scenario} must name ${Arr.join(expectedSubstrings, ", ")} without pointing to a nonexistent pending folder: ${Arr.join(refused.lines, "; ")}`
							)
						}
						const afterSnapshot = yield* fullV2Oracle(
							target.member,
							target.name,
							schemas,
							internalsName
						)
						assert.deepEqual(
							afterSnapshot,
							beforeSnapshot,
							`${scenario}: database must be byte-identical before and after GZ0917 refusal`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "v1 migrating refusal, M1 half-state drift check (GZ0917), no-pending actionable refusal, policy cmd/role drift check, DBA extra object tolerance, and migrating_crossing online retry"
		},
		box: "v1 migrating, M1 half states (dropped index, dropped policy, dropped table), no-pending dropped index, policy role/cmd drift, extra DBA index/view, and migrating_crossing single-tx & online CIC retry",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/format-migration.ts",
				original:
					"\t\t\t\t\tyield* verifySnapshotCatalogMatch(\n\t\t\t\t\t\tmetered,\n\t\t\t\t\t\troot,\n\t\t\t\t\t\tlatestApplied.folder,\n\t\t\t\t\t\tlatestApplied.snapshotValue,\n\t\t\t\t\t\tpending\n\t\t\t\t\t)",
				replacement: "\t\t\t\t\tvoid latestApplied\n\t\t\t\t\tvoid pending",
				why: "Skipping the pre-lock snapshot catalog drift check admits drifted or half-state databases into v2."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'const validState = state === "ready" || (action === "advance" && state === "migrating_crossing")',
				replacement: 'const validState = state === "ready"',
				why: "Refusing migrating_crossing on advance removes main's exit for online and single-tx successors."
			}
		]
	}
)

const armScenarios = [
	"ready",
	"migrating_crossing",
	"staging",
	"applying_serving",
	"applying_fenced",
	"domainCheckNegatives"
] as const
type ArmScenario = (typeof armScenarios)[number]

/**
 * Property 6 (Items 2, 3, 6 + bullets 7 & 8): drives `<internals>.installation.lifecycle` through all 5 arms ONLY
 * via the compiled helpers (`transition`, `advance_staging`, `enter_applying`, `advance_applying`, `finish_applying`),
 * testing `pending_no_tx`, `stage2_count`, `migrating_crossing -> applying_fenced`, `fence`, `lease_binding`,
 * `diagnose`, `grizzle ready`, and domain `CHECK` negative cases for every arm.
 */
export const lifecycleArmsHelpersAndDomainCheckInvariants = property.exhaust(
	finite((source) => source.draw(element(armScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...armScenarios] satisfies ReadonlyArray<Reached<ArmScenario>>,
		check:
			({ db, checkout }, c: Case<ArmScenario>) =>
			(arm) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(arm)
						const checkoutRoot = yield* checkout
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("ArmsV2", target.name)
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-arms-${arm}-` })
						const proj = yield* qtiProjectForRoot(checkoutRoot, dir, root)

						const bothOwn = Arr.sort(
							[proj.aSnap.own, proj.bSnap.own],
							Order.mapInput(Order.String, (e) =>
								Predicate.isObject(e) && Predicate.hasProperty(e, "id") && typeof e.id === "string"
									? e.id
									: ""
							)
						)
						yield* writeSyntheticFolder(
							proj.folders,
							"2_b",
							1,
							proj.bSnap,
							bothOwn,
							{ kind: "adjacent" },
							[["0001.sql", "SELECT 1;\n"]]
						)
						yield* writeReadyArtifacts(
							dir,
							[
								{
									root,
									storedModuleJs: "qti/TimebackStored.schema.g.js",
									listsModuleJs: "qti/TimebackLists.schema.g.js",
									snap: proj.bSnap
								}
							],
							true
						)
						const init = yield* runBinDirect(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name
						)
						assert.equal(init.status, 0, `v2 init: ${Arr.join(init.lines, "; ")}`)

						const extractMember = (snap: ParsedSnap): string => {
							const own = snap.own
							if (
								!Predicate.isObject(own) ||
								!Predicate.hasProperty(own, "members") ||
								!Arr.isArray(own.members)
							) {
								return assert.fail("expected members")
							}
							const found = Arr.findFirst(
								own.members,
								(m) =>
									Predicate.isObject(m) &&
									Predicate.hasProperty(m, "login") &&
									m.login === proj.reader
							)
							if (
								Option.isNone(found) ||
								!Predicate.isObject(found.value) ||
								!Predicate.hasProperty(found.value, "member") ||
								typeof found.value.member !== "string"
							) {
								return assert.fail("expected reader member")
							}
							return found.value.member
						}
						const memberR = extractMember(proj.aSnap)
						const memberS = extractMember(proj.bSnap)
						const memberNotInstalled = Str.repeat(64)("f")
						const d1 = `\\x${Str.repeat(64)("1")}`
						const d2 = `\\x${Str.repeat(64)("2")}`
						const d3 = `\\x${Str.repeat(64)("3")}`

						const superConn = yield* pgClient(target.member, target.name)
						const loginConn = yield* pgClientAs(target.member, target.name, proj.reader)

						const callFence = (memberHex: string) =>
							queryOutcomeParams(loginConn, `SELECT ${internals}.fence(decode($1, 'hex'))`, [
								memberHex
							])
						const callLease = (dep: string, memberHex: string) =>
							queryOutcomeParams(
								loginConn,
								`SELECT ${internals}.lease_binding($1, decode($2, 'hex'))`,
								[dep, memberHex]
							)
						const callDiagnose = (memberHex: string) =>
							queryOutcomeParams(loginConn, `SELECT ${internals}.diagnose(decode($1, 'hex'))`, [
								memberHex
							])
						const runReady = () =>
							runCliNoEngine(
								checkoutRoot,
								dir,
								["ready", "grizzle.config.ts"],
								target.member,
								target.name,
								bootstrapSuperuser(),
								false
							)

						if (arm === "ready") {
							assert.equal((yield* callFence(memberS)).ok, true, "ready admits S")
							assert.equal((yield* callLease("dep-r", memberS)).ok, true, "ready leases S")
							const fNi = yield* callFence(memberNotInstalled)
							assert.equal(fNi.ok, false)
							if (!fNi.ok) {
								assert.equal(fNi.code, "GZ001")
							}
							assert.deepEqual(yield* callDiagnose(memberS), { ok: true, rows: ["Behind"] })
							assert.deepEqual(yield* callDiagnose(memberNotInstalled), {
								ok: true,
								rows: ["NotInstalled"]
							})
							yield* queryRowsParams(
								superConn,
								`DELETE FROM ${internals}.accepted_contract WHERE contract = decode($1, 'hex')`,
								[proj.aSnap.serving]
							)
							assert.deepEqual(yield* callDiagnose(memberR), { ok: true, rows: ["Migrated"] })
							yield* queryRowsParams(
								superConn,
								`INSERT INTO ${internals}.accepted_contract VALUES (decode($1, 'hex'))`,
								[proj.aSnap.serving]
							)
							const rdy = yield* runReady()
							assert.equal(rdy.status, 0, `ready exits 0: ${Arr.join(rdy.lines, "; ")}`)
							return
						}

						if (arm === "migrating_crossing") {
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.transition('ready', 'migrating_crossing')`
								)).ok,
								true
							)
							const fS = yield* callFence(memberS)
							assert.equal(fS.ok, false)
							if (!fS.ok) {
								assert.equal(fS.code, "GZ001")
							}
							const lS = yield* callLease("dep-mc", memberS)
							assert.equal(lS.ok, false)
							if (!lS.ok) {
								assert.equal(lS.code, "GZ001")
							}
							assert.deepEqual(
								yield* queryRows(
									superConn,
									`SELECT count(*)::text FROM ${internals}.binding_lease WHERE deployment = 'dep-mc'`
								),
								["0"],
								"refused lease_binding rolled back"
							)
							assert.deepEqual(yield* callDiagnose(memberS), { ok: true, rows: ["Migrating"] })
							assert.deepEqual(yield* callDiagnose(memberR), { ok: true, rows: ["Migrating"] })
							assert.deepEqual(yield* callDiagnose(memberNotInstalled), {
								ok: true,
								rows: ["Migrating"]
							})
							const rdy = yield* runReady()
							assert.equal(rdy.status, 1)
							assert.ok(
								Arr.some(
									rdy.lines,
									(l) => Str.includes("GZ0938")(l) && Str.includes("migrating_crossing")(l)
								),
								`ready on migrating_crossing: ${Arr.join(rdy.lines, "; ")}`
							)
							const badEnter = yield* queryOutcomeParams(
								superConn,
								`SELECT ${internals}.enter_applying('applying_serving', 2, '3_next', ARRAY[$1::bytea], '{}'::text[], '{}'::bytea[], '{}'::bytea[], false)`,
								[d1]
							)
							assert.equal(badEnter.ok, false, "migrating_crossing MUST NOT enter applying_serving")
							if (!badEnter.ok) {
								assert.equal(badEnter.code, "GZ002")
							}
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.transition('migrating_crossing', 'ready')`
								)).ok,
								true
							)
							return
						}

						if (arm === "staging") {
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_staging(2, '3_stage', $1::bytea, 'claim_no_tx')`,
									[d1]
								)).ok,
								true,
								"advance_staging claim_no_tx enters staging from ready"
							)
							const dupClaim = yield* queryOutcomeParams(
								superConn,
								`SELECT ${internals}.advance_staging(2, '3_stage', $1::bytea, 'claim_no_tx')`,
								[d2]
							)
							assert.equal(dupClaim.ok, false, "duplicate claim_no_tx refused GZ002")
							if (!dupClaim.ok) {
								assert.equal(dupClaim.code, "GZ002")
							}
							const badFinish = yield* queryOutcome(
								superConn,
								`SELECT ${internals}.finish_applying(2, '3_stage')`
							)
							assert.equal(
								badFinish.ok,
								false,
								"finish_applying refused while pending_no_tx non-empty"
							)
							if (!badFinish.ok) {
								assert.equal(badFinish.code, "GZ002")
							}
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_staging(2, '3_stage', $1::bytea, 'complete_no_tx')`,
									[d1]
								)).ok,
								true,
								"complete_no_tx clears pending_no_tx and appends digest"
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_staging(2, '3_stage', $1::bytea, 'commit_tx')`,
									[d2]
								)).ok,
								true
							)
							assert.equal((yield* callFence(memberS)).ok, true, "staging serves P")
							assert.equal((yield* callLease("dep-st", memberS)).ok, true, "staging leases P")
							assert.deepEqual(yield* callDiagnose(memberS), { ok: true, rows: ["Behind"] })
							assert.deepEqual(yield* callDiagnose(memberNotInstalled), {
								ok: true,
								rows: ["NotInstalled"]
							})
							const rdy = yield* runReady()
							assert.equal(rdy.status, 1)
							assert.ok(
								Arr.some(
									rdy.lines,
									(l) =>
										Str.includes("GZ0938")(l) &&
										Str.includes("staging")(l) &&
										Str.includes("3_stage")(l)
								),
								`ready on staging must name staging and folder: ${Arr.join(rdy.lines, "; ")}`
							)
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.finish_applying(2, '3_stage')`
								)).ok,
								true
							)
							return
						}

						if (arm === "applying_serving") {
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_staging(2, '3_apply_s', $1::bytea, 'commit_tx')`,
									[d1]
								)).ok,
								true
							)
							yield* queryRowsParams(
								superConn,
								`DELETE FROM ${internals}.accepted_contract WHERE contract = decode($1, 'hex')`,
								[proj.aSnap.serving]
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.enter_applying('applying_serving', 2, '3_apply_s', ARRAY[decode($1, 'hex')], ARRAY['l__old'], '{}'::bytea[], '{}'::bytea[], false)`,
									[proj.aSnap.serving]
								)).ok,
								true,
								"enter_applying from staging copies stage2_count = 1"
							)
							assert.deepEqual(
								yield* queryRows(
									superConn,
									`SELECT ((((lifecycle).applying)[1]).stage2_count)::text FROM ${internals}.installation`
								),
								["1"]
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_applying(2, '3_apply_s', $1::bytea, 'claim_no_tx', false)`,
									[d2]
								)).ok,
								true
							)
							const wrongComplete = yield* queryOutcomeParams(
								superConn,
								`SELECT ${internals}.advance_applying(2, '3_apply_s', $1::bytea, 'complete_no_tx', false)`,
								[d3]
							)
							assert.equal(wrongComplete.ok, false)
							if (!wrongComplete.ok) {
								assert.equal(wrongComplete.code, "GZ002")
							}
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_applying(2, '3_apply_s', $1::bytea, 'complete_no_tx', false)`,
									[d2]
								)).ok,
								true
							)
							assert.equal((yield* callFence(memberS)).ok, true, "applying_serving admits S")
							assert.equal(
								(yield* callLease("dep-as-s", memberS)).ok,
								true,
								"applying_serving leases S"
							)
							const fR = yield* callFence(memberR)
							assert.equal(fR.ok, false, "applying_serving blocks R")
							if (!fR.ok) {
								assert.equal(fR.code, "GZ001")
							}
							const lR = yield* callLease("dep-as-r", memberR)
							assert.equal(lR.ok, false, "applying_serving blocks R lease")
							if (!lR.ok) {
								assert.equal(lR.code, "GZ001")
							}
							assert.deepEqual(yield* callDiagnose(memberS), { ok: true, rows: ["Behind"] })
							assert.deepEqual(yield* callDiagnose(memberR), { ok: true, rows: ["Migrated"] })
							assert.deepEqual(yield* callDiagnose(memberNotInstalled), {
								ok: true,
								rows: ["NotInstalled"]
							})
							const rdy = yield* runReady()
							assert.equal(rdy.status, 1)
							assert.ok(
								Arr.some(
									rdy.lines,
									(l) =>
										Str.includes("GZ0938")(l) &&
										Str.includes("applying_serving")(l) &&
										Str.includes("3_apply_s")(l)
								),
								`ready on applying_serving: ${Arr.join(rdy.lines, "; ")}`
							)
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.finish_applying(2, '3_apply_s')`
								)).ok,
								true
							)
							return
						}

						if (arm === "applying_fenced") {
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.transition('ready', 'migrating_crossing')`
								)).ok,
								true
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.enter_applying('applying_fenced', 2, '3_apply_f', '{}'::bytea[], '{}'::text[], '{}'::bytea[], ARRAY[$1::bytea], false)`,
									[d1]
								)).ok,
								true,
								"enter_applying accepts migrating_crossing -> applying_fenced with pending_no_tx"
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_applying(2, '3_apply_f', $1::bytea, 'complete_no_tx', true)`,
									[d1]
								)).ok,
								true,
								"fenced Stage 2 completion increments stage2_count to 1"
							)
							assert.equal(
								(yield* queryOutcomeParams(
									superConn,
									`SELECT ${internals}.advance_applying(2, '3_apply_f', $1::bytea, 'commit_tx', false)`,
									[d2]
								)).ok,
								true
							)
							assert.deepEqual(
								yield* queryRows(
									superConn,
									`SELECT ((((lifecycle).applying)[1]).stage2_count)::text || '|' || cardinality((((lifecycle).applying)[1]).segment_digests)::text FROM ${internals}.installation`
								),
								["1|2"]
							)
							const fS = yield* callFence(memberS)
							assert.equal(fS.ok, false)
							if (!fS.ok) {
								assert.equal(fS.code, "GZ001")
							}
							const lS = yield* callLease("dep-af", memberS)
							assert.equal(lS.ok, false)
							if (!lS.ok) {
								assert.equal(lS.code, "GZ001")
							}
							assert.deepEqual(yield* callDiagnose(memberS), { ok: true, rows: ["Migrating"] })
							assert.deepEqual(yield* callDiagnose(memberR), { ok: true, rows: ["Migrating"] })
							assert.deepEqual(yield* callDiagnose(memberNotInstalled), {
								ok: true,
								rows: ["Migrating"]
							})
							const rdy = yield* runReady()
							assert.equal(rdy.status, 1)
							assert.ok(
								Arr.some(
									rdy.lines,
									(l) =>
										Str.includes("GZ0938")(l) &&
										Str.includes("applying_fenced")(l) &&
										Str.includes("3_apply_f")(l)
								),
								`ready on applying_fenced: ${Arr.join(rdy.lines, "; ")}`
							)
							assert.equal(
								(yield* queryOutcome(
									superConn,
									`SELECT ${internals}.finish_applying(2, '3_apply_f')`
								)).ok,
								true
							)
							return
						}

						const lcTy = `${internals}.installation_lifecycle`
						const stTy = `${internals}.staging_arm`
						const apTy = `${internals}.applying_arm`
						const d32Ty = `${internals}.digest32`
						const nfcTy = `${internals}.nfc_ident`
						const validD = `decode('${Str.repeat(64)("a")}', 'hex')::${d32Ty}`
						const validD2 = `decode('${Str.repeat(64)("b")}', 'hex')::${d32Ty}`
						const validSt = `ROW(1, '1_a'::${nfcTy}, ARRAY[${validD}]::${d32Ty}[], '{}'::${d32Ty}[])::${stTy}`
						const validAp = `ROW(1, '1_a'::${nfcTy}, 0, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], '{}'::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}`

						const negatives: ReadonlyArray<readonly [string, string]> = [
							["null tag", `SELECT ROW(NULL, '{}'::${stTy}[], '{}'::${apTy}[])::${lcTy}`],
							["null staging array", `SELECT ROW('ready', NULL, '{}'::${apTy}[])::${lcTy}`],
							["null applying array", `SELECT ROW('ready', '{}'::${stTy}[], NULL)::${lcTy}`],
							["unknown tag", `SELECT ROW('bogus', '{}'::${stTy}[], '{}'::${apTy}[])::${lcTy}`],
							[
								"ready with staging populated",
								`SELECT ROW('ready', ARRAY[${validSt}]::${stTy}[], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"ready with applying populated",
								`SELECT ROW('ready', '{}'::${stTy}[], ARRAY[${validAp}]::${apTy}[])::${lcTy}`
							],
							[
								"migrating_crossing with staging",
								`SELECT ROW('migrating_crossing', ARRAY[${validSt}]::${stTy}[], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"migrating_crossing with applying",
								`SELECT ROW('migrating_crossing', '{}'::${stTy}[], ARRAY[${validAp}]::${apTy}[])::${lcTy}`
							],
							[
								"staging with NULL element",
								`SELECT ROW('staging', ARRAY[NULL::${stTy}]::${stTy}[], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"staging with 2 elements",
								`SELECT ROW('staging', ARRAY[${validSt}, ${validSt}]::${stTy}[], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"staging with applying populated",
								`SELECT ROW('staging', ARRAY[${validSt}]::${stTy}[], ARRAY[${validAp}]::${apTy}[])::${lcTy}`
							],
							[
								"staging with empty digests and empty pending_no_tx",
								`SELECT ROW('staging', ARRAY[ROW(1, '1_a'::${nfcTy}, '{}'::${d32Ty}[], '{}'::${d32Ty}[])::${stTy}], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"staging with pending_no_tx cardinality 2",
								`SELECT ROW('staging', ARRAY[ROW(1, '1_a'::${nfcTy}, '{}'::${d32Ty}[], ARRAY[${validD}, ${validD2}]::${d32Ty}[])::${stTy}], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"staging with ordinal 0",
								`SELECT ROW('staging', ARRAY[ROW(0, '1_a'::${nfcTy}, ARRAY[${validD}]::${d32Ty}[], '{}'::${d32Ty}[])::${stTy}], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"staging with NULL digest member",
								`SELECT ROW('staging', ARRAY[ROW(1, '1_a'::${nfcTy}, ARRAY[NULL]::${d32Ty}[], '{}'::${d32Ty}[])::${stTy}], '{}'::${apTy}[])::${lcTy}`
							],
							[
								"applying_serving with staging populated",
								`SELECT ROW('applying_serving', ARRAY[${validSt}]::${stTy}[], ARRAY[${validAp}]::${apTy}[])::${lcTy}`
							],
							[
								"applying_serving with 2 elements",
								`SELECT ROW('applying_serving', '{}'::${stTy}[], ARRAY[${validAp}, ${validAp}]::${apTy}[])::${lcTy}`
							],
							[
								"applying_serving with pending_no_tx cardinality 2",
								`SELECT ROW('applying_serving', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 0, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], '{}'::${d32Ty}[], ARRAY[${validD}, ${validD2}]::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_serving empty",
								`SELECT ROW('applying_serving', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 0, '{}'::${d32Ty}[], '{}'::${nfcTy}[], '{}'::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_serving stage2_count > cardinality",
								`SELECT ROW('applying_serving', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 2, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], ARRAY[${validD}]::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_serving stage2_count < 0",
								`SELECT ROW('applying_serving', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, -1, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], ARRAY[${validD}]::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_fenced with pending_no_tx cardinality 2",
								`SELECT ROW('applying_fenced', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 0, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], '{}'::${d32Ty}[], ARRAY[${validD}, ${validD2}]::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_fenced with NULL revoked_login member",
								`SELECT ROW('applying_fenced', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 0, ARRAY[${validD}]::${d32Ty}[], ARRAY[NULL]::${nfcTy}[], '{}'::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"applying_fenced with 2D segment_digests",
								`SELECT ROW('applying_fenced', '{}'::${stTy}[], ARRAY[ROW(1, '1_a'::${nfcTy}, 0, ARRAY[${validD}]::${d32Ty}[], '{}'::${nfcTy}[], ARRAY[ARRAY[${validD}]]::${d32Ty}[], '{}'::${d32Ty}[])::${apTy}])::${lcTy}`
							],
							[
								"digest32 wrong byte length (31)",
								`SELECT decode('${Str.repeat(62)("a")}', 'hex')::${d32Ty}`
							],
							["nfc_ident empty", `SELECT ''::${nfcTy}`],
							["nfc_ident non-NFC NFD", `SELECT (E'e\\u0301')::${nfcTy}`]
						]
						for (const [label, sql] of negatives) {
							const out = yield* queryOutcome(superConn, sql)
							assert.equal(out.ok, false, `domain CHECK must refuse: ${label}`)
							if (!out.ok) {
								assert.ok(
									out.code === "23514" || out.code === "23502",
									`${label}: expected 23514 or 23502, got ${out.code} (${out.message})`
								)
							}
						}

						assert.equal(
							(yield* queryOutcomeParams(
								superConn,
								`SELECT ${internals}.advance_staging(1, '2_gap', $1::bytea, 'commit_tx')`,
								[d1]
							)).ok,
							true,
							"enter staging before gap-fill NULL negative test"
						)
						const stagingGap = yield* queryOutcome(
							superConn,
							`UPDATE ${internals}.installation SET lifecycle.staging[1].segment_digests[3] = ${validD}`
						)
						assert.equal(
							stagingGap.ok,
							false,
							"subscripted gap-fill inserting NULL element into digest32[] must be refused by lifecycle domain CHECK"
						)
						if (!stagingGap.ok) {
							assert.equal(
								stagingGap.code,
								"23514",
								`gap-fill digest32[] expected 23514, got ${stagingGap.code} (${stagingGap.message})`
							)
						}
						assert.equal(
							(yield* queryOutcomeParams(
								superConn,
								`SELECT ${internals}.enter_applying('applying_serving', 1, '2_gap', '{}'::bytea[], ARRAY['l__x__a']::text[], ARRAY[$1::bytea], '{}'::bytea[], false)`,
								[d1]
							)).ok,
							true
						)
						const revokedGap = yield* queryOutcome(
							superConn,
							`UPDATE ${internals}.installation SET lifecycle.applying[1].revoked_logins[3] = 'l__x__c'::${nfcTy}`
						)
						assert.equal(
							revokedGap.ok,
							false,
							"subscripted gap-fill inserting NULL element into nfc_ident[] must be refused by lifecycle domain CHECK"
						)
						if (!revokedGap.ok) {
							assert.equal(
								revokedGap.code,
								"23514",
								`gap-fill nfc_ident[] expected 23514, got ${revokedGap.code} (${revokedGap.message})`
							)
						}
						assert.equal(
							(yield* queryOutcome(superConn, `SELECT ${internals}.finish_applying(1, '2_gap')`))
								.ok,
							true
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Rev 4 §2.2 per-arm fence/lease_binding/diagnose/ready semantics, helper CAS invariants, and zero-NULL domain CHECK"
		},
		box: "all 5 lifecycle arms reached exclusively via compiled helpers plus every domain CHECK negative across arms",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/ready.ts",
				original:
					'\t\t\tconst [state = "", , , activeFolder = ""] = instOutcome.answer.rows[0] ?? []',
				replacement:
					'\t\t\tconst [state = ""] = instOutcome.answer.rows[0] ?? []\n\t\t\tconst activeFolder = ""',
				why: "Ignoring the v2 installation query's active folder column hides the in-progress folder name from GZ0938."
			}
		]
	}
)

const v1FolderChainScenarios = [
	"freshV1ChainReplacingInternalsFunctions",
	"installedV1WithPendingV1FolderAddingLogin",
	"v2DbRefusesPendingV1DraftedFolder"
] as const
type V1FolderChainScenario = (typeof v1FolderChainScenarios)[number]

/**
 * Property 7 (Blocking #1): v1-drafted folders MUST run against v1 internals before the v1 -> v2 upgrade runs, using
 * REAL full 190-object committed snapshots (not cut-down stubs):
 * (a) an empty database applying a v1 chain whose later folder replaces `diagnose`, `fence`, and `lease_binding`
 *     with v1 bodies reading `installation.state` succeeds and ends at v2 with v2 bodies + preserved grants;
 * (b) an installed v1 database with a pending v1-drafted folder that adds a login and replaces those three
 *     internals functions succeeds, applies the v1 folder on v1 internals first, upgrades to v2, and preserves
 *     the new login's `EXECUTE` privileges on v2 functions;
 * (c) an already-v2 database refuses a pending v1-drafted folder (`GZ0917`, zero writes).
 */
export const v1DraftedFoldersRunAgainstV1InternalsBeforeUpgrade = property.exhaust(
	finite((source) => source.draw(element(v1FolderChainScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...v1FolderChainScenarios] satisfies ReadonlyArray<Reached<V1FolderChainScenario>>,
		check:
			({ db, checkout }, c: Case<V1FolderChainScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("V1Chain", target.name)
						const storedSchema = "StoredV1Chain"
						const specs: ReadonlyArray<MultiRootSpec> = [{ root, storedSchema, position: 0 }]
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`
						const internalsRole = `${root}__internals`
						const readerLogin = `l__${root}__timeback_reader_app`
						const writerLogin = `l__${root}__timeback_writer_app`
						const auditorLogin = `l__${root}__auditor`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-v1chain-${scenario}-`
						})
						const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 3)
						const inst = roots[0] ?? assert.fail("expected root")
						assert.ok(
							snapshotObjectsOf(inst.aSnap).length >= 180,
							`1_init snapshot must be a full real committed snapshot, got ${String(snapshotObjectsOf(inst.aSnap).length)} objects`
						)

						if (scenario === "freshV1ChainReplacingInternalsFunctions") {
							yield* writeSyntheticFolder(
								inst.folders,
								"2_noop",
								1,
								inst.aSnap,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								[]
							)
							yield* writeSyntheticFolder(
								inst.folders,
								"3_replace_v1_fns",
								2,
								inst.aSnap,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"001.sql",
										v1ReplaceInternalsSql(
											internalsRole,
											internals,
											[readerLogin, writerLogin],
											"diagnose"
										)
									],
									[
										"002.sql",
										v1ReplaceInternalsSql(
											internalsRole,
											internals,
											[readerLogin, writerLogin],
											"fence"
										)
									],
									[
										"003.sql",
										v1ReplaceInternalsSql(
											internalsRole,
											internals,
											[readerLogin, writerLogin],
											"lease_binding"
										)
									]
								]
							)

							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const ran = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								ran.status,
								0,
								`fresh install of v1 chain replacing internals functions must succeed: ${Arr.join(ran.lines, "; ")}`
							)
							const ver = yield* rows(
								target.member,
								target.name,
								`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${internals}.installation`
							)
							assert.deepEqual(ver, ["ready|2"])
							const gens = yield* rows(
								target.member,
								target.name,
								`SELECT generation_ordinal::text || ':' || folder FROM ${internals}.generation ORDER BY generation_ordinal`
							)
							assert.deepEqual(gens, ["0:1_init", "1:2_noop", "2:3_replace_v1_fns"])
							const fnDefs = yield* rows(
								target.member,
								target.name,
								`SELECT p.proname || ':' || (pg_catalog.pg_get_functiondef(p.oid) LIKE '%lifecycle%')::text || ':' || pg_catalog.has_function_privilege('${readerLogin}', p.oid, 'EXECUTE')::text
								FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
								WHERE n.nspname = '${internalsName}' AND p.proname IN ('diagnose', 'fence', 'lease_binding')
								ORDER BY p.proname`
							)
							assert.deepEqual(fnDefs, [
								"diagnose:true:true",
								"fence:true:true",
								"lease_binding:true:true"
							])
							return
						}

						if (scenario === "v2DbRefusesPendingV1DraftedFolder") {
							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const freshUp = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								freshUp.status,
								0,
								`fresh v2 install failed: ${Arr.join(freshUp.lines, "; ")}`
							)
							yield* writeSyntheticFolder(
								inst.folders,
								"2_stale_v1",
								1,
								inst.aSnap,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"001.sql",
										`CREATE TABLE "${storedSchema}"."should_not_exist_on_v2" (id int4 PRIMARY KEY);\n`
									]
								]
							)
							const refused = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								refused.status,
								1,
								`already-v2 DB must refuse pending v1-drafted folder exit 1: ${Arr.join(refused.lines, "; ")}`
							)
							assert.ok(
								Arr.some(refused.lines, Str.includes("GZ0917")),
								`expected GZ0917 refusal: ${Arr.join(refused.lines, "; ")}`
							)
							const tbl = yield* rows(
								target.member,
								target.name,
								`SELECT count(*)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${storedSchema}' AND c.relname = 'should_not_exist_on_v2'`
							)
							assert.deepEqual(tbl, ["0"], "refused v1 folder wrote nothing to v2 DB")
							return
						}

						const initRan = yield* runBinDirect(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name
						)
						assert.equal(initRan.status, 0, `v1 init failed: ${Arr.join(initRan.lines, "; ")}`)

						const readerMemberRows = yield* rows(
							target.member,
							target.name,
							`SELECT encode(member, 'hex') FROM ${internals}.contract_member WHERE login = '${readerLogin}' LIMIT 1`
						)
						const writerMemberRows = yield* rows(
							target.member,
							target.name,
							`SELECT encode(member, 'hex') FROM ${internals}.contract_member WHERE login = '${writerLogin}' LIMIT 1`
						)
						const readerMemberHex = readerMemberRows[0] ?? assert.fail("expected reader member")
						const writerMemberHex = writerMemberRows[0] ?? assert.fail("expected writer member")
						const auditorMemberHex = Str.repeat(64)("4")
						const members2 = Arr.sort(
							[
								{ login: readerLogin, member: readerMemberHex },
								{ login: writerLogin, member: writerMemberHex },
								{ login: auditorLogin, member: auditorMemberHex }
							],
							Order.mapInput(Order.String, (m: { readonly login: string }) => m.login)
						)
						const cid1 = contractId(
							Arr.map(members2, (m) => ({
								login: m.login,
								member: Uint8Array.fromHex(m.member)
							}))
						)
						const accepted2 = Arr.sort(
							[
								inst.aSnap.own,
								{
									id: cid1,
									members: members2
								}
							],
							Order.mapInput(Order.String, (a: unknown) =>
								Predicate.isObject(a) && Predicate.hasProperty(a, "id") && typeof a.id === "string"
									? a.id
									: ""
							)
						)
						const folder2Dir = `${inst.folders}/2_add_auditor_login`
						yield* fs.makeDirectory(folder2Dir, { recursive: true })
						yield* fs.writeFileString(
							`${folder2Dir}/snapshot.json`,
							textOf({
								...inst.aSnap.snapshot,
								accepted: accepted2,
								generation: { contract: cid1, ordinal: 1 },
								window: { kind: "adjacent" }
							})
						)
						yield* fs.writeFileString(
							`${folder2Dir}/001.sql`,
							`CREATE ROLE "${auditorLogin}" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 10;\n`
						)
						yield* fs.writeFileString(
							`${folder2Dir}/002.sql`,
							`GRANT USAGE ON SCHEMA ${internals} TO "${auditorLogin}";\n`
						)
						yield* fs.writeFileString(
							`${folder2Dir}/003.sql`,
							v1ReplaceInternalsSql(
								internalsRole,
								internals,
								[readerLogin, writerLogin, auditorLogin],
								"diagnose"
							)
						)
						yield* fs.writeFileString(
							`${folder2Dir}/004.sql`,
							v1ReplaceInternalsSql(
								internalsRole,
								internals,
								[readerLogin, writerLogin, auditorLogin],
								"fence"
							)
						)
						yield* fs.writeFileString(
							`${folder2Dir}/005.sql`,
							v1ReplaceInternalsSql(
								internalsRole,
								internals,
								[readerLogin, writerLogin, auditorLogin],
								"lease_binding"
							)
						)

						yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
						const ran = yield* runBinDirect(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name
						)
						assert.equal(
							ran.status,
							0,
							`installed v1 DB with pending v1 folder adding a login must succeed: ${Arr.join(ran.lines, "; ")}`
						)
						const ver = yield* rows(
							target.member,
							target.name,
							`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${internals}.installation`
						)
						assert.deepEqual(ver, ["ready|2"])
						const gens = yield* rows(
							target.member,
							target.name,
							`SELECT generation_ordinal::text || ':' || folder FROM ${internals}.generation ORDER BY generation_ordinal`
						)
						assert.deepEqual(gens, ["0:1_init", "1:2_add_auditor_login"])
						const privs = yield* rows(
							target.member,
							target.name,
							`SELECT p.proname || ':' || (pg_catalog.pg_get_functiondef(p.oid) LIKE '%lifecycle%')::text || ':' || pg_catalog.has_function_privilege('${readerLogin}', p.oid, 'EXECUTE')::text || ':' || pg_catalog.has_function_privilege('${auditorLogin}', p.oid, 'EXECUTE')::text
							FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
							WHERE n.nspname = '${internalsName}' AND p.proname IN ('diagnose', 'fence', 'lease_binding')
							ORDER BY p.proname`
						)
						assert.deepEqual(privs, [
							"diagnose:true:true:true",
							"fence:true:true:true",
							"lease_binding:true:true:true"
						])
					})
				),
		oracle: {
			kind: "specification",
			name: "committed v1-drafted folders with full snapshots run against v1 internals before the v1 -> v2 upgrade runs"
		},
		box: "fresh full-snapshot v1 chain replacing diagnose/fence/lease_binding, installed full-snapshot v1 database with pending v1 folder adding a login, and already-v2 database refusing a pending v1 folder",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\tif (preflight.hasPendingV1) {\n\t\t\t\t\tyield* runBundleV1Prefix()",
				replacement:
					"\t\t\t\tif (false && preflight.hasPendingV1) {\n\t\t\t\t\tyield* runBundleV1Prefix()",
				why: "Skipping runBundleV1Prefix causes both fresh and installed v1-drafted chains to reach the v2 loop without running their v1 folders on v1 internals, failing GZ0917."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t\t\t\t\tif (passMode === "v2" && n < v1Count) {\n\t\t\t\t\t\t\t\treturn yield* refuseReason(\n\t\t\t\t\t\t\t\t\tnew Diverged({\n\t\t\t\t\t\t\t\t\t\tat,\n\t\t\t\t\t\t\t\t\t\tdetail:\n\t\t\t\t\t\t\t\t\t\t\t"folder was drafted for internals format v1 and cannot be applied to a v2 database; redraft it with the current grizzle"\n\t\t\t\t\t\t\t\t\t})\n\t\t\t\t\t\t\t\t)\n\t\t\t\t\t\t\t}',
				replacement: "\t\t\t\t\t\t\tvoid v1Count",
				why: "Removing the v2-loop guard lets an already-v2 database apply a stale v1-drafted folder instead of refusing GZ0917."
			}
		]
	}
)

const drainBarrierScenarios = [
	"logicalWalsenderConnectedDuringUpgrade",
	"loginCreateroleInstallerWaitsForPreCutoverLoginTx"
] as const
type DrainBarrierScenario = (typeof drainBarrierScenarios)[number]

/**
 * Property 8 (Blocking #2): the pre-cutover drain barrier between TX 1 and TX 2:
 * (a) ignores a real active logical-replication `walsender` connected to the database (so `migrate` finishes cleanly
 *     to full v2 instead of timing out `GZ0916` and leaving the database stuck in `v2DrainingState`), and
 * (b) works without `pg_read_all_stats` for a real `LOGIN CREATEROLE NOSUPERUSER` installer, holding off TX 2's
 *     `DROP COLUMN state` while a pre-cutover `l__<root>__*` transaction (holding zero table locks) remains open,
 *     and completing TX 2 cleanly once that transaction commits.
 */
export const drainBarrierIgnoresWalsenderAndEnforcesPreCutoverLoginTransactions = property.exhaust(
	finite((source) => source.draw(element(drainBarrierScenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...drainBarrierScenarios] satisfies ReadonlyArray<Reached<DrainBarrierScenario>>,
		check:
			({ db, checkout }, c: Case<DrainBarrierScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem
						const root = rootForDb("DrainB", target.name)
						const internalsName = `__grizzle__${root}`
						const internals = `"${internalsName}"`
						const tillLogin = `l__${root}__till`

						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)

						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-drainb-${scenario}-` })
						const proj = yield* writeShopV1Project(checkoutRoot, baseTree, dir, root)

						if (scenario === "logicalWalsenderConnectedDuringUpgrade") {
							const initRan = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(initRan.status, 0, `v1 init failed: ${Arr.join(initRan.lines, "; ")}`)
							yield* writeAdminWithBuildReport(dir, root, proj.v4AdminText)

							const wsRole = `ws_${Str.toLowerCase(root)}`
							yield* Effect.addFinalizer(() =>
								Effect.ignore(
									Effect.gen(function* () {
										yield* waitNoOtherBackends(target.member, target.name)
										yield* rows(target.member, target.name, managedInstallerDropRole(wsRole))
									})
								)
							)
							yield* rows(target.member, target.name, `DROP ROLE IF EXISTS "${wsRole}"`)
							yield* rows(
								target.member,
								target.name,
								`CREATE ROLE "${wsRole}" LOGIN NOSUPERUSER REPLICATION`
							)
							yield* rows(
								target.member,
								target.name,
								`GRANT "${tillLogin}" TO "${wsRole}" WITH INHERIT TRUE`
							)

							const slotName = `ls12_slot_${Str.replaceAll("-", "_")(target.name)}`
							const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
							const walsenderCode = `
import * as Pg from "pg"
const client = new Pg.Client({
	host: ${JSON.stringify(target.member.socket)},
	port: ${String(target.member.port)},
	database: ${JSON.stringify(target.name)},
	user: ${JSON.stringify(wsRole)},
	replication: "database"
})
await client.connect()
await client.query("CREATE_REPLICATION_SLOT ${slotName} TEMPORARY LOGICAL test_decoding")
client.query("START_REPLICATION SLOT ${slotName} LOGICAL 0/0").catch(() => {})
setInterval(() => {}, 1000)
`
							yield* spawner.spawn(
								ChildProcess.make(process.execPath, ["--input-type=module", "-e", walsenderCode], {
									cwd: checkoutRoot,
									stdin: "ignore"
								})
							)

							yield* rows(
								target.member,
								target.name,
								`SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND usename = '${wsRole}' AND backend_type = 'walsender' AND state = 'active'`
							).pipe(
								Effect.map((r) =>
									Number(r[0] ?? "0") >= 1 ? Option.some(true as const) : Option.none()
								),
								awaitFact
							)

							const upRan = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "600"],
								target.member,
								target.name
							)
							assert.equal(
								upRan.status,
								0,
								`migrate must finish cleanly with active logical walsender connected: ${Arr.join(upRan.lines, "; ")}`
							)
							const fmtState = yield* rows(
								target.member,
								target.name,
								`SELECT
									EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped)::text
									|| '|' ||
									(SELECT internals_version::text FROM ${internals}.installation)`
							)
							assert.deepEqual(
								fmtState,
								["false|2"],
								"DB must reach full v2 with state column dropped while non-superuser grantee walsender stays active"
							)
							return
						}

						const installerRole = `inst_${Str.toLowerCase(root)}`
						const cleanupInstaller = Effect.gen(function* () {
							yield* waitNoOtherBackends(target.member, target.name)
							yield* rows(
								target.member,
								target.name,
								managedInstallerCleanDb(target.name, installerRole)
							)
							yield* resetDatabase(target.member, target.name, [root])
							yield* rows(target.member, target.name, managedInstallerDropRole(installerRole))
						})
						yield* Effect.addFinalizer(() => Effect.ignore(cleanupInstaller))
						yield* rows(target.member, target.name, `DROP ROLE IF EXISTS "${installerRole}"`)
						yield* rows(
							target.member,
							target.name,
							`CREATE ROLE "${installerRole}" LOGIN CREATEROLE NOSUPERUSER`
						)
						yield* rows(
							target.member,
							target.name,
							`GRANT CREATE, CONNECT ON DATABASE "${target.name}" TO "${installerRole}" WITH GRANT OPTION`
						)
						const cfgText = yield* fs.readFileString(`${dir}/grizzle.config.ts`)
						yield* fs.writeFileString(
							`${dir}/grizzle.config.ts`,
							Str.replaceAll('"bootstrapSuperuser"', '"managedAdministrator"')(cfgText)
						)
						const initRan = yield* runBinDirectAs(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							target.member,
							target.name,
							installerRole,
							""
						)
						assert.equal(
							initRan.status,
							0,
							`v1 managed installer init failed: ${Arr.join(initRan.lines, "; ")}`
						)
						yield* writeAdminWithBuildReport(dir, root, proj.v4AdminText)

						const shopBindingJs = `export const till = { bindingFormatVersion: 1, name: ${JSON.stringify(tillLogin)}, contractId: ${JSON.stringify(shopTillMemberHex)}, callGate: { utility: ${JSON.stringify(`LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`)} } };\n`
						const shopBindingDts = "export {}\n"
						const encoder = new TextEncoder()
						yield* fs.writeFileString(`${dir}/shop.schema.g.js`, shopBindingJs)
						yield* fs.writeFileString(`${dir}/shop.schema.g.d.ts`, shopBindingDts)
						const drainEngineId = Str.repeat(64)("0")
						const drainProject = yield* Effect.orDie(loadProject(`${dir}/grizzle.config.ts`))
						const drainPreInsts = yield* Effect.orDie(readyInstallationsOf(drainProject))
						for (const inst of drainPreInsts) {
							const headFolder = Arr.last(inst.folders)
							if (Option.isNone(headFolder)) {
								continue
							}
							const headPath = `${dir}/migrations/${inst.root}/${headFolder.value}/snapshot.json`
							const headText = yield* fs.readFileString(headPath)
							const descParsed = readCanonical(inst.descriptionText)
							const headParsed = readCanonical(headText)
							if (
								descParsed.kind === "read" &&
								headParsed.kind === "read" &&
								Predicate.isObject(headParsed.value)
							) {
								yield* fs.writeFileString(
									headPath,
									textOf({ ...headParsed.value, description: descParsed.value })
								)
							}
						}
						const drainInsts = yield* Effect.orDie(readyInstallationsOf(drainProject))
						const drainBundle = bundleDigest(
							drainEngineId,
							Arr.map(drainInsts, (inst) => ({
								root: inst.root,
								planAdvice: drainProject.planAdvice,
								installer: drainProject.installer,
								descriptionText: inst.descriptionText,
								emitText: inst.emitText,
								historyText: inst.historyText
							}))
						)
						yield* fs.makeDirectory(`${dir}/reports/${root}`, { recursive: true })
						yield* fs.writeFileString(
							`${dir}/reports/${root}/build.json`,
							`${textOf({
								admin: sha256(encoder.encode(proj.v4AdminText)).toHex(),
								bundle: drainBundle,
								clients: [],
								documents: [],
								engine: drainEngineId,
								format: "grizzle.build",
								modules: [
									{
										dts: sha256(encoder.encode(shopBindingDts)).toHex(),
										js: sha256(encoder.encode(shopBindingJs)).toHex(),
										module: "shop.schema.ts"
									}
								],
								publications: { kind: "none" },
								root,
								version: 1
							})}\n`
						)
						yield* fs.writeFileString(
							`${dir}/grizzle.generated.json`,
							`${textOf({
								files: Arr.sort(
									[
										`admin/${root}.ts`,
										`reports/${root}/build.json`,
										"shop.schema.g.js",
										"shop.schema.g.d.ts"
									],
									Order.String
								),
								format: "grizzle.generated",
								version: 1
							})}\n`
						)

						const readFmtPair = () =>
							rows(
								target.member,
								target.name,
								`SELECT
									EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped)::text
									|| '|' ||
									EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'internals_version' AND a.attnum > 0 AND NOT a.attisdropped)::text`
							)

						yield* Effect.scoped(
							Effect.gen(function* () {
								const loginConn = yield* pgClientAs(target.member, target.name, tillLogin)
								yield* queryRows(loginConn, "BEGIN")
								yield* queryRows(loginConn, "SELECT 1")

								const sockDir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-drainb-obs-"
								})
								const proxy = yield* pgUnixWireProxy(
									target.member,
									sockDir,
									5432,
									{ kind: "fast" },
									{ kind: "observe" }
								)
								const migState = { done: false }
								const migFiber = yield* Effect.forkChild(
									migrate(
										drainProject,
										{ nanos: 600_000_000_000n },
										{ kind: "none" },
										{ kind: "all" }
									).pipe(
										Effect.provideService(AdminConnectionConfig, {
											tag: "Explicit",
											reach: {
												tag: "Socket",
												directory: sockDir,
												port: proxy.port,
												database: target.name
											},
											role: installerRole,
											credential: { tag: "Peer" }
										}),
										Effect.result,
										Effect.ensuring(
											Effect.sync(() => {
												migState.done = true
											})
										)
									)
								)

								yield* Effect.gen(function* () {
									const polls = Arr.filter(
										proxy.stats().queries,
										(q) =>
											Str.includes("unnest($1::int4[], $2::text[])")(q) &&
											Str.includes("virtualxid")(q)
									).length
									const pair = yield* readFmtPair()
									return (polls >= 2 && pair[0] === "true|true") || migState.done
										? Option.some(true as const)
										: Option.none()
								}).pipe(awaitFact)

								assert.equal(
									migState.done,
									false,
									"migrate MUST remain blocked at the drain barrier while a pre-cutover login tx is open"
								)
								assert.deepEqual(
									yield* readFmtPair(),
									["true|true"],
									"installation.state MUST remain alive (v2DrainingState) while pre-cutover login tx is open"
								)
								const readyDuringDrain = yield* runCliNoEngine(
									checkoutRoot,
									dir,
									["ready", "grizzle.config.ts"],
									target.member,
									target.name,
									installerRole,
									false
								)
								assert.equal(
									readyDuringDrain.status,
									0,
									`grizzle ready must PASS once TX 1 has committed (v2DrainingState): ${Arr.join(readyDuringDrain.lines, "; ")}`
								)
								const drainDuringDrain = yield* runBinDirectAs(
									checkoutRoot,
									dir,
									["drain", "grizzle.config.ts", "dep-x"],
									target.member,
									target.name,
									installerRole,
									""
								)
								assert.equal(drainDuringDrain.status, 1)
								assert.ok(
									Arr.some(
										drainDuringDrain.lines,
										(l) =>
											Str.includes("GZ0941")(l) &&
											Str.includes("upgrade is incomplete")(l) &&
											!Str.includes("internals format is v1")(l)
									),
									`drain on v2DrainingState must refuse GZ0941 saying upgrade is incomplete (NOT v1): ${Arr.join(drainDuringDrain.lines, "; ")}`
								)

								yield* queryRows(loginConn, "COMMIT")
								const waitedOutcome = yield* Fiber.join(migFiber)
								assert.ok(
									Result.isSuccess(waitedOutcome),
									`in-flight migrate must proceed and finish TX 2 cleanly once pre-cutover login tx commits: ${Result.isFailure(waitedOutcome) ? waitedOutcome.failure.message : ""}`
								)
							})
						)

						const finalFmt = yield* rows(
							target.member,
							target.name,
							`SELECT
								EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${internalsName}' AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped)::text
								|| '|' ||
								(SELECT internals_version::text FROM ${internals}.installation)`
						)
						assert.deepEqual(finalFmt, ["false|2"])

						yield* waitNoOtherBackends(target.member, target.name)
						yield* rows(
							target.member,
							target.name,
							managedInstallerCleanDb(target.name, installerRole)
						)
						yield* resetDatabase(target.member, target.name, [root])
						yield* rows(
							target.member,
							target.name,
							`GRANT CREATE, CONNECT ON DATABASE "${target.name}" TO "${installerRole}" WITH GRANT OPTION`
						)
						yield* writeAdminWithBuildReport(dir, root, proj.v3AdminText)
						const reInit = yield* runBinDirectAs(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name,
							installerRole,
							""
						)
						assert.equal(
							reInit.status,
							0,
							`v1 managed re-init failed: ${Arr.join(reInit.lines, "; ")}`
						)
						yield* writeAdminWithBuildReport(dir, root, proj.v4AdminText)

						const cutBeforeTx2 = yield* Effect.scoped(
							Effect.gen(function* () {
								const sockDir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-drainb-cut-"
								})
								const proxy = yield* pgUnixWireProxy(
									target.member,
									sockDir,
									5432,
									{ kind: "fast" },
									{ kind: "severOnQuery", matchSql: "DROP COLUMN state" }
								)
								return yield* migrate(
									drainProject,
									{ nanos: 60_000_000_000n },
									{ kind: "none" },
									{ kind: "all" }
								).pipe(
									Effect.provideService(AdminConnectionConfig, {
										tag: "Explicit",
										reach: {
											tag: "Socket",
											directory: sockDir,
											port: proxy.port,
											database: target.name
										},
										role: installerRole,
										credential: { tag: "Peer" }
									}),
									Effect.result
								)
							})
						)
						assert.ok(
							Result.isFailure(cutBeforeTx2),
							"cut before DROP COLUMN state leaves v2DrainingState"
						)
						yield* waitNoOtherBackends(target.member, target.name)

						yield* Effect.scoped(
							Effect.gen(function* () {
								const loginConn = yield* pgClientAs(target.member, target.name, tillLogin)
								yield* queryRows(loginConn, "BEGIN")
								yield* queryRows(loginConn, "SELECT 1")

								const expiredOutcome = yield* migrate(
									drainProject,
									{ nanos: 1n },
									{ kind: "none" },
									{ kind: "all" }
								).pipe(
									Effect.provideService(AdminConnectionConfig, {
										tag: "Explicit",
										reach: {
											tag: "Socket",
											directory: target.member.socket,
											port: target.member.port,
											database: target.name
										},
										role: installerRole,
										credential: { tag: "Peer" }
									}),
									Effect.result
								)
								assert.ok(
									Result.isFailure(expiredOutcome),
									"expired lock-wait on open pre-cutover login tx must fail FormatDrainBusy"
								)
								if (Result.isFailure(expiredOutcome)) {
									assert.equal(
										expiredOutcome.failure.reason._tag,
										"FormatDrainBusy",
										`expected FormatDrainBusy, got ${expiredOutcome.failure.reason._tag}: ${expiredOutcome.failure.message}`
									)
									assert.ok(
										Str.includes("GZ0916")(expiredOutcome.failure.message) &&
											Str.includes("pre-cutover login transaction")(
												expiredOutcome.failure.message
											) &&
											!Str.includes("migration history's lock")(expiredOutcome.failure.message),
										`FormatDrainBusy message must name pre-cutover login transactions (not history lock): ${expiredOutcome.failure.message}`
									)
								}
								assert.deepEqual(
									yield* readFmtPair(),
									["true|true"],
									"state remains alive when FormatDrainBusy fires"
								)
								yield* queryRows(loginConn, "COMMIT")
							})
						)
						const afterCommit = yield* migrate(
							drainProject,
							{ nanos: 60_000_000_000n },
							{ kind: "none" },
							{ kind: "all" }
						).pipe(
							Effect.provideService(AdminConnectionConfig, {
								tag: "Explicit",
								reach: {
									tag: "Socket",
									directory: target.member.socket,
									port: target.member.port,
									database: target.name
								},
								role: installerRole,
								credential: { tag: "Peer" }
							}),
							Effect.result
						)
						assert.ok(
							Result.isSuccess(afterCommit),
							`rerun after FormatDrainBusy once login commits must finish TX 2: ${Result.isFailure(afterCommit) ? afterCommit.failure.message : ""}`
						)
						assert.deepEqual(yield* readFmtPair(), ["false|true"])
					})
				),
		oracle: {
			kind: "specification",
			name: "drain barrier ignores walsenders, holds TX 2 DROP COLUMN state for pre-cutover login transactions without pg_read_all_stats, lets ready pass on v2DrainingState, and reports accurate GZ0916/GZ0941 messages"
		},
		box: "active logical walsender during v1->v2 upgrade and LOGIN CREATEROLE NOSUPERUSER installer beside open pre-cutover login transaction",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/format-migration.ts",
				original:
					"\tAND (a.backend_type IS NULL OR a.backend_type = 'client backend')\n\tAND a.usesysid IN (SELECT role_oid FROM grantees)",
				replacement: "\tAND a.state = 'active'",
				why: "Counting all active backends without filtering to client grantees blocks forever on a logical walsender AND checks nothing for a LOGIN CREATEROLE installer without pg_read_all_stats."
			},
			{
				file: "packages/cli/src/format-migration.ts",
				original: "\tAND a.usesysid IN (SELECT role_oid FROM grantees)",
				replacement: "\tAND a.state = 'active'",
				why: "Relying on pg_stat_activity.state = 'active' silently drops other roles' sessions for a LOGIN CREATEROLE NOSUPERUSER installer without pg_read_all_stats."
			}
		]
	}
)

interface MultiRootSpec {
	readonly root: string
	readonly storedSchema: string
	readonly position: number
}

interface MaterializedBundleRoot {
	readonly root: string
	readonly storedSchema: string
	readonly position: number
	readonly internalsName: string
	readonly internals: string
	readonly reader: string
	readonly folders: string
	readonly aSnap: ParsedSnap
}

const patchBundleHistory = (
	rawHistory: string,
	spec: MultiRootSpec,
	allSpecs: ReadonlyArray<MultiRootSpec>
): string => {
	const allStored = Arr.join(
		Arr.map(allSpecs, (s) => `E'${s.storedSchema}'`),
		", "
	)
	const allRootsAndInternals = Arr.join(
		Arr.flatMap(allSpecs, (s) => [`E'${s.root}'`, `E'__grizzle__${s.root}'`]),
		", "
	)
	const renamedRoot = Str.replaceAll("TimebackLists", spec.root)(rawHistory)
	const withStored = Str.replaceAll("E'TimebackStored'", allStored)(renamedRoot)
	return Str.replaceAll(`E'${spec.root}'`, allRootsAndInternals)(withStored)
}

const writeBundleAdmins = Effect.fn("writeBundleAdmins")(function* (
	historyTree: string,
	dir: string,
	specs: ReadonlyArray<MultiRootSpec>,
	adminVersion: 3 | 4
) {
	const fs = yield* FileSystem.FileSystem
	const rawHistory = yield* fs.readFileString(`${historyTree}/test/fixtures/apply/history.json`)
	for (const spec of specs) {
		const patched = patchBundleHistory(rawHistory, spec, specs)
		yield* writeAdminWithBuildReport(
			dir,
			spec.root,
			`export const admin = { format: "grizzle.admin", version: ${String(adminVersion)}, root: "${spec.root}", internals: "__grizzle__${spec.root}", position: ${String(spec.position)}, history: ${patched} }\n`
		)
	}
})

/**
 * Materializes a self-contained multi-root v1 bundle from `27be2d49bd`'s real full 190-object QTI fixture, with each
 * root isolated in its own schemas and roles, sharing one `grizzle.config.ts`, exact `ownerForeign` lists, and exact
 * bundle apply-order `position` values.
 */
const writeMultiRootV1Bundle = Effect.fn("writeMultiRootV1Bundle")(function* (
	baseTree: string,
	checkoutRoot: string,
	dir: string,
	specs: ReadonlyArray<MultiRootSpec>,
	adminVersion: 3 | 4
) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
	const gate = `${baseTree}/test/fixtures/next-gate`
	const sqlDir = `${baseTree}/test/fixtures/apply/a/sql`
	const sqlFiles = yield* fs.readDirectory(sqlDir)
	const rawAText = yield* fs.readFileString(`${baseTree}/test/fixtures/apply/a/snapshot.json`)
	const modules: Array<string> = []
	const materialized: Array<MaterializedBundleRoot> = []
	for (const spec of specs) {
		const modDir = `${dir}/mod_${spec.root}`
		yield* copyTree(fs, `${gate}/qti`, modDir)
		const storedRaw = yield* fs.readFileString(`${modDir}/TimebackStored.schema.ts`)
		yield* fs.remove(`${modDir}/TimebackStored.schema.ts`)
		yield* fs.writeFileString(
			`${modDir}/${spec.storedSchema}.schema.ts`,
			Str.replaceAll("TimebackStored", spec.storedSchema)(storedRaw)
		)
		const listsRaw = yield* fs.readFileString(`${modDir}/TimebackLists.schema.ts`)
		yield* fs.writeFileString(
			`${modDir}/TimebackLists.schema.ts`,
			Str.replaceAll(
				"TimebackStored",
				spec.storedSchema
			)(Str.replaceAll('"TimebackLists"', `"${spec.root}"`)(listsRaw))
		)
		modules.push(`mod_${spec.root}/${spec.storedSchema}.schema.ts`)
		modules.push(`mod_${spec.root}/TimebackLists.schema.ts`)

		const folders = `${dir}/migrations/${spec.root}`
		yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
		for (const file of sqlFiles) {
			const rawSql = yield* fs.readFileString(`${sqlDir}/${file}`)
			yield* fs.writeFileString(
				`${folders}/1_init/${file}`,
				Str.replaceAll(
					"TimebackStored",
					spec.storedSchema
				)(Str.replaceAll("TimebackLists", spec.root)(rawSql))
			)
		}
		const aText = retargetSnapshotText(
			Str.replaceAll("TimebackStored", spec.storedSchema)(rawAText),
			spec.root
		)
		yield* fs.writeFileString(`${folders}/1_init/snapshot.json`, aText)
		materialized.push({
			root: spec.root,
			storedSchema: spec.storedSchema,
			position: spec.position,
			internalsName: `__grizzle__${spec.root}`,
			internals: `"__grizzle__${spec.root}"`,
			reader: `l__${spec.root}__timeback_reader_app`,
			folders,
			aSnap: parseSnapshot(aText)
		})
	}
	yield* fs.writeFileString(
		`${dir}/grizzle.config.ts`,
		`import type * as gConfig from "@bjornpagen/grizzle"
export default {
	modules: ${JSON.stringify(modules)},
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`
	)
	yield* writeBundleAdmins(adminVersion === 3 ? baseTree : checkoutRoot, dir, specs, adminVersion)
	return materialized
})

const snapshotObjectsOf = (snap: ParsedSnap): ReadonlyArray<unknown> =>
	Predicate.hasProperty(snap.snapshot, "objects") && Arr.isArray(snap.snapshot.objects)
		? snap.snapshot.objects
		: assert.fail("expected snapshot objects array")

const snapWithObjects = (snap: ParsedSnap, objects: ReadonlyArray<unknown>): ParsedSnap =>
	parseSnapshot(textOf({ ...snap.snapshot, objects }))

const removeIndexObject = (
	objects: ReadonlyArray<unknown>,
	schema: string,
	indexName: string
): ReadonlyArray<unknown> =>
	Arr.filter(objects, (o) => {
		if (!Predicate.isObject(o) || !Predicate.hasProperty(o, "kind") || o.kind !== "index") {
			return true
		}
		if (!Predicate.hasProperty(o, "key") || !Predicate.isObject(o.key)) {
			return true
		}
		if (!Predicate.hasProperty(o.key, "parts") || !Arr.isArray(o.key.parts)) {
			return true
		}
		return !(o.key.parts[0] === schema && o.key.parts[1] === indexName)
	})

const indexSnapshotObj = (
	schema: string,
	table: string,
	indexName: string,
	column: string
): unknown => ({
	deps: [{ class: "typeRel", parts: [schema, table] }],
	drop: `DROP INDEX "${schema}"."${indexName}"`,
	key: { class: "index", parts: [schema, indexName] },
	kind: "index",
	naming: "author",
	owner: { key: { class: "typeRel", parts: [schema, table] }, kind: "ownedBy" },
	parts: { kind: "none" },
	statements: [`CREATE INDEX "${indexName}" ON "${schema}"."${table}" USING btree ("${column}")`]
})

const simpleTableSql = (schema: string, table: string): string =>
	`CREATE TABLE "${schema}"."${table}" ("id" int4 CONSTRAINT "id_nn" NOT NULL, CONSTRAINT "${table}_pk" PRIMARY KEY ("id")) USING heap`

const simpleTableSnapshotObj = (schema: string, table: string): unknown => ({
	deps: [{ class: "schema", parts: [schema] }],
	drop: `DROP TABLE "${schema}"."${table}"`,
	key: { class: "typeRel", parts: [schema, table] },
	kind: "table",
	naming: "author",
	owner: { kind: "own" },
	parts: {
		columns: [
			{
				fill: { kind: "supplied" },
				name: "id",
				notNull: "id_nn",
				type: "int4"
			}
		],
		constraints: [],
		kind: "table",
		logged: true,
		primaryKey: {
			definition: `CONSTRAINT "${table}_pk" PRIMARY KEY ("id")`,
			name: `${table}_pk`
		}
	},
	statements: [simpleTableSql(schema, table)]
})

const simpleViewSnapshotObj = (schema: string, view: string, selectSql: string): unknown => ({
	deps: [{ class: "schema", parts: [schema] }],
	drop: `DROP VIEW "${schema}"."${view}"`,
	key: { class: "typeRel", parts: [schema, view] },
	kind: "view",
	naming: "author",
	owner: { kind: "own" },
	parts: { kind: "none" },
	statements: [`CREATE VIEW "${schema}"."${view}" AS ${selectSql}`]
})

const v1ReplaceInternalsSql = (
	internalsRole: string,
	internals: string,
	grantees: ReadonlyArray<string>,
	which: "diagnose" | "fence" | "lease_binding"
): string => {
	const bodyStmt =
		which === "diagnose"
			? `CREATE OR REPLACE FUNCTION ${internals}.diagnose(p__0 bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT CASE WHEN g__0.state = E''migrating'' THEN E''Migrating'' WHEN g__3.c__0 THEN E''Behind'' WHEN g__4.c__0 THEN E''Migrated'' ELSE E''NotInstalled'' END FROM ${internals}.installation AS g__0, (SELECT count(*) > 0 AS c__0 FROM ${internals}.accepted_contract AS g__1, ${internals}.contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__3, (SELECT count(*) > 0 AS c__0 FROM ${internals}.generation AS g__1, ${internals}.contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0)) AS g__4';`
			: which === "fence"
				? `CREATE OR REPLACE FUNCTION ${internals}.fence(p__0 bytea) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\\n\\tIF NOT EXISTS (SELECT true FROM ${internals}.installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM ${internals}.accepted_contract AS g__1, ${internals}.contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__0))) THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND';`
				: `CREATE OR REPLACE FUNCTION ${internals}.lease_binding(p__0 text, p__1 bytea) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\\n\\tINSERT INTO ${internals}.binding_lease AS g__0 (deployment, login, member) VALUES (p__0, session_user::text, p__1) ON CONFLICT (deployment, login, member) DO NOTHING;\\n\\tIF NOT EXISTS (SELECT true FROM ${internals}.installation AS g__0 WHERE g__0.state = E''ready'' AND EXISTS (SELECT true FROM ${internals}.accepted_contract AS g__1, ${internals}.contract_member AS g__2 WHERE g__2.contract = g__1.contract AND (g__2.login = session_user::text AND g__2.member = p__1))) THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND';`
	const sig = which === "lease_binding" ? "lease_binding(text, bytea)" : `${which}(bytea)`
	return `${Arr.join(
		[
			`GRANT "${internalsRole}" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;`,
			`GRANT CREATE ON SCHEMA ${internals} TO "${internalsRole}";`,
			bodyStmt,
			`REVOKE ALL ON FUNCTION ${internals}.${sig} FROM PUBLIC;`,
			...Arr.map(grantees, (g) => `GRANT EXECUTE ON FUNCTION ${internals}.${sig} TO "${g}";`),
			`ALTER FUNCTION ${internals}.${sig} OWNER TO "${internalsRole}";`,
			`REVOKE CREATE ON SCHEMA ${internals} FROM "${internalsRole}";`,
			`REVOKE "${internalsRole}" FROM CURRENT_USER;`
		],
		"\n"
	)}\n`
}

const multiRootReturn3Scenarios = [
	"installedTwoRootReaderBeforePublisher",
	"freshTwoRootOnlineAtPositionOne",
	"interruptedOnlineV1DropIndexResumesEqualToClean",
	"secondRootRefusedLeavesFirstRootAtV1AndOldCliWorks",
	"onlineV1PathOverRealCommittedChainFullSnapshots",
	"standardsProdFourRootShapeReplay",
	"v1LeasedRetiringFolderDrainBreaksLoop"
] as const
type MultiRootReturn3Scenario = (typeof multiRootReturn3Scenarios)[number]

/**
 * Property 9 (RETURN 3 Items 1–5): bundle-wide v1-prefix execution in apply order, all-roots preflight before any root
 * commits to v2, resuming an interrupted online v1 folder after `DROP INDEX CONCURRENTLY`, full-snapshot `onlineV1`
 * execution, 4-root `standards-prod` chain-shape replay (both empty DB and standing v1 DB), and breaking the `GZ0918` /
 * `GZ0941` loop via `grizzle drain` on v1.
 */
export const multiRootV1PrefixPreflightResumeAndStandardsProdReplay = property.exhaust(
	finite((source) => source.draw(element(multiRootReturn3Scenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...multiRootReturn3Scenarios] satisfies ReadonlyArray<
			Reached<MultiRootReturn3Scenario>
		>,
		check:
			({ db, checkout }, c: Case<MultiRootReturn3Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const target = yield* db
						const fs = yield* FileSystem.FileSystem

						if (scenario === "installedTwoRootReaderBeforePublisher") {
							const pubRoot = rootForDb("ZPub", target.name)
							const readRoot = rootForDb("ARead", target.name)
							assert.ok(readRoot < pubRoot, "reader root must sort alphabetically before publisher")
							const specs: ReadonlyArray<MultiRootSpec> = [
								{ root: pubRoot, storedSchema: "StoredPub", position: 0 },
								{ root: readRoot, storedSchema: "StoredRead", position: 1 }
							]
							yield* resetDatabase(target.member, target.name, [pubRoot, readRoot])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [pubRoot, readRoot]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t1-" })
							const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 3)
							const pub = roots[0] ?? assert.fail("expected pub root")
							const reader = roots[1] ?? assert.fail("expected reader root")
							const initRan = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								initRan.status,
								0,
								`v1 bundle init failed: ${Arr.join(initRan.lines, "; ")}`
							)

							const pubSnap2 = snapWithObjects(pub.aSnap, [
								...snapshotObjectsOf(pub.aSnap),
								simpleTableSnapshotObj(pub.storedSchema, "pub_items")
							])
							yield* writeSyntheticFolder(
								pub.folders,
								"2_pub_table",
								1,
								pubSnap2,
								[pub.aSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", `${simpleTableSql(pub.storedSchema, "pub_items")};\n`]]
							)
							const readerSnap2 = snapWithObjects(reader.aSnap, [
								...snapshotObjectsOf(reader.aSnap),
								simpleViewSnapshotObj(
									reader.storedSchema,
									"pub_items_view",
									`SELECT "id" FROM "${pub.storedSchema}"."pub_items"`
								)
							])
							yield* writeSyntheticFolder(
								reader.folders,
								"2_reader_view",
								1,
								readerSnap2,
								[reader.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"0001.sql",
										`CREATE VIEW "${reader.storedSchema}"."pub_items_view" AS SELECT "id" FROM "${pub.storedSchema}"."pub_items";\n`
									]
								]
							)

							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const ran = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								ran.status,
								0,
								`two-root v1 bundle with reader sorting before publisher must succeed: ${Arr.join(ran.lines, "; ")}`
							)
							for (const r of [pub, reader]) {
								const st = yield* rows(
									target.member,
									target.name,
									`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${r.internals}.installation`
								)
								assert.deepEqual(st, ["ready|2"], `${r.root} must be upgraded to v2`)
							}
							const viewCnt = yield* rows(
								target.member,
								target.name,
								`SELECT count(*)::text FROM "${reader.storedSchema}"."pub_items_view"`
							)
							assert.deepEqual(viewCnt, ["0"])
							return
						}

						if (scenario === "freshTwoRootOnlineAtPositionOne") {
							const alphaRoot = rootForDb("FAlpha", target.name)
							const betaRoot = rootForDb("FBeta", target.name)
							const specs: ReadonlyArray<MultiRootSpec> = [
								{ root: alphaRoot, storedSchema: "StoredFAlpha", position: 0 },
								{ root: betaRoot, storedSchema: "StoredFBeta", position: 1 }
							]
							yield* resetDatabase(target.member, target.name, [alphaRoot, betaRoot])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [alphaRoot, betaRoot]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t2-" })
							const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 4)
							const alpha = roots[0] ?? assert.fail("expected alpha root")
							const beta = roots[1] ?? assert.fail("expected beta root")

							const betaOnlineObjects = [
								...removeIndexObject(
									snapshotObjectsOf(beta.aSnap),
									beta.storedSchema,
									"MediaContentName__contentName__idx"
								),
								indexSnapshotObj(
									beta.storedSchema,
									"MediaFile",
									"MediaFile__ext_pos1__idx",
									"extension"
								)
							]
							const betaSnap2 = snapWithObjects(beta.aSnap, betaOnlineObjects)
							yield* writeSyntheticFolder(
								beta.folders,
								"2_online_v1",
								1,
								betaSnap2,
								[beta.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"001.sql",
										`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS "${beta.storedSchema}"."MediaContentName__contentName__idx";\n`
									],
									[
										"002.sql",
										`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__ext_pos1__idx" ON "${beta.storedSchema}"."MediaFile" USING btree ("extension");\n`
									],
									["003.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
								]
							)
							const betaSnap3 = snapWithObjects(betaSnap2, [
								...betaOnlineObjects,
								simpleTableSnapshotObj(beta.storedSchema, "after_online_pos1")
							])
							yield* writeSyntheticFolder(
								beta.folders,
								"3_after_online",
								2,
								betaSnap3,
								[beta.aSnap.own],
								{ kind: "alone", why: "same" },
								[["001.sql", `${simpleTableSql(beta.storedSchema, "after_online_pos1")};\n`]]
							)

							const ran = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								ran.status,
								0,
								`fresh two-root v1 chain with online folder at position 1 must succeed: ${Arr.join(ran.lines, "; ")}`
							)
							for (const r of [alpha, beta]) {
								const st = yield* rows(
									target.member,
									target.name,
									`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${r.internals}.installation`
								)
								assert.deepEqual(st, ["ready|2"])
							}
							const betaGens = yield* rows(
								target.member,
								target.name,
								`SELECT generation_ordinal::text || ':' || folder FROM ${beta.internals}.generation ORDER BY generation_ordinal`
							)
							assert.deepEqual(betaGens, ["0:1_init", "1:2_online_v1", "2:3_after_online"])
							const idxValid = yield* rows(
								target.member,
								target.name,
								`SELECT ix.indisvalid::text FROM pg_catalog.pg_index ix JOIN pg_catalog.pg_class c ON c.oid = ix.indexrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${beta.storedSchema}' AND c.relname = 'MediaFile__ext_pos1__idx'`
							)
							assert.deepEqual(idxValid, ["true"])
							return
						}

						if (scenario === "interruptedOnlineV1DropIndexResumesEqualToClean") {
							const root = rootForDb("ResOnline", target.name)
							const storedSchema = "StoredResOnline"
							const specs: ReadonlyArray<MultiRootSpec> = [{ root, storedSchema, position: 0 }]
							yield* resetDatabase(target.member, target.name, [root])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [root]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t3-" })
							const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 3)
							const inst = roots[0] ?? assert.fail("expected root")
							const onlineObjs = [
								...removeIndexObject(
									snapshotObjectsOf(inst.aSnap),
									storedSchema,
									"MediaContentName__contentName__idx"
								),
								indexSnapshotObj(storedSchema, "MediaFile", "MediaFile__resumed__idx", "extension")
							]
							const onlineSnap = snapWithObjects(inst.aSnap, onlineObjs)
							const onlineFiles: ReadonlyArray<readonly [string, string]> = [
								[
									"001.sql",
									`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS "${storedSchema}"."MediaContentName__contentName__idx";\n`
								],
								[
									"002.sql",
									`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__resumed__idx" ON "${storedSchema}"."MediaFile" USING btree ("extension");\n`
								],
								["003.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
							]

							const cleanInit = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(cleanInit.status, 0, `clean v1 init: ${Arr.join(cleanInit.lines, "; ")}`)
							yield* writeSyntheticFolder(
								inst.folders,
								"2_drop_idx_online",
								1,
								onlineSnap,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								onlineFiles
							)
							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const cleanUp = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								cleanUp.status,
								0,
								`clean uninterrupted run: ${Arr.join(cleanUp.lines, "; ")}`
							)
							const schemas = [storedSchema, root, inst.internalsName]
							const cleanOracle = yield* fullV2Oracle(
								target.member,
								target.name,
								schemas,
								inst.internalsName
							)

							yield* resetDatabase(target.member, target.name, [root])
							yield* fs.remove(`${inst.folders}/2_drop_idx_online`, { recursive: true })
							yield* writeBundleAdmins(baseTree, dir, specs, 3)
							const secondInit = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								secondInit.status,
								0,
								`second v1 init: ${Arr.join(secondInit.lines, "; ")}`
							)
							yield* writeSyntheticFolder(
								inst.folders,
								"2_drop_idx_online",
								1,
								onlineSnap,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								onlineFiles
							)
							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)

							const cutRun = yield* Effect.scoped(
								Effect.gen(function* () {
									const proxy = yield* pgWireProxy(
										target.member,
										{ kind: "fast" },
										{
											kind: "severOnQuery",
											matchSql: 'CREATE INDEX CONCURRENTLY "MediaFile__resumed__idx"'
										}
									)
									return yield* runBinOverProxy(
										checkoutRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "60"],
										proxy.port,
										target.name
									)
								})
							)
							assert.notEqual(
								cutRun.status,
								0,
								"sever after DROP INDEX CONCURRENTLY must interrupt migrate"
							)
							yield* waitNoOtherBackends(target.member, target.name)
							const droppedIdx = yield* rows(
								target.member,
								target.name,
								`SELECT count(*)::text FROM pg_catalog.pg_indexes WHERE schemaname = '${storedSchema}' AND indexname = 'MediaContentName__contentName__idx'`
							)
							assert.deepEqual(
								droppedIdx,
								["0"],
								"first DROP INDEX CONCURRENTLY must have committed"
							)
							const stillV1 = yield* rows(
								target.member,
								target.name,
								`SELECT state FROM ${inst.internals}.installation`
							)
							assert.deepEqual(
								stillV1,
								["ready"],
								"database must still be v1 after interrupted online folder"
							)

							const resumed = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								resumed.status,
								0,
								`new CLI must resume its own interrupted online v1 folder: ${Arr.join(resumed.lines, "; ")}`
							)
							const resumedOracle = yield* fullV2Oracle(
								target.member,
								target.name,
								schemas,
								inst.internalsName
							)
							assert.deepEqual(
								resumedOracle,
								cleanOracle,
								"resumed online v1 folder + upgrade must equal uninterrupted run byte-for-byte"
							)
							return
						}

						if (scenario === "secondRootRefusedLeavesFirstRootAtV1AndOldCliWorks") {
							const alphaRoot = rootForDb("PAlpha", target.name)
							const betaRoot = rootForDb("PBeta", target.name)
							const specs: ReadonlyArray<MultiRootSpec> = [
								{ root: alphaRoot, storedSchema: "StoredPAlpha", position: 0 },
								{ root: betaRoot, storedSchema: "StoredPBeta", position: 1 }
							]
							yield* resetDatabase(target.member, target.name, [alphaRoot, betaRoot])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [alphaRoot, betaRoot]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t4-" })
							const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 3)
							const alpha = roots[0] ?? assert.fail("expected alpha root")
							const beta = roots[1] ?? assert.fail("expected beta root")

							const initRan = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(initRan.status, 0, `v1 init failed: ${Arr.join(initRan.lines, "; ")}`)

							const checkFirstStillV1AndOldCliWorks = (label: string) =>
								Effect.gen(function* () {
									const alphaFmt = yield* rows(
										target.member,
										target.name,
										`SELECT
											EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${alpha.internalsName}' AND c.relname = 'installation' AND a.attname = 'state' AND a.attnum > 0 AND NOT a.attisdropped)::text
											|| '|' ||
											EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${alpha.internalsName}' AND c.relname = 'installation' AND a.attname = 'internals_version' AND a.attnum > 0 AND NOT a.attisdropped)::text`
									)
									assert.deepEqual(
										alphaFmt,
										["true|false"],
										`${label}: first root MUST still be v1 when second root is refused`
									)
								})

							yield* rows(
								target.member,
								target.name,
								`SELECT ${beta.internals}.transition('ready', 'migrating')`
							)
							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const refusedMigrating = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(refusedMigrating.status, 1)
							assert.ok(
								Arr.some(refusedMigrating.lines, Str.includes("GZ0917")),
								`expected GZ0917 for Beta migrating: ${Arr.join(refusedMigrating.lines, "; ")}`
							)
							yield* checkFirstStillV1AndOldCliWorks("Beta migrating")
							yield* rows(
								target.member,
								target.name,
								`SELECT ${beta.internals}.transition('migrating', 'ready')`
							)

							yield* rows(
								target.member,
								target.name,
								`DROP INDEX CONCURRENTLY "${beta.storedSchema}"."MediaContentName__contentName__idx"`
							)
							const refusedDrift = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(refusedDrift.status, 1)
							assert.ok(
								Arr.some(refusedDrift.lines, Str.includes("GZ0917")),
								`expected GZ0917 for Beta drift: ${Arr.join(refusedDrift.lines, "; ")}`
							)
							yield* checkFirstStillV1AndOldCliWorks("Beta drift")

							yield* writeBundleAdmins(baseTree, dir, specs, 3)
							const oldCliStillWorks = yield* runBinDirect(
								baseTree,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								oldCliStillWorks.status,
								0,
								`old v1 CLI must still work cleanly on untouched v1 bundle after refusal: ${Arr.join(oldCliStillWorks.lines, "; ")}`
							)

							yield* rows(
								target.member,
								target.name,
								`CREATE INDEX "MediaContentName__contentName__idx" ON "${beta.storedSchema}"."MediaContentName" USING btree ("contentName")`
							)
							yield* writeSyntheticFolder(
								beta.folders,
								"2_crossing",
								1,
								beta.aSnap,
								[beta.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"01-cross.sql",
										"-- grizzle-crossing-parallel: 1\n-- grizzle-phase: prepare\nSELECT 1;\n"
									],
									[
										"02-verify.sql",
										"-- grizzle-crossing-parallel: 1\n-- grizzle-phase: finalize\nSELECT 1;\n"
									]
								]
							)
							yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
							const refusedCrossing = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(refusedCrossing.status, 1)
							assert.ok(
								Arr.some(refusedCrossing.lines, Str.includes("GZ0917")),
								`expected GZ0917 for Beta pending v1 parallel crossing: ${Arr.join(refusedCrossing.lines, "; ")}`
							)
							yield* checkFirstStillV1AndOldCliWorks("Beta pending v1 crossing")
							return
						}

						if (scenario === "onlineV1PathOverRealCommittedChainFullSnapshots") {
							const root = rootForDb("OnV1Full", target.name)
							const storedSchema = "StoredOnV1Full"
							const specs: ReadonlyArray<MultiRootSpec> = [{ root, storedSchema, position: 0 }]
							yield* resetDatabase(target.member, target.name, [root])
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, [root]))
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t5-" })
							const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 4)
							const inst = roots[0] ?? assert.fail("expected root")
							const internalsRole = `${root}__internals`
							const grantees = [inst.reader, `l__${root}__timeback_writer_app`]

							const onlineObjs = [
								...removeIndexObject(
									snapshotObjectsOf(inst.aSnap),
									storedSchema,
									"MediaContentName__contentName__idx"
								),
								indexSnapshotObj(
									storedSchema,
									"MediaFile",
									"MediaFile__full_onv1__idx",
									"extension"
								)
							]
							const snap2 = snapWithObjects(inst.aSnap, onlineObjs)
							yield* writeSyntheticFolder(
								inst.folders,
								"2_online_v1",
								1,
								snap2,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"001.sql",
										`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS "${storedSchema}"."MediaContentName__contentName__idx";\n`
									],
									[
										"002.sql",
										`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__full_onv1__idx" ON "${storedSchema}"."MediaFile" USING btree ("extension");\n`
									],
									["003.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
								]
							)
							yield* writeSyntheticFolder(
								inst.folders,
								"3_replace_v1_fns",
								2,
								snap2,
								[inst.aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"001.sql",
										v1ReplaceInternalsSql(internalsRole, inst.internals, grantees, "diagnose")
									],
									[
										"002.sql",
										v1ReplaceInternalsSql(internalsRole, inst.internals, grantees, "fence")
									],
									[
										"003.sql",
										v1ReplaceInternalsSql(internalsRole, inst.internals, grantees, "lease_binding")
									]
								]
							)

							const cutFresh = yield* Effect.scoped(
								Effect.gen(function* () {
									const proxy = yield* pgWireProxy(
										target.member,
										{ kind: "fast" },
										{
											kind: "severOnQuery",
											matchSql: 'CREATE INDEX CONCURRENTLY "MediaFile__full_onv1__idx"'
										}
									)
									return yield* runBinOverProxy(
										checkoutRoot,
										dir,
										["migrate", "grizzle.config.ts", "--lock-wait", "60"],
										proxy.port,
										target.name
									)
								})
							)
							assert.notEqual(cutFresh.status, 0, "cut mid-onlineV1 on fresh DB must fail client")
							yield* waitNoOtherBackends(target.member, target.name)

							const resumedFresh = yield* runBinDirect(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								resumedFresh.status,
								0,
								`onlineV1 full-snapshot chain must resume and finish cleanly: ${Arr.join(resumedFresh.lines, "; ")}`
							)
							const ver = yield* rows(
								target.member,
								target.name,
								`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${inst.internals}.installation`
							)
							assert.deepEqual(ver, ["ready|2"])
							const gens = yield* rows(
								target.member,
								target.name,
								`SELECT generation_ordinal::text || ':' || folder FROM ${inst.internals}.generation ORDER BY generation_ordinal`
							)
							assert.deepEqual(gens, ["0:1_init", "1:2_online_v1", "2:3_replace_v1_fns"])
							const fnDefs = yield* rows(
								target.member,
								target.name,
								`SELECT p.proname || ':' || (pg_catalog.pg_get_functiondef(p.oid) LIKE '%lifecycle%')::text FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '${inst.internalsName}' AND p.proname IN ('diagnose', 'fence', 'lease_binding') ORDER BY p.proname`
							)
							assert.deepEqual(fnDefs, ["diagnose:true", "fence:true", "lease_binding:true"])
							return
						}

						if (scenario === "standardsProdFourRootShapeReplay") {
							const alphaRoot = rootForDb("SPAlpha", target.name)
							const lcRoot = rootForDb("SPLearn", target.name)
							const bpRoot = rootForDb("SPBlue", target.name)
							const mcpRoot = rootForDb("SPMcp", target.name)
							assert.ok(
								bpRoot < lcRoot,
								"Blueprint must sort alphabetically before LearningCommons"
							)
							const specs: ReadonlyArray<MultiRootSpec> = [
								{ root: alphaRoot, storedSchema: "SPAlphaData", position: 0 },
								{ root: lcRoot, storedSchema: "SPLearnData", position: 1 },
								{ root: bpRoot, storedSchema: "SPBlueData", position: 2 },
								{ root: mcpRoot, storedSchema: "SPMcpData", position: 3 }
							]
							const allRoots = [alphaRoot, lcRoot, bpRoot, mcpRoot]
							yield* resetDatabase(target.member, target.name, allRoots)
							yield* Effect.addFinalizer(() =>
								Effect.ignore(resetDatabase(target.member, target.name, allRoots))
							)

							const writeStandardsProdFolders = (
								roots: ReadonlyArray<MaterializedBundleRoot>,
								includeTail: boolean
							) =>
								Effect.gen(function* () {
									const alpha = roots[0] ?? assert.fail("alpha")
									const lc = roots[1] ?? assert.fail("lc")
									const bp = roots[2] ?? assert.fail("bp")
									const mcp = roots[3] ?? assert.fail("mcp")

									yield* writeSyntheticFolder(
										alpha.folders,
										"2_standards_prod",
										1,
										alpha.aSnap,
										[alpha.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)
									yield* writeSyntheticFolder(
										alpha.folders,
										"3_v1_step",
										2,
										alpha.aSnap,
										[alpha.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)
									yield* writeSyntheticFolder(
										alpha.folders,
										"4_bp_step",
										3,
										alpha.aSnap,
										[alpha.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)
									yield* writeSyntheticFolder(
										lc.folders,
										"2_standards_prod",
										1,
										lc.aSnap,
										[lc.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)
									yield* writeSyntheticFolder(
										lc.folders,
										"3_v1_step",
										2,
										lc.aSnap,
										[lc.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)
									yield* writeSyntheticFolder(
										lc.folders,
										"4_bp_step",
										3,
										lc.aSnap,
										[lc.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)

									if (!includeTail) {
										return
									}

									yield* writeSyntheticFolder(
										alpha.folders,
										"5_lc_step",
										4,
										alpha.aSnap,
										[alpha.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", "SELECT 1;\n"]]
									)

									const lc5Objs = [
										...removeIndexObject(
											snapshotObjectsOf(lc.aSnap),
											lc.storedSchema,
											"MediaContentName__contentName__idx"
										),
										indexSnapshotObj(
											lc.storedSchema,
											"MediaFile",
											"MediaFile__lc5__idx",
											"extension"
										)
									]
									const lc5Snap = snapWithObjects(lc.aSnap, lc5Objs)
									yield* writeSyntheticFolder(
										lc.folders,
										"5_online_lc",
										4,
										lc5Snap,
										[lc.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"001.sql",
												`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__lc5__idx" ON "${lc.storedSchema}"."MediaFile" USING btree ("extension");\n`
											],
											[
												"002.sql",
												`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS "${lc.storedSchema}"."MediaContentName__contentName__idx";\n`
											],
											["003.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
										]
									)
									const lc6Snap = snapWithObjects(lc5Snap, [
										...lc5Objs,
										simpleTableSnapshotObj(lc.storedSchema, "lc_v6_pub")
									])
									yield* writeSyntheticFolder(
										lc.folders,
										"6_after_online_lc",
										5,
										lc6Snap,
										[lc.aSnap.own],
										{ kind: "alone", why: "same" },
										[["001.sql", `${simpleTableSql(lc.storedSchema, "lc_v6_pub")};\n`]]
									)

									const bp2Objs = [
										...removeIndexObject(
											snapshotObjectsOf(bp.aSnap),
											bp.storedSchema,
											"MediaContentName__contentName__idx"
										),
										indexSnapshotObj(
											bp.storedSchema,
											"MediaFile",
											"MediaFile__bp2__idx",
											"extension"
										)
									]
									const bp2Snap = snapWithObjects(bp.aSnap, bp2Objs)
									yield* writeSyntheticFolder(
										bp.folders,
										"2_online_bp",
										1,
										bp2Snap,
										[bp.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"001.sql",
												`-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS "${bp.storedSchema}"."MediaContentName__contentName__idx";\n`
											],
											[
												"002.sql",
												`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__bp2__idx" ON "${bp.storedSchema}"."MediaFile" USING btree ("extension");\n`
											],
											["003.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
										]
									)
									const bp3Objs = [
										...bp2Objs,
										indexSnapshotObj(
											bp.storedSchema,
											"MediaFile",
											"MediaFile__bp3__idx",
											"mediaDigest"
										)
									]
									const bp3Snap = snapWithObjects(bp2Snap, bp3Objs)
									yield* writeSyntheticFolder(
										bp.folders,
										"3_online_bp2",
										2,
										bp3Snap,
										[bp.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"001.sql",
												`-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "MediaFile__bp3__idx" ON "${bp.storedSchema}"."MediaFile" USING btree ("mediaDigest");\n`
											],
											["002.sql", "-- grizzle: new-transaction\nSELECT 1;\n"]
										]
									)
									const bp4Snap = snapWithObjects(bp3Snap, [
										...bp3Objs,
										simpleViewSnapshotObj(
											bp.storedSchema,
											"bp_reads_lc_v6",
											`SELECT "id" FROM "${lc.storedSchema}"."lc_v6_pub"`
										)
									])
									yield* writeSyntheticFolder(
										bp.folders,
										"4_after_online_bp",
										3,
										bp4Snap,
										[bp.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"001.sql",
												`CREATE VIEW "${bp.storedSchema}"."bp_reads_lc_v6" AS SELECT "id" FROM "${lc.storedSchema}"."lc_v6_pub";\n`
											]
										]
									)

									const mcp2Snap = snapWithObjects(mcp.aSnap, [
										...snapshotObjectsOf(mcp.aSnap),
										simpleViewSnapshotObj(
											mcp.storedSchema,
											"mcp_reads_both",
											`SELECT a."mediaDigest" FROM "${alpha.storedSchema}"."MediaFile" a UNION ALL SELECT l."mediaDigest" FROM "${lc.storedSchema}"."MediaFile" l`
										)
									])
									yield* writeSyntheticFolder(
										mcp.folders,
										"2_v1_step",
										1,
										mcp2Snap,
										[mcp.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"001.sql",
												`CREATE VIEW "${mcp.storedSchema}"."mcp_reads_both" AS SELECT a."mediaDigest" FROM "${alpha.storedSchema}"."MediaFile" a UNION ALL SELECT l."mediaDigest" FROM "${lc.storedSchema}"."MediaFile" l;\n`
											]
										]
									)
								})

							const dirFresh = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-sp-fresh-" })
							const freshRoots = yield* writeMultiRootV1Bundle(
								baseTree,
								checkoutRoot,
								dirFresh,
								specs,
								4
							)
							yield* writeStandardsProdFolders(freshRoots, true)
							const freshRan = yield* runBinDirect(
								checkoutRoot,
								dirFresh,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								freshRan.status,
								0,
								`empty DB replay of 4-root standards-prod shape must succeed: ${Arr.join(freshRan.lines, "; ")}`
							)
							const expectedCounts: ReadonlyArray<readonly [MaterializedBundleRoot, number]> = [
								[freshRoots[0] ?? assert.fail("a"), 5],
								[freshRoots[1] ?? assert.fail("l"), 6],
								[freshRoots[2] ?? assert.fail("b"), 4],
								[freshRoots[3] ?? assert.fail("m"), 2]
							]
							for (const [r, expectedGenCount] of expectedCounts) {
								const st = yield* rows(
									target.member,
									target.name,
									`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${r.internals}.installation`
								)
								assert.deepEqual(st, ["ready|2"], `fresh ${r.root} at v2`)
								const cnt = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM ${r.internals}.generation`
								)
								assert.deepEqual(
									cnt,
									[String(expectedGenCount)],
									`fresh ${r.root} generation count`
								)
							}

							yield* resetDatabase(target.member, target.name, allRoots)
							const dirStanding = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-r3-sp-standing-"
							})
							const standingRoots = yield* writeMultiRootV1Bundle(
								baseTree,
								checkoutRoot,
								dirStanding,
								specs,
								3
							)
							yield* writeStandardsProdFolders(standingRoots, false)
							const standingInit = yield* runBinDirect(
								baseTree,
								dirStanding,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								standingInit.status,
								0,
								`standing v1 bundle init failed: ${Arr.join(standingInit.lines, "; ")}`
							)
							yield* writeStandardsProdFolders(standingRoots, true)
							yield* writeBundleAdmins(checkoutRoot, dirStanding, specs, 4)
							const standingUp = yield* runBinDirect(
								checkoutRoot,
								dirStanding,
								["migrate", "grizzle.config.ts", "--lock-wait", "60"],
								target.member,
								target.name
							)
							assert.equal(
								standingUp.status,
								0,
								`standing v1 DB replay of 4-root standards-prod shape must succeed: ${Arr.join(standingUp.lines, "; ")}`
							)
							for (const [idx, expectedGenCount] of [
								[0, 5],
								[1, 6],
								[2, 4],
								[3, 2]
							] as const) {
								const r = standingRoots[idx] ?? assert.fail("standing root")
								const st = yield* rows(
									target.member,
									target.name,
									`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${r.internals}.installation`
								)
								assert.deepEqual(st, ["ready|2"], `standing ${r.root} at v2`)
								const cnt = yield* rows(
									target.member,
									target.name,
									`SELECT count(*)::text FROM ${r.internals}.generation`
								)
								assert.deepEqual(
									cnt,
									[String(expectedGenCount)],
									`standing ${r.root} generation count`
								)
							}
							return
						}

						const root = rootForDb("DrainLoop", target.name)
						const storedSchema = "StoredDrainLoop"
						const specs: ReadonlyArray<MultiRootSpec> = [{ root, storedSchema, position: 0 }]
						yield* resetDatabase(target.member, target.name, [root])
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(target.member, target.name, [root]))
						)
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-r3-t7-" })
						const roots = yield* writeMultiRootV1Bundle(baseTree, checkoutRoot, dir, specs, 3)
						const inst = roots[0] ?? assert.fail("expected root")
						const initRan = yield* runBinDirect(
							baseTree,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name
						)
						assert.equal(initRan.status, 0, `v1 init failed: ${Arr.join(initRan.lines, "; ")}`)

						const oldMemberRows = yield* rows(
							target.member,
							target.name,
							`SELECT encode(member, 'hex') FROM ${inst.internals}.contract_member WHERE login = '${inst.reader}' LIMIT 1`
						)
						const oldMemberHex = oldMemberRows[0] ?? assert.fail("expected reader member")
						yield* rows(
							target.member,
							target.name,
							`INSERT INTO ${inst.internals}.binding_lease (deployment, login, member) VALUES ('dep-v1-stale', '${inst.reader}', decode('${oldMemberHex}', 'hex'))`
						)

						const newMemberHex = Str.repeat(64)("5")
						const newMembers = [
							{ login: inst.reader, member: newMemberHex },
							{ login: `l__${root}__timeback_writer_app`, member: Str.repeat(64)("6") }
						]
						const sortedNewMembers = Arr.sort(
							newMembers,
							Order.mapInput(Order.String, (m: { readonly login: string }) => m.login)
						)
						const newCid = contractId(
							Arr.map(sortedNewMembers, (m) => ({
								login: m.login,
								member: Uint8Array.fromHex(m.member)
							}))
						)
						const retiringSnapText = textOf({
							...inst.aSnap.snapshot,
							accepted: [{ id: newCid, members: sortedNewMembers }],
							generation: { contract: newCid, ordinal: 1 },
							window: { kind: "alone", why: "breaking" }
						})
						const f2Dir = `${inst.folders}/2_retire_v1`
						yield* fs.makeDirectory(f2Dir, { recursive: true })
						yield* fs.writeFileString(`${f2Dir}/snapshot.json`, retiringSnapText)
						yield* fs.writeFileString(`${f2Dir}/001.sql`, "SELECT 1;\n")

						yield* writeBundleAdmins(checkoutRoot, dir, specs, 4)
						const migBlocked = yield* runBinDirect(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60"],
							target.member,
							target.name
						)
						assert.equal(
							migBlocked.status,
							1,
							`migrate over leased retiring v1 folder must refuse GZ0918: ${Arr.join(migBlocked.lines, "; ")}`
						)
						assert.ok(
							Arr.some(
								migBlocked.lines,
								(l) => Str.includes("GZ0918")(l) && Str.includes("dep-v1-stale")(l)
							),
							`expected GZ0918 naming dep-v1-stale: ${Arr.join(migBlocked.lines, "; ")}`
						)

						const drained = yield* runBinDirect(
							checkoutRoot,
							dir,
							["drain", "grizzle.config.ts", "dep-v1-stale"],
							target.member,
							target.name
						)
						assert.equal(
							drained.status,
							0,
							`grizzle drain must operate on v1 to break the GZ0918/GZ0941 loop: ${Arr.join(drained.lines, "; ")}`
						)
						const stillV1AfterDrain = yield* rows(
							target.member,
							target.name,
							`SELECT state FROM ${inst.internals}.installation`
						)
						assert.deepEqual(stillV1AfterDrain, ["ready"], "drain leaves database at v1")

						yield* rows(
							target.member,
							target.name,
							`INSERT INTO ${inst.internals}.binding_lease (deployment, login, member) VALUES ('dep-v1-live-a', '${inst.reader}', decode('${oldMemberHex}', 'hex')), ('dep-v1-live-b', '${inst.reader}', decode('${oldMemberHex}', 'hex'))`
						)
						const migWithIntegratedDrain = yield* runBinDirect(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "60", "--drain-all"],
							target.member,
							target.name
						)
						assert.equal(
							migWithIntegratedDrain.status,
							0,
							`migrate --drain-all must drain v1 leases inside the retiring v1 folder cutover and upgrade to v2: ${Arr.join(migWithIntegratedDrain.lines, "; ")}`
						)
						assert.ok(
							Arr.some(
								migWithIntegratedDrain.lines,
								(l) => l === `${root} drained dep-v1-live-a: leases ended 1`
							) &&
								Arr.some(
									migWithIntegratedDrain.lines,
									(l) => l === `${root} drained dep-v1-live-b: leases ended 1`
								),
							`migrate --drain-all prints each v1 deployment drained during cutover: ${Arr.join(migWithIntegratedDrain.lines, "; ")}`
						)
						const leftAfterUpgrade = yield* rows(
							target.member,
							target.name,
							`SELECT count(*)::text FROM ${inst.internals}.binding_lease`
						)
						assert.deepEqual(
							leftAfterUpgrade,
							["0"],
							"all retired v1 leases ended during v1 -> v2 migrate --drain-all"
						)
						const finalSt = yield* rows(
							target.member,
							target.name,
							`SELECT (lifecycle).tag::text || '|' || internals_version::text FROM ${inst.internals}.installation`
						)
						assert.deepEqual(finalSt, ["ready|2"])
					})
				),
		oracle: {
			kind: "specification",
			name: "multi-root v1-prefix apply order, all-roots preflight, online v1 resume, full-snapshot onlineV1, 4-root standards-prod replay, and v1 drain"
		},
		box: "all 6 RETURN 3 failing-first scenarios plus v1 drain breaking the GZ0918/GZ0941 loop",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t\t\tconst orderedLocked =\n\t\t\t\t\t\tpassMode === "v2"\n\t\t\t\t\t\t\t? yield* inApplyOrder(locked)\n\t\t\t\t\t\t\t: Arr.sort(\n\t\t\t\t\t\t\t\t\tlocked,\n\t\t\t\t\t\t\t\t\tOrder.mapInput(Order.Number, (l: Locked) => l.admin.position)\n\t\t\t\t\t\t\t\t)',
				replacement: "\t\t\t\t\tconst orderedLocked = locked",
				why: "Running the v1 prefix in alphabetical name order instead of bundle apply order fails whenever a reader sorts before its publisher."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tif (\n\t\t\t\t\t\t!nextIsResumableOnlineV1 &&\n\t\t\t\t\t\t(byRoot.length > 1 || hasPendingV1 || !allowPendingOnlineResume)\n\t\t\t\t\t) {\n\t\t\t\t\t\tyield* verifySnapshotCatalogMatch(\n\t\t\t\t\t\t\tmetered,\n\t\t\t\t\t\t\tl.root,\n\t\t\t\t\t\t\tlatestApplied.folder,\n\t\t\t\t\t\t\tlatestApplied.snapshotValue,\n\t\t\t\t\t\t\tpending\n\t\t\t\t\t\t)\n\t\t\t\t\t}",
				replacement:
					"\t\t\t\t\tvoid nextIsResumableOnlineV1\n\t\t\t\t\tvoid latestApplied\n\t\t\t\t\tvoid pending",
				why: "Skipping the preflight drift check in verifyV1RootPreflight lets Root A commit to v2 before Root B's drift is refused."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tconst nextIsResumableOnlineV1 =\n\t\t\t\t\t\tallowPendingOnlineResume &&\n\t\t\t\t\t\thasPendingV1 &&\n\t\t\t\t\t\tnextPending !== undefined &&\n\t\t\t\t\t\t!isParallelCrossing(nextPending) &&\n\t\t\t\t\t\thasMultiTransactionFiles(nextPending)",
				replacement: "\t\t\t\t\tconst nextIsResumableOnlineV1 = false",
				why: "Running the preflight drift check before resuming a pending online v1 folder causes the new CLI to refuse its own interrupted DROP INDEX CONCURRENTLY."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\tif (hasAnyV1Work) {\n\t\t\t\tconst preflight = yield* verifyAllRootsBeforeV1Work()\n\t\t\t\tif (preflight.hasPendingV1) {\n\t\t\t\t\tyield* runBundleV1Prefix()\n\t\t\t\t\tif (byRoot.length > 1) {\n\t\t\t\t\t\tfor (const l of applyOrdered) {\n\t\t\t\t\t\t\tif (v1Roots.get(l.root) === "v1") {\n\t\t\t\t\t\t\t\tyield* verifyV1RootPreflight(l, v1Counts.get(l.root) ?? 0, false)\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t}',
				replacement:
					"\t\t\tif (hasAnyV1Work) {\n\t\t\t\tvoid verifyAllRootsBeforeV1Work\n\t\t\t\tvoid verifyV1RootPreflight\n\t\t\t\tyield* runBundleV1Prefix()",
				why: "Skipping all-roots preflight before migrating roots to v2 lets Root A commit to v2 before Root B's migrating/drift refusal is detected."
			},
			{
				file: "packages/cli/src/format-migration.ts",
				original:
					'\t\t\tif (\n\t\t\t\t(fmt === "v1" && command !== "drain") ||\n\t\t\t\t(fmt === "v2DrainingState" && command !== "ready")\n\t\t\t) {',
				replacement:
					'\t\t\tif (fmt === "v1" || (fmt === "v2DrainingState" && command !== "ready")) {',
				why: "Refusing drain on v1 databases restores the GZ0918 <-> GZ0941 circular refusal on pending v1 retiring folders."
			}
		]
	}
)
