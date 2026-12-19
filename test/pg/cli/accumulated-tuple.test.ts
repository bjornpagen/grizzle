/**
 * Base-table `g.tupleConstraint` laws reading `g.accumulated` columns (directly or through a computed column that
 * depends on an accumulated column), verified against the compiled engine and stock PostgreSQL 19:
 *
 * 1. `accumulatedTupleNeverEmitsConstantCheck` exhausts combinations of accumulated tuple laws (non-empty count,
 *    sum-to-100 fold, multi-accumulator inequality, mixed non-accumulated + accumulated predicate, and computed
 *    column over an accumulated column) beside a plain non-accumulated tuple law on the same table, across
 *    save-with-members, append-members, remove-members, and owner-update programs:
 *    - the owner's `CREATE TABLE` NEVER emits a PostgreSQL table `CHECK` for any accumulated (or
 *      computed-over-accumulated) tuple constraint, while the plain non-accumulated tuple constraint on the same
 *      table STILL emits its PostgreSQL table `CHECK`;
 *    - NO write function emits a pre-INSERT constant check over accumulator start values (`WHERE NOT 0::` /
 *      `WHERE NOT (0::`);
 *    - every write inserting the owner, updating a depended-on column, or advancing/removing a depended-on
 *      accumulator emits a PK-keyed commit-time judge probe raising `23514` under the exact constraint name after
 *      all `INSERT`s, `UPDATE`s, and accumulator advances.
 * 2. `accumulatedTupleEnforcedAtCommitOnPg19` installs the generated schema on stock PostgreSQL 19, executes the
 *    generated write functions across valid and invalid inputs (including Blueprint's `saveBlueprint` shape where
 *    start value `0` fails `itemCount >= 1`, `weightTotal = 100`, and `doubleItems >= 2`, plus subsequent member
 *    appends, member removals, and mutable owner column updates), verifies exact `23514` refusal names and PK
 *    keys with full rollback on violation, and verifies migration `LawCheck` rejects populated invalid rows when
 *    adding an accumulated tuple law and admits them once repaired.
 *
 * Oracle: Check.Catalogue (`RTuple` vs `RAccumulatedTuple` by construction), Analysis.Catalogue (`AccumulatedTupleProbe`),
 * Plan.Catalogue (`accumulatedTupleProbes`), Lower.LawCheck (`accumulatedTupleCheckOf`), and PostgreSQL 19 execution.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import {
	asSuperuser,
	client,
	dropRoles,
	grizzle,
	node,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the accumulated tuple constraint test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "accumulated-tuple",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Ledger"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["ledger.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface SchemaVariant {
	readonly withComputedLaw: boolean
	readonly withWeightsLaw: boolean
	readonly withSittingInequality: boolean
	readonly withDeleteProgram: boolean
	readonly withUpdateProgram: boolean
}

const ledgerSchema = (v: SchemaVariant): string => {
	const constraints = Arr.filter(
		[
			"ownerItems",
			"ownerWeights",
			"ownerCuts",
			"ownerServed",
			"ownerGraded",
			`g.tupleConstraint("CapPositive", g.hidden, Owner, (o) => g.ge(o.cap, 1n))`,
			`g.tupleConstraint("HasItem", g.hidden, Owner, (o) => g.ge(o.itemCount, 1n))`,
			v.withWeightsLaw
				? `g.tupleConstraint("WeightsSumTo100", g.hidden, Owner, (o) => g.eq(o.weightTotal, 100n))`
				: "",
			`g.tupleConstraint("ModeRequiresCut", g.hidden, Owner, (o) => g.or(g.ne(o.mode, 1n), g.eq(o.cutCount, 1n)))`,
			v.withSittingInequality
				? `g.tupleConstraint("GradedWithinServed", g.hidden, Owner, (o) => g.le(o.gradedCount, o.servedCount))`
				: "",
			v.withComputedLaw
				? `g.tupleConstraint("ComputedHasServed", g.hidden, Owner, (o) => g.eq(o.hasServedFlag, true))`
				: ""
		],
		Str.isNonEmpty
	)

	const programs = Arr.filter(
		[
			"saveOwner",
			"addItems",
			v.withDeleteProgram ? "removeCut" : "",
			v.withUpdateProgram ? "setMode" : ""
		],
		Str.isNonEmpty
	)

	return `import * as g from "@bjornpagen/grizzle/schema"

const OwnerKey = g.lockGroup("OwnerKey", { owner: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const Owner = g.mutable(
	OwnerKey,
	"Owner",
	g.withComputed(
		{
			owner: g.int8,
			cap: g.int8,
			mode: g.int4,
			itemCount: g.accumulated(g.natural, g.Monoid.count),
			weightTotal: g.accumulated(g.int4, g.Monoid.sum),
			cutCount: g.accumulated(g.natural, g.Monoid.count),
			servedCount: g.accumulated(g.natural, g.Monoid.count),
			gradedCount: g.accumulated(g.natural, g.Monoid.count)
		},
		(o) => ({
			hasServedFlag: g.computed(g.bool, g.ge(o.servedCount, 1n))
		})
	),
	(o) => [o.owner]
)

export const Item = g.relationUnder(
	OwnerKey,
	"Item",
	{ owner: g.int8, item: g.int8, weight: g.int4 },
	(i) => [i.owner, i.item]
)

export const Cut = g.mutable(
	OwnerKey,
	"Cut",
	{ owner: g.int8, cut: g.int8 },
	(c) => [c.owner, c.cut]
)

export const Served = g.relationUnder(
	OwnerKey,
	"Served",
	{ owner: g.int8, seq: g.int8 },
	(s) => [s.owner, s.seq]
)

export const Graded = g.relationUnder(
	OwnerKey,
	"Graded",
	{ owner: g.int8, seq: g.int8 },
	(s) => [s.owner, s.seq]
)

const ownerItems = g.counted(
	"ownerItems",
	g.hidden,
	g.on(Item, (i) => [i.owner]),
	g.slots(Owner, (o) => o.itemCount)
)

const ownerWeights = g.fold(
	"ownerWeights",
	g.hidden,
	ownerItems,
	g.Monoid.sum,
	(i) => g.valueStep(i.weight, g.notRunning),
	(o) => o.weightTotal
)

const ownerCuts = g.counted(
	"ownerCuts",
	g.hidden,
	g.on(Cut, (c) => [c.owner]),
	g.slots(Owner, (o) => o.cutCount)
)

const ownerServed = g.counted(
	"ownerServed",
	g.hidden,
	g.on(Served, (s) => [s.owner]),
	g.slots(Owner, (o) => o.servedCount)
)

const ownerGraded = g.counted(
	"ownerGraded",
	g.hidden,
	g.on(Graded, (s) => [s.owner]),
	g.slots(Owner, (o) => o.gradedCount)
)

export const Ledger = g.schema(
	"Ledger",
	[Owner, Item, Cut, Served, Graded],
	[
		OwnerKey,
		${Arr.join(constraints, ",\n\t\t")}
	]
)

export const saveOwner = g.updateProgram(
	"saveOwner",
	Ledger,
	g.call,
	g
		.transition(Ledger)
		.params({
			owners: g.tuplesOf(Owner),
			items: g.tuplesOf(Item),
			cuts: g.tuplesOf(Cut),
			served: g.tuplesOf(Served),
			graded: g.tuplesOf(Graded)
		})
		.changes((u, p) => [
			u.insert(Owner, p.owners),
			u.insert(Item, p.items),
			u.insert(Cut, p.cuts),
			u.insert(Served, p.served),
			u.insert(Graded, p.graded)
		]),
	[],
	[],
	() => []
)

export const addItems = g.updateProgram(
	"addItems",
	Ledger,
	g.call,
	g
		.transition(Ledger)
		.params({ items: g.tuplesOf(Item) })
		.changes((u, p) => [u.insert(Item, p.items)]),
	[],
	[],
	() => []
)

${
	v.withDeleteProgram
		? `export const removeCut = g.updateProgram(
	"removeCut",
	Ledger,
	g.call,
	g
		.transition(Ledger)
		.params({ cuts: g.keysOf(Cut) })
		.changes((u, p) => [u.delete(Cut, p.cuts)]),
	[],
	[],
	() => []
)`
		: ""
}

${
	v.withUpdateProgram
		? `export const setMode = g.updateProgram(
	"setMode",
	Ledger,
	g.call,
	g
		.transition(Ledger)
		.params({ owners: g.tuplesOf(Owner) })
		.changes((u, p) => [u.update(Owner, p.owners)]),
	[],
	[],
	() => []
)`
		: ""
}

export const writer = g.principal(
	"writer",
	Ledger,
	[],
	[],
	[${Arr.join(programs, ", ")}],
	[],
	[],
	[
		g.policy(Owner, g.allTuples),
		g.policy(Item, g.allTuples),
		g.policy(Cut, g.allTuples),
		g.policy(Served, g.allTuples),
		g.policy(Graded, g.allTuples)
	],
	[],
	[]
)

export const ledger_app = g.loginRole("ledger_app", Ledger, [writer], 4, 10_000)
`
}

const sqlFilesIn = Effect.fn("sqlFilesIn")(function* (folder: string) {
	const fs = yield* FileSystem.FileSystem
	const entries = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folder), Str.endsWith(".sql")),
		Order.String
	)
	return yield* Effect.forEach(entries, (name) =>
		Effect.map(fs.readFileString(`${folder}/${name}`), (sql) => ({ name, sql }))
	)
})

const runCli = Effect.fn("runCli")(function* (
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

type LoweringSituation = "plain-and-accumulated" | "computed-over-accumulated" | "with-mutations"

const variantBox = finite<SchemaVariant>((source) => {
	const withComputedLaw = source.draw(boolean)
	const withSittingInequality = source.draw(boolean)
	const withMutations = source.draw(boolean)
	return {
		withComputedLaw,
		withWeightsLaw: true,
		withSittingInequality,
		withDeleteProgram: withMutations,
		withUpdateProgram: withMutations
	}
})

export const accumulatedTupleNeverEmitsConstantCheck = property.exhaust(variantBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [
		"plain-and-accumulated",
		"computed-over-accumulated",
		"with-mutations"
	] satisfies ReadonlyArray<Reached<LoweringSituation>>,
	check:
		({ db, checkout }, c: Case<LoweringSituation>) =>
		(variant) =>
			Effect.scoped(
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-acc-tuple-sql-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
					yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(variant))

					c.note("plain-and-accumulated")
					if (variant.withComputedLaw) {
						c.note("computed-over-accumulated")
					}
					if (variant.withUpdateProgram) {
						c.note("with-mutations")
					}

					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						member,
						database
					)
					const files = yield* sqlFilesIn(`${dir}/migrations/${root}/1_init`)

					const ownerTable = Arr.findFirst(files, (f) =>
						Str.includes('CREATE TABLE "Ledger"."Owner"')(f.sql)
					)
					assert.equal(ownerTable._tag, "Some", "Owner CREATE TABLE emitted")
					if (ownerTable._tag === "Some") {
						assert.ok(
							Str.includes('CONSTRAINT "CapPositive" CHECK')(ownerTable.value.sql),
							"non-accumulated CapPositive stays a PostgreSQL table CHECK"
						)
						for (const name of [
							"HasItem",
							"WeightsSumTo100",
							"ModeRequiresCut",
							"GradedWithinServed",
							"ComputedHasServed"
						]) {
							assert.ok(
								!Str.includes(`CONSTRAINT "${name}" CHECK`)(ownerTable.value.sql),
								`accumulated tuple constraint ${name} must NEVER emit a table CHECK`
							)
						}
					}

					const writeFns = Arr.filter(files, (f) =>
						Str.includes(`CREATE FUNCTION "__grizzle__${root}".w__`)(f.sql)
					)
					assert.ok(writeFns.length >= 2, "write functions emitted")
					for (const fn of writeFns) {
						assert.ok(
							!Str.includes("WHERE NOT 0::")(fn.sql) && !Str.includes("WHERE NOT (0::")(fn.sql),
							`write function ${fn.name} must NEVER emit a pre-INSERT constant check on 0`
						)
					}

					const judgeFns = Arr.filter(files, (f) =>
						Str.includes(`CREATE FUNCTION "__grizzle__${root}".j__`)(f.sql)
					)
					assert.ok(
						judgeFns.length >= 3,
						"commit-time judge functions emitted for accumulated laws"
					)
					const allWrites = Arr.join(
						Arr.map(writeFns, (f) => f.sql),
						"\n"
					)
					for (const expectedLaw of Arr.filter(
						[
							"HasItem",
							"WeightsSumTo100",
							"ModeRequiresCut",
							variant.withSittingInequality ? "GradedWithinServed" : "",
							variant.withComputedLaw ? "ComputedHasServed" : ""
						],
						Str.isNonEmpty
					)) {
						assert.ok(
							Str.includes(`CONSTRAINT = E''${expectedLaw}''`)(allWrites),
							`write functions raise 23514 under ${expectedLaw} via commit-time probe`
						)
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Check.Catalogue RTuple vs RAccumulatedTuple by construction and commit-time probe lowering"
	},
	box: "(withComputedLaw: bool) x (withSittingInequality: bool) x (withMutations: bool)",
	kept: [],
	kills: []
})

const pgRunnerScript = (checkoutRoot: string, dir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/ledger.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const toBig = (n) => BigInt(n)
const who = G.principal(T.ledger_app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.ledger_app,
	deploymentId: "accumulated-tuple",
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
	if (req.op === "saveOwner") {
		return G.write(T.saveOwner, {
			owners: req.owners.map((o) => ({ owner: toBig(o.owner), cap: toBig(o.cap), mode: o.mode })),
			items: req.items.map((i) => ({ owner: toBig(i.owner), item: toBig(i.item), weight: i.weight })),
			cuts: req.cuts.map((c) => ({ owner: toBig(c.owner), cut: toBig(c.cut) })),
			served: req.served.map((s) => ({ owner: toBig(s.owner), seq: toBig(s.seq) })),
			graded: req.graded.map((s) => ({ owner: toBig(s.owner), seq: toBig(s.seq) }))
		}, who)
	}
	if (req.op === "addItems") {
		return G.write(T.addItems, {
			items: req.items.map((i) => ({ owner: toBig(i.owner), item: toBig(i.item), weight: i.weight }))
		}, who)
	}
	if (req.op === "removeCut") {
		return G.write(T.removeCut, {
			cuts: req.cuts.map((c) => ({ owner: toBig(c.owner), cut: toBig(c.cut) }))
		}, who)
	}
	if (req.op === "setMode") {
		return G.write(T.setMode, {
			owners: req.owners.map((o) => ({ owner: toBig(o.owner), cap: toBig(o.cap), mode: o.mode }))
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
	const keys = e.violating?.tag === "Confirmed" ? e.violating.rows.map((row) => Number(row.key.owner)) : []
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }))
}
`

const scenarioNames = [
	"valid-save-commits",
	"empty-items-refused",
	"computed-accumulated-refused",
	"weights-not-100-refused",
	"mode-without-cut-refused",
	"graded-gt-served-refused",
	"non-accumulated-cap-refused",
	"post-save-append-remove-update-enforced",
	"migration-law-check-enforced"
] as const

type PgScenario = (typeof scenarioNames)[number]

interface PgCase {
	readonly scenario: PgScenario
	readonly weightSplit: boolean
}

const pgBox = finite<PgCase>((source) => ({
	scenario: source.draw(element(scenarioNames)),
	weightSplit: source.draw(boolean)
}))

export const accumulatedTupleEnforcedAtCommitOnPg19 = property.exhaust(pgBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioNames] satisfies ReadonlyArray<Reached<PgScenario>>,
	check:
		({ db, checkout }, c: Case<PgScenario>) =>
		({ scenario, weightSplit }) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-acc-tuple-pg-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const fullVariant: SchemaVariant = {
						withComputedLaw: true,
						withWeightsLaw: true,
						withSittingInequality: true,
						withDeleteProgram: true,
						withUpdateProgram: true
					}

					if (scenario === "migration-law-check-enforced") {
						yield* fs.writeFileString(
							`${dir}/ledger.schema.ts`,
							ledgerSchema({ ...fullVariant, withWeightsLaw: false })
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						const script = pgRunnerScript(checkoutRoot, dir)
						const v1Save = yield* node(
							dir,
							script,
							[
								JSON.stringify({
									op: "saveOwner",
									owners: [{ owner: 1, cap: 10, mode: 0 }],
									items: [{ owner: 1, item: 1, weight: 50 }],
									cuts: [],
									served: [{ owner: 1, seq: 1 }],
									graded: [{ owner: 1, seq: 1 }]
								})
							],
							member,
							database,
							asSuperuser
						)
						assert.equal(v1Save.status, 0, Arr.join(v1Save.lines, "\n"))
						assert.ok(
							Str.includes('"ok":true')(Arr.join(v1Save.lines, "\n")),
							"v1 save with weight 50 commits before WeightsSumTo100 exists"
						)

						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(fullVariant))
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v2"],
							member,
							database
						)
						const failedApply = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database,
							asSuperuser
						)
						assert.ok(failedApply.status !== 0, "migrating v2 onto broken row must fail")
						assert.ok(
							Str.includes("WeightsSumTo100")(Arr.join(failedApply.lines, "\n")),
							`migration refusal names WeightsSumTo100: ${Arr.join(failedApply.lines, "\n")}`
						)

						const repair = yield* node(
							dir,
							script,
							[JSON.stringify({ op: "addItems", items: [{ owner: 1, item: 2, weight: 50 }] })],
							member,
							database,
							asSuperuser
						)
						assert.equal(repair.status, 0, Arr.join(repair.lines, "\n"))
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						return
					}

					yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(fullVariant))
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						member,
						database
					)
					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					const script = pgRunnerScript(checkoutRoot, dir)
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

					const items100 = weightSplit
						? [
								{ owner: 1, item: 1, weight: 60 },
								{ owner: 1, item: 2, weight: 40 }
							]
						: [{ owner: 1, item: 1, weight: 100 }]

					switch (scenario) {
						case "valid-save-commits": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 1, cap: 10, mode: 1 }],
								items: items100,
								cuts: [{ owner: 1, cut: 1 }],
								served: [
									{ owner: 1, seq: 1 },
									{ owner: 1, seq: 2 }
								],
								graded: [{ owner: 1, seq: 1 }]
							})
							assert.ok(Str.includes('"ok":true')(out), `valid save commits: ${out}`)
							const stored = yield* rows(
								member,
								database,
								`SELECT owner, "itemCount", "weightTotal", "cutCount", "servedCount", "gradedCount", "hasServedFlag" FROM "Ledger"."Owner"`
							)
							const expectedCount = weightSplit ? 2 : 1
							assert.deepEqual(stored, [`1|${expectedCount}|100|1|2|1|t`])
							return
						}
						case "empty-items-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 7, cap: 10, mode: 0 }],
								items: [],
								cuts: [],
								served: [{ owner: 7, seq: 1 }],
								graded: []
							})
							assert.ok(Str.includes('"ok":false')(out), `empty items refused: ${out}`)
							assert.ok(
								Str.includes("constraint Ledger.HasItem")(out) && Str.includes('"keys":[7]')(out),
								`names HasItem and key [7]: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "computed-accumulated-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 8, cap: 10, mode: 0 }],
								items: [{ owner: 8, item: 1, weight: 100 }],
								cuts: [],
								served: [],
								graded: []
							})
							assert.ok(
								Str.includes("constraint Ledger.ComputedHasServed")(out) &&
									Str.includes('"keys":[8]')(out),
								`names ComputedHasServed and key [8]: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "weights-not-100-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 9, cap: 10, mode: 0 }],
								items: [{ owner: 9, item: 1, weight: weightSplit ? 99 : 101 }],
								cuts: [],
								served: [{ owner: 9, seq: 1 }],
								graded: []
							})
							assert.ok(
								Str.includes("constraint Ledger.WeightsSumTo100")(out) &&
									Str.includes('"keys":[9]')(out),
								`names WeightsSumTo100 and key [9]: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "mode-without-cut-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 11, cap: 10, mode: 1 }],
								items: [{ owner: 11, item: 1, weight: 100 }],
								cuts: [],
								served: [{ owner: 11, seq: 1 }],
								graded: []
							})
							assert.ok(
								Str.includes("constraint Ledger.ModeRequiresCut")(out) &&
									Str.includes('"keys":[11]')(out),
								`names ModeRequiresCut and key [11]: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "graded-gt-served-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 13, cap: 10, mode: 0 }],
								items: [{ owner: 13, item: 1, weight: 100 }],
								cuts: [],
								served: [{ owner: 13, seq: 1 }],
								graded: [
									{ owner: 13, seq: 1 },
									{ owner: 13, seq: 2 }
								]
							})
							assert.ok(
								Str.includes("constraint Ledger.GradedWithinServed")(out) &&
									Str.includes('"keys":[13]')(out),
								`names GradedWithinServed and key [13]: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "non-accumulated-cap-refused": {
							const out = yield* call({
								op: "saveOwner",
								owners: [{ owner: 15, cap: 0, mode: 0 }],
								items: [{ owner: 15, item: 1, weight: 100 }],
								cuts: [],
								served: [{ owner: 15, seq: 1 }],
								graded: []
							})
							assert.ok(
								Str.includes("constraint Ledger.CapPositive")(out) &&
									Str.includes('"keys":[15]')(out),
								`non-accumulated CapPositive still refused: ${out}`
							)
							assert.deepEqual(
								yield* rows(member, database, `SELECT owner FROM "Ledger"."Owner"`),
								[]
							)
							return
						}
						case "post-save-append-remove-update-enforced": {
							const saved = yield* call({
								op: "saveOwner",
								owners: [{ owner: 1, cap: 10, mode: 1 }],
								items: items100,
								cuts: [{ owner: 1, cut: 1 }],
								served: [{ owner: 1, seq: 1 }],
								graded: []
							})
							assert.ok(Str.includes('"ok":true')(saved), `seed commits: ${saved}`)

							const badAppend = yield* call({
								op: "addItems",
								items: [{ owner: 1, item: 99, weight: 5 }]
							})
							assert.ok(
								Str.includes("constraint Ledger.WeightsSumTo100")(badAppend) &&
									Str.includes('"keys":[1]')(badAppend),
								`post-save append breaking WeightsSumTo100 refused: ${badAppend}`
							)

							const badDelete = yield* call({
								op: "removeCut",
								cuts: [{ owner: 1, cut: 1 }]
							})
							assert.ok(
								Str.includes("constraint Ledger.ModeRequiresCut")(badDelete) &&
									Str.includes('"keys":[1]')(badDelete),
								`post-save delete breaking ModeRequiresCut refused: ${badDelete}`
							)

							const modeOff = yield* call({
								op: "setMode",
								owners: [{ owner: 1, cap: 10, mode: 0 }]
							})
							assert.ok(Str.includes('"ok":true')(modeOff), `mode=0 update commits: ${modeOff}`)

							const okDelete = yield* call({
								op: "removeCut",
								cuts: [{ owner: 1, cut: 1 }]
							})
							assert.ok(
								Str.includes('"ok":true')(okDelete),
								`cut removal commits when mode=0: ${okDelete}`
							)

							const badModeOn = yield* call({
								op: "setMode",
								owners: [{ owner: 1, cap: 10, mode: 1 }]
							})
							assert.ok(
								Str.includes("constraint Ledger.ModeRequiresCut")(badModeOn) &&
									Str.includes('"keys":[1]')(badModeOn),
								`direct Owner update breaking ModeRequiresCut refused: ${badModeOn}`
							)

							const admin = yield* client(member, database)
							assert.equal(
								yield* stateOf(
									admin,
									`SELECT 1 FROM "Ledger"."Owner" WHERE owner = 1 AND mode = 0 AND "cutCount" = 0 AND "weightTotal" = 100`
								),
								"ok"
							)
							const finalRows = yield* rows(
								member,
								database,
								`SELECT owner, mode, "cutCount", "weightTotal" FROM "Ledger"."Owner"`
							)
							assert.deepEqual(finalRows, ["1|0|0|100"])
							return
						}
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Accumulated base-table tuple constraints enforced at COMMIT on PostgreSQL 19 across inserts, appends, deletes, updates, and migration LawChecks"
	},
	box: "(scenario: 9 PG19 execution & migration scenarios) x (weightSplit: single | split)",
	kept: [],
	kills: []
})

/** The authored key is edition then code. Canonical headings put code first,
 * while a member names its edition column differently from its owner. */
