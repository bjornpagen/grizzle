/**
 * Live PostgreSQL 19 invariant & real-base differential test suite for `grizzle migrate` (`packages/cli/src/apply.ts`):
 *
 * Property 1 (`migrateReworkInvariantsHoldOnLivePg19`): exhaustive proof of every rework invariant on live PG19:
 * 1. `uniqueAttachAndCheckResume`: online folder with `CREATE UNIQUE INDEX CONCURRENTLY`, pre-final segment holding
 *    `ALTER TABLE ... ADD CONSTRAINT ... UNIQUE USING INDEX ...` + `CHECK (...) NOT VALID`, final tx `VALIDATE
 *    CONSTRAINT` failing `23514` on bad row, row fixed, run 2 resumes and completes without `55000`.
 * 2. `killAfterEveryOnlineStep`: drives real `grizzle migrate` subprocesses over the TCP wire proxy across BOTH:
 *    - a `planPreFinalTxSegment`-qualified `twoFlight` online folder (`2_twoflight_kill`), testing (a) TCP cut mid
 *      Flight 2 before `COMMIT` reaches PG (rolls back, names `0001.sql`), (b0) TCP cut dropping all Flight 2 replies
 *      before the `SET LOCAL` reply after PG committed Flight 2 (names `bounding migration lock wait`, resume skips
 *      DDL), (b1) TCP cut dropping ONLY the `COMMIT` reply after PG committed Flight 2 (names `committing pre-online
 *      statements`, resume skips DDL), (b2) TCP cut dropping replies from `0002.sql` onward after PG committed Flight 2
 *      (names `0002.sql`, resume skips DDL), and (c) blocked pipelined Flight 2 rollback under `SET LOCAL lock_timeout`
 *      (holder keeps `ACCESS SHARE` on `tf_gate`; proxy captures the backend PID from `BackendKeyData` and fires
 *      `onCommitForwarded` on the Flight 2 `COMMIT` frame; PostgreSQL aborts the blocked segment on `lock_timeout` and
 *      rolls back whole with zero dependence on `--lock-wait`, and the resume converges), each resuming to real
 *      `main`'s exact final catalog, table rows, and `migration_history`;
 *    - `alterOnlineFolderFiles` (3 `perFile` pre-final tx segments + 2 `-- grizzle: no-transaction` concurrent index
 *      builds with real mid-build `SIGKILL` leaving genuine `indisvalid = false` indexes).
 * 3. `resumeNoLockOnAppliedSegment`: resumes a qualifying multi-table pre-final segment while another session holds
 *    `ACCESS SHARE` on the already-applied table; completes without `Busy`, and the wire proxy confirms zero `ALTER
 *    TABLE` statements targeting that table were transmitted.
 * 4. `resumeNoLockOnValidIndex`: resumes with a valid index already built while another session holds `SHARE ROW
 *    EXCLUSIVE` on its table; proxy severs immediately if any `INDEX CONCURRENTLY` DDL is sent; returns status 0 with
 *    zero index DDL transmitted.
 * 5. `bundleFailureBeforeRetirementBarrier`: bundle of two installations (`AlphaBundle` pos 0, `TimebackLists` pos 1);
 *    `AlphaBundle`'s folder has a failing file (`23505`), `TimebackLists`'s folder retires a contract while a session
 *    holds `TimebackLists`'s `call_gate` -> fails immediately with `AlphaBundle`'s `GZ0922 ...: 23505`, no `GZ0931`,
 *    exactly 1 rollback, O(1) wire round trips, and the wire proxy directly observes zero retirement-barrier `ACCESS
 *    EXCLUSIVE` statements sent. Also verifies earlier folder file error beats a later folder's `Leased`.
 * 6. `memberConflictBeforeLaterFolderFailure`: single installation, folder 1 re-accepts a contract with a conflicting
 *    stored `contract_member` (`Diverged`), folder 2 has a failing file (`22012`) -> answers `Diverged`.
 * 7. `onlineCommitFenceAndMembers`: verifies `commitOnlineFolder` refuses `OwnerBridges` (`GZ0924`) when the
 *    migrating role owns an external schema and refuses conflicting `contract_member` (`Diverged`).
 * 8. `intraSegmentFlipMatchesMain`: online folder with (a) `CREATE TABLE` followed by `ADD COLUMN` for an existing
 *    column in one segment and (b) `CREATE EXTENSION pg_trgm` followed by `CREATE FUNCTION similarity(int4)` in one
 *    segment -> outcome, catalog, and rows equal real `main`, with `CREATE TABLE` transmitted once on the wire and
 *    `ADD COLUMN` / `similarity(int4)` skipped without an aborted write flight.
 * 9. `implicitObjectCollisionMatchesMain`: online folders colliding on implicit PG objects (`t_pkey` index from
 *    `CREATE TABLE ... PRIMARY KEY`, `t_id_seq` identity sequence, `_t` array type, `UNIQUE USING INDEX` rename,
 *    `CREATE TABLE ... PARTITION OF` cloned index, `GENERATED ... AS IDENTITY (SEQUENCE NAME ...)`, form-feed
 *    `SEQUENCE\fNAME` / `PARTITION\fOF` whitespace, `CREATE INDEX` and `ADD COLUMN ... UNIQUE` on partitioned tables,
 *    and `ADD COLUMN` propagation on inherited tables) -> exit status, diagnostic, catalog, and rows equal real
 *    `main` verbatim.
 * 10. `preFinalWriteFlightFailureSingleAttempt`: qualifying pre-final segment where file 2 (`CREATE UNIQUE INDEX`)
 *     fails `23505` -> ONE attempt, `main`'s exact `GZ0922` diagnostic, 1 rollback, zero leaked objects, and each file
 *     transmitted AT MOST ONCE as counted directly on the wire proxy.
 * 11. `preFinalWriteFlightCancelRefusesWithoutCommit`: qualifying pre-final segment whose backend is cancelled via
 *     `pg_cancel_backend` (`57014`) mid-write-flight -> exits 70 with `GZ0922 ... 57014`, NOTHING committed, and file 1
 *     transmitted AT MOST ONCE on the wire proxy.
 *
 * Property 2 (`migrateMatchesRealMainAcrossGeneratedCases`): real differential property extracting actual `main`
 * (`27be2d49bd`)'s unmodified `packages/cli` and `packages/run` via `git archive` and running EVERY `grizzle migrate`
 * on the base side (setup `1_init` and `2_b` included!) through `baseTree`'s `bin.ts` against the rework across the
 * 269-file `1_init`, single-transaction batches (with rows, `RENAME`, triggers, `DO`), precedence/lock-timeout, and
 * genuinely generated online segments drawn from `ParsedPreFinalDdl` constructors with colliding targets and implicit
 * objects, comparing exit code, output lines, full catalog, table ROWS, and `migration_history`.
 *
 * Oracle: PostgreSQL 19 catalog/rows/wire protocol and unmodified `main` (`27be2d49bd`) `grizzle migrate`.
 */

import { contractId, textOf } from "@bjornpagen/grizzle-engine/protocol"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { awaitFact } from "@bjornpagen/testing/fact"
import type { Reached } from "@bjornpagen/testing/features"
import {
	boolean,
	constant,
	element,
	finite,
	type Gen,
	int,
	weighted
} from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Option,
	Order,
	Predicate,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import {
	newTransactionHeader,
	noTransactionHeader,
	partitionOnlineFiles,
	planPreFinalTxSegment
} from "#cli/apply.ts"
import { asSuperuser, client, dropRoles, grizzle, query, rows } from "#test/pg/cli/cli.fixtures.ts"
import {
	parseSnapshot,
	pgWireProxy,
	qtiProjectForRoot,
	qtiProjectForRootWithFormat,
	rootForDb,
	runBinDirect,
	runBinOverProxy,
	writeAdminWithBuildReport
} from "#test/pg/cli/pg-wire-proxy.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the migrate invariants & differential test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const baseCommitPin = "27be2d49bdb797510a7fb887a520eb571ac7149e"

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-invariants",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const strayMember = "00000000000000000000000000000000000000000000000000000000000000ff"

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
git --git-dir="$gitdir" archive "$pin" -- packages/cli packages/run package.json test/fixtures/apply test/fixtures/next-gate | tar -x -C "$out"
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

