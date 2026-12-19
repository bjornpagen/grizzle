/**
 * End-to-end verification of vacuous commit-time law elision in `Migrate.Draft` (`Lower.LawCheck.relVacuity` +
 * `Ddl.Law.vacuousOver`) against the compiled engine and stock PostgreSQL 19 (Grizzle Bug #13):
 *
 * 1. Exact S4 `ActivatedAlphaEditionAllScopeLeavesRuled` pattern: an existing populated `LeafStandard` table gains a
 *    new `CREATE POLICY` (`AccessExclusiveLock`, `FirstStop`) in the same migration folder that creates brand-new empty
 *    tables (`AlphaActivation`, `ScopeFramework`, `ConsensusRuling`) and adds a commit-time `g.denialConstraint`
 *    positively joining those `CreatedEmpty` tables with `LeafStandard` under `NOT EXISTS ConsensusRuling`. The denial
 *    is proved vacuously empty (`∅ ⋈ R = ∅`), emits 0 `CheckLaw` scans (zero `GZ0090 StopsTrafficWhileTouchingRows`),
 *    migrates cleanly on PG19, and subsequent writes violating it are refused with `23514`.
 * 2. New empty child table with a set-wise `g.inclusion` (non-key target columns -> `LawCheck`, not a native FK) into
 *    existing populated `LeafStandard` alongside `CREATE POLICY` on `LeafStandard` emits 0 `CheckLaw` scans, migrates
 *    cleanly, and enforces the inclusion on subsequent writes (`23514`).
 * 3. Soundness control — multi-arm `.rule(...)` denial where arm 1 joins `CreatedEmpty` and arm 2 reads ONLY existing
 *    `LeafStandard`: `CheckLaw` IS NOT elided; with a policy on `LeafStandard`, `migrate new` refuses `GZ0090`; without
 *    a policy on `LeafStandard`, `CheckLaw` runs and refuses a pre-existing arm-2 violation with `23514` until repaired.
 * 4. Soundness control — existing-only denial over populated `LeafStandard`: `CheckLaw` IS NOT elided and refuses dirty
 *    pre-existing rows with `23514` until repaired.
 * 5. Soundness control — ungrouped `COUNT(*)` denial (`cnt = 0`) over a brand-new `CreatedEmpty` table: ungrouped
 *    aggregation emits 1 row `(0)` on empty input, so `CheckLaw` IS NOT elided and refuses the migration with `23514`.
 * 6. Soundness control — brand-new `Written` tables populated by a `--step` `CallProgram` data step: tables written by
 *    a data step are NOT `CreatedEmpty`, so `CheckLaw` IS NOT elided and runs after the data step.
 *
 * Oracle: relational algebra (`∅ ⋈ R = ∅`, `A ∪ B = ∅ ⇔ A = ∅ ∧ B = ∅`, ungrouped aggregation produces 1 row on `∅`),
 * `Lower.LawCheck`, `Migrate.Draft.newLaws`, and stock PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the empty-law migration gate test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-empty-law-gate",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "MigEmptyLaw"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["mig-empty-law.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type V2Kind =
	| "v1"
	| "s4-denial-with-policy"
	| "s4-denial-no-policy"
	| "empty-child-inclusion-with-policy"
	| "multi-arm-mixed"
	| "multi-arm-mixed-with-policy"
	| "existing-only-denial"
	| "ungrouped-count-denial"

const schemaText = (kind: V2Kind): string => {
	const hasConsensusTables =
		kind === "s4-denial-with-policy" ||
		kind === "s4-denial-no-policy" ||
		kind === "multi-arm-mixed" ||
		kind === "multi-arm-mixed-with-policy"
	const hasUngroupedTable = kind === "ungrouped-count-denial"
	const hasNewChild = kind === "empty-child-inclusion-with-policy"
	const hasReviewer =
		kind === "s4-denial-with-policy" ||
		kind === "empty-child-inclusion-with-policy" ||
		kind === "multi-arm-mixed-with-policy"
	const hasActivationCount = kind === "ungrouped-count-denial"

	const extraTables: Array<string> = []
	const extraSchemaRels: Array<string> = []
	const extraConstraints: Array<string> = [
		`g.denialConstraint("ExistingTagBlocked", g.hidden, (r) => {
			const { t, ls } = r.vars({ t: ExistingTag, ls: LeafStandard })
			return r
				.atom(ExistingTag, { editionId: t.editionId, leafId: t.leafId })
				.atom(LeafStandard, { editionId: t.editionId, leafId: t.leafId, score: ls.score })
				.select(g.lt(ls.score, g.int4.of(0n)))
				.project({ editionId: t.editionId, leafId: t.leafId })
		})`
	]
	const extraPrograms: Array<string> = []
	const adminPrograms: Array<string> = ["insertLeaves", "updateLeaves", "insertTags"]
	const adminPolicies: Array<string> = [
		"g.policy(LeafStandard, g.allTuples)",
		"g.policy(ExistingTag, g.allTuples)"
	]

	if (hasConsensusTables) {
		extraTables.push(`export const AlphaActivation = g.mutable(
	EditionKey,
	"AlphaActivation",
	{ editionId: g.int8 },
	(a) => [a.editionId]
)

export const ScopeFramework = g.mutable(
	EditionKey,
	"ScopeFramework",
	{ editionId: g.int8, frameworkId: g.int8 },
	(s) => [s.editionId, s.frameworkId]
)

export const ConsensusRuling = g.mutable(
	EditionKey,
	"ConsensusRuling",
	{ editionId: g.int8, leafId: g.int8 },
	(c) => [c.editionId, c.leafId]
)`)
		extraSchemaRels.push("AlphaActivation", "ScopeFramework", "ConsensusRuling")
		adminPolicies.push(
			"g.policy(AlphaActivation, g.allTuples)",
			"g.policy(ScopeFramework, g.allTuples)",
			"g.policy(ConsensusRuling, g.allTuples)"
		)
		extraPrograms.push(`export const activateAndScope = g.updateProgram(
	"activateAndScope",
	MigEmptyLaw,
	g.call,
	g
		.transition(MigEmptyLaw)
		.params({
			activations: g.tuplesOf(AlphaActivation),
			scopes: g.tuplesOf(ScopeFramework),
			rulings: g.tuplesOf(ConsensusRuling)
		})
		.changes((u, p) => [
			u.insert(AlphaActivation, p.activations),
			u.insert(ScopeFramework, p.scopes),
			u.insert(ConsensusRuling, p.rulings)
		]),
	[],
	[],
	() => []
)`)
		adminPrograms.push("activateAndScope")
	}

	if (hasUngroupedTable) {
		extraTables.push(`export const AlphaActivation = g.relationUnder(
	EditionKey,
	"AlphaActivation",
	{ editionId: g.int8 },
	(a) => [a.editionId]
)`)
		extraSchemaRels.push("AlphaActivation")
	}

	if (hasActivationCount) {
		extraTables.push(`export const ActivationCount = g.derivedRelation(
	"ActivationCount",
	(r) => {
		const { a } = r.vars({ a: AlphaActivation })
		return r.atom(AlphaActivation, { editionId: a.editionId }).project({ cnt: r.count() })
	}
)`)
		extraSchemaRels.push("ActivationCount")
	}

	if (hasNewChild) {
		extraTables.push(`export const NewChild = g.relationUnder(
	EditionKey,
	"NewChild",
	{ editionId: g.int8, childId: g.int8, leafId: g.int8, priority: g.int4 },
	(c) => [c.editionId, c.childId]
)`)
		extraSchemaRels.push("NewChild")
		adminPolicies.push("g.policy(NewChild, g.allTuples)")
		extraPrograms.push(`export const addNewChildren = g.updateProgram(
	"addNewChildren",
	MigEmptyLaw,
	g.call,
	g
		.transition(MigEmptyLaw)
		.params({ children: g.tuplesOf(NewChild) })
		.changes((u, p) => [u.insert(NewChild, p.children)]),
	[],
	[],
	() => []
)`)
		adminPrograms.push("addNewChildren")
	}

	if (kind === "s4-denial-with-policy" || kind === "s4-denial-no-policy") {
		extraConstraints.push(`g.denialConstraint("ActivatedAlphaEditionAllScopeLeavesRuled", g.hidden, (r) => {
			const { a, sf, ls } = r.vars({ a: AlphaActivation, sf: ScopeFramework, ls: LeafStandard })
			return r
				.atom(AlphaActivation, { editionId: a.editionId })
				.atom(ScopeFramework, { editionId: a.editionId, frameworkId: sf.frameworkId })
				.atom(LeafStandard, { editionId: a.editionId, leafId: ls.leafId, frameworkId: sf.frameworkId })
				.select(r.antijoin(ConsensusRuling, { editionId: a.editionId, leafId: ls.leafId }))
				.project({ editionId: a.editionId, leafId: ls.leafId })
		})`)
	}

	if (kind === "empty-child-inclusion-with-policy") {
		extraConstraints.push(`g.inclusion(
			"NewChildCodeInLeaf",
			g.hidden,
			g.on(g.select(NewChild, (c) => g.gt(c.priority, g.int4.of(0n))), (c) => [c.editionId, c.leafId]),
			g.on(LeafStandard, (l) => [l.editionId, l.leafId])
		)`)
	}

	if (kind === "multi-arm-mixed" || kind === "multi-arm-mixed-with-policy") {
		extraConstraints.push(`g.denialConstraint("MixedArmViolation", g.hidden, (r) => {
			const { a, ls } = r.vars({ a: AlphaActivation, ls: LeafStandard })
			return r
				.atom(AlphaActivation, { editionId: a.editionId })
				.atom(LeafStandard, { editionId: a.editionId, leafId: ls.leafId })
				.project({ editionId: a.editionId, leafId: ls.leafId })
		}).rule((r) => {
			const { ls } = r.vars({ ls: LeafStandard })
			return r
				.atom(LeafStandard, { editionId: ls.editionId, leafId: ls.leafId, score: ls.score })
				.select(g.gt(ls.score, g.int4.of(100n)))
				.project({ editionId: ls.editionId, leafId: ls.leafId })
		})`)
	}

	if (kind === "existing-only-denial") {
		extraConstraints.push(`g.denialConstraint("LeafScoreTooHigh", g.hidden, (r) => {
			const { ls } = r.vars({ ls: LeafStandard })
			return r
				.atom(LeafStandard, { editionId: ls.editionId, leafId: ls.leafId, score: ls.score })
				.select(g.gt(ls.score, g.int4.of(100n)))
				.project({ editionId: ls.editionId, leafId: ls.leafId })
		})`)
	}

	if (kind === "ungrouped-count-denial") {
		extraConstraints.push(`g.denialConstraint("NeedsActivationRow", g.hidden, (r) => {
			const { c } = r.vars({ c: ActivationCount })
			return r
				.atom(ActivationCount, { cnt: c.cnt })
				.select(g.eq(c.cnt, g.natural.of(0n)))
				.project({ cnt: c.cnt })
		})`)
	}

	const reviewerBlock = hasReviewer
		? `
export const leavesForEdition = g
	.query("leavesForEdition", MigEmptyLaw)
	.params({ editionId: g.int8 })
	.rule((r, p) => {
		const { ls } = r.vars({ ls: LeafStandard })
		return r
			.atom(LeafStandard, { editionId: p.editionId, leafId: ls.leafId, code: ls.code })
			.project({ leafId: ls.leafId, code: ls.code })
	})

export const reviewer = g.principal(
	"reviewer",
	MigEmptyLaw,
	[],
	[leavesForEdition],
	[],
	[],
	[],
	[g.policy(LeafStandard, g.allTuples)],
	[],
	[]
)
`
		: ""

	const loginPrincipals = hasReviewer ? "[admin, reviewer]" : "[admin]"

	return `import * as g from "@bjornpagen/grizzle/schema"

const EditionKey = g.lockGroup("EditionKey", { editionId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const LeafStandard = g.mutable(
	EditionKey,
	"LeafStandard",
	{
		editionId: g.int8,
		leafId: g.int8,
		frameworkId: g.int8,
		code: g.str.bytes(40),
		score: g.int4
	},
	(l) => [l.editionId, l.leafId]
)

export const ExistingTag = g.relationUnder(
	EditionKey,
	"ExistingTag",
	{ editionId: g.int8, leafId: g.int8 },
	(t) => [t.editionId, t.leafId]
)

${Arr.join(extraTables, "\n\n")}

export const MigEmptyLaw = g.schema(
	"MigEmptyLaw",
	[${Arr.join(["LeafStandard", "ExistingTag", ...extraSchemaRels], ", ")}],
	[${Arr.join(["EditionKey", ...extraConstraints], ",\n\t\t")}]
)

export const insertLeaves = g.updateProgram(
	"insertLeaves",
	MigEmptyLaw,
	g.call,
	g
		.transition(MigEmptyLaw)
		.params({ leaves: g.tuplesOf(LeafStandard) })
		.changes((u, p) => [u.insert(LeafStandard, p.leaves)]),
	[],
	[],
	() => []
)

export const updateLeaves = g.updateProgram(
	"updateLeaves",
	MigEmptyLaw,
	g.call,
	g
		.transition(MigEmptyLaw)
		.params({ leaves: g.tuplesOf(LeafStandard) })
		.changes((u, p) => [u.update(LeafStandard, p.leaves)]),
	[],
	[],
	() => []
)

export const insertTags = g.updateProgram(
	"insertTags",
	MigEmptyLaw,
	g.call,
	g
		.transition(MigEmptyLaw)
		.params({ tags: g.tuplesOf(ExistingTag) })
		.changes((u, p) => [u.insert(ExistingTag, p.tags)]),
	[],
	[],
	() => []
)

${Arr.join(extraPrograms, "\n\n")}

export const admin = g.principal(
	"admin",
	MigEmptyLaw,
	[],
	[],
	[${Arr.join(adminPrograms, ", ")}],
	[],
	[],
	[${Arr.join(adminPolicies, ", ")}],
	[],
	[]
)
${reviewerBlock}
export const mig_empty_law_app = g.loginRole("mig_empty_law_app", MigEmptyLaw, ${loginPrincipals}, 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/mig-empty-law.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const who = G.principal(T.mig_empty_law_app.roles.admin, {})
const layer = G.NodeDb.layer({
	login: T.mig_empty_law_app,
	deploymentId: "migrate-empty-law-gate",
	reach: {
		tag: "Socket",
		directory: process.env.PGHOST,
		port: Number(process.env.PGPORT),
		database: process.env.PGDATABASE
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const runOp = () => {
	if (req.op === "insertLeaves") {
		return G.write(T.insertLeaves, {
			leaves: req.leaves.map((l) => ({
				editionId: BigInt(l.editionId),
				leafId: BigInt(l.leafId),
				frameworkId: BigInt(l.frameworkId),
				code: l.code,
				score: l.score
			}))
		}, who)
	}
	if (req.op === "updateLeaves") {
		return G.write(T.updateLeaves, {
			leaves: req.leaves.map((l) => ({
				editionId: BigInt(l.editionId),
				leafId: BigInt(l.leafId),
				frameworkId: BigInt(l.frameworkId),
				code: l.code,
				score: l.score
			}))
		}, who)
	}
	if (req.op === "activateAndScope") {
		return G.write(T.activateAndScope, {
			activations: req.activations.map((a) => ({ editionId: BigInt(a.editionId) })),
			scopes: req.scopes.map((s) => ({ editionId: BigInt(s.editionId), frameworkId: BigInt(s.frameworkId) })),
			rulings: req.rulings.map((r) => ({ editionId: BigInt(r.editionId), leafId: BigInt(r.leafId) }))
		}, who)
	}
	if (req.op === "addNewChildren") {
		return G.write(T.addNewChildren, {
			children: req.children.map((c) => ({
				editionId: BigInt(c.editionId),
				childId: BigInt(c.childId),
				leafId: BigInt(c.leafId),
				priority: c.priority
			}))
		}, who)
	}
	throw new Error("unknown op " + req.op)
}

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true }))
} else {
	const e = r.failure
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, message: String(e.message ?? "") }))
}
`

const runCliOk = Effect.fn("runCliOk")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const ran = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(ran.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "\n")}`)
	return ran
})

const readFolderSql = Effect.fn("readFolderSql")(function* (dir: string, prefix: string) {
	const fs = yield* FileSystem.FileSystem
	const folders = yield* fs.readDirectory(`${dir}/migrations/${root}`)
	const folder = Option.getOrElse(Arr.findFirst(folders, Str.startsWith(prefix)), () =>
		assert.fail(`missing migration folder starting with ${prefix}: ${Arr.join(folders, ", ")}`)
	)
	const files = Arr.filter(
		yield* fs.readDirectory(`${dir}/migrations/${root}/${folder}`),
		Str.endsWith(".sql")
	)
	return yield* Effect.forEach(files, (f) =>
		fs.readFileString(`${dir}/migrations/${root}/${folder}/${f}`)
	)
})

const scenarioNames = [
	"s4-denial-with-policy-on-existing-table",
	"new-empty-child-inclusion-with-policy-on-existing-table",
	"multi-arm-mixed-empty-and-existing-not-elided",
	"existing-only-denial-not-elided",
	"ungrouped-count-denial-over-new-empty-table-not-elided",
	"data-step-populated-new-table-not-elided"
] as const

type Scenario = (typeof scenarioNames)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarioNames)))

export const vacuousLawElisionInMigrationDraft = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<Scenario>>,
	check:
		({ db, checkout }, c: Case<Scenario>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-emptylaw-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const script = runnerScript(checkoutRoot, dir)
					const call = (payload: unknown) =>
						Effect.map(
							node(dir, script, [JSON.stringify(payload)], member, database, asSuperuser),
							(ran) => {
								assert.equal(
									ran.status,
									0,
									`runner exited ${ran.status}: ${Arr.join(ran.lines, "\n")}`
								)
								return Arr.join(ran.lines, "\n")
							}
						)

					yield* fs.writeFileString(`${dir}/mig-empty-law.schema.ts`, schemaText("v1"))
					yield* runCliOk(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "v1"],
						member,
						database
					)
					yield* runCliOk(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCliOk(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					switch (scenario) {
						case "s4-denial-with-policy-on-existing-table": {
							yield* rows(
								member,
								database,
								`INSERT INTO "MigEmptyLaw"."LeafStandard" ("editionId", "leafId", "frameworkId", code, score) VALUES (1, 101, 10, 'ELA.1', 50), (1, 102, 10, 'ELA.2', 60)`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("s4-denial-with-policy")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_s4"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const allSql = Arr.join(sqls, "\n")
							assert.ok(
								Str.includes("CREATE POLICY")(allSql) && Str.includes('"LeafStandard"')(allSql),
								`v2 folder emits CREATE POLICY on existing LeafStandard: ${allSql}`
							)
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								0,
								`vacuous S4 denial emits 0 CheckLaw scans: ${Arr.join(checkLaws, "\n")}`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)

							const refused = yield* call({
								op: "activateAndScope",
								activations: [{ editionId: 1 }],
								scopes: [{ editionId: 1, frameworkId: 10 }],
								rulings: [{ editionId: 1, leafId: 101 }]
							})
							assert.ok(
								Str.includes('"ok":false')(refused) &&
									Str.includes("ActivatedAlphaEditionAllScopeLeavesRuled")(refused),
								`unruled scope leaf is refused with 23514 after migration: ${refused}`
							)

							const accepted = yield* call({
								op: "activateAndScope",
								activations: [{ editionId: 1 }],
								scopes: [{ editionId: 1, frameworkId: 10 }],
								rulings: [
									{ editionId: 1, leafId: 101 },
									{ editionId: 1, leafId: 102 }
								]
							})
							assert.ok(
								Str.includes('"ok":true')(accepted),
								`fully ruled activation commits: ${accepted}`
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "editionId" FROM "MigEmptyLaw"."AlphaActivation"`
								),
								["1"]
							)
							return
						}

						case "new-empty-child-inclusion-with-policy-on-existing-table": {
							yield* rows(
								member,
								database,
								`INSERT INTO "MigEmptyLaw"."LeafStandard" ("editionId", "leafId", "frameworkId", code, score) VALUES (1, 101, 10, 'ELA.1', 50)`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("empty-child-inclusion-with-policy")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_incl"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const allSql = Arr.join(sqls, "\n")
							assert.ok(
								Str.includes("CREATE POLICY")(allSql) && Str.includes('"LeafStandard"')(allSql),
								`v2 folder emits CREATE POLICY on existing LeafStandard: ${allSql}`
							)
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								0,
								`vacuous empty-child inclusion emits 0 CheckLaw scans: ${Arr.join(checkLaws, "\n")}`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)

							const refused = yield* call({
								op: "addNewChildren",
								children: [{ editionId: 1, childId: 1, leafId: 999, priority: 1 }]
							})
							assert.ok(
								Str.includes('"ok":false')(refused) && Str.includes("NewChildCodeInLeaf")(refused),
								`violating child insert refused after migration: ${refused}`
							)

							const accepted = yield* call({
								op: "addNewChildren",
								children: [{ editionId: 1, childId: 1, leafId: 101, priority: 1 }]
							})
							assert.ok(
								Str.includes('"ok":true')(accepted),
								`valid child insert commits: ${accepted}`
							)
							return
						}

						case "multi-arm-mixed-empty-and-existing-not-elided": {
							yield* rows(
								member,
								database,
								`INSERT INTO "MigEmptyLaw"."LeafStandard" ("editionId", "leafId", "frameworkId", code, score) VALUES (1, 101, 10, 'ELA.1', 200)`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("multi-arm-mixed-with-policy")
							)
							const gateRefused = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_mixed_pol"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								gateRefused.status !== 0 &&
									Str.includes("GZ0090")(Arr.join(gateRefused.lines, "\n")),
								`multi-arm denial with uncovered existing arm + CREATE POLICY must still fail GZ0090: ${Arr.join(gateRefused.lines, "\n")}`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("multi-arm-mixed")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_mixed"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								1,
								`multi-arm denial with uncovered existing arm keeps CheckLaw: ${Arr.join(checkLaws, "\n")}`
							)
							assert.ok(
								Str.includes("MixedArmViolation")(checkLaws[0] ?? ""),
								`CheckLaw names MixedArmViolation: ${checkLaws[0] ?? ""}`
							)

							const refusedApply = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refusedApply.status !== 0 &&
									Str.includes("23514")(Arr.join(refusedApply.lines, "\n")) &&
									Str.includes("MixedArmViolation")(Arr.join(refusedApply.lines, "\n")),
								`migration refuses dirty arm-2 row with 23514: ${Arr.join(refusedApply.lines, "\n")}`
							)

							yield* rows(
								member,
								database,
								`UPDATE "MigEmptyLaw"."LeafStandard" SET score = 50 WHERE "editionId" = 1 AND "leafId" = 101`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							return
						}

						case "existing-only-denial-not-elided": {
							yield* rows(
								member,
								database,
								`INSERT INTO "MigEmptyLaw"."LeafStandard" ("editionId", "leafId", "frameworkId", code, score) VALUES (1, 101, 10, 'ELA.1', 200)`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("existing-only-denial")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_existing"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								1,
								`existing-only denial keeps CheckLaw: ${Arr.join(checkLaws, "\n")}`
							)

							const refusedApply = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refusedApply.status !== 0 &&
									Str.includes("23514")(Arr.join(refusedApply.lines, "\n")) &&
									Str.includes("LeafScoreTooHigh")(Arr.join(refusedApply.lines, "\n")),
								`migration refuses dirty existing row with 23514: ${Arr.join(refusedApply.lines, "\n")}`
							)

							yield* rows(
								member,
								database,
								`UPDATE "MigEmptyLaw"."LeafStandard" SET score = 50 WHERE "editionId" = 1 AND "leafId" = 101`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							return
						}

						case "ungrouped-count-denial-over-new-empty-table-not-elided": {
							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("ungrouped-count-denial")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_ungrouped"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								1,
								`ungrouped COUNT(*) denial over CreatedEmpty table MUST keep CheckLaw: ${Arr.join(checkLaws, "\n")}`
							)
							assert.ok(
								Str.includes("NeedsActivationRow")(checkLaws[0] ?? ""),
								`CheckLaw names NeedsActivationRow: ${checkLaws[0] ?? ""}`
							)

							const refusedApply = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refusedApply.status !== 0 &&
									Str.includes("23514")(Arr.join(refusedApply.lines, "\n")) &&
									Str.includes("NeedsActivationRow")(Arr.join(refusedApply.lines, "\n")),
								`ungrouped COUNT(*) = 0 over empty new table refuses migration with 23514: ${Arr.join(refusedApply.lines, "\n")}`
							)
							return
						}

						case "data-step-populated-new-table-not-elided": {
							yield* rows(
								member,
								database,
								`INSERT INTO "MigEmptyLaw"."LeafStandard" ("editionId", "leafId", "frameworkId", code, score) VALUES (1, 101, 10, 'ELA.1', 50)`
							)

							yield* fs.writeFileString(
								`${dir}/mig-empty-law.schema.ts`,
								schemaText("s4-denial-no-policy")
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)
							yield* fs.writeFileString(
								`${dir}/seed-activation.step.ts`,
								Arr.join(
									[
										`import { principal } from "@bjornpagen/grizzle/run"`,
										`import { activateAndScope, mig_empty_law_app } from "./mig-empty-law.schema.g.js"`,
										`export default {`,
										`	program: activateAndScope,`,
										`	principal: principal(mig_empty_law_app.roles.admin, {}),`,
										`	input: {`,
										`		activations: [{ editionId: 1n }],`,
										`		scopes: [{ editionId: 1n, frameworkId: 10n }],`,
										`		rulings: [{ editionId: 1n, leafId: 101n }]`,
										`	}`,
										`}`
									],
									"\n"
								)
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								[
									"migrate",
									"new",
									"grizzle.config.ts",
									"v2_step",
									"--step",
									`${root}=seed-activation.step.ts`
								],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const checkLaws = Arr.filter(sqls, Str.startsWith("DO "))
							assert.equal(
								checkLaws.length,
								1,
								`new table populated by --step CallProgram is NOT CreatedEmpty and MUST keep CheckLaw: ${Arr.join(checkLaws, "\n")}`
							)
							assert.ok(
								Str.includes("ActivatedAlphaEditionAllScopeLeavesRuled")(checkLaws[0] ?? ""),
								`CheckLaw names ActivatedAlphaEditionAllScopeLeavesRuled: ${checkLaws[0] ?? ""}`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT "editionId" FROM "MigEmptyLaw"."AlphaActivation"`
								),
								["1"]
							)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Lower.LawCheck.relVacuity and Migrate.Draft.newLaws over CreatedEmpty tables on stock PostgreSQL 19"
	},
	box: "incremental migrations adding vacuous and non-vacuous denials/inclusions alongside CREATE POLICY on existing LeafStandard",
	kept: [],
	kills: []
})
