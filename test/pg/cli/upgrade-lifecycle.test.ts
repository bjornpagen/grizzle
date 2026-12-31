/**
 * Populated Next->Next migration-engine lifecycle invariants on stock PostgreSQL 19 (strictly `READ COMMITTED`, never
 * `SERIALIZABLE`):
 *
 * 1. `populatedUpgradeLifecyclePreservesSchemaDataAndRefusals` exercises the full compiler + CLI + runtime upgrade
 *    lifecycle over ONE populated database (Gen 0 -> Gen 5):
 *    - Gen 0: Fresh install of `Shop` (`Product` mutable under `ProductKeys`, `TempNote`, `Audit`, login `till` with
 *      `connections: 4`), populated via `@bjornpagen/grizzle/run`.
 *    - Gen 1 (Populated Table Addition + Set-Wise Inclusion + Index + `AlterLoginLimit`): adds `Review` with inclusion
 *      `reviewedProduct` -> mutable `Product(sku)` (lowered set-wise via `DSetWise`, never a native PG `contype='f'`
 *      FK), parameterized query `reviewsOf` (index), and bumps `till` `connections: 4 -> 8`. Verifies
 *      `pg_roles.rolconnlimit = 8` with unchanged role OID (altered in place), exact v1 row + checksum preservation,
 *      runtime reads/writes on Gen 1, and set-wise inclusion refusal on orphan `Review`.
 *    - Gen 2 (Populated `CheckLaw` + `--step` + Atomic Failure Rollback & Retry): inserts a pre-existing `Audit` row
 *      violating new hidden set-wise `g.inclusion` law `auditMatchesProductName`, adds `PendingExtra` + `--step`
 *      relabeling `sku-002` via `u.put`. Asserts `23514` naming the law AND full atomic rollback (`PendingExtra`
 *      absent, `sku-002` unmodified, generation unchanged, Gen 1 runtime usable); repairs the row and asserts clean
 *      retry succeeds while leaving all untouched rows byte-identical.
 *    - Gen 3 (Populated 2-Phase Removal): asserts unauthorized removal of `TempNote` refuses `GZ1001`, single-step
 *      `--drop Shop.TempNote` while Gen 2's `addTempNotes` `writeFunction` is retained for the adjacent-generation
 *      window refuses `GZ0090`, dependency-blocked drop of `Product` (referenced by `Review`) refuses at `generate`,
 *      Phase 1 retires `TempNote`'s programs/policies while keeping the table, and Phase 2's authorized `--drop
 *      Shop.TempNote` removes `TempNote` cleanly while preserving all unrelated populated tables & checksums and
 *      runtime reads/writes.
 *    - Gen 4 (Unauthorized / Unsupported In-Place Alterations): asserts adding a column to `Product` without
 *      `--fill` refuses `GZ1002`, dropping a column from `Review` without `--drop` refuses `GZ1001`, passing an unused
 *      `--rename Shop.Product.name=Shop.Product.title` refuses `GZ1023`, and passing a relation rename
 *      `--rename Shop.Product=Shop.Item` refuses `GZ0090`, each writing zero folders and leaving the DB untouched.
 *    - Gen 5 (Lock Contention `Busy` + Mid-Migration SQL Fault Rollback & Retry): holds `__grizzle__Shop.generation`
 *      lock -> asserts `GZ0916` (`Busy`); injects `SELECT 1 / 0;` after `CREATE TABLE` + populated row `UPDATE` ->
 *      asserts `GZ0922` (`22012`) and atomic rollback leaving schema, generation, and all populated rows byte-identical;
 *      removes fault -> asserts clean retry succeeds.
 *    Because this property spawns `compiler/build/exec/grizzle-compile` (absent from `git ls-files` mutant worker trees,
 *    as documented in `gate-one.test.ts`), its Idris compiler kills live in the compiler rebuild kill pass:
 *    - `Draft.idr:343` (`loginAltered` -> `Missing`) killed by Gen 1 `AlterLoginLimit`;
 *    - `Draft.idr:422` (`newLaws (Installed _) _ = []`) killed by Gen 2 `CheckLaw` `23514` refusal;
 *    - `Draft.idr:311` (`dropRefusals _ _ = []`) killed by Gen 3 `GZ1001` refusal;
 *    - `Draft.idr:581` (dropping `changedRefusal o`) killed by Gen 4 `GZ0090 ChangingInstalled` refusal.
 *
 * 2. `populatedMigrationRollsBackAtomicallyAndEnforcesLockWait` runs `grizzle migrate` over committed SQL fixtures
 *    (`test/fixtures/apply` + `test/fixtures/next-gate`, zero `grizzle-compile` spawn) against populated
 *    `"TimebackStored"."MediaFile"` rows so its `packages/cli/src/apply.ts` mutation kills are 100% judgeable in
 *    `toolchain-test` worker trees:
 *    - history-lock contention (`GZ0916`);
 *    - populated-table `ACCESS EXCLUSIVE` DDL behind a concurrent reader's `ACCESS SHARE` (`SET LOCAL lock_timeout`
 *      `55P03` -> `GZ0916`);
 *    - mid-migration SQL fault (`001.sql` DDL + populated-row mutation, `002.sql` `SELECT 1 / 0;`) -> `GZ0922` (`22012`)
 *      with full atomic rollback and exact populated-row preservation, followed by clean retry.
 *
 * Oracle: the specification, `Migrate.Draft`, `Lower.LawCheck`, and `apply.ts`'s transaction & lock-wait contract.
 */

