/**
 * A load's runner carries a loaded member's documents into the store as the installation's owner (adapter/load/run.ts):
 * openLoad + apply over Shelf (shelf.fixtures.ts), installed by its one migration, its load file the login's served
 * compile's. Each case loads a run of editions, every document's text its Document as shelf.facts.ts writes it, and checks the
 * outcome and the store: every document stored where none is refused; else the least refused at its ordinal with its
 * laws, every document before it stored and none from it on, whichever pass refused it (the host's binding, a guard over
 * the stages, a check of the writes); two editions of one book in one run, which the server's cut ends an apply
 * between, stored alike; and an apply whose backend is terminated while it waits on a lock the owner holds leaves the
 * store as it stood, and the same load on a new session then stores it; and a load of twice as many documents as the
 * process's processors binds them in a pool of child processes its first child's heap sizes within the unit's memory;
 * and a load whose ingest child is killed mid-bind fails at once with LoadIngestDied, the documents before it stored.
 *
 * The oracle is the store itself, read as the owner, against what each case's documents state; equality with the
 * served per-call path is apply.test.ts's.
 */
import { availableParallelism } from "node:os"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Effect, Fiber, FileSystem, Layer, Option, Result, String as Str } from "effect"
import { apply, LoadIngestDied, type LoadOutcome, LoadLost, openLoad } from "#adapter/load/run.ts"
import { Db } from "#adapter/public/db.ts"
import { loadFile, type ServedLoad } from "#compiler/plan/load.ts"
import { loadPath, loadStem } from "#compiler/plan/migrate.ts"
import { openLoad as openDeployedLoad } from "#cli/load.ts"
import { defineConfig } from "#index.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { pgCluster } from "#test/support/env.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { cliOver, configName, connectionOf, ownerOn, workspace } from "#test/support/pg/cli/support.ts"
import { placedIn, prefixBytesOf, walkSpaceOf } from "#test/support/pg/migrate-env/role-space.ts"
import { loadForm } from "#adapter/load/bind.ts"
import { loadPlans, type PlanNode, scannedOf, sessional } from "#test/support/load/explain.ts"
import { clockOf, tablesOf } from "#test/pg/load/apply.fixtures.ts"
import { dyingBook, dyingFactsModule } from "#test/pg/load/shelf-dying.facts.ts"
import { shelfFactsModule, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { type Document, longestBody } from "#test/pg/load/shelf.documents.ts"
import { shelfAt, shelfTemplate, shelvingOf } from "#test/pg/load/shelf.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import { migrationConnection } from "#test/support/pg/migrate/support.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { ownerCredentials } from "#test/support/substrate/session.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Situation =
	| "every document stored"
	| "refused by the host's binding"
	| "refused by a guard over the stages"
	| "refused by a check of the writes"
	| "two editions of one book in one load"
	| "refused by a law no document breaks alone"
	| "refused by its role's precheck"
	| "refused by a key an earlier document holds"
	| "refused by a sealed unit an earlier document of its apply founded"
	| "refused by its write's deferred key before a stored derivation's law"
	| "an apply terminated mid-write, then loaded again"
	| "twice as many documents as the process's processors"
	| "a child of the ingest killed mid-bind"

/** An edition of `book`, `n`th, of `text`, of `kind`. */
const edition = (
	book: number,
	n: number,
	kind: Document["kind"] = "edition",
	text: number = book
): Document => ({
	book,
	n,
	text,
	pages: 2,
	states: [],
	sources: [],
	kind
})

/**
 * The text of a book's `n`th edition in the long load: one text an edition, so no book's editions of one text pass
 * Shelf's Few_uses, each text's body (ten times it) within Short_bodies.
 */
const textOfEdition = (n: number): number => 5 + (n % Math.floor(longestBody / 10 - 5))

/** Each case: its documents, the least refused one where one is, and what it reaches. */
interface RunCase {
	readonly situation: Situation
	readonly documents: ReadonlyArray<Document>
	readonly refused: Option.Option<number>
}

const cases: readonly [RunCase, ...Array<RunCase>] = [
	{
		situation: "every document stored",
		documents: [edition(1, 0), edition(2, 0), edition(3, 0)],
		refused: Option.none()
	},
	{
		situation: "refused by the host's binding",
		documents: [edition(1, 0), edition(2, 0), { ...edition(3, 0), n: -1 }, edition(4, 0)],
		refused: Option.some(2)
	},
	{
		situation: "refused by a guard over the stages",
		documents: [edition(1, 0), edition(2, 0, "negative words"), edition(3, 0)],
		refused: Option.some(1)
	},
	{
		situation: "refused by a check of the writes",
		documents: [edition(1, 0), edition(2, 0), edition(3, 0, "long body"), edition(4, 0)],
		refused: Option.some(2)
	},
	{
		situation: "two editions of one book in one load",
		documents: [edition(1, 0), edition(1, 1, "edition", 3), edition(2, 0), edition(1, 2, "edition", 4)],
		refused: Option.none()
	},
	{
		situation: "refused by its role's precheck",
		documents: [edition(1, 0), edition(2, 0), edition(5, 0), edition(3, 0)],
		refused: Option.some(2)
	},
	{
		situation: "refused by a key an earlier document holds",
		documents: [edition(1, 0), edition(2, 0, "text restated", 1), edition(3, 0)],
		refused: Option.some(1)
	},
	{
		situation: "refused by a sealed unit an earlier document of its apply founded",
		documents: [edition(1, 0), edition(2, 0), edition(3, 0, "text extended", 2), edition(4, 0)],
		refused: Option.some(2)
	},
	{
		situation: "refused by its write's deferred key before a stored derivation's law",
		documents: [
			edition(1, 0, "edition", 1),
			edition(1, 1, "edition", 1),
			edition(2, 0, "edition", 1),
			edition(2, 1, "edition", 1),
			edition(2, 2, "unedited send", 1)
		],
		refused: Option.some(4)
	},
	{
		situation: "refused by a law no document breaks alone",
		documents: [edition(1, 0), edition(1, 1), edition(2, 0), edition(1, 2), edition(3, 0)],
		refused: Option.some(3)
	},
	{
		situation: "an apply terminated mid-write, then loaded again",
		documents: [edition(1, 0), edition(2, 0)],
		refused: Option.none()
	},
	{
		situation: "twice as many documents as the process's processors",
		documents: Arr.makeBy(2 * availableParallelism(), (i) =>
			edition(1 + (i % 4), Math.floor(i / 4), "edition", textOfEdition(Math.floor(i / 4)))
		),
		refused: Option.none()
	},
	{
		situation: "a child of the ingest killed mid-bind",
		documents: [edition(1, 0), edition(2, 0), edition(dyingBook, 0), edition(3, 0)],
		refused: Option.none()
	}
]

/** The box: each situation of the runner once. */
const runCaseGen: Gen<RunCase> = element(cases)

/** The editions the store holds, each `book/n`, sorted. */
const editionsOf = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the store's reader" })
		const names = namesOf(installed)
		const shelf = shelfAt(installed.declared)
		const rows = yield* owner.values(
			`SELECT ${names.column(shelf.Edition, "book")}::text || '/' || ${names.column(shelf.Edition, "n")}::text FROM ${names.table(shelf.Edition)} ORDER BY 1`,
			[]
		)
		return Arr.map(rows, (r) => String(r[0]))
	})

