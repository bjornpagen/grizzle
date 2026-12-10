/**
 * A fresh install's catalog image (install-migrate.ts freshCatalog) holds no name of its installation's own, so it is
 * one image under any name the installation is allocated: what a world's migrated catalog is held to by a worker that
 * reads it once for each installation and keeps it (worlds/execute/index.ts freshOf), a fresh install under another
 * name. An installation whose role's world holds two views' instances, each hashed under one stem, so their digests
 * alone order them (images.fixtures.ts instancesInstall), is installed fresh under two names, the second drawn until
 * it orders the instances as the case says beside the first's: apart, which readCatalog lists apart, or alike. And an
 * installation whose delta's row type takes the longest hashed name, 62 bytes (core/identity.ts stemBudget), so its
 * array type's, `_` and that name, is the longest identifier, whole, is installed fresh under two names
 * (images.fixtures.ts Boundary).
 *
 * Oracle: the image itself, which must be one under the two names (test/support/pg/migrate/support.ts sameImage).
 *
 * Features: the instances ordered apart, and ordered alike; a delta's row type of the longest hashed name.
 */

import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type ImagesCase, imagesCaseGen, plansOf } from "#test/pg/world-model/images.fixtures.ts"
import { freshImage } from "#test/support/install-migrate.ts"
import { sameImage } from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A fresh install's catalog image is one under two allocated names, however their hashed names order and however long
 * they are.
 */
export const aFreshInstallsCatalogImageIsOneUnderAnyTwoNamesHoweverTheyOrderItsHashedNames =
	property.exhaust(finite(imagesCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"ordered apart",
			"ordered alike",
			"a delta's row type of the longest hashed name"
		] satisfies ReadonlyArray<ImagesCase>,
		check:
			({ substrate }, c: Case<ImagesCase>) =>
			(imagesCase) =>
				Effect.scoped(
					Effect.gen(function* () {
						const { substrate: s } = yield* substrate
						yield* Effect.provideService(
							Effect.gen(function* () {
								const [first, second] = yield* plansOf[imagesCase]
								c.note(imagesCase)
								const secondImage = yield* freshImage(second)
								const firstImage = yield* freshImage(first)
								sameImage(
									secondImage,
									firstImage,
									`the fresh install under ${second.installation.names.schema} against the one under ${first.installation.names.schema}: ${imagesCase}`
								)
							}),
							Substrate,
							s
						)
					})
				),
		oracle: { kind: "universal", name: "one catalog image under two allocated names" },
		box: "the instances under the second name ordered apart from the first's, and alike; a delta's row type of the longest hashed name",
		kept: [],
		kills: [
			{
				file: "test/support/pg/migrate/support.ts",
				original: "\trelations: set([(r) => r.name], {\n",
				replacement: "\trelations: sequence({\n",
				why: "A world's relations compare in the order readCatalog reads them, by their installed names, which the instances' digests order apart under two names, so one installation's fresh images under the two differ: the flake isolation-writes met at seed 0x30e04a67, case 2120, where a migrated world's catalog was held to a fresh install's under another name."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\tmaxIdentifierBytes -\n\tarrayTypeLead.length -\n",
				replacement: "\tmaxIdentifierBytes -\n",
				why: "A hashed name's stem takes what the longest identifier leaves past the hashed name's lead, separator and digest alone, not past the lead of a type's array type (core/identity.ts stemBudget): Past's delta's row type is named in 63 bytes, and its array type `_` and the name clipped by the digest's last character (pg_type.c makeArrayTypeName), which no name the installation's abstraction maps spells, so its fresh images under two names differ in that name alone (the case of the longest hashed name; delta-upkeep.test.ts met it as lane GEN-VACUOUS' case 624)."
			}
		]
	})
