import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { Array as Arr, Formatter, Result } from "effect"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { NodeOf } from "#compiler/ir/rel.ts"
import { baseOf, numericTypmodOf, type ScalarType, sameScalarType } from "#compiler/ir/scalar.ts"
import type { StatementRole, StatementRoots, StatementTree } from "#compiler/runtime/lower/tree.ts"
import { admittedText, keyText } from "#compiler/scalar/values/identity.ts"
import { strictReader } from "#test/support/kernel/strict.ts"
import type { RawRow } from "#test/support/oracle/install/capture.ts"

/** A statement of a program in flight order: its structural label, and the Attach node it delivers, for an attachment. */
export interface Labeled<S> {
	readonly statement: S
	readonly label: string
	readonly attach: NodeOf<"Attach"> | undefined
}

/** The label of a delivered statement of `role`: "main", or "group <g>" for a heading group of a heterogeneous union. */
const rootLabel = (role: StatementRole): string => {
	switch (role.kind) {
		case "main":
			return "main"
		case "headingGroup":
			return `group ${role.group}`
		case "attachment":
			return "attachment"
	}
}

/**
 * Each statement of a program in flight order with its structural label: "main", "group <g>" for a heading group of a
 * heterogeneous union, and "<parent label>/<name>" for an attachment, so nested attachments are labeled by their path.
 */
export const labeledStatements = <S extends { readonly role: StatementRole }>(
	roots: StatementRoots<S>
): ReadonlyArray<Labeled<S>> => {
	const out: Array<Labeled<S>> = []
	const under = (tree: StatementTree<S>, label: string): void => {
		for (const a of tree.attachments) {
			const own = `${label}/${a.attach.name}`
			out.push({ statement: a.statement, label: own, attach: a.attach })
			under(a, own)
		}
	}
	for (const tree of roots) {
		const label = rootLabel(tree.statement.role)
		out.push({ statement: tree.statement, label, attach: undefined })
		under(tree, label)
	}
	return out
}

/**
 * A cell a run does not state: the reference's value of a term the host evaluator declines, which PostgreSQL alone
 * computes. It holds no value's text; the comparison reads its column's type alone.
 */
export const unstated = Object.freeze({ kind: "unstated" } as const)
type Unstated = typeof unstated

/** A cell of a run: its output text, or unstated (the reference's alone: a database run states every cell). */
export type RunCell = string | Unstated

/**
 * One statement of a run: what it delivers and the rows it returned, each cell a `C`: a database run's every cell its
 * text, the reference's a text or unstated.
 */
export interface StatementRows<C extends RunCell = string> {
	readonly label: string
	/** The output column names, the parent key columns of an attachment first. */
	readonly columns: ReadonlyArray<string>
	/**
	 * The count of the leading parent key columns: an attachment's parent key, none otherwise. The shell stitches an
	 * attachment's rows onto its parents by their key text (adapter/reader/execution.ts attachedOf, values/identity.ts
	 * keyText), so a parent key cell delivers no value of its own, only its class under PostgreSQL's equality, which is
	 * what the comparison reads of it (comparedCell).
	 */
	readonly parentKeyWidth: number
	/**
	 * The output column types, position by position: a lowering's statement heading, or the query's own heading for the
	 * reference.
	 */
	readonly types: ReadonlyArray<ScalarType>
	/** The installation's codes, which a closed id's or a set's text is read under. */
	readonly codes: Codebook
	readonly rows: ReadonlyArray<ReadonlyArray<C>>
}

/** The cell at column i of a row its statement's heading covers; a missing one is a defect of the run. */
const cellAt = <C extends RunCell>(row: ReadonlyArray<C>, i: number): C => {
	const cell = row[i]
	if (cell === undefined) {
		throw new Error(`a row holds no column ${i}`)
	}
	return cell
}

