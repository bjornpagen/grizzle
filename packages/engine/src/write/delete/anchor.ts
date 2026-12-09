import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { columnReads, type ColumnRef, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { RelationInfo } from "#compiler/ir/law.ts"
import {
	exprsOf,
	type NodeOf,
	type Occurrence,
	type RelNode,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { sameScalarType } from "#compiler/ir/scalar.ts"

/** The occurrence a delete member is anchored on, with what the deletion reads around it. */
export interface DeleteAnchor {
	/** The member's region and the one occurrence of the relation in it. */
	readonly region: Region
	readonly occurrence: Occurrence
	/** The Filters between the member's head and the region, outermost first: each predicate reads its input's heading,
	 * which is the region's. */
	readonly filters: ReadonlyArray<NodeOf<"Filter">>
	/** The region's other occurrences, which the DELETE's USING list reads. */
	readonly others: ReadonlyArray<Occurrence>
	/** The names of the variables the occurrence alone binds: no other occurrence gives them a value, so the head and
	 * the Filters read each from the DELETE's target. */
	readonly alone: ReadonlySet<string>
}

type Region = NodeOf<"MatchRegion">

/** How the head reads a field of the relation below it: as a column of the node below the head, a variable of the
 * region; or as a value that reads no row, a parameter or a literal, which the occurrence must fix the field to. */
type HeadRead =
	| { readonly kind: "column"; readonly name: FieldName }
	| { readonly kind: "value"; readonly expr: ScalarExpr }

/** How a head's expression over `input` reads its field (`HeadRead`); none for any other expression. */
const headRead = (expr: ScalarExpr, input: RelNode): HeadRead | undefined => {
	switch (expr.kind) {
		case "column":
			return expr.column.node === input.id ? { kind: "column", name: expr.column.name } : undefined
		case "param":
		case "literal":
			return { kind: "value", expr }
		case "value":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "cases":
		case "call":
		case "closedAt":
		case "closedHas":
		case "closedRow":
		case "variant":
			return undefined
	}
}

/** Whether two values that read no row are one value: the same parameter, whatever its role, or literals of one type
 * and one identity. */
const sameValue = (a: ScalarExpr, b: ScalarExpr): boolean =>
	(a.kind === "param" && b.kind === "param" && a.param === b.param) ||
	(a.kind === "literal" &&
		b.kind === "literal" &&
		sameScalarType(a.type, b.type) &&
		canonicalTextOf(a.value) === canonicalTextOf(b.value))

/** Every column reference the subtree rooted at `root` makes, its expressions' and its inputs' at any depth. */
const subtreeReads = (root: RelNode): ReadonlyArray<ColumnRef> =>
	columnReads(topoOrder({ roots: [root] }).flatMap((node) => exprsOf(node)))

/** The anchor of a delete member rooted at `head` on `relation`, or undefined when the member is not anchored.
 *
 * A deletion whose member is its relation's own facts, selected by a match.
 *
 * A described delete member often reads the relation it deletes from: the work queue's claim deletes the Wanted
 * facts its pick names, `match(pick, { key }).match(Wanted, { key, due, attempts }).find({ key, due, attempts })`.
 * Its rows are stored facts of that relation, each the fact one occurrence of the relation in the member's region
 * matched. The exact deletion compares the member against the relation, so it reads the relation twice:
 * once to evaluate the member and once to find each fact to delete, two index probes per fact where one does.
 *
 * Such a member is anchored on that occurrence: the member's head returns, as each field of the relation, the variable
 * the occurrence binds that field's column to, or the parameter or literal the occurrence fixes that column to
 * (`match(Wanted, { key: $key, due, attempts }).find({ key: $key, due, attempts })`), and only Filters lie between the
 * head and the region. The deletion
 * then removes exactly the facts the occurrence matches in some binding of the region, so the DELETE's own target
 * plays the occurrence: the rest of the region is its USING list, each variable the occurrence shares with another
 * occurrence an equality between the target's column and that occurrence's, the occurrence's constants and the
 * Filters' predicates conditions over the target's columns.
 *
 * An anchor is recognized only where removing the occurrence leaves the rest of the region meaningful on its own: a
 * variable the occurrence alone binds may be read by the head and the Filters, which read it from the target, but by
 * nothing else in the region (an equality, a correlation, another occurrence's constant or a source's outer
 * reference), and no source reads the occurrence's own source. Otherwise the member is not anchored and the deletion
 * compares, which is exact for every member. */
export const deleteAnchor = (head: RelNode, relation: RelationInfo): DeleteAnchor | undefined => {
	const fields = relation.heading.map((c) => c.name)
	if (
		head.heading.length !== fields.length ||
		!fields.every((f) => head.heading.some((c) => c.name === f))
	) {
		return undefined
	}
	/** Each field, as the head reads it from the node below it. */
	const below: RelNode = head.kind === "ProjectSet" ? head.input : head
	const readAs = new Map<FieldName, HeadRead>()
	if (head.kind === "ProjectSet") {
		for (const out of head.out) {
			const read = headRead(out.expr, head.input)
			if (read === undefined) {
				return undefined
			}
			readAs.set(out.name, read)
		}
	} else {
		for (const f of fields) {
			readAs.set(f, { kind: "column", name: f })
		}
	}
	const filters: Array<NodeOf<"Filter">> = []
	let node = below
	while (node.kind === "Filter") {
		filters.push(node)
		node = node.input
	}
	if (node.kind !== "MatchRegion") {
		return undefined
	}
	const region: Region = node
	const anchored = region.occurrences.filter(
		(o) =>
			o.source.kind === "Base" &&
			o.source.relation === relation.name &&
			o.source.relationKind === "relation"
	)
	const [occurrence] = anchored
	if (occurrence === undefined || anchored.length !== 1) {
		return undefined
	}
	/** The head returns, as each field, the variable the occurrence binds that field's column to, or the value the
	 * occurrence fixes that column to. */
	const varOf = new Map(region.vars.map((v) => [v.name, v]))
	/** Whether the occurrence holds the field `f` as the head reads it (`HeadRead`). */
	const heldAs = (f: FieldName, read: HeadRead): boolean => {
		switch (read.kind) {
			case "column": {
				const v = varOf.get(read.name)
				return v !== undefined && occurrence.bindings.some((b) => b.column === f && b.var === v)
			}
			case "value":
				return occurrence.constants.some((c) => c.column === f && sameValue(c.expr, read.expr))
		}
	}
	const holds = fields.every((f) => {
		const read = readAs.get(f)
		return read !== undefined && heldAs(f, read)
	})
	if (!holds) {
		return undefined
	}
	/** The variables the occurrence alone binds, which nothing in the rest of the region may read. */
	const others = region.occurrences.filter((o) => o.id !== occurrence.id)
	const elsewhere = new Set<VarDecl>(others.flatMap((o) => o.bindings.map((b) => b.var)))
	const alone = new Set(occurrence.bindings.flatMap((b) => (elsewhere.has(b.var) ? [] : [b.var])))
	const aloneNames = new Set([...alone].map((v) => v.name))
	if (region.equalities.some((e) => alone.has(e.a) || alone.has(e.b))) {
		return undefined
	}
	if (region.correlated.some((c) => alone.has(c.var))) {
		return undefined
	}
	const readsAnchor = (reads: ReadonlyArray<ColumnRef>): boolean =>
		reads.some(
			(r) => r.node === occurrence.source.id || (r.node === region.id && aloneNames.has(r.name))
		)
	const constants = region.occurrences.flatMap((o) => o.constants.map((c) => c.expr))
	if (readsAnchor(columnReads([...constants, ...region.correlated.map((c) => c.expr)]))) {
		return undefined
	}
	if (others.some((o) => readsAnchor(subtreeReads(o.source)))) {
		return undefined
	}
	return Object.freeze({
		region,
		occurrence,
		filters: Object.freeze(filters),
		others: Object.freeze(others),
		alone: aloneNames
	})
}
