/**
 * A generated program's calls of a member a generator chooses as a value, each spelt from the public API's own types:
 * a rule's member by the typed Rule's keys, a compute namespace's member by that namespace's keys. A generator that
 * draws a member the API no longer holds is refused where it is written, by tsgo, and never spells a call the program
 * then fails on (`r.le`, which is `Logic.le`). old-names.test.ts refuses a member written into a program's text by a
 * substitution anywhere else, so every such call goes through here.
 */
import type * as Compute from "#compiler/public/compute.ts"
import type { Rule } from "#compiler/public/query.ts"

/** A member a rule's value holds, by the typed Rule's keys. */
type RuleMember = Extract<keyof Rule<unknown>, string>

/** A namespace of the compute entry: each export that holds members (Logic, Num, Text and the rest). */
type ComputeNamespace = {
	readonly [K in keyof typeof Compute]: (typeof Compute)[K] extends (...args: never) => unknown
		? never
		: (typeof Compute)[K] extends object
			? K
			: never
}[keyof typeof Compute]

/** A member of the compute namespace `N`, by its own keys. */
type ComputeMember<N extends ComputeNamespace> = Extract<keyof (typeof Compute)[N], string>

/** A call on a rule's callback parameter `r` of `member`, over the arguments' source. */
export const ruleCall = (member: RuleMember, args: string): string => `r.${member}(${args})`

/** A call of the compute namespace's `member`, over the arguments' source: `Logic.le(a, b)`. */
export const computeCall = <N extends ComputeNamespace>(
	namespace: N,
	member: ComputeMember<N>,
	args: string
): string => `${namespace}.${member}(${args})`
