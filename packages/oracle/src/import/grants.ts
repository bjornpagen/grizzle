/**
 * A v1 role's relation grants as Next's policies, the one mapping the v1 importer (logins.ts) and the v1-to-Next codemod
 * (scripts/codemod/rewrite.ts) both read, so the two never disagree. A Next policy states rows alone: each relation a
 * role's grants name is one policy over every tuple; which operations and attributes the principal's roles hold is
 * derived by the engine from the programs its logins serve.
 */

import type { NonEmpty, Policy } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr } from "effect"

/** A v1 role's grant of one relation, over the relation's attributes: its whole read, its insert, or its write. */
export interface Grant {
	readonly relation: string
	readonly kind: "whole" | "insert" | "write"
	readonly attributes: NonEmpty<string>
}

/** The policies `grants` give `principal`: one per relation they name, over every tuple, in the grants' order. */
export const policiesOfGrants = (
	principal: string,
	grants: ReadonlyArray<Grant>
): ReadonlyArray<Policy> => {
	const seen = new Set<string>()
	return Arr.flatMap(grants, (g) => {
		if (seen.has(g.relation)) {
			return []
		}
		seen.add(g.relation)
		return [{ principal, relation: g.relation, rows: { kind: "all" } }]
	})
}
