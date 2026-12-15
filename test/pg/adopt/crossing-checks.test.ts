import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import {
	array,
	boolean,
	characterOf,
	element,
	finite,
	type Gen,
	int,
	string,
	subarray,
	subset
} from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
/**
 * The crossing's fuzz property over accumulators (AGENTS.md, "Format crossings carry the data": "an installation at the
 * old format holding data, crossed, has the catalog and rows a fresh install at the new format holding the same data
 * has"), over qti-pie's checks installation, whose Next form (test/fixtures/next-checks) keeps each owner's count of
 * its members in an accumulator (g.counted) and holds each stated count equal to its stored one ("stated equals
 * stored"). Each case draws a v1 checks state and holds two databases equal:
 * - crossed: qti-pie's checks installation at C4 (grizzle 644629db, the generated folder the C4 bundle
 *   GRIZZLE_QTI_C4_BUNDLE names, key checks) holding the state as v1 stores it, written by v1's owner and held by v1's
 *   own laws at commit, then next-checks installed fresh beside it and `grizzle migrate cross` + `grizzle migrate`
 *   applied, so the crossing folds each accumulator from the carried members;
 * - fresh: next-checks installed on an empty database and the same state inserted as Next stores it, each accumulator
 *   stated by this test from the drawn members (a pull's tests its PullTests, a subject's runsHeld its Ran rows and
 *   gatesHeld its SubjectGate rows), never read from the crossing.
 * Equal means the same catalogue of Next's schemas and the same rows in every Next relation. Each side's codes are its
 * own codebook's (v1's rosters, Next's snapshot codebook). A second property holds the refusal: a closed v1 pull whose
 * stated tests disagree with its PullTest rows is refused by the crossing, naming the law PullDone_tests_held.
 */
import { Array as Arr, Config, Effect, FileSystem, Option, String as Str } from "effect"
import {
	buildPin,
	bytea,
	c4,
	c4Driver,
	c4Input,
	c4Pin,
	type Codes,
	codeOf,
	dropNext,
	dropRolesSince,
	imageOf,
	inBracket,
	installerIn,
	installerOf,
	jsonFile,
	linesText,
	makeInstaller,
	managedProjectAt,
	nextCli,
	nextCodes,
	pinDir,
	ranText,
	shaOfText,
	snake,
	sqlText,
	transact,
	unsummed,
	v1Codes
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles, rows } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/** The installation's root, as test/fixtures/next-checks declares it: layer CheckPulls over Checks, as v1's are. */
const root = "CheckPulls"

/** The schema of next-checks' six relations (layer Checks). */
const stored = "Checks"

/** v1's installation key in its migrations directory (packages/checks/migrations/checks). */
const v1Key = "checks"

const checks = [
	"gate-allow-review",
	"gate-part-modes",
	"record-no-custom-keys",
	"record-readable",
	"test-part-modes"
] as const
type Check = (typeof checks)[number]

const grades = ["K", "1", "2", "3", "4", "5", "6", "7", "8"] as const
const pullKinds = ["plan", "subset-reading", "whole-reading"] as const

/** A subject's declared gate: none, or one of its grade. */
type Gate = { readonly kind: "ungated" } | { readonly kind: "gated"; readonly grade: string }

/** A subject sealed: its runs (at least one, as v1's SubjectRanTally requires) and its gate. */
interface Subject {
	readonly digest: string
	readonly test: string
	readonly registry: number
	readonly runs: Arr.NonEmptyReadonlyArray<Check>
	readonly gate: Gate
}

/** A pull: open, or closed by a PullDone stating its tests and no record refused. */
interface Pull {
	readonly store: string
	readonly source: number
	readonly kind: string
	readonly registry: number
	/** The subjects it read, each of its registry (v1's PullTest containments). */
	readonly tests: ReadonlyArray<number>
	readonly closed: boolean
}

/** A v1 checks state: no Refusal and no RefusedRecord, so every refusal count is 0. */
interface Facts {
	readonly subjects: ReadonlyArray<Subject>
	readonly pulls: ReadonlyArray<Pull>
}

const stores = ["alpha", "beta-2"] as const
const testLetters = ["a", "b", "Z", "0", "9", "-", ".", "_"] as const

const subjectGen =
	(i: number): Gen<Subject> =>
	(s) => {
		const ran = s.draw(subset(checks, { min: 1, max: checks.length }))
		return {
			digest: shaOfText(`subject ${String(i)}`),
			test: `t${String(i)}${s.draw(string(characterOf(testLetters), { min: 0, max: 4 }))}`,
			registry: s.draw(int(0, 1)),
			runs: Arr.isReadonlyArrayNonEmpty(ran) ? ran : ["record-readable"],
			gate: s.draw(boolean)
				? { kind: "gated", grade: s.draw(element(grades)) }
				: { kind: "ungated" }
		}
	}

