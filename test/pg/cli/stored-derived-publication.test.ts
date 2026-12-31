/**
 * End-to-end PostgreSQL 19 verification that a `StoredTable`-backed derived relation with an antijoin (exact
 * `Qti.LiveEntry` shape) publishes directly from its physical table, exports `ExtBase(closedBase: false)` with its PK
 * index in `interface.json`, and allows an independent consumer to query it by PK and join it under `planAdvice: "on"`
 * with `INDEX_SCAN` on `"LiveEntry__pkey"` and zero subplans (fixing `GZ0090 DerivedImportWithSubplans` / B59).
 *
 * Also verifies negative controls:
 * 1. A non-stored (inline) derived publication with an antijoin (`InlineLiveEntry`) stays `ExtDerived` and continues
 *    to refuse consumer reads with `GZ0090` (`DerivedImportWithSubplans`).
 * 2. A consumer native FK onto a stored derived publication is refused (`GZ1108`, `ReferencedOpen`) and the publisher
 *    emits zero `GRANT REFERENCES` on `"LiveEntry"`.
 * 3. A consumer integrity law over a non-monotone (antijoin) stored derived publication is refused (`GZ1108`).
 *
 * Oracle: `Plan.Catalogue` (`derivedPublications`, `planPublicationsOnly`), `Ddl.Published` (`sourceOf`),
 * `Lower.Program` (`importViewsOf`, `buildExternalCatalog`), `Check.Published` (`closedBasePublished`,
 * `closedPublished`), and stock PostgreSQL 19 with `pg_plan_advice` (`planAdvice: "on"`).
 */

import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	node,
	type Runner,
	rows
} from "#test/pg/cli/cli.fixtures.ts"

const liveEntryPkey = primaryKeyName("LiveEntry")

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the stored-derived-publication test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "stored-derived-publication",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const pubRoot = "StPub"
const conRoot = "StCon"

const pubConfigText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["publisher.schema.ts"],
	planAdvice: "on",
	installer: "managedAdministrator",
	retirements: []
} satisfies gConfig.Config
`

const publisherSchemaText = `import * as g from "@bjornpagen/grizzle/schema"

export const Standing = g.unorderedEnumeration("Standing", ["live", "withdrawn"])

export const DocChange = g.relation(
	"DocChange",
	{
		id: g.int8,
		seq: g.int4,
		prior: g.int4,
		standing: Standing.one,
		version: g.int4,
		note: g.int4
	},
	(c) => [c.id, c.seq]
)

/**
 * StoredTable-backed derived relation with an antijoin (exact Qti.LiveEntry shape):
 * live head of each document's change chain, materialized because listLiveByVersion orders it.
 */
export const LiveEntry = g.derivedRelationKeyed(
	"LiveEntry",
	(r) => {
		const { c } = r.vars({ c: DocChange })
		return r
			.atom(DocChange, {
				id: c.id,
				seq: c.seq,
				prior: c.prior,
				standing: "live",
				version: c.version,
				note: c.note
			})
			.select(r.antijoin(DocChange, { id: c.id, prior: c.seq }))
			.project({ id: c.id, seq: c.seq, version: c.version, note: c.note })
	},
	(row) => [row.id]
)

/**
 * Non-stored (inline) negative control: identical antijoin shape, but no local ordered query reads it so
 * Analysis.Storage leaves it unstored.
 */
export const InlineLiveEntry = g.derivedRelationKeyed(
	"InlineLiveEntry",
	(r) => {
		const { c } = r.vars({ c: DocChange })
		return r
			.atom(DocChange, {
				id: c.id,
				seq: c.seq,
				prior: c.prior,
				standing: "live",
				version: c.version,
				note: c.note
			})
			.select(r.antijoin(DocChange, { id: c.id, prior: c.seq }))
			.project({ id: c.id, version: c.version })
	},
	(row) => [row.id]
)

/** Strict subset projection (2 of LiveEntry's 4 columns), mirroring Qti.qtiLiveEntries. */
export const liveEntries = g.publish("liveEntries", LiveEntry, (e) => [e.id, e.version])
export const inlineLiveEntries = g.publish("inlineLiveEntries", InlineLiveEntry, (e) => [
	e.id,
	e.version
])

const externalReader = g.externalPrincipal("StCon", "reader")
export const liveEntriesGrant = g.grant(liveEntries, [externalReader])
export const inlineLiveEntriesGrant = g.grant(inlineLiveEntries, [externalReader])

