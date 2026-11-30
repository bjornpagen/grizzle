/** What the property of row-dispatch.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { array, type Gen, subset } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A root, mutable in its unit. */
const Root = relation("Root", { root: int4 }, ["root"])
/** A parent under a root, mutable in its unit, its `v` a field no containment reads. */
const Parent = relation("Parent", { parent: int4, root: int4, v: int4 }, ["parent"])
/** A parent's children. */
const Child = relation("Child", { parent: int4, k: int4 }, ["parent", "k"])
/** A parent's tags. */
const Tag = relation("Tag", { parent: int4, t: int4 }, ["parent", "t"])
/** A relation no containment reads. */
const Other = relation("Other", { id: int4 }, ["id"])

/**
 * Three containments, each into a target a write changes, so each is held by its row probes (laws/model/plan.ts
 * changingTargetDischarge, RuleHolder `rows`): a parent's root among the roots, and a child's and a tag's parent among
 * the parents. Parent's row probe holds both sides: its news, which the first containment's block probes Root over, and
 * its olds, which the second's and the third's blocks probe Child and Tag over (physical/ddl/rules.ts addRowProbes).
 */
const Probed = schema(
	"RowDispatch",
	[Root, Parent, Child, Tag, Other],
	[
		contained(on(Parent, "root"), on(Root, "root")),
		contained(on(Child, "parent"), on(Parent, "parent")),
		contained(on(Tag, "parent"), on(Parent, "parent")),
		mutable(Root),
		mutable(Parent),
		mutable(Child),
		mutable(Tag),
		mutable(Other),
		unit("R", { root: int4 }),
		unit("P", { parent: int4 }),
		unit("O", { id: int4 })
	]
)

/** RowDispatch installed through its first migration, with no login. */
export const rowDispatchTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "row dispatch",
	content: { schema: "RowDispatch", logins: [] },
	versions: [{ schema: Probed, declarations: noDeclarations }],
	options: {
		label: "row_dispatch",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** The stored relations, each one table. */
const tables = [Root, Parent, Child, Tag, Other] as const

/** A write of one row, which breaks no containment. */
const ops = [
	"insert Root",
	"delete Root",
	"insert Parent",
	"delete Parent",
	"update Parent v",
	"insert Child",
	"delete Child",
	"insert Tag",
	"delete Tag",
	"insert Other",
	"delete Other"
] as const
type Op = (typeof ops)[number]

/** The most transactions a case runs in its one session. */
const transactionsAtMost = 3

/** A case: its session's transactions in order, each the writes it makes, at least one. */
export interface Writes {
	readonly transactions: ReadonlyArray<ReadonlyArray<Op>>
}

export const writesGen: Gen<Writes> = (s) => ({
	transactions: s.draw(array(subset(ops, { min: 1, max: 4 }), { min: 1, max: transactionsAtMost }))
})

export type RowDispatchFeature =
	| "a table's news probed beside its olds unprobed"
	| "a table's olds probed by two rules"
	| "an update of a field no containment reads"
	| "a transaction whose writes probe nothing"

/**
 * The tables each write's events have their row probes read, and so hold ACCESS SHARE on to COMMIT: PostgreSQL locks
 * every relation a statement's plan reads when it runs it, and a block runs only where a selection it takes holds a row
 * its event wrote. An insert of a source row probes its target, the target's key read; a delete of a target row probes
 * each source at its key and the target again there, both read by one statement of each rule; every other write fires
 * no event of a side a block reads: a root's or a parent's insert gains no target row a containment can break, a
 * child's, a tag's or a parent's delete loses no source row a containment reads, an update of `v` names no column a
 * probe reads, and Other is read by no containment.
 */
const probedBy = (op: Op): ReadonlyArray<string> => {
	switch (op) {
		case "insert Parent":
			return ["Root"]
		case "delete Root":
			return ["Parent", "Root"]
		case "delete Parent":
			return ["Child", "Tag", "Parent"]
		case "insert Child":
		case "insert Tag":
			return ["Parent"]
		case "insert Root":
		case "update Parent v":
		case "delete Child":
		case "delete Tag":
		case "insert Other":
		case "delete Other":
			return []
	}
}

/**
 * The rows every transaction's writes find: for transaction t, a root 100 + t no parent names, a parent 100 + t under
 * root 1 with no child and no tag, a child and a tag 100 + t of parent 1, and an other 100 + t; and root 1 with its
 * parent 1, which no write removes.
 */
const seeded = (installed: Installed): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const ts = Array.from({ length: transactionsAtMost }, (_, t) => t)
	const rows = (values: ReadonlyArray<string>): string => Arr.join(values, ", ")
	return [
		`INSERT INTO ${names.table(Root)} (root) VALUES ${rows(["(1)", ...Arr.map(ts, (t) => `(${100 + t})`)])}`,
		`INSERT INTO ${names.table(Parent)} (parent, root, v) VALUES ${rows(["(1, 1, 0)", ...Arr.map(ts, (t) => `(${100 + t}, 1, 0)`)])}`,
		`INSERT INTO ${names.table(Child)} (parent, k) VALUES ${rows(Arr.map(ts, (t) => `(1, ${100 + t})`))}`,
		`INSERT INTO ${names.table(Tag)} (parent, t) VALUES ${rows(Arr.map(ts, (t) => `(1, ${100 + t})`))}`,
		`INSERT INTO ${names.table(Other)} (id) VALUES ${rows(Arr.map(ts, (t) => `(${100 + t})`))}`
	]
}

