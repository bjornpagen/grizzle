/**
 * Expand-only drafting during an open compatibility window (`WindowAdjacent` / `WindowRetained`) and online
 * `DROP INDEX CONCURRENTLY IF EXISTS` on explicit `--contract`, verified against the compiled engine and stock
 * PostgreSQL 19:
 *
 * 1. `openWindowMigrateNewNeverContractsUnlessAsked` exhausts open windows (`adjacent` and `retained`) across
 *    new-contract additions, same-contract changes, and reverts to an already-accepted contract, with and without
 *    `--contract`:
 *    - without `--contract`, `grizzle migrate new` NEVER emits `DROP FUNCTION` or `DROP INDEX`, keeps every previously
 *      accepted contract (monotone superset), and retains every previously kept function and live-table index;
 *    - with `--contract`, obsolete predecessors retire, obsolete functions drop transactionally (`DROP FUNCTION`), and
 *      obsolete live-table indexes drop online (`-- grizzle: no-transaction` + `DROP INDEX CONCURRENTLY IF EXISTS`)
 *      ordered before transactional drops.
 * 2. `openWindowExpandAndOnlineConcurrentDropApplyOnPg19` runs the 4-generation lifecycle on a populated PostgreSQL 19
 *    database (`v1 -> v2 (WindowAdjacent) -> v3 (WindowRetained, no --contract, 0 drops) -> v4 (--contract)`),
 *    including simulated partial-failure recovery where `DROP INDEX CONCURRENTLY IF EXISTS` already ran before the
 *    history commit, followed by idempotent re-application.
 *
 * Oracle: Migrate.Draft (`place`, `windowOf`, `changes`), Ddl.Snapshot (`WindowRetained`), and `apply.ts` online
 * execution and PostgreSQL 19 `pg_index` / `pg_proc` / `accepted_contract` catalogs.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, Predicate, Result, String as Str } from "effect"
import {
	asSuperuser,
	client,
	dropRoles,
	grizzle,
	node,
	rows,
	stateOf
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the expand-only and online drop test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "expand-only-online-drop",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Notes"
const internalsSchema = `__grizzle__${root}`
const internals = `"${internalsSchema}"`
const noTxHeader = "-- grizzle: no-transaction\n"

const configText = (advice: "off" | "on") => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["notes.schema.ts"],
	planAdvice: "${advice}",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface NotesSpec {
	readonly writeVersion: "v1" | "v2"
	readonly withByLabel: boolean
	readonly withByTag: boolean
	readonly withById: boolean
	readonly withByIdExtra: boolean
}

const notesSchema = (spec: NotesSpec): string => {
	const reads = Arr.filter(
		[
			spec.withByLabel ? "byLabel" : "",
			spec.withByTag ? "byTag" : "",
			spec.withById ? "byId" : "",
			spec.withByIdExtra ? "byIdExtra" : ""
		],
		Str.isNonEmpty
	)
	const writeName = spec.writeVersion === "v1" ? "addNotesV1" : "addNotesV2"
	const paramName = spec.writeVersion === "v1" ? "rows" : "entries"
	return `import * as g from "@bjornpagen/grizzle/schema"

export const Note = g.relation("Note", { id: g.int8, label: g.str.bytes(64), tag: g.str.bytes(64) }, (n) => [n.id])
export const Notes = g.schema("Notes", [Note], [])

${
	spec.withByLabel
		? `export const byLabel = g.query("byLabel", Notes).params({ label: g.str.bytes(64) }).rule((r, p) => {
	const { n } = r.vars({ n: Note })
	return r.atom(Note, { id: n.id, label: n.label }).select(g.eq(n.label, p.label)).project({ id: n.id })
})`
		: ""
}
${
	spec.withByTag
		? `export const byTag = g.query("byTag", Notes).params({ tag: g.str.bytes(64) }).rule((r, p) => {
	const { n } = r.vars({ n: Note })
	return r.atom(Note, { id: n.id, tag: n.tag }).select(g.eq(n.tag, p.tag)).project({ id: n.id })
})`
		: ""
}
${
	spec.withById
		? `export const byId = g.query("byId", Notes).params({ id: g.int8 }).rule((r, p) => {
	const { n } = r.vars({ n: Note })
	return r.atom(Note, { id: n.id, label: n.label }).select(g.eq(n.id, p.id)).project({ id: n.id, label: n.label })
})`
		: ""
}
${
	spec.withByIdExtra
		? `export const byIdExtra = g.query("byIdExtra", Notes).params({ id: g.int8 }).rule((r, p) => {
	const { n } = r.vars({ n: Note })
	return r.atom(Note, { id: n.id, tag: n.tag }).select(g.eq(n.id, p.id)).project({ id: n.id, tag: n.tag })
})`
		: ""
}

export const ${writeName} = g.updateProgram(
	"${writeName}",
	Notes,
	g.call,
	g.transition(Notes).params({ ${paramName}: g.tuplesOf(Note) }).changes((u, p) => [u.insert(Note, p.${paramName})]),
	[],
	[],
	() => []
)

export const app = g.principal("app", Notes, [], [${Arr.join(reads, ", ")}], [${writeName}], [], [], [g.policy(Note, g.allTuples)], [], [])
export const notes_app = g.loginRole("notes_app", Notes, [app], 4, 10_000)
`
}

const v1Spec: NotesSpec = {
	writeVersion: "v1",
	withByLabel: true,
	withByTag: false,
	withById: false,
	withByIdExtra: false
}

const v2Spec: NotesSpec = {
	writeVersion: "v2",
	withByLabel: false,
	withByTag: true,
	withById: false,
	withByIdExtra: false
}

const v3Spec: NotesSpec = {
	writeVersion: "v2",
	withByLabel: false,
	withByTag: true,
	withById: true,
	withByIdExtra: false
}

const v4Spec: NotesSpec = {
	writeVersion: "v2",
	withByLabel: false,
	withByTag: true,
	withById: true,
	withByIdExtra: true
}

interface ParsedSnapshot {
	readonly contract: string
	readonly accepted: ReadonlyArray<string>
	readonly windowKind: string
	readonly windowPrevious: ReadonlyArray<string>
	readonly writeFunctions: ReadonlyArray<string>
	readonly indexes: ReadonlyArray<string>
}

const parseSnapshotFacts = (text: string): ParsedSnapshot => {
	const parsed = readCanonical(Str.trimEnd(text))
	if (parsed.kind !== "read" || !Predicate.isObject(parsed.value)) {
		return assert.fail("snapshot is canonical JSON object")
	}
	const snap = parsed.value
	const generation = Predicate.hasProperty(snap, "generation") ? snap.generation : undefined
	const contract =
		Predicate.isObject(generation) &&
		Predicate.hasProperty(generation, "contract") &&
		typeof generation.contract === "string"
			? generation.contract
			: assert.fail("snapshot missing generation.contract")
	const acceptedRaw =
		Predicate.hasProperty(snap, "accepted") && Arr.isArray(snap.accepted)
			? snap.accepted
			: assert.fail("snapshot missing accepted")
	const accepted = Arr.map(acceptedRaw, (entry) =>
		Predicate.isObject(entry) && Predicate.hasProperty(entry, "id") && typeof entry.id === "string"
			? entry.id
			: assert.fail("accepted contract missing id")
	)
	const win = Predicate.hasProperty(snap, "window") ? snap.window : undefined
	const windowKind =
		Predicate.isObject(win) && Predicate.hasProperty(win, "kind") && typeof win.kind === "string"
			? win.kind
			: assert.fail("snapshot missing window.kind")
	const windowPreviousRaw =
		Predicate.isObject(win) && Predicate.hasProperty(win, "previous") ? win.previous : undefined
	const windowPrevious =
		typeof windowPreviousRaw === "string"
			? [windowPreviousRaw]
			: Arr.isArray(windowPreviousRaw)
				? Arr.filter(windowPreviousRaw, (x): x is string => typeof x === "string")
				: []
	const objectsRaw =
		Predicate.hasProperty(snap, "objects") && Arr.isArray(snap.objects)
			? snap.objects
			: assert.fail("snapshot missing objects")
	const writeFunctions = Arr.filterMap(objectsRaw, (obj) => {
		if (
			!Predicate.isObject(obj) ||
			!Predicate.hasProperty(obj, "kind") ||
			obj.kind !== "writeFunction" ||
			!Predicate.hasProperty(obj, "key") ||
			!Predicate.isObject(obj.key) ||
			!Predicate.hasProperty(obj.key, "parts") ||
			!Arr.isArray(obj.key.parts)
		) {
			return Result.failVoid
		}
		const name = obj.key.parts[1]
		return typeof name === "string" ? Result.succeed(name) : Result.failVoid
	})
	const indexes = Arr.filterMap(objectsRaw, (obj) => {
		if (
			!Predicate.isObject(obj) ||
			!Predicate.hasProperty(obj, "kind") ||
			obj.kind !== "index" ||
			!Predicate.hasProperty(obj, "key") ||
			!Predicate.isObject(obj.key) ||
			!Predicate.hasProperty(obj.key, "parts") ||
			!Arr.isArray(obj.key.parts)
		) {
			return Result.failVoid
		}
		const name = obj.key.parts[1]
		return typeof name === "string" ? Result.succeed(name) : Result.failVoid
	})
	return { contract, accepted, windowKind, windowPrevious, writeFunctions, indexes }
}

const readFolderSql = Effect.fn("readFolderSql")(function* (folderDir: string) {
	const fs = yield* FileSystem.FileSystem
	const names = Arr.sort(
		Arr.filter(yield* fs.readDirectory(folderDir), Str.endsWith(".sql")),
		Order.String
	)
	return yield* Effect.forEach(names, (name) =>
		Effect.map(fs.readFileString(`${folderDir}/${name}`), (text) => ({ name, text }))
	)
})

interface OpenWindowCase {
	readonly windowState: "adjacent" | "retained"
	readonly changeKind: "newQuery" | "sameContractAdvice" | "revertToV1"
	readonly askContract: boolean
}

type OpenWindowSituation =
	| "adjacent expand-only"
	| "retained expand-only"
	| "revert expand-only"
	| "adjacent --contract"
	| "retained --contract"

const openWindowBox = finite<OpenWindowCase>((source) => ({
	windowState: source.draw(element(["adjacent", "retained"] as const)),
	changeKind: source.draw(element(["newQuery", "sameContractAdvice", "revertToV1"] as const)),
	askContract: source.draw(boolean)
}))

const runOpenWindowCase = (
	checkoutRoot: string,
	memberPg: PgMember,
	database: string,
	input: OpenWindowCase,
	c: Case<OpenWindowSituation>
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-open-window-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})

			if (!input.askContract) {
				if (input.changeKind === "revertToV1") {
					c.note("revert expand-only")
				} else if (input.windowState === "adjacent") {
					c.note("adjacent expand-only")
				} else {
					c.note("retained expand-only")
				}
			} else if (input.windowState === "adjacent") {
				c.note("adjacent --contract")
			} else {
				c.note("retained --contract")
			}

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("off"))
			yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v1Spec))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			const snap0 = parseSnapshotFacts(
				yield* fs.readFileString(`${dir}/migrations/${root}/1_init/snapshot.json`)
			)
			const [v1WriteFn] = snap0.writeFunctions
			assert.ok(v1WriteFn !== undefined, "v1 installs its content-addressed write function")
			assert.ok(
				Arr.contains(snap0.indexes, "Note__label__id__idx"),
				"v1 installs Note__label__id__idx"
			)

			yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v2Spec))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v2"])
			const snap1 = parseSnapshotFacts(
				yield* fs.readFileString(`${dir}/migrations/${root}/2_expand_v2/snapshot.json`)
			)
			assert.equal(snap1.windowKind, "adjacent", "v2 opens an adjacent window")
			assert.ok(
				Arr.contains(snap1.writeFunctions, v1WriteFn) &&
					Arr.contains(snap1.indexes, "Note__label__id__idx"),
				"v2 retains v1 write function and Note__label__id__idx"
			)

			let priorSnap = snap1
			let nextFolderName = "3_probe"
			if (input.windowState === "retained") {
				yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v3Spec))
				yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v3"])
				const snap2 = parseSnapshotFacts(
					yield* fs.readFileString(`${dir}/migrations/${root}/3_expand_v3/snapshot.json`)
				)
				assert.equal(snap2.windowKind, "retained", "v3 opens a retained multi-predecessor window")
				assert.equal(snap2.accepted.length, 3, "v3 accepts all 3 contracts")
				priorSnap = snap2
				nextFolderName = "4_probe"
			}

			if (input.changeKind === "newQuery") {
				yield* fs.writeFileString(
					`${dir}/notes.schema.ts`,
					notesSchema(input.windowState === "adjacent" ? v3Spec : v4Spec)
				)
			} else if (input.changeKind === "sameContractAdvice") {
				yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("on"))
			} else {
				yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v1Spec))
			}

			const probeArgs = input.askContract
				? ["migrate", "new", "grizzle.config.ts", "probe", "--contract"]
				: ["migrate", "new", "grizzle.config.ts", "probe"]
			yield* ok(probeArgs)

			const probeDir = `${dir}/migrations/${root}/${nextFolderName}`
			const probeFiles = yield* readFolderSql(probeDir)
			const allSql = Arr.join(
				Arr.map(probeFiles, (f) => f.text),
				"\n"
			)
			const nextSnap = parseSnapshotFacts(yield* fs.readFileString(`${probeDir}/snapshot.json`))

			if (!input.askContract) {
				assert.ok(
					!Str.includes("DROP FUNCTION")(allSql),
					`expand-only draft during ${input.windowState} window (${input.changeKind}) must emit zero DROP FUNCTION:\n${allSql}`
				)
				assert.ok(
					!Str.includes("DROP INDEX")(allSql),
					`expand-only draft during ${input.windowState} window (${input.changeKind}) must emit zero DROP INDEX:\n${allSql}`
				)
				assert.ok(
					Arr.every(priorSnap.accepted, (id) => Arr.contains(nextSnap.accepted, id)),
					`expand-only draft must never retire a previously accepted contract: prior=${Arr.join(priorSnap.accepted, ",")}, next=${Arr.join(nextSnap.accepted, ",")}`
				)
				assert.ok(
					Arr.contains(nextSnap.writeFunctions, v1WriteFn),
					"expand-only draft retains v1 write function"
				)
				assert.ok(
					Arr.contains(nextSnap.indexes, "Note__label__id__idx"),
					"expand-only draft retains Note__label__id__idx"
				)
				if (input.changeKind === "newQuery") {
					assert.equal(
						nextSnap.windowKind,
						"retained",
						"new query during open window widens to retained"
					)
					assert.deepEqual(
						nextSnap.windowPrevious,
						priorSnap.accepted,
						"retained window previous lists all prior accepted contracts in canonical order"
					)
				}
				return
			}

			if (input.changeKind !== "revertToV1") {
				assert.ok(
					!Arr.contains(nextSnap.accepted, snap0.contract),
					`--contract retires v1 contract ${snap0.contract}`
				)
				assert.ok(
					!Arr.contains(nextSnap.writeFunctions, v1WriteFn),
					"--contract removes retired v1 write function from snapshot"
				)
				assert.ok(
					!Arr.contains(nextSnap.indexes, "Note__label__id__idx"),
					"--contract removes retired Note__label__id__idx from snapshot"
				)
				const expectedDropIdx = `${noTxHeader}DROP INDEX CONCURRENTLY IF EXISTS "${root}"."Note__label__id__idx";\n`
				const dropIdxFile = Arr.findFirst(probeFiles, (f) => f.text === expectedDropIdx)
				const dropFnFile = Arr.findFirst(
					probeFiles,
					(f) =>
						!Str.startsWith(noTxHeader)(f.text) &&
						Str.includes(`DROP FUNCTION "${internalsSchema}".${v1WriteFn}`)(f.text)
				)
				assert.ok(
					dropIdxFile._tag === "Some",
					`--contract emits online DROP INDEX CONCURRENTLY IF EXISTS:\n${allSql}`
				)
				assert.ok(
					dropFnFile._tag === "Some",
					`--contract emits transactional DROP FUNCTION for ${v1WriteFn}:\n${allSql}`
				)
				assert.ok(
					dropIdxFile.value.name < dropFnFile.value.name,
					`online DROP INDEX (${dropIdxFile.value.name}) precedes transactional DROP FUNCTION (${dropFnFile.value.name})`
				)
			}
		})
	)

/**
 * Exhaustive property over open compatibility windows (`adjacent` and `retained`), change kinds (new query,
 * same-contract advice change, revert to an earlier accepted contract), and `--contract` omitted vs passed:
 * `grizzle migrate new` during an open window NEVER emits a contraction (`DROP FUNCTION` / `DROP INDEX`) or retires
 * a kept contract unless `--contract` is explicitly passed; with `--contract`, obsolete live-table indexes drop via
 * `-- grizzle: no-transaction` `DROP INDEX CONCURRENTLY IF EXISTS`.
 */