const compositeLedger = `import * as g from "@bjornpagen/grizzle/schema"
const Owner = g.relation("Owner", {edition:g.int8, code:g.str.bytes(12), mandatory:g.bool, members:g.accumulated(g.natural,g.Monoid.count)}, x=>[x.edition,x.code])
const revisionKey=g.lockGroup("RevisionKey",{revision:g.int8},g.anyFirstInsert,g.keyed,g.kept)
const Item = g.mutable(revisionKey,"Item",{revision:g.int8,code:g.str.bytes(12),idx:g.int8},x=>[x.revision,x.code,x.idx])
const Revision = g.relation("Revision",{revision:g.int8,members:g.accumulated(g.natural,g.Monoid.count),total:g.accumulated(g.int8,g.Monoid.sum)},x=>[x.revision])
const byRevision = g.counted("byRevision",g.hidden,g.on(Item,x=>[x.revision]),g.slots(Revision,x=>x.members))
export const Ledger = g.schema("Ledger",[Owner,Item,Revision],[revisionKey,
 byRevision,
 g.fold("revisionTotal",g.hidden,byRevision,g.Monoid.sum,x=>g.valueStep(x.idx,g.notRunning),x=>x.total),
 g.counted("countItems",g.hidden,g.on(Item,x=>[x.revision,x.code]),g.slots(Owner,x=>x.members)),
 g.tupleConstraint("oneItem",g.hidden,Owner,x=>g.or(g.not(x.mandatory),g.eq(x.members,1n)))
])
export const publish=g.updateProgram("publish",Ledger,g.call,
 g.transition(Ledger).params({revisions:g.tuplesOf(Revision),owners:g.tuplesOf(Owner),items:g.tuplesOf(Item)}).changes((u,p)=>[u.insert(Revision,p.revisions),u.insert(Owner,p.owners),u.insert(Item,p.items)]),
 [],[],()=>[])
export const withdraw=g.updateProgram("withdraw",Ledger,g.call,
 g.transition(Ledger).params({items:g.keysOf(Item)}).changes((u,p)=>[u.delete(Item,p.items)]),
 [],[],()=>[])
export const writer = g.principal("writer",Ledger,[],[],[publish,withdraw],[],[],[g.policy(Revision,g.allTuples),g.policy(Owner,g.allTuples),g.policy(Item,g.allTuples)],[],[])
export const ledger_app=g.loginRole("ledger_app",Ledger,[writer],4,10000)
`

