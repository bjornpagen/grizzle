import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr, Order } from "effect"
import {
	type AllenEntry,
	allenAtomCount,
	atomIndexable,
	atomLiterals,
	conjunctionHolds,
	literalAtom,
	literalNegated,
	type RangeConjunction,
	type RangeLiteral
} from "#compiler/allen/atoms.ts"
import {
	type KeyArm,
	type KeyCode,
	type KeyLiteral,
	keyCodes,
	keyLiteral,
	keyLiteralMask,
	type RangeKey
} from "#compiler/allen/endpoints.ts"
import { fullAllenMask } from "#compiler/allen/mask.ts"

/** A conjunction of literal codes L, the set of basic relations it holds for, and what it costs as a disjunct. */
interface Term<L extends number> {
	readonly holds: number
	readonly conjunction: ReadonlyArray<L>
	readonly cost: number
}

/** Lexicographic order of literal code lists; a proper prefix sorts first. */
const codeOrder: Order.Order<ReadonlyArray<number>> = Arr.makeOrder(Order.Number)

/** Cost order of two terms: the cheaper first, then code order. */
const costOrder: Order.Order<Term<number>> = Order.combine(
	Order.mapInput(Order.Number, (term: Term<number>) => term.cost),
	Order.mapInput(codeOrder, (term: Term<number>) => term.conjunction)
)

const termCodeOrder: Order.Order<Term<number>> = Order.mapInput(
	codeOrder,
	(term: Term<number>) => term.conjunction
)

/** The cheapest term of each nonempty set of relations among `terms`, by cost order, in code order. */
const cheapestBySet = <L extends number>(terms: Iterable<Term<L>>): ReadonlyArray<Term<L>> => {
	const best = new Map<number, Term<L>>()
	for (const term of terms) {
		const current = best.get(term.holds)
		if (term.holds !== 0 && (current === undefined || costOrder(term, current) < 0)) {
			best.set(term.holds, term)
		}
	}
	return Arr.sort(best.values(), termCodeOrder)
}

/**
 * The conjunction an assignment spells, read as eleven base-3 digits, one per atom: 0 leaves the atom out, 1 takes it,
 * 2 takes its negation. Its literals come in ascending code order.
 */
const assignmentConjunction = (assignment: number): RangeConjunction =>
	Arr.flatMap(atomLiterals, ([positive, negated], atom) => {
		const state = Math.floor(assignment / 3 ** atom) % 3
		return state === 0 ? [] : [state === 2 ? negated : positive]
	})

/** Whether a conjunction has an unnegated atom a GiST index on the left range can serve. */
const indexable = (conjunction: RangeConjunction): boolean =>
	Arr.some(
		conjunction,
		(literal) => !literalNegated(literal) && atomIndexable(literalAtom(literal))
	)

/**
 * The range-operator conjunctions with an indexable atom, in assignment order, each costing its literals.
 *
 * @yields each conjunction of range literals one of whose atoms an index serves, with the relations it holds for
 */
function* rangeTerms(): Generator<Term<RangeLiteral>> {
	for (let assignment = 0; assignment < 3 ** allenAtomCount; assignment++) {
		const conjunction = assignmentConjunction(assignment)
		if (indexable(conjunction)) {
			yield { holds: conjunctionHolds(conjunction), conjunction, cost: conjunction.length }
		}
	}
}

/** A side of a pair of ranges: A, the left range, or B. */
type Side = "A" | "B"

/** The key of each side a key literal compares: x of A and y of B. */
const keysOf = (literal: KeyLiteral): { readonly [S in Side]: RangeKey } => ({
	A: literal.x,
	B: literal.y
})

/** Whether a key literal fixes its keys, an equality, rather than ranging them. */
const fixes = (literal: KeyLiteral): boolean => literal.cmp === "eq"

/**
 * Whether one B-tree of `side`'s keys serves an arm as one index condition: its equalities' keys leading, then at most
 * one key it ranges, which none of them fixes, so the B-tree seeks the arm's rows and reads no other.
 */
const served = (arm: ReadonlyArray<KeyLiteral>, side: Side): boolean => {
	const keyOf = (literal: KeyLiteral) => keysOf(literal)[side]
	const fixed = new Set(Arr.map(Arr.filter(arm, fixes), keyOf))
	const ranged = new Set(
		Arr.map(
			Arr.filter(arm, (literal) => !fixes(literal)),
			keyOf
		)
	)
	return ranged.size <= 1 && Arr.every([...ranged], (key) => !fixed.has(key))
}

