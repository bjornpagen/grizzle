import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { analyzeDemand } from "#compiler/analysis/demand/demand.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { type Certificate, localCertificate } from "#compiler/ir/certificate.ts"
import { Narrowing, narrowedSource, sourceKeeps } from "#compiler/ir/narrowing.ts"
import type { PassContext } from "#compiler/ir/pass.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { Cell, EditNode, Heading } from "#compiler/ir/rel.ts"
import { restrictMeta } from "#compiler/lower/optimize/demand/editor.ts"
import {
	type CellDemand,
	cellDemand,
	type Framed,
	type RewriteCx,
	traversalPass,
	traversed
} from "#compiler/lower/optimize/demand/frame.ts"

const pruneRule = "prune.heading"

/**
 * The cells pruning leaves as they are: every root (it delivers its heading), every cell on a recursive step, and every
 * cell a step reads (the recursion owns its feedback region). By label, which the demand analysis's nodes share.
 */
export const prunePinned = (cx: RewriteCx): ReadonlySet<NodeId> => {
	const ed = cx.editor
	const readers = cx.cells.readers
	const pinned = new Set<NodeId>()
	for (const cell of cx.cells.order) {
		if (
			ed.isRoot(cell) ||
			cx.cells.feedback.has(cell) ||
			readers(cell).some((r) => cx.cells.feedback.has(r))
		) {
			pinned.add(cell.id)
		}
	}
	return pinned
}

/**
 * The demand pruning narrows by, over the DAG the editor holds as the traversal starts: every `pinned` node delivers its
 * whole heading and binds every variable.
 */
const pruneDemand = (cx: RewriteCx, pinned: ReadonlySet<NodeId>): CellDemand => {
	const snapshot = cx.editor.finished()
	return cellDemand(
		snapshot,
		analyzeDemand(snapshot.dag, (node) => pinned.has(node.id))
	)
}

const restrict = (heading: Heading, keep: (name: FieldName) => boolean): Heading =>
	heading.filter((c) => keep(c.name))

/**
 * Which nodes a prune narrows: every node but the sources, while a rewrite that reads two scans of one relation by
 * their whole headings is still to run (R03's key join folds two scans of a key into the first, which then binds what
 * both bind; the catalog's shapes take two scans for one source where their headings agree, catalog/context.ts
 * sameSource); and, once none is (`lastPrune`), every node, the sources too, each beside the DAG.
 */
type Reach = "aboveSources" | "withSources"

/**
 * A root delivers its heading; a node on a recursive step, or read by one, is the recursion's. Such a node keeps
 * its form: a pinned region's source loses only columns the region leaves unbound, its witnesses.
 *
 * What it delivers: the sources it narrows beside the DAG, by label, each at the heading it narrows it to
 * (ir/narrowing.ts Narrowing), none before the last prune (Reach). A source is a leaf every reader reads by name, so a
 * reader above it keeps its form and the source keeps its node; where a reader takes its input's heading for its own
 * (a filter, a navigation's step, a semi-join or an anti-join) or a union narrows its arms, the source it narrows is
 * narrowed in the DAG first (`settled`), so the reader reads of it the heading it holds.
 */
