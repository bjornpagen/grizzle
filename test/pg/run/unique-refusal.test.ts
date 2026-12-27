/**
 * A unique index's violation is a write's refusal, named, on PostgreSQL 19, over lower-qti's hierarchy golden
 * (compiler/test/lower/golden/hierarchy: Outline, Blueprint's outline tree, whose slots' partial unique index
 * Outline__Outline_tree__key holds no two siblings at one position). Over generated outline trees and collision
 * batches (single or multiple stored-slot collisions, mixed batches containing both colliding and valid siblings, and
 * intra-batch slot collisions), every violating row is Refused for "unique constraint Standards.Outline_tree" with its
 * exact confirmed violating keys, never an unclassified fault, and the refused call leaves every row and column
 * (including `children`) of `"Standards"."Outline"` byte-identical.
 *
 * @unit the runtime's refusal of a write (packages/run/src/run.ts) against the generated module's refusals, which
 *   name every unique index of the relations a write inserts into (Check.Catalogue.uniqueIndexesOf)
 * @scope one worker-scoped database clone of the test cluster reset via rowsEmptied (Outline + bookkeeping tables)
 *   between cases, connected over TLS with password authentication as the hierarchy golden's loader login. Carried
 *   state between cases: dead tuples and planner statistics on `"Standards"."Outline"`, pooled connections with their
 *   prepared statements, and the runtime's in-process `Known` session (whose `binding_lease` row is cleared on reset
 *   and not re-registered by `withLeasedFacts`). No assertion in this file reads `binding_lease`, planner statistics,
 *   or prepared-statement caches; assertions inspect only `"Standards"."Outline"` live rows and refusal payloads.
 */
import { Deadline, NodeDb, principal, type QueryDb, write } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { aimed, boolean, element, type Gen, int, parents, subset } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Context,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Redacted,
	String as Str
} from "effect"
import * as Pg from "pg"
import { loadOutline, standards_loader_app } from "#lower-golden/hierarchy/standards.schema.g.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the hierarchy golden installed and its loader login made callable.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the hierarchy golden
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const ddlFile = new URL(
	"../../../compiler/test/lower/golden/hierarchy/standards.ddl.sql",
	import.meta.url
).pathname

/** The golden's DDL, each role created once per cluster, the installation ready under the loader login's contract. */
const installSql = (ddl: string): string => {
	const roles = Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)
	const contract = `decode('${standards_loader_app.contractId}', 'hex')`
	return `${roles}
INSERT INTO "__grizzle__Standards".installation VALUES (true, 'Off', ROW('ready', '{}', '{}')::"__grizzle__Standards".installation_lifecycle, 2);
INSERT INTO "__grizzle__Standards".contract VALUES (${contract});
INSERT INTO "__grizzle__Standards".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__Standards".contract_member VALUES (${contract}, '${standards_loader_app.name}', ${contract});
INSERT INTO "__grizzle__Standards".cache_probe VALUES (true, 0);
ALTER ROLE "${standards_loader_app.name}" PASSWORD 'loader';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "hierarchy-unique-refusal-explore",
	content:
		"compiler/test/lower/golden/hierarchy/standards.ddl.sql, its loader login's contract accepted",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const ddl = yield* Effect.orDie(fs.readFileString(ddlFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(installSql(ddl))),
				() => Effect.promise(() => client.end())
			)
		})
})

interface UniqueRefusalSession {
	readonly admin: Pg.Client
	readonly services: Context.Context<QueryDb<typeof standards_loader_app.name>>
}

const resetSql = Arr.join(
	rowsEmptied([
		'"Standards"."Outline"',
		'"__grizzle__Standards".plan_verdict',
		'"__grizzle__Standards".binding_lease'
	]),
	";\n"
)

const sessionKey = `test/pg/run/unique-refusal.test.ts#session ${installed.key}`

/**
 * One clone of `installed`, one superuser connection, and one TLS + password `NodeDb.layer` per worker: each case
 * takes exclusive use of the worker's clone and empties `"Standards"."Outline"` and grizzle bookkeeping tables via
 * `rowsEmptied` before running.
 */
