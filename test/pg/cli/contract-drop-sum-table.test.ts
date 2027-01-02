/**
 * Live PostgreSQL 19 + real `grizzle-compile` verification of dropping a table holding an author-named sum type
 * (`MemberNotice -> NoticeEvent -> t__... -> NoticeEventKind`) with `--contract --drop`:
 *
 * 1. `open-window-contract-drop-sum-table`: Gen 1 has `Doc` + `MemberNotice` (column `event: NoticeEvent`, a `g.sum`
 *    with payload arms and tag `NoticeEventKind`) + `addNotice`; Gen 2 removes `addNotice` (expand-only open window);
 *    Gen 3 removes `MemberNotice`, `NoticeEvent`, and `NoticeEventKind` with `--contract --drop` — proving unreferenced
 *    sum composites are not kept by the window and table, sum domain, cell/arm composites, and tag domain all drop
 *    together cleanly on PG19.
 * 2. `closed-window-contract-drop-sum-table`: same drop starting from a closed `WindowAlone` where `NoticeEvent` is
 *    no longer used by any program, proving `plannedFast` also releases unreferenced sum composites when dropping the
 *    domain shifts `dchecks` / `contractId`.
 * 3. `kept-write-program-still-blocks-drop`: removing `addNotice` and `MemberNotice`/`NoticeEvent` in ONE step is
 *    still refused `GZ0090` (`KeptByWindow`) while `addNotice` stays in the open compatibility window.
 * 4. `kept-read-rows-arg-still-blocks-drop`: a kept read program taking a `RowsArg` (`g.tuplesOf(...)`) with a
 *    `NoticeEvent` column still keeps its `RowsArg` composite in the window and refuses dropping `NoticeEvent` in one
 *    step (`GZ0090`), then drops cleanly once the read program is removed first.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the --contract --drop sum table test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "contract-drop-sum-table",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "DropSum"

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["notice.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface SchemaOpts {
	readonly hasNoticeTable: boolean
	readonly hasNoticeWrite: boolean
	readonly hasNoticeReadRows: boolean
}

const schemaText = (opts: SchemaOpts): string => `import * as g from "@bjornpagen/grizzle/schema"

export const Doc = g.relation("Doc", { id: g.int8, title: g.str.bytes(32) }, (r) => [r.id])
${
	opts.hasNoticeTable
		? `
export const NoticeEventKind = g.unorderedEnumeration("NoticeEventKind", [
	"opened",
	"commented",
	"resolved"
])

export const NoticeEvent = g.sum(
	"NoticeEvent",
	NoticeEventKind,
	{
		opened: {},
		commented: { body: g.str.bytes(64) },
		resolved: { rev: g.natural }
	},
	{
		opened: g.noCheck,
		commented: g.noCheck,
		resolved: g.noCheck
	}
)

export const MemberNotice = g.relation(
	"MemberNotice",
	{ id: g.int8, event: NoticeEvent },
	(r) => [r.id]
)
`
		: ""
}
export const ${root} = g.schema("${root}", [${opts.hasNoticeTable ? "Doc, MemberNotice" : "Doc"}], [])

export const addDoc = g.updateProgram(
	"addDoc",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ docs: g.tuplesOf(Doc) })
		.changes((u, p) => [u.insert(Doc, p.docs)]),
	[],
	[],
	() => []
)
${
	opts.hasNoticeWrite
		? `
export const addNotice = g.updateProgram(
	"addNotice",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ notices: g.tuplesOf(MemberNotice) })
		.changes((u, p) => [u.insert(MemberNotice, p.notices)]),
	[],
	[],
	() => []
)
`
		: ""
}
${
	opts.hasNoticeReadRows
		? `
export const echoNotices = g
	.query("echoNotices", ${root})
	.params({ items: g.tuplesOf(MemberNotice) })
	.rule((r, p) => {
		const { n } = r.vars({ n: MemberNotice })
		return r.atom(p.items, { id: n.id, event: n.event }).project({ id: n.id })
	})
	.orderBy((row) => [g.asc(row.id)])
	.take(10)
`
		: ""
}
export const member = g.principal(
	"member",
	${root},
	[],
	[${opts.hasNoticeReadRows ? "echoNotices" : ""}],
	[${opts.hasNoticeWrite ? "addDoc, addNotice" : "addDoc"}],
	[],
	[],
	[${opts.hasNoticeWrite ? "g.policy(Doc, g.allTuples), g.policy(MemberNotice, g.allTuples)" : "g.policy(Doc, g.allTuples)"}],
	[],
	[]
)

export const members = g.loginRole("members", ${root}, [member], 4, 10_000)
`

const scenarios = [
	"open-window-contract-drop-sum-table",
	"closed-window-contract-drop-sum-table",
	"kept-write-program-still-blocks-drop",
	"kept-read-rows-arg-still-blocks-drop"
] as const

type Scenario = (typeof scenarios)[number]

export const contractDropTableWithAuthorNamedSum = property.exhaust(
	finite((source) => source.draw(element(scenarios))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [...scenarios] satisfies ReadonlyArray<Reached<Scenario>>,
		check:
			({ db, checkout }, c: Case<Scenario>) =>
			(scenario) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(scenario)
						const checkoutRoot = yield* checkout
						const { member, name: database } = yield* db
						const fs = yield* FileSystem.FileSystem

						const cleanup = Effect.gen(function* () {
							yield* Effect.ignore(
								rows(
									member,
									database,
									`DROP SCHEMA IF EXISTS "__grizzle__${root}", "${root}" CASCADE`
								)
							)
							yield* Effect.ignore(dropRoles(member, database, root))
						})
						yield* cleanup
						yield* Effect.addFinalizer(() => cleanup)

						const dir = yield* fs.makeTempDirectoryScoped({
							prefix: `grizzle-dropsum-${scenario}-`
						})
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
						yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

						const run = (argv: ReadonlyArray<string>) =>
							grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
						const ok = Effect.fn("ok")(function* (argv: ReadonlyArray<string>) {
							const r = yield* run(argv)
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
						})

						const assertDroppedCleanly = Effect.gen(function* () {
							yield* ok(["generate", "grizzle.config.ts"])
							yield* ok(["check", "grizzle.config.ts"])
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
							yield* ok(["ready", "grizzle.config.ts"])

							const remaining = yield* rows(
								member,
								database,
								`SELECT n.nspname || '.' || t.typname
								FROM pg_catalog.pg_type t
								JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
								WHERE (n.nspname = '${root}' AND t.typname IN ('MemberNotice', 'NoticeEvent', 'NoticeEventKind'))
								ORDER BY 1`
							)
							assert.deepEqual(
								remaining,
								[],
								`table, sum domain, and tag domain must all be dropped, found: ${Arr.join(remaining, ", ")}`
							)
							const strayComposites = yield* rows(
								member,
								database,
								`SELECT t.typname
								FROM pg_catalog.pg_type t
								JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
								WHERE n.nspname = '__grizzle__${root}' AND t.typtype = 'c'
									AND EXISTS (
										SELECT 1 FROM pg_catalog.pg_attribute a
										WHERE a.attrelid = t.typrelid AND a.attname = 'c__0' AND NOT a.attisdropped
									)`
							)
							assert.deepEqual(
								strayComposites,
								[],
								`sum cell and arm composites must all be dropped, found: ${Arr.join(strayComposites, ", ")}`
							)
						})

						if (scenario === "open-window-contract-drop-sum-table") {
							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({ hasNoticeTable: true, hasNoticeWrite: true, hasNoticeReadRows: false })
							)
							yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
							yield* ok(["generate", "grizzle.config.ts"])
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({
									hasNoticeTable: true,
									hasNoticeWrite: false,
									hasNoticeReadRows: false
								})
							)
							yield* ok(["migrate", "new", "grizzle.config.ts", "remove_notice_programs"])
							yield* ok(["generate", "grizzle.config.ts"])
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({
									hasNoticeTable: false,
									hasNoticeWrite: false,
									hasNoticeReadRows: false
								})
							)
							yield* ok([
								"migrate",
								"new",
								"grizzle.config.ts",
								"drop_notice",
								"--contract",
								"--drop",
								`${root}.MemberNotice`
							])
							yield* assertDroppedCleanly
							return
						}

						if (scenario === "closed-window-contract-drop-sum-table") {
							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({
									hasNoticeTable: true,
									hasNoticeWrite: false,
									hasNoticeReadRows: false
								})
							)
							yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
							yield* ok(["generate", "grizzle.config.ts"])
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({
									hasNoticeTable: false,
									hasNoticeWrite: false,
									hasNoticeReadRows: false
								})
							)
							yield* ok([
								"migrate",
								"new",
								"grizzle.config.ts",
								"drop_notice",
								"--contract",
								"--drop",
								`${root}.MemberNotice`
							])
							yield* assertDroppedCleanly
							return
						}

						if (scenario === "kept-write-program-still-blocks-drop") {
							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({ hasNoticeTable: true, hasNoticeWrite: true, hasNoticeReadRows: false })
							)
							yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
							yield* ok(["generate", "grizzle.config.ts"])
							yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

							yield* fs.writeFileString(
								`${dir}/notice.schema.ts`,
								schemaText({
									hasNoticeTable: false,
									hasNoticeWrite: false,
									hasNoticeReadRows: false
								})
							)
							const refused = yield* run([
								"migrate",
								"new",
								"grizzle.config.ts",
								"drop_notice",
								"--contract",
								"--drop",
								`${root}.MemberNotice`
							])
							assert.equal(
								refused.status,
								1,
								`dropping table still referenced by kept write function must refuse: ${Arr.join(refused.lines, "\n")}`
							)
							assert.ok(
								Arr.some(refused.lines, Str.includes("GZ0090")),
								`expected GZ0090 refusal: ${Arr.join(refused.lines, "\n")}`
							)
							return
						}

						yield* fs.writeFileString(
							`${dir}/notice.schema.ts`,
							schemaText({ hasNoticeTable: true, hasNoticeWrite: false, hasNoticeReadRows: true })
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* fs.writeFileString(
							`${dir}/notice.schema.ts`,
							schemaText({ hasNoticeTable: false, hasNoticeWrite: false, hasNoticeReadRows: false })
						)
						const refusedRead = yield* run([
							"migrate",
							"new",
							"grizzle.config.ts",
							"drop_notice",
							"--contract",
							"--drop",
							`${root}.MemberNotice`
						])
						assert.equal(
							refusedRead.status,
							1,
							`dropping sum still referenced by kept read RowsArg composite must refuse: ${Arr.join(refusedRead.lines, "\n")}`
						)
						assert.ok(
							Arr.some(refusedRead.lines, Str.includes("GZ0090")),
							`expected GZ0090 refusal for kept read RowsArg: ${Arr.join(refusedRead.lines, "\n")}`
						)

						yield* fs.writeFileString(
							`${dir}/notice.schema.ts`,
							schemaText({ hasNoticeTable: true, hasNoticeWrite: false, hasNoticeReadRows: false })
						)
						yield* ok(["migrate", "new", "grizzle.config.ts", "remove_echo"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

						yield* fs.writeFileString(
							`${dir}/notice.schema.ts`,
							schemaText({ hasNoticeTable: false, hasNoticeWrite: false, hasNoticeReadRows: false })
						)
						yield* ok([
							"migrate",
							"new",
							"grizzle.config.ts",
							"drop_notice",
							"--contract",
							"--drop",
							`${root}.MemberNotice`
						])
						yield* assertDroppedCleanly
					})
				),
		oracle: {
			kind: "specification",
			name: "--contract --drop releases unreferenced sum composites while still keeping composites referenced by kept write functions or read RowsArg programs"
		},
		box: "open-window --contract --drop, closed-window --contract --drop, kept write refusal, kept read RowsArg refusal then 2-step drop",
		show: (s) => s,
		kept: [],
		kills: []
	}
)
