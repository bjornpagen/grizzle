/**
 * What the properties of counted.test.ts read: a count's schema and its templates, the spaces of its cases, and each
 * case's run.
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, type Scope, String as Str } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import {
	derivedTemplate,
	OracleFixtureFailed,
	openedOver,
	snapshotOf
} from "#test/pg/derived/oracle/harness.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import {
	committedJudged,
	type JudgePlan,
	judgeRun,
	type JudgeStatement,
	judgeStatementsOf,
	scannedWork
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A pull's tests, each of a kind, open: a served write puts, takes and re-kinds them. qti-pie's PullTest, a check of a
 * store's pull of a source, keyed by the pull, then the kind, then the test, in the pull's unit, so a pull's tests of
 * one kind are a range of its key.
 */
const PullTest = relation("PullTest", { store: int4, source: int4, test: int4, kind: int4 }, [
	"store",
	"source",
	"kind",
	"test"
])

/** A store's pull of a source, open: a served write puts and takes it. qti-pie's Pull, the root of the pull's unit. */
const Pull = relation("Pull", { store: int4, source: int4 }, ["store", "source"])

/** The pulls and their tests, open, in the pull's unit (qti-pie's PullUnit). */
const Base = schema(
	"CountedUpkeep",
	[Pull, PullTest],
	[mutable(Pull), mutable(PullTest), unit("PullUnit", { store: int4, source: int4 })]
)

/**
 * Each pull's count of its tests, and 0 at each pull none of whose tests stands: qti-pie's TestTally, whose arms
 * partition the pulls (the count's over a pull's tests, the zero's over each pull PullTest holds no row at), so the pull
 * is its key (ir/keys.ts AbsentSeparation) and it is stored by its count's form at the pull, the pull's own unit
 * (analysis/theory/upkeep.ts countedOf), where re-deriving the pull at each write counts every test of it.
 */
const TestTally = derived(
	"TestTally",
	query(Base)
		.rule((r) => {
			const { store, source, test, kind } = v(PullTest, "t")
			return r.match(PullTest, { store, source, test, kind }).find({ store, source, n: r.count() })
		})
		.rule((r) => {
			const { store, source } = v(Pull, "p")
			return r
				.match(Pull, { store, source })
				.where(r.not(PullTest, { store, source }))
				.find({ store, source, n: 0n })
		})
)

/**
 * Each pull's count of its tests of each kind: stored by its count's form at (store, source, kind), narrower than the
 * pull and a prefix of PullTest's key, which roots it, where its unit's form would re-derive each touched kind's group,
 * every test of the kind counted again; a re-kinded test moves from one group to another, taken from its old kind's
 * count and added to its new one's.
 */
const KindTally = derived(
	"KindTally",
	query(Base).rule((r) => {
		const { store, source, test, kind } = v(PullTest, "t")
		return r
			.match(PullTest, { store, source, test, kind })
			.find({ store, source, kind, n: r.count() })
	})
)

/**
 * Each pull's count of its tests of kind 1, a constant its match binds: a test re-kinded to 1 or away from it moves
 * into or out of the count, read at each written row.
 */
const KindOneTally = derived(
	"KindOneTally",
	query(Base).rule((r) => {
		const { store, source, test } = v(PullTest, "t")
		return r.match(PullTest, { store, source, test, kind: 1 }).find({ store, source, n: r.count() })
	})
)

/** Each pull's count of its tests numbered 2 or more, a condition its rule states, read at each written row. */
const LaterTally = derived(
	"LaterTally",
	query(Base).rule((r) => {
		const { store, source, test, kind } = v(PullTest, "t")
		return r
			.match(PullTest, { store, source, test, kind })
			.where(r.ge(test, 2))
			.find({ store, source, n: r.count() })
	})
)

/** Each pull's count of its tests of kind 0, at a kind its head fixes: a group of the constant 0 beside the pull. */
const KindZeroTally = derived(
	"KindZeroTally",
	query(Base).rule((r) => {
		const { store, source, test } = v(PullTest, "t")
		return r
			.match(PullTest, { store, source, test, kind: 0 })
			.find({ store, source, kind: 0, n: r.count() })
	})
)

