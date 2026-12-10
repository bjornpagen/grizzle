/** What the property of drawn-domains.test.ts reads: its space, the domain each case declares and the rule it restates. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Number as Num } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { domain, drawn, int4 } from "#compiler/public/fields.ts"

/** The comparisons a domain's predicate states of its VALUE against a literal. */
const compareOps = ["ge", "gt", "le", "lt", "eq", "ne"] as const

/** The literals a comparison or a BETWEEN reads: one below 0, 0, 1 and one past them. */
const literals = [-1, 0, 1, 5] as const

type Literal = (typeof literals)[number]

/** One conjunct of a domain's predicate: VALUE compared with a literal, or VALUE BETWEEN two. */
type Atom =
	| { readonly kind: "compare"; readonly op: (typeof compareOps)[number]; readonly c: Literal }
	| { readonly kind: "between"; readonly low: Literal; readonly high: Literal }

/** A domain over int4 whose predicate is one conjunct or the conjunction of two. */
interface DrawnDomainCase {
	readonly atoms: readonly [Atom] | readonly [Atom, Atom]
}

const atomGen: Gen<Atom> = (source) =>
	source.draw(element(["compare", "between"] as const)) === "compare"
		? {
				kind: "compare",
				op: source.draw(element(compareOps)),
				c: source.draw(element(literals))
			}
		: {
				kind: "between",
				low: source.draw(element(literals)),
				high: source.draw(element(literals))
			}

export const drawnDomainGen: Gen<DrawnDomainCase> = (source) => {
	const first = source.draw(atomGen)
	return source.draw(element([1, 2] as const)) === 1
		? { atoms: [first] }
		: { atoms: [first, source.draw(atomGen)] }
}

/** Whether `n` satisfies `atom`, as PostgreSQL reads the comparison. */
const holds = (atom: Atom, n: number): boolean => {
	switch (atom.kind) {
		case "between":
			return Num.between(n, { minimum: atom.low, maximum: atom.high })
		case "compare":
			switch (atom.op) {
				case "ge":
					return n >= atom.c
				case "gt":
					return n > atom.c
				case "le":
					return n <= atom.c
				case "lt":
					return n < atom.c
				case "eq":
					return n === atom.c
				case "ne":
					return n !== atom.c
			}
	}
}

/**
 * The rule restated: a family draws 0, then each number one past the last, so a drawn type holds 0 and each number
 * below any it holds. Every literal lies within -1 … 5, so the numbers 0 … 6 decide it.
 */
export const countsFromZero = (c: DrawnDomainCase): boolean => {
	const held = Arr.map(Arr.range(0, 6), (n) => Arr.every(c.atoms, (a) => holds(a, n)))
	return held[0] && Arr.every(held, (h, i) => i === 0 || !h || held[i - 1] === true)
}

const drawnKey = Symbol("DrawnDomain")

/** The case's domain over int4, each conjunct a comparison or a BETWEEN of VALUE. */
const domainOf = (c: DrawnDomainCase) =>
	domain(drawnKey, "DrawnDomain", int4, (n) => {
		const term = (atom: Atom) => {
			switch (atom.kind) {
				case "between":
					return Logic.between(n, atom.low, atom.high)
				case "compare":
					return Logic[atom.op](n, atom.c)
			}
		}
		return c.atoms.length === 1 ? term(c.atoms[0]) : Logic.and(Arr.map(c.atoms, term))
	})

/** drawn(type) over the case's domain. */
export const drawnOf = (c: DrawnDomainCase) => drawn(domainOf(c), drawnKey)

/** A case as a label: its conjuncts. */
export const caseText = (c: DrawnDomainCase): string =>
	Arr.join(
		Arr.map(c.atoms, (a) =>
			a.kind === "between" ? `between(${a.low}, ${a.high})` : `${a.op}(${a.c})`
		),
		" and "
	)
