/**
 * The name brands' types (test/types/schema/name-brands.ts): over every record keyed by a login and a role, or a login
 * and a program, a cell typechecks exactly where its names stand in their own places. Each statement is a cell of the
 * box; a batch's cells are one program, checked disarmed. Oracle: the rule, stated per cell.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { nameBrandsBox } from "#test/types/schema/name-brands.dictionary.ts"
import { nameBrandsProgram } from "#test/types/schema/name-brands.ts"

/** Admits a login's, a role's and a program's names in their own places, and refuses each swapped. */
export const nameBrands = boxAgreement(finite(word(nameBrandsBox)), {
	box: "a role of a login, a role's world views and a login's served program, each with its names in place and swapped, a map by login then role read either way, and a plain text where a login's name is meant",
	situations: [],
	notes: () => [],
	program: nameBrandsProgram,
	oracle: {
		kind: "specification",
		name: "a login's, a role's and a program's names are three types, each taken in its own place alone"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/ids.ts",
			original: "export type RoleName = string & { readonly [roleNameBrand]: true }",
			replacement: "export type RoleName = LoginName",
			why: "A role's name is a login's: a role of a login with its names swapped typechecks, and its directive goes unused; the program fails."
		}
	]
})
