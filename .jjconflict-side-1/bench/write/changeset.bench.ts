import { indices } from "@bjornpagen/grizzle-text/base/array"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { Array as Arr, Effect, Option, Record as Rec, type Scope } from "effect"
import {
	type CaseRecord,
	defineGate,
	equivalence,
	mechanism,
	type VerdictInput
} from "#bench/harness/gate.ts"
import { type RetryPolicy, retried } from "#bench/harness/load.ts"
import { type Fixture, fill, settle } from "#bench/query/support/kit.ts"
import {
	attemptLabel,
	installWrites,
	labelText,
	loadedByOwner,
	type ObservedApply,
	observedChange,
	observedConservative,
	type OpenedDb,
	type ObservedStatement,
	type ObservedValue,
	loginRoleOf,
	oneRow,
	openFull,
	readBackRows,
	timedSamples,
	warmedOnce,
	writesOf,
	writtenInPlace
} from "#bench/write/support/writes.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { mutable, relation as defineRelation, schema, unit } from "#compiler/public/schema.ts"
import type { SqlError } from "#test/support/pg.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { programWrites } from "#test/support/worlds.ts"

/**
 * R35: realize a described ChangeSet in one statement where one snapshot suffices.
 *
 * "The single-statement and sequential realizations produce the same final states, outcomes, and reads under the write
 * compiler's concurrency schedules, including two concurrent appliers whose described members overlap. Measure the
 * carrier's catalog cost per transaction against declaring the target `mutable`, which realizes a `put` as one
 * statement outside the exceptions above, needs no carrier, and changes nothing else".
 *
 * The compiler realizes a stratum in one statement where one snapshot suffices: writes of distinct relations, at least
 * two, whose members all read the stratum's starting state (write/schedule/plan.ts, write/program/single.ts); every
 * other stratum sequentially. This gate measures both:
 *
 * - a described put with a read-back of the row it puts, on its open target, Account mutable inside its unit (one
 *   statement that updates in place): the statements its program holds, by their steps, the catalog rows a transaction
 *   writes (read from pg_stat_sys_tables after the measuring Db's backend exits, which reports its counters), and the
 *   operation's time; and concurrent appliers whose described members overlap, which must apply every accepted credit
 *   exactly once. The carrier the requirement measures against is gone with the immutable target it served: a closed
 *   relation, the default, is never put, its facts inserted, never changed or deleted;
 * - a described post, every pending amount of an account becoming a ledger entry and leaving the pending set, with a
 *   read-back of the posted entries: an insert of Entry and a deletion of Pending in one stratum, one statement, and the
 *   same ChangeSet in the program's conservative realization, every statement in sequence, which the write oracle
 *   compares against: its statements, catalog rows and time in each, the same outcomes, counts, reads and final state
 *   on distinct accounts, and concurrent overlapping appliers posting one account in each, of which exactly one posts
 *   the account's entries and every other ends no-change or in a TransientFailure.
 */
const Account = defineRelation("Account", { id: int8, balance: int8 }, ["id"])
const Pending = defineRelation("Pending", { id: int8, account: int8, amount: int8 }, ["id"])

const Entry = defineRelation("Entry", { id: int8, account: int8, amount: int8 }, ["id"])
const relations = { Account, Pending, Entry } as const
/** The ledger: Account, which a credit puts, and Pending, which a post deletes, open in the unit of their id. */
const build = (name: string) =>
	schema(name, Rec.values(relations), [
		unit("Id", { id: int8 }),
		mutable(Account),
		mutable(Pending)
	])
type LedgerSchema = ReturnType<typeof build>

/**
 * The described put: credit `amount` to account `id`, reading its balance; the read-back reads the row it put. The
 * credited balance is an exact integer, narrowed back into the bigint field under a guard that it fits; a credit past
 * bigint's range leaves the balance as it was.
 */
const credit = (s: LedgerSchema) =>
	ChangeSet.empty(s)
		.put(
			Account,
			query(s).rule((r) => {
				const { balance } = v(Account, "account")
				return r.match(Account, { id: r.param("id", Account.fields.id), balance }).find({
					id: r.param("id", Account.fields.id),
					balance: Logic.when(
						Num.within(
							Num.add(balance, r.param("amount", int8)),
							-9223372036854775808n,
							9223372036854775807n
						),
						(credited) => Type.cast(credited, int8),
						balance
					)
				})
			})
		)
		.read("after", (d) =>
			query(s).rule((r) => {
				const { id, balance } = v(d.added(Account), "addedAccount")
				return r.match(d.added(Account), { id, balance }).find({ id, balance })
			})
		)

