import { defined } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
/**
 * What apply.test.ts draws and runs over Shelf (shelf.fixtures.ts): a load program's documents loaded in bulk by the
 * runner (adapter/load/run.ts), each packed run of them one call, against the same documents written by the served per-call
 * path, one call a document in their serial order, both under the driver's rule (QTI's P2 loader's): a key one of whose
 * documents is refused has its later documents skipped. Then every table of each side, modulo the server's instants.
 *
 * @module
 */
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Equal, Fiber, Option, String as Str } from "effect"
import type { CallDeadline } from "#adapter/deadline.ts"
import { applyCallError } from "#adapter/live/call-error.ts"
import { apply, type LoadOutcome } from "#adapter/load/run.ts"
import { Db } from "#adapter/public/db.ts"
import type { CallError } from "#compiler/live/index.ts"
import type { BrokenLaws } from "#compiler/types/changeset/changeset.ts"
import {
	type Document,
	documentOf,
	faults,
	forwardSourceOf,
	forwardTextOf,
	shelvedBooks,
	statedTextsOf
} from "#test/pg/load/shelf.documents.ts"
import { shelfFacts, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { shelfAt } from "#test/pg/load/shelf.fixtures.ts"
import { isRefusal } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { loginLoad } from "#test/support/load/open.ts"
import type { PgConnection, SqlError } from "#test/support/pg.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { servedLoadsOf } from "#test/support/served-load.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A drawn document: a Shelf document, and how the bulk load's packer treats it. */
export interface Drawn extends Document {
	/** Whether the packer starts a new apply at this document (the first of a batch's applies always). */
	readonly cut: boolean
	/** Whether the bulk load kills the apply this document starts once, mid-write, before it runs it (`killable`). */
	readonly crash: boolean
}

/** A document's crash and cut: a document the load kills starts its apply. */
const cutOf = (crash: boolean, cut: boolean) => ({ crash, cut: crash || cut })

/**
 * A drawn batch: one to five books (the fifth unshelved), each of one to three editions, every edition of one of four
 * texts, each of zero to three pages, one document in five a fault and one in eight an exact repeat of the document
 * before it, the packer cutting an apply before one in four, one document in ten killed (`killable`); in a serial order
 * that holds each book's editions oldest first, interleaved at random (the order an export's waves give, and the
 * apply's witness order); each forward text and each forward source stated by a document after it of another book, where
 * one stands.
 */
const drawnBatchGen: Gen<ReadonlyArray<Drawn>> = (s) => {
	const books = s.draw(int(1, 5))
	const queues = Array.from({ length: books }, (_, b) =>
		Arr.flatMap(
			Array.from({ length: s.draw(int(1, 3)) }, (_, n) => n),
			(n): ReadonlyArray<Drawn> => {
				const d: Drawn = {
					...cutOf(
						s.draw(
							weighted([
								[9, element([false])],
								[1, element([true])]
							])
						),
						s.draw(
							weighted([
								[3, element([false])],
								[1, element([true])]
							])
						)
					),
					book: b + 1,
					n,
					text: s.draw(int(1, 4)),
					pages: s.draw(int(0, 3)),
					states: [],
					sources: [],
					kind: s.draw(
						weighted<Document["kind"]>([
							[16, element(["edition"] as const)],
							[4, element(faults)]
						])
					)
				}
				return s.draw(
					weighted([
						[7, element([false])],
						[1, element([true])]
					])
				)
					? [d, { ...d, kind: "repeat" }]
					: [d]
			}
		)
	)
	const order: Array<Drawn> = []
	const heads = Arr.map(queues, () => 0)
	const total = Arr.reduce(queues, 0, (sum, q) => sum + q.length)
	while (order.length < total) {
		const open = Arr.filter(
			Arr.map(queues, (_, b) => b),
			(b) => defined(heads[b], "a book's head") < defined(queues[b], "a book's queue").length
		)
		if (!Arr.isReadonlyArrayNonEmpty(open)) {
			break
		}
		const b = s.draw(element(open))
		const queue = defined(queues[b], "a drawn book's queue")
		const head = defined(heads[b], "a drawn book's head")
		order.push(defined(queue[head], "the next document of a book with one left"))
		heads[b] = head + 1
	}

	const forwarded = (
		batch: ReadonlyArray<Drawn>,
		kind: Drawn["kind"],
		state: (e: Drawn, d: Drawn) => Drawn
	): ReadonlyArray<Drawn> =>
		Arr.reduce(batch, batch, (now, _, i) => {
			const d = defined(now[i], "a document of the batch, its length kept")
			if (d.kind !== kind) {
				return now
			}
			const later = Arr.filter(
				Arr.map(now, (_, j) => j),
				(j) => j > i && defined(now[j], "a document of the batch").book !== d.book
			)
			return Arr.match(later, {
				onEmpty: () => now,
				onNonEmpty: (js) => {
					const j = s.draw(element(js))
					return Arr.map(now, (e, k) => (k === j ? state(e, d) : e))
				}
			})
		})
	return forwarded(
		forwarded(order, "forward text", (e, d) => ({
			...e,
			states: [...e.states, forwardTextOf(d.book)]
		})),
		"cited forward",
		(e, d) => ({ ...e, sources: [...e.sources, forwardSourceOf(d.book)] })
	)
}

/** What became of a document: stored, refused by the laws it names (sorted), or skipped, its key refused before it. */
export type Verdict =
	| { readonly kind: "stored" }
	| { readonly kind: "refused"; readonly laws: ReadonlyArray<string> }
	| { readonly kind: "skipped" }

/** The laws a call's refusal names, by their ids, sorted, or its kind where it names none (a precheck's). */
const lawsOf = (refusal: CallError): ReadonlyArray<string> =>
	refusal._tag !== "refused" ? [refusal._tag] : idsOf(brokenLawsOf(refusal.refused), refusal._tag)

/** The laws a refusal's broken laws name: its own laws, or the laws above it where it names none of its own. */
const brokenLawsOf = (broken: BrokenLaws): ReadonlyArray<{ readonly id: string }> => {
	switch (broken.kind) {
		case "every":
		case "first":
		case "some":
			return broken.laws
		case "above":
			return broken.own === "every" ? broken.laws : broken.above
		case "missing":
			return []
	}
}

/** Law ids sorted, or `tag` where there are none. */
const idsOf = (laws: ReadonlyArray<{ readonly id: string }>, tag: string): ReadonlyArray<string> =>
	laws.length === 0
		? [tag]
		: Arr.sort(
				Arr.map(laws, (law) => law.id),
				(a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
			)

/** One document's call of `load`, as its once takes it. */
type LoadInput = ReturnType<typeof documentOf>

/** The served `load`'s once. */
type LoadOnce = (input: LoadInput) => Effect.Effect<unknown, CallError, CallDeadline>

/** `run` given the loader's Db of `installed`, opened through its login's served layer. */
const asLoader = <A, E, R>(
	installed: Installed,
	run: (load: LoadOnce) => Effect.Effect<A, E, R | CallDeadline>
) =>
	Effect.gen(function* () {
		const served = yield* servedFixture(installed, shelfAt(installed.declared).login)
		return yield* Effect.gen(function* () {
			const db = yield* Db.open(served.login.roles.loader, {})
			return yield* run((input) => db.workload.once.once(input)).pipe(bounded)
		}).pipe(withLayer(served.layer))
	})

/** A document's call: none where the store holds its facts, its refusal where the store refused them. */
const calledOnce = (load: LoadOnce, d: Document) =>
	load(documentOf(d)).pipe(
		Effect.map(() => Option.none<CallError>()),
		Effect.catchIf(isRefusal, (refusal) => Effect.succeedSome<CallError>(refusal))
	)

/**
 * The oracle: each document its own served call, in the batch's serial order, a document of a key refused before it
 * skipped (QTI's P2 loader).
 */
export const servedPath = (installed: Installed, batch: ReadonlyArray<Document>) =>
	asLoader(installed, (load) =>
		Effect.gen(function* () {
			const refusedBooks = new Set<number>()
			const verdicts: Array<Verdict> = []
			for (const d of batch) {
				if (refusedBooks.has(d.book)) {
					verdicts.push({ kind: "skipped" })
					continue
				}
				const answer = yield* calledOnce(load, d)
				if (Option.isSome(answer)) {
					refusedBooks.add(d.book)
					verdicts.push({ kind: "refused", laws: lawsOf(answer.value) })
				} else {
					verdicts.push({ kind: "stored" })
				}
			}
			return verdicts
		})
	)

/**
 * The packed run of `pending` a call of the runner takes next: its first document and those after it up to the next the
 * batch cuts at. The runner cuts each call into applies itself (bytes, and a key of an upkeep unit an earlier document of
 * an apply writes); the batch's cuts are the driver's, one call a wave.
 */
const packedOf = (
	pending: ReadonlyArray<number>,
	batch: ReadonlyArray<Drawn>
): ReadonlyArray<number> => {
	const rest = Arr.drop(pending, 1)
	const cutAt = Arr.findFirstIndex(rest, (i) => defined(batch[i], "an index within its array").cut)
	return [
		...Arr.take(pending, 1),
		...Arr.take(
			rest,
			Option.getOrElse(cutAt, () => rest.length)
		)
	]
}

/**
 * Whether the call that starts at `d` can be killed mid-write: `d` founds a shelved book, so its apply inserts its Book
 * row, which a row the owner inserts and holds uncommitted makes it wait on.
 */
const killable = (d: Drawn): boolean =>
	d.crash && d.n === 0 && d.kind === "edition" && Arr.contains(shelvedBooks, d.book)

/** How a call the driver killed ended: killed while it waited on the owner's row, or done before it waited. */
export type Kill = "killed" | "done first"

/**
 * How a call that ran again after its kill met a second owner session founding the text its first document states:
 * `founded while it waited`, the founder's uncommitted rows of that text holding the call's insert of them until it
 * waited, then committed, so the call's insert met a key committed after its statement began; `done first`, the call
 * ended before it waited; `stored before`, the store held that text already and the founder held nothing.
 */
export type Race = "founded while it waited" | "done first" | "stored before"

/**
 * The bulk load: the batch's documents in its serial order, each packed run one call of the runner (adapter/load/run.ts
 * apply) on the installation owner's load session, through Shelf's loaded member `load` (its load file the login's
 * served compile's), each document's text its Document's JSON (shelf.facts.ts); a refused document's book's later
 * documents skipped, by the runner within its call (its refused unit's keys) and by the driver in the calls after it.
 * A call that starts at a killable document (`killable`) is first run against the owner's uncommitted row of its book
 * and its backend terminated while it waits on it, the store read before and after, then run again on a new session,
 * as a driver resumes a part whose session was lost, while a second owner session founds the text its first document
 * states and commits it once the call waits on it (`racedBy`). Answers each document's verdict, the call that
 * answered it (none for a skipped one), each kill with the tables it changed, and each race.
 */
export const appliedPath = (installed: Installed, batch: ReadonlyArray<Drawn>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const names = namesOf(installed)
		const shelf = shelfAt(installed.declared)
		const [served] = yield* servedLoadsOf(installed, shelf.login, shelf.login.workload)
		if (served === undefined) {
			return yield* Effect.die(new Error("Shelf's login serves its loaded member's load file"))
		}
		const opened = () => loginLoad(installed, shelf.login)
		let loading = yield* opened()
		const call = (run: ReadonlyArray<number>) =>
			apply(
				loading,
				served,
				{
					facts: shelfFacts,
					documents: Arr.map(run, (i) =>
						textOfDocument(defined(batch[i], "an index within its array"))
					)
				},
				{}
			).pipe(withLayer(NodeFileSystem.layer))
		const verdicts: Array<Verdict> = Arr.map(batch, (): Verdict => ({ kind: "skipped" }))
		const applies: Array<number> = Arr.map(batch, () => -1)
		const kills: Array<Readonly<{ kill: Kill; changed: ReadonlyArray<string> }>> = []
		const races: Array<Race> = []
		const killed = new Set<number>()
		const raced = new Set<number>()
		const refusedBooks = new Set<number>()
		let pending: ReadonlyArray<number> = Arr.map(batch, (_, i) => i)
		let at = 0
		while (pending.length > 0) {
			const run = packedOf(pending, batch)
			let done:
				| { readonly kind: "none" }
				| { readonly kind: "done"; readonly outcome: LoadOutcome } = {
				kind: "none"
			}
			const first = defined(run[0], "an index within its array")
			if (killable(defined(batch[first], "an index within its array")) && !killed.has(first)) {
				killed.add(first)
				const checker = yield* s.session({ ...ownerSession(), label: "the kill's reader" })
				const before = yield* tablesOf(checker, [0n, 0n])
				const blocker = yield* s.session({ ...ownerSession(), label: "the kill's blocker" })
				yield* blocker.begin
				yield* blocker.query(
					`INSERT INTO ${names.table(shelf.Book)} (${names.column(shelf.Book, "book")}, ${names.column(shelf.Book, "ordinal")}) VALUES (${defined(batch[first], "an index within its array").book}, 0)`,
					[]
				)
				const flight = yield* call(run).pipe(Effect.result, Effect.forkChild)
				const kill = yield* killWaiter(s.admin, flight)
				const ended = yield* Fiber.join(flight)
				yield* blocker.rollback
				const after = yield* tablesOf(checker, [0n, 0n])
				kills.push({ kill, changed: changedTables(before, after) })
				if (kill === "killed") {
					loading = yield* opened()
					continue
				}
				/** A call done before it waited applied the run already: its outcome is the run's, never sent again. */
				const finished = yield* Effect.fromResult(ended)
				done = { kind: "done", outcome: finished }
			}
			const racing = done.kind === "none" && killed.has(first) && !raced.has(first)
			if (racing) {
				raced.add(first)
			}
			const outcome =
				done.kind === "done"
					? done.outcome
					: racing
						? yield* Effect.map(
								racedBy(installed, batch, first, call(run)),
								({ race, outcome }) => {
									races.push(race)
									return outcome
								}
							)
						: yield* call(run)
			Arr.forEach(run, (i, j) => {
				const verdict = defined(outcome.verdicts[j], "each document of the call's verdict")
				switch (verdict.kind) {
					case "stored":
						verdicts[i] = { kind: "stored" }
						applies[i] = at
						break
					case "refused": {
						refusedBooks.add(defined(batch[i], "a document of the batch").book)
						/** The refusal as the served call answers it, the one reading both paths' verdicts take. */
						const answered = applyCallError(verdict.refusal)
						verdicts[i] = { kind: "refused", laws: lawsOf(answered) }
						applies[i] = at
						break
					}
					case "skipped":
						verdicts[i] = { kind: "skipped" }
						break
				}
			})
			pending = Arr.filter(
				Arr.drop(pending, run.length),
				(i) => !refusedBooks.has(defined(batch[i], "a document of the batch").book)
			)
			at += 1
		}
		return { verdicts, applies, kills, races }
	})

/**
 * `flight`, a call whose first document is `batch[first]`, `d`, run while a second owner session founds the text `d` states: the founder
 * inserts that text and its line as `d` states them (`d` an edition, so its text is one line of its own body) and holds
 * them uncommitted until the call waits on their key, then commits. The call's statement that inserts the text began
 * before that commit, so it meets a key committed after its snapshot: the load's insert stores nothing at it (ON
 * CONFLICT DO NOTHING), and the text stands as `d` states it, as the serial path, which writes `d` after the founding,
 * stores it. Answers how the race went and the call's outcome.
 */
const racedBy = <A, E, R>(
	installed: Installed,
	batch: ReadonlyArray<Drawn>,
	first: number,
	flight: Effect.Effect<A, E, R>
) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const names = namesOf(installed)
		const shelf = shelfAt(installed.declared)
		const found = Option.flatMap(Arr.get(batch, first), (d) => Arr.head(statedTextsOf(d)))
		if (Option.isNone(found)) {
			return yield* Effect.die(new Error("an edition states its own text"))
		}
		const stated = found.value
		const founder = yield* s.session({ ...ownerSession(), label: "the race's founder" })
		yield* founder.begin
		const held = yield* founder.values(
			`INSERT INTO ${names.table(shelf.Text)} (${names.column(shelf.Text, "text")}, ${names.column(shelf.Text, "body")}) VALUES (${stated.text}, ${stated.body}) ON CONFLICT DO NOTHING RETURNING 1::text`,
			[]
		)
		if (held.length === 0) {
			yield* founder.rollback
			const race: Race = "stored before"
			return { race, outcome: yield* flight }
		}
		yield* founder.query(
			`INSERT INTO ${names.table(shelf.TextLine)} (${names.column(shelf.TextLine, "text")}, ${names.column(shelf.TextLine, "line")}) VALUES (${stated.text}, 0)`,
			[]
		)
		const fiber = yield* Effect.forkChild(flight)
		const waited = yield* Effect.map(waiterOf(s.admin, fiber), Option.isSome)
		yield* founder.commit
		const outcome = yield* Fiber.join(fiber)
		const race: Race = waited ? "founded while it waited" : "done first"
		return { race, outcome }
	})

