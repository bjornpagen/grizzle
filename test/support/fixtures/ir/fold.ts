import { Array as Arr, Option } from "effect"
import type { FieldName } from "#compiler/core/field-name.ts"
import {
	deltaRowKeys,
	type FoldInput,
	type KeyedOccurrence,
	type KeySet,
	type NodeOf,
	type RelNode
} from "#compiler/ir/rel.ts"

/**
 * The keys a fixture's matched source is read by, as the checker states them for a fold (check/checker.ts
 * sourceKeys): a relation's primary key and every further key, a view's proved keys then its whole heading, a
 * context's empty key, a delta's relation's keys, and the whole heading of any other source, a set keyed by its
 * heading. A fixture names no closed relation's key, so a Closed source is read by its whole heading.
 */
const sourceKeys = (source: RelNode): ReadonlyArray<KeySet> => {
	const heading = Arr.map(source.heading, (c) => c.name)
	switch (source.kind) {
		case "Base":
			return source.relationKind === "relation"
				? [source.primaryKey, ...source.keys]
				: [...Arr.map(source.view, (k) => k.fields), heading]
		case "Context":
			return [[]]
		case "Delta": {
			const keys = deltaRowKeys(source.rows)
			return keys.length > 0 ? keys : [heading]
		}
		case "Call":
		case "Closed":
		case "InputSet":
		case "MatchRegion":
		case "Filter":
		case "ProjectSet":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Take":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Step":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
			return [heading]
	}
}

/**
 * Whether a projection passes every column of its input on under the column's own name, as the checker's projection
 * of a fold's computed group keys does: its rows are its input's, one for one.
 */
const passesThrough = (p: NodeOf<"ProjectSet">): boolean =>
	Arr.every(p.input.heading, (c) =>
		Arr.some(
			p.out,
			(o) =>
				o.name === c.name &&
				o.expr.kind === "column" &&
				o.expr.column.node === p.input.id &&
				o.expr.column.name === c.name
		)
	)

/**
 * The region a fold's input reads its facts through: under its filters, negations, existence tests and the
 * projections that pass every column on.
 */
const regionUnder = (input: RelNode): RelNode => {
	switch (input.kind) {
		case "Filter":
			return regionUnder(input.input)
		case "ProjectSet":
			return passesThrough(input) ? regionUnder(input.input) : input
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return regionUnder(input.left)
		case "Call":
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Take":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Step":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
			return input
	}
}

/**
 * The fold input of a Group over `input` with the bound tuple `columns` (ir/rel.ts FoldInput), where `columns` holds a
 * key of every fact the input reads, as the checker proves it: for each occurrence of the region the input reads under
 * its filters and existence tests, the first key of its source whose every field the occurrence binds to a column of
 * `columns` or fixes to a constant; a stored relation read directly by its keys; and any other input, a set keyed by
 * its heading, by its whole heading. Undefined where `columns` holds no key of some fact: a fold over it would read a
 * projection, which the checker refuses before any IR exists.
 */
export const keyedFoldInput = (
	input: RelNode,
	columns: ReadonlyArray<FieldName>
): FoldInput | undefined => {
	const region = regionUnder(input)
	const keyOf = (source: RelNode, bound: ReadonlySet<FieldName>): KeySet | undefined =>
		Option.getOrUndefined(
			Arr.findFirst(sourceKeys(source), (k) => Arr.every(k, (f) => bound.has(f)))
		)
	switch (region.kind) {
		case "MatchRegion": {
			const keyed: Array<KeyedOccurrence> = []
			for (const o of region.occurrences) {
				const key = keyOf(
					o.source,
					new Set([
						...Arr.flatMap(o.bindings, (b) =>
							Arr.contains(columns, b.var.name) ? [b.column] : []
						),
						...Arr.map(o.constants, (c) => c.column)
					])
				)
				if (key === undefined) {
					return undefined
				}
				keyed.push({ occurrence: o.id, key })
			}
			return { columns, keyed, repeats: [] }
		}
		case "Base": {
			const key = keyOf(region, new Set(columns))
			return key === undefined
				? undefined
				: { columns, keyed: [{ occurrence: region.occurrence, key }], repeats: [] }
		}
		case "Call":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Filter":
		case "ProjectSet":
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Take":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Step":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
			return Arr.every(region.heading, (c) => Arr.contains(columns, c.name))
				? { columns, keyed: [], repeats: [] }
				: undefined
	}
}

/**
 * The fold input of a Group a fixture builds (keyedFoldInput). A fixture whose fold reads a projection is a defect of
 * the fixture, never a case for the code under test.
 */
export const foldInputOf = (input: RelNode, columns: ReadonlyArray<FieldName>): FoldInput => {
	const fold = keyedFoldInput(input, columns)
	if (fold === undefined) {
		throw new Error(
			`a fixture's fold over ${input.kind} ${input.id} whose bound tuple (${Arr.join(columns, ", ")}) holds a key of every fact it reads`
		)
	}
	return fold
}
