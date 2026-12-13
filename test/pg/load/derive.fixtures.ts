/**
 * What the property of derive.test.ts reads: a box of stored relations of each upkeep form over closed holders, its
 * template, the space of its cases (a seeded store and one apply's documents), and each case's run: the apply's rows
 * inserted as a load inserts them, each row's key credited to its document in its relation's added twin, then the
 * apply's refills (load/derive.ts setRefills), each stored relation made its definition's rows at the touched keys.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { array, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, type Scope, String as Str } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { ownerApplySetting } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { deltaAdded, deriveSourceOf, setRefills, stagedAdded } from "#compiler/load/derive.ts"
import type { SetRefill } from "#compiler/load/types.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { binary, lit, objectName, types } from "#compiler/sql/build.ts"
import { addedCommands, costChosen, emitText } from "#compiler/sql/emit.ts"
import { emptyNameMap } from "#compiler/sql/naming.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	derivedTemplate,
	type OracleFixtureFailed,
	openedOver
} from "#test/pg/derived/oracle/harness.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import type { InstallCompile } from "#test/support/oracle/install/real.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import type { SqlError } from "#test/support/pg.ts"
import { readerLogin, servingInstallation } from "#test/support/serving.ts"
import type { ExpectationFailed, TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A learner's sessions, closed, in the learner's unit. */
const Session = relation("Session", { child: int4, s: int4 }, ["child", "s"])

/** A learner's answers in a session, closed, in the learner's unit. */
const Answer = relation("Answer", { child: int4, s: int4, n: int4 }, ["child", "s", "n"])

/** A store's pull of a source, closed, the root of the pull's unit. */
const Pull = relation("Pull", { store: int4, source: int4 }, ["store", "source"])

/** A pull's tests, each of a kind, closed, in the pull's unit. */
const PullTest = relation("PullTest", { store: int4, source: int4, test: int4, kind: int4 }, [
	"store",
	"source",
	"kind",
	"test"
])

const Base = schema(
	"LoadDerive",
	[Session, Answer, Pull, PullTest],
	[unit("Learner", { child: int4 }), unit("PullUnit", { store: int4, source: int4 })]
)

/** Each session's last answer: a unit form at (child, s), the Latest head a later answer moves. */
const SessionLast = derived(
	"SessionLast",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, s, last: r.max(n) })
	})
)

/** The learners who answered: a checked delta form. */
const Answered = derived(
	"Answered",
	query(Base).rule((r) => {
		const { child } = v(Answer, "a")
		return r.match(Answer, { child }).find({ child })
	})
)

/** Each session no answer is of: a checked delta form whose facts an answer withdraws. */
const Unanswered = derived(
	"Unanswered",
	query(Base).rule((r) => {
		const { child, s } = v(Session, "q")
		return r.match(Session, { child, s }).where(r.not(Answer, { child, s })).find({ child, s })
	})
)

/** Each learner's answers counted: a counted form. */
const Tally = derived(
	"Tally",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, answers: r.count() })
	})
)

/** Each session's answers counted: a counted form grouped narrower than its unit, the learner, as Shelf's Uses counts
 * each book's editions of each text. */
const SessionTally = derived(
	"SessionTally",
	query(Base).rule((r) => {
		const { child, s, n } = v(Answer, "a")
		return r.match(Answer, { child, s, n }).find({ child, s, answers: r.count() })
	})
)

/** Each pull's count of its tests, 0 at a pull of none: a counted form with a zero arm (qti-pie's TestTally). */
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

/** The highest last answer a session may hold: a CHECK of SessionLast's table, which a load's refill must refuse a
 * derived row against, never fire (load/derive.ts DeriveInput `admits`). */
const highestLast = 3

const Level1 = schema.extend(
	[Base],
	"LoadDerive_1",
	[SessionLast, Answered, Unanswered, Tally, SessionTally, TestTally],
	[check("SessionLast_low", SessionLast, (d) => Logic.le(d.last, highestLast))]
)

/** Each session's last answer of at least 2 as a fact of its whole heading, over SessionLast's table: a refill over a
 * refilled relation, whose old row a moved head withdraws. */
const LastSeen = derived(
	"LastSeen",
	query(Level1).rule((r) => {
		const { child, s, last } = v(SessionLast, "l")
		return r
			.match(SessionLast, { child, s, last })
			.where(Logic.ge(last, 2))
			.find({ child, s, last })
	})
)

