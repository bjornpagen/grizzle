/** What the property of form-claims.test.ts reads: its space, the stored definitions it forms and their forms. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { unwrap } from "#compiler/core/canonical.ts"
import { asChecked, CanonicalDigests, edgeValues, relNode } from "#compiler/ir/dag.ts"
import { Fold } from "#compiler/ir/fold.ts"
import type { MetaSpec, RelNode } from "#compiler/ir/rel.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { asDrafted, compile } from "#test/support/migrate/kit.ts"

/**
 * Top's definition over T(doc, at, a, b): T's facts, or those at `b` five (`five`), as they stand or a take of three
 * of them by `at` (`take`), a stated order the check completes under the logical analysis (check/complete.ts
 * completeStated), whose nodes then carry its claims.
 */
export type Definition = "facts" | "five" | "take" | "takeFive"

const definitions = [
	"facts",
	"five",
	"take",
	"takeFive"
] as const satisfies ReadonlyArray<Definition>

/**
 * What every node of Top's form claims, restated: nothing (rel.ts conservativeMeta's claims), or more than any proof
 * gives here, one row at most under the immediate context.
 */
export type Claims = "none" | "stronger"

const claimings = ["none", "stronger"] as const satisfies ReadonlyArray<Claims>

const claimed: { readonly [C in Claims]: MetaSpec } = {
	none: { logicalKeys: [], card: "many", context: "queryLocal" },
	stronger: { logicalKeys: [], card: "atMostOne", context: "immediate" }
}

/** A case: Top's definition, whether T holds a key of `b`, and the claims its form's nodes are restated under. */
export interface FormCase {
	readonly definition: Definition
	readonly keyed: boolean
	readonly claims: Claims
}

export const formCaseGen: Gen<FormCase> = (s) => ({
	definition: s.draw(element(definitions)),
	keyed: s.draw(element([false, true] as const)),
	claims: s.draw(element(claimings))
})

/** Top's canonical relation in `desc`, compiled as a draft. */
const canonicalTop = (desc: Parameters<typeof compile>[0]) =>
	compile(desc, asDrafted).checked.canonicalOf("Top")

/** Top's canonical relation in the schema of T, keyed (doc, at) and by `b` where `keyed`, and Top over it. */
const topOf = (definition: Definition, keyed: boolean) => {
	const T = relation("T", { doc: int4, at: int4, a: int4, b: int4 }, ["doc", "at"])
	const Document = unit("Document", { doc: int4 })
	const Base = schema("form_claims", [T], keyed ? [Document, key(on(T, "b"))] : [Document])
	const facts = query(Base).rule((r) => {
		const { doc, at, a } = v(T, "t")
		return r.match(T, { doc, at, a }).find({ doc, at, a })
	})
	const fives = query(Base).rule((r) => {
		const { doc, at, a } = v(T, "t")
		return r.match(T, { doc, at, a, b: 5 }).find({ doc, at, a })
	})
	switch (definition) {
		case "facts":
			return canonicalTop(schema.extend([Base], "form_claims_1", [derived("Top", facts)], []))
		case "five":
			return canonicalTop(schema.extend([Base], "form_claims_1", [derived("Top", fives)], []))
		case "take":
			return canonicalTop(
				schema.extend(
					[Base],
					"form_claims_1",
					[derived("Top", facts.orderBy(["at", "asc"]).take(3))],
					[]
				)
			)
		case "takeFive":
			return canonicalTop(
				schema.extend(
					[Base],
					"form_claims_1",
					[derived("Top", fives.orderBy(["at", "asc"]).take(3))],
					[]
				)
			)
	}
}

/** `root` with every node's claims those of `claims`, its fields and edges as they stand. */
const restated = (root: RelNode, claims: Claims): RelNode =>
	new Fold<RelNode, RelNode>(function* (node) {
		const body = yield* edgeValues<RelNode>(node)
		return relNode(node.id, { ...body, meta: claimed[claims] })
	}).of(root)

/**
 * Top's form: the digest the schema names its table from, the digest of its definition's root as checked, and that of
 * the root restated under the case's claims, each taken afresh (ir/dag.ts CanonicalDigests).
 */
export const formsOf = (
	c: FormCase
): { readonly named: string; readonly checked: string; readonly restated: string } => {
	const top = topOf(c.definition, c.keyed)
	return {
		named: top.digest,
		checked: unwrap(new CanonicalDigests(asChecked).of(top.definition.root)),
		restated: unwrap(new CanonicalDigests(asChecked).of(restated(top.definition.root, c.claims)))
	}
}

/** The digest the schema names Top's table from, T keyed by `b` or not. */
export const namedOf = (definition: Definition, keyed: boolean): string =>
	topOf(definition, keyed).digest
