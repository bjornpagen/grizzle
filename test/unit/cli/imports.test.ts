/**
 * A schema module's imports (packages/cli/src/describe.ts, the GZ0010 confinement): an import of a workspace package's
 * schema module is admitted exactly when the configuration's `modules` lists it, resolved through the package's
 * `exports`; an import of one it does not list is refused, naming the importing module and the fix.
 *
 * Oracle: the specification, the lead's GZ0010 ruling of 2026-12-14 as packages/cli/src/config.ts states it.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { describedTower, type Listing, listings } from "#test/unit/cli/imports.fixtures.ts"

/** A cross-package import of a listed module is admitted, and of an unlisted one refused. */
export const aSchemaImportIsAdmittedExactlyWhenTheConfigurationListsItsModule = property.exhaust(
	finite((s) => s.draw(element(listings))),
	{
		needs: {},
		situations: ["listed", "unlisted"] satisfies ReadonlyArray<Reached<Listing>>,
		check: (_, c) => (listing) => {
			c.note(listing)
			return describedTower(listing).pipe(Effect.orDie)
		},
		oracle: {
			kind: "specification",
			name: "packages/cli/src/config.ts: modules, and the confinement describe.ts holds to it"
		},
		box: "a workspace package's schema module, listed and unlisted",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/describe.ts",
				original: "\t\t\treturn listed.has(resolved.url) && isSchemaModule(resolved.url)",
				replacement: "\t\t\treturn isSchemaModule(resolved.url)",
				why: "A confinement that admits every schema module imports one the configuration never listed."
			}
		]
	}
)
