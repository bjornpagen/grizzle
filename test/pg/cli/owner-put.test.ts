/** Replacing a mutable owner retains its count and sum. A new key starts with the identity of each fold. */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { installerPassword, makeInstaller } from "#test/pg/adopt/adopt.fixtures.ts"
import { asSuperuser, copied, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the owner-put test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "owner-put",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Balances"
const installer = {
	kind: "installer",
	role: "BalancesInstaller",
	password: installerPassword
} as const

/** The project (test/fixtures/owner-put) in `dir`: its configuration and schema, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/owner-put`
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* copied(`${fixture}/balances.schema.ts`, `${dir}/balances.schema.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

const h14 = `{
 "format":"14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
 "levels":[{"name":"Balances","schema":"prior"}],
 "derived":{"tables":{"prior":{"account":{"relation":"Account"},"line":{"relation":"Line"}}}},
 "rosters":{}
}`

/** The owner has both a count and a signed fold at v1. A stale value must stop even a retry before copying. */
const crossOwners = (
	dir: string,
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(`${dir}/prior`)
		yield* fs.writeFileString(`${dir}/prior/snapshot.json`, h14)
		const sql = (text: string) => rows(member, database, text)
		const run = (argv: ReadonlyArray<string>) =>
			grizzle(checkoutRoot, dir, argv, member, database, installer)
		const draft = () => run(["migrate", "cross", "grizzle.config.ts", root, "--from", "prior"])
		const apply = () => run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		for (const stmt of [
			'CREATE ROLE "BalancesV1" NOLOGIN',
			'CREATE SCHEMA prior AUTHORIZATION "BalancesV1"',
			'CREATE TABLE prior.account (account bigint PRIMARY KEY, "limit" bigint NOT NULL, lines bigint NOT NULL, total text NOT NULL)',
			"CREATE TABLE prior.line (id bigint PRIMARY KEY, account bigint NOT NULL, amount bigint NOT NULL)",
			"INSERT INTO prior.account VALUES (33,70,1,'4'), (44,80,0,'0')",
			"INSERT INTO prior.line VALUES (4,33,12),(5,33,-17)"
		]) {
			yield* sql(stmt)
		}
		yield* sql('ALTER TABLE prior.account OWNER TO "BalancesV1"')
		yield* sql('ALTER TABLE prior.line OWNER TO "BalancesV1"')
		yield* sql(`GRANT USAGE ON SCHEMA prior TO "${installer.role}"`)
		yield* sql(`GRANT SELECT ON ALL TABLES IN SCHEMA prior TO "${installer.role}"`)
		const wrongType = yield* draft()
		assert.ok(
			wrongType.status !== 0 && Arr.some(wrongType.lines, (line) => Str.includes("total")(line)),
			"a stored total of another type refuses the draft"
		)
		yield* sql("ALTER TABLE prior.account ALTER COLUMN total TYPE bigint USING total::bigint")
		const crossed = yield* draft()
		assert.equal(crossed.status, 0, Arr.join(crossed.lines, "; "))
		const next = 'SELECT account,"limit",lines,total FROM "Balances"."Account" ORDER BY account'
		for (const [column, fix] of [
			["lines", "UPDATE prior.account SET lines=2 WHERE account=33"],
			["total", "UPDATE prior.account SET total=-5 WHERE account=33"]
		] as const) {
			const refusal = yield* apply()
			assert.ok(
				refusal.status !== 0 &&
					Arr.some(
						refusal.lines,
						(line) => Str.includes("stored total")(line) && Str.includes(column)(line)
					),
				Arr.join(refusal.lines, "; ")
			)
			assert.deepEqual(yield* sql(next), [], "neither owner was loaded on a mismatch")
			yield* sql(fix)
		}
		const valid = yield* apply()
		assert.equal(valid.status, 0, Arr.join(valid.lines, "; "))
		const again = yield* apply()
		assert.equal(again.status, 0, Arr.join(again.lines, "; "))
		const expected = ["33|70|2|-5", "44|80|0|0"]
		assert.deepEqual(
			yield* sql(next),
			expected,
			"signed total and empty identities agree after a retry"
		)
		assert.deepEqual(
			yield* sql('SELECT account,"limit",lines,total FROM prior.account ORDER BY account'),
			expected,
			"all source values remain intact"
		)
	})