/** The tables two dumps of a database hold differently: either holds it alone, or the two hold other rows. */
const changedTables = (
	a: ReadonlyMap<string, ReadonlyArray<string>>,
	b: ReadonlyMap<string, ReadonlyArray<string>>
): ReadonlyArray<string> =>
	Arr.filter(Arr.dedupe([...a.keys(), ...b.keys()]), (table) =>
		Option.match(
			Option.all([Option.fromNullishOr(a.get(table)), Option.fromNullishOr(b.get(table))]),
			{
				onNone: () => true,
				onSome: ([x, y]) => !Arr.makeEquivalence(Equal.equals)(x, y)
			}
		)
	)

/**
 * The backend of the call `flight` once it waits on a lock, the one session of the database waiting on one; or none,
 * where the flight ends before any session waits.
 */
const waiterOf = <A, E>(
	admin: PgConnection,
	flight: Fiber.Fiber<A, E>
): Effect.Effect<Option.Option<string>, SqlError> =>
	awaitFact(
		Effect.gen(function* () {
			if (flight.pollUnsafe() !== undefined) {
				return Option.some(Option.none<string>())
			}
			const waiting = yield* admin.queryValues(
				"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'",
				[]
			)
			return Option.map(Arr.head(waiting), (row) => Option.some(String(row[0])))
		})
	)

