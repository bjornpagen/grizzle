import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	AllenReading,
	allenExpr,
	joinedPair,
	type PairJoin,
	type PairPredicate,
	samePair,
	spelledBy,
	spellingOf
} from "#compiler/check/allen.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { topoOrder, mapRooted } from "#compiler/ir/dag.ts"
import { exprClosure, type ScalarExpr } from "#compiler/ir/expr.ts"
import type { RelDag, RootedDag } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { DagEditor } from "#compiler/lower/optimize/demand/editor.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"

/** The operands of one connective over one pair, in their order, beside the predicate they join to so far. */
interface PairSlot {
	readonly kind: "pair"
	joined: PairPredicate
	readonly members: Array<ScalarExpr>
}

type Slot = PairSlot | { readonly kind: "other"; readonly expr: ScalarExpr }

/** The normalization of the predicates of one editor's DAG. */
class Normalizer {
	readonly #editor: DagEditor
	readonly #reading = new AllenReading()

	constructor(editor: DagEditor) {
		this.#editor = editor
	}

	#emit(p: PairPredicate, bool: ScalarType): ScalarExpr {
		return allenExpr(p.mask, p.a.expr, p.b.expr, p.a.carrier, bool, (spec) =>
			this.#editor.expr(spec)
		)
	}

	/** `e` in Allen normal form: `e` itself where nothing in it changes. */
	normal(e: ScalarExpr): ScalarExpr {
		const whole = this.#reading.pair(e)
		if (whole !== undefined) {
			return spellingOf(whole).is(e) ? e : this.#emit(whole, e.type)
		}
		if (e.kind !== "op") {
			return e
		}
		const fn = nativeOp(e.op)?.fn
		if (fn !== "not" && fn !== "and" && fn !== "or") {
			return e
		}
		const args =
			fn === "not" ? e.args.map((a) => this.normal(a)) : this.#connective(e.args, fn, e.type)
		if (args.length === e.args.length && args.every((a, i) => a === e.args[i])) {
			return e
		}
		return this.#editor.expr({ ...e, args })
	}

	/**
	 * A connective's operands: those over one pair as their mask's spelling at the first one's place, where they are not
	 * it already; every other operand normalized inside.
	 */
	#connective(
		args: ReadonlyArray<ScalarExpr>,
		join: PairJoin,
		bool: ScalarType
	): ReadonlyArray<ScalarExpr> {
		const slots: Array<Slot> = []
		const pairs: Array<PairSlot> = []
		for (const arg of args) {
			const p = this.#reading.pair(arg)
			if (p === undefined) {
				slots.push({ kind: "other", expr: arg })
				continue
			}
			const slot = pairs.find((s) => samePair(s.joined, p))
			if (slot !== undefined) {
				slot.joined = joinedPair(slot.joined, p, join)
				slot.members.push(arg)
				continue
			}
			const made: PairSlot = { kind: "pair", joined: p, members: [arg] }
			pairs.push(made)
			slots.push(made)
		}
		return slots.flatMap((slot): ReadonlyArray<ScalarExpr> => {
			if (slot.kind === "other") {
				return [this.normal(slot.expr)]
			}
			return spelledBy(spellingOf(slot.joined), slot.members, join)
				? slot.members
				: [this.#emit(slot.joined, bool)]
		})
	}
}

/**
 * Whether a filter of `dag` states a pair predicate's leaf (check/allen.ts AllenReading): a comparison or membership of
 * range endpoints, or a range operator or comparison, between two ranges, what every normalization reads, so a DAG whose
 * filters state none is in Allen normal form as it stands, and its normal form builds no editor.
 */
const statesPair = (dag: RelDag): boolean => {
	const reading = new AllenReading()
	return topoOrder(dag).some(
		(node) =>
			node.kind === "Filter" && exprClosure([node.pred]).some((e) => reading.leaf(e) !== undefined)
	)
}

/**
 * `pred` in Allen normal form over the editor's DAG, or undefined where it is in normal form already.
 *
 * The Allen normal form of a filter's predicate: every boolean combination of predicates over one pair of ranges written
 * as its Allen mask's spelling (check/allen.ts allenExpr), the one the checker writes of r.allen.
 *
 * A predicate over one pair of ranges is its mask (check/allen.ts), so no spelling of a relation between two ranges is
 * a special case: written as the mask's spelling, its key literals are what a B-tree of either range's keys seeks and
 * its range operators what the access extraction reads as a range atom and a GiST index drives, where
 * `lower(card) > lower(month) AND upper(card) <= upper(month)` was two operands no one index condition states.
 *
 * - Within each conjunction and disjunction, the operands that are predicates over one unordered pair become one mask,
 *   oriented as the first of them states its pair: A is the range whose endpoint it compares first or tests as the
 *   point, or a range operator's or comparison's left range. Where they are its spelling already, one operand that is it
 *   or the operands of the spelling's connective in its order, they stay as they are, so r.allen as the checker wrote
 *   it is normal; else they become it, at the first one's place. Every other operand is normalized inside, and every
 *   other predicate is untouched.
 * - The empty mask is the false literal and the full mask the true literal, which folding (rules.ts simplify.fold)
 *   decides in its connective; every other mask is its table entry (allen/lower.ts buildAllen).
 * - An empty or full mask drops the evaluation of its operands, none of which raises.
 *
 * The spelling of a mask is a fixed point: its operands read back as the mask they spell, so a normal form's normal
 * form is itself. It runs in the optimized lowering only, as simplify.allen, one traversal over every filter at the
 * start of each simplification pass (rules.ts allenNormalForm), before every other rewrite reads the filter. The
 * conservative lowering, the differential's comparator, keeps every spelling as written, so the optimized-vs-conservative
 * differential judges the rewrite on every generated query that states one another way. The workload compiler reads
 * each query's checked IR in this normal form (allenNormalDag), so the access extraction plans the index the optimized
 * artifact's spelling is read through.
 */
export const allenNormal = (editor: DagEditor, pred: ScalarExpr): ScalarExpr | undefined => {
	const normal = new Normalizer(editor).normal(pred)
	return normal === pred ? undefined : normal
}

/**
 * A query's checked DAG with every filter's predicate in Allen normal form: what the access extraction reads of a
 * query, whose optimized lowering puts every filter in this form first.
 */
export const allenNormalDag = (dag: RootedDag): Result.Result<RootedDag, CompileError> =>
	statesPair(dag) ? normalizedDag(dag) : Result.ok(dag)

/** allenNormalDag over a DAG one of whose filters states a pair predicate (statesPair). */
const normalizedDag = (dag: RootedDag): Result.Result<RootedDag, CompileError> =>
	catchRefusal(() => {
		const editor = new DagEditor(dag)
		for (const cell of editor.topoOrder()) {
			const node = cell.current
			if (node.kind !== "Filter") {
				continue
			}
			const pred = allenNormal(editor, node.pred)
			if (pred !== undefined) {
				editor.set(cell, { ...node, pred })
			}
		}
		return editor.version === 0 ? dag : mapRooted(dag, editor.finished().root)
	})
