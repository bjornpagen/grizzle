/**
 * What a node's rows are known to agree with no row of: an anti-join's complete read of a source, at the columns it
 * pairs, a stored relation's rows fixing the fields its read fixes to literals, or a query's rows, one node of the DAG.
 * A union whose one arm's rows are such a node's, and whose other arm draws those columns from one row of the source,
 * holds no two rows of the two arms that agree there (logical/props.ts unionProps, ir/keys.ts AbsentSeparation): every
 * row of the drawing arm agrees at them with a row of the source, every row of the other with none. qti-pie's TestTally
 * is such a union: each pull's count of its tests, beside 0 at each pull none of whose tests stands, `Pull where not
 * PullTest at (store, source)`, so its arms partition the pulls and (store, source) is its key; and ledger's endedBy,
 * an end by time drawn from the query endedByTime, beside the writer's ends where endedByTime holds no row.
 */
import {
	appendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import type { AbsentSeparation, RowSource } from "#compiler/ir/keys.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { onlyPairsOf } from "#compiler/logical/join-condition.ts"

/**
 * That no row of `source` holds, at each field of an entry of `at`, the value a row of the node holds at the entry's
 * column: the node's rows are its input's rows a complete read of the source met none of there. Keyed by column, each
 * column once with every field it was paired against (an anti-join on (c = a, c = b) states no row holding c's value
 * at both a and b), so a repeated column is no state an Absence can hold.
 */
export interface Absence {
	readonly source: RowSource
	readonly at: NonEmptyReadonlyArray<AbsentAt>
}

/** A column of an Absence and the fields of its relation it is absent at, together, each once (ir/keys.ts). */
export type AbsentAt = AbsentSeparation["at"][number]

/**
 * `pairs`, each a column against a field, keyed by column (`Absence`): each column once, in the order it is first
 * paired, with each field it is paired against once, in that order.
 */
const keyedByColumn = (
	pairs: NonEmptyReadonlyArray<{ readonly column: FieldName; readonly field: FieldName }>
): NonEmptyReadonlyArray<AbsentAt> => {
	const [first, ...rest] = pairs
	return rest.reduce<NonEmptyReadonlyArray<AbsentAt>>(
		(at, { column, field }) => {
			const held = at.find((e) => e.column === column)
			return held === undefined
				? appendNonEmpty(at, { column, fields: [field] })
				: held.fields.includes(field)
					? at
					: mapNonEmpty(at, (e) =>
							e.column === column ? { column, fields: appendNonEmpty(e.fields, field) } : e
						)
		},
		[{ column: first.column, fields: [first.field] }]
	)
}

/** A complete read of a source (completeRead): the source, and each column of the node that is a field of it, by the field. */
export interface CompleteRead {
	readonly source: RowSource
	/** The node the read's one occurrence reads: a Base, a Closed relation's facts or a query's node. */
	readonly of: RelNode
	readonly fieldOf: ReadonlyMap<FieldName, FieldName>
}

/**
 * The source `node` reads every row of (RowSource), each of its columns that is a field of it, by the field: a match of
 * one occurrence binding each field it binds to a variable of its own and correlating none, of a stored relation or a
 * view, its rows fixing each field the occurrence fixes, every one to a literal, or of a query's node, fixing none; or
 * a projection of such a read's columns. None for any other node, whose rows may be some of the source's alone.
 */
export const completeRead = (node: RelNode): CompleteRead | undefined => {
	switch (node.kind) {
		case "MatchRegion": {
			const [occurrence, ...more] = node.occurrences
			const read = occurrence?.source
			if (
				occurrence === undefined ||
				read === undefined ||
				more.length > 0 ||
				node.equalities.length > 0 ||
				node.correlated.length > 0 ||
				new Set(occurrence.bindings.map((b) => b.var.id)).size !== occurrence.bindings.length
			) {
				return undefined
			}
			const source = readSource(read, occurrence.constants)
			return source === undefined
				? undefined
				: {
						source,
						of: read,
						fieldOf: new Map(occurrence.bindings.map((b) => [b.var.name, b.column] as const))
					}
		}
		case "ProjectSet": {
			const read = completeRead(node.input)
			return read === undefined
				? undefined
				: { ...read, fieldOf: projectedFields(node, read.fieldOf) }
		}
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Filter":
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
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Step":
		case "Call":
			return undefined
	}
}

/**
 * The rows an occurrence over `read` fixing `constants` reads whole: a stored relation's or a view's, fixing each field
 * a constant fixes, every one a literal; a query's node, fixing none. None for a world, or a constant no literal.
 */
const readSource = (
	read: RelNode,
	constants: ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }>
): RowSource | undefined => {
	if (read.kind !== "Base") {
		return constants.length === 0 ? { kind: "node", node: read.id } : undefined
	}
	const fixed = constants.flatMap((c) =>
		c.expr.kind === "literal" ? [{ field: c.column, literal: c.expr.value }] : []
	)
	return read.relationKind === "world" || fixed.length !== constants.length
		? undefined
		: { kind: "stored", relation: read.relation, fixed }
}

