/**
 * What lock-budgets.test.ts reads: the loader shape, the two servers it is run on, its cases, and a case's run.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Aimed, aimed, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { NeedFailed } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Layer } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { login, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import {
	type CallInput,
	callStatements,
	type InstalledShape,
	installedShapeOf,
	type Shape,
	writeBegin
} from "#test/pg/isolation/support/race.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { TlsMember } from "#test/support/cluster.ts"
import { installGenerated, replaceMigrated } from "#test/support/install-migrate.ts"
import { openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { every, everyRelation, exploreEnv } from "#test/support/schedules/interleave.ts"
import { ownMember } from "#test/support/schedules/own-cluster.ts"
import { type Explained, type RaceTxn, runSerialRace } from "#test/support/schedules/serial.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The lock tables the two servers hold a transaction (max_locks_per_transaction): QTI's two settings, the server it
 * runs on now and the one it may be raised to (QTI-V1-NAMES.txt 4, "Test both lock budgets"), each a cluster of the
 * test's own (own-cluster.ts), since the setting is the server's, read at every borrow, and no session sets it.
 */
export const servers = [256, 1024] as const

export type Server = (typeof servers)[number]

/** The most documents one loader call states: QTI's batch (its loader's 64 documents a call). */
export const batchDocuments = 64

/** The pieces a document locks: QTI's loader's keys of a document, about four. */
export const documentPieces = 4

/**
 * A document's piece, each its own key of the bulk unit Piece, so a call of `d` documents of `p` pieces each borrows
 * d × p keys of one bulk kind, as QTI's loader borrows about four keys a document.
 */
const Piece = relation("Piece", { doc: int8, part: int8 }, ["doc", "part"])

/**
 * The loader shape under `name`: Piece under the bulk unit Piece, the role `loader` inserting pieces, its one member
 * `load` a call of whole documents, served by the login `app`.
 */
