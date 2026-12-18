/** Competing writers of one key must agree on the holder. A new key is independent.
 * A table with no such declaration still checks replay equality. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the first-writer test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "first-writer",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Claims"

/** The project (test/fixtures/first-writer) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/first-writer`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/first-writer.schema.ts`, `${dir}/first-writer.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./first-writer.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.jobs, deploymentId: "first-writer", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.jobs.roles.worker, {})`,

		`const claim = async (job,holder) => { const r = await call(G.write(T.claim,{job,holder},p)); if(r._tag!=="Success"||r.success.winner.length!==1) throw new Error("expected one holder: "+JSON.stringify(r,(_,v)=>typeof v==="bigint"?String(v):v)); return r.success.winner[0].holder }`,
		`const store = async (holder) => { const r = await call(G.write(T.store,{rows:[{job:1n,holder,label:'valid'}]},p)); return r._tag==="Success"?"ok":r.failure._tag }`,
		`const [a,b] = await Promise.all([claim(1n,11n),claim(1n,12n)])`,
		`const duplicate = await call(G.write(T.claim,{job:3n,holder:a},p))`,
		`const invalid = await call(G.write(T.store,{rows:[{job:1n,holder:2n,label:'valid'},{job:2n,holder:3n,label:'1'}]},p))`,
		`const out = { invalid:invalid._tag==="Failure" && invalid.failure._tag==="Refused"?[invalid.failure.constraint,invalid.failure.violating.tag]:"wrong",duplicate:duplicate._tag==="Failure"?duplicate.failure._tag:"wrong",afterConflict:await claim(3n,15n),contenders: Number(a===11n || a===12n), agreed: Number(a===b), unchanged: Number(a===await claim(1n,13n)), independent:await claim(2n,14n), ordinary:[await store(1n),await store(1n),await store(2n)] }`,
		`console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? String(v) : v)))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-first-writer-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const modulePath = `${dir}/first-writer.schema.ts`
			const fixture = `${checkoutRoot}/test/fixtures/first-writer`
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/unclocked.schema.ts`)
			)
			const denied = yield* run(["generate", "grizzle.config.ts"])
			assert.ok(
				denied.status !== 0 && Arr.some(denied.lines, (line) => Str.includes("GZ0708")(line)),
				"a conflicting read outside the lock group must be refused"
			)
			yield* fs.writeFileString(
				modulePath,
				yield* fs.readFileString(`${fixture}/first-writer.schema.ts`)
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				printedJson(answered),
				jsonOf({
					invalid: ["column Claims.Ordinary.label pattern", "NotReported"],
					duplicate: "Refused",
					afterConflict: "15",
					contenders: 1,
					agreed: 1,
					unchanged: 1,
					independent: "14",
					ordinary: ["ok", "ok", "Refused"]
				}),
				"the same holder wins every read-back, only on the declared key"
			)
		})
	)

export const firstWriterKeepsTheClaim = property.exhaust(
	finite((source) => source.draw(element(["two claimants and a later submission"]))),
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
			name: "a first-writer key answers every competing writer with the existing row"
		},
		box: "concurrent claims, a retry, an independent key and a conflicting ordinary insert",
		kept: [],
		kills: []
	}
)