/** The editions `documents` state, each `book/n`, sorted: what a load of them stores. */
const stated = (documents: ReadonlyArray<Document>): ReadonlyArray<string> =>
	Arr.sort(
		Arr.dedupe(Arr.map(documents, (d) => `${d.book}/${d.n}`)),
		(a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
	)

/** A load of `documents` on a new owner's session of `installed`, each read by the facts module `facts`. */
const loaded = (load: ServedLoad, documents: ReadonlyArray<Document>, facts: string) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const session = yield* openLoad(migrationConnection(s, ownerCredentials(s.cluster)))
		return yield* apply(
			session,
			load,
			{ facts, documents: Arr.map(documents, textOfDocument) },
			{}
		)
	}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))

export const aLoadStoresEveryDocumentBeforeItsLeastRefusedOneAndNoneFromIt = property.exhaust(
	finite(runCaseGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "each way a load ends, once: every document stored; refused by the host, a guard, a check, a key; the server's cut; a lost apply",
		situations: [
			"every document stored",
			"refused by the host's binding",
			"refused by a guard over the stages",
			"refused by a check of the writes",
			"two editions of one book in one load",
			"refused by a law no document breaks alone",
			"refused by its role's precheck",
			"refused by a key an earlier document holds",
			"refused by a sealed unit an earlier document of its apply founded",
			"refused by its write's deferred key before a stored derivation's law",
			"an apply terminated mid-write, then loaded again",
			"twice as many documents as the process's processors",
			"a child of the ingest killed mid-bind"
		] satisfies ReadonlyArray<Situation>,
		check:
			({ shelf }, c: Case<Situation>) =>
			(run: RunCase) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							const s = yield* Substrate
							const installed = side.value
							const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
							yield* owner.query(shelvingOf(installed), [])
							const login = shelfAt(installed.declared).login
							const loads = yield* servedLoadsOf(installed, login, login.workload)
							const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							c.note(run.situation)
							if (run.situation === "an apply terminated mid-write, then loaded again") {
								const from = yield* clockOf(owner)
								const before = yield* tablesOf(owner, [from, from])
								const blocker = yield* s.session({ ...ownerSession(), label: "the blocker" })
								const names = namesOf(installed)
								const shelf = shelfAt(installed.declared)
								yield* blocker.begin
								yield* blocker.query(
									`INSERT INTO ${names.table(shelf.Book)} (${names.column(shelf.Book, "book")}, ${names.column(shelf.Book, "ordinal")}) VALUES (1, 0)`,
									[]
								)
								const flight = yield* loaded(load, run.documents, shelfFactsModule).pipe(
									Effect.result,
									Effect.forkChild
								)
								yield* terminateWaiter(s.admin)
								const ended = yield* Fiber.join(flight)
								yield* blocker.rollback
								assert.ok(
									ended._tag === "Failure" && ended.failure instanceof LoadLost,
									"an apply whose backend is terminated is lost"
								)
								const after = yield* tablesOf(owner, [from, from])
								assert.deepEqual(after, before, "a lost apply leaves the store as it stood")
							}
							if (run.situation === "a child of the ingest killed mid-bind") {
								const ended = yield* loaded(load, run.documents, dyingFactsModule).pipe(Effect.result)
								assert.ok(
									ended._tag === "Failure" && ended.failure instanceof LoadIngestDied,
									"a load whose ingest child is killed fails with LoadIngestDied"
								)
								const died = ended.failure
								assert.deepEqual(died.exit, { kind: "signal", signal: "SIGKILL" }, "the signal that ended the child")
								const stored = yield* editionsOf(installed)
								assert.deepEqual(
									[...stored],
									[...stated(Arr.take(run.documents, died.applied))],
									"the documents before the ones the child bound stored, none from them on"
								)
								return
							}
							const outcome: LoadOutcome = yield* loaded(load, run.documents, shelfFactsModule)
							const stored = yield* editionsOf(installed)
							Option.match(run.refused, {
								onNone: () => {
									assert.deepEqual(outcome, { kind: "applied", documents: run.documents.length })
									assert.deepEqual([...stored], [...stated(run.documents)], "every edition stored")
								},
								onSome: (k) => {
									assert.ok(outcome.kind === "refused", "the load refuses a document")
									assert.equal(outcome.kind === "refused" ? outcome.document : -1, k, "the least refused")
									if (run.situation === "refused by its role's precheck") {
										assert.deepEqual(
											outcome.kind === "refused" && outcome.refusal._tag === "OutsideWorld"
												? outcome.refusal.relation
												: undefined,
											"ShelvedEdition",
											"an unshelved book's edition refused by its entry's precheck, as the served write refuses it"
										)
									}
									if (run.situation === "refused by a sealed unit an earlier document of its apply founded") {
										assert.deepEqual(
											outcome.kind === "refused" ? outcome.refusal._tag : undefined,
											"InvariantRejected",
											"a line added to a text an earlier document of the apply founded refused by the sealed Texts, as its own call, another transaction, meets it"
										)
									}
									if (run.situation === "refused by its write's deferred key before a stored derivation's law") {
										assert.deepEqual(
											outcome.kind === "refused" &&
												outcome.refusal._tag === "InvariantRejected" &&
												"laws" in outcome.refusal.refused
												? [...Arr.map(outcome.refusal.refused.laws, (l) => Str.startsWith("__sent_in_edition_")(l.id))]
												: [],
											[true],
											"a send of an edition it does not state refused by its write's own deferred key (Sent in Edition), which its served call makes immediate before COMMIT fires Few_uses"
										)
									}
									if (run.situation === "refused by a key an earlier document holds") {
										assert.deepEqual(
											outcome.kind === "refused" && outcome.refusal._tag === "InvariantRejected"
												? outcome.refusal.witness
												: undefined,
											{ kind: "key", relation: "Text", values: { text: 1 } },
											"a text restated with another body refused by the sealed Texts' key, as its served call is, its replay entered as the login's session is"
										)
									}
									assert.deepEqual(
										[...stored],
										[...stated(Arr.take(run.documents, k))],
										"every document before the refused one stored, none from it on"
									)
								}
							})
						}),
						Substrate,
						side.substrate
					)
				).pipe(Effect.scoped, bounded),
		oracle: {
			kind: "specification",
			name: "the store read as the owner holds exactly the editions of the documents before the least refused one"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/ingest-pool.ts",
				original: "\t\t\t\tresume(new IngestDied({ exit, runs: this.#pending.size }).pipe(Effect.fail))",
				replacement: "\t\t\t\tvoid resume",
				why: "A child's exit that fails none of the runs it holds leaves the load waiting on an answer no child sends, for ever; the case's deadline ends it."
			},
			{
				file: "packages/engine/src/physical/ddl/startup.ts",
				original: "\trow_security: \"on\"",
				replacement: "\trow_security: \"off\"",
				why: "The replay ran under the owner's row security off, so a login statement over a table whose policies narrow it failed 42501 where its served call meets the key's 23000; the replay sets each startup setting a login's session holds apart from an owner's (loginStartupDifference)."
			},
			{
				file: "packages/engine/src/load/apply.ts",
				original: "): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [\n\t{ kind: \"commit\" },\n\t{ kind: \"call\", document: refused }",
				replacement: "): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [\n\t{ kind: \"call\", document: refused }",
				why: "A refused document's call inside its apply's transaction meets a sealed unit an earlier document of the apply founded as its own (the founder is the transaction's id), refuses nothing, and the load ends LoadDefect where the serial call refuses the line."
			},
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original: "const ending: ReadonlyArray<WireQuery> = [...immediateQueries(frame.immediate), oneShotStatement(call.immediate, [])]",
				replacement: "const ending: ReadonlyArray<WireQuery> = [oneShotStatement(call.immediate, [])]",
				why: "A replayed call that skips its write's own SET CONSTRAINTS fires the whole deferred queue in queue order at ALL IMMEDIATE, a stored derivation's upkeep before its deferred key: the send is refused by Few_uses where its served call meets Sent in Edition."
			}
		]
	}
)

