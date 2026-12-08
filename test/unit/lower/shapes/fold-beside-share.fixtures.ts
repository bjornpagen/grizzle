/** What fold-beside-share.test.ts reads: its schema, its box and the statements of a case's write. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Num, Type } from "#compiler/public/compute.ts"
import { exactInteger, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema } from "#compiler/public/schema.ts"
import type { FromSource, SqlStatement } from "#compiler/sql/ast.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { sentSources } from "#test/support/sent.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * Each child's visits to a stage, the time budget each visit opened with, the visits suspended, and the answers and
 * marks signed in a visit, as qti-pie's ledger holds a timed sitting's candidate sessions and their budgets for metis
 * (packages/ledger delivery.ts NextBudget, sitting-programs.ts resumeTest): a suspended visit's budget left is what it
 * opened with less the time from its opening to its last sign. A clerk's account names its one person, and a session
 * its one child, as metis's sessionOpenSitting reaches a sitting from the call's session through its clerk's account.
 */
const Account = relation("Account", { clerk: int4, person: int4 }, ["clerk"])
const Session = relation("Session", { session: int4, child: int4 }, ["session"])
const visit = { child: int4, stage: int4, k: int4 } as const
const Visit = relation("Visit", { ...visit, at: int4 }, ["child", "stage", "k"])
const Budget = relation("Budget", { ...visit, remaining: int4 }, ["child", "stage", "k"])
const Suspension = relation("Suspension", visit, ["child", "stage", "k"])
const sign = { ...visit, seq: int4, at: int4 } as const
const Answer = relation("Answer", sign, ["child", "stage", "k", "seq"])
const Mark = relation("Mark", sign, ["child", "stage", "k", "seq"])
/** The budgets the write records: each sitting's next visit, with the budget its last suspended visit left. */
const NextBudget = relation(
	"NextBudget",
	{ child: int4, stage: int4, k: natural, remaining: exactInteger },
	["child", "stage", "k"]
)
const Stored = schema(
	"FoldBesideShare",
	[Account, Session, Visit, Budget, Suspension, Answer, Mark, NextBudget],
	[]
)

/** The sittings a read reads at, a relation parameter of the call: a child at a stage. */
const sittings = { child: int4, stage: int4 } as const

/** Every sign of a visit: its answers and its marks, one union of two rules. */
const signs = query(Stored)
	.rule((r) => {
		const { child, stage, k, at } = v(Answer, "answer")
		return r.match(Answer, { child, stage, k, at }).find({ child, stage, k, at })
	})
	.rule((r) => {
		const { child, stage, k, at } = v(Mark, "mark")
		return r.match(Mark, { child, stage, k, at }).find({ child, stage, k, at })
	})

/** Each visit's last sign, a fold of the union by the visit. */
const lastSigns = query(Stored).rule((r) => {
	const { child, stage, k } = v(Visit, "signed")
	const { at } = v(signs, "sign")
	return r
		.match(Visit, { child, stage, k })
		.match(signs, { child, stage, k, at })
		.find({ child, stage, k, at: r.max(at) })
})

/**
 * What the share is over: each suspended visit's budget left at its last sign, what it opened with less the time from its
 * opening to its last sign, a fold of the visit's signs beside the stored relations; or the budget each suspended visit
 * opened with, widened to the exact integer the write records, the budget, the visit and the suspension alone, stored
 * relations an index reads at a key (share/keys.ts Lookups), as metis's start shared its test sessions joined to their
 * response snapshots.
 */
export type Share = "at its last sign" | "at its opening"

/**
 * The share at `share`: every child's at every stage, a derived relation its readers read (metis's NextBudget), which
 * the installation stores nowhere, its definition read where it is.
 */
const budgetsLeftOf = (share: Share) =>
	derived(
		"BudgetsLeft",
		share === "at its last sign"
			? query(Stored).rule((r) => {
					const { child, stage, k, remaining } = v(Budget, "budget")
					const { at: began } = v(Visit, "visit")
					const { at: last } = v(lastSigns, "last")
					return r
						.match(Budget, { child, stage, k, remaining })
						.match(Visit, { child, stage, k, at: began })
						.match(Suspension, { child, stage, k })
						.match(lastSigns, { child, stage, k, at: last })
						.find({ child, stage, k, left: Num.sub(remaining, Num.sub(last, began)) })
				})
			: query(Stored).rule((r) => {
					const { child, stage, k, remaining } = v(Budget, "budget")
					return r
						.match(Budget, { child, stage, k, remaining })
						.match(Visit, { child, stage, k })
						.match(Suspension, { child, stage, k })
						.find({ child, stage, k, left: Type.cast(remaining, exactInteger) })
				})
	)

