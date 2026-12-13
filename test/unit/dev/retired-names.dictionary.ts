import { nonEmpty } from "@bjornpagen/testing/assert"
import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import {
	allowanceKeysItems,
	ordinaryVerbs,
	treeFilesItems
} from "#test/unit/dev/retired-names.fixtures.ts"

/** Every file of the tree the law reads, a box: none may spell a retired term outside its allowances, on every run. */
export const treeFiles = finite(
	word(dictionary(nonEmpty(treeFilesItems, "the tree holds files the retired-names law reads")))
)

/** Every allowance, by `file: phrase`, a box: each must still admit a use its file holds. */
export const allowanceKeys = finite(
	word(dictionary(nonEmpty(allowanceKeysItems, "the law admits ordinary uses of retired words")))
)

/** Every retired verb the law cannot read as the concept, a box: each must be one the table retires. */
export const verbs = finite(
	word(dictionary(nonEmpty(ordinaryVerbs, "the table retires verbs of every language")))
)
