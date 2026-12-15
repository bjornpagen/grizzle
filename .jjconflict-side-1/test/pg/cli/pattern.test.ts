/**
 * QTI's caller patterns on stock PostgreSQL 19, through the public command line and the module it generates
 * (test/fixtures/pattern): a read matches each document's title by the caller's pattern under its mode (case-insensitive;
 * `.` stopping at a line break unless the pattern is dot-all), and a write tagging the documents its caller's pattern
 * matches admits the pattern before its first statement, a source restating its options or one ARE refuses answered
 * as the call's refusal, never a failure mid-statement.
 *
 * It runs the engine the Idris gate built in the checkout, so it states no kill: a mutant's copy has no engine.
 *
 * Oracle: the specification, desc.ts's Type pattern and MatchFlag and the write function's pattern guard; the
 * matched documents stated by hand.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, copied, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the pattern test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "pattern",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Patterns"

/** The project (test/fixtures/pattern) in `dir`: its configuration and schemas, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (checkoutRoot: string, dir: string) {
	const fs = yield* FileSystem.FileSystem
	const fixture = `${checkoutRoot}/test/fixtures/pattern`
	yield* fs.makeDirectory(`${dir}/qti`)
	for (const file of yield* fs.readDirectory(`${fixture}/qti`)) {
		yield* copied(`${fixture}/qti/${file}`, `${dir}/qti/${file}`)
	}
	yield* copied(`${fixture}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/**
 * Each read's documents and each write's outcome, as the client prints them: "^al" caseless matches Alpha and
 * "alps\nx"; "^alps.x$" matches nothing until dot-all lets `.` take the line break; a source PostgreSQL refuses ("(")
 * is the read's InputRefused at its path; the write tags beta by "^B" caseless, tags nothing by "^z", and refuses an
 * embedded option, a director and an invalid source as InputRefused at `like`, before its first statement.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const expected = JSON.stringify({
=======
const expected: Printed = {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const expected: Printed = {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const expected: Printed = {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	docs: "Success",
	reads: [
		["^al", ["1", "3"]],
		["^alps.x$", []],
		["^alps.x$ dot-all", ["3"]],
		["( refused", 'InputRefused ["like"]']
	],
	writes: [
		["^B", "Success"],
		["^z", "Success"],
		["(?i)a", 'InputRefused ["like"]'],
		["***=a", 'InputRefused ["like"]'],
		["(", 'InputRefused ["like"]']
	],
	tags: ["2:t"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
})
=======
}
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
}
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The documents written, each read under its pattern, the write tagging under a valid pattern and under two refused
 * ones, and the tags: one JSON line.
 */
const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./qti/Patterns.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.patterns_app, deploymentId: "pattern", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const p = G.principal(T.patterns_app.roles.patterns_app_reader, {})`,
		`const tagOf = (r) => r._tag === "Failure" ? (r.failure._tag === "InputRefused" ? "InputRefused " + JSON.stringify(r.failure.fault.path) : r.failure._tag) : r._tag === "Defect" ? "Defect " + r.e : r._tag`,
		`const w = await call(G.write(T.docsWrite, { docs: [{ id: 1n, title: "Alpha" }, { id: 2n, title: "beta" }, { id: 3n, title: "alps\\nx" }] }, p))`,
		`const ids = async (q, like) => { const r = await call(G.read(q, { like }, p)); return r._tag === "Success" ? r.success.map((row) => String(row.id)).sort() : tagOf(r) }`,
		`const out = { docs: tagOf(w), reads: [] }`,
		`for (const [label, q, like] of [["^al", T.titled, "^al"], ["^alps.x$", T.titled, "^alps.x$"], ["^alps.x$ dot-all", T.titledAcross, "^alps.x$"], ["( refused", T.titled, "("]]) out.reads.push([label, await ids(q, like)])`,
		`out.writes = []`,
		`for (const [id, like] of [[2n, "^B"], [1n, "^z"], [1n, "(?i)a"], [1n, "***=a"], [1n, "("]]) out.writes.push([like, tagOf(await call(G.write(T.tagMatching, { id, like, tag: "t" }, p)))])`,
		`const t = await call(G.read(T.tags, {}, p))`,
		`out.tags = t._tag === "Success" ? t.success.map((row) => String(row.id) + ":" + row.tag) : tagOf(t)`,
		`console.log(JSON.stringify(out))`
	],
	"\n"
)

const sequence = (checkoutRoot: string, member: Parameters<typeof node>[3], database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-pattern-" })
			yield* projectAt(checkoutRoot, dir)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.deepEqual(
				[drafted.status, ...drafted.lines],
				[0, `migrations/${root}/1_init`],
				"migrate new drafts the patterns' reads and writes"
			)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.deepEqual(
				[applied.status, ...applied.lines],
				[0, `migrations/${root}/1_init applied`],
				"migrate applies it"
			)
			const answered = yield* node(dir, clientProgram, [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			assert.equal(
				Arr.last(answered.lines).pipe(Option.getOrElse(() => "")),
				expected,
=======
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			assert.deepEqual(
				printedJson(answered),
				jsonOf(expected),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				"each pattern matches under its mode and a refused one is the call's refusal"
			)
		})
	)

/** QTI's caller patterns: drafted, generated, applied, written, read and guarded on stock PostgreSQL 19. */
export const aCallerPatternMatchesUnderItsModeAndARefusedOneIsTheCallsRefusalOnPostgres =
	property.exhaust(
		finite((source) => source.draw(element(["QTI's caller patterns"]))),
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
				name: "desc.ts Type pattern and MatchFlag; the write function's pattern guard; the matched documents stated by hand"
			},
			box: "a case-insensitive and a dot-all read, a write tagging by a pattern, valid and refused patterns",
			kept: [],
			kills: []
		}
	)