/** The call `flight` killed while it waits on a lock (`waiterOf`), its backend terminated; or none, done first. */
const killWaiter = <A, E>(
	admin: PgConnection,
	flight: Fiber.Fiber<A, E>
): Effect.Effect<Kill, SqlError> =>
	Effect.flatMap(
		waiterOf(admin, flight),
		Option.match({
			onNone: () => Effect.succeed<Kill>("done first"),
			onSome: (pid) =>
				Effect.map(
					admin.queryValues("SELECT pg_catalog.pg_terminate_backend($1::int4)::text", [pid]),
					(): Kill => "killed"
				)
		})
	)

/** The database clock, in microseconds since the epoch. */
export const clockOf = (owner: RawSession) =>
	Effect.map(
		owner.values("SELECT (extract(epoch FROM clock_timestamp()) * 1000000)::int8::text", []),
		(rows) => BigInt(String(rows[0]?.[0]))
	)

/**
 * The columns a session's own facts fill, no write's: a seal's run mark (`__judged`, a founding row's), and the
 * installation's register of its sealed sessions (`__sessions`, each session's backend, start and secret), which a
 * driver's reconnect after a lost call adds to; read as `*`, and the register not at all.
 */
const sessionFacts: ReadonlySet<string> = new Set(["__judged"])
const sessionRegister = "__sessions"