/**
 * The canonical text of a cell of `type`: the kernel's strict reading of PostgreSQL's output text (kernel/strict.ts),
 * which admits only what the output function writes, written in the value's one form (values/identity.ts
 * canonicalText). Two cells have one canonical text exactly when they spell one value, so 1.50 and 1.5 agree, and any
 * other difference of value does not, a float's -0 and 0 among them, two values since c067533e8. The comparison shares no text shortcut with production
 * (codec/scalar.ts cellText): it reads every cell to its value first, a closed id's or a set's under the installation's
 * codes. A text the strict reader refuses is no output of the type, a defect of the run.
 */
export const canonicalCell = (type: ScalarType, codes: Codebook): ((cell: string) => string) => {
	const read = strictReader(type, codes)
	const spec = carrierSpecOf(type, codes)
	return (cell) => {
		const value = read(cell)
		if (Result.isFailure(value)) {
			throw new Error(`${Formatter.format(cell)} is no output text of its type (${value.failure})`)
		}
		return admittedText(spec, value.success)
	}
}

/**
 * The key text of a parent key cell of `type`: its canonical text's (canonicalCell) key text (values/identity.ts
 * keyText), its class under PostgreSQL's equality, a float's -0 and 0 one, the identity the shell stitches an
 * attachment's children to their parents by (codec/read.ts cellText, keyText).
 */
export const keyCell = (type: ScalarType, codes: Codebook): ((cell: string) => string) => {
	const canonical = canonicalCell(type, codes)
	const spec = carrierSpecOf(type, codes)
	return (cell) => keyText(spec, canonical(cell))
}

/**
 * The text a statement's column `i` is compared by: a parent key column's key text (keyCell), as the shell stitches by
 * it (StatementRows.parentKeyWidth); any other column's canonical text (canonicalCell), its value.
 */
const comparedCell = <C extends RunCell>(
	s: StatementRows<C>,
	i: number
): ((cell: string) => string) => {
	const type = s.types[i]
	if (type === undefined) {
		throw new Error(`${s.label}: no type for column ${i}`)
	}
	if (i >= s.parentKeyWidth) {
		return canonicalCell(type, s.codes)
	}
	return keyCell(type, s.codes)
}

/**
 * A database statement's rows as values: each cell read as the text it is compared by (comparedCell), so two spellings
 * of one value (1.0 and 1.00) are one row.
 */
export const canonicalRows = (s: StatementRows): ReadonlyArray<RawRow> => {
	const texts = Arr.map(s.columns, (_, i) => comparedCell(s, i))
	return Arr.map(s.rows, (row) => Arr.map(texts, (text, i) => text(cellAt(row, i))))
}

/** A row's cells, each its value's text, or unstated, read by `texts`, one per column. */
const readCells = (
	texts: ReadonlyArray<(cell: string) => string>,
	row: ReadonlyArray<RunCell>
): ReadonlyArray<RunCell> =>
	Arr.map(texts, (text, i) => {
		const cell = cellAt(row, i)
		return typeof cell === "string" ? text(cell) : cell
	})

/** A row that states every cell, as such; none for a row leaving one unstated. */
const statedRow = (row: ReadonlyArray<RunCell>): RawRow | undefined =>
	Arr.every(row, (cell): cell is string => typeof cell === "string") ? row : undefined

/**
 * How much of its answer a run holds: the whole of it; or a prefix read past what its comparison admits (runner.ts
 * sentRows), its rows the delivered rows the prefix begins, more than `admitted`, which no admitted answer holds.
 */
export type Extent =
	| { readonly kind: "whole" }
	| { readonly kind: "past"; readonly admitted: number }

/** A run that holds its whole answer. */
export const wholeRun: Extent = Object.freeze({ kind: "whole" })

export interface Run<C extends RunCell = string> {
	readonly name: string
	readonly extent: Extent
	readonly statements: ReadonlyArray<StatementRows<C>>
}

