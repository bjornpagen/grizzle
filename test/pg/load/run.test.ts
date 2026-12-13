import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
/**
 * A load's runner carries a loaded member's documents into the store as the installation's owner (adapter/load/run.ts),
 * held here where its own machinery decides an outcome no per-call equality reaches: a load whose ingest child dies
 * mid-bind fails at once, the documents of the applies before it stored; a served login's reads never wait on an apply
 * holding its locks; a load of an installation under a role prefix enters the roles it installed; and a load plans each
 * statement once a session, no plan looping over two session tables. Every space is drawn from generators its bounds
 * define (the documents' count, the dying child's place, the shelved book a reader reads, the role space, the applies'
 * sizes). Whether each document a load stores or refuses is the served per-call path's verdict is apply.test.ts's.
 */
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Layer,
	Number as Num,
	Option,
	Result,
	String as Str
} from "effect"
import { loadForm } from "#adapter/load/bind.ts"
import {
	apply,
	type LoadDocuments,
	LoadIngestDied,
	type LoadOutcome,
	type LoadVerdict
} from "#adapter/load/run.ts"
import { Db } from "#adapter/public/db.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import { openLoad as openDeployedLoad } from "#cli/load.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { docOrdinal, loadFile, type ServedLoad } from "#compiler/plan/load.ts"
import { loadPath, loadStem } from "#compiler/plan/migrate.ts"
import { defineConfig } from "#index.ts"
import { type CreditDocument } from "#test/pg/load/credit.documents.ts"
import { creditFacts, textOfCredit } from "#test/pg/load/credit.facts.ts"
import { creditAt, creditTemplates } from "#test/pg/load/credit.fixtures.ts"
import { dyingBook, dyingFacts } from "#test/pg/load/shelf-dying.facts.ts"
import { type Document, longestBody, shelvedBooks } from "#test/pg/load/shelf.documents.ts"
import { shelfFacts, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { shelfAt, shelfTemplate, shelvingOf } from "#test/pg/load/shelf.fixtures.ts"
import { analysedCount, analyzePremise, judgedShare } from "#test/support/analyze-premise.ts"
import { bounded } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { loadPlans, routinesOf } from "#test/support/load/explain.ts"
import { loginLoad } from "#test/support/load/open.ts"
import { probesOf } from "#test/support/load/probes.ts"
import { clusterConnection, type PgConnection, type SqlError } from "#test/support/pg.ts"
import {
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	servedAt,
	workspace
} from "#test/support/pg/cli/support.ts"
import {
	placedIn,
	prefixBytesOf,
	type RoleSpaceDraw,
	type RoleSpaceFeature,
	roleSpaceFeature,
	roleSpaceGen,
	walkSpaceOf
} from "#test/support/pg/migrate-env/role-space.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/** An edition of `book`, `n`th, of `text`, of `kind`, of two pages and no stated text or source. */
const edition = (book: number, n: number, kind: Document["kind"], text: number): Document => ({
	book,
	n,
	text,
	pages: 2,
	states: [],
	sources: [],
	kind
})

/**
 * The text of a book's `n`th edition in a long load: one text an edition, so no book's editions of one text pass
 * Shelf's Few_uses, each text's body (ten times it) within Short_bodies.
 */
const textOfEdition = (n: number): number => 5 + (n % Math.floor(longestBody / 10 - 5))

/**
 * The `count` editions of a long load: the shelved books in turn, each's next edition from the `from` it holds already
 * (its first is its 0th, Shelf's editions numbered on from it), each of a text of its own.
 */
const editions = (count: number, from: (book: number) => number): ReadonlyArray<Document> =>
	Array.from({ length: count }, (_, i) => {
		const book = shelvedBooks[i % shelvedBooks.length] ?? 1
		const n = from(book) + Math.floor(i / shelvedBooks.length)
		return edition(book, n, "edition", textOfEdition(n))
	})

/** A store that holds no edition yet: every book's next is its 0th. */
const noEditions = (): number => 0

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
	Arr.sort(Arr.dedupe(Arr.map(documents, (d) => `${d.book}/${d.n}`)), (a: string, b: string) =>
		a < b ? -1 : a > b ? 1 : 0
	)

/** Whether a load's outcome stores each of its `count` documents. */
const storedAll = (outcome: LoadOutcome, count: number): boolean =>
	outcome.verdicts.length === count && Arr.every(outcome.verdicts, (v) => v.kind === "stored")

/** A load of `documents` on a new session of Shelf's login over `installed`, each read by the facts reader `facts`. */
const loaded = (
	installed: Installed,
	load: ServedLoad,
	documents: ReadonlyArray<Document>,
	facts: LoadDocuments["facts"]
) =>
	Effect.gen(function* () {
		const session = yield* loginLoad(installed, shelfAt(installed.declared).login)
		return yield* apply(session, load, { facts, documents: Arr.map(documents, textOfDocument) }, {})
	}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))