const compositeClient = `import { Effect } from "effect"
import * as G from "@bjornpagen/grizzle/run"
import * as T from "./ledger.schema.g.js"
const p=G.principal(T.ledger_app.roles.writer,{})
const run = async (op) => {
 const result=await Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"),Effect.provide(G.NodeDb.layer({login:T.ledger_app,deploymentId:"keys",reach:{tag:"Socket",directory:process.env.PGHOST,port:Number(process.env.PGPORT),database:process.env.PGDATABASE},credential:{tag:"Peer"},host:{tag:"LongLived"}}))))
 return result._tag==="Success" ? "ok" : result.failure._tag + "/" + result.failure.constraint
}
const send=(revisions,owners,items)=>run(G.write(T.publish,{revisions,owners,items},p))
const remove=(...items)=>run(G.write(T.withdraw,{items},p))
const a={mandatory:true,edition:11n,code:"a"}
const b={mandatory:true,edition:11n,code:"b"}
const c={mandatory:true,edition:12n,code:"a"}
const d={mandatory:false,edition:12n,code:"b"}
const item=(x,idx)=>({revision:x.edition,code:x.code,idx})
console.log([await send([{revision:11n}],[a],[]),
 await send([{revision:11n},{revision:12n}],[a,b,c],[item(a,2n),item(b,3n),item(c,7n)]),
 await send([],[],[item(c,1n)]),
 await send([],[d],[item(d,4n),item(d,6n)]),
 await remove(item(d,4n),item(c,7n)),
 await remove(item(d,4n),item(d,6n)),
 await remove(item(d,4n))].join(","))
`