import { writeJson } from "@bjornpagen/grizzle-text/json"
import { textOf } from "@bjornpagen/grizzle-text/protocol"
import { sha256 } from "@bjornpagen/grizzle-text/sha256"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import {
	asSuperuser,
	copied,
	dropRoles,
	grizzle,
	node,
	printedJson,
	rows
} from "#test/pg/cli/cli.fixtures.ts"
import { copyTree } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the upgrade lifecycle invariant suite (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "upgrade-lifecycle",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const shopRoot = "Shop"
const shopInternals = `"__grizzle__${shopRoot}"`
const applyRoot = "TimebackLists"
const applyInternals = `"__grizzle__${applyRoot}"`

const shopConfig = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["shop.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

interface ShopSpec {
	readonly connections: number
	readonly withTempNote: boolean
	readonly withTempNotePrograms: boolean
	readonly withReview: boolean
	readonly withAuditLaw: boolean
	readonly withPendingExtra: boolean
	readonly withLedgerEvent: boolean
	readonly withProductWeight: boolean
	readonly dropReviewBody: boolean
	readonly dropProduct: boolean
}

const shopSchema = (spec: ShopSpec): string => {
	const hasTempNotePrograms = spec.withTempNote && spec.withTempNotePrograms
	const productCols = spec.withProductWeight
		? "{ sku: Sku, name: g.str.bytes(120), priceCents: g.int4, weight: g.int4 }"
		: "{ sku: Sku, name: g.str.bytes(120), priceCents: g.int4 }"
	const reviewCols = spec.dropReviewBody
		? "{ sku: Sku, author: g.str.bytes(g.keyTextBytes([Sku])) }"
		: "{ sku: Sku, author: g.str.bytes(g.keyTextBytes([Sku])), body: g.str.bytes(400) }"
	const relations = Arr.filter(
		[
			spec.dropProduct ? "" : "Product",
			spec.withTempNote ? "TempNote" : "",
			"Audit",
			spec.withReview ? "Review" : "",
			spec.withPendingExtra ? "PendingExtra" : "",
			spec.withLedgerEvent ? "LedgerEvent" : ""
		],
		Str.isNonEmpty
	)
	const declarations = Arr.filter(
		[
			"ProductKeys",
			spec.dropProduct ? "" : "auditMatchesProductPrice",
			spec.withReview ? "reviewedProduct" : "",
			spec.withAuditLaw ? "auditMatchesProductName" : ""
		],
		Str.isNonEmpty
	)
	const readList = Arr.filter(
		[
			spec.dropProduct ? "" : "products",
			hasTempNotePrograms ? "tempNotes" : "",
			"audits",
			spec.withReview ? "reviewsOf" : "",
			spec.withPendingExtra ? "pendingExtras" : "",
			spec.withLedgerEvent ? "ledgerEvents" : ""
		],
		Str.isNonEmpty
	)
	const writeList = Arr.filter(
		[
			spec.dropProduct ? "" : "addProducts",
			spec.dropProduct ? "" : "renameProducts",
			hasTempNotePrograms ? "addTempNotes" : "",
			"addAudits",
			spec.withReview ? "addReviews" : "",
			spec.withPendingExtra ? "addPendingExtras" : "",
			spec.withLedgerEvent ? "addLedgerEvents" : ""
		],
		Str.isNonEmpty
	)
	const policies = Arr.map(
		Arr.filter(relations, (rel) => rel !== "TempNote" || hasTempNotePrograms),
		(rel) => `g.policy(${rel}, g.allTuples)`
	)
	return `import * as g from "@bjornpagen/grizzle/schema"

const Sku = g.refinement("Sku", g.str.bytes(32))
export const ProductKeys = g.lockGroup("ProductKeys", { sku: Sku }, g.anyFirstInsert, g.keyed, g.kept)
${spec.dropProduct ? "" : `export const Product = g.mutable(ProductKeys, "Product", ${productCols}, (p) => [p.sku])`}
${spec.withTempNote ? `export const TempNote = g.relation("TempNote", { id: g.int4, body: g.str.bytes(200) }, (n) => [n.id])` : ""}
export const Audit = g.relation("Audit", { id: g.int4, sku: Sku, expectedName: g.str.bytes(120), expectedPrice: g.int4 }, (a) => [a.sku, a.id])
${spec.withReview ? `export const Review = g.relation("Review", ${reviewCols}, (r) => [r.sku, r.author])` : ""}
${spec.withPendingExtra ? `export const PendingExtra = g.relation("PendingExtra", { id: g.int4, tag: g.str.bytes(64) }, (e) => [e.id])` : ""}
${spec.withLedgerEvent ? `export const LedgerEvent = g.relation("LedgerEvent", { id: g.int4, kind: g.str.bytes(64) }, (e) => [e.id])` : ""}
${
	spec.dropProduct
		? ""
		: `const auditMatchesProductPrice = g.inclusion("auditMatchesProductPrice", g.hidden, g.on(Audit, (a) => [a.sku, a.expectedPrice]), g.on(Product, (p) => [p.sku, p.priceCents]))`
}
${
	spec.withReview
		? `const reviewedProduct = g.inclusion("reviewedProduct", g.hidden, g.on(Review, (r) => [r.sku]), g.on(Product, (p) => [p.sku]))`
		: ""
}
${
	spec.withAuditLaw
		? `const auditMatchesProductName = g.inclusion("auditMatchesProductName", g.hidden, g.on(Audit, (a) => [a.sku, a.expectedName]), g.on(Product, (p) => [p.sku, p.name]))`
		: ""
}

export const Shop = g.schema("Shop", [${Arr.join(relations, ", ")}], [${Arr.join(declarations, ", ")}])

${
	spec.dropProduct
		? ""
		: `export const products = g.query("products", Shop).scans(Product).rule((r) => {
	const { p } = r.vars({ p: Product })
	return r.atom(Product, { sku: p.sku, name: p.name, priceCents: p.priceCents }).project({ sku: p.sku, name: p.name, priceCents: p.priceCents })
})`
}
${
	hasTempNotePrograms
		? `export const tempNotes = g.query("tempNotes", Shop).scans(TempNote).rule((r) => {
	const { n } = r.vars({ n: TempNote })
	return r.atom(TempNote, { id: n.id, body: n.body }).project({ id: n.id, body: n.body })
})`
		: ""
}
export const audits = g.query("audits", Shop).scans(Audit).rule((r) => {
	const { a } = r.vars({ a: Audit })
	return r.atom(Audit, { id: a.id, sku: a.sku, expectedName: a.expectedName, expectedPrice: a.expectedPrice }).project({ id: a.id, sku: a.sku, expectedName: a.expectedName, expectedPrice: a.expectedPrice })
})
${
	spec.withReview
		? `export const reviewsOf = g.query("reviewsOf", Shop).params({ sku: Sku }).rule((r, p) => {
	const { v } = r.vars({ v: Review })
	return r.atom(Review, { sku: v.sku, author: v.author${spec.dropReviewBody ? "" : ", body: v.body"} }).select(g.eq(v.sku, p.sku)).project({ author: v.author${spec.dropReviewBody ? "" : ", body: v.body"} })
})`
		: ""
}
${
	spec.withPendingExtra
		? `export const pendingExtras = g.query("pendingExtras", Shop).scans(PendingExtra).rule((r) => {
	const { e } = r.vars({ e: PendingExtra })
	return r.atom(PendingExtra, { id: e.id, tag: e.tag }).project({ id: e.id, tag: e.tag })
})`
		: ""
}
${
	spec.withLedgerEvent
		? `export const ledgerEvents = g.query("ledgerEvents", Shop).scans(LedgerEvent).rule((r) => {
	const { e } = r.vars({ e: LedgerEvent })
	return r.atom(LedgerEvent, { id: e.id, kind: e.kind }).project({ id: e.id, kind: e.kind })
})`
		: ""
}

${
	spec.dropProduct
		? ""
		: `export const addProducts = g.updateProgram("addProducts", Shop, g.call, g.transition(Shop).params({ products: g.tuplesOf(Product) }).changes((u, p) => [u.insert(Product, p.products)]), [], [], () => [])
export const renameProducts = g.updateProgram("renameProducts", Shop, g.call, g.transition(Shop).params({ products: g.tuplesOf(Product) }).changes((u, p) => [u.put(Product, p.products)]), [], [], () => [])`
}
${
	hasTempNotePrograms
		? `export const addTempNotes = g.updateProgram("addTempNotes", Shop, g.call, g.transition(Shop).params({ notes: g.tuplesOf(TempNote) }).changes((u, p) => [u.insert(TempNote, p.notes)]), [], [], () => [])`
		: ""
}
export const addAudits = g.updateProgram("addAudits", Shop, g.call, g.transition(Shop).params({ audits: g.tuplesOf(Audit) }).changes((u, p) => [u.insert(Audit, p.audits)]), [], [], () => [])
${
	spec.withReview
		? `export const addReviews = g.updateProgram("addReviews", Shop, g.call, g.transition(Shop).params({ reviews: g.tuplesOf(Review) }).changes((u, p) => [u.insert(Review, p.reviews)]), [], [], () => [])`
		: ""
}
${
	spec.withPendingExtra
		? `export const addPendingExtras = g.updateProgram("addPendingExtras", Shop, g.call, g.transition(Shop).params({ extras: g.tuplesOf(PendingExtra) }).changes((u, p) => [u.insert(PendingExtra, p.extras)]), [], [], () => [])`
		: ""
}
${
	spec.withLedgerEvent
		? `export const addLedgerEvents = g.updateProgram("addLedgerEvents", Shop, g.call, g.transition(Shop).params({ events: g.tuplesOf(LedgerEvent) }).changes((u, p) => [u.insert(LedgerEvent, p.events)]), [], [], () => [])`
		: ""
}

export const clerk = g.principal("clerk", Shop, [], [${Arr.join(readList, ", ")}], [${Arr.join(writeList, ", ")}], [], [], [${Arr.join(policies, ", ")}], [], [])
export const till = g.loginRole("till", Shop, [clerk], ${String(spec.connections)}, 10_000)
`
}

/** A `--step` module calling `renameProducts` to update `sku-002`'s name. */
const relabelStepModule = Arr.join(
	[
		`import { principal } from "@bjornpagen/grizzle/run"`,
		`import { renameProducts, till } from "./shop.schema.g.js"`,
		`export default { program: renameProducts, principal: principal(till.roles.clerk, {}), input: { products: [{ sku: "sku-002", name: "Standing Desk", priceCents: 45000 }] } }`
	],
	"\n"
)

/** Builds a small client script running one `@bjornpagen/grizzle/run` expression over `./shop.schema.g.js`. */
const runtimeCall = (body: string): string =>
	Arr.join(
		[
			`import { Effect } from "effect"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./shop.schema.g.js"`,
			`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.till, deploymentId: "upgrade-lifecycle", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
			`const who = G.principal(T.till.roles.clerk, {})`,
			body
		],
		"\n"
	)

/** Holds a table lock in a second superuser session under `READ COMMITTED` until the scope closes. */
const lockHolding = (member: PgMember, database: string, lockSql: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return c
				.connect()
				.then(() => c.query("BEGIN ISOLATION LEVEL READ COMMITTED"))
				.then(() => c.query(lockSql))
				.then(() => c)
		}),
		(c) => Effect.promise(() => c.query("ROLLBACK").then(() => c.end()))
	)

/** Deterministic row snapshot + SHA-256 digest of a table for exact data-preservation proofs. */
const tableSnapshot = (member: PgMember, database: string, tableSql: string, orderBySql: string) =>
	Effect.gen(function* () {
		const rowLines = yield* rows(
			member,
			database,
			`SELECT t::text FROM ${tableSql} AS t ORDER BY ${orderBySql}`
		)
		const [digest = ""] = yield* rows(
			member,
			database,
			`SELECT encode(pg_catalog.sha256(convert_to(coalesce(string_agg(t::text, E'\\n' ORDER BY ${orderBySql}), ''), 'UTF8')), 'hex') FROM ${tableSql} AS t`
		)
		return { rows: rowLines, digest }
	})

const fullLifecycleSequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-lifecycle-" })
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, shopConfig)

			const q = (sql: string) => rows(member, database, sql)
			const runCli = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const runClient = (body: string) =>
				Effect.map(node(dir, runtimeCall(body), [], member, database, asSuperuser), (ran) => {
					assert.equal(
						ran.status,
						0,
						`runtime client exited ${String(ran.status)}: ${Arr.join(ran.lines, "; ")}`
					)
					return printedJson(ran)
				})
			const okCli = (argv: ReadonlyArray<string>) =>
				Effect.map(runCli(argv), (r) => {
					assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "; ")}`)
					return r
				})
			const migrate = ["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			const generations = () => q(`SELECT count(*) FROM ${shopInternals}.generation`)
			const tableExists = (table: string) =>
				q(
					`SELECT count(*) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = 'Shop' AND c.relname = '${table}' AND c.relkind = 'r'`
				)

			const gen0: ShopSpec = {
				connections: 4,
				withTempNote: true,
				withTempNotePrograms: true,
				withReview: false,
				withAuditLaw: false,
				withPendingExtra: false,
				withLedgerEvent: false,
				withProductWeight: false,
				dropReviewBody: false,
				dropProduct: false
			}
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen0))
			yield* okCli(["generate", "grizzle.config.ts"])
			yield* okCli(["migrate", "new", "grizzle.config.ts", "init"])
			yield* okCli(migrate)

			yield* runClient(
				`const a = await call(G.write(T.addProducts, { products: [{ sku: "sku-001", name: "Lamp", priceCents: 4999 }, { sku: "sku-002", name: "Desk", priceCents: 45000 }, { sku: "sku-003", name: "Chair", priceCents: 18500 }, { sku: "sku-004", name: "Shelf", priceCents: 12000 }, { sku: "sku-005", name: "Clock", priceCents: 3500 }] }, who))
				const b = await call(G.write(T.addTempNotes, { notes: [{ id: 1, body: "note-a" }, { id: 2, body: "note-b" }, { id: 3, body: "note-c" }] }, who))
				const c = await call(G.write(T.addAudits, { audits: [{ id: 1, sku: "sku-001", expectedName: "Lamp", expectedPrice: 4999 }, { id: 2, sku: "sku-003", expectedName: "Chair", expectedPrice: 18500 }] }, who))
				console.log(JSON.stringify({ ok: a._tag === "Success" && b._tag === "Success" && c._tag === "Success" }))`
			)
			const productsGen0 = yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku")
			const notesGen0 = yield* tableSnapshot(member, database, `"Shop"."TempNote"`, "t.id")
			const auditsGen0 = yield* tableSnapshot(member, database, `"Shop"."Audit"`, "t.id")
			assert.equal(productsGen0.rows.length, 5, "Gen 0 populated 5 Product rows")
			assert.equal(notesGen0.rows.length, 3, "Gen 0 populated 3 TempNote rows")
			assert.equal(auditsGen0.rows.length, 2, "Gen 0 populated 2 Audit rows")

			const [tillBefore = ""] = yield* q(
				`SELECT oid::text || '|' || rolconnlimit::text FROM pg_catalog.pg_roles WHERE rolname = 'l__Shop__till'`
			)
			const [tillOidBefore, tillLimitBefore = ""] = Str.split("|")(tillBefore)
			assert.equal(tillLimitBefore, "4", "Gen 0 installs till with CONNECTION LIMIT 4")
			const probesBefore = yield* q(
				`SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Shop' AND p.proname LIKE 'j__%'`
			)

			const gen1: ShopSpec = { ...gen0, connections: 8, withReview: true }
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen1))
			yield* okCli(["generate", "grizzle.config.ts"])
			yield* okCli(["migrate", "new", "grizzle.config.ts", "reviews_and_limit"])
			yield* okCli(migrate)

			const [tillAfter = ""] = yield* q(
				`SELECT oid::text || '|' || rolconnlimit::text FROM pg_catalog.pg_roles WHERE rolname = 'l__Shop__till'`
			)
			const [tillOidAfter, tillLimitAfter = ""] = Str.split("|")(tillAfter)
			assert.equal(tillLimitAfter, "8", "Gen 1 alters till CONNECTION LIMIT to 8 on PG19")
			assert.equal(
				tillOidAfter,
				tillOidBefore,
				"AlterLoginLimit modifies the existing role in place without recreating its OID"
			)

			assert.deepEqual(yield* tableExists("Review"), ["1"], "Gen 1 creates Review table")
			const reviewFks = yield* q(
				`SELECT count(*) FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class t ON t.oid = c.conrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = 'Shop' AND t.relname = 'Review' AND c.contype = 'f'`
			)
			assert.deepEqual(
				reviewFks,
				["0"],
				"Review -> mutable Product inclusion lowers set-wise (DSetWise), never a native PG contype='f' FK"
			)
			const setWiseProbes = yield* q(
				`SELECT count(*) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__Shop' AND p.proname LIKE 'j__%'`
			)
			assert.ok(
				Number(setWiseProbes[0] ?? "0") > Number(probesBefore[0] ?? "0"),
				"Gen 1 installs a new set-wise inclusion probe function for reviewedProduct"
			)
			const reviewIndexes = yield* q(
				`SELECT count(*) FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class t ON t.oid = i.indrelid JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = 'Shop' AND t.relname = 'Review'`
			)
			assert.ok(Number(reviewIndexes[0] ?? "0") >= 1, "Review holds its primary key index")

			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku"),
				productsGen0,
				"Gen 1 preserves every Product row byte-identically"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."TempNote"`, "t.id"),
				notesGen0,
				"Gen 1 preserves every TempNote row byte-identically"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Audit"`, "t.id"),
				auditsGen0,
				"Gen 1 preserves every Audit row byte-identically"
			)

			const gen1Runtime = yield* runClient(
				`const ps = await call(G.read(T.products, {}, who))
				const wr = await call(G.write(T.addReviews, { reviews: [{ sku: "sku-001", author: "ada", body: "bright" }, { sku: "sku-002", author: "grace", body: "solid" }] }, who))
				const rr = await call(G.read(T.reviewsOf, { sku: "sku-001" }, who))
				const orphan = await call(G.write(T.addReviews, { reviews: [{ sku: "sku-999", author: "nobody", body: "orphan" }] }, who))
				console.log(JSON.stringify({
					productCount: ps._tag === "Success" ? ps.success.length : -1,
					wroteReviews: wr._tag === "Success",
					reviewAuthors: rr._tag === "Success" ? rr.success.map((x) => x.author) : [],
					orphanRefused: orphan._tag === "Failure" && orphan.failure._tag === "Refused" && String(orphan.failure.constraint).includes("reviewedProduct")
				}))`
			)
			const gen1RuntimeJson = writeJson(gen1Runtime)
			assert.ok(
				Str.includes('"productCount":5')(gen1RuntimeJson) &&
					Str.includes('"wroteReviews":true')(gen1RuntimeJson) &&
					Str.includes('"ada"')(gen1RuntimeJson) &&
					Str.includes('"orphanRefused":true')(gen1RuntimeJson),
				`Gen 1 runtime reads Product, writes/reads Review, and refuses orphan FK: ${gen1RuntimeJson}`
			)
			const reviewsGen1 = yield* tableSnapshot(
				member,
				database,
				`"Shop"."Review"`,
				"t.sku, t.author"
			)
			assert.equal(reviewsGen1.rows.length, 2, "Gen 1 persisted 2 valid Review rows")

			yield* q(
				`INSERT INTO "Shop"."Audit" (id, sku, "expectedName", "expectedPrice") VALUES (99, 'sku-001', 'WRONG-NAME', 4999)`
			)
			const gen2: ShopSpec = { ...gen1, withAuditLaw: true, withPendingExtra: true }
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen2))
			yield* okCli(["generate", "grizzle.config.ts"])
			yield* fs.writeFileString(`${dir}/relabel.step.ts`, relabelStepModule)
			yield* okCli([
				"migrate",
				"new",
				"grizzle.config.ts",
				"audit_law_and_step",
				"--step",
				`${shopRoot}=relabel.step.ts`
			])
			const gen2Folders = yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`)
			const gen2Folder = Option.getOrElse(Arr.findFirst(gen2Folders, Str.startsWith("3_")), () =>
				assert.fail("Gen 2 drafted folder 3_audit_law_and_step")
			)
			const gen2SqlFiles = Arr.filter(
				yield* fs.readDirectory(`${dir}/migrations/${shopRoot}/${gen2Folder}`),
				Str.endsWith(".sql")
			)
			const gen2SqlTexts = yield* Effect.forEach(gen2SqlFiles, (f) =>
				fs.readFileString(`${dir}/migrations/${shopRoot}/${gen2Folder}/${f}`)
			)
			assert.ok(
				Arr.some(
					gen2SqlTexts,
					(s) => Str.startsWith("DO ")(s) && Str.includes("auditMatchesProductName")(s)
				),
				"Gen 2 emits CheckLaw verification naming auditMatchesProductName"
			)

			const lawRefused = yield* runCli(migrate)
			assert.ok(
				lawRefused.status !== 0 &&
					Arr.some(lawRefused.lines, Str.includes("23514")) &&
					Arr.some(lawRefused.lines, Str.includes("auditMatchesProductName")),
				`Gen 2 refuses violating pre-existing Audit row with 23514: ${String(lawRefused.status)} ${Arr.join(lawRefused.lines, "; ")}`
			)
			assert.deepEqual(
				yield* tableExists("PendingExtra"),
				["0"],
				"failed CheckLaw rolls back PendingExtra DDL atomically"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku"),
				productsGen0,
				"failed CheckLaw rolls back --step Product update atomically"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Review"`, "t.sku, t.author"),
				reviewsGen1,
				"failed CheckLaw leaves Review rows byte-identical"
			)
			assert.deepEqual(yield* generations(), ["2"], "failed CheckLaw leaves generation count at 2")

			yield* q(`UPDATE "Shop"."Audit" SET "expectedName" = 'Lamp' WHERE id = 99`)
			yield* okCli(migrate)
			assert.deepEqual(yield* generations(), ["3"], "repaired rows migrate cleanly to generation 3")
			assert.deepEqual(yield* tableExists("PendingExtra"), ["1"], "PendingExtra exists after retry")
			const sku002After = yield* q(`SELECT name FROM "Shop"."Product" WHERE sku = 'sku-002'`)
			assert.deepEqual(sku002After, ["Standing Desk"], "--step updated sku-002 after retry")
			const untouchedProducts = yield* q(
				`SELECT sku || '|' || name FROM "Shop"."Product" WHERE sku <> 'sku-002' ORDER BY sku`
			)
			assert.deepEqual(
				untouchedProducts,
				["sku-001|Lamp", "sku-003|Chair", "sku-004|Shelf", "sku-005|Clock"],
				"every untouched Product row remains byte-identical after --step"
			)
			const productsGen2 = yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku")
			const auditsGen2 = yield* tableSnapshot(member, database, `"Shop"."Audit"`, "t.id")

			const foldersBeforeDrop = yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`)
			const gen3RetireTempNote: ShopSpec = { ...gen2, withTempNotePrograms: false }
			const gen3DropTempNote: ShopSpec = { ...gen3RetireTempNote, withTempNote: false }
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen3DropTempNote))
			yield* okCli(["generate", "grizzle.config.ts"])
			const unauthDrop = yield* runCli(["migrate", "new", "grizzle.config.ts", "drop_unauth"])
			assert.ok(
				unauthDrop.status === 1 && Arr.some(unauthDrop.lines, Str.includes("GZ1001")),
				`removing TempNote without --drop refuses GZ1001: ${String(unauthDrop.status)} ${Arr.join(unauthDrop.lines, "; ")}`
			)
			assert.deepEqual(
				yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`),
				foldersBeforeDrop,
				"unauthorized drop writes zero folders"
			)

			const singleStepBlocked = yield* runCli([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_temp_note_single_step",
				"--drop",
				"Shop.TempNote"
			])
			assert.ok(
				singleStepBlocked.status === 1 &&
					Arr.some(
						singleStepBlocked.lines,
						(l) => Str.includes("GZ0090")(l) && Str.includes("writeFunction")(l)
					),
				`single-step --drop TempNote while adjacent-generation writeFunction is retained refuses GZ0090: ${String(singleStepBlocked.status)} ${Arr.join(singleStepBlocked.lines, "; ")}`
			)
			assert.deepEqual(
				yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`),
				foldersBeforeDrop,
				"single-step retained-writeFunction refusal writes zero folders"
			)

			const gen3DropProduct: ShopSpec = { ...gen2, dropProduct: true }
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen3DropProduct))
			const depBlocked = yield* runCli(["generate", "grizzle.config.ts"])
			assert.equal(
				depBlocked.status,
				1,
				`removing Product while Review and Audit reference it refuses: ${Arr.join(depBlocked.lines, "; ")}`
			)

			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen3RetireTempNote))
			yield* okCli(["generate", "grizzle.config.ts"])
			yield* okCli(["migrate", "new", "grizzle.config.ts", "retire_temp_note_programs"])
			yield* okCli(migrate)
			assert.deepEqual(
				yield* generations(),
				["4"],
				"Phase 1 retiring TempNote programs advances to generation 4"
			)
			assert.deepEqual(
				yield* tableExists("TempNote"),
				["1"],
				"Phase 1 keeps TempNote table intact while retiring its programs"
			)

			const foldersBeforePhase2Drop = yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`)
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen3DropTempNote))
			yield* okCli(["generate", "grizzle.config.ts"])
			const phase2UnauthDrop = yield* runCli([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_unauth_phase2"
			])
			assert.ok(
				phase2UnauthDrop.status === 1 && Arr.some(phase2UnauthDrop.lines, Str.includes("GZ1001")),
				`Phase 2 removing TempNote without --drop still refuses GZ1001: ${String(phase2UnauthDrop.status)} ${Arr.join(phase2UnauthDrop.lines, "; ")}`
			)
			assert.deepEqual(
				yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`),
				foldersBeforePhase2Drop,
				"Phase 2 unauthorized drop writes zero folders"
			)
			yield* okCli([
				"migrate",
				"new",
				"grizzle.config.ts",
				"drop_temp_note",
				"--contract",
				"--drop",
				"Shop.TempNote"
			])
			yield* q(`DELETE FROM ${shopInternals}.binding_lease WHERE deployment = 'upgrade-lifecycle'`)
			yield* okCli(migrate)
			assert.deepEqual(
				yield* generations(),
				["5"],
				"Phase 2 authorized --drop advances to generation 5"
			)
			assert.deepEqual(yield* tableExists("TempNote"), ["0"], "TempNote dropped from pg_class")
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku"),
				productsGen2,
				"authorized --drop preserves all Product rows & checksum"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Review"`, "t.sku, t.author"),
				reviewsGen1,
				"authorized --drop preserves all Review rows & checksum"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Audit"`, "t.id"),
				auditsGen2,
				"authorized --drop preserves all Audit rows & checksum"
			)

			const foldersBeforeGen4 = yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`)
			const assertRefusedCode = (
				label: string,
				spec: ShopSpec,
				extraArgs: ReadonlyArray<string>,
				code: string
			) =>
				Effect.gen(function* () {
					yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(spec))
					yield* okCli(["generate", "grizzle.config.ts"])
					const res = yield* runCli(["migrate", "new", "grizzle.config.ts", label, ...extraArgs])
					assert.ok(
						res.status === 1 && Arr.some(res.lines, Str.includes(code)),
						`${label} must refuse ${code}: ${String(res.status)} ${Arr.join(res.lines, "; ")}`
					)
					assert.deepEqual(
						yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`),
						foldersBeforeGen4,
						`${label} refusal writes zero folders`
					)
				})
			yield* assertRefusedCode(
				"add_col",
				{ ...gen3DropTempNote, withProductWeight: true },
				[],
				"GZ1002"
			)
			yield* assertRefusedCode(
				"drop_col",
				{ ...gen3DropTempNote, dropReviewBody: true },
				[],
				"GZ1001"
			)
			yield* assertRefusedCode(
				"rename_col_unused",
				gen3DropTempNote,
				["--rename", "Shop.Product.name=Shop.Product.title"],
				"GZ1023"
			)
			yield* assertRefusedCode(
				"rename_rel",
				gen3DropTempNote,
				["--rename", "Shop.Product=Shop.Item"],
				"GZ0090"
			)
			assert.deepEqual(yield* generations(), ["5"], "refusals leave DB generation untouched")

			const gen5: ShopSpec = { ...gen3DropTempNote, withLedgerEvent: true }
			yield* fs.writeFileString(`${dir}/shop.schema.ts`, shopSchema(gen5))
			yield* okCli(["generate", "grizzle.config.ts"])
			yield* okCli(["migrate", "new", "grizzle.config.ts", "ledger_event"])
			const gen5Folders = yield* fs.readDirectory(`${dir}/migrations/${shopRoot}`)
			const gen5Folder = Option.getOrElse(Arr.findFirst(gen5Folders, Str.startsWith("6_")), () =>
				assert.fail("Gen 5 drafted folder 6_ledger_event")
			)
			const gen5Path = `${dir}/migrations/${shopRoot}/${gen5Folder}`

			const busy = yield* lockHolding(
				member,
				database,
				`LOCK TABLE ${shopInternals}.generation IN SHARE ROW EXCLUSIVE MODE`
			).pipe(
				Effect.andThen(runCli(["migrate", "grizzle.config.ts", "--lock-wait", "1"])),
				Effect.scoped
			)
			assert.ok(
				busy.status === 1 && Arr.some(busy.lines, Str.includes("GZ0916")),
				`contended history lock refuses GZ0916 Busy: ${String(busy.status)} ${Arr.join(busy.lines, "; ")}`
			)
			assert.deepEqual(yield* tableExists("LedgerEvent"), ["0"], "Busy leaves LedgerEvent absent")
			assert.deepEqual(yield* generations(), ["5"], "Busy leaves generation count at 5")

			const faultFile = `${gen5Path}/999_fault.sql`
			yield* fs.writeFileString(
				faultFile,
				`UPDATE "Shop"."Product" SET name = 'CORRUPTED' WHERE sku = 'sku-001';\nSELECT 1 / 0;\n`
			)
			const faulted = yield* runCli(migrate)
			assert.ok(
				faulted.status !== 0 &&
					Arr.some(faulted.lines, (l) => Str.includes("GZ0922")(l) || Str.includes("22012")(l)),
				`mid-migration SQL fault fails with GZ0922/22012: ${String(faulted.status)} ${Arr.join(faulted.lines, "; ")}`
			)
			assert.deepEqual(
				yield* tableExists("LedgerEvent"),
				["0"],
				"mid-migration fault rolls back LedgerEvent DDL atomically"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku"),
				productsGen2,
				"mid-migration fault rolls back populated Product row update atomically"
			)
			assert.deepEqual(
				yield* generations(),
				["5"],
				"mid-migration fault leaves generation count at 5"
			)

			yield* fs.remove(faultFile)
			yield* okCli(migrate)
			assert.deepEqual(yield* generations(), ["6"], "clean retry advances to generation 6")
			assert.deepEqual(
				yield* tableExists("LedgerEvent"),
				["1"],
				"LedgerEvent installed on clean retry"
			)
			assert.deepEqual(
				yield* tableSnapshot(member, database, `"Shop"."Product"`, "t.sku"),
				productsGen2,
				"clean retry keeps every Product row byte-identical"
			)
			const gen5Runtime = yield* runClient(
				`const wr = await call(G.write(T.addLedgerEvents, { events: [{ id: 1, kind: "upgraded" }] }, who))
				const rd = await call(G.read(T.ledgerEvents, {}, who))
				console.log(JSON.stringify({ ok: wr._tag === "Success" && rd._tag === "Success" && rd.success.length === 1 }))`
			)
			const gen5RuntimeJson = writeJson(gen5Runtime)
			assert.ok(
				Str.includes('"ok":true')(gen5RuntimeJson),
				`Gen 5 runtime writes and reads LedgerEvent cleanly after retry: ${gen5RuntimeJson}`
			)
		})
	)

