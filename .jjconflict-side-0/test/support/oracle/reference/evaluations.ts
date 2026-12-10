import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { RelDag, RelNode } from "#compiler/ir/rel.ts"
import type { Interned } from "#test/support/kernel/identity.ts"
import {
	type Bindings,
	type OuterRead,
	outerReadsOf,
	Reference,
	type ReferenceInput,
	type RelationValue
} from "#test/support/oracle/reference/evaluate.ts"
import { memberIdentity } from "#test/support/oracle/reference/values.ts"

/**
 * Every relation a reference evaluation computes, by node and by the outer values it was evaluated under: a closed
 * node's one set, and a correlated node's set for each distinct outer tuple it read.
 *
 * Rule: an analysis claims a node's keys, cardinality and fixed columns relative to its parameters and to the outer
 * values a correlated node reads, so a claim about a correlated node is checked against every relation it denoted,
 * one per evaluation, and a claim about a closed node against its one set. A suite that checked closed nodes alone
 * would never see a lateral source, where a value fixed per outer row is mistaken for one fixed overall. A node is
 * correlated by what it was evaluated under: more than one distinct value of the outer columns it reads (the identity
 * of those values as a set's members, interned through the reference's identities), never by how many times it was
 * evaluated.
 */
class Evaluations {
	/** Each node's relations, by the interned identity of the outer values its evaluation read. */
	readonly #byNode = new Map<RelNode, Map<Interned, Set<RelationValue>>>()

	note(node: RelNode, outer: Interned, relation: RelationValue): void {
		const byOuter = this.#byNode.get(node) ?? new Map<Interned, Set<RelationValue>>()
		this.#byNode.set(node, byOuter)
		const known = byOuter.get(outer) ?? new Set<RelationValue>()
		byOuter.set(outer, known)
		known.add(relation)
	}

	/** The relations a node denoted, one per evaluation; a closed node's set once. */
	of(node: RelNode): ReadonlyArray<RelationValue> {
		return Arr.flatMap([...(this.#byNode.get(node)?.values() ?? [])], (relations) => [...relations])
	}

	/** Whether a node was evaluated under more than one distinct value of the outer columns it reads. */
	correlated(node: RelNode): boolean {
		return (this.#byNode.get(node)?.size ?? 0) > 1
	}
}

/** The reference evaluator recording every evaluation. */
export class RecordingReference extends Reference {
	readonly evaluations = new Evaluations()
	/** The outer columns each node of the DAG reads (outerReadsOf), read once as the reference is made. */
	readonly #outerReads: ReadonlyMap<RelNode, ReadonlyArray<OuterRead>> = new Map(
		Arr.map(topoOrder(this.dag), (node) => [node, outerReadsOf(node)] as const)
	)

	/** The recording reference of a case: its DAG's closed sets settled, every evaluation recorded. */
	static recording(dag: RelDag, input: ReferenceInput): RecordingReference {
		return new RecordingReference(dag, input).settle()
	}

	/** The identity of the outer values `node` reads under `scope`: each outer column's value as a set's member. */
	#outerOf(node: RelNode, scope: Bindings): Interned {
		const reads = defined(this.#outerReads.get(node), `${node.id}, a node of the reference's DAG`)
		return this.identities.of(
			Arr.flatMap(reads, ({ column, type }) =>
				memberIdentity(
					defined(
						defined(
							scope.get(column.node),
							`the outer tuple of ${column.node}, read by ${node.id}`
						).get(column.name),
						`the column ${column.name} of ${column.node}, read by ${node.id}`
					),
					type
				)
			)
		)
	}

	override eval(node: RelNode, scope: Bindings): RelationValue {
		const relation = super.eval(node, scope)
		this.evaluations.note(node, this.#outerOf(node, scope), relation)
		return relation
	}
}
