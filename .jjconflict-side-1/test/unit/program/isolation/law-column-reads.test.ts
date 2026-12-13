/**
 * A law column generated from a field reads every written field its value reads (program/isolation/input.ts
 * generatedColumns, analysis/isolation/facts.ts GeneratedLawColumn `reads`): PostgreSQL computes `CASE WHEN φ THEN f
 * END` again from the fields φ and f read, a generated field among them by the written fields its own generation reads
 * (physical/ddl/tables.ts lowerWrittenRow), so a write assigning any of them may change the column, and the row it
 * makes keeps no binding of the column the read that found it bound (analysis/isolation/borrows.ts writtenRow). Before
 * (Neon borrows.4 finding 1), the column named the field it is generated from alone, so a write assigning only a field
 * its guard reads kept the found row's binding of it.
 *
 * The box: R(id, site, kind, n, g = n as int8) keyed (id), and a key at site or at g over R's rows a guard selects,
 * the guard a conjunction of a nonempty subset of kind = 1, which pins kind, n > 0, which pins nothing, site > 0 and
 * g > 0, over a generated field: 30 cases.
 *
 * Oracle: a model of each case: the column reads the key's field and each field a conjunct compares, g as n, the
 * field it is generated from, each once.
 *
 * Features: a pin, a comparison, a guard over the column's own field, over a generated field, and a term that is a
 * generated field.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { generatedColumns } from "#compiler/program/isolation/input.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import { generated, int4, int8 } from "#compiler/public/fields.ts"
import { key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile } from "#test/support/compile.ts"

/** A field of R a key's law column is generated from, or a conjunct of its guard compares. */
type Field = "site" | "kind" | "n" | "g"

/** A case: the key's field, and its guard's conjuncts, each by the field it compares. */
interface Drawn {
	readonly term: "site" | "g"
	readonly conjuncts: Arr.NonEmptyReadonlyArray<Field>
}

type Feature =
	| "a pin"
	| "a comparison"
	| "the column's own field"
	| "a generated field"
	| "a term that is a generated field"

/** Each conjunct a guard may hold, by the field it compares, in the order a guard states them. */
const comparable = ["kind", "n", "site", "g"] as const satisfies ReadonlyArray<Field>

const drawnGen: Gen<Drawn> = (source) => {
	const mask = source.draw(int(1, 2 ** comparable.length - 1))
	return {
		term: source.draw(element(["site", "g"] as const)),
		conjuncts: nonEmpty(
			Arr.filter(comparable, (_, at) => Math.floor(mask / 2 ** at) % 2 === 1),
			"the guard's conjuncts"
		)
	}
}

const R = relation.generated("R", { id: int4, site: int4, kind: int4, n: int4 }, ["id"], (row) => ({
	g: generated(int8, Type.cast(row.n, int8))
}))

/** The key of a case: at its term, over R's rows its guard's conjuncts select. */
const keyOf = (drawn: Drawn) =>
	key(
		on(
			select(R, (r) =>
				Logic.and(
					Arr.map(drawn.conjuncts, (f) => {
						switch (f) {
							case "kind":
								return Logic.eq(r.kind, 1)
							case "n":
								return Logic.gt(r.n, 0)
							case "site":
								return Logic.gt(r.site, 0)
							case "g":
								return Logic.gt(r.g, 0n)
						}
					})
				)
			),
			drawn.term
		)
	)

/** The written fields a read of `f` reads: g is n's. */
const writtenOf = (f: Field): string => (f === "g" ? "n" : f)

/** A law column generated from a field reads every written field its term and its guard read. */
export const aLawColumnGeneratedFromAFieldReadsEveryWrittenFieldItsTermAndItsGuardRead =
	property.exhaust(finite(drawnGen), {
		box: "R(id, site, kind, n, g = n as int8) keyed (id), a key at site or at g over R's rows a guard of up to four conjuncts selects",
		needs: {},
		situations: [
			"a pin",
			"a comparison",
			"the column's own field",
			"a generated field",
			"a term that is a generated field"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: PropertyCase<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				if (drawn.conjuncts.includes("kind")) {
					c.note("a pin")
				}
				if (drawn.conjuncts.includes("n")) {
					c.note("a comparison")
				}
				if (drawn.conjuncts.includes(drawn.term)) {
					c.note("the column's own field")
				}
				if (drawn.conjuncts.includes("g")) {
					c.note("a generated field")
				}
				if (drawn.term === "g") {
					c.note("a term that is a generated field")
				}
				const named = `${drawn.term} under ${Arr.join(drawn.conjuncts, ", ")}`
				const artifacts = succeeded(
					testArtifacts(schema("LawColumnReads", [R], [keyOf(drawn)]), testCompile),
					"the schema's artifacts"
				)
				const columns = generatedColumns(artifacts.laws, artifacts.names).get("R") ?? []
				assert.equal(columns.length, 1, `${named}: one law column`)
				const reads = Arr.flatMap(columns, (g) => g.reads)
				assert.equal(new Set(reads).size, reads.length, `${named}: each field once`)
				assertThat(
					reads,
					setOf(Arr.dedupe(Arr.map([drawn.term, ...drawn.conjuncts], writtenOf))),
					`${named}: the law column's reads`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model of each case: the key's field and each conjunct's, g read as n, each once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original: "fieldReads([o.value.term, ...lawColumnGuard(o.value)])",
				replacement: "fieldReads([o.value.term])",
				why: "A law column reads its term's field alone, as before: a guard's fields go unread, so a write assigning only them keeps the found row's binding of the column; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/input.ts",
				original:
					'\t\t\t\treturn f.writing.kind === "generated" ? f.writing.reads.map((r) => r.name) : [name]',
				replacement: "\t\t\t\treturn [name]",
				why: "A generated field read as itself, which no write assigns: a write assigning n, which g is generated from, keeps the binding of a column over g; the property fails."
			}
		]
	})