const step = (cx: RewriteCx, reach: Reach): ReadonlyMap<NodeId, Heading> => {
	const ed = cx.editor
	const pinnedNodes = prunePinned(cx)
	const d = pruneDemand(cx, pinnedNodes)
	const order = cx.cells.order
	const changed: Array<NodeId> = []
	const beside = new Map<NodeId, Heading>()
	/** The heading `input` delivers its readers: its narrowed one, where it is narrowed beside the DAG, else its own. */
	const delivered = (input: Cell): Heading => beside.get(input.id) ?? input.current.heading
	/** `input`, where it is narrowed beside the DAG, narrowed in it instead, its metadata restricted to its heading. */
	const settled = (input: Cell): void => {
		const heading = beside.get(input.id)
		const node = input.current
		if (heading === undefined || (node.kind !== "Base" && node.kind !== "Delta")) {
			return
		}
		const names = new Set(heading.map((c) => c.name))
		beside.delete(input.id)
		ed.set(input, {
			...narrowedSource(node, (n) => names.has(n)),
			meta: restrictMeta(node.meta, heading)
		})
	}
	/** A node narrowed to its demanded columns, or undefined when it keeps its form. */
	const pruned = (
		cell: Cell,
		node: EditNode,
		demanded: ReadonlySet<FieldName>
	): EditNode | undefined => {
		switch (node.kind) {
			case "MatchRegion": {
				const live = d.liveVars(cell)
				const dead = new Set(node.vars.filter((v) => !live.has(v)).map((v) => v.id))
				if (dead.size === 0) {
					return undefined
				}
				return {
					...node,
					vars: node.vars.filter((v) => !dead.has(v.id)),
					occurrences: node.occurrences.map((o) => ({
						...o,
						bindings: o.bindings.filter((b) => !dead.has(b.var.id))
					})),
					heading: restrict(node.heading, (n) =>
						node.vars.some((v) => v.name === n && !dead.has(v.id))
					)
				}
			}
			case "ProjectSet": {
				const out = node.out.filter((o) => demanded.has(o.name))
				if (out.length === node.out.length) {
					return undefined
				}
				return { ...node, out, heading: restrict(node.heading, (n) => demanded.has(n)) }
			}
			case "Group": {
				const aggs = node.aggs.filter((a) => demanded.has(a.name))
				if (aggs.length === node.aggs.length) {
					return undefined
				}
				const names = new Set([...node.keys, ...aggs.map((a) => a.name)])
				return { ...node, aggs, heading: restrict(node.heading, (n) => names.has(n)) }
			}
			case "Filter":
			case "Step":
			case "SemiJoin":
			case "AntiJoin": {
				const input = node.kind === "Filter" || node.kind === "Step" ? node.input : node.left
				const below = delivered(input)
				if (below.length === node.heading.length) {
					return undefined
				}
				settled(input)
				const names = new Set(below.map((c) => c.name))
				return { ...node, heading: restrict(node.heading, (n) => names.has(n)) }
			}
			case "MarkJoin": {
				const below = delivered(node.left)
				if (below.length + 1 === node.heading.length) {
					return undefined
				}
				settled(node.left)
				const names = new Set([...below.map((c) => c.name), node.mark])
				return { ...node, heading: restrict(node.heading, (n) => names.has(n)) }
			}
			case "Union": {
				const [group, ...others] = node.groups
				if (others.length > 0) {
					return undefined
				}
				const keep = (n: FieldName) => demanded.has(n) || node.discriminant.includes(n)
				const heading = restrict(node.heading, keep)
				if (heading.length === node.heading.length) {
					return undefined
				}
				for (const arm of group.arms) {
					settled(arm)
				}
				const arms = mapNonEmpty(group.arms, (arm) => {
					const armNode = arm.current
					const armHeading = armNode.heading
					const exact =
						armHeading.length === heading.length &&
						heading.every((c) => armHeading.some((a) => a.name === c.name))
					if (exact) {
						return arm
					}
					const narrowed = restrict(armHeading, keep)
					return ed.add({
						kind: "ProjectSet",
						input: arm,
						out: narrowed.map((c) => ({ name: c.name, expr: ed.column(arm, c) })),
						heading: narrowed,
						meta: restrictMeta(armNode.meta, narrowed),
						loc: undefined
					})
				})
				return {
					...node,
					heading,
					groups: [{ heading: restrict(group.heading, keep), arms }]
				}
			}
			case "Base":
			case "Delta": {
				const keep = reach === "withSources" ? sourceKeeps(node, demanded) : undefined
				const heading = keep === undefined ? node.heading : restrict(node.heading, keep)
				if (heading.length < node.heading.length) {
					beside.set(cell.id, heading)
					changed.push(cell.id)
				}
				return undefined
			}
			case "Closed":
			case "Context":
			case "InputSet":
			case "Intersect":
			case "Difference":
			case "Take":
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
				return undefined
		}
	}
	for (const cell of order) {
		const node = cell.current
		if (pinnedNodes.has(cell.id)) {
			continue
		}
		const demanded = d.demanded(cell)
		if (node.kind === "MarkJoin" && !demanded.has(node.mark)) {
			ed.redirect(cell, node.left)
			changed.push(cell.id)
			continue
		}
		const next = pruned(cell, node, demanded)
		if (next !== undefined) {
			ed.set(cell, { ...next, meta: restrictMeta(node.meta, next.heading) })
			changed.push(cell.id)
		}
	}
	if (changed.length > 0) {
		cx.certify(
			localCertificate(
				pruneRule,
				changed,
				changed,
				changed,
				ed.roots.flatMap((r) => r.current.heading.map((c) => c.name))
			)
		)
	}
	return beside
}