const factsGen: Gen<Facts> = (s) => {
	const subjects = Arr.map(s.draw(array(boolean, { min: 0, max: 4 })), (_, i) =>
		s.draw(subjectGen(i))
	)
	const pulls = Arr.map(s.draw(array(boolean, { min: 0, max: 3 })), (closed, i): Pull => {
		const registry = s.draw(int(0, 1))
		const mine = Arr.flatMap(subjects, (x, j) => (x.registry === registry ? [j] : []))
		return {
			store: s.draw(element(stores)),
			source: i,
			kind: s.draw(element(pullKinds)),
			registry,
			tests: s.draw(subarray(mine)),
			closed
		}
	})
	return { subjects, pulls }
}

const registryOf = (r: number): string => shaOfText(`registry ${String(r)}`)

/** The facts as rows of one side: its table names, its column names, its codes and whether it states accumulators. */
interface Spelling {
	readonly table: (relation: string) => string
	readonly column: (attribute: string) => string
	readonly codes: Codes
	/** Next states each accumulator (Pull.tests, Subject.runsHeld, Subject.gatesHeld); v1 holds none. */
	readonly statesAccumulators: boolean
}

const insertsOf = (facts: Facts, sp: Spelling): string => {
	const c = sp.column
	const into = (relation: string, cells: ReadonlyArray<readonly [string, string]>): string =>
		`INSERT INTO ${sp.table(relation)} (${Arr.join(
			Arr.map(cells, ([k]) => c(k)),
			", "
		)}) VALUES (${Arr.join(
			Arr.map(cells, ([, v]) => v),
			", "
		)});`
	const subjectOf = (i: number): Option.Option<Subject> => Arr.get(facts.subjects, i)
	const statements: Array<string> = []
	for (const p of facts.pulls) {
		statements.push(
			into("Pull", [
				["kind", codeOf(sp.codes, "PullKind", p.kind)],
				["registry", bytea(registryOf(p.registry))],
				["source", String(p.source)],
				["store", sqlText(p.store)],
				...(sp.statesAccumulators ? ([["tests", String(p.tests.length)]] as const) : [])
			])
		)
	}
	for (const x of facts.subjects) {
		const gated = x.gate.kind === "gated" ? 1 : 0
		statements.push(
			into("Subject", [
				["digest", bytea(x.digest)],
				["gated", String(gated)],
				["ran", String(x.runs.length)],
				["refusals", "0"],
				["registry", bytea(registryOf(x.registry))],
				["test", sqlText(x.test)],
				...(sp.statesAccumulators
					? ([
							["runsHeld", String(x.runs.length)],
							["gatesHeld", String(gated)]
						] as const)
					: [])
			])
		)
	}
	for (const p of facts.pulls) {
		for (const j of p.tests) {
			for (const x of Option.toArray(subjectOf(j))) {
				statements.push(
					into("PullTest", [
						["digest", bytea(x.digest)],
						["registry", bytea(registryOf(p.registry))],
						["source", String(p.source)],
						["store", sqlText(p.store)],
						["test", sqlText(x.test)]
					])
				)
			}
		}
		if (p.closed) {
			statements.push(
				into("PullDone", [
					["refused", "0"],
					["source", String(p.source)],
					["store", sqlText(p.store)],
					["tests", String(p.tests.length)]
				])
			)
		}
	}
	for (const x of facts.subjects) {
		for (const check of x.runs) {
			statements.push(
				into("Ran", [
					["check", codeOf(sp.codes, "Check", check)],
					["digest", bytea(x.digest)]
				])
			)
		}
		if (x.gate.kind === "gated") {
			statements.push(
				into("SubjectGate", [
					["digest", bytea(x.digest)],
					["grade", codeOf(sp.codes, "GateGrade", x.gate.grade)]
				])
			)
		}
	}
	return Arr.join(statements, "\n")
}

/** v1's checks schema at C4 (layer Checks of installation checks). */
const v1Spelling = (codes: Codes): Spelling => ({
	table: (r) => `checks_checks.${snake(r)}`,
	column: (n) => `"${snake(n)}"`,
	codes,
	statesAccumulators: false
})

const nextSpelling = (codes: Codes): Spelling => ({
	table: (r) => `"${stored}"."${r}"`,
	column: (n) => `"${n}"`,
	codes,
	statesAccumulators: true
})

const nextSchemas = [stored, root, `__grizzle__${root}`] as const

