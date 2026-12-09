/**
 * A bound of at most one row carries what proves it (analysis/physical/cardinality.ts Cardinality `just`), so a node
 * whose input a key bounds at one row identifies its row by nothing on that key's grounds: over a scan of Person
 * filtered by one of its keys equal to a parameter, a further filter's proof of the empty key set names the key's
 * constraint and the parameter, and holds at every statement. The bound kept its number alone, and a parent of the
 * bounded node identified its row by its own node premise, the least demanding proof, so an R17.elide.atMostOneRow
 * certificate over it cited neither the constraint nor the parameter its proof rests on.
 *
 * Oracle: the rule restated: the parent's proof of the empty key set rests on the key's constraint and the parameter,
 * immediately. The box: each of Person's keys by each execution context.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { theoryCatalog, theoryIndex } from "#compiler/analysis/physical/evidence.ts"
import { conservativeMeta } from "#compiler/ir/rel.ts"
import { Ir, SchemaModel } from "#test/support/fixtures/ir/build.ts"
import { physical, propsOf, snapshotOver } from "#test/support/unit/analysis/physical/support.ts"
import {
	crm,
	evidence,
	executions,
	personKeys,
	theory
} from "#test/unit/analysis/physical/evidence.fixtures.ts"

type BoundFeature = "the primary key" | "a candidate key"

/** A node bounded at one row by a key identifies its row by nothing on that key's grounds, in its parent too. */
export const aNodeAKeyBoundsAtOneRowIdentifiesItsRowByNothingOnThatKeysGroundsInItsParentToo =
	property.exhaust(
		finite(
			(source) =>
				[source.draw(element(nonEmpty(personKeys))), source.draw(element(executions))] as const
		),
		{
			needs: {},
			situations: ["the primary key", "a candidate key"] satisfies ReadonlyArray<
				Reached<BoundFeature>
			>,
			check:
				(_, c: Case<BoundFeature>) =>
				([key, context]) =>
					Effect.sync(() => {
						const catalog = theoryCatalog(theoryIndex(evidence.keys, theory.relations), [], [])
						const m = new Ir(new SchemaModel(crm, {}))
						const scan = m.region(
							[
								{
									source: m.base("Person"),
									bind: { id: "id", email: "email", city: "city" },
									constants: {}
								}
							],
							conservativeMeta
						)
						const field = defined(key.fields[0], "a key's first field")
						const byKey = m.filter(
							scan,
							m.eq(m.col(scan, field), m.param("p", m.column(scan, field).type, "compare"))
						)
						const parent = m.filter(byKey, m.eq(m.col(byKey, "city"), m.litFor(byKey, "city", "x")))
						const a = physical(m.build(parent).dag, { ...snapshotOver(m), catalog, context })
						const proof = defined(
							propsOf(a, parent).dependencies.proof([]),
							"the parent's proof of no key"
						)
						assert.ok(
							Arr.some(
								proof.premises,
								(p) =>
									p.kind === "constraint" &&
									p.constraint === key.constraint &&
									p.constraintKind === key.kind
							),
							`the parent's proof of no key names ${key.constraint}`
						)
						assert.ok(
							Arr.some(proof.premises, (p) => p.kind === "param" && p.param === "p"),
							"the parent's proof of no key names the parameter"
						)
						assert.equal(proof.context, "immediate", "and holds at every statement")
						c.note(key.kind === "primaryKey" ? "the primary key" : "a candidate key")
					}),
			oracle: {
				kind: "specification",
				name: "ir/certificate.ts Certificate restated: a proof's constraint premises name the installed constraints it rests on"
			},
			box: "each of Person's keys, fixed by a parameter, by each execution context",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/physical/rules.ts",
					original:
						'\t\tdraft.fds.identify([], withReason(draft.maxCard.just, ["atMostOneRow"]))\n',
					replacement:
						'\t\tdraft.fds.identify([], withReason(ownPremise(node), ["atMostOneRow"]))\n',
					why: "A node bounded at one row identifies its row by its own node premise, so its parent's proof of no key cites neither the key's constraint nor the parameter."
				}
			]
		}
	)