/** The one backend of the database waiting on a lock, terminated once it waits. */
const terminateWaiter = (admin: PgConnection): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		while (true) {
			const waiting = yield* admin.queryValues(
				"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'",
				[]
			)
			const pid = Arr.head(waiting)
			if (Option.isSome(pid)) {
				yield* admin.queryValues("SELECT pg_catalog.pg_terminate_backend($1::int4)::text", [
					String(pid.value[0])
				])
				return
			}
			yield* Effect.sleep("2 millis")
		}
	})

/** The reads the reader issues, with no apply running and while one holds its locks: enough to time each side. */
const readerReads = 16

/** The wall time of each of `reads` runs of `read`, in milliseconds, in order. */
const timedReads = <E, R>(read: Effect.Effect<unknown, E, R>, reads: number) =>
	Effect.forEach(Arr.range(1, reads), () =>
		Effect.gen(function* () {
			const started = yield* Clock.currentTimeNanos
			yield* read
			const ended = yield* Clock.currentTimeNanos
			return Number(ended - started) / 1_000_000
		})
	)

/** The reader's one case. */
const readerCaseGen: Gen<"a reader reads while an apply holds its locks"> = element([
	"a reader reads while an apply holds its locks"
] as const)

/**
 * A served login's reads of a relation a load writes never wait on the load: an apply held open mid-write (its backend
 * waiting on a Book row the owner holds uncommitted, so the apply holds every lock it has taken), the login's Db reads
 * the editions of the book the apply writes, and no backend but the apply's waits on a lock while it holds them
 * (pg_stat_activity, the verdict); each read's wall time beside the same read's with no apply running is reported as
 * the case's evidence, no threshold.
 */