/** One row and how often it occurs, in a deterministic order (by its text). */
interface RowCount<C extends RunCell = string> {
	readonly row: ReadonlyArray<C>
	readonly count: number
}

interface StatementDiff {
	readonly label: string
	/** Rows the left run, a database run, has that no row of the right one is paired with, with their counts. */
	readonly missing: ReadonlyArray<RowCount>
	/** Rows of the right run no row of the left one is paired with, with their counts. */
	readonly extra: ReadonlyArray<RowCount<RunCell>>
}

/**
 * A statement's heading as two runs are aligned by it: the parent key columns an attachment's rows are stitched onto
 * their parents by (StatementRows.parentKeyWidth), then its own columns.
 */
interface Heading {
	readonly parentKey: ReadonlyArray<string>
	readonly columns: ReadonlyArray<string>
}

/** A statement's heading, its columns split at its parent key's width. */
const headingOf = <C extends RunCell>(s: StatementRows<C>): Heading => ({
	parentKey: s.columns.slice(0, s.parentKeyWidth),
	columns: s.columns.slice(s.parentKeyWidth)
})

/** Whether two headings are one: one parent key and one list of columns, name by name. */
const sameHeading = (a: Heading, b: Heading): boolean =>
	sameColumns(a.parentKey, b.parentKey) && sameColumns(a.columns, b.columns)

/**
 * A structural difference of two runs: a statement one run lacks, a statement the two deliver under different
 * headings (a parent key of other columns among them), or a column both type and type differently. Printed only by
 * printComparison.
 */
export type StructuralDifference =
	| { readonly kind: "missing"; readonly side: string; readonly label: string }
	| {
			readonly kind: "heading"
			readonly label: string
			readonly left: Heading
			readonly right: Heading
	  }
	| {
			readonly kind: "type"
			readonly label: string
			readonly column: string
			readonly left: ScalarType
			readonly right: ScalarType
	  }

/** Which of two compared runs: the left, the baseline, or the right. */
type RunSide = "left" | "right"

/** A row a statement of one run returned more than once as a value, and how many times past the first. */
interface StatementRepeat {
	readonly side: RunSide
	readonly label: string
	readonly row: RawRow
	readonly count: number
}

/** A run read past the rows its comparison admits (Extent past): its side, and the delivered rows admitted. */
interface PastRun {
	readonly side: string
	readonly admitted: number
}

export interface Comparison {
	/**
	 * Whether the runs agree: each read whole, one structure, the same rows in every statement, and neither run
	 * repeating a row.
	 */
	readonly equal: boolean
	/** Each run read past the rows its comparison admits, which no admitted answer holds. */
	readonly past: ReadonlyArray<PastRun>
	readonly structural: ReadonlyArray<StructuralDifference>
	readonly diffs: ReadonlyArray<StatementDiff>
	/** Every row a statement of either run repeated: a statement delivers a set, so any repeat makes the runs unequal. */
	readonly repeated: ReadonlyArray<StatementRepeat>
}

/** How many repeated rows one side of a comparison returned, summed over its statements. */
export const repeatsOn = (c: Comparison, side: RunSide): number =>
	Arr.reduce(
		Arr.filter(c.repeated, (r) => r.side === side),
		0,
		(n, r) => n + r.count
	)

/**
 * A row's identity as text: each text cell `\u0002` and its text, an unstated cell `\u0001`, joined by `\u0000`.
 * PostgreSQL text never holds NUL, so the separator separates columns unambiguously; the marker tells a row of one empty
 * cell from a row of none, and an unstated cell from any text. A raw row holds no NULL (capture.ts refuses one).
 */
export const rawRowKey = (row: ReadonlyArray<RunCell>): string =>
	Arr.join(
		Arr.map(row, (cell) => (typeof cell === "string" ? `\u0002${cell}` : "\u0001")),
		"\u0000"
	)

