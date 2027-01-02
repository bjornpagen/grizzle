/**
 * Live PostgreSQL 19 end-to-end verification that pre-final online migration resume (`CREATE DOMAIN` / `CREATE TYPE`)
 * succeeds when the installer role has production managed-database privileges (`CREATE, CONNECT` ONLY — `REVOKE TEMP
 * ON DATABASE ... FROM PUBLIC`, zero `TEMP`, `NOSUPERUSER`), verifying candidate definitions inside a rolled-back
 * `SAVEPOINT` in `__grizzle__<root>` instead of `pg_temp`:
 *
 * - `resume-after-every-segment`: installs v1 and drafts multi-transaction online v2 (new enum domain, new sum
 *   composite + domain, widened enum domain, concurrent index, new table) as a non-superuser `managedAdministrator`
 *   with `TEMP` revoked from `PUBLIC` and from the installer. Proves `CREATE TEMP TABLE` fails `42501` for the
 *   installer, interrupts v2 after EVERY pre-final segment (1..N), and proves `grizzle migrate` resumes cleanly to
 *   generation 2 with zero `GZ0917`, zero `42501`, and zero leftover `__grizzle_chk_pre` types in `__grizzle__<root>`
 *   or user schemas.
 * - `diverged-domain-still-refused-without-temp`: alters a pre-applied domain's definition before resuming as the
 *   `NO TEMP` installer and proves `grizzle migrate` still fails closed with `GZ0917` ("already exists with a
 *   different definition") and leaves zero `__grizzle_chk_pre` types behind.
 *
 * Oracle: PostgreSQL 19 catalog (`pg_type`, `pg_constraint.convalidated`, `__grizzle__NoTempRes.generation`,
 * `__grizzle__NoTempRes.migration_history`), `42501` probe confirming zero `TEMP` right, and CLI exit codes (`0`,
 * `GZ0917`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import Pg from "pg"
import { noTransactionHeader, partitionOnlineFiles } from "#cli/apply.ts"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	type Runner,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the no-TEMP pre-final online resume test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "resume-without-temp",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "NoTempRes"
const internals = `"__grizzle__${root}"`

const configText = (
	retireOrdinal: number | null
): string => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["no-temp.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: ${retireOrdinal === null ? "[]" : `[{ root: "${root}", ordinal: ${String(retireOrdinal)} }]`}
} satisfies gConfig.Config
`

const schemaText = (v2: boolean): string => `import * as g from "@bjornpagen/grizzle/schema"

export const KindEnum = g.unorderedEnumeration("KindEnum", ${
	v2 ? '["alpha", "beta", "gamma"]' : '["alpha", "beta"]'
})
export const Session = g.claims("Session", { viewer: g.str.bytes(32) }, g.fromToken)
${
	v2
		? `
export const GatedXpStateKind = g.unorderedEnumeration("GatedXpStateKind", ["pending", "awarded"])
export const NotePayloadKind = g.unorderedEnumeration("NotePayloadKind", ["none", "stated"])
export const NotePayload = g.sum(
	"NotePayload",
	NotePayloadKind,
	{
		none: {},
		stated: { seq: g.int8, note: g.str.bytes(64) }
	},
	{
		none: g.noCheck,
		stated: g.noCheck
	}
)
`
		: ""
}
export const Event = g.relation(
	"Event",
	{
		id: g.int8,
		kind: KindEnum.one,
		tag: g.str.bytes(32)
	},
	(r) => [r.id]
)
${
	v2
		? `
export const Note = g.relation(
	"Note",
	{
		id: g.int8,
		state: GatedXpStateKind.one,
		payload: NotePayload
	},
	(r) => [r.id]
)
`
		: ""
}
export const ${root} = g.schema("${root}", [Event${v2 ? ", Note" : ""}], [Session])

export const readEvents = g
	.query("readEvents", ${root})
	.scans(Event)
	.rule((r) => {
		const { id, kind, tag } = r.vars({ e: Event }).e
		return r
			.atom(Event, { id, kind, tag })
			.select(g.ne(tag, Session.claim.viewer))
			.project({ id, kind, tag })
	})
	.orderBy((h) => [g.asc(h.id)])
${
	v2
		? `
export const readEventsByTag = g
	.query("readEventsByTag", ${root})
	.params({ tag: g.str.bytes(32) })
	.rule((r, p) => {
		const { id, kind } = r.vars({ e: Event }).e
		return r.atom(Event, { id, kind, tag: p.tag }).project({ id, kind })
	})
	.orderBy((h) => [g.asc(h.id)])

export const readNotes = g
	.query("readNotes", ${root})
	.scans(Note)
	.rule((r) => {
		const { id, state, payload } = r.vars({ n: Note }).n
		return r.atom(Note, { id, state, payload }).project({ id, state, payload })
	})
	.orderBy((h) => [g.asc(h.id)])
`
		: ""
}
export const addEvents = g.updateProgram(
	"addEvents",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(Event) })
		.changes((u, p) => [u.insert(Event, p.rows)]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[Session],
	[readEvents${v2 ? ", readEventsByTag, readNotes" : ""}],
	[addEvents],
	[],
	[],
	[g.policy(Event, g.allTuples)${v2 ? ", g.policy(Note, g.allTuples)" : ""}],
	[],
	[]
)

export const notemp_app = g.loginRole("notemp_app", ${root}, [app], 4, 10_000)
`

const scenarioKinds = [
	"resume-after-every-segment",
	"diverged-domain-still-refused-without-temp"
] as const

type ScenarioKind = (typeof scenarioKinds)[number]
const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

/** Scoped pg.Client connected directly as the non-superuser installer role. */
const clientAsInstaller = (member: PgMember, database: string, role: string, password: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: role,
				password,
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) => Effect.promise(() => c.end())
	)

