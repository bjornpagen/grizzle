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
import { Database, type PgMember } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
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
 * own codebook's (v1's rosters, Next's snapshot codebook). Further properties hold the crossing's verification invariants:
 * a miscounted close refused (PullDone_tests_held), a Computed derived law violation caught by 02-verify.sql (F6a),
 * ANALYZE emitted before 02-verify.sql populating pg_statistic (F6b), a retired v1 enum slot refused instead of silently
 * reinterpreted (F18a), and a write-once founding table tamper caught by 02-verify.sql (F27).
 */
import {
	Array as Arr,
	Cause,
	Config,
	Effect,
	Exit,
	FileSystem,
	Option,
	String as Str
} from "effect"
import {
	bytea,
	codeOf,
	type Codes,
	crossingFiles,
	dropNext,
	dropOwnedRoles,
	holdClusterRoles,
	imageOf,
	inBracket,
	installerIn,
	installerOf,
	installNext,
	inTransaction,
	jsonFile,
	linesText,
	makeInstaller,
	managedProjectAt,
	migrate,
	nextCodes,
	nextHeld,
	nextOf,
	type NextRun,
	prefixOf,
	shaOfText,
	snake,
	sqlText
} from "#test/pg/adopt/adopt.fixtures.ts"
import {
	bundleDir,
	crossArgv,
	empty,
	installV1,
	nextFixture,
	root,
	stored,
	type V1,
	v1Key,
	v1Migrations
} from "#test/pg/adopt/checks.fixtures.ts"
import { dropRoles, rows } from "#test/pg/cli/cli.fixtures.ts"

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
	/** The subjects it read, each of its registry (v1's PullTest inclusions). */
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

/**
 * qti-pie's checks installation at C4 in the case's database, holding `facts` as v1 stores them, written by v1's owner
 * in one transaction, so v1's laws judge them at its commit.
 */