const workerSession: DatabaseNeed<UniqueRefusalSession> = {
	key: sessionKey,
	template: installed,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* installed.open
			const clone = yield* opened.clone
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
			const services = yield* Layer.build(
				NodeDb.layer({
					login: standards_loader_app,
					reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
					credential: {
						tag: "Password",
						secret: () => Effect.succeed(Redacted.make("loader"))
					},
					host: { tag: "LongLived" },
					deploymentId: "d_unique_refusal"
				})
			)
			const reset = Effect.tryPromise({
				try: () => admin.query(resetSql),
				catch: (cause) =>
					NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
			}).pipe(
				Effect.onError(() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))),
				Effect.asVoid
			)
			return { session: { admin, services }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

/** Deterministic full-table snapshot of every row and column (including `children`) of `"Standards"."Outline"`. */
const snapshotOutline = (admin: Pg.Client) =>
	Effect.promise(() =>
		admin
			.query(
				`SELECT "release"::text, "framework"::text, "start"::text, "parent"::text, "at"::text, "end"::text, "children"::text, "standard"::text
				 FROM "Standards"."Outline"
				 ORDER BY "release", "framework", "start"`
			)
			.then((r) => JSON.stringify(r.rows))
	)

const within = Deadline.within(Duration.seconds(20))

const uuidOf = (n: number): string => `00000000-0000-4000-8000-${Str.padStart(12, "0")(String(n))}`

interface OutlineRow {
	readonly at: bigint
	readonly end: bigint
	readonly framework: string
	readonly parent: bigint
	readonly release: "v1.17.0"
	readonly standard: string
	readonly start: bigint
}

type CollisionMode = "stored" | "mixedBatch" | "intraBatch"

type RefusalSituation =
	| "collides with stored sibling"
	| "mixed batch with valid sibling"
	| "intra-batch sibling collision"
	| "multi-level collision (parent > 0)"
	| "multiple colliding rows in one batch"

interface CollisionCase {
	readonly frameworkNum: number
	readonly treeParents: ReadonlyArray<number>
	readonly mode: CollisionMode
	readonly victimStarts: ReadonlyArray<number>
	readonly appendParent: number
	readonly includeReplay: boolean
}

const allModes = element(["stored", "mixedBatch", "intraBatch"] as const)

const collisionCaseOf =
	(
		treeGen: Gen<ReadonlyArray<number>>,
		modeGen: Gen<CollisionMode>,
		minVictims: number
	): Gen<CollisionCase> =>
	(source) => {
		const frameworkNum = source.draw(int(1, 9_999))
		const treeParents = source.draw(treeGen)
		const nodeCount = treeParents.length + 1
		const nonRoots = Array.from({ length: nodeCount - 1 }, (_, i) => i + 1)
		const maxVictims = Math.min(3, nonRoots.length)
		const low = Math.min(minVictims, maxVictims)
		const victimStarts = source.draw(subset(nonRoots, { min: low, max: maxVictims }))
		return {
			frameworkNum,
			treeParents,
			mode: source.draw(modeGen),
			victimStarts,
			appendParent: source.draw(int(0, nodeCount - 1)),
			includeReplay: source.draw(boolean)
		}
	}

const collisionSpace = aimed<CollisionCase, RefusalSituation>(
	collisionCaseOf(parents({ min: 2, max: 7 }), allModes, 1),
	{
		"collides with stored sibling": collisionCaseOf(
			parents({ min: 2, max: 6 }),
			element(["stored"] as const),
			1
		),
		"mixed batch with valid sibling": collisionCaseOf(
			parents({ min: 2, max: 6 }),
			element(["mixedBatch"] as const),
			1
		),
		"intra-batch sibling collision": collisionCaseOf(
			parents({ min: 2, max: 6 }),
			element(["intraBatch"] as const),
			1
		),
		"multi-level collision (parent > 0)": (source) => {
			const rest = source.draw(parents({ min: 3, max: 6 }))
			const deepTree = [0, 1, ...Arr.drop(rest, 2)]
			return {
				frameworkNum: source.draw(int(1, 9_999)),
				treeParents: deepTree,
				mode: "stored",
				victimStarts: [2],
				appendParent: 1,
				includeReplay: source.draw(boolean)
			}
		},
		"multiple colliding rows in one batch": collisionCaseOf(
			parents({ min: 3, max: 7 }),
			element(["stored", "mixedBatch"] as const),
			2
		)
	}
)

const buildTree = (
	framework: string,
	treeParents: ReadonlyArray<number>
): {
	readonly rows: ReadonlyArray<OutlineRow>
	readonly childCounts: ReadonlyArray<number>
} => {
	const nodeCount = treeParents.length + 1
	const childCounts = Array.from({ length: nodeCount }, () => 0)
	const rows: Array<OutlineRow> = [
		{
			at: 0n,
			end: BigInt(nodeCount),
			framework,
			parent: 0n,
			release: "v1.17.0",
			standard: framework,
			start: 0n
		}
	]
	for (let i = 0; i < treeParents.length; i += 1) {
		const parentIdx = treeParents[i] ?? 0
		const slot = childCounts[parentIdx] ?? 0
		childCounts[parentIdx] = slot + 1
		const nodeStart = i + 1
		rows.push({
			at: BigInt(slot),
			end: BigInt(nodeStart + 1),
			framework,
			parent: BigInt(parentIdx),
			release: "v1.17.0",
			standard: uuidOf(100_000 + nodeStart),
			start: BigInt(nodeStart)
		})
	}
	return { rows, childCounts }
}

const who = principal(standards_loader_app.roles.standardsLoader, {})

export const aSiblingAtAStoredSiblingsPositionIsRefusedByItsUniqueIndex = property.explore(
	collisionSpace,
	{
		needs: { session: workerSession },
		check:
			({ session }, c: Case<RefusalSituation>) =>
			(sample: CollisionCase) =>
				Effect.gen(function* () {
					const { admin, services } = yield* session
					const framework = uuidOf(sample.frameworkNum)
					const { rows: initialRows, childCounts } = buildTree(framework, sample.treeParents)
					const nextFreeStart = 10
					const appendAt = BigInt(childCounts[sample.appendParent] ?? 0)

					const scenario = Effect.gen(function* () {
						yield* write(loadOutline, { outlineRows: initialRows }, who).pipe(within)
						yield* write(loadOutline, { outlineRows: initialRows }, who).pipe(within)

						const batch: Array<OutlineRow> = []
						const expectedViolatingStarts: Array<bigint> = []
						let cursorStart = nextFreeStart
						let stdCursor = 200_000

						if (sample.includeReplay && initialRows[1] !== undefined) {
							batch.push(initialRows[1])
						}

						if (sample.mode === "intraBatch") {
							const firstStart = BigInt(cursorStart)
							const secondStart = BigInt(cursorStart + 1)
							batch.push(
								{
									at: appendAt,
									end: firstStart + 1n,
									framework,
									parent: BigInt(sample.appendParent),
									release: "v1.17.0",
									standard: uuidOf(stdCursor),
									start: firstStart
								},
								{
									at: appendAt,
									end: secondStart + 1n,
									framework,
									parent: BigInt(sample.appendParent),
									release: "v1.17.0",
									standard: uuidOf(stdCursor + 1),
									start: secondStart
								}
							)
							expectedViolatingStarts.push(secondStart)
							cursorStart += 2
							stdCursor += 2
						} else {
							if (sample.mode === "mixedBatch") {
								const validStart = BigInt(cursorStart)
								batch.push({
									at: appendAt,
									end: validStart + 1n,
									framework,
									parent: BigInt(sample.appendParent),
									release: "v1.17.0",
									standard: uuidOf(stdCursor),
									start: validStart
								})
								cursorStart += 1
								stdCursor += 1
							}
							for (const victimIdx of sample.victimStarts) {
								const victim = initialRows[victimIdx]
								if (victim === undefined) {
									continue
								}
								const badStart = BigInt(cursorStart)
								batch.push({
									at: victim.at,
									end: badStart + 1n,
									framework,
									parent: victim.parent,
									release: "v1.17.0",
									standard: uuidOf(stdCursor),
									start: badStart
								})
								expectedViolatingStarts.push(badStart)
								cursorStart += 1
								stdCursor += 1
							}
						}

						const beforeRefusal = yield* snapshotOutline(admin)
						const e = yield* Effect.flip(
							write(loadOutline, { outlineRows: batch }, who).pipe(within)
						)
						assert.equal(e._tag, "Refused", "refused as a refusal of the program, never a fault")
						if (e._tag !== "Refused") {
							return
						}
						assert.equal(
							e.constraint,
							"unique constraint Standards.Outline_tree",
							"by the slots' unique index"
						)
						assert.equal(e.violating.tag, "Confirmed", "its violating rows are confirmed")
						if (e.violating.tag === "Confirmed") {
							const expectedKeys = Arr.map(expectedViolatingStarts, (start) => ({
								framework,
								release: "v1.17.0" as const,
								start
							}))
							assert.deepEqual<
								ReadonlyArray<{
									readonly framework: string
									readonly release: "v1.17.0"
									readonly start: bigint
								}>
							>(
								Arr.map(e.violating.rows, (r) => r.key),
								expectedKeys,
								"confirmed violating rows match the exact colliding keys and exclude valid rows"
							)
						}
						const afterRefusal = yield* snapshotOutline(admin)
						assert.equal(
							afterRefusal,
							beforeRefusal,
							`refused ${sample.mode} write leaves every row and column (including children) of Standards.Outline byte-identical`
						)

						const freshValidStart = BigInt(cursorStart + 5)
						yield* write(
							loadOutline,
							{
								outlineRows: [
									{
										at: appendAt,
										end: freshValidStart + 1n,
										framework,
										parent: BigInt(sample.appendParent),
										release: "v1.17.0",
										standard: uuidOf(stdCursor + 5),
										start: freshValidStart
									}
								]
							},
							who
						).pipe(within)

						if (sample.mode === "stored") {
							c.note("collides with stored sibling")
						} else if (sample.mode === "mixedBatch") {
							c.note("mixed batch with valid sibling")
						} else {
							c.note("intra-batch sibling collision")
						}
						if (
							sample.mode !== "intraBatch" &&
							Arr.some(sample.victimStarts, (idx) => (initialRows[idx]?.parent ?? 0n) > 0n)
						) {
							c.note("multi-level collision (parent > 0)")
						}
						if (expectedViolatingStarts.length >= 2) {
							c.note("multiple colliding rows in one batch")
						}
					})
					yield* Effect.provide(scenario, services)
				}),
		oracle: {
			kind: "specification",
			name: "Lower.Program.refusalsOf: every unique index an insert can meet is a refusal of the write, 23505 under its name, writing nothing"
		},
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/hierarchy/standards.schema.g.ts",
				original: 'sqlstate: "23505", constraint: "Outline__Outline_tree__key"',
				replacement: 'sqlstate: "23505", constraint: "Outline__Outline_tree__slots"',
				why: "A unique index the refusal table misnames: its violation reaches the caller as an unclassified fault."
			}
		]
	}
)
