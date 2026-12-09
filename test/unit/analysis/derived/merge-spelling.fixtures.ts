/** What the property of merge-spelling.test.ts reads: its box and the forms of each case's canonical relation. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr } from "effect"
import { checkClosedImport } from "#compiler/check/index.ts"
import { CheckSession } from "#compiler/check/session.ts"
import { unwrap } from "#compiler/core/canonical.ts"
import { CanonicalDigests } from "#compiler/ir/dag.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { inputsOf, type RelNode } from "#compiler/ir/rel.ts"
import { queryInput } from "#compiler/program/input.ts"
import { Type } from "#compiler/public/compute.ts"
import { float8, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { canonicalSpec } from "#compiler/scalar/compute/registry.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	asDrafted,
	compile,
	draftChain,
	fromEmpty,
	noDeclarations,
	asChange
} from "#test/support/migrate/kit.ts"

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

/** How many outputs of the projections of the DAG from `root` are canonical zeros. */
const canonicalZeros = (root: RelNode): number => {
	const seen = new Set<RelNode>()
	const pending = [root]
	let zeros = 0
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		if (seen.has(node)) {
			continue
		}
		seen.add(node)
		if (node.kind === "ProjectSet") {
			zeros += Arr.filter(node.out, (o) => canonicalZero(o.expr)).length
		}
		for (const input of inputsOf(node)) {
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

/** The reading of the DAG from `root` (Reading), digested afresh (ir/dag.ts CanonicalDigests). */
const readingOf = (root: RelNode): Reading => ({
	digest: unwrap(new CanonicalDigests().of(root)),
	zeros: canonicalZeros(root)
})

/**
 * Top's name, the digest the schema names its table from; and its definition checked afresh as a closed import in a
 * session of its own (check/index.ts checkClosedImport), as checked, its merge settled, and as its check stated it
 * (check/complete.ts statedRoot).
 */
export const formsOf = (
	second: number
): { readonly named: string; readonly settled: Reading; readonly stated: Reading } => {
	const checked = compile(
		schema.extend([Base], "merge_spelling_1", [derived("Top", topQuery(second))], []),
		asDrafted
	).checked
	const imported = unwrap(
		checkClosedImport(
			checked,
			"Top",
			succeeded(queryInput(topQuery(second)), "Top's definition").desc,
			new CheckSession(checked.patterns)
		)
	)
	return {
		named: checked.canonicalOf("Top").digest,
		settled: readingOf(imported.checked.dag.root),
		stated: readingOf(imported.stated.root)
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
 * CanonicalDigests).
 */
export const keyedFormsOf = (
	keyed: boolean
): { readonly named: string; readonly settled: string } => {
	const checked = keyedTop(keyed)
	const top = checked.canonicalOf("Top")
	return {
		named: top.digest,
		settled: unwrap(new CanonicalDigests().of(top.definition.checked.dag.root))
	}
}

/**
 * A stored Top whose merge a key settles apart: R(doc, id, a, z) keyed by (doc, id), S(doc, a), each of the Document
 * at doc, and Top R's a and z at each doc where S holds a, its unit's table. Where R holds a key of (doc, a, z) the
 * match binds a key of R, z is one fact's field, and Top's merge keeps it as it is; without it, z may be one of two
 * equal values, settled to its canonical zero. Top's own key is (doc, a, z) either way.
 */
const storedTop = (keyed: boolean) => {
	const R = relation("R", { doc: int4, id: int4, a: int4, z: float8 }, ["doc", "id"])
	const S = relation("S", { doc: int4, a: int4 }, ["doc", "a"])
	const Document = unit("Document", { doc: int4 }, "keyed")
	const Keyed = schema(
		"merge_keys",
		[R, S],
		keyed ? [Document, key(on(R, "doc", "a", "z"))] : [Document]
	)
	const top = query(Keyed).rule((r) => {
		const { doc, a, z } = v(R, "r")
		return r.match(R, { doc, a, z }).match(S, { doc, a }).find({ doc, a, z })
	})
	return schema.extend([Keyed], "merge_keys_1", [derived("Top", top)], [])
}

/** The SQL a folder's files state, every file's text in order. */
const folderText = (
	files: ReadonlyArray<{ readonly text: string | ReadonlyArray<string> }>
): string =>
	Arr.join(
		Arr.map(files, (f) => (typeof f.text === "string" ? f.text : Arr.join(f.text, ""))),
		"\n"
	)

/**
 * The migration that adds R's key of (doc, a, z) under a stored Top (`storedTop`), drafted from the installation
 * without it: its SQL, Top's holding with and without the key, and the form of Top's definition as checked with and
 * without it, its merge settled (ir/dag.ts CanonicalDigests).
 */
export const keyedDraftOf = (): {
	readonly sql: string
	readonly holdings: readonly [string, string]
	readonly settled: readonly [string, string]
} => {
	const options = { ...asDrafted, logins: [], extensions: [] }
	const [, added] = draftChain(
		[
			{ desc: storedTop(false), options, declared: noDeclarations },
			{ desc: storedTop(true), options, declared: noDeclarations }
		],
		fromEmpty
	)
	const tops = Arr.map([false, true] as const, (keyed) =>
		compile(storedTop(keyed), asDrafted).checked.canonicalOf("Top")
	)
	const [unkeyed, keyedTop] = [defined(tops[0], "Top unkeyed"), defined(tops[1], "Top keyed")]
	return {
		sql: folderText(asChange(defined(added, "the draft that adds the key")).folder.files),
		holdings: [unkeyed.holding.kind, keyedTop.holding.kind],
		settled: [
			unwrap(new CanonicalDigests().of(unkeyed.definition.checked.dag.root)),
			unwrap(new CanonicalDigests().of(keyedTop.definition.checked.dag.root))
		]
	}
}