/** The loaded member's load file of Shelf's login, `installed`'s, its books shelved by `owner`'s statement first. */
const shelfLoad = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "the owner" })
		yield* owner.query(shelvingOf(installed), [])
		const login = shelfAt(installed.declared).login
		const loads = yield* servedLoadsOf(installed, login, login.workload)
		return Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
	})

/** The backends of the database waiting on a lock now, by pid. */
const lockWaiters = (admin: PgConnection): Effect.Effect<ReadonlyArray<string>, SqlError> =>
	Effect.map(
		admin.queryValues(
			"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'",
			[]
		),
		(rows) => Arr.map(rows, (row) => String(row[0]))
	)

/** The one backend of the database waiting on a lock, once one waits: its pid. */
const lockWaiter = (admin: PgConnection): Effect.Effect<string, SqlError> =>
	awaitFact(lockWaiters(admin).pipe(Effect.map(Arr.head)))

/** A load whose ingest child is killed: its documents' count, and the place of the one whose binding kills its child. */
interface Dying {
	readonly count: number
	readonly dying: number
}

/** A load of two to eight documents, its child killed at any of them. */
const dyingGen: Gen<Dying> = (source) => {
	const count = source.draw(int(2, 8))
	return { count, dying: source.draw(int(0, count - 1)) }
}

/**
 * A load whose ingest child is killed while it binds (shelf-dying.facts.ts: a document of `dyingBook` kills the process
 * that reads it, as an out-of-memory kill ends a child) fails at once with LoadIngestDied, the signal that ended the
 * child, and the documents of the applies before it stored, none from them on: the store holds exactly the editions
 * of the documents its failure reports answered (`answered`).
 */
export const aLoadWhoseIngestChildDiesFailsAtOnceWithTheDocumentsBeforeItStored = property.exhaust(
	finite(dyingGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "a load of two to eight documents, its ingest child killed at each of them",
		situations: ["an ingest child killed mid-bind"],
		check:
			({ shelf }, c: Case<"an ingest child killed mid-bind">) =>
			(drawn) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note("an ingest child killed mid-bind")
							const installed = side.value
							const load = yield* shelfLoad(installed)
							const documents = Arr.map(editions(drawn.count, noEditions), (d, i) =>
								i === drawn.dying ? edition(dyingBook, 0, "edition", dyingBook) : d
							)
							const ended = yield* loaded(installed, load, documents, dyingFacts).pipe(
								Effect.result
							)
							assert.ok(
								ended._tag === "Failure" && ended.failure instanceof LoadIngestDied,
								"a load whose ingest child is killed fails with LoadIngestDied"
							)
							const died = ended.failure
							assert.deepEqual(
								died.exit,
								{ kind: "signal", signal: "SIGKILL" },
								"the signal that ended the child"
							)
							const answered = died.answered.verdicts.length
							assert.ok(
								answered <= drawn.dying,
								"no document at or after the dying one is answered"
							)
							assert.ok(
								Arr.every(died.answered.verdicts, (v) => v.kind === "stored"),
								"every document the failure reports answered is stored"
							)
							assert.deepEqual(
								[...(yield* editionsOf(installed))],
								[...stated(Arr.take(documents, answered))],
								"the documents before the ones the child bound stored, none from them on"
							)
						}),
						Substrate,
						side.substrate
					).pipe(Effect.scoped, bounded)
				),
		oracle: {
			kind: "specification",
			name: "the store read as the owner holds exactly the editions of the documents the load's failure reports answered"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/ingest-pool.ts",
				original:
					"\t\t\t\tresume(new IngestDied({ exit, runs: this.#pending.size }).pipe(Effect.fail))",
				replacement: "\t\t\t\tvoid resume",
				why: "A child's exit that fails none of the runs it holds leaves the load waiting on an answer no child sends, for ever; the case's deadline ends it."
			}
		]
	}
)

