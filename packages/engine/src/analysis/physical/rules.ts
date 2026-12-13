import { leadingReason } from "#compiler/analysis/certificates/reasons.ts"
import {
	atMost,
	type Cardinality,
	keyCardinality,
	leastCardinality,
	productCardinality,
	sumCardinality,
	unbounded
} from "#compiler/analysis/physical/cardinality.ts"
import { keyEvidence } from "#compiler/analysis/physical/evidence.ts"
import {
	asTheyAre,
	DependencyDraft,
	embeddedIn,
	hiddenIn,
	type JoinedOccurrence,
	type Justification,
	joinJustifications,
	justify,
	nodePremise,
	type OuterColumn,
	outerKey,
	ownOrigin,
	paramPremise,
	type Rep,
	resolveOuter,
	rowAttribute,
	structural,
	withReason
} from "#compiler/analysis/physical/fds.ts"
import type {
	FixedFact,
	FixedFacts,
	PhysicalProps,
	Realization,
	Uniqueness
} from "#compiler/analysis/physical/props.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { castIdentity, castInjective, comparedValue } from "#compiler/ir/injective.ts"
import { conditionColumns, pairsOf } from "#compiler/logical/join-condition.ts"

import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import {
	AllenReading,
	joinedPairs,
	type PairPredicate,
	pointHolder
} from "#compiler/check/allen.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { NodeId, ParamId } from "#compiler/core/ids.ts"
import type { CoercionIdentity, ElisionReason } from "#compiler/ir/certificate.ts"
import type { EvidenceCatalog, KeyConstraint } from "#compiler/ir/evidence.ts"
import {
	columnReads,
	type EqualityKey,
	nativeEqualityKey,
	type OpId,
	type ScalarExpr,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import {
	closedColumn,
	exprsOf,
	type Heading,
	type HeadingColumn,
	inputSetPlaceholder,
	inputsOf,
	type NodeOf,
	type TakeBound,
	piecesPerBinding,
	type RelKind,
	type RelNode,
	regionLocals,
	unionArms,
	type VarDecl,
	deltaRowKeys
} from "#compiler/ir/rel.ts"
import { baseOf, equalityIsIdentity, type ScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import {
	conjuncts,
	equalityOperands,
	type Fixed,
	fixedEqual,
	readColumns
} from "#compiler/logical/props.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"

export interface RuleContext {
	/**
	 * The physical properties of an input of the node the rule computes: its analysis computes every input before the
	 * node (analyze.ts), so this reads what it already holds.
	 */
	readonly props: (input: RelNode) => PhysicalProps
	readonly catalog: EvidenceCatalog
	/**
	 * The realization a placement decided for the node of a label, or undefined where it decided none and the node has
	 * its kind's default (defaultRealizationOf). By label, since a SelfRef names its Recursive by one.
	 */
	readonly placed: (node: NodeId) => Realization | undefined
}

/**
 * The realization a node of a kind has when no placement decided one: the conservative set forms that remain the
 * general lowering for INTERSECT, EXCEPT and recursive closure, the plain form for every other kind, a union
 * included (UNION ALL), so that the analysis shows where elimination is owed.
 */
const defaultRealizationOf = (kind: RelKind): Realization =>
	kind === "Intersect" || kind === "Difference" || kind === "Recursive" ? "distinct" : "plain"

/** The realization of `node`: the one its placement decided, or its kind's default. */
export const realizationOf = (
	placed: (node: NodeId) => Realization | undefined,
	node: RelNode
): Realization => placed(node.id) ?? defaultRealizationOf(node.kind)

/** The native equality operator of a type's carrier, which compares its values as DISTINCT and the key constraints do. */
const equalityOp = (t: ScalarType): OpId => carrierEquality(baseOf(t).carrier)

const typeIdentity = (t: ScalarType): ReadonlyArray<CoercionIdentity> => {
	const base = baseOf(t)
	const label: CoercionIdentity = `type:${typeLabel(t)}`
	return base.carrier === "text" ? [label, "collation:pg_catalog.pg_c_utf8"] : [label]
}

const columnTypes = (
	heading: Heading,
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<ScalarType> =>
	columns.map(
		(c) =>
			defined(
				heading.find((x) => x.name === c),
				"a compared column is a column of its heading"
			).type
	)

const comparing = (types: ReadonlyArray<ScalarType>): Justification =>
	justify({ equality: types.map(equalityOp), coercions: types.flatMap(typeIdentity) })

/**
 * The native equality operators and type and collation identities comparing `columns` of a heading under native
 * equality, the equality DISTINCT and the key constraints use.
 */
export const nativeComparison = (
	heading: Heading,
	columns: ReadonlyArray<FieldName>
): Justification => comparing(columnTypes(heading, columns))

/** A range a predicate holds to contain a point, and the expression the point is a function of. */
interface HeldPoint {
	readonly range: ScalarExpr
	readonly point: ScalarExpr
}

/** The point `s @> t` (pointIn) holds in s. */
const containedPoint = (e: ScalarExpr): HeldPoint | undefined => {
	if (e.kind !== "op") {
		return undefined
	}
	const [a, b, ...more] = e.args
	if (a === undefined || b === undefined || more.length > 0) {
		return undefined
	}
	if (typeof e.op === "string") {
		return undefined
	}
	return e.op.code === "range_contains_elem" ? { range: a, point: b } : undefined
}

/** Joins a predicate into a pair's when both are over one pair of ranges; whether they were. */
const joinInto = (q: { pair: PairPredicate }, p: PairPredicate): boolean => {
	const joined = joinedPairs([q.pair, p], "and")
	if (joined === undefined) {
		return false
	}
	q.pair = joined
	return true
}

/**
 * The points a filter's conjuncts hold, each at the conjunct it is learned at. A conjunct over two ranges is read by its
 * mask (check/allen.ts): the conjuncts over one pair, under the intersection of their masks, hold a point of one range
 * in the other where every relation of it puts an endpoint of the one inside the other, as `s @> u`, `u <@ s` and
 * `s @> lower(u)` do (a range is never empty, so the endpoint is a point of each), learned at the first of them. Any
 * other `s @> t` holds the point t.
 */
const heldPoints = (
	preds: ReadonlyArray<ScalarExpr>
): ReadonlyArray<{ readonly pred: ScalarExpr; readonly held: ReadonlyArray<HeldPoint> }> => {
	const reading = new AllenReading()
	const pairs: Array<{ readonly at: ScalarExpr; pair: PairPredicate }> = []
	for (const c of preds) {
		const p = reading.pair(c)
		if (p === undefined) {
			continue
		}
		if (!pairs.some((q) => joinInto(q, p))) {
			pairs.push({ at: c, pair: p })
		}
	}
	return preds.map((pred) => {
		if (reading.pair(pred) === undefined) {
			const point = containedPoint(pred)
			return { pred, held: point === undefined ? [] : [point] }
		}
		const held = pairs.flatMap((q) => {
			const holder = q.at === pred ? pointHolder(q.pair) : undefined
			return holder === undefined ? [] : [{ range: holder.range.expr, point: holder.by.expr }]
		})
		return { pred, held }
	})
}

const isFalse = (e: ScalarExpr): boolean =>
	e.kind === "literal" && e.value.kind === "bool" && !e.value.value

/**
 * What a value expression is per evaluation of a fragment whose own nodes are `locals`: fixed (a literal, a
 * parameter, an outer column, or a computation over those), a column of `owner`, or unknown. A value fixed to an outer
 * column, or computed from one, is fixed only per outer row: its justification names the outer columns it varies with.
 */
type ValueRep =
	| { readonly kind: "fixed"; readonly fact: FixedFact }
	| { readonly kind: "column"; readonly node: NodeId; readonly column: FieldName }
	| { readonly kind: "unknown" }

/** The node columns an expression reads, each once, in first-visit order (ir/expr.ts columnReads). */
const columnRefs = (e: ScalarExpr): ReadonlyArray<OuterColumn> => {
	const out = new Map<string, OuterColumn>()
	for (const c of columnReads([e])) {
		out.set(`${c.node}\u0000${c.name}`, { node: c.node, column: c.name })
	}
	return [...out.values()]
}

/** A value fixed per evaluation, varying with the outer columns `outer` (none for a literal or a parameter). */
const fixedFact = (e: ScalarExpr, fixed: Fixed, outer: ReadonlyArray<OuterColumn>): FixedFact => ({
	fixed,
	just: justify({
		premises: e.deps.params.map(paramPremise),
		reasons: ["fixedKeyComponent"],
		outer
	})
})

/**
 * Per node, each label asked of it: whether a node of its subtree through data inputs, its root included, carries that
 * label (`holdsLabel`). A node and its subtree are immutable (ir/rel.ts RelNode), so an answer holds for as long as the
 * node lives, in every analysis that reads it.
 */
const labelsHeld = new WeakMap<RelNode, Map<NodeId, boolean>>()

/** Records whether `node`'s subtree carries `label` (labelsHeld). */
const recordHeld = (node: RelNode, label: NodeId, held: boolean): void => {
	labelsHeld.getOrInsertComputed(node, () => new Map()).set(label, held)
}

/** What is known of whether `node`'s subtree carries `label`: its own label, or an answer recorded. */
const heldAt = (node: RelNode, label: NodeId): boolean | undefined =>
	node.id === label ? true : labelsHeld.get(node)?.get(label)

/**
 * A frame of the walk that asks a subtree for a label (`holdsLabel`): a node, its data inputs, and how many of them the
 * walk has entered.
 */
interface HoldsFrame {
	readonly node: RelNode
	readonly inputs: ReadonlyArray<RelNode>
	at: number
}

/**
 * Whether a node of `root`'s subtree through data inputs, `root` included, carries `label`: an outer column of one of
 * them is bound inside it. One walk, depth first, records its answer at every node it settles (labelsHeld): no at each
 * node whose subtree it walked through without meeting the label, yes at each node on the path to it, so each node is
 * walked once per label asked of any subtree that holds it, where collecting every subtree's labels walked each subtree
 * whole for each node it was asked of.
 */
const holdsLabel = (root: RelNode, label: NodeId): boolean => {
	const known = heldAt(root, label)
	if (known !== undefined) {
		return known
	}
	const path: Array<HoldsFrame> = [{ node: root, inputs: inputsOf(root), at: 0 }]
	for (let top = path.at(-1); top !== undefined; top = path.at(-1)) {
		const next = top.inputs[top.at]
		if (next === undefined) {
			recordHeld(top.node, label, false)
			path.pop()
			continue
		}
		top.at += 1
		const held = heldAt(next, label)
		if (held === true) {
			for (const frame of path) {
				recordHeld(frame.node, label, true)
			}
			return true
		}
		if (held === undefined) {
			path.push({ node: next, inputs: inputsOf(next), at: 0 })
		}
	}
	return false
}

/**
 * Each node's evaluation reads (`outerOf`), for as long as the node lives: they read only its immutable subtree, so
 * one value answers every analysis that reads the node.
 */
const outerReads = new WeakMap<RelNode, ReadonlyArray<OuterColumn>>()

/** The evaluation reads of a node whose subtree reads no node outside it, most nodes': one list, shared. */
const noOuterReads: ReadonlyArray<OuterColumn> = Object.freeze([])

/**
 * The columns `node`'s subtree reads of nodes outside it, each once: those its own expressions read and those its data
 * inputs' subtrees read of nodes outside them, less those of a node the subtree holds (`holdsLabel`), its root or a node
 * below another input. A column of a node outside the subtree is read by an expression of some node of it, the root's
 * own or one of an input's subtree, outside which it lies too; so the subtree's reads are its inputs' and its root's,
 * each input's computed once (outerReads), where each node's were collected by walking its whole subtree and reading
 * every expression in it.
 */
export const outerOf = (node: RelNode): ReadonlyArray<OuterColumn> => {
	const pending: Array<RelNode> = [node]
	for (let at = pending.at(-1); at !== undefined; at = pending.at(-1)) {
		if (outerReads.has(at)) {
			pending.pop()
			continue
		}
		const inputs = inputsOf(at)
		const unread = inputs.filter((input) => !outerReads.has(input))
		if (unread.length > 0) {
			appendAll(pending, unread)
			continue
		}
		pending.pop()
		const reads = new Map<string, OuterColumn>()
		const settled = new Set<string>()
		/** Whether the subtree holds the node of label `label`: the node itself, or one below an input. */
		const holds = (label: NodeId): boolean =>
			label === at.id || inputs.some((input) => holdsLabel(input, label))
		const read = (column: OuterColumn): void => {
			const key = outerKey(column)
			if (settled.has(key)) {
				return
			}
			settled.add(key)
			if (!holds(column.node)) {
				reads.set(key, column)
			}
		}
		/**
		 * The node's own expressions that read a node outside its subtree: an expression's dependencies name every node
		 * a column of its tree reads (ir/expr.ts builtExpr `deps`), so one whose nodes the subtree all holds reads none
		 * outside it, and its tree is never walked.
		 */
		const reaching = exprsOf(at).filter((e) => !e.deps.nodes.every(holds))
		for (const c of columnReads(reaching)) {
			read({ node: c.node, column: c.name })
		}
		for (const input of inputs) {
			for (const column of defined(
				outerReads.get(input),
				"an input's reads, read before its consumer's"
			)) {
				read(column)
			}
		}
		outerReads.set(at, reads.size === 0 ? noOuterReads : [...reads.values()])
	}
	return defined(outerReads.get(node), "the reads of the node asked")
}

/**
 * What an evaluation of a node varies with: every column of a node outside its subtree that the subtree reads (a
 * lateral source's correlation), which the region binding those columns turns into its variables.
 */
const evaluationReads = (root: RelNode): Justification => justify({ outer: outerOf(root) })

/** The premise of a node's own computation: at most one row, a grouped key, an ordinal. It holds per evaluation. */
const ownPremise = (node: RelNode): Justification =>
	joinJustifications([justify({ premises: [nodePremise(node.id)] }), evaluationReads(node)])

const valueRep = (given: ScalarExpr, locals: ReadonlySet<NodeId>): ValueRep => {
	const e = comparedValue(given)
	switch (e.kind) {
		case "column":
			return locals.has(e.column.node)
				? { kind: "column", node: e.column.node, column: e.column.name }
				: {
						kind: "fixed",
						fact: fixedFact(e, { kind: "outer", node: e.column.node, column: e.column.name }, [
							{ node: e.column.node, column: e.column.name }
						])
					}
		case "literal":
			return {
				kind: "fixed",
				fact: fixedFact(
					e,
					{ kind: "literal", literal: e.value, key: nativeEqualityKey(e.value) },
					[]
				)
			}
		case "param":
			return { kind: "fixed", fact: fixedFact(e, { kind: "param", param: e.param }, []) }
		case "value":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "cases":
		case "variant":
		case "closedAt":
		case "closedRow":
		case "closedHas":
		case "call":
			return e.deps.nodes.some((n) => locals.has(n))
				? { kind: "unknown" }
				: { kind: "fixed", fact: fixedFact(e, { kind: "expr" }, columnRefs(e)) }
	}
}

/**
 * Finishing a node: its dependency table, extended by its realization and its cardinality, and what its heading
 * identifies.
 */
interface Draft {
	readonly fds: DependencyDraft
	readonly fixed: ReadonlyMap<FieldName, FixedFacts>
	/** The most rows the node can have. */
	readonly maxCard: Cardinality
	/** What the node's own exact duplicate elimination rests on when it is realized `distinct`. */
	readonly dedup: DraftDedup
}

/**
 * A placed DISTINCT, comparing the heading under native equality; a Recursive node's recursive UNION, which
 * removes repeated states of its working table with `just`; or a relation parameter's set of facts, formed by their
 * identity whatever its realization (lower/conservative/input-set lowerInputSet, context.ts factSetSelect), which
 * identifies its rows under native equality exactly where its plain form does: two facts apart in a float zero's sign
 * alone stay two rows PostgreSQL's equality holds equal.
 */
type DraftDedup =
	| { readonly kind: "placed" }
	| { readonly kind: "recursiveUnion"; readonly just: Justification }
	| { readonly kind: "facts" }

const placed: DraftDedup = { kind: "placed" }

/**
 * Why an InputSet's rows are a set of facts (`factSet`): a declared relation parameter's or a member slot's, whose
 * placeholder's codec forms them by their identity, and a bound relation parameter's carrier, whose fill forms them so
 * (write/carriers/carriers.ts memberRows), each resting on its parameter; `unproved` for a row, one fact, which its own
 * rule proves (atMostOneFact).
 */
const placeholderFacts = (node: NodeOf<"InputSet">): Justification | "unproved" => {
	const input = node.input
	switch (input.kind) {
		case "declared":
		case "member":
			return factSet(node, inputSetPlaceholder(input))
		case "bound":
			return factSet(node, input.param)
		case "row":
			return "unproved"
	}
}

/** Why a relation parameter's facts are a set: the parameter `param`, whose placeholder or fill forms them by their identity. */
const factSet = (node: NodeOf<"InputSet">, param: ParamId): Justification =>
	withReason(
		joinJustifications([
			justify({ premises: [paramPremise(param), nodePremise(node.id)] }),
			comparing(node.heading.map((c) => c.type))
		]),
		["deduplicatedInput"]
	)

/** What a node's exact duplicate elimination identifies its whole heading by, if it identifies it (DraftDedup). */
const realizedDeduplication = (node: RelNode, dedup: DraftDedup): Justification | undefined => {
	switch (dedup.kind) {
		case "placed":
			return withReason(
				joinJustifications([
					justify({ premises: [nodePremise(node.id)] }),
					comparing(node.heading.map((c) => c.type))
				]),
				["exactDeduplication"]
			)
		case "recursiveUnion":
			return dedup.just
		case "facts":
			return undefined
	}
}

/**
 * A node of at most one row identifies its row by nothing; one realized with an exact duplicate-eliminating operator
 * identifies it by its whole heading, which only the realized table holds. The plain form is unique when its heading
 * identifies a row citing evidence an elision rule names, by its canonical minimal key (fds.ts keyAmong); a proof
 * that cites none backs no elision.
 */
const finish = (node: RelNode, cx: RuleContext, draft: Draft): PhysicalProps => {
	const columns = node.heading.map((c) => c.name)
	const realization = realizationOf(cx.placed, node)
	if (draft.maxCard.kind === "atMost" && draft.maxCard.rows <= 1n) {
		draft.fds.identify([], withReason(draft.maxCard.just, ["atMostOneRow"]))
	}
	const plain = draft.fds.freeze(columns)
	const realized = realization === "distinct" ? realizedDeduplication(node, draft.dedup) : undefined
	if (realized !== undefined) {
		draft.fds.identify(columns, realized)
	}
	/** The table of the node as realized: the plain one where its realization adds no identification. */
	const dependencies = realized === undefined ? plain : draft.fds.freeze(columns)
	const plainHeading = plain.headingIdentified()
	const plainUnique = plainHeading?.key
	/** What the whole heading identifies a row by, as realized (`dependencies` proof): the plain heading's where they are one. */
	const whole = dependencies === plain ? plainHeading?.proof : dependencies.proof(columns)
	const one = dependencies.proof([])
	const maxCard =
		one === undefined ? draft.maxCard : leastCardinality([draft.maxCard, atMost(1n, one)])
	/**
	 * A column determined by nothing is fixed: to what an equal fixed column is fixed to, or to a computation. Its
	 * justification keeps the outer columns its derivation read, so it stays fixed only per outer row.
	 */
	const fixed = new Map<FieldName, FixedFacts>()
	for (const c of columns) {
		const f = draft.fixed.get(c)
		if (f !== undefined) {
			fixed.set(c, f)
		}
	}
	const determined = plain.closure([])
	for (const c of columns) {
		if (!fixed.has(c) && determined.columns.has(c)) {
			fixed.set(c, [{ fixed: { kind: "expr" }, just: plain.explain(determined, [c]) }])
		}
	}
	const lead = plainUnique === undefined ? undefined : leadingReason(plainUnique.just.reasons)
	const uniqueness: Uniqueness =
		plainUnique !== undefined && lead !== undefined
			? { kind: "plain", key: plainUnique, lead }
			: whole === undefined
				? { kind: "none" }
				: { kind: "realized" }
	return {
		node: node.id,
		kind: node.kind,
		columns,
		dependencies,
		plain,
		fixed,
		maxCard,
		uniqueness,
		realization,
		facts: whole ?? factsOf(node, cx)
	}
}

/**
 * Why a node's rows hold no two equal facts under identity equality where no native key of its whole heading says so
 * (PhysicalProps facts): a relation parameter's facts, a set by their identity under every realization (DraftDedup);
 * a filter, a semi- or anti-join, a bound, a step or an ordering of such rows, which keeps some of them as they are, or
 * a mark join of them, which keeps each beside its mark; a
 * projection copying every column of such rows but those the rows hold fixed at one value their equality names alone
 * (ir/scalar.ts equalityIsIdentity), such as a column a filter fixes at a parameter whose value the projection reads in
 * its place (lower/optimize/propagate); and a region whose every occurrence reads such rows and binds or
 * fixes each of their columns, every variable in its heading, no float variable bound twice, equated or correlated, so
 * two distinct tuples of its occurrences' rows are two distinct rows of it, a float's -0 and +0 apart. A region that
 * joins two occurrences at a float variable compares them under PostgreSQL's equality, which delivers one of its
 * occurrences' values for both: it proves nothing.
 */
const factsOf = (node: RelNode, cx: RuleContext): Justification | "unproved" => {
	switch (node.kind) {
		case "InputSet":
			return placeholderFacts(node)
		case "Filter":
		case "Take":
		case "Step":
		case "OrderedResult":
			return cx.props(node.input).facts
		case "SemiJoin":
		case "AntiJoin":
		case "MarkJoin":
			return cx.props(node.left).facts
		case "ProjectSet": {
			const input = node.input
			const props = cx.props(input)
			const copied = new Set(
				node.out.flatMap((o) =>
					o.expr.kind === "column" && o.expr.column.node === input.id ? [o.expr.column.name] : []
				)
			)
			/**
			 * A column every row of the input holds one value of, which its equality holds as one: fixed, on a carrier whose
			 * equality is identity, so two distinct facts of the input are distinct in its other columns.
			 */
			const constant = (c: HeadingColumn): boolean =>
				props.fixed.has(c.name) && equalityIsIdentity(c.type)
			return input.heading.every((c) => copied.has(c.name) || constant(c))
				? props.facts
				: "unproved"
		}
		case "MatchRegion":
			return regionFacts(node, cx)
		case "Base":
		case "Closed":
		case "Context":
		case "Delta":
		case "Call":
		case "Union":
		case "Intersect":
		case "Difference":
		case "Group":
		case "OrderedSetAggregate":
		case "Window":
		case "Produce":
		case "Recursive":
		case "SelfRef":
		case "ApproximateNearest":
		case "Attach":
		case "Forbid":
			return "unproved"
	}
}

/** A region's facts (factsOf): its occurrences' joined, where each reads its source's every column into its heading. */
const regionFacts = (node: NodeOf<"MatchRegion">, cx: RuleContext): Justification | "unproved" => {
	const heading = new Set(node.heading.map((c) => c.name))
	if (!node.vars.every((v) => heading.has(v.name))) {
		return "unproved"
	}
	const bindings = node.occurrences.flatMap((o) => o.bindings)
	const shared = (v: VarDecl): boolean =>
		bindings.filter((b) => b.var.id === v.id).length > 1 ||
		node.equalities.some((e) => e.a.id === v.id || e.b.id === v.id) ||
		node.correlated.some((c) => c.var.id === v.id)
	if (node.vars.some((v) => !equalityIsIdentity(v.type) && shared(v))) {
		return "unproved"
	}
	const justs: Array<Justification> = []
	for (const o of node.occurrences) {
		const read = new Set([...o.bindings.map((b) => b.column), ...o.constants.map((k) => k.column)])
		const facts = cx.props(o.source).facts
		if (facts === "unproved" || !o.source.heading.every((c) => read.has(c.name))) {
			return "unproved"
		}
		justs.push(facts)
	}
	return joinJustifications(justs)
}

/** A node's dependency table and the facts its fixed columns are fixed to. */
interface FixedState {
	readonly fds: DependencyDraft
	readonly fixed: Map<FieldName, FixedFacts>
}

/**
 * Records `fact` among what `column` is fixed to: a value it names beside the ones already held, or in place of a
 * computation's fact, which names none; a computation's fact only where nothing is held. So a column an input fixes by
 * a computation and a filter equates with a literal is fixed to the literal, as the logical analysis reads it
 * (logical/props.ts fixedNames), and one two filters equate with two values is fixed to both, in either order.
 */
const recordFact = (
	fixed: Map<FieldName, FixedFacts>,
	column: FieldName,
	fact: FixedFact
): void => {
	const held = fixed.get(column)
	if (held === undefined || (held[0].fixed.kind === "expr" && fact.fixed.kind !== "expr")) {
		fixed.set(column, [fact])
	} else if (fact.fixed.kind !== "expr" && !held.some((h) => fixedEqual(h.fixed, fact.fixed))) {
		fixed.set(column, [...held, fact])
	}
}

/** Fixes `column` with `just`, recording `fact` among what it is fixed to (recordFact). */
const fixColumn = (
	state: FixedState,
	column: FieldName,
	just: Justification,
	fact: FixedFact
): void => {
	state.fds.fix(column, just)
	recordFact(state.fixed, column, fact)
}

/**
 * Carries an input's fixed facts and its whole dependency table into a node's draft through `reps`, under
 * `namespace`, its row as `rowAs`: the node's own row where each of the node's rows is one of the input's (a filter, a
 * projection, a bound), so the input's identifications identify the node's rows; a hidden one where a row of the node
 * is not one row of the input (a group). A column the node gives no representative is hidden in the namespace, so a
 * dependency through it still holds among the columns that are represented, and a fixed one stays determined by
 * nothing. Copies of one input column are equal.
 */
const inherit = (
	fds: DependencyDraft,
	fixed: Map<FieldName, FixedFacts>,
	input: PhysicalProps,
	reps: (column: FieldName) => ReadonlyArray<Rep>,
	namespace: string,
	rowAs: string
): void => {
	inheritFixed(fixed, input, reps)
	for (const c of input.columns) {
		chain(reps(c), (first, other) => {
			fds.equate(first.column, other.column, joinJustifications([first.just, other.just]))
		})
	}
	fds.embed(input.dependencies, { namespace, column: reps, row: rowAs, localize: asTheyAre })
}

/** An input's fixed facts, each of its columns' as each of its representatives' (inherit). */
/** Every pair of a nonempty list's first member with each later member, the chain an equivalence class is equated by. */
const chain = <T>(members: ReadonlyArray<T>, f: (first: T, other: T) => void): void => {
	const [first, ...rest] = members
	if (first === undefined) {
		return
	}
	for (const other of rest) {
		f(first, other)
	}
}

const inheritFixed = (
	fixed: Map<FieldName, FixedFacts>,
	input: PhysicalProps,
	reps: (column: FieldName) => ReadonlyArray<Rep>
): void => {
	for (const [c, facts] of input.fixed) {
		for (const r of reps(c)) {
			for (const f of facts) {
				recordFact(fixed, r.column, f)
			}
		}
	}
}

const sameName =
	(fds: DependencyDraft) =>
	(c: FieldName): ReadonlyArray<Rep> =>
		fds.has(c) ? [{ column: c, just: structural }] : []

/**
 * A node whose heading carries its input's columns under the same names, each of its rows one of the input's, with
 * its input's evidence.
 */
const inheritSame = (node: RelNode, input: PhysicalProps): FixedState => {
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	inherit(fds, fixed, input, sameName(fds), "input", rowAttribute)
	return { fds, fixed }
}

/**
 * A node over its one input alone whose heading carries its input's columns under the same names, each of its rows one
 * of the input's, with its input's evidence (inheritSame): where its heading holds every column of the input's, its
 * table extends the input's (fds.ts DependencyDraft extend), the input's dependencies its own by reference, which
 * inheritSame's embedding copied one by one; a node whose heading lacks one of them embeds the input as inheritSame does.
 * A node that reads a table beside its input (an intersection's right) inherits by inheritSame.
 */
const extendSame = (node: RelNode, input: PhysicalProps): FixedState => {
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	if (!input.columns.every((c) => fds.has(c))) {
		inherit(fds, fixed, input, sameName(fds), "input", rowAttribute)
		return { fds, fixed }
	}
	inheritFixed(fixed, input, sameName(fds))
	fds.extend(input.dependencies)
	return { fds, fixed }
}

/** An equality a filter's conjunct states between two of its input's columns, under the comparison that justifies it. */
interface ColumnEquality {
	readonly x: FieldName
	readonly y: FieldName
	readonly just: Justification
}

/**
 * The values a filter fixes its columns to, closed under the equalities its conjuncts state between columns: a column
 * equated with one fixed to a value is fixed to that value too, through any chain of equalities, until no value is new.
 * The closure is the conjunction's, never its order's: carried across each equality as its conjunct was read, a value a
 * later conjunct fixed never crossed it (of a = 0, a_2 = a and a = $p, a_2 was fixed to 0 alone), so the conjuncts
 * reversed fixed a column to other values (soundness.test.ts, rotating seed 0xbe8b74d0, case 213).
 */
const closeFixed = (
	fixed: Map<FieldName, FixedFacts>,
	equalities: ReadonlyArray<ColumnEquality>
): void => {
	for (let grew = true; grew;) {
		grew = false
		for (const { x, y, just } of equalities) {
			for (const [to, from] of [
				[x, y],
				[y, x]
			] as const) {
				for (const f of fixed.get(from) ?? []) {
					if (
						f.fixed.kind !== "expr" &&
						!(fixed.get(to) ?? []).some((h) => fixedEqual(h.fixed, f.fixed))
					) {
						recordFact(fixed, to, { fixed: f.fixed, just: joinJustifications([f.just, just]) })
						grew = true
					}
				}
			}
		}
	}
}

/**
 * A filter keeps its input's keys and can fix key components: a column it equates to a value, or to a column fixed to
 * one, is fixed to what that value is, each value it names, an outer row's column too, whatever order its conjuncts are
 * written in (closeFixed). A range held to contain a point the input's columns, or values fixed per evaluation, give has
 * that point known.
 */
const filterProps = (node: NodeOf<"Filter">, cx: RuleContext): PhysicalProps => {
	const input = cx.props(node.input)
	const s = extendSame(node, input)
	const fds = s.fds
	const inputId = node.input.id
	const locals = new Set([inputId])
	const equalities: Array<ColumnEquality> = []
	const pin = (held: HeldPoint): void => {
		const range = valueRep(held.range, locals)
		if (range.kind !== "column") {
			return
		}
		const just = nativeComparison(node.heading, [range.column])
		const point = valueRep(held.point, locals)
		if (point.kind === "fixed") {
			fds.pin([], range.column, joinJustifications([point.fact.just, just]))
		} else if (point.kind === "column") {
			fds.pin([point.column], range.column, just)
		} else {
			const outer = columnRefs(held.point).filter((r) => r.node !== inputId)
			fds.pin(
				readColumns(held.point, inputId),
				range.column,
				joinJustifications([justify({ outer }), just])
			)
		}
	}
	const equate = (c: ScalarExpr): void => {
		const operands = equalityOperands(c)
		if (operands === undefined) {
			return
		}
		const x = valueRep(operands[0], locals)
		const y = valueRep(operands[1], locals)
		const eqJust = comparing(
			columnTypes(
				node.heading,
				[x, y].flatMap((r) => (r.kind === "column" ? [r.column] : []))
			)
		)
		if (x.kind === "column" && y.kind === "column") {
			fds.equate(x.column, y.column, eqJust)
			equalities.push({ x: x.column, y: y.column, just: eqJust })
		}
		for (const [col, other] of [
			[x, y],
			[y, x]
		] as const) {
			if (col.kind === "column" && other.kind === "fixed") {
				fixColumn(s, col.column, joinJustifications([other.fact.just, eqJust]), other.fact)
			}
		}
	}
	const held = heldPoints(conjuncts(node.pred))
	for (const { pred: c, held: points } of held) {
		for (const h of points) {
			pin(h)
		}
		equate(c)
	}
	closeFixed(s.fixed, equalities)
	const empty = held.some(({ pred: c }) => isFalse(c))
	return finish(node, cx, {
		fds,
		fixed: s.fixed,
		maxCard: empty ? atMost(0n, ownPremise(node)) : input.maxCard,
		dedup: placed
	})
}

/**
 * A semi-join or anti-join keeps the left's keys and multiplicity. A right column fixed per evaluation fixes the left
 * column a semi-join's condition equates it with (logical/join-condition.ts pairsOf), whatever else it conditions,
 * unless it varies with a row of the semi-join's own inputs (a correlated EXISTS): it is then fixed only per left row.
 */
const semiProps = (
	node: NodeOf<"SemiJoin"> | NodeOf<"AntiJoin">,
	cx: RuleContext
): PhysicalProps => {
	const left = cx.props(node.left)
	const s = extendSame(node, left)
	if (node.kind === "SemiJoin") {
		fixFromRight(node, cx, s)
	}
	return finish(node, cx, {
		fds: s.fds,
		fixed: s.fixed,
		maxCard: left.maxCard,
		dedup: placed
	})
}

/**
 * A mark join keeps the left's keys, multiplicity and fixed columns, and fixes nothing from the right, whose rows meet
 * only some left rows. Its mark is a function of the left columns its condition reads, the right side one relation per
 * evaluation (ir/rel.ts SemiJoinRight): those columns determine it, so a projection that drops the left's key but keeps
 * them keeps a key with the mark beside it.
 */
const markProps = (node: NodeOf<"MarkJoin">, cx: RuleContext): PhysicalProps => {
	const left = cx.props(node.left)
	const s = extendSame(node, left)
	s.fds.imply(conditionColumns(node.on, node.left.id), [node.mark], ownPremise(node))
	return finish(node, cx, {
		fds: s.fds,
		fixed: s.fixed,
		maxCard: left.maxCard,
		dedup: placed
	})
}

const fixFromRight = (node: NodeOf<"SemiJoin">, cx: RuleContext, s: FixedState): void => {
	const right = cx.props(node.right)
	for (const pair of pairsOf(node.on, node.left.id, node.right.id)) {
		const [first, ...others] = (right.fixed.get(pair.right) ?? []).filter(
			(f) => resolveOuter(f.just, (n) => holdsLabel(node, n)).bound.length === 0
		)
		if (first !== undefined) {
			fixColumn(s, pair.left, first.just, first)
			for (const f of others) {
				recordFact(s.fixed, pair.left, f)
			}
		}
	}
}

/** A take keeps its input's keys, its correlation's fixed values fix their columns, and a literal bound caps its rows. */
/** The most rows a take's bound leaves of its node's: a literal's k, and no bound a parameter's run time reads. */
const takeCard = (bound: TakeBound, node: RelNode): Cardinality =>
	bound.kind === "literal" ? atMost(bound.k, ownPremise(node)) : unbounded

const takeProps = (node: NodeOf<"Take">, cx: RuleContext): PhysicalProps => {
	const input = cx.props(node.input)
	const s = extendSame(node, input)
	const locals = new Set([node.input.id])
	for (const c of node.correlation) {
		const r = valueRep(c.expr, locals)
		if (r.kind === "fixed") {
			fixColumn(s, c.column, r.fact.just, r.fact)
		}
	}
	const maxCard = leastCardinality([input.maxCard, takeCard(node.bound, node)])
	return finish(node, cx, {
		fds: s.fds,
		fixed: s.fixed,
		maxCard,
		dedup: placed
	})
}

/**
 * A node of at most one fact by construction: a context, its one row or none (lower/conservative/claims), and a
 * membership's row, the one fact its caller names.
 */
const atMostOneFact = (node: RelNode, cx: RuleContext): PhysicalProps => {
	return finish(node, cx, {
		fds: new DependencyDraft(node.heading.map((c) => c.name)),
		fixed: new Map(),
		dedup: placed,
		maxCard: atMost(1n, ownPremise(node))
	})
}

/**
 * The plain properties of the leaves of one reading of a relation under one catalog: a Base's and a Delta's, by the
 * catalog and the reading's text (leafProps), computed where the first node of the reading is analyzed and read by every
 * other, of any query of the catalog's compile.
 */
const leaves = new WeakMap<EvidenceCatalog, Map<string, PhysicalProps>>()

/** How a leaf's properties are read: as its relation's reading's, by that reading's text, or as the node's own. */
type LeafReading = { readonly kind: "reading"; readonly text: string } | { readonly kind: "node" }

/**
 * What a leaf's properties are a function of. A stored or derived relation's Base and a Delta, realized plainly, rest
 * on the catalog's constraints over their relation, heading and keys alone: their reading, its text those. A world
 * relation's keys rest on the node itself (baseProps), and a distinct realization identifies the node's own row
 * (finish), so either reading is the node's.
 */
const leafReading = (node: NodeOf<"Base"> | NodeOf<"Delta">, cx: RuleContext): LeafReading => {
	if (
		(node.kind === "Base" && node.relationKind === "world") ||
		realizationOf(cx.placed, node) !== "plain"
	) {
		return { kind: "node" }
	}
	const keys = node.kind === "Base" ? [node.primaryKey, ...node.keys] : deltaRowKeys(node.rows)
	return {
		kind: "reading",
		text: [
			node.kind,
			node.relation,
			node.kind === "Base" ? node.relationKind : "delta",
			node.heading.map((c) => c.name).join("\u0001"),
			keys.map((k) => k.join("\u0001")).join("\u0002")
		].join("\u0000")
	}
}

/**
 * A leaf's physical properties: its reading's, computed (`compute`) by the first node of the reading under the
 * catalog and read by every other as itself (leafReading), or the node's own.
 */
const leafProps = (
	node: NodeOf<"Base"> | NodeOf<"Delta">,
	cx: RuleContext,
	compute: () => PhysicalProps
): PhysicalProps => {
	const reading = leafReading(node, cx)
	switch (reading.kind) {
		case "node":
			return compute()
		case "reading": {
			const byText = leaves.get(cx.catalog) ?? new Map<string, PhysicalProps>()
			if (byText.size === 0) {
				leaves.set(cx.catalog, byText)
			}
			const known = byText.get(reading.text)
			const read = known ?? compute()
			if (known === undefined) {
				byText.set(reading.text, read)
			}
			return { ...read, node: node.id }
		}
	}
}

/**
 * A call's rows: they repeat what its function returns twice, a declared function's row of its set or of a field's
 * array, so only the DISTINCT its realization places makes them a set (finish), where a consumer observes repeats, and
 * its plain form identifies nothing by its heading.
 */
const callProps = (node: NodeOf<"Call">, cx: RuleContext): PhysicalProps =>
	finish(node, cx, {
		fds: new DependencyDraft(node.heading.map((c) => c.name)),
		fixed: new Map(),
		dedup: placed,
		maxCard: unbounded
	})

/**
 * The physical uniqueness inference rules, one per node kind.
 *
 * Each rule computes what a node's SQL delivers when it is realized plainly, or under the exact deduplication its
 * realization names, from its inputs' physical properties alone:
 *
 * - Base: each declared key the catalog backs with an installed constraint (evidence.ts); nothing else about the
 *   table is assumed. A derived relation's keys are its view's unique indexes (inheritedDerivedKey).
 * - Closed: canonical finite facts, distinct under native equality, with their distinct-valued columns as keys
 *   (finiteFacts). InputSet: its complete heading, deduplicated on entry (deduplicatedInput); a membership's row, one
 *   fact by construction, at most one row. Delta: its relation's immediate keys.
 * - MatchRegion: an occurrence is identified when its source's table, embedded over the variables it binds, reaches
 *   its row, constants and columns fixed per evaluation included, and a candidate is a key when it identifies every
 *   occurrence (a key from each input jointly identifies a pair; a left key alone survives only with at most one
 *   matching right row). Unbound key columns lose the key.
 * - Filter keeps its input's keys and can fix key components. ProjectSet keeps a key whose every column
 *   is copied, equal to a copied column, fixed, or injectively represented (injective.ts).
 * - SemiJoin and AntiJoin keep the left's keys and multiplicity, and MarkJoin too, the left columns its condition
 *   reads determining its mark. Intersect and Difference, in their set
 *   forms, establish the whole heading; in an ALL form they keep a unique side's keys.
 * - Union: a candidate is a key when it is a key of every arm and every two arms are told apart by a literal both
 *   fix on one of its columns, which every arm carries at the union's type, so the arms' coerced rows are pairwise
 *   disjoint; as UNION it also establishes the whole heading.
 * - Take and the other bounded or ordered forms keep their input's keys; take(1) is at most one row.
 * - Group and OrderedSetAggregate: the complete grouping key. Window adds partition plus ordinal for
 *   row_number. Produce keeps its input's carried keys, a range difference or pack with its produced
 *   range. Recursive under UNION, and its SelfRef working table, are their whole state; the Recursive
 *   only through its own UNION, which is therefore never proved redundant.
 * - A lateral source's keys and fixed columns hold per outer row: their justifications name the outer
 *   columns they vary with, and the region binding those columns turns them into dependencies on its variables.
 * - Attach is its parent unchanged; Forbid its violation query.
 *
 * Every node realized with an exact duplicate-eliminating operator also has its whole heading as a key
 * (exactDeduplication), but a relation parameter, whose facts are a set by their identity under every realization
 * (DraftDedup), and a node proved to have at most one row has the empty key. A key is an identification in
 * the node's dependency table (fds.ts Dependencies), never one entry of a list of keys.
 */
export const physicalPropsOf = (node: RelNode, cx: RuleContext): PhysicalProps => {
	switch (node.kind) {
		case "Base":
			return leafProps(node, cx, () => baseProps(node, cx))
		case "Closed":
			return closedProps(node, cx)
		case "InputSet": {
			const input = node.input
			if (input.kind === "row") {
				return atMostOneFact(node, cx)
			}
			const columns = node.heading.map((c) => c.name)
			const fds = new DependencyDraft(columns)
			/**
			 * A parameter's facts are delivered as they are, so two that differ in a float's zero's sign alone are two rows
			 * PostgreSQL's equality holds equal (logical/props.ts Distinctness): its whole heading identifies its rows only
			 * where every column's equality is identity (ir/scalar.ts equalityIsIdentity).
			 */
			const apart = node.heading.some((c) => !equalityIsIdentity(c.type))
			const facts = placeholderFacts(node)
			if (!apart && facts !== "unproved") {
				fds.identify(columns, facts)
			}
			return finish(node, cx, {
				fds,
				fixed: new Map(),
				dedup: { kind: "facts" },
				maxCard: unbounded
			})
		}
		case "Call":
			return callProps(node, cx)
		case "Context":
			return atMostOneFact(node, cx)
		case "Delta":
			return leafProps(node, cx, () => deltaProps(node, cx))
		case "MatchRegion":
			return regionProps(node, cx)
		case "Filter":
			return filterProps(node, cx)
		case "ProjectSet":
			return projectProps(node, cx)
		case "SemiJoin":
		case "AntiJoin":
			return semiProps(node, cx)
		case "MarkJoin":
			return markProps(node, cx)
		case "Intersect":
		case "Difference": {
			const left = cx.props(node.left)
			const s = node.kind === "Intersect" ? inheritSame(node, left) : extendSame(node, left)
			let maxCard = left.maxCard
			if (node.kind === "Intersect") {
				const right = cx.props(node.right)
				inherit(s.fds, s.fixed, right, sameName(s.fds), "right", rowAttribute)
				maxCard = leastCardinality([left.maxCard, right.maxCard])
			}
			return finish(node, cx, {
				fds: s.fds,
				fixed: s.fixed,
				maxCard,
				dedup: placed
			})
		}
		case "Union":
			return unionProps(node, cx)
		case "Take":
			return takeProps(node, cx)
		case "Group":
		case "OrderedSetAggregate":
			return groupProps(node, cx)
		case "Window": {
			const input = cx.props(node.input)
			const s = extendSame(node, input)
			if (node.fn === "rowNumber") {
				s.fds.identify(
					[...node.partition, node.out],
					withReason(ownPremise(node), ["uniqueOrdinal"])
				)
			}
			return finish(node, cx, {
				fds: s.fds,
				fixed: s.fixed,
				maxCard: input.maxCard,
				dedup: placed
			})
		}
		case "Produce":
			return produceProps(node, cx)
		case "Recursive":
		case "SelfRef": {
			const recursive = node.kind === "Recursive" ? node.id : node.recursive
			const columns = node.heading.map((c) => c.name)
			const fds = new DependencyDraft(columns)
			const closure = (cx.placed(recursive) ?? defaultRealizationOf("Recursive")) === "distinct"
			const just = withReason(
				joinJustifications([
					justify({ premises: [nodePremise(recursive)] }),
					comparing(node.heading.map((c) => c.type))
				]),
				["globalRecursiveClosure"]
			)
			/**
			 * The recursive UNION is the Recursive node's own exact duplicate elimination: its whole state is a key
			 * only through that realization (finish), never a proof that the UNION is redundant, which would be
			 * circular and would admit recursive UNION ALL. The working table a SelfRef reads is deduplicated by
			 * the recursive UNION, which stays in place.
			 */
			const working = node.kind === "SelfRef" && closure
			if (working) {
				fds.identify(columns, just)
			}
			return finish(node, cx, {
				fds,
				fixed: new Map(),
				dedup: node.kind === "Recursive" ? { kind: "recursiveUnion", just } : placed,
				maxCard: unbounded
			})
		}
		case "ApproximateNearest":
		case "OrderedResult":
		case "Step": {
			const input = cx.props(node.kind === "ApproximateNearest" ? node.source : node.input)
			const s = extendSame(node, input)
			const maxCard =
				node.kind === "ApproximateNearest"
					? leastCardinality([input.maxCard, takeCard(node.take, node)])
					: input.maxCard
			return finish(node, cx, {
				fds: s.fds,
				fixed: s.fixed,
				maxCard,
				dedup: placed
			})
		}
		case "Attach":
		case "Forbid": {
			const input = cx.props(node.kind === "Attach" ? node.parent : node.violation)
			return {
				...input,
				node: node.id,
				kind: node.kind,
				realization: realizationOf(cx.placed, node)
			}
		}
	}
}

/**
 * A scan's declared key, installed as `constraint` and justified by `just`, over the scan's `columns`: it identifies
 * the scan's row and determines its columns, and, for a nonoverlap key, its other columns and one point of each of its
 * ranges determine the row's columns too, since at most one fact's ranges hold them.
 */
const declareKey = (
	fds: DependencyDraft,
	columns: ReadonlyArray<FieldName>,
	constraint: KeyConstraint,
	just: Justification
): void => {
	const k = constraint.columns
	fds.imply(k, columns, just)
	fds.identify(k, just)
	if (constraint.ranges.length > 0) {
		fds.implyAt(
			k.filter((c) => !constraint.ranges.includes(c)),
			constraint.ranges,
			columns,
			just
		)
	}
}

/**
 * A world relation's keys are what its definition proves (annotate rewrote them from analysis/derived/world.ts):
 * the view's own, which hold at every statement, as its definition's base keys and groups do, and which no
 * constraint installs, so they rest on the node itself. A catalog key of the same name belongs to another
 * relation.
 */
const baseProps = (node: NodeOf<"Base">, cx: RuleContext): PhysicalProps => {
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const declared = [node.primaryKey, ...node.keys]
	for (const k of declared) {
		if (node.relationKind === "world") {
			const just = withReason(
				joinJustifications([
					justify({ premises: [nodePremise(node.id)], context: "immediate" }),
					nativeComparison(node.heading, k)
				]),
				["inheritedDerivedKey"]
			)
			fds.imply(k, columns, just)
			fds.identify(k, just)
			continue
		}
		catalogKey(
			fds,
			columns,
			node,
			cx,
			k,
			node.relationKind === "derived" ? "inheritedDerivedKey" : "retainedPrimaryKey"
		)
	}
	return finish(node, cx, {
		fds,
		fixed: new Map(),
		maxCard:
			node.relationKind === "world"
				? unbounded
				: leastCardinality(
						declared.map((k) =>
							keyCardinality(
								k.map((c) => typeIn(node, c)),
								ownPremise(node)
							)
						)
					),
		dedup: placed
	})
}

/** The type of the column `name` of `node`'s heading. */
const typeIn = (node: NodeOf<"Base">, name: FieldName): ScalarType =>
	defined(
		node.heading.find((c) => c.name === name),
		`the key column ${name} of ${node.relation}, a column of its heading`
	).type

/**
 * The key `k` of a stored relation `node` reads, a Base's or a Delta's, declared where the catalog holds its constraint,
 * on that constraint's evidence and the native comparison of its columns, citing `reason`; nothing where it holds none.
 */
const catalogKey = (
	fds: DependencyDraft,
	columns: ReadonlyArray<FieldName>,
	node: NodeOf<"Base" | "Delta">,
	cx: RuleContext,
	k: ReadonlyArray<FieldName>,
	reason: ElisionReason
): void => {
	const constraint = cx.catalog.keyConstraint(node.relation, k)
	if (constraint !== undefined) {
		declareKey(
			fds,
			columns,
			constraint,
			withReason(
				joinJustifications([justify(keyEvidence(constraint)), nativeComparison(node.heading, k)]),
				[reason]
			)
		)
	}
}

const closedProps = (node: NodeOf<"Closed">, cx: RuleContext): PhysicalProps => {
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	const rows = node.rows
	const facts = withReason(justify({ premises: [nodePremise(node.id)], context: "queryLocal" }), [
		"finiteFacts"
	])
	const rowKeys = new TupleMap<ReadonlyArray<EqualityKey>, ReadonlyArray<TypedLiteral>>()
	for (const r of rows) {
		rowKeys.set(
			r.map((v) => nativeEqualityKey(v)),
			r
		)
	}
	if (rowKeys.size === rows.length) {
		fds.identify(columns, joinJustifications([facts, comparing(node.heading.map((c) => c.type))]))
	}
	for (const [i, { name: c, type }] of node.heading.entries()) {
		const literals = closedColumn(node, i)
		const values = literals.map(nativeEqualityKey)
		if (new Set(values).size === values.length && rows.length > 0) {
			const just = joinJustifications([facts, comparing([type])])
			fds.identify([c], just)
			fds.imply([c], columns, just)
		}
		/** A column fixed to its literal holds that literal itself in every fact, a float's zero of one sign. */
		const [literal] = literals
		const [key] = values
		if (
			literal !== undefined &&
			key !== undefined &&
			new Set(literals.map(canonicalTextOf)).size === 1
		) {
			fds.fix(c, facts)
			fixed.set(c, [{ fixed: { kind: "literal", literal, key }, just: facts }])
		}
	}
	return finish(node, cx, {
		fds,
		fixed,
		maxCard: atMost(BigInt(rows.length), ownPremise(node)),
		dedup: placed
	})
}

/**
 * A Delta: one side of a relation's change, read in its write's transaction: inside the one statement that makes it
 * whole, from the rows its RETURNING returns, where the read-back rides that statement (write/readback/deltas.ts
 * deltaCte); after the last stratum, from the carrier that statement filled from those rows (write/readback/deltas.ts
 * carriedStash); and empty, for a side no statement makes. Each of the relation's keys is a key of it, since every row
 * of delta.added(R) was a row of R once its statement wrote it and every row of delta.removed(R) one before, and every
 * key of a stored relation is non-deferrable (physical/ddl/tables.ts), so PostgreSQL checks it as each row is written,
 * before RETURNING returns the row, which is the row a carried side's carrier holds; the write oracle's
 * state-comparison carrier holds a relation's facts, a set by its key (write/carriers relationCarrier). A delta that
 * came to hold one fact twice, or two facts at one key, refuses the write with 23505 before any read-back reads it.
 */
const deltaProps = (node: NodeOf<"Delta">, cx: RuleContext): PhysicalProps => {
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	for (const k of deltaRowKeys(node.rows)) {
		catalogKey(fds, columns, node, cx, k, "retainedPrimaryKey")
	}
	return finish(node, cx, {
		fds,
		fixed: new Map(),
		dedup: placed,
		maxCard: unbounded
	})
}

/**
 * A rule region.
 *
 * A column fixed to one column of this region equals it. Every occurrence identified identifies the region's row: a key
 * from each occurrence jointly identifies a tuple of them, and a key reached only through another occurrence's
 * variables is a one-to-one join (fds.ts annotateJoin).
 */
const regionProps = (node: NodeOf<"MatchRegion">, cx: RuleContext): PhysicalProps => {
	const varType = new Map(node.vars.map((v) => [v.name, v.type]))
	const universe = node.vars.map((v) => v.name)
	const fds = new DependencyDraft(universe)
	const fixed = new Map<FieldName, FixedFacts>()
	const locals = regionLocals(node)
	const joined: Array<JoinedOccurrence> = []
	const cards: Array<Cardinality> = []
	const eqJust = (vars: ReadonlyArray<FieldName>) =>
		comparing(
			vars.flatMap((v) => {
				const t = varType.get(v)
				return t === undefined ? [] : [t]
			})
		)
	/** The variable a column of a local node is bound to: the region's own column, or an occurrence's binding. */
	const varOf = (n: NodeId, column: FieldName): FieldName | undefined => {
		if (n === node.id) {
			return universe.includes(column) ? column : undefined
		}
		const [occ, ...others] = node.occurrences.filter((o) => o.source.id === n)
		if (occ === undefined || others.length > 0) {
			return undefined
		}
		return occ.bindings.find((x) => x.column === column)?.var.name
	}
	/** The variable a fixed value is bound to where it is a column of a local node bound to one: an outer value's. */
	const equalVar = (value: Fixed): FieldName | undefined => {
		switch (value.kind) {
			case "outer":
				return varOf(value.node, value.column)
			case "literal":
			case "param":
			case "expr":
				return undefined
		}
	}
	const fixVar = (v: FieldName, fact: FixedFact): void => {
		fixColumn({ fds, fixed }, v, fact.just, fact)
	}
	/**
	 * A fact of an occurrence's source may vary with rows of this region: a lateral source reads the region's heading
	 * or an earlier occurrence's source. It then holds per value of the variables those columns are bound to, which
	 * join the fact's determinants, and it no longer varies with them (fixing a component is valid only within the
	 * evaluation it is fixed for). Undefined when such a column is bound to no variable: the fact then holds for no
	 * value this region knows, and is dropped.
	 */
	const localize = (
		just: Justification
	): { readonly vars: ReadonlyArray<FieldName>; readonly just: Justification } | undefined => {
		const r = resolveOuter(just, (n) => holdsLabel(node, n))
		const vars: Array<FieldName> = []
		for (const o of r.bound) {
			const v = varOf(o.node, o.column)
			if (v === undefined) {
				return undefined
			}
			if (!vars.includes(v)) {
				vars.push(v)
			}
		}
		return { vars, just: r.just }
	}
	/**
	 * An occurrence's facts, its source's table embedded under the namespace of its place among the region's
	 * occurrences, which no other occurrence of the region shares.
	 */
	const occurrence = (o: NodeOf<"MatchRegion">["occurrences"][number], place: number): void => {
		const src = cx.props(o.source)
		/**
		 * A key identifies the source's row within one evaluation, so it determines the variables the scan binds only
		 * together with what the evaluation varies with; nothing when that is a column bound to no variable.
		 */
		const evaluation = localize(evaluationReads(o.source))
		cards.push(src.maxCard)
		const colVar = new Map<FieldName, FieldName>()
		const bind = (column: FieldName, v: FieldName): void => {
			const prior = colVar.get(column)
			if (prior !== undefined) {
				fds.equate(prior, v, eqJust([prior, v]))
			} else {
				colVar.set(column, v)
			}
		}
		for (const b of o.bindings) {
			bind(b.column, b.var.name)
		}
		/**
		 * Source columns known per evaluation of the region given the variables listed (none when fixed outright), and
		 * the variables a lateral constant equals.
		 */
		const known = new Map<
			FieldName,
			{ readonly vars: ReadonlyArray<FieldName>; readonly just: Justification }
		>()
		/**
		 * A column fixed to the value `f` names: the variable it is bound to is fixed by it where it holds outright, and
		 * determined by the variables it is known from otherwise, and where the value is a column of this region's own
		 * nodes, the variable bound to the one determines the variable bound to the other, the two being one value; a
		 * column bound to no variable is known per evaluation.
		 */
		const fixedColumn = (c: FieldName, f: FixedFact): void => {
			const l = localize(f.just)
			if (l === undefined) {
				return
			}
			const v = colVar.get(c)
			if (v === undefined) {
				known.set(c, l)
				return
			}
			if (l.vars.length === 0) {
				fixVar(v, f)
				return
			}
			const just = joinJustifications([l.just, eqJust([v, ...l.vars])])
			fds.imply(l.vars, [v], just)
			const equal = equalVar(f.fixed)
			if (equal !== undefined) {
				fds.imply([v], [equal], just)
			}
		}
		/**
		 * Each constant, its column equal to its value under the column's native equality, as its value is represented
		 * among the region's columns.
		 */
		const constants = o.constants.map((c) => ({
			column: c.column,
			rep: valueRep(c.expr, locals)
		}))
		/** A constant a column of the region gives binds its column to that column's variable. */
		const bindConstant = (c: (typeof constants)[number]): void => {
			if (c.rep.kind !== "column") {
				return
			}
			const v = varOf(c.rep.node, c.rep.column)
			if (v !== undefined) {
				bind(c.column, v)
			}
		}
		/**
		 * A constant fixed per evaluation fixes its column as a fact of the source does (fixedColumn), on the column's
		 * equality with it: so a bound column's variable is fixed by it too, read after every constant has bound its
		 * column. A column bound to no variable is known per evaluation from what the value is known from.
		 */
		const fixConstant = (c: (typeof constants)[number]): void => {
			if (c.rep.kind !== "fixed") {
				return
			}
			const fact = c.rep.fact
			const v = colVar.get(c.column)
			if (v === undefined) {
				const l = localize(fact.just)
				if (l !== undefined) {
					known.set(c.column, l)
				}
				return
			}
			fixedColumn(c.column, {
				fixed: fact.fixed,
				just: joinJustifications([fact.just, eqJust([v])])
			})
		}
		for (const c of constants) {
			bindConstant(c)
		}
		for (const c of constants) {
			fixConstant(c)
		}
		/**
		 * Each further value the source fixes a column to names the variable's value too, where it holds outright: the
		 * variable is fixed by it where nothing fixed it yet.
		 */
		const furtherFact = (c: FieldName, f: FixedFact): void => {
			const l = localize(f.just)
			const v = colVar.get(c)
			if (l === undefined || v === undefined || l.vars.length > 0) {
				return
			}
			if (fixed.has(v)) {
				recordFact(fixed, v, f)
			} else {
				fixVar(v, f)
			}
		}
		for (const [c, [first, ...others]] of src.fixed) {
			fixedColumn(c, first)
			for (const f of others) {
				furtherFact(c, f)
			}
		}
		/**
		 * The occurrence's own row, which its source's identifications reach once embedded over the variables it binds:
		 * a column bound to a variable reads as that variable, a column known per evaluation as a hidden attribute of
		 * the occurrence determined by what it is known from, any other as a hidden attribute nothing determines. A
		 * dependency of a lateral source holds per value of the variables its outer columns are bound to (localize),
		 * which join its determinants, so a key per evaluation identifies the row only together with the outer row it
		 * was evaluated for.
		 */
		const ns = `occurrence${place}`
		const occurrenceRow = hiddenIn(ns, rowAttribute)
		for (const [c, k] of known) {
			if (!colVar.has(c)) {
				fds.implyWithin(ns, k.vars, [hiddenIn(ns, c)], k.just)
			}
		}
		fds.embed(src.dependencies, {
			namespace: ns,
			column: (c) => {
				const v = colVar.get(c)
				return v === undefined ? [] : [{ column: v, just: structural }]
			},
			row: occurrenceRow,
			localize: (just) => {
				const l = localize(just)
				return l === undefined ? undefined : { from: l.vars, just: l.just }
			}
		})
		const scanVars = [...new Set(colVar.values())]
		if (evaluation !== undefined) {
			fds.implyWithin(ns, [occurrenceRow, ...evaluation.vars], scanVars, evaluation.just)
		}
		joined.push({ row: occurrenceRow, origin: embeddedIn(ns, ownOrigin) })
	}
	for (const [place, o] of node.occurrences.entries()) {
		occurrence(o, place)
	}
	const correlate = (c: NodeOf<"MatchRegion">["correlated"][number]): void => {
		const v = c.var.name
		const r = valueRep(c.expr, locals)
		if (r.kind === "column") {
			const w = varOf(r.node, r.column)
			if (w !== undefined) {
				fds.equate(v, w, eqJust([v, w]))
			}
			return
		}
		if (r.kind !== "fixed") {
			return
		}
		const l = localize(r.fact.just)
		if (l === undefined) {
			return
		}
		if (l.vars.length === 0) {
			fixVar(v, r.fact)
		} else {
			fds.imply(l.vars, [v], l.just)
		}
	}
	for (const c of node.correlated) {
		correlate(c)
	}
	for (const e of node.equalities) {
		const a = e.a.name
		const b = e.b.name
		fds.equate(a, b, eqJust([a, b]))
	}
	if (joined.length > 0) {
		fds.identifyByJoin(joined, structural)
	}
	const draft: Draft = {
		fds,
		fixed,
		maxCard: productCardinality(cards),
		dedup: placed
	}
	return finish(node, cx, draft)
}

/** The input column an output expression injectively represents, with the coercions it passes through. */
const injectiveColumn = (
	e: ScalarExpr,
	input: NodeId
):
	| { readonly column: FieldName; readonly coercions: ReadonlyArray<CoercionIdentity> }
	| undefined => {
	if (e.kind === "column") {
		return e.column.node === input ? { column: e.column.name, coercions: [] } : undefined
	}
	if (e.kind !== "cast" && e.kind !== "domainCast") {
		return undefined
	}
	const [arg] = e.args
	const inner = injectiveColumn(arg, input)
	if (inner === undefined) {
		return undefined
	}
	if (e.kind === "domainCast") {
		return { column: inner.column, coercions: [...inner.coercions, `domain:${typeLabel(e.type)}`] }
	}
	if (!castInjective(arg.type, e.type)) {
		return undefined
	}
	return { column: inner.column, coercions: [...inner.coercions, castIdentity(arg.type, e.type)] }
}

const projectProps = (node: NodeOf<"ProjectSet">, cx: RuleContext): PhysicalProps => {
	const input = cx.props(node.input)
	const inputId = node.input.id
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	const locals = new Set([inputId])
	const reps = new Map<FieldName, Array<Rep>>()
	/** A computed output, the input columns it reads, and what else it varies with: the outer columns it reads. */
	const computed: Array<{
		readonly out: FieldName
		readonly reads: ReadonlyArray<FieldName>
		readonly just: Justification
	}> = []
	for (const o of node.out) {
		const inj = injectiveColumn(o.expr, inputId)
		if (inj !== undefined) {
			const just =
				inj.coercions.length === 0
					? structural
					: withReason(justify({ coercions: inj.coercions }), ["injectiveRepresentation"])
			reps.getOrInsertComputed(inj.column, () => []).push({ column: o.name, just })
			continue
		}
		const r = valueRep(o.expr, locals)
		if (r.kind === "fixed") {
			fds.fix(o.name, r.fact.just)
			fixed.set(o.name, [r.fact])
			continue
		}
		computed.push({
			out: o.name,
			reads: readColumns(o.expr, inputId),
			just: justify({ outer: columnRefs(o.expr).filter((c) => c.node !== inputId) })
		})
	}
	/** Copies of equal input columns are equal; inherit maps the rest. */
	const repsOf = (c: FieldName): ReadonlyArray<Rep> => reps.get(c) ?? []
	inherit(fds, fixed, input, repsOf, "input", rowAttribute)
	/** The columns a computed column is determined by, and why; none when a column it reads is not represented. */
	const determinants = (
		c: (typeof computed)[number]
	):
		| { readonly from: ReadonlyArray<FieldName>; readonly just: ReadonlyArray<Justification> }
		| undefined => {
		const from: Array<FieldName> = []
		const just: Array<Justification> = [c.just]
		for (const r of c.reads) {
			const f = input.fixed.get(r)
			if (f !== undefined) {
				just.push(f[0].just)
				continue
			}
			const rep = repsOf(r)[0]
			if (rep === undefined) {
				return undefined
			}
			from.push(rep.column)
		}
		return { from, just }
	}
	for (const c of computed) {
		const d = determinants(c)
		if (d !== undefined) {
			fds.imply(d.from, [c.out], joinJustifications(d.just))
		}
	}
	return finish(node, cx, {
		fds,
		fixed,
		maxCard: input.maxCard,
		dedup: placed
	})
}

/**
 * The literal a column is fixed to, with its fact's justification: the one literal among its values; none where they
 * hold no literal, or two, which no row holds at once.
 */
const literalFixed = (
	props: PhysicalProps,
	column: FieldName
): { readonly key: EqualityKey; readonly just: Justification } | undefined => {
	const [only, ...more] = (props.fixed.get(column) ?? []).flatMap((f) =>
		f.fixed.kind === "literal" ? [{ key: f.fixed.key, just: f.just }] : []
	)
	return more.length === 0 ? only : undefined
}

/**
 * A union's row is identified when every arm identifies its own and every two arms are told apart. Each arm's table is
 * embedded under its own namespace with every column hidden: an arm's dependencies hold among its rows only, so a
 * union column determines the arm's copy of it, and nothing the arm derives flows back into the union's columns. Two
 * arms are told apart by a column each fixes to a different literal, which every arm carries at the union's own type
 * (a valid DAG's union columns have one type in every group, and a group's arms its heading), so the literals compare
 * under that type and the arms' coerced rows are pairwise disjoint.
 */
const unionProps = (node: NodeOf<"Union">, cx: RuleContext): PhysicalProps => {
	const columns = node.heading.map((c) => c.name)
	const arms = mapNonEmpty(unionArms(node.groups), (a) => ({ arm: a, props: cx.props(a) }))
	const unionType = new Map(node.heading.map((c) => [c.name, c.type]))
	const disjoint = withReason(justify({ premises: [nodePremise(node.id)] }), ["disjointArms"])
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	for (const c of columns) {
		/** Each value the first arm fixes the column to that every arm does, with every arm's fact of it. */
		const [first, ...others] = (arms[0].props.fixed.get(c) ?? []).flatMap(
			(f): ReadonlyArray<FixedFact> => {
				if (f.fixed.kind === "expr") {
					return []
				}
				const facts = arms.map((a) =>
					a.props.fixed.get(c)?.find((g) => fixedEqual(g.fixed, f.fixed))
				)
				return facts.every((g) => g !== undefined)
					? [{ fixed: f.fixed, just: joinJustifications(facts.map((g) => g.just)) }]
					: []
			}
		)
		if (first !== undefined) {
			fds.fix(c, first.just)
			fixed.set(c, [first, ...others])
		}
	}
	const identifiedBy: Array<string> = []
	for (const [i, a] of arms.entries()) {
		const ns = `arm${i}`
		fds.embed(a.props.dependencies, {
			namespace: ns,
			column: () => [],
			row: hiddenIn(ns, rowAttribute),
			localize: asTheyAre
		})
		for (const c of a.props.columns) {
			if (unionType.has(c)) {
				fds.imply([c], [hiddenIn(ns, c)], structural)
			}
		}
		identifiedBy.push(hiddenIn(ns, rowAttribute))
	}
	for (const [i, x] of arms.entries()) {
		for (const [j, y] of arms.entries()) {
			if (j <= i) {
				continue
			}
			const apart = hiddenIn(`apart${i}.${j}`, rowAttribute)
			for (const c of columns) {
				const type = unionType.get(c)
				const lx = literalFixed(x.props, c)
				const ly = literalFixed(y.props, c)
				if (type !== undefined && lx !== undefined && ly !== undefined && lx.key !== ly.key) {
					fds.imply([c], [apart], joinJustifications([lx.just, ly.just, comparing([type])]))
				}
			}
			identifiedBy.push(apart)
		}
	}
	fds.identify(identifiedBy, arms.length > 1 ? disjoint : structural)
	const maxCard = sumCardinality(arms.map((a) => a.props.maxCard))
	return finish(node, cx, {
		fds,
		fixed,
		maxCard,
		dedup: placed
	})
}

/**
 * Only the group key is carried from the input: an aggregate output may reuse the name of an input column that is
 * not a key, and carries none of its facts.
 */
const groupProps = (
	node: NodeOf<"Group"> | NodeOf<"OrderedSetAggregate">,
	cx: RuleContext
): PhysicalProps => {
	const input = cx.props(node.input)
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	inherit(
		fds,
		fixed,
		input,
		(c) => (node.keys.includes(c) && fds.has(c) ? [{ column: c, just: structural }] : []),
		"input",
		hiddenIn("input", rowAttribute)
	)
	const just = withReason(
		joinJustifications([ownPremise(node), nativeComparison(node.heading, node.keys)]),
		["groupedOutputKey"]
	)
	fds.imply(
		node.keys,
		columns.filter((c) => !node.keys.includes(c)),
		just
	)
	fds.identify(node.keys, just)
	return finish(node, cx, {
		fds,
		fixed,
		maxCard: node.keys.length === 0 ? atMost(1n, ownPremise(node)) : unbounded,
		dedup: placed
	})
}

/**
 * A producer of at most one range per input fact (ir/rel.ts piecesPerBinding), an intersection or a range from its ends,
 * keeps the input's carried keys: each of its rows is one of the input's. The pieces of a difference are several per
 * input fact, told apart by the produced range. A pack's rows are keyed by the carried columns and the component, the
 * grouped-output key: the GROUP BY makes the carried columns a key of its groups, and the components unnest yields of
 * one group's multirange are disjoint, so one carried value holds each component once.
 */
const produceProps = (node: NodeOf<"Produce">, cx: RuleContext): PhysicalProps => {
	const input = cx.props(node.input)
	const columns = node.heading.map((c) => c.name)
	const fds = new DependencyDraft(columns)
	const fixed = new Map<FieldName, FixedFacts>()
	const carried = (c: FieldName): ReadonlyArray<Rep> =>
		node.carried.includes(c) && fds.has(c) ? [{ column: c, just: structural }] : []
	const pieces = piecesPerBinding[node.producer]
	const one = pieces === "atMostOne"
	const inputRow = one ? rowAttribute : hiddenIn("input", rowAttribute)
	inherit(fds, fixed, input, carried, "input", inputRow)
	switch (pieces) {
		case "atMostOne":
			break
		case "many":
			fds.identify([inputRow, node.out], justify({ premises: [nodePremise(node.id)] }))
			break
		case "groupComponents": {
			const key = [...node.carried, node.out]
			fds.identify(
				key,
				withReason(joinJustifications([ownPremise(node), nativeComparison(node.heading, key)]), [
					"groupedOutputKey"
				])
			)
			break
		}
	}
	return finish(node, cx, {
		fds,
		fixed,
		maxCard: one ? input.maxCard : unbounded,
		dedup: placed
	})
}