export const openWindowMigrateNewNeverContractsUnlessAsked = property.exhaust(openWindowBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [
		"adjacent expand-only",
		"retained expand-only",
		"revert expand-only",
		"adjacent --contract",
		"retained --contract"
	] satisfies ReadonlyArray<Reached<OpenWindowSituation>>,
	check:
		({ db, checkout }, c: Case<OpenWindowSituation>) =>
		(input) =>
			Effect.scoped(
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const clone = yield* db
					yield* runOpenWindowCase(checkoutRoot, clone.member, clone.name, input, c)
				})
			),
	oracle: {
		kind: "specification",
		name: "Migrate.Draft expand-only open-window retention and online DROP INDEX CONCURRENTLY on --contract"
	},
	box: "(windowState: adjacent | retained) x (changeKind: newQuery | sameContractAdvice | revertToV1) x (askContract: false | true)",
	kept: [],
	kills: []
})

const v1WriteClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./notes.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.notes_app, deploymentId: "notes-v1", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.notes_app.roles.app, {})`,
		`const res = await Effect.runPromise(Effect.result(G.write(T.addNotesV1, { rows: [{ id: 1n, label: "alpha", tag: "t1" }, { id: 2n, label: "beta", tag: "t2" }] }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (res._tag !== "Success") { console.error(JSON.stringify(res.failure)); process.exit(1) }`,
		`console.log(JSON.stringify({ ok: true }))`
	],
	"\n"
)

const v3VerifyClient = Arr.join(
	[
		`import { Effect } from "effect"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as T from "./notes.schema.g.js"`,
		`const layer = G.NodeDb.layer({ login: T.notes_app, deploymentId: "notes-v3", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const p = G.principal(T.notes_app.roles.app, {})`,
		`const w = await Effect.runPromise(Effect.result(G.write(T.addNotesV2, { entries: [{ id: 3n, label: "gamma", tag: "t1" }] }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (w._tag !== "Success") { console.error(JSON.stringify(w.failure)); process.exit(1) }`,
		`const r = await Effect.runPromise(Effect.result(G.read(T.byTag, { tag: "t1" }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
		`if (r._tag !== "Success") { console.error(JSON.stringify(r.failure)); process.exit(1) }`,
		`console.log(JSON.stringify({ ids: r.success.map((x) => String(x.id)).sort() }))`
	],
	"\n"
)

const runPg19Lifecycle = (checkoutRoot: string, memberPg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-expand-pg19-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText("off"))

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, memberPg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const pgIndexes = () =>
				rows(
					memberPg,
					database,
					`SELECT c.relname || '|' || i.indisvalid::text
					 FROM pg_catalog.pg_index i
					 JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
					 JOIN pg_catalog.pg_class t ON t.oid = i.indrelid
					 JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
					 WHERE n.nspname = '${root}' AND t.relname = 'Note' AND c.relname LIKE '%__idx'
					 ORDER BY c.relname`
				)
			const pgWriteFns = () =>
				rows(
					memberPg,
					database,
					`SELECT p.proname
					 FROM pg_catalog.pg_proc p
					 JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
					 WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%'
					 ORDER BY p.proname`
				)
			const pgAccepted = () =>
				rows(
					memberPg,
					database,
					`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
				)

			yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v1Spec))
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const wrote1 = yield* node(dir, v1WriteClient, [], memberPg, database, asSuperuser)
			assert.equal(wrote1.status, 0, `v1 write: ${Arr.join(wrote1.lines, "; ")}`)

			const snap0 = parseSnapshotFacts(
				yield* fs.readFileString(`${dir}/migrations/${root}/1_init/snapshot.json`)
			)
			const [v1Fn] = snap0.writeFunctions
			assert.ok(v1Fn !== undefined, "v1 write function recorded")
			assert.deepEqual(
				yield* pgIndexes(),
				["Note__label__id__idx|true"],
				"v1 installs Note__label__id__idx"
			)

			yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v2Spec))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v2"])
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const snap1 = parseSnapshotFacts(
				yield* fs.readFileString(`${dir}/migrations/${root}/2_expand_v2/snapshot.json`)
			)
			assert.deepEqual(
				yield* pgIndexes(),
				["Note__label__id__idx|true", "Note__tag__id__idx|true"],
				"v2 keeps Note__label__id__idx and builds Note__tag__id__idx concurrently"
			)
			assert.equal((yield* pgWriteFns()).length, 2, "v2 keeps v1 write function beside v2")

			yield* fs.writeFileString(`${dir}/notes.schema.ts`, notesSchema(v3Spec))
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v3"])
			yield* ok(["generate", "grizzle.config.ts"])
			const v3Files = yield* readFolderSql(`${dir}/migrations/${root}/3_expand_v3`)
			const v3Sql = Arr.join(
				Arr.map(v3Files, (f) => f.text),
				"\n"
			)
			assert.ok(
				!Str.includes("DROP FUNCTION")(v3Sql) && !Str.includes("DROP INDEX")(v3Sql),
				`v3 expand during open window emits zero drops:\n${v3Sql}`
			)
			yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			const snap2 = parseSnapshotFacts(
				yield* fs.readFileString(`${dir}/migrations/${root}/3_expand_v3/snapshot.json`)
			)
			assert.equal(snap2.windowKind, "retained", "v3 snapshot window is retained")
			unorderedEqual(
				yield* pgAccepted(),
				[snap0.contract, snap1.contract, snap2.contract],
				"PostgreSQL accepted_contract holds all 3 contracts across the retained open window"
			)
			assert.deepEqual(
				yield* pgIndexes(),
				["Note__label__id__idx|true", "Note__tag__id__idx|true"],
				"v3 leaves both v1 and v2 indexes intact and valid"
			)
			assert.equal(
				(yield* pgWriteFns()).length,
				2,
				"v3 leaves both v1 and v2 write functions intact"
			)

			yield* ok(["migrate", "new", "grizzle.config.ts", "contract_v4", "--contract"])
			yield* ok(["generate", "grizzle.config.ts"])
			const v4Files = yield* readFolderSql(`${dir}/migrations/${root}/4_contract_v4`)
			const expectedDropIdx = `${noTxHeader}DROP INDEX CONCURRENTLY IF EXISTS "${root}"."Note__label__id__idx";\n`
			const dropIdxFile = Arr.findFirst(v4Files, (f) => f.text === expectedDropIdx)
			assert.ok(
				dropIdxFile._tag === "Some",
				"v4 --contract emits online DROP INDEX CONCURRENTLY IF EXISTS"
			)

			const leasedRefusal = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.ok(
				leasedRefusal.status === 1 && Arr.some(leasedRefusal.lines, Str.includes("GZ0918")),
				`v4 --contract refuses GZ0918 while notes-v1 lease is still live: ${Arr.join(leasedRefusal.lines, "; ")}`
			)
			assert.deepEqual(
				yield* pgIndexes(),
				["Note__label__id__idx|true", "Note__tag__id__idx|true"],
				"GZ0918 lease refusal happens before running DROP INDEX CONCURRENTLY"
			)

			yield* rows(
				memberPg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment = 'notes-v1'`
			)

			const c = yield* client(memberPg, database)
			const preDropState = yield* stateOf(
				c,
				`DROP INDEX CONCURRENTLY IF EXISTS "${root}"."Note__label__id__idx"`
			)
			assert.equal(
				preDropState,
				"ok",
				`simulated partial crash dropping index before commit succeeded, got ${preDropState}`
			)

			const applied4 = yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.ok(
				Arr.some(applied4.lines, (l) => l === `migrations/${root}/4_contract_v4 applied`),
				`4_contract_v4 applies idempotently after pre-dropped index: ${Arr.join(applied4.lines, "; ")}`
			)
			const repeat4 = yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
			assert.ok(
				Arr.some(repeat4.lines, (l) => l === `migrations/${root}/4_contract_v4 already applied`),
				`4_contract_v4 repeats as already applied: ${Arr.join(repeat4.lines, "; ")}`
			)

			assert.deepEqual(
				yield* pgIndexes(),
				["Note__tag__id__idx|true"],
				"v4 drops Note__label__id__idx online while keeping Note__tag__id__idx valid"
			)
			const fnsAfter = yield* pgWriteFns()
			assert.ok(
				fnsAfter.length === 1 && !Arr.contains(fnsAfter, v1Fn),
				`v4 drops retired v1 write function ${v1Fn}, leaving only v2: ${Arr.join(fnsAfter, ", ")}`
			)
			assert.deepEqual(
				yield* pgAccepted(),
				[snap2.contract],
				"v4 closes accepted_contract to the serving contract alone"
			)

			const verified = yield* node(dir, v3VerifyClient, [], memberPg, database, asSuperuser)
			assert.equal(verified.status, 0, `post-contract runtime: ${Arr.join(verified.lines, "; ")}`)
			assert.ok(
				Arr.some(verified.lines, (l) => l === '{"ids":["1","3"]}'),
				`post-contract writes and reads preserve populated rows: ${Arr.join(verified.lines, "; ")}`
			)
		})
	)

/**
 * Full live PostgreSQL 19 lifecycle: `v1 -> v2 (WindowAdjacent) -> v3 (WindowRetained, expand-only, 0 drops) ->
 * v4 (--contract, drops v1's w__* transactionally and Note__label__id__idx via DROP INDEX CONCURRENTLY IF EXISTS,
 * verified idempotent after simulated partial crash and full retry)`.
 */
export const openWindowExpandAndOnlineConcurrentDropApplyOnPg19 = property.exhaust(
	finite(() => "v1-v2-v3-v4-expand-then-contract-online-drop"),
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
						const drop = dropRoles(clone.member, clone.name, root)
						yield* drop
						yield* runPg19Lifecycle(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(drop)
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 pg_index/pg_proc/accepted_contract catalogs across expand-only retained windows and online concurrent index drop"
		},
		box: "v1 -> v2 (expand) -> v3 (expand in open window) -> v4 (--contract with partial-crash retry) on PostgreSQL 19",
		kept: [],
		kills: []
	}
)