/** A skip's situation: which of the refused document's sharers comes first, the one sharing its book or its sealed text. */
type Sharing = "its book's first" | "its text's first"

/** A skip's case: the place, after the refused document, of the edition sharing its book (the text's the other). */
const sharingGen: Gen<number> = int(1, 2)

/**
 * A refused document skips every later document that writes a key of a mutable or upkeep unit it writes, never one that
 * shares with it only a sealed unit's: of a book's first edition refused (a negative page, Words_counted), its book's
 * next edition (the unit Books) is skipped by it, and another book's first edition of the same text (the sealed unit
 * Texts, which it states as the refused one does) is stored, as is a fourth document of its own book and text; in
 * either order of the two sharers. The load goes on past the refusal: no apply after it starts before it.
 */
export const aRefusedDocumentSkipsItsUnitsLaterDocumentsAndNoneSharingASealedUnitOnly =
	property.exhaust(finite(sharingGen), {
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "a refused first edition, its book's next edition and another book's edition of its text, in either order",
		situations: ["its book's first", "its text's first"],
		check:
			({ shelf }, c: Case<Sharing>) =>
			(bookAt) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note(bookAt === 1 ? "its book's first" : "its text's first")
							const load = yield* shelfLoad(side.value)
							const refused = edition(1, 0, "negative words", 10)
							const ofBook = edition(1, 1, "edition", 11)
							const ofText = edition(2, 0, "edition", 10)
							const own = edition(3, 0, "edition", 12)
							const documents =
								bookAt === 1 ? [refused, ofBook, ofText, own] : [refused, ofText, ofBook, own]
							const outcome = yield* loaded(side.value, load, documents, shelfFacts)
							assert.equal(outcome.verdicts[0]?.kind, "refused", "the negative page refused")
							assert.deepEqual(
								Arr.drop(outcome.verdicts, 1),
								Arr.map(Arr.drop(documents, 1), (d): LoadVerdict =>
									d === ofBook ? { kind: "skipped", by: docOrdinal(0) } : { kind: "stored" }
								),
								"the refused document's book's edition skipped by it, its text's sharer and its own stored"
							)
							assert.deepEqual(
								[...(yield* editionsOf(side.value))],
								[...stated([ofText, own])],
								"the store holds the editions of the stored documents alone"
							)
							assert.ok(
								Arr.every(
									outcome.applies,
									(a, i) => i === 0 || (outcome.applies[i - 1]?.first ?? a.first) < a.first
								),
								"no apply starts at or before the one before it: a refusal sends no document again"
							)
							assert.ok(
								Arr.some(outcome.applies, (a) => a.end.kind === "refused" && a.end.at === 0),
								"an apply ends refusing the refused document"
							)
						}),
						Substrate,
						side.substrate
					).pipe(Effect.scoped, bounded)
				),
		oracle: {
			kind: "specification",
			name: "the per-call loader's skip: a refused unit's later documents skipped, a sealed unit's sharers applied"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/compile.ts",
				original: "\t\treturn unit.sealed || member === undefined ? [] : [{ unit, member }]",
				replacement: "\t\treturn member === undefined ? [] : [{ unit, member }]",
				why: "A sealed unit's keys among the cut's: a document sharing only the refused one's text is skipped, where the per-call loader stores it."
			},
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original: "\t\t\tkeysOf: (d) => d.cutKeys,",
				replacement: "\t\t\tkeysOf: () => [],",
				why: "A refusal that marks no key: its book's next edition is applied, citing a source no stored document states, and refused where the per-call loader skips it."
			}
		]
	})

/** A per-document credit's case: the place, among the editions after the founding text, of the orphan its call refuses. */
const touchingGen: Gen<number> = int(1, 3)

