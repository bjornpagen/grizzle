/**
 * A fused attachment's child is lowered inside the sub-link that holds it (lower/shapes/attach/index.ts fusedAttachment,
 * fusedBreach): its ARRAY, and a read-back's count of a bare child, a scalar sub-query, each correlated with the
 * delivered parent row, build their query in the scope LowerContext inSublink returns (sql/ast.ts CorrelatedScope), where
 * no query opens a WITH of its own (lower/conservative/context.ts openCtes). Lowered in the parent's scope, a child
 * whose existence test's right side holds a set held it at its left side's keys, MATERIALIZED CTEs of a query inside
 * the ARRAY that read the parent row, which PostgreSQL derives again at every parent row the ARRAY is read at
 * (src/backend/executor/nodeSubplan.c ExecScanSubPlan rescans the subplan at each new parameter; nodeCtescan.c
 * ExecReScanCteScan derives again a CTE whose parameters changed), which the structural audit every lowering is held
 * to refuses (test/support/oracle/verify/correlated.ts).
 *
 * A parent read through an approximate search fuses every attachment of it (lower/shapes/index.ts): the accounts
 * nearest a query vector, each with the keys of A at its k1 that no pair of B's positive rows, one below the other at
 * the same keys, matches, a negation of a query read twice at the keys (test/unit/lower/conservative/
 * existence-at-keys.test.ts), whose right side holds a set; and the same with a negation of B's scan, whose right side
 * holds none and is read per left row.
 *
 * Oracle: specification, the audit: no correlated sub-link of either run's statement holds a WITH in a query that
 * reads the row it is correlated with; and the optimized statement holds the attachment as an ARRAY sub-link.
 *
 * Features: a fused child whose existence test's right side holds a set; one whose right side holds none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { Distance, Logic } from "#compiler/public/compute.ts"
import { int4, natural, vector } from "#compiler/public/fields.ts"
import { param, query, type TermOf, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { correlatedViolations } from "#test/support/oracle/verify/correlated.ts"

const A = relation("A", { k1: int4, k2: int4, v: natural }, ["k1", "k2"])
const B = relation("B", { k1: int4, k2: int4, x: int4 }, ["k1", "k2", "x"])
/** The accounts a search ranks, by the cosine distance of their embedding to a query vector. */
const P = relation("P", { k1: int4, e: vector(3) }, ["k1"])
const S = schema("CorrelatedScope", [A, B, P], [])

/** B's positive rows with their x, a query `twice` reads twice. */
const positive = query(S).rule((r) => {
	const { k1, k2, x } = v(B, "b")
	return r.match(B, { k1, k2, x }).where(Logic.gt(x, 0)).find({ k1, k2, x })
})

/** The keys at which B holds two positive rows: `positive` read twice at the same keys, a node read twice. */
const twice = query(S).rule((r) => {
	const { k1, k2, x: x1 } = v(positive, "first")
	const { x: x2 } = v(positive, "second")
	return r
		.match(positive, { k1, k2, x: x1 })
		.match(positive, { k1, k2, x: x2 })
		.where(Logic.lt(x1, x2))
		.find({ k1, k2 })
})

type Feature =
	| "a fused child whose existence test's right side holds a set"
	| "a fused child whose existence test's right side holds none"
	| "a pipelined child whose existence test's right side holds a set"
	| "a pipelined child whose existence test's right side holds none"

const features = [
	"a fused child whose existence test's right side holds a set",
	"a fused child whose existence test's right side holds none",
	"a pipelined child whose existence test's right side holds a set",
	"a pipelined child whose existence test's right side holds none"
] as const satisfies ReadonlyArray<Feature>

/** Whether the feature's child is fused into an ARRAY (an approximate search's parent) or pipelined per parent key. */
const fused = (feature: Feature): boolean => Str.startsWith("a fused")(feature)

/** Whether the feature's negation reads `twice`, which holds a set. */
const holdsASet = (feature: Feature): boolean => Str.endsWith("holds a set")(feature)

/** The parent's key the child is attached at. */
type Head = { readonly k1: TermOf<typeof int4, unknown, unknown> }

/** A's keys at the parent's k1 the feature's negation leaves: of `twice`, which holds a set, or of B's scan. */
const unmatchedOf = (feature: Feature) => (head: Head) =>
	query(S).rule((r) => {
		const { k2, v: value } = v(A, "a")
		const matched = r.match(A, { k1: head.k1, k2, v: value })
		return holdsASet(feature)
			? matched.where(r.not(twice, { k1: head.k1, k2 })).find({ k2 })
			: matched.where(r.not(B, { k1: head.k1, k2 })).find({ k2 })
	})

/**
 * The accounts nearest the query vector, each with its child attached: a search, so the attachment is fused; or every
 * account, each with its child attached, a part of its own per parent key, so the attachment is pipelined.
 */