/**
 * Every table of an installation's database but its session register, each its rows as text in the order of every
 * column, modulo the server's instants: every xid8 value (a transaction's identity) and every value of a session's own
 * facts (sessionFacts) as `*`, and every int8 value inside `window` (an instant of the database's clock during the case,
 * which no document states: every document's number is twelve orders below) as `*`. Keyed by the table's schema and
 * name; two clones of one template name their tables alike.
 */
export const tablesOf = (owner: RawSession, window: readonly [bigint, bigint]) =>
	Effect.gen(function* () {
		const columns = yield* owner.values(
			`SELECT n.nspname, c.relname, a.attname,
				CASE WHEN t.typtype = 'd' THEN (SELECT b.typname FROM pg_type b WHERE b.oid = t.typbasetype) ELSE t.typname END
			FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
			JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
			JOIN pg_type t ON t.oid = a.atttypid
			WHERE c.relkind IN ('r', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
				AND c.relname <> '${sessionRegister}'
			ORDER BY n.nspname, c.relname, a.attnum`,
			[]
		)
		const tables = new Map<
			string,
			{
				readonly schemaName: string
				readonly table: string
				readonly cols: ReadonlyArray<readonly [string, string]>
			}
		>()
		for (const [schemaName, table, column, type] of columns) {
			const key = `${String(schemaName)}.${String(table)}`
			const at = tables.get(key)
			tables.set(key, {
				schemaName: String(schemaName),
				table: String(table),
				cols: [...(at?.cols ?? []), [String(column), String(type)] as const]
			})
		}
		const quote = (name: string) => `"${Str.replaceAll('"', '""')(name)}"`
		const dumped = new Map<string, ReadonlyArray<string>>()
		for (const [key, { schemaName, table, cols }] of tables) {
			const exprs = Arr.map(cols, ([column, type]) =>
				type === "xid8" || sessionFacts.has(column)
					? `'*'`
					: type === "int8"
						? `CASE WHEN ${quote(column)}::int8 BETWEEN ${window[0]} AND ${window[1]} THEN '*' ELSE ${quote(column)}::text END`
						: `${quote(column)}::text`
			)
			const rows = yield* owner.values(
				`SELECT ROW(${Arr.join(exprs, ", ")})::text FROM ${quote(schemaName)}.${quote(table)} ORDER BY 1`,
				[]
			)
			dumped.set(
				key,
				Arr.map(rows, (row) => String(row[0]))
			)
		}
		return dumped
	})