/** Adds one row to a multiset keyed by rawRowKey. */
const counted = <C extends RunCell>(
	into: Map<string, RowCount<C>>,
	row: ReadonlyArray<C>
): void => {
	const key = rawRowKey(row)
	const seen = into.get(key)
	into.set(key, { row, count: (seen?.count ?? 0) + 1 })
}

/** The multiset of rows: each distinct row with its count, keyed by rawRowKey. */
export const rowMultiset = <C extends RunCell>(
	rows: ReadonlyArray<ReadonlyArray<C>>
): ReadonlyMap<string, RowCount<C>> => {
	const out = new Map<string, RowCount<C>>()
	for (const row of rows) {
		counted(out, row)
	}
	return out
}

const byKey = (a: readonly [string, RowCount], b: readonly [string, RowCount]): -1 | 0 | 1 =>
	a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0

/** The excess of `a` over `b`: each row `a` has more often, with how many more times. */
const excess = (
	a: ReadonlyMap<string, RowCount>,
	b: ReadonlyMap<string, RowCount>
): ReadonlyArray<RowCount> =>
	Arr.flatMap(Arr.sort(a.entries(), byKey), ([key, entry]: readonly [string, RowCount]) => {
		const more = entry.count - (b.get(key)?.count ?? 0)
		return more > 0 ? [{ row: entry.row, count: more }] : []
	})

/** Two statements' rows as multisets: the rows each has more often than the other. */
export const compareMultisets = (
	left: ReadonlyArray<RawRow>,
	right: ReadonlyArray<RawRow>
): { readonly missing: ReadonlyArray<RowCount>; readonly extra: ReadonlyArray<RowCount> } => {
	const l = rowMultiset(left)
	const r = rowMultiset(right)
	return { missing: excess(l, r), extra: excess(r, l) }
}

const sameColumns = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(a, (c, i) => c === b[i])

/** A type as text for a report: its carrier, typmod and domain. */
const typeText = (t: ScalarType): string => {
	const base = baseOf(t)
	const typmod = numericTypmodOf(base)
	const { domain } = t
	return `${domain === undefined ? "" : `${domain.name} over `}${base.carrier}${typmod === undefined ? "" : `(${typmod.precision}, ${typmod.scale})`}`
}

/**
 * The columns whose types two statements disagree on. A run that types some but not all of its columns is a harness
 * defect, never a difference.
 */
const typeDifferences = (
	l: StatementRows,
	r: StatementRows<RunCell>
): ReadonlyArray<StructuralDifference> => {
	const [lt, rt] = [l.types, r.types]
	if (lt.length !== l.columns.length || rt.length !== r.columns.length) {
		throw new Error(`${l.label}: a run types some but not all of its columns`)
	}
	return Arr.flatMap(l.columns, (column, i): ReadonlyArray<StructuralDifference> => {
		const a = lt[i]
		const b = rt[i]
		if (a === undefined || b === undefined) {
			throw new Error(`${l.label}: no type for column ${column} on both sides`)
		}
		if (sameScalarType(a, b)) {
			return []
		}
		return [{ kind: "type", label: l.label, column, left: a, right: b }]
	})
}

