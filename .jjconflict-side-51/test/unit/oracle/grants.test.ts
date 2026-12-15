/**
 * The one mapping of a v1 role's grants to Next's policies (packages/oracle/src/import/grants.ts), which the v1
 * importer and the v1-to-Next codemod both read.
 *
 * - Property: a role's grants give one policy per relation they name, over every tuple, whatever the grants' kinds
 *   (a policy states rows alone; the engine derives the privileges v1's grant kinds held from the programs a login
 *   serves), and a whole read beside an insert or a write of the same relation is one policy, not two.
 *   Oracle: the specification, one policy a (principal, relation).
 *
 * Features: none.
 */

import { policiesOfGrants } from "@bjornpagen/grizzle-oracle/grants"
import type { NonEmpty } from "@bjornpagen/grizzle-schema/desc"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"

const ATTRIBUTES: NonEmpty<string> = ["a", "b"]

export const eachRelationIsOnePolicyOverEveryTuple = property.exhaust(
	finite((source) => ({
		kind: source.draw(element(["whole", "insert", "write"])),
		withWhole: source.draw(element([false, true]))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ kind, withWhole }) =>
				Effect.sync(() => {
					const policies = policiesOfGrants("p", [
						...(withWhole
							? [{ relation: "R", kind: "whole" as const, attributes: ATTRIBUTES }]
							: []),
						{ relation: "R", kind, attributes: ATTRIBUTES }
					])
					assert.deepEqual(
						policies,
						[{ principal: "p", relation: "R", rows: { kind: "all" } }],
						"one policy of the relation, over every tuple"
					)
				}),
		oracle: {
			kind: "specification",
			name: "one policy a (principal, relation), rows alone"
		},
		box: "each grant kind, alone and beside a whole read of its relation",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/grants.ts",
				original: "\t\tif (seen.has(g.relation)) {",
				replacement: "\t\tif (seen.size < 0) {",
				why: "A whole read beside an insert of the same relation would be two policies of one (principal, relation)."
			}
		]
	}
)
