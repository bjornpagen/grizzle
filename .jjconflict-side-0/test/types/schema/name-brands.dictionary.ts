import { dictionary } from "@bjornpagen/testing/dictionary"
import { nameBrandsBoxItems } from "#test/types/schema/name-brands.ts"

/** The box: every record of a login and a role, or a login and a program, its names in place and swapped. */
export const nameBrandsBox = dictionary(nameBrandsBoxItems)