const nextRelations = ["Pull", "PullTest", "PullDone", "Subject", "Ran", "SubjectGate"] as const

const image = (member: PgMember, database: string) =>
	imageOf(member, database, nextSchemas, stored, nextRelations)

/** Runs `sql` in one transaction as `user`, failing the case with its error. */
const inTransaction = (
	member: PgMember,
	database: string,
	user: "owner" | "superuser",
	sql: string
): Effect.Effect<void> =>
	Effect.map(transact(member, database, user, sql), (error) =>
		assert.ok(Option.isNone(error), `${user}: ${Option.getOrElse(error, () => "")}`)
	)

/** What a case's v1 installation reads: its database, the case's scratch directory and the extracted C4 bundle. */
interface V1 {
	readonly member: PgMember
	readonly database: string
	readonly scratch: string
	readonly home: string
	readonly bundle: string
}

/** v1's checks migrations directory, copied into the case's scratch directory. */
const v1Migrations = (v: V1): string => `${v.scratch}/c4`

/**
 * qti-pie's checks installation at C4 in the case's database, holding `facts` as v1 stores them, written by v1's owner
 * in one transaction, so v1's laws judge them at its commit.
 */
const installV1 = (v: V1, facts: Facts) =>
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
		const snapshot = yield* jsonFile(`${v1Migrations(v)}/${v1Key}/snapshot.json`)
		yield* inTransaction(
			v.member,
			v.database,
			"owner",
			insertsOf(facts, v1Spelling(v1Codes(snapshot)))
		)
	})

/** What a case's Next side runs: the checkout, the project, the database and its installer. */
interface NextRun {
	readonly checkout: string
	readonly project: string
	readonly member: PgMember
	readonly database: string
	readonly installer: string
}

const nextOf = (n: NextRun, argv: ReadonlyArray<string>) =>
	nextCli(n.checkout, n.project, n.member, n.database, n.installer, argv)

