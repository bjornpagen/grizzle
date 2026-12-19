/**
 * Live PostgreSQL 19 end-to-end verification of `Grizzle.Migrate.Draft` separating traffic-stopping catalog DDL on
 * existing relations (`CREATE POLICY`, `ENABLE ROW LEVEL SECURITY`, `DROP CONSTRAINT`, `DROP POLICY`, etc.) from
 * row-touching statements (`CheckLaw`, `CallProgram`) across `-- grizzle: new-transaction` boundaries:
 *
 * 1. `clean-existing-rows-with-new-policy`:
 *    - `v1`: populated existing `Item` + `Tag` (no law yet, single principal `admin`).
 *    - `v2`: adds a non-vacuous `g.denialConstraint` (`ItemTagScoreValid`) over existing populated `Item` + `Tag` AND
 *      adds a new principal `auditor` gaining `CREATE POLICY` (`AccessExclusiveLock`, `FirstStop`) on BOTH existing
 *      `Item` and `Tag` in the SAME migration folder.
 *    - Verifies `grizzle migrate new` succeeds (zero `GZ0090 StopsTrafficWhileTouchingRows`), emits `CheckLaw` before
 *      `-- grizzle: new-transaction` and `CREATE POLICY` after it, applies cleanly on PG19, is idempotent on re-run,
 *      serves `auditor` queries/writes under its new policies, and enforces `ItemTagScoreValid` (`23514`).
 * 2. `violating-existing-rows-refused-and-repaired`:
 *    - Same `v1 -> v2` folder applied against a populated database containing a pre-existing row violating
 *      `ItemTagScoreValid`: TX 1 (`CheckLaw`) refuses with `23514` and rolls back cleanly leaving `generation` at 1
 *      and zero `auditor` policies in `pg_policies`. After repairing the row, re-running `grizzle migrate` commits
 *      cleanly, advances `generation` to 2, installs `auditor` policies, and enforces `ItemTagScoreValid`.
 * 3. `drop-check-and-new-law-with-policy`:
 *    - `v1`: `Item` carries plain table `CHECK` `ItemWeightPositive`.
 *    - `v2`: drops `ItemWeightPositive` (`ALTER TABLE ... DROP CONSTRAINT`, `FirstStop`) AND adds `ItemTagScoreValid`
 *      (`CheckLaw`, `FirstTouch`) + `auditor` `CREATE POLICY` (`FirstStop`) in the same migration folder.
 *    - Verifies `migrate new` succeeds with `-- grizzle: new-transaction` separating `CheckLaw` from `CREATE POLICY`
 *      and `DROP CONSTRAINT`, refuses dirty data (`23514`) while leaving `ItemWeightPositive` intact, and once
 *      repaired drops `ItemWeightPositive` and enforces `ItemTagScoreValid`.
 * 4. `data-step-with-new-policy-and-law`:
 *    - `v1`: populated `Item` + `Tag` containing a row with `score = -5` (violating upcoming `ItemTagScoreValid`).
 *    - `v2`: adds a new principal `migrator` with write program `fixItemScore` gaining `CREATE POLICY` on existing
 *      `Item`, adds `ItemTagScoreValid`, and passes `--step RlsChkSplit=fix-item.step.ts` invoking `fixItemScore` as
 *      `migrator` to repair `score = 50` in the SAME migration folder.
 *    - Verifies `migrate new --step` succeeds, places `CREATE POLICY` in TX 1 BEFORE `-- grizzle: new-transaction`
 *      followed by `CallProgram` + `CheckLaw` in TX 2, applies cleanly on PG19 (proving `migrator`'s new RLS policy
 *      is active before `CallProgram` executes and `CheckLaw` verifies the updated row).
 *
 * Oracle: `Grizzle.Migrate.Draft`, `Grizzle.Migrate.Gate`, `pg_policies`, `pg_constraint`,
 * `__grizzle__RlsChkSplit.generation`, and live PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the RLS + CheckLaw transaction split test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-rls-checklaw-split",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "RlsChkSplit"
const internals = `"__grizzle__${root}"`

const configText = (
	retireZero: boolean
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["rls-chk-split.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: [${retireZero ? `{ root: "${root}", ordinal: 0 }` : ""}]
} satisfies gConfig.Config
`

interface SchemaOpts {
	readonly withWeightCheck: boolean
	readonly withDenialLaw: boolean
	readonly withAuditor: boolean
	readonly withMigrator: boolean
}

const schemaText = (opts: SchemaOpts): string => {
	const constraints = Arr.filter(
		[
			"ItemUnit",
			opts.withWeightCheck
				? `g.tupleConstraint("ItemWeightPositive", g.hidden, Item, (i) => g.ge(i.weight, 1n))`
				: "",
			opts.withDenialLaw
				? `g.denialConstraint("ItemTagScoreValid", g.hidden, (r) => {
			const { i, t } = r.vars({ i: Item, t: Tag })
			return r
				.atom(Item, { groupId: i.groupId, itemId: i.itemId, score: i.score })
				.atom(Tag, { groupId: i.groupId, itemId: i.itemId, label: t.label })
				.select(g.lt(i.score, g.int4.of(0n)))
				.project({ groupId: i.groupId, itemId: i.itemId })
		})`
				: ""
		],
		Str.isNonEmpty
	)

	const auditorBlock = opts.withAuditor
		? `
export const taggedItems = g
	.query("taggedItems", RlsChkSplit)
	.params({ groupId: g.int8 })
	.rule((r, p) => {
		const { i, t } = r.vars({ i: Item, t: Tag })
		return r
			.atom(Item, { groupId: p.groupId, itemId: i.itemId, score: i.score })
			.atom(Tag, { groupId: p.groupId, itemId: i.itemId, label: t.label })
			.project({ itemId: i.itemId, score: i.score, label: t.label })
	})

export const auditorAddTags = g.updateProgram(
	"auditorAddTags",
	RlsChkSplit,
	g.call,
	g
		.transition(RlsChkSplit)
		.params({ tags: g.tuplesOf(Tag) })
		.changes((u, p) => [u.insert(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const auditor = g.principal(
	"auditor",
	RlsChkSplit,
	[],
	[taggedItems],
	[auditorAddTags],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
`
		: ""

	const migratorBlock = opts.withMigrator
		? `
export const fixItemScore = g.updateProgram(
	"fixItemScore",
	RlsChkSplit,
	g.call,
	g
		.transition(RlsChkSplit)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.update(Item, p.items)]),
	[],
	[],
	() => []
)

export const migrator = g.principal(
	"migrator",
	RlsChkSplit,
	[],
	[],
	[fixItemScore],
	[],
	[],
	[g.policy(Item, g.allTuples)],
	[],
	[]
)
`
		: ""

	const loginPrincipals = Arr.filter(
		["admin", opts.withAuditor ? "auditor" : "", opts.withMigrator ? "migrator" : ""],
		Str.isNonEmpty
	)

	return `import * as g from "@bjornpagen/grizzle/schema"

const ItemUnit = g.lockGroup("ItemUnit", { groupId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const Item = g.mutable(
	ItemUnit,
	"Item",
	{
		groupId: g.int8,
		itemId: g.int8,
		score: g.int4,
		weight: g.int8
	},
	(i) => [i.groupId, i.itemId]
)

export const Tag = g.relationUnder(
	ItemUnit,
	"Tag",
	{
		groupId: g.int8,
		itemId: g.int8,
		label: g.str.bytes(40)
	},
	(t) => [t.groupId, t.itemId]
)

export const RlsChkSplit = g.schema(
	"RlsChkSplit",
	[Item, Tag],
	[${Arr.join(constraints, ",\n\t\t")}]
)

export const addItems = g.updateProgram(
	"addItems",
	RlsChkSplit,
	g.call,
	g
		.transition(RlsChkSplit)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

export const addTags = g.updateProgram(
	"addTags",
	RlsChkSplit,
	g.call,
	g
		.transition(RlsChkSplit)
		.params({ tags: g.tuplesOf(Tag) })
		.changes((u, p) => [u.insert(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const admin = g.principal(
	"admin",
	RlsChkSplit,
	[],
	[],
	[addItems, addTags],
	[],
	[],
	[g.policy(Item, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)
${auditorBlock}${migratorBlock}
export const rls_chk_split_app = g.loginRole("rls_chk_split_app", RlsChkSplit, [${Arr.join(loginPrincipals, ", ")}], 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/rls-chk-split.schema.g.js"

const req = JSON.parse(process.argv[process.argv.length - 1])
const adminWho = G.principal(T.rls_chk_split_app.roles.admin, {})
const layer = G.NodeDb.layer({
	login: T.rls_chk_split_app,
	deploymentId: "rls-chk-split-test",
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
	if (req.op === "addItems") {
		return G.write(T.addItems, {
			items: req.items.map((i) => ({
				groupId: BigInt(i.groupId),
				itemId: BigInt(i.itemId),
				score: i.score,
				weight: BigInt(i.weight)
			}))
		}, adminWho)
	}
	if (req.op === "auditorRead") {
		const auditorWho = G.principal(T.rls_chk_split_app.roles.auditor, {})
		return G.read(T.taggedItems, { groupId: BigInt(req.groupId) }, auditorWho)
	}
	if (req.op === "auditorAddTags") {
		const auditorWho = G.principal(T.rls_chk_split_app.roles.auditor, {})
		return G.write(T.auditorAddTags, {
			tags: req.tags.map((t) => ({
				groupId: BigInt(t.groupId),
				itemId: BigInt(t.itemId),
				label: t.label
			}))
		}, auditorWho)
	}
	throw new Error("unknown op " + req.op)
}

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true, value: r.success }, (_, v) => (typeof v === "bigint" ? v.toString() : v)))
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
	const files = Arr.sort(
		Arr.filter(
			yield* fs.readDirectory(`${dir}/migrations/${root}/${folder}`),
			Str.endsWith(".sql")
		),
		Order.String
	)
	return yield* Effect.forEach(files, (f) =>
		fs.readFileString(`${dir}/migrations/${root}/${folder}/${f}`)
	)
})

const appearsBefore = (haystack: string, first: string, second: string): boolean => {
	const a = Str.indexOf(first)(haystack)
	const b = Str.indexOf(second)(haystack)
	return Option.isSome(a) && Option.isSome(b) && a.value < b.value
}

const scenarioNames = [
	"clean-existing-rows-with-new-policy",
	"violating-existing-rows-refused-and-repaired",
	"drop-check-and-new-law-with-policy",
	"data-step-with-new-policy-and-law"
] as const

type Scenario = (typeof scenarioNames)[number]

const scenarioBox = finite<Scenario>((source) => source.draw(element(scenarioNames)))

export const rlsAndCheckLawSplitOnPg19 = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-rlschk-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(false))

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

					const generations = () =>
						rows(member, database, `SELECT count(*)::text FROM ${internals}.generation`)

					const auditorPolicies = () =>
						rows(
							member,
							database,
							`SELECT tablename || ':' || policyname FROM pg_catalog.pg_policies WHERE schemaname = '${root}' AND policyname LIKE '%auditor%' ORDER BY tablename, policyname`
						)

					const v1Opts: SchemaOpts = {
						withWeightCheck: scenario === "drop-check-and-new-law-with-policy",
						withDenialLaw: false,
						withAuditor: false,
						withMigrator: false
					}
					yield* fs.writeFileString(`${dir}/rls-chk-split.schema.ts`, schemaText(v1Opts))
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
						case "clean-existing-rows-with-new-policy": {
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Item" ("groupId", "itemId", score, weight) VALUES (1, 10, 42, 5), (1, 11, 0, 3)`
							)
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Tag" ("groupId", "itemId", label) VALUES (1, 10, 'alpha')`
							)

							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
							yield* fs.writeFileString(
								`${dir}/rls-chk-split.schema.ts`,
								schemaText({
									withWeightCheck: false,
									withDenialLaw: true,
									withAuditor: true,
									withMigrator: false
								})
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_rls_law"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const allSql = Arr.join(sqls, "\n")
							assert.ok(
								appearsBefore(allSql, "ItemTagScoreValid", "-- grizzle: new-transaction\n") &&
									appearsBefore(allSql, "-- grizzle: new-transaction\n", "CREATE POLICY"),
								`CheckLaw must precede -- grizzle: new-transaction and CREATE POLICY must follow it:\n${allSql}`
							)
							assert.ok(
								Str.includes(`ON "${root}"."Item"`)(allSql) &&
									Str.includes(`ON "${root}"."Tag"`)(allSql),
								`v2 folder creates policies on both existing Item and existing Tag:\n${allSql}`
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
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							assert.deepEqual(yield* generations(), ["2"])
							assert.ok((yield* auditorPolicies()).length >= 2, "auditor policies installed")

							const readOut = yield* call({ op: "auditorRead", groupId: 1 })
							assert.ok(
								Str.includes('"ok":true')(readOut) && Str.includes('"label":"alpha"')(readOut),
								`auditor reads through its new RLS policies: ${readOut}`
							)

							const badItem = yield* call({
								op: "addItems",
								items: [{ groupId: 1, itemId: 12, score: -1, weight: 2 }]
							})
							assert.ok(Str.includes('"ok":true')(badItem), "untagged negative score item inserts")

							const refusedTag = yield* call({
								op: "auditorAddTags",
								tags: [{ groupId: 1, itemId: 12, label: "blocked" }]
							})
							assert.ok(
								Str.includes('"ok":false')(refusedTag) &&
									Str.includes("ItemTagScoreValid")(refusedTag),
								`auditor tag violating ItemTagScoreValid is refused with 23514: ${refusedTag}`
							)

							const okTag = yield* call({
								op: "auditorAddTags",
								tags: [{ groupId: 1, itemId: 11, label: "valid" }]
							})
							assert.ok(
								Str.includes('"ok":true')(okTag),
								`auditor tag satisfying ItemTagScoreValid commits: ${okTag}`
							)
							return
						}

						case "violating-existing-rows-refused-and-repaired": {
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Item" ("groupId", "itemId", score, weight) VALUES (1, 10, -7, 5)`
							)
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Tag" ("groupId", "itemId", label) VALUES (1, 10, 'dirty')`
							)

							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
							yield* fs.writeFileString(
								`${dir}/rls-chk-split.schema.ts`,
								schemaText({
									withWeightCheck: false,
									withDenialLaw: true,
									withAuditor: true,
									withMigrator: false
								})
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_dirty"],
								member,
								database
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)

							const refused = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refused.status !== 0 &&
									Str.includes("23514")(Arr.join(refused.lines, "\n")) &&
									Str.includes("ItemTagScoreValid")(Arr.join(refused.lines, "\n")),
								`violating existing row refuses migration with 23514 ItemTagScoreValid: ${Arr.join(refused.lines, "\n")}`
							)
							assert.deepEqual(
								yield* generations(),
								["1"],
								"failed CheckLaw leaves generation at 1"
							)
							assert.deepEqual(
								yield* auditorPolicies(),
								[],
								"failed CheckLaw in TX 1 rolls back cleanly before any CREATE POLICY in TX 2"
							)

							yield* rows(
								member,
								database,
								`UPDATE "${root}"."Item" SET score = 15 WHERE "groupId" = 1 AND "itemId" = 10`
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							assert.deepEqual(yield* generations(), ["2"])
							assert.ok(
								(yield* auditorPolicies()).length >= 2,
								"auditor policies stand after repair"
							)
							return
						}

						case "drop-check-and-new-law-with-policy": {
							const checkExists = () =>
								rows(
									member,
									database,
									`SELECT c.conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = '${root}' AND r.relname = 'Item' AND c.conname = 'ItemWeightPositive'`
								)
							assert.deepEqual(yield* checkExists(), ["ItemWeightPositive"])

							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Item" ("groupId", "itemId", score, weight) VALUES (1, 20, -3, 10)`
							)
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Tag" ("groupId", "itemId", label) VALUES (1, 20, 'needs_fix')`
							)

							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
							yield* fs.writeFileString(
								`${dir}/rls-chk-split.schema.ts`,
								schemaText({
									withWeightCheck: false,
									withDenialLaw: true,
									withAuditor: true,
									withMigrator: false
								})
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "new", "grizzle.config.ts", "v2_dropck_rls_law"],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const allSql = Arr.join(sqls, "\n")
							assert.ok(
								appearsBefore(allSql, "ItemTagScoreValid", "-- grizzle: new-transaction\n") &&
									appearsBefore(allSql, "-- grizzle: new-transaction\n", "CREATE POLICY") &&
									appearsBefore(
										allSql,
										"-- grizzle: new-transaction\n",
										`ALTER TABLE "${root}"."Item" DROP CONSTRAINT "ItemWeightPositive"`
									),
								`CheckLaw precedes -- grizzle: new-transaction, followed by CREATE POLICY and DROP CONSTRAINT:\n${allSql}`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)
							const refused = yield* grizzle(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								asSuperuser
							)
							assert.ok(
								refused.status !== 0 &&
									Str.includes("23514")(Arr.join(refused.lines, "\n")) &&
									Str.includes("ItemTagScoreValid")(Arr.join(refused.lines, "\n")),
								`dirty row fails CheckLaw before DROP CONSTRAINT runs: ${Arr.join(refused.lines, "\n")}`
							)
							assert.deepEqual(
								yield* checkExists(),
								["ItemWeightPositive"],
								"table CHECK remains intact while TX 1 fails"
							)

							yield* rows(
								member,
								database,
								`UPDATE "${root}"."Item" SET score = 10 WHERE "groupId" = 1 AND "itemId" = 20`
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							assert.deepEqual(yield* generations(), ["2"])
							assert.deepEqual(yield* checkExists(), [], "ItemWeightPositive CHECK dropped in TX 2")
							return
						}

						case "data-step-with-new-policy-and-law": {
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Item" ("groupId", "itemId", score, weight) VALUES (1, 30, -5, 1)`
							)
							yield* rows(
								member,
								database,
								`INSERT INTO "${root}"."Tag" ("groupId", "itemId", label) VALUES (1, 30, 'backfill')`
							)

							yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(true))
							yield* fs.writeFileString(
								`${dir}/rls-chk-split.schema.ts`,
								schemaText({
									withWeightCheck: false,
									withDenialLaw: true,
									withAuditor: false,
									withMigrator: true
								})
							)
							yield* runCliOk(
								checkoutRoot,
								dir,
								["generate", "grizzle.config.ts"],
								member,
								database
							)
							yield* fs.writeFileString(
								`${dir}/fix-item.step.ts`,
								Arr.join(
									[
										`import { principal } from "@bjornpagen/grizzle/run"`,
										`import { fixItemScore, rls_chk_split_app } from "./rls-chk-split.schema.g.js"`,
										`export default {`,
										`	program: fixItemScore,`,
										`	principal: principal(rls_chk_split_app.roles.migrator, {}),`,
										`	input: {`,
										`		items: [{ groupId: 1n, itemId: 30n, score: 50, weight: 1n }]`,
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
									"v2_step_rls_law",
									"--step",
									`${root}=fix-item.step.ts`
								],
								member,
								database
							)
							const sqls = yield* readFolderSql(dir, "2_")
							const allSql = Arr.join(sqls, "\n")
							const lawFileIdx = Arr.findFirstIndex(
								sqls,
								(s) => Str.startsWith("DO ")(s) && Str.includes("ItemTagScoreValid")(s)
							)
							const callFileIdx = Arr.findFirstIndex(sqls, Str.includes("SET LOCAL ROLE"))
							const policyFileIdx = Arr.findFirstIndex(sqls, Str.includes("CREATE POLICY"))
							assert.ok(
								appearsBefore(allSql, "CREATE POLICY", "-- grizzle: new-transaction\n") &&
									appearsBefore(allSql, "-- grizzle: new-transaction\n", "SET LOCAL ROLE") &&
									Option.isSome(policyFileIdx) &&
									Option.isSome(callFileIdx) &&
									Option.isSome(lawFileIdx) &&
									policyFileIdx.value < callFileIdx.value &&
									callFileIdx.value < lawFileIdx.value,
								`CREATE POLICY must run in TX 1 before -- grizzle: new-transaction, followed by CallProgram and CheckLaw in TX 2:\n${allSql}`
							)

							yield* runCliOk(
								checkoutRoot,
								dir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database
							)
							assert.deepEqual(yield* generations(), ["2"])
							assert.deepEqual(
								yield* rows(
									member,
									database,
									`SELECT score::text FROM "${root}"."Item" WHERE "groupId" = 1 AND "itemId" = 30`
								),
								["50"],
								"migrator CallProgram ran under its newly created RLS policy and repaired score before CheckLaw"
							)
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Grizzle.Migrate.Draft online transaction boundaries (CheckLaw / CallProgram vs CREATE POLICY / DROP CONSTRAINT) on stock PostgreSQL 19"
	},
	box: "populated existing tables adding non-vacuous CheckLaw alongside CREATE POLICY, DROP CONSTRAINT, and CallProgram across -- grizzle: new-transaction",
	kept: [],
	kills: []
})
