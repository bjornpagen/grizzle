/** What the property of merge-spelling.test.ts reads: its box and the forms of each case's canonical relation. */

import { Array as Arr } from "effect"
import { checkClosedImport } from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { unwrap } from "#compiler/core/canonical.ts"
import { asChecked, CanonicalDigests } from "#compiler/ir/dag.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { inputsOf, type RelNode } from "#compiler/ir/rel.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Type } from "#compiler/public/compute.ts"
import { float8, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema } from "#compiler/public/schema.ts"
import { canonicalSpec } from "#compiler/scalar/compute/registry.ts"
import { succeeded } from "#test/support/assert.ts"
import { asDrafted, compile } from "#test/support/migrate/kit.ts"

/**
 * The float literal Top's second arm delivers at both x0 and x1: each zero, a number and each float a word names. A
 * merge restates the first arm's copies of K's x as one canonical term, and -0 as 0 (check/merge.ts canonicalTerms).
 */
export const seconds: Arr.NonEmptyReadonlyArray<number> = [
	0,
	-0,
	1.5,
	Number.NaN,
	Number.POSITIVE_INFINITY,
	Number.NEGATIVE_INFINITY
]

/**
 * K keyed by its double precision x, and G of any rows; Top a union of K's x copied into x0 and x1 and of `second` at
 * both per row of G, the qti-pie union arm that writes float 0 at two columns: its arms are a stated merge
 * (check/merge.ts), each float through the canonical zero.
 */
const K = relation("K", { x: float8 }, ["x"])
const G = relation("G", { k: int8 }, ["k"])
const Base = schema("merge_spelling", [K, G], [])

const topQuery = (second: number) =>
	query(Base)
		.rule((r) => {
			const { x } = v(K, "k")
			return r.match(K, { x }).find({ x0: x, x1: x })
		})
		.rule((r) => {
			const { k } = v(G, "g")
			return r
				.match(G, { k })
				.find({ x0: Type.literal(float8, second), x1: Type.literal(float8, second) })
		})

/** Whether `expr` is a canonical zero (scalar/compute/registry.ts canonicalSpec) of its one argument. */
const canonicalZero = (expr: ScalarExpr): boolean => {
	if (expr.kind !== "op") {
		return false
	}
	const [arg] = expr.args
	const spec = arg === undefined || expr.args.length !== 1 ? undefined : canonicalSpec(arg)
	return spec?.kind === "op" && spec.op === expr.op
}

/** How many outputs of the projections of the DAG from `root`, each node read as `read` gives it, are canonical zeros. */
const canonicalZeros = (root: RelNode, read: (node: RelNode) => RelNode): number => {
	const seen = new Set<RelNode>()
	const pending = [root]
	let zeros = 0
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		if (seen.has(node)) {
			continue
		}
		seen.add(node)
		const at = read(node)
		if (at.kind === "ProjectSet") {
			zeros += Arr.filter(at.out, (o) => canonicalZero(o.expr)).length
		}
		for (const input of inputsOf(at)) {
			pending.push(input)
		}
	}
	return zeros
}

/** One reading of Top's definition: its digest, and how many canonical zeros its projections' outputs hold. */
interface Reading {
	readonly digest: string
	readonly zeros: number
}

/**
 * Top's name, the digest the schema names its table from; and its definition checked afresh as a closed import in a
 * session of its own (check/index.ts checkClosedImport), read as checked, its merge settled, and as its check stated it
 * (check/session.ts CheckSession statedReading), each digested afresh (ir/dag.ts CanonicalDigests).
 */
export const formsOf = (
	second: number
): { readonly named: string; readonly settled: Reading; readonly stated: Reading } => {
	const checked = compile(
		schema.extend([Base], "merge_spelling_1", [derived("Top", topQuery(second))], []),
		asDrafted
	).checked
	const session = new CheckSession(checked.patterns)
	const root = unwrap(
		checkClosedImport(
			checked,
			"Top",
			succeeded(queryInput(topQuery(second)), "Top's definition").desc,
			session
		)
	).dag.root
	const reading = (read: (node: RelNode) => RelNode): Reading => ({
		digest: unwrap(new CanonicalDigests(read).of(root)),
		zeros: canonicalZeros(root, read)
	})
	return {
		named: checked.canonicalOf("Top").digest,
		settled: reading(asChecked),
		stated: reading(session.statedReading())
	}
}

/**
 * R keyed by its id, with a group g and a float f; Top R's g and f, the rule matching R at both. A key of R's g, where R
 * holds one, tells R's rows apart at the fields the match binds, so f is one fact's field and the merge of Top's head
 * keeps it as it is; without it, f may be one of two equal values, and the merge settles it to its canonical zero
 * (check/merge.ts canonicalOuts, `matches`). A key is a fact proven of the rows, never part of what they are.
 */
const keyedTop = (keyed: boolean) => {
	const R = relation("R", { id: int8, g: int8, f: float8 }, ["id"])
	const Keyed = schema("merge_keys", [R], keyed ? [key(on(R, "g"))] : [])
	const top = query(Keyed).rule((r) => {
		const { g, f } = v(R, "r")
		return r.match(R, { g, f }).find({ g, f })
	})
	return compile(schema.extend([Keyed], "merge_keys_1", [derived("Top", top)], []), asDrafted)
		.checked
}

/**
 * Top's name with R keyed by its g or not, and the form of its definition as checked, its merge settled (ir/dag.ts
 * CanonicalDigests, `asChecked`).
 */
export const keyedFormsOf = (
	keyed: boolean
): { readonly named: string; readonly settled: string } => {
	const checked = keyedTop(keyed)
	const top = checked.canonicalOf("Top")
	return {
		named: top.digest,
		settled: unwrap(new CanonicalDigests(asChecked).of(top.definition.checked.dag.root))
	}
}