export const deriveSchema = schema.extend([Level1], "LoadDerive_2", [LastSeen], [])
const Top = deriveSchema

/** The stored relations a case compares, in the judge's upkeep order's levels. */
const storedNames = [
	"SessionLast",
	"Answered",
	"Unanswered",
	"Tally",
	"SessionTally",
	"TestTally",
	"LastSeen"
] as const

/** The relations a document inserts into. */
const insertedNames = ["Session", "Answer", "Pull", "PullTest"] as const
type Inserted = (typeof insertedNames)[number]

/** Each inserted relation by its name, and the fields of its rows in the order a case states them. */
const inserted = {
	Session: { relation: Session, fields: ["child", "s"] },
	Answer: { relation: Answer, fields: ["child", "s", "n"] },
	Pull: { relation: Pull, fields: ["store", "source"] },
	PullTest: { relation: PullTest, fields: ["store", "source", "test", "kind"] }
} as const satisfies {
	readonly [R in Inserted]: { readonly relation: unknown; readonly fields: ReadonlyArray<string> }
}

/** The added twin of an inserted relation, and the refill delta of a stored one, in the apply's session. */
const twinTable = (relation: string) => objectName("pg_temp", `load_twin_${relation}`)

/** The box's compile: the serving installation, a read of each stored relation, so a table holds each. */
export const deriveCompile: InstallCompile = servingInstallation(
	readerLogin(Top, [SessionLast, Answered, Unanswered, Tally, SessionTally, TestTally, LastSeen])
)

/** The refills of the box's installation over its inserted relations, each twin and delta a temporary table. */
const refillsOf = (installed: Installed): ReadonlyArray<SetRefill> => {
	const installation = installed.installation
	const twins = new Map(
		Arr.map(insertedNames, (name) => {
			const relation = defined(installation.laws.theory.relations[name], `relation ${name}`)
			if (relation.kind === "closed") {
				return assert.fail(`${name}, an installed table`)
			}
			return [
				name,
				{
					table: twinTable(name),
					key: Arr.map(relation.primary.fields, (f) => ({
						name: installation.names.column(name, f.name),
						type: types.integer
					}))
				}
			] as const
		})
	)
	return setRefills(deriveSourceOf(installation), {
		twins,
		delta: twinTable,
		staged: (relation) => objectName("pg_temp", `load_staged_${relation}`),
		admits: (relation) => (column) =>
			relation === "SessionLast"
				? [
						binary(
							"<=",
							column(installation.names.column("SessionLast", "last")),
							lit.int(highestLast, types.integer)
						)
					]
				: []
	})
}

/** The box installed once per member: a case takes a clone of it. */
export const deriveTemplate = derivedTemplate(
	import.meta,
	"load_derive",
	Top,
	"load-derive",
	deriveCompile
)

/** Rows of each inserted relation, each its fields' values in `inserted`'s order. */
type Rows = { readonly [R in Inserted]: ReadonlyArray<ReadonlyArray<number>> }

/** A case: the store before the apply, written by ordinary transactions the judge keeps, and the apply's documents in
 * their ordinal order, no two writing one unit, as the packer cuts applies (BULK-F). */
export interface DeriveCase {
	readonly seed: Rows
	readonly documents: ReadonlyArray<Rows>
}

/** Rows of a learner `child` and of a pull at `source`, drawn, each answer at most `most`: the seed's within
 * SessionLast's CHECK, as a served write keeps it, a document's one past it, a last answer its refill must refuse. */
const rowsAt =
	(child: number, source: number, most: number): Gen<Rows> =>
	(s) => ({
		Session: s.draw(array((t) => [child, t.draw(int(1, 3))], { min: 0, max: 2 })),
		Answer: s.draw(
			array((t) => [child, t.draw(int(1, 3)), t.draw(int(1, most))], { min: 0, max: 3 })
		),
		Pull: s.draw(array(() => [1, source], { min: 0, max: 1 })),
		PullTest: s.draw(
			array((t) => [1, source, t.draw(int(1, 3)), t.draw(int(0, 1))], { min: 0, max: 2 })
		)
	})

/** Rows of every unit, merged. */
const merged = (all: ReadonlyArray<Rows>): Rows => ({
	Session: Arr.flatMap(all, (r) => r.Session),
	Answer: Arr.flatMap(all, (r) => r.Answer),
	Pull: Arr.flatMap(all, (r) => r.Pull),
	PullTest: Arr.flatMap(all, (r) => r.PullTest)
})