export const StPub = g.schema(
	"StPub",
	[DocChange, LiveEntry, InlineLiveEntry],
	[liveEntries, inlineLiveEntries]
)

export const listLiveByVersion = g
	.query("listLiveByVersion", StPub)
	.rule((r) => {
		const { e } = r.vars({ e: LiveEntry })
		return r
			.atom(LiveEntry, { id: e.id, seq: e.seq, version: e.version, note: e.note })
			.project({ id: e.id, version: e.version })
	})
	.orderBy((h) => [g.asc(h.version), g.asc(h.id)])
	.take(50)

export const saveDocChanges = g.updateProgram(
	"saveDocChanges",
	StPub,
	g.call,
	g
		.transition(StPub)
		.params({ changes: g.tuplesOf(DocChange) })
		.changes((u, p) => [u.insert(DocChange, p.changes)]),
	[],
	[],
	() => []
)

export const editor = g.principal(
	"editor",
	StPub,
	[],
	[listLiveByVersion],
	[saveDocChanges],
	[],
	[],
	[g.policy(DocChange, g.allTuples)],
	[],
	[]
)

export const pub_app = g.loginRole("pub_app", StPub, [editor], 4, 10_000)
`

const conConfigText = (interfacePath: string, interfaceSha256: string): string =>
	`import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["consumer.schema.ts"],
	planAdvice: "on",
	installer: "managedAdministrator",
	retirements: [],
	externalCatalogs: [
		{
			root: "StPub",
			interface: ${JSON.stringify(interfacePath)},
			sha256: ${JSON.stringify(interfaceSha256)}
		}
	]
} satisfies gConfig.ConsumerConfig
`

interface ConsumerOpts {
	readonly liveDigest: string
	readonly inlineDigest: string
	readonly mode: "valid" | "inlineSubplans" | "badFk" | "badLaw"
}

const consumerSchemaText = (opts: ConsumerOpts): string => {
	const useInline = opts.mode === "inlineSubplans"
	const pubName = useInline ? "inlineLiveEntries" : "liveEntries"
	const digest = useInline ? opts.inlineDigest : opts.liveDigest
	const extraConstraints =
		opts.mode === "badFk"
			? `g.inclusion(
			"BadStoredDerivedFk",
			g.hidden,
			g.on(Assignment, (a) => [a.docId]),
			g.on(ImportedLiveEntry, (e) => [e.id])
		)`
			: opts.mode === "badLaw"
				? `g.denialConstraint("BadStoredDerivedLaw", g.hidden, (r) => {
			const { a, e } = r.vars({ a: Assignment, e: ImportedLiveEntry })
			return r
				.atom(Assignment, { assignId: a.assignId, docId: a.docId, label: a.label })
				.atom(ImportedLiveEntry, { id: a.docId, version: e.version })
				.select(g.lt(e.version, a.label))
				.project({ assignId: a.assignId })
		})`
				: ""

	return `import * as g from "@bjornpagen/grizzle/schema"

const extLive = g.externalPublication("StPub", "StPub", ${JSON.stringify(pubName)}, {
	id: g.int8,
	version: g.int4
})

export const ImportedLiveEntry = g.import(
	"LiveEntry",
	{ publication: extLive, definition: g.pinnedDigest(${JSON.stringify(digest)}) },
	(p) => [p.id, p.version],
	(e) => [e.id]
)

export const Assignment = g.relation(
	"Assignment",
	{ assignId: g.int8, docId: g.int8, label: g.int4 },
	(a) => [a.assignId]
)

export const StCon = g.schema(
	"StCon",
	[ImportedLiveEntry, Assignment],
	[${extraConstraints}]
)

export const getLiveById = g
	.query("getLiveById", StCon)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { e } = r.vars({ e: ImportedLiveEntry })
		return r
			.atom(ImportedLiveEntry, { id: p.id, version: e.version })
			.project({ id: p.id, version: e.version })
	})

export const assignmentLiveVersion = g
	.query("assignmentLiveVersion", StCon)
	.params({ assignId: g.int8 })
	.rule((r, p) => {
		const { a, e } = r.vars({ a: Assignment, e: ImportedLiveEntry })
		return r
			.atom(Assignment, { assignId: p.assignId, docId: a.docId, label: a.label })
			.atom(ImportedLiveEntry, { id: a.docId, version: e.version })
			.project({ assignId: p.assignId, docId: a.docId, version: e.version, label: a.label })
	})

