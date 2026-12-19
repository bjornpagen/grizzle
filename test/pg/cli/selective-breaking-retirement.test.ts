/**
 * Selective breaking retirement across an open compatibility window (`WindowBreakingRetained`, `RetiresPredecessor`,
 * and `HistoryText.followingWithAncestors`), exercised end-to-end through the compiled engine and stock PostgreSQL 19:
 *
 * 1. `selectiveBreakingRetirementPreservesLiveEarlierContract` (root `SelRet`, 3 generations `v0 -> v1 -> v2`, then
 *    `v3 --contract`):
 *    - `v0` (ordinal 0, LIVE on PG19): `Main` table (`writeMain` + `byLabel` index) with an active `binding_lease` and
 *      saved v0 client bundle;
 *    - `v1` (ordinal 1, UNAPPLIED, expand-only on `v0`): adds dark `Pair` tables (`Left`, `Right` + `Keys` lock group +
 *      `forward`/`backward`) -> `WindowAdjacent c0`, `accepted = [c0, c1]`;
 *    - `v2` (ordinal 2): keeps `writeMain`, drops `forward`, keeps `backward` alone -> `checkAcross (recorded c1) c2 =
 *      Conflicts` (GZ1016) while `checkAcross (recorded c0) c2 = RunsTogether`;
 *    - Verifies: (a) without `retirements`, `migrate new` refuses GZ1016 naming ordinal 1; (b) with `retirements:
 *      [{ root: "SelRet", ordinal: 1 }]`, `migrate new` drafts `window = { kind: "breaking", previous: [c0], retires: 1 }`
 *      and `accepted = [c0, c2]`; (c) negative safety control: a live lease on retired `c1` STILL refuses
 *      `grizzle migrate` with GZ0918 (`Leased`); (d) removing only the `c1` lease while keeping the live `v0` lease
 *      allows `grizzle migrate` to apply BOTH `v1` and `v2` cleanly with `accepted_contract = [c0, c2]`, the live `v0`
 *      client STILL writes cleanly on PG19, a `v1` client is rejected (retired), and a `v2` client executes cleanly;
 *      (e) `grizzle migrate new --contract` after `v2` closes `WindowBreakingRetained` to `alone/same`, drops obsolete
 *      `v0`/`v1` functions and indexes (`DROP INDEX CONCURRENTLY IF EXISTS`), refuses GZ0918 while the `v0` lease is
 *      held, and applies cleanly once `v0` drains.
 * 2. `ancestorWindowSurvivesSelectiveBreakingRetirement` (root `SelRetAnc`, 4 folders `v0 -> v1_expand ->
 *    v2_dark -> v3_fix`, exercising `HistoryText.followingWithAncestors` / `ancestors` array):
 *    - Retiring ordinal 2 (`c2`) keeps BOTH compatible `c0` (from `ancestors`) and `c1` (from `previous`) via
 *      `window = { kind: "breaking", previous: [c0, c1] (sorted), retires: 2 }`, applies cleanly on PG19 while a live
 *      `v0` lease exists, keeps the live `v0` client working, and rejects `v2`.
 * 3. `conflictingEarlierContractIsDroppedDuringBreakingRetirement` (root `SelRetConf`):
 *    - When `v0` ITSELF holds `forward` + `backward` (so `v0` ALSO conflicts with `v2`!), retiring ordinal 1 drops BOTH
 *      `c1` AND `c0` (`window = { kind: "alone", retires: 1, why: "breaking" }`, `accepted = [c2]`), refuses PG19 apply
 *      with GZ0918 while a `v0` lease exists, and applies cleanly only after `v0` drains — proving deadlocks remain
 *      impossible.
 *
 * Oracle: Migrate.Draft (`place`, `survivingForBreaking`), Ddl.Snapshot (`WindowBreakingRetained`), Compile.Cli
 * (`withinWindow`, `chainRecorded`, `ancestors`), and PostgreSQL 19 `accepted_contract` / `binding_lease` / `pg_proc` /
 * `pg_index` catalogs.
 */