export const aServedReadNeverWaitsOnAnApplyHoldingItsLocks = property.exhaust(
	finite(readerCaseGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "one apply held open mid-write, and the login's reads of the relation it writes",
		situations: ["a reader reads while an apply holds its locks"],
		check:
			({ shelf }, c: Case<"a reader reads while an apply holds its locks">) =>
			(situation) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note(situation)
							const s = yield* Substrate
							const installed = side.value
							const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
							yield* owner.query(shelvingOf(installed), [])
							const shelf = shelfAt(installed.declared)
							const loads = yield* servedLoadsOf(installed, shelf.login, shelf.login.workload)
							const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							const served = yield* servedFixture(installed, shelf.login)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(served.login.roles.loader, {})
								const read = db.workload.editions.once({ facts: {}, params: { book: 1 } })
								const baseline = yield* timedReads(read, readerReads)
								const names = namesOf(installed)
								const blocker = yield* s.session({ ...ownerSession(), label: "the blocker" })
								yield* blocker.begin
								yield* blocker.query(
									`INSERT INTO ${names.table(shelf.Book)} (${names.column(shelf.Book, "book")}, ${names.column(shelf.Book, "ordinal")}) VALUES (1, 0)`,
									[]
								)
								const flight = yield* loaded(load, [edition(1, 0), edition(1, 1, "edition", 3)], shelfFactsModule).pipe(
									Effect.result,
									Effect.forkChild
								)
								const applying = yield* lockWaiter(s.admin)
								const reading = yield* timedReads(read, readerReads).pipe(Effect.forkChild)
								/** Every backend but the apply's that waited on a lock while the reads ran, polled until they end. */
								const others: Array<string> = []
								while (reading.pollUnsafe() === undefined && others.length === 0) {
									const waiting = yield* s.admin.queryValues(
										"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'",
										[]
									)
									others.push(...Arr.filter(Arr.map(waiting, (w) => String(w[0])), (pid) => pid !== applying))
									yield* Effect.sleep("2 millis")
								}
								const during = others.length === 0 ? yield* Fiber.join(reading) : []
								yield* Fiber.interrupt(reading)
								yield* blocker.rollback
								const ended = yield* Fiber.join(flight)
								assert.deepEqual(
									others,
									[],
									`while the apply holds its locks, no backend but the apply's waits on a lock; reads of editions(book 1), ms each: baseline ${Arr.join(Arr.map(baseline, (m) => m.toFixed(3)), " ")}; during ${Arr.join(Arr.map(during, (m) => m.toFixed(3)), " ")}`
								)
								assert.ok(ended._tag === "Success", "the apply stores its documents once the owner's row is gone")
							}).pipe(bounded, withLayer(served.layer))
						}),
						Substrate,
						side.substrate
					)
				).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's own report of who waits on a lock (pg_stat_activity), with the apply held mid-write"
		},
		kept: [],
		kills: []
	}
)