export const compositeOwnerCheckedByItsWholeKey = property.exhaust(
	finite((source) => source.draw(element(["mixed primary key in noncanonical order"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-acc-key-" })
						yield* dropRoles(member, database, root)
						yield* Effect.addFinalizer(() => dropRoles(member, database, root))
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, compositeLedger)
						for (const args of [
							["generate", "grizzle.config.ts"],
							["migrate", "new", "grizzle.config.ts", "initial"],
							["migrate", "grizzle.config.ts", "--lock-wait", "3"]
						]) {
							yield* runCli(checkoutRoot, dir, args, member, database)
						}
						const result = yield* node(dir, compositeClient, [], member, database, asSuperuser)
						assert.equal(result.status, 0, Arr.join(result.lines, "; "))
						assert.equal(
							result.lines.at(-1),
							"Refused/constraint Ledger.oneItem,ok,Refused/constraint Ledger.oneItem,ok,Refused/constraint Ledger.oneItem,ok,Refused/missing key Ledger.Item"
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								'SELECT edition,code,members FROM "Ledger"."Owner" ORDER BY edition,code'
							),
							["11|a|1", "11|b|1", "12|a|1", "12|b|0"]
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								'SELECT revision,members,total FROM "Ledger"."Revision" ORDER BY revision'
							),
							["11|2|5", "12|1|7"]
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								'SELECT revision,code,idx FROM "Ledger"."Item" ORDER BY revision,code'
							),
							["11|a|2", "11|b|3", "12|a|7"]
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "every owner advances by its whole key and a refusal rolls back all counts and sums"
		},
		box: "direct arrivals, appends, removals and missing keys on composite keys",
		kept: [],
		kills: []
	}
)