/** The counts' names, each a stored relation whose rows a case compares and whose upkeep it measures. */
const countNames = [
	"KindOneTally",
	"KindTally",
	"KindZeroTally",
	"LaterTally",
	"TestTally"
] as const

/** Each count by its name. */
const counts = { KindOneTally, KindTally, KindZeroTally, LaterTally, TestTally } as const

/** The tests and their counts above them. */
const Counted = schema.extend(
	[Base],
	"CountedUpkeep_1",
	[TestTally, KindTally, KindOneTally, LaterTally, KindZeroTally],
	[]
)

/** One write of a transaction at pull (1, source): a test put at a kind, taken at every kind, or re-kinded in place
 * where it stands at no row of the new kind; or the pull itself put or taken. */
export type Write =
	| { readonly kind: "put"; readonly source: number; readonly test: number; readonly of: number }
	| { readonly kind: "take"; readonly source: number; readonly test: number }
	| { readonly kind: "rekind"; readonly source: number; readonly test: number; readonly of: number }
	| { readonly kind: "pull"; readonly source: number }
	| { readonly kind: "unpull"; readonly source: number }

/** The transactions of a case, each its writes in order, each committed before the next begins. */
export interface EqualCase {
	readonly transactions: ReadonlyArray<ReadonlyArray<Write>>
}

/** A write at one of two pulls, one of three tests, one of two kinds: so tests meet at a group, leave it and move, and
 * a pull stands with tests, with none, or not at all. */
const writeGen: Gen<Write> = (s) => {
	const kind = s.draw(element(["put", "take", "rekind", "pull", "unpull"] as const))
	const source = s.draw(int(1, 2))
	switch (kind) {
		case "put":
		case "rekind":
			return { kind, source, test: s.draw(int(1, 3)), of: s.draw(int(0, 1)) }
		case "take":
			return { kind, source, test: s.draw(int(1, 3)) }
		case "pull":
		case "unpull":
			return { kind, source }
	}
}

export const equalGen: Gen<EqualCase> = (s) => ({
	transactions: s.draw(array(array(writeGen, { min: 1, max: 4 }), { min: 1, max: 6 }))
})

/** What an equality case reached: each kind of write, a pull emptied of its tests, a pull held at zero, a pull taken at
 * zero, a test moved between kinds, and two writes of one test in one transaction. */
export type EqualFeature =
	| `wrote ${Write["kind"]}`
	| "a pull emptied"
	| "a pull held at zero"
	| "a pull taken at zero"
	| "a test moved to another kind"
	| "one test written twice in a transaction"

/** The counts' schema installed once per member: a case takes a clone of it. */
export const equalTemplate = derivedTemplate(import.meta, "counted_equal", Counted, "counted")

/** One write as the owner's direct SQL over the installation's names. */
const sqlOf = (installed: Installed, w: Write): string => {
	const names = namesOf(installed)
	const pulls = names.table(Pull)
	const table = names.table(PullTest)
	const column = (field: "store" | "source" | "test" | "kind") => names.column(PullTest, field)
	const pulled = (field: "store" | "source") => names.column(Pull, field)
	switch (w.kind) {
		case "pull":
			return `INSERT INTO ${pulls} (${pulled("store")}, ${pulled("source")}) VALUES (1, ${w.source}) ON CONFLICT DO NOTHING`
		case "unpull":
			return `DELETE FROM ${pulls} AS p WHERE p.${pulled("store")} = 1 AND p.${pulled("source")} = ${w.source}`
		case "put":
		case "take":
		case "rekind": {
			const at = (alias: string) =>
				`${alias}.${column("store")} = 1 AND ${alias}.${column("source")} = ${w.source} AND ${alias}.${column("test")} = ${w.test}`
			switch (w.kind) {
				case "put":
					return `INSERT INTO ${table} (${column("store")}, ${column("source")}, ${column("test")}, ${column("kind")}) VALUES (1, ${w.source}, ${w.test}, ${w.of}) ON CONFLICT DO NOTHING`
				case "take":
					return `DELETE FROM ${table} AS t WHERE ${at("t")}`
				case "rekind":
					return `UPDATE ${table} AS t SET ${column("kind")} = ${w.of} WHERE ${at("t")} AND t.${column("kind")} <> ${w.of} AND NOT EXISTS (SELECT FROM ${table} AS o WHERE ${at("o")} AND o.${column("kind")} = ${w.of})`
			}
		}
	}
}

