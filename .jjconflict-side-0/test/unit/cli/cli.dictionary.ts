import { dictionary } from "@bjornpagen/testing/dictionary"
import { Array as Arr } from "effect"
import type { RepeatedFlag } from "#cli/errors.ts"

/** Every nonempty set of the flags that declare a draft's changes, in their order. */
const declaringSets: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<RepeatedFlag>> = [
	["rename"],
	["drop"],
	["writes"],
	["rename", "drop"],
	["rename", "writes"],
	["drop", "writes"],
	["rename", "drop", "writes"]
]

/** The declaring flag sets, the domain of a schema choice's declarations refusal (cli.test.ts). */
export const declaringFlagSets = dictionary(declaringSets)
