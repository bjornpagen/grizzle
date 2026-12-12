import type { Lowerers, NodeLowerer } from "#compiler/lower/conservative/context.ts"
import {
	type AtLeft,
	asItStands,
	existenceTest,
	type KeysOf,
	unprovedKeys
} from "#compiler/lower/conservative/semi-join/exists.ts"

/**
 * AntiJoin: keep a left tuple when no right witness exists; `r.not`.
 *
 *   SELECT DISTINCT r2.c1, r2.c2 FROM (<left>) AS r2(c1, c2)
 *   WHERE NOT EXISTS (SELECT 1 FROM (<right>) AS r3(c3, c4) WHERE r3.c3 = r2.c1)
 *
 * Relational negation is NOT EXISTS, never an outer join with an IS NULL test. Every compared column is
 * NOT NULL, so the correlation is two-valued and NOT EXISTS is exactly the anti-join.
 */
export const lowerAntiJoinAt =
	(place: AtLeft, keysOf: KeysOf): NodeLowerer<"AntiJoin"> =>
	(node, cx, env) =>
		existenceTest(cx, env, node, place, keysOf)

/**
 * This kind's entry of the conservative kind table (dispatch.ts): a right side read at its left side's values lowered
 * where it stands, the conservative lowering deriving no set once.
 */
export const antiJoinLowering: Lowerers<"AntiJoin"> = {
	AntiJoin: lowerAntiJoinAt(asItStands, unprovedKeys)
}