/** The host's model: each test's row, its pull's source, its kind and its number; and each pull's source. */
interface Model {
	readonly tests: ReadonlySet<string>
	readonly pulls: ReadonlySet<number>
}

/** A test's row in the model. */
const rowOf = (source: number, kind: number, test: number): string => `${source}:${kind}:${test}`

/** The kinds a test stands at. */
const kinds = [0, 1] as const

/** `m` after `w`, as PostgreSQL applies it. */
const applied = (m: Model, w: Write): Model => {
	const tests = new Set(m.tests)
	const pulls = new Set(m.pulls)
	switch (w.kind) {
		case "pull":
			pulls.add(w.source)
			break
		case "unpull":
			pulls.delete(w.source)
			break
		case "put":
			tests.add(rowOf(w.source, w.of, w.test))
			break
		case "take":
			for (const k of kinds) {
				tests.delete(rowOf(w.source, k, w.test))
			}
			break
		case "rekind":
			if (!tests.has(rowOf(w.source, w.of, w.test))) {
				for (const k of kinds) {
					if (tests.delete(rowOf(w.source, k, w.test))) {
						tests.add(rowOf(w.source, w.of, w.test))
					}
				}
			}
			break
	}
	return { tests, pulls }
}

/** The sources a pull's tests stand at in `m`. */
const testedOf = (m: Model): ReadonlySet<number> =>
	new Set(Arr.map([...m.tests], (k) => Number(Str.split(k, ":")[0])))

/**
 * The case on its clone, `installed`: each transaction committed in turn by the owner's direct SQL, and after each
 * COMMIT, in one read-only snapshot, each count's stored rows equal to its definition's there, the definition evaluated
 * by the conservative lowering, which relies on no evidence (oracle/harness.ts snapshotOf).
 */
export const equalRun = (
	c: EqualCase,
	installed: Installed,
	reached: Case<EqualFeature>
): Effect.Effect<
	void,
	OracleFixtureFailed | CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const opened = yield* openedOver(installed)
		const names = namesOf(installed)
		/** Each stored row of each count, as text, at its tuple id: a row a COMMIT writes moves to another. */
		const placed = Effect.map(
			Effect.forEach(countNames, (name) =>
				Effect.map(
					s.admin.queryValues(
						`SELECT r::text, r.ctid::text FROM ${names.table(counts[name])} AS r`,
						[]
					),
					(rows) => Arr.map(rows, (row) => [`${name} ${String(row[0])}`, String(row[1])] as const)
				)
			),
			(each) => new Map(Arr.flatten(each))
		)
		let model: Model = { tests: new Set(), pulls: new Set() }
		for (const [step, writes] of c.transactions.entries()) {
			const before = model
			for (const w of writes) {
				reached.note(`wrote ${w.kind}`)
				const next = applied(model, w)
				if (
					w.kind === "rekind" &&
					!model.tests.has(rowOf(w.source, w.of, w.test)) &&
					next.tests.has(rowOf(w.source, w.of, w.test))
				) {
					reached.note("a test moved to another kind")
				}
				if (w.kind === "unpull" && model.pulls.has(w.source) && !testedOf(model).has(w.source)) {
					reached.note("a pull taken at zero")
				}
				model = next
			}
			const tested = Arr.flatMap(writes, (w) =>
				w.kind === "put" || w.kind === "take" || w.kind === "rekind"
					? [`${w.source}:${w.test}`]
					: []
			)
			if (new Set(tested).size < tested.length) {
				reached.note("one test written twice in a transaction")
			}
			const left = testedOf(model)
			if (Arr.some([...testedOf(before)], (source) => !left.has(source))) {
				reached.note("a pull emptied")
			}
			if (Arr.some([...model.pulls], (source) => !left.has(source))) {
				reached.note("a pull held at zero")
			}
			const stood = yield* placed
			yield* transaction(
				s.admin,
				Arr.map(writes, (w) => sqlOf(installed, w))
			)
			const now = yield* placed
			for (const [row, at] of stood) {
				const stands = now.get(row)
				assert.ok(
					stands === undefined || stands === at,
					`after transaction ${step}, the stored row ${row}, its count as it was, stays where it stood (${at}), never written again (${stands})`
				)
			}
			const snapshot = yield* snapshotOf(opened, countNames, countNames)
			for (const name of countNames) {
				const stored = Arr.map(snapshot.stored.get(name) ?? [], (r) => r.value)
				const defined = snapshot.defined.get(name) ?? []
				assert.deepEqual(
					stored,
					[...defined],
					`after transaction ${step}, ${name} holds its definition's counts`
				)
			}
		}
	})

