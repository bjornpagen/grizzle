/**
 * A policy as its authoring call states it (`g.policy`), the relation by the name the module reads it by: what the
 * codemod and the flow ports write, in its principal's policies, for each policy `@bjornpagen/grizzle-oracle/grants`
 * maps a v1 grant to, every one over every tuple.
 */

import type { Policy } from "@bjornpagen/grizzle-schema/desc"

/** `p` as the call of namespace `ns` that declares it, in its principal's policies. */
export const policyText = (ns: string, p: Policy): string =>
	`${ns}.policy(${p.relation}, ${ns}.allTuples)`
