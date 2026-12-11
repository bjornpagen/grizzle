import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { NodeId } from "#compiler/core/ids.ts"
import { edgesOf, type NodeOf, type RelKind, type RelNode } from "#compiler/ir/rel.ts"
import { antiJoinLowering } from "#compiler/lower/conservative/anti-join/index.ts"
import { attachLowering } from "#compiler/lower/conservative/attach/index.ts"
import { baseLowering } from "#compiler/lower/conservative/base/index.ts"
import { callLowering } from "#compiler/lower/conservative/call/index.ts"
import { contextLowering } from "#compiler/lower/conservative/claims/index.ts"
import { closedLowering } from "#compiler/lower/conservative/closed/index.ts"
import {
	cteAtFirstUse,
	type Env,
	freshCtes,
	type LowerContext,
	type Lowerers,
	type NodeLowerer,
	type Frames,
	type ShareFrame
} from "#compiler/lower/conservative/context.ts"
import { deltaLowering } from "#compiler/lower/conservative/delta/index.ts"
import { differenceLowering } from "#compiler/lower/conservative/difference/index.ts"
import { filterLowering } from "#compiler/lower/conservative/filter/index.ts"
import { forbidLowering } from "#compiler/lower/conservative/forbid/index.ts"
import { groupLowering } from "#compiler/lower/conservative/group/index.ts"
import { inputSetLowering } from "#compiler/lower/conservative/input-set/index.ts"
import { intersectLowering } from "#compiler/lower/conservative/intersect/index.ts"
import { markJoinLowering } from "#compiler/lower/conservative/mark-join/index.ts"
import { matchRegionLowering } from "#compiler/lower/conservative/match-region/index.ts"
import { orderedResultLowering } from "#compiler/lower/conservative/ordered-result/index.ts"
import { orderedSetAggregateLowering } from "#compiler/lower/conservative/ordered-set-aggregate/index.ts"
import { produceLowering } from "#compiler/lower/conservative/producers/index.ts"
import { projectSetLowering } from "#compiler/lower/conservative/project-set/index.ts"
import { recursiveLowering } from "#compiler/lower/conservative/recursive/index.ts"
import { selfRefLowering } from "#compiler/lower/conservative/self-ref/index.ts"
import { semiJoinLowering } from "#compiler/lower/conservative/semi-join/index.ts"
import { stepLowering } from "#compiler/lower/conservative/step/index.ts"
import { takeLowering } from "#compiler/lower/conservative/take/index.ts"
import { unionLowering } from "#compiler/lower/conservative/union/index.ts"
import { approximateNearestLowering } from "#compiler/lower/conservative/vector/index.ts"
import { windowLowering } from "#compiler/lower/conservative/window/index.ts"
import type { OperandSelect } from "#compiler/sql/ast.ts"

/**
 * The kind table of the conservative lowering, written once.
 *
 * Every RelNode kind has exactly one plug-in in its own fixed subdirectory, which exports its one-entry table; this
 * table is their union. A plug-in changes only its own directory and never edits the table. The table's type is a
 * mapped type over the closed kind union, so a kind added to the IR
 * fails to typecheck here until it has a plug-in.
 */
export const conservativeLowerers: Lowerers<RelKind> = {
	...baseLowering,
	...closedLowering,
	...contextLowering,
	...inputSetLowering,
	...deltaLowering,
	...matchRegionLowering,
	...filterLowering,
	...projectSetLowering,
	...semiJoinLowering,
	...antiJoinLowering,
	...markJoinLowering,
	...unionLowering,
	...intersectLowering,
	...differenceLowering,
	...takeLowering,
	...groupLowering,
	...produceLowering,
	...recursiveLowering,
	...selfRefLowering,
	...approximateNearestLowering,
	...orderedResultLowering,
	...attachLowering,
	...forbidLowering,
	...windowLowering,
	...orderedSetAggregateLowering,
	...stepLowering,
	...callLowering
}

