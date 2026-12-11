/** What rule-immediate.test.ts reads: its space over rule-whole.fixtures.ts's sealed judges, and each case's run. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	bracketOf,
	lawNamed,
	type Op,
	type ShapeKey,
	shapeKeys,
	statementsOf,
	tablesOf
} from "#test/pg/laws/rule-whole.fixtures.ts"
import { refusedByRecheck } from "#test/support/data-step.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { markerOf } from "#test/support/judge.ts"
import { firstRefusalOf, refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/**
 * When the case's transaction runs the judge: at COMMIT, deferred; with SET CONSTRAINTS ALL IMMEDIATE standing from its
 * start, where the judge, fired inside the write's first capture, defers itself to COMMIT; or at a checkpoint, a SET
 * CONSTRAINTS ALL IMMEDIATE after the write, which runs it over every capture the write ran.
 */
const modes = ["deferred", "standing immediate", "checkpoint"] as const
type Mode = (typeof modes)[number]

/**
 * The order of a write's statements in its one statement: as written, Node's then Expr's, or reversed, so the first
 * table a capture logs is the containing one or the contained one.
 */
const orders = ["as written", "reversed"] as const
type Order = (typeof orders)[number]

/**
 * The one statement a case's transaction writes, over document 1 stored whole and lawful before it
 * (rule-whole.fixtures.ts statementsOf `unit` at type 1): document 2 written whole and lawful; document 2 written whole
 * at type 0, which One type, a key, refuses; or the expression at document 1's start 1 deleted, a node of kind 1, which
 * Expressed, a containment, refuses, Expr closed, so a data step's delete, inside the bracket a migration's runner
 * sends (rule-whole.fixtures.ts bracketOf), whose re-check refuses it under Expressed's law, the judge reading none of
 * a closed relation's removed rows.
 */
const writes = ["lawful insert", "breaking insert", "breaking delete"] as const
type Write = (typeof writes)[number]

/** A case: the sealed judge's unit shape, when the judge runs, and the one statement the transaction writes. */
interface Immediate {
	readonly shape: ShapeKey
	readonly mode: Mode
	readonly write: Write
	readonly order: Order
}

export const immediateGen: Gen<Immediate> = (s) => ({
	shape: s.draw(element(shapeKeys)),
	mode: s.draw(element(modes)),
	write: s.draw(element(writes)),
	order: s.draw(element(orders))
})

export type ImmediateFeature =
	| "a lawful write committed"
	| "a lawful two-table statement committed under a standing SET CONSTRAINTS ALL IMMEDIATE, either order"
	| "a breaking insert refused at COMMIT"
	| "a breaking insert refused at COMMIT under a standing SET CONSTRAINTS ALL IMMEDIATE"
	| "a breaking insert refused at its checkpoint"
	| "a breaking delete refused by its bracket's re-check"

class Unjudged extends Data.TaggedError("Unjudged")<{ readonly message: string }> {}

/** A write of several statements as one: each before the last a data-modifying CTE of it, so every capture runs once. */
const oneStatement = (statements: ReadonlyArray<string>): string => {
	const [last, ...before] = Arr.reverse(statements)
	return last === undefined
		? ""
		: `${Arr.join(
				Arr.map(
					Arr.reverse(before),
					(s, i) => `${i === 0 ? "WITH" : ","} ${quoteIdent(`w${i}`)} AS (${s})`
				),
				" "
			)} ${last}`
}

/** The rows the judge's marker holds (test/support/judge.ts markerOf). */
const markerRows = (session: RawSession, marker: string) =>
	Effect.map(session.values(`SELECT count(*)::int8 FROM ${marker}`, []), (rows) =>
		Number(rows[0]?.[0])
	)

/**
 * Stores document 1 whole and lawful, then runs the case's transaction: under a standing SET CONSTRAINTS ALL IMMEDIATE,
 * set first, its one write, then COMMIT; deferred, its write, then COMMIT; at a checkpoint, its write, then SET
 * CONSTRAINTS ALL IMMEDIATE, then COMMIT. A breaking insert is refused by its rule's SQLSTATE at its checkpoint, else at
 * COMMIT, never at its statement: the judge runs over every capture of a statement. The delete is a data step's, inside
 * its bracket in every mode, refused by the bracket's re-check under Expressed's law, never at its statement or at
 * COMMIT. After each, the judge's marker holds no row: each arm deletes its row in the statement that inserted it, and a
 * refused transaction's goes with its rollback; the case's clone is its own, so every row the marker holds is the
 * case's.
 */