/** Four learners and four pulls, unit u the learner u and the pull (1, u), each seeded, and each written by at most
 * one of up to three documents. */
export const deriveGen: Gen<DeriveCase> = (s) => {
	const units = [1, 2, 3, 4]
	const count = s.draw(int(1, 3))
	const seed = merged(Arr.map(units, (u) => s.draw(rowsAt(u, u, highestLast))))
	const owners = Arr.map(units, (u) => ({ unit: u, document: s.draw(int(0, count)) }))
	const documents = Array.from({ length: count }, (_, d) =>
		merged(
			Arr.map(
				Arr.filter(owners, (o) => o.document === d),
				(o) => s.draw(rowsAt(o.unit, o.unit, highestLast + 1))
			)
		)
	)
	return { seed, documents }
}

/** What a case reached. */
export type DeriveFeature =
	| "a session's last answer moved"
	| "a stored row withdrawn"
	| "a count moved"
	| "a group inserted at zero"
	| "a refill over a refilled relation removed a row"
	| "two documents"
	| "a derived row refused by its table's CHECK"

/** The quoted columns of an inserted relation's fields, in `inserted`'s order. */
const insertedColumns = (installed: Installed, name: Inserted): ReadonlyArray<string> =>
	Arr.map(inserted[name].fields, (f: string) => quoteIdent(installed.names.column(name, f)))

/** The quoted table of relation `name`. */
const tableText = (installed: Installed, name: string): string =>
	printObjectName(installed.names.relation(name))

/** One INSERT of `rows` of `name`, each row once, a row stored already inserting nothing. */
const insertOf = (
	installed: Installed,
	name: Inserted,
	rows: ReadonlyArray<ReadonlyArray<number>>
): string => {
	const unique = Arr.dedupeWith(
		rows,
		(a, b) => Arr.join(Arr.map(a, String), ",") === Arr.join(Arr.map(b, String), ",")
	)
	const values = Arr.map(unique, (r) => `(${Arr.join(Arr.map(r, String), ", ")})`)
	return `INSERT INTO ${tableText(installed, name)} (${Arr.join(insertedColumns(installed, name), ", ")}) VALUES ${Arr.join(values, ", ")} ON CONFLICT DO NOTHING`
}

/** The quoted columns of stored relation `name`'s table, in its heading's order. */
const storedColumns = (installed: Installed, name: string): ReadonlyArray<string> =>
	Arr.map(
		defined(
			Arr.findFirst(installed.installation.checked.derived, (d) => d.name === name).pipe((o) =>
				o._tag === "Some" ? o.value : undefined
			),
			`stored relation ${name} among ${Arr.join(
				Arr.map(installed.installation.checked.derived, (d) => d.name),
				" "
			)}`
		).heading,
		(h) => quoteIdent(installed.names.column(name, h.name))
	)

/** A row of stored relation `name` read under `alias` as text, its columns in its heading's order. */
const rowText = (installed: Installed, name: string, alias: string): string =>
	`ROW(${Arr.join(
		Arr.map(storedColumns(installed, name), (c) => `${alias}.${c}`),
		", "
	)})::text`

/** A refill delta's row: its row's text, whether it is held once refilled, and its document. */
interface DeltaRow {
	readonly row: string
	readonly side: string
	readonly document: number
	readonly unit: number
}

/** The field of each stored relation that holds its unit's key past the store: a pull's source, or a learner's child. */
const unitField = (name: string): string => (name === "TestTally" ? "source" : "child")

/** What the apply's transaction read before it rolled back: each stored relation's rows, its definition's rows and its
 * refill delta's, by the relation's name. */
interface Read {
	readonly stored: ReadonlyArray<string>
	readonly defined: ReadonlyArray<string>
	readonly delta: ReadonlyArray<DeltaRow>
}

/**
 * The case on its clone: the seed committed by the owner's direct SQL, the judge keeping every stored relation; then the
 * apply in one transaction as a load's runs, as the installation's owner with the owner-apply marker stated
 * (core/identity.ts ownerApplySetting), so no capture, guard of a closed relation or judge acts (physical/ddl/definer.ts):
 * each document's rows inserted in ordinal order, each inserted key credited to it in its relation's added twin, then
 * each refill, its reads taken before COMMIT and each stored relation read again after it.
 * Oracle: each stored relation holds exactly its definition's rows, after COMMIT as before it (no judge counted the
 * apply's writes again); each refill delta holds exactly the rows its relation gained (added) and lost (removed) since
 * the seed, each credited to the document that wrote its unit.
 */