/** Extracts unmodified `main` (`27be2d49bd`) `packages/cli` and `packages/run` into a scoped temp tree. */
const extractBaseMainTree = (checkoutRoot: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const out = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-base-main-" })
		const [stderr, exitCode] = yield* Effect.scoped(
			Effect.gen(function* () {
				const handle = yield* spawner.spawn(
					ChildProcess.make(
						"bash",
						["-c", extractBaseScript, "bash", checkoutRoot, baseCommitPin, out],
						{
							cwd: checkoutRoot,
							stdin: "ignore"
						}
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

type ParsedSnap = ReturnType<typeof parseSnapshot>

/**
 * Replaces the v1 `<internals>.installation` object in `snap` with `checkoutRoot`'s v2 `<internals>.installation`
 * object (keeping `snap`'s contract id, accepted set, and user objects untouched) for synthetic folders drafted after
 * a v2 `grizzle migrate` has already upgraded `1_init` to internals format v2.
 */
const draftedV2Snap = Effect.fn("draftedV2Snap")(function* (
	checkoutRoot: string,
	instRoot: string,
	snap: ParsedSnap
) {
	const fs = yield* FileSystem.FileSystem
	const internalsName = `__grizzle__${instRoot}`
	const rawV2 = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`)
	const v2Snap = parseSnapshot(Str.replaceAll("TimebackLists", instRoot)(rawV2)).snapshot
	const isInst = (o: unknown): boolean =>
		Predicate.isObject(o) &&
		Predicate.hasProperty(o, "kind") &&
		o.kind === "table" &&
		Predicate.hasProperty(o, "key") &&
		Predicate.isObject(o.key) &&
		Predicate.hasProperty(o.key, "parts") &&
		Arr.isArray(o.key.parts) &&
		o.key.parts[0] === internalsName &&
		o.key.parts[1] === "installation"
	const v2InstOpt =
		Predicate.isObject(v2Snap) &&
		Predicate.hasProperty(v2Snap, "objects") &&
		Arr.isArray(v2Snap.objects)
			? Arr.findFirst(v2Snap.objects, isInst)
			: Option.none()
	const v2Inst = Option.getOrElse(v2InstOpt, () =>
		assert.fail("expected v2 installation object in test/fixtures/apply/a/snapshot.json")
	)
	const oldObjs =
		Predicate.isObject(snap.snapshot) &&
		Predicate.hasProperty(snap.snapshot, "objects") &&
		Arr.isArray(snap.snapshot.objects)
			? snap.snapshot.objects
			: []
	const nextObjs = Arr.map(oldObjs, (o) => (isInst(o) ? v2Inst : o))
	return parseSnapshot(
		textOf({
			...snap.snapshot,
			objects: nextObjs
		})
	)
})

const writeFolder = Effect.fn("writeFolder")(function* (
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

const runMigrate = (
	checkoutRoot: string,
	dir: string,
	member: PgMember,
	database: string,
	lockWaitSeconds: number
) =>
	grizzle(
		checkoutRoot,
		dir,
		["migrate", "grizzle.config.ts", "--lock-wait", String(lockWaitSeconds)],
		member,
		database,
		asSuperuser
	)

/** V1 installation row shape captured from a pinned `27be2d49bd` database. */
interface V1InstallationRow {
	readonly state: "ready" | "migrating"
	readonly adviceMode: "Off" | "On"
}

/** V2 installation row shape captured from a Step 1 v2 database. */
interface V2InstallationRow {
	readonly tag: "ready" | "migrating_crossing" | "staging" | "applying_serving" | "applying_fenced"
	readonly stagingCount: number
	readonly applyingCount: number
	readonly adviceMode: "Off" | "On"
	readonly internalsVersion: number
}

interface SharedCatalogFields {
	readonly schemas: ReadonlyArray<string>
	readonly relations: ReadonlyArray<string>
	readonly columns: ReadonlyArray<string>
	readonly constraints: ReadonlyArray<string>
	readonly types: ReadonlyArray<string>
	readonly domainConstraints: ReadonlyArray<string>
	readonly views: ReadonlyArray<string>
	readonly policies: ReadonlyArray<string>
	readonly triggers: ReadonlyArray<string>
	readonly indexes: ReadonlyArray<string>
	readonly functions: ReadonlyArray<string>
	readonly tableRows: ReadonlyArray<readonly [string, ReadonlyArray<string>]>
	readonly generations: ReadonlyArray<string>
	readonly receipts: ReadonlyArray<string>
	readonly accepted: ReadonlyArray<string>
	readonly members: ReadonlyArray<string>
}

interface V1CatalogSnapshot extends SharedCatalogFields {
	readonly installation: ReadonlyArray<V1InstallationRow>
}

interface V2CatalogSnapshot extends SharedCatalogFields {
	readonly installation: ReadonlyArray<V2InstallationRow>
	readonly formatHistory: ReadonlyArray<string>
	readonly installationAttrDefs: ReadonlyArray<string>
	readonly installationHasMissing: ReadonlyArray<string>
}

const parseV1State = (raw: string): "ready" | "migrating" => {
	if (raw === "ready" || raw === "migrating") {
		return raw
	}
	return assert.fail(`unexpected v1 installation.state: ${raw}`)
}

const parseV2Tag = (
	raw: string
): "ready" | "migrating_crossing" | "staging" | "applying_serving" | "applying_fenced" => {
	if (
		raw === "ready" ||
		raw === "migrating_crossing" ||
		raw === "staging" ||
		raw === "applying_serving" ||
		raw === "applying_fenced"
	) {
		return raw
	}
	return assert.fail(`unexpected v2 installation.lifecycle.tag: ${raw}`)
}

const parseAdviceMode = (raw: string): "Off" | "On" => {
	if (raw === "Off" || raw === "On") {
		return raw
	}
	return assert.fail(`unexpected installation.advice_mode: ${raw}`)
}

/**
 * Explicit, total v1 -> v2 catalog snapshot projection for the Step 1 frozen-pin rule: preserves every user catalog
 * object, table row, generation, receipt (including every `1_init` receipt), accepted contract, and member verbatim,
 * maps each v1 `installation` row (`ready` -> `ready`, `migrating` -> `migrating_crossing`, empty arms,
 * `internals_version = 2`), and projects the v2 `format_history` and zero-rewrite metadata (`pg_attrdef = []`,
 * `atthasmissing = []`). Once Step 1 lands on `main`, `baseCommitPin` is re-pinned to the `main` containing Step 1.
 */
const projectV1SnapshotToV2 = (
	v1: V1CatalogSnapshot,
	expectedFormatDigest: string
): V2CatalogSnapshot => {
	const installation: ReadonlyArray<V2InstallationRow> = Arr.map(v1.installation, (row) => {
		const tag: "ready" | "migrating_crossing" =
			row.state === "ready" ? "ready" : "migrating_crossing"
		return {
			tag,
			stagingCount: 0,
			applyingCount: 0,
			adviceMode: row.adviceMode,
			internalsVersion: 2
		}
	})
	return {
		schemas: v1.schemas,
		relations: v1.relations,
		columns: v1.columns,
		constraints: v1.constraints,
		types: v1.types,
		domainConstraints: v1.domainConstraints,
		views: v1.views,
		policies: v1.policies,
		triggers: v1.triggers,
		indexes: v1.indexes,
		functions: v1.functions,
		tableRows: v1.tableRows,
		generations: v1.generations,
		receipts: v1.receipts,
		accepted: v1.accepted,
		members: v1.members,
		installation,
		formatHistory: Arr.isReadonlyArrayNonEmpty(v1.installation)
			? [`2|${expectedFormatDigest}`]
			: [],
		installationAttrDefs: [],
		installationHasMissing: []
	}
}

const formatDigestPattern = regex('"formatDigest":\\s*"([0-9a-f]{64})"')

/** Reads the compiled v2 `formatUpgrade.formatDigest` from `test/fixtures/apply/history.json`. */
const readV2FormatDigest = Effect.fn("readV2FormatDigest")(function* (checkoutRoot: string) {
	const fs = yield* FileSystem.FileSystem
	const raw = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
	const match = formatDigestPattern.exec(raw)
	const digest = match?.[1]
	if (digest === undefined) {
		return assert.fail("expected formatUpgrade.formatDigest in test/fixtures/apply/history.json")
	}
	return digest
})

const sharedCatalogFields = (
	q: (sql: string) => Effect.Effect<ReadonlyArray<string>>,
	internals: string,
	generationOrdinalCol: "ordinal" | "generation_ordinal"
) =>
	Effect.gen(function* () {
		const schemas = yield* q(
			`SELECT nspname FROM pg_catalog.pg_namespace
WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema' AND nspname <> 'public'
ORDER BY 1`
		)
		const relations = yield* q(
			`SELECT n.nspname, c.relname, c.relkind::text, c.relrowsecurity::text
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema' AND n.nspname <> 'public' AND n.nspname <> 'pageinspect_ext' AND n.nspname <> 'vector_ext' AND n.nspname NOT LIKE '\\_\\_grizzle\\_\\_%'
ORDER BY 1, 2`
		)
		const columns = yield* q(
			`SELECT c.relname, a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull::text
FROM pg_catalog.pg_attribute a
JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored' AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY 1, a.attnum`
		)
		const constraints = yield* q(
			`SELECT c.relname, con.conname, con.contype::text, con.convalidated::text, pg_catalog.pg_get_constraintdef(con.oid)
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored'
ORDER BY 1, 2`
		)
		const types = yield* q(
			`SELECT t.typname, t.typtype::text, pg_catalog.format_type(t.typbasetype, t.typtypmod), t.typnotnull::text
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'TimebackStored' AND t.typtype IN ('d', 'c')
ORDER BY 1`
		)
		const domainConstraints = yield* q(
			`SELECT t.typname, con.conname, con.contype::text, con.convalidated::text, pg_catalog.pg_get_constraintdef(con.oid)
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_type t ON t.oid = con.contypid
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'TimebackStored'
ORDER BY 1, 2`
		)
		const views = yield* q(
			`SELECT c.relname, pg_catalog.pg_get_viewdef(c.oid, true)
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored' AND c.relkind = 'v'
ORDER BY 1`
		)
		const policies = yield* q(
			`SELECT c.relname, p.polname, p.polcmd::text, p.polpermissive::text
FROM pg_catalog.pg_policy p
JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored'
ORDER BY 1, 2`
		)
		const triggers = yield* q(
			`SELECT c.relname, tg.tgname, pg_catalog.pg_get_triggerdef(tg.oid)
FROM pg_catalog.pg_trigger tg
JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored' AND NOT tg.tgisinternal
ORDER BY 1, 2`
		)
		const indexes = yield* q(
			`SELECT tc.relname, ic.relname, ix.indisvalid::text, ix.indisunique::text, pg_catalog.pg_get_indexdef(ic.oid)
FROM pg_catalog.pg_index ix
JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid
JOIN pg_catalog.pg_class tc ON tc.oid = ix.indrelid
JOIN pg_catalog.pg_namespace n ON n.oid = tc.relnamespace
WHERE n.nspname = 'TimebackStored'
ORDER BY 1, 2`
		)
		const functions = yield* q(
			`SELECT p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid), pg_catalog.pg_get_functiondef(p.oid)
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'TimebackStored'
ORDER BY 1, 2`
		)
		const tableNames = yield* q(
			`SELECT c.relname
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'TimebackStored' AND c.relkind = 'r'
ORDER BY 1`
		)
		const tableRows: Array<readonly [string, ReadonlyArray<string>]> = []
		for (const relName of tableNames) {
			const quoted = `"${Str.replaceAll('"', '""')(relName)}"`
			const data = yield* q(
				`SELECT pg_catalog.to_jsonb(t)::text FROM "TimebackStored".${quoted} AS t ORDER BY 1`
			)
			if (data.length > 0) {
				tableRows.push([relName, data])
			}
		}
		const generations = yield* q(
			`SELECT ${generationOrdinalCol}, folder, encode(contract, 'hex') FROM ${internals}.generation ORDER BY ${generationOrdinalCol}`
		)
		const receipts = yield* q(
			`SELECT ordinal, folder, file, encode(digest, 'hex') FROM ${internals}.migration_history ORDER BY ordinal`
		)
		const accepted = yield* q(
			`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
		)
		const members = yield* q(
			`SELECT encode(contract, 'hex'), login, encode(member, 'hex') FROM ${internals}.contract_member ORDER BY 1, 2`
		)
		return {
			schemas,
			relations,
			columns,
			constraints,
			types,
			domainConstraints,
			views,
			policies,
			triggers,
			indexes,
			functions,
			tableRows,
			generations,
			receipts,
			accepted,
			members
		} satisfies SharedCatalogFields
	})

/** Whole-database deterministic snapshot of a pinned v1 (`27be2d49bd`) installation. */
const catalogSnapshotV1 = (
	member: PgMember,
	database: string,
	internals: string
): Effect.Effect<V1CatalogSnapshot> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			const q = (sql: string) => query(c, sql)
			const shared = yield* sharedCatalogFields(q, internals, "ordinal")
			const rawInst = yield* q(
				`SELECT state, advice_mode FROM ${internals}.installation ORDER BY 1, 2`
			)
			const installation: ReadonlyArray<V1InstallationRow> = Arr.map(rawInst, (row) => {
				const parts = Str.split("|")(row)
				return {
					state: parseV1State(parts[0]),
					adviceMode: parseAdviceMode(parts[1] ?? "")
				}
			})
			return { ...shared, installation }
		})
	)

/** Whole-database deterministic snapshot of a v2 (Step 1) installation. */
const catalogSnapshotV2 = (
	member: PgMember,
	database: string,
	internals: string
): Effect.Effect<V2CatalogSnapshot> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			const q = (sql: string) => query(c, sql)
			const shared = yield* sharedCatalogFields(q, internals, "generation_ordinal")
			const rawInst = yield* q(
				`SELECT (lifecycle).tag::text, pg_catalog.cardinality((lifecycle).staging)::text, pg_catalog.cardinality((lifecycle).applying)::text, advice_mode, internals_version::text FROM ${internals}.installation ORDER BY 1, 4`
			)
			const installation: ReadonlyArray<V2InstallationRow> = Arr.map(rawInst, (row) => {
				const parts = Str.split("|")(row)
				return {
					tag: parseV2Tag(parts[0]),
					stagingCount: Number(parts[1] ?? "0"),
					applyingCount: Number(parts[2] ?? "0"),
					adviceMode: parseAdviceMode(parts[3] ?? ""),
					internalsVersion: Number(parts[4] ?? "0")
				}
			})
			const formatHistory = yield* q(
				`SELECT version::text, encode(digest, 'hex') FROM ${internals}.format_history ORDER BY version`
			)
			const escapedInternals = Str.replaceAll("'", "''")(internals)
			const installationAttrDefs = yield* q(
				`SELECT a.attname, pg_catalog.pg_get_expr(d.adbin, d.adrelid)
				FROM pg_catalog.pg_attrdef d
				JOIN pg_catalog.pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
				WHERE d.adrelid = '${escapedInternals}.installation'::pg_catalog.regclass`
			)
			const installationHasMissing = yield* q(
				`SELECT a.attname FROM pg_catalog.pg_attribute a
				WHERE a.attrelid = '${escapedInternals}.installation'::pg_catalog.regclass
					AND a.attnum > 0 AND NOT a.attisdropped AND a.atthasmissing`
			)
			return {
				...shared,
				installation,
				formatHistory,
				installationAttrDefs,
				installationHasMissing
			}
		})
	)

const execSqls = (
	member: PgMember,
	database: string,
	statements: ReadonlyArray<string>
): Effect.Effect<void> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			for (const sql of statements) {
				yield* query(c, sql)
			}
		})
	)

const resetDatabase = (member: PgMember, database: string, r: string): Effect.Effect<void> =>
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
		yield* dropRoles(member, database, r)
	})

const holdLockSession = (member: PgMember, database: string, lockSql: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c
				.connect()
				.then(() => c.query("BEGIN"))
				.then(() => c.query(lockSql))
				.then(() => c)
		}),
		(c) =>
			Effect.promise(() =>
				c
					.query("ROLLBACK")
					.catch(() => undefined)
					.then(() => c.end())
			)
	)

const rollbacksOf = (member: PgMember, database: string): Effect.Effect<number> =>
	Effect.map(
		rows(
			member,
			database,
			`SELECT xact_rollback::text FROM pg_catalog.pg_stat_database WHERE datname = '${Str.replaceAll("'", "''")(database)}'`
		),
		(found) => Number(found[0] ?? "0")
	)

const waitNoOtherBackends = (member: PgMember, database: string): Effect.Effect<void> =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* query(
				c,
				`SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE datname = current_database() AND pid <> pg_catalog.pg_backend_pid()`
			).pipe(
				Effect.map((found) => (found[0] === "0" ? Option.some(true as const) : Option.none())),
				awaitFact
			)
		})
	)

const alterOnlineFolderFiles: ReadonlyArray<readonly [string, string]> = [
	[
		"0001.sql",
		`ALTER TABLE "TimebackStored"."alt_t" ADD COLUMN "extra" int8 NOT NULL DEFAULT 7;\n`
	],
	[
		"0002.sql",
		`ALTER TABLE "TimebackStored"."alt_t" ADD CONSTRAINT "alt_t_extra_pos" CHECK ("extra" > 0) NOT VALID;\n`
	],
	[
		"0003.sql",
		`${noTransactionHeader}CREATE UNIQUE INDEX CONCURRENTLY "alt_t_tag_uq" ON "TimebackStored"."alt_t" (tag);\n`
	],
	[
		"0004.sql",
		`${newTransactionHeader}ALTER TABLE "TimebackStored"."alt_t" ADD CONSTRAINT "alt_t_tag_uq" UNIQUE USING INDEX "alt_t_tag_uq";\n`
	],
	[
		"0005.sql",
		`CREATE OR REPLACE FUNCTION "TimebackStored"."alt_fn"(x int8) RETURNS int8 LANGUAGE sql IMMUTABLE AS 'SELECT x + 2';\n`
	],
	[
		"0006.sql",
		`CREATE FUNCTION "TimebackStored"."ovl_fn"(x int4) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT x';\n`
	],
	[
		"0007.sql",
		`${noTransactionHeader}CREATE INDEX CONCURRENTLY "alt_t_extra_idx" ON "TimebackStored"."alt_t" ("extra");\n`
	],
	[
		"0008.sql",
		`${newTransactionHeader}ALTER TABLE "TimebackStored"."alt_t" ADD COLUMN "note" text NOT NULL DEFAULT 'ok';\n`
	],
	[
		"0009.sql",
		`CREATE FUNCTION "TimebackStored"."same_ovl"(x int4) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT x';\n`
	],
	[
		"0010.sql",
		`CREATE FUNCTION "TimebackStored"."same_ovl"(x text) RETURNS text LANGUAGE sql IMMUTABLE AS 'SELECT x';\n`
	],
	[
		"0011.sql",
		`${newTransactionHeader}ALTER TABLE "TimebackStored"."alt_t" VALIDATE CONSTRAINT "alt_t_extra_pos";\n`
	]
]

const setupAlterOnlineBase = (member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* query(
				c,
				`CREATE TABLE "TimebackStored"."alt_t" (id int8 PRIMARY KEY, tag int8 NOT NULL)`
			)
			yield* query(c, `INSERT INTO "TimebackStored"."alt_t" (id, tag) VALUES (1, 42)`)
			yield* query(
				c,
				`CREATE FUNCTION "TimebackStored"."alt_fn"(x int8) RETURNS int8 LANGUAGE sql IMMUTABLE AS 'SELECT 1::int8'`
			)
			yield* query(
				c,
				`CREATE FUNCTION "TimebackStored"."ovl_fn"(x text) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT 1'`
			)
		})
	)

const alphaSchemaTextOf = (
	alphaRoot: string
): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
export const ${alphaRoot} = g.schema("${alphaRoot}", [Item], [])
export const reader = g.principal("reader", ${alphaRoot}, [], [], [], [], [], [], [], [])
export const reader_app = g.loginRole("reader_app", ${alphaRoot}, [reader], 4, 10_000)
`

const readAlphaBundleInitSql = Effect.fn("readAlphaBundleInitSql")(function* (
	checkoutRoot: string,
	alphaRoot: string
) {
	const fs = yield* FileSystem.FileSystem
	const sqlDir = `${checkoutRoot}/test/fixtures/apply/a/sql`
	const files = Arr.sort(yield* fs.readDirectory(sqlDir), Str.Order)
	const parts: Array<string> = [`CREATE SCHEMA "${alphaRoot}";`]
	for (const file of files) {
		if (!Str.endsWith(".sql")(file)) {
			continue
		}
		const raw = yield* fs.readFileString(`${sqlDir}/${file}`)
		const isNeeded =
			!Str.includes("TimebackStored")(raw) &&
			(Str.startsWith('CREATE SCHEMA "__grizzle__TimebackLists"')(raw) ||
				Str.startsWith('CREATE DOMAIN "__grizzle__TimebackLists"')(raw) ||
				Str.startsWith('CREATE TYPE "__grizzle__TimebackLists"')(raw) ||
				Str.startsWith('CREATE TABLE "__grizzle__TimebackLists"')(raw) ||
				Str.startsWith('CREATE FUNCTION "__grizzle__TimebackLists".transition(')(raw))
		if (isNeeded) {
			parts.push(Str.replaceAll("__grizzle__TimebackLists", `__grizzle__${alphaRoot}`)(raw))
		}
	}
	return `${Arr.join(parts, "\n")}\n`
})

const countWireQueriesMatching = (queries: ReadonlyArray<string>, substring: string): number =>
	Arr.filter(queries, Str.includes(substring)).length

/**
 * Spawns a real `grizzle migrate` child process over a wire proxy that pauses right before `matchSql`,
 * holds a concurrent read transaction on `alt_t` so `CREATE [UNIQUE] INDEX CONCURRENTLY` commits phase 1
 * (`indisvalid = false`) and waits in phase 2, kills the real migrate process and backend mid-build,
 * releases the snapshot, and verifies PostgreSQL retains a genuine half-built invalid index (`indisvalid = false`).
 */
const killMidConcurrentIndexBuild = (
	checkoutRoot: string,
	dir: string,
	member: PgMember,
	database: string,
	indexName: string,
	matchSql: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const holderRef: { client: Pg.Client | null } = { client: null }
			const releaseHolder = Effect.promise(() => {
				const h = holderRef.client
				holderRef.client = null
				if (h === null) {
					return Promise.resolve(undefined)
				}
				return h
					.query("ROLLBACK")
					.catch(() => undefined)
					.then(() => h.end())
					.catch(() => undefined)
			})
			yield* Effect.addFinalizer(() => releaseHolder)

			const openSnapshotHolder = (): Promise<void> => {
				const c = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: bootstrapSuperuser(),
					database,
					types: { getTypeParser: () => (text: string) => text }
				})
				return c
					.connect()
					.then(() => c.query("BEGIN ISOLATION LEVEL REPEATABLE READ"))
					.then(() => c.query(`SELECT id FROM "TimebackStored"."alt_t" LIMIT 1`))
					.then(() => {
						holderRef.client = c
					})
			}

			const proxy = yield* pgWireProxy(
				member,
				{ kind: "fast" },
				{ kind: "pauseBeforeQuery", matchSql, onMatched: openSnapshotHolder }
			)
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const child = yield* spawner.spawn(
				ChildProcess.make(
					process.execPath,
					[
						`${checkoutRoot}/packages/cli/src/bin.ts`,
						"migrate",
						"grizzle.config.ts",
						"--lock-wait",
						"10"
					],
					{
						cwd: dir,
						extendEnv: false,
						env: {
							PGHOST: "127.0.0.1",
							PGPORT: String(proxy.port),
							PGUSER: bootstrapSuperuser(),
							PGDATABASE: database
						},
						stdin: "ignore"
					}
				)
			)
			const childDone = yield* Effect.all(
				[
					child.stdout.pipe(Stream.decodeText, Stream.mkString),
					child.stderr.pipe(Stream.decodeText, Stream.mkString),
					child.exitCode
				],
				{ concurrency: "unbounded" }
			).pipe(Effect.forkChild)

			const admin = yield* client(member, database)
			const activePid = yield* awaitFact(
				Effect.gen(function* () {
					const idxState = yield* query(
						admin,
						`SELECT ix.indisvalid::text
FROM pg_catalog.pg_index ix
JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid
JOIN pg_catalog.pg_namespace n ON n.oid = ic.relnamespace
WHERE n.nspname = 'TimebackStored' AND ic.relname = '${indexName}'`
					)
					if (idxState[0] !== "false") {
						return Option.none()
					}
					const pids = yield* query(
						admin,
						`SELECT pid::text FROM pg_catalog.pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_catalog.pg_backend_pid()
  AND state = 'active'
  AND query LIKE '%${indexName}%'`
					)
					const pid = pids[0]
					return pid === undefined ? Option.none() : Option.some(pid)
				})
			)
			yield* Effect.ignore(child.kill({ killSignal: "SIGKILL" }))
			proxy.destroyActive()
			yield* query(admin, `SELECT pg_catalog.pg_terminate_backend(${activePid})`)
			yield* childDone.pipe(Fiber.join, Effect.ignore)
			yield* query(
				admin,
				`SELECT count(*)::text FROM pg_catalog.pg_stat_activity WHERE pid = ${activePid}`
			).pipe(
				Effect.map((found) => (found[0] === "0" ? Option.some(true as const) : Option.none())),
				awaitFact
			)
			yield* releaseHolder
			const leftover = yield* query(
				admin,
				`SELECT ix.indisvalid::text
FROM pg_catalog.pg_index ix
JOIN pg_catalog.pg_class ic ON ic.oid = ix.indexrelid
JOIN pg_catalog.pg_namespace n ON n.oid = ic.relnamespace
WHERE n.nspname = 'TimebackStored' AND ic.relname = '${indexName}'`
			)
			assert.deepEqual(
				leftover,
				["false"],
				`killing real migrate mid-build of ${indexName} must leave genuine invalid index (indisvalid=false)`
			)
		})
	)

const invariantScenarios = [
	"uniqueAttachAndCheckResume",
	"killAfterEveryOnlineStep",
	"resumeNoLockOnAppliedSegment",
	"resumeNoLockOnValidIndex",
	"bundleFailureBeforeRetirementBarrier",
	"memberConflictBeforeLaterFolderFailure",
	"onlineCommitFenceAndMembers",
	"intraSegmentFlipMatchesMain",
	"implicitObjectCollisionMatchesMain",
	"preFinalWriteFlightFailureSingleAttempt",
	"preFinalWriteFlightCancelRefusesWithoutCommit"
] as const

type InvariantScenario = (typeof invariantScenarios)[number]

/**
 * Verifies every rework invariant, wire-level guarantee, and restored kill anchor on live PostgreSQL 19.
 */
export const migrateReworkInvariantsHoldOnLivePg19 = property.exhaust(
	finite<InvariantScenario>((source) => source.draw(element(invariantScenarios))),
	{
		needs: {
			db: Database.fresh(empty),
			dbAlt: Database.fresh(empty),
			checkout: Checkout.dir
		},
		situations: [...invariantScenarios] satisfies ReadonlyArray<Reached<InvariantScenario>>,
		check:
			({ db, dbAlt, checkout }, c: Case<InvariantScenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const root = rootForDb("Inv", clone.name)
						const internals = `"__grizzle__${root}"`
						const reader = `l__${root}__timeback_reader_app`
						const fs = yield* FileSystem.FileSystem

						if (scenario === "bundleFailureBeforeRetirementBarrier") {
							const alphaRoot = rootForDb("Ab", clone.name)
							yield* Effect.addFinalizer(() =>
								dropRoles(clone.member, clone.name, alphaRoot).pipe(
									Effect.andThen(dropRoles(clone.member, clone.name, root)),
									Effect.ignore
								)
							)
							const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-inv-bundle-" })
							const {
								folders: qtiFolders,
								aSnap,
								bSnap
							} = yield* qtiProjectForRoot(checkoutRoot, dir, root)
							const rawHistoryText = yield* fs.readFileString(
								`${checkoutRoot}/test/fixtures/apply/history.json`
							)
							const baseHistoryText = Str.replaceAll("TimebackLists", root)(rawHistoryText)
							const bundleOwnerHistory = Str.replaceAll(
								`E'${root}'`,
								`E'${root}', E'${alphaRoot}', E'__grizzle__${alphaRoot}'`
							)(baseHistoryText)
							const alphaHistory = Str.replaceAll(
								`E'__grizzle__${alphaRoot}'`,
								`E'__grizzle__${alphaRoot}', E'__grizzle__${root}'`
							)(Str.replaceAll(`__grizzle__${root}`, `__grizzle__${alphaRoot}`)(bundleOwnerHistory))
							yield* fs.writeFileString(`${dir}/alpha.schema.ts`, alphaSchemaTextOf(alphaRoot))
							yield* fs.writeFileString(
								`${dir}/grizzle.config.ts`,
								`import type * as gConfig from "@bjornpagen/grizzle"
export default {
	modules: ["alpha.schema.ts", "qti/TimebackStored.schema.ts", "qti/TimebackLists.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`
							)
							yield* writeAdminWithBuildReport(
								dir,
								alphaRoot,
								`export const admin = { format: "grizzle.admin", version: 4, root: "${alphaRoot}", internals: "__grizzle__${alphaRoot}", position: 0, history: ${alphaHistory} }\n`
							)
							yield* writeAdminWithBuildReport(
								dir,
								root,
								`export const admin = { format: "grizzle.admin", version: 4, root: "${root}", internals: "__grizzle__${root}", position: 1, history: ${bundleOwnerHistory} }\n`
							)

							const alphaMember = {
								login: `l__${alphaRoot}__reader_app`,
								member: Str.repeat(64)("1")
							}
							const alphaId = contractId([
								{ login: alphaMember.login, member: Uint8Array.fromHex(alphaMember.member) }
							])
							const alphaContract = { id: alphaId, members: [alphaMember] }
							const baseDesc =
								Predicate.isObject(aSnap.snapshot) &&
								Predicate.hasProperty(aSnap.snapshot, "description") &&
								Predicate.isObject(aSnap.snapshot.description)
									? aSnap.snapshot.description
									: assert.fail("expected snapshot description")
							const alphaInstSnap = parseSnapshot(
								Str.replaceAll(root, alphaRoot)(textOf(aSnap.snapshot))
							).snapshot
							const alphaInstObjs =
								Predicate.isObject(alphaInstSnap) &&
								Predicate.hasProperty(alphaInstSnap, "objects") &&
								Arr.isArray(alphaInstSnap.objects)
									? Arr.filter(
											alphaInstSnap.objects,
											(o) =>
												Predicate.isObject(o) &&
												Predicate.hasProperty(o, "kind") &&
												o.kind === "table" &&
												Predicate.hasProperty(o, "key") &&
												Predicate.isObject(o.key) &&
												Predicate.hasProperty(o.key, "parts") &&
												Arr.isArray(o.key.parts) &&
												o.key.parts[0] === `__grizzle__${alphaRoot}` &&
												o.key.parts[1] === "installation"
										)
									: []
							const alphaSnapObj: Record<string, unknown> = {
								...aSnap.snapshot,
								root: alphaRoot,
								description: { ...baseDesc, root: alphaRoot },
								objects: alphaInstObjs,
								generation: { ordinal: 0, contract: alphaId },
								accepted: [alphaContract],
								window: { kind: "alone", why: "same" }
							}
							const alphaSnapBase = parseSnapshot(textOf(alphaSnapObj))
							const alphaFolders = `${dir}/migrations/${alphaRoot}`
							const alphaInitSql = yield* readAlphaBundleInitSql(checkoutRoot, alphaRoot)
							yield* writeFolder(
								alphaFolders,
								"1_init",
								0,
								alphaSnapBase,
								[alphaContract],
								{ kind: "alone", why: "same" },
								[["0001.sql", alphaInitSql]]
							)
							const bothAccepted = Arr.sort(
								[aSnap.own, bSnap.own],
								Order.mapInput(Order.String, (entry) =>
									Predicate.isObject(entry) &&
									Predicate.hasProperty(entry, "id") &&
									typeof entry.id === "string"
										? entry.id
										: ""
								)
							)
							yield* writeFolder(
								qtiFolders,
								"2_b_window",
								1,
								bSnap,
								bothAccepted,
								{ kind: "adjacent" },
								[["0001.sql", "SELECT 1;\n"]]
							)
							const installBoth = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(
								installBoth.status,
								0,
								`bundle install: ${Arr.join(installBoth.lines, "; ")}`
							)

							yield* writeFolder(
								alphaFolders,
								"2_dup",
								1,
								alphaSnapBase,
								[alphaContract],
								{ kind: "alone", why: "same" },
								[
									[
										"0001.sql",
										`CREATE TABLE "${alphaRoot}"."dup_probe" (id int4 PRIMARY KEY);\nINSERT INTO "${alphaRoot}"."dup_probe" VALUES (1), (1);\n`
									]
								]
							)
							yield* writeFolder(
								qtiFolders,
								"3_retire",
								2,
								bSnap,
								[bSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)

							const proxy = yield* pgWireProxy(clone.member, { kind: "fast" }, { kind: "observe" })
							const rollbacksBefore = yield* rollbacksOf(clone.member, clone.name)
							const observed = yield* Effect.scoped(
								holdLockSession(
									clone.member,
									clone.name,
									`LOCK TABLE ${internals}.call_gate IN ACCESS SHARE MODE`
								).pipe(
									Effect.andThen(
										runBinOverProxy(
											checkoutRoot,
											dir,
											["migrate", "grizzle.config.ts", "--lock-wait", "3"],
											proxy.port,
											clone.name
										)
									),
									Effect.flatMap((ran) =>
										Effect.map(rollbacksOf(clone.member, clone.name), (rollbacksAfter) => ({
											ran,
											rollbacksAfter
										}))
									)
								)
							)
							const wire = proxy.stats()
							const barrierQueries = Arr.filter(
								wire.queries,
								(q) => Str.includes("ACCESS EXCLUSIVE")(q) && Str.includes("accepted_contract")(q)
							)

							assert.equal(
								observed.ran.status,
								70,
								`expected exit 70 from ${alphaRoot} 23505, got ${String(observed.ran.status)}: ${Arr.join(observed.ran.lines, "; ")}`
							)
							assert.ok(
								Arr.some(observed.ran.lines, (l) =>
									Str.startsWith(`grizzle GZ0922 migrations/${alphaRoot}/2_dup/0001.sql: 23505`)(l)
								),
								`expected ${alphaRoot} 23505 diagnostic, got: ${Arr.join(observed.ran.lines, "; ")}`
							)
							assert.ok(
								!Arr.some(observed.ran.lines, Str.includes("GZ0931")),
								`must never report ${root} GZ0931 when ${alphaRoot} failed first: ${Arr.join(observed.ran.lines, "; ")}`
							)
							assert.equal(
								barrierQueries.length,
								0,
								`${root} retirement barrier must never be sent on the wire before ${alphaRoot}'s flight settles: ${Arr.join(barrierQueries, "; ")}`
							)
							assert.equal(
								observed.rollbacksAfter - rollbacksBefore,
								1,
								`expected exactly 1 rollback (single failed attempt, zero retries), observed ${String(observed.rollbacksAfter - rollbacksBefore)}`
							)
							assert.ok(
								wire.roundTrips <= 5,
								`expected single-attempt O(1) wire round trips (<= 5), observed ${String(wire.roundTrips)}`
							)

							yield* fs.remove(`${qtiFolders}/3_retire`, { recursive: true })
							yield* rows(
								clone.member,
								clone.name,
								`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-old', '${reader}', decode('${strayMember}', 'hex'))`
							)
							yield* writeFolder(
								qtiFolders,
								"3_leased",
								2,
								bSnap,
								bothAccepted,
								{ kind: "adjacent" },
								[["0001.sql", "SELECT 1;\n"]]
							)
							const leaseVsFault = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 2)
							assert.equal(leaseVsFault.status, 70)
							assert.ok(
								Arr.some(leaseVsFault.lines, (l) =>
									Str.startsWith(`grizzle GZ0922 migrations/${alphaRoot}/2_dup/0001.sql: 23505`)(l)
								),
								`earlier folder SQL failure must win over later folder Leased: ${Arr.join(leaseVsFault.lines, "; ")}`
							)
							return
						}

						yield* Effect.addFinalizer(() =>
							Effect.ignore(dropRoles(clone.member, clone.name, root))
						)
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-inv-${scenario}-` })
						const matchesBase =
							scenario === "intraSegmentFlipMatchesMain" ||
							scenario === "preFinalWriteFlightFailureSingleAttempt"
						const projRaw = matchesBase
							? yield* qtiProjectForRootWithFormat(
									yield* extractBaseMainTree(checkoutRoot),
									checkoutRoot,
									checkoutRoot,
									dir,
									root,
									4
								)
							: yield* qtiProjectForRoot(checkoutRoot, dir, root)
						const folders = projRaw.folders
						const aSnap = matchesBase
							? yield* draftedV2Snap(checkoutRoot, root, projRaw.aSnap)
							: projRaw.aSnap
						const bSnap = matchesBase
							? yield* draftedV2Snap(checkoutRoot, root, projRaw.bSnap)
							: projRaw.bSnap
						const initRes = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
						assert.equal(initRes.status, 0, `1_init: ${Arr.join(initRes.lines, "; ")}`)

						if (scenario === "uniqueAttachAndCheckResume") {
							yield* execSqls(clone.member, clone.name, [
								`CREATE TABLE "TimebackStored"."uac_items" (id int8 PRIMARY KEY, code int8 NOT NULL, score int8 NOT NULL)`,
								`INSERT INTO "TimebackStored"."uac_items" (id, code, score) VALUES (1, 100, -5)`
							])
							yield* writeFolder(
								folders,
								"2_uac",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"0001.sql",
										`${noTransactionHeader}CREATE UNIQUE INDEX CONCURRENTLY "uac_items_code_uq" ON "TimebackStored"."uac_items" (code);\n`
									],
									[
										"0002.sql",
										`${newTransactionHeader}ALTER TABLE "TimebackStored"."uac_items" ADD CONSTRAINT "uac_items_code_uq" UNIQUE USING INDEX "uac_items_code_uq";\n`
									],
									[
										"0003.sql",
										`ALTER TABLE "TimebackStored"."uac_items" ADD CONSTRAINT "uac_items_score_pos" CHECK (score > 0) NOT VALID;\n`
									],
									[
										"0004.sql",
										`${newTransactionHeader}ALTER TABLE "TimebackStored"."uac_items" VALIDATE CONSTRAINT "uac_items_score_pos";\n`
									]
								]
							)
							const run1 = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(run1.status, 70, `run 1 must fail 23514: ${Arr.join(run1.lines, "; ")}`)
							assert.ok(
								Arr.some(run1.lines, (l) =>
									Str.startsWith(`grizzle GZ0922 migrations/${root}/2_uac/0004.sql: 23514`)(l)
								),
								`expected 23514 on 0004.sql, got: ${Arr.join(run1.lines, "; ")}`
							)
							yield* rows(
								clone.member,
								clone.name,
								`UPDATE "TimebackStored"."uac_items" SET score = 10 WHERE id = 1`
							)
							const run2 = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(
								run2.status,
								0,
								`run 2 resume must succeed: ${Arr.join(run2.lines, "; ")}`
							)
							const cons = yield* rows(
								clone.member,
								clone.name,
								`SELECT c.conname, c.contype::text, c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'TimebackStored' AND r.relname = 'uac_items' AND c.conname IN ('uac_items_code_uq', 'uac_items_score_pos') ORDER BY 1`
							)
							assert.deepEqual(cons, ["uac_items_code_uq|u|true", "uac_items_score_pos|c|true"])
							const recs = yield* rows(
								clone.member,
								clone.name,
								`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_uac'`
							)
							assert.deepEqual(recs, ["4"])
							return
						}

						if (scenario === "killAfterEveryOnlineStep") {
							const baseTree = yield* extractBaseMainTree(checkoutRoot)
							const twoFlightKillFolderFiles: ReadonlyArray<readonly [string, string]> = [
								[
									"0001.sql",
									`ALTER TABLE "TimebackStored"."tf_gate" ADD COLUMN "extra" int8 NOT NULL DEFAULT 7;\n`
								],
								[
									"0002.sql",
									`CREATE TABLE "TimebackStored"."tf_first" (id int8 PRIMARY KEY, label text NOT NULL);\nINSERT INTO "TimebackStored"."tf_first" (id, label) SELECT id, label FROM "TimebackStored"."tf_seed";\n`
								],
								[
									"0003.sql",
									`CREATE TABLE "TimebackStored"."tf_second" (id int8 PRIMARY KEY, tag text NOT NULL);\nINSERT INTO "TimebackStored"."tf_second" (id, tag) SELECT id, label || '_v2' FROM "TimebackStored"."tf_seed";\n`
								],
								[
									"0004.sql",
									`${noTransactionHeader}CREATE INDEX CONCURRENTLY "tf_first_label_idx" ON "TimebackStored"."tf_first" (label);\n`
								],
								[
									"0005.sql",
									`${newTransactionHeader}INSERT INTO "TimebackStored"."tf_gate" (id, v, extra) VALUES (2, 20, 99);\n`
								]
							]
							const setupTwoFlightKillBase = (member: PgMember, database: string) =>
								execSqls(member, database, [
									`CREATE TABLE "TimebackStored"."tf_seed" (id int8 PRIMARY KEY, label text NOT NULL)`,
									`INSERT INTO "TimebackStored"."tf_seed" VALUES (1, 'alpha'), (2, 'beta')`,
									`CREATE TABLE "TimebackStored"."tf_gate" (id int8 PRIMARY KEY, v int8 NOT NULL)`,
									`INSERT INTO "TimebackStored"."tf_gate" VALUES (1, 10)`
								])

							const tfPartition = partitionOnlineFiles(
								Arr.map(twoFlightKillFolderFiles, ([file, text]) => ({ file, text }))
							)
							const tfSeg0 = tfPartition.preSegments[0]
							if (tfSeg0?.kind !== "tx") {
								return assert.fail(
									"twoFlight fixture segment 0 must be a transactional pre-final segment"
								)
							}
							const tfPlan = planPreFinalTxSegment(
								`migrations/${root}/2_twoflight_kill`,
								tfSeg0.files
							)
							assert.equal(
								tfPlan.kind,
								"twoFlight",
								"twoFlight kill fixture segment 0 must statically qualify as twoFlight"
							)
							if (tfPlan.kind === "twoFlight") {
								assert.equal(tfPlan.probes.length, 3, "twoFlight fixture has 3 read-only probes")
							}

							const alt = yield* dbAlt
							yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(alt.member, alt.name, root)))
							yield* resetDatabase(clone.member, clone.name, root)

							const mainTfDir = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-inv-tf-main-"
							})
							const mainTfProj = yield* qtiProjectForRootWithFormat(
								baseTree,
								baseTree,
								checkoutRoot,
								mainTfDir,
								root,
								3
							)
							const mainTfInit = yield* runBinDirect(
								baseTree,
								mainTfDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "10"],
								alt.member,
								alt.name
							)
							assert.equal(
								mainTfInit.status,
								0,
								`twoFlight main init: ${Arr.join(mainTfInit.lines, "; ")}`
							)
							yield* setupTwoFlightKillBase(alt.member, alt.name)
							yield* writeFolder(
								mainTfProj.folders,
								"2_twoflight_kill",
								1,
								mainTfProj.aSnap,
								[mainTfProj.aSnap.own],
								{ kind: "alone", why: "same" },
								twoFlightKillFolderFiles
							)
							const mainTfRan = yield* runBinDirect(
								baseTree,
								mainTfDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "10"],
								alt.member,
								alt.name
							)
							assert.equal(
								mainTfRan.status,
								0,
								`twoFlight main baseline: ${Arr.join(mainTfRan.lines, "; ")}`
							)
							const v2FormatDigest = yield* readV2FormatDigest(checkoutRoot)
							const expectedTwoFlightMain = yield* catalogSnapshotV1(
								alt.member,
								alt.name,
								internals
							)
							assert.ok(
								Arr.some(
									expectedTwoFlightMain.tableRows,
									([tbl, tblRows]) => tbl === "tf_first" && tblRows.length === 2
								) &&
									Arr.some(
										expectedTwoFlightMain.tableRows,
										([tbl, tblRows]) => tbl === "tf_second" && tblRows.length === 2
									) &&
									Arr.some(
										expectedTwoFlightMain.tableRows,
										([tbl, tblRows]) => tbl === "tf_gate" && tblRows.length === 2
									),
								"twoFlight baseline captures populated rows for tf_first, tf_second, and tf_gate"
							)

							const prepareTwoFlightDb = (label: string) =>
								Effect.gen(function* () {
									yield* resetDatabase(alt.member, alt.name, root)
									const subDir = yield* fs.makeTempDirectoryScoped({
										prefix: `grizzle-inv-tf-${label}-`
									})
									const sub = yield* qtiProjectForRootWithFormat(
										baseTree,
										checkoutRoot,
										checkoutRoot,
										subDir,
										root,
										4
									)
									const initSub = yield* runMigrate(checkoutRoot, subDir, alt.member, alt.name, 10)
									assert.equal(
										initSub.status,
										0,
										`twoFlight ${label} init: ${Arr.join(initSub.lines, "; ")}`
									)
									yield* setupTwoFlightKillBase(alt.member, alt.name)
									const subSnapV2 = yield* draftedV2Snap(checkoutRoot, root, sub.aSnap)
									yield* writeFolder(
										sub.folders,
										"2_twoflight_kill",
										1,
										subSnapV2,
										[sub.aSnap.own],
										{ kind: "alone", why: "same" },
										twoFlightKillFolderFiles
									)
									return subDir
								})

							const verifyTwoFlightResume = (
								label: string,
								subDir: string,
								expectZeroDdl: boolean
							) =>
								Effect.scoped(
									Effect.gen(function* () {
										const obsProxy = yield* pgWireProxy(
											alt.member,
											{ kind: "fast" },
											{ kind: "observe" }
										)
										const resumed = yield* runBinOverProxy(
											checkoutRoot,
											subDir,
											["migrate", "grizzle.config.ts", "--lock-wait", "10"],
											obsProxy.port,
											alt.name
										)
										const wire = obsProxy.stats()
										assert.equal(
											resumed.status,
											0,
											`twoFlight ${label} resume failed: ${Arr.join(resumed.lines, "; ")}`
										)
										if (expectZeroDdl) {
											assert.equal(
												countWireQueriesMatching(
													wire.queries,
													'ALTER TABLE "TimebackStored"."tf_gate"'
												),
												0,
												`${label} resume must skip already-committed 0001.sql without sending ALTER TABLE`
											)
											assert.equal(
												countWireQueriesMatching(
													wire.queries,
													'CREATE TABLE "TimebackStored"."tf_first"'
												),
												0,
												`${label} resume must skip already-committed 0002.sql without sending CREATE TABLE`
											)
											assert.equal(
												countWireQueriesMatching(
													wire.queries,
													'CREATE TABLE "TimebackStored"."tf_second"'
												),
												0,
												`${label} resume must skip already-committed 0003.sql without sending CREATE TABLE`
											)
										}
										const actual = yield* catalogSnapshotV2(alt.member, alt.name, internals)
										assert.deepEqual(
											actual,
											projectV1SnapshotToV2(expectedTwoFlightMain, v2FormatDigest),
											`twoFlight ${label} resume must equal projected real main whole snapshot`
										)
									})
								)

							const midCutDir = yield* prepareTwoFlightDb("midcut")
							yield* Effect.scoped(
								Effect.gen(function* () {
									const midProxy = yield* pgWireProxy(
										alt.member,
										{ kind: "fast" },
										{
											kind: "cutMidFlight2BeforeCommit",
											flightFirstSql: 'ALTER TABLE "TimebackStored"."tf_gate"',
											dropFromSql: 'CREATE TABLE "TimebackStored"."tf_first"'
										}
									)
									const severed = yield* runBinOverProxy(
										checkoutRoot,
										midCutDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "10"],
										midProxy.port,
										alt.name
									)
									const wire = midProxy.stats()
									assert.ok(
										wire.pipelinedFlight2,
										"cutMidFlight2BeforeCommit must observe pipelined Flight 2 (fails if twoFlight path is deleted)"
									)
									assert.equal(
										severed.status,
										70,
										`mid-Flight 2 TCP cut must exit 70, got ${String(severed.status)}: ${Arr.join(severed.lines, "; ")}`
									)
									assert.ok(
										Arr.some(severed.lines, (l) =>
											Str.startsWith(
												`grizzle GZ0922 migrations/${root}/2_twoflight_kill/0001.sql:`
											)(l)
										),
										`mid-Flight 2 TCP cut must name first un-replied file 0001.sql, got: ${Arr.join(severed.lines, "; ")}`
									)
								})
							)
							yield* waitNoOtherBackends(alt.member, alt.name)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname IN ('tf_first', 'tf_second')`
								),
								["0"],
								"mid-Flight 2 cut before COMMIT must roll back uncommitted segment tables"
							)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'tf_gate' AND a.attname = 'extra' AND NOT a.attisdropped`
								),
								["0"],
								"mid-Flight 2 cut before COMMIT must roll back tf_gate.extra"
							)
							assert.deepEqual(
								yield* rows(alt.member, alt.name, `SELECT count(*) FROM ${internals}.generation`),
								["1"],
								"generation unchanged after mid-Flight 2 cut"
							)
							yield* verifyTwoFlightResume("midcut", midCutDir, false)

							const dropBeforeTimeoutDir = yield* prepareTwoFlightDb("dropbeforetimeout")
							yield* Effect.scoped(
								Effect.gen(function* () {
									const dropProxy = yield* pgWireProxy(
										alt.member,
										{ kind: "fast" },
										{
											kind: "dropReplyAfterFlight2Commit",
											flightFirstSql: 'ALTER TABLE "TimebackStored"."tf_gate"',
											cutAt: { kind: "beforeSetLocal" }
										}
									)
									const severed = yield* runBinOverProxy(
										checkoutRoot,
										dropBeforeTimeoutDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "10"],
										dropProxy.port,
										alt.name
									)
									const wire = dropProxy.stats()
									assert.ok(
										wire.pipelinedFlight2,
										"dropBeforeTimeout must observe pipelined Flight 2"
									)
									assert.ok(
										wire.serverCommittedFlight2,
										"dropBeforeTimeout must observe PostgreSQL CommandComplete(COMMIT) before cutting"
									)
									assert.equal(
										severed.status,
										70,
										`dropping Flight 2 replies before SET LOCAL reply must exit 70, got ${String(severed.status)}: ${Arr.join(severed.lines, "; ")}`
									)
									assert.ok(
										Arr.some(severed.lines, (l) =>
											Str.startsWith("grizzle GZ0922 bounding migration lock wait:")(l)
										),
										`connection loss before SET LOCAL reply must report bounding migration lock wait even when PG committed, got: ${Arr.join(severed.lines, "; ")}`
									)
								})
							)
							yield* waitNoOtherBackends(alt.member, alt.name)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM "TimebackStored"."tf_first"`
								),
								["2"],
								"PostgreSQL committed tf_first rows before SET LOCAL reply was dropped"
							)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM "TimebackStored"."tf_second"`
								),
								["2"],
								"PostgreSQL committed tf_second rows before SET LOCAL reply was dropped"
							)
							assert.deepEqual(
								yield* rows(alt.member, alt.name, `SELECT count(*) FROM ${internals}.generation`),
								["1"],
								"generation still 1 before resume after dropped SET LOCAL reply"
							)
							yield* verifyTwoFlightResume("dropbeforetimeout", dropBeforeTimeoutDir, true)

							const dropCommitDir = yield* prepareTwoFlightDb("dropcommit")
							yield* Effect.scoped(
								Effect.gen(function* () {
									const dropProxy = yield* pgWireProxy(
										alt.member,
										{ kind: "fast" },
										{
											kind: "dropReplyAfterFlight2Commit",
											flightFirstSql: 'ALTER TABLE "TimebackStored"."tf_gate"',
											cutAt: { kind: "afterFileReplies", count: 3 }
										}
									)
									const severed = yield* runBinOverProxy(
										checkoutRoot,
										dropCommitDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "10"],
										dropProxy.port,
										alt.name
									)
									const wire = dropProxy.stats()
									assert.ok(
										wire.pipelinedFlight2,
										"dropCommitReply must observe pipelined Flight 2"
									)
									assert.ok(
										wire.serverCommittedFlight2,
										"dropCommitReply must observe PostgreSQL CommandComplete(COMMIT) before cutting"
									)
									assert.equal(
										severed.status,
										70,
										`dropping COMMIT reply must exit 70, got ${String(severed.status)}: ${Arr.join(severed.lines, "; ")}`
									)
									assert.ok(
										Arr.some(severed.lines, (l) =>
											Str.startsWith("grizzle GZ0922 committing pre-online statements:")(l)
										),
										`dropping COMMIT reply after all file replies must report committing pre-online statements, got: ${Arr.join(severed.lines, "; ")}`
									)
								})
							)
							yield* waitNoOtherBackends(alt.member, alt.name)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM "TimebackStored"."tf_first"`
								),
								["2"],
								"PostgreSQL committed tf_first rows before COMMIT reply was dropped"
							)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM "TimebackStored"."tf_second"`
								),
								["2"],
								"PostgreSQL committed tf_second rows before COMMIT reply was dropped"
							)
							assert.deepEqual(
								yield* rows(alt.member, alt.name, `SELECT count(*) FROM ${internals}.generation`),
								["1"],
								"generation still 1 before resume after dropped COMMIT reply"
							)
							yield* verifyTwoFlightResume("dropcommit", dropCommitDir, true)

							const dropMidReplyDir = yield* prepareTwoFlightDb("dropmidreply")
							yield* Effect.scoped(
								Effect.gen(function* () {
									const dropProxy = yield* pgWireProxy(
										alt.member,
										{ kind: "fast" },
										{
											kind: "dropReplyAfterFlight2Commit",
											flightFirstSql: 'ALTER TABLE "TimebackStored"."tf_gate"',
											cutAt: { kind: "afterFileReplies", count: 1 }
										}
									)
									const severed = yield* runBinOverProxy(
										checkoutRoot,
										dropMidReplyDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "10"],
										dropProxy.port,
										alt.name
									)
									const wire = dropProxy.stats()
									assert.ok(wire.pipelinedFlight2, "dropMidReply must observe pipelined Flight 2")
									assert.ok(
										wire.serverCommittedFlight2,
										"dropMidReply must observe PostgreSQL COMMIT before dropping 0002..COMMIT replies"
									)
									assert.equal(
										severed.status,
										70,
										`dropping replies from 0002.sql onward must exit 70, got ${String(severed.status)}: ${Arr.join(severed.lines, "; ")}`
									)
									assert.ok(
										Arr.some(severed.lines, (l) =>
											Str.startsWith(
												`grizzle GZ0922 migrations/${root}/2_twoflight_kill/0002.sql:`
											)(l)
										),
										`connection loss before 0002.sql reply must name 0002.sql even when PG committed, got: ${Arr.join(severed.lines, "; ")}`
									)
								})
							)
							yield* waitNoOtherBackends(alt.member, alt.name)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM "TimebackStored"."tf_second"`
								),
								["2"],
								"PostgreSQL committed all 3 files of Flight 2 even though diagnostic named 0002.sql"
							)
							yield* verifyTwoFlightResume("dropmidreply", dropMidReplyDir, true)

							const blockedRollbackDir = yield* prepareTwoFlightDb("blockedrollback")
							yield* Effect.scoped(
								Effect.gen(function* () {
									const holderRef: { client: Pg.Client | null } = { client: null }
									const releaseHolder = Effect.promise(() => {
										const h = holderRef.client
										holderRef.client = null
										if (h === null) {
											return Promise.resolve(undefined)
										}
										return h
											.query("ROLLBACK")
											.catch(() => undefined)
											.then(() => h.end())
											.catch(() => undefined)
									})
									yield* Effect.addFinalizer(() => releaseHolder)

									const holder = new Pg.Client({
										host: alt.member.socket,
										port: alt.member.port,
										user: bootstrapSuperuser(),
										database: alt.name,
										types: { getTypeParser: () => (text: string) => text }
									})
									yield* Effect.promise(() =>
										holder
											.connect()
											.then(() => holder.query("BEGIN"))
											.then(() =>
												holder.query(`LOCK TABLE "TimebackStored"."tf_gate" IN ACCESS SHARE MODE`)
											)
											.then(() => {
												holderRef.client = holder
											})
									)

									let observedCommitPid: number | null = null
									const blockedProxy = yield* pgWireProxy(
										alt.member,
										{ kind: "fast" },
										{
											kind: "observeFlight2Commit",
											flightFirstSql: 'ALTER TABLE "TimebackStored"."tf_gate"',
											onCommitForwarded: (backendPid) => {
												observedCommitPid ??= backendPid
											}
										}
									)
									const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
									const child = yield* spawner.spawn(
										ChildProcess.make(
											process.execPath,
											[
												`${checkoutRoot}/packages/cli/src/bin.ts`,
												"migrate",
												"grizzle.config.ts",
												"--lock-wait",
												"1"
											],
											{
												cwd: blockedRollbackDir,
												extendEnv: false,
												env: {
													PGHOST: "127.0.0.1",
													PGPORT: String(blockedProxy.port),
													PGUSER: bootstrapSuperuser(),
													PGDATABASE: alt.name
												},
												stdin: "ignore"
											}
										)
									)
									let childExited = false
									const childDone = yield* Effect.all(
										[
											child.stdout.pipe(Stream.decodeText, Stream.mkString),
											child.stderr.pipe(Stream.decodeText, Stream.mkString),
											child.exitCode
										],
										{ concurrency: "unbounded" }
									).pipe(
										Effect.ensuring(
											Effect.sync(() => {
												childExited = true
											})
										),
										Effect.forkChild
									)

									const admin = yield* client(alt.member, alt.name)
									const observed = yield* awaitFact(
										Effect.sync(() => {
											if (observedCommitPid !== null) {
												return Option.some(String(observedCommitPid))
											}
											if (childExited) {
												return Option.some("EXITED")
											}
											return Option.none()
										})
									)
									assert.notEqual(
										observed,
										"EXITED",
										"blocked pipelined segment must forward Flight 2 COMMIT while holder holds ACCESS SHARE"
									)
									assert.ok(
										Number(observed) > 0,
										`proxy BackendKeyData must capture a positive PostgreSQL backend pid, got ${observed}`
									)
									assert.ok(
										blockedProxy.stats().pipelinedFlight2,
										"blocked pipelined rollback test must observe pipelined Flight 2"
									)
									const [blockedOut, blockedErr, blockedExit] = yield* Fiber.join(childDone)
									const blockedLines = Arr.filter(
										Str.split(`${blockedOut}${blockedErr}`, "\n"),
										Str.isNonEmpty
									)
									assert.equal(
										Number(blockedExit),
										1,
										`blocked pipelined segment under SET LOCAL lock_timeout must exit 1 Busy, got ${String(blockedExit)}: ${Arr.join(blockedLines, "; ")}`
									)
									assert.ok(
										Arr.some(blockedLines, Str.includes("GZ0916")),
										`blocked pipelined segment must report GZ0916 Busy, got: ${Arr.join(blockedLines, "; ")}`
									)
									yield* awaitFact(
										Effect.gen(function* () {
											const state = yield* query(
												admin,
												`SELECT CASE WHEN EXISTS (
  SELECT 1 FROM pg_catalog.pg_stat_activity WHERE pid = ${observed}
) OR EXISTS (
  SELECT 1 FROM pg_catalog.pg_locks WHERE pid = ${observed}
) THEN 'ALIVE' ELSE 'GONE' END`
											)
											return state[0] === "GONE" ? Option.some(true) : Option.none()
										})
									)
									yield* releaseHolder
								})
							)
							yield* waitNoOtherBackends(alt.member, alt.name)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname IN ('tf_first', 'tf_second')`
								),
								["0"],
								"blocked pipelined Flight 2 carrying SET LOCAL lock_timeout rolls back whole (no tf_first/tf_second)"
							)
							assert.deepEqual(
								yield* rows(
									alt.member,
									alt.name,
									`SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'tf_gate' AND a.attname = 'extra' AND NOT a.attisdropped`
								),
								["0"],
								"blocked pipelined Flight 2 carrying SET LOCAL lock_timeout rolls back whole (no tf_gate.extra)"
							)
							assert.deepEqual(
								yield* rows(alt.member, alt.name, `SELECT count(*) FROM ${internals}.generation`),
								["1"],
								"generation still 1 after blocked pipelined segment rolled back under lock_timeout"
							)
							yield* verifyTwoFlightResume("blockedLockTimeoutRollback", blockedRollbackDir, false)

							yield* resetDatabase(alt.member, alt.name, root)
							const alterInit = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 10)
							assert.equal(
								alterInit.status,
								0,
								`alter baseline init: ${Arr.join(alterInit.lines, "; ")}`
							)
							yield* setupAlterOnlineBase(clone.member, clone.name)
							yield* writeFolder(
								folders,
								"2_alters",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								alterOnlineFolderFiles
							)
							const uninterrupted = yield* runMigrate(
								checkoutRoot,
								dir,
								clone.member,
								clone.name,
								10
							)
							assert.equal(
								uninterrupted.status,
								0,
								`uninterrupted: ${Arr.join(uninterrupted.lines, "; ")}`
							)
							const expectedCatalog = yield* catalogSnapshotV2(clone.member, clone.name, internals)
							const ovlSigs = yield* rows(
								clone.member,
								clone.name,
								`SELECT p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'TimebackStored' AND p.proname IN ('ovl_fn', 'same_ovl') ORDER BY 1, 2`
							)
							assert.deepEqual(
								ovlSigs,
								["ovl_fn|x text", "same_ovl|x integer"],
								"base function-overload skip semantics preserved for both pre-existing and same-segment overloads"
							)

							const preSteps = partitionOnlineFiles(
								Arr.map(alterOnlineFolderFiles, ([file, text]) => ({ file, text }))
							).preSegments
							assert.equal(preSteps.length, 5, "5 pre-final steps (3 tx segments + 2 no-tx files)")

							yield* resetDatabase(clone.member, clone.name, root)

							const crashPlan: ReadonlyArray<
								| { readonly kind: "cutTx"; readonly stepIdx: number; readonly commitCount: number }
								| {
										readonly kind: "killNoTx"
										readonly stepIdx: number
										readonly indexName: string
										readonly matchSql: string
								  }
							> = [
								{ kind: "cutTx", stepIdx: 0, commitCount: 1 },
								{
									kind: "killNoTx",
									stepIdx: 1,
									indexName: "alt_t_tag_uq",
									matchSql: 'CREATE UNIQUE INDEX CONCURRENTLY "alt_t_tag_uq"'
								},
								{ kind: "cutTx", stepIdx: 2, commitCount: 2 },
								{
									kind: "killNoTx",
									stepIdx: 3,
									indexName: "alt_t_extra_idx",
									matchSql: 'CREATE INDEX CONCURRENTLY "alt_t_extra_idx"'
								},
								{ kind: "cutTx", stepIdx: 4, commitCount: 3 }
							]

							for (const plan of crashPlan) {
								const crashDb = alt.name
								yield* resetDatabase(alt.member, crashDb, root)
								const subDir = yield* fs.makeTempDirectoryScoped({
									prefix: `grizzle-inv-crash-${String(plan.stepIdx)}-`
								})
								const sub = yield* qtiProjectForRoot(checkoutRoot, subDir, root)
								const initSub = yield* runMigrate(checkoutRoot, subDir, alt.member, crashDb, 10)
								assert.equal(
									initSub.status,
									0,
									`crash ${String(plan.stepIdx)} init: ${Arr.join(initSub.lines, "; ")}`
								)
								yield* setupAlterOnlineBase(alt.member, crashDb)
								yield* writeFolder(
									sub.folders,
									"2_alters",
									1,
									sub.aSnap,
									[sub.aSnap.own],
									{ kind: "alone", why: "same" },
									alterOnlineFolderFiles
								)

								if (plan.kind === "cutTx") {
									yield* Effect.scoped(
										Effect.gen(function* () {
											const cutProxy = yield* pgWireProxy(
												alt.member,
												{ kind: "fast" },
												{
													kind: "cutAfterCommits",
													afterMarkerSql: "pg_try_advisory_lock",
													commitCount: plan.commitCount
												}
											)
											const severed = yield* runBinOverProxy(
												checkoutRoot,
												subDir,
												["migrate", "grizzle.config.ts", "--lock-wait", "10"],
												cutProxy.port,
												crashDb
											)
											assert.equal(
												severed.status,
												70,
												`severing TCP after tx commit ${String(plan.commitCount)} must abort real migrate process (status 70), got ${String(severed.status)}`
											)
										})
									)
									yield* waitNoOtherBackends(alt.member, crashDb)
									const gensBeforeResume = yield* rows(
										alt.member,
										crashDb,
										`SELECT count(*) FROM ${internals}.generation`
									)
									assert.deepEqual(
										gensBeforeResume,
										["1"],
										`generation 2 must not be committed yet after cut at step ${String(plan.stepIdx)}`
									)
								} else {
									yield* killMidConcurrentIndexBuild(
										checkoutRoot,
										subDir,
										alt.member,
										crashDb,
										plan.indexName,
										plan.matchSql
									)
									yield* waitNoOtherBackends(alt.member, crashDb)
								}

								const resumed = yield* runMigrate(checkoutRoot, subDir, alt.member, crashDb, 10)
								assert.equal(
									resumed.status,
									0,
									`resume after real kill at pre-step ${String(plan.stepIdx)} failed: ${Arr.join(resumed.lines, "; ")}`
								)
								const actualCatalog = yield* catalogSnapshotV2(alt.member, crashDb, internals)
								assert.deepEqual(
									actualCatalog,
									expectedCatalog,
									`final catalog and rows after real kill at pre-step ${String(plan.stepIdx)} must equal uninterrupted run`
								)
							}
							return
						}

						if (scenario === "resumeNoLockOnAppliedSegment") {
							yield* execSqls(clone.member, clone.name, [
								`CREATE TABLE "TimebackStored"."lk_t" (id int8 PRIMARY KEY, v int8 NOT NULL)`,
								`CREATE TABLE "TimebackStored"."lk_t2" (id int8 PRIMARY KEY, v int8 NOT NULL)`,
								`CREATE TABLE "TimebackStored"."lk_other" (id int8 PRIMARY KEY, v int8 NOT NULL)`
							])
							const files: ReadonlyArray<readonly [string, string]> = [
								[
									"0001.sql",
									`ALTER TABLE "TimebackStored"."lk_t" ADD COLUMN "added" int8 NOT NULL DEFAULT 1;\n`
								],
								[
									"0002.sql",
									`ALTER TABLE "TimebackStored"."lk_t2" ADD CONSTRAINT "lk_t2_v_pos" CHECK (v > 0) NOT VALID;\n`
								],
								[
									"0003.sql",
									`${noTransactionHeader}CREATE INDEX CONCURRENTLY "lk_other_idx" ON "TimebackStored"."lk_other" (v);\n`
								],
								["0004.sql", `CREATE TABLE "TimebackStored"."lk_done" (id int8 PRIMARY KEY);\n`]
							]
							yield* writeFolder(
								folders,
								"2_lk_resume",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								files
							)
							yield* execSqls(clone.member, clone.name, [files[0]?.[1] ?? "", files[1]?.[1] ?? ""])
							const proxy = yield* pgWireProxy(clone.member, { kind: "fast" }, { kind: "observe" })
							const ran = yield* Effect.scoped(
								holdLockSession(
									clone.member,
									clone.name,
									`LOCK TABLE "TimebackStored"."lk_t" IN ACCESS SHARE MODE`
								).pipe(
									Effect.andThen(
										runBinOverProxy(
											checkoutRoot,
											dir,
											["migrate", "grizzle.config.ts", "--lock-wait", "2"],
											proxy.port,
											clone.name
										)
									)
								)
							)
							const wire = proxy.stats()
							assert.equal(
								ran.status,
								0,
								`resume under ACCESS SHARE must complete without Busy: ${Arr.join(ran.lines, "; ")}`
							)
							assert.equal(
								countWireQueriesMatching(wire.queries, 'ALTER TABLE "TimebackStored"."lk_t"'),
								0,
								"already-applied ALTER TABLE lk_t must never be sent on the wire on resume"
							)
							return
						}

						if (scenario === "resumeNoLockOnValidIndex") {
							yield* execSqls(clone.member, clone.name, [
								`CREATE TABLE "TimebackStored"."idx_t" (id int8 PRIMARY KEY, k int8 NOT NULL)`,
								`CREATE INDEX "idx_t_k_idx" ON "TimebackStored"."idx_t" (k)`
							])
							yield* writeFolder(
								folders,
								"2_valid_idx",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								[
									[
										"0001.sql",
										`${noTransactionHeader}CREATE INDEX CONCURRENTLY "idx_t_k_idx" ON "TimebackStored"."idx_t" (k);\n`
									],
									["0002.sql", `CREATE TABLE "TimebackStored"."idx_done" (id int8 PRIMARY KEY);\n`]
								]
							)
							const proxy = yield* pgWireProxy(
								clone.member,
								{ kind: "fast" },
								{ kind: "severOnQuery", matchSql: "INDEX CONCURRENTLY" }
							)
							const result = yield* Effect.scoped(
								holdLockSession(
									clone.member,
									clone.name,
									`LOCK TABLE "TimebackStored"."idx_t" IN SHARE ROW EXCLUSIVE MODE`
								).pipe(
									Effect.andThen(
										runBinOverProxy(
											checkoutRoot,
											dir,
											["migrate", "grizzle.config.ts", "--lock-wait", "2"],
											proxy.port,
											clone.name
										)
									)
								)
							)
							const wire = proxy.stats()
							assert.equal(
								result.status,
								0,
								`resume with already-valid index must complete without sending INDEX CONCURRENTLY: ${Arr.join(result.lines, "; ")}`
							)
							assert.equal(
								countWireQueriesMatching(wire.queries, "INDEX CONCURRENTLY"),
								0,
								"already-valid index must send zero CREATE/DROP INDEX CONCURRENTLY statements on the wire"
							)
							return
						}

						if (scenario === "memberConflictBeforeLaterFolderFailure") {
							yield* writeFolder(
								folders,
								"2_b",
								1,
								bSnap,
								[bSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)
							const bRes = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(bRes.status, 0, `2_b: ${Arr.join(bRes.lines, "; ")}`)

							yield* rows(
								clone.member,
								clone.name,
								`UPDATE ${internals}.contract_member SET member = decode('${strayMember}', 'hex') WHERE contract = decode('${aSnap.serving}', 'hex') AND login = '${reader}'`
							)
							const bothAccepted = Arr.sort(
								[aSnap.own, bSnap.own],
								Order.mapInput(Order.String, (entry) =>
									Predicate.isObject(entry) &&
									Predicate.hasProperty(entry, "id") &&
									typeof entry.id === "string"
										? entry.id
										: ""
								)
							)
							yield* writeFolder(
								folders,
								"3_return_a",
								2,
								aSnap,
								bothAccepted,
								{ kind: "adjacent" },
								[["0001.sql", "SELECT 1;\n"]]
							)
							yield* writeFolder(folders, "4_boom", 3, aSnap, bothAccepted, { kind: "adjacent" }, [
								["0001.sql", "SELECT 1 / 0;\n"]
							])
							const ran = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(
								ran.status,
								1,
								`expected exit 1 Diverged, got ${String(ran.status)}: ${Arr.join(ran.lines, "; ")}`
							)
							assert.ok(
								Arr.some(
									ran.lines,
									(l) =>
										Str.startsWith(`migrations/${root}/3_return_a GZ0917 `)(l) &&
										Str.includes("members differ")(l)
								),
								`folder 1 member conflict Diverged must win over folder 2 22012: ${Arr.join(ran.lines, "; ")}`
							)
							assert.deepEqual(
								yield* rows(
									clone.member,
									clone.name,
									`SELECT count(*) FROM ${internals}.generation`
								),
								["2"],
								"failed transaction rolled back cleanly"
							)
							return
						}

						if (scenario === "onlineCommitFenceAndMembers") {
							yield* writeFolder(
								folders,
								"2_b",
								1,
								bSnap,
								[bSnap.own],
								{ kind: "alone", why: "same" },
								[["0001.sql", "SELECT 1;\n"]]
							)
							const bRes = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(bRes.status, 0, `2_b: ${Arr.join(bRes.lines, "; ")}`)

							yield* rows(
								clone.member,
								clone.name,
								`CREATE TABLE "TimebackStored"."oc_t" (id int8 PRIMARY KEY, k int8 NOT NULL)`
							)
							yield* rows(
								clone.member,
								clone.name,
								`UPDATE ${internals}.contract_member SET member = decode('${strayMember}', 'hex') WHERE contract = decode('${aSnap.serving}', 'hex') AND login = '${reader}'`
							)
							const bothAccepted = Arr.sort(
								[aSnap.own, bSnap.own],
								Order.mapInput(Order.String, (entry) =>
									Predicate.isObject(entry) &&
									Predicate.hasProperty(entry, "id") &&
									typeof entry.id === "string"
										? entry.id
										: ""
								)
							)
							yield* writeFolder(
								folders,
								"3_online_mem",
								2,
								aSnap,
								bothAccepted,
								{ kind: "adjacent" },
								[
									[
										"0001.sql",
										`${noTransactionHeader}CREATE INDEX CONCURRENTLY "oc_t_k_idx" ON "TimebackStored"."oc_t" (k);\n`
									],
									["0002.sql", "SELECT 1;\n"]
								]
							)
							const memRes = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(memRes.status, 1, "online member conflict must refuse exit 1")
							assert.ok(
								Arr.some(
									memRes.lines,
									(l) =>
										Str.startsWith(`migrations/${root}/3_online_mem GZ0917 `)(l) &&
										Str.includes("members differ")(l)
								),
								`commitOnlineFolder must refuse conflicting contract_member: ${Arr.join(memRes.lines, "; ")}`
							)

							yield* fs.remove(`${folders}/3_online_mem`, { recursive: true })
							yield* writeFolder(
								folders,
								"3_online_fence",
								2,
								bSnap,
								[bSnap.own],
								{ kind: "alone", why: "same" },
								[
									["0001.sql", `CREATE SCHEMA "foreign_online_bridge";\n`],
									[
										"0002.sql",
										`${noTransactionHeader}CREATE INDEX CONCURRENTLY "oc_t_k_idx" ON "TimebackStored"."oc_t" (k);\n`
									],
									["0003.sql", "SELECT 1;\n"]
								]
							)
							const fenceRes = yield* runMigrate(checkoutRoot, dir, clone.member, clone.name, 5)
							assert.equal(
								fenceRes.status,
								1,
								`commitOnlineFolder must refuse OwnerBridges: ${Arr.join(fenceRes.lines, "; ")}`
							)
							assert.ok(
								Arr.some(
									fenceRes.lines,
									(l) =>
										Str.startsWith(`${root} GZ0924 `)(l) && Str.includes("foreign_online_bridge")(l)
								),
								`expected GZ0924 naming foreign_online_bridge from commitOnlineFolder, got: ${Arr.join(fenceRes.lines, "; ")}`
							)
							assert.deepEqual(
								yield* rows(
									clone.member,
									clone.name,
									`SELECT count(*) FROM ${internals}.generation`
								),
								["2"],
								"commitOnlineFolder must refuse OwnerBridges BEFORE committing generation 3"
							)
							return
						}

						if (scenario === "intraSegmentFlipMatchesMain") {
							const flipFiles: ReadonlyArray<readonly [string, string]> = [
								[
									"0001.sql",
									`CREATE TABLE "TimebackStored"."flip_t" (id int8 PRIMARY KEY, c int8 NOT NULL);\n`
								],
								[
									"0002.sql",
									`ALTER TABLE "TimebackStored"."flip_t" ADD COLUMN "c" int8 NOT NULL DEFAULT 1;\n`
								],
								[
									"0003.sql",
									`${noTransactionHeader}CREATE INDEX CONCURRENTLY "flip_t_c_idx" ON "TimebackStored"."flip_t" ("c");\n`
								],
								[
									"0004.sql",
									`${newTransactionHeader}CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "TimebackStored";\n`
								],
								[
									"0005.sql",
									`CREATE FUNCTION "TimebackStored"."similarity"(x int4) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT x';\n`
								],
								["0006.sql", `${newTransactionHeader}SELECT 1;\n`]
							]
							yield* writeFolder(
								folders,
								"2_flip",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								flipFiles
							)
							const proxy = yield* pgWireProxy(clone.member, { kind: "fast" }, { kind: "observe" })
							const reworkRan = yield* runBinOverProxy(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								proxy.port,
								clone.name
							)
							const wire = proxy.stats()
							assert.equal(
								reworkRan.status,
								0,
								`intra-segment flip must succeed as on main: ${Arr.join(reworkRan.lines, "; ")}`
							)
							assert.equal(
								countWireQueriesMatching(wire.queries, 'CREATE TABLE "TimebackStored"."flip_t"'),
								1,
								"qualifying-free flip segment must execute 0001 CREATE TABLE exactly once (no aborted Flight 2 + retry)"
							)
							assert.equal(
								countWireQueriesMatching(
									wire.queries,
									'ALTER TABLE "TimebackStored"."flip_t" ADD COLUMN "c"'
								),
								0,
								"0002 ADD COLUMN c must be skipped on per-file check without ever running"
							)
							assert.equal(
								countWireQueriesMatching(
									wire.queries,
									'CREATE FUNCTION "TimebackStored"."similarity"'
								),
								0,
								"0005 CREATE FUNCTION similarity(int4) must be skipped after 0004 CREATE EXTENSION pg_trgm"
							)
							const reworkCatalog = yield* catalogSnapshotV2(clone.member, clone.name, internals)
							yield* resetDatabase(clone.member, clone.name, root)

							const v2FormatDigest = yield* readV2FormatDigest(checkoutRoot)
							const baseTree = yield* extractBaseMainTree(checkoutRoot)
							const alt = yield* dbAlt
							yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(alt.member, alt.name, root)))
							const baseDir = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-inv-flip-base-"
							})
							const baseProj = yield* qtiProjectForRootWithFormat(
								baseTree,
								baseTree,
								checkoutRoot,
								baseDir,
								root,
								3
							)
							const baseInit = yield* runBinDirect(
								baseTree,
								baseDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								alt.member,
								alt.name
							)
							assert.equal(baseInit.status, 0, `base init: ${Arr.join(baseInit.lines, "; ")}`)
							yield* writeFolder(
								baseProj.folders,
								"2_flip",
								1,
								baseProj.aSnap,
								[baseProj.aSnap.own],
								{ kind: "alone", why: "same" },
								flipFiles
							)
							const baseRan = yield* runBinDirect(
								baseTree,
								baseDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								alt.member,
								alt.name
							)
							assert.equal(reworkRan.status, baseRan.status, "flip exit status equals main")
							assert.deepEqual(reworkRan.lines, baseRan.lines, "flip output lines equal main")
							assert.deepEqual(
								reworkCatalog,
								projectV1SnapshotToV2(
									yield* catalogSnapshotV1(alt.member, alt.name, internals),
									v2FormatDigest
								),
								"flip whole catalog snapshot equals projected main (including single pg_trgm similarity signature)"
							)
							return
						}

						if (scenario === "implicitObjectCollisionMatchesMain") {
							const v2FormatDigest = yield* readV2FormatDigest(checkoutRoot)
							const baseTree = yield* extractBaseMainTree(checkoutRoot)
							const alt = yield* dbAlt
							yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(alt.member, alt.name, root)))
							const cases: ReadonlyArray<{
								readonly label: string
								readonly folderName: string
								readonly seedSqls: ReadonlyArray<string>
								readonly files: ReadonlyArray<readonly [string, string]>
							}> = [
								{
									label: "createTableImplicitPkeyIndex",
									folderName: "2_imp_pkey",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										["0001.sql", `CREATE TABLE "TimebackStored"."imp_t" (id int8 PRIMARY KEY);\n`],
										["0002.sql", `CREATE INDEX "imp_t_pkey" ON "TimebackStored"."imp_u" (x);\n`],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTableIdentitySequence",
									folderName: "2_imp_seq",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_seq_t" (id int8 GENERATED ALWAYS AS IDENTITY);\n`
										],
										[
											"0002.sql",
											`CREATE TABLE "TimebackStored"."imp_seq_t_id_seq" (id int8 PRIMARY KEY);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTableArrayType",
									folderName: "2_imp_arr",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_arr_t" (id int8 PRIMARY KEY);\n`
										],
										["0002.sql", `CREATE DOMAIN "TimebackStored"."_imp_arr_t" AS int4;\n`],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "uniqueUsingIndexRename",
									folderName: "2_imp_uq_rename",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`,
										`CREATE TABLE "TimebackStored"."imp_u2" (id int8 PRIMARY KEY, x int8 NOT NULL)`,
										`CREATE UNIQUE INDEX "imp_uq_i" ON "TimebackStored"."imp_u" (x)`
									],
									files: [
										[
											"0001.sql",
											`ALTER TABLE "TimebackStored"."imp_u" ADD CONSTRAINT "imp_uq_c" UNIQUE USING INDEX "imp_uq_i";\n`
										],
										["0002.sql", `CREATE INDEX "imp_uq_c" ON "TimebackStored"."imp_u2" (x);\n`],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u2_x_idx" ON "TimebackStored"."imp_u2" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTablePartitionOfIndex",
									folderName: "2_imp_part",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_part_t" (id int8 NOT NULL, a int8 NOT NULL) PARTITION BY LIST (id)`,
										`CREATE INDEX "imp_part_t_a_idx" ON "TimebackStored"."imp_part_t" (a)`,
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_part_p" PARTITION OF "TimebackStored"."imp_part_t" FOR VALUES IN (1);\n`
										],
										[
											"0002.sql",
											`CREATE INDEX "imp_part_p_a_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTableIdentitySequenceName",
									folderName: "2_imp_seq_name",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_seqn_t" (id int8 GENERATED ALWAYS AS IDENTITY (SEQUENCE NAME "TimebackStored"."custom_seq_rel"));\n`
										],
										[
											"0002.sql",
											`CREATE TABLE "TimebackStored"."custom_seq_rel" (id int8 PRIMARY KEY);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createIndexOnPartitionedTable",
									folderName: "2_imp_part_idx",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_ci_pt" (a int8 NOT NULL) PARTITION BY LIST (a)`,
										`CREATE TABLE "TimebackStored"."imp_ci_pt_1" PARTITION OF "TimebackStored"."imp_ci_pt" FOR VALUES IN (1)`,
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE INDEX "imp_ci_pt_a_ix" ON "TimebackStored"."imp_ci_pt" (a);\n`
										],
										[
											"0002.sql",
											`CREATE INDEX "imp_ci_pt_1_a_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "addColumnUniqueOnPartitionedTable",
									folderName: "2_imp_part_addcol_uq",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_ac_pt" (a int8 NOT NULL) PARTITION BY LIST (a)`,
										`CREATE TABLE "${root}"."imp_ac_pt_1" PARTITION OF "TimebackStored"."imp_ac_pt" FOR VALUES IN (1)`,
										`CREATE TABLE "${root}"."imp_ac_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`ALTER TABLE "TimebackStored"."imp_ac_pt" ADD COLUMN "c" int8 NOT NULL DEFAULT 1, ADD UNIQUE (a, c);\n`
										],
										[
											"0002.sql",
											`CREATE INDEX "imp_ac_pt_1_a_c_key" ON "${root}"."imp_ac_u" (x);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_ac_u_x_idx" ON "${root}"."imp_ac_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTablePartitionOfIndexFormFeed",
									folderName: "2_imp_part_ff",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_part_ff_t" (id int8 NOT NULL, a int8 NOT NULL) PARTITION BY LIST (id)`,
										`CREATE INDEX "imp_part_ff_t_a_idx" ON "TimebackStored"."imp_part_ff_t" (a)`,
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_part_ff_p" PARTITION\fOF "TimebackStored"."imp_part_ff_t" FOR VALUES IN (1);\n`
										],
										[
											"0002.sql",
											`CREATE INDEX "imp_part_ff_p_a_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								},
								{
									label: "createTableIdentitySequenceNameFormFeed",
									folderName: "2_imp_seq_name_ff",
									seedSqls: [
										`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
									],
									files: [
										[
											"0001.sql",
											`CREATE TABLE "TimebackStored"."imp_seqn_ff_t" (id int8 GENERATED ALWAYS AS IDENTITY (SEQUENCE\fNAME "TimebackStored"."custom_seq_ff_rel"));\n`
										],
										[
											"0002.sql",
											`CREATE TABLE "TimebackStored"."custom_seq_ff_rel" (id int8 PRIMARY KEY);\n`
										],
										[
											"0003.sql",
											`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
										],
										["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
									]
								}
							]

							const runImpCase = (
								target: { readonly member: PgMember; readonly name: string },
								treeRoot: string,
								which: "base" | "rework",
								imp: {
									readonly label: string
									readonly folderName: string
									readonly seedSqls: ReadonlyArray<string>
									readonly files: ReadonlyArray<readonly [string, string]>
								}
							) =>
								Effect.gen(function* () {
									yield* resetDatabase(target.member, target.name, root)
									const subDir = yield* fs.makeTempDirectoryScoped({
										prefix: `grizzle-imp-${imp.label}-${which}-`
									})
									const proj = yield* qtiProjectForRootWithFormat(
										baseTree,
										which === "base" ? baseTree : checkoutRoot,
										checkoutRoot,
										subDir,
										root,
										which === "base" ? 3 : 4
									)
									const init = yield* runBinDirect(
										treeRoot,
										subDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										target.member,
										target.name
									)
									assert.equal(
										init.status,
										0,
										`${imp.label} ${which} init failed: ${Arr.join(init.lines, "; ")}`
									)
									yield* execSqls(target.member, target.name, imp.seedSqls)
									const folderSnap =
										which === "base"
											? proj.aSnap
											: yield* draftedV2Snap(checkoutRoot, root, proj.aSnap)
									yield* writeFolder(
										proj.folders,
										imp.folderName,
										1,
										folderSnap,
										[proj.aSnap.own],
										{ kind: "alone", why: "same" },
										imp.files
									)
									const ran = yield* runBinDirect(
										treeRoot,
										subDir,
										["migrate", "grizzle.config.ts", "--lock-wait", "5"],
										target.member,
										target.name
									)
									const snap =
										which === "base"
											? projectV1SnapshotToV2(
													yield* catalogSnapshotV1(target.member, target.name, internals),
													v2FormatDigest
												)
											: yield* catalogSnapshotV2(target.member, target.name, internals)
									return { ran, snap }
								})

							assert.equal(
								planPreFinalTxSegment(`migrations/${root}/2_imp_seq_cross`, [
									{
										file: "0001.sql",
										text: `CREATE TABLE "TimebackStored"."imp_seq_cross_t" (id int8 GENERATED ALWAYS AS IDENTITY (SEQUENCE NAME "OtherSchema"."custom_seq_rel"));\n`
									},
									{
										file: "0002.sql",
										text: `CREATE TABLE "OtherSchema"."custom_seq_rel" (id int8 PRIMARY KEY);\n`
									}
								]).kind,
								"perFile",
								"cross-schema SEQUENCE NAME must conservatively plan perFile across schemas"
							)
							for (const imp of cases) {
								yield* resetDatabase(clone.member, clone.name, root)
								const baseSide = yield* runImpCase(alt, baseTree, "base", imp)
								yield* resetDatabase(alt.member, alt.name, root)
								const reworkSide = yield* runImpCase(clone, checkoutRoot, "rework", imp)
								assert.equal(
									baseSide.ran.status,
									1,
									`${imp.label}: real main must refuse with exit 1 Diverged, got ${String(baseSide.ran.status)}: ${Arr.join(baseSide.ran.lines, "; ")}`
								)
								assert.ok(
									Arr.some(baseSide.ran.lines, Str.includes("GZ0917")),
									`${imp.label}: real main refusal must be GZ0917 Diverged (not an unrelated refusal), got: ${Arr.join(baseSide.ran.lines, "; ")}`
								)
								assert.equal(
									reworkSide.ran.status,
									baseSide.ran.status,
									`${imp.label}: rework exit must equal main (${String(baseSide.ran.status)}), got ${String(reworkSide.ran.status)}: rework=${Arr.join(reworkSide.ran.lines, "; ")} vs main=${Arr.join(baseSide.ran.lines, "; ")}`
								)
								assert.deepEqual(
									reworkSide.ran.lines,
									baseSide.ran.lines,
									`${imp.label}: rework diagnostic must equal main's Diverged verbatim`
								)
								assert.deepEqual(
									reworkSide.snap,
									baseSide.snap,
									`${imp.label}: whole catalog snapshot after refusal must equal projected main`
								)
							}
							const inheritedImp: {
								readonly label: string
								readonly folderName: string
								readonly seedSqls: ReadonlyArray<string>
								readonly files: ReadonlyArray<readonly [string, string]>
							} = {
								label: "addColumnOnInheritedTable",
								folderName: "2_imp_inh_addcol",
								seedSqls: [
									`CREATE TABLE "TimebackStored"."imp_inh_p" (id int8 PRIMARY KEY)`,
									`CREATE TABLE "TimebackStored"."imp_inh_c" () INHERITS ("TimebackStored"."imp_inh_p")`,
									`CREATE TABLE "TimebackStored"."imp_u" (id int8 PRIMARY KEY, x int8 NOT NULL)`
								],
								files: [
									[
										"0001.sql",
										`ALTER TABLE "TimebackStored"."imp_inh_p" ADD COLUMN "c" int8 NOT NULL DEFAULT 1;\n`
									],
									[
										"0002.sql",
										`ALTER TABLE "TimebackStored"."imp_inh_c" ADD COLUMN "c" int8 NOT NULL DEFAULT 1;\n`
									],
									[
										"0003.sql",
										`${noTransactionHeader}CREATE INDEX CONCURRENTLY "imp_u_x_idx" ON "TimebackStored"."imp_u" (x);\n`
									],
									["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
								]
							}
							yield* resetDatabase(clone.member, clone.name, root)
							const inhBase = yield* runImpCase(alt, baseTree, "base", inheritedImp)
							yield* resetDatabase(alt.member, alt.name, root)
							const inhRework = yield* runImpCase(clone, checkoutRoot, "rework", inheritedImp)
							assert.equal(
								inhBase.ran.status,
								0,
								`${inheritedImp.label}: real main must succeed with exit 0, got ${String(inhBase.ran.status)}: ${Arr.join(inhBase.ran.lines, "; ")}`
							)
							assert.equal(
								inhRework.ran.status,
								inhBase.ran.status,
								`${inheritedImp.label}: rework exit must equal main (${String(inhBase.ran.status)}), got ${String(inhRework.ran.status)}: rework=${Arr.join(inhRework.ran.lines, "; ")} vs main=${Arr.join(inhBase.ran.lines, "; ")}`
							)
							assert.deepEqual(
								inhRework.ran.lines,
								inhBase.ran.lines,
								`${inheritedImp.label}: rework output must equal main verbatim`
							)
							assert.deepEqual(
								inhRework.snap,
								inhBase.snap,
								`${inheritedImp.label}: catalog after apply must equal main`
							)
							return
						}

						if (scenario === "preFinalWriteFlightFailureSingleAttempt") {
							const seedSqls = [
								`CREATE TABLE "TimebackStored"."wf_existing" (id int8 PRIMARY KEY, k int8 NOT NULL)`,
								`INSERT INTO "TimebackStored"."wf_existing" VALUES (1, 7), (2, 7)`
							]
							const failFiles: ReadonlyArray<readonly [string, string]> = [
								["0001.sql", `CREATE TABLE "TimebackStored"."wf_first" (id int8 PRIMARY KEY);\n`],
								[
									"0002.sql",
									`CREATE UNIQUE INDEX "wf_existing_k_uq" ON "TimebackStored"."wf_existing" (k);\n`
								],
								[
									"0003.sql",
									`${noTransactionHeader}CREATE INDEX CONCURRENTLY "wf_first_id_idx" ON "TimebackStored"."wf_first" (id);\n`
								],
								["0004.sql", `${newTransactionHeader}SELECT 1;\n`]
							]
							yield* execSqls(clone.member, clone.name, seedSqls)
							yield* writeFolder(
								folders,
								"2_wf_fail",
								1,
								aSnap,
								[aSnap.own],
								{ kind: "alone", why: "same" },
								failFiles
							)
							const proxy = yield* pgWireProxy(clone.member, { kind: "fast" }, { kind: "observe" })
							const rollbacksBefore = yield* rollbacksOf(clone.member, clone.name)
							const reworkRan = yield* runBinOverProxy(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								proxy.port,
								clone.name
							)
							const rollbacksAfter = yield* rollbacksOf(clone.member, clone.name)
							const wire = proxy.stats()
							const reworkCatalog = yield* catalogSnapshotV2(clone.member, clone.name, internals)
							yield* resetDatabase(clone.member, clone.name, root)

							const v2FormatDigest = yield* readV2FormatDigest(checkoutRoot)
							const baseTree = yield* extractBaseMainTree(checkoutRoot)
							const alt = yield* dbAlt
							yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(alt.member, alt.name, root)))
							const baseDir = yield* fs.makeTempDirectoryScoped({
								prefix: "grizzle-inv-wffail-base-"
							})
							const baseProj = yield* qtiProjectForRootWithFormat(
								baseTree,
								baseTree,
								checkoutRoot,
								baseDir,
								root,
								3
							)
							const baseInit = yield* runBinDirect(
								baseTree,
								baseDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								alt.member,
								alt.name
							)
							assert.equal(baseInit.status, 0, `base init: ${Arr.join(baseInit.lines, "; ")}`)
							yield* execSqls(alt.member, alt.name, seedSqls)
							yield* writeFolder(
								baseProj.folders,
								"2_wf_fail",
								1,
								baseProj.aSnap,
								[baseProj.aSnap.own],
								{ kind: "alone", why: "same" },
								failFiles
							)
							const baseRan = yield* runBinDirect(
								baseTree,
								baseDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								alt.member,
								alt.name
							)

							assert.equal(
								reworkRan.status,
								70,
								`expected exit 70: ${Arr.join(reworkRan.lines, "; ")}`
							)
							assert.equal(
								reworkRan.status,
								baseRan.status,
								"write-flight failure exit equals main"
							)
							assert.deepEqual(
								reworkRan.lines,
								baseRan.lines,
								"write-flight failure diagnostic equals main verbatim"
							)
							assert.equal(
								countWireQueriesMatching(wire.queries, 'CREATE TABLE "TimebackStored"."wf_first"'),
								1,
								"file 1 must be transmitted AT MOST ONCE on a mid-segment failure (no second pass)"
							)
							assert.equal(
								countWireQueriesMatching(wire.queries, 'CREATE UNIQUE INDEX "wf_existing_k_uq"'),
								1,
								"failing file 2 must be transmitted AT MOST ONCE (no second pass)"
							)
							assert.equal(
								rollbacksAfter - rollbacksBefore,
								2,
								`expected exactly 2 rollbacks (1 no-op attempt entering online folder + 1 failed pre-final tx), got ${String(rollbacksAfter - rollbacksBefore)}`
							)
							assert.deepEqual(
								reworkCatalog,
								projectV1SnapshotToV2(
									yield* catalogSnapshotV1(alt.member, alt.name, internals),
									v2FormatDigest
								),
								"rolled-back whole catalog snapshot equals projected main"
							)
							return
						}

						yield* execSqls(clone.member, clone.name, [
							`CREATE TABLE "TimebackStored"."cancel_gate" (id int8 PRIMARY KEY)`,
							`CREATE TABLE "TimebackStored"."cancel_flag" (id int8 PRIMARY KEY, flag int4 NOT NULL)`,
							`INSERT INTO "TimebackStored"."cancel_flag" VALUES (1, 1)`
						])
						yield* writeFolder(
							folders,
							"2_cancel",
							1,
							aSnap,
							[aSnap.own],
							{ kind: "alone", why: "same" },
							[
								[
									"0001.sql",
									`CREATE TABLE "TimebackStored"."cancel_first" (id int8 PRIMARY KEY);\n`
								],
								[
									"0002.sql",
									`ALTER TABLE "TimebackStored"."cancel_gate" ADD COLUMN "c" int8 NOT NULL DEFAULT 1;\n`
								],
								[
									"0003.sql",
									`DO LANGUAGE plpgsql 'BEGIN IF (SELECT EXISTS (SELECT 1 FROM "TimebackStored"."cancel_flag" WHERE CASE WHEN flag = 1 THEN pg_catalog.pg_sleep(60) IS NOT NULL ELSE false END)) THEN RAISE EXCEPTION ''cancel_flag check failed''; END IF; END;';\n`
								],
								[
									"0004.sql",
									`${noTransactionHeader}CREATE INDEX CONCURRENTLY "cancel_first_id_idx" ON "TimebackStored"."cancel_first" (id);\n`
								],
								["0005.sql", `${newTransactionHeader}SELECT 1;\n`]
							]
						)
						const proxy = yield* pgWireProxy(clone.member, { kind: "fast" }, { kind: "observe" })
						let migrateDone = false
						const migrateFiber = yield* Effect.forkChild(
							runBinOverProxy(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								proxy.port,
								clone.name
							).pipe(
								Effect.ensuring(
									Effect.sync(() => {
										migrateDone = true
									})
								)
							)
						)
						const admin = yield* client(clone.member, clone.name)
						const sleepingPid = yield* awaitFact(
							Effect.gen(function* () {
								if (migrateDone) {
									return Option.some("EXITED")
								}
								const found = yield* query(
									admin,
									`SELECT pid::text FROM pg_catalog.pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_catalog.pg_backend_pid()
  AND state = 'active'
  AND wait_event = 'PgSleep'
  AND query LIKE '%cancel_flag%'`
								)
								return found[0] === undefined ? Option.none() : Option.some(found[0])
							})
						)
						if (sleepingPid !== "EXITED") {
							yield* query(admin, `UPDATE "TimebackStored"."cancel_flag" SET flag = 0`)
							yield* query(admin, `SELECT pg_catalog.pg_cancel_backend(${sleepingPid})`)
						}
						const cancelRan = yield* Fiber.join(migrateFiber)
						assert.notEqual(
							sleepingPid,
							"EXITED",
							`migrate exited before reaching write-flight sleep: status=${String(cancelRan.status)} lines=${Arr.join(cancelRan.lines, "; ")}`
						)
						const wire = proxy.stats()

						assert.equal(
							cancelRan.status,
							70,
							`cancelled write flight must exit 70 (never retry and commit), got ${String(cancelRan.status)}: ${Arr.join(cancelRan.lines, "; ")}`
						)
						assert.ok(
							Arr.some(cancelRan.lines, (l) =>
								Str.startsWith(`grizzle GZ0922 migrations/${root}/2_cancel/0003.sql: 57014`)(l)
							),
							`expected GZ0922 57014 on 0003.sql, got: ${Arr.join(cancelRan.lines, "; ")}`
						)
						assert.equal(
							countWireQueriesMatching(
								wire.queries,
								'CREATE TABLE "TimebackStored"."cancel_first"'
							),
							1,
							"cancelled write flight must run file 1 AT MOST ONCE (zero retry)"
						)
						const leakedTable = yield* query(
							admin,
							`SELECT count(*)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'cancel_first'`
						)
						assert.deepEqual(
							leakedTable,
							["0"],
							"cancelled write flight committed nothing (no cancel_first)"
						)
						const leakedCol = yield* query(
							admin,
							`SELECT count(*)::text FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'cancel_gate' AND a.attname = 'c' AND NOT a.attisdropped`
						)
						assert.deepEqual(
							leakedCol,
							["0"],
							"cancelled write flight committed nothing (no cancel_gate.c)"
						)
						const gensAfterCancel = yield* query(
							admin,
							`SELECT count(*)::text FROM ${internals}.generation`
						)
						assert.deepEqual(
							gensAfterCancel,
							["1"],
							"cancelled write flight left generation unchanged"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/apply.ts exact main equivalence across online resume, twoFlight & perFile real kills, wire-level lock avoidance, bundle barrier ordering, intra-segment flips, implicit object collisions, single-attempt mid-segment failures, and write-flight cancel refusal"
		},
		box: "all 11 live PG19 rework invariant scenarios",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t\t\tif (probe.verdict(ans.rows) === "DeferPerFile") {\n\t\t\t\t\t\tyield* utility(metered.connection, "ending pre-flight probe transaction", "ROLLBACK")\n\t\t\t\t\t\treturn yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)\n\t\t\t\t\t}',
				replacement: "\t\t\t\t\tvoid probe.verdict(ans.rows)",
				why: "Skipping Flight 1's DeferPerFile gate sends Flight 2 DDL on already-applied segments, queueing ACCESS EXCLUSIVE behind ACCESS SHARE and hitting Busy."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: '\t\t\tif (indisvalid === "t") {\n\t\t\t\treturn\n\t\t\t}',
				replacement: "",
				why: "Removing the pre-build valid-index early return drops/rebuilds valid indexes and blocks behind SHARE ROW EXCLUSIVE."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\t\t\tEffect.gen(function* () {\n\t\t\t\t\t\t\t\tyield* flushPending()\n\t\t\t\t\t\t\t\tconst savepointBeforeBarrier = lockSavepoint",
				replacement:
					"\t\t\t\t\t\t\tEffect.gen(function* () {\n\t\t\t\t\t\t\t\tconst savepointBeforeBarrier = lockSavepoint",
				why: "Taking the retirement barrier before flushing earlier pending folders sends TimebackLists ACCESS EXCLUSIVE and reports GZ0931 instead of AlphaBundle's 23505."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tconst refuse = (error: CliError): Effect.Effect<never, CliError> =>\n\t\t\t\t\t\tEffect.gen(function* () {\n\t\t\t\t\t\t\tyield* flushPending()\n\t\t\t\t\t\t\treturn yield* error\n\t\t\t\t\t\t})",
				replacement:
					"\t\t\t\t\tconst refuse = (error: CliError): Effect.Effect<never, CliError> => error",
				why: "Raising a later folder's TypeScript refusal before flushing earlier queued SQL steps hides an earlier folder's SQL fault."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\t\t\t\tyield* verifyFencedRows(\n\t\t\t\t\t\troot,\n\t\t\t\t\t\tforeign.rows,\n\t\t\t\t\t\talreadyApplied ? retiringSchemasAfter : retiringSchemas\n\t\t\t\t\t)",
				replacement: "",
				why: "Removing commitOnlineFolder's owner-fence check lets a migrating role bridge schemas during an online commit."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\tconst plan = planPreFinalTxSegment(at, files)\n\t\tif (plan.kind === "perFile") {\n\t\t\treturn yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)\n\t\t}',
				replacement:
					'\t\tconst rawPlan = planPreFinalTxSegment(at, files)\n\t\tconst plan = rawPlan.kind === "twoFlight" ? rawPlan : { kind: "twoFlight" as const, probes: [] }',
				why: "Disabling pre-flight segment qualification sends intra-segment flip and overload segments down the two-flight path, diverging from main."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\tif (probe.kind === "check") {\n\t\t\tif (sawAlwaysRun) {\n\t\t\t\treturn { kind: "perFile" }\n\t\t\t}',
				replacement: '\t\tif (probe.kind === "check") {\n\t\t\tvoid sawAlwaysRun',
				why: "Dropping the always-run-before-probe guard lets CREATE EXTENSION pg_trgm + CREATE FUNCTION similarity(int4) commit both overloads instead of matching main."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\t\t\t\treturn yield* faultOf(`${at}/${file.file}`, failure)",
				replacement:
					'\t\t\t\t\tif (failure.tag === "Server") {\n\t\t\t\t\t\treturn yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)\n\t\t\t\t\t}\n\t\t\t\t\treturn yield* faultOf(`${at}/${file.file}`, failure)',
				why: "Reintroducing a second per-file pass on Flight 2 server errors executes earlier files twice on genuine mid-segment failure and overrides pg_cancel_backend (57014) to commit."
			},
			{
				file: "packages/cli/src/apply.ts",
				original: "\t\treturn yield* runAttempt(0)",
				replacement:
					"\t\treturn yield* runPreFinalTxSegmentPerFile(metered.connection, root, at, files, until)",
				why: "Deleting the twoFlight path skips pipelined Flight 2 execution and fails killAfterEveryOnlineStep's twoFlight TCP cut and blocked-rollback assertions."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"\t\tconst pkey = qualKey(schema, `${table}_pkey`)\n\t\trelations.add(pkey)\n\t\tindexes.add(pkey)\n\t\tschemaCreatedImplicitRelations.add(schema)",
				replacement: "\t\tconst pkey = qualKey(schema, `${table}_pkey`)\n\t\tvoid pkey",
				why: "Omitting implicit relation tracking (t_pkey and schema implicit-suffix watch) lets CREATE TABLE + CREATE INDEX t_pkey fail 42P07 instead of main's Diverged."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t} else if (prevWord === "PARTITION" && word === "OF") {\n\t\t\t\tif (wildcard === "None") {\n\t\t\t\t\twildcard = "Schema"\n\t\t\t\t}\n\t\t\t\tprevWord = word',
				replacement:
					'\t\t\t} else if (prevWord === "PARTITION" && word === "OF") {\n\t\t\t\tprevWord = word',
				why: "Omitting the PARTITION OF wildcard lets CREATE TABLE ... PARTITION OF + CREATE INDEX p_a_idx fail 42P07 instead of main's GZ0917 Diverged."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\t\t} else if (prevWord === "SEQUENCE" && word === "NAME") {\n\t\t\t\twildcard = "AnySchema"\n\t\t\t\tprevWord = word',
				replacement:
					'\t\t\t} else if (prevWord === "SEQUENCE" && word === "NAME") {\n\t\t\t\tprevWord = word',
				why: "Omitting the SEQUENCE NAME wildcard lets GENERATED ... AS IDENTITY (SEQUENCE NAME ...) + colliding relation fail 42P07 instead of main's GZ0917 Diverged."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"WHERE tn.nspname = $1 AND tc.relname = $3 AND (tc.relkind = 'p' OR tc.relhassubclass)",
				replacement: "WHERE tn.nspname = $1 AND tc.relname = $3 AND false",
				why: "Removing the partitioned/inherited target check from createIndex's Flight 1 probe lets CREATE INDEX on a partitioned table pipeline and fail 42P07 instead of main's GZ0917 Diverged."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"WHERE n.nspname = $1 AND r.relname = $2 AND (r.relkind = 'p' OR r.relhassubclass)",
				replacement: "WHERE n.nspname = $1 AND r.relname = $2 AND false",
				why: "Removing the partitioned/inherited target check from addColumn's Flight 1 probe lets ALTER TABLE <partitioned> ADD COLUMN ... UNIQUE pipeline and fail 42P07 instead of main's GZ0917 Diverged."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					"WHERE n.nspname = $1 AND r.relname = $2 AND (r.relkind = 'p' OR r.relhassubclass)",
				replacement: "WHERE n.nspname = $1 AND r.relname = $2 AND r.relkind = 'p'",
				why: "Checking only relkind = 'p' without relhassubclass in addColumn's Flight 1 probe lets inherited-table ADD COLUMN propagation fail 42701 instead of matching main."
			}
		]
	}
)

