/**
 * A text type of two patterns (`g.str.matchingAll`), held by the type checker: its literal matches both; each
 * `@ts-expect-error` states a literal tsc must refuse (an unused directive is itself an error).
 */

import * as g from "@bjornpagen/grizzle-schema"

const Tagged = g.str.matchingAll([g.regex("^tag-"), g.regex("-v1$")])
const Code = g.str.matchingAllWithin([g.regex("^A"), g.regex("Z$")], 16)

export const tagged = Tagged.of("tag-x-v1")
export const code = Code.of("ABZ")

// @ts-expect-error a literal without the prefix fails the first pattern
export const refusedFirst = Tagged.of("x-v1")

// @ts-expect-error a code not ending in Z fails the second pattern
export const refusedSecond = Code.of("ABC")
