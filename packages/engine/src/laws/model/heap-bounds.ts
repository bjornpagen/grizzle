/**
 * The stored tables whose keys bound their rows, beside the most bytes a row takes: what the analysis of a key's finite
 * domains (analysis/physical/cardinality.ts) gives the law model's row sizes (laws/model/rows.ts), held apart from
 * rows.ts, whose committed zone reads no analysis.
 *
 * @module
 */
import { keyCardinality, leastCardinality } from "#compiler/analysis/physical/cardinality.ts"
import { justify } from "#compiler/analysis/physical/fds.ts"
import type { TheoryRelation } from "#compiler/ir/law.ts"
import { rowBytes, rowColumn } from "#compiler/laws/model/rows.ts"

/**
 * A stored table whose rows its keys bound (analysis/physical/cardinality.ts keyCardinality): its relation, the most
 * rows its keys' finite domains let it hold, and the most bytes a row takes (`rowBytes`), so the bytes it holds are at
 * most their product, which a reader prices a read of the whole table by.
 */
export interface HeapBound {
	readonly relation: string
	readonly rows: bigint
	readonly rowBytes: number
}

/**
 * Each stored table of `relations` (an ordinary relation's or a stored derived one's) a key of which bounds its rows:
 * the least bound any of its keys' domains gives (keyCardinality), with its heading's row bytes, each field at the most
 * it takes; a table no key bounds is none of them.
 */
export const heapBoundsOf = (
	relations: Readonly<Record<string, TheoryRelation>>
): ReadonlyArray<HeapBound> =>
	Object.values(relations).flatMap((r): ReadonlyArray<HeapBound> => {
		if (r.kind === "closed") {
			return []
		}
		const bound = leastCardinality(
			[r.primary, ...r.candidates].map((k) =>
				keyCardinality(
					k.fields.map((f) => f.type),
					justify({})
				)
			)
		)
		return bound.kind === "unbounded"
			? []
			: [
					{
						relation: r.name,
						rows: bound.rows,
						rowBytes: rowBytes(r.heading.map((f) => rowColumn(f.desc, false)))
					}
				]
	})