/**
 * The post: every pending amount of account `account` becomes an entry and leaves the pending set, the posted entries
 * read back. Writes of two relations whose members read the stratum's starting state: one statement.
 */
const post = (s: LedgerSchema) => {
	const pending = () =>
		query(s).rule((r) => {
			const { id, account, amount } = v(Pending, "pending")
			return r
				.match(Pending, { id, account, amount })
				.where(r.eq(account, r.param("account", Pending.fields.account)))
				.find({ id, account, amount })
		})
	return ChangeSet.empty(s)
		.insert(Entry, pending())
		.delete(Pending, pending())
		.read("posted", (d) =>
			query(s).rule((r) => {
				const { id, account, amount } = v(d.added(Entry), "addedEntry")
				return r.match(d.added(Entry), { id, account, amount }).find({ id, account, amount })
			})
		)
}

interface Options extends Readonly<Record<string, unknown>> {
	readonly accounts: number
	readonly samples: number
	/** Concurrent appliers on one account, and the credits each applies. */
	readonly appliers: number
	readonly credits: number
	/** The pending amounts of each account the post moves into the ledger. */
	readonly pendingPerAccount: number
	/** The appliers' and posters' retry policy, an application's own. */
	readonly retry: RetryPolicy
}

const catalogTables = ["pg_class", "pg_attribute", "pg_type", "pg_depend"] as const

type CountRow = readonly [count: string]
type PidRow = readonly [pid: string]
type BalanceRow = readonly [balance: string]

/**
 * The tuples inserted into the catalogs a temporary relation writes, in this database, as the statistics report them.
 */
const catalogInserts = Effect.fn("catalogInserts")(function* (): Effect.fn.Return<
	number,
	SqlError,
	Substrate
> {
	const s = yield* Substrate
	const rows = yield* s.admin.queryValues(
		`SELECT COALESCE(pg_catalog.sum(n_tup_ins), 0)::text FROM pg_catalog.pg_stat_sys_tables WHERE schemaname = 'pg_catalog' AND relname = ANY ($1::text[])`,
		[`{${Arr.join(catalogTables, ",")}}`]
	)
	const [inserted] = trusted<CountRow>(oneRow(rows))
	return Number(inserted)
})

/** The backends of `login` in this database, by pid. */
const backendsOf = Effect.fn("backendsOf")(function* (
	login: string
): Effect.fn.Return<ReadonlyArray<number>, SqlError, Substrate> {
	const s = yield* Substrate
	const rows = yield* s.admin.queryValues(
		"SELECT pid::text FROM pg_catalog.pg_stat_activity WHERE usename = $1::name AND datname = pg_catalog.current_database()",
		[login]
	)
	return Arr.map(trusted<ReadonlyArray<PidRow>>(rows), ([pid]) => Number(pid))
})

/**
 * Returns once each backend of `pids`, whose client has closed it, has exited, and so reported its statistics, which a
 * backend does as it exits, before it leaves the process array and its process ends. pg_terminate_backend with a
 * timeout signals the ending backend and waits until no process has its pid (PostgreSQL 19's signalfuncs.c
 * pg_wait_until_termination), and answers at once for a pid no backend in the process array has any more. Its timeout
 * is no deadline of the bench's own: the longest delay a Node timer keeps (timerMaxMs), so a backend that never exits
 * is the operator's to interrupt.
 */
const exited = Effect.fn("exited")(function* (
	pids: ReadonlyArray<number>
): Effect.fn.Return<void, SqlError, Substrate> {
	const s = yield* Substrate
	yield* s.admin.queryValues(
		"SELECT pg_catalog.pg_terminate_backend(pid, $2::int8)::text FROM pg_catalog.unnest($1::int4[]) AS pid",
		[`{${Arr.join(Arr.map(pids, String), ",")}}`, String(gRuntime.timerMaxMs)]
	)
})

const statementsText = (statements: ReadonlyArray<ObservedStatement>) =>
	Arr.join(
		Arr.map(statements, (x) => labelText(x.label)),
		", "
	)

