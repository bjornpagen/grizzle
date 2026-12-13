import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Option } from "effect"
import type { FieldName } from "#compiler/core/field-name.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { ExprId, NodeId, OccurrenceId } from "#compiler/core/ids.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { type NodeScope, nodeScopes, nodesByLabel } from "#compiler/ir/dag.ts"
import {
	type EvidenceContext,
	type Premise,
	samePremise,
	strongest
} from "#compiler/ir/evidence.ts"
import { nativeEqualityKey, sameExprValue, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { Fold } from "#compiler/ir/fold.ts"
import { comparedValue } from "#compiler/ir/injective.ts"
import {
	armEqualityParts,
	type Dependency,
	equalValuesAttribute,
	hiddenAttribute,
	type Implication,
	isHidden,
	type KeyProof,
	type Rule,
	type AbsentSeparation,
	type KeyedSeparation,
	type RowSource,
	type Separation
} from "#compiler/ir/keys.ts"
import {
	callNumbering,
	type KeySet,
	type NodeOf,
	type RelDag,
	type RelNode,
	deltaRowKeys,
	correlationOf
} from "#compiler/ir/rel.ts"
import { sameScalarType } from "#compiler/ir/scalar.ts"
import { conditionColumns, onlyPairsOf, pairsOf } from "#compiler/logical/join-condition.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"

/**
 * The key kernel: re-checks a key proof the compiler emits, independently of the search that found it.
 *
 * The logical analysis (logical/props.ts) searches for keys; this kernel only checks what a proof says. It reads every
 * rule's side condition off the DAG alone (the Base declares the key, the witness conjunct is an equality of the column
 * and a value reading no column of the Filter's input, the occurrence binds the source columns, the output copies the
 * input column, the arms' literals differ), checks that each derivation's steps chain (a step's determinants known
 * before it), that the basis covers the node's heading or the inner key, recursively through every sub-derivation, and
 * that the proof's premises and context are exactly its derivation's. A proof's members each derive the key column they
 * stand for from their own column, so the key with any of them in its column's place is a key too. It imports nothing
 * of the search: only the IR (a semi- or anti-join's pairs read off its condition by logical/join-condition.ts), the
 * naming door that names a key's constraint, and the native operator table. An empty list is a valid proof.
 */

/** What the kernel knows of the environment the proof was found in: whether a view's Base rests on the keys stamped on
 * it (logical/annotate.ts LogicalEnv keyedViews). */
export interface KernelEnv {
	readonly keyedViews: boolean
}

const sameSet = (a: ReadonlyArray<FieldName>, b: ReadonlyArray<FieldName>): boolean =>
	a.length === b.length && Arr.every(a, (c) => b.includes(c))

const within = (a: ReadonlyArray<FieldName>, b: Iterable<FieldName>): boolean => {
	const set = new Set(b)
	return Arr.every(a, (c) => set.has(c))
}

/**
 * The value of a fixed column of a node, as the kernel reads it off a derivation: what equality compares, or opaque. An
 * outer value is a column the node reads from outside it (ir/dag.ts nodeScopes), one value per evaluation of the node;
 * a column the node binds, an occurrence source's in a region, a take's input's, a semi-join's left input's for its
 * right side, holds one value per row and is none of the node's values (KeyKernel #outer). An attachment's correlation
 * is the one other outer value: relative to its attachment, a child reads the parent's correlated column per parent row.
 */
type Value =
	| { readonly kind: "literal"; readonly key: string }
	| { readonly kind: "param"; readonly param: string }
	| { readonly kind: "outer"; readonly node: NodeId; readonly column: FieldName }
	| { readonly kind: "opaque" }

/**
 * The column of `source` a hidden attribute `attribute` of a node names under `scope` (ir/keys.ts hiddenAttribute), the
 * input's label or an occurrence: one of its heading's; none where it names none.
 */
const hiddenNamed = (scope: string, source: RelNode, attribute: FieldName): FieldName | undefined =>
	Option.getOrUndefined(
		Arr.findFirst(source.heading, (h) => hiddenAttribute(scope, h.name) === attribute)
	)?.name

const sameValue = (a: Value, b: Value): boolean =>
	(a.kind === "literal" && b.kind === "literal" && a.key === b.key) ||
	(a.kind === "param" && b.kind === "param" && a.param === b.param) ||
	(a.kind === "outer" && b.kind === "outer" && a.node === b.node && a.column === b.column)

/**
 * The faults of the parts a proof rests on, each checked at the node it is held at before the parts that rest on it. A
 * part names no node (ir/keys.ts Implication): it is relative to the node holding it, and a part a rule or a basis
 * rests on is held at the node the rule reads it from (KeyKernel #located).
 */
interface Checked {
	readonly proof: (p: KeyProof, at: RelNode) => ReadonlyArray<string>
	readonly implication: (i: Implication, at: RelNode) => ReadonlyArray<string>
}

/** A part of a proof, a sub-proof or a derivation, at the node it is held at. */
interface Located {
	readonly part: KeyProof | Implication
	readonly at: RelNode
}

/** Each arm of a union, in the order its rules name them. */
const armsOf = (n: NodeOf<"Union">): ReadonlyArray<RelNode> => Arr.flatMap(n.groups, (g) => g.arms)

/** The parts held at `at`, each paired with it. */
const at = (n: RelNode, parts: ReadonlyArray<KeyProof | Implication>): ReadonlyArray<Located> =>
	Arr.map(parts, (part) => ({ part, at: n }))

/** Each part paired with the node of the same place in `nodes`, none past their end. */
const zipped = (
	parts: ReadonlyArray<KeyProof | Implication>,
	nodes: ReadonlyArray<RelNode>
): ReadonlyArray<Located> =>
	Arr.flatMap(parts, (part, i) => {
		const n = nodes[i]
		return n === undefined ? [] : [{ part, at: n }]
	})

/**
 * The kernel over one DAG. A proof names no node: it is checked at the node holding it (check), and each part it rests
 * on at the node its rule reads it from, an input, an arm or an occurrence's source (#beneath). An attachment's
 * correlation names its attachment by label, which the kernel reads through the DAG's labels, gathered by one walk when
 * it is made. A witness names a conjunct by label, which the kernel finds among the conjuncts of the filter the witness
 * stands at.
 */
export class KeyKernel {
	readonly #nodes: ReadonlyMap<NodeId, RelNode>
	readonly #scopes: Fold<RelNode, NodeScope>
	readonly #env: KernelEnv

	constructor(dag: RelDag, env: KernelEnv) {
		this.#nodes = nodesByLabel(dag)
		this.#scopes = nodeScopes()
		this.#env = env
	}

	#node(id: NodeId): RelNode | undefined {
		return this.#nodes.get(id)
	}

	#heading(n: RelNode): ReadonlyArray<FieldName> {
		return Arr.map(n.heading, (c) => c.name)
	}

	/** Each node's hidden attributes, read once: the kernel's own traversal state. */
	readonly #hiddenOf = new Map<RelNode, ReadonlyArray<FieldName>>()

	/** A node's attributes: its heading, then its hidden attributes. */
	#attributes(n: RelNode): ReadonlyArray<FieldName> {
		return [...this.#heading(n), ...this.#hidden(n)]
	}

	/**
	 * The attributes of a node's rows it does not deliver, read off the DAG alone (ir/keys.ts hiddenAttribute): a kept
	 * input's, the right side's of an intersection under its label, a projection's, a group's and a produce's input
	 * attributes it does not deliver, and a region's source attributes no variable of its heading is bound to, under
	 * the occurrence. A source and a union have none.
	 */
	#hidden(n: RelNode): ReadonlyArray<FieldName> {
		const held = this.#hiddenOf.get(n)
		if (held !== undefined) {
			return held
		}
		const hide = (input: RelNode, delivered: (a: FieldName) => boolean) =>
			Arr.flatMap(this.#attributes(input), (a) =>
				delivered(a) ? [] : [isHidden(a) ? a : hiddenAttribute(input.id, a)]
			)
		const out = ((): ReadonlyArray<FieldName> => {
			switch (n.kind) {
				case "Call":
				case "Base":
				case "Closed":
				case "Context":
				case "Delta":
				case "InputSet":
				case "Recursive":
				case "SelfRef":
				case "Union":
					return []
				case "ProjectSet": {
					const copied = new Set(
						Arr.flatMap(n.out, (o) => {
							const c = this.#columnOf(o.expr, n.input.id)
							return c === undefined ? [] : [c]
						})
					)
					return hide(n.input, (a) => copied.has(a))
				}
				case "Group":
				case "OrderedSetAggregate":
					return hide(n.input, (a) => n.keys.includes(a))
				case "Produce":
					return hide(n.input, (a) => n.carried.includes(a))
				case "MatchRegion": {
					const heading = new Set(this.#heading(n))
					return Arr.flatMap(n.occurrences, (o) =>
						Arr.flatMap(this.#attributes(o.source), (a) =>
							Arr.some(o.bindings, (b) => b.column === a && heading.has(b.var.name))
								? []
								: [hiddenAttribute(o.id, a)]
						)
					)
				}
				case "Intersect":
					return [
						...this.#hidden(n.left),
						...Arr.map(this.#hidden(n.right), (h) => hiddenAttribute(n.right.id, h))
					]
				case "Filter":
				case "Take":
				case "Step":
				case "OrderedResult":
				case "Window":
					return this.#hidden(n.input)
				case "SemiJoin":
				case "AntiJoin":
				case "MarkJoin":
				case "Difference":
					return this.#hidden(n.left)
				case "ApproximateNearest":
					return this.#hidden(n.source)
				case "Attach":
					return this.#hidden(n.parent)
				case "Forbid":
					return this.#hidden(n.violation)
			}
		})()
		this.#hiddenOf.set(n, out)
		return out
	}

	/** The conjuncts of a predicate: the operands of its top-level `and`s. */
	#conjuncts(e: ScalarExpr): ReadonlyArray<ScalarExpr> {
		return e.kind === "op" && nativeOp(e.op)?.fn === "and"
			? Arr.flatMap(e.args, (a) => this.#conjuncts(a))
			: [e]
	}

	/** The conjunct of a filter's predicate a witness names, or undefined when `n` is no filter or has none so named. */
	#conjunct(n: RelNode, id: ExprId): ScalarExpr | undefined {
		return n.kind === "Filter"
			? Option.getOrUndefined(Arr.findFirst(this.#conjuncts(n.pred), (c) => c.id === id))
			: undefined
	}

	#equality(e: ScalarExpr): readonly [ScalarExpr, ScalarExpr] | undefined {
		if (e.kind !== "op" || nativeOp(e.op)?.fn !== "eq") {
			return undefined
		}
		const [x, y, ...more] = e.args
		return x !== undefined && y !== undefined && more.length === 0 ? [x, y] : undefined
	}

	/**
	 * The column of `node` an expression is, as an equality compares it: the column itself, or an injective cast of it
	 * (ir/injective.ts comparedValue), which holds two values apart exactly when the column does.
	 */
	/**
	 * The value a projection's output `o` holds where it is known only by its name: a parameter, a column of a node
	 * outside the projection's input; none for a literal, a copy or a computation.
	 */
	#namedValue(n: NodeOf<"ProjectSet">, o: FieldName): string | undefined {
		const e = Option.getOrUndefined(Arr.findFirst(n.out, (p) => p.name === o))?.expr
		if (e?.kind === "param") {
			return `param\u0000${e.param}`
		}
		return e?.kind === "column" && e.column.node !== n.input.id
			? `outer\u0000${e.column.node}\u0000${e.column.name}`
			: undefined
	}

	/**
	 * Whether a projection's outputs `x` and `y` compute one expression that is no literal, parameter or outer column: an
	 * expression is a function of the row it reads (ir/expr.ts Volatility), so the two hold one value at every row.
	 */
	#oneExpression(n: NodeOf<"ProjectSet">, x: string, y: string): boolean {
		const of = (o: string) => Option.getOrUndefined(Arr.findFirst(n.out, (p) => p.name === o))?.expr
		const ex = of(x)
		return (
			ex !== undefined &&
			ex.id === of(y)?.id &&
			this.#classify(n, ex).kind === "opaque" &&
			this.#columnOf(ex, n.input.id) === undefined
		)
	}

	#columnOf(e: ScalarExpr, node: NodeId): FieldName | undefined {
		const value = comparedValue(e)
		return value.kind === "column" && value.column.node === node ? value.column.name : undefined
	}

	#reads(e: ScalarExpr, nodes: ReadonlySet<NodeId>): boolean {
		return Arr.some(e.deps.nodes, (n) => nodes.has(n))
	}

	/** The value expression `e`, evaluated at node `n`, has there: a literal, a parameter, an outer column of `n`, or opaque. */
	#classify(n: RelNode, e: ScalarExpr): Value {
		switch (e.kind) {
			case "literal":
				return { kind: "literal", key: nativeEqualityKey(e.value) }
			case "param":
				return { kind: "param", param: e.param }
			case "column":
				return this.#outer(n, e.column.node, e.column.name)
			case "variant":
			case "value":
			case "op":
			case "cast":
			case "domainCast":
			case "cond":
			case "cases":
			case "closedAt":
			case "closedRow":
			case "call":
			case "closedHas":
				return { kind: "opaque" }
		}
	}

	/**
	 * Column `column` of node `node` as a value of node `n`: an outer value where `n` reads it from outside, so it holds
	 * one value per evaluation of `n`; opaque where `n` binds it, so it holds one per row of `n` (Value).
	 */
	#outer(n: RelNode, node: NodeId, column: FieldName): Value {
		return this.#scopes.of(n).outer.get(node)?.has(column) === true
			? { kind: "outer", node, column }
			: { kind: "opaque" }
	}

	/**
	 * The value `i`, a derivation at an input of node `n`, fixes the input's column `column` to, as a value of `n`: what
	 * the input names it by, a column the input reads from outside read again at `n`, which may bind it (#outer).
	 */
	#carried(n: RelNode, i: Implication, held: RelNode | undefined, column: FieldName): Value {
		const value = held === undefined ? undefined : this.#value(i, held, column)
		if (value === undefined) {
			return { kind: "opaque" }
		}
		return value.kind === "outer" ? this.#outer(n, value.node, value.column) : value
	}

	/** The variables of a region its expression's local column references name, or undefined when one names none. */
	#regionVars(
		region: NodeOf<"MatchRegion">,
		root: ScalarExpr
	): ReadonlyArray<FieldName> | undefined {
		const locals = new Set<NodeId>([region.id, ...Arr.map(region.occurrences, (o) => o.source.id)])
		const out = new Set<FieldName>()
		const stack = [root]
		const seen = new Set<ScalarExpr>()
		for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
			if (seen.has(e)) {
				continue
			}
			seen.add(e)
			if (e.kind === "column" && locals.has(e.column.node)) {
				const v = this.#varFor(region, e.column.node, e.column.name)
				if (v === undefined) {
					return undefined
				}
				out.add(v)
			}
			appendAll(stack, e.args)
		}
		return [...out]
	}

	/** The variable equal to a column of a region's own node: the heading's, or the one occurrence binding the column. */
	#varFor(region: NodeOf<"MatchRegion">, node: NodeId, column: FieldName): FieldName | undefined {
		if (node === region.id) {
			return Arr.some(region.heading, (c) => c.name === column) ? column : undefined
		}
		const over = Arr.filter(region.occurrences, (o) => o.source.id === node)
		const [only] = over
		if (only === undefined || over.length > 1) {
			return undefined
		}
		const b = Option.getOrUndefined(Arr.findFirst(only.bindings, (x) => x.column === column))
		return b === undefined ? undefined : b.var.name
	}

	/**
	 * Checks a proof `held` at a node, its node's meta holding it; the faults found, none for a valid one. Every part it
	 * rests on, a sub-proof or a derivation, is checked once at each node it is held at, before the parts that rest on
	 * it, however many of them share it.
	 */
	check(proof: KeyProof, held: RelNode): ReadonlyArray<string> {
		const faults = new Map<KeyProof | Implication, Map<RelNode, ReadonlyArray<string>>>()
		const read = (part: KeyProof | Implication, n: RelNode): ReadonlyArray<string> =>
			defined(faults.get(part)?.get(n), "a part checked before the parts resting on it")
		const checked: Checked = { proof: read, implication: read }
		/** One object per part and node, so the walk meets a part at a node once. */
		const located = new Map<KeyProof | Implication, Map<RelNode, Located>>()
		const intern = (l: Located): Located => {
			const byNode = located.get(l.part) ?? new Map<RelNode, Located>()
			located.set(l.part, byNode)
			const known = byNode.get(l.at)
			if (known !== undefined) {
				return known
			}
			byNode.set(l.at, l)
			return l
		}
		for (const l of postorder<Located>([intern({ part: proof, at: held })], (x) =>
			Arr.map(this.#beneath(x), intern)
		)) {
			const byNode = faults.get(l.part) ?? new Map<RelNode, ReadonlyArray<string>>()
			faults.set(l.part, byNode)
			byNode.set(
				l.at,
				"steps" in l.part
					? this.#implication(l.part, l.at, checked)
					: this.#proof(l.part, l.at, checked)
			)
		}
		return read(proof, held)
	}

	/**
	 * The parts a part held at a node rests on, each at the node it is held at: a derivation's steps' rules' parts, each at
	 * the input, the arm or the occurrence's source the rule reads it from; a proof's basis's (its derivation and members
	 * at its node, a union's arm proofs at their arms, a within key's inner key at the node and at each input whose rows
	 * it keeps, one of which holds it).
	 */
	#beneath(l: Located): ReadonlyArray<Located> {
		const n = l.at
		const part = l.part
		if ("steps" in part) {
			return Arr.flatMap(part.steps, (s) => this.#ruleParts(n, s.rule))
		}
		const members = at(n, [
			...Arr.map(part.members, (m) => m.determines),
			...Arr.flatMap(part.factors, (f) => Arr.map(f.alternatives, (a) => a.determines))
		])
		switch (part.basis.kind) {
			case "rows":
				return [...at(n, [part.basis.implication]), ...members]
			case "union": {
				const arms = n.kind === "Union" ? armsOf(n) : []
				return [
					...zipped(part.basis.arms, arms),
					...this.#separationParts(arms, part.basis.separations),
					...members
				]
			}
			case "within": {
				const inner = part.basis.inner
				return [
					...at(n, [part.basis.implication, inner]),
					...Arr.map(this.#keptInputs(n), (k) => ({ part: inner, at: k.input })),
					...members
				]
			}
		}
	}

	/** Each separation's two derivations, at the arms it tells apart. */
	#separationParts(
		arms: ReadonlyArray<RelNode>,
		separations: ReadonlyArray<Separation>
	): ReadonlyArray<Located> {
		return Arr.flatMap(separations, (s) =>
			s.kind === "literal"
				? [
						...zipped(
							[s.fixed[0]],
							Arr.filter([arms[s.arms[0]]], (a) => a !== undefined)
						),
						...zipped(
							[s.fixed[1]],
							Arr.filter([arms[s.arms[1]]], (a) => a !== undefined)
						)
					]
				: []
		)
	}

	/** The node a carried rule's input derivation is held at: the kept input, an intersection's right side, a group's input. */
	#carriedAt(n: RelNode, rule: "kept" | "intersected" | "grouped"): RelNode | undefined {
		switch (rule) {
			case "kept":
				return this.#keptInputs(n)[0]?.input
			case "intersected":
				return n.kind === "Intersect" ? n.right : undefined
			case "grouped":
				return n.kind === "Group" || n.kind === "OrderedSetAggregate" ? n.input : undefined
		}
	}

	/** The occurrence of a region a rule names. */
	#occurrence(
		n: RelNode,
		occurrence: OccurrenceId
	): NodeOf<"MatchRegion">["occurrences"][number] | undefined {
		return n.kind === "MatchRegion"
			? Option.getOrUndefined(Arr.findFirst(n.occurrences, (x) => x.id === occurrence))
			: undefined
	}

	/** The proofs and derivations a rule's side condition at node `n` rests on, each at the node it is held at. */
	#ruleParts(n: RelNode, rule: Rule): ReadonlyArray<Located> {
		const arms = n.kind === "Union" ? armsOf(n) : []
		const one = (part: KeyProof | Implication, held: RelNode | undefined): ReadonlyArray<Located> =>
			held === undefined ? [] : [{ part, at: held }]
		switch (rule.rule) {
			case "equal":
				return rule.witness.kind === "arms"
					? Arr.flatMap(rule.witness.arms, (e, i) => {
							const at = arms[i]
							return at === undefined
								? []
								: Arr.map(armEqualityParts(e), (part): Located => ({ part, at }))
						})
					: rule.witness.kind === "lateralFixed"
						? one(rule.witness.fixed, this.#occurrence(n, rule.witness.occurrence)?.source)
						: rule.witness.kind === "fixedAlike"
							? at(n, rule.witness.fixed)
							: []
			case "match":
				return one(rule.source, this.#occurrence(n, rule.occurrence)?.source)
			case "projection":
				return one(rule.input, n.kind === "ProjectSet" ? n.input : undefined)
			case "grouped":
			case "kept":
			case "intersected":
				return one(rule.input, this.#carriedAt(n, rule.rule))
			case "paired":
				return one(rule.input, n.kind === "SemiJoin" ? n.right : undefined)
			case "produced":
				return one(rule.input, n.kind === "Produce" ? n.input : undefined)
			case "agreed":
				return zipped(rule.arms, arms)
			case "unionKey":
				return one(rule.proof, n)
			case "separated":
				return [...zipped(rule.arms, arms), ...this.#separationParts(arms, rule.separations)]
			case "declared":
			case "contained":
			case "viewAlternative":
			case "fixed":
			case "correlated":
			case "generated":
			case "group":
			case "atMostOne":
			case "distinct":
			case "ranked":
			case "marked":
			case "numbered":
				return []
		}
	}

	#proof(p: KeyProof, n: RelNode, checked: Checked): ReadonlyArray<string> {
		const at = `${n.id} [${Arr.join(p.key, ", ")}]`
		const faults: Array<string> = []
		const heading = this.#heading(n)
		if (!within(p.key, heading)) {
			faults.push(`${at}: a key column outside the heading`)
		}
		switch (p.basis.kind) {
			case "rows": {
				const i = p.basis.implication
				if (this.#severalGroups(n)) {
					faults.push(`${at}: a rows basis on a node of several heading groups`)
				}
				appendAll(faults, checked.implication(i, n))
				if (!sameSet(i.from, p.key)) {
					faults.push(`${at}: its derivation starts elsewhere than the key`)
				}
				if (!within(heading, this.#derived(i))) {
					faults.push(`${at}: its derivation does not reach the heading`)
				}
				break
			}
			case "union": {
				if (n.kind !== "Union") {
					faults.push(`${at}: a union basis on a ${n.kind}`)
					break
				}
				const arms = armsOf(n)
				if (arms.length !== p.basis.arms.length) {
					faults.push(`${at}: one arm proof per arm`)
				}
				for (const [i, arm] of p.basis.arms.entries()) {
					const armNode = arms[i]
					if (armNode === undefined || !sameSet(arm.key, p.key)) {
						faults.push(`${at}: arm ${i} proves another key or no arm's`)
						continue
					}
					appendAll(faults, checked.proof(arm, armNode))
				}
				appendAll(
					faults,
					Arr.map(this.#apart(arms, p.basis.separations, p.key, checked), (f) => `${at}: ${f}`)
				)
				break
			}
			case "within": {
				const { implication: i, inner } = p.basis
				appendAll(faults, checked.implication(i, n))
				if (!sameSet(i.from, p.key)) {
					faults.push(`${at}: its derivation starts elsewhere than the key`)
				}
				if (!within(inner.key, this.#derived(i))) {
					faults.push(`${at}: its derivation does not reach the inner key`)
				}
				const holders = [n, ...Arr.map(this.#keptInputs(n), (k) => k.input)]
				if (!Arr.some(holders, (h) => checked.proof(inner, h).length === 0)) {
					faults.push(
						`${at}: an inner key proved at neither the node nor an input whose rows it keeps: ${Arr.join(checked.proof(inner, n), "; ")}`
					)
				}
				break
			}
		}
		const factored = Arr.flatMap(p.factors, (f) => f.key)
		if (factored.length !== new Set(factored).size || !sameSet(factored, p.key)) {
			faults.push(`${at}: factors whose keys do not partition the key`)
		}
		for (const f of p.factors) {
			for (const a of f.alternatives) {
				const stands = `${at}: alternative [${Arr.join(a.columns, ", ")}] for [${Arr.join(f.key, ", ")}]`
				appendAll(faults, checked.implication(a.determines, n))
				if (!within(a.columns, heading)) {
					faults.push(`${stands}: not heading columns`)
				}
				const given = Arr.filter(a.determines.from, (c) => !a.columns.includes(c))
				if (
					!within(a.columns, a.determines.from) ||
					!within(
						given,
						Arr.filter(p.key, (c) => !f.key.includes(c))
					) ||
					!within(f.key, this.#derived(a.determines))
				) {
					faults.push(
						`${stands}: its derivation does not derive the factor's key from it and other factors' key columns`
					)
				}
			}
		}
		const standable = new Set([
			...p.key,
			...Arr.flatMap(p.factors, (f) => Arr.flatMap(f.alternatives, (a) => a.columns))
		])
		for (const m of p.members) {
			const stands = `${at}: member ${m.column} for ${m.of}`
			appendAll(faults, checked.implication(m.determines, n))
			if (!standable.has(m.of) || p.key.includes(m.column) || !heading.includes(m.column)) {
				faults.push(
					`${stands}: not a heading column outside the key standing for a column of the key or an alternative`
				)
			}
			if (!sameSet(m.determines.from, [m.column]) || !this.#derived(m.determines).has(m.of)) {
				faults.push(`${stands}: its derivation does not derive the key column from it`)
			}
		}
		const { premises, contexts } = this.#grounds(p)
		if (
			p.premises.length !== premises.length ||
			!Arr.every(premises, (q) => Arr.some(p.premises, (r) => samePremise(q, r)))
		) {
			faults.push(`${at}: its premises are not its derivation's`)
		}
		if (p.context !== strongest(contexts)) {
			faults.push(`${at}: its context is not its derivation's`)
		}
		return faults
	}

	/** Whether a node's rows are of several heading groups: a union of several, and every node keeping their rows. */
	#severalGroups(n: RelNode): boolean {
		if (n.kind === "Union") {
			return (
				n.groups.length > 1 ||
				Arr.some(n.groups, (g) => Arr.some(g.arms, (a) => this.#severalGroups(a)))
			)
		}
		const kept = Option.getOrUndefined(Arr.findFirst(this.#keptInputs(n), (k) => k.discriminating))
		return kept !== undefined && this.#severalGroups(kept.input)
	}

	/**
	 * The inputs whose rows a node keeps, so their dependencies among its columns hold: with the columns kept, and whether
	 * the node's rows are of that input's heading groups.
	 */
	#keptInputs(n: RelNode): ReadonlyArray<{
		readonly input: RelNode
		readonly columns: ReadonlyArray<FieldName>
		readonly discriminating: boolean
		/** The name each input attribute has at the node. */
		readonly name: (attribute: FieldName) => FieldName
	}> {
		const same = (a: FieldName) => a
		const all = (input: RelNode, discriminating: boolean) => [
			{ input, columns: this.#heading(input), discriminating, name: same }
		]
		switch (n.kind) {
			case "Filter":
			case "Take":
			case "Step":
			case "OrderedResult":
				return all(n.input, true)
			case "Window":
				return all(n.input, true)
			case "SemiJoin":
			case "AntiJoin":
			case "MarkJoin":
			case "Difference":
				return all(n.left, true)
			case "Intersect": {
				const right = n.right
				return [
					...all(n.left, true),
					{
						input: right,
						columns: this.#heading(right),
						discriminating: false,
						name: (a: FieldName) => (isHidden(a) ? hiddenAttribute(right.id, a) : a)
					}
				]
			}
			case "ApproximateNearest":
				return all(n.source, true)
			case "Attach":
				return all(n.parent, true)
			case "Forbid":
				return all(n.violation, true)
			case "Produce": {
				const input = n.input
				const carried = n.carried
				return [
					{
						input,
						columns: carried,
						discriminating: false,
						name: (a: FieldName) =>
							carried.includes(a) || isHidden(a) ? a : hiddenAttribute(input.id, a)
					}
				]
			}
			case "Call":
			case "Base":
			case "Closed":
			case "Context":
			case "Delta":
			case "Group":
			case "InputSet":
			case "MatchRegion":
			case "OrderedSetAggregate":
			case "ProjectSet":
			case "Recursive":
			case "SelfRef":
			case "Union":
				return []
		}
	}

	/** The columns an implication determines. */
	#derived(i: Implication): ReadonlySet<FieldName> {
		return new Set([...i.from, ...Arr.flatMap(i.steps, (s) => s.to)])
	}

	#implication(i: Implication, n: RelNode, checked: Checked): ReadonlyArray<string> {
		const attributes = this.#attributes(n)
		const faults: Array<string> = []
		if (!within(i.from, attributes)) {
			faults.push(`${n.id}: a derivation from attributes the node does not have`)
		}
		const reached = new Set(i.from)
		for (const step of i.steps) {
			const at = `${n.id} ${step.rule.rule} [${Arr.join(step.from, ", ")}] -> [${Arr.join(step.to, ", ")}]`
			if (!within(step.from, reached)) {
				faults.push(`${at}: a step before its determinants are known`)
			}
			if (!within(step.to, attributes)) {
				faults.push(`${at}: a step determining attributes the node does not have`)
			}
			appendAll(
				faults,
				Arr.map(this.#rule(n, step, checked), (f) => `${at}: ${f}`)
			)
			for (const c of step.to) {
				reached.add(c)
			}
		}
		return faults
	}

	/** The faults of one dependency's rule at node `n`. */
	#rule(n: RelNode, d: Dependency, checked: Checked): ReadonlyArray<string> {
		const r = d.rule
		const heading = this.#heading(n)
		switch (r.rule) {
			case "declared":
				return this.#declared(n, d, r)
			case "contained": {
				if (n.kind !== "Base") {
					return ["a contained dependency outside a Base"]
				}
				const stamped = Arr.some(
					n.determined,
					(c) =>
						sameSet(c.by, d.from) &&
						sameSet(c.fields, d.to) &&
						Arr.some(r.premises, (q) => samePremise(q, keyPremise(c.target, c.key, c.primary))) &&
						Arr.some(r.premises, (q) => q.kind === "law")
				)
				return stamped
					? []
					: [
							"no containment the Base's relation declares gives the dependency on its target's key and its laws"
						]
			}
			case "viewAlternative": {
				const alternatives =
					n.kind === "Base" && n.relationKind !== "relation" && this.#env.keyedViews
						? Arr.flatMap(n.view, (k) => k.alternatives)
						: []
				return Arr.some(
					alternatives,
					(a) =>
						((sameSet([...a.columns, ...a.given], d.from) && sameSet(a.of, d.to)) ||
							(sameSet([...a.of, ...a.given], d.from) && sameSet(a.columns, d.to))) &&
						a.context === r.context &&
						a.premises.length === r.premises.length &&
						Arr.every(a.premises, (q, i) => {
							const x = r.premises[i]
							return x !== undefined && samePremise(q, x)
						})
				)
					? []
					: ["no alternative of a key of the view"]
			}
			case "fixed": {
				const [column] = d.to
				return d.from.length === 0 && d.to.length === 1 && column !== undefined
					? this.#fixed(n, column, r.witness)
					: ["a fixed column is one column from nothing"]
			}
			case "equal": {
				const [a] = d.from
				const [b] = d.to
				return a !== undefined && b !== undefined && d.from.length === 1 && d.to.length === 1
					? this.#equal(n, a, b, r.witness, checked)
					: ["equal columns: one column from one column"]
			}
			case "correlated": {
				if (n.kind !== "MatchRegion") {
					return ["a correlated variable outside a region"]
				}
				const c = n.correlated[r.index]
				if (c === undefined || !sameSet(d.to, [c.var.name])) {
					return ["no such correlated variable"]
				}
				const reads = this.#regionVars(n, c.expr)
				return reads !== undefined && sameSet(reads, d.from)
					? []
					: ["not the variables its expression reads"]
			}
			case "match":
				return this.#match(n, d, r.occurrence, r.source, checked)
			case "generated":
				return this.#generated(n, d)
			case "projection":
				return this.#projection(n, d, r.input, checked)
			case "group":
				return (n.kind === "Group" || n.kind === "OrderedSetAggregate") &&
					sameSet(d.from, n.keys) &&
					within(d.to, heading)
					? []
					: ["not the group key determining the group"]
			case "grouped": {
				if (n.kind !== "Group" && n.kind !== "OrderedSetAggregate") {
					return ["a group's dependency outside a group"]
				}
				const input = n.input
				const keys = n.keys
				const name = (a: FieldName) =>
					keys.includes(a) || isHidden(a) ? a : hiddenAttribute(input.id, a)
				const attributes = [...keys, ...this.#hidden(n)]
				return within(d.from, attributes) &&
					within(d.to, attributes) &&
					within(Arr.map(r.input.from, name), d.from) &&
					within(d.to, Arr.map([...this.#derived(r.input)], name))
					? [...checked.implication(r.input, input)]
					: ["not an input dependency among the group key and what it determines"]
			}
			case "kept":
			case "intersected": {
				const kept =
					r.rule === "kept"
						? this.#keptInputs(n)[0]
						: n.kind === "Intersect"
							? this.#keptInputs(n)[1]
							: undefined
				return kept !== undefined &&
					within(Arr.map(r.input.from, kept.name), d.from) &&
					within(d.to, Arr.map([...this.#derived(r.input)], kept.name)) &&
					within(d.to, this.#attributes(n))
					? [...checked.implication(r.input, kept.input)]
					: ["not a dependency of an input whose rows the node keeps"]
			}
			case "paired": {
				if (n.kind !== "SemiJoin") {
					return ["a paired dependency outside a semi-join"]
				}
				const derived = this.#derived(r.input)
				const pairs = pairsOf(n.on, n.left.id, n.right.id)
				return Arr.every(r.input.from, (x) =>
					Arr.some(pairs, (p) => p.right === x && d.from.includes(p.left))
				) && Arr.every(d.to, (l) => Arr.some(pairs, (p) => p.left === l && derived.has(p.right)))
					? [...checked.implication(r.input, n.right)]
					: [
							"not a dependency of the right side among the semi-join's pairs, at their left columns"
						]
			}
			case "atMostOne":
				return d.from.length === 0 && within(heading, d.to) && this.#atMostOne(n, r.witness)
					? []
					: ["no witness of at most one row"]
			case "distinct": {
				if (n.kind !== "Closed" || !Arr.isReadonlyArrayNonEmpty(d.from)) {
					return ["distinct columns outside a closed relation"]
				}
				const at = Arr.map(d.from, (c) => Arr.findFirstIndex(n.heading, (h) => h.name === c))
				if (!Arr.every(at, Option.isSome)) {
					return ["a distinct column outside the heading"]
				}
				const tuples = Arr.map(n.rows, (row) =>
					Arr.map(at, (i) => {
						const literal = Option.isSome(i) ? row[i.value] : undefined
						return literal === undefined ? "" : nativeEqualityKey(literal)
					})
				)
				const texts = Arr.map(tuples, (t) => jsonText(t))
				return new Set(texts).size === texts.length && within(heading, d.to)
					? []
					: ["columns whose value tuples repeat"]
			}
			case "produced": {
				if (n.kind !== "Produce" || !within(r.input.key, n.carried)) {
					return ["not a carried key of the produce's input"]
				}
				const from = n.producer === "rangeIntersection" ? r.input.key : [...r.input.key, n.out]
				return sameSet(d.from, from)
					? [...checked.proof(r.input, n.input)]
					: ["not the carried key and its range"]
			}
			case "numbered":
				return n.kind === "Window" &&
					n.fn === "rowNumber" &&
					sameSet(d.from, [...n.partition, n.out]) &&
					within(heading, d.to)
					? []
					: ["not a row number with its partition determining the row"]
			case "marked":
				return n.kind === "MarkJoin" &&
					sameSet(d.from, conditionColumns(n.on, n.left.id)) &&
					sameSet(d.to, [n.mark])
					? []
					: ["not a mark join's tested left columns determining its mark"]
			case "ranked": {
				if (n.kind !== "Window") {
					return ["a window value outside a window"]
				}
				return sameSet(d.from, this.#heading(n.input)) && sameSet(d.to, [n.out])
					? []
					: ["not the input row determining the window's value"]
			}
			case "agreed": {
				const [column] = d.to
				if (n.kind !== "Union" || d.from.length > 0 || d.to.length !== 1 || column === undefined) {
					return ["a column every arm fixes, outside a union"]
				}
				const arms = armsOf(n)
				if (arms.length !== r.arms.length) {
					return ["one derivation per arm"]
				}
				const values = Arr.map(r.arms, (a, i) => {
					const arm = arms[i]
					return arm !== undefined && a.from.length === 0 ? this.#value(a, arm, column) : undefined
				})
				const [first] = values
				const agree =
					first !== undefined &&
					first.kind !== "opaque" &&
					Arr.every(values, (v) => v !== undefined && sameValue(v, first))
				return agree
					? Arr.flatMap(r.arms, (a, i) => {
							const arm = arms[i]
							return arm === undefined ? [`arm ${i}: no such arm`] : checked.implication(a, arm)
						})
					: ["arms that fix the column to different values"]
			}
			case "unionKey":
				return n.kind === "Union" &&
					r.proof.basis.kind === "union" &&
					sameSet(d.from, r.proof.key) &&
					within(d.to, heading)
					? [...checked.proof(r.proof, n)]
					: ["not a union key determining the union's row"]
			case "separated": {
				if (n.kind !== "Union") {
					return ["what every arm derives, outside a union"]
				}
				const arms = armsOf(n)
				if (arms.length !== r.arms.length) {
					return ["one derivation per arm"]
				}
				return [
					...Arr.flatMap(r.arms, (a, i) => {
						const arm = arms[i]
						return arm !== undefined && sameSet(a.from, d.from) && within(d.to, this.#derived(a))
							? checked.implication(a, arm)
							: [`arm ${i}'s derivation does not derive it from its determinants`]
					}),
					...(within(d.from, heading) && within(d.to, heading)
						? []
						: ["not columns of the union's heading"]),
					...this.#apart(arms, r.separations, d.from, checked)
				]
			}
		}
	}

	/**
	 * The faults of `separations` telling every two of `arms` apart on a column of `columns`: each fixing it, by its own
	 * derivation from nothing, to a literal, the two different.
	 */
	#apart(
		arms: ReadonlyArray<RelNode>,
		separations: ReadonlyArray<Separation>,
		columns: ReadonlyArray<FieldName>,
		checked: Checked
	): ReadonlyArray<string> {
		const faults: Array<string> = []
		for (let i = 0; i < arms.length; i++) {
			for (let j = i + 1; j < arms.length; j++) {
				const s = Option.getOrUndefined(
					Arr.findFirst(separations, (x) => x.arms[0] === i && x.arms[1] === j)
				)
				const ai = arms[i]
				const aj = arms[j]
				if (s?.kind === "absent") {
					if (ai === undefined || aj === undefined) {
						faults.push(`arms ${i} and ${j}: no such arms`)
						continue
					}
					appendAll(faults, absentFaults(s, s.drawing === 0 ? [ai, aj] : [aj, ai], columns))
					continue
				}
				if (s?.kind === "keyed") {
					if (ai === undefined || aj === undefined) {
						faults.push(`arms ${i} and ${j}: no such arms`)
						continue
					}
					appendAll(faults, keyedFaults(s, [ai, aj], columns))
					continue
				}
				if (s === undefined || !columns.includes(s.column)) {
					faults.push(`arms ${i} and ${j} told apart on no column of its own`)
					continue
				}
				const [fi, fj] = s.fixed
				if (ai === undefined || aj === undefined) {
					faults.push(`arms ${i} and ${j}: no such arms`)
					continue
				}
				appendAll(faults, [...checked.implication(fi, ai), ...checked.implication(fj, aj)])
				const vi = fi.from.length === 0 ? this.#value(fi, ai, s.column) : undefined
				const vj = fj.from.length === 0 ? this.#value(fj, aj, s.column) : undefined
				if (vi?.kind !== "literal" || vj?.kind !== "literal" || vi.key === vj.key) {
					faults.push(`arms ${i} and ${j} not told apart by differing literals on ${s.column}`)
				}
			}
		}
		return faults
	}

	#declared(
		n: RelNode,
		d: Dependency,
		r: Extract<Rule, { readonly rule: "declared" }>
	): ReadonlyArray<string> {
		const heading = this.#heading(n)
		if (!within(heading, d.to)) {
			return ["a declared key determining less than the row"]
		}
		const premisesAre = (
			expected: ReadonlyArray<Premise>,
			context: EvidenceContext
		): ReadonlyArray<string> =>
			r.context === context &&
			r.premises.length === expected.length &&
			Arr.every(expected, (p, i) => {
				const q = r.premises[i]
				return q !== undefined && samePremise(p, q)
			})
				? []
				: ["premises other than the key's"]
		if (n.kind === "Base" && n.relationKind === "relation") {
			const keys = [n.primaryKey, ...n.keys]
			const at = Arr.findFirstIndex(keys, (k) => sameSet(k, d.from))
			const key = Option.isNone(at) ? undefined : keys[at.value]
			return key === undefined || Option.isNone(at)
				? ["not a declared key of the relation"]
				: premisesAre([keyPremise(n.relation, key, at.value === 0)], "immediate")
		}
		if (n.kind === "Base") {
			const view = Option.getOrUndefined(
				Arr.findFirst(this.#env.keyedViews ? n.view : [], (k) => sameSet(k.fields, d.from))
			)
			return view === undefined
				? ["not a key of the view"]
				: premisesAre(view.premises, view.context)
		}
		if (n.kind === "Delta") {
			const keys = deltaRowKeys(n.rows)
			const at = Arr.findFirstIndex(keys, (k) => sameSet(k, d.from))
			const key = Option.isNone(at) ? undefined : keys[at.value]
			return key === undefined || Option.isNone(at)
				? ["not a key of the delta's relation"]
				: premisesAre([keyPremise(n.relation, key, at.value === 0)], "immediate")
		}
		return [`a declared key on a ${n.kind}`]
	}

	/**
	 * A generated field's dependency: at a Base over a stored relation, one of the generated fields stamped on it, from
	 * exactly the fields its generation reads (ir/keys.ts GeneratedRead).
	 */
	#generated(n: RelNode, d: Dependency): ReadonlyArray<string> {
		const stamped = n.kind === "Base" && n.relationKind === "relation" ? n.generated : []
		return Arr.some(
			stamped,
			(g) =>
				sameSet(g.reads, d.from) &&
				sameSet([g.field], d.to) &&
				d.rule.rule === "generated" &&
				jsonText(g.source) === jsonText(d.rule.source)
		)
			? []
			: [
					"not a generated field of the relation from what its generation reads, on what holds it to them"
				]
	}

	#fixed(
		n: RelNode,
		column: FieldName,
		w: Extract<Rule, { readonly rule: "fixed" }>["witness"]
	): ReadonlyArray<string> {
		switch (w.kind) {
			case "equalValues": {
				const conjunct = this.#conjunct(n, w.expr)
				if (n.kind !== "Filter" || conjunct === undefined) {
					return ["no conjunct of the filter"]
				}
				const sides = this.#equality(conjunct)
				const input = new Set([n.input.id])
				return sides !== undefined &&
					column === equalValuesAttribute(w.expr) &&
					!this.#reads(sides[0], input) &&
					!this.#reads(sides[1], input)
					? []
					: ["no conjunct's value attribute equating two values fixed per evaluation"]
			}
			case "conjunct": {
				const conjunct = this.#conjunct(n, w.expr)
				if (n.kind !== "Filter" || conjunct === undefined) {
					return ["no conjunct of the filter"]
				}
				const sides = this.#equality(conjunct)
				const input = new Set([n.input.id])
				const holds =
					sides !== undefined &&
					((this.#columnOf(sides[0], n.input.id) === column && !this.#reads(sides[1], input)) ||
						(this.#columnOf(sides[1], n.input.id) === column && !this.#reads(sides[0], input)))
				return holds ? [] : ["no equality of the column with a value fixed per evaluation"]
			}
			case "closedValue": {
				if (n.kind !== "Closed" || n.rows.length === 0) {
					return ["no closed relation with facts"]
				}
				const at = Arr.findFirstIndex(n.heading, (h) => h.name === column)
				if (Option.isNone(at)) {
					return ["a fixed column outside the heading"]
				}
				const i = at.value
				const values = new Set(
					Arr.map(n.rows, (row) => {
						const literal = row[i]
						return literal === undefined ? "" : nativeEqualityKey(literal)
					})
				)
				return values.size === 1 ? [] : ["a column of several values"]
			}
			case "correlation": {
				const c = correlationOf(n)[w.index]
				return (n.kind === "Take" || n.kind === "Group") &&
					c?.column === column &&
					!this.#reads(c.expr, new Set([n.input.id]))
					? []
					: ["no correlation fixing the column"]
			}
			case "attachCorrelation": {
				const attach = this.#node(w.attach)
				const pair = attach?.kind === "Attach" ? attach.correlation[w.index] : undefined
				return attach?.kind === "Attach" && attach.child.id === n.id && pair?.child === column
					? []
					: ["no attachment correlation of the child column"]
			}
		}
	}

	#equal(
		n: RelNode,
		a: FieldName,
		b: FieldName,
		w: Extract<Rule, { readonly rule: "equal" }>["witness"],
		checked: Checked
	): ReadonlyArray<string> {
		switch (w.kind) {
			case "conjunct": {
				const conjunct = this.#conjunct(n, w.expr)
				if (n.kind !== "Filter" || conjunct === undefined) {
					return ["no conjunct of the filter"]
				}
				const sides = this.#equality(conjunct)
				const cols = sides === undefined ? [] : Arr.map(sides, (s) => this.#columnOf(s, n.input.id))
				return sameSet(
					[a, b],
					Arr.flatMap(cols, (c) => (c === undefined ? [] : [c]))
				)
					? []
					: ["no equality of the two columns"]
			}
			case "regionEquality": {
				const e = n.kind === "MatchRegion" ? n.equalities[w.index] : undefined
				return n.kind === "MatchRegion" && e !== undefined && sameSet([a, b], [e.a.name, e.b.name])
					? []
					: ["no equality of the two variables"]
			}
			case "sharedColumn": {
				const o =
					n.kind === "MatchRegion"
						? Option.getOrUndefined(Arr.findFirst(n.occurrences, (x) => x.id === w.occurrence))
						: undefined
				const vars =
					n.kind === "MatchRegion" && o !== undefined
						? Arr.map(
								Arr.filter(o.bindings, (x) => x.column === w.column),
								(x) => x.var.name
							)
						: []
				return vars.includes(a) && vars.includes(b) ? [] : ["no column bound to both variables"]
			}
			case "viewMember": {
				const members =
					n.kind === "Base" && n.relationKind !== "relation"
						? Arr.flatMap(this.#env.keyedViews ? n.view : [], (k) => k.members)
						: []
				return Arr.some(members, (m) => sameSet([m.of, m.column], [a, b]))
					? []
					: ["no key column of the view and a member of its class"]
			}
			case "correlatedCopy": {
				if (n.kind !== "MatchRegion") {
					return ["a correlated copy outside a region"]
				}
				const c = n.correlated[w.index]
				const e = c?.expr
				const copied =
					e?.kind === "column" ? this.#varFor(n, e.column.node, e.column.name) : undefined
				return c?.var.name === a && copied === b ? [] : ["no correlated variable copying the other"]
			}
			case "closedColumns": {
				if (n.kind !== "Closed") {
					return ["closed columns outside a closed relation"]
				}
				const at = (c: FieldName) => Arr.findFirstIndex(n.heading, (h) => h.name === c)
				const ia = at(a)
				const ib = at(b)
				if (Option.isNone(ia) || Option.isNone(ib)) {
					return ["a closed column outside the heading"]
				}
				const ta = defined(n.heading[ia.value], "a heading column").type
				const tb = defined(n.heading[ib.value], "a heading column").type
				const same = Arr.every(n.rows, (row) => {
					const x = row[ia.value]
					const y = row[ib.value]
					return x !== undefined && y !== undefined && nativeEqualityKey(x) === nativeEqualityKey(y)
				})
				return sameScalarType(ta, tb) && same
					? []
					: ["two closed columns some fact holds different values in, or of different types"]
			}
			case "lateralFixed": {
				if (n.kind !== "MatchRegion") {
					return ["a lateral source's fixed column outside a region"]
				}
				const o = Option.getOrUndefined(Arr.findFirst(n.occurrences, (x) => x.id === w.occurrence))
				const fixed = w.fixed
				if (o === undefined || fixed.from.length > 0) {
					return ["no derivation from nothing at the occurrence's source"]
				}
				const bound = Arr.map(
					Arr.filter(o.bindings, (x) => x.column === w.column),
					(x) => x.var.name
				)
				const value = this.#value(fixed, o.source, w.column)
				const other =
					value?.kind === "outer" ? this.#varFor(n, value.node, value.column) : undefined
				const holds =
					other !== undefined &&
					((bound.includes(a) && other === b) || (bound.includes(b) && other === a))
				return holds
					? [...checked.implication(fixed, o.source)]
					: ["no variable bound to a source column fixed to the other variable's region column"]
			}
			case "fixedAlike": {
				const [x, y] = w.fixed
				if (x.from.length > 0 || y.from.length > 0) {
					return ["no derivation from nothing of either column"]
				}
				const vx = this.#value(x, n, a)
				const vy = this.#value(y, n, b)
				return vx !== undefined && vy !== undefined && sameValue(vx, vy)
					? [...checked.implication(x, n), ...checked.implication(y, n)]
					: ["no value both columns are fixed to"]
			}
			case "sameValue": {
				const expr = (c: FieldName) =>
					n.kind === "ProjectSet"
						? Option.getOrUndefined(Arr.findFirst(n.out, (o) => o.name === c))?.expr
						: undefined
				const x = expr(a)
				const y = expr(b)
				return x !== undefined && y !== undefined && sameExprValue(x, y)
					? []
					: ["no two outputs of the projection computing one value"]
			}
			case "arms": {
				if (n.kind !== "Union") {
					return ["columns equal in every arm, outside a union"]
				}
				const arms = armsOf(n)
				if (arms.length !== w.arms.length) {
					return ["one derivation per arm"]
				}
				return Arr.flatMap(w.arms, (arm, i) => {
					const held = arms[i]
					if (held === undefined) {
						return [`arm ${i}: no such arm`]
					}
					if (arm.kind === "chain") {
						return [
							...checked.implication(arm.derivation, held),
							...this.#equalChain(arm.derivation, held, a, b)
						]
					}
					const [fa, fb] = arm.fixed
					const va = fa.from.length === 0 ? this.#value(fa, held, a) : undefined
					const vb = fb.from.length === 0 ? this.#value(fb, held, b) : undefined
					return [
						...checked.implication(fa, held),
						...checked.implication(fb, held),
						...(va?.kind === "literal" && vb?.kind === "literal" && va.key === vb.key
							? []
							: [`arm ${i}: ${a} and ${b} not fixed alike to one literal`])
					]
				})
			}
		}
	}

	/**
	 * The faults of `i` as a derivation that `b` equals `a` in every row of its node, by equalities alone: from `a`, one
	 * column to the next, each step an equal dependency, two outputs of a projection copying one input column or columns
	 * its input derivation makes equal, a kept input's columns its derivation makes equal, or two key columns of a group
	 * its input derivation makes equal, every group's key values one input row's, ending at `b`. That one
	 * column determines another is no equality: two arms of a union may each determine b from a, differently.
	 */
	#equalChain(i: Implication, n: RelNode, a: FieldName, b: FieldName): ReadonlyArray<string> {
		if (!sameSet(i.from, [a])) {
			return [`${n.id}: an equality from other than ${a}`]
		}
		let at = a
		for (const step of i.steps) {
			const [from] = step.from
			const [to] = step.to
			if (step.from.length !== 1 || step.to.length !== 1 || from !== at || to === undefined) {
				return [`${n.id}: an equality step from other than ${at} alone to one column`]
			}
			const faults = this.#equalChainStep(n, step.rule, from, to)
			if (faults.length > 0) {
				return faults
			}
			at = to
		}
		return at === b ? [] : [`${n.id}: an equality reaching ${at}, not ${b}`]
	}

	/** The faults of one step of an equality at node `n`, from `x` to `y`, beside its rule's own. */
	#equalChainStep(n: RelNode, r: Rule, x: FieldName, y: FieldName): ReadonlyArray<string> {
		switch (r.rule) {
			case "equal":
				return []
			case "projection": {
				if (n.kind !== "ProjectSet") {
					return ["a projection step outside a projection"]
				}
				const copyOf = (o: FieldName): FieldName | undefined => {
					const out = Option.getOrUndefined(Arr.findFirst(n.out, (p) => p.name === o))
					return out === undefined ? undefined : this.#columnOf(out.expr, n.input.id)
				}
				const cx = copyOf(x)
				const cy = copyOf(y)
				if (cx === undefined || cy === undefined) {
					const vx = this.#namedValue(n, x)
					return (vx !== undefined && vx === this.#namedValue(n, y)) || this.#oneExpression(n, x, y)
						? []
						: [
								"an equality through an output copying no input column and holding no parameter or outer column the other holds"
							]
				}
				return cx === cy ? [] : this.#equalChain(r.input, n.input, cx, cy)
			}
			case "kept":
			case "intersected": {
				const held = this.#carriedAt(n, r.rule)
				return held === undefined
					? [`a ${r.rule} step at a node that keeps no such input's rows`]
					: this.#equalChain(r.input, held, x, y)
			}
			case "paired": {
				if (n.kind !== "SemiJoin") {
					return ["a paired equality outside a semi-join"]
				}
				const pairs = pairsOf(n.on, n.left.id, n.right.id)
				const [rx] = r.input.from
				const held =
					rx !== undefined &&
					r.input.from.length === 1 &&
					Arr.some(pairs, (p) => p.left === x && p.right === rx) &&
					Arr.some(
						pairs,
						(p) => p.left === y && this.#equalChain(r.input, n.right, rx, p.right).length === 0
					)
				return held
					? []
					: ["an equality through pairs of right columns the right makes equal by no chain"]
			}
			case "grouped":
				return (n.kind === "Group" || n.kind === "OrderedSetAggregate") &&
					n.keys.includes(x) &&
					n.keys.includes(y)
					? this.#equalChain(r.input, n.input, x, y)
					: ["an equality through a group's columns outside its key"]
			case "declared":
			case "contained":
			case "viewAlternative":
			case "fixed":
			case "correlated":
			case "match":
			case "generated":
			case "group":
			case "atMostOne":
			case "distinct":
			case "produced":
			case "ranked":
			case "marked":
			case "numbered":
			case "agreed":
			case "unionKey":
			case "separated":
				return [`a ${r.rule} step, which is no equality`]
		}
	}

	#match(
		n: RelNode,
		d: Dependency,
		occurrence: OccurrenceId,
		source: Implication,
		checked: Checked
	): ReadonlyArray<string> {
		if (n.kind !== "MatchRegion") {
			return ["a match outside a region"]
		}
		const o = Option.getOrUndefined(Arr.findFirst(n.occurrences, (x) => x.id === occurrence))
		if (o === undefined) {
			return ["no such occurrence over the derivation's source"]
		}
		const faults: Array<string> = [...checked.implication(source, o.source)]
		const from = new Set(d.from)
		for (const c of source.from) {
			const bound =
				Arr.some(o.bindings, (b) => b.column === c && from.has(b.var.name)) ||
				from.has(hiddenAttribute(o.id, c))
			const constant = Option.getOrUndefined(Arr.findFirst(o.constants, (k) => k.column === c))
			const reads = constant === undefined ? undefined : this.#regionVars(n, constant.expr)
			if (!bound && (reads === undefined || !within(reads, from))) {
				faults.push(
					`source attribute ${c} neither bound to a determinant, hidden among them, nor fixed by a constant reading only them`
				)
			}
		}
		const locals = new Set<NodeId>([n.id, ...Arr.map(n.occurrences, (x) => x.source.id)])
		for (const [node, columns] of this.#scopes.of(o.source).outer) {
			if (!locals.has(node)) {
				continue
			}
			for (const column of columns) {
				const v = this.#varFor(n, node, column)
				if (v === undefined || !from.has(v)) {
					faults.push(`a lateral source reading ${column} of ${node}, which no determinant is`)
				}
			}
		}
		const reached = this.#derived(source)
		const hidden = new Set(
			Arr.flatMap([...reached], (c) => {
				const h = hiddenAttribute(o.id, c)
				return this.#hidden(n).includes(h) ? [h] : []
			})
		)
		for (const v of d.to) {
			if (
				!hidden.has(v) &&
				!Arr.some(o.bindings, (b) => b.var.name === v && reached.has(b.column))
			) {
				faults.push(`${v} neither bound to nor hiding an attribute the source derivation reaches`)
			}
		}
		return faults
	}

	#projection(
		n: RelNode,
		d: Dependency,
		input: Implication,
		checked: Checked
	): ReadonlyArray<string> {
		if (n.kind !== "ProjectSet") {
			return ["a projection over another node"]
		}
		const copyOf = (o: FieldName): FieldName | undefined => {
			const out = Option.getOrUndefined(Arr.findFirst(n.out, (x) => x.name === o))
			return out === undefined ? undefined : this.#columnOf(out.expr, n.input.id)
		}
		const copied = new Set(
			Arr.flatMap(n.out, (o) => {
				const c = this.#columnOf(o.expr, n.input.id)
				return c === undefined ? [] : [c]
			})
		)
		/** Each hidden attribute here, with the input attribute it is. */
		const hiddenFrom = new Map(
			Arr.flatMap(this.#attributes(n.input), (a) =>
				copied.has(a) ? [] : [[isHidden(a) ? a : hiddenAttribute(n.input.id, a), a] as const]
			)
		)
		const copies = Arr.flatMap(d.from, (o) => {
			const c = copyOf(o) ?? hiddenFrom.get(o)
			return c === undefined ? [] : [c]
		})
		const faults: Array<string> = [...checked.implication(input, n.input)]
		if (!within(input.from, copies)) {
			faults.push("an input derivation from attributes no determinant copies or hides")
		}
		const reached = this.#derived(input)
		const readsIn = (root: ScalarExpr): ReadonlyArray<FieldName> => {
			const out = new Set<FieldName>()
			const stack = [root]
			for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
				if (e.kind === "column" && e.column.node === n.input.id) {
					out.add(e.column.name)
				}
				appendAll(stack, e.args)
			}
			return [...out]
		}
		for (const o of d.to) {
			const hides = hiddenFrom.get(o)
			if (hides !== undefined) {
				if (!reached.has(hides)) {
					faults.push(`hidden ${o} of an attribute the input derivation does not reach`)
				}
				continue
			}
			const out = Option.getOrUndefined(Arr.findFirst(n.out, (x) => x.name === o))
			if (out === undefined) {
				faults.push(`no output ${o}`)
				continue
			}
			const copied = copyOf(o)
			const needs = copied === undefined ? readsIn(out.expr) : [copied]
			if (!within(needs, reached)) {
				faults.push(`output ${o} reads columns the input derivation does not reach`)
			}
		}
		return faults
	}

	#atMostOne(n: RelNode, w: Extract<Rule, { readonly rule: "atMostOne" }>["witness"]): boolean {
		switch (w.kind) {
			case "context":
				return n.kind === "Context"
			case "row":
				return n.kind === "InputSet" && n.input.kind === "row"
			case "singleFact":
				return n.kind === "Closed" && n.rows.length <= 1
			case "partialSplit":
				return n.kind === "Call" && callNumbering(n.function).kind === "one"
			case "takeOne":
				return n.kind === "Take" && n.bound.kind === "literal" && n.bound.k === 1n
			case "nearestOne":
				return n.kind === "ApproximateNearest" && n.take.kind === "literal" && n.take.k === 1n
			case "falseConjunct": {
				const e = this.#conjunct(n, w.expr)
				return e?.kind === "literal" && e.value.kind === "bool" && !e.value.value
			}
		}
	}

	/**
	 * The value a column fixed by `i` (a derivation from nothing) holds: the value the first of its steps that names one
	 * fixes it to, opaque where none does. A step holds for every row, so any step naming the column's value names the
	 * value it holds, and the first is the one the analysis reached it by. Each is a value of `i`'s node (Value): a step
	 * that carries an input's column reads the input's value again at the node, where a column the node binds is opaque,
	 * as the analysis names none by it.
	 */
	#value(i: Implication, n: RelNode, column: FieldName): Value | undefined {
		return this.#derived(i).has(column) ? this.#valueAmong(i, n, i.steps, column) : undefined
	}

	/**
	 * The value `column` holds by the first of `steps`, a prefix of `i`'s (held at `n`), that names one; opaque where none
	 * does.
	 */
	#valueAmong(
		i: Implication,
		n: RelNode,
		steps: ReadonlyArray<Dependency>,
		column: FieldName
	): Value {
		for (const [at, step] of steps.entries()) {
			if (!step.to.includes(column)) {
				continue
			}
			const value = this.#stepValue(i, n, steps.slice(0, at), step, column)
			if (value.kind !== "opaque") {
				return value
			}
		}
		return { kind: "opaque" }
	}

	/** The value `step` of `i`, after the steps `before`, fixes `column` of node `n` to. */
	#stepValue(
		i: Implication,
		n: RelNode,
		before: ReadonlyArray<Dependency>,
		step: Dependency,
		column: FieldName
	): Value {
		const r = step.rule
		switch (r.rule) {
			case "fixed":
				return this.#witnessValue(n, r.witness, column)
			case "correlated": {
				const c = n.kind === "MatchRegion" ? n.correlated[r.index] : undefined
				return c === undefined ? { kind: "opaque" } : this.#classify(n, c.expr)
			}
			case "equal": {
				const [from] = step.from
				return from === undefined ? { kind: "opaque" } : this.#valueAmong(i, n, before, from)
			}
			case "match": {
				if (n.kind !== "MatchRegion") {
					return { kind: "opaque" }
				}
				const o = Option.getOrUndefined(Arr.findFirst(n.occurrences, (x) => x.id === r.occurrence))
				/** The source column the variable is bound to, or the one the occurrence's hidden attribute names. */
				const sourceColumn =
					o === undefined
						? undefined
						: (Option.getOrUndefined(Arr.findFirst(o.bindings, (x) => x.var.name === column))
								?.column ?? hiddenNamed(o.id, o.source, column))
				if (o === undefined || sourceColumn === undefined) {
					return { kind: "opaque" }
				}
				const constant = Option.getOrUndefined(
					Arr.findFirst(o.constants, (k) => k.column === sourceColumn)
				)
				return constant !== undefined
					? this.#classify(n, constant.expr)
					: this.#carried(n, r.source, o.source, sourceColumn)
			}
			case "projection": {
				if (n.kind !== "ProjectSet") {
					return { kind: "opaque" }
				}
				const out = Option.getOrUndefined(Arr.findFirst(n.out, (x) => x.name === column))
				const copied = out === undefined ? undefined : this.#columnOf(out.expr, n.input.id)
				return out === undefined
					? this.#carried(n, r.input, n.input, hiddenNamed(n.input.id, n.input, column) ?? column)
					: copied === undefined
						? this.#classify(n, out.expr)
						: this.#carried(n, r.input, n.input, copied)
			}
			case "kept":
			case "intersected":
			case "grouped": {
				const input = this.#carriedAt(n, r.rule)
				const hidden = input === undefined ? undefined : hiddenNamed(input.id, input, column)
				/** A fold of no keys has a row over an empty input, which holds no value of an input column. */
				const unkeyed =
					(n.kind === "Group" || n.kind === "OrderedSetAggregate") && n.keys.length === 0
				return hidden !== undefined && r.rule === "grouped" && unkeyed
					? { kind: "opaque" }
					: this.#carried(n, r.input, input, hidden ?? column)
			}
			case "paired": {
				const derived = this.#derived(r.input)
				const pair =
					n.kind === "SemiJoin"
						? Option.getOrUndefined(
								Arr.findFirst(
									pairsOf(n.on, n.left.id, n.right.id),
									(p) => p.left === column && derived.has(p.right)
								)
							)
						: undefined
				return n.kind !== "SemiJoin" || pair === undefined
					? { kind: "opaque" }
					: this.#carried(n, r.input, n.right, pair.right)
			}
			case "agreed": {
				const [first] = r.arms
				return this.#carried(n, first, n.kind === "Union" ? armsOf(n)[0] : undefined, column)
			}
			case "declared":
			case "contained":
			case "viewAlternative":
			case "generated":
			case "group":
			case "atMostOne":
			case "distinct":
			case "produced":
			case "ranked":
			case "marked":
			case "numbered":
			case "unionKey":
			case "separated":
				return { kind: "opaque" }
		}
	}

	/** The value a witness fixes `column` of node `n` to. */
	#witnessValue(
		n: RelNode,
		w: Extract<Rule, { readonly rule: "fixed" }>["witness"],
		column: FieldName
	): Value {
		switch (w.kind) {
			case "equalValues": {
				const conjunct = this.#conjunct(n, w.expr)
				const side = conjunct === undefined ? undefined : this.#equality(conjunct)?.[w.operand]
				return side === undefined ? { kind: "opaque" } : this.#classify(n, side)
			}
			case "conjunct": {
				const conjunct = this.#conjunct(n, w.expr)
				const sides = conjunct === undefined ? undefined : this.#equality(conjunct)
				const input = n.kind === "Filter" ? n.input.id : n.id
				const other =
					sides === undefined
						? undefined
						: Option.getOrUndefined(
								Arr.findFirst(sides, (s) => this.#columnOf(s, input) !== column)
							)
				return other === undefined ? { kind: "opaque" } : this.#classify(n, other)
			}
			case "closedValue": {
				if (n.kind !== "Closed") {
					return { kind: "opaque" }
				}
				const at = Arr.findFirstIndex(n.heading, (h) => h.name === column)
				const literal = Option.isNone(at) ? undefined : n.rows[0]?.[at.value]
				return literal === undefined
					? { kind: "opaque" }
					: { kind: "literal", key: nativeEqualityKey(literal) }
			}
			case "correlation": {
				const c = correlationOf(n)[w.index]
				return c === undefined ? { kind: "opaque" } : this.#classify(n, c.expr)
			}
			case "attachCorrelation": {
				const attach = this.#node(w.attach)
				const pair = attach?.kind === "Attach" ? attach.correlation[w.index] : undefined
				return attach?.kind === "Attach" && pair !== undefined
					? { kind: "outer", node: attach.parent.id, column: pair.parent }
					: { kind: "opaque" }
			}
		}
	}

	/** The premises and contexts a proof's derivation rests on. */
	#grounds(p: KeyProof): {
		readonly premises: ReadonlyArray<Premise>
		readonly contexts: ReadonlyArray<EvidenceContext>
	} {
		const premises: Array<Premise> = []
		const contexts: Array<EvidenceContext> = []
		const seen = new Set<object>()
		const addPremise = (q: Premise) => {
			if (!Arr.some(premises, (x) => samePremise(x, q))) {
				premises.push(q)
			}
		}
		const fromProof = (k: KeyProof) => {
			Arr.forEach(k.premises, addPremise)
			contexts.push(k.context)
		}
		const fromImplication = (i: Implication): void => {
			if (seen.has(i)) {
				return
			}
			seen.add(i)
			for (const s of i.steps) {
				const r = s.rule
				switch (r.rule) {
					case "declared":
					case "contained":
					case "viewAlternative":
						Arr.forEach(r.premises, addPremise)
						contexts.push(r.context)
						break
					case "distinct":
						contexts.push("queryLocal")
						break
					case "atMostOne":
						if (
							r.witness.kind === "context" ||
							r.witness.kind === "row" ||
							r.witness.kind === "singleFact"
						) {
							contexts.push("queryLocal")
						}
						break
					case "fixed":
						if (r.witness.kind === "closedValue") {
							contexts.push("queryLocal")
						}
						break
					case "match":
						fromImplication(r.source)
						break
					case "projection":
					case "grouped":
					case "kept":
					case "intersected":
					case "paired":
						fromImplication(r.input)
						break
					case "produced":
						fromProof(r.input)
						break
					case "agreed":
						Arr.forEach(r.arms, fromImplication)
						break
					case "unionKey":
						fromProof(r.proof)
						break
					case "separated":
						Arr.forEach(r.arms, fromImplication)
						for (const s of r.separations) {
							Arr.forEach(s.fixed, fromImplication)
						}
						break
					case "equal":
						if (r.witness.kind === "arms") {
							Arr.forEach(Arr.flatMap(r.witness.arms, armEqualityParts), fromImplication)
						}
						if (r.witness.kind === "lateralFixed") {
							fromImplication(r.witness.fixed)
						}
						if (r.witness.kind === "fixedAlike") {
							Arr.forEach(r.witness.fixed, fromImplication)
						}
						if (r.witness.kind === "closedColumns") {
							contexts.push("queryLocal")
						}
						break
					case "generated":
						if (r.source.kind === "keyGeneration") {
							addPremise({ kind: "law", law: r.source.law })
							contexts.push("immediate")
						}
						break
					case "correlated":
					case "group":
					case "ranked":
					case "marked":
					case "numbered":
						break
				}
			}
		}
		Arr.forEach(p.members, (m) => fromImplication(m.determines))
		Arr.forEach(p.factors, (f) => Arr.forEach(f.alternatives, (a) => fromImplication(a.determines)))
		switch (p.basis.kind) {
			case "rows":
				fromImplication(p.basis.implication)
				break
			case "union":
				Arr.forEach(p.basis.arms, fromProof)
				for (const s of p.basis.separations) {
					switch (s.kind) {
						case "literal":
							fromImplication(s.fixed[0])
							fromImplication(s.fixed[1])
							break
						case "keyed":
							addPremise(s.premise)
							contexts.push("immediate")
							break
						case "absent":
							break
					}
				}
				break
			case "within":
				fromImplication(p.basis.implication)
				fromProof(p.basis.inner)
				break
		}
		return { premises, contexts }
	}
}

/**
 * The faults of an absent separation `s` of the arms `drawer` and `excluder` (ir/keys.ts AbsentSeparation) on a key of
 * `columns`, the kernel's own reading of the arms' nodes: its columns among them; the drawer's rows reading each column
 * from one row of the source, at its field (`drawnFrom`); and the excluder's rows those an anti-join kept of a read of
 * every row of the source, at fields its columns name (`excludedAt`).
 */
const absentFaults = (
	s: AbsentSeparation,
	[drawer, excluder]: readonly [RelNode, RelNode],
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<string> => {
	const named = Arr.map(s.at, (e) => e.column)
	const at = new Map(Arr.map(s.at, (e) => [e.column, e.fields] as const))
	const named_ = Arr.join(named, ", ")
	return [
		...(Arr.every(named, (c) => columns.includes(c)) && at.size === named.length
			? []
			: [`arms ${s.arms[0]} and ${s.arms[1]} told apart on columns not all its own, each once`]),
		...(drawnFrom(drawer, s.source, at)
			? []
			: [`arm ${s.arms[s.drawing]} draws [${named_}] from no one row of ${sourceText(s.source)}`]),
		...(excludedAt(excluder, s.source, at)
			? []
			: [
					`arm ${s.arms[1 - s.drawing]} is no anti-join's of all of ${sourceText(s.source)} at [${named_}]`
				])
	]
}

/**
 * The faults of a keyed separation `s` of two arms (ir/keys.ts KeyedSeparation) on a key of `columns`, the kernel's own
 * reading of the arms' nodes: its columns among them, its fields exactly a declared key of its ordinary relation; and
 * each arm reading every column from one scan of the relation at its field (`drawnScans`), the two scans fixing its
 * field to literals that differ.
 */
const keyedFaults = (
	s: KeyedSeparation,
	[a, b]: readonly [RelNode, RelNode],
	columns: ReadonlyArray<string>
): ReadonlyArray<string> => {
	const at = new Map(Arr.map(s.at, (e) => [e.column, [e.field]] as const))
	const fields = Arr.map(s.at, (e) => e.field)
	/** Whether the scan's relation declares the separation's fields its key, under the constraint its premise names. */
	const keyed = (scan: DrawnScan): boolean =>
		scan.base.relationKind === "relation" &&
		Arr.some(
			[scan.base.primaryKey, ...scan.base.keys],
			(k, i) =>
				k.length === fields.length &&
				Arr.every(k, (f) => fields.includes(f)) &&
				samePremise(s.premise, keyPremise(s.relation, k, i === 0))
		)
	const literalsOf = (n: RelNode): ReadonlyArray<string> =>
		Arr.flatMap(drawnScans(n, at), (scan) => {
			const l =
				scan.base.relation === s.relation && keyed(scan) ? scan.fixed.get(s.field) : undefined
			return l === undefined ? [] : [l]
		})
	const ours = literalsOf(a)
	const theirs = literalsOf(b)
	return [
		...(Arr.every(
			Arr.map(s.at, (e) => e.column),
			(c) => columns.includes(c)
		) && at.size === s.at.length
			? []
			: [`arms ${s.arms[0]} and ${s.arms[1]} told apart on columns not all its own, each once`]),
		...(Arr.some(ours, (x) => Arr.some(theirs, (y) => x !== y))
			? []
			: [
					`arms ${s.arms[0]} and ${s.arms[1]} read no row of ${s.relation} at its key [${Arr.join(fields, ", ")}] fixing ${s.field} to differing literals`
				])
	]
}

/** The constraint an ordinary relation's declared key is installed as: its primary key, or a unique constraint. */
const keyPremise = (relation: string, fields: KeySet, primary: boolean): Premise =>
	primary
		? {
				kind: "constraint",
				constraint: identifierOf(identity.primaryKey(relation)),
				constraintKind: "primaryKey"
			}
		: {
				kind: "constraint",
				constraint: identifierOf(identity.key(relation, fields)),
				constraintKind: "unique"
			}

/** A source as a fault names it: a relation, or a node. */
const sourceText = (source: RowSource): string =>
	source.kind === "stored" ? source.relation : `node ${source.node}`

/** A scan of an ordinary relation a node's rows read every column of an `at` from (`drawnScans`), its literal constants. */
interface DrawnScan {
	readonly base: NodeOf<"Base">
	/** Each field the scan fixes to a literal, by its equality key. */
	readonly fixed: ReadonlyMap<string, string>
}

/**
 * Whether every row of `node` holds, at each column of `at`, the value one row of `source` holds at each field `at` maps
 * it to, the same row for every column: a stored relation's row fixing every field the source fixes, to its literal
 * (`drawnScans`); a node's, a region's occurrence of that very node binding each column's variable at its field.
 */
const drawnFrom = (
	node: RelNode,
	source: RowSource,
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): boolean => {
	switch (source.kind) {
		case "stored":
			return Arr.some(
				drawnScans(node, at),
				(scan) =>
					scan.base.relation === source.relation &&
					Arr.every(source.fixed, (f) => scan.fixed.get(f.field) === nativeEqualityKey(f.literal))
			)
		case "node":
			return drawnOccurrence(node, at, (o) => o.source.id === source.node)
	}
}

/**
 * The scans of Bases every row of `node` reads each column of `at` from, the same scan for every column, at each field
 * `at` maps it to: a region's occurrence of a Base binding each column's variable at its field, or of a node that
 * itself reads them so at the columns bound; a Base read whole at the fields themselves; through the nodes keeping
 * some of their input's rows, a projection's copies and a group's keys; a difference's left, and either side of an
 * intersection, whose every row is a row of each; and a semi-join's right where its condition pairs every column with a
 * right column, its witnessing row the same at every pair.
 */
const drawnScans = (
	node: RelNode,
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): ReadonlyArray<DrawnScan> => {
	switch (node.kind) {
		case "Group":
			return Arr.every([...at.keys()], (c) => node.keys.includes(c))
				? drawnScans(node.input, at)
				: []
		case "ProjectSet": {
			const inner = copiedThrough(node, at)
			return inner === undefined ? [] : drawnScans(node.input, inner)
		}
		case "Filter":
		case "Step":
		case "Take":
			return drawnScans(node.input, at)
		case "SemiJoin": {
			const pairs = pairsOf(node.on, node.left.id, node.right.id)
			const right = new Map<FieldName, ReadonlyArray<FieldName>>()
			for (const [column, fields] of at) {
				for (const pair of Arr.filter(pairs, (p) => p.left === column)) {
					right.set(pair.right, fields)
				}
			}
			const paired = Arr.every([...at.keys()], (c) => Arr.some(pairs, (p) => p.left === c))
			return [...drawnScans(node.left, at), ...(paired ? drawnScans(node.right, right) : [])]
		}
		case "AntiJoin":
		case "Difference":
			return drawnScans(node.left, at)
		case "MarkJoin":
			return at.has(node.mark) ? [] : drawnScans(node.left, at)
		case "Intersect":
			return [...drawnScans(node.left, at), ...drawnScans(node.right, at)]
		case "MatchRegion":
			return Arr.flatMap(node.occurrences, (o): ReadonlyArray<DrawnScan> => {
				if (o.source.kind !== "Base") {
					const bound = boundThrough(o, at)
					return bound === undefined ? [] : drawnScans(o.source, bound)
				}
				return bindsAt(o, at)
					? [
							{
								base: o.source,
								fixed: new Map(
									Arr.flatMap(o.constants, (c) =>
										c.expr.kind === "literal"
											? [[c.column, nativeEqualityKey(c.expr.value)] as const]
											: []
									)
								)
							}
						]
					: []
			})
		case "Base":
			return Arr.every([...at], ([column, fields]) =>
				Arr.every(fields, (field) => column === field)
			)
				? [{ base: node, fixed: new Map() }]
				: []
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Union":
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

/**
 * `at` read at the occurrence `o`'s source: each source column a variable of a column of `at` is bound at, with the
 * fields that column is read at; none where a column is bound at no source column.
 */
const boundThrough = (
	o: NodeOf<"MatchRegion">["occurrences"][number],
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): ReadonlyMap<FieldName, ReadonlyArray<FieldName>> | undefined => {
	const inner = new Map<FieldName, Array<FieldName>>()
	for (const [column, fields] of at) {
		const sources = Arr.filter(o.bindings, (b) => b.var.name === column)
		if (sources.length === 0) {
			return undefined
		}
		for (const b of sources) {
			const held = inner.getOrInsertComputed(b.column, () => [])
			for (const f of fields) {
				if (!held.includes(f)) {
					held.push(f)
				}
			}
		}
	}
	return inner
}

/** Whether `o` binds each column's variable of `at` at every field `at` maps the column to. */
const bindsAt = (
	o: NodeOf<"MatchRegion">["occurrences"][number],
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): boolean =>
	Arr.every([...at], ([column, fields]) =>
		Arr.every(fields, (field) =>
			Arr.some(o.bindings, (b) => b.column === field && b.var.name === column)
		)
	)

/**
 * Whether every row of `node` reads each column of `at` from one occurrence `accepts` holds of, binding the column's
 * variable at each field `at` maps it to, through the nodes keeping some of their input's rows, a projection's copies
 * and a group's keys.
 */
const drawnOccurrence = (
	node: RelNode,
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>,
	accepts: (o: NodeOf<"MatchRegion">["occurrences"][number]) => boolean
): boolean => {
	switch (node.kind) {
		case "Group":
			return (
				Arr.every([...at.keys()], (c) => node.keys.includes(c)) &&
				drawnOccurrence(node.input, at, accepts)
			)
		case "ProjectSet": {
			const inner = copiedThrough(node, at)
			return inner !== undefined && drawnOccurrence(node.input, inner, accepts)
		}
		case "Filter":
		case "Step":
		case "Take":
			return drawnOccurrence(node.input, at, accepts)
		case "SemiJoin":
		case "AntiJoin":
			return drawnOccurrence(node.left, at, accepts)
		case "MarkJoin":
			return !at.has(node.mark) && drawnOccurrence(node.left, at, accepts)
		case "MatchRegion":
			return Arr.some(node.occurrences, (o) => accepts(o) && bindsAt(o, at))
		case "Base":
		case "Closed":
		case "Context":
		case "InputSet":
		case "Delta":
		case "Union":
		case "Intersect":
		case "Difference":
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
			return false
	}
}

/**
 * Whether no row of `node` holds, at each column of `at`, the value a row of `source` holds at every field `at` maps
 * the column to: some anti-join on the spine of nodes keeping some of their input's rows, its condition pairs alone
 * (logical/join-condition.ts onlyPairsOf), each a column of `at` against one of that column's fields, of a read of
 * every row of the source (`wholeOf`), so a source row agreeing with all of `at` meets its whole condition; a
 * projection read at the columns it copies.
 */
const excludedAt = (
	node: RelNode,
	source: RowSource,
	at: ReadonlyMap<FieldName, ReadonlyArray<FieldName>>
): boolean => {
	switch (node.kind) {
		case "AntiJoin": {
			const whole = wholeOf(node.right, source)
			const pairs = onlyPairsOf(node.on, node.left.id, node.right.id)
			return (
				(whole !== undefined &&
					pairs !== undefined &&
					pairs.length > 0 &&
					Arr.every(pairs, (p) => {
						const field = whole.get(p.right)
						return field !== undefined && (at.get(p.left) ?? []).includes(field)
					})) ||
				excludedAt(node.left, source, at)
			)
		}
		case "ProjectSet": {
			const inner = copiedThrough(node, at)
			return inner !== undefined && excludedAt(node.input, source, inner)
		}
		case "Filter":
		case "Step":
		case "Take":
			return excludedAt(node.input, source, at)
		case "SemiJoin":
			return excludedAt(node.left, source, at)
		case "MarkJoin":
			return !at.has(node.mark) && excludedAt(node.left, source, at)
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
			return false
	}
}

/**
 * The field of `source` each column of `node` is, where `node` reads every row of it: one occurrence of it, equating
 * and correlating nothing, each variable bound once, under projections that copy its columns; a stored relation's a
 * Base of it fixing exactly the fields the source fixes, each to its literal, a node's that node fixing nothing.
 */
const wholeOf = (
	node: RelNode,
	source: RowSource
): ReadonlyMap<FieldName, FieldName> | undefined => {
	if (node.kind === "ProjectSet") {
		const inner = wholeOf(node.input, source)
		return inner === undefined
			? undefined
			: new Map(
					Arr.flatMap(node.out, (o) => {
						const f =
							o.expr.kind === "column" && o.expr.column.node === node.input.id
								? inner.get(o.expr.column.name)
								: undefined
						return f === undefined ? [] : [[o.name, f] as const]
					})
				)
	}
	if (node.kind !== "MatchRegion" || node.occurrences.length !== 1) {
		return undefined
	}
	const [o] = node.occurrences
	if (o === undefined || node.equalities.length > 0 || node.correlated.length > 0) {
		return undefined
	}
	const vars = Arr.map(o.bindings, (b) => b.var.id)
	const fixedAlike = (): boolean => {
		if (source.kind !== "stored") {
			return false
		}
		const keys = new Map(
			Arr.flatMap(o.constants, (c) =>
				c.expr.kind === "literal" ? [[c.column, nativeEqualityKey(c.expr.value)] as const] : []
			)
		)
		return (
			keys.size === o.constants.length &&
			keys.size === source.fixed.length &&
			Arr.every(source.fixed, (f) => keys.get(f.field) === nativeEqualityKey(f.literal))
		)
	}
	const reads =
		source.kind === "stored"
			? o.source.kind === "Base" &&
				o.source.relationKind !== "world" &&
				o.source.relation === source.relation &&
				fixedAlike()
			: o.source.id === source.node && o.constants.length === 0
	return !reads || new Set(vars).size !== vars.length
		? undefined
		: new Map(Arr.map(o.bindings, (b) => [b.var.name, b.column] as const))
}

/** `at` read at the input of the projection `node`: each column's input column it copies, none where one is no copy. */
const copiedThrough = <T>(
	node: NodeOf<"ProjectSet">,
	at: ReadonlyMap<FieldName, T>
): ReadonlyMap<FieldName, T> | undefined => {
	const inner = new Map<FieldName, T>()
	for (const [column, field] of at) {
		const o = Arr.findFirst(node.out, (x) => x.name === column).pipe(Option.getOrUndefined)
		if (o === undefined) {
			return undefined
		}
		const value = comparedValue(o.expr)
		const read =
			value.kind === "column" && value.column.node === node.input.id
				? value.column.name
				: namedColumnOf(node.input, o.expr)
		if (read === undefined) {
			return undefined
		}
		inner.set(read, field)
	}
	return inner
}

/**
 * The column of `node` a region below it fixes to the named value `e`, a parameter or a column outside it, by an
 * occurrence's constant on the field the occurrence binds that column at: the column holds the value in every row,
 * the field's value, which a projection propagating the value reads in place of the column (lower/optimize/propagate).
 * Through the nodes that keep their input's rows.
 */
const namedColumnOf = (node: RelNode, e: ScalarExpr): FieldName | undefined => {
	switch (node.kind) {
		case "Filter":
		case "Step":
		case "Take":
			return namedColumnOf(node.input, e)
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return namedColumnOf(node.left, e)
		case "MatchRegion": {
			const named = (k: ScalarExpr): boolean =>
				(e.kind === "param" && k.kind === "param" && k.param === e.param) ||
				(e.kind === "column" &&
					k.kind === "column" &&
					k.column.node === e.column.node &&
					k.column.name === e.column.name)
			for (const o of node.occurrences) {
				for (const k of o.constants) {
					const bound = named(k.expr)
						? Arr.findFirst(o.bindings, (b) => b.column === k.column).pipe(Option.getOrUndefined)
						: undefined
					if (bound !== undefined && Arr.some(node.heading, (h) => h.name === bound.var.name)) {
						return bound.var.name
					}
				}
			}
			return undefined
		}
		case "ApproximateNearest":
		case "Attach":
		case "Base":
		case "Call":
		case "Closed":
		case "Context":
		case "Delta":
		case "Difference":
		case "Forbid":
		case "Group":
		case "InputSet":
		case "Intersect":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "ProjectSet":
		case "Recursive":
		case "SelfRef":
		case "Union":
		case "Window":
			return undefined
	}
}