/**
 * Two books founded in one apply over one text no document stated before, the second stating it with another body: a
 * sealed unit's key restated against an earlier document of the apply, which a drawn batch reaches seldom (its four
 * texts are mostly stored by an earlier apply).
 */
const restatedInApplyGen: Gen<ReadonlyArray<Drawn>> = (s) => {
	const text = s.draw(int(1, 4))
	const first = {
		crash: false,
		cut: false,
		book: 1,
		n: 0,
		text,
		pages: s.draw(int(0, 3)),
		states: [],
		sources: []
	} as const
	return [
		{ ...first, kind: "edition" },
		{ ...first, book: 2, pages: s.draw(int(0, 3)), kind: "text restated" }
	]
}

/**
 * Two books' first editions in one apply contending for one ordinal, Book's non-key UNIQUE (shelf.documents.ts
 * `ordinal taken`): book 1 taking book 2's ordinal and book 2's own first edition, in either order, so the second is
 * refused by that unique's law against an earlier document of its apply.
 */
const takenInApplyGen: Gen<ReadonlyArray<Drawn>> = (s) => {
	const first = {
		crash: false,
		cut: false,
		n: 0,
		text: s.draw(int(1, 4)),
		pages: s.draw(int(0, 3)),
		states: [],
		sources: []
	} as const
	const taking = { ...first, book: 1, kind: "ordinal taken" } as const
	const taken = { ...first, book: 2, kind: "edition" } as const
	return s.draw(element([true, false])) ? [taking, taken] : [taken, taking]
}