/**
 * A budget case: pull (1, 1)'s tests before the first measure, `few`, those added before the second, `more`; the write
 * measured, of `k` rows: `put`, k tests of a new kind put in pull (1, 1); `take`, k of its tests taken, the pull
 * left holding some; `empty`, the one test of each of k other pulls taken, each pull held at zero; `unpull`, k pulls
 * of no test taken, each one's zero deleted.
 */
export interface BudgetCase {
	readonly few: 4 | 8
	readonly more: 16 | 64
	readonly write: "put" | "take" | "empty" | "unpull"
	readonly k: 1 | 3
}

export const budgetGen: Gen<BudgetCase> = (s) => ({
	few: s.draw(element([4, 8] as const)),
	more: s.draw(element([16, 64] as const)),
	write: s.draw(element(["put", "take", "empty", "unpull"] as const)),
	k: s.draw(element([1, 3] as const))
})

/** What a budget case reached: each count's upkeep ran, and each kind of write. */
export type BudgetFeature =
	| `${(typeof countNames)[number]}'s upkeep ran`
	| `measured a ${BudgetCase["write"]}`

/** The counts' schema installed through its first migration, with no login. */
export const budgetTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "counted budget",
	content: { schema: "CountedUpkeep", logins: [] },
	versions: [{ schema: Counted, declarations: noDeclarations }],
	options: {
		label: "counted_budget",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * The other pulls every case holds beside pull (1, 1), (1, 2) and on, each with one test, and as many of store 2, (2, 1)
 * and on, each of no test, at zero, so a read of a count's table whole, or of every pull's tests, reads theirs beside
 * pull (1, 1)'s, where a read at the written groups reads their own alone.
 *
 * @limitKind derived
 * @owner the count's upkeep bounds (counted.test.ts)
 * @unit pulls
 * @scope the background each case measures beside
 * @evidence upkeep-bound.fixtures.ts's background: at 2,048 rows a table is a dozen pages, every measured read of a
 *   written group's rows a fraction of one, so a read past them is plain in its counts
 */
const background = 2048

/**
 * The work the upkeep of a count may do at a write of `k` rows, by counted rows (test/support/judge.ts scannedWork):
 * each written row read once from its delta, its group's stored row read once by the key's index, and that row read
 * again at its tuple id where the write empties the group and the upkeep deletes it, three rows for each written row at
 * most, never a row of a group's other tests or of another group.
 */
const perWrittenRow = 3

/**
 * The SQL of the measured write: `put` k tests of kind 1 into pull (1, 1), past every test it holds; `take` its tests
 * 1 to k; `empty` the one test of pulls (1, 2) to (1, k + 1); `unpull` the pulls (2, 1) to (2, k), of no test.
 */
const writeSql = (installed: Installed, d: BudgetCase): string => {
	const names = namesOf(installed)
	const table = names.table(PullTest)
	const column = (field: "store" | "source" | "test" | "kind") => names.column(PullTest, field)
	switch (d.write) {
		case "unpull":
			return `DELETE FROM ${names.table(Pull)} WHERE ${names.column(Pull, "store")} = 2 AND ${names.column(Pull, "source")} <= ${d.k}`
		case "put":
			return `INSERT INTO ${table} (${column("store")}, ${column("source")}, ${column("test")}, ${column("kind")}) SELECT 1, 1, t, 1 FROM generate_series(100001, ${100000 + d.k}) AS g(t)`
		case "take":
			return `DELETE FROM ${table} WHERE ${column("store")} = 1 AND ${column("source")} = 1 AND ${column("test")} <= ${d.k}`
		case "empty":
			return `DELETE FROM ${table} WHERE ${column("store")} = 1 AND ${column("source")} BETWEEN 2 AND ${d.k + 1}`
	}
}

/** The statements of the counts' upkeeps among the judge's (judge.ts judgeStatementsOf). */
const countStatementsOf = (installed: Installed): ReadonlyArray<JudgeStatement> =>
	Arr.filter(
		judgeStatementsOf(installed.installation),
		(s) => s.kind === "upkeep" && Arr.contains(countNames, s.relation)
	)

/**
 * The counts' upkeeps' work at the COMMIT of the case's write, measured on `session` in a transaction rolled back,
 * before the judge reads its deltas (judge.ts judgeRun).
 */
const writeWork = (installed: Installed, session: RawSession, d: BudgetCase) =>
	Effect.gen(function* () {
		yield* session.begin
		const work = yield* Effect.onError(
			Effect.gen(function* () {
				yield* session.query(writeSql(installed, d), [])
				return yield* judgeRun(
					(sql, params) => session.values(sql, params),
					installed.installation,
					countStatementsOf(installed)
				)
			}),
			() => Effect.ignore(session.rollback)
		)
		yield* session.rollback
		return work
	})

/** Each statement measured, by its relation and its kind, with its work (judge.ts scannedWork). */
const measured = (plans: ReadonlyArray<JudgePlan<JudgeStatement>>) =>
	Arr.map(plans, (p) => ({
		statement:
			p.statement.kind === "upkeep"
				? `the ${p.statement.statement.kind} of ${p.statement.relation}'s upkeep`
				: "a rule's test",
		rows: scannedWork(p.plan)
	}))

/**
 * One case on a fresh clone, in one session: pull (1, 1) with `few` tests of kind 0 beside 2,048 other pulls of one test
 * each and 2,048 of none, committed, and the counts' upkeeps' work at the write's COMMIT measured; then `more` tests added to pull (1, 1),
 * committed, and the work measured again. Each statement does the same work both times, and at most `perWrittenRow`
 * rows of work for each row the write wrote.
 */
export const budgetRun = (
	installed: Installed,
	session: RawSession,
	d: BudgetCase,
	c: Case<BudgetFeature>
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const table = names.table(PullTest)
		const columns = `(${names.column(PullTest, "store")}, ${names.column(PullTest, "source")}, ${names.column(PullTest, "test")}, ${names.column(PullTest, "kind")})`
		const tests = (from: number, to: number) =>
			`INSERT INTO ${table} ${columns} SELECT 1, 1, t, 0 FROM generate_series(${from}, ${to}) AS g(t)`
		const pulls = `${names.table(Pull)} (${names.column(Pull, "store")}, ${names.column(Pull, "source")})`
		yield* committedJudged(session, [
			`INSERT INTO ${pulls} SELECT 1, s FROM generate_series(1, ${background + 1}) AS g(s)`,
			`INSERT INTO ${pulls} SELECT 2, s FROM generate_series(1, ${background}) AS g(s)`,
			`INSERT INTO ${table} ${columns} SELECT 1, s, 1, 0 FROM generate_series(2, ${background + 1}) AS g(s)`,
			tests(1, d.few)
		])
		const fewPlans = yield* writeWork(installed, session, d)
		const few = measured(fewPlans)
		yield* committedJudged(session, [tests(d.few + 1, d.few + d.more)])
		const manyPlans = yield* writeWork(installed, session, d)
		const many = measured(manyPlans)
		const what = `${Formatter.format(d)}: each statement of a count's upkeep at the write's COMMIT`
		assert.deepEqual(
			many,
			few,
			`${what} does the same work beside ${d.few} tests of the pull and beside ${d.few + d.more}, beside ${background} other pulls`
		)
		for (const m of few) {
			assert.ok(
				m.rows <= perWrittenRow * d.k,
				`${what}: ${m.statement} does ${m.rows} rows of work for the ${d.k} rows the write wrote, at most ${perWrittenRow} each`
			)
		}
		c.note(`measured a ${d.write}`)
		for (const name of countNames) {
			if (Arr.some(few, (m) => Str.endsWith(`of ${name}'s upkeep`)(m.statement))) {
				c.note(`${name}'s upkeep ran`)
			}
		}
	})