type GeneratedPreFinalStep =
	| { readonly kind: "createTablePk"; readonly table: string }
	| { readonly kind: "createTableIdentity"; readonly table: string }
	| { readonly kind: "createTableFilled"; readonly table: string }
	| { readonly kind: "dropTable"; readonly table: string }
	| {
			readonly kind: "addColumn"
			readonly table: string
			readonly col: string
			readonly defVal: number
	  }
	| { readonly kind: "dropColumn"; readonly table: string; readonly col: string }
	| { readonly kind: "alterColumnDropDefault"; readonly table: string; readonly col: string }
	| { readonly kind: "addCheckNotValid"; readonly table: string; readonly con: string }
	| { readonly kind: "addNotNullNotValid"; readonly table: string; readonly con: string }
	| {
			readonly kind: "addUniqueUsingIndex"
			readonly table: string
			readonly con: string
			readonly idx: string
	  }
	| { readonly kind: "addForeignKeyNotValid"; readonly table: string; readonly con: string }
	| { readonly kind: "dropTableConstraint"; readonly table: string; readonly con: string }
	| { readonly kind: "validateTableConstraint"; readonly table: string; readonly con: string }
	| { readonly kind: "alterTableRls"; readonly table: string; readonly enable: boolean }
	| {
			readonly kind: "createIndex"
			readonly table: string
			readonly idx: string
			readonly unique: boolean
	  }
	| { readonly kind: "createPolicy"; readonly table: string; readonly pol: string }
	| { readonly kind: "dropPolicy"; readonly table: string; readonly pol: string }
	| { readonly kind: "createFunction"; readonly fn: string; readonly argType: "int4" | "text" }
	| { readonly kind: "createOrReplaceFunction"; readonly fn: string }
	| { readonly kind: "dropFunction"; readonly fn: string; readonly argType: "int4" | "text" }
	| { readonly kind: "createView"; readonly view: string }
	| { readonly kind: "dropView"; readonly view: string }
	| { readonly kind: "createDomain"; readonly dom: string }
	| { readonly kind: "dropDomain"; readonly dom: string }
	| { readonly kind: "addDomainCheckNotValid"; readonly dom: string }
	| { readonly kind: "dropDomainConstraint"; readonly dom: string }
	| { readonly kind: "createCompositeType"; readonly ty: string }
	| { readonly kind: "dropType"; readonly ty: string }
	| { readonly kind: "revokeOnTable"; readonly table: string }
	| { readonly kind: "idempotentLawCheck" }
	| { readonly kind: "installExtensions" }
	| { readonly kind: "createRole"; readonly suffix: string }