import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, Order, Predicate, String as Str } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the selective breaking retirement test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "selective-breaking-retirement",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const configText = (
	schemaFile: string,
	retirements: string
) => `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["${schemaFile}"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: ${retirements}
} satisfies gConfig.Config
`

interface SelSchemaSpec {
	readonly root: string
	readonly withByLabel: boolean
	readonly withById: boolean
	readonly withPairTables: boolean
	readonly withForward: boolean
	readonly withBackward: boolean
}

const selSchema = (spec: SelSchemaSpec): string => {
	const r = spec.root
	const login = `${Str.toLowerCase(r)}_app`
	const relations = spec.withPairTables ? "[Main, Left, Right]" : "[Main]"
	const lockGroups = spec.withPairTables ? "[Keys]" : "[]"
	const reads = Arr.filter(
		[
			spec.withByLabel ? "byLabel" : "",
			spec.withById ? "byId" : "",
			spec.withPairTables ? "Left" : "",
			spec.withPairTables ? "Right" : ""
		],
		Str.isNonEmpty
	)
	const writes = Arr.filter(
		["writeMain", spec.withForward ? "forward" : "", spec.withBackward ? "backward" : ""],
		Str.isNonEmpty
	)
	const policies = spec.withPairTables
		? "[g.policy(Main, g.allTuples), g.policy(Left, g.allTuples), g.policy(Right, g.allTuples)]"
		: "[g.policy(Main, g.allTuples)]"
	return `import * as g from "@bjornpagen/grizzle/schema"

export const Main = g.relation("Main", { id: g.int8, label: g.str.bytes(64) }, (m) => [m.id])
${
	spec.withPairTables
		? `export const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
export const Left = g.mutable(Keys, "Left", { k: g.int8, x: g.int8 }, (t) => [t.k])
export const Right = g.mutable(Keys, "Right", { k: g.int8, x: g.int8 }, (t) => [t.k])`
		: ""
}

export const ${r} = g.schema("${r}", ${relations}, ${lockGroups})

${
	spec.withByLabel
		? `export const byLabel = g.query("byLabel", ${r}).params({ label: g.str.bytes(64) }).rule((q, p) => {
	const { m } = q.vars({ m: Main })
	return q.atom(Main, { id: m.id, label: m.label }).select(g.eq(m.label, p.label)).project({ id: m.id })
})`
		: ""
}
${
	spec.withById
		? `export const byId = g.query("byId", ${r}).params({ id: g.int8 }).rule((q, p) => {
	const { m } = q.vars({ m: Main })
	return q.atom(Main, { id: m.id, label: m.label }).select(g.eq(m.id, p.id)).project({ id: m.id, label: m.label })
})`
		: ""
}

export const writeMain = g.updateProgram(
	"writeMain",
	${r},
	g.call,
	g.transition(${r}).params({ rows: g.tuplesOf(Main) }).changes((u, p) => [u.insert(Main, p.rows)]),
	[],
	[],
	() => []
)

${
	spec.withPairTables
		? `const left = g.transition(${r}).params({ left: g.tuplesOf(Left) }).changes((u, p) => [u.update(Left, p.left)])
const right = g.transition(${r}).params({ right: g.tuplesOf(Right) }).changes((u, p) => [u.update(Right, p.right)])`
		: ""
}
${
	spec.withForward
		? `export const forward = g.updateProgram("forward", ${r}, g.call, g.sequential(left, right), [], [], () => [])`
		: ""
}
${
	spec.withBackward
		? `export const backward = g.updateProgram("backward", ${r}, g.call, g.sequential(right, left), [], [], () => [])`
		: ""
}

export const writer = g.principal("writer", ${r}, [], [${Arr.join(reads, ", ")}], [${Arr.join(writes, ", ")}], [], [], ${policies}, [], [])
export const ${login} = g.loginRole("${login}", ${r}, [writer], 4, 10_000)
`
}

