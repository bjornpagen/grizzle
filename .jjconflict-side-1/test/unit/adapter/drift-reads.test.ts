/**
 * The drift check's description reads (adapter/admission/drift.ts driftCheck): its first flight reads each judged
 * schema's installed description once, the installed schema's and every schema of views' and every role's
 * (deploy/admission/roles.ts judgedSchemas), so a drift check sends one description a judged schema a flight, and a
 * migrate, which runs one drift check a target, as many: edullm's ledger result composition's 46 calls were its 23
 * judged schemas, once installed and once replayed (GATE5, census 5).
 *
 * - **Property:** over each of the shop's three versions, the first flight's statements of the description's text are
 *   exactly one for each judged schema, each over that schema, in the judged schemas' order.
 * - **Oracle:** specification: the judged schemas restated from the manifest (judgedSchemas), each read once.
 * - **Box, exhausted:** each version (test/support/unit/deploy/schemas.ts shopV1, shopV2, shopV3).
 * - **Kill:** the installed descriptions read twice.
 * - **Features:** each version.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { descriptions, driftCheck } from "#adapter/admission/drift.ts"
import { manifestStatements } from "#compiler/deploy/admission/manifest.ts"
import { judgedSchemas } from "#compiler/deploy/admission/roles.ts"
import { levelsRoot } from "#compiler/deploy/snapshot/types.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName } from "#test/support/kernel/naming.ts"
import { draftChain, fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { shopV1, shopV2, shopV3, shopV3Declared } from "#test/support/unit/deploy/schemas.ts"
import { stemsInstallation } from "#test/unit/adapter/migrate.fixtures.ts"

/** The shop's three versions drafted in one chain under one schema, each over the one before. */
const chain = Arr.map(
	draftChain(
		Arr.map(
			[
				[shopV1, noDeclarations],
				[shopV2, noDeclarations],
				[shopV3, shopV3Declared]
			] as const,
			([desc, declared]) => ({
				desc,
				options: {
					schema: atName("drift_reads"),
					logins: [],
					extensions: [],
					codes: firstCodes
				},
				declared
			})
		),
		fromEmpty
	),
	(g) => g.snapshot
)

const versions = [
	{ version: 1, feature: "the first version" },
	{ version: 2, feature: "the second version" },
	{ version: 3, feature: "the third version" }
] as const

type Feature = (typeof versions)[number]["feature"]

/** A drift check's first flight reads each judged schema's description once. */
export const aDriftCheckReadsEachJudgedSchemasDescriptionOnceAFlight = property.exhaust(
	finite((source) => source.draw(element(versions))),
	{
		needs: {},
		situations: Arr.map(versions, (v) => v.feature) satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (v) =>
			Effect.sync(() => {
				k.note(v.feature)
				const snapshot = defined(chain[v.version - 1], "a drafted version")
				const check = succeeded(driftCheck(snapshot, stemsInstallation, []))
				const read = Arr.flatMap(check.first, (s) =>
					s.kind === "read" && s.query === descriptions ? [String(s.statement.params[0])] : []
				)
				assert.deepEqual(
					read,
					[
						...judgedSchemas(
							succeeded(manifestStatements(snapshot)).statements,
							levelsRoot(snapshot.levels).schema
						)
					],
					"one description a judged schema, in order"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the judged schemas restated from the manifest, each read once"
		},
		box: "each of the shop's three versions",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/admission/drift.ts",
				original:
					"\t\t\tArr.map(schemas, (s) => flight.query(descriptions, [textParam(s), textParam(s)]))",
				replacement:
					"\t\t\tArr.map([...schemas, ...schemas], (s) => flight.query(descriptions, [textParam(s), textParam(s)]))",
				why: "A drift check reads each judged schema's installed description twice."
			}
		]
	}
)
