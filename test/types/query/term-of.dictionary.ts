import { dictionary } from "@bjornpagen/testing/dictionary"
import { termOfBoxItems } from "#test/types/query/term-of.ts"

/** The box: a term's public type, TermOf<typeof F, P, O>, at each P and arity, and the raw Term, no export. */
export const termOfBox = dictionary(termOfBoxItems)