interface SnapshotSummary {
	readonly contract: string
	readonly accepted: ReadonlyArray<string>
	readonly window: unknown
	readonly windowKind: string
	readonly windowPrevious: ReadonlyArray<string>
	readonly windowRetires: Option.Option<number>
	readonly memberOf: (login: string) => string
}

const isStrictlyAscending = (items: ReadonlyArray<string>): boolean =>
	Arr.every(items, (item, index) => {
		const prev = items[index - 1]
		return prev === undefined || prev < item
	})

const parseSnapshot = (text: string): SnapshotSummary => {
	const r = readCanonical(Str.trimEnd(text))
	if (r.kind !== "read" || !Predicate.isObject(r.value)) {
		return assert.fail("snapshot is canonical JSON object")
	}
	const snap = r.value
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
	const accepted = Arr.map(acceptedRaw, (c) =>
		Predicate.isObject(c) && Predicate.hasProperty(c, "id") && typeof c.id === "string"
			? c.id
			: assert.fail("accepted contract missing id")
	)
	const window = Predicate.hasProperty(snap, "window")
		? snap.window
		: assert.fail("snapshot missing window")
	const windowKind =
		Predicate.isObject(window) &&
		Predicate.hasProperty(window, "kind") &&
		typeof window.kind === "string"
			? window.kind
			: assert.fail("snapshot missing window.kind")
	const windowPreviousRaw =
		Predicate.isObject(window) && Predicate.hasProperty(window, "previous")
			? window.previous
			: undefined
	const windowPrevious =
		typeof windowPreviousRaw === "string"
			? [windowPreviousRaw]
			: Arr.isArray(windowPreviousRaw)
				? Arr.filter(windowPreviousRaw, (x): x is string => typeof x === "string")
				: []
	const windowRetires =
		Predicate.isObject(window) &&
		Predicate.hasProperty(window, "retires") &&
		typeof window.retires === "number"
			? Option.some(window.retires)
			: Option.none()
	const memberOf = (login: string): string => {
		const own = Arr.findFirst(
			acceptedRaw,
			(c) => Predicate.isObject(c) && Predicate.hasProperty(c, "id") && c.id === contract
		)
		const entry = Option.getOrElse(own, () => assert.fail("own contract entry"))
		const members =
			Predicate.isObject(entry) &&
			Predicate.hasProperty(entry, "members") &&
			Arr.isArray(entry.members)
				? entry.members
				: assert.fail("contract members")
		const found = Arr.findFirst(
			members,
			(m) => Predicate.isObject(m) && Predicate.hasProperty(m, "login") && m.login === login
		)
		const item = Option.getOrElse(found, () => assert.fail(`member for ${login}`))
		return Predicate.isObject(item) &&
			Predicate.hasProperty(item, "member") &&
			typeof item.member === "string"
			? item.member
			: assert.fail(`member digest for ${login}`)
	}
	return { contract, accepted, window, windowKind, windowPrevious, windowRetires, memberOf }
}

const writeMainClient = (
	moduleFile: string,
	loginExport: string,
	deploymentId: string,
	id: string,
	label: string
) =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./${moduleFile}"`,
			`const layer = G.NodeDb.layer({ login: T.${loginExport}, deploymentId: "${deploymentId}", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const p = G.principal(T.${loginExport}.roles.writer, {})`,
			`const res = await Effect.runPromise(Effect.result(G.write(T.writeMain, { rows: [{ id: ${id}n, label: "${label}" }] }, p)).pipe(G.Deadline.within("20 seconds"), Effect.provide(layer)))`,
			`if (res._tag !== "Success") { console.error(JSON.stringify(res.failure)); process.exit(1) }`,
			`console.log(JSON.stringify({ ok: true }))`
		],
		"\n"
	)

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

const scenario1Root = "SelRet"

