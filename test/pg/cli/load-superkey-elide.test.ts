/**
 * Superkey elision for `UniqueKey` laws in set-based loads (`Lower.LoadLaws.uniqueLaws`) and `UniqueCheck` probes in
 * per-call writes (`Plan.Catalogue.uniqueChecks`) on PostgreSQL 19:
 *
 * - A parent table `Outline` keyed by `(edition, framework, start)` carries:
 *   1. an FK-backing superkey `UNIQUE (edition, framework, start, standard)` generated because child `OutlineMember`
 *      references `(edition, framework, start, standard)`;
 *   2. a partial unique key over `(edition, framework, start, standard)` for `start > 0`, also a superset of the
 *      primary key;
 *   3. a genuine non-superkey `g.key` on `(edition, code)`.
 * - The DDL MUST keep the `UNIQUE` constraint on `(edition, framework, start, standard)` (PostgreSQL requires it to
 *   back the composite foreign key) and the partial unique index.
 * - The generated load apply function (`a__*`) and per-call write functions (`w__*`) MUST emit ZERO `UniqueKey` /
 *   `UniqueCheck` SQL referencing either superkey's constraint name (since every column is NOT NULL with reflexive key
 *   equality, `cols1 = cols2 AND pk1 <> pk2` is tautologically FALSE).
 * - The genuine non-superkey `outlineCode` STILL emits its `UniqueKey` law and refuses duplicate `(edition, code)` under
 *   different PKs on live PostgreSQL 19 (against stored rows, within one document, and across documents in a batch).
 * - Replaying the same PK with a different `standard` is STILL caught by `KeyReplay` (`key LoadSupKey.Outline`), and
 *   inserting a child referencing a missing `(edition, framework, start, standard)` is STILL caught by the FK
 *   (`constraint LoadSupKey.memberOutline`).
 *
 * Oracle: relational key implication (`pk ⊆ cols` with NOT NULL value equality implies `cols1 = cols2 ∧ pk1 ≠ pk2` is
 * unsatisfiable) and live PostgreSQL 19 execution of per-call writes and set-based loads.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	type Printed,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the load superkey elision test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "load-superkey-elide",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "LoadSupKey"

const OUTLINE_PK_RE = regex(
	'CONSTRAINT "([^"]+)" PRIMARY KEY \\("edition", "framework", "start"\\)'
)
const FK_SUPERKEY_RE = regex(
	'CONSTRAINT "([^"]+)" UNIQUE \\("edition", "framework", "start", "standard"\\)'
)
const CODE_UNIQUE_RE = regex('CONSTRAINT "([^"]+)" UNIQUE \\("edition", "code"\\)')
const PARTIAL_SUPERKEY_RE = regex(
	'CREATE UNIQUE INDEX "([^"]+)" ON "LoadSupKey"\\."Outline" USING btree \\("edition", "framework", "start", "standard"\\) WHERE'
)

const configText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`	modules: ["superkey.schema.ts"],`,
		`	planAdvice: "off",`,
		`	installer: "bootstrapSuperuser",`,
		`	retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const schemaText = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`const Name = g.str.bytes(64)`,
		`const Outline = g.relation(`,
		`	"Outline",`,
		`	{ edition: Name, framework: Name, start: g.natural, standard: Name, code: Name },`,
		`	(o) => [o.edition, o.framework, o.start]`,
		`)`,
		`const OutlineMember = g.relation(`,
		`	"OutlineMember",`,
		`	{ edition: Name, framework: Name, start: g.natural, standard: Name, member: Name },`,
		`	(m) => [m.edition, m.framework, m.start, m.member]`,
		`)`,
		`const memberOutline = g.inclusion(`,
		`	"memberOutline",`,
		`	g.hidden,`,
		`	g.on(OutlineMember, (m) => [m.edition, m.framework, m.start, m.standard]),`,
		`	g.on(Outline, (o) => [o.edition, o.framework, o.start, o.standard])`,
		`)`,
		`const outlineCode = g.key("outlineCode", g.hidden, g.on(Outline, (o) => [o.edition, o.code]))`,
		`const outlinePartialSuperkey = g.key(`,
		`	"outlinePartialSuperkey",`,
		`	g.hidden,`,
		`	g.on(`,
		`		g.select(Outline, (o) => g.gt(o.start, 0n)),`,
		`		(o) => [o.edition, o.framework, o.start, o.standard]`,
		`	)`,
		`)`,
		`export const ${root} = g.schema("${root}", [Outline, OutlineMember], [memberOutline, outlineCode, outlinePartialSuperkey])`,
		`export const seedOutline = g.updateProgram(`,
		`	"seedOutline",`,
		`	${root},`,
		`	g.call,`,
		`	g.transition(${root})`,
		`		.params({ outlines: g.tuplesOf(Outline), members: g.tuplesOf(OutlineMember) })`,
		`		.changes((u, p) => [u.insert(Outline, p.outlines), u.insert(OutlineMember, p.members)]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const loadOutlines = g.updateProgram(`,
		`	"loadOutlines",`,
		`	${root},`,
		`	g.load,`,
		`	g.transition(${root})`,
		`		.params({ outlines: g.tuplesOf(Outline), members: g.tuplesOf(OutlineMember) })`,
		`		.changes((u, p) => [u.insert(Outline, p.outlines), u.insert(OutlineMember, p.members)]),`,
		`	[],`,
		`	[],`,
		`	() => []`,
		`)`,
		`export const Loader = g.principal(`,
		`	"loader",`,
		`	${root},`,
		`	[],`,
		`	[],`,
		`	[seedOutline, loadOutlines],`,
		`	[],`,
		`	[],`,
		`	[g.policy(Outline, g.allTuples), g.policy(OutlineMember, g.allTuples)],`,
		`	[],`,
		`	[]`,
		`)`,
		`export const loaders = g.loginRole("loaders", ${root}, [Loader], 8, 10_000)`
	],
	"\n"
)

const appProgram = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./superkey.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.loaders, deploymentId: "load-superkey-elide", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const run = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("60 seconds"), Effect.provide(layer))))`,
		`const who = G.principal(T.loaders.roles.loader, {})`,
		`const writeOutcome = (r) => r._tag === "Success" ? "ok" : r.failure._tag === "Refused" ? "Refused:" + r.failure.constraint : r.failure._tag`,
		`const loadOutcomes = (r) => r._tag === "Success" && r.success.tag === "committed" ? r.success.documents.map((d) => d.tag === "Applied" ? "Applied" : d.refusal._tag === "Refused" ? "Refused:" + d.refusal.constraint : "Refused:" + d.refusal._tag) : [r._tag === "Success" ? "other" : r.failure._tag]`,
		`const seeded = writeOutcome(await run(G.write(T.seedOutline, { outlines: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdA", code: "codeA" }], members: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdA", member: "m0" }] }, who)))`,
		`const callDupCode = writeOutcome(await run(G.write(T.seedOutline, { outlines: [{ edition: "ed1", framework: "fw1", start: 1n, standard: "stdB", code: "codeA" }], members: [] }, who)))`,
		`const callReplayDiff = writeOutcome(await run(G.write(T.seedOutline, { outlines: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdX", code: "codeA" }], members: [] }, who)))`,
		`const callFkWrongStd = writeOutcome(await run(G.write(T.seedOutline, { outlines: [], members: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdWRONG", member: "mBad" }] }, who)))`,
		`const loadStoredDup = loadOutcomes(await run(G.load(T.loadOutlines, {}, [{ outlines: [{ edition: "ed1", framework: "fw1", start: 2n, standard: "stdC", code: "codeA" }], members: [] }], who)))`,
		`const loadWithinDocDup = loadOutcomes(await run(G.load(T.loadOutlines, {}, [{ outlines: [{ edition: "ed1", framework: "fw1", start: 3n, standard: "stdD", code: "codeDup" }, { edition: "ed1", framework: "fw1", start: 4n, standard: "stdE", code: "codeDup" }], members: [] }], who)))`,
		`const loadCrossDocDup = loadOutcomes(await run(G.load(T.loadOutlines, {}, [{ outlines: [{ edition: "ed1", framework: "fw1", start: 5n, standard: "stdF", code: "codeCross" }], members: [{ edition: "ed1", framework: "fw1", start: 5n, standard: "stdF", member: "m5" }] }, { outlines: [{ edition: "ed1", framework: "fw1", start: 6n, standard: "stdG", code: "codeCross" }], members: [] }], who)))`,
		`const loadReplays = loadOutcomes(await run(G.load(T.loadOutlines, {}, [{ outlines: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdA", code: "codeA" }], members: [] }, { outlines: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdDIFF", code: "codeA" }], members: [] }, { outlines: [{ edition: "ed1", framework: "fw1", start: 7n, standard: "stdH", code: "codeH" }], members: [] }, { outlines: [{ edition: "ed1", framework: "fw1", start: 7n, standard: "stdH2", code: "codeH2" }], members: [] }], who)))`,
		`const loadFkChecks = loadOutcomes(await run(G.load(T.loadOutlines, {}, [{ outlines: [], members: [{ edition: "ed1", framework: "fw1", start: 0n, standard: "stdWRONG", member: "mWrong" }] }, { outlines: [], members: [{ edition: "ed1", framework: "fw1", start: 99n, standard: "stdMissing", member: "mMiss" }] }, { outlines: [], members: [{ edition: "ed1", framework: "fw1", start: 7n, standard: "stdH", member: "m7" }] }], who)))`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const outlines = (await db.query('SELECT edition, framework, start::text, standard, code FROM "${root}"."Outline" ORDER BY edition, framework, start')).rows`,
		`const members = (await db.query('SELECT edition, framework, start::text, standard, member FROM "${root}"."OutlineMember" ORDER BY edition, framework, start, member')).rows`,
		`await db.end()`,
		`console.log(JSON.stringify({ seeded, callDupCode, callReplayDiff, callFkWrongStd, loadStoredDup, loadWithinDocDup, loadCrossDocDup, loadReplays, loadFkChecks, outlines, members }))`
	],
	"\n"
)

const expectedBehavior: Printed = {
	seeded: "ok",
	callDupCode: `Refused:unique constraint ${root}.outlineCode`,
	callReplayDiff: `Refused:key ${root}.Outline`,
	callFkWrongStd: `Refused:constraint ${root}.memberOutline`,
	loadStoredDup: [`Refused:unique constraint ${root}.outlineCode`],
	loadWithinDocDup: [`Refused:unique constraint ${root}.outlineCode`],
	loadCrossDocDup: ["Applied", `Refused:unique constraint ${root}.outlineCode`],
	loadReplays: ["Applied", `Refused:key ${root}.Outline`, "Applied", `Refused:key ${root}.Outline`],
	loadFkChecks: [
		`Refused:constraint ${root}.memberOutline`,
		`Refused:constraint ${root}.memberOutline`,
		"Applied"
	],
	outlines: [
		{ edition: "ed1", framework: "fw1", start: "0", standard: "stdA", code: "codeA" },
		{ edition: "ed1", framework: "fw1", start: "5", standard: "stdF", code: "codeCross" },
		{ edition: "ed1", framework: "fw1", start: "7", standard: "stdH", code: "codeH" }
	],
	members: [
		{ edition: "ed1", framework: "fw1", start: "0", standard: "stdA", member: "m0" },
		{ edition: "ed1", framework: "fw1", start: "5", standard: "stdF", member: "m5" },
		{ edition: "ed1", framework: "fw1", start: "7", standard: "stdH", member: "m7" }
	]
}

const readMigrationSql = Effect.fn("readMigrationSql")(function* (folder: string) {
	const fs = yield* FileSystem.FileSystem
	const entries = yield* fs.readDirectory(folder)
	const sqlNames = Arr.sort(
		Arr.filter(entries, (name) => Str.endsWith(".sql")(name)),
		Str.Order
	)
	const parts = yield* Effect.forEach(sqlNames, (name) => fs.readFileString(`${folder}/${name}`))
	return Arr.join(parts, "\n")
})

export const superkeyUniqueLawsAreElidedWhileRealLawsEnforce = property.exhaust(
	finite((source) =>
		source.draw(
			element(["FK-backing superkey and partial superkey elided alongside genuine g.key"])
		)
	),
	{
		needs: { db: Database.fresh(emptyDb), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-load-superkey-elide-"
								})
								yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
								yield* fs.writeFileString(`${dir}/superkey.schema.ts`, schemaText)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const cli = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const generated = yield* cli(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)

								const ddl = yield* readMigrationSql(`${dir}/migrations/${root}/1_init`)
								const pkName = defined(
									OUTLINE_PK_RE.exec(ddl)?.[1],
									"DDL declares Outline primary key constraint"
								)
								const fkSuperkeyName = defined(
									FK_SUPERKEY_RE.exec(ddl)?.[1],
									"DDL keeps the FK-backing superkey UNIQUE constraint on Outline"
								)
								const codeKeyName = defined(
									CODE_UNIQUE_RE.exec(ddl)?.[1],
									"DDL keeps the genuine non-superkey UNIQUE constraint on Outline"
								)
								const partialSuperkeyName = defined(
									PARTIAL_SUPERKEY_RE.exec(ddl)?.[1],
									"DDL keeps the partial unique index on Outline"
								)
								assert.equal(
									Str.includes(
										`ADD CONSTRAINT "memberOutline" FOREIGN KEY ("edition", "framework", "start", "standard") REFERENCES "${root}"."Outline" ("edition", "framework", "start", "standard")`
									)(ddl),
									true,
									"DDL keeps the composite foreign key on OutlineMember"
								)

								const lines = Str.split("\n")(ddl)
								const applyFns = Arr.filter(lines, (line) =>
									Str.startsWith(`CREATE FUNCTION "__grizzle__${root}".a__`)(line)
								)
								const writeFns = Arr.filter(lines, (line) =>
									Str.startsWith(`CREATE FUNCTION "__grizzle__${root}".w__`)(line)
								)
								assert.equal(applyFns.length, 1, "one load apply function a__* emitted")
								assert.equal(writeFns.length, 2, "two write functions w__* emitted")

								const applyFn = defined(Arr.head(applyFns).pipe(Option.getOrUndefined), "a__*")
								assert.equal(
									Str.includes(fkSuperkeyName)(applyFn),
									false,
									`a__* emits ZERO UniqueKey law SQL for FK-backing superkey ${fkSuperkeyName}`
								)
								assert.equal(
									Str.includes(partialSuperkeyName)(applyFn),
									false,
									`a__* emits ZERO UniqueKey law SQL for partial superkey ${partialSuperkeyName}`
								)
								assert.equal(
									Str.includes(codeKeyName)(applyFn),
									true,
									`a__* still emits UniqueKey law for genuine non-superkey ${codeKeyName}`
								)
								assert.equal(
									Str.includes(pkName)(applyFn),
									true,
									`a__* still emits KeyReplay law for primary key ${pkName}`
								)
								assert.equal(
									Str.includes("memberOutline")(applyFn),
									true,
									"a__* still emits FK Included law for memberOutline"
								)

								for (const wFn of writeFns) {
									assert.equal(
										Str.includes(fkSuperkeyName)(wFn),
										false,
										`w__* emits ZERO UniqueCheck SQL for FK-backing superkey ${fkSuperkeyName}`
									)
									assert.equal(
										Str.includes(partialSuperkeyName)(wFn),
										false,
										`w__* emits ZERO UniqueCheck SQL for partial superkey ${partialSuperkeyName}`
									)
									assert.equal(
										Str.includes(codeKeyName)(wFn),
										true,
										`w__* still emits UniqueCheck SQL for genuine non-superkey ${codeKeyName}`
									)
								}

								const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

								const answered = yield* node(
									dir,
									appProgram,
									[],
									clone.member,
									clone.name,
									asSuperuser
								)
								assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
								assert.deepEqual(
									printedJson(answered),
									jsonOf(expectedBehavior),
									"live PG19 enforces non-superkey outlineCode, KeyReplay on differing standard, and composite FK memberOutline across writes and loads"
								)
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "pk ⊆ cols with NOT NULL value equality makes UniqueKey (cols1 = cols2 ∧ pk1 ≠ pk2) tautologically FALSE; non-superkey, KeyReplay, and FK laws remain enforced on PostgreSQL 19"
		},
		box: "Outline with FK-backing superkey, partial superkey, genuine non-superkey g.key, and composite child FK under per-call write and COPY load on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
