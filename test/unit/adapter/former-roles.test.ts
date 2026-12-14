/**
 * A crossing's former roles bound to the role space the database holds them under (packages/grizzle/src/adapter/
 * migrate/former-roles.ts decideFormerSpace), with no database: the candidates are the connection's space and the one
 * the operator states for the crossing, and the cluster's roles are drawn under every space.
 *
 * Property, against the specification spelled in the fixtures apart from the code under test: every drawn crossing
 * binds exactly where one candidate holds any of its record's roles and holds them all, each by its OID; and is refused
 * as absent, partial or ambiguous otherwise, by the fault the specification names.
 *
 * Features: each of those, and a stated space that is the connection's.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	type FormerFeature,
	formerCase,
	formerGen
} from "#test/unit/adapter/former-roles.fixtures.ts"

/** A crossing's former roles bind to the one space that holds them all, and are refused as absent, partial or ambiguous otherwise. */
export const aCrossingsFormerRolesBindToTheOneSpaceThatHoldsThemAllAndAreRefusedAsAbsentPartialOrAmbiguousOtherwise =
	property.exhaust(finite(formerGen), {
		box: "every connection space and stated space of three, one or two stems, every holding of their roles under each space",
		needs: {},
		situations: [
			"bound under the connection's space",
			"bound under the stated space",
			"a stated space the connection's",
			"absent",
			"partial",
			"ambiguous"
		] satisfies ReadonlyArray<Reached<FormerFeature>>,
		check: (_, c: Case<FormerFeature>) => (drawn) => formerCase(drawn, c),
		oracle: {
			kind: "specification",
			name: "one candidate holding any of the roles, and holding them all"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/former-roles.ts",
				original: "\tif (holding.length > 1) {",
				replacement: "\tif (holding.length > 2) {",
				why: "Two spaces holding the roles bind to the first; the property fails at ambiguous."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/former-roles.ts",
				original: "\treturn Arr.isArrayNonEmpty(one.lacking)",
				replacement: "\treturn false",
				why: "A space holding only some of the roles binds; the property fails at partial."
			}
		]
	})