const runScenario1 = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-selret-1-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const root = scenario1Root
			const schemaFile = "selret.schema.ts"
			const loginExport = "selret_app"
			const loginRole = `l__${root}__${loginExport}`
			const internals = `"__grizzle__${root}"`

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const refused = (argv: ReadonlyArray<string>, code: string, what: string) =>
				Effect.map(run(argv), (r) => {
					assert.ok(
						r.status === 1 && Arr.some(r.lines, Str.includes(code)),
						`${what}: ${String(r.status)} ${Arr.join(r.lines, "; ")}`
					)
					return r
				})
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "5"]

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile, "[]"))
			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: false,
					withPairTables: false,
					withForward: false,
					withBackward: false
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)
			yield* fs.copyFile(`${dir}/selret.schema.g.js`, `${dir}/v0.g.js`)
			const snap0 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/1_init/snapshot.json`)
			)

			const v0First = yield* node(
				dir,
				writeMainClient("v0.g.js", loginExport, "selret-v0", "1", "from-v0-before"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(v0First.status, 0, `v0 initial write: ${Arr.join(v0First.lines, "; ")}`)
			const leasesBefore = yield* rows(
				pg,
				database,
				`SELECT deployment FROM ${internals}.binding_lease ORDER BY 1`
			)
			assert.deepEqual(leasesBefore, ["selret-v0"], "live v0 binding_lease is recorded on PG19")

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: false,
					withById: true,
					withPairTables: true,
					withForward: true,
					withBackward: true
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/selret.schema.g.js`, `${dir}/v1.g.js`)
			yield* ok(["migrate", "new", "grizzle.config.ts", "dark_pair"])
			const snap1 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/2_dark_pair/snapshot.json`)
			)
			assert.deepEqual(
				snap1.window,
				{ kind: "adjacent", previous: snap0.contract },
				"v1 opens an adjacent window over v0"
			)

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: false,
					withById: true,
					withPairTables: true,
					withForward: false,
					withBackward: true
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/selret.schema.g.js`, `${dir}/v2.g.js`)

			const r1 = yield* refused(
				["migrate", "new", "grizzle.config.ts", "drop_forward"],
				"GZ1016",
				"undeclared breaking change against ordinal 1"
			)
			assert.ok(
				Arr.some(r1.lines, Str.includes("ordinal: 1")),
				`GZ1016 names ordinal 1: ${Arr.join(r1.lines, "; ")}`
			)

			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(schemaFile, `[{ root: "${root}", ordinal: 1 }]`)
			)
			yield* ok(["migrate", "new", "grizzle.config.ts", "drop_forward"])
			const snap2 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/3_drop_forward/snapshot.json`)
			)
			assert.deepEqual(
				snap2.window,
				{ kind: "breaking", previous: [snap0.contract], retires: 1 },
				"v2 selectively retires ordinal 1 while keeping compatible live c0"
			)
			assert.ok(isStrictlyAscending(snap2.accepted), "v2 accepted contracts are strictly ascending")
			unorderedEqual(
				snap2.accepted,
				[snap0.contract, snap2.contract],
				"v2 accepts [c0, c2] and retires c1"
			)

			const v1Member = snap1.memberOf(loginRole)
			yield* rows(
				pg,
				database,
				`INSERT INTO ${internals}.binding_lease VALUES ('dep-v1', '${loginRole}', decode('${v1Member}', 'hex'))`
			)
			const refusedLeasedV1 = yield* refused(
				migrate,
				"GZ0918",
				"live lease on retired breaking contract c1 refuses migrate"
			)
			assert.ok(
				Arr.some(
					refusedLeasedV1.lines,
					(line) => Str.includes("dep-v1")(line) && !Str.includes("selret-v0")(line)
				),
				`GZ0918 names only retired dep-v1 (never live selret-v0): ${Arr.join(refusedLeasedV1.lines, "; ")}`
			)

			yield* rows(
				pg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment = 'dep-v1'`
			)

			yield* ok(migrate)
			const acceptedAfter = yield* rows(
				pg,
				database,
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
			)
			assert.ok(isStrictlyAscending(acceptedAfter), "PG19 accepted_contract is ascending")
			unorderedEqual(
				acceptedAfter,
				[snap0.contract, snap2.contract],
				"PG19 accepted_contract holds [c0, c2] and NOT retired c1"
			)

			const v0After = yield* node(
				dir,
				writeMainClient("v0.g.js", loginExport, "selret-v0", "2", "from-v0-after"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(
				v0After.status,
				0,
				`live v0 client still writes cleanly after v2: ${Arr.join(v0After.lines, "; ")}`
			)

			const v1Rejected = yield* node(
				dir,
				writeMainClient("v1.g.js", loginExport, "selret-v1", "99", "from-retired-v1"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(
				v1Rejected.status,
				1,
				`retired v1 client must be rejected: ${Arr.join(v1Rejected.lines, "; ")}`
			)

			const v2After = yield* node(
				dir,
				writeMainClient("v2.g.js", loginExport, "selret-v2", "3", "from-v2"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(v2After.status, 0, `v2 client writes cleanly: ${Arr.join(v2After.lines, "; ")}`)

			const mainRows = yield* rows(
				pg,
				database,
				`SELECT id || '|' || label FROM "${root}"."Main" ORDER BY id`
			)
			assert.deepEqual(
				mainRows,
				["1|from-v0-before", "2|from-v0-after", "3|from-v2"],
				"Main holds rows from live v0 before/after and v2, and zero from retired v1"
			)

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile, "[]"))
			yield* ok(["migrate", "new", "grizzle.config.ts", "close_window", "--contract"])
			yield* ok(["generate", "grizzle.config.ts"])
			const snap3 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/4_close_window/snapshot.json`)
			)
			assert.deepEqual(
				snap3.window,
				{ kind: "alone", why: "same" },
				"--contract closes WindowBreakingRetained to alone/same"
			)
			assert.deepEqual(snap3.accepted, [snap2.contract], "--contract retires c0, leaving c2 alone")

			const contractFiles = yield* readFolderSql(`${dir}/migrations/${root}/4_close_window`)
			const contractSql = Arr.join(
				Arr.map(contractFiles, (f) => f.text),
				"\n"
			)
			assert.ok(
				Str.includes(`DROP INDEX CONCURRENTLY IF EXISTS "${root}"."Main__label__id__idx"`)(
					contractSql
				),
				`--contract drops obsolete v0 index online:\n${contractSql}`
			)
			assert.ok(
				Str.includes("DROP FUNCTION")(contractSql),
				`--contract drops obsolete retired write functions:\n${contractSql}`
			)

			yield* refused(migrate, "GZ0918", "--contract refuses while live v0 lease still exists")
			yield* rows(
				pg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment = 'selret-v0'`
			)
			yield* ok(migrate)

			const acceptedFinal = yield* rows(
				pg,
				database,
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
			)
			assert.deepEqual(acceptedFinal, [snap2.contract], "final accepted_contract holds c2 alone")

			const indexesFinal = yield* rows(
				pg,
				database,
				`SELECT c.relname FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid JOIN pg_catalog.pg_class t ON t.oid = i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = '${root}' AND t.relname = 'Main' AND c.relname LIKE '%__idx' ORDER BY 1`
			)
			assert.deepEqual(indexesFinal, [], "obsolete v0 Main__label__id__idx was dropped on PG19")
		})
	)

