/** What the property of rule-dispatch.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import {
	capturedDeltaOf,
	filledBy,
	judgeStatementsOf,
	blockTakesARowNow,
	type JudgeFunction,
	nettedValue,
	readsARowNow
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import {
	accessShareHeld,
	listed,
	rowList,
	sameSet,
	transactionPlaces,
	type Writes,
	writesOver
} from "#test/support/laws/dispatch.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A content package's documents, keyed by their package first, as every relation of a package's unit is. */
const Doc = relation("Doc", { package: int4, doc: int4 }, ["package", "doc"])
/** A document's parts, in its package's unit. */
const Part = relation("Part", { package: int4, doc: int4, part: int4 }, ["package", "doc", "part"])
/** A document's sheets, in its package's unit. */
const Sheet = relation("Sheet", { package: int4, doc: int4, sheet: int4 }, [
	"package",
	"doc",
	"sheet"
])
/** A learner's visits, keyed by the learner first, as every relation of a learner's unit is. */
const Visit = relation("Visit", { child: int4, at: int4 }, ["child", "at"])
/** The answers a learner gave in a visit, in the learner's unit. */
const Answer = relation("Answer", { child: int4, at: int4, n: int4 }, ["child", "at", "n"])
/** A learner's note on a document: mutable in the learner's unit, read beside documents keyed by their package, so the
 * rule over it joins no one unit and is probed, never judged whole. */
const Note = relation("Note", { child: int4, package: int4, doc: int4 }, [
	"child",
	"package",
	"doc"
])

/** The six relations, each mutable in its unit: a package's documents, parts and sheets, a learner's visits, answers and
 * notes. */
const Base = schema(
	"Dispatch",
	[Doc, Part, Sheet, Visit, Answer, Note],
	[
		mutable(Note),
		mutable(Doc),
		mutable(Part),
		mutable(Sheet),
		mutable(Visit),
		mutable(Answer),
		unit("Learner", { child: int4 }, "keyed"),
		unit("Package", { package: int4 }, "keyed")
	]
)

/**
 * Three rules, each a rule over a query of one unit's relations, a negation of the containing relation under the
 * contained one's selected rows, each unit open, so the judge reads each by its probes over the sides that can break it
 * (README, Rules over queries): a package's parts and its sheets lie in its documents (Filed and Sheeted), probed from
 * Part's and Sheet's sides of news and Doc's of olds, so the three deltas are one part of the judge, and a write of
 * parts runs the parts' probe alone, never Sheet's; a learner's answers lie in their visits (Visited), probed from
 * Answer's news and Visit's olds. Each is stated over a query, which the judge holds, where a containment into a relation a write
 * changes is held by its own row triggers (laws/model/plan.ts changingTargetDischarge) and never enters the judge.
 */
const Unfiled = derived(
	"Unfiled",
	query(Base).rule((r) => {
		const { package: p, doc, part } = v(Part, "part")
		return r
			.match(Part, { package: p, doc, part })
			.where(Logic.ge(part, 0), r.not(Doc, { package: p, doc }))
			.find({ package: p, doc, part })
	})
)
const Unsheeted = derived(
	"Unsheeted",
	query(Base).rule((r) => {
		const { package: p, doc, sheet } = v(Sheet, "sheet")
		return r
			.match(Sheet, { package: p, doc, sheet })
			.where(Logic.ge(sheet, 0), r.not(Doc, { package: p, doc }))
			.find({ package: p, doc, sheet })
	})
)
const Unvisited = derived(
	"Unvisited",
	query(Base).rule((r) => {
		const { child, at, n } = v(Answer, "answer")
		return r
			.match(Answer, { child, at, n })
			.where(Logic.ge(n, 0), r.not(Visit, { child, at }))
			.find({ child, at, n })
	})
)

/**
 * The documents that have a part, a join of Doc and Part read live: a law over it outside a sealed unit is probed, so
 * the installation stores none of it, and the containment over Note reads it where its probes run.
 *
 * No write of the box changes it: every document a write inserts or deletes, 300 + t or 100 + t, has no part, and
 * every part a write inserts or deletes lies under document 1, which keeps part 1, which no write removes (`seeded`,
 * `statementOf`), so Documented holds document 1 alone throughout.
 */