export const saveAssignments = g.updateProgram(
	"saveAssignments",
	StCon,
	g.call,
	g
		.transition(StCon)
		.params({ assignments: g.tuplesOf(Assignment) })
		.changes((u, p) => [u.insert(Assignment, p.assignments)]),
	[],
	[],
	() => []
)

export const reader = g.principal(
	"reader",
	StCon,
	[],
	[getLiveById, assignmentLiveVersion],
	[saveAssignments],
	[],
	[],
	[g.policy(Assignment, g.allTuples)],
	[],
	[]
)

export const con_app = g.loginRole("con_app", StCon, [reader], 4, 10_000)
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
	deploymentId: "st-pub",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const conLayer = G.NodeDb.layer({
	login: Con.con_app,
	deploymentId: "st-con",
	reach,
	credential: { tag: "Peer" },
	host: { tag: "LongLived" }
})

const editor = G.principal(Pub.pub_app.roles.editor, {})
const reader = G.principal(Con.con_app.roles.reader, {})

const runOp = () => {
	if (req.op === "saveDocChanges") {
		return G.write(
			Pub.saveDocChanges,
			{
				changes: req.changes.map((c) => ({
					id: BigInt(c.id),
					seq: c.seq,
					prior: c.prior,
					standing: c.standing,
					version: c.version,
					note: c.note
				}))
			},
			editor
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))
	}
	if (req.op === "saveAssignments") {
		return G.write(
			Con.saveAssignments,
			{
				assignments: req.assignments.map((a) => ({
					assignId: BigInt(a.assignId),
					docId: BigInt(a.docId),
					label: a.label
				}))
			},
			reader
		).pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))
	}
	if (req.op === "getLiveById") {
		return G.read(Con.getLiveById, { id: BigInt(req.id) }, reader).pipe(
			G.Deadline.within("20 seconds"),
			Effect.provide(conLayer)
		)
	}
	if (req.op === "assignmentLiveVersion") {
		return G.read(Con.assignmentLiveVersion, { assignId: BigInt(req.assignId) }, reader).pipe(
			G.Deadline.within("20 seconds"),
			Effect.provide(conLayer)
		)
	}
	throw new Error("unknown op: " + req.op)
}

