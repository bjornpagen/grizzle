/**
 * Live PostgreSQL 19 property and concurrent READ COMMITTED interleaving verification for L07:
 * - `(a) UpdateBesideUniqueIndex`: disjoint-column updates commit cleanly; updates touching a secondary
 *   `UniqueOverEvery`, partial `UniqueOverSelected` (key column OR predicate-only column with kept key columns),
 *   computed-key input column, or `WITHOUT OVERLAPS` overlap key attribute conflicts to the exact constraint name and
 *   confirmed violating primary keys (including batch-internal collisions, excluding self-PK), while self-updates of
 *   active partial-keyed rows and valid shifts/replacements commit cleanly.
 * - `(b) PutBesideUniqueIndex`: `u.put` beside secondary unique, partial unique, and overlap exclusion keys refuses
 *   stored-row and batch-internal collisions with exact constraint names and violating keys, while self-replaces and
 *   valid replacements commit cleanly.
 * - `(c) InsertOverlapBesideUniqueIndex`: `u.insert` into a mutable relation carrying BOTH `WITHOUT OVERLAPS` and
 *   secondary/partial unique indexes checks ordinary unique indexes first and attributes remaining overlap conflicts
 *   to the overlap exclusion constraint with exact violating keys.
 * - Cross-tenant `Disclosed` global unique index under scoped writer RLS: `InternalsRole` judges catch collisions
 *   against another tenant's hidden row on `insert`, `put`, and `update` and return only the caller's violating PK.
 * - Concurrent READ COMMITTED interleavings (`property.interleave`): two real sessions running generated pairs of
 *   `insertOne`, `putOne`, `updateLegacyOne`, `updateDuringOne`, and `deleteOne` across every schedule observe real
 *   `pg_blocking_pids` waits, hit zero deadlocks (`40P01`), zero `40001`, zero unclassified or empty-DETAIL failures,
 *   and end in a strictly conflict-serializable state matching the pure oracle.
 *
 * Oracle: a pure JavaScript model of `SittingPresence` and `ScopedDoc` checking primary key, `slugOnce`,
 * `digestOnce`, `legacyPresenceOnce`, `nonOverlappingPresence`, and `globalSlug` invariants, plus PostgreSQL 19
 * catalog enforcement and `@bjornpagen/grizzle-run` refusal decoding.
 */

import { wire } from "@bjornpagen/grizzle-run"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { aimed, boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import {
	type Classified,
	type Driver,
	type Ended,
	type Interleave,
	type Interleaving,
	type Wait
} from "@bjornpagen/testing/interleave"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	type PgMember,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import {
	Array as Arr,
	DateTime,
	Effect,
	FileSystem,
	Option,
	Order,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import {
	asSuperuser,
	client,
	node,
	projectOf,
	rowArraySql,
	rowParamSpec
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of root `UniqueBesidePg`'s installation may take.
 *
 * @limitKind provisional
 * @owner the unique-beside PostgreSQL runtime test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of UniqueBesidePg's migration DDL on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 60_000

const root = "UniqueBesidePg"

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")
const COMPOSITE_PAIR = regex("^\\((\\d+),([^,]+)\\)$")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** Runs an ES module snippet in `dir` with an empty environment. */
const runNode = (dir: string, program: string, argv: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
			const handle = yield* spawner.spawn(
				ChildProcess.make(process.execPath, ["--input-type=module", "-e", program, "--", ...argv], {
					cwd: dir,
					extendEnv: false,
					env: {},
					stdin: "ignore"
				})
			)
			const [out, err, status] = yield* Effect.all(
				[
					handle.stdout.pipe(Stream.decodeText, Stream.mkString),
					handle.stderr.pipe(Stream.decodeText, Stream.mkString),
					handle.exitCode
				],
				{ concurrency: "unbounded" }
			)
			return {
				status: Number(status),
				lines: Arr.filter(Str.split(`${out}${err}`, "\n"), Str.isNonEmpty)
			}
		})
	)

/** The command line driver over pre-described `.desc` inputs, running the checkout's built compiler. */
const describedDriver = (checkoutRoot: string, descs: ReadonlyArray<string>): string =>
	Arr.join(
		[
			`import { readFileSync } from "node:fs"`,
			`import * as NodeServices from "@effect/platform-node/NodeServices"`,
			`import { Effect } from "effect"`,
			`import { decodeInput } from "${checkoutRoot}/packages/schema/src/wire.ts"`,
			`import { builtEngineSource } from "${checkoutRoot}/packages/cli/src/engine.ts"`,
			`import { runCliWith } from "${checkoutRoot}/packages/cli/src/main.ts"`,
			`import { describedProject } from "${checkoutRoot}/packages/cli/src/project.ts"`,
			`const executable = "${checkoutRoot}/compiler/build/exec/grizzle-compile"`,
			`const described = ${JSON.stringify(descs)}.map((file) => {`,
			`  const text = readFileSync(file, "utf8")`,
			`  const decoded = decodeInput(text)`,
			`  if (decoded.kind !== "decoded") throw new Error(file + ": " + decoded.refusal.message)`,
			`  return { input: decoded.input, text }`,
			`})`,
			`process.exitCode = await Effect.runPromise(runCliWith(process.argv.slice(1), process.cwd(), builtEngineSource(executable), (file) => describedProject(file, described)).pipe(Effect.provide(NodeServices.layer)))`
		],
		"\n"
	)

/** Builds the canonical `.desc` text for `UniqueBesidePg`. */
const uniqueBesideInput = (checkoutRoot: string): string => {
	const LearnerGroup = g.lockGroup(
		"LearnerGroup",
		{ learner: g.str.bytes(32) },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const OrgGroup = g.lockGroup(
		"OrgGroup",
		{ org: g.str.bytes(32) },
		g.anyFirstInsert,
		g.keyed,
		g.kept
	)
	const OrgSession = g.claims("OrgSession", { org: g.str.bytes(32) }, g.fromToken)

	const SittingPresence = g.mutable(
		LearnerGroup,
		"SittingPresence",
		g.withComputed(
			{
				learner: g.str.bytes(32),
				id: g.int4,
				slug: g.str.bytes(32),
				slot: g.str.bytes(32),
				legacy: g.bool,
				during: g.range(g.date),
				body: g.str.bytes(64),
				note: g.str.bytes(64)
			},
			(r) => ({
				bodyDigest: g.computed(g.sha256, g.framedSha256(r.body))
			})
		),
		(r) => [r.learner, r.id]
	)

	const ScopedDoc = g.mutable(
		OrgGroup,
		"ScopedDoc",
		{ org: g.str.bytes(32), id: g.int4, slug: g.str.bytes(32), note: g.str.bytes(64) },
		(r) => [r.org, r.id]
	)

	const slugOnce = g.key(
		"slugOnce",
		g.disclosed,
		g.on(SittingPresence, (r) => [r.slug])
	)
	const legacyPresenceOnce = g.key(
		"legacyPresenceOnce",
		g.disclosed,
		g.on(
			SittingPresence.narrow((r) => g.eq(r.legacy, g.bool.of(true))),
			(r) => [r.learner, r.slot]
		)
	)
	const nonOverlappingPresence = g.key(
		"nonOverlappingPresence",
		g.disclosed,
		g.on(SittingPresence, (r) => [r.learner, g.overlap(r.during)])
	)
	const digestOnce = g.key(
		"digestOnce",
		g.disclosed,
		g.on(SittingPresence, (r) => [r.bodyDigest])
	)
	const globalSlug = g.key(
		"globalSlug",
		g.disclosed,
		g.on(ScopedDoc, (r) => [r.slug])
	)

	const Layer = g.schema(
		root,
		[SittingPresence, ScopedDoc],
		[
			LearnerGroup,
			OrgGroup,
			OrgSession,
			slugOnce,
			legacyPresenceOnce,
			nonOverlappingPresence,
			digestOnce,
			globalSlug
		]
	)

	const presenceRow = {
		learner: g.str.bytes(32),
		id: g.int4,
		slug: g.str.bytes(32),
		slot: g.str.bytes(32),
		legacy: g.bool,
		during: g.range(g.date),
		body: g.str.bytes(64),
		note: g.str.bytes(64)
	}

	const insertPresences = g.updateProgram(
		"insertPresences",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ rows: g.relationParam(presenceRow) })
			.changes((u, p) => [u.insert(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const insertOne = g.updateProgram(
		"insertOne",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params(presenceRow)
			.changes((u, p) => [u.insert(SittingPresence, (r) => r.project(p))]),
		[
			g.expectedRefusal(slugOnce, "dupSlug", 409),
			g.expectedRefusal(legacyPresenceOnce, "dupLegacy", 409),
			g.expectedRefusal(nonOverlappingPresence, "overlap", 409),
			g.expectedRefusal(digestOnce, "dupDigest", 409)
		],
		[],
		() => []
	)
	const putPresences = g.updateProgram(
		"putPresences",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ rows: g.relationParam(presenceRow) })
			.changes((u, p) => [u.put(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const putOne = g.updateProgram(
		"putOne",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params(presenceRow)
			.changes((u, p) => [u.put(SittingPresence, (r) => r.project(p))]),
		[
			g.expectedRefusal(slugOnce, "dupSlug", 409),
			g.expectedRefusal(legacyPresenceOnce, "dupLegacy", 409),
			g.expectedRefusal(nonOverlappingPresence, "overlap", 409),
			g.expectedRefusal(digestOnce, "dupDigest", 409)
		],
		[],
		() => []
	)
	const updateNote = g.updateProgram(
		"updateNote",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, note: g.str.bytes(64) })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const updateSlug = g.updateProgram(
		"updateSlug",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, slug: g.str.bytes(32) })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const updateLegacy = g.updateProgram(
		"updateLegacy",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, legacy: g.bool })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const updateLegacyOne = g.updateProgram(
		"updateLegacyOne",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, legacy: g.bool })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[g.expectedRefusal(legacyPresenceOnce, "dupLegacy", 409)],
		[],
		() => []
	)
	const updateSlotAndLegacy = g.updateProgram(
		"updateSlotAndLegacy",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({
					learner: g.str.bytes(32),
					id: g.int4,
					slot: g.str.bytes(32),
					legacy: g.bool
				})
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const updateDuring = g.updateProgram(
		"updateDuring",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, during: g.range(g.date) })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const updateDuringOne = g.updateProgram(
		"updateDuringOne",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, during: g.range(g.date) })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[g.expectedRefusal(nonOverlappingPresence, "overlap", 409)],
		[],
		() => []
	)
	const updateBody = g.updateProgram(
		"updateBody",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ learner: g.str.bytes(32), id: g.int4, body: g.str.bytes(64) })
			})
			.changes((u, p) => [u.update(SittingPresence, p.rows)]),
		[],
		[],
		() => []
	)
	const deleteOne = g.updateProgram(
		"deleteOne",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ learner: g.str.bytes(32), id: g.int4 })
			.changes((u, p) => [u.delete(SittingPresence, (r) => r.project(p))]),
		[],
		[],
		() => []
	)
	const insertScoped = g.updateProgram(
		"insertScoped",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ id: g.int4, slug: g.str.bytes(32), note: g.str.bytes(64) })
			.changes((u, p) => [
				u.insert(ScopedDoc, (r) =>
					r.project({ org: OrgSession.claim.org, id: p.id, slug: p.slug, note: p.note })
				)
			]),
		[],
		[],
		() => []
	)
	const putScoped = g.updateProgram(
		"putScoped",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({ id: g.int4, slug: g.str.bytes(32), note: g.str.bytes(64) })
			.changes((u, p) => [
				u.put(ScopedDoc, (r) =>
					r.project({ org: OrgSession.claim.org, id: p.id, slug: p.slug, note: p.note })
				)
			]),
		[],
		[],
		() => []
	)
	const scopedDocEdit = g
		.query("scopedDocEdit", Layer)
		.params({ id: g.int4, slug: g.str.bytes(32) })
		.rule((r, p) =>
			r
				.atom(ScopedDoc, { org: OrgSession.claim.org, id: p.id })
				.project({ org: OrgSession.claim.org, id: p.id, slug: p.slug })
		)
	const updateScopedSlug = g.updateProgram(
		"updateScopedSlug",
		Layer,
		g.call,
		g
			.transition(Layer)
			.params({
				rows: g.relationParam({ org: g.str.bytes(32), id: g.int4, slug: g.str.bytes(32) })
			})
			.changes((u, p) => [u.update(ScopedDoc, p.rows)])
			.bind({ rows: scopedDocEdit }),
		[g.expectedRefusal(globalSlug, "dupGlobal", 409)],
		[],
		() => []
	)

	const worker = g.principal(
		"worker",
		Layer,
		[],
		[],
		[
			insertPresences,
			insertOne,
			putPresences,
			putOne,
			updateNote,
			updateSlug,
			updateLegacy,
			updateLegacyOne,
			updateSlotAndLegacy,
			updateDuring,
			updateDuringOne,
			updateBody,
			deleteOne
		],
		[],
		[],
		[g.policy(SittingPresence, g.allTuples)],
		[],
		[]
	)
	const tenant = g.principal(
		"tenant",
		Layer,
		[OrgSession],
		[],
		[insertScoped, putScoped, updateScopedSlug],
		[],
		[],
		[
			g.policy(
				ScopedDoc,
				g.tuplesWhere((r) => g.eq(r.org, OrgSession.claim.org))
			)
		],
		[],
		[]
	)
	const app = g.loginRole("app", Layer, [worker, tenant], 8, 10_000)

	const mod = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module: mod, export: "Layer", value: Layer },
		{ module: mod, export: "LearnerGroup", value: LearnerGroup },
		{ module: mod, export: "OrgGroup", value: OrgGroup },
		{ module: mod, export: "OrgSession", value: OrgSession },
		{ module: mod, export: "worker", value: worker },
		{ module: mod, export: "tenant", value: tenant },
		{ module: mod, export: "app", value: app },
		{ module: mod, export: "scopedDocEdit", value: scopedDocEdit },
		{ module: mod, export: "insertPresences", value: insertPresences },
		{ module: mod, export: "insertOne", value: insertOne },
		{ module: mod, export: "putPresences", value: putPresences },
		{ module: mod, export: "putOne", value: putOne },
		{ module: mod, export: "updateNote", value: updateNote },
		{ module: mod, export: "updateSlug", value: updateSlug },
		{ module: mod, export: "updateLegacy", value: updateLegacy },
		{ module: mod, export: "updateLegacyOne", value: updateLegacyOne },
		{ module: mod, export: "updateSlotAndLegacy", value: updateSlotAndLegacy },
		{ module: mod, export: "updateDuring", value: updateDuring },
		{ module: mod, export: "updateDuringOne", value: updateDuringOne },
		{ module: mod, export: "updateBody", value: updateBody },
		{ module: mod, export: "deleteOne", value: deleteOne },
		{ module: mod, export: "insertScoped", value: insertScoped },
		{ module: mod, export: "putScoped", value: putScoped },
		{ module: mod, export: "updateScopedSlug", value: updateScopedSlug }
	])
	assert.ok(
		described.kind === "described",
		`UniqueBesidePg schema describes cleanly: ${described.kind === "described" ? "" : JSON.stringify(described.refusals)}`
	)
	const first = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one input"))
	const encoded = encodeInput(first)
	return encoded.kind === "text" ? encoded.text : assert.fail(encoded.refusal.message)
}

