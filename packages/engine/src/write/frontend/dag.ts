import { appendAll, sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { ClosedImportKey } from "#compiler/check/checker.ts"
import type { CheckSession } from "#compiler/check/session.ts"
import { allocatedKinds, ExprId, NodeId, type ParamId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	assembledDag,
	emptyDag,
	type LabelledDag,
	mergeDags,
	relNode,
	topoOrder
} from "#compiler/ir/dag.ts"
import {
	builtExpr,
	type ExprSpec,
	type LiveArgs,
	mapArgs,
	type ScalarExpr,
	sameArgs,
	storedColumn
} from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import {
	conservativeMeta,
	edgesOf,
	exprsOf,
	type Heading,
	inputsOf,
	keptRefs,
	type LiveRefs,
	mapNode,
	metaSpecOf,
	type NodeOf,
	type NodeSpec,
	type RelNode,
	type Roots,
	type SpecRefs,
	unchosen,
	type ValidDag
} from "#compiler/ir/rel.ts"
import { isRefined, sameScalarType, subsumes } from "#compiler/ir/scalar.ts"
import { columnType } from "#compiler/runtime/lower/columns.ts"
import { binaryCoercion } from "#compiler/scalar/compute/registry.ts"

/** Queries' DAGs merged into one, each added in turn.
 *
 * The write DAG: every described member's and read-back's query in one RelDag (`WriteIR.dag`), plus the
 * glue nodes the frontend adds itself, and each writable entry's fill with its relation parameter substituted by the
 * source that fills it (substitute).
 *
 * Each member and read-back is checked on its own, so each LogicalQuery has its own label space. They are merged
 * one after another (`mergeDags`), which renames every allocated label past the DAG so far;
 * parameter identifiers are declared names and are shared, which is what makes a ChangeSet's parameters one
 * namespace. The glue is what a put needs when several sources of one relation meet in one stratum: one
 * put action reads their union, so the InputSet of the enumerated facts and the described members' roots
 * become arms of one Union. Every arm must deliver the group heading exactly, so an arm whose head is
 * typed only compatibly with the relation, such as a text column with another refinement, is wrapped in a ProjectSet
 * that casts each such column into the relation's type, the cast the write into the column performs anyway.
 * Every glue node is built by the one constructor (ir/dag.ts relNode) and every glue expression by builtExpr, so their
 * structural fields, dependencies and effects are computed as a builder's are. */
export class QueryMerger {
	#dag: LabelledDag = emptyDag
	/** The checks of the queries it merges, which key each closed import they built (check/session.ts). */
	readonly #session: CheckSession
	/**
	 * Each closed import of the queries merged so far, by the key the checker built it under (check/checker.ts
	 * importedKey): the members, read-backs and fills of one ChangeSet read one namespace of parameters, so two closed
	 * imports of one key, a call's rows argument or a bound query several members read, read the same rows, and the
	 * write DAG holds one node for them, analyzed and lowered once, where each query's copy multiplied the DAG by its
	 * readers.
	 */
	readonly #imports = new Map<ClosedImportKey, RelNode>()

	constructor(session: CheckSession) {
		this.#session = session
	}

	/** Merges `query` past the queries added before it, answering its root in the merged DAG: each of its closed imports
	 * the merged DAG already holds is that node. */
	add(query: LogicalQuery): RelNode {
		const kept = (node: RelNode): RelNode | undefined => {
			const key = this.#session.closedKey(node)
			return key === undefined ? undefined : this.#imports.get(key)
		}
		const merged = mergeDags(this.#dag, query.dag, kept)
		this.#dag = merged.dag
		/** The query's nodes the merge renamed, those below a kept one aside, each closed import among them recorded. */
		const seen = new Set<RelNode>()
		const queue = [...query.dag.roots]
		for (const node of queue) {
			if (seen.has(node) || kept(node) !== undefined) {
				continue
			}
			seen.add(node)
			const key = this.#session.closedKey(node)
			if (key !== undefined) {
				this.#imports.set(key, merged.node(node))
			}
			appendAll(queue, inputsOf(node))
		}
		return merged.node(query.dag.roots[0])
	}

	get dag(): LabelledDag {
		return this.#dag
	}

	/** The label of each closed import of the queries merged so far, one node of the merged DAG each (`#imports`). */
	get imports(): ReadonlySet<NodeId> {
		return new Set(Array.from(this.#imports.values(), (node) => node.id))
	}
}

/** The glue the frontend builds over the merged queries, under fresh labels past every label they hold (its tops). */
export class GlueBuilder {
	#node: number
	#expr: number

	constructor(dag: LabelledDag) {
		this.#node = dag.tops.node
		this.#expr = dag.tops.expr
	}

	#add(spec: NodeSpec): RelNode {
		this.#node += 1
		return relNode(NodeId(`${allocatedKinds.node}${this.#node}`), spec)
	}

	/** An expression of `spec`, its dependencies and effects derived from its arguments' (`builtExpr`). */
	#expression(spec: ExprSpec): ScalarExpr {
		this.#expr += 1
		return builtExpr(spec, ExprId(`${allocatedKinds.expr}${this.#expr}`))
	}

	/**
	 * A write's enumerated member slot of `relation` as a source of the heading its facts carry, the slot's own: every
	 * statement that reads a slot declares its arrays at that one heading (write/program/slot-carriers.ts), so a reader
	 * that takes another, a deletion's unrefined (write/insert/statement.ts readHeading), conforms the slot to it.
	 */
	inputSet(slot: { readonly slot: ParamId; readonly heading: Heading }, relation: string): RelNode {
		return this.#add({
			kind: "InputSet",
			input: { kind: "member", slot: slot.slot, relation },
			heading: slot.heading,
			meta: conservativeMeta,
			loc: undefined
		})
	}

	/**
	 * `arm` delivering exactly `heading`: the arm itself when it already does, otherwise a ProjectSet that casts each
	 * column whose type differs into the heading's type. A described member's column enters its field at the field's own
	 * type (check/member.ts checkMemberHeading), so it differs only in a text's pattern and byte bound, the column
	 * domain's own: a refined field's domain cast validates it where it is written, and the binary coercion delivers it as
	 * the field's text of every value. A deletion's heading is unrefined (write/insert/statement.ts readHeading), so no
	 * column it conforms is cast into a domain.
	 */
	conform(arm: RelNode, heading: Heading): RelNode {
		const delivered = arm.heading
		const differs = heading.some((c) => {
			const d = delivered.find((x) => x.name === c.name)
			return d === undefined || !sameScalarType(d.type, c.type)
		})
		if (!differs && delivered.length === heading.length) {
			return arm
		}
		const out = heading.map((c) => {
			const type = columnType(delivered, c.name)
			const column = this.#expression(storedColumn(arm.id, c.name, type))
			if (subsumes(c.type, type)) {
				return { name: c.name, expr: column }
			}
			const cast = this.#expression(
				isRefined(c.type)
					? {
							kind: "domainCast",
							args: [column],
							type: c.type,
							nonNull: "strict",
							proof: [
								{
									precondition: { kind: "domain" },
									premises: [{ kind: "checked", operand: 0, by: "write" }]
								}
							]
						}
					: {
							kind: "cast",
							form: "defined",
							cast: binaryCoercion,
							args: [column],
							type: c.type,
							nonNull: "strict",
							volatility: "immutable"
						}
			)
			return { name: c.name, expr: cast }
		})
		return this.#add({
			kind: "ProjectSet",
			input: arm,
			out,
			heading: heading.map((c) => ({ name: c.name, type: c.type })),
			meta: conservativeMeta,
			loc: undefined
		})
	}

	union(arms: NonEmptyReadonlyArray<RelNode>, heading: Heading): RelNode {
		const conformed = mapNonEmpty(arms, (a) => this.conform(a, heading))
		const h = heading.map((c) => ({ name: c.name, type: c.type }))
		return this.#add({
			kind: "Union",
			groups: [{ heading: h, arms: conformed }],
			discriminant: [],
			telling: unchosen,
			heading: h,
			meta: conservativeMeta,
			loc: undefined
		})
	}

	/** The DAG rooted at `roots`, every node of which the one constructor built (ir/dag.ts assembledDag). */
	build<R extends Roots>(roots: R): ValidDag<R> {
		return assembledDag(roots)
	}
}