export default defineGate({
	name: "write-changeset",
	gates: ["R35"],
	title:
		"A described ChangeSet in one statement where one snapshot suffices, and in sequence where it does not",
	scope:
		"A described put with a post-change read-back: statements, catalog rows per transaction and time on its open " +
		"target, and concurrent overlapping appliers; a described post of two " +
		"relations in one statement against its sequential conservative realization: statements, catalog rows, time, " +
		"outcomes, reads, final state, and concurrent overlapping appliers in each.",
	phases: ["operationMs"],
	options: {
		full: {
			accounts: 10000,
			samples: 25,
			appliers: 8,
			credits: 10,
			pendingPerAccount: 5,
			retry: { times: 4, baseMs: 5 }
		},
		quick: {
			accounts: 100,
			samples: 3,
			appliers: 2,
			credits: 2,
			pendingPerAccount: 3,
			retry: { times: 4, baseMs: 5 }
		}
	} satisfies { readonly full: Options; readonly quick: Options },
	run: ({ options }) =>
		Effect.gen(function* () {
			const s = yield* Substrate
			const declared = build("Ledger")
			const ledger = yield* installWrites(declared, "benchcs", {
				programs: {},
				writes: programWrites(declared, { credit: credit(declared), post: post(declared) }),
				logins: () => []
			})
			const Ledger = build(ledger.installed.declared)
			const seed = <F>(fx: Fixture<F>) =>
				Effect.gen(function* () {
					yield* fill(fx, "Account", options.accounts, { id: "g::int8", balance: "0::int8" })
					yield* fill(fx, "Pending", options.accounts * options.pendingPerAccount, {
						id: "g::int8",
						account: `((g - 1) % ${options.accounts} + 1)::int8`,
						amount: "(g % 7 + 1)::int8"
					})
					yield* settle(fx)
				})
			yield* seed(ledger)
			/**
			 * Credits on fresh accounts, through a Db of its own of `login`, whose backends report their counters as they
			 * exit, which the catalog reading waits for (exited). The reading feeds only the catalog measure, never a check.
			 */
			const measure = <E>(
				login: string,
				open: Effect.Effect<OpenedDb, E, Substrate | Scope.Scope>,
				changes: unknown
			) =>
				Effect.gen(function* () {
					const before = yield* catalogInserts()
					const others = yield* backendsOf(login)
					const run = yield* Effect.scoped(
						Effect.gen(function* () {
							const db = yield* open
							const change = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
							const timed = yield* timedSamples(
								options.samples,
								(i) => change.apply({ id: BigInt(i + 1), amount: 5n }),
								1
							)
							const live = yield* backendsOf(login)
							const backends = Arr.difference(live, others)
							return { timed, statements: change.statements, backends }
						})
					)
					yield* exited(run.backends)
					const after = yield* catalogInserts()
					return {
						timed: run.timed,
						statements: run.statements,
						catalogPerTransaction: (after - before) / (options.samples + 1)
					}
				})
			const putRun = yield* measure(loginRoleOf(ledger), openFull(ledger, Ledger), credit(Ledger))
			const accountWrites = writesOf(putRun.statements, Account.name)

			/** Two concurrent appliers whose described members overlap: every applier credits the same account. */
			const overlap = <F, E>(
				fx: Fixture<F>,
				open: () => Effect.Effect<OpenedDb, E, Substrate | Scope.Scope>,
				changes: unknown
			) =>
				Effect.scoped(
					Effect.gen(function* () {
						const dbs = yield* Effect.forEach(
							Arr.map(indices(options.appliers), (i) => i),
							() => open()
						)
						const results = yield* Effect.forEach(
							dbs,
							(d) =>
								Effect.gen(function* () {
									const change = yield* observedChange(d, changes, attemptLabel, { kind: "none" })
									const apply = change.apply
									const out: Array<{ readonly last: ObservedApply; readonly retries: number }> = []
									for (let i = 0; i < options.credits; i++) {
										const credited = yield* retried(
											() => apply({ id: BigInt(options.accounts), amount: 1n }),
											(o) => o.attempted.transient,
											options.retry
										)
										out.push({ last: credited.last, retries: credited.retries.length })
									}
									return out
								}),
							{ concurrency: "unbounded" }
						)
						const rows = yield* s.admin.queryValues(
							`SELECT ${fx.column("Account", "balance")}::text FROM ${fx.table("Account")} WHERE ${fx.column("Account", "id")} = ${options.accounts}`,
							[]
						)
						const [balance] = trusted<BalanceRow>(oneRow(rows))
						const flat = results.flat()
						return {
							balance: BigInt(balance),
							values: Arr.map(flat, (o) => o.last.value),
							retries: Arr.reduce(flat, 0, (n, o) => n + o.retries)
						}
					})
				)
			const overlapping = yield* overlap(ledger, () => openFull(ledger, Ledger), credit(Ledger))
			/**
			 * A credit whose every attempt the caller's retries allow loses to a concurrent one ends in a TransientFailure and
			 * applies nothing; with many appliers on one row that is a lawful outcome, not a divergence. So the final balance
			 * must equal the accepted credits, every credit applied exactly once and none lost, and every credit
			 * must end accepted with its read-back, its one new row, or transient.
			 */
			const accepted = (o: typeof overlapping) =>
				Arr.filter(o.values, (x) => x.kind === "accepted").length
			const transient = (o: typeof overlapping) =>
				Arr.filter(o.values, (x) => x.kind === "transient").length
			const acceptedWithRow = (x: ObservedValue) =>
				x.kind === "transient" ||
				(x.kind === "accepted" && readBackRows(x.reads, "after").length === 1)
			const kinds = (o: typeof overlapping) =>
				Arr.join(
					Arr.map(o.values, (x) => x.kind),
					", "
				)
			/**
			 * The post in its single statement and in the conservative realization, through a Db of its own each, on distinct
			 * accounts: the single statement posts accounts 1 to samples + 1, the sequential one the next samples + 1, each
			 * sample after one warming post.
			 */
			const measurePost = Effect.fn("measurePost")(function* (
				realization: "single" | "sequential",
				first: number
			) {
				const login = loginRoleOf(ledger)
				const before = yield* catalogInserts()
				const others = yield* backendsOf(login)
				const run = yield* Effect.scoped(
					Effect.gen(function* () {
						const db = yield* openFull(ledger, Ledger)
						const change = yield* realization === "single"
							? observedChange(db, post(Ledger), attemptLabel, { kind: "none" })
							: observedConservative(db, post(Ledger), attemptLabel)
						const timed = yield* timedSamples(
							options.samples,
							(i) => change.apply({ account: BigInt(first + i + 1) }),
							1
						)
						const live = yield* backendsOf(login)
						const backends = Arr.difference(live, others)
						return { timed, statements: change.statements, backends }
					})
				)
				yield* exited(run.backends)
				/** As for the credits: the reading once the Db's backends have exited, which feeds only the catalog measure. */
				const after = yield* catalogInserts()
				return {
					timed: run.timed,
					statements: run.statements,
					catalogPerTransaction: (after - before) / (options.samples + 1)
				}
			})
			const single = yield* measurePost("single", 1)
			const sequential = yield* measurePost("sequential", options.samples + 2)
			/** The accounts each realization posted, and the facts left: pending amounts and entries of those accounts. */
			const posted = (first: number) => Arr.map(indices(options.samples + 1), (i) => first + i)
			const postedCount = Effect.fn("postedCount")(function* (
				relation: "Pending" | "Entry",
				accounts: ReadonlyArray<number>
			) {
				const rows = yield* s.admin.queryValues(
					`SELECT pg_catalog.count(*)::text FROM ${ledger.table(relation)} WHERE ${ledger.column(relation, "account")} = ANY ($1::int8[])`,
					[`{${Arr.join(Arr.map(accounts, String), ",")}}`]
				)
				const [n] = trusted<CountRow>(oneRow(rows))
				return Number(n)
			})
			const finalPosts = {
				single: {
					pending: yield* postedCount("Pending", posted(1)),
					entries: yield* postedCount("Entry", posted(1))
				},
				sequential: {
					pending: yield* postedCount("Pending", posted(options.samples + 2)),
					entries: yield* postedCount("Entry", posted(options.samples + 2))
				}
			}
			/**
			 * A post's outcome as it must be: accepted, the account's pending amounts each added to Entry and deleted from
			 * Pending, and the read-back its new entries, all of that account.
			 */
			const postedWhole = (o: ObservedApply): boolean => {
				const value = o.value
				if (value.kind !== "accepted") {
					return false
				}
				const of = (relation: string) => Arr.findFirst(value.counts, (c) => c.relation === relation)
				const n = BigInt(options.pendingPerAccount)
				return (
					Option.exists(of("Entry"), (c) => c.added === n) &&
					Option.exists(of("Pending"), (c) => c.deleted === n) &&
					readBackRows(value.reads, "posted").length === options.pendingPerAccount
				)
			}
			/**
			 * Concurrent appliers posting one account, each once, retried on the caller's side while transient: the single
			 * statement on the last account, the sequential realization on the one before it.
			 */
			const overlapPost = Effect.fn("overlapPost")(function* (
				realization: "single" | "sequential",
				account: number
			) {
				const dbs = yield* Effect.forEach(
					Arr.map(indices(options.appliers), (i) => i),
					() => openFull(ledger, Ledger)
				)
				const values = yield* Effect.forEach(
					dbs,
					(d) =>
						Effect.gen(function* () {
							const change = yield* realization === "single"
								? observedChange(d, post(Ledger), attemptLabel, { kind: "none" })
								: observedConservative(d, post(Ledger), attemptLabel)
							const done = yield* retried(
								() => change.apply({ account: BigInt(account) }),
								(o) => o.attempted.transient,
								options.retry
							)
							return done.last
						}),
					{ concurrency: "unbounded" }
				)
				return {
					values,
					pending: yield* postedCount("Pending", [account]),
					entries: yield* postedCount("Entry", [account])
				}
			}, Effect.scoped)
			const overlapSingle = yield* overlapPost("single", options.accounts)
			const overlapSequential = yield* overlapPost("sequential", options.accounts - 1)
			/**
			 * Exactly one applier posts the account's amounts; every other ends no-change, finding none left, or in a
			 * TransientFailure once the caller's retries ran out; the account ends with its entries and no pending amount.
			 */
			const postedOnce = (o: typeof overlapSingle): boolean =>
				Arr.filter(o.values, postedWhole).length === 1 &&
				Arr.every(
					o.values,
					(x) => postedWhole(x) || x.value.kind === "no-change" || x.value.kind === "transient"
				) &&
				o.pending === 0 &&
				o.entries === options.pendingPerAccount
			const postKinds = (o: typeof overlapSingle) =>
				Arr.join(
					Arr.map(o.values, (x) => x.value.kind),
					", "
				)
			const singleWrites = Arr.flatMap(single.statements, (x) =>
				x.label.kind === "single" ? [x.label] : []
			)
			const sequentialWrites = Arr.flatMap(sequential.statements, (x) =>
				x.label.kind === "write" ? [x.label] : []
			)

			const cases: Array<CaseRecord<"R35">> = [
				{
					name: "a described put with a post-change read-back, open target",
					gates: ["R35"],
					conditions: {
						workload:
							"a served member's apply of a described put crediting one account, Account mutable inside its unit, with a read-back of its new row",
						schemaState: loadedByOwner,
						dataDistribution: `${options.accounts} accounts`,
						parameters: { amount: 5 },
						resultSemantics: "accepted, one fact put, the read-back its new row",
						cacheState: warmedOnce
					},
					phases: { operationMs: putRun.timed.ms },
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						statements: statementsText(putRun.statements),
						catalogTuplesPerTransaction: putRun.catalogPerTransaction,
						outcomes: Arr.join(
							Arr.map(putRun.timed.values, (o) => o.value.kind),
							", "
						)
					}
				},
				{
					name: `${options.appliers} concurrent appliers crediting one account`,
					gates: ["R35"],
					conditions: {
						workload: `each applier credits the same account ${options.credits} times by the described put`,
						schemaState: loadedByOwner,
						dataDistribution: "the account starts at zero",
						parameters: { appliers: options.appliers, credits: options.credits },
						resultSemantics: "every credit is applied exactly once",
						cacheState: warmedOnce
					},
					phases: {},
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						balance: String(overlapping.balance),
						retries: overlapping.retries,
						transient: transient(overlapping),
						outcomes: kinds(overlapping)
					}
				},
				{
					name: "a described post with a read-back, one statement",
					gates: ["R35"],
					conditions: {
						workload:
							"a served member's apply of a described post: an insert of Entry and a deletion of Pending, read back",
						schemaState: loadedByOwner,
						dataDistribution: `${options.accounts} accounts of ${options.pendingPerAccount} pending amounts`,
						parameters: { account: "a fresh account per sample" },
						resultSemantics:
							"accepted, the account's amounts posted, the read-back its new entries",
						cacheState: warmedOnce
					},
					phases: { operationMs: single.timed.ms },
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						statements: statementsText(single.statements),
						catalogTuplesPerTransaction: single.catalogPerTransaction,
						outcomes: Arr.join(
							Arr.map(single.timed.values, (o) => o.value.kind),
							", "
						)
					}
				},
				{
					name: "the same post in its conservative realization, in sequence",
					gates: ["R35"],
					conditions: {
						workload: "the same ChangeSet through the program's conservative realization",
						schemaState: loadedByOwner,
						dataDistribution: `${options.accounts} accounts of ${options.pendingPerAccount} pending amounts`,
						parameters: { account: "a fresh account per sample" },
						resultSemantics:
							"accepted, the account's amounts posted, the read-back its new entries",
						cacheState: warmedOnce
					},
					phases: { operationMs: sequential.timed.ms },
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						statements: statementsText(sequential.statements),
						catalogTuplesPerTransaction: sequential.catalogPerTransaction,
						outcomes: Arr.join(
							Arr.map(sequential.timed.values, (o) => o.value.kind),
							", "
						)
					}
				},
				{
					name: `${options.appliers} concurrent appliers posting one account, in each realization`,
					gates: ["R35"],
					conditions: {
						workload:
							"each applier posts the same account once, the single statement and the sequence",
						schemaState: loadedByOwner,
						dataDistribution: `${options.pendingPerAccount} pending amounts of the account`,
						parameters: { appliers: options.appliers },
						resultSemantics: "one applier posts the account; every other finds nothing left",
						cacheState: warmedOnce
					},
					phases: {},
					variants: [],
					comparisons: [],
					transactions: {},
					loads: {},
					measures: {
						singleOutcomes: postKinds(overlapSingle),
						sequentialOutcomes: postKinds(overlapSequential)
					}
				}
			]
			const r35: VerdictInput = {
				checks: [
					mechanism(
						"the mutable put writes Account in one statement that updates in place",
						writtenInPlace(accountWrites),
						statementsText(putRun.statements)
					),
					equivalence(
						"every credit is accepted",
						Arr.every(putRun.timed.values, (o) => o.value.kind === "accepted"),
						Arr.join(
							Arr.map(putRun.timed.values, (o) => o.value.kind),
							", "
						)
					),
					equivalence(
						"concurrent overlapping appliers apply each accepted credit exactly once",
						overlapping.balance === BigInt(accepted(overlapping)),
						`balance ${overlapping.balance}, accepted ${accepted(overlapping)} of ${options.appliers * options.credits}`
					),
					equivalence(
						"every concurrent credit is accepted with its read-back, or ends in a TransientFailure once the caller's retries ran out",
						Arr.every(overlapping.values, acceptedWithRow),
						`transient ${transient(overlapping)}`
					),
					mechanism(
						"the post's insert of Entry and deletion of Pending are one statement",
						singleWrites.length === 1 &&
							Arr.every(single.statements, (x) => x.label.kind !== "write") &&
							Arr.every(
								singleWrites,
								(w) =>
									w.parts.length === 2 &&
									Arr.some(
										w.parts,
										(p) => p.relation === Entry.name && p.result.kind === "insert"
									) &&
									Arr.some(
										w.parts,
										(p) => p.relation === Pending.name && p.result.kind === "delete"
									)
							),
						statementsText(single.statements)
					),
					mechanism(
						"the conservative realization writes Entry and Pending in sequence, a statement each",
						Arr.some(sequentialWrites, (w) => w.relation === Entry.name) &&
							Arr.some(sequentialWrites, (w) => w.relation === Pending.name) &&
							Arr.every(sequential.statements, (x) => x.label.kind !== "single"),
						statementsText(sequential.statements)
					),
					equivalence(
						"the single statement and the sequential realization post every account alike: accepted, each pending amount added to Entry and deleted from Pending, the read-back the new entries",
						Arr.every([...single.timed.values, ...sequential.timed.values], postedWhole),
						Arr.join(
							Arr.map([...single.timed.values, ...sequential.timed.values], (o) => o.value.kind),
							", "
						)
					),
					equivalence(
						"the single statement and the sequential realization leave the same final state: no pending amount of a posted account, and its every amount an entry",
						finalPosts.single.pending === 0 &&
							finalPosts.sequential.pending === 0 &&
							finalPosts.single.entries === (options.samples + 1) * options.pendingPerAccount &&
							finalPosts.sequential.entries === (options.samples + 1) * options.pendingPerAccount,
						`single ${finalPosts.single.pending} pending ${finalPosts.single.entries} entries, sequential ${finalPosts.sequential.pending} pending ${finalPosts.sequential.entries} entries`
					),
					equivalence(
						"concurrent overlapping appliers post an account exactly once in both realizations, every other ending no-change or in a TransientFailure",
						postedOnce(overlapSingle) && postedOnce(overlapSequential),
						`single ${postKinds(overlapSingle)}; sequential ${postKinds(overlapSequential)}`
					)
				]
			}
			return { cases, verdicts: { R35: r35 } }
		})
})