const PROGRAM_NAMES = [
	"insertPresences",
	"insertOne",
	"putPresences",
	"putOne",
	"updateNote",
	"updateSlug",
	"updateLegacy",
	"updateLegacyOne",
	"updateSlotAndLegacy",
	"updateDuring",
	"updateDuringOne",
	"updateBody",
	"deleteOne",
	"insertScoped",
	"putScoped",
	"updateScopedSlug"
] as const

type ProgramName = (typeof PROGRAM_NAMES)[number]

interface CompiledArtifacts {
	readonly dir: string
	readonly migrationSql: ReadonlyArray<string>
	readonly contractId: string
	readonly loginName: string
	readonly workerRole: string
	readonly tenantRole: string
	readonly fnNames: ReadonlyMap<ProgramName, string>
	readonly stmtTexts: ReadonlyMap<ProgramName, string>
}

const fnNameOf = (compiled: CompiledArtifacts, name: ProgramName): string =>
	defined(compiled.fnNames.get(name), `fnName for ${name}`)

const stmtTextOf = (compiled: CompiledArtifacts, name: ProgramName): string =>
	defined(compiled.stmtTexts.get(name), `stmtText for ${name}`)

const FN_NAME_RE = regex('SELECT \\* FROM ("__grizzle__[^"]+"\\.w__[a-z0-9]+)\\(')

const jsonField = (obj: Json, key: string): Json =>
	isObject(obj)
		? (obj.members.get(key) ?? assert.fail(`missing JSON key ${key}`))
		: assert.fail(`expected JSON object for ${key}`)

const jsonStr = (value: Json, what: string): string =>
	typeof value === "string" ? value : assert.fail(`expected string for ${what}`)

/** Compiles `UniqueBesidePg` once, returning migration SQL, generated module directory, and exact function metadata. */
const compileUniqueBeside = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const { dir, descs } = yield* projectOf(repoRoot, [[root, uniqueBesideInput(repoRoot)]])
	const driver = describedDriver(repoRoot, descs)
	for (const argv of [
		["migrate", "new", "grizzle.config.ts", "init"],
		["generate", "grizzle.config.ts"]
	]) {
		const ran = yield* runNode(dir, driver, argv)
		assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
	}
	const initDir = `${dir}/migrations/${root}/1_init`
	const entries = yield* fs.readDirectory(initDir)
	const sqlFiles = Arr.sort(
		Arr.filter(entries, (name) => SQL_FILE.test(name)),
		Order.String
	)
	const migrationSql = yield* Effect.forEach(sqlFiles, (name) =>
		fs.readFileString(`${initDir}/${name}`)
	)
	const inspectScript = Arr.join(
		[
			`import * as M from "./${root}.schema.g.js"`,
			`const names = ${JSON.stringify(PROGRAM_NAMES)}`,
			`const stmts = Object.fromEntries(names.map((n) => {`,
			`  const p = M[n]`,
			`  const role = p.roles[0]`,
			`  return [n, p.calls[role].statement.text]`,
			`}))`,
			`console.log(JSON.stringify({`,
			`  contractId: M.app.contractId,`,
			`  loginName: M.app.name,`,
			`  workerRole: M.app.roles.worker.dbRole,`,
			`  tenantRole: M.app.roles.tenant.dbRole,`,
			`  stmts`,
			`}))`
		],
		"\n"
	)
	const inspected = yield* runNode(dir, inspectScript, [])
	assert.equal(inspected.status, 0, `inspect generated module: ${Arr.join(inspected.lines, "; ")}`)
	const rawLine = Arr.last(inspected.lines).pipe(Option.getOrElse(() => ""))
	const parsed = readJson(rawLine)
	assert.ok(parsed.tag === "Read", `inspect output is valid JSON: ${rawLine}`)
	const meta = parsed.value
	const stmtsObj = jsonField(meta, "stmts")
	const fnEntries: Array<readonly [ProgramName, string]> = []
	const stmtEntries: Array<readonly [ProgramName, string]> = []
	for (const name of PROGRAM_NAMES) {
		const text = jsonStr(jsonField(stmtsObj, name), `stmt ${name}`)
		const matched = FN_NAME_RE.exec(text)?.[1]
		assert.ok(matched !== undefined, `extract function name for ${name} from ${text}`)
		fnEntries.push([name, matched])
		stmtEntries.push([name, text])
	}
	return {
		dir,
		migrationSql,
		contractId: jsonStr(jsonField(meta, "contractId"), "contractId"),
		loginName: jsonStr(jsonField(meta, "loginName"), "loginName"),
		workerRole: jsonStr(jsonField(meta, "workerRole"), "workerRole"),
		tenantRole: jsonStr(jsonField(meta, "tenantRole"), "tenantRole"),
		fnNames: new Map(fnEntries),
		stmtTexts: new Map(stmtEntries)
	} satisfies CompiledArtifacts
})

