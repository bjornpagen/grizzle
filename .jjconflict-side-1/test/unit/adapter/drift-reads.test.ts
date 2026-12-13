/**
 * The drift check's description reads (adapter/admission/drift.ts driftCheck): its first flight reads each judged
 * schema's installed description once, the installed schema's and every schema the manifest creates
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
 *
 * And the schemas it judges are the installation's own: over a login whose roles hold a query entry or every entry
 * whole, the first flight reads the installed schema's description and each schema the manifest creates, a role's
 * schema of views exactly where the role holds a query entry, and none named for a role holding every entry whole,
 * which the installation creates no schema for.
 *
 * - **Property:** the schemas the first flight describes are the installed schema and the manifest's createSchema
 *   statements' schemas, in order, and no whole-only role's name is among them.
 * - **Oracle:** specification: the schemas restated from the manifest's CREATE SCHEMA statements, not judgedSchemas.
 * - **Box, exhausted:** which of the two roles the login holds: the one of a query entry, the whole-only one, or both.
 * - **Kill:** judgedSchemas names a schema for each role a grant names, as its role's text (the grantRole pun).
 * - **Features:** each combination of roles.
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
import { query, v } from "#compiler/public/query.ts"
import { login, relation, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { ownLogin } from "#compiler/schema/own.ts"
import { loginDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { atName } from "#test/support/kernel/naming.ts"
import { draftChain, fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { writesOf } from "#test/support/role-writes.ts"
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
							manifestStatements(snapshot).statements,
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

const Item = relation("Item", { id: Id }, ["id"])

const Store = schema("Store", [Item], [])

/** A role holding a query entry, which the installation creates a schema of views for: one a case, since a role
 * stands in one login. */
const viewer = () =>
	role(
		Store,
		"viewer",
		{
			Items: query(Store).rule((r) => {
				const { id } = v(Item, "item")
				return r.match(Item, { id }).find({ id })
			})
		},
		{ writes: writesOf([], []), contexts: [], scope: {} }
	)

/** A role holding every entry whole, which the installation creates no schema for: one a case. */
const browser = () =>
	role(Store, "browser", wholeEntriesOf(Store), {
		writes: writesOf([], []),
		contexts: [],
		scope: {}
	})

const held = [
	{ roles: [viewer], wholeOnly: [], feature: "a role of a query entry" },
	{ roles: [browser], wholeOnly: ["browser"], feature: "a whole-only role" },
	{ roles: [viewer, browser], wholeOnly: ["browser"], feature: "both" }
] as const

type HeldFeature = (typeof held)[number]["feature"]

/** A drift check judges the schemas the installation creates, and names none for a role that holds no query entry. */
export const aDriftCheckJudgesTheSchemasTheManifestCreatesAndNoneForAWholeOnlyRole =
	property.exhaust(
		finite((source) => source.draw(element(held))),
		{
			needs: {},
			situations: Arr.map(held, (h) => h.feature) satisfies ReadonlyArray<Reached<HeldFeature>>,
			check: (_, k: Case<HeldFeature>) => (h) =>
				Effect.sync(() => {
					k.note(h.feature)
					const desk = succeeded(
						ownLogin(
							defined(
								loginDescOf(
									login(
										Store,
										"desk",
										Arr.map(h.roles, (made) => made()),
										{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
									)
								),
								"a login built by login(...)"
							)
						)
					)
					const snapshot = defined(
						draftChain(
							[
								{
									desc: Store,
									options: {
										schema: atName("drift_judged"),
										logins: [desk],
										extensions: [],
										codes: firstCodes
									},
									declared: noDeclarations
								}
							],
							fromEmpty
						)[0],
						"a drafted installation"
					).snapshot
					const check = succeeded(driftCheck(snapshot, stemsInstallation, []))
					const read = Arr.flatMap(check.first, (s) =>
						s.kind === "read" && s.query === descriptions ? [String(s.statement.params[0])] : []
					)
					const installed = levelsRoot(snapshot.levels).schema
					const created = Arr.flatMap(manifestStatements(snapshot).statements, (s) =>
						s.kind === "createSchema" && s.name !== installed ? [s.name] : []
					)
					assert.deepEqual(
						read,
						[installed, ...created],
						"the installed schema and each schema the manifest creates"
					)
					for (const name of h.wholeOnly) {
						assert.ok(!read.includes(name), `no schema named for the whole-only role ${name}`)
					}
				}),
			oracle: {
				kind: "specification",
				name: "the schemas restated from the manifest's CREATE SCHEMA statements"
			},
			box: "which of a query entry's role and a whole-only role the login holds",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/admission/roles.ts",
					original:
						'\t...statements.flatMap((s) => (s.kind === "createSchema" && s.name !== schema ? [s.name] : []))',
					replacement:
						'\t...statements.flatMap((s) => (s.kind === "createSchema" && s.name !== schema ? [s.name] : s.kind === "grantRole" ? [s.role] : []))',
					why: "judgedSchemas names a schema for each role a grant names, as its role's text, a whole-only role's among them."
				}
			]
		}
	)
