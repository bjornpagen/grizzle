import type { FieldName } from "#compiler/core/field-name.ts"
/**
 * The narrowing of a DAG's sources: of each scan of a stored relation and each delta the last prune narrows
 * (lower/optimize/prune lastPrune), the heading its statement reads of it, held beside the DAG, whose sources keep the
 * headings they were built with. A source is a leaf, read by name by every reader above it, so narrowing one changes
 * what its statement prints of it and nothing any node above it holds: the printer reads each source through the
 * narrowing (lower/conservative/context.ts LowerContext narrowing), and so does a digest of what the DAG asks of the
 * rows it reads (dag.ts meaningIdentityWithin, rowsDigestWithin), where the DAG itself is built once and analyzed once.
 */
import type { NodeId } from "#compiler/core/ids.ts"
import { claimsWithin } from "#compiler/ir/keys.ts"
import {
	type Base,
	type Delta,
	type DeltaRows,
	deltaRowKeys,
	type Heading,
	type RefKinds,
	type RelNode
} from "#compiler/ir/rel.ts"

/**
 * A scan of a stored relation narrowed to the columns `keep` keeps of it, which keep its primary key, so each row it
 * delivers is still one stored row, keyed as it was, and no reader's multiplicity or deduplication changes; it keeps each
 * other declared key whose columns it keeps, and each generated field whose generation reads only columns it keeps, the
 * field among them (rel.ts StoredBase generated), so every key and generation it states names its heading's columns
 * alone, where a generation reading a column it dropped named a determinant the scan does not deliver, which the logical
 * analysis of a narrowed DAG refuses (logical/closure.ts determinantsAt). A view's scan, a derived relation's or a world
 * relation's, delivers its whole heading: the keys it carries (rel.ts ViewBase) are proved over the view's columns and
 * their classes together.
 *
 * A delta narrowed so keeps the columns `keep` keeps, which keep its relation's primary key, the first of its keys, so a
 * delta keyed by its relation stays keyed and one its relation does not key (a rule's region, a world relation's)
 * delivers a row for each it delivered before; it keeps each other key whose columns it keeps. The relation it reads
 * names each field's column (lower/conservative/types.ts DeltaRelation), so it reads the fields it keeps.
 */
export const narrowedSource = <R extends RefKinds>(
	node: Base<R> | Delta<R>,
	keep: (name: FieldName) => boolean
): Base<R> | Delta<R> => {
	const heading = node.heading.filter((c) => keep(c.name))
	if (node.kind === "Delta") {
		const rows: DeltaRows =
			node.rows.kind === "netted"
				? { kind: "netted", keys: node.rows.keys.filter((k) => k.every(keep)) }
				: node.rows
		return { ...node, heading, rows }
	}
	const keys = node.keys.filter((k) => k.every(keep))
	if (node.relationKind !== "relation") {
		return node
	}
	return {
		...node,
		heading,
		keys,
		generated: node.generated.filter((g) => keep(g.field) && g.reads.every(keep))
	}
}

/**
 * Which columns a source keeps of those its readers demand (`demanded`), when it is narrowed: a stored relation's scan
 * keeps its primary key beside them, a delta its relation's primary key, the first of its keys (narrowedSource); a view's
 * scan keeps its heading, and is never narrowed (undefined).
 */
export const sourceKeeps = <R extends RefKinds>(
	node: Base<R> | Delta<R>,
	demanded: ReadonlySet<FieldName>
): ((name: FieldName) => boolean) | undefined => {
	if (node.kind === "Delta") {
		const [primary] = deltaRowKeys(node.rows)
		return (n) => demanded.has(n) || primary?.includes(n) === true
	}
	if (node.relationKind !== "relation") {
		return undefined
	}
	const primary = node.primaryKey
	return (n) => demanded.has(n) || primary.includes(n)
}

/**
 * The headings a DAG's statement reads of its narrowed sources, by label: each scan of a stored relation and each delta
 * the last prune narrowed, at the heading it narrowed it to; every other node, a source the prune left whole among them,
 * delivers the heading it holds. The labels are its DAG's, each a node's alone (rel.ts ValidDag), so the narrowing reads
 * a node of that DAG, and of no other.
 */
export class Narrowing {
	readonly #kept: ReadonlyMap<NodeId, Heading>
	/** Each narrowed source as the statement reads it (`node`), built on its first read. */
	readonly #nodes = new WeakMap<RelNode, RelNode>()

	constructor(kept: ReadonlyMap<NodeId, Heading>) {
		this.#kept = kept
	}

	/** The heading the statement reads of `node`: its narrowed one, where the prune narrowed it, else its own. */
	heading(node: RelNode): Heading {
		return node.kind === "Base" || node.kind === "Delta"
			? (this.#kept.get(node.id) ?? node.heading)
			: node.heading
	}

	/**
	 * `node` as the statement reads it: a narrowed source over the heading it was narrowed to, its keys and generations
	 * those of the columns it keeps (narrowedSource), its logical keys what its heading keeps of them (ir/keys.ts
	 * claimsWithin), its label and the rest of its metadata its own; every other node as it stands. One object for each
	 * source, so a store keyed by node (dag-digest.ts DagTemplates) writes it once.
	 */
	node(node: RelNode): RelNode {
		if (node.kind !== "Base" && node.kind !== "Delta") {
			return node
		}
		const heading = this.#kept.get(node.id)
		if (heading === undefined) {
			return node
		}
		return this.#nodes.getOrInsertComputed(node, () => {
			const names = new Set(heading.map((c) => c.name))
			const meta = node.meta
			return {
				...narrowedSource(node, (n) => names.has(n)),
				id: node.id,
				meta: {
					...meta,
					logicalKeys: claimsWithin(meta.logicalKeys, (c) => names.has(c))
				}
			}
		})
	}
}

/** The narrowing of a DAG none of whose sources is narrowed: every node delivers the heading it holds. */
export const unnarrowed = new Narrowing(new Map())