const scenario5Root = "SelRetAnc"

const runScenario5 = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-selret-5-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const root = scenario5Root
			const schemaFile = "selretanc.schema.ts"
			const loginExport = "selretanc_app"
			const internals = `"__grizzle__${root}"`

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "5"]

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile, "[]"))
			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: false,
					withPairTables: false,
					withForward: false,
					withBackward: false
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)
			yield* fs.copyFile(`${dir}/selretanc.schema.g.js`, `${dir}/v0.g.js`)
			const snap0 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/1_init/snapshot.json`)
			)

			const v0First = yield* node(
				dir,
				writeMainClient("v0.g.js", loginExport, "anc-v0", "1", "anc-before"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(v0First.status, 0, `anc v0 write: ${Arr.join(v0First.lines, "; ")}`)

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: true,
					withPairTables: false,
					withForward: false,
					withBackward: false
				})
			)
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v1"])
			const snap1 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/2_expand_v1/snapshot.json`)
			)

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: false,
					withById: true,
					withPairTables: true,
					withForward: true,
					withBackward: true
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* fs.copyFile(`${dir}/selretanc.schema.g.js`, `${dir}/v2.g.js`)
			yield* ok(["migrate", "new", "grizzle.config.ts", "dark_v2"])
			const snap2 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/3_dark_v2/snapshot.json`)
			)
			assert.equal(snap2.windowKind, "retained", "v2 opens a retained window")
			assert.ok(
				isStrictlyAscending(snap2.windowPrevious),
				"v2 window.previous is strictly ascending"
			)
			unorderedEqual(
				snap2.windowPrevious,
				[snap0.contract, snap1.contract],
				"v2 holds a 3-contract retained open window [c0, c1, c2]"
			)

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: false,
					withById: true,
					withPairTables: true,
					withForward: false,
					withBackward: true
				})
			)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(schemaFile, `[{ root: "${root}", ordinal: 2 }]`)
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "fix_v3"])
			const snap3 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/4_fix_v3/snapshot.json`)
			)
			assert.equal(snap3.windowKind, "breaking", "v3 window kind is breaking")
			assert.deepEqual(snap3.windowRetires, Option.some(2), "v3 retires ordinal 2")
			assert.ok(
				isStrictlyAscending(snap3.windowPrevious),
				"v3 window.previous is strictly ascending"
			)
			unorderedEqual(
				snap3.windowPrevious,
				[snap0.contract, snap1.contract],
				"v3 retires ordinal 2 while keeping BOTH ancestor c0 and predecessor c1"
			)
			unorderedEqual(
				snap3.accepted,
				[snap0.contract, snap1.contract, snap3.contract],
				"v3 accepts [c0, c1, c3] and retires c2"
			)

			yield* ok(migrate)
			const acceptedAfter = yield* rows(
				pg,
				database,
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
			)
			unorderedEqual(
				acceptedAfter,
				[snap0.contract, snap1.contract, snap3.contract],
				"PG19 accepted_contract holds [c0, c1, c3] and NOT retired c2"
			)

			const v0After = yield* node(
				dir,
				writeMainClient("v0.g.js", loginExport, "anc-v0", "2", "anc-after"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(
				v0After.status,
				0,
				`ancestor v0 still writes cleanly: ${Arr.join(v0After.lines, "; ")}`
			)

			const v2Rejected = yield* node(
				dir,
				writeMainClient("v2.g.js", loginExport, "anc-v2", "99", "anc-retired-v2"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(
				v2Rejected.status,
				1,
				`retired v2 client is rejected: ${Arr.join(v2Rejected.lines, "; ")}`
			)
		})
	)

const scenario6Root = "SelRetConf"

const runScenario6 = (checkoutRoot: string, pg: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-selret-6-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const root = scenario6Root
			const schemaFile = "selretconf.schema.ts"
			const loginExport = "selretconf_app"
			const internals = `"__grizzle__${root}"`

			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, pg, database, asSuperuser)
			const ok = (argv: ReadonlyArray<string>) =>
				Effect.map(run(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const refused = (argv: ReadonlyArray<string>, code: string, what: string) =>
				Effect.map(run(argv), (r) =>
					assert.ok(
						r.status === 1 && Arr.some(r.lines, Str.includes(code)),
						`${what}: ${String(r.status)} ${Arr.join(r.lines, "; ")}`
					)
				)
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "5"]

			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText(schemaFile, "[]"))
			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: false,
					withPairTables: true,
					withForward: true,
					withBackward: true
				})
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "init"])
			yield* ok(migrate)
			yield* fs.copyFile(`${dir}/selretconf.schema.g.js`, `${dir}/v0.g.js`)

			const v0First = yield* node(
				dir,
				writeMainClient("v0.g.js", loginExport, "conf-v0", "1", "conf-before"),
				[],
				pg,
				database,
				asSuperuser
			)
			assert.equal(v0First.status, 0, `conf v0 write: ${Arr.join(v0First.lines, "; ")}`)

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: true,
					withPairTables: true,
					withForward: true,
					withBackward: true
				})
			)
			yield* ok(["migrate", "new", "grizzle.config.ts", "expand_v1"])

			yield* fs.writeFileString(
				`${dir}/${schemaFile}`,
				selSchema({
					root,
					withByLabel: true,
					withById: true,
					withPairTables: true,
					withForward: false,
					withBackward: true
				})
			)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				configText(schemaFile, `[{ root: "${root}", ordinal: 1 }]`)
			)
			yield* ok(["generate", "grizzle.config.ts"])
			yield* ok(["migrate", "new", "grizzle.config.ts", "drop_forward"])
			const snap2 = parseSnapshot(
				yield* fs.readFileString(`${dir}/migrations/${root}/3_drop_forward/snapshot.json`)
			)
			assert.deepEqual(
				snap2.window,
				{ kind: "alone", retires: 1, why: "breaking" },
				"when earlier c0 also conflicts with v2, BOTH c1 and c0 are dropped (alone/breaking)"
			)
			assert.deepEqual(snap2.accepted, [snap2.contract], "only c2 is accepted")

			yield* refused(
				migrate,
				"GZ0918",
				"conflicting earlier contract c0 is retired, so live v0 lease must drain first"
			)

			yield* rows(
				pg,
				database,
				`DELETE FROM ${internals}.binding_lease WHERE deployment = 'conf-v0'`
			)
			yield* ok(migrate)
			const acceptedFinal = yield* rows(
				pg,
				database,
				`SELECT encode(contract, 'hex') FROM ${internals}.accepted_contract ORDER BY 1`
			)
			assert.deepEqual(acceptedFinal, [snap2.contract], "PG19 accepted_contract holds c2 alone")
		})
	)

