/**
 * What the property of images.test.ts reads: the installation whose world holds two views' instances, each hashed, under
 * names one stem spells, and the names it is planned under, drawn until two order those instances apart or alike.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Order, Record as Rec, type Scope, String as Str } from "effect"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import type { SqlError } from "#test/support/pg.ts"
import { installationAbstraction } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { draftedWorld } from "#test/support/worlds/execute/index.ts"
import { docsWorlds } from "#test/support/worlds/model/bases/docs.ts"
import {
	declaring,
	type DeclaredRead,
	type EntrySpec,
	type InstallSpec,
	installSpec
} from "#test/support/worlds/model/types.ts"

/**
 * Two query entries of the nightly `job` whose names share their first 56 characters and differ past them, each a view
 * of the documents' ids, organizations and word counts beside their organizations, a body of more than one level, the
 * only body a second read makes an instance of (sql/bind.ts Binder `#world`): a read of either attached to itself by
 * `doc` reads its view twice, so the installation holds its second instance (core/identity.ts roleViewInstance),
 * hashed, whose stem the shared characters spell and whose digest the installation's schema is in, so only the digests
 * order the two.
 */
const twins = [
	"SegmentSegmentSegmentSegmentSegmentSegmentSegmentCharlie",
	"SegmentSegmentSegmentSegmentSegmentSegmentSegmentFoxtrot"
] as const

const docsOfOrgs: EntrySpec = {
	kind: "query",
	rules: [
		{
			matches: [
				{
					source: { kind: "ordinary", name: "Doc" },
					fields: {
						doc: { kind: "var", name: "doc" },
						org: { kind: "var", name: "org" },
						words: { kind: "var", name: "words" }
					}
				},
				{
					source: { kind: "ordinary", name: "Org" },
					fields: { id: { kind: "var", name: "org" }, plan: { kind: "var", name: "plan" } }
				}
			],
			negations: [],
			comparisons: [],
			head: {
				doc: { kind: "var", name: "doc" },
				org: { kind: "var", name: "org" },
				words: { kind: "var", name: "words" }
			}
		}
	]
}

/** The documents base's README-shaped worlds (docsWorlds), the `job` holding the twins and reading each attached to itself. */
const instancesInstall: InstallSpec = declaring(
	installSpec({
		...docsWorlds,
		roles: Arr.map(docsWorlds.roles, (r) =>
			r.name === "job"
				? {
						...r,
						entries: {
							...r.entries,
							...Rec.fromEntries(Arr.map(twins, (name) => [name, docsOfOrgs]))
						}
					}
				: r
		)
	}),
	"job",
	Arr.map(twins, (name): DeclaredRead => ({
		entry: name,
		read: { kind: "attach", relation: name, parent: "doc", child: "doc" }
	}))
)

/** How a case's second name orders the views' instances beside its first's: apart, or alike. */
export type ImagesCase = "ordered apart" | "ordered alike"

/** The box: the two names ordering the instances apart, which readCatalog lists apart, and alike. */
export const imagesCaseGen: Gen<ImagesCase> = element(["ordered apart", "ordered alike"])

/**
 * The views' instances of an installation (core/identity.ts roleViewInstance), each by its label under the
 * installation's abstraction (installationAbstraction), in the order of their installed names, PostgreSQL's order of
 * a world's relations by name (catalog/read.ts viewSchemas).
 */
const instancesOrder = (installation: Installation): ReadonlyArray<string> => {
	const instances = Arr.filter(installation.identities, (i) => i.kind === "roleViewInstance")
	return Arr.map(
		Arr.sort(
			Arr.map(instances, (i) => i.identifier),
			Order.String
		),
		installationAbstraction(installation)
	)
}

const sameOrder = Arr.makeEquivalence(Str.Equivalence)

/** The names a case draws at most, each ordering the instances apart from the first's about half the time. */
const namesDrawn = 32

/** `instancesInstall` planned under a name the scope holds, drafted as a world's fresh install is (draftedWorld). */
const plannedUnderName = Effect.gen(function* () {
	const substrate = yield* Substrate
	const name = yield* substrate.schema({ create: false, label: "image" })
	return (yield* Effect.orDie(draftedWorld(instancesInstall, name))).plan
})

/**
 * Two plans of `instancesInstall` under two names the scope holds, the second's instances ordered as `order` says
 * beside the first's (instancesOrder): drawn name after name, of namesDrawn at most, and a defect of the fixture when
 * none is, its twins' instances spelt apart by their stems.
 */
export const plansOrdered = (
	order: ImagesCase
): Effect.Effect<readonly [RealInstallPlan, RealInstallPlan], SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const first = yield* plannedUnderName
		const wanted = instancesOrder(first.installation)
		for (let drawn = 0; drawn < namesDrawn; drawn++) {
			const second = yield* plannedUnderName
			if (sameOrder(instancesOrder(second.installation), wanted) === (order === "ordered alike")) {
				return [first, second] as const
			}
		}
		return yield* Effect.die(new Error(`no name of ${namesDrawn} drawn ${order} the instances`))
	})