/** Each output of `node` that copies a column of its input, by name, to what `of` holds of that column. */
const projectedFields = <T>(
	node: NodeOf<"ProjectSet">,
	of: ReadonlyMap<FieldName, T>
): ReadonlyMap<FieldName, T> =>
	new Map(
		node.out.flatMap((o) => {
			const held =
				o.expr.kind === "column" && o.expr.column.node === node.input.id
					? of.get(o.expr.column.name)
					: undefined
			return held === undefined ? [] : [[o.name, held] as const]
		})
	)

/**
 * The Absence an anti-join states of its own rows: where its right side is a complete read of a source (`completeRead`)
 * and its condition is column pairs alone (logical/join-condition.ts onlyPairsOf), each holding a field of it, no row of
 * the source holds a left row's values at the fields its columns are paired against. None for any other anti-join,
 * whose rows are its left side's that some other predicate failed.
 */
export const ownAbsence = (node: NodeOf<"AntiJoin">): Absence | undefined => {
	const right = completeRead(node.right)
	const pairs = onlyPairsOf(node.on, node.left.id, node.right.id) ?? []
	const paired = pairs.flatMap((p) => {
		const field = right?.fieldOf.get(p.right)
		return field === undefined ? [] : [{ column: p.left, field }]
	})
	const [first, ...rest] = paired
	return right === undefined || first === undefined || paired.length !== node.on.length
		? undefined
		: { source: right.source, at: keyedByColumn([first, ...rest]) }
}

/**
 * Every Absence `node`'s rows hold, inputs first: an anti-join's of its left side, and its own where its right side is
 * a complete read of a relation (`completeRead`) and its condition is column pairs alone (logical/join-condition.ts
 * onlyPairsOf), each holding a field of it, as a theta conjunct leaves a fact at the row's columns that fails it; a
 * filter's, a step's, a semi-join's and a take's of their input's rows, some of them; a mark join's of its left
 * side's, every one; and a projection's of its input's, each whose every column it copies, under the copy's name.
 * Every other node holds none.
 */
export const absencesOf = (node: RelNode): ReadonlyArray<Absence> => {
	switch (node.kind) {
		case "AntiJoin": {
			const own = ownAbsence(node)
			return [...absencesOf(node.left), ...(own === undefined ? [] : [own])]
		}
		case "SemiJoin":
		case "MarkJoin":
			return absencesOf(node.left)
		case "Filter":
		case "Step":
		case "Take":
			return absencesOf(node.input)
		case "ProjectSet": {
			/** Each input column the projection copies, to the first output that copies it. */
			const renamed = new Map<FieldName, FieldName>()
			for (const o of node.out) {
				if (o.expr.kind === "column" && o.expr.column.node === node.input.id) {
					renamed.set(o.expr.column.name, renamed.get(o.expr.column.name) ?? o.name)
				}
			}
			return absencesOf(node.input).flatMap((a) => {
				const at = a.at.flatMap((e) => {
					const column = renamed.get(e.column)
					return column === undefined ? [] : [{ ...e, column }]
				})
				const [first, ...rest] = at
				return first === undefined || at.length !== a.at.length
					? []
					: [{ ...a, at: [first, ...rest] }]
			})
		}
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "MatchRegion":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Group":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "OrderedResult":
		case "Attach":
		case "Forbid":
		case "Window":
		case "OrderedSetAggregate":
		case "Call":
			return []
	}
}