/**
 * Canonical cell keyed-set comparison for the oracle.
 *
 * The oracle compares two runs of one case statement by statement. Each statement's rows are its output-function
 * texts (install/capture.ts), each cell read as its column type's canonical text (canonicalCell), and two runs agree
 * when every statement of each is a set, holding no row twice, and every statement's rows are the same set. A repeated
 * row is a difference of its own (`repeated`), so a lowering that loses a DISTINCT it needed fails the comparison even
 * when the distinct rows agree, and two runs that repeat one row alike do not agree. Rows are values, not spellings, so
 * a value a lowering changes (a quotient's digits, a sum's rounding, a lost NaN, a supplementary-plane character) shows
 * up as a different text, a float's -0 for 0 among them, while the spelling PostgreSQL picks for one value (1.0 or
 * 1.00), which grizzle delivers as one value, does not. An attachment's parent key cells are compared by their key text,
 * their class under PostgreSQL's equality, since the shell stitches by it and delivers none of them (comparedCell). Row
 * order is ignored: ordering is a delivery concern the comparison does not judge.
 *
 * Statements are aligned by a structural label, not by position: the main statement, a heading group by its index,
 * an attachment by the label of the statement it hangs off and its name. Two runs whose statements carry different
 * labels, an attachment whose parent key columns differ, or a column both runs type and type differently, are a
 * structural mismatch rather than a row difference. Types matter because a value alone does not show every narrowing:
 * a double rendered as real still spells 0.1 as "0.1".
 *
 * A cell a run does not state (the reference's value of a term the host evaluator declines, which PostgreSQL alone
 * computes, `unstated`) is compared by its column's type alone, and every cell a row states is compared: the left run,
 * a database run, states every cell, and the two agree on a statement exactly when its rows and the right run's can be
 * paired one to one, each pair agreeing on every cell the right row states (`statementDiff`, a maximum matching). A
 * database run holds no NULL (capture.ts refuses one), so a column compared by type is still never NULL.
 *
 * Compares two runs of one case (left is the baseline, a database run).
 */
export const compareRuns = (left: Run, right: Run<RunCell>): Comparison =>
	compareRead(readRun(left), readRun(right))

/**
 * A statement's rows read once as values (comparedCell), every comparison of it reads: each distinct row that states
 * every cell with its count, and each row leaving some cell unstated, its stated cells as values. Reading a run once
 * lets one baseline be compared with any number of runs without reading its rows again.
 */
interface ReadStatement<C extends RunCell> {
	readonly statement: StatementRows<C>
	/** Its rows that state every cell, as values, each distinct row with its count. */
	readonly complete: ReadonlyMap<string, RowCount>
	/** Its rows that leave some cell unstated, each stated cell as its value: none for a database run's. */
	readonly partial: ReadonlyArray<ReadonlyArray<RunCell>>
}

/** A run read once (readRun): its statements' rows as values. */
interface ReadRun<C extends RunCell = string> {
	readonly name: string
	readonly extent: Extent
	readonly statements: ReadonlyArray<ReadStatement<C>>
}

/** One statement read once: each row's cells read as values in one pass over its rows. */
const readStatement = <C extends RunCell>(s: StatementRows<C>): ReadStatement<C> => {
	const texts = Arr.map(s.columns, (_, i) => comparedCell(s, i))
	const complete = new Map<string, RowCount>()
	const partial: Array<ReadonlyArray<RunCell>> = []
	for (const row of s.rows) {
		const cells = readCells(texts, row)
		const stated = statedRow(cells)
		if (stated === undefined) {
			partial.push(cells)
		} else {
			counted(complete, stated)
		}
	}
	return { statement: s, complete, partial }
}

/** A run read once: each statement's rows as values (ReadStatement). */
export const readRun = <C extends RunCell>(run: Run<C>): ReadRun<C> => ({
	name: run.name,
	extent: run.extent,
	statements: Arr.map(run.statements, readStatement)
})

/** A run read past the rows its comparison admits: none for a whole run. */
const pastOf = <C extends RunCell>(run: ReadRun<C>): ReadonlyArray<PastRun> => {
	switch (run.extent.kind) {
		case "whole":
			return []
		case "past":
			return [{ side: run.name, admitted: run.extent.admitted }]
	}
}

/** The rows a statement repeats as values, among its rows that state every cell, in a deterministic order. */
const repeatsIn = <C extends RunCell>(
	side: RunSide,
	read: ReadStatement<C>
): ReadonlyArray<StatementRepeat> =>
	Arr.flatMap(
		Arr.sort(read.complete.entries(), byKey),
		([, entry]: readonly [string, RowCount]): ReadonlyArray<StatementRepeat> =>
			entry.count > 1
				? [{ side, label: read.statement.label, row: entry.row, count: entry.count - 1 }]
				: []
	)