/**
 * What the write records and at which sitting: the budget the sitting's last suspended visit left, at the call's
 * clerk's person or at its session's child, the share read through its fold and beside it; that budget where the visit
 * was signed, at the clerk's person, the visit's last sign read beside the fold and the share; the sitting's next visit,
 * at the clerk's person, the share read through its fold alone; or the budget left at the sitting the call names, which
 * its values bind whole.
 */
export type Written =
	| "the budget left at the clerk's person"
	| "the budget left at the session's child"
	| "the signed budget left at the clerk's person"
	| "the next visit at the clerk's person"
	| "the budget left at the named sitting"

export interface Box {
	readonly written: Written
	readonly share: Share
}

export const writtens = [
	"the budget left at the clerk's person",
	"the budget left at the session's child",
	"the signed budget left at the clerk's person",
	"the next visit at the clerk's person",
	"the budget left at the named sitting"
] as const satisfies ReadonlyArray<Written>

export const shares = ["at its last sign", "at its opening"] as const satisfies ReadonlyArray<Share>

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(writtens, (written) => Arr.map(shares, (share) => ({ written, share })))
)

/** A statement the case sends: the statement as bound (sql/ast.ts EmittedSql `bound`), and its text. */
export interface Sent {
	readonly bound: SqlStatement
	readonly text: string
}

/** Each statement each write over the share at `share` sends, by what it records and at which sitting. */
const programOf = (share: Share): ((written: Written) => ReadonlyArray<Sent>) => {
	const budgetsLeft = budgetsLeftOf(share)
	const Budgets = schema.extend([Stored], "FoldBesideShareLeft", [budgetsLeft], [])

	/** Each of the call's sittings' last suspended visit: a fold of the share by the sitting. */
	const lastSuspended = query(Budgets).rule((r) => {
		const s = r.relation("sittings", sittings)
		const { child, stage } = v(s, "sitting")
		const { k, left } = v(budgetsLeft, "left")
		return r
			.match(s, { child, stage })
			.match(budgetsLeft, { child, stage, k, left })
			.find({ child, stage, k: r.max(k) })
	})

	/**
	 * The budget each of the call's sittings' last suspended visit left: the fold of the share, and the share beside it
	 * at the fold's key, two reads of the share in one region.
	 */
	const lastLeft = query(Budgets).rule((r) => {
		const last = lastSuspended.bind({ sittings: r.relation("sittings", sittings) })
		const { child, stage, k } = v(last, "last")
		const { left } = v(budgetsLeft, "left")
		return r
			.match(last, { child, stage, k })
			.match(budgetsLeft, { child, stage, k, left })
			.find({ child, stage, left })
	})

	/**
	 * The budget each of the call's sittings' last suspended visit left where that visit was signed: the fold of the
	 * share and the share beside it at the fold's key, as lastLeft reads them, and beside both the visit's last sign, a
	 * fold of every child's signs that the call's stage alone restricts and no index reads at a key.
	 */
	const lastSignedLeft = query(Budgets).rule((r) => {
		const last = lastSuspended.bind({ sittings: r.relation("sittings", sittings) })
		const { child, stage, k } = v(last, "last")
		const { left } = v(budgetsLeft, "left")
		return r
			.match(last, { child, stage, k })
			.match(budgetsLeft, { child, stage, k, left })
			.match(lastSigns, { child, stage, k })
			.find({ child, stage, left })
	})

	/**
	 * The next visit of each of the call's sittings, its number its visits' count, with the budget its last suspended
	 * visit left as `leftAt` reads it.
	 */
	const nextAt = (leftAt: typeof lastLeft) =>
		query(Budgets).rule((r) => {
			const s = r.relation("sittings", sittings)
			const leftOf = leftAt.bind({ sittings: s })
			const { child, stage } = v(s, "sitting")
			const { left } = v(leftOf, "left")
			const { k: visited, at } = v(Visit, "visited")
			return r
				.match(s, { child, stage })
				.match(Visit, { child, stage, k: visited, at })
				.match(leftOf, { child, stage, left })
				.find({ child, stage, k: r.count(), remaining: left })
		})

	/**
	 * The next visit of each of the call's sittings that holds a suspended visit, its number its last suspended visit's
	 * visits' count, its budget none: the share read through its fold alone.
	 */
	const nextOfLast = query(Budgets).rule((r) => {
		const s = r.relation("sittings", sittings)
		const last = lastSuspended.bind({ sittings: s })
		const { child, stage } = v(s, "sitting")
		const { k } = v(last, "last")
		const { at } = v(Visit, "visited")
		return r
			.match(s, { child, stage })
			.match(last, { child, stage, k })
			.match(Visit, { child, stage, k, at })
			.find({ child, stage, k: r.count(), remaining: 0n })
	})

	/**
	 * The sitting of the call's clerk's person at the call's stage: a child stored rows hold, no value of the call, which
	 * the call's clerk binds through the account's key.
	 */
	const clerksPerson = query(Budgets).rule((r) => {
		const { person } = v(Account, "account")
		return r
			.match(Account, { clerk: r.param("clerk", int4), person })
			.find({ child: person, stage: r.param("stage", int4) })
	})

	/** The sitting of the call's session's child at the call's stage, which the call's session binds through its key. */
	const sessionsChild = query(Budgets).rule((r) => {
		const { child } = v(Session, "session")
		return r
			.match(Session, { session: r.param("session", int4), child })
			.find({ child, stage: r.param("stage", int4) })
	})

	/** The sitting the call names, a child and a stage, each a value of the call. */
	const named = query(Budgets).rule((r) =>
		r.find({ child: r.param("child", int4), stage: r.param("stage", int4) })
	)

	const reality = writeOver(succeeded(testArtifacts(Budgets, testCompile)))

	/** Each statement `write` sends, as bound (write/program/artifact.ts FormText `bound`). */
	const writeOf = (write: unknown): ReadonlyArray<Sent> =>
		Arr.map(
			succeeded(
				compileWrite(checking(Budgets), descOf(write), reality),
				"the case's write compiles"
			).artifact.statements,
			(s) => ({ bound: s.text.bound, text: s.spec.sql })
		)

	return (written) => {
		switch (written) {
			case "the budget left at the clerk's person":
				return writeOf(
					ChangeSet.empty(Budgets)
						.insert(NextBudget, nextAt(lastLeft))
						.bind({ sittings: clerksPerson })
				)
			case "the budget left at the session's child":
				return writeOf(
					ChangeSet.empty(Budgets)
						.insert(NextBudget, nextAt(lastLeft))
						.bind({ sittings: sessionsChild })
				)
			case "the signed budget left at the clerk's person":
				return writeOf(
					ChangeSet.empty(Budgets)
						.insert(NextBudget, nextAt(lastSignedLeft))
						.bind({ sittings: clerksPerson })
				)
			case "the next visit at the clerk's person":
				return writeOf(
					ChangeSet.empty(Budgets).insert(NextBudget, nextOfLast).bind({ sittings: clerksPerson })
				)
			case "the budget left at the named sitting":
				return writeOf(
					ChangeSet.empty(Budgets).insert(NextBudget, nextAt(lastLeft)).bind({ sittings: named })
				)
		}
	}
}