/**
 * Committed-fixture rollback & lock-wait test (ZERO `grizzle-compile` spawn) over populated
 * `"TimebackStored"."MediaFile"`, making all `packages/cli/src/apply.ts` kills 100% judgeable in `toolchain-test`.
 */
const applyAtomicitySequence = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-apply-atomicity-" })
			const gate = `${checkoutRoot}/test/fixtures/next-gate`
			yield* copyTree(fs, `${gate}/qti`, `${dir}/qti`)
			yield* copied(`${gate}/grizzle.config.ts`, `${dir}/grizzle.config.ts`)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const history = yield* fs.readFileString(`${checkoutRoot}/test/fixtures/apply/history.json`)
			const adminSource = `export const admin = { format: "grizzle.admin", version: 4, root: "${applyRoot}", internals: "__grizzle__${applyRoot}", position: 0, history: ${history} }\n`
			yield* fs.makeDirectory(`${dir}/admin`)
			yield* fs.writeFileString(`${dir}/admin/${applyRoot}.ts`, adminSource)
			yield* fs.makeDirectory(`${dir}/reports/${applyRoot}`, { recursive: true })
			yield* fs.writeFileString(
				`${dir}/reports/${applyRoot}/build.json`,
				`${textOf({
					admin: sha256(new TextEncoder().encode(adminSource)).toHex(),
					bundle: Str.repeat(64)("0"),
					clients: [],
					documents: [],
					engine: Str.repeat(64)("0"),
					format: "grizzle.build",
					modules: [],
					publications: { kind: "none" },
					root: applyRoot,
					version: 1
				})}\n`
			)
			const folders = `${dir}/migrations/${applyRoot}`
			yield* fs.makeDirectory(`${folders}/1_init`, { recursive: true })
			const sqlDir = `${checkoutRoot}/test/fixtures/apply/a/sql`
			for (const file of yield* fs.readDirectory(sqlDir)) {
				yield* copied(`${sqlDir}/${file}`, `${folders}/1_init/${file}`)
			}
			yield* copied(
				`${checkoutRoot}/test/fixtures/apply/a/snapshot.json`,
				`${folders}/1_init/snapshot.json`
			)

			const q = (sql: string) => rows(member, database, sql)
			const runMigrate = (lockWaitSeconds: number) =>
				grizzle(
					checkoutRoot,
					dir,
					["migrate", "grizzle.config.ts", "--lock-wait", String(lockWaitSeconds)],
					member,
					database,
					asSuperuser
				)

			const fresh = yield* runMigrate(2)
			assert.equal(fresh.status, 0, `fresh install: ${Arr.join(fresh.lines, "; ")}`)

			yield* q(
				`INSERT INTO "TimebackStored"."MediaFile" ("mediaDigest", "extension") VALUES (decode(repeat('11', 32), 'hex'), 'png'), (decode(repeat('22', 32), 'hex'), 'svg'), (decode(repeat('33', 32), 'hex'), 'jpg')`
			)
			const mediaBefore = yield* tableSnapshot(
				member,
				database,
				`"TimebackStored"."MediaFile"`,
				`encode(t."mediaDigest", 'hex')`
			)
			assert.equal(mediaBefore.rows.length, 3, "populated 3 MediaFile rows")

			yield* fs.makeDirectory(`${folders}/2_b`, { recursive: true })
			yield* copied(
				`${checkoutRoot}/test/fixtures/apply/b/snapshot.json`,
				`${folders}/2_b/snapshot.json`
			)
			yield* fs.writeFileString(
				`${folders}/2_b/001.sql`,
				`CREATE TABLE "TimebackStored"."RollbackProbe" (id int4 PRIMARY KEY);\nUPDATE "TimebackStored"."MediaFile" SET "extension" = 'corrupted' WHERE "extension" = 'png';\n`
			)
			yield* fs.writeFileString(`${folders}/2_b/002.sql`, "SELECT 1 / 0;\n")

			const historyBusy = yield* lockHolding(
				member,
				database,
				`LOCK TABLE ${applyInternals}.generation IN SHARE ROW EXCLUSIVE MODE`
			).pipe(Effect.andThen(runMigrate(1)), Effect.scoped)
			assert.ok(
				historyBusy.status === 1 && Arr.some(historyBusy.lines, Str.includes("GZ0916")),
				`contended history lock exits 1 with GZ0916: ${String(historyBusy.status)} ${Arr.join(historyBusy.lines, "; ")}`
			)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${applyInternals}.generation`),
				["1"],
				"history Busy leaves generation count at 1"
			)

			yield* fs.writeFileString(
				`${folders}/2_b/001.sql`,
				`LOCK TABLE "TimebackStored"."MediaFile" IN ACCESS EXCLUSIVE MODE;\n`
			)
			yield* fs.remove(`${folders}/2_b/002.sql`)
			const ddlBusy = yield* lockHolding(
				member,
				database,
				`LOCK TABLE "TimebackStored"."MediaFile" IN ACCESS SHARE MODE`
			).pipe(Effect.andThen(runMigrate(1)), Effect.scoped)
			assert.ok(
				ddlBusy.status === 1 && Arr.some(ddlBusy.lines, Str.includes("GZ0916")),
				`DDL lock timeout behind reader exits 1 with GZ0916: ${String(ddlBusy.status)} ${Arr.join(ddlBusy.lines, "; ")}`
			)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${applyInternals}.generation`),
				["1"],
				"DDL Busy leaves generation count at 1"
			)

			yield* fs.writeFileString(
				`${folders}/2_b/001.sql`,
				`CREATE TABLE "TimebackStored"."RollbackProbe" (id int4 PRIMARY KEY);\nUPDATE "TimebackStored"."MediaFile" SET "extension" = 'corrupted' WHERE "extension" = 'png';\n`
			)
			yield* fs.writeFileString(`${folders}/2_b/002.sql`, "SELECT 1 / 0;\n")
			const faulted = yield* runMigrate(2)
			assert.ok(
				faulted.status === 70 &&
					Arr.some(faulted.lines, (l) => Str.includes("GZ0922")(l) && Str.includes("22012")(l)),
				`mid-migration fault exits 70 with GZ0922/22012: ${String(faulted.status)} ${Arr.join(faulted.lines, "; ")}`
			)
			const probeAfterFault = yield* q(
				`SELECT count(*) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = 'TimebackStored' AND c.relname = 'RollbackProbe'`
			)
			assert.deepEqual(probeAfterFault, ["0"], "fault rolls back 001.sql DDL atomically")
			assert.deepEqual(
				yield* tableSnapshot(
					member,
					database,
					`"TimebackStored"."MediaFile"`,
					`encode(t."mediaDigest", 'hex')`
				),
				mediaBefore,
				"fault rolls back 001.sql populated MediaFile UPDATE atomically"
			)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${applyInternals}.generation`),
				["1"],
				"fault leaves generation count at 1"
			)

			yield* fs.remove(`${folders}/2_b/002.sql`)
			yield* fs.writeFileString(
				`${folders}/2_b/001.sql`,
				`CREATE TABLE "TimebackStored"."RollbackProbe" (id int4 PRIMARY KEY);\n`
			)
			const retried = yield* runMigrate(2)
			assert.equal(retried.status, 0, `clean retry succeeds: ${Arr.join(retried.lines, "; ")}`)
			assert.deepEqual(
				yield* q(`SELECT count(*) FROM ${applyInternals}.generation`),
				["2"],
				"clean retry advances generation count to 2"
			)
			assert.deepEqual(
				yield* tableSnapshot(
					member,
					database,
					`"TimebackStored"."MediaFile"`,
					`encode(t."mediaDigest", 'hex')`
				),
				mediaBefore,
				"clean retry preserves all populated MediaFile rows byte-identically"
			)
		})
	)

/**
 * Full populated Next->Next lifecycle: table addition + FK + index, AlterLoginLimit, CheckLaw + --step atomic
 * rollback/retry, unauthorized/dependency-blocked/authorized --drop, GZ0090 refusals, Busy lock contention, and SQL
 * fault rollback/retry on PG19.
 */
export const populatedUpgradeLifecyclePreservesSchemaDataAndRefusals = property.exhaust(
	finite(() => "populated Shop database upgraded across Gen 0..Gen 5 on PostgreSQL 19"),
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
						yield* fullLifecycleSequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, shopRoot))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Migrate.Draft, Lower.LawCheck, and apply.ts populated Next->Next upgrade invariants"
		},
		box: "populated Shop database upgraded across table addition, AlterLoginLimit, CheckLaw violation rollback/retry, --drop, GZ0090 refusals, Busy contention and SQL fault rollback/retry",
		kept: [],
		kills: []
	}
)

/**
 * Populated migration failure atomicity and lock-wait enforcement (`GZ0916` / `GZ0922`) over committed fixtures, with
 * directly judgeable `packages/cli/src/apply.ts` mutation kills.
 */
export const populatedMigrationRollsBackAtomicallyAndEnforcesLockWait = property.exhaust(
	finite(
		() =>
			"populated TimebackStored.MediaFile under lock contention, SQL fault rollback and clean retry"
	),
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
						yield* applyAtomicitySequence(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, applyRoot))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "apply.ts READ COMMITTED transaction atomicity and bounded lock-wait retry contract"
		},
		box: "populated TimebackStored.MediaFile across history lock Busy, reader-contended DDL lock timeout Busy, mid-folder SQL fault rollback, and clean retry",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\tconst beginStep = utilityStep("beginning the migration", "BEGIN ISOLATION LEVEL READ COMMITTED")',
				replacement: '\t\tconst beginStep = utilityStep("beginning the migration", "SELECT 1")',
				why: "Removing BEGIN lets 001.sql DDL and populated-row UPDATE autocommit before 002.sql faults, breaking atomic rollback."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\t\tif (failure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable) {',
				replacement: "\t\tif (false) {",
				why: "History-lock contention (55P03) fails as raw GZ0922 DatabaseFault instead of retrying and reporting GZ0916 Busy."
			},
			{
				file: "packages/cli/src/apply.ts",
				original:
					'\tfailure.tag === "Server" && failure.code.tag === SqlStateCode.LockNotAvailable',
				replacement: "\tfalse",
				why: "DDL lock_timeout (55P03) behind a concurrent reader fails as raw GZ0922 instead of retrying cleanly and reporting GZ0916 Busy."
			}
		]
	}
)
