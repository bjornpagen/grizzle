/**
 * The box of test/unit/derived/proof-laws.test.ts: a document's places in the unit of the document, a key law over
 * (doc, v) of the relation a stored derived relation Upper reads, and Upper, each place with its successor, whose key
 * (doc, v) rests on that law: the law over an ordinary relation, Doc, or over a stored derived relation, Placed, the
 * places of a nonnegative value; and the laws the installation records of Upper's (doc, v) index's proof.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Result, String as Str } from "effect"
import { isPrimaryKey } from "#compiler/ir/law.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, key, on, relation, schema, unit } from "#compiler/public/schema.ts"

/** The relation whose key law Upper's key rests on: an ordinary one, or a stored derived one. */
export type Lower = "Doc" | "Placed"

export const lowerCase: Gen<Lower> = (s) => s.draw(element(["Doc", "Placed"] as const))

/** The schema whose Upper reads `lower`, over which a law states the key (doc, v). */
export const schemaOf = (lower: Lower) => {
	const Doc = relation("Doc", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
	const document = unit("Document", { doc: int4 }, "keyed")
	if (lower === "Doc") {
		const base = schema("ProofLaws", [Doc], [document, key(on(Doc, "doc", "v"))])
		const Upper = derived(
			"Upper",
			query(base).rule((r) => {
				const { doc, at, v: x } = v(Doc, "d")
				return r.match(Doc, { doc, at, v: x }).find({ doc, at, v: x, next: Num.add(at, 1) })
			})
		)
		return schema.extend([base], "ProofLawsTop", [Upper], [])
	}
	const base = schema("ProofLaws", [Doc], [document])
	const Placed = derived(
		"Placed",
		query(base).rule((r) => {
			const { doc, at, v: x } = v(Doc, "d")
			return r.match(Doc, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
		})
	)
	const mid = schema.extend([base], "ProofLawsMid", [Placed], [key(on(Placed, "doc", "v"))])
	const Upper = derived(
		"Upper",
		query(mid).rule((r) => {
			const { doc, at, v: x } = v(Placed, "p")
			return r.match(Placed, { doc, at, v: x }).find({ doc, at, v: x, next: Num.add(at, 1) })
		})
	)
	return schema.extend([mid], "ProofLawsTop", [Upper], [])
}

/** The identifier of the law over `lower`'s (doc, v): the one key law over it that is no primary key's. */
export const keyLawOf = (installation: Installation, lower: Lower): Option.Option<string> =>
	Option.map(
		Arr.findFirst(installation.laws.theory.laws, (law) => {
			const d = law.detail
			switch (d.kind) {
				case "key":
					return d.relation === lower && !isPrimaryKey(d.key)
				case "projectedKey":
				case "storedKey":
					return d.side.relation === lower
				case "check":
				case "containment":
				case "domain":
				case "family":
				case "fold":
				case "rule":
				case "tree":
					return false
			}
		}),
		(law) => String(law.id)
	)

/** The laws the proof of Upper's (doc, v) index records, as identifiers; none where no such index stands. */
export const upperKeyProof = (installation: Installation): Option.Option<ReadonlyArray<string>> =>
	Arr.findFirst(installation.manifest.objects, (o) =>
		o.kind === "uniqueIndex" && Str.includes("__upper_key_doc_v")(o.ident)
			? Arr.head(
					Arr.filterMap(o.reasons, (r) =>
						r.kind === "proof" ? Result.succeed(Arr.map(r.premises, String)) : Result.failVoid
					)
				)
			: Option.none()
	)