const compositePkShapes = [
	"non-alpha-mixed-types",
	"reverse-alpha-same-type",
	"alpha-mixed-types"
] as const

type CompositePkShape = (typeof compositePkShapes)[number]

const taskRoot = "TaskLedger"

const taskConfigText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["tasks.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const taskSchema = (shape: CompositePkShape, includeBound: boolean): string => {
	const pkSpec =
		shape === "non-alpha-mixed-types"
			? {
					k1: "sittingId",
					k1Ty: "g.str.bytes(40)",
					k2: "place",
					k2Ty: "g.natural",
					boundCheck: `g.tupleConstraint("TaskEarnedBound", g.hidden, Task, (t) => g.and(g.ge(t.attemptCount, 1n), g.ge(t.tagCount, 1n), g.le(t.earnedTotal, t.maxMarks)))`
				}
			: shape === "reverse-alpha-same-type"
				? {
						k1: "zGroup",
						k1Ty: "g.str.bytes(40)",
						k2: "aSlot",
						k2Ty: "g.str.bytes(40)",
						boundCheck: `g.tupleConstraint("TaskEarnedBound", g.hidden, Task, (t) => g.and(g.ge(t.attemptCount, 1n), g.ge(t.tagCount, 1n), g.le(t.earnedTotal, t.maxMarks)))`
					}
				: {
						k1: "aPlace",
						k1Ty: "g.natural",
						k2: "zSitting",
						k2Ty: "g.str.bytes(40)",
						boundCheck: `g.tupleConstraint("TaskEarnedBound", g.hidden, Task, (t) => g.and(g.ge(t.attemptCount, 1n), g.ge(t.tagCount, 1n), g.le(t.earnedTotal, t.maxMarks)))`
					}

	return `import * as g from "@bjornpagen/grizzle/schema"

const TaskKey = g.lockGroup(
	"TaskKey",
	{ ${pkSpec.k1}: ${pkSpec.k1Ty}, ${pkSpec.k2}: ${pkSpec.k2Ty} },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)

export const Task = g.mutable(
	TaskKey,
	"Task",
	{
		${pkSpec.k1}: ${pkSpec.k1Ty},
		${pkSpec.k2}: ${pkSpec.k2Ty},
		maxMarks: g.int4,
		attemptCount: g.accumulated(g.natural, g.Monoid.count),
		earnedTotal: g.accumulated(g.int4, g.Monoid.sum),
		tagCount: g.accumulated(g.natural, g.Monoid.count)
	},
	(t) => [t.${pkSpec.k1}, t.${pkSpec.k2}]
)

export const Attempt = g.relationUnder(
	TaskKey,
	"Attempt",
	{
		${pkSpec.k1}: ${pkSpec.k1Ty},
		${pkSpec.k2}: ${pkSpec.k2Ty},
		seq: g.int8,
		earned: g.int4
	},
	(a) => [a.${pkSpec.k1}, a.${pkSpec.k2}, a.seq]
)

export const Tag = g.mutable(
	TaskKey,
	"Tag",
	{
		${pkSpec.k1}: ${pkSpec.k1Ty},
		${pkSpec.k2}: ${pkSpec.k2Ty},
		seq: g.int8
	},
	(x) => [x.${pkSpec.k1}, x.${pkSpec.k2}, x.seq]
)

const taskAttempts = g.counted(
	"taskAttempts",
	g.hidden,
	g.on(Attempt, (a) => [a.${pkSpec.k1}, a.${pkSpec.k2}]),
	g.slots(Task, (t) => t.attemptCount)
)

const taskEarned = g.fold(
	"taskEarned",
	g.hidden,
	taskAttempts,
	g.Monoid.sum,
	(a) => g.valueStep(a.earned, g.notRunning),
	(t) => t.earnedTotal
)

const taskTags = g.counted(
	"taskTags",
	g.hidden,
	g.on(Tag, (x) => [x.${pkSpec.k1}, x.${pkSpec.k2}]),
	g.slots(Task, (t) => t.tagCount)
)

export const TaskLedger = g.schema(
	"TaskLedger",
	[Task, Attempt, Tag],
	[
		TaskKey,
		taskAttempts,
		taskEarned,
		taskTags,
		g.tupleConstraint("MaxMarksPositive", g.hidden, Task, (t) => g.ge(t.maxMarks, 1n))${includeBound ? `,\n\t\t${pkSpec.boundCheck}` : ""}
	]
)

export const saveTask = g.updateProgram(
	"saveTask",
	TaskLedger,
	g.call,
	g
		.transition(TaskLedger)
		.params({ tasks: g.tuplesOf(Task), attempts: g.tuplesOf(Attempt), tags: g.tuplesOf(Tag) })
		.changes((u, p) => [
			u.insert(Task, p.tasks),
			u.insert(Attempt, p.attempts),
			u.insert(Tag, p.tags)
		]),
	[],
	[],
	() => []
)

export const addAttempts = g.updateProgram(
	"addAttempts",
	TaskLedger,
	g.call,
	g
		.transition(TaskLedger)
		.params({ attempts: g.tuplesOf(Attempt) })
		.changes((u, p) => [u.insert(Attempt, p.attempts)]),
	[],
	[],
	() => []
)

export const removeTags = g.updateProgram(
	"removeTags",
	TaskLedger,
	g.call,
	g
		.transition(TaskLedger)
		.params({ tags: g.keysOf(Tag) })
		.changes((u, p) => [u.delete(Tag, p.tags)]),
	[],
	[],
	() => []
)

export const setMaxMarks = g.updateProgram(
	"setMaxMarks",
	TaskLedger,
	g.call,
	g
		.transition(TaskLedger)
		.params({ tasks: g.tuplesOf(Task) })
		.changes((u, p) => [u.update(Task, p.tasks)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	TaskLedger,
	[],
	[],
	[saveTask, addAttempts, removeTags, setMaxMarks],
	[],
	[],
	[g.policy(Task, g.allTuples), g.policy(Attempt, g.allTuples), g.policy(Tag, g.allTuples)],
	[],
	[]
)

export const task_app = g.loginRole("task_app", TaskLedger, [writer], 4, 10_000)
`
}