/**
 * What an arm costs beside its literals: more than every literal of any cover, so a cover of fewer arms is cheaper
 * whatever its literals, each arm an index scan of its own.
 */
const armWeight = 2 ** 16

/**
 * Every conjunction of key literals that extends `arm`, holding for the relations `holds`, by literals of codes from
 * `from` on, that a B-tree of each range's keys serves (`served`) and that holds for some relation, each costing an arm
 * and its literals. A conjunction no B-tree serves, or that holds for no relation, has no extension that does either, so
 * neither is extended: from the empty arm, every such conjunction of the twenty-five literals.
 *
 * @yields each such conjunction, before the conjunctions that extend it, with the relations it holds for
 */
function* keyArms(arm: KeyArm, holds: number, from: number): Generator<Term<KeyCode>> {
	for (const code of keyCodes) {
		const met = holds & keyLiteralMask(keyLiteral(code))
		const extended = [...arm, code]
		const literals = Arr.map(extended, keyLiteral)
		if (code >= from && met !== 0 && served(literals, "A") && served(literals, "B")) {
			yield { holds: met, conjunction: extended, cost: armWeight + extended.length }
			yield* keyArms(extended, met, code + 1)
		}
	}
}

/**
 * The lexicographically least cheapest cover of `mask` by `terms`, by their costs. Only sets inside the mask can be
 * disjuncts, and a set with a cheaper (or equally cheap and code-smaller) superset is never the better disjunct, so it
 * is dropped. The least cost of covering the uncovered relations, ignoring order, is memoized per mask; the search then
 * returns the first cover in code order within that minimum, which is the least sorted list of disjuncts.
 */
const minimize = <L extends number>(
	mask: number,
	terms: ReadonlyArray<Term<L>>
): ReadonlyArray<ReadonlyArray<L>> => {
	const inside = Arr.filter(terms, (term) => (term.holds & ~mask) === 0)
	const candidates = Arr.filter(
		inside,
		(term) =>
			!Arr.some(
				inside,
				(other) => other !== term && (term.holds & ~other.holds) === 0 && costOrder(other, term) < 0
			)
	)
	const memo = new Map<number, number>()
	const cost = (remaining: number): number => {
		if (remaining === 0) {
			return 0
		}
		const memoized = memo.get(remaining)
		if (memoized !== undefined) {
			return memoized
		}
		const low = remaining & -remaining
		const least = Arr.reduce(candidates, Number.MAX_SAFE_INTEGER, (min, term) =>
			(term.holds & low) === 0 ? min : Math.min(min, term.cost + cost(remaining & ~term.holds))
		)
		memo.set(remaining, least)
		return least
	}
	const search = (
		remaining: number,
		start: number,
		left: number
	): ReadonlyArray<ReadonlyArray<L>> | undefined => {
		if (remaining === 0) {
			return left === 0 ? [] : undefined
		}
		for (const [index, term] of candidates.entries()) {
			const next = remaining & ~term.holds
			if (index < start || next === remaining || term.cost + cost(next) > left) {
				continue
			}
			const rest = search(next, index + 1, left - term.cost)
			if (rest !== undefined) {
				return [term.conjunction, ...rest]
			}
		}
		return undefined
	}
	const cover = search(mask, 0, cost(mask))
	if (cover === undefined) {
		defect(`a cover of the Allen mask ${mask}`)
	}
	return cover
}

/** Whether the arms inside `mask` unite to it: whether it has a cover by key arms. */
const coveredByArms = (mask: number, arms: ReadonlyArray<Term<KeyCode>>): boolean =>
	Arr.reduce(arms, 0, (union, arm) => ((arm.holds & ~mask) === 0 ? union | arm.holds : union)) ===
	mask