export const deriveRun = (
	c: DeriveCase,
	installed: Installed,
	reached: Case<DeriveFeature>
): Effect.Effect<
	void,
	OracleFixtureFailed | CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const opened = yield* openedOver(installed)
		const refills = refillsOf(installed)
		if (c.documents.length > 1) {
			reached.note("two documents")
		}
		const seeds = Arr.flatMap(insertedNames, (name) =>
			Arr.isReadonlyArrayNonEmpty(c.seed[name]) ? [insertOf(installed, name, c.seed[name])] : []
		)
		if (Arr.isReadonlyArrayNonEmpty(seeds)) {
			yield* transaction(s.admin, seeds)
		}
		const storedQuery = (name: string) =>
			`SELECT ${rowText(installed, name, "r")} AS row FROM ${tableText(installed, name)} AS r`
		const before = new Map<string, ReadonlySet<string>>()
		for (const name of storedNames) {
			const rows = yield* s.admin.queryValues(storedQuery(name), [])
			before.set(name, new Set(Arr.map(rows, (row) => String(row[0]))))
		}
		/** The document that writes unit `key`: each unit is written by at most one. */
		const ownerOf = (key: number): number =>
			defined(
				Arr.findFirstIndex(c.documents, (d) =>
					Arr.some(insertedNames, (n) =>
						Arr.some(d[n], (r) => (n === "Pull" || n === "PullTest" ? r[1] : r[0]) === key)
					)
				).pipe((o) => (o._tag === "Some" ? o.value : undefined)),
				`the document of unit ${key}`
			)
		const { out: reads, committed } = yield* Effect.scoped(
			Effect.gen(function* () {
				const session = yield* s.session(ownerSession())
				yield* session.query("BEGIN", [])
				const read = yield* Effect.onError(
					Effect.gen(function* () {
						yield* session.query("SELECT pg_catalog.set_config($1, $2, true)", [
							ownerApplySetting.name,
							ownerApplySetting.value
						])
						for (const name of insertedNames) {
							const pk = Arr.map(insertedColumns(installed, name), (p) => `t.${p}`)
							yield* session.query(
								`CREATE TEMP TABLE ${quoteIdent(`load_twin_${name}`)} ON COMMIT DROP AS SELECT 0::int4 AS load_document, ${Arr.join(pk, ", ")} FROM ${tableText(installed, name)} AS t LIMIT 0`,
								[]
							)
						}
						for (const r of refills) {
							const source = deriveSourceOf(installed.installation)
							for (const table of [deltaAdded(source, r), stagedAdded(source, r)]) {
								for (const statement of addedCommands(table)) {
									yield* session.query(statement, [])
								}
							}
						}
						for (const [document, rows] of c.documents.entries()) {
							for (const name of insertedNames) {
								if (Arr.isReadonlyArrayNonEmpty(rows[name])) {
									const pk = Arr.join(insertedColumns(installed, name), ", ")
									yield* session.query(
										`WITH ins AS (${insertOf(installed, name, rows[name])} RETURNING ${pk}) INSERT INTO ${quoteIdent(`load_twin_${name}`)} SELECT ${document}, ins.* FROM ins`,
										[]
									)
								}
							}
						}
						for (const r of refills) {
							const [removal, addition] = r.statements
							yield* session.query(emitText(removal, emptyNameMap, costChosen).text, [])
							const text = emitText(addition, emptyNameMap, costChosen).text
							const plan = yield* session.query(`EXPLAIN (COSTS OFF) ${text}`, [])
							const lines = Arr.map(plan.rows, (row) => String(row["QUERY PLAN"]))
							const table = installed.names.relation(r.relation).name
							assert.ok(
								Arr.some(lines, (l) => Str.includes("Conflict Arbiter Indexes")(l)) &&
									!Arr.some(
										lines,
										(l) => Str.includes("Scan")(l) && Str.includes(` on ${table}`)(l)
									),
								`the refill of ${r.relation} writes its stored table by its arbiter's probe, never a scan of it:\n${Arr.join(lines, "\n")}`
							)
							yield* session.query(text, [])
						}
						const out = new Map<string, Read>()
						for (const name of storedNames) {
							const refill = defined(
								Arr.findFirst(refills, (r) => r.relation === name).pipe((o) =>
									o._tag === "Some" ? o.value : undefined
								),
								`the refill of ${name}`
							)
							const delta = yield* session.query(
								`SELECT d.load_document, d.load_side, d.${quoteIdent(installed.names.column(name, unitField(name)))} AS unit, ${rowText(installed, name, "d")} AS row FROM ${quoteIdent(refill.delta.table.name)} AS d`,
								[]
							)
							const stored = yield* session.query(storedQuery(name), [])
							const { sql, columns } = opened.definition(name)
							const defined_ = yield* session.query(
								`SELECT ROW(${Arr.join(
									Arr.map(columns, (col) => `"r1".${quoteIdent(col.name)}`),
									", "
								)})::text AS row FROM (${sql}) AS "r1"`,
								[]
							)
							out.set(name, {
								stored: Arr.map(stored.rows, (row) => String(row["row"])),
								defined: Arr.map(defined_.rows, (row) => String(row["row"])),
								delta: Arr.map(delta.rows, (row) => ({
									row: String(row["row"]),
									side: String(row["load_side"]),
									document: Number(row["load_document"]),
									unit: Number(row["unit"])
								}))
							})
						}
						yield* session.query("COMMIT", [])
						/** Each stored relation after COMMIT: no capture took the apply's writes, so no judge ran at COMMIT. */
						const committed = new Map<string, ReadonlyArray<string>>()
						for (const name of storedNames) {
							const rows = yield* session.query(storedQuery(name), [])
							committed.set(
								name,
								Arr.map(rows.rows, (row) => String(row["row"]))
							)
						}
						return { out, committed }
					}),
					() => Effect.ignore(session.query("ROLLBACK", []))
				)
				return read
			})
		)
		/** SessionLast's rows its CHECK refused, each a session's last answer past it: their keys keep their stored rows, and
		 * the apply refuses each one's document (the load's checks), so LastSeen, over SessionLast's table, is read against
		 * no definition where any stands. */
		const refused = Arr.filter(
			defined(reads.get("SessionLast"), "what the apply read of SessionLast").delta,
			(d) => d.side === "refused"
		)
		const keyOf = (row: string): string =>
			Arr.join(Arr.take(Str.split(",")(Str.slice(1, -1)(row)), 2), ",")
		const refusedKeys = new Set(Arr.map(refused, (d) => keyOf(d.row)))
		for (const d of refused) {
			reached.note("a derived row refused by its table's CHECK")
			assert.ok(
				Number(Arr.lastNonEmpty(Str.split(",")(Str.slice(1, -1)(d.row)))) > highestLast,
				`SessionLast's refused row ${d.row} fails its CHECK`
			)
			assert.equal(
				d.document,
				ownerOf(d.unit),
				`SessionLast's refused row ${d.row} is credited to its unit's document`
			)
		}
		for (const name of storedNames) {
			const read = defined(reads.get(name), `what the apply read of ${name}`)
			const was = before.get(name) ?? new Set<string>()
			if (name === "LastSeen" && refusedKeys.size > 0) {
				continue
			}
			/** The definition's rows, at a refused key the row SessionLast held before instead. */
			const expected =
				name === "SessionLast"
					? [
							...Arr.filter(read.defined, (r) => !refusedKeys.has(keyOf(r))),
							...Arr.filter([...was], (r) => refusedKeys.has(keyOf(r)))
						]
					: read.defined
			assertThat(
				read.stored,
				setOf(expected),
				`after the apply, ${name} holds its definition's rows`
			)
			assertThat(
				committed.get(name) ?? [],
				setOf(read.stored),
				`after the apply's COMMIT, ${name} holds what its refill left: no capture or judge ran under the owner's apply`
			)
			const after = new Set(read.stored)
			const gained = Arr.filter(read.stored, (r) => !was.has(r))
			const lost = Arr.filter([...was], (r) => !after.has(r))
			assertThat(
				Arr.map(
					Arr.filter(read.delta, (d) => d.side === "added"),
					(d) => d.row
				),
				setOf(gained),
				`${name}'s refill delta holds exactly the rows it gained`
			)
			assertThat(
				Arr.map(
					Arr.filter(read.delta, (d) => d.side === "removed"),
					(d) => d.row
				),
				setOf(lost),
				`${name}'s refill delta holds exactly the rows it lost`
			)
			for (const d of read.delta) {
				assert.equal(
					d.document,
					ownerOf(d.unit),
					`${name}'s row ${d.row} is credited to the document of its unit`
				)
			}
			if (Arr.isReadonlyArrayNonEmpty(lost)) {
				reached.note(
					name === "LastSeen"
						? "a refill over a refilled relation removed a row"
						: "a stored row withdrawn"
				)
				if (name === "Tally" || name === "TestTally") {
					reached.note("a count moved")
				}
				if (name === "SessionLast") {
					reached.note("a session's last answer moved")
				}
			}
			if (name === "TestTally" && Arr.some(gained, (g) => Str.endsWith(",0)")(g))) {
				reached.note("a group inserted at zero")
			}
		}
	})

