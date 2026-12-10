/**
 * No statement updates a row twice. PostgreSQL runs every data-modifying part of a statement over one snapshot and
 * applies one change of a row two of them update, dropping the other's with no error (the second meets the row its own
 * command changed), so two updates of one row in one statement lose a write. Each update states the rows it may change
 * (sql/ast.ts UpdateRegion), and a statement is emitted only where every two updates of one table are proved apart by
 * their regions: the seam and the drawn rows of one family over one groups CTE, which share no row, since a seam is the
 * member just before its group's first drawn slot. Any other pair is an internal compiler error: the builder writes the
 * rows in one update, or proves them apart by a region the rule reads.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	type CteBody,
	type SqlStatement,
	type UpdateRegion,
	ctesOfWith
} from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"

/** One update a statement makes: the table it updates, by its printed name, and the rows it may change. */
export interface Updating {
	readonly table: string
	readonly region: UpdateRegion
}

/** The updates of a data-modifying statement or WITH part: an UPDATE's, an INSERT's ON CONFLICT DO UPDATE's, and a
 * MERGE's, one however many of its WHEN clauses update, since a MERGE changes each target row once (sql/ast.ts Merge). */
export const ownUpdates = (statement: SqlStatement | CteBody): ReadonlyArray<Updating> => {
	if (statement.kind === "update") {
		return [{ table: printObjectName(statement.table), region: statement.region }]
	}
	if (statement.kind === "insert") {
		const conflict = statement.onConflict
		return conflict.kind === "columns" && conflict.action.kind === "doUpdate"
			? [{ table: printObjectName(statement.table), region: conflict.action.region }]
			: []
	}
	if (statement.kind === "merge") {
		return statement.whens.some((w) => w.action.kind === "update")
			? [{ table: printObjectName(statement.table), region: statement.region }]
			: []
	}
	return []
}

/** Every update a statement makes, its own and its top-level WITH's, the one level PostgreSQL admits a data-modifying
 * part at. */
const updatesOf = (statement: SqlStatement): ReadonlyArray<Updating> => {
	const parts =
		statement.kind === "select" ||
		statement.kind === "insert" ||
		statement.kind === "update" ||
		statement.kind === "delete" ||
		statement.kind === "merge"
			? ctesOfWith(statement.with).flatMap((c) => ownUpdates(c.query))
			: []
	return [...parts, ...ownUpdates(statement)]
}

/** Whether two regions of one table share no row: the seam and the drawn rows of one family over one groups CTE. */
const apart = (a: UpdateRegion, b: UpdateRegion): boolean =>
	a.kind === "slots" &&
	b.kind === "slots" &&
	a.family === b.family &&
	a.groups === b.groups &&
	a.side !== b.side

const regionText = (r: UpdateRegion): string =>
	r.kind === "slots" ? `the ${r.side} rows of ${r.family} over ${r.groups}` : r.of

/** Holds that no two of `statement`'s updates of one table may share a row (see the header): an ICE where two may. */
export const disjointUpdates = (statement: SqlStatement): void => {
	const updates = updatesOf(statement)
	for (const [i, a] of updates.entries()) {
		for (const b of updates.slice(i + 1)) {
			if (a.table === b.table && !apart(a.region, b.region)) {
				defect(
					`a statement whose two updates of ${a.table} may change one row, which PostgreSQL updates once: ${regionText(a.region)}, and ${regionText(b.region)}`
				)
			}
		}
	}
}