/** The one backend of the database waiting on a lock, once one waits: its pid. */
const lockWaiter = (admin: PgConnection): Effect.Effect<string, SqlError> =>
	Effect.gen(function* () {
		while (true) {
			const waiting = yield* admin.queryValues(
				"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'",
				[]
			)
			const pid = Arr.head(waiting)
			if (Option.isSome(pid)) {
				return String(pid.value[0])
			}
			yield* Effect.sleep("2 millis")
		}
	})

/** The prefixed case's one situation. */
const prefixedCaseGen: Gen<"a load under a role prefix replays its refused document as the login's installed role"> =
	element(["a load under a role prefix replays its refused document as the login's installed role"] as const)

/**
 * A load of an installation under a role prefix enters the roles the installation installed: Shelf generated and
 * migrated by grizzle's command line under a short prefix (test/support/pg/migrate-env/role-space.ts), its load file
 * the one `grizzle generate` wrote, the load opened as a deployment opens it (cli/load.ts openLoad, the configuration's
 * connection placed in the prefixed space), and its first document refused by its role's precheck (no book shelved), so
 * its replay enters the login's role and its world's as the installation named them (`<prefix>__<stem>`), and the
 * document is refused as its served call refuses it, OutsideWorld at ShelvedEdition, not by a role the cluster lacks.
 */
