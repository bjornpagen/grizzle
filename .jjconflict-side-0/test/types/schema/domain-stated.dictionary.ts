import { dictionary } from "@bjornpagen/testing/dictionary"
import { domainStatedBoxItems } from "#test/types/schema/domain-stated.ts"

/** The box: what a domain states after its base, each arity its own case. */
export const domainStatedBox = dictionary(domainStatedBoxItems)