/** Next's command line run on the case's project; the case fails unless it exits 0. */
const nextHeld = (n: NextRun, argv: ReadonlyArray<string>) =>
	Effect.map(nextOf(n, argv), (ran) => {
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${linesText(ran)}`)
	})

const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "30"] as const

/** next-checks installed fresh in the run's database: its first folder drafted, generated and applied. */
const installNext = (n: NextRun) =>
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
const crossArgv = (v: V1): ReadonlyArray<string> => [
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
 * @owner the crossing's fuzz property over accumulators (test/pg/adopt)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "crossing-checks",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

type Situation =
	| "a closed pull"
	| "a closed pull holding no test"
	| "an open pull"
	| "a gated subject"
	| "no fact at all"

const situations: ReadonlyArray<Reached<Situation>> = [
	"a closed pull",
	"a closed pull holding no test",
	"an open pull",
	"a gated subject",
	"no fact at all"
]

/** The C4 bundle's directory, which GRIZZLE_QTI_C4_BUNDLE names. */
const bundleDir = Effect.gen(function* () {
	const bundle = yield* Config.option(Config.String(c4Input)).pipe(Effect.orDie)
	assert.ok(
		Option.isSome(bundle),
		`${c4Input} is unset: it names the extracted C4 bundle (v1r-c4.tar)`
	)
	return bundle.value
})

/** A v1 checks installation holding the facts, crossed, holds Next's catalogue and rows of a fresh install holding them. */
export const checksCrossedEqualsFresh = property.explore(factsGen, {
	needs: { crossed: Database.fresh(empty), fresh: Database.fresh(empty), checkout: Checkout.dir },
	situations,
	check:
		({ crossed, fresh, checkout }, c) =>
		(facts) =>
			Effect.scoped(
				Effect.gen(function* () {
					if (Arr.some(facts.pulls, (p) => p.closed)) {
						c.note("a closed pull")
					}
					if (Arr.some(facts.pulls, (p) => p.closed && p.tests.length === 0)) {
						c.note("a closed pull holding no test")
					}
					if (Arr.some(facts.pulls, (p) => !p.closed)) {
						c.note("an open pull")
					}
					if (Arr.some(facts.subjects, (x) => x.gate.kind === "gated")) {
						c.note("a gated subject")
					}
					if (facts.pulls.length === 0 && facts.subjects.length === 0) {
						c.note("no fact at all")
					}
					const checkoutRoot = yield* checkout
					const a = yield* crossed
					const b = yield* fresh
					const fs = yield* FileSystem.FileSystem
					const home = yield* Config.String("HOME").pipe(Effect.orDie)
					const bundle = yield* bundleDir
					const roles = yield* rows(a.member, a.name, "SELECT rolname FROM pg_roles")
					yield* Effect.addFinalizer(() =>
						dropRolesSince(a.member, [a.name, b.name], new Set(roles))
					)
					const scratch = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-v1-" })
					)
					const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
					yield* installV1(v1, facts)
					yield* dropRoles(a.member, a.name, root)
					const installer = installerOf(a.name)
					yield* makeInstaller(a.member, a.name, installer)
					const crossedRun: NextRun = {
						checkout: checkoutRoot,
						project: yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-crossed-" })
						),
						member: a.member,
						database: a.name,
						installer
					}
					yield* installNext(crossedRun)
					yield* nextHeld(crossedRun, crossArgv(v1))
					yield* nextHeld(crossedRun, migrate)
					const crossedImage = yield* image(a.member, a.name)
					yield* dropNext(a.member, a.name, root, installer)
					yield* installerIn(a.member, a.name, installer)
					yield* installerIn(b.member, b.name, installer)
					const freshRun: NextRun = {
						checkout: checkoutRoot,
						project: yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-fresh-" })
						),
						member: b.member,
						database: b.name,
						installer
					}
					yield* installNext(freshRun)
					const snapshot = yield* jsonFile(
						`${freshRun.project}/migrations/${root}/1_init/snapshot.json`
					)
					yield* inTransaction(
						b.member,
						b.name,
						"superuser",
						insertsOf(facts, nextSpelling(nextCodes(snapshot)))
					)
					const freshImage = yield* image(b.member, b.name)
					yield* dropNext(b.member, b.name, root, installer)
					assert.equal(
						crossedImage,
						freshImage,
						"the crossed installation's catalogue and rows are a fresh install's"
					)
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "a fresh Next install of the same facts, each accumulator counted from the drawn members by this test"
	},
	kept: [],
	kills: []
})

/** The state the miscount is forged on: one subject, read by one pull, still open (its PullDone is the forgery). */
const miscounted: Facts = {
	subjects: [
		{
			digest: shaOfText("subject 0"),
			test: "t0",
			registry: 0,
			runs: ["record-readable"],
			gate: { kind: "ungated" }
		}
	],
	pulls: [{ store: "alpha", source: 0, kind: "plan", registry: 0, tests: [0], closed: false }]
}

/**
 * A closed v1 pull whose PullDone states more tests than its PullTest rows hold is refused by the crossing in its
 * transaction, naming PullDone_tests_held, and leaves Next's Pull empty. v1's own judge refuses a miscounted close at
 * its commit, reading the rows its capture triggers logged, so the close is forged inside v1's own data-step bracket
 * (inBracket): PullDone's triggers dropped, the close stating two tests inserted, the triggers created again, in one DO
 * block, so the judge sees no capture of it and the foreign key to Pull, a constraint's, still checks it.
 */
export const checksMiscountRefused = property.exhaust(
	finite((s) =>
		s.draw(element(["a closed v1 pull whose PullDone.tests disagrees with its PullTest rows"]))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* db
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						const bundle = yield* bundleDir
						const roles = yield* rows(a.member, a.name, "SELECT rolname FROM pg_roles")
						yield* Effect.addFinalizer(() => dropRolesSince(a.member, [a.name], new Set(roles)))
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						yield* installV1(v1, miscounted)
						yield* rows(
							a.member,
							a.name,
							inBracket(
								"checks_checks.pull_done",
								"INSERT INTO checks_checks.pull_done (refused, source, store, tests) VALUES (0, 0, 'alpha', 2)"
							)
						)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-miscount-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installNext(run)
						const drafted = yield* nextOf(run, crossArgv(v1))
						const refusal = drafted.status === 0 ? yield* nextOf(run, migrate) : drafted
						const left = yield* rows(a.member, a.name, `SELECT count(*) FROM "${stored}"."Pull"`)
						yield* dropNext(a.member, a.name, root, installer)
						assert.ok(
							refusal.status !== 0 &&
								Arr.some(refusal.lines, Str.includes("the carried rows break the law")) &&
								Arr.some(refusal.lines, Str.includes("PullDone_tests_held")) &&
								Arr.join(left, "") === "0",
							`the crossing of a miscounted close: ${linesText(refusal)}; Pull rows: ${Arr.join(left, "")}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the Next form's law PullDone_tests_held: a closed pull's stated tests equal its accumulated tests"
		},
		box: "qti-pie's checks installation at C4 on a fresh PostgreSQL 19 database, one subject and one closed pull, its PullDone forged in v1's data-step bracket to state two tests where its PullTest rows hold one",
		kept: [],
		kills: []
	}
)
