/**
 * A Base states the dependency a declared containment gives it only where the containment's evidence holds in the
 * execution context (logical/props.ts containedDependencies): a Copy of each Holder's (a, b), Holder keyed by a beside
 * its primary key, gives Copy a -> b on the containment's law and Holder's key (ir/keys.ts ContainedDependency), read
 * where the analysis's evidence holds that containment admitted in its context (ir/evidence.ts contextAdmits). Inside a
 * transaction a containment the schema checks at COMMIT holds of no row the transaction wrote and its judge has yet to
 * meet: a Copy row the transaction wrote may name no Holder, and two such rows may agree on a and differ on b, so a
 * deferred containment gives no dependency there, and an immediate one, or any one in a snapshot, does.
 *
 * Oracle: the rule restated, a specification: the Base states a contained dependency a -> (a, b) exactly where the
 * containment's context is admitted in the execution context, and is keyed by a exactly then; every key's proof passes
 * the key kernel.
 *
 * The box, exhausted: a snapshot or a transaction, the containment immediate or checked at COMMIT, or absent from the
 * evidence.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { contextAdmits, type EvidenceContext, type TemplateContext } from "#compiler/ir/evidence.ts"
import { analyzeLogical, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { ownedFixture } from "#test/support/evidence.ts"
import { Ir, SchemaModel } from "#test/support/fixtures/ir/build.ts"
import { contained, decodedSchema, f, key, on, relation } from "#test/support/fixtures/ir/desc.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"

/** Holder, keyed by (a, b) and by a; Copy of Holder's (a, b), every Copy row one of Holder's. */
const fixture = ownedFixture(
	decodedSchema({
		name: "Contained",
		relations: [
			relation("Holder", { a: f.integer, b: f.integer }, ["a", "b"]),
			relation("Copy", { a: f.integer, b: f.integer }, ["a", "b"])
		],
		statements: [
			key(on("Holder", ["a"])),
			contained(on("Copy", ["a", "b"]), on("Holder", ["a", "b"]))
		],
		bases: []
	})
)

/** The case: the execution context, and the containment's context in the evidence, or the evidence without it. */
interface ContainedCase {
	readonly execution: TemplateContext
	readonly containment: EvidenceContext | "absent"
}

const containedGen: Gen<ContainedCase> = (s) => ({
	execution: s.draw(element<TemplateContext>(["snapshot", "transaction"])),
	containment: s.draw(
		element<EvidenceContext | "absent">(["immediate", "committedSnapshot", "absent"])
	)
})

type ContainedFeature = `${TemplateContext} under a containment ${EvidenceContext | "absent"}`

/** A Base states the dependency its containment gives it where the containment's context is admitted. */
export const aBaseStatesTheDependencyItsContainmentGivesItWhereTheContainmentsContextIsAdmitted =
	property.exhaust(finite(containedGen), {
		needs: {},
		situations: [
			"snapshot under a containment immediate",
			"snapshot under a containment committedSnapshot",
			"snapshot under a containment absent",
			"transaction under a containment immediate",
			"transaction under a containment committedSnapshot",
			"transaction under a containment absent"
		] satisfies ReadonlyArray<Reached<ContainedFeature>>,
		check: (_, c: Case<ContainedFeature>) => (drawn) =>
			Effect.sync(() => {
				const q = new Ir(new SchemaModel(fixture, {}))
				const copy = q.base("Copy")
				const containment = drawn.containment
				const facts =
					containment === "absent"
						? []
						: Arr.map(fixture.laws.theory.evidence.containments, (fact) => ({
								...fact,
								context: containment
							}))
				const analysis = succeeded(
					analyzeLogical(
						q.build(copy).dag,
						{ context: drawn.execution, containments: facts, keyedViews: false },
						everyNode
					)
				)
				const props = analysis.props.get(copy)
				assert.ok(props !== undefined, "the Base's properties, kept")
				const held = containment !== "absent" && contextAdmits(drawn.execution, containment)
				const stated = Arr.filter(
					Arr.map(props.stated.rows, (row) => row.dependency),
					(d) => d.rule.rule === "contained"
				)
				assert.deepEqual(
					Arr.map(stated, (d) => `${Arr.join(d.from, ",")} -> ${Arr.join(d.to, ",")}`),
					held ? ["a -> a,b"] : [],
					`${drawn.execution} under a containment ${containment}: the contained dependency stated exactly where its context is admitted`
				)
				assert.deepEqual(
					Arr.map(props.keys, (k) => Arr.join(Arr.sort([...k.key], Order.String), ",")),
					held ? ["a"] : ["a,b"],
					`${drawn.execution} under a containment ${containment}: Copy keyed by a exactly where the dependency is stated`
				)
				const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
				for (const proof of props.keys) {
					assert.deepEqual(
						kernel.check(proof, analysis.of(copy).node),
						[],
						"the key kernel accepts Copy's key"
					)
				}
				c.note(`${drawn.execution} under a containment ${containment}`)
			}),
		oracle: {
			kind: "specification",
			name: "logical/props.ts containedDependencies: a contained dependency stated, and the key it gives, exactly where its containment's context is admitted in the execution context"
		},
		box: "a snapshot or a transaction, the containment immediate, checked at COMMIT or absent",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\tcontextAdmits(env.context, f.context)\n\t\t)\n\t\treturn fact === undefined",
				replacement: "\t\t\t\ttrue\n\t\t)\n\t\treturn fact === undefined",
				why: "A contained dependency stated whatever its containment's context: inside a transaction a containment checked at COMMIT keys Copy by a, which a row the transaction wrote and the judge has yet to meet may break."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t\t\t...contained\n",
				replacement: "",
				why: "A Base states none of the dependencies its containments give it: Copy, every row one of Holder's, keyed by a, is keyed by (a, b) alone."
			}
		]
	})
