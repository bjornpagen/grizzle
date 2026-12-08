import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	type AllenEntry,
	atomOperands,
	literalAtom,
	literalNegated,
	type RangeOperator
} from "#compiler/allen/atoms.ts"
import { type KeyLiteral, keyLiteral } from "#compiler/allen/endpoints.ts"
import { type AllenMask, emptyAllenMask, fullAllenMask } from "#compiler/allen/mask.ts"
import { allenTable } from "#compiler/allen/table.generated.ts"

/**
 * The table's entry for a mask (AllenEntry). The table has an entry for every mask, so a miss is a defect. The check
 * stays: the 8192 entries are a generated file's, whose length no type spells and table.test.ts checks.
 */
export const allenEntry = (mask: AllenMask): AllenEntry => {
	const entry = allenTable[mask]
	if (entry === undefined) {
		defect(`an Allen table entry for mask ${mask}`)
	}
	return entry
}

/**
 * How one lowering spells a mask's predicate over range operands of type T: a truth value; a range literal, the range
 * operator `op` over its two operands in the operator's order, negated or not; a key literal `x(A) cmp y(B)` over the
 * ranges A and B; and the conjunction and disjunction of two or more parts.
 */
export interface AllenBuilder<T> {
	readonly constant: (value: boolean) => T
	readonly range: (op: RangeOperator, negated: boolean, first: T, second: T) => T
	readonly key: (literal: KeyLiteral, a: T, b: T) => T
	readonly and: (parts: ReadonlyArray<T>) => T
	readonly or: (parts: ReadonlyArray<T>) => T
}

/** The parts joined, or the one part alone. */
const joined = <T>(parts: ReadonlyArray<T>, join: (parts: ReadonlyArray<T>) => T): T => {
	const [first, ...rest] = parts
	return first !== undefined && rest.length === 0 ? first : join(parts)
}

/** A disjunction of conjunctions of literals L, each literal spelled by `spell`, in their order. */
const disjunction = <L, T>(
	cover: ReadonlyArray<ReadonlyArray<L>>,
	spell: (literal: L) => T,
	build: AllenBuilder<T>
): T =>
	joined(
		cover.map((conjunction) => joined(conjunction.map(spell), build.and)),
		build.or
	)

/** The masks whose predicate is a truth value: the empty one holds for no pair, the full one for every pair. */
const constants: ReadonlyMap<AllenMask, boolean> = new Map([
	[emptyAllenMask, false],
	[fullAllenMask, true]
])

/**
 * An Allen mask between two range expressions as a predicate, in every lowering that writes one: the mask's table entry
 * over the ranges `left` (A) and `right` (B), through one lowering's builder, which decides only how a truth value, a
 * literal, a conjunction and a disjunction are spelled. The IR's builder is allenExpr's (check/allen.ts), which the
 * checker's r.allen and the optimizer's Allen normal form both write and every lowering prints; the Allen reading's
 * recognizer is another (check/allen.ts spellingOf), so a predicate is its mask's spelling exactly where the one
 * spelling decided here builds it.
 *
 * The spelling comes from the shipped table; none is derived at compile time, and a mask is never widened to a broader
 * predicate and filtered. The empty and the full mask are truth values. Every other mask is its entry: a cover by key
 * arms, each arm a conjunction of key literals one B-tree of either range's keys seeks as one index condition, so a read
 * seeks each arm's rows from whichever range it drives; else its range formula, each disjunct carrying an unnegated
 * range operator a GiST index on the left range drives, the others rechecked on its candidate rows
 * (scripts/gen/allen/generate.ts).
 *
 * The two operands are any range-valued expressions: columns, a range parameter bound as the base range type, or a range
 * literal. The caller orders them as `r.allen(left, mask, right)` does.
 *
 * A range literal's operands are in its atom's order; a key literal's are A and B. A conjunction of one literal is that
 * literal, a disjunction of one conjunction is that conjunction, and the parts are built in the entry's order.
 */
export const buildAllen = <T>(mask: AllenMask, left: T, right: T, build: AllenBuilder<T>): T => {
	const constant = constants.get(mask)
	if (constant !== undefined) {
		return build.constant(constant)
	}
	const entry = allenEntry(mask)
	return "seeks" in entry
		? disjunction(entry.seeks, (code) => build.key(keyLiteral(code), left, right), build)
		: disjunction(
				entry,
				(literal) => {
					const atom = literalAtom(literal)
					const [first, second] = atomOperands(atom, left, right)
					return build.range(atom.op, literalNegated(literal), first, second)
				},
				build
			)
}
