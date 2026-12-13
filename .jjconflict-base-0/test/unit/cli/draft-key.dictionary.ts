import { defined } from "@bjornpagen/testing/assert"
import { dictionary } from "@bjornpagen/testing/dictionary"
import { Record as Rec } from "effect"
import { draftInputs } from "#cli/draft-inputs.ts"

const [first, ...rest] = Rec.keys(draftInputs)

/**
 * Every member of the roster of a draft's inputs, in roster order, its literal's (packages/grizzle/src/cli/
 * draft-inputs.ts draftInputs). The roster is the domain, never cases a person chose.
 */
export const draftInputMembers = dictionary([defined(first, "a member of the roster"), ...rest])