type GeneratedSeedMode = "empty" | "seeded" | "withUniqueIdx" | "withBadRow"

type DiffSituation =
	| "singleTxInit269"
	| "singleTxCleanWithRowsAndDdl"
	| "singleTxPrecedence"
	| "singleTxLockTimeout"
	| "onlineGeneratedTwoFlight"
	| "onlineGeneratedPerFile"
	| "onlineGeneratedCrashResume"
	| "onlineGeneratedUnresumable"

type DiffCase =
	| { readonly kind: "singleTxInit269" }
	| {
			readonly kind: "singleTxCleanWithRowsAndDdl"
			readonly folderCount: number
			readonly seedVal: number
			readonly extraShape: "insertRows" | "renameTable" | "createTrigger" | "doBlock"
	  }
	| {
			readonly kind: "singleTxPrecedence"
			readonly failMode: "none" | "divZero" | "dupKey" | "memberConflict" | "leased"
	  }
	| { readonly kind: "singleTxLockTimeout" }
	| {
			readonly kind: "onlineGeneratedFresh"
			readonly seedMode: GeneratedSeedMode
			readonly steps: ReadonlyArray<GeneratedPreFinalStep>
			readonly finalRowVal: number
	  }
	| {
			readonly kind: "onlineGeneratedCrashResume"
			readonly seedMode: GeneratedSeedMode
			readonly steps: ReadonlyArray<GeneratedPreFinalStep>
			readonly preApplyCount: number
			readonly holdAppliedLock: boolean
			readonly finalRowVal: number
	  }
	| {
			readonly kind: "onlineGeneratedUnresumable"
			readonly seedMode: GeneratedSeedMode
			readonly prefixSteps: ReadonlyArray<GeneratedPreFinalStep>
			readonly unresumableKind: "renameTable" | "createTrigger"
	  }