const loaderShape = (name: string): Shape => {
	const base = schema(name, [Piece], [unit("Piece", { doc: int8, part: int8 }, "bulk")])
	const loader = role(
		base,
		"loader",
		{ Piece },
		{ writes: { Piece: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insert(loader.relations.Piece, [])
	return {
		schema: base,
		roles: { loader },
		login: login(base, "app", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(loader, { load })]
		})
	}
}

/** One loader call: `documents` documents from document `from` on, `pieces` pieces each. */
interface Batch {
	readonly from: number
	readonly documents: number
	readonly pieces: number
}

/**
 * A case: the server, a first loader call, and a second sent beside it, at the first's documents (the same keys, which
 * every server serializes) or at the documents after them (keys apart, which run beside each other where the budget
 * holds both calls' keys).
 */
export interface BudgetCase {
	readonly server: Server
	readonly first: Batch
	readonly second: Batch
	readonly keys: "shared" | "apart"
}

/** A call's documents, up to QTI's batch, and its pieces each, up to QTI's: weighted to the whole batch. */
const batchOf =
	(from: number): Gen<Batch> =>
	(s) => ({
		from,
		documents: s.draw(
			weighted([
				[1, int(1, batchDocuments)],
				[1, element([batchDocuments] as const)]
			])
		),
		pieces: s.draw(
			weighted([
				[1, int(1, documentPieces)],
				[1, element([documentPieces] as const)]
			])
		)
	})

/** A case on `server`, its second call at the first's documents or after them, its first call drawn by `first`. */
const caseOn =
	(server: Server, keys: BudgetCase["keys"], first: Gen<Batch>): Gen<BudgetCase> =>
	(s) => {
		const drawn = s.draw(first)
		return {
			server,
			first: drawn,
			second: s.draw(batchOf(keys === "shared" ? 0 : drawn.documents)),
			keys
		}
	}

/** A first call of QTI's whole batch: 64 documents of four pieces. */
const wholeBatch: Gen<Batch> = () => ({
	from: 0,
	documents: batchDocuments,
	pieces: documentPieces
})

/** Any case: either server, either keys, every size of call. */
const anyCase: Gen<BudgetCase> = (s) =>
	s.draw(
		caseOn(s.draw(element(servers)), s.draw(element(["shared", "apart"] as const)), batchOf(0))
	)

/**
 * The cases, aimed at each situation: a whole batch at each server; writers of one key at each server; writers of keys
 * apart behind a whole batch at 256, which escalates; and writers of keys apart at 1024, every call of which fits its
 * budget there (at most 64 × 4 keys, past which no reserve a write of the shape takes leaves 1024 short).
 */
export const budgetCases: Aimed<BudgetCase, BudgetFeature> = aimed(anyCase, {
	"a whole batch escalated at 256": caseOn(256, "apart", wholeBatch),
	"a whole batch taking its keys at 1024": caseOn(1024, "apart", wholeBatch),
	"writers of one key serialized at 256": caseOn(256, "shared", batchOf(0)),
	"writers of one key serialized at 1024": caseOn(1024, "shared", batchOf(0)),
	"writers of keys apart serialized by an escalated kind at 256": caseOn(256, "apart", wholeBatch),
	"writers of keys apart beside each other at 1024": caseOn(1024, "apart", batchOf(0))
})

/** What a case reached. */
export type BudgetFeature =
	| "a whole batch escalated at 256"
	| "a whole batch taking its keys at 1024"
	| "writers of one key serialized at 256"
	| "writers of one key serialized at 1024"
	| "writers of keys apart serialized by an escalated kind at 256"
	| "writers of keys apart beside each other at 1024"

/** A call's input: its documents' pieces as facts. */
const inputOf = (batch: Batch): CallInput => ({
	kind: "facts",
	facts: {
		insert: {
			Piece: Arr.flatten(
				Array.from({ length: batch.documents }, (_, d) =>
					Array.from({ length: batch.pieces }, (_, part) => ({
						doc: BigInt(batch.from + d),
						part: BigInt(part)
					}))
				)
			)
		}
	},
	params: {}
})

/** The keys a call borrows of Piece: one a piece. */
const keysOf = (batch: Batch): number => batch.documents * batch.pieces

/**
 * Whether a call of `batch` escalates on a server of `locks` a transaction, by the borrow function's claim
 * (write/borrow/function.ts, flight.ts CallLocks): Piece, its one bulk kind, is taken shared before its n keys while
 * `(n + 1) × 1 <= locks - reserve - 0`, its other units' keys none and nothing borrowed before in its transaction; else
 * Piece's own lock exclusive alone.
 */
const escalates = (batch: Batch, locks: number, reserve: number): boolean =>
	keysOf(batch) + 1 > locks - reserve

/**
 * The advisory locks a backend holds, by form: a kind's own, the two-key form of its root's ledger head and its class
 * (objsubid 2, write/borrow/lock.ts), by mode; and its keys, the one-key form (objsubid 1).
 */
const heldQuery = `SELECT l.objsubid::int4, l.mode, pg_catalog.count(*)::int4 FROM pg_catalog.pg_locks AS l WHERE l.locktype = 'advisory' AND l.pid = $1 AND l.granted GROUP BY 1, 2 ORDER BY 1, 2`

/** What a call holds once its statements ran: its kind's own lock's mode, or none, and its keys. */
interface Held {
	readonly kind: "ExclusiveLock" | "ShareLock" | "none"
	readonly kinds: number
	readonly keys: number
}

/**
 * The cluster of `server` a transaction, up for the worker (own-cluster.ts ownMember): every case of the worker over it
 * takes the member, each in a database of its own (Substrate.memberLayer).
 *
 * @limitKind measured
 * @owner test/pg/migrate/lock-budgets.test.ts
 * @unit CPU milliseconds of one open: a throwaway cluster's settle on disk, its template among it
 * @scope one open of each server's need per worker
 * @evidence the run's own record, ~/.cache/toolchain-test/runs/3522668247-2973042.json (`readyingCpu` of the
 *   property's row), and its log, ~/.cache/grizzle-reset/evidence/V1-PG-FAIL/gate-budgets5-failures1.log
 * @observed 2026-12-14 UTC, the property's first green run
 * @environment metis-box, Ubuntu 26.04 on arm64 in AWS, 64 cores, shared with the reset's other lanes; PostgreSQL 19.0
 *   clusters of the test's own on disk (postgres@grizzle-v1-pg-fail-256-76b2317f-0, -1024-a8d14d88-0)
 * @workload the property's 333 cases on 32 workers, every worker that ran a case opening both servers' needs
 * @result 22,030 ms of CPU readying the property, summed over every worker that readied it
 * @decision the sum over every worker, which bounds any one worker's open of either need, rounded up; no headroom
 * @revalidate a cluster in memory; a change of the template or the settle; a PostgreSQL repin; another machine
 */
const clusterOpenBudget = 23_000

export const serverNeed = (server: Server) => ({
	key: `lock-budgets/${server}`,
	budget: clusterOpenBudget,
	runNeeds: [],
	open: ownMember(server).pipe(
		Effect.mapBoth({
			onFailure: (error) =>
				NeedFailed.make({
					need: `the cluster of ${server} locks a transaction`,
					message: Cause.fail(error).pipe(Cause.pretty)
				}),
			onSuccess: (member) => Effect.succeed(member)
		})
	)
})

/**
 * Runs `c` on `member`, the cluster of its server, in a database of its own: the loader shape installed as `grizzle
 * generate` drafts and serves it, then
 *
 * - the server's lock table read, which must be the case's;
 * - the first call alone, its statements run in a transaction of the loader's world as its served write sends them,
 *   its advisory locks read, then rolled back: Piece's own lock exclusive alone where it escalates by its served
 *   reserve and the server's table, else Piece's own lock shared and its every key;
 * - the two calls raced in every interleaving through the one concurrency driver and its serial reference
 *   (schedules/serial.ts runSerialRace), each a direct transaction begun as every served write begins: every run is
 *   explained by a serial order, every call commits, and some run sees one call wait on the other's advisory lock
 *   exactly where the two meet: at a key both take, or at Piece's own lock where either escalates.
 *
 * `note` sees what the case reached.
 */
export const runBudget = (member: TlsMember, c: BudgetCase, note: (f: BudgetFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const services = yield* Layer.build(Substrate.memberLayer(member))
			yield* budgetRun(c, note).pipe(Effect.provideContext(services))
		})
	)

