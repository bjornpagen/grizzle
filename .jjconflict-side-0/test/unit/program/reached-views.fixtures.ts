/**
 * The box of reached-views.test.ts: the schemas of the tests that read how a schema admits its derived relations, each
 * beneath an empty level of its own, so every derived relation of it stands below the top level and a `reached`
 * reading (analysis/schema.ts RealityReading) admits each where a read first names it; and each order of their derived
 * relations, the order the reads come in.
 *
 * The schemas: R beneath one, two or three copies D1 to D3, one definition, and T, R's keys, above them
 * (evaluator-reads.fixtures.ts schemasOfCopies); a live relation importing a join, beside no relation, one whose
 * definition is the join, or one of the join spelled anew (canonical.fixtures.ts canonicalSchemaOf); Reports, two
 * stored relations (test/support/agreement/access-schema.ts); a chain A, B and C, each over the one before it, B
 * importing A's definition spelled anew (`chainSchema`); and a derived relation of the storage inference's shapes, one
 * stored at its unit, one stored hiding it, one stored over an open relation and one live (storage.fixtures.ts); and
 * Kept, a selection of a sealed unit's rows a check states, which an installation serving no program stores for its
 * laws alone (analysis/derived/storage.ts LawsNeed `founded`), every other relation of the box then live.
 */

