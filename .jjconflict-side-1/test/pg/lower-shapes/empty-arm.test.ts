/**
 * An arm of a set operation that its own conditions prove empty is one PostgreSQL plans no read of: a dummy child its set
 * operation skips (prepunion.c, allpaths.c set_append_rel_size), so the binding carries no advice for it (sql/bind.ts
 * Binder `arm`). Outside a world view the text states such an arm only for its placeholders, `WHERE false` beside them
 * (statedSetOp); a world view's body is bound as its installation states it (sql/naming.ts ViewScope), every arm in its
 * text, and its arms are judged all the same (Binder `#judges`), as PostgreSQL proves that text (sql/bind.ts Prover
 * `postgres`): two unequal constants of one class, never two bounds no value meets, an arm PostgreSQL plans (the binding
 * states such an arm `WHERE false` elsewhere, a view's text never). Before, a world view's body was never judged: each arm
 * a member and each level of it planned, so a reader of a union one arm of which its own conditions prove empty carried
 * that arm's scans in every pg_class state (lane S-ATTACH's probe at main 386f7ab9, 2026-12-08): "INDEX_SCAN(v1n5@v1n4
 * ...) matched, failed", "grizzle carries NO_GATHER(v2n4@r1), which PostgreSQL did not plan".
 *
 * A UNION ALL of one arm PostgreSQL plans beside such an arm is an append relation of one member, which PostgreSQL plans
 * as that member alone, the Append it is left in removed (setrefs.c, a trivial Append): the binding's member of it
 * carries the advice PostgreSQL plans, appended to its reader's level, at the statement's level, under a take and in a
 * world view's body, and, of an attach's statement, a UNION ALL alone, in its append level of one member.
 *
 * On PostgreSQL 19, Item keyed by its kind and its id (empty-arm.fixtures.ts), each union's first arm Item at kind 1
 * and its second at another kind beside a class of two unequal constants, or, a world view's, beside two bounds no
 * value meets; its table in each pg_class state
 * (test/support/advice.ts PgClassState), each read run under its carried advice once the plan laws hold over it.
 *
 * Oracle: the specification, the plan laws over each read's plan in each pg_class state (test/support/advice.ts
 * lawsHold), each plan reading Item in one scan, its first arm's, where PostgreSQL proves the second empty, else two.
 *
 * Features: each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type EmptyArmFeature,
	emptyArmGen,
	runUnions,
	runViews,
	unionTemplate,
	viewTemplate
} from "#test/pg/lower-shapes/empty-arm.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each pg_class state its table stands in, the situations of both properties. */
const states = [
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<EmptyArmFeature>>

/**
 * A reader of a world view whose body is a union, a UNION or a UNION ALL, one arm of which its own conditions prove
 * empty, carries no advice for that arm where PostgreSQL proves it so, and the advice of its scan where only the binding
 * would, and the plan laws hold over its read, in any pg_class state.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aWorldViewsUnionOfAnArmItsOwnConditionsProveEmptyCarriesNoAdviceForThatArm =
	property.explore(emptyArmGen, {
		needs: { stored: Substrate.rolledBack(viewTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runViews(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over each read's plan in each pg_class state, no advice carried for the arm PostgreSQL plans no read of, Item read in one scan where PostgreSQL proves the second arm empty, else two"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: '\t\treturn b.kind === "setOp" && !this.#recursions.has(b)\n',
				replacement:
					'\t\treturn b.kind === "setOp" && !this.#recursions.has(b) && !(this.#scope instanceof ViewScope)\n',
				why: "A world view's body is never judged: each arm of Emptied's UNION a member and each level of it planned, so its reader carries INDEX_SCAN(v1n5@v1n4 ...) and NO_GATHER(v1n5@v1n4), which PostgreSQL never plans (Law 1, lane S-ATTACH's probe at main 386f7ab9)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tthis.#levels.splice(planned)\n",
				replacement: "",
				why: "An empty arm is no member, yet the level its binding planned stays the plan's: the reader of Emptied carries the second arm's INDEX_SCAN and NO_GATHER, matched and failed (Law 1)."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\tconst dummy = judged && emptyArm(arm, this.#scope instanceof ViewScope ? "postgres" : "binding")\n',
				replacement: '\t\tconst dummy = judged && emptyArm(arm, "binding")\n',
				why: "A world view's arm is judged as the binding proves it, which states what it proves `WHERE false` but never in a view's text: Bounded's second arm, `w > 5 AND w < 3`, is no member and plans no level, where PostgreSQL plans its scan (Law 1: planned at a level grizzle did not name, as world-seeks' openAt with its seek of `no >= 0 AND no < 0` was, lane S-ATTACH's gate gm2 at main 21ce89d8)."
			}
		]
	})

/**
 * A UNION ALL of one arm PostgreSQL plans beside an arm its own conditions prove empty that reads a placeholder holds
 * the plan laws in any pg_class state: a derived one, read at the statement's level and under a take, its one member
 * appended to its reader's level (prepjointree.c pull_up_simple_union_all), and an attach's, the statement's query
 * alone, whose append level of one member carries what PostgreSQL plans of the Append it removes.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aUnionAllOfOnePlannedArmBesideAnEmptyArmHoldsThePlanLaws = property.explore(
	emptyArmGen,
	{
		needs: { stored: Substrate.rolledBack(unionTemplate) },
		situations: states,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runUnions(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "specification",
			name: "the plan laws over each read's plan in each pg_class state, Item read in one scan"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\titems: dummy ? [] : [item]\n",
				replacement: "\t\t\titems: [item]\n",
				why: "The arm its own conditions prove empty is a member beside the one PostgreSQL plans: the UNION ALL at an id, its members appended to its reader's level, and the attach, in its append level, carry NO_GATHER(r4) of that arm, a dummy child PostgreSQL plans no read of, matched, failed and carried where PostgreSQL planned none (Law 1, lane S-ATTACH's probe at main 3ebb67d9)."
			}
		]
	}
)