/** The statement of `op` in transaction `t`: a row no transaction wrote before, or one `seeded` stored for it alone. */
const statementOf = (installed: Installed, op: Op, t: number): string => {
	const names = namesOf(installed)
	switch (op) {
		case "insert Root":
			return `INSERT INTO ${names.table(Root)} (root) VALUES (${300 + t})`
		case "delete Root":
			return `DELETE FROM ${names.table(Root)} WHERE root = ${100 + t}`
		case "insert Parent":
			return `INSERT INTO ${names.table(Parent)} (parent, root, v) VALUES (${300 + t}, 1, 0)`
		case "delete Parent":
			return `DELETE FROM ${names.table(Parent)} WHERE parent = ${100 + t}`
		case "update Parent v":
			return `UPDATE ${names.table(Parent)} SET v = v + 1 WHERE parent = 1`
		case "insert Child":
			return `INSERT INTO ${names.table(Child)} (parent, k) VALUES (1, ${300 + t})`
		case "delete Child":
			return `DELETE FROM ${names.table(Child)} WHERE parent = 1 AND k = ${100 + t}`
		case "insert Tag":
			return `INSERT INTO ${names.table(Tag)} (parent, t) VALUES (1, ${300 + t})`
		case "delete Tag":
			return `DELETE FROM ${names.table(Tag)} WHERE parent = 1 AND t = ${100 + t}`
		case "insert Other":
			return `INSERT INTO ${names.table(Other)} (id) VALUES (${300 + t})`
		case "delete Other":
			return `DELETE FROM ${names.table(Other)} WHERE id = ${100 + t}`
	}
}

/** The sorted text of a set of names, for a report. */
const listed = (names: Iterable<string>): string =>
	Formatter.format(Arr.sort([...names], Order.String))

/** Whether two sets of names hold the same names. */
const sameSet = (x: ReadonlySet<string>, y: ReadonlySet<string>): boolean =>
	x.size === y.size && Arr.every([...x], (n) => y.has(n))

/** The stored relations the session holds ACCESS SHARE on, by their declared names: a write takes ROW EXCLUSIVE on the
 * table it writes, never ACCESS SHARE, so each is a read's. */
const locked = (installed: Installed, session: RawSession) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const held = new Set<string>()
		for (const r of tables) {
			const [[locks] = []] = yield* session.values(
				`SELECT EXISTS (SELECT FROM pg_catalog.pg_locks WHERE pid = pg_catalog.pg_backend_pid() AND locktype = 'relation' AND mode = 'AccessShareLock' AND relation = ${quoteString(names.table(r))}::pg_catalog.regclass)`,
				[]
			)
			if (locks === true) {
				held.add(r.name)
			}
		}
		return held
	})

/**
 * One case on a fresh clone, in one session, each transaction in turn: its writes, its row probes run by SET
 * CONSTRAINTS ALL IMMEDIATE, then the stored tables the session holds ACCESS SHARE on read, and COMMIT. They are exactly
 * the tables the row probes of its written rows read (`probedBy`): each event runs the blocks of the side its row
 * stands on, and no other.
 */
export const runWrites = (
	installed: Installed,
	admin: PgConnection,
	session: RawSession,
	drawn: Writes,
	c: Case<RowDispatchFeature>
) =>
	Effect.gen(function* () {
		for (const sql of seeded(installed)) {
			yield* admin.query(sql, [])
		}
		for (const [t, writes] of drawn.transactions.entries()) {
			const where = `transaction ${t} of ${Formatter.format(drawn)}`
			yield* session.begin
			for (const op of writes) {
				yield* session.query(statementOf(installed, op, t), [])
			}
			yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
			const held = yield* locked(installed, session)
			const expected = new Set(Arr.flatMap(writes, probedBy))
			assert.ok(
				sameSet(held, expected),
				`${where}: the transaction holds ACCESS SHARE on exactly the tables its row probes read, ${listed(expected)}, not ${listed(held)}`
			)
			if (Arr.contains(writes, "insert Parent") && !Arr.contains(writes, "delete Parent")) {
				c.note("a table's news probed beside its olds unprobed")
			}
			if (Arr.contains(writes, "delete Parent")) {
				c.note("a table's olds probed by two rules")
			}
			if (Arr.contains(writes, "update Parent v")) {
				c.note("an update of a field no containment reads")
			}
			if (expected.size === 0) {
				c.note("a transaction whose writes probe nothing")
			}
			yield* session.commit
		}
	})