const generatedPreFinalStep: Gen<GeneratedPreFinalStep> = (source) => {
	const kind = source.draw(
		element([
			"createTablePk",
			"createTableIdentity",
			"createTableFilled",
			"dropTable",
			"addColumn",
			"dropColumn",
			"alterColumnDropDefault",
			"addCheckNotValid",
			"addNotNullNotValid",
			"addUniqueUsingIndex",
			"addForeignKeyNotValid",
			"dropTableConstraint",
			"validateTableConstraint",
			"alterTableRls",
			"createIndex",
			"createPolicy",
			"dropPolicy",
			"createFunction",
			"createOrReplaceFunction",
			"dropFunction",
			"createView",
			"dropView",
			"createDomain",
			"dropDomain",
			"addDomainCheckNotValid",
			"dropDomainConstraint",
			"createCompositeType",
			"dropType",
			"revokeOnTable",
			"idempotentLawCheck",
			"installExtensions",
			"createRole"
		] as const)
	)
	const drawTbl = () => source.draw(element(["gen_a", "gen_b", "gen_c"] as const))
	const drawCol = () => source.draw(element(["c1", "c2"] as const))
	const drawCon = () => source.draw(element(["ck1", "ck2", "gen_uq_c"] as const))
	switch (kind) {
		case "createTablePk":
		case "createTableIdentity":
		case "createTableFilled":
		case "dropTable":
		case "revokeOnTable":
			return { kind, table: drawTbl() }
		case "addColumn":
			return { kind, table: drawTbl(), col: drawCol(), defVal: source.draw(int(1, 9)) }
		case "dropColumn":
			return { kind, table: drawTbl(), col: drawCol() }
		case "alterColumnDropDefault":
			return { kind, table: drawTbl(), col: source.draw(element(["v", "c1"] as const)) }
		case "addCheckNotValid":
		case "addNotNullNotValid":
		case "addForeignKeyNotValid":
		case "dropTableConstraint":
		case "validateTableConstraint":
			return { kind, table: drawTbl(), con: drawCon() }
		case "addUniqueUsingIndex":
			return {
				kind,
				table: source.draw(element(["gen_a", "gen_b"] as const)),
				con: source.draw(element(["gen_uq_i", "gen_uq_c"] as const)),
				idx: "gen_uq_i"
			}
		case "alterTableRls":
			return { kind, table: drawTbl(), enable: source.draw(boolean) }
		case "createIndex":
			return {
				kind,
				table: drawTbl(),
				idx: source.draw(
					element(["ix1", "ix2", "gen_a_pkey", "gen_a_id_seq", "gen_uq_c", "gen_uq_i"] as const)
				),
				unique: source.draw(boolean)
			}
		case "createPolicy":
		case "dropPolicy":
			return { kind, table: drawTbl(), pol: source.draw(element(["pol1", "pol2"] as const)) }
		case "createFunction":
			return {
				kind,
				fn: source.draw(element(["fn1", "fn2", "similarity"] as const)),
				argType: source.draw(element(["int4", "text"] as const))
			}
		case "createOrReplaceFunction":
			return { kind, fn: source.draw(element(["fn1", "fn2"] as const)) }
		case "dropFunction":
			return {
				kind,
				fn: source.draw(element(["fn1", "fn2"] as const)),
				argType: source.draw(element(["int4", "text"] as const))
			}
		case "createView":
		case "dropView":
			return { kind, view: source.draw(element(["vw1", "vw2", "gen_a", "gen_a_id_seq"] as const)) }
		case "createDomain":
		case "dropDomain":
			return {
				kind,
				dom: source.draw(element(["dom1", "dom2", "_gen_a", "_dom1", "gen_a_id_seq"] as const))
			}
		case "addDomainCheckNotValid":
		case "dropDomainConstraint":
			return { kind, dom: source.draw(element(["dom1", "dom2"] as const)) }
		case "createCompositeType":
		case "dropType":
			return {
				kind,
				ty: source.draw(element(["ct1", "ct2", "_gen_a", "gen_a"] as const))
			}
		case "idempotentLawCheck":
		case "installExtensions":
			return { kind }
		case "createRole":
			return { kind, suffix: source.draw(element(["gen_r1", "gen_r2"] as const)) }
	}
}