import { element, finite, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { Reports } from "#test/support/agreement/access-schema.ts"
import {
	derivedName,
	type StorageCase,
	storageSchemaOf
} from "#test/support/unit/derived/storage.fixtures.ts"
import { canonicalSchemaOf, type Naming } from "#test/unit/derived/canonical.fixtures.ts"
import { schemasOfCopies } from "#test/unit/program/evaluator-reads.fixtures.ts"

const R = relation("R", { k: int4, x: int4 }, ["k"])
const S = relation("S", { k: int4, y: int4 }, ["k"])

const ChainBase = schema("Chain", [R, S], [])

/** A's definition: each row of R beside S's payload at its key. */
const joined = query(ChainBase).rule((r) => {
	const { k, x } = v(R, "r")
	const { y } = v(S, "s")
	return r.match(R, { k, x }).match(S, { k, y }).find({ k, x, y })
})

const A = derived("A", joined)
const ChainOne = schema.extend([ChainBase], "ChainOne", [A], [])

/** `joined` spelled anew under other scope names, alpha-equivalent to it: a closed import of B, A's form. */
const joinedAnew = query(ChainOne).rule((r) => {
	const { k: key, x: payload } = v(R, "row")
	const { y: other } = v(S, "beside")
	return r
		.match(R, { k: key, x: payload })
		.match(S, { k: key, y: other })
		.find({ k: key, x: payload, y: other })
})

/** Each row of A whose key the import holds, with the import's payload of S. */
const B = derived(
	"B",
	query(ChainOne).rule((r) => {
		const { k, x } = v(A, "a")
		const { y } = v(joinedAnew, "imported")
		return r.match(A, { k, x }).match(joinedAnew, { k, y }).find({ k, x, y })
	})
)
const ChainTwo = schema.extend([ChainOne], "ChainTwo", [B], [])

/** Each row of B, its key and S's payload. */
const C = derived(
	"C",
	query(ChainTwo).rule((r) => {
		const { k, y } = v(B, "b")
		return r.match(B, { k, y }).find({ k, y })
	})
)

/** The chain: A over R and S, B over A importing A's definition spelled anew, and C over B, each a level above. */
const chainSchema = () => schema.extend([ChainTwo], "ChainThree", [C], [])

const Place = relation("Place", { doc: int4, at: int4, v: int4 }, ["doc", "at"])
const SealedBase = schema("Sealed", [Place], [unit.sealed("Document", { doc: int4 }, "keyed")])

/** Each place of a value not below zero, under the sealed unit of its document. */
const Kept = derived(
	"Kept",
	query(SealedBase).rule((r) => {
		const { doc, at, v: x } = v(Place, "p")
		return r.match(Place, { doc, at, v: x }).where(Logic.ge(x, 0)).find({ doc, at, v: x })
	})
)

/** Kept, and the check of its rows that keeps it stored for its laws, a level above Place. */
const sealedSchema = () =>
	schema.extend(
		[SealedBase],
		"SealedTop",
		[Kept],
		[check("KeptSmall", Kept, (k) => Logic.le(k.v, 100))]
	)

/** The storage cases of the box, one of each holding its admission reads. */
const storageCases = [
	{ shape: "counted by document", mutability: "closed", declared: "document", keys: "primary" },
	{ shape: "hidden", mutability: "closed", declared: "document", keys: "v too" },
	{ shape: "by document", mutability: "Doc open", declared: "document", keys: "primary" },
	{ shape: "joined across documents", mutability: "closed", declared: "document", keys: "primary" }
] as const satisfies ReadonlyArray<StorageCase>

/** A schema of the box, by what it is. */
type ViewsSchema =
	| { readonly kind: "copies"; readonly copies: 1 | 2 | 3 }
	| { readonly kind: "canonical"; readonly naming: Naming }
	| { readonly kind: "reports" }
	| { readonly kind: "chain" }
	| { readonly kind: "sealed" }
	| { readonly kind: "storage"; readonly storage: (typeof storageCases)[number] }

/** A case: a schema of the box, and the order its derived relations are read in, each once. */
interface ViewsCase {
	readonly schema: ViewsSchema
	readonly order: ReadonlyArray<string>
}

/** The derived relations of a schema of the box, in name order. */
const derivedOf = (s: ViewsSchema): ReadonlyArray<string> => {
	switch (s.kind) {
		case "copies":
			return [...Array.from({ length: s.copies }, (_, at) => `D${at + 1}`), "T"]
		case "canonical":
			return s.naming === "none" ? ["Linked"] : ["Joined", "Linked"]
		case "reports":
			return ["AccountNames", "AccountTasks"]
		case "chain":
			return ["A", "B", "C"]
		case "sealed":
			return ["Kept"]
		case "storage":
			return [derivedName]
	}
}

const schemas: readonly [ViewsSchema, ...ReadonlyArray<ViewsSchema>] = [
	{ kind: "copies", copies: 1 },
	{ kind: "copies", copies: 2 },
	{ kind: "copies", copies: 3 },
	{ kind: "canonical", naming: "none" },
	{ kind: "canonical", naming: "same" },
	{ kind: "canonical", naming: "alpha" },
	{ kind: "reports" },
	{ kind: "chain" },
	{ kind: "sealed" },
	...Arr.map(storageCases, (storage): ViewsSchema => ({ kind: "storage", storage }))
]

/** Every case of the box: each schema, and each order of its derived relations. */
export const viewsCases = finite<ViewsCase>((source) => {
	const s = source.draw(element(schemas))
	const names = derivedOf(s)
	return {
		schema: s,
		order: source.draw(shuffled(names, { min: names.length, max: names.length }))
	}
})

/** The schema value of `s`, made at each call, beneath an empty level of its own. */
export const schemaOf = (s: ViewsSchema) => {
	const of = () => {
		switch (s.kind) {
			case "copies":
				switch (s.copies) {
					case 1:
						return schemasOfCopies[0].schema()
					case 2:
						return schemasOfCopies[1].schema()
					case 3:
						return schemasOfCopies[2].schema()
				}
			case "canonical":
				return canonicalSchemaOf(s.naming)
			case "reports":
				return Reports
			case "chain":
				return chainSchema()
			case "sealed":
				return sealedSchema()
			case "storage":
				return storageSchemaOf(s.storage).top
		}
	}
	return schema.extend([of()], "Above", [], [])
}

/** What a case reaches. */
export type ViewsFeature =
	| "a copy read before the first copy"
	| "a joined relation read after the import of its form"
	| "a derived relation read before the relations it reads"
	| "a stored derived relation"
	| "a live derived relation"

/** Each feature of its order a case reaches; whether a relation is stored is its compile's, which the test reads. */
export const orderFeatures = (c: ViewsCase): ReadonlyArray<ViewsFeature> => [
	...(c.schema.kind === "copies" &&
	Arr.some(c.order, (name, at) => name !== "T" && at < c.order.indexOf("D1"))
		? ["a copy read before the first copy" as const]
		: []),
	...(c.schema.kind === "canonical" && c.order[0] === "Linked" && c.order.length > 1
		? ["a joined relation read after the import of its form" as const]
		: []),
	...(c.schema.kind === "chain" && c.order[0] !== "A"
		? ["a derived relation read before the relations it reads" as const]
		: [])
]