/**
 * A stored relation a load credits per document (C's total credit: credit.fixtures.ts `negated`, Lines over Edition and
 * NOT TextLine) cuts every apply at the second document touching it, and a refused toucher skips no document of another
 * unit: a text founded, then three editions of three books of it (three units, every one touching Lines) and an orphan
 * among them, an edition of a text no document founds, refused by its own call (Edition's containment into Text). Every
 * other document is stored, none skipped, and some apply ends at the server's cut.
 */
export const aPerDocumentCreditCutsEachToucherAndARefusedToucherSkipsNoOtherUnit = property.exhaust(
	finite(touchingGen),
	{
		needs: { credit: Substrate.fresh(creditTemplates.negated) },
		box: "a founded text, then three editions of it of three books and an orphan at each place among them",
		situations: ["a refused toucher among the editions"],
		check:
			({ credit }, c: Case<"a refused toucher among the editions">) =>
			(orphanAt) =>
				Effect.flatMap(credit, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note("a refused toucher among the editions")
							const at = creditAt(side.value.declared, "negated")
							const loads = yield* servedLoadsOf(side.value, at.login, at.login.workload)
							const load = Option.getOrThrow(Arr.findFirst(loads, (l) => l.member === "load"))
							const editionsOf: ReadonlyArray<CreditDocument> = Arr.map([1, 2, 3], (book) => ({
								kind: "edition",
								book,
								n: 0,
								text: 1,
								flag: false
							}))
							const orphan: CreditDocument = { kind: "edition", book: 4, n: 0, text: 9, flag: true }
							const documents: ReadonlyArray<CreditDocument> = [
								{ kind: "text", text: 1, lines: 1 },
								...Arr.take(editionsOf, orphanAt),
								orphan,
								...Arr.drop(editionsOf, orphanAt)
							]
							const outcome = yield* Effect.gen(function* () {
								const session = yield* loginLoad(side.value, at.login)
								return yield* apply(
									session,
									load,
									{ facts: creditFacts, documents: Arr.map(documents, textOfCredit) },
									{}
								)
							}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
							assert.deepEqual(
								Arr.map(outcome.verdicts, (v) => v.kind),
								Arr.map(documents, (d) => (d === orphan ? "refused" : "stored")),
								"the orphan refused, every other document stored, none skipped"
							)
							assert.ok(
								Arr.some(outcome.applies, (a) => a.end.kind === "cut"),
								"an apply ends at the server's cut, at a second document touching Lines"
							)
						}),
						Substrate,
						side.substrate
					).pipe(Effect.scoped, bounded)
				),
		oracle: {
			kind: "specification",
			name: "the per-call loader: an orphan refused, every other edition, of its own unit, stored"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: "(key) => marked.has(key))",
				replacement: "() => marked.size > 0)",
				why: "A refusal that skips every later document holding any key, as a relation-wide key would: the editions after the orphan, each of its own unit, are skipped where the per-call loader stores them."
			}
		]
	}
)

/** A reader's case: the shelved book the held apply writes and the reader reads, and how many reads it makes. */
interface Reading {
	readonly book: number
	readonly reads: number
}

/** Any shelved book, read one to four times. */
const readingGen: Gen<Reading> = (source) => ({
	book: source.draw(element(shelvedBooks)),
	reads: source.draw(int(1, 4))
})

/**
 * A served login's reads of a relation a load writes never wait on the load: an apply held open mid-write (its backend
 * waiting on a Book row the owner holds uncommitted, so the apply holds every lock it has taken before), the login's Db
 * reads the editions of the book the apply writes, each to its end while the apply stands held (a read that waited
 * on a lock of the apply's would wait for ever, the case's deadline ending it), and no backend but the apply's waits
 * on a lock then (pg_stat_activity); once the owner's row is gone the apply stores its documents.
 */
