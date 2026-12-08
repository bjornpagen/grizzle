/**
 * A fresh install's catalog image (install-migrate.ts freshCatalog) holds no name of its installation's own, so it is
 * one image under any name the installation is allocated: what a world's migrated catalog is held to by a worker that
 * reads it once for each installation and keeps it (worlds/execute/index.ts freshOf), a fresh install under another
 * name. An installation whose role's world holds two views' instances, each hashed under one stem, so their digests
 * alone order them (images.fixtures.ts instancesInstall), is installed fresh under two names, the second drawn until
 * it orders the instances as the case says beside the first's: apart, which readCatalog lists apart, or alike.
 *
 * Oracle: the image itself, which must be one under the two names (test/support/pg/migrate/support.ts sameImage).
 *
 * Features: the instances ordered apart, and ordered alike.
 */

import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ImagesCase,
	imagesCaseGen,
	plansOrdered
} from "#test/pg/world-model/images.fixtures.ts"
import { freshImage } from "#test/support/install-migrate.ts"
import { sameImage } from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A fresh install's catalog image is one under two allocated names, however their hashed names order. */
export const aFreshInstallsCatalogImageIsOneUnderAnyTwoNamesHoweverTheyOrderItsHashedNames =
	property.exhaust(finite(imagesCaseGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["ordered apart", "ordered alike"] satisfies ReadonlyArray<ImagesCase>,
		check:
			({ substrate }, c: Case<ImagesCase>) =>
			(order) =>
				Effect.scoped(
					Effect.gen(function* () {
						const { substrate: s } = yield* substrate
						yield* Effect.provideService(
							Effect.gen(function* () {
								const [first, second] = yield* plansOrdered(order)
								c.note(order)
								const secondImage = yield* freshImage(second)
								const firstImage = yield* freshImage(first)
								sameImage(
									secondImage,
									firstImage,
									`the fresh install under ${second.installation.names.schema} against the one under ${first.installation.names.schema}, the instances ${order}`
								)
							}),
							Substrate,
							s
						)
					})
				),
		oracle: { kind: "universal", name: "one catalog image under two allocated names" },
		box: "the instances under the second name ordered apart from the first's, and alike",
		kept: [],
		kills: [
			{
				file: "test/support/pg/migrate/support.ts",
				original: "\trelations: set([(r) => r.name], {\n",
				replacement: "\trelations: sequence({\n",
				why: "A world's relations compare in the order readCatalog reads them, by their installed names, which the instances' digests order apart under two names, so one installation's fresh images under the two differ: the flake isolation-writes met at seed 0x30e04a67, case 2120, where a migrated world's catalog was held to a fresh install's under another name."
			}
		]
	})