const renderGeneratedPreFinalStep = (step: GeneratedPreFinalStep, instRoot: string): string => {
	switch (step.kind) {
		case "createTablePk":
			return `CREATE TABLE "TimebackStored"."${step.table}" (id int8 PRIMARY KEY, v int8 NOT NULL DEFAULT 1, fk int8 NOT NULL DEFAULT 1);\n`
		case "createTableIdentity":
			return `CREATE TABLE "TimebackStored"."${step.table}" (id int8 GENERATED ALWAYS AS IDENTITY, v int8 NOT NULL DEFAULT 1, fk int8 NOT NULL DEFAULT 1);\n`
		case "createTableFilled":
			return `CREATE TABLE "TimebackStored"."${step.table}" (id int8 PRIMARY KEY, v int8 NOT NULL);\nINSERT INTO "TimebackStored"."${step.table}" (id, v) SELECT id, v FROM "TimebackStored"."gen_ref";\n`
		case "dropTable":
			return `DROP TABLE "TimebackStored"."${step.table}";\n`
		case "addColumn":
			return `ALTER TABLE "TimebackStored"."${step.table}" ADD COLUMN "${step.col}" int8 NOT NULL DEFAULT ${String(step.defVal)};\n`
		case "dropColumn":
			return `ALTER TABLE "TimebackStored"."${step.table}" DROP COLUMN "${step.col}";\n`
		case "alterColumnDropDefault":
			return `ALTER TABLE "TimebackStored"."${step.table}" ALTER COLUMN "${step.col}" DROP DEFAULT;\n`
		case "addCheckNotValid":
			return `ALTER TABLE "TimebackStored"."${step.table}" ADD CONSTRAINT "${step.con}" CHECK (v > 0) NOT VALID;\n`
		case "addNotNullNotValid":
			return `ALTER TABLE "TimebackStored"."${step.table}" ADD CONSTRAINT "${step.con}" NOT NULL v NOT VALID;\n`
		case "addUniqueUsingIndex":
			return `ALTER TABLE "TimebackStored"."${step.table}" ADD CONSTRAINT "${step.con}" UNIQUE USING INDEX "${step.idx}";\n`
		case "addForeignKeyNotValid":
			return `ALTER TABLE "TimebackStored"."${step.table}" ADD CONSTRAINT "${step.con}" FOREIGN KEY (fk) REFERENCES "TimebackStored"."gen_ref" (id) NOT VALID;\n`
		case "dropTableConstraint":
			return `ALTER TABLE "TimebackStored"."${step.table}" DROP CONSTRAINT "${step.con}";\n`
		case "validateTableConstraint":
			return `ALTER TABLE "TimebackStored"."${step.table}" VALIDATE CONSTRAINT "${step.con}";\n`
		case "alterTableRls":
			return `ALTER TABLE "TimebackStored"."${step.table}" ${step.enable ? "ENABLE" : "DISABLE"} ROW LEVEL SECURITY;\n`
		case "createIndex":
			return `CREATE ${step.unique ? "UNIQUE " : ""}INDEX "${step.idx}" ON "TimebackStored"."${step.table}" (v);\n`
		case "createPolicy":
			return `CREATE POLICY "${step.pol}" ON "TimebackStored"."${step.table}" FOR SELECT USING (true);\n`
		case "dropPolicy":
			return `DROP POLICY "${step.pol}" ON "TimebackStored"."${step.table}";\n`
		case "createFunction":
			return `CREATE FUNCTION "TimebackStored"."${step.fn}"(x ${step.argType}) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT 1';\n`
		case "createOrReplaceFunction":
			return `CREATE OR REPLACE FUNCTION "TimebackStored"."${step.fn}"(x text) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT 2';\n`
		case "dropFunction":
			return `DROP FUNCTION "TimebackStored"."${step.fn}"(${step.argType});\n`
		case "createView":
			return `CREATE VIEW "TimebackStored"."${step.view}" AS SELECT 1 AS x;\n`
		case "dropView":
			return `DROP VIEW "TimebackStored"."${step.view}";\n`
		case "createDomain":
			return `CREATE DOMAIN "TimebackStored"."${step.dom}" AS int4;\n`
		case "dropDomain":
			return `DROP DOMAIN "TimebackStored"."${step.dom}";\n`
		case "addDomainCheckNotValid":
			return `ALTER DOMAIN "TimebackStored"."${step.dom}" ADD CONSTRAINT "dc2" CHECK (VALUE > 0) NOT VALID;\n`
		case "dropDomainConstraint":
			return `ALTER DOMAIN "TimebackStored"."${step.dom}" DROP CONSTRAINT "dc1";\n`
		case "createCompositeType":
			return `CREATE TYPE "TimebackStored"."${step.ty}" AS (a int4);\n`
		case "dropType":
			return `DROP TYPE "TimebackStored"."${step.ty}";\n`
		case "revokeOnTable":
			return `REVOKE SELECT ON TABLE "TimebackStored"."${step.table}" FROM PUBLIC;\n`
		case "idempotentLawCheck":
			return `DO LANGUAGE plpgsql 'BEGIN IF (SELECT EXISTS (SELECT 1 FROM "TimebackStored"."gen_ref" WHERE id < 0)) THEN RAISE EXCEPTION ''law''; END IF; END;';\n`
		case "installExtensions":
			return `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "TimebackStored";\n`
		case "createRole":
			return `CREATE ROLE "l__${instRoot}__${step.suffix}";\n`
	}
}