export const aServedReadNeverWaitsOnAnApplyHoldingItsLocks = property.exhaust(finite(readingGen), {
	needs: { shelf: Substrate.fresh(shelfTemplate) },
	box: "each shelved book an apply holds, read one to four times",
	situations: ["a reader reads while an apply holds its locks"],
	check:
		({ shelf }, c: Case<"a reader reads while an apply holds its locks">) =>
		(drawn) =>
			Effect.flatMap(shelf, (side) =>
				Effect.provideService(
					Effect.gen(function* () {
						c.note("a reader reads while an apply holds its locks")
						const s = yield* Substrate
						const installed = side.value
						const load = yield* shelfLoad(installed)
						const shelf = shelfAt(installed.declared)
						const served = yield* servedFixture(installed, shelf.login)
						return yield* Effect.gen(function* () {
							const db = yield* Db.open(served.login.roles.loader, {})
							const read = db.workload.editions.once({ facts: {}, params: { book: drawn.book } })
							const names = namesOf(installed)
							const blocker = yield* s.session({ ...ownerSession(), label: "the blocker" })
							yield* blocker.begin
							yield* blocker.query(
								`INSERT INTO ${names.table(shelf.Book)} (${names.column(shelf.Book, "book")}, ${names.column(shelf.Book, "ordinal")}) VALUES (${String(drawn.book)}, 0)`,
								[]
							)
							const flight = yield* loaded(
								installed,
								load,
								[edition(drawn.book, 0, "edition", 5), edition(drawn.book, 1, "edition", 6)],
								shelfFacts
							).pipe(Effect.result, Effect.forkChild)
							const applying = yield* lockWaiter(s.admin)
							for (const _ of Array.from({ length: drawn.reads })) {
								yield* read
							}
							const waiting = yield* lockWaiters(s.admin)
							const others = Arr.filter(waiting, (pid) => pid !== applying)
							yield* blocker.rollback
							const ended = yield* Fiber.join(flight)
							assert.deepEqual(
								others,
								[],
								"while the apply holds its locks, no backend but the apply's waits on a lock"
							)
							assert.ok(
								ended._tag === "Success",
								"the apply stores its documents once the owner's row is gone"
							)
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
})

/**
 * A load of an installation under a role prefix enters the roles the installation installed: Shelf generated and
 * migrated by grizzle's command line in each role space a walk draws, its stems, a short prefix or one at the bound
 * (test/support/pg/migrate-env/role-space.ts), its load file the one `grizzle generate` wrote, the load opened as a
 * deploying program opens it (cli/load.ts openLoad) on the login's Db config, its served file and its connection placed
 * in the prefixed space, and its first document refused by its role's precheck (no book shelved), so its apply and its
 * replay enter its world role as the installation named it (`<prefix>__<stem>`), and the document is refused as its
 * served call refuses it, OutsideWorld at ShelvedEdition, not by a role the cluster lacks.
 */
export const aLoadUnderARolePrefixEntersTheRolesItsInstallationInstalled = property.exhaust(
	finite(roleSpaceGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		box: "each role space a walk draws: its stems, a short prefix, a prefix at the bound",
		situations: ["under its stems", "under a short prefix", "under a prefix at the bound"],
		check:
			({ substrate }, c: Case<RoleSpaceFeature>) =>
			(space: RoleSpaceDraw) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(roleSpaceFeature(space))
						const s = yield* Substrate
						const fs = yield* FileSystem.FileSystem
						const w = yield* walkSpaceOf(space, "ldp")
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
							installations: () =>
								Promise.resolve({ schemas: [shelf.schema], logins: [shelf.login] }),
							migrations: "migrations",
							planAdvice: "pinned",
							...deployment
						})
						const generated = yield* cliOver(dir, config, ["generate", configName])
						assert.equal(generated.code, 0, `grizzle generate: ${generated.stderr}`)
						const migrated = yield* cliOver(dir, config, [
							"migrate",
							configName,
							"--lock-wait",
							"0"
						])
						assert.equal(migrated.code, 0, `grizzle migrate: ${migrated.stderr}`)
						const text = yield* fs.readFileString(
							`${dir}/migrations/${w.schema}/${loadPath(loadStem(shelf.login.name, "load"))}`
						)
						const read = loadFile(trustedJson<unknown>(text))
						assert.ok(read.ok, "the load file grizzle generate wrote is a load file")
						const load = read.value
						const documents = [edition(1, 0, "edition", 1), edition(2, 0, "edition", 2)]
						const outcome = yield* Effect.gen(function* () {
							const file = yield* servedAt(`${dir}/migrations/${w.schema}`, shelf.login)
							const credentials = yield* s.login(roleNameOf(file, placedIn(w).roleSpace))
							const session = yield* openDeployedLoad(
								servedConfigOf(
									{
										...clusterConnection(s.cluster, w.database, credentials.password),
										...placedIn(w)
									},
									file
								)
							)
							return yield* apply(
								session,
								load,
								{ facts: shelfFacts, documents: Arr.map(documents, textOfDocument) },
								{}
							)
						}).pipe(Effect.scoped)
						const [verdict] = outcome.verdicts
						assert.deepEqual(
							verdict?.kind === "refused" && verdict.refusal._tag === "OutsideWorld"
								? { document: 0, relation: verdict.refusal.relation }
								: { document: -1, relation: verdict?.kind ?? "none" },
							{ document: 0, relation: "ShelvedEdition" },
							"the first document, its book unshelved, refused by its role's precheck as the login's installed role meets it"
						)
						const uninstalled = yield* cliOver(dir, config, ["uninstall", configName])
						assert.equal(uninstalled.code, 0, `grizzle uninstall: ${uninstalled.stderr}`)
					}).pipe(
						Effect.scoped,
						withLayer(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)),
						bounded
					),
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
				file: "packages/grizzle/src/adapter/load/run.ts",
				original: "installedRoleOf(loading.roles, load.call.worldRole)",
				replacement: "Result.succeed(load.call.worldRole)",
				why: "A load that enters the world role its load file names, not the one its installation installed, meets a role the cluster lacks under a prefix: the load fails (LoadFailed) where the served call refuses the document."
			}
		]
	}
)

