import type { Lowerers, NodeLowerer } from "#compiler/lower/conservative/context.ts"
import {
	type AtLeft,
	asItStands,
	existenceTest,
	type KeysOf,
	unprovedKeys
} from "#compiler/lower/conservative/semi-join/exists.ts"

/**
 * MarkJoin: every left tuple once, beside whether a right witness exists; `r.exists` in a head.
 *
 *   SELECT DISTINCT r2.c1, r2.c2, EXISTS (SELECT 1 FROM (<right>) AS r3(c3, c4) WHERE r3.c3 = r2.c1)
 *   FROM (<left>) AS r2(c1, c2)
 *
 * The test is the semi-join's EXISTS, among the targets where a semi-join's stands in its WHERE: every compared column
 * is NOT NULL, so the EXISTS is true or false, never NULL, and the mark is total.
 */
export const lowerMarkJoinAt =
	(place: AtLeft, keysOf: KeysOf): NodeLowerer<"MarkJoin"> =>
	(node, cx, env) =>
		existenceTest(cx, env, node, place, keysOf)

/**
 * This kind's entry of the conservative kind table (dispatch.ts): a right side read at its left side's values lowered
 * where it stands, the conservative lowering deriving no set once.
 */
export const markJoinLowering: Lowerers<"MarkJoin"> = {
	MarkJoin: lowerMarkJoinAt(asItStands, unprovedKeys)
}
