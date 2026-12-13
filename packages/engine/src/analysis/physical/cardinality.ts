import { type Justification, joinJustifications } from "#compiler/analysis/physical/fds.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"

/**
 * An upper bound on how many rows a relation has: at most `rows`, on what proves it (`just`: a take's or a filter's
 * own node, a closed relation's rows, a key's proof of the empty set, the bounds a sum or a product joins), or none
 * known. Bounds are ordered as the naturals with infinity above them, and every way the analyses combine them is
 * stated here once, each joining the justifications its bound rests on, so a bound a parent reads carries its grounds
 * as a key's proof does (analysis/physical/rules.ts finish).
 */
export type Cardinality =
	| { readonly kind: "atMost"; readonly rows: bigint; readonly just: Justification }
	| { readonly kind: "unbounded" }

export const unbounded: Cardinality = Object.freeze({ kind: "unbounded" })

export const atMost = (rows: bigint, just: Justification): Cardinality => ({
	kind: "atMost",
	rows,
	just
})

/** The tightest of several bounds on one relation (its input's, a take's, a key's): the least, the first of equals. */
export const leastCardinality = (bounds: ReadonlyArray<Cardinality>): Cardinality =>
	bounds.reduce<Cardinality>(
		(a, b) => (a.kind === "unbounded" ? b : b.kind === "unbounded" ? a : b.rows < a.rows ? b : a),
		unbounded
	)

/** The bound of a concatenation of relations: the sum of theirs, on all of theirs; unbounded when any is. */
export const sumCardinality = (bounds: ReadonlyArray<Cardinality>): Cardinality => {
	let rows = 0n
	const justs: Array<Justification> = []
	for (const b of bounds) {
		if (b.kind === "unbounded") {
			return unbounded
		}
		rows += b.rows
		justs.push(b.just)
	}
	return atMost(rows, joinJustifications(justs))
}

/**
 * The bound of a product of relations: the product of theirs, on all of theirs; an empty factor bounds it at none
 * whatever the others are, on that factor's own, and otherwise it is unbounded when any factor is.
 */
export const productCardinality = (bounds: ReadonlyArray<Cardinality>): Cardinality => {
	let rows = 1n
	let open = false
	const justs: Array<Justification> = []
	for (const b of bounds) {
		if (b.kind === "unbounded") {
			open = true
		} else if (b.rows === 0n) {
			return b
		} else {
			rows *= b.rows
			justs.push(b.just)
		}
	}
	return open ? unbounded : atMost(rows, joinJustifications(justs))
}

/**
 * How many values a column of type `t` holds, on `just`: a boolean's two, a closed id's codes (the subset it names, or
 * its roster's every live handle), each through its domains to their base; no bound for a type of any other carrier,
 * whose values no declaration counts.
 */
export const domainCardinality = (t: ScalarType, just: Justification): Cardinality => {
	const base = baseOf(t)
	return base.carrier === "bool"
		? atMost(2n, just)
		: base.carrier === "code"
			? atMost(BigInt((base.only ?? base.roster.handles).length), just)
			: unbounded
}

/**
 * The rows a key of columns of `types` lets a relation hold, on `just`: the product of their domains (a key holds each
 * combination of its columns' values at most once), unbounded where a column's domain is; one row for the empty key.
 */
export const keyCardinality = (
	types: ReadonlyArray<ScalarType>,
	just: Justification
): Cardinality => productCardinality(types.map((t) => domainCardinality(t, just)))