const installed = Template.database({
	declaredIn: import.meta,
	name: "unique-beside-pg19",
	content:
		"UniqueBesidePg installation with secondary, partial, computed, overlap, and scoped keys",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const compiled = yield* compileUniqueBeside
			const admin = yield* client(target.member, target.name)
			for (const sql of compiled.migrationSql) {
				yield* Effect.promise(() => admin.query(installable(sql)))
			}
			const contract = `decode('${compiled.contractId}', 'hex')`
			yield* Effect.promise(() =>
				admin.query(`
					INSERT INTO "__grizzle__${root}".installation VALUES (true, 'ready', 'Off');
					INSERT INTO "__grizzle__${root}".contract VALUES (${contract});
					INSERT INTO "__grizzle__${root}".accepted_contract VALUES (${contract});
					INSERT INTO "__grizzle__${root}".contract_member VALUES (${contract}, '${compiled.loginName}', ${contract});
					INSERT INTO "__grizzle__${root}".cache_probe VALUES (true, 0);
				`)
			)
		}).pipe(Effect.scoped, Effect.orDie)
})

interface BatchParamSpec {
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
}

interface WorkerEnv {
	readonly clone: { readonly member: PgMember; readonly name: string }
	readonly admin: Pg.Client
	readonly observer1: Pg.Client
	readonly observer2: Pg.Client
	readonly s1: Pg.Client
	readonly s2: Pg.Client
	readonly s1Pid: number
	readonly s2Pid: number
	readonly compiled: CompiledArtifacts
	readonly specs: ReadonlyMap<string, BatchParamSpec>
}

const resetSql = Arr.join(
	rowsEmptied([
		`"${root}"."SittingPresence"`,
		`"${root}"."ScopedDoc"`,
		`"__grizzle__${root}".plan_verdict`,
		`"__grizzle__${root}".binding_lease`
	]),
	";\n"
)

const sessionKey = `test/pg/run/unique-beside.test.ts#session ${installed.key}`

const connectSuperuser = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.tryPromise({
			try: () => {
				const c = new Pg.Client({
					host: member.socket,
					port: member.port,
					user: bootstrapSuperuser(),
					database,
					types: { getTypeParser: () => (text: string) => text }
				})
				return c.connect().then(() => c)
			},
			catch: (cause) =>
				NeedFailed.make({ need: sessionKey, message: `connect failed: ${String(cause)}` })
		}),
		(c) => Effect.ignore(Effect.promise(() => c.end()))
	)

const pidOf = (c: Pg.Client) =>
	Effect.tryPromise({
		try: () =>
			c
				.query<{ readonly pid: string }>("SELECT pg_catalog.pg_backend_pid()::text AS pid")
				.then((r) => Number(defined(r.rows[0], "backend pid").pid)),
		catch: (cause) => NeedFailed.make({ need: sessionKey, message: `pid failed: ${String(cause)}` })
	})

const BATCH_PROGRAMS = [
	"insertPresences",
	"putPresences",
	"updateNote",
	"updateSlug",
	"updateLegacy",
	"updateLegacyOne",
	"updateSlotAndLegacy",
	"updateDuring",
	"updateDuringOne",
	"updateBody"
] as const

/** Worker-scoped database clone, compiled module directory, reusable connections, and parameter specs. */
const workerEnv: DatabaseNeed<WorkerEnv> = {
	key: sessionKey,
	template: installed,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* installed.open
			const clone = yield* opened.clone
			const compiled = yield* compileUniqueBeside.pipe(
				Effect.mapError((cause) =>
					NeedFailed.make({ need: sessionKey, message: `compile failed: ${String(cause)}` })
				)
			)
			const admin = yield* connectSuperuser(clone.member, clone.name)
			const observer1 = yield* connectSuperuser(clone.member, clone.name)
			const observer2 = yield* connectSuperuser(clone.member, clone.name)
			const s1 = yield* connectSuperuser(clone.member, clone.name)
			const s2 = yield* connectSuperuser(clone.member, clone.name)
			const s1Pid = yield* pidOf(s1)
			const s2Pid = yield* pidOf(s2)
			const specEntries: Array<readonly [string, BatchParamSpec]> = []
			for (const name of BATCH_PROGRAMS) {
				const spec = yield* rowParamSpec(admin, fnNameOf(compiled, name)).pipe(
					Effect.mapError((cause) =>
						NeedFailed.make({ need: sessionKey, message: `spec ${name}: ${String(cause)}` })
					)
				)
				specEntries.push([name, spec])
			}
			const env: WorkerEnv = {
				clone: { member: clone.member, name: clone.name },
				admin,
				observer1,
				observer2,
				s1,
				s2,
				s1Pid,
				s2Pid,
				compiled,
				specs: new Map(specEntries)
			}
			const reset = Effect.gen(function* () {
				yield* Effect.ignore(Effect.promise(() => s1.query("ROLLBACK")))
				yield* Effect.ignore(Effect.promise(() => s2.query("ROLLBACK")))
				yield* Effect.tryPromise({
					try: () => admin.query(resetSql),
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
				})
			}).pipe(Effect.asVoid)
			return { env, reset }
		}),
		({ env, reset }) => Effect.as(reset, env)
	)
}

interface PresenceRow {
	readonly learner: string
	readonly id: number
	readonly slug: string
	readonly slot: string
	readonly legacy: boolean
	readonly lo: number
	readonly hi: number
	readonly body: string
	readonly note: string
}

interface CallOutcome {
	readonly tag: "Committed" | "Refused"
	readonly sqlstate: string
	readonly constraint: string
	readonly detail: string
	readonly message: string
}

const epoch2026 = DateTime.makeUnsafe(Date.UTC(2026, 0, 1))

const dateOf = (dayOffset: number): string =>
	epoch2026.pipe(DateTime.add({ days: dayOffset }), DateTime.formatIsoDateUtc)

const rangeText = (lo: number, hi: number): string => `[${dateOf(lo)},${dateOf(hi)})`

const rowFields = (row: PresenceRow): Readonly<Record<string, string>> => ({
	body: row.body,
	during: rangeText(row.lo, row.hi),
	id: String(row.id),
	learner: row.learner,
	legacy: row.legacy ? "true" : "false",
	note: row.note,
	slot: row.slot,
	slug: row.slug
})

const parsePgError = (err: unknown): CallOutcome => {
	const readField = (key: string): string => {
		if (typeof err === "object" && err !== null && key in err) {
			const val: unknown = Reflect.get(err, key)
			return typeof val === "string" ? val : ""
		}
		return ""
	}
	return {
		tag: "Refused",
		sqlstate: readField("code"),
		constraint: readField("constraint"),
		detail: readField("detail"),
		message: readField("message")
	}
}

/** Runs one SQL statement inside a READ COMMITTED transaction as `dbRole` with `claimsJson`. */
const execWriteSql = (
	c: Pg.Client,
	dbRole: string,
	claimsJson: string,
	sql: string,
	params: ReadonlyArray<string>
): Effect.Effect<CallOutcome> =>
	Effect.gen(function* () {
		yield* Effect.promise(() => c.query("BEGIN"))
		return yield* Effect.tryPromise({
			try: () =>
				c
					.query("SELECT pg_catalog.set_config('role', $1, true)", [dbRole])
					.then(() =>
						c.query("SELECT pg_catalog.set_config('grizzle_r.claims', $1, true)", [claimsJson])
					)
					.then(() => c.query(sql, [...params]))
					.then(() => c.query("COMMIT")),
			catch: (err) => parsePgError(err)
		}).pipe(
			Effect.map((): CallOutcome => ({
				tag: "Committed",
				sqlstate: "00000",
				constraint: "",
				detail: "",
				message: ""
			})),
			Effect.catch((refused) =>
				Effect.ignore(Effect.promise(() => c.query("ROLLBACK"))).pipe(Effect.as(refused))
			)
		)
	})

const sqlLiteral = (s: string): string => `'${Str.replaceAll("'", "''")(s)}'`

const quoteRow = (row: Readonly<Record<string, string>>): Readonly<Record<string, string>> =>
	Rec.map(row, (v, k) => (k === "id" || k === "legacy" ? v : sqlLiteral(v)))

const execBatch = (
	env: WorkerEnv,
	prog: (typeof BATCH_PROGRAMS)[number],
	rowsData: ReadonlyArray<Readonly<Record<string, string>>>
): Effect.Effect<CallOutcome> => {
	const spec = defined(env.specs.get(prog), `spec for ${prog}`)
	const arraySql = rowArraySql(spec, Arr.map(rowsData, quoteRow))
	const sql = `SELECT * FROM ${fnNameOf(env.compiled, prog)}(${arraySql})`
	return execWriteSql(env.s1, env.compiled.workerRole, "{}", sql, [])
}