const countedH14 = `{
 "format":"14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b",
 "levels":[{"name":"Balances","schema":"prior","laws":[
  {"law":"entries","described":{"kind":"family","order":"counted",
    "slots":{"owner":"Account","count":"lines"},
    "member":{"relation":"Line","selection":{"conjuncts":[]},"terms":[{"kind":"field","field":"account"}]}}},
  {"law":"sum","described":{"kind":"fold","monoid":"sum","family":{"owner":"Account","count":"lines"},
    "step":{"relation":"Line","selection":{"conjuncts":[]},"terms":[{"kind":"field","field":"account"},{"kind":"field","field":"amount"}]},
    "end":{"relation":"Account","selection":{"conjuncts":[]},"terms":[{"kind":"field","field":"account"},{"kind":"field","field":"total"}]}}}
 ]}],
 "derived":{"tables":{"prior":{"account":{"relation":"Account"},"line":{"relation":"Line"}}}},
 "constraintToLaw":{"tables":{
   "account":{"finish":{"kind":"foreignKey","laws":["entries","sum"]}},
   "line":{"previous":{"kind":"foreignKey","laws":["sum","entries"]}}
 }},
 "rosters":{}
}`

/** Two equal and opposite changes preserve both totals and both foreign keys. Only a check of every step detects them. */
const crossChain: typeof crossOwners = (dir, checkoutRoot, member, database) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* fs.makeDirectory(`${dir}/prior`)
		const snapshot = (data: string) => fs.writeFileString(`${dir}/prior/snapshot.json`, data)
		const sql = (text: string) => rows(member, database, text)
		const run = (argv: ReadonlyArray<string>) =>
			grizzle(checkoutRoot, dir, argv, member, database, installer)
		const draft = () => run(["migrate", "cross", "grizzle.config.ts", root, "--from", "prior"])
		const apply = () => run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		for (const stmt of [
			'CREATE ROLE "BalancesV1" NOLOGIN',
			'CREATE SCHEMA prior AUTHORIZATION "BalancesV1"',
			`CREATE TABLE prior.line (id bigint PRIMARY KEY, account bigint NOT NULL, amount bigint NOT NULL,
      pos bigint NOT NULL, following_pos bigint NOT NULL, prior_sum bigint NOT NULL, running bigint NOT NULL,
      predecessor bigint GENERATED ALWAYS AS (nullif(pos,0)-1) STORED,
      UNIQUE (account,pos,following_pos,running),
      CONSTRAINT previous FOREIGN KEY (account,predecessor,pos,prior_sum)
        REFERENCES prior.line (account,pos,following_pos,running) DEFERRABLE INITIALLY DEFERRED)`,
			`CREATE TABLE prior.account (account bigint PRIMARY KEY,"limit" bigint NOT NULL, lines bigint NOT NULL, total bigint NOT NULL,
      final_pos bigint GENERATED ALWAYS AS (nullif(lines,0)-1) STORED,
      CONSTRAINT finish FOREIGN KEY (account,final_pos,final_pos,total)
        REFERENCES prior.line (account,pos,following_pos,running) DEFERRABLE INITIALLY DEFERRED)`,
			'ALTER TABLE prior.account OWNER TO "BalancesV1"',
			'ALTER TABLE prior.line OWNER TO "BalancesV1"',
			"INSERT INTO prior.line VALUES (4,33,13,0,1,0,12),(5,33,-18,1,1,12,-5)",
			"INSERT INTO prior.account VALUES (33,70,2,-5), (44,80,0,0)",
			`GRANT USAGE ON SCHEMA prior TO "${installer.role}"`,
			`GRANT SELECT ON ALL TABLES IN SCHEMA prior TO "${installer.role}"`
		]) {
			yield* sql(stmt)
		}
		yield* snapshot(Str.replace('["entries","sum"]', '["entries","unrelated"]')(countedH14))
		const unproved = yield* draft()
		assert.ok(
			unproved.status !== 0 && Arr.some(unproved.lines, (l) => Str.includes("GZ1204")(l)),
			Arr.join(unproved.lines, "; ")
		)
		yield* snapshot(countedH14)
		yield* sql("ALTER TABLE prior.line ADD COLUMN __index_lines_abcdefghij bigint")
		const extra = yield* draft()
		assert.ok(
			extra.status !== 0 &&
				Arr.some(extra.lines, (l) => Str.includes("__index_lines_abcdefghij")(l)),
			Arr.join(extra.lines, "; ")
		)
		yield* sql("ALTER TABLE prior.line DROP COLUMN __index_lines_abcdefghij")
		const ready = yield* draft()
		assert.equal(ready.status, 0, Arr.join(ready.lines, "; "))
		const failed = yield* apply()
		assert.ok(
			failed.status !== 0 &&
				Arr.some(failed.lines, (l) => Str.includes("inconsistent H14 membership")(l)),
			Arr.join(failed.lines, "; ")
		)
		assert.deepEqual(yield* sql('SELECT id FROM "Balances"."Line"'), [])
		yield* sql("UPDATE prior.line SET amount=CASE id WHEN 4 THEN 12 ELSE -17 END")
		const done = yield* apply()
		assert.equal(done.status, 0, Arr.join(done.lines, "; "))
		assert.deepEqual(yield* sql('SELECT id,amount FROM "Balances"."Line" ORDER BY id'), [
			"4|12",
			"5|-17"
		])
		assert.deepEqual(
			yield* sql("SELECT pos,following_pos,prior_sum,running FROM prior.line ORDER BY id"),
			["0|1|0|12", "1|1|12|-5"]
		)
	})