/** Two calls on one session: the documents of the first, and of the second. */
interface TwoCalls {
	readonly first: number
	readonly second: number
}

/** One to three documents a call. */
const twoCallsGen: Gen<TwoCalls> = (source) => ({
	first: source.draw(int(1, 3)),
	second: source.draw(int(1, 3))
})

/** The ingest children of this process now, by pid: each child process whose command line runs ingest-worker.ts. */
const ingestChildren = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const tasks = yield* fs.readDirectory("/proc/self/task")
	const children = yield* Effect.forEach(tasks, (task) =>
		fs.readFileString(`/proc/self/task/${task}/children`).pipe(Effect.orElseSucceed(() => ""))
	)
	const pids = Arr.dedupe(Arr.filter(Str.split(Arr.join(children, " "), " "), (pid) => pid !== ""))
	const ingest = yield* Effect.filter(pids, (pid) =>
		fs.readFileString(`/proc/${pid}/cmdline`).pipe(
			Effect.map(Str.includes("ingest-worker.ts")),
			Effect.orElseSucceed(() => false)
		)
	)
	return Arr.sort(ingest, (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0))
})

/**
 * A load session starts its ingest once (adapter/load/run.ts sessionPool): two calls of one load file's member with one
 * facts module, on one owner's session, bind on the same ingest children, the second spawning none and decoding no load
 * file again: the session's ingest children after the second call are exactly those after the first, and both calls
 * store their documents.
 */
