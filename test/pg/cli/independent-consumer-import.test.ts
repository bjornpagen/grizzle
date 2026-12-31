/**
 * End-to-end verification of Cross-Installation Topology A Decoupling on stock PostgreSQL 19:
 * 1. An independent publisher (`IndPub`) compiles and migrates under its own `managedAdministrator` role without
 *    importing any consumer schema module (`g.externalPrincipal`), emitting:
 *    - `migrations/IndPub/1_init/interface.json` (`grizzle.interface` v1) holding `closedLaw` (`true` for closed
 *      base `Standard` and monotone derived `ActiveStandard`, `false` for non-monotone aggregate `StandardCount`),
 *      backing metadata, key indexes, and boundary column layouts;
 *    - a per-consumer NOLOGIN offer role `o__IndPub__IndCon` holding `USAGE WITH GRANT OPTION` on
 *      `__grizzle__IndPub__published`, `SELECT (<cols>) WITH GRANT OPTION` on offered source views, and
 *      `USAGE` + `REFERENCES ("standardId")` on the closed base table `IndPub.Standard` alone.
 * 2. After `pubAdmin` (non-superuser!) runs `grizzle grant-offer grizzle.config.ts IndCon <conAdmin>` (granting
 *    `o__IndPub__IndCon` to `<conAdmin>` with `INHERIT TRUE, SET FALSE` using `pubAdmin`'s `ADMIN OPTION` on the
 *    offer role it created — zero superuser), an independent consumer (`IndCon`) compiles from `externalCatalogs`
 *    pinned by SHA-256 and `g.externalPublication` + `g.pinnedDigest` (zero imports of publisher TypeScript schema
 *    modules), migrates under its own independent `managedAdministrator` role (zero `actingFor IndPub__publisher`,
 *    passing `GZ0924` and zero `GZ0922`), enforces:
 *    - native cross-installation FK (`23503`) onto `IndPub.Standard`;
 *    - commit-time set-wise inclusion and denial constraint over monotone derived publication `ActiveStandard` through
 *      its `LawBarrierView` (`pb__*`);
 *    - barrier-view reads for `IndCon`'s principal while direct table `SELECT` on `IndPub.Standard` is denied (`42501`)
 *      to `conAdmin`;
 *    - independent consumer schema evolution (`add_note`) with `grizzle check`, `grizzle migrate`, and `grizzle ready`;
 *    - PostgreSQL `2BP01` protection when the publisher attempts to revoke `SELECT` from `o__IndPub__IndCon` without
 *      `CASCADE` while the consumer holds its dependent grant.
 * 3. Refusal matrix: tampered `interface.json` (`GZ0940`), stale pinned digest (`GZ1110`), native FK targeting a
 *    monotone derived publication (`GZ1108`, `ReferencedOpen`), and consumer law over a non-monotone aggregate derived
 *    publication (`GZ1108`, `ReferencedOpen`).
 *
 * Oracle: `Check.ExternalCatalog`, `Check.Published` (`closedPublished`, `closedBasePublished`,
 * `checkBundleWithExternal`), `Ddl.Published` (`OfferRole`, `GrantExternalSelect`), `Migrate.Coordinated`
 * (`coordinateWithExternal`), `packages/cli/src/installations.ts` (`externalCatalogsOf`), and PostgreSQL 19 execution.
 */

import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	grizzleSubprocess,
	node,
	type Runner,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the independent-consumer-import test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "independent-consumer-import",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "IndPub"
const conRoot = "IndCon"

