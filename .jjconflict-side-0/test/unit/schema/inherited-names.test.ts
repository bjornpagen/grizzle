/**
 * A name a caller writes is read as a name, never as a member every object inherits: ownership refuses a role's whole
 * entry, a decoded relation's primary key field, a key statement's relation and a key statement's field named
 * toString, constructor, __proto__, hasOwnProperty or valueOf exactly as it refuses one named by a name no level
 * declares (schema/own.ts: Owned relations, OwnedRelation fields and OwnedRole relations are name records, core/brand.ts
 * nameRecord; ir/desc.ts keyWriting reads a decoded relation's primary key fields as its own keys), where each read
 * Object.prototype's member and threw a TypeError out of its Result.
 *
 * - **Property:** every case of the space (each site, each inherited name) is refused, by the reason the undeclared
 *   name's case is refused by, the name aside.
 * - **Oracle:** the same site with a name no level declares (a second implementation: an inherited name is an
 *   undeclared name).
 * - **Features:** each site.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	answerAt,
	nameCaseGen,
	reasonText,
	sites,
	undeclaredName
} from "#test/unit/schema/inherited-names.fixtures.ts"

type Site = (typeof sites)[number]

/** A name written where ownership reads a name is refused as a name no level declares, whatever Object.prototype holds under it. */
export const aNameWrittenWhereOwnershipReadsANameIsRefusedAsANameNoLevelDeclaresWhateverObjectPrototypeHoldsUnderIt =
	property.exhaust(finite(nameCaseGen), {
		needs: {},
		situations: sites satisfies ReadonlyArray<Reached<Site>>,
		check: (_, k: Case<Site>) => (c) =>
			Effect.sync(() => {
				k.note(c.site)
				const answer = answerAt(c.site, c.name)
				assert.equal(answer.ok, false, `${c.site} named ${c.name} is refused`)
				assert.equal(
					reasonText(answer, c.name),
					reasonText(answerAt(c.site, undeclaredName), undeclaredName),
					`${c.site} named ${c.name} is refused as one named ${undeclaredName}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the same site with a name no level declares"
		},
		box: "a role's whole entry, a decoded relation's primary key field, a key statement's relation and its field, each named by each of five members of Object.prototype",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/brand.ts",
				original: "\tReflect.setPrototypeOf(out, null)\n",
				replacement: "",
				why: "Owned relations and OwnedRole relations hold Object.prototype's members: a whole entry or a key's relation named toString reads Object.prototype.toString as a relation and throws a TypeError out of its Result."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\tconst decl = Object.hasOwn(fields, field) ? fields[field] : undefined\n",
				replacement: "\tconst decl = fields[field]\n",
				why: "A decoded relation's primary key reads Object.prototype's members as its fields: a primary key named toString reads Object.prototype.toString as a field and throws a TypeError out of its Result."
			}
		]
	})
