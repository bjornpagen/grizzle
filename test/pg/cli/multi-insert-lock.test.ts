/**
 * Multi-insert commit probes (`PlanProbeOverSeveralInserts`, `lockedArrivals`) and derived-parent commit probes over
 * mutable base tables and `SetLet` aggregations (`childProbes` / `PlanLockingProbe`) on stock PostgreSQL 19 under
 * live `pg_plan_advice` (`planAdvice: "on"`):
 *
 * 1. `addTwoPlainChildren` (`plainArrivals`, 2 strata inserting into `PlainChild` with `PlainChild(code) ⊆ PlainParent(code)`):
 *    - both strata valid -> commits and stores all rows;
 *    - stratum 1 missing parent or stratum 2 missing parent -> refused 23514, nothing stored.
 * 2. `addTag` (`childProbes` over derived parent `ActiveItem` reading mutable `LiveItem` where `active = true`):
 *    - active `LiveItem` -> commits;
 *    - inactive or missing `LiveItem` -> refused 23514, nothing stored.
 * 3. `addClaim` (`childProbes` over derived parent `ActiveTop` joining mutable `LiveItem` with an aggregating `SetLet`
 *    query `maxStep` computing `max(seq)`, mirroring `ClockReach`/`priorParts`):
 *    - active `LiveItem` at `max(seq)` -> commits;
 *    - inactive `LiveItem` or non-max `seq` -> refused 23514, nothing stored.
 * 4. `addTwoModChildren` (`lockedArrivals`, 2 strata inserting into `ModChild` with mutable parent `ModParent`,
 *    `FOR KEY SHARE` over a `UNION` inside `q_s AS MATERIALIZED`):
 *    - both strata valid -> commits and stores all rows;
 *    - stratum 1 missing parent or stratum 2 missing parent -> refused 23514, nothing stored;
 *    - all judge queries execute cleanly under `planAdvice: "on"` with `pg_plan_advice` loaded.
 *
 * Oracle: the inclusion dependencies' specifications over the committed rows, plus PostgreSQL 19 `pg_plan_advice`
 * matching every judge function's emitted plan advice.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import {
	dropRoles,
	grizzleDescribed,
	rowArraySql,
	rowParamSpec
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "multi-insert-lock",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "MultiLock"

const LiveItems = g.lockGroup("LiveItems", { id: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)
const ModParents = g.lockGroup("ModParents", { id: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)

const PlainParent = g.relation("PlainParent", { id: g.int4, code: g.int4 }, (r) => [r.id])
const PlainChild = g.relation("PlainChild", { id: g.int4, code: g.int4 }, (r) => [r.id])

const LiveItem = g.mutable(LiveItems, "LiveItem", { id: g.int4, active: g.bool }, (r) => [r.id])
const Tag = g.relation("Tag", { id: g.int4, item: g.int4 }, (r) => [r.id])

const Step = g.relation("Step", { grp: g.int4, seq: g.int4 }, (r) => [r.grp, r.seq])
const Claim = g.relation("Claim", { id: g.int4, grp: g.int4, seq: g.int4 }, (r) => [r.id])

const ModParent = g.mutable(ModParents, "ModParent", { id: g.int4, val: g.int4 }, (r) => [r.id])
const ModChild = g.relation("ModChild", { id: g.int4, parent: g.int4 }, (r) => [r.id])

const Base = g.schema(
	"MultiLockBase",
	[PlainParent, PlainChild, LiveItem, Tag, Step, Claim, ModParent, ModChild],
	[LiveItems, ModParents]
)

const maxStep = g.query("maxStep", Base).rule((r) => {
	const { grp, seq } = r.vars({ s: Step }).s
	return r.atom(Step, { grp, seq }).project({ grp, top: r.max(seq) })
})

const ActiveItem = g.derivedRelation("ActiveItem", (r) => {
	const { id } = r.vars({ item: LiveItem }).item
	return r.atom(LiveItem, { id, active: true }).project({ id })
})

const ActiveTop = g.derivedRelation("ActiveTop", (r) => {
	const { id } = r.vars({ item: LiveItem }).item
	const { top } = r.vars({ ms: maxStep.bind({}) }).ms
	return r
		.atom(LiveItem, { id, active: true })
		.atom(maxStep.bind({}), { grp: id, top })
		.project({ grp: id, seq: top })
})

const plainChildInParent = g.inclusion(
	"plainChildInParent",
	g.hidden,
	g.on(PlainChild, (r) => [r.code]),
	g.on(PlainParent, (r) => [r.code])
)

const tagInActive = g.inclusion(
	"tagInActive",
	g.hidden,
	g.on(Tag, (r) => [r.item]),
	g.on(ActiveItem, (r) => [r.id])
)

const claimInActiveTop = g.inclusion(
	"claimInActiveTop",
	g.hidden,
	g.on(Claim, (r) => [r.grp, r.seq]),
	g.on(ActiveTop, (r) => [r.grp, r.seq])
)

const modChildInModParent = g.inclusion(
	"modChildInModParent",
	g.hidden,
	g.on(ModChild, (r) => [r.parent]),
	g.on(ModParent, (r) => [r.id])
)

const MultiLock = g.layer(
	root,
	[Base],
	[ActiveItem, ActiveTop],
	[plainChildInParent, tagInActive, claimInActiveTop, modChildInModParent]
)

const seedParents = g.updateProgram(
	"seedParents",
	MultiLock,
	g.call,
	g
		.transition(MultiLock)
		.params({
			plain: g.relationParam({ id: g.int4, code: g.int4 }),
			live: g.relationParam({ id: g.int4, active: g.bool }),
			mod: g.relationParam({ id: g.int4, val: g.int4 })
		})
		.changes((u, p) => [
			u.insert(PlainParent, p.plain),
			u.insert(LiveItem, p.live),
			u.insert(ModParent, p.mod)
		]),
	[],
	[],
	() => []
)

const addPlainA = g
	.transition(MultiLock)
	.params({ a: g.relationParam({ id: g.int4, code: g.int4 }) })
	.changes((u, p) => [u.insert(PlainChild, p.a)])

const addPlainB = g
	.transition(MultiLock)
	.params({ b: g.relationParam({ id: g.int4, code: g.int4 }) })
	.changes((u, p) => [u.insert(PlainChild, p.b)])

const addTwoPlainChildren = g.updateProgram(
	"addTwoPlainChildren",
	MultiLock,
	g.call,
	g.sequential(addPlainA, addPlainB),
	[],
	[],
	() => []
)

const addTag = g.updateProgram(
	"addTag",
	MultiLock,
	g.call,
	g
		.transition(MultiLock)
		.params({ rows: g.relationParam({ id: g.int4, item: g.int4 }) })
		.changes((u, p) => [u.insert(Tag, p.rows)]),
	[],
	[],
	() => []
)

const addClaim = g.updateProgram(
	"addClaim",
	MultiLock,
	g.call,
	g
		.transition(MultiLock)
		.params({ rows: g.relationParam({ id: g.int4, grp: g.int4, seq: g.int4 }) })
		.changes((u, p) => [u.insert(Claim, p.rows)]),
	[],
	[],
	() => []
)

const addModA = g
	.transition(MultiLock)
	.params({ a: g.relationParam({ id: g.int4, parent: g.int4 }) })
	.changes((u, p) => [u.insert(ModChild, p.a)])

const addModB = g
	.transition(MultiLock)
	.params({ b: g.relationParam({ id: g.int4, parent: g.int4 }) })
	.changes((u, p) => [u.insert(ModChild, p.b)])

const addTwoModChildren = g.updateProgram(
	"addTwoModChildren",
	MultiLock,
	g.call,
	g.sequential(addModA, addModB),
	[],
	[],
	() => []
)

const worker = g.principal(
	"worker",
	MultiLock,
	[],
	[],
	[seedParents, addTwoPlainChildren, addTag, addClaim, addTwoModChildren],
	[],
	[],
	[
		g.policy(PlainParent, g.allTuples),
		g.policy(PlainChild, g.allTuples),
		g.policy(LiveItem, g.allTuples),
		g.policy(Tag, g.allTuples),
		g.policy(Step, g.allTuples),
		g.policy(Claim, g.allTuples),
		g.policy(ModParent, g.allTuples),
		g.policy(ModChild, g.allTuples)
	],
	[],
	[]
)

const app = g.loginRole("app", MultiLock, [worker], 4, 1000)

const multiLockInput = (): string => {
	const described = descOf(repoRoot, [
		{ module: "MultiLock.schema.ts", export: "LiveItems", value: LiveItems },
		{ module: "MultiLock.schema.ts", export: "ModParents", value: ModParents },
		{ module: "MultiLock.schema.ts", export: "PlainParent", value: PlainParent },
		{ module: "MultiLock.schema.ts", export: "PlainChild", value: PlainChild },
		{ module: "MultiLock.schema.ts", export: "LiveItem", value: LiveItem },
		{ module: "MultiLock.schema.ts", export: "Tag", value: Tag },
		{ module: "MultiLock.schema.ts", export: "Step", value: Step },
		{ module: "MultiLock.schema.ts", export: "Claim", value: Claim },
		{ module: "MultiLock.schema.ts", export: "ModParent", value: ModParent },
		{ module: "MultiLock.schema.ts", export: "ModChild", value: ModChild },
		{ module: "MultiLock.schema.ts", export: "Base", value: Base },
		{ module: "MultiLock.schema.ts", export: "maxStep", value: maxStep },
		{ module: "MultiLock.schema.ts", export: "ActiveItem", value: ActiveItem },
		{ module: "MultiLock.schema.ts", export: "ActiveTop", value: ActiveTop },
		{ module: "MultiLock.schema.ts", export: "plainChildInParent", value: plainChildInParent },
		{ module: "MultiLock.schema.ts", export: "tagInActive", value: tagInActive },
		{ module: "MultiLock.schema.ts", export: "claimInActiveTop", value: claimInActiveTop },
		{ module: "MultiLock.schema.ts", export: "modChildInModParent", value: modChildInModParent },
		{ module: "MultiLock.schema.ts", export: "MultiLock", value: MultiLock },
		{ module: "MultiLock.schema.ts", export: "seedParents", value: seedParents },
		{ module: "MultiLock.schema.ts", export: "addTwoPlainChildren", value: addTwoPlainChildren },
		{ module: "MultiLock.schema.ts", export: "addTag", value: addTag },
		{ module: "MultiLock.schema.ts", export: "addClaim", value: addClaim },
		{ module: "MultiLock.schema.ts", export: "addTwoModChildren", value: addTwoModChildren },
		{ module: "MultiLock.schema.ts", export: "worker", value: worker },
		{ module: "MultiLock.schema.ts", export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`MultiLock schema describes cleanly: ${described.kind === "described" ? "" : JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

const readRole = (c: Pg.Client) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_${root}\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s read role`)
	)

/** Call a write function in its own transaction as the principal's read role with `pg_plan_advice` loaded. */
const callWrite = (
	member: PgMember,
	database: string,
	role: string,
	fnName: string,
	argsSql: ReadonlyArray<string>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const c = yield* client(member, database)
			yield* query(c, "LOAD 'pg_plan_advice'")
			yield* query(c, "BEGIN")
			yield* query(c, `SET LOCAL ROLE "${role}"`)
			yield* query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
			const state = yield* stateOf(c, `SELECT ${fnName}(${Arr.join(argsSql, ", ")})`)
			yield* stateOf(c, state === "ok" ? "COMMIT" : "ROLLBACK")
			return state
		})
	)