const Documented = derived(
	"Documented",
	query(Base).rule((r) => {
		const { package: p, doc } = v(Part, "part")
		return r
			.match(Doc, { package: p, doc })
			.match(Part, { package: p, doc })
			.find({ package: p, doc })
	})
)

/**
 * A probed rule beside them: a learner notes only documented documents, reading Note's side of news and Doc's and
 * Part's of olds, each probed over its delta alone, Doc's and Part's tables read where it runs.
 */
const Dispatch = schema.extend(
	[Base],
	"Dispatch_1",
	[Unfiled, Unsheeted, Unvisited, Documented],
	[
		check("Filed", Unfiled, (u) => Logic.lt(u.part, 0)),
		check("Sheeted", Unsheeted, (u) => Logic.lt(u.sheet, 0)),
		check("Visited", Unvisited, (u) => Logic.lt(u.n, 0)),
		contained(on(Note, "package", "doc"), on(Documented, "package", "doc"))
	]
)

/** Dispatch installed through its first migration, with no login. */
export const dispatchTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "rule dispatch",
	content: { schema: "Dispatch", logins: [] },
	versions: [{ schema: Dispatch, declarations: noDeclarations }],
	options: {
		label: "rule_dispatch",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The stored relations, each one table. */
const tables = [Doc, Part, Sheet, Visit, Answer, Note] as const

/** A write of one row: an insert of a new row of a relation, or a delete of a stored one, which breaks no rule. */
const ops = [
	"insert Doc",
	"delete Doc",
	"insert Part",
	"delete Part",
	"insert Sheet",
	"delete Sheet",
	"insert Visit",
	"delete Visit",
	"insert Answer",
	"delete Answer",
	"insert Note",
	"delete Note"
] as const
type Op = (typeof ops)[number]

/** The cases: a session's transactions, each the writes of `ops` it makes (support/laws/dispatch.ts writesOver). */
export const writesGen: Gen<Writes<Op>> = writesOver(ops)

export type DispatchFeature =
	| "a statement run by a side of olds alone"
	| "a delta an earlier transaction wrote, holding no row in a later one"
	| "a transaction whose writes run no statement"

/**
 * The rows every transaction's writes find: for transaction t, a document 100 + t with no part, a part 200 + t beside
 * part 1 of document 1, a sheet 200 + t of document 1, a visit 100 + t with no answer, an answer 200 + t of visit 1, and a note of learner 100 + t, so
 * each delete removes one row and breaks no rule; and document 1 with its part 1, visit 1 and learner 7's note on
 * document 1, which no write removes.
 */
const seeded = (installed: Installed): ReadonlyArray<string> => {
	const names = namesOf(installed)
	return [
		`INSERT INTO ${names.table(Doc)} (package, doc) VALUES ${rowList(["(1, 1)", ...Arr.map(transactionPlaces, (t) => `(1, ${100 + t})`)])}`,
		`INSERT INTO ${names.table(Part)} (package, doc, part) VALUES ${rowList(["(1, 1, 1)", ...Arr.map(transactionPlaces, (t) => `(1, 1, ${200 + t})`)])}`,
		`INSERT INTO ${names.table(Sheet)} (package, doc, sheet) VALUES ${rowList(Arr.map(transactionPlaces, (t) => `(1, 1, ${200 + t})`))}`,
		`INSERT INTO ${names.table(Visit)} (child, at) VALUES ${rowList(["(7, 1)", ...Arr.map(transactionPlaces, (t) => `(7, ${100 + t})`)])}`,
		`INSERT INTO ${names.table(Answer)} (child, at, n) VALUES ${rowList(["(7, 1, 1)", ...Arr.map(transactionPlaces, (t) => `(7, 1, ${200 + t})`)])}`,
		`INSERT INTO ${names.table(Note)} (child, package, doc) VALUES ${rowList(["(7, 1, 1)", ...Arr.map(transactionPlaces, (t) => `(${100 + t}, 1, 1)`)])}`
	]
}

/** The statement of `op` in transaction `t`: a row no transaction wrote before, or one `seeded` stored for it alone. */
const statementOf = (installed: Installed, op: Op, t: number): string => {
	const names = namesOf(installed)
	switch (op) {
		case "insert Doc":
			return `INSERT INTO ${names.table(Doc)} (package, doc) VALUES (1, ${300 + t})`
		case "delete Doc":
			return `DELETE FROM ${names.table(Doc)} WHERE package = 1 AND doc = ${100 + t}`
		case "insert Part":
			return `INSERT INTO ${names.table(Part)} (package, doc, part) VALUES (1, 1, ${300 + t})`
		case "delete Part":
			return `DELETE FROM ${names.table(Part)} WHERE package = 1 AND doc = 1 AND part = ${200 + t}`
		case "insert Sheet":
			return `INSERT INTO ${names.table(Sheet)} (package, doc, sheet) VALUES (1, 1, ${300 + t})`
		case "delete Sheet":
			return `DELETE FROM ${names.table(Sheet)} WHERE package = 1 AND doc = 1 AND sheet = ${200 + t}`
		case "insert Visit":
			return `INSERT INTO ${names.table(Visit)} (child, at) VALUES (7, ${300 + t})`
		case "delete Visit":
			return `DELETE FROM ${names.table(Visit)} WHERE child = 7 AND at = ${100 + t}`
		case "insert Answer":
			return `INSERT INTO ${names.table(Answer)} (child, at, n) VALUES (7, 1, ${300 + t})`
		case "delete Answer":
			return `DELETE FROM ${names.table(Answer)} WHERE child = 7 AND at = 1 AND n = ${200 + t}`
		case "insert Note":
			return `INSERT INTO ${names.table(Note)} (child, package, doc) VALUES (${300 + t}, 1, 1)`
		case "delete Note":
			return `DELETE FROM ${names.table(Note)} WHERE child = ${100 + t} AND package = 1 AND doc = 1`
	}
}

/**
 * The deltas a transaction wrote a row into, as its judge reads them: each side of the judge's log whose rows the
 * transaction logged, netted as the judge nets them, hold a row (support/judge.ts nettedValue), read before the judge
 * runs, whose claim deletes them.
 */
const writtenSet = (installed: Installed, session: RawSession, deltas: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const written = new Set<string>()
		for (const delta of deltas) {
			const netted = yield* nettedValue(
				(sql, params) => session.values(sql, params),
				installed.installation,
				delta
			)
			if (netted !== "{}") {
				written.add(delta)
			}
		}
		return written
	})