const pubConfigText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["publisher.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchemaText = `import * as g from "@bjornpagen/grizzle/schema"

export const Standard = g.relation(
	"Standard",
	{ standardId: g.int8, maxScore: g.int4, active: g.bool },
	(s) => [s.standardId]
)

export const ActiveStandard = g.derivedRelationKeyed(
	"ActiveStandard",
	(r) => {
		const { s } = r.vars({ s: Standard })
		return r
			.atom(Standard, { standardId: s.standardId, maxScore: s.maxScore, active: s.active })
			.select(g.eq(s.active, true))
			.project({ standardId: s.standardId, maxScore: s.maxScore })
	},
	(row) => [row.standardId]
)

export const StandardCount = g.derivedRelationKeyed(
	"StandardCount",
	(r) => {
		const { s } = r.vars({ s: Standard })
		return r
			.atom(Standard, { standardId: s.standardId, maxScore: s.maxScore, active: s.active })
			.project({ active: s.active, total: r.count() })
	},
	(row) => [row.active]
)

export const standards = g.publish("standards", Standard, (s) => [
	s.standardId,
	s.maxScore,
	s.active
])

export const activeStandards = g.publish("activeStandards", ActiveStandard, (s) => [
	s.standardId,
	s.maxScore
])

export const standardCounts = g.publish("standardCounts", StandardCount, (s) => [
	s.active,
	s.total
])

const externalWriter = g.externalPrincipal("IndCon", "writer")
export const standardsGrant = g.grant(standards, [externalWriter])
export const activeStandardsGrant = g.grant(activeStandards, [externalWriter])
export const standardCountsGrant = g.grant(standardCounts, [externalWriter])

export const IndPub = g.schema(
	"IndPub",
	[Standard, ActiveStandard, StandardCount],
	[standards, activeStandards, standardCounts]
)

export const saveStandards = g.updateProgram(
	"saveStandards",
	IndPub,
	g.call,
	g
		.transition(IndPub)
		.params({ standards: g.tuplesOf(Standard) })
		.changes((u, p) => [u.insert(Standard, p.standards)]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	IndPub,
	[],
	[],
	[saveStandards],
	[],
	[],
	[g.policy(Standard, g.allTuples)],
	[],
	[]
)

export const pub_app = g.loginRole("pub_app", IndPub, [editor], 4, 10_000)
`

const conConfigText = (interfacePath: string, interfaceSha256: string): string =>
	`import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts"],
	planAdvice: "off",
	installer: "managedAdministrator",
	retirements: [],
	externalCatalogs: [
		{
			root: "IndPub",
			interface: ${JSON.stringify(interfacePath)},
			sha256: ${JSON.stringify(interfaceSha256)}
		}
	]
} satisfies gConfig.ConsumerConfig
`

interface ConsumerSchemaOpts {
	readonly stdDigest: string
	readonly activeDigest: string
	readonly countDigest: string
	readonly withNoteTable: boolean
	readonly badDerivedFk: boolean
	readonly badNonMonotoneLaw: boolean
}

const consumerSchemaText = (opts: ConsumerSchemaOpts): string => {
	const noteDecl = opts.withNoteTable
		? `
export const Note = g.relation(
	"Note",
	{ noteId: g.int8, standardId: g.int8 },
	(n) => [n.noteId]
)
`
		: ""

	const countImportDecl = opts.badNonMonotoneLaw
		? `
const extCounts = g.externalPublication("IndPub", "IndPub", "standardCounts", {
	active: g.bool,
	total: g.natural
})

export const ImportedCount = g.import(
	"StandardCount",
	{ publication: extCounts, definition: g.pinnedDigest(${JSON.stringify(opts.countDigest)}) },
	(p) => [p.active, p.total],
	(c) => [c.active]
)
`
		: ""

	const rels = Arr.filter(
		[
			"ImportedStandard",
			"ImportedActive",
			opts.badNonMonotoneLaw ? "ImportedCount" : "",
			"RecordItem",
			"Assignment",
			opts.withNoteTable ? "Note" : ""
		],
		Str.isNonEmpty
	)

	const constraints = Arr.filter(
		[
			"AssignKey",
			opts.badDerivedFk
				? `g.inclusion(
			"BadDerivedFk",
			g.hidden,
			g.on(RecordItem, (r) => [r.standardId]),
			g.on(ImportedActive, (s) => [s.standardId])
		)`
				: `g.inclusion(
			"RecordItemStandard",
			g.hidden,
			g.on(RecordItem, (r) => [r.standardId]),
			g.on(ImportedStandard, (s) => [s.standardId])
		)`,
			`g.inclusion(
			"AssignmentActiveStandard",
			g.hidden,
			g.on(Assignment, (a) => [a.standardId]),
			g.on(ImportedActive, (s) => [s.standardId])
		)`,
			`g.denialConstraint("ScoreExceedsActiveStandard", g.hidden, (r) => {
			const { a, s } = r.vars({ a: Assignment, s: ImportedActive })
			return r
				.atom(Assignment, { assignId: a.assignId, standardId: a.standardId, score: a.score })
				.atom(ImportedActive, { standardId: a.standardId, maxScore: s.maxScore })
				.select(g.gt(a.score, s.maxScore))
				.project({ assignId: a.assignId })
		})`,
			opts.badNonMonotoneLaw
				? `g.denialConstraint("CountBound", g.hidden, (r) => {
			const { a, c } = r.vars({ a: Assignment, c: ImportedCount })
			return r
				.atom(Assignment, { assignId: a.assignId, standardId: a.standardId, score: a.score })
				.atom(ImportedCount, { active: c.active, total: c.total })
				.select(g.eq(c.active, true))
				.project({ assignId: a.assignId })
		})`
				: ""
		],
		Str.isNonEmpty
	)

	return `import * as g from "@bjornpagen/grizzle/schema"

const extStandards = g.externalPublication("IndPub", "IndPub", "standards", {
	standardId: g.int8,
	maxScore: g.int4,
	active: g.bool
})

const extActive = g.externalPublication("IndPub", "IndPub", "activeStandards", {
	standardId: g.int8,
	maxScore: g.int4
})

export const ImportedStandard = g.import(
	"Standard",
	{ publication: extStandards, definition: g.pinnedDigest(${JSON.stringify(opts.stdDigest)}) },
	(p) => [p.standardId, p.maxScore, p.active],
	(s) => [s.standardId]
)

export const ImportedActive = g.import(
	"ActiveStandard",
	{ publication: extActive, definition: g.pinnedDigest(${JSON.stringify(opts.activeDigest)}) },
	(p) => [p.standardId, p.maxScore],
	(s) => [s.standardId]
)
${countImportDecl}
const AssignKey = g.lockGroup("AssignKey", { assignId: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

export const RecordItem = g.relation(
	"RecordItem",
	{ itemId: g.int8, standardId: g.int8 },
	(r) => [r.itemId]
)

export const Assignment = g.mutable(
	AssignKey,
	"Assignment",
	{ assignId: g.int8, standardId: g.int8, score: g.int4 },
	(a) => [a.assignId]
)
${noteDecl}
export const IndCon = g.schema(
	"IndCon",
	[${Arr.join(rels, ", ")}],
	[
		${Arr.join(constraints, ",\n\t\t")}
	]
)

export const listActiveStandards = g
	.query("listActiveStandards", IndCon)
	.scans(ImportedActive)
	.rule((r) => {
		const { s } = r.vars({ s: ImportedActive })
		return r
			.atom(ImportedActive, { standardId: s.standardId, maxScore: s.maxScore })
			.project({ standardId: s.standardId, maxScore: s.maxScore })
	})

export const saveRecordItems = g.updateProgram(
	"saveRecordItems",
	IndCon,
	g.call,
	g
		.transition(IndCon)
		.params({ items: g.tuplesOf(RecordItem) })
		.changes((u, p) => [u.insert(RecordItem, p.items)]),
	[],
	[],
	() => []
)

export const saveAssignments = g.updateProgram(
	"saveAssignments",
	IndCon,
	g.call,
	g
		.transition(IndCon)
		.params({ assignments: g.tuplesOf(Assignment) })
		.changes((u, p) => [u.insert(Assignment, p.assignments)]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	IndCon,
	[],
	[listActiveStandards],
	[saveRecordItems, saveAssignments],
	[],
	[],
	[g.policy(RecordItem, g.allTuples), g.policy(Assignment, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", IndCon, [writer], 4, 10_000)
`
}

const runnerScript = (checkoutRoot: string, pubDir: string, conDir: string): string => `
import * as G from "${checkoutRoot}/packages/run/src/index.ts"
import { Effect } from "effect"
import * as Con from "${conDir}/consumer.schema.g.js"
import * as Pub from "${pubDir}/publisher.schema.g.js"

const req = JSON.parse(process.argv[process.argv.length - 1])

const reach = {
	tag: "Socket",
	directory: process.env.PGHOST,
	port: Number(process.env.PGPORT),
	database: process.env.PGDATABASE
}

const pubLayer = G.NodeDb.layer({
	login: Pub.pub_app,
	deploymentId: "ind-pub",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: Con.con_app,
	deploymentId: "ind-con",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const editor = G.principal(Pub.pub_app.roles.editor, {})
const writer = G.principal(Con.con_app.roles.writer, {})

const runOp = () => {
	if (req.op === "saveStandards") {
		return G.write(
			Pub.saveStandards,
			{
				standards: req.standards.map((s) => ({
					standardId: BigInt(s.standardId),
					maxScore: s.maxScore,
					active: s.active
				}))
			},
			editor
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))
	}
	if (req.op === "saveRecordItems") {
		return G.write(
			Con.saveRecordItems,
			{
				items: req.items.map((i) => ({
					itemId: BigInt(i.itemId),
					standardId: BigInt(i.standardId)
				}))
			},
			writer
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "saveAssignments") {
		return G.write(
			Con.saveAssignments,
			{
				assignments: req.assignments.map((a) => ({
					assignId: BigInt(a.assignId),
					standardId: BigInt(a.standardId),
					score: a.score
				}))
			},
			writer
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "listActiveStandards") {
		return G.read(Con.listActiveStandards, {}, writer).pipe(
			G.Deadline.within("20 seconds"),
			Effect.provide(conLayer)
		)
	}
	throw new Error("unknown op: " + req.op)
}

Effect.runPromise(Effect.result(runOp())).then((r) => {
	if (r._tag === "Success") {
		const out = Array.isArray(r.success)
			? r.success.map((row) => ({
					standardId: String(row.standardId),
					maxScore: row.maxScore
				}))
			: r.success
		console.log(JSON.stringify({ ok: true, result: out }))
	} else {
		const err = r.failure
		console.log(
			JSON.stringify({
				ok: false,
				tag: err._tag,
				code: err.code ?? "",
				constraint: err.constraint ?? "",
				message: err.message ?? String(err)
			})
		)
	}
})
`

interface ParsedInterfacePub {
	readonly publication: string
	readonly definition: string
	readonly closedLaw: boolean
	readonly sourceView: { readonly schema: string; readonly name: string }
	readonly backing:
		| { readonly kind: "base"; readonly closedBase: boolean }
		| { readonly kind: "derived" }
}

interface ParsedInterface {
	readonly format: string
	readonly version: number
	readonly root: string
	readonly publications: ReadonlyArray<ParsedInterfacePub>
}

interface RunnerReply {
	readonly ok: boolean
	readonly tag: string
	readonly constraint: string
	readonly result: unknown
}

const fieldOf = (obj: unknown, key: string): unknown =>
	typeof obj === "object" && obj !== null ? Reflect.get(obj, key) : undefined

const sqlStateAs = (
	member: PgMember,
	database: string,
	user: string,
	password: string,
	sql: string
) =>
	Effect.scoped(
		Effect.acquireRelease(
			Effect.promise(() => {
				const client = new Pg.Client({
					host: member.socket,
					port: member.port,
					user,
					password,
					database
				})
				return client.connect().then(() => client)
			}),
			(client) => Effect.promise(() => client.end())
		).pipe(
			Effect.flatMap((client) =>
				Effect.promise(() =>
					client.query(sql).then(
						() => "ok",
						(e: unknown) => (e instanceof Pg.DatabaseError ? String(e.code) : String(e))
					)
				)
			)
		)
	)

const readSqlFolder = (fs: FileSystem.FileSystem, dir: string) =>
	Effect.gen(function* () {
		const entries = yield* fs.readDirectory(dir)
		const sqlFiles = Arr.sort(Arr.filter(entries, Str.endsWith(".sql")), Order.String)
		const parts = yield* Effect.forEach(sqlFiles, (f) => fs.readFileString(`${dir}/${f}`))
		return Arr.join(parts, "\n")
	})

const setupIndependentManagedRole = (member: PgMember, database: string, role: string) =>
	Effect.gen(function* () {
		const q = (sql: string) => rows(member, database, sql)
		yield* q(`CREATE ROLE "${role}" LOGIN NOSUPERUSER CREATEROLE PASSWORD 'installer'`)
		yield* q(`GRANT CREATE, CONNECT ON DATABASE "${database}" TO "${role}" WITH GRANT OPTION`)
	})

const releaseManagedRole = (member: PgMember, database: string, role: string) =>
	Effect.forEach(
		[
			`REVOKE ALL ON DATABASE "${database}" FROM "${role}" CASCADE`,
			`REASSIGN OWNED BY "${role}" TO CURRENT_USER`
		],
		(sql) => rows(member, database, sql),
		{ discard: true }
	).pipe(Effect.exit, Effect.asVoid)

const dropManagedRole = (member: PgMember, database: string, role: string) =>
	Effect.forEach(
		[`DROP OWNED BY "${role}" CASCADE`, `DROP ROLE "${role}"`],
		(sql) => rows(member, database, sql),
		{ discard: true }
	).pipe(Effect.exit, Effect.asVoid)

const parseInterface = (text: string): ParsedInterface => {
	const raw: unknown = JSON.parse(text)
	const format = fieldOf(raw, "format")
	const version = fieldOf(raw, "version")
	const root = fieldOf(raw, "root")
	const pubs = fieldOf(raw, "publications")
	assert.ok(
		typeof format === "string" &&
			typeof version === "number" &&
			typeof root === "string" &&
			Arr.isArray(pubs),
		"interface.json has expected header fields"
	)
	const parsedPubs: Array<ParsedInterfacePub> = []
	for (const p of pubs) {
		const publication = fieldOf(p, "publication")
		const definition = fieldOf(p, "definition")
		const closedLaw = fieldOf(p, "closedLaw")
		const svName = fieldOf(p, "sourceView")
		const backing = fieldOf(p, "backing")
		const bKind = fieldOf(backing, "kind")
		const bClosedBase = fieldOf(backing, "closedBase")
		assert.ok(
			typeof publication === "string" &&
				typeof definition === "string" &&
				typeof closedLaw === "boolean" &&
				typeof svName === "string" &&
				(bKind === "base" || bKind === "derived"),
			"publication entry well-typed"
		)
		parsedPubs.push({
			publication,
			definition,
			closedLaw,
			sourceView: { schema: `__grizzle__${root}__published`, name: svName },
			backing:
				bKind === "base" ? { kind: "base", closedBase: bClosedBase === true } : { kind: "derived" }
		})
	}
	return { format, version, root, publications: parsedPubs }
}

const findPub = (iface: ParsedInterface, name: string): ParsedInterfacePub =>
	Option.getOrElse(
		Arr.findFirst(iface.publications, (p) => p.publication === name),
		() => assert.fail(`interface.json missing publication ${name}`)
	)

const parseReply = (raw: string): RunnerReply => {
	const v: unknown = JSON.parse(raw)
	const ok = fieldOf(v, "ok")
	const tag = fieldOf(v, "tag")
	const constraint = fieldOf(v, "constraint")
	return {
		ok: ok === true,
		tag: typeof tag === "string" ? tag : "",
		constraint: typeof constraint === "string" ? constraint : "",
		result: fieldOf(v, "result")
	}
}

const refusalCases = [
	"tampered interface sha256 (GZ0940)",
	"stale pinned digest (GZ1110)",
	"native FK onto monotone derived publication (GZ1108)",
	"consumer law over non-monotone aggregate publication (GZ1108)"
] as const

type RefusalCase = (typeof refusalCases)[number]

/**
 * Independent publisher and consumer migrate under separate non-superuser `managedAdministrator` roles via
 * `o__IndPub__IndCon` + `interface.json`, enforce native FKs, monotone derived laws, barrier isolation, independent
 * consumer evolution, and PostgreSQL `2BP01` revoke protection.
 */
export const independentPublisherAndConsumerMigrateAndEnforceLawsUnderSeparateManagedAdmins =
	property.exhaust(
		finite((source) => source.draw(element(["managedAdministrator"] as const))),
		{
			needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
			situations: [],
			check:
				({ checkout, db }) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const fs = yield* FileSystem.FileSystem
							const checkoutRoot = yield* checkout
							const clone = yield* db
							const rootDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ind-" })
							const pubDir = `${rootDir}/pub`
							const conDir = `${rootDir}/con`
							yield* fs.makeDirectory(pubDir)
							yield* fs.makeDirectory(conDir)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${pubDir}/node_modules`)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${conDir}/node_modules`)

							const pubAdmin = `${clone.name}__indpub_admin`
							const conAdmin = `${clone.name}__indcon_admin`
							const pubRunner: Runner = {
								kind: "installer",
								role: pubAdmin,
								password: "installer"
							}
							const conRunner: Runner = {
								kind: "installer",
								role: conAdmin,
								password: "installer"
							}

							yield* Effect.acquireRelease(
								Effect.gen(function* () {
									yield* dropRoles(clone.member, clone.name, conRoot).pipe(Effect.ignore)
									yield* dropRoles(clone.member, clone.name, pubRoot).pipe(Effect.ignore)
									yield* setupIndependentManagedRole(clone.member, clone.name, pubAdmin)
									yield* setupIndependentManagedRole(clone.member, clone.name, conAdmin)
								}),
								() =>
									Effect.gen(function* () {
										yield* releaseManagedRole(clone.member, clone.name, conAdmin)
										yield* releaseManagedRole(clone.member, clone.name, pubAdmin)
										yield* dropRoles(clone.member, clone.name, conRoot)
										yield* dropRoles(clone.member, clone.name, pubRoot)
										yield* dropManagedRole(clone.member, clone.name, conAdmin)
										yield* dropManagedRole(clone.member, clone.name, pubAdmin)
									}).pipe(Effect.exit, Effect.asVoid)
							)

							yield* fs.writeFileString(`${pubDir}/grizzle.config.ts`, pubConfigText)
							yield* fs.writeFileString(`${pubDir}/publisher.schema.ts`, publisherSchemaText)

							const pubDraft = yield* grizzle(
								checkoutRoot,
								pubDir,
								["migrate", "new", "grizzle.config.ts", "init"],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(pubDraft.status, 0, `pub migrate new: ${Arr.join(pubDraft.lines, "\n")}`)

							const pubGen = yield* grizzle(
								checkoutRoot,
								pubDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(pubGen.status, 0, `pub generate: ${Arr.join(pubGen.lines, "\n")}`)

							const pubCheck = yield* grizzle(
								checkoutRoot,
								pubDir,
								["check", "grizzle.config.ts"],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(pubCheck.status, 0, `pub check: ${Arr.join(pubCheck.lines, "\n")}`)

							const pubSql = yield* readSqlFolder(fs, `${pubDir}/migrations/IndPub/1_init`)
							assert.ok(
								Str.includes('CREATE ROLE "o__IndPub__IndCon" NOLOGIN NOINHERIT NOBYPASSRLS')(
									pubSql
								),
								"publisher creates per-consumer NOLOGIN offer role"
							)
							assert.ok(
								Str.includes(
									'GRANT USAGE ON SCHEMA "__grizzle__IndPub__published" TO "o__IndPub__IndCon" WITH GRANT OPTION'
								)(pubSql),
								"offer role gets USAGE WITH GRANT OPTION on published schema"
							)
							assert.ok(
								Str.includes('TO "o__IndPub__IndCon" WITH GRANT OPTION')(pubSql),
								"offer role gets SELECT WITH GRANT OPTION on source views"
							)
							assert.ok(
								Str.includes(
									'GRANT REFERENCES ("standardId") ON TABLE "IndPub"."Standard" TO "o__IndPub__IndCon"'
								)(pubSql),
								"offer role gets REFERENCES on closed base table PK"
							)

							const pubMig = yield* grizzle(
								checkoutRoot,
								pubDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(pubMig.status, 0, `pub migrate: ${Arr.join(pubMig.lines, "\n")}`)

							const pubReady = yield* grizzle(
								checkoutRoot,
								pubDir,
								["ready", "grizzle.config.ts"],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(pubReady.status, 0, `pub ready: ${Arr.join(pubReady.lines, "\n")}`)

							const ifacePath = `${pubDir}/migrations/IndPub/1_init/interface.json`
							const ifaceBytes = yield* fs.readFile(ifacePath)
							const ifaceSha = sha256(ifaceBytes).toHex()
							const ifaceText = yield* fs.readFileString(ifacePath)
							const iface = parseInterface(ifaceText)
							assert.equal(iface.format, "grizzle.interface")
							assert.equal(iface.version, 1)
							assert.equal(iface.root, "IndPub")
							const stdPub = findPub(iface, "IndPub.standards")
							const actPub = findPub(iface, "IndPub.activeStandards")
							const cntPub = findPub(iface, "IndPub.standardCounts")
							assert.equal(stdPub.closedLaw, true)
							assert.ok(stdPub.backing.kind === "base" && stdPub.backing.closedBase)
							assert.equal(actPub.closedLaw, true)
							assert.equal(actPub.backing.kind, "derived")
							assert.equal(cntPub.closedLaw, false)
							assert.equal(cntPub.backing.kind, "derived")

							const unknownOffer = yield* grizzle(
								checkoutRoot,
								pubDir,
								["grant-offer", "grizzle.config.ts", "UnknownConsumer", conAdmin],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(unknownOffer.status, 1, "unknown consumer is refused with exit 1")
							assert.ok(
								Arr.some(unknownOffer.lines, Str.includes("GZ0943")),
								`unknown consumer must report GZ0943: ${Arr.join(unknownOffer.lines, "\n")}`
							)

							const wrongCallerOffer = yield* grizzle(
								checkoutRoot,
								pubDir,
								["grant-offer", "grizzle.config.ts", "IndCon", conAdmin],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(
								wrongCallerOffer.status,
								70,
								"consumer admin lacking ADMIN OPTION on o__IndPub__IndCon is refused by PostgreSQL"
							)
							assert.ok(
								Arr.some(wrongCallerOffer.lines, Str.includes("42501")),
								`wrong caller must report 42501: ${Arr.join(wrongCallerOffer.lines, "\n")}`
							)

							const grantOfferFirst = yield* grizzleSubprocess(
								checkoutRoot,
								pubDir,
								["grant-offer", "grizzle.config.ts", "IndCon", conAdmin],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(
								grantOfferFirst.status,
								0,
								`pubAdmin grant-offer (subprocess, zero superuser): ${Arr.join(grantOfferFirst.lines, "\n")}`
							)
							assert.ok(
								Arr.some(
									grantOfferFirst.lines,
									(l) => l === `granted o__IndPub__IndCon to ${conAdmin} (INHERIT TRUE, SET FALSE)`
								),
								`grant-offer prints exact status line: ${Arr.join(grantOfferFirst.lines, "\n")}`
							)

							const grantOfferRepeat = yield* grizzle(
								checkoutRoot,
								pubDir,
								["grant-offer", "grizzle.config.ts", "IndCon", conAdmin],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(
								grantOfferRepeat.status,
								0,
								`pubAdmin repeat grant-offer is idempotent: ${Arr.join(grantOfferRepeat.lines, "\n")}`
							)
							assert.ok(
								Arr.some(
									grantOfferRepeat.lines,
									(l) => l === `granted o__IndPub__IndCon to ${conAdmin} (INHERIT TRUE, SET FALSE)`
								),
								`repeat grant-offer prints exact status line: ${Arr.join(grantOfferRepeat.lines, "\n")}`
							)

							const membershipRows = yield* rows(
								clone.member,
								clone.name,
								`SELECT g.rolname, m.admin_option, m.inherit_option, m.set_option
								FROM pg_catalog.pg_auth_members m
								JOIN pg_catalog.pg_roles r ON r.oid = m.roleid
								JOIN pg_catalog.pg_roles u ON u.oid = m.member
								JOIN pg_catalog.pg_roles g ON g.oid = m.grantor
								WHERE r.rolname = 'o__IndPub__IndCon' AND u.rolname = '${conAdmin}'`
							)
							assert.deepEqual(
								membershipRows,
								[`${pubAdmin}|f|t|f`],
								"pubAdmin granted o__IndPub__IndCon to conAdmin with ADMIN FALSE, INHERIT TRUE, SET FALSE"
							)

							const setOfferState = yield* sqlStateAs(
								clone.member,
								clone.name,
								conAdmin,
								"installer",
								'SET ROLE "o__IndPub__IndCon"'
							)
							assert.equal(
								setOfferState,
								"42501",
								"conAdmin cannot SET ROLE into o__IndPub__IndCon because SET FALSE"
							)

							const relIface = "../pub/migrations/IndPub/1_init/interface.json"
							yield* fs.writeFileString(
								`${conDir}/grizzle.config.ts`,
								conConfigText(relIface, ifaceSha)
							)
							yield* fs.writeFileString(
								`${conDir}/consumer.schema.ts`,
								consumerSchemaText({
									stdDigest: stdPub.definition,
									activeDigest: actPub.definition,
									countDigest: cntPub.definition,
									withNoteTable: false,
									badDerivedFk: false,
									badNonMonotoneLaw: false
								})
							)

							const conDraft = yield* grizzle(
								checkoutRoot,
								conDir,
								["migrate", "new", "grizzle.config.ts", "init"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conDraft.status, 0, `con migrate new: ${Arr.join(conDraft.lines, "\n")}`)

							const conGen = yield* grizzle(
								checkoutRoot,
								conDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conGen.status, 0, `con generate: ${Arr.join(conGen.lines, "\n")}`)

							const conCheck = yield* grizzle(
								checkoutRoot,
								conDir,
								["check", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conCheck.status, 0, `con check: ${Arr.join(conCheck.lines, "\n")}`)

							const conSql = yield* readSqlFolder(fs, `${conDir}/migrations/IndCon/1_init`)
							assert.ok(
								!Str.includes('GRANT "IndPub__publisher" TO CURRENT_USER')(conSql),
								"independent consumer DDL never acts for publisher role"
							)
							assert.ok(
								Str.includes('REFERENCES "IndPub"."Standard" ("standardId")')(conSql),
								"consumer lays native FK onto publisher closed base table"
							)

							const conMig = yield* grizzle(
								checkoutRoot,
								conDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conMig.status, 0, `con migrate: ${Arr.join(conMig.lines, "\n")}`)

							const conReady = yield* grizzle(
								checkoutRoot,
								conDir,
								["ready", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conReady.status, 0, `con ready: ${Arr.join(conReady.lines, "\n")}`)

							const driver = runnerScript(checkoutRoot, pubDir, conDir)
							const runJson = (payload: unknown) =>
								Effect.gen(function* () {
									const res = yield* node(
										conDir,
										driver,
										[JSON.stringify(payload)],
										clone.member,
										clone.name,
										asSuperuser
									)
									assert.equal(
										res.status,
										0,
										`runner exited ${res.status}: ${Arr.join(res.lines, "\n")}`
									)
									const last = res.lines[res.lines.length - 1]
									assert.ok(last !== undefined, "runner printed JSON")
									return parseReply(last)
								})

							const seed = yield* runJson({
								op: "saveStandards",
								standards: [
									{ standardId: "10", maxScore: 100, active: true },
									{ standardId: "20", maxScore: 50, active: false }
								]
							})
							assert.equal(seed.ok, true, "publisher saves standards")

							const fkOk = yield* runJson({
								op: "saveRecordItems",
								items: [{ itemId: "1", standardId: "10" }]
							})
							assert.equal(fkOk.ok, true, "native FK admits published standard")

							const fkBad = yield* runJson({
								op: "saveRecordItems",
								items: [{ itemId: "2", standardId: "999" }]
							})
							assert.equal(fkBad.ok, false, "native FK refuses missing standard")
							assert.equal(fkBad.constraint, "constraint IndCon.RecordItemStandard")

							const rawFkState = yield* sqlStateAs(
								clone.member,
								clone.name,
								conAdmin,
								"installer",
								'INSERT INTO "IndCon"."RecordItem" ("itemId", "standardId") VALUES (99, 999)'
							)
							assert.equal(
								rawFkState,
								"23503",
								"PostgreSQL native FK enforces 23503 at storage level"
							)

							const lawOk = yield* runJson({
								op: "saveAssignments",
								assignments: [{ assignId: "1", standardId: "10", score: 80 }]
							})
							assert.equal(lawOk.ok, true, "monotone derived law admits active within bound")

							const lawInactive = yield* runJson({
								op: "saveAssignments",
								assignments: [{ assignId: "2", standardId: "20", score: 40 }]
							})
							assert.equal(
								lawInactive.ok,
								false,
								"monotone derived set-wise inclusion refuses inactive standard"
							)
							assert.equal(lawInactive.constraint, "constraint IndCon.AssignmentActiveStandard")

							const lawExceeds = yield* runJson({
								op: "saveAssignments",
								assignments: [{ assignId: "3", standardId: "10", score: 120 }]
							})
							assert.equal(
								lawExceeds.ok,
								false,
								"denial constraint over monotone derived publication refuses excessive score"
							)
							assert.equal(lawExceeds.constraint, "constraint IndCon.ScoreExceedsActiveStandard")

							const listed = yield* runJson({ op: "listActiveStandards" })
							assert.equal(listed.ok, true)
							assert.deepEqual(listed.result, [{ standardId: "10", maxScore: 100 }])

							const directTableState = yield* sqlStateAs(
								clone.member,
								clone.name,
								conAdmin,
								"installer",
								'SELECT * FROM "IndPub"."Standard"'
							)
							assert.equal(
								directTableState,
								"42501",
								"conAdmin cannot SELECT directly from IndPub.Standard"
							)

							const revokeState = yield* sqlStateAs(
								clone.member,
								clone.name,
								pubAdmin,
								"installer",
								`DO $$ BEGIN
									GRANT "IndPub__publisher" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
									REVOKE SELECT ("standardId") ON TABLE "${stdPub.sourceView.schema}"."${stdPub.sourceView.name}" FROM "o__IndPub__IndCon";
								END $$`
							)
							assert.equal(
								revokeState,
								"2BP01",
								"PostgreSQL refuses publisher revoke while independent consumer holds dependent SELECT grant"
							)

							yield* fs.writeFileString(
								`${conDir}/consumer.schema.ts`,
								consumerSchemaText({
									stdDigest: stdPub.definition,
									activeDigest: actPub.definition,
									countDigest: cntPub.definition,
									withNoteTable: true,
									badDerivedFk: false,
									badNonMonotoneLaw: false
								})
							)
							const conDraft2 = yield* grizzle(
								checkoutRoot,
								conDir,
								["migrate", "new", "grizzle.config.ts", "add_note"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(
								conDraft2.status,
								0,
								`con migrate new v2: ${Arr.join(conDraft2.lines, "\n")}`
							)
							const conGen2 = yield* grizzle(
								checkoutRoot,
								conDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conGen2.status, 0, `con generate v2: ${Arr.join(conGen2.lines, "\n")}`)
							const conCheck2 = yield* grizzle(
								checkoutRoot,
								conDir,
								["check", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conCheck2.status, 0, `con check v2: ${Arr.join(conCheck2.lines, "\n")}`)
							const conMig2 = yield* grizzle(
								checkoutRoot,
								conDir,
								["migrate", "grizzle.config.ts", "--lock-wait", "5"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conMig2.status, 0, `con migrate v2: ${Arr.join(conMig2.lines, "\n")}`)
							const conReady2 = yield* grizzle(
								checkoutRoot,
								conDir,
								["ready", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(conReady2.status, 0, `con ready v2: ${Arr.join(conReady2.lines, "\n")}`)
						})
					),
			oracle: {
				kind: "specification",
				name: "ExternalCatalog, closedPublished, IndependentConsumerGrants, and PG 19 execution"
			},
			box: "independent managedAdministrator publisher + consumer with native FK, monotone derived laws, and consumer advance",
			kept: [],
			kills: [
				{
					file: "packages/cli/src/installations.ts",
					original: "if (actualDigest !== entry.sha256) {",
					replacement: "if (false) {",
					why: "External catalog SHA-256 verification is bypassed."
				}
			]
		}
	)

/**
 * Compile-time refusals for decoupled external imports: tampered SHA-256 (`GZ0940`), stale pinned digest (`GZ1110`),
 * native FK onto a derived publication (`GZ1108`), and consumer law over a non-monotone aggregate publication (`GZ1108`).
 */
export const decoupledExternalImportRefusalsHold = property.exhaust(
	finite((source) => source.draw(element(refusalCases))),
	{
		needs: { checkout: Checkout.dir, db: Database.fresh(empty) },
		situations: refusalCases satisfies ReadonlyArray<Reached<RefusalCase>>,
		check:
			({ checkout, db }, c) =>
			(kind: RefusalCase) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(kind)
						const fs = yield* FileSystem.FileSystem
						const checkoutRoot = yield* checkout
						const clone = yield* db
						const rootDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ind-ref-" })
						const pubDir = `${rootDir}/pub`
						const conDir = `${rootDir}/con`
						yield* fs.makeDirectory(pubDir)
						yield* fs.makeDirectory(conDir)
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${pubDir}/node_modules`)
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${conDir}/node_modules`)

						yield* fs.writeFileString(`${pubDir}/grizzle.config.ts`, pubConfigText)
						yield* fs.writeFileString(`${pubDir}/publisher.schema.ts`, publisherSchemaText)

						const pubDraft = yield* grizzle(
							checkoutRoot,
							pubDir,
							["migrate", "new", "grizzle.config.ts", "init"],
							clone.member,
							clone.name,
							asSuperuser
						)
						assert.equal(pubDraft.status, 0, `pub migrate new: ${Arr.join(pubDraft.lines, "\n")}`)

						const ifacePath = `${pubDir}/migrations/IndPub/1_init/interface.json`
						const ifaceBytes = yield* fs.readFile(ifacePath)
						const ifaceSha = sha256(ifaceBytes).toHex()
						const iface = parseInterface(yield* fs.readFileString(ifacePath))
						const stdPub = findPub(iface, "IndPub.standards")
						const actPub = findPub(iface, "IndPub.activeStandards")
						const cntPub = findPub(iface, "IndPub.standardCounts")

						const relIface = "../pub/migrations/IndPub/1_init/interface.json"
						const shaPin =
							kind === "tampered interface sha256 (GZ0940)" ? Str.repeat(64)("0") : ifaceSha
						yield* fs.writeFileString(
							`${conDir}/grizzle.config.ts`,
							conConfigText(relIface, shaPin)
						)
						yield* fs.writeFileString(
							`${conDir}/consumer.schema.ts`,
							consumerSchemaText({
								stdDigest:
									kind === "stale pinned digest (GZ1110)" ? Str.repeat(64)("1") : stdPub.definition,
								activeDigest: actPub.definition,
								countDigest: cntPub.definition,
								withNoteTable: false,
								badDerivedFk: kind === "native FK onto monotone derived publication (GZ1108)",
								badNonMonotoneLaw:
									kind === "consumer law over non-monotone aggregate publication (GZ1108)"
							})
						)

						const gen = yield* grizzle(
							checkoutRoot,
							conDir,
							["generate", "grizzle.config.ts"],
							clone.member,
							clone.name,
							asSuperuser
						)
						const out = Arr.join(gen.lines, "\n")
						assert.ok(gen.status !== 0, `${kind} must be refused, got exit 0`)
						switch (kind) {
							case "tampered interface sha256 (GZ0940)":
								assert.ok(Str.includes("GZ0940")(out), `expected GZ0940, got: ${out}`)
								break
							case "stale pinned digest (GZ1110)":
								assert.ok(Str.includes("GZ1110")(out), `expected GZ1110, got: ${out}`)
								break
							case "native FK onto monotone derived publication (GZ1108)":
							case "consumer law over non-monotone aggregate publication (GZ1108)":
								assert.ok(Str.includes("GZ1108")(out), `expected GZ1108, got: ${out}`)
								break
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "Check.Published (GZ1108, GZ1110) and packages/cli/src/installations.ts (GZ0940)"
		},
		box: "tampered catalog digest, stale pin, derived FK refusal, and non-monotone law refusal",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/installations.ts",
				original: "if (actualDigest !== entry.sha256) {",
				replacement: "if (false) {",
				why: "Tampered interface.json passes SHA-256 verification."
			}
		]
	}
)