const installed = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-multi-insert-lock-" })
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* fs.writeFileString(`${dir}/MultiLock.desc`, multiLockInput())
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["MultiLock.schema.ts"], planAdvice: "on", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		yield* Effect.forEach(
			[
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"],
				["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			],
			(argv) =>
				Effect.map(
					grizzleDescribed(checkoutRoot, dir, [`${dir}/MultiLock.desc`], argv, member, database),
					(ran) =>
						assert.equal(
							ran.status,
							0,
							`grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
						)
				)
		)
		const generated = yield* fs.readFileString(`${dir}/MultiLock.schema.g.js`)
		return { dir, generated }
	})

/** Look up a lowered write function's schema-qualified name in the generated module by its export name. */
const fnForProgram = (generated: string, exportName: string): string => {
	const after = defined(
		Str.split(generated, `export const ${exportName}`)[1],
		`export ${exportName}`
	)
	const chunk = Str.slice(0, 1600)(after)
	const marker = `\\"__grizzle__${root}\\".`
	const parts = Str.split(chunk, marker)
	const tail = defined(parts[1], `${exportName}'s write function in ${chunk}`)
	const fn = defined(Str.split(tail, "(")[0], `${exportName}'s function ident`)
	return `"__grizzle__${root}".${fn}`
}

/** Parameter composite specs of a multi-argument write function, in positional order. */
const fnParamSpecs = (c: Pg.Client, fnName: string) =>
	Effect.map(
		query(
			c,
			`SELECT pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), coalesce((SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped), '') FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) JOIN pg_catalog.pg_type t ON t.oid = u.arg_oid JOIN pg_catalog.pg_type e ON e.oid = t.typelem WHERE format('%I.%I', n.nspname, p.proname) = '${fnName}' ORDER BY u.ord`
		),
		(rows) =>
			Arr.map(rows, (row) => {
				const [arrayType, elemType = "", attrs = ""] = Str.split(row, "|")
				return {
					arrayType,
					elemType,
					attributes: attrs === "" ? [] : Str.split(attrs, ",")
				}
			})
	)

export const multiInsertAndLockProbesHoldOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["e2e"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* Effect.gen(function* () {
							const { generated } = yield* installed(checkoutRoot, clone.member, clone.name)
							const admin = yield* client(clone.member, clone.name)
							const role = yield* readRole(admin)

							const seedFn = fnForProgram(generated, "seedParents")
							const plainFn = fnForProgram(generated, "addTwoPlainChildren")
							const tagFn = fnForProgram(generated, "addTag")
							const claimFn = fnForProgram(generated, "addClaim")
							const modFn = fnForProgram(generated, "addTwoModChildren")

							const seedSpecs = yield* fnParamSpecs(admin, seedFn)
							const [sLive, sMod, sPlain] = seedSpecs
							assert.equal(seedSpecs.length, 3, "seedParents has 3 relation params")
							const seedState = yield* callWrite(clone.member, clone.name, role, seedFn, [
								rowArraySql(defined(sLive, "live spec"), [
									{ active: "true", id: "1" },
									{ active: "false", id: "2" }
								]),
								rowArraySql(defined(sMod, "mod spec"), [
									{ id: "100", val: "1" },
									{ id: "200", val: "2" }
								]),
								rowArraySql(defined(sPlain, "plain spec"), [
									{ code: "10", id: "1" },
									{ code: "20", id: "2" }
								])
							])
							assert.equal(seedState, "ok", "seedParents commits")
							yield* query(
								admin,
								`INSERT INTO "MultiLockBase"."Step" ("grp", "seq") VALUES (1, 1), (1, 2), (2, 1)`
							)

							const plainSpecs = yield* fnParamSpecs(admin, plainFn)
							const [pa, pb] = plainSpecs
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, plainFn, [
									rowArraySql(defined(pa, "a"), [{ code: "10", id: "1" }]),
									rowArraySql(defined(pb, "b"), [{ code: "20", id: "2" }])
								]),
								"ok",
								"addTwoPlainChildren accepts valid rows across both strata"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, plainFn, [
									rowArraySql(defined(pa, "a"), [{ code: "999", id: "3" }]),
									rowArraySql(defined(pb, "b"), [{ code: "20", id: "4" }])
								]),
								"23514",
								"addTwoPlainChildren refuses missing parent in stratum 1"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, plainFn, [
									rowArraySql(defined(pa, "a"), [{ code: "10", id: "5" }]),
									rowArraySql(defined(pb, "b"), [{ code: "999", id: "6" }])
								]),
								"23514",
								"addTwoPlainChildren refuses missing parent in stratum 2"
							)
							assert.deepEqual(
								yield* query(admin, `SELECT id FROM "MultiLockBase"."PlainChild" ORDER BY id`),
								["1", "2"],
								"PlainChild holds only the committed call's rows"
							)

							const tagSpec = yield* rowParamSpec(admin, tagFn)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, tagFn, [
									rowArraySql(tagSpec, [{ id: "1", item: "1" }])
								]),
								"ok",
								"addTag accepts active LiveItem"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, tagFn, [
									rowArraySql(tagSpec, [{ id: "2", item: "2" }])
								]),
								"23514",
								"addTag refuses inactive LiveItem"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, tagFn, [
									rowArraySql(tagSpec, [{ id: "3", item: "99" }])
								]),
								"23514",
								"addTag refuses missing LiveItem"
							)
							assert.deepEqual(
								yield* query(admin, `SELECT id FROM "MultiLockBase"."Tag" ORDER BY id`),
								["1"],
								"Tag holds only active item's tag"
							)

							const claimSpec = yield* rowParamSpec(admin, claimFn)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, claimFn, [
									rowArraySql(claimSpec, [{ grp: "1", id: "1", seq: "2" }])
								]),
								"ok",
								"addClaim accepts active LiveItem at max(seq)"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, claimFn, [
									rowArraySql(claimSpec, [{ grp: "1", id: "2", seq: "1" }])
								]),
								"23514",
								"addClaim refuses non-max seq"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, claimFn, [
									rowArraySql(claimSpec, [{ grp: "2", id: "3", seq: "1" }])
								]),
								"23514",
								"addClaim refuses inactive LiveItem even at max(seq)"
							)
							assert.deepEqual(
								yield* query(admin, `SELECT id FROM "MultiLockBase"."Claim" ORDER BY id`),
								["1"],
								"Claim holds only valid active-top claim"
							)

							const modSpecs = yield* fnParamSpecs(admin, modFn)
							const [ma, mb] = modSpecs
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, modFn, [
									rowArraySql(defined(ma, "a"), [{ id: "1", parent: "100" }]),
									rowArraySql(defined(mb, "b"), [{ id: "2", parent: "200" }])
								]),
								"ok",
								"addTwoModChildren accepts valid rows across both strata under FOR KEY SHARE + pg_plan_advice"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, modFn, [
									rowArraySql(defined(ma, "a"), [{ id: "3", parent: "999" }]),
									rowArraySql(defined(mb, "b"), [{ id: "4", parent: "200" }])
								]),
								"23514",
								"addTwoModChildren refuses missing parent in stratum 1"
							)
							assert.equal(
								yield* callWrite(clone.member, clone.name, role, modFn, [
									rowArraySql(defined(ma, "a"), [{ id: "5", parent: "100" }]),
									rowArraySql(defined(mb, "b"), [{ id: "6", parent: "999" }])
								]),
								"23514",
								"addTwoModChildren refuses missing parent in stratum 2"
							)
							assert.deepEqual(
								yield* query(admin, `SELECT id FROM "MultiLockBase"."ModChild" ORDER BY id`),
								["1", "2"],
								"ModChild holds only the committed call's rows"
							)

							const judgeDefs = yield* query(
								admin,
								`SELECT p.proname || '|' || pg_catalog.pg_get_functiondef(p.oid) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'j\\_\\_%' ORDER BY p.proname`
							)
							assert.equal(
								judgeDefs.length,
								4,
								`expected 4 deduplicated judge functions, got ${judgeDefs.length}`
							)
							assert.ok(
								Arr.some(
									judgeDefs,
									(d) => Str.includes("FOR KEY SHARE")(d) && Str.includes("UNION")(d)
								),
								"at least one judge function runs a FOR KEY SHARE locking probe over a UNION"
							)

							yield* Effect.forEach(judgeDefs, (def) =>
								Effect.gen(function* () {
									const [proname] = Str.split(def, "|")
									const body = Str.slice(proname.length + 1)(def)
									const adviceStart = defined(
										Str.split(body, "SET LOCAL pg_plan_advice.advice = E'")[1],
										`${proname} advice in ${body}`
									)
									const advice = defined(Str.split(adviceStart, "';")[0], `${proname} advice end`)
									const selectLine = defined(
										Arr.findFirst(Str.split(body, "\n"), Str.includes(" INTO __keys ")).pipe(
											Option.getOrUndefined
										),
										`${proname} SELECT line in ${body}`
									)
									const sql = Str.replace(" INTO __keys ", " ")(Str.trim(selectLine))
									const argTypes = yield* query(
										admin,
										`SELECT pg_catalog.format_type(u.arg_oid, NULL) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) WHERE n.nspname = '__grizzle__${root}' AND p.proname = '${proname}' ORDER BY u.ord`
									)
									const boundSql = Arr.reduce(
										Arr.map(argTypes, (t, idx) => [idx + 1, t] as const),
										sql,
										(acc, [i, t]) => Str.replace(`$${i}`, `'{}'::${t}`)(acc)
									)
									const explainClient = yield* client(clone.member, clone.name)
									yield* query(explainClient, "LOAD 'pg_plan_advice'")
									yield* query(explainClient, "BEGIN")
									yield* Effect.promise(() =>
										explainClient.query(
											"SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)",
											[advice]
										)
									)
									const plan = yield* query(explainClient, `EXPLAIN (PLAN_ADVICE) ${boundSql}`)
									yield* query(explainClient, "ROLLBACK")
									const planText = Arr.join(plan, "\n")
									assert.ok(
										Str.includes("/* matched */")(planText),
										`${proname} advice did not match:\nadvice=${advice}\nplan=\n${planText}`
									)
									assert.ok(
										!Str.includes("/* not matched */")(planText) &&
											!Str.includes("/* failed */")(planText) &&
											!Str.includes("/* conflicting */")(planText),
										`${proname} had unmatched/failed/conflicting advice:\nadvice=${advice}\nplan=\n${planText}`
									)
								})
							)
						}).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "inclusion dependencies over multi-insert plain/locking probes and derived parents over mutable/aggregated bases under PostgreSQL 19 pg_plan_advice"
		},
		box: "multi-insert plainArrivals, derived parent over mutable base, derived parent over mutable base + SetLet GroupBy, and multi-insert lockedArrivals FOR KEY SHARE over UNION on live PG 19 with planAdvice on",
		kept: [],
		kills: []
	}
)
