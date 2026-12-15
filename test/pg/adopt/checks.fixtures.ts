import { assert } from "@bjornpagen/testing/assert"
import { type PgMember, Template } from "@bjornpagen/testing/resources"
/**
 * What the crossing's properties over qti-pie's checks installation share (test/pg/adopt/crossing-checks.test.ts and
 * crossing-budget.test.ts): v1's checks installation at C4 migrated into a case's database by C4's own deployment entry
 * point, next-checks (layer CheckPulls over Checks) installed beside it by Next's command line as the case's installer,
 * the crossing drafted, and the empty database each case's databases clone.
 */
import { Array as Arr, Config, Effect, FileSystem, Option } from "effect"
import {
	buildPin,
	c4,
	c4Driver,
	c4Input,
	c4Pin,
	type Services,
	type Codes,
	jsonFile,
	linesText,
	managedProjectAt,
	nextCli,
	pinDir,
	ranText,
	transact,
	unsummed,
	v1Codes
} from "#test/pg/adopt/adopt.fixtures.ts"
import { rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/** The installation's root, as test/fixtures/next-checks declares it: layer CheckPulls over Checks, as v1's are. */
export const root = "CheckPulls"

/** The schema of next-checks' six relations (layer Checks). */
export const stored = "Checks"

/** v1's installation key in its migrations directory (packages/checks/migrations/checks). */
export const v1Key = "checks"

/** Runs `sql` in one transaction as `user`, failing the case with its error. */
export const inTransaction = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<void> =>
	Effect.map(transact(member, database, user, sql), (error) =>
		assert.ok(Option.isNone(error), `${user}: ${Option.getOrElse(error, () => "")}`)
	)

/** What a case's v1 installation reads: its database, the case's scratch directory and the extracted C4 bundle. */
export interface V1 {
	readonly member: PgMember
	readonly database: string
	readonly scratch: string
	readonly home: string
	readonly bundle: string
}

/** v1's checks migrations directory, copied into the case's scratch directory. */
export const v1Migrations = (v: V1): string => `${v.scratch}/c4`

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
		yield* fs
			.copy(`${v.bundle}/packages/checks/migrations/${v1Key}`, `${v1Migrations(v)}/${v1Key}`)
			.pipe(Effect.orDie)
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
				former: { kind: "unstated" }
			},
			"migrate"
		)
		assert.equal(migrated.exit, 0, `C4 migrate: ${ranText(migrated)}`)
		return v1Codes(yield* jsonFile(`${v1Migrations(v)}/${v1Key}/snapshot.json`))
	})

/** What a case's Next side runs: the checkout, the project, the database and its installer. */
export interface NextRun {
	readonly checkout: string
	readonly project: string
	readonly member: PgMember
	readonly database: string
	readonly installer: string
}

export const nextOf = (n: NextRun, argv: ReadonlyArray<string>) =>
	nextCli(n.checkout, n.project, n.member, n.database, n.installer, argv)

/** Next's command line run on the case's project; the case fails unless it exits 0. */
export const nextHeld = (n: NextRun, argv: ReadonlyArray<string>) =>
	Effect.map(nextOf(n, argv), (ran) => {
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${linesText(ran)}`)
	})

export const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "30"] as const

/** next-checks installed fresh in the run's database: its first folder drafted, generated and applied. */
export const installNext = (n: NextRun) =>
	Effect.gen(function* () {
		yield* managedProjectAt(n.checkout, "next-checks", n.project)
		yield* nextHeld(n, ["migrate", "new", "grizzle.config.ts", "init"])
		yield* nextHeld(n, ["generate", "grizzle.config.ts"])
		yield* nextHeld(n, migrate)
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