const installV1Holding = (v: V1, facts: Facts) =>
	Effect.flatMap(installV1(v), (codes) =>
		inTransaction(v.member, v.database, "owner", insertsOf(facts, v1Spelling(codes)))
	)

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
					yield* holdClusterRoles(a.member, [root])
					yield* Effect.addFinalizer(() =>
						dropOwnedRoles(a.member, [a.name, b.name], {
							prefixes: [prefixOf(a.name), "checks__"],
							roots: [root]
						})
					)
					const scratch = yield* Effect.orDie(
						fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-v1-" })
					)
					const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
					yield* installV1Holding(v1, facts)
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
					yield* installNext(crossedRun, nextFixture)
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
					yield* installNext(freshRun, nextFixture)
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
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-fuzz-checks-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						yield* installV1Holding(v1, miscounted)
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
						yield* installNext(run, nextFixture)
						const drafted = yield* nextOf(run, crossArgv(v1))
						const refusal = drafted.status === 0 ? yield* nextOf(run, migrate) : drafted
						const stateAfter = yield* rows(
							a.member,
							a.name,
							`SELECT state FROM "__grizzle__${root}"."installation"`
						)
						const appliedAfter = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM "__grizzle__${root}"."generation"`
						)
						const reuseRefusal = yield* nextOf(run, migrate)
						yield* dropNext(a.member, a.name, root, installer)
						assert.ok(
							refusal.status !== 0 &&
								Arr.some(refusal.lines, Str.includes("the carried rows break the law")) &&
								Arr.some(refusal.lines, Str.includes("PullDone_tests_held")) &&
								Arr.join(stateAfter, "") === "migrating" &&
								Arr.join(appliedAfter, "") === "1" &&
								reuseRefusal.status !== 0 &&
								Arr.some(reuseRefusal.lines, Str.includes("GZ0917")),
							`the crossing of a miscounted close: ${linesText(refusal)}; state: ${Arr.join(stateAfter, "")}; generations: ${Arr.join(appliedAfter, "")}; reuse: ${linesText(reuseRefusal)}`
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

/** Matches v1's live PullKind slot `whole-reading` regardless of JSON whitespace formatting. */
const V1_LIVE_WHOLE_READING = regex(
	'"handle"\\s*:\\s*"whole-reading"\\s*,\\s*"kind"\\s*:\\s*"live"',
	"u"
)

/**
 * Installs a customized copy of `next-checks` into `run.project`, applying `edit` to the copied project files before
 * `migrate new init`, `generate` and `migrate`.
 */
const installEditedNext = (
	run: NextRun,
	edit: (fs: FileSystem.FileSystem, project: string) => Effect.Effect<void>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* managedProjectAt(run.checkout, nextFixture, run.project)
		yield* edit(fs, run.project)
		yield* nextHeld(run, ["migrate", "new", "grizzle.config.ts", "init"])
		yield* nextHeld(run, ["generate", "grizzle.config.ts"])
		yield* nextHeld(run, migrate)
	})

/**
 * F6b: `01-cross.sql` emits `ANALYZE` for every carried base table after copy/index/FK rebuild and before `02-verify.sql`,
 * leaving fresh `pg_statistic` rows immediately visible in `pg_stats` after cutover.
 */
export const checksAnalyzePopulatesPgStatistic = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"01-cross.sql analyzes carried tables before 02-verify.sql and populates pg_stats"
			] as const)
		)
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
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-analyze-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						yield* installV1Holding(v1, miscounted)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-analyze-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installNext(run, nextFixture)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						for (const rel of nextRelations) {
							const stmt = `ANALYZE "${stored}"."${rel}";`
							const analyzeAt = Str.indexOf(stmt)(folder.cross)
							const insertAt = Str.indexOf(`INSERT INTO "${stored}"."${rel}"`)(folder.cross)
							assert.ok(
								Option.isSome(analyzeAt) &&
									Option.isSome(insertAt) &&
									analyzeAt.value > insertAt.value,
								`01-cross.sql emits ${stmt} after copying ${rel}`
							)
						}
						yield* nextHeld(run, migrate)
						const analyzed = yield* rows(
							a.member,
							a.name,
							`SELECT DISTINCT tablename FROM pg_catalog.pg_stats WHERE schemaname = '${stored}' ORDER BY 1`
						)
						yield* dropNext(a.member, a.name, root, installer)
						assert.deepEqual(
							analyzed,
							["Pull", "PullTest", "Ran", "Subject"],
							"every populated carried table has fresh pg_statistic rows immediately after crossing"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "F6b: every carried base table is analyzed in 01-cross.sql before 02-verify.sql and holds pg_statistic rows after commit"
		},
		box: "qti-pie's checks installation at C4 holding one subject and one open pull, crossed into next-checks on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/**
 * F6a: a set-wise inclusion law whose child is a `Computed` derived relation (holding no physical table or view in
 * PostgreSQL) is expanded over its underlying physical tables and verified in `02-verify.sql`, catching a forged
 * violation instead of silently dropping the law or crashing with 42P01.
 */
export const checksComputedDerivedLawRefused = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"a Computed derived relation law catches a forged PullDone violation in 02-verify.sql"
			] as const)
		)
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
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-computed-law-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						yield* installV1Holding(v1, miscounted)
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
								fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-computed-law-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedNext(run, (fileSys, project) =>
							Effect.gen(function* () {
								const checksPath = `${project}/checks/Checks.schema.ts`
								const pullsPath = `${project}/checks/CheckPulls.schema.ts`
								const checksSrc = yield* fileSys.readFileString(checksPath)
								const derivedDecl = `\n/** Computed derived projection over PullDone (no physical table). */\nexport const ClosedPullCheck = g.derivedRelationKeyed(\n\t"ClosedPullCheck",\n\t(r) => {\n\t\tconst { d } = r.vars({ d: PullDone })\n\t\treturn r\n\t\t\t.atom(PullDone, { store: d.store, source: d.source, tests: d.tests })\n\t\t\t.project({ store: d.store, source: d.source, tests: d.tests })\n\t},\n\t(c) => [c.store, c.source]\n)\n`
								const editedChecks = Str.replace(
									`\t\tg.inclusion(\n\t\t\t"PullDone_tests_held",\n\t\t\tg.hidden,\n\t\t\tg.on(PullDone, (d) => [d.store, d.source, d.tests]),\n\t\t\tg.on(Pull, (p) => [p.store, p.source, p.tests])\n\t\t),`,
									`\t\tg.inclusion(\n\t\t\t"ClosedPullCheck_tests_held",\n\t\t\tg.hidden,\n\t\t\tg.on(ClosedPullCheck, (c) => [c.store, c.source, c.tests]),\n\t\t\tg.on(Pull, (p) => [p.store, p.source, p.tests])\n\t\t),`
								)(
									Str.replace(
										"[Pull, PullTest, PullDone, Subject, Ran, SubjectGate],",
										"[Pull, PullTest, PullDone, Subject, Ran, SubjectGate, ClosedPullCheck],"
									)(
										Str.replace(
											"\nexport const Checks = g.schema(",
											`${derivedDecl}\nexport const Checks = g.schema(`
										)(checksSrc)
									)
								)
								assert.ok(
									Str.includes("ClosedPullCheck_tests_held")(editedChecks) &&
										!Str.includes("PullDone_tests_held")(editedChecks),
									"Checks.schema.ts replaced PullDone_tests_held with Computed derived law ClosedPullCheck_tests_held"
								)
								yield* fileSys.writeFileString(checksPath, editedChecks)
								const pullsSrc = yield* fileSys.readFileString(pullsPath)
								const editedPulls = Str.replace(
									`export const check_reader = g.principal(\n\t"check_reader",\n\tCheckPulls,\n\t[],\n\t[pullTestsOf],\n\t[],\n\t[],\n\t[],\n\t[g.policy(Pull, g.allTuples)],\n\t[],\n\t[]\n)`,
									`export const closedPullTestsOf = g\n\t.query("closedPullTestsOf", CheckPulls)\n\t.params({ store: g.str.matchingWithin(g.regexDotAll("^.*$"), 256), source: g.natural })\n\t.rule((r, p) => {\n\t\tconst { c } = r.vars({ c: ClosedPullCheck })\n\t\treturn r\n\t\t\t.atom(ClosedPullCheck, { store: p.store, source: p.source, tests: c.tests })\n\t\t\t.project({ tests: c.tests })\n\t})\n\nexport const check_reader = g.principal("check_reader", CheckPulls, [], [pullTestsOf, closedPullTestsOf], [], [], [], [g.policy(Pull, g.allTuples), g.policy(PullDone, g.allTuples)], [], [])`
								)(
									Str.replace(
										`import { Checks, Pull } from "./Checks.schema.ts"`,
										`import { Checks, ClosedPullCheck, Pull, PullDone } from "./Checks.schema.ts"`
									)(pullsSrc)
								)
								assert.ok(
									Str.includes("closedPullTestsOf")(editedPulls),
									"CheckPulls.schema.ts declares closedPullTestsOf, the read of ClosedPullCheck"
								)
								yield* fileSys.writeFileString(pullsPath, editedPulls)
							}).pipe(Effect.orDie)
						)
						const physicalDerived = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '${stored}' AND c.relname = 'ClosedPullCheck'`
						)
						assert.equal(
							Arr.join(physicalDerived, ""),
							"0",
							"ClosedPullCheck is Computed (no physical table or view installed in PostgreSQL)"
						)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						assert.ok(
							Str.includes("ClosedPullCheck_tests_held")(folder.verify),
							"02-verify.sql retains the Computed derived law ClosedPullCheck_tests_held"
						)
						const refusal = yield* nextOf(run, migrate)
						const stateAfterRefusal = yield* rows(
							a.member,
							a.name,
							`SELECT state FROM "__grizzle__${root}"."installation"`
						)
						const appliedAfterRefusal = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM "__grizzle__${root}"."generation"`
						)
						const reuseRefusal = yield* nextOf(run, migrate)
						assert.ok(
							refusal.status !== 0 &&
								Arr.some(refusal.lines, Str.includes("the carried rows break the law")) &&
								Arr.some(refusal.lines, Str.includes("ClosedPullCheck_tests_held")) &&
								!Arr.some(refusal.lines, Str.includes("42P01")) &&
								Arr.join(stateAfterRefusal, "") === "migrating" &&
								Arr.join(appliedAfterRefusal, "") === "1" &&
								reuseRefusal.status !== 0 &&
								Arr.some(reuseRefusal.lines, Str.includes("GZ0917")),
							`Computed derived law refusal: ${linesText(refusal)}; state: ${Arr.join(stateAfterRefusal, "")}; generations: ${Arr.join(appliedAfterRefusal, "")}; reuse: ${linesText(reuseRefusal)}`
						)
						yield* rows(
							a.member,
							a.name,
							inBracket(
								"checks_checks.pull_done",
								"UPDATE checks_checks.pull_done SET tests = 1 WHERE store = 'alpha' AND source = 0"
							)
						)
						yield* dropNext(a.member, a.name, root, installer)
						yield* rows(a.member, a.name, `DROP ROLE "${installer}"`)
						yield* makeInstaller(a.member, a.name, installer)
						yield* nextHeld(run, migrate)
						yield* dropNext(a.member, a.name, root, installer)
					})
				),
		oracle: {
			kind: "specification",
			name: "F6a: Lower.LawCheck expands Computed derived sides over physical tables and Crossing never drops them"
		},
		box: "next-checks with ClosedPullCheck (Computed derived relation) enforcing ClosedPullCheck_tests_held over a forged PullDone row on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/**
 * F18a: when v1's enumeration roster has a retired slot (`V1Retired`) whose numeric code Next assigned to a different
 * live handle while all remaining live handles keep identical numeric codes (`all (a == b)`), `01-cross.sql` MUST emit
 * an explicit `CASE` mapping retired codes to `NULL` so `NOT NULL` (23502) refuses any v1 row holding the retired code
 * instead of silently reinterpreting it as the new handle.
 */
export const checksRetiredEnumSlotRefused = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"a v1 row holding a retired enum code is refused (23502) instead of silently reinterpreted as a new Next handle"
			] as const)
		)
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
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-retired-enum-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						const retiredFacts: Facts = {
							subjects: [],
							pulls: [
								{
									store: "alpha",
									source: 0,
									kind: "whole-reading",
									registry: 0,
									tests: [],
									closed: false
								}
							]
						}
						yield* installV1Holding(v1, retiredFacts)
						/**
						 * Mark v1's PullKind slot 2 (`whole-reading`) as retired in v1's snapshot while slots 0 and 1
						 * stay live and identical in Next (which reuses code 2 for `whole-other`, sorted after
						 * `subset-reading` under unorderedEnumeration's lexicographical codebook order).
						 */
						const v1SnapPath = `${v1Migrations(v1)}/${v1Key}/snapshot.json`
						const v1Snap = yield* Effect.orDie(fs.readFileString(v1SnapPath))
						const retiredSnap = Str.replace(
							V1_LIVE_WHOLE_READING,
							'"handle": "whole-reading", "kind": "retired"'
						)(v1Snap)
						assert.notEqual(
							retiredSnap,
							v1Snap,
							"v1 snapshot PullKind slot `whole-reading` was marked retired"
						)
						yield* Effect.orDie(fs.writeFileString(v1SnapPath, retiredSnap))
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-retired-enum-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedNext(run, (fileSys, project) =>
							Effect.gen(function* () {
								const checksPath = `${project}/checks/Checks.schema.ts`
								const src = yield* fileSys.readFileString(checksPath)
								const edited = Str.replace(
									`const PullKind = g.unorderedEnumeration("PullKind", ["plan", "subset-reading", "whole-reading"])`,
									`const PullKind = g.unorderedEnumeration("PullKind", ["plan", "subset-reading", "whole-other"])`
								)(src)
								assert.notEqual(edited, src, "Next PullKind replaced slot 2 with `whole-other`")
								yield* fileSys.writeFileString(checksPath, edited)
							}).pipe(Effect.orDie)
						)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						assert.ok(
							Str.includes('CASE "kind"::int2 WHEN 0 THEN 0 WHEN 1 THEN 1 END')(folder.cross),
							`01-cross.sql emits explicit CASE for retired-slot roster:\n${folder.cross}`
						)
						const refusal = yield* nextOf(run, migrate)
						const left = yield* rows(a.member, a.name, `SELECT count(*) FROM "${stored}"."Pull"`)
						yield* dropNext(a.member, a.name, root, installer)
						assert.ok(
							refusal.status !== 0 &&
								Arr.some(refusal.lines, Str.includes("23502")) &&
								Arr.join(left, "") === "0",
							`retired enum slot crossing refusal: ${linesText(refusal)}; Pull rows: ${Arr.join(left, "")}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "F18a: CodeRecode emits explicit CASE whenever v1's roster contains any V1Retired slot so retired codes yield NULL and fail NOT NULL (23502)"
		},
		box: "v1 checks Pull holding retired PullKind slot 2 (`whole-reading`) crossed into Next PullKind where slots 0..1 agree and slot 2 is `whole-other`",
		kept: [],
		kills: []
	}
)