/**
 * The calls of each of `blocks`, the judge's, PostgreSQL has counted in `session` and not yet reported
 * (pg_stat_xact_user_functions, under track_functions): what a session counted before its transaction's last report
 * among them, which it makes when idle, so the calls a statement makes are the change it makes to these, never their
 * values.
 */
const blockCalls = (session: RawSession, blocks: ReadonlyArray<JudgeFunction>) =>
	Effect.map(
		session.values(
			"SELECT f.funcname::pg_catalog.text, f.calls::pg_catalog.text FROM pg_catalog.pg_stat_xact_user_functions AS f",
			[]
		),
		(rows) => {
			const names = new Set(Arr.map(blocks, (b) => b.created.name.name))
			return new Map(
				Arr.filter(
					Arr.map(rows, ([name, calls]) => [String(name), String(calls)] as const),
					([name]) => names.has(name)
				)
			)
		}
	)

/**
 * One case on a fresh clone, in one session that counts its functions' calls (track_functions, set by each
 * transaction), each transaction in turn: its writes, its written set and the statements the judge runs read over its
 * log, the judge run by SET CONSTRAINTS ALL IMMEDIATE, then the stored tables the session holds ACCESS SHARE on and the
 * judge's blocks it called read, and COMMIT. Over selections that hold no row a statement reads nothing (README, Rules
 * over queries), so the judge calls a rule's block exactly where an argument of it holds a row (support/judge.ts
 * blockTakesARowNow), and runs each of its statements (test/support/judge.ts judgeStatementsOf), a probe of a rule's
 * one arm a side of a table it reads, exactly where a selection it reads holds one (support/judge.ts readsARowNow),
 * each read from the rows the transaction's captures logged alone, never from the conditions the judge tests: the
 * blocks the judge calls (the calls pg_stat_xact_user_functions counts it making, `blockCalls`) are exactly those, and the stored tables it holds ACCESS
 * SHARE on exactly those the statements that run read, since PostgreSQL locks each table a statement reads when it
 * plans it and nothing else of the transaction reads a stored table, never an arm of a called block over a side the
 * transaction wrote no row of.
 *
 * The written set is read before the judge runs, so it would name no delta an upkeep's writes fill inside it: none
 * does here, since the installation stores no derived relation (`Documented`).
 */