/** runBudget's case on the Substrate of its server's cluster. */
const budgetRun = (c: BudgetCase, note: (f: BudgetFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const generated = yield* installGenerated(
				(name) => {
					const shape = loaderShape(name)
					return { schema: shape.schema, logins: [shape.login] }
				},
				{ label: "lockbudget", ambient: ordinarySession }
			)
			const s: InstalledShape = yield* installedShapeOf(
				loaderShape(generated.installed.key),
				generated
			)
			const setting = yield* substrate.admin.queryValues(
				"SELECT pg_catalog.current_setting('max_locks_per_transaction')::int4",
				[]
			)
			assert.deepEqual(
				Arr.map(setting, ([locks]) => Number(locks)),
				[c.server],
				"the cluster's lock table is the case's server's"
			)
			const change = defined(s.changes.get("loader")?.get("load"), "the loader's load")
			const reserve = change.entry.program.locks.reserve
			const loaderWorld = s.installed.world(defined(s.shape.roles["loader"], "loader"))
			const statementsOf = (batch: Batch, session: string) =>
				callStatements(s, { session, role: "loader", member: "load", input: inputOf(batch) })

			const alone = yield* openActors(substrate, { alone: { kind: "raw", as: loaderWorld } })
			const begun = yield* alone.alone.perform(writeBegin(s))
			assert.equal(begun._tag, "Ok", "the first call begins alone")
			for (const sql of yield* statementsOf(c.first, "alone")) {
				const ran = yield* alone.alone.perform({ _tag: "Sql", sql })
				assert.equal(ran._tag, "Ok", `the first call's statement runs alone: ${sql}`)
			}
			const rows = yield* substrate.admin.queryValues(heldQuery, [alone.alone.pid])
			const kinds = Arr.filter(rows, ([form]) => Number(form) === 2)
			const held: Held = {
				kind: Arr.match(kinds, {
					onEmpty: () => "none" as const,
					onNonEmpty: ([[, mode]]) => (mode === "ExclusiveLock" ? "ExclusiveLock" : "ShareLock")
				}),
				kinds: kinds.length,
				keys: Arr.reduce(
					Arr.filter(rows, ([form]) => Number(form) === 1),
					0,
					(sum, [, , n]) => sum + Number(n)
				)
			}
			yield* alone.alone.perform({ _tag: "Rollback" })
			const escalated = escalates(c.first, c.server, reserve)
			assert.deepEqual(
				held,
				escalated
					? { kind: "ExclusiveLock", kinds: 1, keys: 0 }
					: { kind: "ShareLock", kinds: 1, keys: keysOf(c.first) },
				`a call of ${keysOf(c.first)} keys under ${c.server} locks a transaction and a reserve of ${reserve} holds Piece's own lock exclusive alone exactly where (n + 1) > locks - reserve`
			)
			if (c.first.documents === batchDocuments && c.first.pieces === documentPieces) {
				note(escalated ? "a whole batch escalated at 256" : "a whole batch taking its keys at 1024")
				if (escalated !== (c.server === 256)) {
					return yield* Effect.die(
						new Error(
							`a whole batch of ${batchDocuments} documents at ${documentPieces} pieces, reserve ${reserve}, escalated ${escalated} at ${c.server}: the shape no longer stands on QTI's sides of the bound`
						)
					)
				}
			}

			const actors = yield* openActors(substrate, {
				s0: { kind: "raw", as: loaderWorld },
				s1: { kind: "raw", as: loaderWorld }
			})
			const env = yield* exploreEnv(substrate)
			const txnOf = (batch: Batch, session: "s0" | "s1") =>
				Effect.map(statementsOf(batch, session), (statements): RaceTxn<never> => ({
					kind: "direct",
					session,
					begin: writeBegin(s),
					statements: Arr.map(statements, (sql) => ({ sql, footprint: everyRelation })),
					end: "commit"
				}))
			const txns = [yield* txnOf(c.first, "s0"), yield* txnOf(c.second, "s1")] as const
			const refused: Array<string> = []
			let waited = false
			yield* runSerialRace(
				env,
				{ direct: actors, grizzle: {} },
				{
					name: `lock budget ${c.server}: ${keysOf(c.first)} keys beside ${keysOf(c.second)} keys, ${c.keys}`,
					txns,
					reset: Effect.provideService(replaceMigrated(s.installed, {}), Substrate, substrate),
					state: Effect.map(
						env.observer.queryValues(
							`SELECT ${s.names.column(Piece, "doc")}::text || ',' || ${s.names.column(Piece, "part")}::text FROM ${s.names.table(Piece)}`,
							[]
						),
						(rows) => Arr.map(rows, (row) => Arr.map(row, textOfValue))
					)
				},
				every,
				(explained: Explained<never>) => {
					if (Arr.some(explained.run.waits, (w) => w.lock === "advisory" && w.holders.length > 0)) {
						waited = true
					}
					for (const [session, end] of explained.ends) {
						if (end.kind !== "committed") {
							refused.push(
								`${session} ${end.kind} in the run ${Arr.join(explained.run.order, ", ")}`
							)
						}
					}
				}
			)
			assert.deepEqual(refused, [], "every call of every run commits")
			const meet = c.keys === "shared" || escalated || escalates(c.second, c.server, reserve)
			assert.equal(
				waited,
				meet,
				meet
					? "two calls that meet at a key or at an escalated kind's own lock serialize: some run waits on the other's advisory lock"
					: "two calls of keys apart within the budget run beside each other: no run waits on an advisory lock"
			)
			if (c.keys === "shared") {
				note(
					c.server === 256
						? "writers of one key serialized at 256"
						: "writers of one key serialized at 1024"
				)
			} else if (meet && c.server === 256) {
				note("writers of keys apart serialized by an escalated kind at 256")
			} else if (!meet && c.server === 1024) {
				note("writers of keys apart beside each other at 1024")
			}
		})
	)