/**
 * F27: a carried write-once lock group's founding table is verified in `02-verify.sql` (`foundingHeld`): deleting or
 * tampering a founding row between `01-cross.sql` and `02-verify.sql` refuses naming the founding table, while an
 * untampered crossing commits every carried write-once key.
 */
export const checksFoundingTamperRefused = property.exhaust(
	finite((s) =>
		s.draw(
			element(["deleting a seeded write-once founding row is caught by 02-verify.sql"] as const)
		)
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
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-founding-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						yield* installV1Holding(v1, miscounted)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-checks-founding-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedNext(run, (fileSys, project) =>
							Effect.gen(function* () {
								const checksPath = `${project}/checks/Checks.schema.ts`
								const src = yield* fileSys.readFileString(checksPath)
								const groupDecl = `const SubjectUnit = g.lockGroup("SubjectUnit", { digest: g.sha256 }, g.writeOnce, g.keyed, g.kept)\n\n`
								const edited = Str.replace(
									`\t[\n\t\tg.counted(\n\t\t\t"PullTests",`,
									`\t[\n\t\tSubjectUnit,\n\t\tg.counted(\n\t\t\t"PullTests",`
								)(
									Str.replace(
										`export const Subject = g.relation(\n\t"Subject",`,
										`${groupDecl}export const Subject = g.relationUnder(\n\tSubjectUnit,\n\t"Subject",`
									)(src)
								)
								assert.ok(
									Str.includes("g.writeOnce")(edited) &&
										Str.includes(`\t[\n\t\tSubjectUnit,\n`)(edited),
									"Checks.schema.ts declares write-once SubjectUnit lock group on Subject and its schema lists it"
								)
								yield* fileSys.writeFileString(checksPath, edited)
							}).pipe(Effect.orDie)
						)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						const foundingTable = `"__grizzle__${root}"."fd__Checks__SubjectUnit"`
						assert.ok(
							Str.includes("the founding table")(folder.verify) &&
								Str.includes("fd__Checks__SubjectUnit")(folder.verify),
							"02-verify.sql verifies the write-once founding table"
						)
						const tampered = yield* Effect.exit(
							rows(
								a.member,
								a.name,
								`${folder.cross}\nDELETE FROM ${foundingTable};\n${folder.verify}\nDO $$ BEGIN RAISE EXCEPTION 'founding tamper was not refused'; END $$`
							)
						)
						const tamperText = Exit.isFailure(tampered)
							? Cause.pretty(tampered.cause)
							: "(no error)"
						assert.ok(
							Str.includes("the founding table")(tamperText) &&
								Str.includes("does not hold exactly the carried write-once keys")(tamperText),
							`tampered founding table refusal: ${tamperText}`
						)
						yield* nextHeld(run, migrate)
						const seededCount = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM ${foundingTable}`
						)
						yield* dropNext(a.member, a.name, root, installer)
						assert.equal(
							Arr.join(seededCount, ""),
							"1",
							"untampered crossing seeds and verifies the carried write-once founding key"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "F27: 02-verify.sql verifies every carried write-once FoundSeed table holds exactly the carried keys"
		},
		box: "next-checks with Subject under write-once lock group SubjectUnit, founding table tampered between 01-cross.sql and 02-verify.sql on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/**
 * Two concurrent C4 checks v1 installations and Next crossings on one PostgreSQL 19 cluster member neither race on
 * `pg_authid_rolname_index` (`23505`) nor collide on existing cluster-wide roles (`42710`): each v1 installation holds
 * its own database-prefixed role space, and Next's shared root roles are serialized across concurrent cases on the same
 * cluster member.
 */
export const concurrentChecksInstallsDoNotCollideOnClusterRoles = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"two concurrent checks v1 installs and crossings on one PostgreSQL 19 cluster member"
			] as const)
		)
	),
	{
		needs: { first: Database.fresh(empty), second: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ first, second, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const dbA = yield* first
						const dbB = yield* second
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						const bundle = yield* bundleDir
						assert.equal(
							dbA.member.name,
							dbB.member.name,
							"both databases live on the same PostgreSQL cluster member"
						)
						const runOne = (target: typeof dbA, tag: string) =>
							Effect.scoped(
								Effect.gen(function* () {
									yield* Effect.addFinalizer(() =>
										dropOwnedRoles(target.member, [target.name], {
											prefixes: [prefixOf(target.name)],
											roots: []
										})
									)
									const scratch = yield* Effect.orDie(
										fs.makeTempDirectoryScoped({ prefix: `grizzle-checks-conc-v1-${tag}-` })
									)
									const v1: V1 = {
										member: target.member,
										database: target.name,
										scratch,
										home,
										bundle
									}
									yield* installV1Holding(v1, miscounted)
									const v1Roles = yield* rows(
										target.member,
										target.name,
										`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE '${prefixOf(target.name)}\\_\\_checks\\_\\_%' ORDER BY rolname`
									)
									const unprefixed = yield* rows(
										target.member,
										target.name,
										`SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'checks\\_\\_%' ORDER BY rolname`
									)
									const crossedPulls = yield* Effect.scoped(
										Effect.gen(function* () {
											yield* holdClusterRoles(target.member, [root])
											yield* Effect.addFinalizer(() =>
												dropOwnedRoles(target.member, [target.name], {
													prefixes: [],
													roots: [root]
												})
											)
											yield* dropRoles(target.member, target.name, root)
											const installer = installerOf(target.name)
											yield* makeInstaller(target.member, target.name, installer)
											const run: NextRun = {
												checkout: checkoutRoot,
												project: yield* Effect.orDie(
													fs.makeTempDirectoryScoped({
														prefix: `grizzle-checks-conc-next-${tag}-`
													})
												),
												member: target.member,
												database: target.name,
												installer
											}
											yield* installNext(run, nextFixture)
											yield* nextHeld(run, crossArgv(v1))
											yield* nextHeld(run, migrate)
											const pulls = yield* rows(
												target.member,
												target.name,
												`SELECT count(*) FROM "${stored}"."Pull"`
											)
											yield* dropNext(target.member, target.name, root, installer)
											return pulls
										})
									)
									return { v1Roles, unprefixed, crossedPulls }
								})
							)
						const [resA, resB] = yield* Effect.all([runOne(dbA, "a"), runOne(dbB, "b")], {
							concurrency: "unbounded"
						})
						assert.deepEqual(resA.crossedPulls, ["1"], "first concurrent crossing carries Pull")
						assert.deepEqual(resB.crossedPulls, ["1"], "second concurrent crossing carries Pull")
						assert.deepEqual(
							resA.unprefixed,
							[],
							"first v1 checks install creates no unprefixed checks__* role"
						)
						assert.deepEqual(
							resB.unprefixed,
							[],
							"second v1 checks install creates no unprefixed checks__* role"
						)
						assert.ok(
							resA.v1Roles.length === 4 &&
								resB.v1Roles.length === 4 &&
								Arr.every(resA.v1Roles, (r) => !Arr.contains(resB.v1Roles, r)),
							`each concurrent v1 checks install holds its own 4 prefixed roles: A=${Arr.join(resA.v1Roles, ",")}; B=${Arr.join(resB.v1Roles, ",")}`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "concurrent v1 checks installs and Next crossings on one cluster member create disjoint v1 roles and serialize shared Next cluster roles without 23505 or 42710"
		},
		box: "two concurrent C4 checks v1 installs and Next crossings on one PostgreSQL 19 cluster member",
		kept: [],
		kills: []
	}
)