/** Whether a database row agrees with a partial row on every cell the partial row states. */
const agreesOnStated = (row: RawRow, partial: ReadonlyArray<RunCell>): boolean =>
	Arr.every(partial, (cell, i) => typeof cell !== "string" || cell === cellAt(row, i))

/**
 * The rows of a database statement `l` and of a statement `r` no pairing of the two holds: a maximum one-to-one pairing
 * of their rows, each pair agreeing on every cell of the right row states. A right row stating every cell pairs only
 * with a left row of its values, each such row alike to every partial row, so those pair first by their counts (excess);
 * the left rows they leave pair with the partial rows by augmenting paths (Kuhn's algorithm), the rows neither pairing
 * holds the difference. The pairing is maximum, so no lawful answer differs, and a partial row's stated cells are each
 * compared, whichever other rows leave them unstated.
 */
const statementDiff = (
	label: string,
	l: ReadStatement<string>,
	r: ReadStatement<RunCell>
): StatementDiff => {
	/** Each row the left has past the right's complete rows, once per time past them (excess counts at least one). */
	const pool: Array<RawRow> = []
	for (const e of excess(l.complete, r.complete)) {
		for (let n = 0; n < e.count; n++) {
			pool.push(e.row)
		}
	}
	const adjacent = Arr.map(r.partial, (p) =>
		Arr.flatMap(pool, (row, i) => (agreesOnStated(row, p) ? [i] : []))
	)
	/** The partial row each pool row is paired with. */
	const pairedWith = new Map<number, number>()
	const augment = (p: number, seen: Set<number>): boolean =>
		Arr.some(adjacent[p] ?? [], (i) => {
			if (seen.has(i)) {
				return false
			}
			seen.add(i)
			const q = pairedWith.get(i)
			if (q === undefined || augment(q, seen)) {
				pairedWith.set(i, p)
				return true
			}
			return false
		})
	const unpaired = Arr.filter(
		Arr.map(r.partial, (_, p) => p),
		(p) => !augment(p, new Set())
	)
	return {
		label,
		missing: Arr.map(
			Arr.sort(rowMultiset(Arr.filter(pool, (_, i) => !pairedWith.has(i))).entries(), byKey),
			([, entry]: readonly [string, RowCount]) => entry
		),
		extra: [
			...excess(r.complete, l.complete),
			...Arr.map(unpaired, (p) => ({ row: elementOf(r.partial, p), count: 1 }))
		]
	}
}

/** The element of `rows` at `i`; a missing one is a defect. */
const elementOf = <A>(rows: ReadonlyArray<A>, i: number): A => {
	const row = rows[i]
	if (row === undefined) {
		throw new Error(`no row ${i}`)
	}
	return row
}

/**
 * Compares two runs read once (readRun), left the baseline, a database run: what compareRuns states, reading no row
 * again, so a baseline read once is compared with each of many runs while only that run's rows are read.
 */
export const compareRead = (left: ReadRun, right: ReadRun<RunCell>): Comparison => {
	const past = [...pastOf(left), ...pastOf(right)]
	const structural: Array<StructuralDifference> = []
	const diffs: Array<StatementDiff> = []
	const rightByLabel = new Map(Arr.map(right.statements, (s) => [s.statement.label, s]))
	const leftLabels = new Set(Arr.map(left.statements, (s) => s.statement.label))
	for (const l of left.statements) {
		const label = l.statement.label
		const r = rightByLabel.get(label)
		if (r === undefined) {
			structural.push({ kind: "missing", side: right.name, label })
			continue
		}
		const [lh, rh] = [headingOf(l.statement), headingOf(r.statement)]
		if (!sameHeading(lh, rh)) {
			structural.push({ kind: "heading", label, left: lh, right: rh })
			continue
		}
		appendAll(structural, typeDifferences(l.statement, r.statement))
		const diff = statementDiff(label, l, r)
		if (diff.missing.length > 0 || diff.extra.length > 0) {
			diffs.push(diff)
		}
	}
	for (const r of right.statements) {
		if (!leftLabels.has(r.statement.label)) {
			structural.push({ kind: "missing", side: left.name, label: r.statement.label })
		}
	}
	const repeated = [
		...Arr.flatMap(left.statements, (s) => repeatsIn("left", s)),
		...Arr.flatMap(right.statements, (s) => repeatsIn("right", s))
	]
	return {
		equal:
			past.length === 0 && structural.length === 0 && diffs.length === 0 && repeated.length === 0,
		past,
		structural,
		diffs,
		repeated
	}
}

