/** What level-bases.test.ts reads: its spaces. */

import { element, type Gen } from "@bjornpagen/testing/gen"

/** How a level lists its bases. */
export const listings = [
	"two beside one another",
	"two beside one another, the other order",
	"two beside one another, their root built twice",
	"a base below another",
	"one base twice",
	"two roots",
	"one name apart",
	"a derived relation over a base"
] as const

export type Listing = (typeof listings)[number]

export const listingGen: Gen<Listing> = element(listings)

/** Where a program is over: each level of Blueprint. */
export const programLevels = ["Qti", "Standards", "Identity", "Blueprint"] as const

/** A program's level, drawn. */
export const programLevelGen: Gen<(typeof programLevels)[number]> = element(programLevels)
