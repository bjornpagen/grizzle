/**
 * Live PostgreSQL 19 + pgvector 0.8.7 end-to-end verification of `g.vector(d)` and refinements over `g.vector(d)`
 * nested inside a `g.sum` arm across `g.load` (binary COPY), `g.call`, `g.query`, and cross-bundle `g.publish`/`g.import`:
 *
 * - `SumArmVec` declares a 4-arm `g.sum` (`Payload`: fieldless `empty`, text `note`, `dense` with `g.vector(4)` +
 *   `g.int4` guarded by `g.armCheck((a) => g.gt(a.weight, 0n))`, and `aligned` with a `g.checkedRefinement` over
 *   `g.vector(4)` requiring `cosineDistance(v, [1,0,0,0]) < 0.5`). No relation declares a top-level vector column,
 *   also verifying `InstallExtensions` detects `PgVector` solely from sum arm composites.
 * - `g.load` (binary COPY): stages sum-arm vector columns as `text[]` (fixed built-in TEXTOID = 25), casts them back
 *   via `::__grizzle__shared__extensions.vector(4)` in `LoadStage.armArray`, round-trips bit-for-bit exact IEEE-754
 *   binary32 vectors (including `Math.PI`, `1/3`, negative values, `-0 -> 0`, smallest binary32 subnormal alongside a
 *   normal component, `Float32Array`, `ReadonlyArray<number>`, and inactive `{}` arms), enforces `NonZeroVectors` and
 *   wrong-dimension refusal with `InputRefused`, enforces `g.armCheck` and refined vector `CHECK` with `DomainRefused`
 *   in mixed batches (applying valid documents while refusing invalid ones), and enforces identical/conflicting replay.
 * - `g.call`: parity across all four arms, bit-for-bit float32 round-trip matching `g.load`, `NonZeroVectors`,
 *   dimension mismatch, `g.armCheck`, refinement `CHECK`, and replay.
 * - `g.query`: reads every arm back bit-for-bit identically (`allRecords`), extracts arm fields via `Payload.arm`, and
 *   computes `g.cosineDistance` over both bare (`dense`) and refined (`aligned`) vector arms.
 * - `g.publish` / `g.import` (`SumArmVecCon`): reads published sum-with-vector rows identically across bundle boundary
 *   and copies a vector-arm row into a consumer-local relation via `g.call`.
 *
 * Oracle: PostgreSQL 19 + pgvector 0.8.7 `vector_send` binary32 bytes and independent IEEE-754 `Math.fround`
 * canonicalization, against `Lower.LoadStage`, `Emit.{Runtime,Codecs,Js}`, `Ddl.Published`, and `packages/run`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	dropRoles,
	grizzle,
	jsonOf,
	node,
	printedJson
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of a database with pgvector installed may take.
 *
 * @limitKind provisional
 * @owner the sum-arm vector COPY test (test/pg/cli/sum-arm-vector.test.ts)
 * @unit milliseconds of CPU
 * @scope one template build with pgvector installed on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "sum-arm-vector-pgvector",
	content:
		"empty database with pgvector 0.8.7 relocated into __grizzle__shared__extensions and empty vector_ext removed",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() =>
					Effect.promise(() =>
						client.query(
							`CREATE SCHEMA IF NOT EXISTS __grizzle__shared__extensions;
							 GRANT USAGE ON SCHEMA __grizzle__shared__extensions TO PUBLIC;
							 CREATE EXTENSION IF NOT EXISTS vector SCHEMA __grizzle__shared__extensions;
							 ALTER EXTENSION vector SET SCHEMA __grizzle__shared__extensions;
							 DROP SCHEMA IF EXISTS vector_ext;`
						)
					),
				() => Effect.promise(() => client.end())
			)
		})
})

const pubRoot = "SumArmVec"
const conRoot = "SumArmVecCon"

const configText = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["publisher.schema.ts", "consumer.schema.ts", "grants.schema.ts"],`,
		`  planAdvice: "off",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const publisherSchema = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const AlignedVec = g.checkedRefinement(`,
		`  "AlignedVec",`,
		`  g.vector(4),`,
		`  (v) => g.lt(g.cosineDistance(v, g.vector(4).of("[1,0,0,0]")), g.float8.of("0.5"))`,
		`)`,
		`export const PayloadTag = g.enumeration("PayloadTag", ["empty", "note", "dense", "aligned"])`,
		`export const Payload = g.sum(`,
		`  "Payload",`,
		`  PayloadTag,`,
		`  {`,
		`    empty: {},`,
		`    note: { text: g.str.bytes(64) },`,
		`    dense: { vec: g.vector(4), weight: g.int4 },`,
		`    aligned: { vec: AlignedVec }`,
		`  },`,
		`  {`,
		`    empty: g.noCheck,`,
		`    note: g.noCheck,`,
		`    dense: g.armCheck((a) => g.gt(a.weight, 0n)),`,
		`    aligned: g.noCheck`,
		`  }`,
		`)`,
		`export const Entry = g.relation("Entry", { id: g.str.bytes(64), payload: Payload }, (e) => [e.id])`,
		`export const entriesPub = g.publish("entriesPub", Entry, (e) => [e.id, e.payload])`,
		`export const ${pubRoot} = g.schema("${pubRoot}", [Entry], [entriesPub])`,
		`export const loadEntries = g.updateProgram(`,
		`  "loadEntries",`,
		`  ${pubRoot},`,
		`  g.load,`,
		`  g.transition(${pubRoot}).params({ rows: g.tuplesOf(Entry) }).changes((u, p) => [u.insert(Entry, p.rows)]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const addEntries = g.updateProgram(`,
		`  "addEntries",`,
		`  ${pubRoot},`,
		`  g.call,`,
		`  g.transition(${pubRoot}).params({ rows: g.tuplesOf(Entry) }).changes((u, p) => [u.insert(Entry, p.rows)]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const allEntries = g.query("allEntries", ${pubRoot}).scans(Entry).rule((r) => {`,
		`  const { e } = r.vars({ e: Entry })`,
		`  return r.atom(Entry, { id: e.id, payload: e.payload }).project({ id: e.id, payload: e.payload })`,
		`})`,
		`export const denseDistances = g.query("denseDistances", ${pubRoot}).scans(Entry).params({ probe: g.vector(4) }).rule((r, q) => {`,
		`  const { e } = r.vars({ e: Entry })`,
		`  const arm = Payload.arm(e.payload, "dense")`,
		`  const { a } = r.vars({ a: arm })`,
		`  return r`,
		`    .atom(Entry, { id: e.id, payload: e.payload })`,
		`    .atom(arm, { vec: a.vec, weight: a.weight })`,
		`    .project({ id: e.id, vec: a.vec, weight: a.weight, distance: g.cosineDistance(a.vec, q.probe) })`,
		`})`,
		`export const alignedDistances = g.query("alignedDistances", ${pubRoot}).scans(Entry).params({ probe: g.vector(4) }).rule((r, q) => {`,
		`  const { e } = r.vars({ e: Entry })`,
		`  const arm = Payload.arm(e.payload, "aligned")`,
		`  const { a } = r.vars({ a: arm })`,
		`  return r`,
		`    .atom(Entry, { id: e.id, payload: e.payload })`,
		`    .atom(arm, { vec: a.vec })`,
		`    .project({ id: e.id, vec: a.vec, distance: g.cosineDistance(a.vec, q.probe) })`,
		`})`,
		`export const worker = g.principal(`,
		`  "worker",`,
		`  ${pubRoot},`,
		`  [],`,
		`  [allEntries, denseDistances, alignedDistances],`,
		`  [loadEntries, addEntries],`,
		`  [],`,
		`  [],`,
		`  [g.policy(Entry, g.allTuples)],`,
		`  [],`,
		`  []`,
		`)`,
		`export const pub_app = g.loginRole("pub_app", ${pubRoot}, [worker], 4, 20_000)`
	],
	"\n"
)

const consumerSchema = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`import { Payload, entriesPub } from "./publisher.schema.ts"`,
		`export const ImportedEntry = g.import(`,
		`  "ImportedEntry",`,
		`  { publication: entriesPub, definition: g.sameBundle },`,
		`  (e) => [e.id, e.payload],`,
		`  (r) => [r.id]`,
		`)`,
		`export const LocalEntry = g.relation("LocalEntry", { id: g.str.bytes(64), payload: Payload }, (l) => [l.id])`,
		`export const ${conRoot} = g.schema("${conRoot}", [ImportedEntry, LocalEntry], [])`,
		`export const importedEntries = g.query("importedEntries", ${conRoot}).scans(ImportedEntry).rule((r) => {`,
		`  const { e } = r.vars({ e: ImportedEntry })`,
		`  return r.atom(ImportedEntry, { id: e.id, payload: e.payload }).project({ id: e.id, payload: e.payload })`,
		`})`,
		`export const localEntries = g.query("localEntries", ${conRoot}).scans(LocalEntry).rule((r) => {`,
		`  const { l } = r.vars({ l: LocalEntry })`,
		`  return r.atom(LocalEntry, { id: l.id, payload: l.payload }).project({ id: l.id, payload: l.payload })`,
		`})`,
		`export const copyEntry = g.updateProgram(`,
		`  "copyEntry",`,
		`  ${conRoot},`,
		`  g.call,`,
		`  g.transition(${conRoot}).params({ id: g.str.bytes(64) }).changes((u, q) => [`,
		`    u.insert(LocalEntry, (r) => {`,
		`      const { e } = r.vars({ e: ImportedEntry })`,
		`      return r.atom(ImportedEntry, { id: q.id, payload: e.payload }).project({ id: q.id, payload: e.payload })`,
		`    })`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const reader = g.principal(`,
		`  "reader",`,
		`  ${conRoot},`,
		`  [],`,
		`  [importedEntries, localEntries],`,
		`  [copyEntry],`,
		`  [],`,
		`  [],`,
		`  [g.policy(LocalEntry, g.allTuples)],`,
		`  [],`,
		`  []`,
		`)`,
		`export const con_app = g.loginRole("con_app", ${conRoot}, [reader], 4, 20_000)`
	],
	"\n"
)

const grantsSchema = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`import { reader } from "./consumer.schema.ts"`,
		`import { entriesPub } from "./publisher.schema.ts"`,
		`export const entriesGrant = g.grant(entriesPub, [reader])`
	],
	"\n"
)

const appScript = Arr.join(
	[
		`import { readFileSync } from "node:fs"`,
		`import { Effect } from "effect"`,
		`import pg from "pg"`,
		`import * as G from "@bjornpagen/grizzle/run"`,
		`import * as P from "./publisher.schema.g.js"`,
		`import * as C from "./consumer.schema.g.js"`,
		`const reach = {`,
		`  tag: "Socket",`,
		`  directory: process.env.PGHOST,`,
		`  port: Number(process.env.PGPORT),`,
		`  database: process.env.PGDATABASE`,
		`}`,
		`const pubLayer = G.NodeDb.layer({ login: P.pub_app, deploymentId: "sum-arm-vec-pub", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const conLayer = G.NodeDb.layer({ login: C.con_app, deploymentId: "sum-arm-vec-con", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
		`const pubWho = G.principal(P.pub_app.roles.worker, {})`,
		`const conWho = G.principal(C.con_app.roles.reader, {})`,
		`const runPub = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))))`,
		`const runCon = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))))`,
		`const f32Hex = (vals) => {`,
		`  const buf = new ArrayBuffer(vals.length * 4)`,
		`  const view = new DataView(buf)`,
		`  vals.forEach((x, i) => {`,
		`    const r = Math.fround(x)`,
		`    view.setFloat32(i * 4, r === 0 ? 0 : r)`,
		`  })`,
		`  return Buffer.from(buf).toString("hex")`,
		`}`,
		`const describeLoad = (res) => {`,
		`  if (res._tag !== "Success") return { kind: "failure", tag: res.failure._tag }`,
		`  if (res.success.tag !== "committed") return { kind: "other", tag: res.success.tag }`,
		`  return {`,
		`    kind: "committed",`,
		`    docs: res.success.documents.map((d) => {`,
		`      if (d.tag === "Applied") return { tag: "Applied" }`,
		`      const r = d.refusal`,
		`      if (r._tag === "DomainRefused") return { tag: "DomainRefused", schema: r.schema, domain: r.domain }`,
		`      return { tag: r._tag, constraint: r.constraint }`,
		`    })`,
		`  }`,
		`}`,
		`const describeWrite = (res) => {`,
		`  if (res._tag === "Success") return { tag: "Success" }`,
		`  const f = res.failure`,
		`  if (f._tag === "DomainRefused") return { tag: "DomainRefused", schema: f.schema, domain: f.domain }`,
		`  if (f._tag === "Refused") return { tag: "Refused", constraint: f.constraint }`,
		`  return { tag: f._tag }`,
		`}`,
		`const piVec = [Math.PI, 1 / 3, -0, -1e-5]`,
		`const subnormalVec = new Float32Array([1, 1.401298464324817e-45, -1e18, 0.25])`,
		`const alignedLoadVec = [0.9, 0.1, -0, 0]`,
		`const callDenseVec = [Math.PI, 1 / 3, -0.5, 2]`,
		`const callAlignedVec = new Float32Array([1, 0.2, -0.1, 0])`,
		`// 1. g.load (binary COPY): valid docs across every arm + mixed bad armCheck & bad AlignedVec docs`,
		`const loadBatch = await runPub(G.load(P.loadEntries, {}, [`,
		`  { rows: [{ id: "l-empty", payload: { tag: "empty" } }] },`,
		`  { rows: [{ id: "l-note", payload: { tag: "note", text: "from-load" } }] },`,
		`  { rows: [{ id: "l-dense-pi", payload: { tag: "dense", vec: piVec, weight: 7 } }] },`,
		`  { rows: [{ id: "l-dense-sub", payload: { tag: "dense", vec: subnormalVec, weight: 3 } }] },`,
		`  { rows: [{ id: "l-aligned-ok", payload: { tag: "aligned", vec: alignedLoadVec } }] },`,
		`  { rows: [{ id: "l-bad-armcheck", payload: { tag: "dense", vec: [1, 0, 0, 0], weight: 0 } }] },`,
		`  { rows: [{ id: "l-bad-refinement", payload: { tag: "aligned", vec: [-1, 0, 0, 0] } }] }`,
		`], pubWho))`,
		`// 2. g.call: valid rows across every arm`,
		`const callOk = await runPub(G.write(P.addEntries, { rows: [`,
		`  { id: "c-empty", payload: { tag: "empty" } },`,
		`  { id: "c-note", payload: { tag: "note", text: "from-call" } },`,
		`  { id: "c-dense-pi", payload: { tag: "dense", vec: callDenseVec, weight: 5 } },`,
		`  { id: "c-aligned-ok", payload: { tag: "aligned", vec: callAlignedVec } }`,
		`] }, pubWho))`,
		`// 3. Parity test: identical vector stored via g.load and g.call`,
		`const loadParity = await runPub(G.load(P.loadEntries, {}, [{ rows: [{ id: "p-load", payload: { tag: "dense", vec: piVec, weight: 1 } }] }], pubWho))`,
		`const callParity = await runPub(G.write(P.addEntries, { rows: [{ id: "p-call", payload: { tag: "dense", vec: piVec, weight: 1 } }] }, pubWho))`,
		`// 4. NonZeroVectors + wrong-dimension InputRefused on BOTH g.load and g.call`,
		`const loadZeroDense = await runPub(G.load(P.loadEntries, {}, [{ rows: [{ id: "z1", payload: { tag: "dense", vec: [0, -0, 0, 0], weight: 1 } }] }], pubWho))`,
		`const loadZeroAligned = await runPub(G.load(P.loadEntries, {}, [{ rows: [{ id: "z2", payload: { tag: "aligned", vec: new Float32Array(4) } }] }], pubWho))`,
		`const loadWrongDim = await runPub(G.load(P.loadEntries, {}, [{ rows: [{ id: "w1", payload: { tag: "dense", vec: [1, 2, 3], weight: 1 } }] }], pubWho))`,
		`const callZeroDense = await runPub(G.write(P.addEntries, { rows: [{ id: "z3", payload: { tag: "dense", vec: [0, 0, 0, 0], weight: 1 } }] }, pubWho))`,
		`const callZeroAligned = await runPub(G.write(P.addEntries, { rows: [{ id: "z4", payload: { tag: "aligned", vec: [0, -0, 0, 0] } }] }, pubWho))`,
		`const callWrongDim = await runPub(G.write(P.addEntries, { rows: [{ id: "w2", payload: { tag: "aligned", vec: [1, 2, 3, 4, 5] } }] }, pubWho))`,
		`// 5. g.call armCheck & AlignedVec refinement DomainRefused`,
		`const callBadArmCheck = await runPub(G.write(P.addEntries, { rows: [{ id: "cb1", payload: { tag: "dense", vec: [1, 0, 0, 0], weight: -2 } }] }, pubWho))`,
		`const callBadRefinement = await runPub(G.write(P.addEntries, { rows: [{ id: "cb2", payload: { tag: "aligned", vec: [0, 1, 0, 0] } }] }, pubWho))`,
		`// 6. Identical and conflicting replays on BOTH g.load and g.call`,
		`const loadReplay = await runPub(G.load(P.loadEntries, {}, [`,
		`  { rows: [{ id: "l-dense-pi", payload: { tag: "dense", vec: piVec, weight: 7 } }] },`,
		`  { rows: [{ id: "l-dense-pi", payload: { tag: "dense", vec: [1, 0, 0, 0], weight: 7 } }] }`,
		`], pubWho))`,
		`const callReplaySame = await runPub(G.write(P.addEntries, { rows: [{ id: "c-dense-pi", payload: { tag: "dense", vec: callDenseVec, weight: 5 } }] }, pubWho))`,
		`const callReplayConflict = await runPub(G.write(P.addEntries, { rows: [{ id: "c-dense-pi", payload: { tag: "dense", vec: [1, 0, 0, 0], weight: 5 } }] }, pubWho))`,
		`// 7. g.query reads back every arm + arm extraction & cosineDistance`,
		`const allRes = await runPub(G.read(P.allEntries, {}, pubWho))`,
		`const denseRes = await runPub(G.read(P.denseDistances, { probe: [1, 0, 0, 0] }, pubWho))`,
		`const alignedRes = await runPub(G.read(P.alignedDistances, { probe: [1, 0, 0, 0] }, pubWho))`,
		`// 8. Cross-bundle g.publish / g.import + consumer g.call copy`,
		`const conImported = await runCon(G.read(C.importedEntries, {}, conWho))`,
		`const conCopy = await runCon(G.write(C.copyEntry, { id: "l-dense-sub" }, conWho))`,
		`const conLocal = await runCon(G.read(C.localEntries, {}, conWho))`,
		`// 9. Inspect raw PostgreSQL vector_send bytes for bit-for-bit binary32 exactness`,
		`const db = new pg.Client()`,
		`await db.connect()`,
		`const rawSend = (await db.query('SELECT id, encode(__grizzle__shared__extensions.vector_send((((payload).c__2)[1]).c__0), \\'hex\\') AS hex FROM "${pubRoot}"."Entry" WHERE id IN (\\'l-dense-pi\\', \\'l-dense-sub\\', \\'p-load\\', \\'p-call\\') ORDER BY id')).rows`,
		`const stageTypes = (await db.query("SELECT a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod) AS ty FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = '__grizzle__${pubRoot}' AND c.relkind = 'r' AND c.relname LIKE 'st\\_\\_%' AND a.attnum > 0 ORDER BY a.attnum")).rows`,
		`await db.end()`,
		`const generatedJs = readFileSync("./publisher.schema.g.js", "utf8")`,
		`const hexById = (rows) => Object.fromEntries(rows.filter((r) => r.payload.tag === "dense" || r.payload.tag === "aligned").map((r) => [r.id, f32Hex(r.payload.vec)]))`,
		`console.log(JSON.stringify({`,
		`  loadBatch: describeLoad(loadBatch),`,
		`  callOk: describeWrite(callOk),`,
		`  loadParity: describeLoad(loadParity),`,
		`  callParity: describeWrite(callParity),`,
		`  loadZeroDense: describeLoad(loadZeroDense),`,
		`  loadZeroAligned: describeLoad(loadZeroAligned),`,
		`  loadWrongDim: describeLoad(loadWrongDim),`,
		`  callZeroDense: describeWrite(callZeroDense),`,
		`  callZeroAligned: describeWrite(callZeroAligned),`,
		`  callWrongDim: describeWrite(callWrongDim),`,
		`  callBadArmCheck: describeWrite(callBadArmCheck),`,
		`  callBadRefinement: describeWrite(callBadRefinement),`,
		`  loadReplay: describeLoad(loadReplay),`,
		`  callReplaySame: describeWrite(callReplaySame),`,
		`  callReplayConflict: describeWrite(callReplayConflict),`,
		`  allRows: allRes._tag === "Success" ? allRes.success : null,`,
		`  allHex: allRes._tag === "Success" ? hexById(allRes.success) : null,`,
		`  expectedHex: {`,
		`    "l-dense-pi": f32Hex(piVec),`,
		`    "l-dense-sub": f32Hex(subnormalVec),`,
		`    "l-aligned-ok": f32Hex(alignedLoadVec),`,
		`    "c-dense-pi": f32Hex(callDenseVec),`,
		`    "c-aligned-ok": f32Hex(callAlignedVec),`,
		`    "p-load": f32Hex(piVec),`,
		`    "p-call": f32Hex(piVec)`,
		`  },`,
		`  denseIds: denseRes._tag === "Success" ? denseRes.success.map((r) => r.id).sort() : null,`,
		`  alignedCheck: alignedRes._tag === "Success" ? alignedRes.success.every((r) => r.distance >= 0 && r.distance < 0.5) : false,`,
		`  conImportedMatches: conImported._tag === "Success" && allRes._tag === "Success" ? JSON.stringify(conImported.success) === JSON.stringify(allRes.success) : false,`,
		`  conCopy: describeWrite(conCopy),`,
		`  conLocalHex: conLocal._tag === "Success" ? hexById(conLocal.success) : null,`,
		`  rawSend,`,
		`  stageTypes,`,
		`  hasArmVectorNonZeroText: generatedJs.includes("vectorNonZeroText"),`,
		`  hasFormatBinary: generatedJs.includes("FORMAT binary")`,
		`}))`
	],
	"\n"
)

export const sumArmVectorRoundTripsAcrossLoadCallQueryAndPublishOnPg19 = property.exhaust(
	finite((source) =>
		source.draw(
			element([
				"sum-arm vector(4) + refined vector(4) across g.load binary COPY, g.call, g.query, and g.publish/g.import"
			])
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
						yield* dropRoles(clone.member, clone.name, conRoot)
						yield* dropRoles(clone.member, clone.name, pubRoot)
						yield* Effect.scoped(
							Effect.gen(function* () {
								const fs = yield* FileSystem.FileSystem
								const dir = yield* fs.makeTempDirectoryScoped({
									prefix: "grizzle-sum-arm-vec-"
								})
								yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)
								yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchema)
								yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema)
								yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)
								yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
								const cli = (argv: ReadonlyArray<string>) =>
									grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
								const generated = yield* cli(["generate", "grizzle.config.ts"])
								assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
								const drafted = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
								assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
								const applied = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
								assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)
								const answered = yield* node(
									dir,
									appScript,
									[],
									clone.member,
									clone.name,
									asSuperuser
								)
								assert.equal(answered.status, 0, `the app: ${Arr.join(answered.lines, "; ")}`)
								const raw = printedJson(answered)
								if (typeof raw !== "object" || raw.tag !== "JsonObject") {
									assert.fail("app prints a JSON object")
								}
								const field = (name: string) => raw.members.get(name)

								assert.deepEqual(
									field("loadBatch"),
									jsonOf({
										kind: "committed",
										docs: [
											{ tag: "Applied" },
											{ tag: "Applied" },
											{ tag: "Applied" },
											{ tag: "Applied" },
											{ tag: "Applied" },
											{ tag: "DomainRefused", schema: pubRoot, domain: "Payload" },
											{ tag: "DomainRefused", schema: pubRoot, domain: "Payload" }
										]
									}),
									"g.load applies valid empty/note/dense/aligned docs and refuses armCheck + AlignedVec violations with DomainRefused"
								)
								assert.deepEqual(field("callOk"), jsonOf({ tag: "Success" }), "g.call commits")
								assert.deepEqual(
									field("loadParity"),
									jsonOf({ kind: "committed", docs: [{ tag: "Applied" }] }),
									"g.load parity row applies"
								)
								assert.deepEqual(
									field("callParity"),
									jsonOf({ tag: "Success" }),
									"g.call parity row applies"
								)

								for (const name of ["loadZeroDense", "loadZeroAligned", "loadWrongDim"] as const) {
									assert.deepEqual(
										field(name),
										jsonOf({ kind: "failure", tag: "InputRefused" }),
										`${name} refused with InputRefused before I/O`
									)
								}
								for (const name of ["callZeroDense", "callZeroAligned", "callWrongDim"] as const) {
									assert.deepEqual(
										field(name),
										jsonOf({ tag: "InputRefused" }),
										`${name} refused with InputRefused before I/O`
									)
								}

								assert.deepEqual(
									field("callBadArmCheck"),
									jsonOf({ tag: "DomainRefused", schema: pubRoot, domain: "Payload" }),
									"g.call refuses armCheck violation with DomainRefused"
								)
								assert.deepEqual(
									field("callBadRefinement"),
									jsonOf({ tag: "DomainRefused", schema: pubRoot, domain: "Payload" }),
									"g.call refuses AlignedVec refinement violation with DomainRefused"
								)

								assert.deepEqual(
									field("loadReplay"),
									jsonOf({
										kind: "committed",
										docs: [
											{ tag: "Applied" },
											{ tag: "Refused", constraint: `key ${pubRoot}.Entry` }
										]
									}),
									"g.load identical vector replay applies, conflicting replay refused"
								)
								assert.deepEqual(
									field("callReplaySame"),
									jsonOf({ tag: "Success" }),
									"g.call identical vector replay succeeds"
								)
								assert.deepEqual(
									field("callReplayConflict"),
									jsonOf({ tag: "Refused", constraint: `key ${pubRoot}.Entry` }),
									"g.call conflicting vector replay refused"
								)

								assert.deepEqual(
									field("allHex"),
									field("expectedHex"),
									"all vector arms round-trip bit-for-bit exact IEEE-754 binary32 (PI, 1/3, -0->0, subnormal, Float32Array, ReadonlyArray)"
								)

								const expectedPiSend = "0004000040490fdb3eaaaaab00000000b727c5ac"
								const expectedSubSend = "000400003f80000000000001dd5e0b6b3e800000"
								assert.deepEqual(
									field("rawSend"),
									jsonOf([
										{ id: "l-dense-pi", hex: expectedPiSend },
										{ id: "l-dense-sub", hex: expectedSubSend },
										{ id: "p-call", hex: expectedPiSend },
										{ id: "p-load", hex: expectedPiSend }
									]),
									"PostgreSQL vector_send bytes are bit-for-bit identical between g.load COPY and g.call"
								)

								assert.deepEqual(
									field("denseIds"),
									jsonOf(["c-dense-pi", "l-dense-pi", "l-dense-sub", "p-call", "p-load"]),
									"Payload.arm(dense) + cosineDistance reads all dense rows"
								)
								assert.equal(
									field("alignedCheck"),
									true,
									"Payload.arm(aligned) + cosineDistance holds < 0.5 on every aligned row"
								)

								assert.equal(
									field("conImportedMatches"),
									true,
									"cross-bundle g.import reads every sum-with-vector row identically"
								)
								assert.deepEqual(
									field("conCopy"),
									jsonOf({ tag: "Success" }),
									"consumer g.call copies sum-with-vector row into LocalEntry"
								)
								const expectedSubHex = "3f80000000000001dd5e0b6b3e800000"
								assert.deepEqual(
									field("conLocalHex"),
									jsonOf({ "l-dense-sub": expectedSubHex }),
									"consumer LocalEntry preserves subnormal float32 bits identically"
								)

								assert.equal(
									field("hasArmVectorNonZeroText"),
									true,
									"generated load codec uses CopyCheck.vectorNonZeroText"
								)
								assert.equal(field("hasFormatBinary"), true, "generated load uses binary COPY")
								assert.deepEqual(
									field("stageTypes"),
									jsonOf([
										{ attname: "__xact", ty: "xid8" },
										{ attname: "__o", ty: "bigint" },
										{ attname: "__document", ty: "integer" },
										{ attname: "__settled", ty: "boolean" },
										{ attname: "id", ty: "text" },
										{ attname: "c__0", ty: "smallint" },
										{ attname: "c__1", ty: "text[]" },
										{ attname: "c__2", ty: "text[]" },
										{ attname: "c__3", ty: "integer[]" },
										{ attname: "c__4", ty: "text[]" }
									]),
									"staging table holds text[] for both bare vector(4) and refined AlignedVec sum arms"
								)
							})
						).pipe(
							Effect.ensuring(
								Effect.all([
									dropRoles(clone.member, clone.name, conRoot),
									dropRoles(clone.member, clone.name, pubRoot)
								])
							)
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "IEEE-754 binary32 canonicalization + PostgreSQL 19 pgvector vector_send bytes across g.load binary COPY, g.call, g.query, and g.publish/g.import"
		},
		box: "4-arm g.sum with bare g.vector(4) + armCheck, checkedRefinement over g.vector(4), text, and fieldless arms across g.load, g.call, g.query, and g.publish/g.import",
		kept: [],
		kills: []
	}
)