Effect.runPromise(Effect.result(runOp())).then((r) => {
	if (r._tag === "Success") {
		const out = Array.isArray(r.success)
			? r.success.map((row) =>
					Object.fromEntries(
						Object.entries(row).map(([k, v]) => [k, typeof v === "bigint" ? String(v) : v])
					)
				)
			: r.success
		console.log(JSON.stringify({ ok: true, result: out }))
	} else {
		const err = r.failure
		console.log(
			JSON.stringify({
				ok: false,
				tag: err._tag,
				code: err.code ?? "",
				message: err.message ?? String(err)
			})
		)
	}
})
`

interface ParsedKeyIndex {
	readonly columns: ReadonlyArray<string>
	readonly name: string
	readonly schema: string
}

interface ParsedPub {
	readonly publication: string
	readonly definition: string
	readonly closedLaw: boolean
	readonly sourceView: string
	readonly backingKind: "base" | "derived"
	readonly closedBase: boolean
	readonly keyIndexes: ReadonlyArray<ParsedKeyIndex>
}

const fieldOf = (obj: unknown, key: string): unknown =>
	typeof obj === "object" && obj !== null ? Reflect.get(obj, key) : undefined

const parsePubs = (text: string): ReadonlyArray<ParsedPub> => {
	const raw: unknown = JSON.parse(text)
	const pubs = fieldOf(raw, "publications")
	assert.ok(Arr.isArray(pubs), "interface.json has publications array")
	const out: Array<ParsedPub> = []
	for (const p of pubs) {
		const publication = fieldOf(p, "publication")
		const definition = fieldOf(p, "definition")
		const closedLaw = fieldOf(p, "closedLaw")
		const sourceView = fieldOf(p, "sourceView")
		const backing = fieldOf(p, "backing")
		const kind = fieldOf(backing, "kind")
		const closedBase = fieldOf(backing, "closedBase")
		const rawKeyIndexes = fieldOf(backing, "keyIndexes")
		assert.ok(
			typeof publication === "string" &&
				typeof definition === "string" &&
				typeof closedLaw === "boolean" &&
				typeof sourceView === "string" &&
				(kind === "base" || kind === "derived"),
			"publication entry well-typed"
		)
		const keyIndexes: Array<ParsedKeyIndex> = []
		if (Arr.isArray(rawKeyIndexes)) {
			for (const ix of rawKeyIndexes) {
				const cols = fieldOf(ix, "columns")
				const name = fieldOf(ix, "name")
				const schema = fieldOf(ix, "schema")
				if (
					Arr.isArray(cols) &&
					Arr.every(cols, (c): c is string => typeof c === "string") &&
					typeof name === "string" &&
					typeof schema === "string"
				) {
					keyIndexes.push({ columns: cols, name, schema })
				}
			}
		}
		out.push({
			publication,
			definition,
			closedLaw,
			sourceView,
			backingKind: kind,
			closedBase: closedBase === true,
			keyIndexes
		})
	}
	return out
}

const findPub = (pubs: ReadonlyArray<ParsedPub>, name: string): ParsedPub =>
	Option.getOrElse(
		Arr.findFirst(pubs, (p) => p.publication === name),
		() => assert.fail(`interface.json missing publication ${name}`)
	)

const readSqlFolder = (fs: FileSystem.FileSystem, dir: string) =>
	Effect.gen(function* () {
		const entries = yield* fs.readDirectory(dir)
		const sqlFiles = Arr.sort(Arr.filter(entries, Str.endsWith(".sql")), Order.String)
		const parts = yield* Effect.forEach(sqlFiles, (f) => fs.readFileString(`${dir}/${f}`))
		return Arr.join(parts, "\n")
	})

const setupManagedRole = (member: PgMember, database: string, role: string) =>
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

/**
 * An independent consumer queries a `StoredTable`-backed antijoin derived publication (`LiveEntry`) by PK and join
 * under `planAdvice: "on"` with `INDEX_SCAN` on `"LiveEntry__pkey"`, zero subplans, zero superuser, exact B59
 * live-only semantics on PG 19, and negative controls for inline antijoin publications and FKs/laws.
 */
export const storedDerivedAntijoinPublicationServesIndependentConsumerByPrimaryKeyIndex =
	property.exhaust(
		finite((source) => source.draw(element(["storedDerivedAntijoin"] as const))),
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
							const rootDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-stpub-" })
							const pubDir = `${rootDir}/pub`
							const conDir = `${rootDir}/con`
							const negDir = `${rootDir}/neg`
							yield* fs.makeDirectory(pubDir)
							yield* fs.makeDirectory(conDir)
							yield* fs.makeDirectory(negDir)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${pubDir}/node_modules`)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${conDir}/node_modules`)
							yield* fs.symlink(`${checkoutRoot}/node_modules`, `${negDir}/node_modules`)

							const pubAdmin = `${clone.name}__stpub_admin`
							const conAdmin = `${clone.name}__stcon_admin`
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
									yield* setupManagedRole(clone.member, clone.name, pubAdmin)
									yield* setupManagedRole(clone.member, clone.name, conAdmin)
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

							const pubSql = yield* readSqlFolder(fs, `${pubDir}/migrations/StPub/1_init`)
							const ifacePath = `${pubDir}/migrations/StPub/1_init/interface.json`
							const ifaceBytes = yield* fs.readFile(ifacePath)
							const ifaceSha = sha256(ifaceBytes).toHex()
							const pubs = parsePubs(yield* fs.readFileString(ifacePath))
							const livePub = findPub(pubs, "StPub.liveEntries")
							const inlinePub = findPub(pubs, "StPub.inlineLiveEntries")

							assert.ok(
								Str.includes('CREATE TABLE "StPub"."LiveEntry"')(pubSql),
								"LiveEntry is materialized as physical StoredTable"
							)
							assert.ok(
								Str.includes(
									`CREATE VIEW "__grizzle__StPub__published".${livePub.sourceView} WITH (security_barrier = true) AS SELECT`
								)(pubSql) && Str.includes('FROM "StPub"."LiveEntry" AS g__0')(pubSql),
								`liveEntries source view must read directly from "StPub"."LiveEntry" without re-expanding the antijoin:\n${pubSql}`
							)
							assert.ok(
								Str.includes('CREATE POLICY "publisher__published__policy" ON "StPub"."LiveEntry"')(
									pubSql
								),
								"publisherPolicy is installed on physical StoredTable LiveEntry"
							)
							assert.ok(
								!Str.includes("GRANT REFERENCES")(pubSql),
								"publisher emits zero GRANT REFERENCES for stored derived tables"
							)
							assert.ok(
								Str.includes(
									`GRANT SELECT ("id") ON TABLE "__grizzle__StPub__published".${livePub.sourceView} TO "o__StPub__StCon" WITH GRANT OPTION`
								)(pubSql) &&
									Str.includes(
										`GRANT SELECT ("version") ON TABLE "__grizzle__StPub__published".${livePub.sourceView} TO "o__StPub__StCon" WITH GRANT OPTION`
									)(pubSql) &&
									!Str.includes(
										`GRANT SELECT ("note") ON TABLE "__grizzle__StPub__published".${livePub.sourceView} TO "o__StPub__StCon"`
									)(pubSql) &&
									!Str.includes(
										`GRANT SELECT ("seq") ON TABLE "__grizzle__StPub__published".${livePub.sourceView} TO "o__StPub__StCon"`
									)(pubSql),
								"offer role receives SELECT ONLY on the published subset (id, version), never unpublished columns"
							)

							assert.equal(livePub.backingKind, "base", "stored LiveEntry exports ExtBase")
							assert.equal(livePub.closedBase, false, "stored LiveEntry has closedBase = false")
							assert.equal(livePub.closedLaw, false, "antijoin LiveEntry has closedLaw = false")
							assert.deepEqual(
								livePub.keyIndexes,
								[{ columns: ["id"], name: liveEntryPkey, schema: "StPub" }],
								"stored LiveEntry exports primary key index"
							)
							assert.equal(
								inlinePub.backingKind,
								"derived",
								"non-stored InlineLiveEntry stays ExtDerived"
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

							const grantOffer = yield* grizzle(
								checkoutRoot,
								pubDir,
								["grant-offer", "grizzle.config.ts", "StCon", conAdmin],
								clone.member,
								clone.name,
								pubRunner
							)
							assert.equal(grantOffer.status, 0, `grant-offer: ${Arr.join(grantOffer.lines, "\n")}`)

							const relIface = "../pub/migrations/StPub/1_init/interface.json"
							yield* fs.writeFileString(
								`${conDir}/grizzle.config.ts`,
								conConfigText(relIface, ifaceSha)
							)
							yield* fs.writeFileString(
								`${conDir}/consumer.schema.ts`,
								consumerSchemaText({
									liveDigest: livePub.definition,
									inlineDigest: inlinePub.definition,
									mode: "valid"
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

							const generatedCon = yield* fs.readFileString(`${conDir}/consumer.schema.g.js`)
							const expectedIndexToken = `\\"StPub\\".\\"${liveEntryPkey}\\"`
							assert.ok(
								Str.includes("INDEX_SCAN(")(generatedCon) &&
									Str.includes(expectedIndexToken)(generatedCon),
								"consumer advice uses INDEX_SCAN on LiveEntry primary key"
							)
							const getLiveLine = Arr.findFirst(
								Str.split("\n")(generatedCon),
								Str.includes("export const getLiveById =")
							)
							assert.ok(
								Option.isSome(getLiveLine) &&
									Str.includes("INDEX_SCAN(")(getLiveLine.value) &&
									Str.includes(expectedIndexToken)(getLiveLine.value) &&
									!Str.includes("q__")(getLiveLine.value),
								"getLiveById uses INDEX_SCAN on LiveEntry primary key with zero subplans"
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
									const parsed: unknown = JSON.parse(last)
									const msg = fieldOf(parsed, "message")
									return {
										ok: fieldOf(parsed, "ok") === true,
										result: fieldOf(parsed, "result"),
										message: typeof msg === "string" ? msg : ""
									}
								})

							const seeded = yield* runJson({
								op: "saveDocChanges",
								changes: [
									{ id: "10", seq: 0, prior: -1, standing: "live", version: 1, note: 101 },
									{ id: "10", seq: 1, prior: 0, standing: "live", version: 2, note: 102 },
									{ id: "20", seq: 0, prior: -1, standing: "live", version: 10, note: 201 },
									{ id: "20", seq: 1, prior: 0, standing: "live", version: 3, note: 202 },
									{ id: "30", seq: 0, prior: -1, standing: "live", version: 5, note: 301 },
									{ id: "30", seq: 1, prior: 0, standing: "withdrawn", version: 5, note: 302 }
								]
							})
							assert.equal(seeded.ok, true, `seed DocChange: ${seeded.message}`)

							const savedAsgn = yield* runJson({
								op: "saveAssignments",
								assignments: [
									{ assignId: "1", docId: "10", label: 11 },
									{ assignId: "2", docId: "20", label: 22 },
									{ assignId: "3", docId: "30", label: 33 }
								]
							})
							assert.equal(savedAsgn.ok, true, `seed Assignment: ${savedAsgn.message}`)

							const r10 = yield* runJson({ op: "getLiveById", id: "10" })
							assert.equal(r10.ok, true, `getLiveById(10): ${r10.message}`)
							assert.deepEqual(r10.result, [{ id: "10", version: 2 }])

							const r20 = yield* runJson({ op: "getLiveById", id: "20" })
							assert.equal(r20.ok, true, `getLiveById(20): ${r20.message}`)
							assert.deepEqual(
								r20.result,
								[{ id: "20", version: 3 }],
								"returns live version 3, NOT highest version 10 (B59 invariant)"
							)

							const r30 = yield* runJson({ op: "getLiveById", id: "30" })
							assert.equal(r30.ok, true, `getLiveById(30): ${r30.message}`)
							assert.deepEqual(r30.result, [], "withdrawn document returns no live entry")

							const j1 = yield* runJson({ op: "assignmentLiveVersion", assignId: "1" })
							assert.equal(j1.ok, true, `assignmentLiveVersion(1): ${j1.message}`)
							assert.deepEqual(j1.result, [{ assignId: "1", docId: "10", label: 11, version: 2 }])

							const j2 = yield* runJson({ op: "assignmentLiveVersion", assignId: "2" })
							assert.equal(j2.ok, true, `assignmentLiveVersion(2): ${j2.message}`)
							assert.deepEqual(j2.result, [{ assignId: "2", docId: "20", label: 22, version: 3 }])

							const j3 = yield* runJson({ op: "assignmentLiveVersion", assignId: "3" })
							assert.equal(j3.ok, true, `assignmentLiveVersion(3): ${j3.message}`)
							assert.deepEqual(j3.result, [], "join omits withdrawn document")

							yield* fs.writeFileString(
								`${negDir}/grizzle.config.ts`,
								conConfigText(relIface, ifaceSha)
							)
							yield* fs.writeFileString(
								`${negDir}/consumer.schema.ts`,
								consumerSchemaText({
									liveDigest: livePub.definition,
									inlineDigest: inlinePub.definition,
									mode: "inlineSubplans"
								})
							)
							const negInline = yield* grizzle(
								checkoutRoot,
								negDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(negInline.status, 1, "inline antijoin derived publication must refuse")
							assert.ok(
								Arr.some(negInline.lines, Str.includes("GZ0090")),
								`expected GZ0090 DerivedImportWithSubplans, got: ${Arr.join(negInline.lines, "\n")}`
							)

							yield* fs.writeFileString(
								`${negDir}/consumer.schema.ts`,
								consumerSchemaText({
									liveDigest: livePub.definition,
									inlineDigest: inlinePub.definition,
									mode: "badFk"
								})
							)
							const negFk = yield* grizzle(
								checkoutRoot,
								negDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(negFk.status, 1, "native FK onto stored derived publication must refuse")
							assert.ok(
								Arr.some(negFk.lines, Str.includes("GZ1108")),
								`expected GZ1108 for native FK onto stored derived table, got: ${Arr.join(negFk.lines, "\n")}`
							)

							yield* fs.writeFileString(
								`${negDir}/consumer.schema.ts`,
								consumerSchemaText({
									liveDigest: livePub.definition,
									inlineDigest: inlinePub.definition,
									mode: "badLaw"
								})
							)
							const negLaw = yield* grizzle(
								checkoutRoot,
								negDir,
								["generate", "grizzle.config.ts"],
								clone.member,
								clone.name,
								conRunner
							)
							assert.equal(negLaw.status, 1, "consumer law over antijoin LiveEntry must refuse")
							assert.ok(
								Arr.some(negLaw.lines, Str.includes("GZ1108")),
								`expected GZ1108 for law over antijoin LiveEntry, got: ${Arr.join(negLaw.lines, "\n")}`
							)
						})
					),
			oracle: {
				kind: "specification",
				name: "Plan.Catalogue, Ddl.Published, Lower.Program, and PG 19 execution with planAdvice: on"
			},
			box: "independent publisher StoredTable antijoin publication (LiveEntry) read by PK and join by independent consumer under planAdvice: on",
			kept: [],
			kills: []
		}
	)

const publisherSchemaNoOrderText = Str.replace(
	"[listLiveByVersion]",
	"[]"
)(
	Str.replace(
		`export const listLiveByVersion = g
	.query("listLiveByVersion", StPub)
	.rule((r) => {
		const { e } = r.vars({ e: LiveEntry })
		return r
			.atom(LiveEntry, { id: e.id, seq: e.seq, version: e.version, note: e.note })
			.project({ id: e.id, version: e.version })
	})
	.orderBy((h) => [g.asc(h.version), g.asc(h.id)])
	.take(50)

