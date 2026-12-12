import { dictionary } from "@bjornpagen/testing/dictionary"

/**
 * What a JavaScript caller's handler config may give as its `attest`, beside logins none of whose roles declares an
 * attested context: none, a function, or a value of another type.
 */
export const attestGivens = dictionary(["none", "function", "text"] as const)
