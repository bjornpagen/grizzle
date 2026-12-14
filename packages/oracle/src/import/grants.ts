/**
 * A v1 role's relation grants as Next's policies, the one mapping the v1 importer (logins.ts) and the v1-to-Next codemod
 * (scripts/codemod/rewrite.ts) both read, so the two never disagree: on Next a (principal, relation, operation) no policy
 * names is no access. Each grant holds exactly v1's privileges on its table (v1 engine physical/ddl/roles.ts, a role's
 * write of an entry by its mode): a whole read SELECT, an insert SELECT and INSERT, a write SELECT, INSERT, UPDATE and
 * DELETE. SELECT is a read of every attribute and UPDATE an update of every attribute, each over every tuple.
 */

import type { NonEmpty, Policy, PolicyRule } from "@bjornpagen/grizzle-schema/desc"
import { Array as Arr } from "effect"

/** A v1 role's grant of one relation, over the relation's attributes: its whole read, its insert, or its write. */
export interface Grant {
	readonly relation: string
	readonly kind: "whole" | "insert" | "write"
	readonly attributes: NonEmpty<string>
}

/** The operations each grant kind holds, v1's privileges in the order a GRANT names them. */
const OPERATIONS: Readonly<Record<Grant["kind"], NonEmpty<PolicyRule["kind"]>>> = {
	whole: ["read"],
	insert: ["read", "insert"],
	write: ["read", "insert", "update", "delete"]
}

/** One operation's rule over every tuple, an attribute list where the operation names one. */
const ruleOf = (kind: PolicyRule["kind"], attributes: NonEmpty<string>): PolicyRule => {
	switch (kind) {
		case "read":
			return { kind, attributes, using: { kind: "all" } }
		case "insert":
			return { kind, check: { kind: "all" } }
		case "update":
			return { kind, attributes, using: { kind: "all" }, check: { kind: "all" } }
		case "delete":
			return { kind, using: { kind: "all" } }
	}
}

/**
 * The policies `grants` give `principal`: each grant's operations on its relation, an operation two grants of one
 * relation both hold (a whole read beside an insert) once, in the grants' order.
 */
export const policiesOfGrants = (
	principal: string,
	grants: ReadonlyArray<Grant>
): ReadonlyArray<Policy> => {
	const seen = new Set<string>()
	return Arr.flatMap(grants, (g) =>
		Arr.flatMap(OPERATIONS[g.kind], (op) => {
			const key = `${g.relation}\u0000${op}`
			if (seen.has(key)) {
				return []
			}
			seen.add(key)
			return [{ principal, relation: g.relation, rule: ruleOf(op, g.attributes) }]
		})
	)
}
