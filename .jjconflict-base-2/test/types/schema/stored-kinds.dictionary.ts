import { dictionary } from "@bjornpagen/testing/dictionary"
import { storedKindsBoxItems } from "#test/types/schema/stored-kinds.ts"

/** The box: every way a caller would state a search document, or states a stored computed numeric. */
export const storedKindsBox = dictionary(storedKindsBoxItems)