export const aLoadUnderARolePrefixEntersTheRolesItsInstallationInstalled = property.exhaust(finite(prefixedCaseGen), {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	box: "one installation under a short role prefix, generated and migrated by the command line, and a load of it",
	situations: ["a load under a role prefix replays its refused document as the login's installed role"],
	check:
		({ substrate }, c: Case<"a load under a role prefix replays its refused document as the login's installed role">) =>
		(situation) =>
			Effect.provideServiceEffect(
				Effect.gen(function* () {
					c.note(situation)
					const s = yield* Substrate
					const fs = yield* FileSystem.FileSystem
					const w = yield* walkSpaceOf({ kind: "prefixed", bytes: "short" }, "ldp")
					const shelf = shelfAt(w.schema)
					const dir = yield* workspace("loadprefix")
					const deployment = {
						rolePrefixBytes: prefixBytesOf(w),
						connection: Effect.succeed({
							...connectionOf(s.cluster, ownerOn(s.cluster, w.database)),
							...placedIn(w)
						})
					}
					const config = defineConfig({
						installations: () => Promise.resolve({ schemas: [shelf.schema], logins: [shelf.login] }),
						migrations: "migrations",
						planAdvice: "pinned",
						...deployment
					})
					const generated = yield* cliOver(dir, config, ["generate", configName])
					assert.equal(generated.code, 0, `grizzle generate: ${generated.stderr}`)
					const migrated = yield* cliOver(dir, config, ["migrate", configName])
					assert.equal(migrated.code, 0, `grizzle migrate: ${migrated.stderr}`)
					const text = yield* fs.readFileString(
						`${dir}/migrations/${w.schema}/${loadPath(loadStem(shelf.login.name, "load"))}`
					)
					const read = loadFile(trustedJson<unknown>(text))
					assert.ok(read.ok, "the load file grizzle generate wrote is a load file")
					const load = read.value
					const documents = [edition(1, 0), edition(2, 0)]
					const outcome = yield* Effect.gen(function* () {
						const session = yield* openDeployedLoad(deployment)
						return yield* apply(
							session,
							load,
							{ facts: shelfFactsModule, documents: Arr.map(documents, textOfDocument) },
							{}
						)
					}).pipe(Effect.scoped)
					assert.deepEqual(
						outcome.kind === "refused" && outcome.refusal._tag === "OutsideWorld"
							? { document: Number(outcome.document), relation: outcome.refusal.relation }
							: { document: -1, relation: `${outcome.kind}` },
						{ document: 0, relation: "ShelvedEdition" },
						"the first document, its book unshelved, refused by its role's precheck as the login's installed role meets it"
					)
					const uninstalled = yield* cliOver(dir, config, ["uninstall", configName])
					assert.equal(uninstalled.code, 0, `grizzle uninstall: ${uninstalled.stderr}`)
				}).pipe(Effect.scoped, withLayer(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)), bounded),
				Substrate,
				Effect.map(substrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "specification",
		name: "the served call's refusal of a document whose book is unshelved: OutsideWorld at ShelvedEdition"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/load/project.ts",
			original: '{ parameter: "role", value: param(1, types.text) }',
			replacement: '{ parameter: "role", value: lit.text("literal_role", types.text) }',
			why: "A replay that enters a role its load file names, not the one its installation installed, meets a role the cluster lacks under a prefix: the load fails (LoadFailed) where the served call refuses the document."
		}
	]
})