export const runWrites = (
	installed: Installed,
	admin: PgConnection,
	session: RawSession,
	drawn: Writes<Op>,
	c: Case<DispatchFeature>
) =>
	Effect.gen(function* () {
		for (const sql of seeded(installed)) {
			yield* admin.query(sql, [])
		}
		const statements = judgeStatementsOf(installed.installation)
		assert.ok(statements.length > 0, "the judge holds a statement of each rule")
		/** The judge's blocks, each once. */
		const blocks = [
			...new Map(
				Arr.map(statements, (s) => [s.routine.created.name.name, s.routine] as const)
			).values()
		]
		/** Every delta a statement of the judge reads or fills. */
		const deltas = Arr.dedupe(Arr.flatMap(statements, (s) => [...s.deltas, ...filledBy(s)]))
		/** Every stored table: each relation's, and each a statement of the judge reads. */
		const stored = Arr.dedupe([
			...Arr.map(tables, (t) => namesOf(installed).table(t)),
			...Arr.flatMap(statements, (s) => [...s.stored])
		])
		const values = (sql: string, params: ReadonlyArray<unknown>) => session.values(sql, params)
		/** The sides of olds among them: every relation's whose capture logs the rows it loses (judge.ts capturedDeltaOf). */
		const olds = new Set(
			Arr.flatMap(tables, (r) =>
				capturedDeltaOf(installed.installation, r.name, "removed").pipe(
					Option.toArray,
					Arr.map((d) => d.name)
				)
			)
		)
		/** The deltas an earlier transaction of the session wrote a row into. */
		const wroteBefore = new Set<string>()
		for (const [t, writes] of drawn.transactions.entries()) {
			const where = `transaction ${t} of ${Formatter.format(drawn)}`
			yield* session.begin
			yield* session.query("SET LOCAL track_functions = 'pl'", [])
			for (const op of writes) {
				yield* session.query(statementOf(installed, op, t), [])
			}
			const written = yield* writtenSet(installed, session, deltas)
			const ran = yield* Effect.filter(statements, (s) =>
				readsARowNow(values, installed.installation, s)
			)
			const called = yield* Effect.filter(blocks, (b) =>
				blockTakesARowNow(values, installed.installation, b)
			)
			const before = yield* blockCalls(session, blocks)
			yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
			const held = yield* accessShareHeld(session, stored)
			const after = yield* blockCalls(session, blocks)
			const calledNames = new Set(Arr.map(called, (b) => b.created.name.name))
			const blocksCalled = new Set(
				Arr.filter([...after.keys()], (name) => after.get(name) !== before.get(name))
			)
			assert.ok(
				sameSet(blocksCalled, calledNames),
				`${where}: the judge calls exactly the blocks an argument of which holds a row, ${listed(calledNames)}, not ${listed(blocksCalled)}`
			)
			const expectedLocked = new Set(Arr.flatMap(ran, (s) => [...s.stored]))
			assert.ok(
				sameSet(held, expectedLocked),
				`${where}: the transaction holds ACCESS SHARE on exactly the tables the statements over its written deltas ${listed(written)} read, ${listed(expectedLocked)}, not ${listed(held)}`
			)
			for (const s of ran) {
				const by = Arr.filter([...s.deltas], (d) => written.has(d))
				if (by.length > 0 && Arr.every(by, (d) => olds.has(d))) {
					c.note("a statement run by a side of olds alone")
				}
			}
			if (Arr.some([...wroteBefore], (d) => !written.has(d))) {
				c.note("a delta an earlier transaction wrote, holding no row in a later one")
			}
			if (ran.length === 0) {
				c.note("a transaction whose writes run no statement")
			}
			yield* session.commit
			for (const d of written) {
				wroteBefore.add(d)
			}
		}
	})