/**
 * One kind's node to its plug-in: the table is a mapped type over the kinds, so its entry at `kind` is the lowerer of
 * exactly the node type `kind` selects.
 */
const dispatchKind = <K extends RelKind>(
	kind: K,
	node: NodeOf<K>,
	cx: LowerContext,
	env: Env
): OperandSelect => {
	const lowerer: NodeLowerer<K> = conservativeLowerers[kind]
	return lowerer(node, cx, env)
}

/** The plug-in's query of a node. */
const plugIn = (node: RelNode, cx: LowerContext, env: Env): OperandSelect =>
	dispatchKind(node.kind, node, cx, env)

/** The inputs a node's plug-in lowers, once per reference: an attachment lowers its parent, and its child is delivered. */
const loweredInputs = (node: RelNode): ReadonlyArray<RelNode> =>
	node.kind === "Attach" ? [node.parent] : edgesOf(node)

/** The innermost of `frame` and the frames around it that shares `node`. */
const frameSharing = (frame: Frames, node: RelNode): ShareFrame | undefined => {
	for (let f = frame; f !== "unframed"; f = f.outer) {
		if (f.shared.has(node)) {
			return f
		}
	}
	return undefined
}

const noRecursions: ReadonlySet<NodeId> = new Set()

/** How often a frame's lowering lowers a node it lowers at all: once, or more than once. */
type Lowerings = "once" | "many"

/**
 * The nodes a frame rooted at `root`, inside `outer`, shares: those its lowering would lower more than once that its
 * root's WITH can hold.
 *
 * Its lowering is counted in one pass, consumers first, by class of copies (cte-policy copyClassesOf): copies of one
 * sub-query are one node lowered as often as all of them are, and where the frame shares them, one CTE of the class
 * (sharedRead), its first copy's lowering its body, so one copy's inputs are lowered for all, whose classes are its
 * copies' inputs' classes. The root is lowered once, and each class as many times as its copies' consumers lower
 * them, once per reference, counted as once or many (Lowerings). A node a frame around this one shares is read from
 * that frame's CTE, so the walk stops at it: nothing under it is lowered here, and its class, which a copy read from
 * the outer CTE holds, is shared nowhere here. A class lowered at least twice is shared here, and lowered once, when
 * the root's WITH can hold each copy: it reads no column of a node inside the root, whose row is not in scope at the
 * root's WITH, and no feedback of a recursion around it, which only its recursive term may scan.
 */
const sharedOf = (cx: LowerContext, root: RelNode, outer: Frames): ReadonlySet<RelNode> => {
	/** Whether a frame around this one shares `node`, which this one reads from that frame's CTE. */
	const readOutside = (node: RelNode): boolean =>
		node !== root && frameSharing(outer, node) !== undefined
	const order = postorder([root], (n) => (readOutside(n) ? [] : loweredInputs(n)))
	const inside = new Set(order.map((n) => n.id))
	/** The recursions each node scans the feedback of and does not enclose, inputs first; none of an outer CTE's. */
	const open = new Map<RelNode, ReadonlySet<NodeId>>()
	for (const node of order) {
		const scanned = readOutside(node)
			? []
			: node.kind === "SelfRef"
				? [node.recursive]
				: loweredInputs(node).flatMap((input) => [
						...defined(
							open.get(input),
							"an input's open recursions, met before its consumer in postorder"
						)
					])
		const own = scanned.filter((id) => node.kind !== "Recursive" || id !== node.id)
		open.set(node, own.length === 0 ? noRecursions : new Set(own))
	}
	/**
	 * Whether a node may be held once for its readers: no recursion it reads is open, and it reads no node of the
	 * statement from outside its scope.
	 */
	const holdable = (n: RelNode): boolean =>
		defined(open.get(n), "the open recursions of a node in the postorder").size === 0 &&
		[...cx.scopeOf(n).outer.keys()].every((id) => !inside.has(id))
	/** Each class's copies the walk meets, and the copy it meets last, consumers first, past every copy's consumers. */
	const copies = new Map<RelNode, Array<RelNode>>()
	for (const node of order) {
		copies.getOrInsertComputed(cx.copyFirst(node), () => []).push(node)
	}
	const lowered = new Map<RelNode, Lowerings>([[cx.copyFirst(root), "once"]])
	const shared = new Set<RelNode>()
	for (const node of order.toReversed()) {
		const all = defined(copies.get(cx.copyFirst(node)), "a node's class among the walk's")
		const counted = lowered.get(cx.copyFirst(node))
		if (node !== all[0] || counted === undefined || all.some((c) => readOutside(c))) {
			continue
		}
		const shares = counted === "many" && all.every((c) => c !== root && holdable(c))
		if (shares) {
			for (const c of all) {
				shared.add(c)
			}
		}
		const times = shares ? "once" : counted
		for (const input of loweredInputs(node)) {
			lowered.set(cx.copyFirst(input), lowered.has(cx.copyFirst(input)) ? "many" : times)
		}
	}
	return shared
}

