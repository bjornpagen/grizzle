/** Disjoint ranges and native PERIOD coverage across multiple rows, in both write directions. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	node,
	printedJson,
	jsonOf,
	copied,
	dropRoles,
	grizzle,
	client,
	query,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the temporal test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "temporal",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Calendar"

/** The project (test/fixtures/temporal) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/temporal`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/temporal.schema.ts`, `${dir}/temporal.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./temporal.schema.g.js"`,
		`const call = op => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.calendaruser, deploymentId: "temporal", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p=G.principal(T.calendaruser.roles.agent,{})`,
		`const write=async(op,row)=> { const r=await call(G.write(op,{rows:[row]},p));return r._tag==="Success" ? "ok":r.failure._tag }`,
		`const account=8n,id=10n,span={start:19781,end:19784},stay={start:19782,end:19783}`,
		`const publish=await write(T.publish,{id,account,span})`,
		`const book=await write(T.book,{id,account,stay})`,
		`const invalid=await write(T.book,{id:11n,account,stay:{start:19782,end:19782}})`,
		`const received=await call(G.read(T.bookings,{id},p))`,
		`const insert = async (program,rows) => {const result=await call(G.write(program,{rows},p)); return result._tag==="Success" ? "ok": result.failure._tag==="Refused"?[result.failure._tag,result.failure.constraint,result.failure.violating.tag]:result.failure._tag}`,
		`const uncovered=await insert(T.book,[{id:12n,account:99n,stay}])`,
		`const withdrawn=await insert(T.withdraw,[{id}])`,
		`const next={start:19784,end:19785}`,
		`const file = (batch,id,span) => insert(T.fileReturn,[{batch,id,form:1n,span}])`,
		`const season = (...rows) => insert(T.register,rows)`,
		`const years=[await season({id:1n,span}),await season({id:1n,span}),await season({id:2n,span:next},{id:3n,span:stay}),await season({id:4n,span:next})]`,
		`const cases=[await file(1n,1n,span),await file(1n,1n,span),await file(2n,1n,next),await file(2n,2n,stay),await file(2n,2n,next)]`,
		`console.log(JSON.stringify({uncovered,withdrawn,years,cases,publish,book,invalid,rows:received._tag==="Success"?received.success:received.failure._tag},(_,v)=>typeof v==="bigint"?String(v):v))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof client>[0], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-temporal-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const modulePath = `${dir}/temporal.schema.ts`
			const fixture = `${checkoutRoot}/test/fixtures/temporal`
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/unindexed.schema.ts`)
			)
			const denied = yield* run(["generate", "grizzle.config.ts"])
			assert.ok(
				denied.status !== 0 && Arr.some(denied.lines, (line) => Str.includes("GZ0401")(line)),
				"coverage needs a matching temporal key"
			)
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/temporal.schema.ts`)
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const c = yield* client(member, database)
			const sql = (statement: string) => stateOf(c, statement)
			const windows = `"Calendar"."Window"`
			const bookings = `"Calendar"."Booking"`
			assert.equal(yield* sql("BEGIN"), "ok", "begin coverage check")
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (1, 7, '[2026-01-02,2026-01-05)')`
				),
				"ok",
				"check coverage at commit"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (1, 7, '[2026-01-01,2026-01-03)'), (2, 7, '[2026-01-03,2026-01-06)')`
				),
				"ok",
				"adjacent periods"
			)
			assert.equal(yield* sql("COMMIT"), "ok", "the union covers the whole stay")
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (3, 9, '[2026-01-03,2026-01-04)')`
				),
				"23P01",
				"disjoint even for distinct accounts"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 7, '[2026-01-05,2026-01-07)')`
				),
				"23503",
				"overlap alone cannot cover a stay"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 9, '[2026-01-01,2026-01-03)')`
				),
				"23503",
				"the equality columns must agree"
			)
			assert.equal(
				yield* sql(`DELETE FROM ${windows} WHERE id=1`),
				"23503",
				"a parent cannot leave a gap"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${windows} (id, account, span) VALUES (3, 7, '[2026-01-07,2026-01-10)')`
				),
				"ok",
				"another valid window beyond a gap"
			)
			assert.equal(
				yield* sql(
					`INSERT INTO ${bookings} (id, account, stay) VALUES (2, 7, '[2026-01-05,2026-01-08)')`
				),
				"23503",
				"covered endpoints with a gap between them"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${windows}`),
				["3"],
				"the three non-overlapping windows remain"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${bookings}`),
				["1"],
				"only the covered booking remains"
			)
			const answer = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answer.status, 0, Arr.join(answer.lines, "; "))
			assert.deepEqual(
				printedJson(answer),
				jsonOf({
					uncovered: ["Refused", "constraint Calendar.Booked", "NotReported"],
					withdrawn: ["Refused", "constraint Calendar.Booked", "NotReported"],
					years: ["ok", "ok", ["Refused", "constraint Calendar.SeasonSpan", "Confirmed"], "ok"],
					cases: [
						"ok",
						"ok",
						["Refused", "unique constraint Calendar.ReturnId", "Confirmed"],
						["Refused", "constraint Calendar.ReturnPeriod", "Confirmed"],
						"ok"
					],
					publish: "ok",
					book: "ok",
					invalid: "InputRefused",
					rows: [{ account: "8", stay: { start: 19782, end: 19783 } }]
				}),
				"the generated login writes and reads a leap day with an exclusive end"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${windows} WHERE id=10`),
				["1"],
				"withdrawing a booked window rolls back at commit"
			)
			assert.deepEqual(
				yield* query(c, `SELECT count(*) FROM ${bookings} WHERE id=12`),
				["0"],
				"an uncovered booking rolls back at commit"
			)
			assert.deepEqual(
				yield* query(c, `SELECT id FROM "Calendar"."Season" ORDER BY id`),
				["1", "4"],
				"the overlapping batch rolls back its adjacent season too"
			)
			assert.deepEqual(
				yield* query(c, `SELECT batch,id,span FROM "Calendar"."Return" ORDER BY batch,id`),
				["1|1|[2024-02-28,2024-03-02)", "2|2|[2024-03-02,2024-03-03)"],
				"only the nonconflicting returns reached the database"
			)
		})
	)

export const coverageByAdjacentWindows = property.exhaust(
	finite((source) =>
		source.draw(element(["two adjacent parent ranges and a child spanning both"]))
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
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "a PERIOD reference requires coverage by the matching parent ranges at commit"
		},
		box: "disjoint windows, coverage, a missing temporal key and a rejected deletion",
		kept: [],
		kills: []
	}
)
