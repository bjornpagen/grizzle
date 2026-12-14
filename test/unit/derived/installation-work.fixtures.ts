/** What the properties of installation-work.test.ts read: its box, its installation and the sites it counts. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { own } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import {
	decodedQuery,
	decodedSchema,
	f,
	relation,
	type SchemaDesc,
	unit
} from "#test/support/fixtures/ir/desc.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { testKey } from "#test/support/kernel/key.ts"

/** Org, keyed by its id in a unit of it, which every stored relation reads, and `relations - 1` relations beside it,
 * each keyed by its own id, which none reads: each one key law more for every proof to be resolved against. */
const baseOf = (relations: number): SchemaDesc => ({
	name: "Base",
	relations: [
		relation("Org", { id: f.id, n: f.integer }, ["id"]),
		...Array.from({ length: relations - 1 }, (_, at) =>
			relation(`Other${String(at)}`, { id: f.id, n: f.integer }, ["id"])
		)
	],
	statements: [unit("Organization", { id: f.id })],
	bases: []
})

/** The stored derived relation of the Orgs of n at least `least`, a selection of Org's rows keyed by Org's id, whose
 * key's proof rests on Org's primary key. */
const atLeast = (least: number) => ({
	kind: "derived" as const,
	name: `AtLeast${String(least)}`,
	level: 1,
	query: decodedQuery({
		kind: "rules",
		arms: [
			{
				vars: [
					{ id: "id", origin: { relation: "Org", field: "id" } },
					{ id: "n", origin: { relation: "Org", field: "n" } }
				],
				matches: [
					{
						source: { kind: "relation", name: "Org" },
						bindings: { id: { kind: "var", var: "id" }, n: { kind: "var", var: "n" } }
					}
				],
				where: [
					{
						kind: "compare",
						op: "ge",
						left: { kind: "var", var: "n" },
						right: { kind: "literal", value: least }
					}
				],
				head: { id: { kind: "var", var: "id" }, n: { kind: "var", var: "n" } },
				interiors: [],
				attach: []
			}
		]
	})
})

/** The box's schema: a level over the base of `relations` keyed relations (baseOf) holding `stored` stored derived
 * relations, each a selection of Org's rows (atLeast). */
const schemaOf = (relations: number, stored: number): SchemaDesc => ({
	name: "Upper",
	bases: [baseOf(relations)],
	relations: Array.from({ length: stored }, (_, at) => atLeast(at)),
	statements: []
})

/** The box's installation of `relations` keyed relations and `stored` stored derived relations (schemaOf), what a
 * count of its work runs (kernel/calls.ts callCounts); it fails where the schema does not install. */
export const installed = (relations: number, stored: number) =>
	Effect.sync(() =>
		succeeded(
			Result.flatMap(own(decodedSchema(schemaOf(relations, stored))), (owned) =>
				fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
			),
			"the box's schema installs"
		)
	)

/** The functions whose calls are the work the properties bound: a stored relation's declared key's premise, which a
 * derived key's proof is resolved by (logical/props.ts storedKeyPremise), and the closed relations' evidence every
 * evidence catalog reads (analysis/physical/evidence.ts closedEvidence). */
export const workSites = Object.freeze({
	proofLaws: {
		file: "packages/engine/src/physical/derived/objects.ts",
		name: "proofLaws"
	} satisfies CountedFunction,
	storedKeyPremise: {
		file: "packages/engine/src/logical/props.ts",
		name: "storedKeyPremise"
	} satisfies CountedFunction,
	closedEvidence: {
		file: "packages/engine/src/analysis/physical/evidence.ts",
		name: "closedEvidence"
	} satisfies CountedFunction
})
