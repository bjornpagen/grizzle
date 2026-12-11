/** What the property of privileges.test.ts reads: its installations and what its tampered migrate must reach. */
import { type Situations } from "@bjornpagen/testing/features"
import { constant, element, type Gen, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { educationInstall } from "#test/support/fixtures/education/index.ts"
import { generatedDocsInstalls } from "#test/support/worlds/drive/suite.ts"
import { knownNonEmpty } from "#test/support/worlds/generate/domain.ts"
import { perturbationKinds } from "#test/support/worlds/invalid/catalog.ts"
import {
	docsEditorInstall,
	docsInstall,
	docsOneShareInstall
} from "#test/support/worlds/model/bases/docs.ts"
import { roomsInstall } from "#test/support/worlds/model/bases/rooms.ts"
import type { InstallSpec, WorldFeature } from "#test/support/worlds/model/types.ts"

/**
 * An installation of the documents base's worlds, drawn, or its README-shaped one (whose roles hold whole entries beside
 * claim-filled writable ones, deferred laws a writer meets at COMMIT) over the base or its
 * one-share variant (whose one share per document is a key on Share's `doc`, met at its statement), that variant
 * with an editor beside (whose every fact outside an entry it writes it sees through a relation it holds whole, or not
 * at all), or the education fixture's.
 */
export const installs: Gen<InstallSpec> = oneOf([
	generatedDocsInstalls,
	element([docsInstall, docsOneShareInstall, docsEditorInstall]),
	constant(educationInstall)
])

/**
 * What the tampered-migrate suite must reach: a complete migrate over each perturbation kind of the catalog
 * (invalid/catalog.ts perturbationKinds), whose outcome the model predicts as the drift check that ends the run judges
 * what the folder left of it.
 */
export const tamperMigratedRequired: Situations<WorldFeature> = knownNonEmpty(
	Arr.map(perturbationKinds, (kind): WorldFeature => `migration-over:${kind}`),
	"the perturbation kinds of the catalog"
)

/**
 * The installations of the property over facts outside a role's world: the rooms worlds, whose booker writes its own
 * bookings and events (`by` filled from its subject) and whose keeper writes the openings of rooms of at least two
 * seats (a filter reading Room), each meeting rows outside its entry it cannot see; and the documents base's editor
 * worlds, whose editor writes the tenant's documents, the organizations on a plan of at least one and its own notes, a
 * row outside each visible through a whole entry beside it or hidden from it.
 */
export const outsideInstalls: Gen<InstallSpec> = element([roomsInstall, docsEditorInstall])

/**
 * What the property over facts outside a role's world must reach: each write form a plain relation takes (an
 * insertion, an exact deletion, a put's targets held to an entry, a read-back), each meeting a stored fact the writing
 * role's entry does not hold, hidden from it or visible through another entry, by the form grizzle planned the write in
 * (model/session/forms.ts writeFormsOf, which the executor holds to the compiled plan).
 */
export const outsideRequired: Situations<WorldFeature> = [
	"form:insert:hidden",
	"form:insert:outside-visible",
	"form:exactDelete:hidden",
	"form:updateThenInsert:hidden",
	"form:updateThenInsert:outside-visible",
	"form:deleteThenInsert:hidden",
	"form:insertHalf:hidden",
	"form:readBack:hidden",
	"form:readBack:outside-visible"
]
