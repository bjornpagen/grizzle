import { dictionary, word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import {
	fragmentGrowthItems,
	fragmentShapesItems
} from "#test/types/schema/budget/records-fragment.ts"

/** Every shape of records a fragment holds, each a case of the records-fragment cost gate. */
export const recordsFragments = finite(word(dictionary(fragmentShapesItems)))

/** Every shape's units in one fragment, each a dimension of the records-fragment growth gate. */
export const fragmentGrowth = finite(word(dictionary(fragmentGrowthItems)))
