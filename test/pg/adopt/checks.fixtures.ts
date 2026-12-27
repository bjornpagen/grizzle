import { assert } from "@bjornpagen/testing/assert"
import { type PgMember, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
/**
 * What the crossing's properties over qti-pie's checks installation share (test/pg/adopt/crossing-checks.test.ts and
 * crossing-budget.test.ts): v1's checks installation at C4 migrated into a case's database by C4's own deployment entry
 * point, next-checks (layer CheckPulls over Checks) installed beside it by Next's command line (in-process via
 * `runCliWith` with explicit `AdminConnectionConfig`) as the case's installer, the crossing drafted, and the empty
 * database each case's databases clone.
 */
import { Array as Arr, Config, Effect, FileSystem, Option, String as Str } from "effect"
import {
	buildPin,
	c4,
	c4Driver,
	c4Input,
	c4Pin,
	type Codes,
	jsonFile,
	pinDir,
	prefixOf,
	preparedCrossingNeed,
	ranText,
	type Services,
	templatePrefixOf,
	unsummed,
	v1Codes
} from "#test/pg/adopt/adopt.fixtures.ts"
import { rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * Copies a directory tree with no empty subdirectories or symlinks using pure `readdir` + `readFile` + `writeFile`
 * (zero `stat`/`lstat`, and never calling `readdir` on a file path), preserving verdict cacheability.
 */
const copyDir = (fs: FileSystem.FileSystem, from: string, to: string): Effect.Effect<void> =>
	Effect.gen(function* () {
		yield* fs.makeDirectory(to, { recursive: true })
		const entries = yield* fs.readDirectory(from, { recursive: true })
		const dirs = new Set<string>()
		for (const entry of entries) {
			const parts = Str.split(entry, "/")
			for (let i = 1; i < parts.length; i++) {
				dirs.add(Arr.join(Arr.take(parts, i), "/"))
			}
		}
		for (const dir of dirs) {
			yield* fs.makeDirectory(`${to}/${dir}`, { recursive: true })
		}
		for (const entry of entries) {
			if (!dirs.has(entry)) {
				const bytes = yield* fs.readFile(`${from}/${entry}`)
				yield* fs.writeFile(`${to}/${entry}`, bytes)
			}
		}
	}).pipe(Effect.orDie)

/** The Next project the checks crossing installs (test/fixtures/next-checks). */
export const nextFixture = "next-checks"

/** The installation's root, as test/fixtures/next-checks declares it: layer CheckPulls over Checks, as v1's are. */
export const root = "CheckPulls"

/** The schema of next-checks' six relations (layer Checks). */
export const stored = "Checks"

/** v1's installation key in its migrations directory (packages/checks/migrations/checks). */
const v1Key = "checks"

/** What a case's v1 installation reads: its database, the case's scratch directory and the extracted C4 bundle. */
export interface V1 {
	readonly member: PgMember
	readonly database: string
	readonly scratch: string
	readonly home: string
	readonly bundle: string
}

/** v1's checks migrations directory, copied into the case's scratch directory. */
const v1Migrations = (v: V1): string => `${v.scratch}/c4`

/** The read-only checks migrations directory inside the verified C4 bundle. */
export const v1ChecksDir = (bundle: string): string =>
	`${bundle}/packages/checks/migrations/${v1Key}`

/** Copies v1's checks migrations directory from `bundle` into `to` without `stat`/`lstat`. */
export const stageV1ChecksMigrations = (
	fs: FileSystem.FileSystem,
	bundle: string,
	to: string
): Effect.Effect<void> => copyDir(fs, v1ChecksDir(bundle), to)

/**
 * qti-pie's checks installation at C4 in the case's database, empty, migrated by C4's own deployment entry point from
 * the released bundle (its bytes checked against c4.sha256): v1's codebook (its rosters) answered.
 */
export const installV1 = (v: V1): Effect.Effect<Codes, never, Services> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const list = yield* fs.readFileString(`${repoRoot}test/pg/adopt/c4.sha256`).pipe(Effect.orDie)
		const wrong = yield* unsummed(v.bundle, list)
		assert.equal(Arr.join(wrong, "\n"), "", "the C4 bundle holds the released bytes")
		const pin = pinDir(v.home, c4Pin)
		const built = yield* buildPin(c4Pin, pin)
		assert.equal(built.exit, 0, `building grizzle ${c4Pin}: ${built.stderr}`)
		yield* stageV1ChecksMigrations(fs, v.bundle, `${v1Migrations(v)}/${v1Key}`)
		yield* fs.writeFileString(`${v.scratch}/c4.mjs`, c4Driver).pipe(Effect.orDie)
		yield* rows(v.member, v.database, `GRANT pg_signal_backend TO "${v.member.owner}"`)
		const migrated = yield* c4(
			{
				scratch: v.scratch,
				pin,
				migrations: v1Migrations(v),
				key: v1Key,
				member: v.member,
				database: v.database,
				roleSpace: { kind: "prefixed", prefix: prefixOf(v.database) },
				former: { kind: "unstated" }
			},
			"migrate"
		)
		assert.equal(migrated.exit, 0, `C4 migrate: ${ranText(migrated)}`)
		return v1Codes(yield* jsonFile(`${v1Migrations(v)}/${v1Key}/snapshot.json`))
	})

/**
 * `grizzle migrate cross` of v1's checks installation into the run's, with no rename (v1's layers Checks and CheckPulls
 * are Next's).
 */
export const crossArgv = (v: V1): ReadonlyArray<string> => [
	"migrate",
	"cross",
	"grizzle.config.ts",
	root,
	"--from",
	`${v1Migrations(v)}/${v1Key}`
]