`,
		""
	)(publisherSchemaText)
)

/**
 * Live PostgreSQL 19 upgrade of an existing subset-projected `SourceBarrierView` (`ps__*`, 4-col heading with 2-col
 * offer) from an antijoin query over `"DocChange"` to `SELECT ... FROM "StPub"."LiveEntry" AS g__0` while a consumer
 * view already depends on `ps__*`: drafts `CREATE OR REPLACE VIEW` (zero `GZ0090`, zero `GZ0934`, zero `DROP VIEW`)
 * and applies online on PG 19 with zero `42P16` and zero `2BP01`.
 */
export const storedDerivedSourceViewUpgradesInPlaceOnPg19WithActiveConsumer = property.exhaust(
	finite((source) => source.draw(element(["upgradeComputedToStored"] as const))),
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
						const rootDir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-stpub-upg-" })
						const pubDir = `${rootDir}/pub`
						yield* fs.makeDirectory(pubDir)
						yield* fs.symlink(`${checkoutRoot}/node_modules`, `${pubDir}/node_modules`)

						const pubAdmin = `${clone.name}__stpub_upg_admin`
						const conAdmin = `${clone.name}__stcon_upg_admin`
						const pubRunner: Runner = {
							kind: "installer",
							role: pubAdmin,
							password: "installer"
						}

						yield* Effect.acquireRelease(
							Effect.gen(function* () {
								yield* dropRoles(clone.member, clone.name, pubRoot).pipe(Effect.ignore)
								yield* setupManagedRole(clone.member, clone.name, pubAdmin)
								yield* setupManagedRole(clone.member, clone.name, conAdmin)
							}),
							() =>
								Effect.gen(function* () {
									yield* rows(
										clone.member,
										clone.name,
										'DROP SCHEMA IF EXISTS "StConDep" CASCADE'
									).pipe(Effect.exit, Effect.asVoid)
									yield* releaseManagedRole(clone.member, clone.name, conAdmin)
									yield* releaseManagedRole(clone.member, clone.name, pubAdmin)
									yield* dropRoles(clone.member, clone.name, pubRoot)
									yield* dropManagedRole(clone.member, clone.name, conAdmin)
									yield* dropManagedRole(clone.member, clone.name, pubAdmin)
								}).pipe(Effect.exit, Effect.asVoid)
						)

						yield* fs.writeFileString(`${pubDir}/grizzle.config.ts`, pubConfigText)
						yield* fs.writeFileString(`${pubDir}/publisher.schema.ts`, publisherSchemaNoOrderText)

						const d1 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["migrate", "new", "grizzle.config.ts", "init"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(d1.status, 0, `v1 migrate new: ${Arr.join(d1.lines, "\n")}`)
						const g1 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["generate", "grizzle.config.ts"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(g1.status, 0, `v1 generate: ${Arr.join(g1.lines, "\n")}`)
						const m1 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(m1.status, 0, `v1 migrate: ${Arr.join(m1.lines, "\n")}`)

						const pubs1 = parsePubs(
							yield* fs.readFileString(`${pubDir}/migrations/StPub/1_init/interface.json`)
						)
						const live1 = findPub(pubs1, "StPub.liveEntries")
						assert.equal(live1.backingKind, "derived", "v1 unstored LiveEntry starts ExtDerived")

						const grant1 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["grant-offer", "grizzle.config.ts", "StCon", conAdmin],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(grant1.status, 0, `grant-offer: ${Arr.join(grant1.lines, "\n")}`)

						yield* rows(clone.member, clone.name, 'CREATE SCHEMA "StConDep"')
						yield* rows(
							clone.member,
							clone.name,
							`CREATE VIEW "StConDep"."dep_live" WITH (security_barrier = true) AS
							SELECT "id", "version" FROM "__grizzle__StPub__published".${live1.sourceView}`
						)
						yield* rows(
							clone.member,
							clone.name,
							`INSERT INTO "StPub"."DocChange" ("id", "seq", "prior", "standing", "version", "note") VALUES
							(10, 0, -1, 0, 1, 101),
							(10, 1, 0, 0, 2, 102),
							(20, 0, -1, 0, 10, 201),
							(20, 1, 0, 0, 3, 202),
							(30, 0, -1, 0, 5, 301),
							(30, 1, 0, 1, 5, 302)`
						)
						const beforeRows = yield* rows(
							clone.member,
							clone.name,
							'SELECT "id", "version" FROM "StConDep"."dep_live" ORDER BY "id"'
						)
						assert.deepEqual(beforeRows, ["10|2", "20|3"])

						yield* fs.writeFileString(`${pubDir}/publisher.schema.ts`, publisherSchemaText)
						const d2 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["migrate", "new", "grizzle.config.ts", "store_live"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(d2.status, 0, `v2 migrate new: ${Arr.join(d2.lines, "\n")}`)
						const g2 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["generate", "grizzle.config.ts"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(g2.status, 0, `v2 generate: ${Arr.join(g2.lines, "\n")}`)
						const upgSql = yield* readSqlFolder(fs, `${pubDir}/migrations/StPub/2_store_live`)
						assert.ok(
							Str.includes('CREATE TABLE "StPub"."LiveEntry"')(upgSql) &&
								Str.includes(
									`CREATE OR REPLACE VIEW "__grizzle__StPub__published".${live1.sourceView}`
								)(upgSql) &&
								Str.includes('FROM "StPub"."LiveEntry" AS g__0')(upgSql) &&
								!Str.includes(`DROP VIEW "__grizzle__StPub__published".${live1.sourceView}`)(
									upgSql
								),
							`upgrade must replace ps__* in place from LiveEntry without DROP VIEW:\n${upgSql}`
						)

						const m2 = yield* grizzle(
							checkoutRoot,
							pubDir,
							["migrate", "grizzle.config.ts", "--lock-wait", "5"],
							clone.member,
							clone.name,
							pubRunner
						)
						assert.equal(
							m2.status,
							0,
							`v2 migrate with active dependent consumer view: ${Arr.join(m2.lines, "\n")}`
						)

						const viewDef = yield* rows(
							clone.member,
							clone.name,
							`SELECT pg_get_viewdef('"__grizzle__StPub__published".${live1.sourceView}'::regclass)`
						)
						assert.ok(
							Arr.some(viewDef, Str.includes('"LiveEntry"')),
							`live PG 19 view must now read LiveEntry: ${Arr.join(viewDef, "\n")}`
						)

						const afterRows = yield* rows(
							clone.member,
							clone.name,
							'SELECT "id", "version" FROM "StConDep"."dep_live" ORDER BY "id"'
						)
						assert.deepEqual(
							afterRows,
							["10|2", "20|3"],
							"dependent consumer view keeps returning exact live rows right after in-place upgrade"
						)

						const pubs2 = parsePubs(
							yield* fs.readFileString(`${pubDir}/migrations/StPub/2_store_live/interface.json`)
						)
						const live2 = findPub(pubs2, "StPub.liveEntries")
						assert.equal(live2.sourceView, live1.sourceView, "sourceView name stays stable")
						assert.equal(live2.backingKind, "base", "v2 interface.json exports ExtBase")
						assert.equal(live2.closedBase, false)
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Graph, Migrate.Draft ReplaceView, and live PG 19 CREATE OR REPLACE VIEW over dependent view"
		},
		box: "in-place upgrade of subset-projected SourceBarrierView from antijoin to StoredTable on live PG 19 with active dependent consumer view",
		kept: [],
		kills: []
	}
)