/**
 * The pruning pass: one traversal from the sources up.
 *
 * Pruning: drop the columns no consumer's result depends on.
 *
 * "Push predicates toward their sources and prune unused columns where semantics permit. Preserve the complete
 * distinct binding input to aggregates, including bound variables omitted from the answer." Demand analysis
 * (analysis/demand) says which columns of each node some reader's result depends on; this pass narrows every node
 * whose meaning lets it shed the rest, in one traversal from the sources up:
 *
 * - a region's dead variable (not demanded, not joining, not equated, not correlated, not read laterally) is no longer
 *   bound: its column becomes an existential witness, which is how an omitted field is meant to be
 *   matched;
 * - a projection drops its undemanded outputs, and a group its undemanded aggregates, never a key: a group's key and
 *   its whole bound tuple B are its contribution identity, which demand analysis keeps demanded;
 * - a filter, a navigation's step, a semi-join or an anti-join takes its (left) input's narrowed heading, a step's
 *   rows being its input's, unchanged; a mark join its left's beside its mark, and a mark join whose mark no reader
 *   demands is its left side, every reader of it reading the left, so no probe runs for a mark nothing reads;
 * - a single-heading union's arms are narrowed to its demanded columns and its literal discriminant; an arm that keeps
 *   wider columns for another reader is read through a projection onto exactly those;
 * - in the last prune (`lastPrune`), a scan of a stored relation and a delta are narrowed to the columns their
 *   readers demand and their primary key (ir/narrowing.ts narrowedSource), beside the DAG, which keeps the source as
 *   it was built, so no statement reads a relation's columns that nothing reads: a rule's probe reads a qti node's
 *   columns its matches bind, never all forty.
 *
 * A node's readers depend only on its demanded columns, so each reader's set is unchanged; where a projection now
 * collapses rows the dedup placement decides again, on the narrower heading. Nothing on a recursive step, and no root,
 * changes, and no source does before the last prune (Reach). Such a pinned node keeps its form, so the demand this
 * pass narrows by treats it as delivering its whole heading and, for a region, binding every variable: its inputs
 * keep every column its unchanged body reads, a pinned projection's undemanded outputs and a pinned region's dead
 * bindings included. Logical keys are kept where their columns survive, since a key of a set is a key of
 * every projection that retains it.
 *
 * The pass is one traversal, so it terminates.
 */
export const prunePass = traversalPass({
	name: "prune",
	step: (cx) => {
		step(cx, "aboveSources")
	}
})

/**
 * The last prune, after every rewrite that reads two scans of one relation by their whole headings (Reach): the frame
 * `input`'s DAG pruned, every node the sources too, each source it narrows narrowed beside the DAG, with the narrowing
 * its statement is printed through (ir/narrowing.ts Narrowing). A DAG whose sources alone narrow is delivered as it
 * was given, and no node of it is built again, nor analyzed again.
 */
export const lastPrune = (
	input: Framed,
	ctx: PassContext
): Result.Result<
	{
		readonly query: LogicalQuery
		readonly narrowing: Narrowing
		readonly certificates: ReadonlyArray<Certificate>
	},
	CompileError
> =>
	Result.map(
		traversed(input, ctx, (cx) => step(cx, "withSources")),
		(out) => ({
			query: out.framed.query,
			narrowing: new Narrowing(out.found),
			certificates: out.framed.certificates
		})
	)
