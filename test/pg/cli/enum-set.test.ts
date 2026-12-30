/**
 * Live PostgreSQL 19 end-to-end property verification of `TySet` (`Enum.set`, `Enum.set.of`, `g.emptySet`) across
 * every Grizzle layer:
 *
 * - Schema & DDL: `Role.set` (ordered, migrated v1 -> v2 retiring `"legacy"` so codes are `{1,2,3,4}` with gap at 0),
 *   `Tag.set` (unordered, migrated v1 -> v2 retiring `"a"` and adding `"c"` so codes are `b=1, z=2, c=3`, non-monotonic
 *   relative to fresh consumer `b=0, c=1, z=2`), `Note` sum arm holding `Role.set` + `Tag.set`, generated
 *   `g.framedSha256(r.roles)` column, `g.constant` relation holding `g.emptySet(Role)` and `Role.set.of(...)`, and
 *   `set_canonical` CHECK constraints.
 * - Runtime & Codecs (`g.call` insert with read-back, `g.call` update on mutable relation, `g.load` binary COPY over
 *   both top-level set columns and sum-arm sets, `g.query` set algebra `union`, `intersection`, `difference`, `subset`,
 *   `disjoint`, `cardinality`, `singleton`, `emptySet`, `eq`, `ne`, `framedSha256`, and `InputRefused` on duplicate
 *   handles).
 * - Cross-installation `g.publish` / `g.import` (`EnumSetPub` -> `EnumSetCon`): verifies codebook recoding and
 *   re-sorting across both shifted (`Role`) and non-order-preserving (`Tag`) codebooks, consumer-side `g.eq` / `g.union`
 *   / `g.subset` over imported sets, and copying imported rows into consumer-local tables.
 * - SQL CHECK soundness: direct superuser `INSERT` against `"EnumSetPub"."Item"` rejects generated unsorted, duplicate,
 *   NULL-element, multidimensional, non-1 lower bound, and retired/out-of-domain arrays with SQLSTATE `23514`, while
 *   accepting every canonical ascending set.
 *
 * Oracle: independent TypeScript mathematical `Set` model and independent `sha256(framed([int2BigEndian...]))`.
 */

import { framed } from "@bjornpagen/grizzle-text/framing"
import { isArray, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Queue, Stream, String as Str } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import * as Pg from "pg"
import { asSuperuser, dropRoles, grizzle } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the enumeration set live PostgreSQL 19 suite (test/pg/cli/enum-set.test.ts)
 * @unit milliseconds of CPU
 * @scope one empty template database build on one cluster member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The CPU one worker session setup (compile + two migrations + live runner boot) may take.
 *
 * @limitKind provisional
 * @owner the enumeration set live PostgreSQL 19 suite (test/pg/cli/enum-set.test.ts)
 * @unit milliseconds of CPU
 * @scope one worker session opening an installed EnumSetPub + EnumSetCon bundle
 * @guards a stuck compile or migration holds a worker without bound
 */
const sessionBudgetMillis = 120_000

const emptyDb = Template.database({
	declaredIn: import.meta,
	name: "enum-set-e2e",
	content: "an empty PostgreSQL 19 database for enum-set end-to-end tests",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (_target: TemplateDatabase) => Effect.void
})

const pubRoot = "EnumSetPub"
const conRoot = "EnumSetCon"

const roleHandles = ["admin", "auditor", "editor", "viewer"] as const
type RoleHandle = (typeof roleHandles)[number]

const tagHandles = ["b", "c", "z"] as const
type TagHandle = (typeof tagHandles)[number]

/** Publisher v2 codebook for Role after retiring "legacy" (code 0): admin=1, auditor=2, editor=3, viewer=4. */
const pubRoleCode: Readonly<Record<RoleHandle, number>> = {
	admin: 1,
	auditor: 2,
	editor: 3,
	viewer: 4
}

/** Publisher v2 Tag handles in ascending codebook order (b=1, z=2, c=3). */
const pubTagOrder: ReadonlyArray<TagHandle> = ["b", "z", "c"]

/** Fresh consumer Tag handles in ascending codebook order (b=0, c=1, z=2). */
const conTagOrder: ReadonlyArray<TagHandle> = ["b", "c", "z"]

const configV1 = Arr.join(
	[
		`import type * as gConfig from "@bjornpagen/grizzle"`,
		`export default {`,
		`  modules: ["publisher.schema.ts"],`,
		`  planAdvice: "off",`,
		`  installer: "bootstrapSuperuser",`,
		`  retirements: []`,
		`} satisfies gConfig.Config`
	],
	"\n"
)

const configV2 = Arr.join(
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

const publisherSchemaV1 = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const Role = g.enumeration("Role", ["legacy", "admin", "auditor", "editor", "viewer"])`,
		`export const Tag = g.unorderedEnumeration("Tag", ["a", "b", "z"])`,
		`export const Seed = g.relation("Seed", { id: g.int4, role: Role.one, tag: Tag.one }, (s) => [s.id])`,
		`export const ${pubRoot} = g.schema("${pubRoot}", [Seed], [])`,
		`export const allSeeds = g.query("allSeeds", ${pubRoot}).scans(Seed).rule((r) => {`,
		`  const { s } = r.vars({ s: Seed })`,
		`  return r.atom(Seed, { id: s.id, role: s.role, tag: s.tag }).project({ id: s.id, role: s.role, tag: s.tag })`,
		`})`,
		`export const worker = g.principal("worker", ${pubRoot}, [], [allSeeds], [], [], [], [g.policy(Seed, g.allTuples)], [], [])`,
		`export const pub_app = g.loginRole("pub_app", ${pubRoot}, [worker], 4, 20_000)`
	],
	"\n"
)

const publisherSchemaV1a = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const Role = g.enumeration("Role", ["admin", "auditor", "editor", "viewer"])`,
		`export const Tag = g.unorderedEnumeration("Tag", ["b", "z"])`,
		`export const Seed = g.relation("Seed", { id: g.int4, role: Role.one, tag: Tag.one }, (s) => [s.id])`,
		`export const ${pubRoot} = g.schema("${pubRoot}", [Seed], [])`,
		`export const allSeeds = g.query("allSeeds", ${pubRoot}).scans(Seed).rule((r) => {`,
		`  const { s } = r.vars({ s: Seed })`,
		`  return r.atom(Seed, { id: s.id, role: s.role, tag: s.tag }).project({ id: s.id, role: s.role, tag: s.tag })`,
		`})`,
		`export const worker = g.principal("worker", ${pubRoot}, [], [allSeeds], [], [], [], [g.policy(Seed, g.allTuples)], [], [])`,
		`export const pub_app = g.loginRole("pub_app", ${pubRoot}, [worker], 4, 20_000)`
	],
	"\n"
)

