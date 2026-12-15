/**
 * A pattern from a computed source (`g.regexOf`, analytics' TextWord shape: a class over Unicode data too long for tsc
 * to read as a literal) on stock PostgreSQL 19, through the public command line and the module it generates: a text
 * of a word's type holds words of the computed class and refuses one outside it as DomainRefused under the column's
 * pattern law, and a computed source the engine's ARE checker cannot read is refused at describe, GZ0208, at the
 * attribute's span, never at PostgreSQL.
 *
 * It runs the engine the Idris gate built in the checkout, so it states no kill: a mutant's copy has no engine.
 *
 * Oracle: the specification, index.ts regexOf's JSDoc; the words a class holds stated by hand.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the regexOf test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "regex-of",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Words"

/** The project's configuration. */
const config = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default { modules: ["qti/Words.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
	],
	"\n"
)

/**
 * The schema: a word is a run of letters of the classes `classes` computes (Latin, Greek and Cyrillic letters, each a
 * range of code points written as `\u{...}`), its pattern built from them at run time; `source` replaces it whole.
 */
const schema = (source: string) =>
	Arr.join(
		[
			`import * as g from "@bjornpagen/grizzle/schema"`,
			`const ranges = [[0x41, 0x5a], [0x61, 0x7a], [0xc0, 0xd6], [0xd8, 0xf6], [0xf8, 0x24f], [0x370, 0x3ff], [0x400, 0x4ff]]`,
			`const hex = (n) => "\\\\u{" + n.toString(16) + "}"`,
			`const computed = "^[" + ranges.map(([a, b]) => hex(a) + "-" + hex(b)).join("") + "]+$"`,
			`const word = g.str.matchingWithin(g.regexOf(${source}), 64)`,
			`export const Word = g.relation("Word", { id: g.int8, word }, (w) => [w.id])`,
			`export const Words = g.schema("Words", [Word], [])`,
			`export const words = g.query("words", Words).scans(Word).rule((r) => { const { w } = r.vars({ w: Word }); return r.atom(Word, { id: w.id, word: w.word }).project({ id: w.id, word: w.word }) })`,
			`export const put = g.updateProgram("put", Words, g.call, g.transition(Words).params({ words: g.tuplesOf(Word) }).changes((u, p) => [u.insert(Word, p.words)]), [], [], () => [])`,
			`export const words_app_writer = g.principal("words_app_writer", Words, [], [Word, words], [put], [], [], [g.policy(Word, g.allTuples)], [], [])`,
			`export const words_app = g.loginRole("words_app", Words, [words_app_writer], 8, 10_000)`
		],
		"\n"
	)

/** The project in `dir`: its configuration, the schema over `source`, the checkout's packages. */
const projectAt = Effect.fn("projectAt")(function* (
	checkoutRoot: string,
	dir: string,
	source: string
) {
	const fs = yield* FileSystem.FileSystem
	yield* fs.makeDirectory(`${dir}/qti`)
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, config)
	yield* fs.writeFileString(`${dir}/qti/Words.schema.ts`, schema(source))
	yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
})

/** Each write's outcome and the words held, as the client prints them: one JSON line. */
const clientProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./qti/Words.schema.g.js"`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.words_app, deploymentId: "regex-of", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })))).then((r) => r, (e) => ({ _tag: "Defect", e: String(e) }))`,
		`const p = G.principal(T.words_app.roles.words_app_writer, {})`,
		`const tagOf = (r) => r._tag === "Failure" ? (r.failure._tag === "DomainRefused" ? ["DomainRefused", r.failure.law.tag, r.failure.law.attribute, r.failure.law.check].join(" ") : r.failure._tag) : r._tag === "Defect" ? "Defect " + r.e : r._tag`,
		`const out = { writes: [] }`,
		`for (const [id, word] of [[1n, "héllo"], [2n, "λόγος"], [3n, "слово"], [4n, "a b"], [5n, "x1"]]) out.writes.push([word, tagOf(await call(G.write(T.put, { words: [{ id, word }] }, p)))])`,
		`const held = await call(G.read(T.words, {}, p))`,
		`out.held = held._tag === "Success" ? held.success.map((row) => String(row.id) + ":" + row.word) : tagOf(held)`,
		`console.log(JSON.stringify(out))`
	],
	"\n"
)

/**
 * The Latin, Greek and Cyrillic words written and held; a space and a digit are no letter of the class, each write
 * refused under the column's pattern law.
 */
const expected: unknown = {
	writes: [
		["héllo", "Success"],
		["λόγος", "Success"],
		["слово", "Success"],
		["a b", "DomainRefused Column word Pattern"],
		["x1", "DomainRefused Column word Pattern"]
	],
	held: ["1:héllo", "2:λόγος", "3:слово"]
}

/** A computed class describes, installs and matches on stock PostgreSQL 19. */
export const aComputedPatternSourceMatchesOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["a computed Unicode class"]))),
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
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-regex-of-" })
						yield* projectAt(checkoutRoot, dir, "computed")
						const run = (argv: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
						const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
						assert.deepEqual(
							[drafted.status, ...drafted.lines],
							[0, `migrations/${root}/1_init`],
							"drafted"
						)
						const generated = yield* run(["generate", "grizzle.config.ts"])
						assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
						const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
						assert.deepEqual(
							[applied.status, ...applied.lines],
							[0, `migrations/${root}/1_init applied`],
							"applied"
						)
						const answered = yield* node(
							dir,
							clientProgram,
							[],
							clone.member,
							clone.name,
							asSuperuser
						)
						assert.equal(answered.status, 0, `the client: ${Arr.join(answered.lines, "; ")}`)
						const printed: unknown = JSON.parse(
							Arr.last(answered.lines).pipe(Option.getOrElse(() => "null"))
						)
						assert.deepEqual(
							printed,
							expected,
							"a word of the class is held and one outside it refused"
						)
						yield* dropRoles(clone.member, clone.name, root)
					})
				),
		oracle: {
			kind: "specification",
			name: "index.ts regexOf's JSDoc; the words a class holds stated by hand"
		},
		box: "a Latin, Greek and Cyrillic letter class computed from its code point ranges",
		kept: [],
		kills: []
	}
)

/** A computed source the engine's ARE checker cannot read is refused at describe, at the attribute's span. */
export const anUnreadableComputedSourceIsRefusedAtItsSpan = property.exhaust(
	finite((source) => source.draw(element(["an unclosed class"]))),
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
						const fs = yield* FileSystem.FileSystem
						const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-regex-of-bad-" })
						yield* projectAt(checkoutRoot, dir, `"^[a-z" + "+$"`)
						const checked = yield* grizzle(
							checkoutRoot,
							dir,
							["check", "grizzle.config.ts"],
							clone.member,
							clone.name,
							asSuperuser
						)
						assert.deepEqual(
							Arr.map(
								Arr.filter(checked.lines, (l) => Str.includes(" GZ0208 ")(l)),
								(l) =>
									Str.slice(0, Str.indexOf(" GZ0208 ")(l).pipe(Option.getOrElse(() => 0)) + 7)(l)
							),
							["qti/Words.schema.ts:6:23 GZ0208"],
							"the unclosed class is refused GZ0208 at the relation's span, once"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "index.ts regexOf's JSDoc: the engine's ARE checker refuses at describe"
		},
		box: "a computed source with an unclosed bracket",
		kept: [],
		kills: []
	}
)