/** The warm case's one situation. */
const warmCaseGen: Gen<"a full-size apply after a one-document apply on the load's session"> = element([
	"a full-size apply after a one-document apply on the load's session"
] as const)

/** The settings that turn pg_stat_statements on in the case's database alone, plans counted (second-call.fixtures.ts). */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/** The documents of the full-size apply: editions of every shelved book, one text an edition (textOfEdition). */
const fullSize = 400

/** Every Nested Loop of a plan whose two sides scan session tables alone: a loop whose cost grows with both. */
const sessionLoopsOf = (node: PlanNode): ReadonlyArray<string> => [
	...(node["Node Type"] === "Nested Loop" &&
	(node.Plans ?? []).length === 2 &&
	Arr.every(node.Plans ?? [], (side) => {
		const scanned = scannedOf(side)
		return scanned.length > 0 && Arr.every(scanned, sessional)
	})
		? [Arr.join(Arr.map(node.Plans ?? [], (side) => Arr.join(scannedOf(side), "+")), " x ")]
		: []),
	...Arr.flatMap(node.Plans ?? [], sessionLoopsOf)
]

/**
 * A load whose installation pins no plan advice (ServedLoad `advise` absent, as an installation of a provider without
 * pg_plan_advice runs it) plans each statement once a session, and no plan of it loops over two session tables: Shelf
 * loaded on one owner's session, first an apply of one document, whose statements' generic plans the session keeps
 * (force_generic_plan, ownerStartupOptions), then a full-size apply, the database counting every statement's plans
 * (pg_stat_statements, track_planning on). The full-size apply plans no statement, and no session table's catalog row
 * changes; and the generic plan of every statement of the load file over its session tables as a session's first apply
 * finds them (a second owner's session making them as the load's does, EXPLAIN (GENERIC_PLAN)) holds no Nested Loop
 * whose two sides scan session tables alone: PostgreSQL plans a never-analysed table at ten pages at least
 * (tableam.c table_block_relation_estimate_size), which no load declares otherwise. Each statement's loops are
 * reported.
 */