const decodeKeys = (detail: string): ReadonlyArray<string> =>
	Arr.map(wire.array(detail), (tupleText) => {
		const m = COMPOSITE_PAIR.exec(tupleText)
		return m === null ? tupleText : `${m[2]}#${m[1]}`
	})

const snapshotSitting = (admin: Pg.Client): Effect.Effect<string> =>
	Effect.promise(() =>
		admin
			.query(
				`SELECT "learner", "id"::text, "slug", "slot", "legacy"::text, "during"::text, "body", "note"
				 FROM "${root}"."SittingPresence"
				 ORDER BY "learner", "id"`
			)
			.then((r) => JSON.stringify(r.rows))
	)

type ScenarioKind =
	| "update disjoint commits"
	| "update secondary stored conflict"
	| "update secondary intra-batch conflict"
	| "update secondary swap refuses cleanly"
	| "update partial predicate conflict"
	| "update partial self-update active commits"
	| "update partial move slot commits"
	| "update overlap conflict"
	| "update overlap intra-batch conflict"
	| "update computed digest conflict"
	| "put stored conflict"
	| "put intra-batch conflict"
	| "put self-replace active commits"
	| "put overlap conflict"
	| "put overlap intra-batch conflict"
	| "insert mutable partial-unique before overlap"
	| "insert mutable overlap beside partial-unique"
	| "scoped rls disclosed collision across insert/put/update"

interface ExploreSample {
	readonly kind: ScenarioKind
	readonly learnerNum: number
	readonly baseId: number
	readonly startHour: number
	readonly tagNum: number
	readonly includeValidSibling: boolean
}

const allScenarioKinds = element<ScenarioKind>([
	"update disjoint commits",
	"update secondary stored conflict",
	"update secondary intra-batch conflict",
	"update secondary swap refuses cleanly",
	"update partial predicate conflict",
	"update partial self-update active commits",
	"update partial move slot commits",
	"update overlap conflict",
	"update overlap intra-batch conflict",
	"update computed digest conflict",
	"put stored conflict",
	"put intra-batch conflict",
	"put self-replace active commits",
	"put overlap conflict",
	"put overlap intra-batch conflict",
	"insert mutable partial-unique before overlap",
	"insert mutable overlap beside partial-unique",
	"scoped rls disclosed collision across insert/put/update"
] as const)

const sampleOf =
	(kindGen: Gen<ScenarioKind>): Gen<ExploreSample> =>
	(source) => ({
		kind: source.draw(kindGen),
		learnerNum: source.draw(int(1, 50)),
		baseId: source.draw(int(1, 50)),
		startHour: source.draw(int(1, 100)),
		tagNum: source.draw(int(1, 500)),
		includeValidSibling: source.draw(boolean)
	})

const exploreSpace = aimed<ExploreSample, ScenarioKind>(sampleOf(allScenarioKinds), {
	"update disjoint commits": sampleOf(element(["update disjoint commits"] as const)),
	"update secondary stored conflict": sampleOf(
		element(["update secondary stored conflict"] as const)
	),
	"update secondary intra-batch conflict": sampleOf(
		element(["update secondary intra-batch conflict"] as const)
	),
	"update secondary swap refuses cleanly": sampleOf(
		element(["update secondary swap refuses cleanly"] as const)
	),
	"update partial predicate conflict": sampleOf(
		element(["update partial predicate conflict"] as const)
	),
	"update partial self-update active commits": sampleOf(
		element(["update partial self-update active commits"] as const)
	),
	"update partial move slot commits": sampleOf(
		element(["update partial move slot commits"] as const)
	),
	"update overlap conflict": sampleOf(element(["update overlap conflict"] as const)),
	"update overlap intra-batch conflict": sampleOf(
		element(["update overlap intra-batch conflict"] as const)
	),
	"update computed digest conflict": sampleOf(
		element(["update computed digest conflict"] as const)
	),
	"put stored conflict": sampleOf(element(["put stored conflict"] as const)),
	"put intra-batch conflict": sampleOf(element(["put intra-batch conflict"] as const)),
	"put self-replace active commits": sampleOf(
		element(["put self-replace active commits"] as const)
	),
	"put overlap conflict": sampleOf(element(["put overlap conflict"] as const)),
	"put overlap intra-batch conflict": sampleOf(
		element(["put overlap intra-batch conflict"] as const)
	),
	"insert mutable partial-unique before overlap": sampleOf(
		element(["insert mutable partial-unique before overlap"] as const)
	),
	"insert mutable overlap beside partial-unique": sampleOf(
		element(["insert mutable overlap beside partial-unique"] as const)
	),
	"scoped rls disclosed collision across insert/put/update": sampleOf(
		element(["scoped rls disclosed collision across insert/put/update"] as const)
	)
})

const assertRefusedExact = (
	out: CallOutcome,
	expectedSqlstate: string,
	expectedConstraint: string,
	expectedKeys: ReadonlyArray<string>,
	label: string
): void => {
	assert.equal(out.tag, "Refused", `${label}: expected Refused, got ${JSON.stringify(out)}`)
	assert.equal(out.sqlstate, expectedSqlstate, `${label}: sqlstate (${out.message})`)
	assert.equal(out.constraint, expectedConstraint, `${label}: constraint (${out.message})`)
	assertThat(
		decodeKeys(out.detail),
		setOf(expectedKeys),
		`${label}: confirmed violating keys from DETAIL`
	)
}