const printRawRow = (row: ReadonlyArray<RunCell>): string =>
	`(${Arr.join(
		Arr.map(row, (v) => (typeof v === "string" ? Formatter.format(v) : "(unstated)")),
		", "
	)})`

/** A heading as text: its parent key columns, where it has any, then its own. */
const printHeading = (h: Heading): string =>
	`(${h.parentKey.length === 0 ? "" : `parent key ${Arr.join(h.parentKey, ", ")}; `}${Arr.join(h.columns, ", ")})`

/** A structural difference as text, for a report. */
const printStructural = (d: StructuralDifference, leftName: string, rightName: string): string => {
	switch (d.kind) {
		case "missing":
			return `${d.side} has no statement ${d.label}`
		case "heading":
			return `${d.label}: ${leftName} delivers ${printHeading(d.left)}, ${rightName} ${printHeading(d.right)}`
		case "type": {
			const [tl, tr] = [typeText(d.left), typeText(d.right)]
			return `${d.label}: column ${d.column} is ${tl}${tl === tr ? " (other capabilities)" : ""} on ${leftName} and ${tr} on ${rightName}`
		}
	}
}

/** A comparison as text, for a failing property's report. */
export const printComparison = (c: Comparison, leftName: string, rightName: string): string => {
	if (c.equal) {
		return `${leftName} and ${rightName} agree`
	}
	const lines = [`${leftName} and ${rightName} differ:`]
	for (const p of c.past) {
		lines.push(
			`  ${p.side} delivered more than the ${p.admitted} rows its comparison admits, read no further`
		)
	}
	for (const s of c.structural) {
		lines.push(`  structure: ${printStructural(s, leftName, rightName)}`)
	}
	for (const d of c.diffs) {
		lines.push(`  statement ${d.label}:`)
		for (const m of d.missing) {
			lines.push(`    only in ${leftName} ×${m.count}: ${printRawRow(m.row)}`)
		}
		for (const e of d.extra) {
			lines.push(`    only in ${rightName} ×${e.count}: ${printRawRow(e.row)}`)
		}
	}
	for (const r of c.repeated) {
		lines.push(
			`  ${r.side === "left" ? leftName : rightName} repeats in ${r.label} ×${r.count}: ${printRawRow(r.row)}`
		)
	}
	return Arr.join(lines, "\n")
}

/** How much of its answer a run holds, as its report's heading states it: nothing for a whole one. */
const extentText = (extent: Extent): string => {
	switch (extent.kind) {
		case "whole":
			return ""
		case "past":
			return ` the delivered rows its prefix begins, past the ${extent.admitted} its comparison admits`
	}
}

/** A run's rows as text, for reports. */
export const printRun = <C extends RunCell>(run: Run<C>): string =>
	Arr.join(
		[
			`${run.name}:${extentText(run.extent)}`,
			...Arr.flatMap(run.statements, (s) => [
				`  ${s.label} (${Arr.join(s.columns, ", ")}): ${s.rows.length === 0 ? "{}" : ""}`,
				...Arr.map(s.rows, (r) => `    ${printRawRow(r)}`)
			])
		],
		"\n"
	)