export const aLoadPlansEachStatementOnceASessionAndLoopsOverNoTwoSessionTables = property.exhaust(
	finite(warmCaseGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "a one-document apply, then a full-size one, on one owner's session, every statement's plans counted",
		situations: ["a full-size apply after a one-document apply on the load's session"],
		check:
			({ shelf }, c: Case<"a full-size apply after a one-document apply on the load's session">) =>
			(situation) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note(situation)
							const s = yield* Substrate
							const installed = side.value
							const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
							yield* owner.query(shelvingOf(installed), [])
							const login = shelfAt(installed.declared).login
							const loads = yield* servedLoadsOf(installed, login, login.workload)
							const served = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							const load: ServedLoad = { ...served, advise: { kind: "absent" } }
							for (const setting of tracked) {
								yield* s.admin.query(`ALTER DATABASE ${quoteIdent(s.database)} SET ${setting}`, [])
							}
							const statistics = yield* openSession(s.cluster, {
								database: pgCluster.owner,
								credentials: s.owner,
								label: "statement statistics"
							})
							const planned = Effect.map(
								statistics.values(
									"SELECT s.queryid::text || ' ' || s.toplevel::text, s.plans::int8, pg_catalog.left(s.query, 160) FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
									[s.database]
								),
								(rows) =>
									new Map(
										Arr.map(rows, (row) => [String(row[0]), { plans: Number(row[1]), text: String(row[2]) }] as const)
									)
							)
							const catalog = Effect.map(
								s.admin.queryValues(
									"SELECT COALESCE(pg_catalog.string_agg(r.row, ';' ORDER BY r.row), '') FROM (SELECT c.relname || ':' || c.relfilenode::text || ':' || c.relpages::text || ':' || c.reltuples::text || ':' || c.xmin::text AS row FROM pg_catalog.pg_class AS c WHERE c.relpersistence = 't') AS r",
									[]
								),
								(rows) => String(rows[0]?.[0])
							)
							const outcomes = yield* Effect.gen(function* () {
								const session = yield* openLoad(migrationConnection(s, ownerCredentials(s.cluster)))
								const once = (documents: ReadonlyArray<Document>) =>
									apply(session, load, { facts: shelfFactsModule, documents: Arr.map(documents, textOfDocument) }, {})
								const first = yield* once([edition(1, 0, "edition", 5)])
								const before = yield* planned
								const catalogBefore = yield* catalog
								const second = yield* once(
									Arr.makeBy(fullSize, (i) =>
										edition(1 + (i % 4), 1 + Math.floor(i / 4), "edition", textOfEdition(1 + Math.floor(i / 4)))
									)
								)
								const after = yield* planned
								const catalogAfter = yield* catalog
								const replanned = Arr.filterMap([...after], ([id, counts]) => {
									const then = before.get(id)?.plans ?? 0
									return counts.plans > then ? Result.succeed(`${counts.plans - then}x ${counts.text}`) : Result.failVoid
								})
								return { first, second, replanned, catalogBefore, catalogAfter }
							}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
							assert.deepEqual(outcomes.first, { kind: "applied", documents: 1 })
							assert.deepEqual(outcomes.second, { kind: "applied", documents: fullSize })
							const explainer = yield* s.session({ ...ownerSession(), label: "the explainer" })
							const plans = yield* loadPlans(explainer, loadForm(load, new Set()).form)
							const loops = Arr.flatMap(plans, ({ text, plan }) => {
								const found = sessionLoopsOf(plan)
								return found.length === 0 ? [] : [`${Arr.join(found, "; ")} in ${Str.slice(0, 200)(text)}`]
							})
							assert.deepEqual(
								outcomes.catalogAfter,
								outcomes.catalogBefore,
								"the full-size apply changes no catalog row of the session's own relations"
							)
							assert.deepEqual(outcomes.replanned, [], "the full-size apply plans no statement")
							assert.deepEqual(loops, [], "no statement's plan loops over two session tables")
						}),
						Substrate,
						side.substrate
					).pipe(Effect.scoped, bounded)
				),
		oracle: {
			kind: "specification",
			name: "pg_stat_statements' plans of the database, its temporary relations' catalog rows, and EXPLAIN (GENERIC_PLAN) of the load file's statements"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\t\t\t\t\t(out) => out.line(`GRANT INSERT, SELECT ON ${addedTable(statement.added)} TO PUBLIC`)",
				replacement:
					"\t\t\t\t\t\t(out) => out.line(`GRANT INSERT, SELECT ON ${addedTable(statement.added)} TO PUBLIC`),\n\t\t\t\t\t\t(out) => out.line(`CREATE INDEX IF NOT EXISTS ${quoteIdent(`${statement.added.name}_i`)} ON ${addedTable(statement.added)} (${quoteIdent(statement.added.document)})`)",
				why: "A session table with an index has it rebuilt at every COMMIT (heap.c RelationTruncateIndexes, index.c index_update_stats' relcache invalidation), so every cached plan over it is stale and the full-size apply plans again."
			}
		]
	}
)