const taskRunnerScript = (checkoutRoot: string, dir: string, shape: CompositePkShape): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as T from "${dir}/tasks.schema.g.js"

const rawInput = process.argv[process.argv.length - 1]
const req = JSON.parse(rawInput)
const shape = ${JSON.stringify(shape)}
const keyFields = (x) =>
	shape === "non-alpha-mixed-types"
		? { sittingId: x.sittingId, place: BigInt(x.place) }
		: shape === "reverse-alpha-same-type"
			? { zGroup: x.zGroup, aSlot: x.aSlot }
			: { aPlace: BigInt(x.aPlace), zSitting: x.zSitting }

const who = G.principal(T.task_app.roles.writer, {})
const layer = G.NodeDb.layer({
	login: T.task_app,
	deploymentId: "accumulated-tuple-composite",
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
	if (req.op === "saveTask") {
		return G.write(T.saveTask, {
			tasks: req.tasks.map((t) => ({ ...keyFields(t), maxMarks: t.maxMarks })),
			attempts: req.attempts.map((a) => ({ ...keyFields(a), seq: BigInt(a.seq), earned: a.earned })),
			tags: req.tags.map((x) => ({ ...keyFields(x), seq: BigInt(x.seq) }))
		}, who)
	}
	if (req.op === "addAttempts") {
		return G.write(T.addAttempts, {
			attempts: req.attempts.map((a) => ({ ...keyFields(a), seq: BigInt(a.seq), earned: a.earned }))
		}, who)
	}
	if (req.op === "removeTags") {
		return G.write(T.removeTags, {
			tags: req.tags.map((x) => ({ ...keyFields(x), seq: BigInt(x.seq) }))
		}, who)
	}
	if (req.op === "setMaxMarks") {
		return G.write(T.setMaxMarks, {
			tasks: req.tasks.map((t) => ({ ...keyFields(t), maxMarks: t.maxMarks }))
		}, who)
	}
	throw new Error("unknown op " + req.op)
}

const normalizeKey = (k) =>
	Object.fromEntries(Object.entries(k).map(([name, val]) => [name, typeof val === "bigint" ? Number(val) : val]))

const r = await Effect.runPromise(
	Effect.result(runOp()).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer))
)
if (r._tag === "Success") {
	console.log(JSON.stringify({ ok: true }))
} else {
	const e = r.failure
	const keys = e.violating?.tag === "Confirmed" ? e.violating.rows.map((row) => normalizeKey(row.key)) : []
	console.log(JSON.stringify({ ok: false, tag: e._tag, constraint: e.constraint ?? null, keys }))
}
`

const compositePkBox = finite<CompositePkShape>((source) => source.draw(element(compositePkShapes)))

export const compositePkAccumulatedTupleOnPg19 = property.exhaust(compositePkBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...compositePkShapes] satisfies ReadonlyArray<Reached<CompositePkShape>>,
	check:
		({ db, checkout }, c: Case<CompositePkShape>) =>
		(shape) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(shape)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-acc-composite-" })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, taskRoot)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, taskConfigText)
					yield* fs.writeFileString(`${dir}/tasks.schema.ts`, taskSchema(shape, true))

					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "init"],
						member,
						database
					)
					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					const script = taskRunnerScript(checkoutRoot, dir, shape)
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

					const keyOf = (first: string, second: number, secondText: string) =>
						shape === "non-alpha-mixed-types"
							? { sittingId: first, place: second }
							: shape === "reverse-alpha-same-type"
								? { zGroup: first, aSlot: secondText }
								: { aPlace: second, zSitting: first }

					const expectKeyFragment = (first: string, second: number, secondText: string): string =>
						shape === "non-alpha-mixed-types"
							? `"place":${second},"sittingId":"${first}"`
							: shape === "reverse-alpha-same-type"
								? `"aSlot":"${secondText}","zGroup":"${first}"`
								: `"aPlace":${second},"zSitting":"${first}"`

					const goodKey = keyOf("sit-ok", 7, "slot-ok")
					const badKey = keyOf("sit-bad", 9, "slot-bad")

					const saved = yield* call({
						op: "saveTask",
						tasks: [{ ...goodKey, maxMarks: 10 }],
						attempts: [{ ...goodKey, seq: 1, earned: 6 }],
						tags: [{ ...goodKey, seq: 1 }]
					})
					assert.ok(Str.includes('"ok":true')(saved), `valid composite save commits: ${saved}`)

					const badInsert = yield* call({
						op: "saveTask",
						tasks: [{ ...badKey, maxMarks: 10 }],
						attempts: [{ ...badKey, seq: 1, earned: 12 }],
						tags: [{ ...badKey, seq: 1 }]
					})
					assert.ok(
						Str.includes("constraint TaskLedger.TaskEarnedBound")(badInsert) &&
							Str.includes(expectKeyFragment("sit-bad", 9, "slot-bad"))(badInsert),
						`invalid composite insert names TaskEarnedBound and exact PK: ${badInsert}`
					)

					const badAppend = yield* call({
						op: "addAttempts",
						attempts: [{ ...goodKey, seq: 2, earned: 5 }]
					})
					assert.ok(
						Str.includes("constraint TaskLedger.TaskEarnedBound")(badAppend) &&
							Str.includes(expectKeyFragment("sit-ok", 7, "slot-ok"))(badAppend),
						`member append breaking TaskEarnedBound names exact PK: ${badAppend}`
					)

					const badDelete = yield* call({
						op: "removeTags",
						tags: [{ ...goodKey, seq: 1 }]
					})
					assert.ok(
						Str.includes("constraint TaskLedger.TaskEarnedBound")(badDelete) &&
							Str.includes(expectKeyFragment("sit-ok", 7, "slot-ok"))(badDelete),
						`member delete breaking TaskEarnedBound names exact PK: ${badDelete}`
					)

					const badUpdate = yield* call({
						op: "setMaxMarks",
						tasks: [{ ...goodKey, maxMarks: 4 }]
					})
					assert.ok(
						Str.includes("constraint TaskLedger.TaskEarnedBound")(badUpdate) &&
							Str.includes(expectKeyFragment("sit-ok", 7, "slot-ok"))(badUpdate),
						`direct update breaking TaskEarnedBound names exact PK: ${badUpdate}`
					)

					const okUpdate = yield* call({
						op: "setMaxMarks",
						tasks: [{ ...goodKey, maxMarks: 20 }]
					})
					assert.ok(Str.includes('"ok":true')(okUpdate), `valid update commits: ${okUpdate}`)
				})
			),
	oracle: {
		kind: "specification",
		name: "Plan.Catalogue.accumulatedTupleProbes aligns composite PK columns to keyHeadOf order (no GZ0920 ICE and no column swap on same-type reverse-alphabetical PKs)"
	},
	box: "(pkShape: non-alpha-mixed-types | reverse-alpha-same-type | alpha-mixed-types)",
	kept: [],
	kills: []
})

const checkMigrationCases = [
	"drop-same-check-single-pk",
	"drop-same-check-composite-pk",
	"drop-plain-check-clean",
	"drop-check-with-tightened-law-split"
] as const

type CheckMigrationCase = (typeof checkMigrationCases)[number]

const checkMigrationBox = finite<CheckMigrationCase>((source) =>
	source.draw(element(checkMigrationCases))
)

export const migratingImmediateCheckToAccumulatedTupleOnPg19 = property.exhaust(checkMigrationBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...checkMigrationCases] satisfies ReadonlyArray<Reached<CheckMigrationCase>>,
	check:
		({ db, checkout }, c: Case<CheckMigrationCase>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-acc-migrate-ck-" })
					const activeRoot = scenario === "drop-same-check-composite-pk" ? taskRoot : root
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, activeRoot)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					if (scenario === "drop-plain-check-clean") {
						const full: SchemaVariant = {
							withComputedLaw: false,
							withWeightsLaw: false,
							withSittingInequality: false,
							withDeleteProgram: false,
							withUpdateProgram: false
						}
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(full))
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						const beforeCk = yield* rows(
							member,
							database,
							`SELECT conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'Ledger' AND r.relname = 'Owner' AND c.conname = 'CapPositive'`
						)
						assert.deepEqual(beforeCk, ["CapPositive"])

						const withoutCap = Str.replace(
							`g.tupleConstraint("CapPositive", g.hidden, Owner, (o) => g.ge(o.cap, 1n)),`,
							""
						)(ledgerSchema(full))
						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, withoutCap)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "drop_cap"],
							member,
							database
						)
						const v2Files = yield* sqlFilesIn(`${dir}/migrations/${root}/2_drop_cap`)
						assert.ok(
							Arr.some(v2Files, (f) =>
								Str.includes(`ALTER TABLE "Ledger"."Owner" DROP CONSTRAINT "CapPositive"`)(f.sql)
							),
							"migration emits ALTER TABLE ... DROP CONSTRAINT for removed plain CHECK"
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						const afterCk = yield* rows(
							member,
							database,
							`SELECT conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'Ledger' AND r.relname = 'Owner' AND c.conname = 'CapPositive'`
						)
						assert.deepEqual(afterCk, [])
						return
					}

					if (scenario === "drop-check-with-tightened-law-split") {
						const v1: SchemaVariant = {
							withComputedLaw: false,
							withWeightsLaw: false,
							withSittingInequality: false,
							withDeleteProgram: false,
							withUpdateProgram: false
						}
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(v1))
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
							member,
							database
						)
						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)

						yield* rows(
							member,
							database,
							`INSERT INTO "Ledger"."Owner" (owner, cap, mode, "itemCount", "weightTotal", "cutCount", "servedCount", "gradedCount") VALUES (1, 10, 0, 1, 40, 0, 0, 0)`
						)

						const v2 = Str.replace(
							`g.tupleConstraint("CapPositive", g.hidden, Owner, (o) => g.ge(o.cap, 1n)),`,
							""
						)(ledgerSchema({ ...v1, withWeightsLaw: true }))
						yield* fs.writeFileString(`${dir}/ledger.schema.ts`, v2)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "drop_and_add"],
							member,
							database
						)
						const v2Files = yield* sqlFilesIn(`${dir}/migrations/${root}/2_drop_and_add`)
						const allV2 = Arr.join(
							Arr.map(v2Files, (f) => f.sql),
							"\n"
						)
						const checkPos = Str.indexOf("WeightsSumTo100")(allV2)
						const splitPos = Str.indexOf("-- grizzle: new-transaction\n")(allV2)
						const dropCkPos = Str.indexOf(
							`ALTER TABLE "Ledger"."Owner" DROP CONSTRAINT "CapPositive"`
						)(allV2)
						assert.ok(
							Option.isSome(checkPos) &&
								Option.isSome(splitPos) &&
								Option.isSome(dropCkPos) &&
								splitPos.value > checkPos.value &&
								dropCkPos.value > splitPos.value,
							`unverified CheckLaw is NOT elided and is separated from DROP CONSTRAINT by -- grizzle: new-transaction:\n${allV2}`
						)

						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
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
								Str.includes("WeightsSumTo100")(Arr.join(refusedApply.lines, "\n")),
							`dirty row refuses CheckLaw with 23514 before DROP CONSTRAINT runs: ${Arr.join(refusedApply.lines, "\n")}`
						)

						yield* rows(
							member,
							database,
							`UPDATE "Ledger"."Owner" SET "weightTotal" = 100 WHERE owner = 1`
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						const afterCk = yield* rows(
							member,
							database,
							`SELECT conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'Ledger' AND r.relname = 'Owner' AND c.conname = 'CapPositive'`
						)
						assert.deepEqual(afterCk, [])
						return
					}

					if (scenario === "drop-same-check-composite-pk") {
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, taskConfigText)
						yield* fs.writeFileString(
							`${dir}/tasks.schema.ts`,
							taskSchema("non-alpha-mixed-types", false)
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v1"],
							member,
							database
						)

						const checkDef = `CONSTRAINT "TaskEarnedBound" CHECK ("attemptCount" >= 1::int8 AND "earnedTotal" <= "maxMarks" AND "tagCount" >= 1::int8)`
						const checkDefEscaped = `CONSTRAINT \\"TaskEarnedBound\\" CHECK (\\"attemptCount\\" >= 1::int8 AND \\"earnedTotal\\" <= \\"maxMarks\\" AND \\"tagCount\\" >= 1::int8)`
						const checkJson = `{"definition":"${checkDefEscaped}","kind":"check","name":"TaskEarnedBound"}`
						const snapPath = `${dir}/migrations/${taskRoot}/1_v1/snapshot.json`
						const snap = yield* fs.readFileString(snapPath)
						const marker = `{"definition":"CONSTRAINT \\"MaxMarksPositive\\" CHECK (\\"maxMarks\\" >= 1::int4)","kind":"check","name":"MaxMarksPositive"}`
						const stmtMarker = `, CONSTRAINT \\"MaxMarksPositive\\" CHECK (\\"maxMarks\\" >= 1::int4)`
						assert.ok(Str.includes(marker)(snap), "Task TableParts constraints marker found")
						assert.ok(Str.includes(stmtMarker)(snap), "Task CREATE TABLE statement marker found")
						const snapWithParts = Str.replace(marker, `${marker},${checkJson}`)(snap)
						const snapWithStmt = Str.replace(
							stmtMarker,
							`${stmtMarker}, ${checkDefEscaped}`
						)(snapWithParts)
						yield* fs.writeFileString(snapPath, snapWithStmt)

						const v1Files = yield* sqlFilesIn(`${dir}/migrations/${taskRoot}/1_v1`)
						const taskSql = Arr.findFirst(v1Files, (f) =>
							Str.includes('CREATE TABLE "TaskLedger"."Task"')(f.sql)
						)
						assert.equal(taskSql._tag, "Some", "Task CREATE TABLE file found")
						if (taskSql._tag === "Some") {
							const patchedSql = Str.replace(
								`CONSTRAINT "MaxMarksPositive" CHECK ("maxMarks" >= 1::int4)`,
								`CONSTRAINT "MaxMarksPositive" CHECK ("maxMarks" >= 1::int4), ${checkDef}`
							)(taskSql.value.sql)
							yield* fs.writeFileString(
								`${dir}/migrations/${taskRoot}/1_v1/${taskSql.value.name}`,
								patchedSql
							)
						}

						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						const installedCheck = yield* rows(
							member,
							database,
							`SELECT conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'TaskLedger' AND r.relname = 'Task' AND c.conname = 'TaskEarnedBound'`
						)
						assert.deepEqual(installedCheck, ["TaskEarnedBound"])

						yield* fs.writeFileString(
							`${dir}/tasks.schema.ts`,
							taskSchema("non-alpha-mixed-types", true)
						)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "new", "grizzle.config.ts", "v2"],
							member,
							database
						)
						const v2Files = yield* sqlFilesIn(`${dir}/migrations/${taskRoot}/2_v2`)
						assert.ok(
							Arr.some(v2Files, (f) =>
								Str.includes(`ALTER TABLE "TaskLedger"."Task" DROP CONSTRAINT "TaskEarnedBound"`)(
									f.sql
								)
							),
							"v2 drops pre-Option-2 TaskEarnedBound CHECK constraint in place"
						)
						assert.ok(
							!Arr.some(
								v2Files,
								(f) =>
									Str.includes("TaskEarnedBound")(f.sql) && Str.includes("SELECT EXISTS")(f.sql)
							),
							"v2 emits zero redundant CheckLaw scan for already-validated CHECK constraint"
						)

						yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
						yield* runCli(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database
						)
						const remainingCheck = yield* rows(
							member,
							database,
							`SELECT conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace WHERE n.nspname = 'TaskLedger' AND r.relname = 'Task' AND c.conname = 'TaskEarnedBound'`
						)
						assert.deepEqual(remainingCheck, [])

						const script = taskRunnerScript(checkoutRoot, dir, "non-alpha-mixed-types")
						const okRun = yield* node(
							dir,
							script,
							[
								JSON.stringify({
									op: "saveTask",
									tasks: [{ sittingId: "sit-migrated", place: 3, maxMarks: 10 }],
									attempts: [{ sittingId: "sit-migrated", place: 3, seq: 1, earned: 8 }],
									tags: [{ sittingId: "sit-migrated", place: 3, seq: 1 }]
								})
							],
							member,
							database,
							asSuperuser
						)
						assert.equal(okRun.status, 0, Arr.join(okRun.lines, "\n"))
						assert.ok(Str.includes('"ok":true')(Arr.join(okRun.lines, "\n")))
						return
					}

					const base: SchemaVariant = {
						withComputedLaw: false,
						withWeightsLaw: false,
						withSittingInequality: false,
						withDeleteProgram: false,
						withUpdateProgram: false
					}
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
					yield* fs.writeFileString(`${dir}/ledger.schema.ts`, ledgerSchema(base))
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "v1"],
						member,
						database
					)

					const checkDef = `CONSTRAINT "WeightsSumTo100" CHECK ("weightTotal" = 100::int4)`
					const checkDefEscaped = `CONSTRAINT \\"WeightsSumTo100\\" CHECK (\\"weightTotal\\" = 100::int4)`
					const checkJson = `{"definition":"${checkDefEscaped}","kind":"check","name":"WeightsSumTo100"}`
					const snapPath = `${dir}/migrations/${root}/1_v1/snapshot.json`
					const snap = yield* fs.readFileString(snapPath)
					const marker = `{"definition":"CONSTRAINT \\"CapPositive\\" CHECK (\\"cap\\" >= 1::int8)","kind":"check","name":"CapPositive"}`
					const stmtMarker = `, CONSTRAINT \\"CapPositive\\" CHECK (\\"cap\\" >= 1::int8)`
					assert.ok(Str.includes(marker)(snap), "Owner CapPositive CHECK marker found")
					assert.ok(Str.includes(stmtMarker)(snap), "Owner CREATE TABLE statement marker found")
					const snapWithParts = Str.replace(marker, `${marker},${checkJson}`)(snap)
					const snapWithStmt = Str.replace(
						stmtMarker,
						`${stmtMarker}, ${checkDefEscaped}`
					)(snapWithParts)
					yield* fs.writeFileString(snapPath, snapWithStmt)

					const v1Files = yield* sqlFilesIn(`${dir}/migrations/${root}/1_v1`)
					const ownerSql = Arr.findFirst(v1Files, (f) =>
						Str.includes('CREATE TABLE "Ledger"."Owner"')(f.sql)
					)
					assert.equal(ownerSql._tag, "Some", "Owner CREATE TABLE file found")
					if (ownerSql._tag === "Some") {
						const patchedSql = Str.replace(
							`CONSTRAINT "CapPositive" CHECK ("cap" >= 1::int8)`,
							`CONSTRAINT "CapPositive" CHECK ("cap" >= 1::int8), ${checkDef}`
						)(ownerSql.value.sql)
						yield* fs.writeFileString(
							`${dir}/migrations/${root}/1_v1/${ownerSql.value.name}`,
							patchedSql
						)
					}

					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)

					yield* fs.writeFileString(
						`${dir}/ledger.schema.ts`,
						ledgerSchema({ ...base, withWeightsLaw: true })
					)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "new", "grizzle.config.ts", "v2"],
						member,
						database
					)
					const v2Files = yield* sqlFilesIn(`${dir}/migrations/${root}/2_v2`)
					assert.ok(
						Arr.some(v2Files, (f) =>
							Str.includes(`ALTER TABLE "Ledger"."Owner" DROP CONSTRAINT "WeightsSumTo100"`)(f.sql)
						),
						`v2 drops pre-Option-2 WeightsSumTo100 CHECK constraint in place; got:\n${Arr.join(
							Arr.map(v2Files, (f) => `${f.name}: ${f.sql}`),
							"\n"
						)}`
					)
					assert.ok(
						!Arr.some(
							v2Files,
							(f) => Str.includes("WeightsSumTo100")(f.sql) && Str.includes("SELECT EXISTS")(f.sql)
						),
						"v2 emits zero redundant CheckLaw scan when valid CHECK already existed"
					)
					yield* runCli(checkoutRoot, dir, ["generate", "grizzle.config.ts"], member, database)
					yield* runCli(
						checkoutRoot,
						dir,
						["migrate", "grizzle.config.ts", "--lock-wait", "5"],
						member,
						database
					)
					const script = pgRunnerScript(checkoutRoot, dir)
					const okRun = yield* node(
						dir,
						script,
						[
							JSON.stringify({
								op: "saveOwner",
								owners: [{ owner: 1, cap: 5, mode: 0 }],
								items: [{ owner: 1, item: 1, weight: 100 }],
								cuts: [],
								served: [],
								graded: []
							})
						],
						member,
						database,
						asSuperuser
					)
					assert.equal(okRun.status, 0, Arr.join(okRun.lines, "\n"))
					assert.ok(Str.includes('"ok":true')(Arr.join(okRun.lines, "\n")))
				})
			),
	oracle: {
		kind: "specification",
		name: "Migrate.Draft.tableAltered drops table CheckConstraints in place; heldAsTableCheck omits redundant CheckLaw for exact already-validated CHECKs while unverified CheckLaw is separated from DropConstraint by -- grizzle: new-transaction"
	},
	box: "(scenario: drop-same-check-single-pk | drop-same-check-composite-pk | drop-plain-check-clean | drop-check-with-tightened-law-split)",
	kept: [],
	kills: []
})