const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./balances.schema.g.js"`,
		`const call = op => Effect.runPromise(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.accountsuser, deploymentId: "balances", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
		`const p = G.principal(T.accountsuser.roles.writer,{})`,
		`const limits = accounts => call(G.write(T.setLimits,{accounts},p))`,
		`const post = lines => call(G.write(T.post,{lines},p))`,
		`await limits([{account:11n,limit:50n}])`,
		`await post([{id:1n,account:11n,amount:19n},{id:2n,account:11n,amount:-4n}])`,
		`await limits([{account:11n,limit:25n},{account:22n,limit:30n}])`,
		`await limits([{account:11n,limit:25n}])`,
		`await post([{id:3n,account:11n,amount:6n}])`
	],
	"\n"
)

const sequence = (
	cross: typeof crossOwners,
	checkoutRoot: string,
	member: Parameters<typeof node>[3],
	database: string
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			yield* makeInstaller(member, database, installer.role)
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-owner-put-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, installer)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
			yield* cross(dir, checkoutRoot, member, database)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
			assert.deepEqual(
				yield* rows(
					member,
					database,
					`SELECT account,"limit",lines,total FROM "Balances"."Account" ORDER BY account`
				),
				["11|25|3|21", "22|30|0|0", "33|70|2|-5", "44|80|0|0"],
				"preserve counts and signed sums across replacement, replay, and a later append"
			)
		})
	)

export const replacingAnOwnerPreservesItsFolds = property.exhaust(
	finite((source) => source.draw(element(["stored totals", "counted membership"]))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(source) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* sequence(
							source === "stored totals" ? crossOwners : crossChain,
							checkoutRoot,
							clone.member,
							clone.name
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "only an insert initializes the counts and folds of an owner"
		},
		box: "signed sum, replacement, mixed batch, repeated replacement and another append",
		kept: [],
		kills: []
	}
)