/** Creates a non-superuser managed installer with CONNECT+CREATE only and TEMP explicitly revoked. */
const makeNoTempInstaller = (member: PgMember, database: string, role: string) => {
	const q = (sql: string) => rows(member, database, sql)
	const setup = Effect.gen(function* () {
		yield* q(`REVOKE TEMP ON DATABASE "${database}" FROM PUBLIC`)
		yield* q(`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEROLE PASSWORD 'installer'`)
		yield* q(`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${role}" WITH GRANT OPTION`)
		yield* q(`REVOKE TEMP ON DATABASE "${database}" FROM "${role}"`)
	})
	const runner: Runner = { kind: "installer", role, password: "installer" }
	return Effect.as(
		Effect.acquireRelease(setup, () =>
			Effect.forEach(
				[
					`REVOKE ALL ON DATABASE "${database}" FROM "${role}" CASCADE`,
					`DROP OWNED BY "${role}"`,
					`DROP ROLE "${role}"`
				],
				q,
				{ discard: true }
			).pipe(Effect.exit, Effect.asVoid)
		),
		runner
	)
}

export const onlineResumeWithoutDatabaseTempPrivilegeOnPg19 = property.exhaust(scenarioBox, {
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
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-no-temp-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)

					const role = `notemp_inst_${Str.replaceAll("-", "_")(database)}`
					const installer = yield* makeNoTempInstaller(member, database, role)
					const installerPassword = "installer"

					const qSuper = (sql: string) => rows(member, database, sql)
					const execAsInstaller = (sql: string) =>
						clientAsInstaller(member, database, role, installerPassword).pipe(
							Effect.flatMap((conn) => Effect.promise(() => conn.query(sql))),
							Effect.asVoid,
							Effect.scoped
						)

					const tempState = yield* clientAsInstaller(
						member,
						database,
						role,
						installerPassword
					).pipe(
						Effect.flatMap((conn) => stateOf(conn, "CREATE TEMP TABLE probe_no_temp (x int)")),
						Effect.scoped
					)
					assert.equal(tempState, "42501", "installer must fail 42501 on CREATE TEMP TABLE")

					const runOk = (argv: ReadonlyArray<string>, runner: Runner) =>
						Effect.gen(function* () {
							const r = yield* grizzle(checkoutRoot, dir, argv, member, database, runner)
							assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
							return r
						})

					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(null))
					yield* fs.writeFileString(`${dir}/no-temp.schema.ts`, schemaText(false))
					yield* runOk(["migrate", "new", "grizzle.config.ts", "v1"], asSuperuser)
					yield* runOk(["generate", "grizzle.config.ts"], asSuperuser)
					yield* runOk(["migrate", "grizzle.config.ts", "--lock-wait", "5"], installer)
					yield* qSuper(
						`INSERT INTO "${root}"."Event" (id, kind, tag) VALUES (1, 0, 'a'), (2, 1, 'b')`
					)

					yield* fs.writeFileString(`${dir}/no-temp.schema.ts`, schemaText(true))
					yield* runOk(["migrate", "new", "grizzle.config.ts", "v2_online"], asSuperuser)
					yield* runOk(["generate", "grizzle.config.ts"], asSuperuser)
					yield* runOk(["check", "grizzle.config.ts"], asSuperuser)

					const v2Dir = `${dir}/migrations/${root}/2_v2_online`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(v2Dir), Str.endsWith(".sql")),
						Order.String
					)
					const sqlFiles: Array<Readonly<{ readonly file: string; readonly text: string }>> = []
					for (const name of names) {
						sqlFiles.push({ file: name, text: yield* fs.readFileString(`${v2Dir}/${name}`) })
					}
					const { preSegments } = partitionOnlineFiles(sqlFiles)
					assert.ok(
						preSegments.length >= 2,
						`expected multiple pre-final online segments, got ${String(preSegments.length)}`
					)

					const applyPrefixAsInstaller = (count: number) =>
						Effect.gen(function* () {
							for (let i = 0; i < count; i += 1) {
								const seg = preSegments[i]
								if (seg === undefined) {
									continue
								}
								if (seg.kind === "noTx") {
									yield* execAsInstaller(Str.slice(noTransactionHeader.length)(seg.file.text))
								} else {
									yield* clientAsInstaller(member, database, role, installerPassword).pipe(
										Effect.flatMap((conn) =>
											Effect.gen(function* () {
												yield* Effect.promise(() => conn.query("BEGIN"))
												for (const f of seg.files) {
													yield* Effect.promise(() => conn.query(f.text))
												}
												yield* Effect.promise(() => conn.query("COMMIT"))
											})
										),
										Effect.scoped
									)
								}
							}
						})

					const assertNoScratchLeftovers = () =>
						Effect.gen(function* () {
							const leftover = yield* qSuper(
								`SELECT count(*) FROM pg_catalog.pg_type WHERE typname = '__grizzle_chk_pre'`
							)
							assert.deepEqual(
								leftover,
								["0"],
								"no __grizzle_chk_pre scratch type may remain after verification savepoint rollback"
							)
						})

					if (scenario === "diverged-domain-still-refused-without-temp") {
						yield* applyPrefixAsInstaller(preSegments.length)
						const conNames = yield* qSuper(
							`SELECT c.conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'GatedXpStateKind' AND c.contype = 'c'`
						)
						const conName = conNames[0]
						assert.ok(conName !== undefined, "expected check constraint on GatedXpStateKind")
						yield* execAsInstaller(
							`ALTER DOMAIN "${root}"."GatedXpStateKind" DROP CONSTRAINT "${conName}"`
						)
						yield* execAsInstaller(
							`ALTER DOMAIN "${root}"."GatedXpStateKind" ADD CONSTRAINT "${conName}" CHECK (VALUE IN (0, 1, 99))`
						)
						const diverged = yield* grizzle(
							checkoutRoot,
							dir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							member,
							database,
							installer
						)
						assert.ok(
							diverged.status === 1 &&
								Arr.some(diverged.lines, Str.includes("GZ0917")) &&
								Arr.some(diverged.lines, Str.includes("different definition")),
							`diverged domain must still refuse GZ0917 without TEMP: ${Arr.join(diverged.lines, "\n")}`
						)
						yield* assertNoScratchLeftovers()
						return
					}

					const v1OnlyDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-no-temp-v1-" })
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${v1OnlyDir}/node_modules`)
					yield* fs.writeFileString(`${v1OnlyDir}/grizzle.config.ts`, configText(null))
					yield* fs.writeFileString(`${v1OnlyDir}/no-temp.schema.ts`, schemaText(false))
					yield* fs.copy(`${dir}/migrations/${root}/1_v1`, `${v1OnlyDir}/migrations/${root}/1_v1`)
					yield* grizzle(
						checkoutRoot,
						v1OnlyDir,
						["generate", "grizzle.config.ts"],
						member,
						database,
						asSuperuser
					)

					const resetToV1 = () =>
						Effect.gen(function* () {
							yield* qSuper(`DROP SCHEMA IF EXISTS "${root}" CASCADE`)
							yield* qSuper(`DROP SCHEMA IF EXISTS ${internals} CASCADE`)
							yield* execAsInstaller(
								`REVOKE ALL ON DATABASE "${database}" FROM "l__${root}__notemp_app"`
							)
							yield* qSuper(`DROP OWNED BY "l__${root}__notemp_app"`)
							yield* dropRoles(member, database, root)
							const r = yield* grizzle(
								checkoutRoot,
								v1OnlyDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								member,
								database,
								installer
							)
							assert.equal(r.status, 0, `reset v1: ${Arr.join(r.lines, "\n")}`)
							yield* qSuper(
								`INSERT INTO "${root}"."Event" (id, kind, tag) VALUES (1, 0, 'a'), (2, 1, 'b')`
							)
						})

					for (let stopAfter = 1; stopAfter <= preSegments.length; stopAfter += 1) {
						if (stopAfter > 1) {
							yield* resetToV1()
						}
						yield* applyPrefixAsInstaller(stopAfter)
						const genBefore = yield* qSuper(`SELECT count(*) FROM ${internals}.generation`)
						assert.deepEqual(
							genBefore,
							["1"],
							`interrupted after segment ${String(stopAfter)}/${String(preSegments.length)} must still be at generation 1`
						)
						yield* runOk(["migrate", "grizzle.config.ts", "--lock-wait", "5"], installer)
						const genAfter = yield* qSuper(`SELECT count(*) FROM ${internals}.generation`)
						assert.deepEqual(
							genAfter,
							["2"],
							`resume after segment ${String(stopAfter)}/${String(preSegments.length)} must complete to generation 2 without TEMP`
						)
						const receipts = yield* qSuper(
							`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_v2_online'`
						)
						assert.deepEqual(
							receipts,
							[String(sqlFiles.length)],
							`all ${String(sqlFiles.length)} receipts recorded after resuming from segment ${String(stopAfter)}`
						)
						const validKind = yield* qSuper(
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'GatedXpStateKind' AND c.contype = 'c'`
						)
						assert.deepEqual(
							validKind,
							["true"],
							"GatedXpStateKind constraint validated after resume"
						)
						yield* assertNoScratchLeftovers()
					}
				})
			),
	oracle: {
		kind: "specification",
		name: "Pre-final online CREATE DOMAIN / CREATE TYPE resume verifies candidate definitions inside a rolled-back SAVEPOINT in __grizzle__<root> without database TEMP privilege, completes after interruption at every segment boundary, and fails closed GZ0917 on diverged definitions"
	},
	box: "(scenario: resume-after-every-segment | diverged-domain-still-refused-without-temp)",
	kept: [],
	kills: []
})