/**
 * One book's first three editions, its second holding its source's lead citation and its third claiming it too
 * (shelf.documents.ts `lead claimed`), the third in the second's apply or cut into an apply after it: so the third is
 * refused by Citation's guarded UNIQUE against an earlier document of its apply or against the store, while the unled
 * citations beside it are not.
 */
const leadGen: Gen<ReadonlyArray<Drawn>> = (s) => {
	const cutThird = s.draw(element([true, false]))
	const edition = (n: number, kind: Document["kind"]): Drawn => ({
		crash: false,
		cut: n === 2 && cutThird,
		book: 1,
		n,
		text: s.draw(int(1, 4)),
		pages: s.draw(int(0, 3)),
		states: [],
		sources: [],
		kind
	})
	return [edition(0, "edition"), edition(1, "edition"), edition(2, "lead claimed")]
}

/**
 * An edition whose sends restate its note (shelf.documents.ts `note restated`) and its exact repeat, which sends the
 * edition's own note, in one apply or cut into the next: the repeat is refused by Sent's key, the relation parameter's,
 * against an earlier document of its apply or against the store.
 */
const noteGen: Gen<ReadonlyArray<Drawn>> = (s) => {
	const first: Drawn = {
		crash: false,
		cut: false,
		book: 1,
		n: 0,
		text: s.draw(int(1, 4)),
		pages: s.draw(int(0, 3)),
		states: [],
		sources: [],
		kind: "note restated"
	}
	return [first, { ...first, cut: s.draw(element([true, false])), kind: "repeat" }]
}

/**
 * A batch: a drawn one, or one in eleven each the documents of `restatedInApplyGen`, `takenInApplyGen`, `leadGen` or
 * `noteGen`.
 */
export const batchGen: Gen<ReadonlyArray<Drawn>> = (s) =>
	s.draw(
		weighted<ReadonlyArray<Drawn>>([
			[7, drawnBatchGen],
			[1, restatedInApplyGen],
			[1, takenInApplyGen],
			[1, leadGen],
			[1, noteGen]
		])
	)

/**
 * Whether the installation's native FK of Citation's source into Source is DEFERRABLE INITIALLY DEFERRED, as Shelf's
 * containment stated at the level above both relations plans it (shelf.fixtures.ts): the deferred-FK case rests on it.
 */
export const citationDeferred = (owner: RawSession, installed: Installed) =>
	Effect.map(
		owner.values(
			`SELECT 1::text FROM pg_catalog.pg_constraint
			WHERE contype = 'f' AND conrelid = '${namesOf(installed).table(shelfAt(installed.declared).Citation)}'::regclass
			HAVING coalesce(bool_and(condeferrable AND condeferred), false)`,
			[]
		),
		(rows) => rows.length > 0
	)