const publisherSchemaV1b = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const Role = g.enumeration("Role", ["admin", "auditor", "editor", "viewer"])`,
		`export const Tag = g.unorderedEnumeration("Tag", ["b", "c", "z"])`,
		`export const Seed = g.relation("Seed", { id: g.int4, role: Role.one, tag: Tag.one }, (s) => [s.id])`,
		`export const ${pubRoot} = g.schema("${pubRoot}", [Seed], [])`,
		`export const allSeeds = g.query("allSeeds", ${pubRoot}).scans(Seed).rule((r) => {`,
		`  const { s } = r.vars({ s: Seed })`,
		`  return r.atom(Seed, { id: s.id, role: s.role, tag: s.tag }).project({ id: s.id, role: s.role, tag: s.tag })`,
		`})`,
		`export const worker = g.principal("worker", ${pubRoot}, [], [allSeeds], [], [], [], [g.policy(Seed, g.allTuples)], [], [])`,
		`export const pub_app = g.loginRole("pub_app", ${pubRoot}, [worker], 4, 20_000)`
	],
	"\n"
)

const publisherSchemaV2 = Arr.join(
	[
		`import * as g from "@bjornpagen/grizzle/schema"`,
		`export const Role = g.enumeration("Role", ["admin", "auditor", "editor", "viewer"])`,
		`export const Tag = g.unorderedEnumeration("Tag", ["b", "c", "z"])`,
		`export const NoteTag = g.enumeration("NoteTag", ["plain", "tagged"])`,
		`export const Note = g.sum("Note", NoteTag, { plain: {}, tagged: { roles: Role.set, tags: Tag.set } }, { plain: g.noCheck, tagged: g.noCheck })`,
		`export const ItemGroup = g.lockGroup("ItemGroup", { id: g.int4 }, g.anyFirstInsert, g.keyed, g.kept)`,
		`export const Item = g.mutable(`,
		`  ItemGroup,`,
		`  "Item",`,
		`  g.withComputed({ id: g.int4, roles: Role.set, tags: Tag.set, note: Note }, (r) => ({`,
		`    rolesDigest: g.computed(g.sha256, g.framedSha256(r.roles))`,
		`  })),`,
		`  (i) => [i.id]`,
		`)`,
		`export const Seed = g.relation("Seed", { id: g.int4, role: Role.one, tag: Tag.one }, (s) => [s.id])`,
		`export const BatchItem = g.relation("BatchItem", { id: g.int4, roles: Role.set, tags: Tag.set, note: Note }, (b) => [b.id])`,
		`export const Presets = g.constant(`,
		`  "Presets",`,
		`  { id: g.int4, roles: Role.set },`,
		`  (p) => [p.id],`,
		`  [`,
		`    { id: g.int4.of(0n), roles: g.emptySet(Role) },`,
		`    { id: g.int4.of(1n), roles: Role.set.of(["editor", "admin"]) }`,
		`  ]`,
		`)`,
		`export const itemsPub = g.publish("itemsPub", Item, (i) => [i.id, i.roles, i.tags, i.note])`,
		`export const ${pubRoot} = g.schema("${pubRoot}", [Seed, Item, BatchItem, Presets], [ItemGroup, itemsPub])`,
		`export const addItem = g.updateProgram(`,
		`  "addItem",`,
		`  ${pubRoot},`,
		`  g.call,`,
		`  g.transition(${pubRoot}).params({ id: g.int4, roles: Role.set, tags: Tag.set, note: Note }).changes((u, p) => [`,
		`    u.insert(Item, (r) => r.project({ id: p.id, roles: p.roles, tags: p.tags, note: p.note })),`,
		`    u.readBack("readAdded", (q) =>`,
		`      q.rule((r) => {`,
		`        const { i } = r.vars({ i: Item })`,
		`        return r.atom(Item, { id: p.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest }).project({ id: p.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest })`,
		`      })`,
		`    )`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const updateItemRoles = g.updateProgram(`,
		`  "updateItemRoles",`,
		`  ${pubRoot},`,
		`  g.call,`,
		`  g.transition(${pubRoot}).params({ id: g.int4, updates: g.relationParam({ id: g.int4, roles: Role.set, tags: Tag.set }) }).changes((u, p) => [`,
		`    u.update(Item, p.updates),`,
		`    u.readBack("readAdded", (q) =>`,
		`      q.rule((r) => {`,
		`        const { i } = r.vars({ i: Item })`,
		`        return r.atom(Item, { id: p.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest }).project({ id: p.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest })`,
		`      })`,
		`    )`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const loadBatch = g.updateProgram(`,
		`  "loadBatch",`,
		`  ${pubRoot},`,
		`  g.load,`,
		`  g.transition(${pubRoot}).params({ rows: g.tuplesOf(BatchItem) }).changes((u, p) => [`,
		`    u.insert(BatchItem, p.rows)`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const allSeeds = g.query("allSeeds", ${pubRoot}).scans(Seed).rule((r) => {`,
		`  const { s } = r.vars({ s: Seed })`,
		`  return r.atom(Seed, { id: s.id, role: s.role, tag: s.tag }).project({ id: s.id, role: s.role, tag: s.tag })`,
		`})`,
		`export const allItems = g.query("allItems", ${pubRoot}).scans(Item).rule((r) => {`,
		`  const { i } = r.vars({ i: Item })`,
		`  return r.atom(Item, { id: i.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest }).project({ id: i.id, roles: i.roles, tags: i.tags, note: i.note, rolesDigest: i.rolesDigest })`,
		`})`,
		`export const allBatch = g.query("allBatch", ${pubRoot}).scans(BatchItem).rule((r) => {`,
		`  const { b } = r.vars({ b: BatchItem })`,
		`  return r.atom(BatchItem, { id: b.id, roles: b.roles, tags: b.tags, note: b.note }).project({ id: b.id, roles: b.roles, tags: b.tags, note: b.note })`,
		`})`,
		`export const presetRows = g.query("presetRows", ${pubRoot}).rule((r) => {`,
		`  const { p } = r.vars({ p: Presets })`,
		`  return r.atom(Presets, { id: p.id, roles: p.roles }).project({ id: p.id, roles: p.roles })`,
		`})`,
		`export const algebra = g.query("algebra", ${pubRoot}).params({ id: g.int4, other: Role.set, permSame: Role.set, single: Role.one }).rule((r, q) => {`,
		`  const { i } = r.vars({ i: Item })`,
		`  return r.atom(Item, { id: q.id, roles: i.roles }).project({`,
		`    id: q.id,`,
		`    eqSame: g.cond(g.eq(i.roles, q.permSame), g.bool.of(true), g.bool.of(false)),`,
		`    eqOther: g.cond(g.eq(i.roles, q.other), g.bool.of(true), g.bool.of(false)),`,
		`    neOther: g.cond(g.ne(i.roles, q.other), g.bool.of(true), g.bool.of(false)),`,
		`    eqEmpty: g.cond(g.eq(i.roles, g.emptySet(Role)), g.bool.of(true), g.bool.of(false)),`,
		`    u: g.union(i.roles, q.other),`,
		`    inter: g.intersection(i.roles, q.other),`,
		`    diff: g.difference(i.roles, q.other),`,
		`    sub: g.subset(i.roles, q.other),`,
		`    disj: g.disjoint(i.roles, q.other),`,
		`    card: g.cardinality(i.roles),`,
		`    singleSet: g.singleton(q.single),`,
		`    unionSingle: g.union(i.roles, g.singleton(q.single)),`,
		`    digest: g.framedSha256(i.roles)`,
		`  })`,
		`})`,
		`export const worker = g.principal(`,
		`  "worker",`,
		`  ${pubRoot},`,
		`  [],`,
		`  [allSeeds, allItems, allBatch, presetRows, algebra],`,
		`  [addItem, updateItemRoles, loadBatch],`,
		`  [],`,
		`  [],`,
		`  [g.policy(Seed, g.allTuples), g.policy(Item, g.allTuples), g.policy(BatchItem, g.allTuples)],`,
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
		`import { Note, Role, Tag, itemsPub } from "./publisher.schema.ts"`,
		`export const ImportedItem = g.import(`,
		`  "ImportedItem",`,
		`  { publication: itemsPub, definition: g.sameBundle },`,
		`  (i) => [i.id, i.roles, i.tags, i.note],`,
		`  (r) => [r.id]`,
		`)`,
		`export const LocalItem = g.relation("LocalItem", { id: g.int4, roles: Role.set, tags: Tag.set, note: Note }, (l) => [l.id])`,
		`export const ${conRoot} = g.schema("${conRoot}", [ImportedItem, LocalItem], [])`,
		`export const importedWithProbe = g.query("importedWithProbe", ${conRoot}).scans(ImportedItem).params({ probeTags: Tag.set }).rule((r, q) => {`,
		`  const { i } = r.vars({ i: ImportedItem })`,
		`  return r.atom(ImportedItem, { id: i.id, roles: i.roles, tags: i.tags, note: i.note }).project({`,
		`    id: i.id,`,
		`    roles: i.roles,`,
		`    tags: i.tags,`,
		`    note: i.note,`,
		`    tagsEq: g.cond(g.eq(i.tags, q.probeTags), g.bool.of(true), g.bool.of(false)),`,
		`    tagsUnion: g.union(i.tags, q.probeTags)`,
		`  })`,
		`})`,
		`export const copyItem = g.updateProgram(`,
		`  "copyItem",`,
		`  ${conRoot},`,
		`  g.call,`,
		`  g.transition(${conRoot}).params({ id: g.int4 }).changes((u, q) => [`,
		`    u.insert(LocalItem, (r) => {`,
		`      const { i } = r.vars({ i: ImportedItem })`,
		`      return r.atom(ImportedItem, { id: q.id, roles: i.roles, tags: i.tags, note: i.note }).project({ id: q.id, roles: i.roles, tags: i.tags, note: i.note })`,
		`    })`,
		`  ]),`,
		`  [],`,
		`  [],`,
		`  () => []`,
		`)`,
		`export const localItems = g.query("localItems", ${conRoot}).scans(LocalItem).rule((r) => {`,
		`  const { l } = r.vars({ l: LocalItem })`,
		`  return r.atom(LocalItem, { id: l.id, roles: l.roles, tags: l.tags, note: l.note }).project({ id: l.id, roles: l.roles, tags: l.tags, note: l.note })`,
		`})`,
		`export const reader = g.principal(`,
		`  "reader",`,
		`  ${conRoot},`,
		`  [],`,
		`  [importedWithProbe, localItems],`,
		`  [copyItem],`,
		`  [],`,
		`  [],`,
		`  [g.policy(LocalItem, g.allTuples)],`,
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
		`import { itemsPub } from "./publisher.schema.ts"`,
		`export const itemsGrant = g.grant(itemsPub, [reader])`
	],
	"\n"
)

/** Persistent JSON-lines runner script executed inside the generated project directory against live PG 19. */
const runnerScript = (checkoutRoot: string): string =>
	Arr.join(
		[
			`import { createInterface } from "node:readline"`,
			`import { Effect } from "effect"`,
			`import * as G from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import * as P from "./publisher.schema.g.js"`,
			`import * as C from "./consumer.schema.g.js"`,
			`const reach = {`,
			`  tag: "Socket",`,
			`  directory: process.env.PGHOST,`,
			`  port: Number(process.env.PGPORT),`,
			`  database: process.env.PGDATABASE`,
			`}`,
			`const pubLayer = G.NodeDb.layer({ login: P.pub_app, deploymentId: "enum-set-pub", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const conLayer = G.NodeDb.layer({ login: C.con_app, deploymentId: "enum-set-con", reach, credential: { tag: "Peer" }, host: { tag: "LongLived" } })`,
			`const pubWho = G.principal(P.pub_app.roles.worker, {})`,
			`const conWho = G.principal(C.con_app.roles.reader, {})`,
			`const runPub = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(pubLayer))))`,
			`const runCon = (op) => Effect.runPromise(Effect.result(op.pipe(G.Deadline.within("20 seconds"), Effect.provide(conLayer))))`,
			`const toHex = (u8) => Buffer.from(u8).toString("hex")`,
			`const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })`,
			`for await (const line of rl) {`,
			`  if (line.trim() === "") continue`,
			`  const req = JSON.parse(line)`,
			`  const reply = (obj) => console.log("@@ENUMSET@@" + JSON.stringify(obj))`,
			`  const addRes = await runPub(G.write(P.addItem, { id: 1, roles: req.permRolesA, tags: req.permTagsA, note: req.noteA }, pubWho))`,
			`  if (addRes._tag !== "Success") { reply({ ok: false, step: "addItem", err: String(addRes.failure) }); continue }`,
			`  const addedRow = addRes.success.readAdded[0]`,
			`  const algRes = await runPub(G.read(P.algebra, { id: 1, other: req.permRolesB, permSame: req.permRolesA2, single: req.single }, pubWho))`,
			`  if (algRes._tag !== "Success") { reply({ ok: false, step: "algebra", err: String(algRes.failure) }); continue }`,
			`  const alg = algRes.success[0]`,
			`  const presetsRes = await runPub(G.read(P.presetRows, {}, pubWho))`,
			`  if (presetsRes._tag !== "Success") { reply({ ok: false, step: "presets", err: String(presetsRes.failure) }); continue }`,
			`  const impRes = await runCon(G.read(C.importedWithProbe, { probeTags: req.permTagsA2 }, conWho))`,
			`  if (impRes._tag !== "Success") { reply({ ok: false, step: "imported", err: String(impRes.failure) }); continue }`,
			`  const copyRes = await runCon(G.write(C.copyItem, { id: 1 }, conWho))`,
			`  if (copyRes._tag !== "Success") { reply({ ok: false, step: "copyItem", err: String(copyRes.failure) }); continue }`,
			`  const localRes = await runCon(G.read(C.localItems, {}, conWho))`,
			`  if (localRes._tag !== "Success") { reply({ ok: false, step: "localItems", err: String(localRes.failure) }); continue }`,
			`  const updRes = await runPub(G.write(P.updateItemRoles, { id: 1, updates: [{ id: 1, roles: req.permRolesB, tags: req.permTagsB }] }, pubWho))`,
			`  if (updRes._tag !== "Success") { reply({ ok: false, step: "updateItemRoles", err: String(updRes.failure) }); continue }`,
			`  const loadRes = await runPub(G.load(P.loadBatch, {}, [{ rows: [{ id: 10, roles: req.permRolesA, tags: req.permTagsA, note: req.noteA }, { id: 11, roles: req.permRolesB, tags: req.permTagsB, note: { tag: "plain" } }] }], pubWho))`,
			`  if (loadRes._tag !== "Success" || loadRes.success.tag !== "committed") { reply({ ok: false, step: "loadBatch", err: JSON.stringify(loadRes) }); continue }`,
			`  const batchRes = await runPub(G.read(P.allBatch, {}, pubWho))`,
			`  if (batchRes._tag !== "Success") { reply({ ok: false, step: "allBatch", err: String(batchRes.failure) }); continue }`,
			`  const dupCall = req.dupRoles.length >= 2 ? await runPub(G.write(P.addItem, { id: 99, roles: req.dupRoles, tags: [], note: { tag: "plain" } }, pubWho)) : null`,
			`  const dupLoad = req.dupRoles.length >= 2 ? await runPub(G.load(P.loadBatch, {}, [{ rows: [{ id: 99, roles: req.dupRoles, tags: [], note: { tag: "plain" } }] }], pubWho)) : null`,
			`  reply({`,
			`    ok: true,`,
			`    added: { roles: addedRow.roles, tags: addedRow.tags, note: addedRow.note, rolesDigest: toHex(addedRow.rolesDigest) },`,
			`    alg: { ...alg, digest: toHex(alg.digest) },`,
			`    presets: presetsRes.success,`,
			`    imported: impRes.success[0],`,
			`    local: localRes.success[0],`,
			`    updated: { roles: updRes.success.readAdded[0].roles, tags: updRes.success.readAdded[0].tags },`,
			`    loadDocs: loadRes.success.documents.map((d) => d.tag),`,
			`    batch: batchRes.success,`,
			`    dupCallTag: dupCall === null ? "skipped" : dupCall._tag === "Failure" ? dupCall.failure._tag : "unexpected",`,
			`    dupLoadTag: dupLoad === null ? "skipped" : dupLoad._tag === "Failure" ? dupLoad.failure._tag : "unexpected"`,
			`  })`,
			`}`
		],
		"\n"
	)

interface EnumSetSession {
	readonly admin: Pg.Client
	readonly ask: (payload: string) => Effect.Effect<Json>
}

const resetSql = Arr.join(
	rowsEmptied([`"${pubRoot}"."Item"`, `"${pubRoot}"."BatchItem"`, `"${conRoot}"."LocalItem"`]),
	";\n"
)

const sessionKey = `test/pg/cli/enum-set.test.ts#session ${emptyDb.key}`

/**
 * Compiles and migrates the v1 -> v2 `EnumSetPub` + `EnumSetCon` bundle once per worker into a cloned database and
 * keeps a warm persistent runner process + superuser `Pg.Client` across every property case.
 */
const workerSession: DatabaseNeed<EnumSetSession> = {
	key: sessionKey,
	template: emptyDb,
	budget: sessionBudgetMillis,
	runNeeds: [],
	open: Effect.gen(function* () {
		const checkoutRoot = repoRoot
		const opened = yield* emptyDb.open
		const clone = yield* opened.clone
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-enum-set-" })
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		const cli = (argv: ReadonlyArray<string>) =>
			grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)

		yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configV1)
		yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchemaV1)
		const gen1 = yield* cli(["generate", "grizzle.config.ts"])
		if (gen1.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1 generate failed: ${Arr.join(gen1.lines, "; ")}`
			})
		}
		const draft1 = yield* cli(["migrate", "new", "grizzle.config.ts", "init"])
		if (draft1.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1 migrate new failed: ${Arr.join(draft1.lines, "; ")}`
			})
		}
		const app1 = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		if (app1.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1 migrate failed: ${Arr.join(app1.lines, "; ")}`
			})
		}

		yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchemaV1a)
		const gen1a = yield* cli(["generate", "grizzle.config.ts"])
		if (gen1a.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1a generate failed: ${Arr.join(gen1a.lines, "; ")}`
			})
		}
		const draft1a = yield* cli([
			"migrate",
			"new",
			"grizzle.config.ts",
			"retire_codes",
			"--contract"
		])
		if (draft1a.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1a migrate new failed: ${Arr.join(draft1a.lines, "; ")}`
			})
		}
		const app1a = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		if (app1a.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1a migrate failed: ${Arr.join(app1a.lines, "; ")}`
			})
		}

		yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchemaV1b)
		const gen1b = yield* cli(["generate", "grizzle.config.ts"])
		if (gen1b.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1b generate failed: ${Arr.join(gen1b.lines, "; ")}`
			})
		}
		const draft1b = yield* cli(["migrate", "new", "grizzle.config.ts", "add_tag_c"])
		if (draft1b.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1b migrate new failed: ${Arr.join(draft1b.lines, "; ")}`
			})
		}
		const app1b = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		if (app1b.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v1b migrate failed: ${Arr.join(app1b.lines, "; ")}`
			})
		}

		yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configV2)
		yield* fs.writeFileString(`${dir}/publisher.schema.ts`, publisherSchemaV2)
		yield* fs.writeFileString(`${dir}/consumer.schema.ts`, consumerSchema)
		yield* fs.writeFileString(`${dir}/grants.schema.ts`, grantsSchema)
		yield* fs.writeFileString(`${dir}/runner.mjs`, runnerScript(checkoutRoot))
		const gen2 = yield* cli(["generate", "grizzle.config.ts"])
		if (gen2.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v2 generate failed: ${Arr.join(gen2.lines, "; ")}`
			})
		}
		const draft2 = yield* cli(["migrate", "new", "grizzle.config.ts", "v2"])
		if (draft2.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v2 migrate new failed: ${Arr.join(draft2.lines, "; ")}`
			})
		}
		const app2 = yield* cli(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
		if (app2.status !== 0) {
			return yield* NeedFailed.make({
				need: sessionKey,
				message: `v2 migrate failed: ${Arr.join(app2.lines, "; ")}`
			})
		}

		const admin = yield* Effect.acquireRelease(
			Effect.tryPromise({
				try: () => {
					const client = new Pg.Client({
						host: clone.member.socket,
						port: clone.member.port,
						user: bootstrapSuperuser(),
						database: clone.name
					})
					return client.connect().then(() => client)
				},
				catch: (cause) =>
					NeedFailed.make({ need: sessionKey, message: `admin connect failed: ${String(cause)}` })
			}),
			(client) => Effect.ignore(Effect.promise(() => client.end()))
		)

		const reqQueue = yield* Queue.unbounded<Uint8Array>()
		const resQueue = yield* Queue.unbounded<string>()
		const encoder = new TextEncoder()
		const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
		const child = yield* spawner.spawn(
			ChildProcess.make(process.execPath, ["runner.mjs"], {
				cwd: dir,
				stdin: Stream.fromQueue(reqQueue),
				env: {
					PGHOST: clone.member.socket,
					PGPORT: String(clone.member.port),
					PGDATABASE: clone.name,
					PGUSER: bootstrapSuperuser()
				}
			})
		)
		yield* Effect.forkScoped(
			child.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.filter(Str.startsWith("@@ENUMSET@@")),
				Stream.map(Str.slice("@@ENUMSET@@".length)),
				Stream.runForEach((line) => Queue.offer(resQueue, line))
			)
		)

		const ask = (payload: string): Effect.Effect<Json> =>
			Effect.gen(function* () {
				yield* Queue.offer(reqQueue, encoder.encode(`${payload}\n`))
				const reply = yield* Queue.take(resQueue)
				const parsed = readJson(reply)
				assert.ok(parsed.tag === "Read", `runner printed valid JSON: ${reply}`)
				return parsed.value
			})

		yield* Effect.addFinalizer(() =>
			Effect.ignore(
				Effect.all([
					Queue.shutdown(reqQueue),
					Queue.shutdown(resQueue),
					dropRoles(clone.member, clone.name, conRoot),
					dropRoles(clone.member, clone.name, pubRoot)
				])
			)
		)

		const reset = Effect.tryPromise({
			try: () => admin.query(resetSql),
			catch: (cause) =>
				NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
		}).pipe(
			Effect.onError(() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))),
			Effect.asVoid
		)

		return { session: { admin, ask }, reset }
	}).pipe(
		Effect.mapBoth({
			onSuccess: ({ session, reset }) => Effect.as(reset, session),
			onFailure: (cause) =>
				cause._tag === "NeedFailed"
					? cause
					: NeedFailed.make({ need: sessionKey, message: String(cause) })
		})
	)
}

/** Independent TypeScript `framedSha256` oracle for a canonical set of sorted `int2` codes. */
const expectedSetDigestHex = (codes: ReadonlyArray<number>): string => {
	const buf = new Uint8Array(codes.length * 2)
	const view = new DataView(buf.buffer)
	for (let i = 0; i < codes.length; i++) {
		view.setInt16(i * 2, codes[i] ?? 0)
	}
	return sha256(framed([buf])).toHex()
}

/** Draws a deterministic permutation of `items` from the choice stream. */
const permute =
	<A>(items: ReadonlyArray<A>): Gen<ReadonlyArray<A>> =>
	(source) => {
		const copy = [...items]
		for (let i = copy.length - 1; i > 0; i--) {
			const j = source.draw(int(0, i))
			const tmp = copy[i]
			const swap = copy[j]
			if (tmp !== undefined && swap !== undefined) {
				copy[i] = swap
				copy[j] = tmp
			}
		}
		return copy
	}

type AlgebraFeature =
	| "empty set"
	| "full set"
	| "disjoint non-empty sets"
	| "overlapping non-empty sets"
	| "proper subset"
	| "diverging non-monotonic codebook order"

interface AlgebraCase {
	readonly rolesA: ReadonlyArray<RoleHandle>
	readonly rolesB: ReadonlyArray<RoleHandle>
	readonly permRolesA: ReadonlyArray<RoleHandle>
	readonly permRolesA2: ReadonlyArray<RoleHandle>
	readonly permRolesB: ReadonlyArray<RoleHandle>
	readonly tagsA: ReadonlyArray<TagHandle>
	readonly tagsB: ReadonlyArray<TagHandle>
	readonly permTagsA: ReadonlyArray<TagHandle>
	readonly permTagsA2: ReadonlyArray<TagHandle>
	readonly permTagsB: ReadonlyArray<TagHandle>
	readonly single: RoleHandle
	readonly noteTagged: boolean
}

const algebraGen: Gen<AlgebraCase> = (source) => {
	const rolesA = Arr.filter(roleHandles, () => source.draw(boolean))
	const rolesB = Arr.filter(roleHandles, () => source.draw(boolean))
	const tagsA = Arr.filter(tagHandles, () => source.draw(boolean))
	const tagsB = Arr.filter(tagHandles, () => source.draw(boolean))
	return {
		rolesA,
		rolesB,
		permRolesA: source.draw(permute(rolesA)),
		permRolesA2: source.draw(permute(rolesA)),
		permRolesB: source.draw(permute(rolesB)),
		tagsA,
		tagsB,
		permTagsA: source.draw(permute(tagsA)),
		permTagsA2: source.draw(permute(tagsA)),
		permTagsB: source.draw(permute(tagsB)),
		single: source.draw(element(roleHandles)),
		noteTagged: source.draw(boolean)
	}
}

const canonicalInOrder = <H extends string>(
	roster: ReadonlyArray<H>,
	selected: ReadonlyArray<H>
): ReadonlyArray<H> => {
	const present = new Set<H>(selected)
	return Arr.filter(roster, (h) => present.has(h))
}

const stringArrayAt = (obj: Json, key: string): ReadonlyArray<string> => {
	assert.ok(isObject(obj), `expected object for ${key}`)
	const v = obj.members.get(key)
	assert.ok(v !== undefined && isArray(v), `expected array at ${key}`)
	return Arr.map(v.items, (item) => {
		assert.ok(typeof item === "string", `expected string element in ${key}`)
		return item
	})
}

const rowById = (rows: Json, id: number): Json => {
	assert.ok(isArray(rows), `expected array for row id ${id}`)
	const found = Arr.findFirst(rows.items, (item) => {
		if (!isObject(item)) {
			return false
		}
		const cell = item.members.get("id")
		return (
			cell !== undefined &&
			typeof cell === "object" &&
			"tag" in cell &&
			cell.tag === "JsonNumber" &&
			Number(cell.text) === id
		)
	})
	assert.ok(found._tag === "Some", `expected row with id ${id}`)
	return found.value
}

const assertNote = (
	row: Json,
	tagged: boolean,
	wantRoles: ReadonlyArray<string>,
	wantTags: ReadonlyArray<string>,
	label: string
): void => {
	assert.ok(isObject(row), `${label}: row is object`)
	const note = row.members.get("note")
	assert.ok(note !== undefined && isObject(note), `${label}: note is object`)
	assert.equal(note.members.get("tag"), tagged ? "tagged" : "plain", `${label}: note tag matches`)
	if (tagged) {
		assert.deepEqual(stringArrayAt(note, "roles"), wantRoles, `${label}: note.roles canonical`)
		assert.deepEqual(stringArrayAt(note, "tags"), wantTags, `${label}: note.tags canonical`)
	}
}

export const setAlgebraRoundTripLoadAndPublishAgreeWithSetOracle = property.explore(algebraGen, {
	needs: { session: workerSession },
	situations: [
		"empty set",
		"full set",
		"disjoint non-empty sets",
		"overlapping non-empty sets",
		"proper subset",
		"diverging non-monotonic codebook order"
	] satisfies ReadonlyArray<Reached<AlgebraFeature>>,
	check:
		({ session }, c: Case<AlgebraFeature>) =>
		(drawn) =>
			Effect.gen(function* () {
				const s = yield* session
				const setA = new Set<RoleHandle>(drawn.rolesA)
				const setB = new Set<RoleHandle>(drawn.rolesB)
				if (setA.size === 0 || setB.size === 0) {
					c.note("empty set")
				}
				if (setA.size === roleHandles.length || setB.size === roleHandles.length) {
					c.note("full set")
				}
				const interCount = Arr.filter(drawn.rolesA, (x) => setB.has(x)).length
				if (setA.size > 0 && setB.size > 0 && interCount === 0) {
					c.note("disjoint non-empty sets")
				}
				if (interCount > 0) {
					c.note("overlapping non-empty sets")
				}
				if (Arr.every(drawn.rolesA, (x) => setB.has(x)) && setA.size < setB.size) {
					c.note("proper subset")
				}
				if (Arr.contains(drawn.tagsA, "c") && Arr.contains(drawn.tagsA, "z")) {
					c.note("diverging non-monotonic codebook order")
				}

				const noteA = drawn.noteTagged
					? { tag: "tagged" as const, roles: drawn.permRolesA, tags: drawn.permTagsA }
					: { tag: "plain" as const }
				const dupRoles =
					drawn.rolesA.length > 0 ? [...drawn.permRolesA, drawn.rolesA[0] ?? "admin"] : []
				const reply = yield* s.ask(
					JSON.stringify({
						permRolesA: drawn.permRolesA,
						permRolesA2: drawn.permRolesA2,
						permRolesB: drawn.permRolesB,
						permTagsA: drawn.permTagsA,
						permTagsA2: drawn.permTagsA2,
						permTagsB: drawn.permTagsB,
						single: drawn.single,
						noteA,
						dupRoles
					})
				)
				assert.ok(
					isObject(reply) && reply.members.get("ok") === true,
					`runner succeeded: ${JSON.stringify(reply)}`
				)

				const canonRolesA = canonicalInOrder(roleHandles, drawn.rolesA)
				const canonRolesB = canonicalInOrder(roleHandles, drawn.rolesB)
				const canonPubTagsA = canonicalInOrder(pubTagOrder, drawn.tagsA)
				const canonConTagsA = canonicalInOrder(conTagOrder, drawn.tagsA)
				const canonPubTagsB = canonicalInOrder(pubTagOrder, drawn.tagsB)
				const expectedDigest = expectedSetDigestHex(Arr.map(canonRolesA, (h) => pubRoleCode[h]))

				const added = reply.members.get("added")
				assert.ok(added !== undefined && isObject(added), "added read-back present")
				assert.deepEqual(
					stringArrayAt(added, "roles"),
					canonRolesA,
					"addItem read-back roles canonical"
				)
				assert.deepEqual(
					stringArrayAt(added, "tags"),
					canonPubTagsA,
					"addItem read-back tags canonical"
				)
				assert.equal(
					added.members.get("rolesDigest"),
					expectedDigest,
					"generated framedSha256 matches oracle"
				)
				assertNote(added, drawn.noteTagged, canonRolesA, canonPubTagsA, "addItem read-back")

				const alg = reply.members.get("alg")
				assert.ok(alg !== undefined && isObject(alg), "algebra row present")
				const expectedEq = setA.size === setB.size && Arr.every(drawn.rolesA, (x) => setB.has(x))
				const expectedUnion = Arr.filter(roleHandles, (x) => setA.has(x) || setB.has(x))
				const expectedInter = Arr.filter(roleHandles, (x) => setA.has(x) && setB.has(x))
				const expectedDiff = Arr.filter(roleHandles, (x) => setA.has(x) && !setB.has(x))
				const expectedSub = Arr.every(drawn.rolesA, (x) => setB.has(x))
				const expectedDisj = interCount === 0
				const expectedUnionSingle = Arr.filter(
					roleHandles,
					(x) => setA.has(x) || x === drawn.single
				)
				assert.equal(alg.members.get("eqSame"), true, "permuted input equals stored set")
				assert.equal(alg.members.get("eqOther"), expectedEq, "eq agrees with set oracle")
				assert.equal(alg.members.get("neOther"), !expectedEq, "ne agrees with set oracle")
				assert.equal(alg.members.get("eqEmpty"), setA.size === 0, "eq with g.emptySet agrees")
				assert.deepEqual(stringArrayAt(alg, "u"), expectedUnion, "union agrees with set oracle")
				assert.deepEqual(
					stringArrayAt(alg, "inter"),
					expectedInter,
					"intersection agrees with set oracle"
				)
				assert.deepEqual(
					stringArrayAt(alg, "diff"),
					expectedDiff,
					"difference agrees with set oracle"
				)
				assert.equal(alg.members.get("sub"), expectedSub, "subset agrees with set oracle")
				assert.equal(alg.members.get("disj"), expectedDisj, "disjoint agrees with set oracle")
				assert.deepEqual(
					alg.members.get("card"),
					{ tag: "JsonNumber", text: String(setA.size) },
					"cardinality agrees with set oracle"
				)
				assert.deepEqual(stringArrayAt(alg, "singleSet"), [drawn.single], "singleton agrees")
				assert.deepEqual(
					stringArrayAt(alg, "unionSingle"),
					expectedUnionSingle,
					"union with singleton agrees"
				)
				assert.equal(alg.members.get("digest"), expectedDigest, "query framedSha256 matches oracle")

				const presets = reply.members.get("presets")
				assert.ok(
					presets !== undefined && isArray(presets) && presets.items.length === 2,
					"two constant preset rows"
				)
				const p0 = rowById(presets, 0)
				const p1 = rowById(presets, 1)
				assert.deepEqual(stringArrayAt(p0, "roles"), [], "g.constant g.emptySet(Role) reads []")
				assert.deepEqual(
					stringArrayAt(p1, "roles"),
					["admin", "editor"],
					"g.constant Role.set.of(['editor','admin']) reads canonical ['admin','editor']"
				)

				const imported = reply.members.get("imported")
				assert.ok(imported !== undefined && isObject(imported), "imported row present")
				assert.deepEqual(
					stringArrayAt(imported, "roles"),
					canonRolesA,
					"published Role.set recodes across shifted codebook"
				)
				assert.deepEqual(
					stringArrayAt(imported, "tags"),
					canonConTagsA,
					"published Tag.set recodes and re-sorts across non-monotonic codebook (c before z)"
				)
				assertNote(imported, drawn.noteTagged, canonRolesA, canonConTagsA, "published imported")
				assert.equal(
					imported.members.get("tagsEq"),
					true,
					"consumer g.eq over recoded Tag.set holds"
				)
				assert.deepEqual(
					stringArrayAt(imported, "tagsUnion"),
					canonConTagsA,
					"consumer g.union over recoded Tag.set holds"
				)

				const local = reply.members.get("local")
				assert.ok(local !== undefined && isObject(local), "consumer local copied row present")
				assert.deepEqual(stringArrayAt(local, "roles"), canonRolesA, "copied local roles match")
				assert.deepEqual(
					stringArrayAt(local, "tags"),
					canonConTagsA,
					"copied local tags match consumer order"
				)
				assertNote(local, drawn.noteTagged, canonRolesA, canonConTagsA, "copied local")

				const updated = reply.members.get("updated")
				assert.ok(updated !== undefined && isObject(updated), "updated read-back present")
				assert.deepEqual(
					stringArrayAt(updated, "roles"),
					canonRolesB,
					"UPDATE roles read-back canonical"
				)
				assert.deepEqual(
					stringArrayAt(updated, "tags"),
					canonPubTagsB,
					"UPDATE tags read-back canonical"
				)

				const batch = reply.members.get("batch")
				assert.ok(
					batch !== undefined && isArray(batch) && batch.items.length === 2,
					"g.load inserted 2 batch rows"
				)
				const b0 = rowById(batch, 10)
				const b1 = rowById(batch, 11)
				assert.deepEqual(stringArrayAt(b0, "roles"), canonRolesA, "g.load binary COPY row 0 roles")
				assert.deepEqual(stringArrayAt(b0, "tags"), canonPubTagsA, "g.load binary COPY row 0 tags")
				assertNote(b0, drawn.noteTagged, canonRolesA, canonPubTagsA, "g.load binary COPY row 0")
				assert.deepEqual(stringArrayAt(b1, "roles"), canonRolesB, "g.load binary COPY row 1 roles")
				assert.deepEqual(stringArrayAt(b1, "tags"), canonPubTagsB, "g.load binary COPY row 1 tags")
				assertNote(b1, false, [], [], "g.load binary COPY row 1")

				if (dupRoles.length >= 2) {
					assert.equal(
						reply.members.get("dupCallTag"),
						"InputRefused",
						"duplicate handle refused by g.call"
					)
					assert.equal(
						reply.members.get("dupLoadTag"),
						"InputRefused",
						"duplicate handle refused by g.load"
					)
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "TypeScript Set algebra + independent framedSha256 + publisher/consumer codebooks"
	},
	kept: [],
	kills: []
})

type SqlCheckFeature =
	| "unsorted"
	| "duplicate"
	| "null element"
	| "multidimensional"
	| "non-unit lower bound"
	| "retired or out-of-domain code"
	| "canonical accepted"

interface SqlCheckCase {
	readonly kind: SqlCheckFeature
	readonly literal: string
}

const sqlCheckGen: Gen<SqlCheckCase> = (source) => {
	const kind = source.draw(
		element([
			"unsorted",
			"duplicate",
			"null element",
			"multidimensional",
			"non-unit lower bound",
			"retired or out-of-domain code",
			"canonical accepted"
		] as const)
	)
	const liveCodes = [1, 2, 3, 4] as const
	switch (kind) {
		case "unsorted": {
			const lo = source.draw(int(1, 3))
			const hi = source.draw(int(lo + 1, 4))
			return { kind, literal: `{${hi},${lo}}` }
		}
		case "duplicate": {
			const code = source.draw(element(liveCodes))
			return { kind, literal: `{${code},${code}}` }
		}
		case "null element": {
			const withVal = source.draw(boolean)
			const code = source.draw(element(liveCodes))
			return { kind, literal: withVal ? `{${code},NULL}` : "{NULL}" }
		}
		case "multidimensional": {
			const a = source.draw(element(liveCodes))
			const b = source.draw(element(liveCodes))
			return { kind, literal: `{{${a}},{${b}}}` }
		}
		case "non-unit lower bound": {
			const lb = source.draw(boolean) ? 0 : source.draw(int(2, 5))
			const code = source.draw(element(liveCodes))
			return { kind, literal: `[${lb}:${lb}]={${code}}` }
		}
		case "retired or out-of-domain code": {
			const bad = source.draw(element([0, -1, 5, 99] as const))
			return { kind, literal: `{${bad}}` }
		}
		case "canonical accepted": {
			const subset = Arr.filter(liveCodes, () => source.draw(boolean))
			return { kind, literal: `{${Arr.join(Arr.map(subset, String), ",")}}` }
		}
	}
}

export const canonicalCheckRefusesMalformedSqlArraysAndAcceptsCanonical = property.exhaust(
	finite(sqlCheckGen),
	{
		needs: { session: workerSession },
		box: "every unsorted pair, duplicate, NULL element, 2D array, non-1 lower bound, retired/out-of-domain code, and canonical subset over Role's migrated live codes {1,2,3,4}",
		situations: [
			"unsorted",
			"duplicate",
			"null element",
			"multidimensional",
			"non-unit lower bound",
			"retired or out-of-domain code",
			"canonical accepted"
		] satisfies ReadonlyArray<Reached<SqlCheckFeature>>,
		check:
			({ session }, c: Case<SqlCheckFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const s = yield* session
					c.note(drawn.kind)
					const outcome = yield* Effect.promise(() =>
						s.admin
							.query(
								`INSERT INTO "${pubRoot}"."Item" ("id", "roles", "tags", "note") VALUES (1, $1::"${pubRoot}"."Role"[], '{}'::"${pubRoot}"."Tag"[], '(0,{})'::"${pubRoot}"."Note")`,
								[drawn.literal]
							)
							.then(
								() => ({ tag: "Inserted" as const }),
								(err: unknown) => {
									const code: unknown =
										typeof err === "object" && err !== null ? Reflect.get(err, "code") : ""
									return {
										tag: "Rejected" as const,
										code: typeof code === "string" ? code : ""
									}
								}
							)
					)
					if (drawn.kind === "canonical accepted") {
						assert.deepEqual(
							outcome,
							{ tag: "Inserted" },
							`canonical array ${drawn.literal} must be accepted by PostgreSQL CHECK`
						)
					} else {
						assert.equal(
							outcome.tag,
							"Rejected",
							`malformed array ${drawn.literal} (${drawn.kind}) must be rejected by PostgreSQL CHECK`
						)
						if (outcome.tag === "Rejected") {
							const expectedCode = drawn.kind === "null element" ? "23502" : "23514"
							assert.equal(
								outcome.code,
								expectedCode,
								`malformed array ${drawn.literal} (${drawn.kind}) raises ${expectedCode}, got ${outcome.code}`
							)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 domain NOT NULL, live-code check, and canonical-set CHECK constraint"
		},
		kept: [],
		kills: []
	}
)