export const uniqueBesideUpdatePutAndInsertEnforceExactRefusalsAndCleanCommits = property.explore(
	exploreSpace,
	{
		needs: { env: workerEnv },
		check:
			({ env }, c: Case<ScenarioKind>) =>
			(s: ExploreSample) =>
				Effect.gen(function* () {
					const w = yield* env
					const learnerA = `L${String(s.learnerNum)}`
					const learnerB = `L${String(s.learnerNum + 100)}`
					const id1 = s.baseId
					const id2 = s.baseId + 1
					const id3 = s.baseId + 2
					const id4 = s.baseId + 3
					const t0 = s.startHour * 10
					const pfx = `t${String(s.tagNum)}`

					const seedRow1: PresenceRow = {
						learner: learnerA,
						id: id1,
						slug: `${pfx}_s1`,
						slot: `${pfx}_slotA`,
						legacy: true,
						lo: t0,
						hi: t0 + 10,
						body: `${pfx}_b1`,
						note: "seed1"
					}
					const seedRow2: PresenceRow = {
						learner: learnerA,
						id: id2,
						slug: `${pfx}_s2`,
						slot: `${pfx}_slotA`,
						legacy: false,
						lo: t0 + 20,
						hi: t0 + 30,
						body: `${pfx}_b2`,
						note: "seed2"
					}
					const seedRow3: PresenceRow = {
						learner: learnerB,
						id: id3,
						slug: `${pfx}_s3`,
						slot: `${pfx}_slotB`,
						legacy: true,
						lo: t0 + 40,
						hi: t0 + 50,
						body: `${pfx}_b3`,
						note: "seed3"
					}

					const seeded = yield* execBatch(w, "insertPresences", [
						rowFields(seedRow1),
						rowFields(seedRow2),
						rowFields(seedRow3)
					])
					assert.equal(seeded.tag, "Committed", `seed failed: ${JSON.stringify(seeded)}`)
					const before = yield* snapshotSitting(w.admin)

					switch (s.kind) {
						case "update disjoint commits": {
							const res = yield* execBatch(w, "updateNote", [
								{ learner: learnerA, id: String(id1), note: `${pfx}_note_updated` },
								{ learner: learnerA, id: String(id2), note: `${pfx}_note2_updated` }
							])
							assert.equal(res.tag, "Committed", `disjoint update failed: ${JSON.stringify(res)}`)
							const after = yield* snapshotSitting(w.admin)
							assert.ok(Str.includes(`${pfx}_note_updated`)(after), "disjoint note updated")
							break
						}
						case "update secondary stored conflict": {
							const batch = [
								{ learner: learnerA, id: String(id2), slug: seedRow3.slug },
								...(s.includeValidSibling
									? [{ learner: learnerA, id: String(id1), slug: `${pfx}_fresh_slug` }]
									: [])
							]
							const res = yield* execBatch(w, "updateSlug", batch)
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__slugOnce__key",
								[`${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "update secondary intra-batch conflict": {
							const sharedSlug = `${pfx}_intra_slug`
							const res = yield* execBatch(w, "updateSlug", [
								{ learner: learnerA, id: String(id1), slug: sharedSlug },
								{ learner: learnerA, id: String(id2), slug: sharedSlug }
							])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__slugOnce__key",
								[`${learnerA}#${String(id1)}`, `${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "update secondary swap refuses cleanly": {
							const res = yield* execBatch(w, "updateSlug", [
								{ learner: learnerA, id: String(id1), slug: seedRow2.slug },
								{ learner: learnerA, id: String(id2), slug: seedRow1.slug }
							])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__slugOnce__key",
								[`${learnerA}#${String(id1)}`, `${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused swap wrote nothing")
							break
						}
						case "update partial predicate conflict": {
							const res = yield* execBatch(w, "updateLegacy", [
								{ learner: learnerA, id: String(id2), legacy: "true" }
							])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__legacyPresenceOnce__key",
								[`${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "update partial self-update active commits": {
							const res = yield* execBatch(w, "updateSlotAndLegacy", [
								{ learner: learnerA, id: String(id1), slot: seedRow1.slot, legacy: "true" }
							])
							assert.equal(res.tag, "Committed", `self-update failed: ${JSON.stringify(res)}`)
							break
						}
						case "update partial move slot commits": {
							const moved = yield* execBatch(w, "updateSlotAndLegacy", [
								{ learner: learnerA, id: String(id1), slot: `${pfx}_slot_fresh`, legacy: "true" }
							])
							assert.equal(moved.tag, "Committed", `move slot failed: ${JSON.stringify(moved)}`)
							const promoted = yield* execBatch(w, "updateLegacy", [
								{ learner: learnerA, id: String(id2), legacy: "true" }
							])
							assert.equal(
								promoted.tag,
								"Committed",
								`promote freed slot failed: ${JSON.stringify(promoted)}`
							)
							break
						}
						case "update overlap conflict": {
							const res = yield* execBatch(w, "updateDuring", [
								{ learner: learnerA, id: String(id2), during: rangeText(t0 + 5, t0 + 15) }
							])
							assertRefusedExact(
								res,
								"23P01",
								"SittingPresence__learner__during__excl",
								[`${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "update overlap intra-batch conflict": {
							const res = yield* execBatch(w, "updateDuring", [
								{ learner: learnerA, id: String(id1), during: rangeText(t0 + 100, t0 + 115) },
								{ learner: learnerA, id: String(id2), during: rangeText(t0 + 110, t0 + 125) }
							])
							assertRefusedExact(
								res,
								"23P01",
								"SittingPresence__learner__during__excl",
								[`${learnerA}#${String(id1)}`, `${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "update computed digest conflict": {
							const res = yield* execBatch(w, "updateBody", [
								{ learner: learnerA, id: String(id2), body: seedRow1.body }
							])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__digestOnce__key",
								[`${learnerA}#${String(id2)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused update wrote nothing")
							break
						}
						case "put stored conflict": {
							const conflictRow: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: seedRow1.slug,
								slot: `${pfx}_slotZ`,
								legacy: false,
								lo: t0 + 60,
								hi: t0 + 70,
								body: `${pfx}_b4`,
								note: "badput"
							}
							const batch = [
								rowFields(conflictRow),
								...(s.includeValidSibling
									? [
											rowFields({
												learner: learnerA,
												id: id4 + 1,
												slug: `${pfx}_s_ok`,
												slot: `${pfx}_slotOk`,
												legacy: false,
												lo: t0 + 80,
												hi: t0 + 90,
												body: `${pfx}_b_ok`,
												note: "okput"
											})
										]
									: [])
							]
							const res = yield* execBatch(w, "putPresences", batch)
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__slugOnce__key",
								[`${learnerA}#${String(id4)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused put wrote nothing")
							break
						}
						case "put intra-batch conflict": {
							const sharedSlot = `${pfx}_slot_dup`
							const rA: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: `${pfx}_s4`,
								slot: sharedSlot,
								legacy: true,
								lo: t0 + 60,
								hi: t0 + 70,
								body: `${pfx}_b4`,
								note: "dup1"
							}
							const rB: PresenceRow = {
								learner: learnerA,
								id: id4 + 1,
								slug: `${pfx}_s5`,
								slot: sharedSlot,
								legacy: true,
								lo: t0 + 75,
								hi: t0 + 85,
								body: `${pfx}_b5`,
								note: "dup2"
							}
							const res = yield* execBatch(w, "putPresences", [rowFields(rA), rowFields(rB)])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__legacyPresenceOnce__key",
								[`${learnerA}#${String(id4)}`, `${learnerA}#${String(id4 + 1)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused put wrote nothing")
							break
						}
						case "put self-replace active commits": {
							const replaced: PresenceRow = {
								...seedRow1,
								note: `${pfx}_replaced_self`
							}
							const res = yield* execBatch(w, "putPresences", [rowFields(replaced)])
							assert.equal(res.tag, "Committed", `self-replace put failed: ${JSON.stringify(res)}`)
							const after = yield* snapshotSitting(w.admin)
							assert.ok(Str.includes(`${pfx}_replaced_self`)(after), "self-replace persisted")
							break
						}
						case "put overlap conflict": {
							const overlapping: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: `${pfx}_s_ov`,
								slot: `${pfx}_slot_ov`,
								legacy: false,
								lo: t0 + 4,
								hi: t0 + 12,
								body: `${pfx}_b_ov`,
								note: "ov"
							}
							const res = yield* execBatch(w, "putPresences", [rowFields(overlapping)])
							assertRefusedExact(
								res,
								"23P01",
								"SittingPresence__learner__during__excl",
								[`${learnerA}#${String(id4)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused put wrote nothing")
							break
						}
						case "put overlap intra-batch conflict": {
							const oA: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: `${pfx}_s_ova`,
								slot: `${pfx}_slot_ova`,
								legacy: false,
								lo: t0 + 100,
								hi: t0 + 115,
								body: `${pfx}_b_ova`,
								note: "ova"
							}
							const oB: PresenceRow = {
								learner: learnerA,
								id: id4 + 1,
								slug: `${pfx}_s_ovb`,
								slot: `${pfx}_slot_ovb`,
								legacy: false,
								lo: t0 + 110,
								hi: t0 + 125,
								body: `${pfx}_b_ovb`,
								note: "ovb"
							}
							const res = yield* execBatch(w, "putPresences", [rowFields(oA), rowFields(oB)])
							assertRefusedExact(
								res,
								"23P01",
								"SittingPresence__learner__during__excl",
								[`${learnerA}#${String(id4)}`, `${learnerA}#${String(id4 + 1)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused put wrote nothing")
							break
						}
						case "insert mutable partial-unique before overlap": {
							const bothBroken: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: `${pfx}_s_both`,
								slot: seedRow1.slot,
								legacy: true,
								lo: t0 + 2,
								hi: t0 + 8,
								body: `${pfx}_b_both`,
								note: "both"
							}
							const res = yield* execBatch(w, "insertPresences", [rowFields(bothBroken)])
							assertRefusedExact(
								res,
								"23505",
								"SittingPresence__legacyPresenceOnce__key",
								[`${learnerA}#${String(id4)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused insert wrote nothing")
							break
						}
						case "insert mutable overlap beside partial-unique": {
							const overlapOnly: PresenceRow = {
								learner: learnerA,
								id: id4,
								slug: `${pfx}_s_ov_ins`,
								slot: `${pfx}_slot_unique`,
								legacy: true,
								lo: t0 + 3,
								hi: t0 + 9,
								body: `${pfx}_b_ov_ins`,
								note: "ov_ins"
							}
							const res = yield* execBatch(w, "insertPresences", [rowFields(overlapOnly)])
							assertRefusedExact(
								res,
								"23P01",
								"SittingPresence__learner__during__excl",
								[`${learnerA}#${String(id4)}`],
								s.kind
							)
							assert.equal(yield* snapshotSitting(w.admin), before, "refused insert wrote nothing")
							break
						}
						case "scoped rls disclosed collision across insert/put/update": {
							const orgA = `orgA_${String(s.learnerNum)}`
							const orgB = `orgB_${String(s.learnerNum)}`
							const sharedSlug = `${pfx}_global`
							const claimsA = JSON.stringify({ OrgSession__org: orgA })
							const claimsB = JSON.stringify({ OrgSession__org: orgB })

							const insA = yield* execWriteSql(
								w.s1,
								w.compiled.tenantRole,
								claimsA,
								stmtTextOf(w.compiled, "insertScoped"),
								[String(id1), "n1", sharedSlug]
							)
							assert.equal(insA.tag, "Committed", `tenant A insert failed: ${JSON.stringify(insA)}`)

							const insB = yield* execWriteSql(
								w.s1,
								w.compiled.tenantRole,
								claimsB,
								stmtTextOf(w.compiled, "insertScoped"),
								[String(id2), "n2", sharedSlug]
							)
							assertRefusedExact(
								insB,
								"23505",
								"ScopedDoc__globalSlug__key",
								[`${orgB}#${String(id2)}`],
								"scoped insert cross-tenant collision"
							)

							const putB = yield* execWriteSql(
								w.s1,
								w.compiled.tenantRole,
								claimsB,
								stmtTextOf(w.compiled, "putScoped"),
								[String(id2), "n2", sharedSlug]
							)
							assertRefusedExact(
								putB,
								"23505",
								"ScopedDoc__globalSlug__key",
								[`${orgB}#${String(id2)}`],
								"scoped put cross-tenant collision"
							)

							const seedB = yield* execWriteSql(
								w.s1,
								w.compiled.tenantRole,
								claimsB,
								stmtTextOf(w.compiled, "insertScoped"),
								[String(id2), "n2", `${pfx}_own_b`]
							)
							assert.equal(seedB.tag, "Committed", `tenant B seed failed: ${JSON.stringify(seedB)}`)

							const updB = yield* execWriteSql(
								w.s1,
								w.compiled.tenantRole,
								claimsB,
								stmtTextOf(w.compiled, "updateScopedSlug"),
								[String(id2), sharedSlug]
							)
							assertRefusedExact(
								updB,
								"23505",
								"ScopedDoc__globalSlug__key",
								[`${orgB}#${String(id2)}`],
								"scoped update cross-tenant collision"
							)
							break
						}
					}
					c.note(s.kind)
				}),
		oracle: {
			kind: "specification",
			name: "Update, Put, and Insert beside secondary/partial/overlap unique indexes enforce exact constraint names, confirmed violating keys, and atomic rollbacks"
		},
		kept: [],
		kills: []
	}
)

type InterleaveScenario =
	| "insert vs updateLegacy on partial unique"
	| "insert vs delete on partial unique beside overlap"
	| "put vs put on global secondary unique"
	| "updateDuring vs insertOne on overlap"

interface ConcurrencyCase {
	readonly scenario: InterleaveScenario
	readonly learnerNum: number
	readonly baseId: number
	readonly startHour: number
}

const concurrencyGen = aimed<ConcurrencyCase, InterleaveScenario | "a move waited">(
	(source) => ({
		scenario: source.draw(
			element<InterleaveScenario>([
				"insert vs updateLegacy on partial unique",
				"insert vs delete on partial unique beside overlap",
				"put vs put on global secondary unique",
				"updateDuring vs insertOne on overlap"
			] as const)
		),
		learnerNum: source.draw(int(1, 40)),
		baseId: source.draw(int(1, 40)),
		startHour: source.draw(int(1, 40))
	}),
	{
		"insert vs updateLegacy on partial unique": (source) => ({
			scenario: "insert vs updateLegacy on partial unique",
			learnerNum: source.draw(int(1, 40)),
			baseId: source.draw(int(1, 40)),
			startHour: source.draw(int(1, 40))
		}),
		"insert vs delete on partial unique beside overlap": (source) => ({
			scenario: "insert vs delete on partial unique beside overlap",
			learnerNum: source.draw(int(1, 40)),
			baseId: source.draw(int(1, 40)),
			startHour: source.draw(int(1, 40))
		}),
		"put vs put on global secondary unique": (source) => ({
			scenario: "put vs put on global secondary unique",
			learnerNum: source.draw(int(1, 40)),
			baseId: source.draw(int(1, 40)),
			startHour: source.draw(int(1, 40))
		}),
		"updateDuring vs insertOne on overlap": (source) => ({
			scenario: "updateDuring vs insertOne on overlap",
			learnerNum: source.draw(int(1, 40)),
			baseId: source.draw(int(1, 40)),
			startHour: source.draw(int(1, 40))
		}),
		"a move waited": (source) => ({
			scenario: "put vs put on global secondary unique",
			learnerNum: source.draw(int(1, 40)),
			baseId: source.draw(int(1, 40)),
			startHour: source.draw(int(1, 40))
		})
	}
)

type SessionName = "s1" | "s2"

type TxMove =
	| { readonly kind: "begin" }
	| {
			readonly kind: "call"
			readonly label: string
			readonly sql: string
			readonly params: ReadonlyArray<string>
	  }
	| { readonly kind: "commit" }

interface MoveOutcome {
	readonly tag: "Ok" | "Refused"
	readonly sqlstate: string
	readonly constraint: string
	readonly detail: string
	readonly message: string
}

/** Formats scalar call SQL for one `SittingPresence` row in alphabetical parameter order. */
const presenceScalarCallSql = (fnName: string, row: PresenceRow): string =>
	`SELECT * FROM ${fnName}(${sqlLiteral(row.body)}, ${sqlLiteral(rangeText(row.lo, row.hi))}::daterange, ${String(row.id)}::int4, ${sqlLiteral(row.learner)}, ${row.legacy ? "true" : "false"}::bool, ${sqlLiteral(row.note)}, ${sqlLiteral(row.slot)}, ${sqlLiteral(row.slug)})`

const buildConcurrencyOps = (
	env: WorkerEnv,
	sample: ConcurrencyCase
): {
	readonly seed: ReadonlyArray<PresenceRow>
	readonly s1Call: { readonly label: string; readonly sql: string }
	readonly s2Call: { readonly label: string; readonly sql: string }
	readonly expectedStateMatch: (
		s1Out: MoveOutcome,
		s2Out: MoveOutcome,
		stored: ReadonlyArray<string>
	) => void
} => {
	const learnerA = `CL${String(sample.learnerNum)}`
	const learnerB = `CL${String(sample.learnerNum + 100)}`
	const id1 = sample.baseId
	const id2 = sample.baseId + 1
	const id3 = sample.baseId + 2
	const t0 = sample.startHour * 10

	switch (sample.scenario) {
		case "insert vs updateLegacy on partial unique": {
			const row1: PresenceRow = {
				learner: learnerA,
				id: id1,
				slug: `cs1_${String(id1)}`,
				slot: "shared_slot",
				legacy: true,
				lo: t0,
				hi: t0 + 10,
				body: `cb1_${String(id1)}`,
				note: "n1"
			}
			const row2: PresenceRow = {
				learner: learnerA,
				id: id2,
				slug: `cs2_${String(id2)}`,
				slot: "shared_slot",
				legacy: true,
				lo: t0 + 20,
				hi: t0 + 30,
				body: `cb2_${String(id2)}`,
				note: "n2"
			}
			return {
				seed: [row1],
				s1Call: {
					label: "updateLegacyOne(id1 -> false)",
					sql: `SELECT * FROM ${fnNameOf(env.compiled, "updateLegacyOne")}(${rowArraySql(defined(env.specs.get("updateLegacyOne"), "spec updateLegacyOne"), [quoteRow({ learner: learnerA, id: String(id1), legacy: "false" })])})`
				},
				s2Call: {
					label: "insertOne(id2, legacy=true)",
					sql: presenceScalarCallSql(fnNameOf(env.compiled, "insertOne"), row2)
				},
				expectedStateMatch: (o1, o2, stored) => {
					assert.equal(o1.tag, "Ok", `updateLegacyOne must always succeed: ${JSON.stringify(o1)}`)
					if (o2.tag === "Ok") {
						assert.deepEqual(stored, [
							`${learnerA}|${String(id1)}|false`,
							`${learnerA}|${String(id2)}|true`
						])
					} else {
						assert.equal(o2.sqlstate, "23505", `expected 23505, got ${JSON.stringify(o2)}`)
						assert.equal(o2.constraint, "SittingPresence__legacyPresenceOnce__key")
						assert.deepEqual(decodeKeys(o2.detail), [`${learnerA}#${String(id2)}`])
						assert.deepEqual(stored, [`${learnerA}|${String(id1)}|false`])
					}
				}
			}
		}
		case "insert vs delete on partial unique beside overlap": {
			const row1: PresenceRow = {
				learner: learnerA,
				id: id1,
				slug: `ds1_${String(id1)}`,
				slot: "del_slot",
				legacy: true,
				lo: t0,
				hi: t0 + 10,
				body: `db1_${String(id1)}`,
				note: "n1"
			}
			const row2: PresenceRow = {
				learner: learnerA,
				id: id2,
				slug: `ds2_${String(id2)}`,
				slot: "del_slot",
				legacy: true,
				lo: t0 + 20,
				hi: t0 + 30,
				body: `db2_${String(id2)}`,
				note: "n2"
			}
			return {
				seed: [row1],
				s1Call: {
					label: "deleteOne(id1)",
					sql: `SELECT * FROM ${fnNameOf(env.compiled, "deleteOne")}(${String(id1)}::int4, ${sqlLiteral(learnerA)})`
				},
				s2Call: {
					label: "insertOne(id2, same legacy slot, disjoint range)",
					sql: presenceScalarCallSql(fnNameOf(env.compiled, "insertOne"), row2)
				},
				expectedStateMatch: (o1, o2, stored) => {
					assert.equal(o1.tag, "Ok", `deleteOne must always succeed: ${JSON.stringify(o1)}`)
					if (o2.tag === "Ok") {
						assert.deepEqual(stored, [`${learnerA}|${String(id2)}|true`])
					} else {
						assert.equal(
							o2.sqlstate,
							"23505",
							`must never misattribute to 23P01: ${JSON.stringify(o2)}`
						)
						assert.equal(o2.constraint, "SittingPresence__legacyPresenceOnce__key")
						assert.deepEqual(decodeKeys(o2.detail), [`${learnerA}#${String(id2)}`])
						assert.deepEqual(stored, [])
					}
				}
			}
		}
		case "put vs put on global secondary unique": {
			const sharedSlug = `gslug_${String(sample.learnerNum)}_${String(id1)}`
			const rowA: PresenceRow = {
				learner: learnerA,
				id: id1,
				slug: sharedSlug,
				slot: "sa",
				legacy: true,
				lo: t0,
				hi: t0 + 10,
				body: `gbA_${String(id1)}`,
				note: "a"
			}
			const rowB: PresenceRow = {
				learner: learnerB,
				id: id2,
				slug: sharedSlug,
				slot: "sb",
				legacy: true,
				lo: t0,
				hi: t0 + 10,
				body: `gbB_${String(id2)}`,
				note: "b"
			}
			return {
				seed: [],
				s1Call: {
					label: "putOne(learnerA, sharedSlug)",
					sql: presenceScalarCallSql(fnNameOf(env.compiled, "putOne"), rowA)
				},
				s2Call: {
					label: "putOne(learnerB, sharedSlug)",
					sql: presenceScalarCallSql(fnNameOf(env.compiled, "putOne"), rowB)
				},
				expectedStateMatch: (o1, o2, stored) => {
					assert.ok(
						(o1.tag === "Ok" && o2.tag === "Refused") || (o1.tag === "Refused" && o2.tag === "Ok"),
						`exactly one global-unique put must win: o1=${JSON.stringify(o1)} o2=${JSON.stringify(o2)}`
					)
					if (o1.tag === "Ok") {
						assert.equal(o2.sqlstate, "23505")
						assert.equal(o2.constraint, "SittingPresence__slugOnce__key")
						assert.deepEqual(decodeKeys(o2.detail), [`${learnerB}#${String(id2)}`])
						assert.deepEqual(stored, [`${learnerA}|${String(id1)}|true`])
					} else {
						assert.equal(o1.sqlstate, "23505")
						assert.equal(o1.constraint, "SittingPresence__slugOnce__key")
						assert.deepEqual(decodeKeys(o1.detail), [`${learnerA}#${String(id1)}`])
						assert.deepEqual(stored, [`${learnerB}|${String(id2)}|true`])
					}
				}
			}
		}
		case "updateDuring vs insertOne on overlap": {
			const row1: PresenceRow = {
				learner: learnerA,
				id: id1,
				slug: `os1_${String(id1)}`,
				slot: "oa",
				legacy: false,
				lo: t0,
				hi: t0 + 10,
				body: `ob1_${String(id1)}`,
				note: "n1"
			}
			const row3: PresenceRow = {
				learner: learnerA,
				id: id3,
				slug: `os3_${String(id3)}`,
				slot: "oc",
				legacy: false,
				lo: t0 + 15,
				hi: t0 + 25,
				body: `ob3_${String(id3)}`,
				note: "n3"
			}
			return {
				seed: [row1],
				s1Call: {
					label: "updateDuringOne(id1 -> [t0+12, t0+20))",
					sql: `SELECT * FROM ${fnNameOf(env.compiled, "updateDuringOne")}(${rowArraySql(defined(env.specs.get("updateDuringOne"), "spec updateDuringOne"), [quoteRow({ learner: learnerA, id: String(id1), during: rangeText(t0 + 12, t0 + 20) })])})`
				},
				s2Call: {
					label: "insertOne(id3, [t0+15, t0+25))",
					sql: presenceScalarCallSql(fnNameOf(env.compiled, "insertOne"), row3)
				},
				expectedStateMatch: (o1, o2, stored) => {
					assert.ok(
						(o1.tag === "Ok" && o2.tag === "Refused") || (o1.tag === "Refused" && o2.tag === "Ok"),
						`exactly one overlapping write must win: o1=${JSON.stringify(o1)} o2=${JSON.stringify(o2)}`
					)
					if (o1.tag === "Ok") {
						assert.equal(o2.sqlstate, "23P01")
						assert.equal(o2.constraint, "SittingPresence__learner__during__excl")
						assert.deepEqual(decodeKeys(o2.detail), [`${learnerA}#${String(id3)}`])
						assert.deepEqual(stored, [`${learnerA}|${String(id1)}|false`])
					} else {
						assert.equal(o1.sqlstate, "23P01")
						assert.equal(o1.constraint, "SittingPresence__learner__during__excl")
						assert.deepEqual(decodeKeys(o1.detail), [`${learnerA}#${String(id1)}`])
						assert.deepEqual(stored, [
							`${learnerA}|${String(id1)}|false`,
							`${learnerA}|${String(id3)}|false`
						])
					}
				}
			}
		}
	}
}

export const concurrentReadCommittedUniqueBesideSchedulesAreSerializableAndDeadlockFree =
	property.interleave(concurrencyGen, {
		needs: { env: workerEnv },
		sessions: (): Interleave<SessionName, TxMove, "rows"> => ({
			sessions: {
				s1: {
					moves: [
						{ kind: "begin" },
						{ kind: "call", label: "s1", sql: "", params: [] },
						{ kind: "commit" }
					],
					after: Option.none()
				},
				s2: {
					moves: [
						{ kind: "begin" },
						{ kind: "call", label: "s2", sql: "", params: [] },
						{ kind: "commit" }
					],
					after: Option.none()
				}
			},
			exclusive: [],
			state: Option.some("rows")
		}),
		driver:
			({ env }) =>
			(sample: ConcurrencyCase) =>
				Effect.gen(function* () {
					const w = yield* env
					const ops = buildConcurrencyOps(w, sample)
					const clientOf = (s: SessionName): Pg.Client => (s === "s1" ? w.s1 : w.s2)
					const pidOfSession = (s: SessionName): number => (s === "s1" ? w.s1Pid : w.s2Pid)
					const callSqlOf = (s: SessionName): string =>
						s === "s1" ? ops.s1Call.sql : ops.s2Call.sql

					const driver: Driver<
						SessionName,
						TxMove,
						MoveOutcome,
						"rows",
						ReadonlyArray<string>,
						string,
						never,
						never
					> = {
						reset: Effect.gen(function* () {
							yield* Effect.ignore(Effect.promise(() => w.s1.query("ROLLBACK")))
							yield* Effect.ignore(Effect.promise(() => w.s2.query("ROLLBACK")))
							yield* Effect.promise(() => w.admin.query(resetSql))
							if (Arr.isReadonlyArrayNonEmpty(ops.seed)) {
								const seeded = yield* execBatch(w, "insertPresences", Arr.map(ops.seed, rowFields))
								assert.equal(seeded.tag, "Committed", `interleave seed: ${JSON.stringify(seeded)}`)
							}
						}),
						run: (session, move) => {
							const c = clientOf(session)
							const ok: MoveOutcome = {
								tag: "Ok",
								sqlstate: "00000",
								constraint: "",
								detail: "",
								message: ""
							}
							const step =
								move.kind === "begin"
									? () =>
											c
												.query("BEGIN")
												.then(() =>
													c.query("SELECT pg_catalog.set_config('role', $1, true)", [
														w.compiled.workerRole
													])
												)
												.then(() =>
													c.query("SELECT pg_catalog.set_config('grizzle_r.claims', '{}', true)")
												)
									: move.kind === "call"
										? () => c.query(callSqlOf(session))
										: () => c.query("COMMIT")
							return Effect.tryPromise({
								try: step,
								catch: (err): MoveOutcome => {
									const parsed = parsePgError(err)
									return {
										tag: "Refused",
										sqlstate: parsed.sqlstate,
										constraint: parsed.constraint,
										detail: parsed.detail,
										message: parsed.message
									}
								}
							}).pipe(
								Effect.as(ok),
								Effect.catch((refused) => Effect.succeed(refused))
							)
						},
						waitOf: (session, move) => {
							if (move.kind !== "call") {
								return Effect.never
							}
							const myPid = pidOfSession(session)
							const otherSession: SessionName = session === "s1" ? "s2" : "s1"
							const otherPid = pidOfSession(otherSession)
							const obs = session === "s1" ? w.observer1 : w.observer2
							return awaitFact(
								Effect.promise(() =>
									obs
										.query<{ readonly blockers: string }>(
											`SELECT pg_catalog.array_to_string(pg_catalog.pg_blocking_pids($1::int4), ',') AS blockers`,
											[myPid]
										)
										.then((r) => {
											const text = r.rows[0]?.blockers ?? ""
											const pids = Arr.filter(Str.split(text, ","), Str.isNonEmpty)
											return Arr.contains(pids, String(otherPid))
												? Option.some({
														on: [otherSession] as const,
														detail: `pg_blocking_pids(${String(myPid)})=${text}`
													} satisfies Wait<SessionName, string>)
												: Option.none()
										})
								).pipe(Effect.uninterruptible)
							)
						},
						quiesce: () => Effect.void,
						outcome: (_move, ended: Ended<MoveOutcome>): Classified =>
							ended.kind === "cancelled"
								? { key: "cancelled", session: "ends" }
								: ended.outcome.tag === "Ok"
									? { key: "ok", session: "continues" }
									: {
											key: `refused:${ended.outcome.sqlstate}:${ended.outcome.constraint}`,
											session: "ends"
										},
						release: (session) =>
							Effect.ignore(Effect.promise(() => clientOf(session).query("ROLLBACK"))),
						commute: () => false,
						onWait: () => "wait",
						read: () =>
							Effect.promise(() =>
								w.admin
									.query<{
										readonly learner: string
										readonly id_text: string
										readonly legacy: string
									}>(
										`SELECT "learner", "id"::text AS "id_text", "legacy"::text FROM "${root}"."SittingPresence" ORDER BY "learner", "id"`
									)
									.then((r) =>
										Arr.map(r.rows, (row) => `${row.learner}|${row.id_text}|${row.legacy}`)
									)
							)
					}
					return driver
				}),
		strategy: () => ({ kind: "every", reduction: "none" }),
		judge:
			({ env }, c: Case<InterleaveScenario>) =>
			(sample: ConcurrencyCase) =>
			(
				run: Interleaving<SessionName, TxMove, MoveOutcome, "rows", ReadonlyArray<string>, string>
			) =>
				Effect.gen(function* () {
					const w = yield* env
					const ops = buildConcurrencyOps(w, sample)
					assert.equal(
						run.deadlocks.length,
						0,
						`unexpected deadlock: ${JSON.stringify(run.deadlocks)}`
					)
					const callOutcome = (session: SessionName): MoveOutcome => {
						const rec = Arr.findFirst(
							run.order,
							(m) => m.session === session && m.move.kind === "call"
						)
						const found = Option.getOrElse(rec, () =>
							assert.fail(`missing call move for ${session}`)
						)
						const res = Option.getOrElse(found.result, () =>
							assert.fail(`unfinished call move for ${session}`)
						)
						return res.ended.kind === "ended"
							? res.ended.outcome
							: assert.fail(`cancelled call move for ${session}`)
					}
					const o1 = callOutcome("s1")
					const o2 = callOutcome("s2")
					assert.notEqual(o1.sqlstate, "40P01", "s1 must never hit PG deadlock 40P01")
					assert.notEqual(o2.sqlstate, "40P01", "s2 must never hit PG deadlock 40P01")
					assert.notEqual(o1.sqlstate, "40001", "s1 must never hit 40001")
					assert.notEqual(o2.sqlstate, "40001", "s2 must never hit 40001")
					const stored = Option.getOrElse(run.state, () => assert.fail("missing final state"))
					ops.expectedStateMatch(o1, o2, stored)
					c.note(sample.scenario)
				}),
		oracle: {
			kind: "specification",
			name: "Every READ COMMITTED interleaving of concurrent writes beside secondary/partial/overlap unique indexes is deadlock-free and strictly serializable with exact refusal attribution"
		},
		kept: [],
		kills: []
	})

type RuntimeExpectedArm =
	| "refusedUpdateSlug"
	| "refusedUpdateLegacy"
	| "refusedPutOverlap"
	| "refusedUpdateDigest"
	| "refusedInsertOverlapBesideUnique"
	| "refusedPutScoped"
	| "expectedPutSlug"
	| "expectedUpdateLegacy"
	| "expectedUpdateDuring"
	| "expectedUpdateScopedSlug"

interface ExpectedRefusalCase {
	readonly arm: RuntimeExpectedArm
	readonly learnerNum: number
	readonly idNum: number
}

const ALL_RUNTIME_ARMS = [
	"refusedUpdateSlug",
	"refusedUpdateLegacy",
	"refusedPutOverlap",
	"refusedUpdateDigest",
	"refusedInsertOverlapBesideUnique",
	"refusedPutScoped",
	"expectedPutSlug",
	"expectedUpdateLegacy",
	"expectedUpdateDuring",
	"expectedUpdateScopedSlug"
] as const

const runtimeCaseOf =
	(arm: RuntimeExpectedArm): Gen<ExpectedRefusalCase> =>
	(s) => ({
		arm,
		learnerNum: s.draw(int(1, 50)),
		idNum: s.draw(int(1, 50))
	})

const expectedRefusalSpace = aimed<ExpectedRefusalCase, RuntimeExpectedArm>(
	(source) => ({
		arm: source.draw(element<RuntimeExpectedArm>(ALL_RUNTIME_ARMS)),
		learnerNum: source.draw(int(1, 50)),
		idNum: source.draw(int(1, 50))
	}),
	{
		refusedUpdateSlug: runtimeCaseOf("refusedUpdateSlug"),
		refusedUpdateLegacy: runtimeCaseOf("refusedUpdateLegacy"),
		refusedPutOverlap: runtimeCaseOf("refusedPutOverlap"),
		refusedUpdateDigest: runtimeCaseOf("refusedUpdateDigest"),
		refusedInsertOverlapBesideUnique: runtimeCaseOf("refusedInsertOverlapBesideUnique"),
		refusedPutScoped: runtimeCaseOf("refusedPutScoped"),
		expectedPutSlug: runtimeCaseOf("expectedPutSlug"),
		expectedUpdateLegacy: runtimeCaseOf("expectedUpdateLegacy"),
		expectedUpdateDuring: runtimeCaseOf("expectedUpdateDuring"),
		expectedUpdateScopedSlug: runtimeCaseOf("expectedUpdateScopedSlug")
	}
)

/** End-to-end `@bjornpagen/grizzle-run` `write` verification of `g.expectedRefusal` + `Refused` decoding on PG 19. */
export const runtimeWriteDecodesExpectedRefusalsAndConfirmedKeys = property.explore(
	expectedRefusalSpace,
	{
		needs: { env: workerEnv },
		check:
			({ env }, c: Case<RuntimeExpectedArm>) =>
			(sample: ExpectedRefusalCase) =>
				Effect.gen(function* () {
					const w = yield* env
					const runnerScript = Arr.join(
						[
							`import { Duration, Effect } from "effect"`,
							`import * as R from "${repoRoot}/packages/run/src/index.ts"`,
							`import * as M from "./${root}.schema.g.js"`,
							`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
							`const layer = R.NodeDb.layer({ login: M.app, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "ub-run" })`,
							`const within = R.Deadline.within(Duration.seconds(10))`,
							`const whoW = R.principal(M.app.roles.worker, {})`,
							`const whoA = R.principal(M.app.roles.tenant, { OrgSession__org: "orgA_${String(sample.learnerNum)}" })`,
							`const whoB = R.principal(M.app.roles.tenant, { OrgSession__org: "orgB_${String(sample.learnerNum)}" })`,
							`const learner = "RL${String(sample.learnerNum)}"`,
							`const id1 = ${String(sample.idNum)}`,
							`const id2 = ${String(sample.idNum + 1)}`,
							`const id3 = ${String(sample.idNum + 2)}`,
							`const printRefused = (e) => console.log(JSON.stringify({ mode: "refused", tag: e._tag, constraint: e._tag === "Refused" ? e.constraint : "", violating: e._tag === "Refused" ? e.violating : null }))`,
							`const printExpected = (out) => console.log(JSON.stringify({ mode: "expected", tag: out.tag }))`,
							`const program = Effect.gen(function* () {`,
							`  yield* R.write(M.insertPresences, { rows: [`,
							`    { learner, id: id1, slug: "rs1", slot: "rslot", legacy: true, during: { start: 20500, end: 20510 }, body: "rb1", note: "n1" },`,
							`    { learner, id: id2, slug: "rs2", slot: "rslot", legacy: false, during: { start: 20520, end: 20530 }, body: "rb2", note: "n2" }`,
							`  ] }, whoW).pipe(within)`,
							`  const arm = ${JSON.stringify(sample.arm)}`,
							`  if (arm === "refusedUpdateSlug") {`,
							`    printRefused(yield* Effect.flip(R.write(M.updateSlug, { rows: [{ learner, id: id2, slug: "rs1" }] }, whoW).pipe(within)))`,
							`  } else if (arm === "refusedUpdateLegacy") {`,
							`    printRefused(yield* Effect.flip(R.write(M.updateLegacy, { rows: [{ learner, id: id2, legacy: true }] }, whoW).pipe(within)))`,
							`  } else if (arm === "refusedPutOverlap") {`,
							`    printRefused(yield* Effect.flip(R.write(M.putPresences, { rows: [{ learner, id: id3, slug: "rs3", slot: "rslot3", legacy: false, during: { start: 20505, end: 20515 }, body: "rb3", note: "n3" }] }, whoW).pipe(within)))`,
							`  } else if (arm === "refusedUpdateDigest") {`,
							`    printRefused(yield* Effect.flip(R.write(M.updateBody, { rows: [{ learner, id: id2, body: "rb1" }] }, whoW).pipe(within)))`,
							`  } else if (arm === "refusedInsertOverlapBesideUnique") {`,
							`    printRefused(yield* Effect.flip(R.write(M.insertPresences, { rows: [{ learner, id: id3, slug: "rs3", slot: "rslot3", legacy: true, during: { start: 20502, end: 20508 }, body: "rb3", note: "n3" }] }, whoW).pipe(within)))`,
							`  } else if (arm === "refusedPutScoped") {`,
							`    yield* R.write(M.insertScoped, { id: id1, slug: "gslug", note: "a" }, whoA).pipe(within)`,
							`    printRefused(yield* Effect.flip(R.write(M.putScoped, { id: id2, slug: "gslug", note: "b" }, whoB).pipe(within)))`,
							`  } else if (arm === "expectedPutSlug") {`,
							`    printExpected(yield* R.write(M.putOne, { learner, id: id3, slug: "rs1", slot: "rslot3", legacy: false, during: { start: 20550, end: 20560 }, body: "rb3", note: "n3" }, whoW).pipe(within))`,
							`  } else if (arm === "expectedUpdateLegacy") {`,
							`    printExpected(yield* R.write(M.updateLegacyOne, { rows: [{ learner, id: id2, legacy: true }] }, whoW).pipe(within))`,
							`  } else if (arm === "expectedUpdateDuring") {`,
							`    printExpected(yield* R.write(M.updateDuringOne, { rows: [{ learner, id: id2, during: { start: 20505, end: 20515 } }] }, whoW).pipe(within))`,
							`  } else {`,
							`    yield* R.write(M.insertScoped, { id: id1, slug: "gslug", note: "a" }, whoA).pipe(within)`,
							`    yield* R.write(M.insertScoped, { id: id2, slug: "ownb", note: "b" }, whoB).pipe(within)`,
							`    printExpected(yield* R.write(M.updateScopedSlug, { id: id2, slug: "gslug" }, whoB).pipe(within))`,
							`  }`,
							`}).pipe(Effect.provide(layer))`,
							`await Effect.runPromise(Effect.scoped(program))`
						],
						"\n"
					)
					const ran = yield* node(
						w.compiled.dir,
						runnerScript,
						[],
						w.clone.member,
						w.clone.name,
						asSuperuser
					)
					assert.equal(ran.status, 0, `runtime write runner failed: ${Arr.join(ran.lines, "; ")}`)
					const line = Arr.last(ran.lines).pipe(Option.getOrElse(() => ""))
					const parsed = readJson(line)
					assert.ok(parsed.tag === "Read", `valid JSON answer: ${line}`)
					const ans = parsed.value
					const mode = jsonStr(jsonField(ans, "mode"), "mode")
					if (mode === "expected") {
						const expectedTag =
							sample.arm === "expectedPutSlug"
								? "dupSlug"
								: sample.arm === "expectedUpdateLegacy"
									? "dupLegacy"
									: sample.arm === "expectedUpdateDuring"
										? "overlap"
										: "dupGlobal"
						assert.equal(jsonStr(jsonField(ans, "tag"), "expected tag"), expectedTag)
					} else {
						assert.equal(jsonStr(jsonField(ans, "tag"), "tag"), "Refused")
						const expectedConstraintId =
							sample.arm === "refusedUpdateSlug"
								? `unique constraint ${root}.slugOnce`
								: sample.arm === "refusedUpdateLegacy"
									? `unique constraint ${root}.legacyPresenceOnce`
									: sample.arm === "refusedPutOverlap" ||
										  sample.arm === "refusedInsertOverlapBesideUnique"
										? `constraint ${root}.nonOverlappingPresence`
										: sample.arm === "refusedUpdateDigest"
											? `unique constraint ${root}.digestOnce`
											: `unique constraint ${root}.globalSlug`
						assert.equal(jsonStr(jsonField(ans, "constraint"), "constraint"), expectedConstraintId)
						const violating = jsonField(ans, "violating")
						assert.equal(jsonStr(jsonField(violating, "tag"), "violating.tag"), "Confirmed")
					}
					c.note(sample.arm)
				}),
		oracle: {
			kind: "specification",
			name: "@bjornpagen/grizzle-run decodes every 23505 and 23P01 refusal from Update, Put, Insert, and scoped RLS as Refused with Confirmed typed violating keys or as its typed g.expectedRefusal arm"
		},
		kept: [],
		kills: []
	}
)