/**
 * `root` applied to a source: every InputSet that reads the relation parameter `param` read as the source `source`
 * builds for that InputSet's heading instead, as a writable entry's fill is applied to the sources that fill it. The
 * source delivers the parameter's heading, so every column a reader binds or names keeps its name; a column reference
 * to a replaced InputSet names its source. Each node and expression on a path to a replaced InputSet is rebuilt under
 * its own label (the one constructor recomputes what it derives), and every other one is kept as it is, so the result
 * shares everything the substitution leaves alone; a root that reads no such InputSet is itself.
 */
export const substitute = (
	root: RelNode,
	param: ParamId,
	source: (heading: Heading) => RelNode
): RelNode => {
	const replaced = new Map(
		topoOrder({ roots: [root] }).flatMap((node) =>
			node.kind === "InputSet" && node.input.kind === "declared" && node.input.param === param
				? [[node.id, source(node.heading)] as const]
				: []
		)
	)
	const exprs = new Fold<ScalarExpr, ScalarExpr>(function* (e) {
		const spec = yield* mapArgs<LiveArgs, LiveArgs>(e)
		if (spec.kind === "column") {
			const to = replaced.get(spec.column.node)
			if (to !== undefined) {
				return builtExpr({ ...spec, column: { node: to.id, name: spec.column.name } }, e.id)
			}
		}
		return sameArgs(e, spec) ? e : builtExpr(spec, e.id)
	})
	const nodes = new Fold<RelNode, RelNode>(function* (node) {
		const to = replaced.get(node.id)
		if (to !== undefined) {
			return to
		}
		const spec: NodeSpec = yield* mapNode<LiveRefs, SpecRefs>(node, {
			...keptRefs,
			expr: (e) => exprs.of(e),
			name: (id) => replaced.get(id)?.id ?? id,
			meta: metaSpecOf
		})
		/** A label the node holds, a certificate premise's node, names a replaced InputSet. */
		const names =
			node.kind === "Recursive" &&
			node.termination.premises.some((p) => p.kind === "node" && replaced.has(p.node))
		return !names &&
			sameOrder(edgesOf(node), edgesOf(spec)) &&
			sameOrder(exprsOf(node), exprsOf(spec))
			? node
			: relNode(node.id, spec)
	})
	return nodes.of(root)
}

/**
 * The delta sources reachable from `start` through data inputs: each Delta node it reaches, one per relation and side,
 * in code point order of relation and side.
 */
export const deltaSources = (start: RelNode): ReadonlyArray<NodeOf<"Delta">> => {
	const out = new Map<string, NodeOf<"Delta">>()
	for (const node of topoOrder({ roots: [start] })) {
		if (node.kind === "Delta") {
			out.set(`${node.relation}\u0000${node.side}`, node)
		}
	}
	return [...out.entries()].toSorted(([a], [b]) => compareStrings(a, b)).map(([, d]) => d)
}