/** The writes over each share, its schema compiled once. */
const programs = Object.freeze({
	"at its last sign": programOf("at its last sign"),
	"at its opening": programOf("at its opening")
} satisfies Record<Share, (written: Written) => ReadonlyArray<Sent>>)

/** Each statement the case's write sends. */
export const statementsOf = (box: Box): ReadonlyArray<Sent> => programs[box.share](box.written)

/** The tables of a visit, each read at a child where the call's sittings key the read. */
const visitTables: ReadonlyArray<string> = ["budget", "visit", "suspension", "answer", "mark"]

/** The columns of its table a stored read binds: a read's seek or its prefix, or a probe's columns. */
const boundColumns = (source: FromSource): ReadonlyArray<string> => {
	if (source.kind === "probe") {
		return Arr.flatMap(source.by.columns, (c) =>
			c.key.kind === "column" ? [c.key.column] : c.key.columns
		)
	}
	if (source.kind !== "read") {
		return []
	}
	switch (source.access.kind) {
		case "seek":
		case "ordered":
		case "range":
		case "allen":
		case "network":
			return Arr.map(source.access.bound, (b) => b.column)
		case "row":
			return source.access.columns
		case "whole":
		case "tid":
		case "nearest":
		case "search":
			return []
	}
}

/**
 * Each read of a visit's table in `statements` that binds no child, by its table and the columns it binds: a read of
 * every child's rows at what the call's values restrict alone.
 */
export const unkeyedReads = (statements: ReadonlyArray<Sent>): ReadonlyArray<string> =>
	Arr.flatMap(statements, (s) =>
		Arr.flatMap(sentSources(s.bound), (source) => {
			if (source.kind !== "read" && source.kind !== "probe") {
				return []
			}
			const table = source.table.name
			if (!Arr.contains(visitTables, table)) {
				return []
			}
			const bound = boundColumns(source)
			return Arr.contains(bound, "child") ? [] : [`${table} at (${Arr.join(bound, ", ")})`]
		})
	)