const seedSqlsForMode = (mode: GeneratedSeedMode): ReadonlyArray<string> => {
	const base = [
		`CREATE TABLE "TimebackStored"."gen_ref" (id int8 PRIMARY KEY, v int8 NOT NULL)`,
		`INSERT INTO "TimebackStored"."gen_ref" VALUES (1, 100), (2, 200)`
	]
	if (mode === "empty") {
		return base
	}
	const tablesAndObjects = [
		...base,
		`CREATE TABLE "TimebackStored"."gen_a" (id int8 PRIMARY KEY, v int8 NOT NULL DEFAULT 1, fk int8 NOT NULL DEFAULT 1, c1 int8 NOT NULL DEFAULT 5)`,
		`CREATE TABLE "TimebackStored"."gen_b" (id int8 PRIMARY KEY, v int8 NOT NULL DEFAULT 2, fk int8 NOT NULL DEFAULT 1)`,
		`CREATE POLICY "pol1" ON "TimebackStored"."gen_a" FOR SELECT USING (true)`,
		`CREATE FUNCTION "TimebackStored"."fn1"(x text) RETURNS int4 LANGUAGE sql IMMUTABLE AS 'SELECT 1'`,
		`CREATE VIEW "TimebackStored"."vw1" AS SELECT 1 AS x`,
		`CREATE DOMAIN "TimebackStored"."dom1" AS int4`,
		`ALTER DOMAIN "TimebackStored"."dom1" ADD CONSTRAINT "dc1" CHECK (VALUE > 0) NOT VALID`,
		`CREATE TYPE "TimebackStored"."ct1" AS (a int4)`
	]
	if (mode === "seeded") {
		return [
			...tablesAndObjects,
			`INSERT INTO "TimebackStored"."gen_a" (id, v, fk, c1) VALUES (1, 10, 1, 5)`,
			`INSERT INTO "TimebackStored"."gen_b" (id, v, fk) VALUES (1, 20, 1)`,
			`ALTER TABLE "TimebackStored"."gen_a" ADD CONSTRAINT "ck1" CHECK (v > 0) NOT VALID`
		]
	}
	if (mode === "withUniqueIdx") {
		return [
			...tablesAndObjects,
			`INSERT INTO "TimebackStored"."gen_a" (id, v, fk, c1) VALUES (1, 10, 1, 5)`,
			`INSERT INTO "TimebackStored"."gen_b" (id, v, fk) VALUES (1, 20, 1)`,
			`ALTER TABLE "TimebackStored"."gen_a" ADD CONSTRAINT "ck1" CHECK (v > 0) NOT VALID`,
			`CREATE UNIQUE INDEX "gen_uq_i" ON "TimebackStored"."gen_a" (v)`
		]
	}
	return [
		...tablesAndObjects,
		`INSERT INTO "TimebackStored"."gen_a" (id, v, fk, c1) VALUES (1, 7, 1, 5), (2, 7, 1, 5), (3, -5, 1, 5)`,
		`INSERT INTO "TimebackStored"."gen_b" (id, v, fk) VALUES (1, 7, 1), (2, 7, 1)`,
		`ALTER TABLE "TimebackStored"."gen_a" ADD CONSTRAINT "ck1" CHECK (v > 0) NOT VALID`
	]
}

const pad4 = (n: number): string => Str.padStart(4, "0")(String(n))

const refusalCountPattern = regex("\\([0-9]+ refusals\\)")

/** Normalizes only the timing-dependent retry count inside GZ0916 lines, keeping full diagnostic text intact. */
const normalizeDiagLines = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.map(lines, (line) =>
		Str.includes(" GZ0916 ")(line) ? Str.replace(refusalCountPattern, "(<N> refusals)")(line) : line
	)

/**
 * Real differential property: extracts unmodified `main` (`27be2d49bd`)'s `packages/cli` and `packages/run`
 * and runs EVERY `grizzle migrate` on the base side (including setup `1_init` and `2_b`) through `baseTree`'s
 * `bin.ts` against the rework across the 269-file `1_init`, single-transaction batches (with rows, `RENAME`,
 * triggers, `DO`), precedence/lock-timeout, and genuinely generated online segments drawn from `ParsedPreFinalDdl`
 * constructors with colliding targets and implicit objects, comparing exit code, output/diagnostic lines, full
 * catalog, table ROWS, and `migration_history`.
 */