export const runImmediate = (
	installed: Installed,
	session: RawSession,
	k: Immediate,
	c: Case<ImmediateFeature>
) =>
	Effect.gen(function* () {
		const tables = tablesOf(installed, k.shape)
		const marker = markerOf(installed.installation)
		const where = Formatter.format(k)
		const empty = (after: string) =>
			Effect.gen(function* () {
				const held = yield* markerRows(session, marker)
				if (held > 0) {
					return yield* new Unjudged({
						message: `after ${after}, the judge's marker holds ${String(held)} rows, ${where}`
					})
				}
			})
		yield* session.begin
		yield* session.query(oneStatement(statementsOf(tables, { kind: "unit", doc: 1, type: 1 })), [])
		yield* session.commit
		yield* empty("storing document 1")
		const op: Exclude<Op, { readonly kind: "judge" }> =
			k.write === "breaking delete"
				? { kind: "unexpr", doc: 1, start: 1 }
				: { kind: "unit", doc: 2, type: k.write === "breaking insert" ? 0 : 1 }
		const statements = statementsOf(tables, op)
		const write = oneStatement(k.order === "reversed" ? Arr.reverse(statements) : statements)
		/** The delete of document 1's expression removes a closed relation's row: a data step's, inside its bracket. */
		const bracket = bracketOf("sealed", installed, [op])
		yield* session.begin
		if (k.mode === "standing immediate") {
			yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		}
		for (const sql of Option.match(bracket, { onNone: () => [], onSome: (b) => b.before })) {
			yield* session.query(sql, [])
		}
		/** The write, then, at a checkpoint, the SET CONSTRAINTS ALL IMMEDIATE that runs the judge over it. */
		const atStatement = yield* firstRefusalOf(
			k.mode === "checkpoint" ? [write, "SET CONSTRAINTS ALL IMMEDIATE"] : [write],
			(sql) => session.query(sql, [])
		)
		const atBracket = Option.isSome(atStatement)
			? Option.none()
			: yield* firstRefusalOf(
					Option.match(bracket, { onNone: () => [], onSome: (b) => [...b.checks, ...b.after] }),
					(sql) => session.query(sql, [])
				)
		const before = Option.orElse(atStatement, () => atBracket)
		if (Option.isSome(before)) {
			yield* session.rollback
		}
		const atCommit = Option.isSome(before) ? Option.none() : yield* refusalOf(session.commit)
		/** Each moment's refusal, as the case met it, for its failures' messages. */
		const met = Formatter.format({ atStatement, atBracket, atCommit })
		switch (k.write) {
			case "lawful insert": {
				const refused = Option.orElse(before, () => atCommit)
				if (Option.isSome(refused)) {
					return yield* new Unjudged({
						message: `a lawful write was refused under ${refused.value.code}: ${refused.value.message}, ${where}`
					})
				}
				c.note(
					k.mode === "standing immediate"
						? "a lawful two-table statement committed under a standing SET CONSTRAINTS ALL IMMEDIATE, either order"
						: "a lawful write committed"
				)
				break
			}
			case "breaking insert": {
				const at = k.mode === "checkpoint" ? atStatement : atCommit
				if (Option.isNone(at) || at.value.code !== sqlstates.uniqueViolation) {
					return yield* new Unjudged({
						message: `a breaking insert was not refused by ${sqlstates.uniqueViolation} ${k.mode === "checkpoint" ? "at its checkpoint" : "at COMMIT"}: ${met}, ${where}`
					})
				}
				c.note(
					k.mode === "checkpoint"
						? "a breaking insert refused at its checkpoint"
						: k.mode === "standing immediate"
							? "a breaking insert refused at COMMIT under a standing SET CONSTRAINTS ALL IMMEDIATE"
							: "a breaking insert refused at COMMIT"
				)
				break
			}
			case "breaking delete": {
				const law = lawNamed(installed.installation, "Expressed")
				if (Option.isNone(atBracket) || !refusedByRecheck(atBracket.value, law)) {
					return yield* new Unjudged({
						message: `a breaking delete was not refused by its bracket's re-check under Expressed's law ${law}: ${met}, ${where}`
					})
				}
				c.note("a breaking delete refused by its bracket's re-check")
				break
			}
		}
		yield* empty("the case's transaction")
	})
