import { dictionary } from "@bjornpagen/testing/dictionary"
import { clientInputBoxItems } from "#test/types/api/client-input.ts"

/** The box: every kind of field a client's input holds, at every position, by every kind of value. */
export const clientInputBox = dictionary(clientInputBoxItems)