export const aLoadSessionStartsItsIngestOnceForEveryCallOfOneLoad = property.exhaust(
	finite(twoCallsGen),
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		box: "two calls of one to three documents each on one owner's session",
		situations: ["a second call on the session's ingest"],
		check:
			({ shelf }, c: Case<"a second call on the session's ingest">) =>
			(drawn) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note("a second call on the session's ingest")
							const installed = side.value
							const load = yield* shelfLoad(installed)
							const documents = editions(drawn.first + drawn.second, noEditions)
							const seen = yield* Effect.gen(function* () {
								const session = yield* loginLoad(installed, shelfAt(installed.declared).login)
								const once = (part: ReadonlyArray<Document>) =>
									apply(
										session,
										load,
										{ facts: shelfFacts, documents: Arr.map(part, textOfDocument) },
										{}
									)
								const first = yield* once(Arr.take(documents, drawn.first))
								const after = yield* ingestChildren
								const second = yield* once(Arr.drop(documents, drawn.first))
								const again = yield* ingestChildren
								return { first, second, after, again }
							}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
							assert.ok(storedAll(seen.first, drawn.first), "the first call stores its documents")
							assert.ok(
								storedAll(seen.second, drawn.second),
								"the second call stores its documents"
							)
							assert.ok(
								Num.between(seen.after.length, { minimum: 1, maximum: drawn.first }),
								"a first call binds on at most a child a document"
							)
							assert.ok(
								Arr.every(seen.after, (pid) => seen.again.includes(pid)),
								"the second call keeps the session's children"
							)
							assert.ok(
								seen.again.length <= Math.max(seen.after.length, drawn.second),
								"it starts only the children its documents share"
							)
						}),
						Substrate,
						side.substrate
					).pipe(Effect.scoped, bounded)
				),
		oracle: {
			kind: "specification",
			name: "the process's ingest children, read from /proc, before and after the second call"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original: '\t\tif (held.kind === "held" && held.start === key) {',
				replacement:
					'\t\tif (held.kind === "held" && held.start === key && held.pool === undefined) {',
				why: "A pool started anew at every call: the second call ends the first's children and spawns its own, each decoding the load file again."
			}
		]
	}
)

/** A warm case: the documents of the session's first apply, and of its full-size one after it. */
interface Warm {
	readonly first: number
	readonly full: number
}

/**
 * A first apply of one more document than the shelved books to two more, so some book's second edition moves its stored
 * Head and the first apply runs every statement the full-size one does, its upkeep's deleter among them; then one of a
 * hundred to four hundred.
 */
const warmGen: Gen<Warm> = (source) => ({
	first: source.draw(int(shelvedBooks.length + 1, shelvedBooks.length + 2)),
	full: source.draw(int(100, 400))
})

/** The settings that turn pg_stat_statements on in the case's database alone, plans counted (second-call.fixtures.ts). */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/**
 * A load whose installation pins no plan advice (ServedLoad `advise` absent, as an installation of a provider without
 * pg_plan_advice runs it) plans each statement once a session, and no plan of it loops over two session tables: Shelf
 * loaded on one owner's session, first an apply of a few documents, a book's second edition among them so every
 * statement runs, the stored Head's upkeep included, whose statements' generic plans the session keeps
 * (force_generic_plan, ownerStartupOptions), then a full-size apply, the database counting every statement's plans
 * (pg_stat_statements, track_planning on). The full-size apply plans no statement where no table of the database was
 * analysed from the warm-up to its end (analyze-premise.ts: an ANALYZE, autovacuum's among them, invalidates the cached
 * plans over its table, a replan PostgreSQL owes it), most cases judged; and no session table's catalog row changes; and the generic plan of every statement of the load file over its session tables as a session's first apply
 * finds them (a second owner's session making them as the load's does, EXPLAIN (GENERIC_PLAN)) holds no Nested Loop
 * whose two sides scan session tables alone: PostgreSQL plans a never-analysed table at ten pages at least
 * (tableam.c table_block_relation_estimate_size), which no load declares otherwise. Each statement's loops are
 * reported.
 */
/** The plans-nothing property's judged and unjudged cases (analyze-premise.ts judgedShare). */
const plansJudged = judgedShare()

