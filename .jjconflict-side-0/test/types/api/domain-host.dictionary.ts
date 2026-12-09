import { dictionary } from "@bjornpagen/testing/dictionary"
import {
	domainHostBoxItems,
	domainKeyBoxItems,
	domainMintBoxItems,
	domainValueBoxItems
} from "#test/types/api/domain-host.ts"

/** The host box: every kind of base a domain is over. */
export const domainHostBox = dictionary(domainHostBoxItems)

/** The value box: every position a value stands at opposite a domain's term, by every kind of value. */
export const domainValueBox = dictionary(domainValueBoxItems)

/** The key box: every kind of key at a domain and at mintOf. */
export const domainKeyBox = dictionary(domainKeyBoxItems)

/**
 * The mint box: every position the database makes a value at, by every target and key, every clock parameter, and every
 * declared function's result shape.
 */
export const domainMintBox = dictionary(domainMintBoxItems)