/**
 * The CPU a worker may spend opening the empty template a case's databases clone.
 *
 * @limitKind provisional
 * @owner the crossing's properties over qti-pie's checks installation (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 * @measure time the template's open on a loaded machine across several runs and keep the slowest with its spread
 * @origin written with no evidence with crossing-checks.test.ts (lane N-CROSS, 2026-12-15)
 * @recorded 2026-12-15
 */
const templateBudgetMillis = 30_000

/** The empty database each case's databases clone. */
export const empty = Template.database({
	declaredIn: import.meta,
	name: "crossing-checks",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** The C4 bundle's directory, which GRIZZLE_QTI_C4_BUNDLE names. */
export const bundleDir = Effect.gen(function* () {
	const bundle = yield* Config.option(Config.String(c4Input)).pipe(Effect.orDie)
	assert.ok(
		Option.isSome(bundle),
		`${c4Input} is unset: it names the extracted C4 bundle (v1r-c4.tar)`
	)
	return bundle.value
})

/** `grizzle migrate cross` of v1's checks installation from `fromDir` into Next's `CheckPulls`. */
export const crossArgvFrom = (fromDir: string): ReadonlyArray<string> => [
	"migrate",
	"cross",
	"grizzle.config.ts",
	root,
	"--from",
	fromDir
]

/** v1's checks codebook read directly from the C4 bundle's `snapshot.json`. */
export const v1ChecksCodes = (bundle: string): Effect.Effect<Codes, never, FileSystem.FileSystem> =>
	Effect.map(jsonFile(`${v1ChecksDir(bundle)}/snapshot.json`), v1Codes)

/**
 * The CPU a worker may spend building the v1 C4 checks database template once per cluster member (SHA-256 verification
 * of `c4.sha256` plus one C4 `migrate` into the template database).
 *
 * @limitKind provisional
 * @owner the crossing's properties over qti-pie's checks installation (test/pg/adopt/checks.fixtures.ts)
 * @unit milliseconds of CPU (worker, child processes, and PostgreSQL backends)
 * @scope one cold template build of v1's C4 checks installation (`c4ChecksTemplate`) on one cluster member, including a
 *   cold `buildPin` when `~/.cache/grizzle/pins/644629db...` is absent
 * @guards a hung or quadratic C4 pin/template build never holds a worker indefinitely
 * @measure one combined cold `buildPin` + `c4ChecksTemplate` build inside a traced `toolchain-test` worker run
 * @origin tightened from main's 60,000 ms to 25,000 ms using two separate measurements on metis-box (2026-12-27):
 *   (1) measured warm-pin `c4ChecksTemplate` builds — 2,342.0 to 2,365.3 ms direct user CPU (4,043 ms combined traced
 *   readying of `checksCrossedEqualsFresh` under `strace`); plus (2) measured untraced cold `buildPin` of `644629db` —
 *   2,143.4 ms total CPU (866.4 ms user + 1,277.0 ms sys; wall 1,438.2 ms). The sum (~6,186 ms) is an estimate because
 *   cold `buildPin` was not run under `strace`; 25,000 ms (~4.0x that estimate, above the 3.6x contention factor) stays
 *   provisional until measured traced end-to-end
 * @recorded 2026-12-27
 */
const v1TemplateBudgetMillis = 25_000

/**
 * qti-pie's empty v1 checks installation at C4, migrated once per cluster member with a template-unique role prefix so
 * cases clone it directly without re-running `c4.mjs` or `unsummed` per case.
 */
export const c4ChecksTemplate = Template.database({
	declaredIn: import.meta,
	name: "crossing-checks-c4-v1",
	content: "qti-pie checks v1 installation at C4 migrated from GRIZZLE_QTI_C4_BUNDLE",
	from: Template.cluster,
	budget: v1TemplateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const bundle = yield* bundleDir
				const home = yield* Config.String("HOME").pipe(Effect.orDie)
				const list = yield* fs
					.readFileString(`${repoRoot}test/pg/adopt/c4.sha256`)
					.pipe(Effect.orDie)
				const wrong = yield* unsummed(bundle, list)
				assert.equal(Arr.join(wrong, "\n"), "", "the C4 bundle holds the released bytes")
				const pin = pinDir(home, c4Pin)
				const built = yield* buildPin(c4Pin, pin)
				assert.equal(built.exit, 0, `building grizzle ${c4Pin}: ${built.stderr}`)
				const scratch = yield* Effect.orDie(
					fs.makeTempDirectoryScoped({ prefix: "grizzle-tpl-checks-v1-" })
				)
				const migrations = `${scratch}/c4`
				yield* stageV1ChecksMigrations(fs, bundle, `${migrations}/${v1Key}`)
				yield* fs.writeFileString(`${scratch}/c4.mjs`, c4Driver).pipe(Effect.orDie)
				yield* rows(
					target.member,
					target.name,
					`GRANT pg_signal_backend TO "${target.member.owner}"`
				)
				const migrated = yield* c4(
					{
						scratch,
						pin,
						migrations,
						key: v1Key,
						member: target.member,
						database: target.name,
						roleSpace: { kind: "prefixed", prefix: templatePrefixOf(target.name) },
						former: { kind: "unstated" }
					},
					"migrate"
				)
				assert.equal(migrated.exit, 0, `C4 template migrate: ${ranText(migrated)}`)
			})
		)
})

/** Worker-scoped pre-drafted `next-checks` projects (`initDir` and `crossDir`) over C4 `checks`. */
export const preparedChecksCrossing = preparedCrossingNeed({
	key: "grizzle.adopt.prepared-checks-crossing",
	root,
	fixture: nextFixture,
	v1Template: c4ChecksTemplate,
	v1SnapshotDir: Effect.map(bundleDir, v1ChecksDir)
})