/**
 * The offline Allen mask minimization: entry m spells mask m one of two ways, by what serves it.
 *
 * Where the key arms inside m unite to it, entry m is its cover by key arms (allen/endpoints.ts KeyCover), each arm a
 * conjunction of key literals: comparisons `x(A) cmp y(B)` of a key of A with one of B, cmp one of lt, le, eq, ge and
 * gt, the keys both endpoints or both the ranges themselves, which range_ops' B-tree class orders. An arm is a
 * conjunction one B-tree of either range's keys serves as one index condition: of A's keys, those its literals compare
 * of A, its equalities' keys leading and at most one key ranged past them, which none of them fixes; and likewise of
 * B's. So whichever range a read drives from, a B-tree of its keys seeks each arm's rows, an index scan per arm reading
 * the rows the arm holds of and no other. The cover is the one of fewest arms, then fewest literals, then the least in
 * code order.
 *
 * Every other mask's entry is its minimal range formula, in disjunctive normal form over the eleven atoms of
 * packages/engine/src/allen/atoms.ts (the nine range operators in both operand orders), under a fixed cost:
 *
 * 1. every disjunct contains an unnegated atom a GiST index on the left range can serve;
 * 2. then the fewest atom occurrences;
 * 3. then the fixed atom order: among formulas of equal cost, the one whose sorted list of disjuncts is
 *    lexicographically least, a disjunct being its ascending list of literal codes (atom * 2 + negated), so the earlier
 *    atom, and an atom's positive literal before its negation, wins.
 *
 * Both searches are exact. Every conjunction of literals is enumerated (each of the key literals one B-tree of either
 * range serves that some relation holds for, whose every prefix is one, and the 3^11 of the atoms), and for each set of
 * basic relations the cheapest conjunction is kept, ties broken by code order; a cover never needs any other spelling
 * of a set, because swapping a disjunct for a cheaper or code-smaller spelling of the same set lowers the cost or the
 * sorted list. For each mask, the cheapest cover of the mask by those sets is found by dynamic programming over the
 * uncovered relations, and a depth-first walk in code order, bounded by that minimum, returns the lexicographically
 * least cheapest cover.
 *
 * Every mask has an entry: a mask is a union of basic relations, and each basic relation has a range formula with an
 * indexable atom. The empty mask's is the empty cover, which no arm spells, and holds for no pair; it is refused at
 * compilation. The full mask emits no predicate, but its entry still holds its cover, so every entry is verified
 * uniformly.
 */
export const generateAllenTable = (): ReadonlyArray<AllenEntry> => {
	const ranges = cheapestBySet(rangeTerms())
	const arms = cheapestBySet(keyArms([], fullAllenMask, 0))
	return Arr.map(
		Array.from({ length: fullAllenMask + 1 }, (_, mask) => mask),
		(mask): AllenEntry =>
			coveredByArms(mask, arms) ? { seeks: minimize(mask, arms) } : minimize(mask, ranges)
	)
}

const renderCover = (cover: ReadonlyArray<ReadonlyArray<number>>): string =>
	`[${Arr.join(
		Arr.map(cover, (term) => `[${Arr.join(Arr.map(term, String), ", ")}]`),
		", "
	)}]`

const renderEntry = (entry: AllenEntry): string =>
	"seeks" in entry ? `{ seeks: ${renderCover(entry.seeks)} }` : renderCover(entry)

const tableHeader: ReadonlyArray<string> = [
	'import type { AllenEntry } from "#compiler/allen/atoms.ts"',
	"",
	"/**",
	" * The Allen mask table, written whole by `node scripts/gen/allen/main.ts` and never edited by hand. Entry m spells mask",
	" * m: `{ seeks: cover }`, a list of key arms, each a list of key literal codes (allen/endpoints.ts KeyCode), where the",
	" * key arms inside m unite to it; else its minimal range formula, a list of disjuncts, each a list of literal codes",
	" * `atom * 2 + negated` over the atoms of atoms.ts in their fixed order. Entry 0, the empty mask, is the empty cover and",
	" * is never lowered; entry 0x1fff, the full mask, holds its cover but lowers to no predicate.",
	" */",
	"// oxfmt-ignore",
	"export const allenTable: ReadonlyArray<AllenEntry> = ["
]

/**
 * The text of packages/engine/src/allen/table.generated.ts, one entry per line in mask order, which the formatter leaves
 * as written. The allen unit test regenerates the table and holds the committed one to it, entry for entry.
 */
export const allenTableSource = (): string => {
	const table = generateAllenTable()
	const entries = Arr.map(
		table,
		(entry, mask) => `\t${renderEntry(entry)}${mask === table.length - 1 ? "" : ","}`
	)
	return Arr.join([...tableHeader, ...entries, "] as const", ""], "\n")
}