export const selectiveBreakingRetirementPreservesLiveEarlierContract = property.exhaust(
	finite(() => "v0-live-v1-dark-v2-retire-1-v3-contract"),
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
						const drop = dropRoles(clone.member, clone.name, scenario1Root)
						yield* drop
						yield* runScenario1(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft survivingForBreaking + WindowBreakingRetained on live PostgreSQL 19"
		},
		box: "3-generation v0(live)->v1(dark conflicting)->v2(selective breaking retirement)->v3(--contract) with active leases on PG19",
		kept: [],
		kills: []
	}
)

export const ancestorWindowSurvivesSelectiveBreakingRetirement = property.exhaust(
	finite(() => "v0-v1-v2-dark-v3-retire-2-with-ancestors"),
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
						const drop = dropRoles(clone.member, clone.name, scenario5Root)
						yield* drop
						yield* runScenario5(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "HistoryText.followingWithAncestors + chainRecorded + WindowBreakingRetained across 4 folders on PG19"
		},
		box: "4-generation v0(live)->v1(expand)->v2(dark conflicting)->v3(retire 2) exercising ancestors array on PG19",
		kept: [],
		kills: []
	}
)

export const conflictingEarlierContractIsDroppedDuringBreakingRetirement = property.exhaust(
	finite(() => "v0-conflicting-v1-expand-v2-retire-1-drops-both"),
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
						const drop = dropRoles(clone.member, clone.name, scenario6Root)
						yield* drop
						yield* runScenario6(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(drop))
					})
				),
		oracle: {
			kind: "specification",
			name: "survivingForBreaking drops genuinely lock-conflicting earlier contracts to prevent deadlocks"
		},
		box: "3-generation v0(conflicting)->v1(expand)->v2(retire 1) retiring both c1 and c0 on PG19",
		kept: [],
		kills: []
	}
)