/** Who sends a write to a closed relation under the owner-apply marker or without it (`markerRun`). */
export interface MarkerCase {
	readonly who: "owner" | "other"
	readonly marked: boolean
	readonly op: "update" | "delete" | "insert"
}

/** A case of `markerRun` read off its name. */
export const markerCaseOf = (name: string): MarkerCase => {
	const [who, marked, op] = Str.split(" ")(name)
	return {
		who: who === "owner" ? "owner" : "other",
		marked: marked === "marked",
		op: op === "update" ? "update" : op === "insert" ? "insert" : "delete"
	}
}

/**
 * A write to a closed relation's row, Answer's, which its guard refuses, sent in one transaction by `who` (the
 * installation's owner, or another login that takes on the owner as it starts, which writes as the owner, the most a
 * session that is not the owner can be: a served login's role holds no write of the table at all) with the
 * owner-apply marker stated or not, then
 * rolled back; or an insert of an answer past SessionLast's CHECK, committed. Oracle: the guard, the capture and the
 * judge yield exactly to the owner's marked apply (physical/ddl/definer.ts ownerApplies): there the write succeeds and
 * the insert commits, judged by no one; everywhere else the update or delete is refused, 42501, and the insert is
 * captured and judged at COMMIT, SessionLast's CHECK refusing it, 23514.
 */