/**
 * The query of `node` in a frame of its own inside `outer`, its shared nodes' CTEs leading its WITH. A frame inside
 * another is opened only where it shares a node, so a node lowered inside one with nothing to share is its plug-in's
 * query. Its CTEs, each a node restricted to the outer row the frame's root reads, lead its query as a holding of the
 * outer row's nodes (LowerContext leadRowCtes).
 */
const framed = (node: RelNode, cx: LowerContext, env: Env, outer: Frames): OperandSelect => {
	const shared = sharedOf(cx, node, outer)
	if (outer !== "unframed" && shared.size === 0) {
		return plugIn(node, cx, env)
	}
	const frame: ShareFrame = { outer, shared, cx, env, table: freshCtes() }
	const query = plugIn(node, cx.withSharing(frame), env)
	return cx.leadRowCtes(query, frame.table.ctes)
}

/**
 * The query of `node` inside `frame`, unless a frame shares it: a node that reads outer values opens a frame of its
 * own where its query may hold a WITH (`framed`), where a node it lowers more than once that reads only those values is
 * shared, so the row they come from binds its CTE once per row; any other node is its plug-in's query.
 */
const owned = (node: RelNode, cx: LowerContext, env: Env, frame: ShareFrame): OperandSelect =>
	cx.scopeOf(node).outer.size > 0 ? framed(node, cx, env, frame) : plugIn(node, cx, env)

/**
 * A read of the CTE `home` holds for `node`'s class of copies (cte-policy copyClassesOf), defined at the class's first
 * use, its body lowered where `home`'s root was.
 */
const sharedRead = (node: RelNode, cx: LowerContext, home: ShareFrame): OperandSelect =>
	cteAtFirstUse(cx, node, home.table, cx.copyFirst(node), "MATERIALIZED", () =>
		owned(node, home.cx.withSharing(home), home.env, home)
	)

/**
 * The one dispatch: a node to its kind's plug-in, every node a query's lowering would lower more than once lowered
 * once.
 *
 * A lowering entered from outside any node, a statement's rows, a parent's rows computed again or an attachment's
 * child, is the root of a frame (ShareFrame): each node its lowering reaches more than once becomes one MATERIALIZED
 * CTE of the root's query, read at every use. A node that reads outer values cannot be computed at a WITH where they
 * are not in scope, so it is shared in the frame of the nearest node inside the row that supplies them: the
 * consumer that binds them places that node's query LATERAL or inside EXISTS, so its WITH is evaluated once per outer
 * row. A node reading feedback stays in its recursive term. So the text of a statement grows with the DAG it lowers,
 * never with the number of paths through it.
 */
export const dispatchNode = (node: RelNode, cx: LowerContext, env: Env): OperandSelect => {
	const frame = cx.sharing
	if (frame === "unframed") {
		return framed(node, cx, env, "unframed")
	}
	const home = frameSharing(frame, node)
	return home === undefined ? owned(node, cx, env, frame) : sharedRead(node, cx, home)
}