const attached = (feature: Feature) =>
	fused(feature)
		? query(S)
				.rule((r) => {
					const { k1, e } = v(P, "p")
					return r
						.match(P, { k1, e })
						.find({ k1, distance: Distance.cosine(e, param("q", vector(3))) })
				})
				.approximateNearest({ by: "distance", take: 5 })
				.attach("unmatched", unmatchedOf(feature), "array")
		: query(S)
				.rule((r) => {
					const { k1, e } = v(P, "p")
					return r.match(P, { k1, e }).find({ k1 })
				})
				.attach("unmatched", unmatchedOf(feature), "array")

/** Whether the statement holds an ARRAY sub-link, a fused attachment's column. */
const holdsArray = (statement: SqlStatement): boolean => {
	let found = false
	transformStatement(statement, {
		...identityHooks,
		expr: (e) => {
			found ||= e.kind === "array"
			return e
		}
	})
	return found
}

/**
 * An attachment's child is lowered inside the correlated scope that reads the parent row: a fused one's ARRAY, a
 * pipelined one's LATERAL derived table at each parent key. No correlated scope of the statement holds a WITH that reads
 * the parent row, whether the child's existence test holds its right side at its left side's keys or probes it per left
 * row.
 */
export const anAttachmentsChildIsLoweredInsideItsCorrelatedScopeSoNoneHoldsAWith = property.exhaust(
	finite((source) => source.draw(element<Feature>(features))),
	{
		needs: {},
		situations: features,
		check: (_, k: Case<Feature>) => (feature) =>
			Effect.sync(() => {
				const template = succeeded(compileTemplate(attached(feature), undefined, testCompile))
				for (const run of [template.runs.optimized, template.runs.conservative]) {
					assert.deepEqual(
						correlatedViolations(run.statement.sql.bound),
						[],
						`${feature}: no correlated scope holds a WITH where it reads the parent row\n${run.statement.spec.sql}`
					)
				}
				assert.equal(
					holdsArray(template.runs.optimized.statement.sql.bound),
					fused(feature),
					`${feature}: the optimized statement fuses the attachment as an ARRAY exactly where its parent is searched\n${template.runs.optimized.statement.spec.sql}`
				)
				k.note(feature)
			}),
		oracle: {
			kind: "specification",
			name: "the structural audit of correlated scopes (test/support/oracle/verify/correlated.ts): no correlated sub-link or LATERAL derived table holds a WITH in a query that reads the row it is correlated with; the optimized statement fuses the attachment of a searched parent as an ARRAY sub-link, and pipelines any other's"
		},
		box: "an attachment fused under an approximate search or pipelined per parent key, its child a negation whose right side holds a set (a query read twice at the keys) or holds none (one relation's scan)",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original: "\treturn arrayInside(cx.inSublink(), (inside) => {\n",
				replacement: "\treturn arrayInside(cx as SublinkContext, (inside) => {\n",
				why: "The ARRAY takes the parent's scope as its own, a type cast the type checker otherwise refuses: the child's existence test, inside no sub-link, holds its right side at its left side's keys, MATERIALIZED CTEs inside the ARRAY that read the parent row, which PostgreSQL derives again at every parent row, and the audit fails."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\t\t\tcorrelatedQuery(cx.inLateral(), (inside) =>\n\t\t\t\t\t\t\tkeyedRows(inside, attach, env, parentMap, attach.correlation)\n",
				replacement:
					"\t\t\t\t\t\tcorrelatedQuery(cx as SublinkContext, (inside) =>\n\t\t\t\t\t\t\tkeyedRows(inside, attach, env, parentMap, attach.correlation)\n",
				why: "The pipelined child's LATERAL takes the parent's scope as its own, a type cast the type checker otherwise refuses: the child's existence test, inside no correlated scope, holds its right side at its left side's keys, MATERIALIZED CTEs inside the LATERAL derived table that read the parent key, which PostgreSQL derives again at every parent key, and the audit fails."
			},
			{
				file: "packages/engine/src/lower/shapes/attach/index.ts",
				original:
					"\t\t\t\t\t\tcorrelatedQuery(cx.inLateral(), (inside) =>\n\t\t\t\t\t\t\tkeyedRows(inside, attach, env, parentMap, attach.correlation)\n",
				replacement:
					"\t\t\t\t\t\tcorrelatedQuery(cx.inLateral(), (inside) =>\n\t\t\t\t\t\t\tkeyedRows(cx, attach, env, parentMap, attach.correlation)\n",
				why: "The pipelined child's LATERAL is built through a closure over the parent's context, which the type checker cannot see: its existence test, lowered at the parent's level, holds its right side at its left side's keys, CTEs inside the LATERAL that no holding of the outer row's nodes led, which LowerContext holds refuses as an internal compiler error as the LATERAL's query is built."
			},
			{
				file: "packages/engine/src/lower/conservative/context.ts",
				original: '\t\treturn this.#scope.within === "statement"\n',
				replacement: '\t\treturn this.#scope.within !== "sublink"\n',
				why: "A key set's holding opens inside a LATERAL derived table: the pipelined child's existence test holds its right side at its left side's keys there, CTEs no holding of the outer row's nodes led, which LowerContext holds refuses as an internal compiler error as the LATERAL's query is built."
			}
		]
	}
)