export const migrateMatchesRealMainAcrossGeneratedCases = property.explore(
	(source): DiffCase => {
		const branch = source.draw(
			weighted([
				[1, constant("singleTxInit269" as const)],
				[3, constant("singleTxCleanWithRowsAndDdl" as const)],
				[2, constant("singleTxPrecedence" as const)],
				[1, constant("singleTxLockTimeout" as const)],
				[8, constant("onlineGeneratedFresh" as const)],
				[4, constant("onlineGeneratedCrashResume" as const)],
				[2, constant("onlineGeneratedUnresumable" as const)]
			])
		)
		if (branch === "singleTxInit269") {
			return { kind: "singleTxInit269" }
		}
		if (branch === "singleTxCleanWithRowsAndDdl") {
			return {
				kind: "singleTxCleanWithRowsAndDdl",
				folderCount: source.draw(int(1, 3)),
				seedVal: source.draw(int(1, 99)),
				extraShape: source.draw(
					element(["insertRows", "renameTable", "createTrigger", "doBlock"] as const)
				)
			}
		}
		if (branch === "singleTxPrecedence") {
			return {
				kind: "singleTxPrecedence",
				failMode: source.draw(
					element(["none", "divZero", "dupKey", "memberConflict", "leased"] as const)
				)
			}
		}
		if (branch === "singleTxLockTimeout") {
			return { kind: "singleTxLockTimeout" }
		}
		const seedMode = source.draw(
			element(["empty", "seeded", "withUniqueIdx", "withBadRow"] as const)
		)
		if (branch === "onlineGeneratedUnresumable") {
			const count = source.draw(int(1, 2))
			const prefixSteps = Array.from({ length: count }, () => source.draw(generatedPreFinalStep))
			const unresumableKind = source.draw(element(["renameTable", "createTrigger"] as const))
			return { kind: "onlineGeneratedUnresumable", seedMode, prefixSteps, unresumableKind }
		}
		const stepCount = source.draw(int(2, 4))
		const steps = Array.from({ length: stepCount }, () => source.draw(generatedPreFinalStep))
		const finalRowVal = source.draw(int(10, 999))
		if (branch === "onlineGeneratedCrashResume") {
			const preApplyCount = source.draw(int(1, Math.min(2, stepCount)))
			const holdAppliedLock = source.draw(boolean)
			return {
				kind: "onlineGeneratedCrashResume",
				seedMode,
				steps,
				preApplyCount,
				holdAppliedLock,
				finalRowVal
			}
		}
		return { kind: "onlineGeneratedFresh", seedMode, steps, finalRowVal }
	},
	{
		needs: {
			dbBase: Database.fresh(empty),
			dbRework: Database.fresh(empty),
			checkout: Checkout.dir
		},
		situations: [
			"singleTxInit269",
			"singleTxCleanWithRowsAndDdl",
			"singleTxPrecedence",
			"singleTxLockTimeout",
			"onlineGeneratedTwoFlight",
			"onlineGeneratedPerFile",
			"onlineGeneratedCrashResume",
			"onlineGeneratedUnresumable"
		] satisfies ReadonlyArray<Reached<DiffSituation>>,
		check:
			({ dbBase, dbRework, checkout }, c: Case<DiffSituation>) =>
			(tc) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const baseTree = yield* extractBaseMainTree(checkoutRoot)
						const baseDb = yield* dbBase
						const reworkDb = yield* dbRework
						const root = rootForDb("Diff", baseDb.name)
						const internals = `"__grizzle__${root}"`
						const reader = `l__${root}__timeback_reader_app`
						const fs = yield* FileSystem.FileSystem

						const buildOnlineFiles = (
							steps: ReadonlyArray<GeneratedPreFinalStep>,
							finalRowVal: number,
							extraPreFinalSql: string | null
						): ReadonlyArray<readonly [string, string]> => {
							const out: Array<readonly [string, string]> = []
							let n = 1
							for (const s of steps) {
								out.push([`${pad4(n)}.sql`, renderGeneratedPreFinalStep(s, root)])
								n += 1
							}
							if (extraPreFinalSql !== null) {
								out.push([`${pad4(n)}.sql`, extraPreFinalSql])
								n += 1
							}
							out.push([
								`${pad4(n)}.sql`,
								`${noTransactionHeader}CREATE INDEX CONCURRENTLY "gen_ref_v_idx" ON "TimebackStored"."gen_ref" (v);\n`
							])
							n += 1
							out.push([
								`${pad4(n)}.sql`,
								`${newTransactionHeader}INSERT INTO "TimebackStored"."gen_ref" (id, v) VALUES (99, ${String(finalRowVal)});\n`
							])
							return out
						}

						let notedSituation: DiffSituation
						if (tc.kind === "onlineGeneratedFresh") {
							const segFiles = Arr.map(tc.steps, (s, idx) => ({
								file: `${pad4(idx + 1)}.sql`,
								text: renderGeneratedPreFinalStep(s, root)
							}))
							const plan = planPreFinalTxSegment(`migrations/${root}/2_gen`, segFiles)
							notedSituation =
								plan.kind === "twoFlight" ? "onlineGeneratedTwoFlight" : "onlineGeneratedPerFile"
						} else {
							notedSituation = tc.kind
						}
						c.note(notedSituation)

						const v2FormatDigest = yield* readV2FormatDigest(checkoutRoot)
						const runSide = (
							target: { readonly member: PgMember; readonly name: string },
							which: "base" | "rework"
						) =>
							Effect.gen(function* () {
								const treeRoot = which === "base" ? baseTree : checkoutRoot
								const runSideMigrate = (sideDir: string, lockWaitSeconds: number) =>
									runBinDirect(
										treeRoot,
										sideDir,
										["migrate", "grizzle.config.ts", "--lock-wait", String(lockWaitSeconds)],
										target.member,
										target.name
									)

								yield* resetDatabase(target.member, target.name, root)
								const sideDir = yield* fs.makeTempDirectoryScoped({
									prefix: `grizzle-diff-${which}-`
								})
								const sideRaw = yield* qtiProjectForRootWithFormat(
									baseTree,
									which === "base" ? baseTree : checkoutRoot,
									checkoutRoot,
									sideDir,
									root,
									which === "base" ? 3 : 4
								)
								const side =
									which === "base"
										? sideRaw
										: {
												...sideRaw,
												aSnap: yield* draftedV2Snap(checkoutRoot, root, sideRaw.aSnap),
												bSnap: yield* draftedV2Snap(checkoutRoot, root, sideRaw.bSnap)
											}
								const bothOwn = Arr.sort(
									[side.aSnap.own, side.bSnap.own],
									Order.mapInput(Order.String, (e) =>
										Predicate.isObject(e) &&
										Predicate.hasProperty(e, "id") &&
										typeof e.id === "string"
											? e.id
											: ""
									)
								)
								const initRan = yield* runSideMigrate(sideDir, 5)
								assert.equal(
									initRan.status,
									0,
									`${which} 1_init failed: ${Arr.join(initRan.lines, "; ")}`
								)

								if (tc.kind === "singleTxInit269") {
									const catalog =
										which === "base"
											? projectV1SnapshotToV2(
													yield* catalogSnapshotV1(target.member, target.name, internals),
													v2FormatDigest
												)
											: yield* catalogSnapshotV2(target.member, target.name, internals)
									return { initRan, ran: initRan, catalog }
								}

								let lockSql: string | null = null
								let lockWait = 3

								if (tc.kind === "singleTxCleanWithRowsAndDdl") {
									for (let i = 0; i < tc.folderCount; i += 1) {
										const name = `${String(i + 2)}_clean_${String(i)}`
										const tbl = `diff_c_${String(i)}`
										const v = tc.seedVal + i * 10
										const files: Array<readonly [string, string]> = [
											[
												"0001.sql",
												`CREATE TABLE "TimebackStored"."${tbl}" (id int8 PRIMARY KEY, v int8 NOT NULL);\n`
											],
											[
												"0002.sql",
												`INSERT INTO "TimebackStored"."${tbl}" VALUES (${String(i + 1)}, ${String(v)});\n`
											]
										]
										if (tc.extraShape === "renameTable") {
											files.push([
												"0003.sql",
												`ALTER TABLE "TimebackStored"."${tbl}" RENAME TO "${tbl}_renamed";\n`
											])
										} else if (tc.extraShape === "createTrigger") {
											files.push(
												[
													"0003.sql",
													`CREATE FUNCTION "TimebackStored"."${tbl}_trg_fn"() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN NEW.v := NEW.v + ${String(tc.seedVal)}; RETURN NEW; END;';\n`
												],
												[
													"0004.sql",
													`CREATE TRIGGER "${tbl}_trg" BEFORE INSERT ON "TimebackStored"."${tbl}" FOR EACH ROW EXECUTE FUNCTION "TimebackStored"."${tbl}_trg_fn"();\n`
												],
												[
													"0005.sql",
													`INSERT INTO "TimebackStored"."${tbl}" VALUES (${String(i + 100)}, 10);\n`
												]
											)
										} else if (tc.extraShape === "doBlock") {
											files.push([
												"0003.sql",
												`DO LANGUAGE plpgsql 'BEGIN INSERT INTO "TimebackStored"."${tbl}" VALUES (${String(i + 200)}, ${String(v + 1)}); END;';\n`
											])
										}
										yield* writeFolder(
											side.folders,
											name,
											i + 1,
											side.aSnap,
											[side.aSnap.own],
											{ kind: "alone", why: "same" },
											files
										)
									}
								} else if (tc.kind === "singleTxPrecedence") {
									yield* writeFolder(
										side.folders,
										"2_b",
										1,
										side.bSnap,
										[side.bSnap.own],
										{ kind: "alone", why: "same" },
										[["0001.sql", "SELECT 1;\n"]]
									)
									const bInit = yield* runSideMigrate(sideDir, 5)
									assert.equal(bInit.status, 0, `${which} 2_b setup failed`)

									if (tc.failMode === "memberConflict") {
										yield* rows(
											target.member,
											target.name,
											`UPDATE ${internals}.contract_member SET member = decode('${strayMember}', 'hex') WHERE contract = decode('${side.aSnap.serving}', 'hex') AND login = '${reader}'`
										)
									}
									if (tc.failMode === "leased") {
										yield* rows(
											target.member,
											target.name,
											`INSERT INTO ${internals}.binding_lease (deployment, login, member) VALUES ('dep-diff', '${reader}', decode('${strayMember}', 'hex'))`
										)
									}
									const f1Sql =
										tc.failMode === "divZero"
											? "SELECT 1 / 0;\n"
											: tc.failMode === "dupKey"
												? `CREATE TABLE "TimebackStored"."diff_dup" (id int4 PRIMARY KEY);\nINSERT INTO "TimebackStored"."diff_dup" VALUES (1), (1);\n`
												: `CREATE TABLE "TimebackStored"."diff_ok1" (id int4 PRIMARY KEY);\n`
									const f1AcceptedOwn =
										tc.failMode === "memberConflict" ? bothOwn : [side.bSnap.own]
									const f1Window =
										tc.failMode === "memberConflict"
											? ({ kind: "adjacent" } as const)
											: ({ kind: "alone", why: "same" } as const)
									const f1Base = tc.failMode === "memberConflict" ? side.aSnap : side.bSnap
									yield* writeFolder(side.folders, "3_f1", 2, f1Base, f1AcceptedOwn, f1Window, [
										["0001.sql", f1Sql]
									])
									yield* writeFolder(side.folders, "4_f2", 3, f1Base, f1AcceptedOwn, f1Window, [
										["0001.sql", "SELECT 1 / 0;\n"]
									])
								} else if (tc.kind === "singleTxLockTimeout") {
									yield* rows(
										target.member,
										target.name,
										`CREATE TABLE "TimebackStored"."diff_lk" (id int4 PRIMARY KEY)`
									)
									yield* writeFolder(
										side.folders,
										"2_lk",
										1,
										side.aSnap,
										[side.aSnap.own],
										{ kind: "alone", why: "same" },
										[
											[
												"0001.sql",
												`ALTER TABLE "TimebackStored"."diff_lk" ADD COLUMN c int4 NOT NULL DEFAULT 1;\n`
											]
										]
									)
									lockSql = `LOCK TABLE "TimebackStored"."diff_lk" IN ACCESS SHARE MODE`
									lockWait = 1
								} else if (tc.kind === "onlineGeneratedUnresumable") {
									yield* execSqls(target.member, target.name, seedSqlsForMode(tc.seedMode))
									const unresumableSql =
										tc.unresumableKind === "renameTable"
											? `ALTER TABLE "TimebackStored"."gen_ref" RENAME TO "gen_ref_v2";\n`
											: `CREATE TRIGGER "gen_ref_unres_trg" BEFORE INSERT ON "TimebackStored"."gen_ref" FOR EACH ROW EXECUTE FUNCTION pg_catalog.suppress_redundant_updates_trigger();\n`
									const files = buildOnlineFiles(tc.prefixSteps, 77, unresumableSql)
									yield* writeFolder(
										side.folders,
										"2_gen_unres",
										1,
										side.aSnap,
										[side.aSnap.own],
										{ kind: "alone", why: "same" },
										files
									)
								} else {
									yield* execSqls(target.member, target.name, seedSqlsForMode(tc.seedMode))
									const files = buildOnlineFiles(tc.steps, tc.finalRowVal, null)
									yield* writeFolder(
										side.folders,
										"2_gen",
										1,
										side.aSnap,
										[side.aSnap.own],
										{ kind: "alone", why: "same" },
										files
									)
									if (tc.kind === "onlineGeneratedCrashResume") {
										yield* Effect.scoped(
											Effect.gen(function* () {
												const conn = yield* client(target.member, target.name)
												for (let i = 0; i < tc.preApplyCount; i += 1) {
													const entry = files[i]
													if (entry !== undefined) {
														yield* Effect.promise(() =>
															conn.query(entry[1]).then(
																() => undefined,
																() => undefined
															)
														)
													}
												}
											})
										)
										if (tc.holdAppliedLock && tc.seedMode !== "empty") {
											const lockTarget = yield* rows(
												target.member,
												target.name,
												`SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relkind = 'r' AND c.relname IN ('gen_a', 'gen_b', 'gen_ref') ORDER BY CASE c.relname WHEN 'gen_a' THEN 0 WHEN 'gen_b' THEN 1 ELSE 2 END LIMIT 1`
											)
											const tbl = lockTarget[0]
											if (tbl !== undefined) {
												lockSql = `LOCK TABLE "TimebackStored"."${tbl}" IN ACCESS SHARE MODE`
												lockWait = 1
											}
										}
									}
								}

								const ran =
									lockSql !== null
										? yield* Effect.scoped(
												holdLockSession(target.member, target.name, lockSql).pipe(
													Effect.andThen(runSideMigrate(sideDir, lockWait))
												)
											)
										: yield* runSideMigrate(sideDir, lockWait)
								const catalog =
									which === "base"
										? projectV1SnapshotToV2(
												yield* catalogSnapshotV1(target.member, target.name, internals),
												v2FormatDigest
											)
										: yield* catalogSnapshotV2(target.member, target.name, internals)
								return { initRan, ran, catalog }
							})

						const baseOut = yield* runSide(baseDb, "base")
						yield* resetDatabase(baseDb.member, baseDb.name, root)
						const reworkOut = yield* runSide(reworkDb, "rework")
						yield* Effect.addFinalizer(() =>
							Effect.ignore(resetDatabase(reworkDb.member, reworkDb.name, root))
						)

						assert.equal(
							reworkOut.initRan.status,
							baseOut.initRan.status,
							`1_init exit mismatch (${notedSituation})`
						)
						assert.deepEqual(
							reworkOut.initRan.lines,
							baseOut.initRan.lines,
							`1_init output mismatch (${notedSituation})`
						)
						assert.equal(
							reworkOut.ran.status,
							baseOut.ran.status,
							`exit status mismatch (${notedSituation}): rework=${String(reworkOut.ran.status)} vs base=${String(baseOut.ran.status)}\nrework: ${Arr.join(reworkOut.ran.lines, "; ")}\nbase: ${Arr.join(baseOut.ran.lines, "; ")}`
						)
						assert.deepEqual(
							normalizeDiagLines(reworkOut.ran.lines),
							normalizeDiagLines(baseOut.ran.lines),
							`diagnostic mismatch (${notedSituation})`
						)
						assert.deepEqual(
							reworkOut.catalog,
							baseOut.catalog,
							`whole-snapshot mismatch against projected real main (${notedSituation})`
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "Unmodified main (27be2d49bd) grizzle migrate projected via total projectV1SnapshotToV2 vs Step 1 v2 grizzle migrate"
		},
		kept: [],
		kills: []
	}
)

const projectionSituations = [
	"empty",
	"readyOff",
	"readyOn",
	"migratingOff",
	"migratingOn"
] as const
type ProjectionSituation = (typeof projectionSituations)[number]

/**
 * Exhaustively verifies that `projectV1SnapshotToV2` is total over every v1 `installation` state (`ready`,
 * `migrating`, and uninstalled) and `advice_mode` (`Off`, `On`), preserves every user catalog, row, generation,
 * receipt, accepted contract, and member column verbatim, and projects `format_history` and zero-rewrite metadata.
 */
export const v1ToV2CatalogProjectionIsTotalAndExact = property.exhaust(
	finite<ProjectionSituation>((source) => source.draw(element(projectionSituations))),
	{
		needs: {},
		situations: [...projectionSituations] satisfies ReadonlyArray<Reached<ProjectionSituation>>,
		check: (_needs, c: Case<ProjectionSituation>) => (sit) =>
			Effect.sync(() => {
				c.note(sit)
				const digest = Str.repeat(64)("a")
				const inst: ReadonlyArray<V1InstallationRow> =
					sit === "empty"
						? []
						: sit === "readyOff"
							? [{ state: "ready", adviceMode: "Off" }]
							: sit === "readyOn"
								? [{ state: "ready", adviceMode: "On" }]
								: sit === "migratingOff"
									? [{ state: "migrating", adviceMode: "Off" }]
									: [{ state: "migrating", adviceMode: "On" }]
				const v1: V1CatalogSnapshot = {
					schemas: ["TimebackStored", "__grizzle__X"],
					relations: ["TimebackStored|MediaFile|r|t"],
					columns: ["MediaFile|extension|text|t"],
					constraints: ['MediaFile|mf_pk|p|t|PRIMARY KEY ("mediaDigest")'],
					types: [],
					domainConstraints: [],
					views: [],
					policies: ["MediaFile|p1|r|t"],
					triggers: [],
					indexes: [],
					functions: [],
					tableRows: [["MediaFile", ['{"extension":"png"}']]],
					generations: ["0|1_init|00"],
					receipts: ["0|1_init|001.sql|aa", "1|2_next|0001.sql|bb"],
					accepted: ["00"],
					members: ["00|l__X__r|11"],
					installation: inst
				}
				const projected = projectV1SnapshotToV2(v1, digest)
				assert.deepEqual(projected.schemas, v1.schemas)
				assert.deepEqual(projected.relations, v1.relations)
				assert.deepEqual(projected.columns, v1.columns)
				assert.deepEqual(projected.constraints, v1.constraints)
				assert.deepEqual(projected.policies, v1.policies)
				assert.deepEqual(projected.tableRows, v1.tableRows)
				assert.deepEqual(projected.generations, v1.generations)
				assert.deepEqual(projected.receipts, v1.receipts)
				assert.deepEqual(projected.accepted, v1.accepted)
				assert.deepEqual(projected.members, v1.members)
				assert.deepEqual(projected.installationAttrDefs, [])
				assert.deepEqual(projected.installationHasMissing, [])
				if (sit === "empty") {
					assert.deepEqual(projected.installation, [])
					assert.deepEqual(projected.formatHistory, [])
				} else {
					const expectedTag =
						sit === "readyOff" || sit === "readyOn" ? "ready" : "migrating_crossing"
					const expectedAdvice = sit === "readyOn" || sit === "migratingOn" ? "On" : "Off"
					assert.deepEqual(projected.installation, [
						{
							tag: expectedTag,
							stagingCount: 0,
							applyingCount: 0,
							adviceMode: expectedAdvice,
							internalsVersion: 2
						}
					])
					assert.deepEqual(projected.formatHistory, [`2|${digest}`])
				}
			}),
		oracle: {
			kind: "specification",
			name: "total v1 -> v2 catalog snapshot projection preserves all shared columns and maps installation/format_history"
		},
		box: "all 5 v1 installation states (empty, ready Off/On, migrating Off/On)",
		kept: [],
		kills: [
			{
				file: "test/pg/cli/migrate-invariants.test.ts",
				original:
					'\t\tconst tag: "ready" | "migrating_crossing" =\n\t\t\trow.state === "ready" ? "ready" : "migrating_crossing"',
				replacement: '\t\tconst tag: "ready" | "migrating_crossing" = "ready"',
				why: "Mapping every v1 state to ready drops migrating -> migrating_crossing preservation."
			},
			{
				file: "test/pg/cli/migrate-invariants.test.ts",
				original:
					"\t\tformatHistory: Arr.isReadonlyArrayNonEmpty(v1.installation)\n\t\t\t? [`2|${expectedFormatDigest}`]\n\t\t\t: [],",
				replacement: "\t\tformatHistory: [],",
				why: "Omitting formatHistory projection leaves installed format_history unverified."
			}
		]
	}
)