export const aLoadPlansEachStatementOnceASessionAndLoopsOverNoTwoSessionTables = property.explore(
	warmGen,
	{
		needs: { shelf: Substrate.fresh(shelfTemplate) },
		budget: { floor: 1, steered: 0 },
		situations: ["a full-size apply after a small one on the load's session"],
		check:
			({ shelf }, c: Case<"a full-size apply after a small one on the load's session">) =>
			(drawn) =>
				Effect.flatMap(shelf, (side) =>
					Effect.provideService(
						Effect.gen(function* () {
							c.note("a full-size apply after a small one on the load's session")
							const s = yield* Substrate
							const installed = side.value
							const served = yield* shelfLoad(installed)
							const load: ServedLoad = served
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
										Arr.map(
											rows,
											(row) =>
												[String(row[0]), { plans: Number(row[1]), text: String(row[2]) }] as const
										)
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
								const session = yield* loginLoad(installed, shelfAt(installed.declared).login)
								const once = (documents: ReadonlyArray<Document>) =>
									apply(
										session,
										load,
										{ facts: shelfFacts, documents: Arr.map(documents, textOfDocument) },
										{}
									)
								const analysedBefore = yield* analysedCount(s.admin)
								const first = yield* once(editions(drawn.first, noEditions))
								const before = yield* planned
								const catalogBefore = yield* catalog
								const second = yield* once(
									editions(
										drawn.full,
										(book) =>
											Arr.filter(editions(drawn.first, noEditions), (d) => d.book === book).length
									)
								)
								const after = yield* planned
								const analysedAfter = yield* analysedCount(s.admin)
								const premise = analyzePremise(analysedBefore, analysedAfter)
								const catalogAfter = yield* catalog
								const replanned = Arr.filterMap([...after], ([id, counts]) => {
									const then = before.get(id)?.plans ?? 0
									return counts.plans > then
										? Result.succeed(`${counts.plans - then}x ${counts.text}`)
										: Result.failVoid
								})
								return { first, second, replanned, premise, catalogBefore, catalogAfter }
							}).pipe(Effect.scoped, withLayer(NodeFileSystem.layer))
							assert.ok(
								storedAll(outcomes.first, drawn.first),
								"the first call stores its documents"
							)
							assert.ok(
								storedAll(outcomes.second, drawn.full),
								"the full-size call stores its documents"
							)
							const explainer = yield* s.session({ ...ownerSession(), label: "the explainer" })
							const plans = yield* loadPlans(
								explainer,
								loadForm(load, new Set()).form,
								{ sizing: [], premises: [], seeks: "unjudged" },
								routinesOf(installed.installation)
							)
							const loops = Arr.flatMap(plans, ({ text, plan }) => {
								const found = probesOf(plan)
								return found.length === 0
									? []
									: [`${Arr.join(found, "; ")} in ${Str.slice(0, 200)(text)}`]
							})
							assert.deepEqual(
								outcomes.catalogAfter,
								outcomes.catalogBefore,
								"the full-size apply changes no catalog row of the session's own relations"
							)
							switch (outcomes.premise.kind) {
								case "held":
									plansJudged.judged()
									assert.deepEqual(outcomes.replanned, [], "the full-size apply plans no statement")
									break
								case "analysed":
									plansJudged.unjudged(outcomes.premise)
									break
							}
							assert.deepEqual(
								loops,
								[],
								"no statement's plan probes a session table once a row of something else (probes.ts probesOf)"
							)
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
				file: "test/pg/load/run.test.ts",
				original: "\t\t\t\t\t\t\t\tconst after = yield* planned\n",
				replacement:
					'\t\t\t\t\t\t\t\tyield* s.admin.query("ANALYZE", [])\n\t\t\t\t\t\t\t\tconst after = yield* planned\n',
				why: "Every case analysed from its warm-up to its end: each is unjudged, and a property whose premise empties its law fails (analyze-premise.ts judgedShare), never passes."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\t\t\t\t\`CREATE TEMPORARY TABLE \${addedTable(t.added)} (\${printAddedColumns(t.added)}) \${heapAccess} ON COMMIT DELETE ROWS;\`\n`,
				replacement: `\t\t\t\t\t\t\`CREATE TEMPORARY TABLE \${addedTable(t.added)} (\${printAddedColumns(t.added)}) \${heapAccess} ON COMMIT DELETE ROWS; CREATE INDEX ON \${addedTable(t.added)} (\${quoteIdent(t.added.document)});\`\n`,
				why: "A session table with an index has it rebuilt at every COMMIT (heap.c RelationTruncateIndexes, index.c index_update_stats' relcache invalidation), so every cached plan over it is stale and the full-size apply plans again."
			},
			{
				file: "packages/grizzle/src/adapter/load/run.ts",
				original: "\t\t\t\tpreparedStatement(form.apply, [",
				replacement: "\t\t\t\toneShotStatement(form.apply.sql, [",
				why: "The apply's call sent one-shot, PostgreSQL's unnamed statement, is parsed and planned at every apply: the full-size apply plans it once an apply."
			}
		]
	}
)
