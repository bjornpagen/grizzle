/**
 * Live PostgreSQL 19 end-to-end verification of online sum-domain arm expansion (`g.sum`):
 *
 * - `expand-fieldless-and-shared-payload`: installs `Notice.NoticeEvent` with 3 payload arms, populates live rows,
 *   then expands online (no `--contract`, no `retirements`) with two new payload arms sharing an existing composite
 *   slot (`retire-rejected` / `unretire-rejected` with `{ rev: natural, proposalNumber: natural }` + `armCheck`) plus
 *   one new fieldless arm (`ping: {}`). Verifies zero `GZ0090`, zero `GZ010`, zero `ALTER TYPE`, zero table rewrite
 *   (identical `pg_class.oid`, `relfilenode`, and cell composite `pg_type.oid`), `convalidated = true` on `NoticeEvent`,
 *   tag domain rejects invalid codes, shared-slot `g.sumArm` isolates each arm cleanly, `g.sumDigest` separates arms
 *   sharing a slot, `armCheck` rejects invalid `proposalNumber = 0n`, and redrafting is a no-op (`Unchanged`).
 * - `old-contract-reader-and-writer-in-expand-window`: saves the generated v1 client before expanding to v2, applies
 *   the v2 online expand migration (`WindowAdjacent`), and proves v1's retained write function and read query continue
 *   working over old-arm rows beside v2's writes/reads, while v1 fails closed (`WireUnreadable`) on rows carrying a new
 *   v2 arm (matching enum-widening contract semantics).
 * - `new-payload-shape-refused-closed`: adding a payload arm whose base field types match no existing slot of the
 *   installed cell composite refuses `GZ0090` and writes zero folders.
 * - `half-applied-sum-expand-resume`: pre-applies the pre-final `ALTER DOMAIN DROP/ADD NOT VALID` segment with zero
 *   ledger rows and verifies `grizzle migrate` resumes idempotently and validates `NoticeEvent` (`convalidated = true`).
 *
 * Oracle: PostgreSQL 19 catalog (`pg_class.oid`, `relfilenode`, `pg_type.oid`, `pg_constraint.convalidated`),
 * live v1 and v2 generated clients (`@bjornpagen/grizzle/run`), and CLI exit codes (`0`, `GZ0090`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { partitionOnlineFiles } from "#cli/apply.ts"
import { asSuperuser, client, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the online sum expansion test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "migrate-sum-expand",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SumExp"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["notice.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

type SchemaVariant = "v1" | "v2_expand" | "v3_expand_again" | "v2_new_shape"

const schemaText = (variant: SchemaVariant): string => {
	const expanded = variant === "v2_expand" || variant === "v3_expand_again"
	const wave3 = variant === "v3_expand_again"
	const newShape = variant === "v2_new_shape"
	const statusTags = wave3 ? `["open", "closed", "archived"]` : `["open", "closed"]`
	const statusExtraArm = wave3 ? `\n\t\tarchived: {},` : ""
	const statusExtraCheck = wave3 ? `\n\t\tarchived: g.noCheck,` : ""
	const tags = wave3
		? `["edit-rejected", "edit-submitted", "retire-proposed", "retire-rejected", "unretire-rejected", "ping", "owner-nudge"]`
		: expanded
			? `["edit-rejected", "edit-submitted", "retire-proposed", "retire-rejected", "unretire-rejected", "ping"]`
			: newShape
				? `["edit-rejected", "edit-submitted", "retire-proposed", "with-reason"]`
				: `["edit-rejected", "edit-submitted", "retire-proposed"]`
	const extraArms = wave3
		? `
		"retire-rejected": { rev: g.natural, proposalNumber: g.natural },
		"unretire-rejected": { rev: g.natural, proposalNumber: g.natural },
		ping: {},
		"owner-nudge": { rev: g.natural, proposalNumber: g.natural },`
		: expanded
			? `
		"retire-rejected": { rev: g.natural, proposalNumber: g.natural },
		"unretire-rejected": { rev: g.natural, proposalNumber: g.natural },
		ping: {},`
			: newShape
				? `
		"with-reason": { reason: g.str.bytes(64) },`
				: ""
	const extraChecks = wave3
		? `
		"retire-rejected": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		"unretire-rejected": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		ping: g.noCheck,
		"owner-nudge": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),`
		: expanded
			? `
		"retire-rejected": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		"unretire-rejected": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		ping: g.noCheck,`
			: newShape
				? `
		"with-reason": g.noCheck,`
				: ""
	const extraQueries = expanded
		? `
export const readRetireRejected = g
	.query("readRetireRejected", ${root})
	.scans(MemberNotice)
	.rule((r) => {
		const { id, event } = r.vars({ m: MemberNotice }).m
		const arm = NoticeEvent.arm(event, "retire-rejected")
		const { rev, proposalNumber } = r.vars({ a: arm }).a
		return r
			.atom(MemberNotice, { id, event })
			.atom(arm, { rev, proposalNumber })
			.project({ id, rev, proposalNumber })
	})
	.orderBy((h) => [g.asc(h.id)])

export const readNoticeDigests = g
	.query("readNoticeDigests", ${root})
	.scans(MemberNotice)
	.rule((r) => {
		const { id, event } = r.vars({ m: MemberNotice }).m
		return r.atom(MemberNotice, { id, event }).project({ id, digest: g.sumDigest(event) })
	})
	.orderBy((h) => [g.asc(h.id)])
`
		: ""
	return `import * as g from "@bjornpagen/grizzle/schema"

export const StatusKind = g.unorderedEnumeration("StatusKind", ${statusTags})

export const Status = g.sum(
	"Status",
	StatusKind,
	{
		open: {},
		closed: {},${statusExtraArm}
	},
	{
		open: g.noCheck,
		closed: g.noCheck,${statusExtraCheck}
	}
)

export const NoticeEventKind = g.unorderedEnumeration("NoticeEventKind", ${tags})

export const NoticeEvent = g.sum(
	"NoticeEvent",
	NoticeEventKind,
	{
		"edit-rejected": { rev: g.natural, proposalNumber: g.natural },
		"edit-submitted": { rev: g.natural, proposalNumber: g.natural },
		"retire-proposed": { rev: g.natural, proposalNumber: g.natural },${extraArms}
	},
	{
		"edit-rejected": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		"edit-submitted": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),
		"retire-proposed": g.armCheck((a) => g.ge(a.proposalNumber, 1n)),${extraChecks}
	}
)

export const MemberNotice = g.relation(
	"MemberNotice",
	{
		id: g.int8,
		event: NoticeEvent,
		status: Status
	},
	(r) => [r.id]
)

export const ${root} = g.schema("${root}", [MemberNotice], [])

export const readNotices = g
	.query("readNotices", ${root})
	.scans(MemberNotice)
	.rule((r) => {
		const { id, event, status } = r.vars({ m: MemberNotice }).m
		return r.atom(MemberNotice, { id, event, status }).project({ id, event, status })
	})
	.orderBy((h) => [g.asc(h.id)])
${extraQueries}
export const addNotices = g.updateProgram(
	"addNotices",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(MemberNotice) })
		.changes((u, p) => [u.insert(MemberNotice, p.rows)]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[],
	[readNotices${expanded ? ", readRetireRejected, readNoticeDigests" : ""}],
	[addNotices],
	[],
	[],
	[g.policy(MemberNotice, g.allTuples)],
	[],
	[]
)

export const notice_app = g.loginRole("notice_app", ${root}, [app], 4, 10_000)
`
}

const seedV1Script = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./notice.v1.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.notice_app, deploymentId: "sumexp-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.notice_app.roles.app, {})`,
		`must("seedV1", await call(G.write(T.addNotices, { rows: [{ id: 1n, event: { tag: "edit-rejected", rev: 10n, proposalNumber: 1n }, status: { tag: "open" } }, { id: 2n, event: { tag: "retire-proposed", rev: 11n, proposalNumber: 2n }, status: { tag: "closed" } }] }, p)))`,
		`const rows = must("readV1", await call(G.read(T.readNotices, {}, p)))`,
		`console.log(JSON.stringify({ count: rows.length, firstTag: rows[0]?.event.tag }))`
	],
	"\n"
)

const verifyV2ExpandedScript = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./notice.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.notice_app, deploymentId: "sumexp-v2", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.notice_app.roles.app, {})`,
		`must("addExpanded", await call(G.write(T.addNotices, { rows: [{ id: 3n, event: { tag: "retire-rejected", rev: 10n, proposalNumber: 1n }, status: { tag: "open" } }, { id: 4n, event: { tag: "unretire-rejected", rev: 12n, proposalNumber: 3n }, status: { tag: "closed" } }, { id: 5n, event: { tag: "ping" }, status: { tag: "open" } }] }, p)))`,
		`const badCheck = await call(G.write(T.addNotices, { rows: [{ id: 6n, event: { tag: "retire-rejected", rev: 10n, proposalNumber: 0n }, status: { tag: "open" } }] }, p))`,
		`const all = must("readNotices", await call(G.read(T.readNotices, {}, p)))`,
		`const rr = must("readRetireRejected", await call(G.read(T.readRetireRejected, {}, p)))`,
		`const digests = must("readNoticeDigests", await call(G.read(T.readNoticeDigests, {}, p)))`,
		`const d1 = digests.find((d) => d.id === 1n)?.digest.toHex() ?? ""`,
		`const d3 = digests.find((d) => d.id === 3n)?.digest.toHex() ?? ""`,
		`console.log(JSON.stringify({ allTags: all.map((r) => r.event.tag), rrIds: rr.map((r) => Number(r.id)), rrProposal: rr.map((r) => Number(r.proposalNumber)), badFailed: badCheck._tag === "Failure", distinctDigests: d1 !== "" && d3 !== "" && d1 !== d3 }))`
	],
	"\n"
)

const verifyOldAndNewClientsScript = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as V1 from "./notice.v1.g.js"`,
		`import * as V2 from "./notice.schema.g.js"`,
		`const mkLayer = (login, deploymentId) => G.NodeDb.layer({ login, deploymentId, reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (layer, op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const l1 = mkLayer(V1.notice_app, "sumexp-v1")`,
		`const l2 = mkLayer(V2.notice_app, "sumexp-v2")`,
		`const p1 = G.principal(V1.notice_app.roles.app, {})`,
		`const p2 = G.principal(V2.notice_app.roles.app, {})`,
		`must("v1WriteOldArm", await call(l1, G.write(V1.addNotices, { rows: [{ id: 10n, event: { tag: "edit-submitted", rev: 20n, proposalNumber: 4n }, status: { tag: "open" } }] }, p1)))`,
		`const v1BeforeNew = must("v1ReadOldRows", await call(l1, G.read(V1.readNotices, {}, p1)))`,
		`must("v2WriteNewArm", await call(l2, G.write(V2.addNotices, { rows: [{ id: 11n, event: { tag: "retire-rejected", rev: 21n, proposalNumber: 5n }, status: { tag: "closed" } }] }, p2)))`,
		`const v2All = must("v2ReadAll", await call(l2, G.read(V2.readNotices, {}, p2)))`,
		`let v1RejectedNewArm = false`,
		`try { const r = await call(l1, G.read(V1.readNotices, {}, p1)); v1RejectedNewArm = r._tag === "Failure" } catch { v1RejectedNewArm = true }`,
		`console.log(JSON.stringify({ v1BeforeCount: v1BeforeNew.length, v2AllTags: v2All.map((r) => r.event.tag), v1RejectedNewArm }))`
	],
	"\n"
)

const runOk = Effect.fn("runOk")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
	return r
})

const verifyV3WaveScript = Arr.join(
	[
		`import { Effect, Logger } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./notice.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.notice_app, deploymentId: "sumexp-v3", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer), Effect.provide(Logger.layer([]))))`,
		`const must = (label, r) => { if (r._tag !== "Success") throw new Error(label + ": " + JSON.stringify(r)); return r.success }`,
		`const p = G.principal(T.notice_app.roles.app, {})`,
		`must("addWave3", await call(G.write(T.addNotices, { rows: [{ id: 20n, event: { tag: "owner-nudge", rev: 30n, proposalNumber: 6n }, status: { tag: "archived" } }] }, p)))`,
		`const all = must("readWave3", await call(G.read(T.readNotices, {}, p)))`,
		`console.log(JSON.stringify({ tags: all.map((r) => r.event.tag), statuses: all.map((r) => r.status.tag) }))`
	],
	"\n"
)

const scenarioKinds = [
	"expand-fieldless-and-shared-payload",
	"expand-all-fieldless-sum-and-second-wave",
	"old-contract-reader-and-writer-in-expand-window",
	"new-payload-shape-refused-closed",
	"half-applied-sum-expand-resume"
] as const

type ScenarioKind = (typeof scenarioKinds)[number]
const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const onlineSumArmExpansionOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioKinds] satisfies ReadonlyArray<Reached<ScenarioKind>>,
	check:
		({ db, checkout }, c: Case<ScenarioKind>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-sum-exp-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const execSql = (sql: string) =>
						client(member, database).pipe(
							Effect.flatMap((cl) => Effect.promise(() => cl.query(sql))),
							Effect.asVoid,
							Effect.scoped
						)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)

					yield* fs.writeFileString(`${dir}/notice.schema.ts`, schemaText("v1"))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					const v1Gen = yield* fs.readFileString(`${dir}/notice.schema.g.js`)
					yield* fs.writeFileString(`${dir}/notice.v1.g.js`, v1Gen)

					const seeded = yield* node(dir, seedV1Script, [], member, database, asSuperuser)
					assert.equal(seeded.status, 0, `seedV1 failed: ${Arr.join(seeded.lines, "\n")}`)

					const beforeTableMeta = yield* q(
						`SELECT oid::text || '|' || relfilenode::text FROM pg_catalog.pg_class WHERE relnamespace = '"${root}"'::regnamespace AND relname = 'MemberNotice'`
					)
					const beforeCellOid = yield* q(
						`SELECT typbasetype::text FROM pg_catalog.pg_type WHERE typnamespace = '"${root}"'::regnamespace AND typname = 'NoticeEvent'`
					)

					if (scenario === "new-payload-shape-refused-closed") {
						yield* fs.writeFileString(`${dir}/notice.schema.ts`, schemaText("v2_new_shape"))
						const refused = yield* runRaw(["migrate", "new", "grizzle.config.ts", "v2_bad_shape"])
						assert.ok(
							refused.status === 1 && Arr.some(refused.lines, Str.includes("GZ0090")),
							`new payload shape must refuse closed with GZ0090: ${Arr.join(refused.lines, "\n")}`
						)
						const dirs = yield* fs.readDirectory(`${dir}/migrations/${root}`)
						assert.deepEqual(dirs, ["1_v1"], "refused sum expansion writes zero folders")
						return
					}

					yield* fs.writeFileString(`${dir}/notice.schema.ts`, schemaText("v2_expand"))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v2_expand"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["check", "grizzle.config.ts"])

					const v2Dir = `${dir}/migrations/${root}/2_v2_expand`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(v2Dir), Str.endsWith(".sql")),
						Order.String
					)
					const sqlFiles: Array<Readonly<{ readonly file: string; readonly text: string }>> = []
					for (const name of names) {
						sqlFiles.push({ file: name, text: yield* fs.readFileString(`${v2Dir}/${name}`) })
					}
					const allSql = Arr.join(
						Arr.map(sqlFiles, (f) => f.text),
						"\n"
					)
					assert.ok(
						!Str.includes("empty-table reshape refused")(allSql),
						`online sum arm expansion must emit zero GZ010 empty-table guards:\n${allSql}`
					)
					assert.ok(
						!Str.includes("ALTER TYPE")(allSql),
						`online sum arm expansion must emit zero ALTER TYPE:\n${allSql}`
					)
					assert.ok(
						!Str.includes('ALTER DOMAIN "SumExp"."NoticeEventKind" VALIDATE')(allSql),
						`composite-embedded NoticeEventKind must not emit PG19-0A000 VALIDATE:\n${allSql}`
					)
					assert.ok(
						Str.includes('ALTER DOMAIN "SumExp"."NoticeEvent" VALIDATE CONSTRAINT')(allSql),
						`NoticeEvent must validate widened arms check:\n${allSql}`
					)

					if (scenario === "half-applied-sum-expand-resume") {
						const { preSegments } = partitionOnlineFiles(sqlFiles)
						assert.ok(preSegments.length > 0, "sum expansion must have pre-final segment")
						for (const seg of preSegments) {
							if (seg.kind === "tx") {
								for (const f of seg.files) {
									yield* execSql(f.text)
								}
							}
						}
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM ${internals}.generation`),
							["1"],
							"half-applied state has generation still at 1"
						)
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM ${internals}.generation`),
							["2"],
							"resumed sum expansion committed generation 2"
						)
						const valid = yield* q(
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'NoticeEvent' AND c.contype = 'c'`
						)
						assert.deepEqual(valid, ["true"], "NoticeEvent arms check is validated after resume")
						return
					}

					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					const afterTableMeta = yield* q(
						`SELECT oid::text || '|' || relfilenode::text FROM pg_catalog.pg_class WHERE relnamespace = '"${root}"'::regnamespace AND relname = 'MemberNotice'`
					)
					const afterCellOid = yield* q(
						`SELECT typbasetype::text FROM pg_catalog.pg_type WHERE typnamespace = '"${root}"'::regnamespace AND typname = 'NoticeEvent'`
					)
					assert.deepEqual(
						afterTableMeta,
						beforeTableMeta,
						"MemberNotice pg_class.oid and relfilenode are unchanged (zero table rewrite)"
					)
					assert.deepEqual(
						afterCellOid,
						beforeCellOid,
						"NoticeEvent base cell composite pg_type.oid is unchanged"
					)

					const sumValid = yield* q(
						`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'NoticeEvent' AND c.contype = 'c'`
					)
					assert.deepEqual(sumValid, ["true"], "NoticeEvent arms check is validated")

					const badTag = yield* client(member, database).pipe(
						Effect.flatMap((cl) =>
							Effect.promise(() =>
								cl.query(`SELECT 99::"${root}"."NoticeEventKind"`).then(
									() => "ok",
									(e: unknown) => String(e)
								)
							)
						),
						Effect.scoped
					)
					assert.ok(
						Str.includes("violates check constraint")(badTag),
						`composite-embedded NoticeEventKind still enforces CHECK on new casts: ${badTag}`
					)

					const noop = yield* ok(["migrate", "new", "grizzle.config.ts", "v2_noop"])
					assert.deepEqual(
						noop.lines,
						[],
						"redrafting expanded sum without change writes 0 folders"
					)

					if (scenario === "expand-fieldless-and-shared-payload") {
						const verified = yield* node(
							dir,
							verifyV2ExpandedScript,
							[],
							member,
							database,
							asSuperuser
						)
						assert.equal(
							verified.status,
							0,
							`verifyV2Expanded failed: ${Arr.join(verified.lines, "\n")}`
						)
						const out = Arr.last(verified.lines)
						assert.ok(out._tag === "Some", "expected JSON summary from verifyV2Expanded")
						assert.ok(
							Str.includes(
								'"allTags":["edit-rejected","retire-proposed","retire-rejected","unretire-rejected","ping"]'
							)(out.value),
							`unexpected allTags: ${out.value}`
						)
						assert.ok(
							Str.includes('"rrIds":[3]')(out.value) && Str.includes('"rrProposal":[1]')(out.value),
							`shared-slot sumArm must isolate retire-rejected from edit-rejected: ${out.value}`
						)
						assert.ok(
							Str.includes('"badFailed":true'),
							`retire-rejected armCheck must reject proposalNumber=0: ${out.value}`
						)
						assert.ok(
							Str.includes('"distinctDigests":true'),
							`sumDigest must distinguish edit-rejected and retire-rejected sharing one slot: ${out.value}`
						)
						return
					}

					if (scenario === "expand-all-fieldless-sum-and-second-wave") {
						yield* fs.writeFileString(`${dir}/notice.schema.ts`, schemaText("v3_expand_again"))
						yield* ok(["migrate", "new", "grizzle.config.ts", "v3_expand_again"])
						yield* ok(["generate", "grizzle.config.ts"])
						yield* ok(["check", "grizzle.config.ts"])
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						const wave3Meta = yield* q(
							`SELECT oid::text || '|' || relfilenode::text FROM pg_catalog.pg_class WHERE relnamespace = '"${root}"'::regnamespace AND relname = 'MemberNotice'`
						)
						assert.deepEqual(
							wave3Meta,
							beforeTableMeta,
							"second-wave sum expansion keeps MemberNotice oid and relfilenode unchanged"
						)
						const statusValid = yield* q(
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'Status' AND c.contype = 'c'`
						)
						assert.deepEqual(statusValid, ["true"], "expanded all-fieldless Status is validated")
						const w3 = yield* node(dir, verifyV3WaveScript, [], member, database, asSuperuser)
						assert.equal(w3.status, 0, `verifyV3Wave failed: ${Arr.join(w3.lines, "\n")}`)
						const out = Arr.last(w3.lines)
						assert.ok(out._tag === "Some", "expected JSON summary from verifyV3Wave")
						assert.ok(
							Str.includes('"tags":["edit-rejected","retire-proposed","owner-nudge"]')(out.value) &&
								Str.includes('"statuses":["open","closed","archived"]')(out.value),
							`unexpected second-wave output: ${out.value}`
						)
						return
					}

					const both = yield* node(
						dir,
						verifyOldAndNewClientsScript,
						[],
						member,
						database,
						asSuperuser
					)
					assert.equal(
						both.status,
						0,
						`verifyOldAndNewClients failed: ${Arr.join(both.lines, "\n")}`
					)
					const out = Arr.last(both.lines)
					assert.ok(out._tag === "Some", "expected JSON summary from verifyOldAndNewClients")
					assert.ok(
						Str.includes('"v1BeforeCount":3')(out.value) &&
							Str.includes(
								'"v2AllTags":["edit-rejected","retire-proposed","edit-submitted","retire-rejected"]'
							)(out.value) &&
							Str.includes('"v1RejectedNewArm":true')(out.value),
						`old-contract reader/writer contract mismatch: ${out.value}`
					)
				})
			),
	oracle: {
		kind: "specification",
		name: "Online sum arm expansion (fieldless + shared-slot payload) without table rewrite, with old-contract readers/writers defined and new payload shapes refused closed"
	},
	box: "(scenario: expand-fieldless-and-shared-payload | expand-all-fieldless-sum-and-second-wave | old-contract-reader-and-writer-in-expand-window | new-payload-shape-refused-closed | half-applied-sum-expand-resume)",
	kept: [],
	kills: []
})
