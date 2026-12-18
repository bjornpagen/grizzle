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
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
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
const Owner = g.relation("Owner", {edition:g.int8, code:g.str.bytes(12), members:g.accumulated(g.natural,g.Monoid.count)}, x=>[x.edition,x.code])
const Item = g.relation("Item",{revision:g.int8,code:g.str.bytes(12),idx:g.int8},x=>[x.revision,x.code,x.idx])
export const Ledger = g.schema("Ledger",[Owner,Item],[
 g.counted("countItems",g.hidden,g.on(Item,x=>[x.revision,x.code]),g.slots(Owner,x=>x.members)),
 g.tupleConstraint("oneItem",g.hidden,Owner,x=>g.eq(x.members,1n))
])
export const publish=g.updateProgram("publish",Ledger,g.call,
 g.transition(Ledger).params({owners:g.tuplesOf(Owner),items:g.tuplesOf(Item)}).changes((u,p)=>[u.insert(Owner,p.owners),u.insert(Item,p.items)]),
 [],[],()=>[])
export const writer = g.principal("writer",Ledger,[],[],[publish],[],[],[g.policy(Owner,g.allTuples),g.policy(Item,g.allTuples)],[],[])
export const ledger_app=g.loginRole("ledger_app",Ledger,[writer],4,10000)
`

const compositeClient = `import { Effect } from "effect"
import * as G from "@bjornpagen/grizzle/run"
import * as T from "./ledger.schema.g.js"
const p=G.principal(T.ledger_app.roles.writer,{})
const send = async (owners,items) => {
 const result=await Effect.runPromise(Effect.result(G.write(T.publish,{owners,items},p)).pipe(G.Deadline.within("20 seconds"),Effect.provide(G.NodeDb.layer({login:T.ledger_app,deploymentId:"keys",reach:{tag:"Socket",directory:process.env.PGHOST,port:Number(process.env.PGPORT),database:process.env.PGDATABASE},credential:{tag:"Peer"},host:{tag:"LongLived"}}))))
 return result._tag==="Success" ? "ok" : result.failure._tag + "/" + result.failure.constraint
}
const a={edition:11n,code:"a"}
const b={edition:11n,code:"b"}
const c={edition:12n,code:"a"}
const item=(x,idx)=>({revision:x.edition,code:x.code,idx})
console.log([await send([a],[]), await send([a,b,c],[item(a,0n),item(b,0n),item(c,0n)]), await send([],[item(c,1n)])].join(","))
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
							"Refused/constraint Ledger.oneItem,ok,Refused/constraint Ledger.oneItem"
						)
						assert.deepEqual(
							yield* rows(
								member,
								database,
								'SELECT edition,code,members FROM "Ledger"."Owner" ORDER BY edition,code'
							),
							["11|a|1", "11|b|1", "12|a|1"]
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "a changed owner is looked up by all primary key columns in canonical heading order"
		},
		box: "direct arrivals and later family advances on composite keys",
		kept: [],
		kills: []
	}
)