export const markerRun = (
	c: MarkerCase,
	installed: Installed
): Effect.Effect<
	void,
	SqlError | TransactionRolledBack | ExpectationFailed,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		yield* transaction(s.admin, [insertOf(installed, "Answer", [[1, 1, 1]])])
		/** The other session: an owner login, a login of its own that takes on the owner as it starts, so it writes as
		 * the owner and its SESSION_USER is not the owner's. */
		const session = yield* c.who === "owner"
			? s.session(ownerSession())
			: Effect.flatMap(s.ownerLogin([]), (credentials) =>
					s.session({
						as: { _tag: "Login", credentials },
						role: Option.none(),
						label: "an owner login"
					})
				)
		const [child, sitting, n] = insertedColumns(installed, "Answer")
		const write =
			c.op === "update"
				? `UPDATE ${tableText(installed, "Answer")} AS a SET ${defined(n, "n")} = 2 WHERE a.${defined(child, "child")} = 1 AND a.${defined(sitting, "s")} = 1`
				: c.op === "delete"
					? `DELETE FROM ${tableText(installed, "Answer")} AS a WHERE a.${defined(child, "child")} = 1`
					: insertOf(installed, "Answer", [[2, 1, highestLast + 1]])
		yield* session.query("BEGIN", [])
		yield* Effect.ensuring(
			Effect.gen(function* () {
				if (c.marked) {
					yield* session.query("SELECT pg_catalog.set_config($1, $2, true)", [
						ownerApplySetting.name,
						ownerApplySetting.value
					])
				}
				if (c.who === "owner" && c.marked) {
					yield* session.query(write, [])
					if (c.op === "insert") {
						yield* session.query("COMMIT", [])
					}
					return
				}
				if (c.op !== "insert") {
					yield* expectSqlstate(session.query(write, []), sqlstates.insufficientPrivilege)
					return
				}
				yield* session.query(write, [])
				yield* expectSqlstate(session.query("COMMIT", []), sqlstates.checkViolation)
			}),
			Effect.ignore(session.query("ROLLBACK", []))
		)
	})
