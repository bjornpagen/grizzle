/**
 * A plain containment into a target a key holds apart, no write changing it, is held by its probes (laws/model/plan.ts
 * containmentDischarge, RuleHolder `probes`), which state the law exactly: at a statement's end each distinct key the
 * statement's rows name is read in the target through the key's index and locked at none, a closed target losing no
 * row, refused there where the containment is immediate and parked for COMMIT where it is deferred, so the rows a
 * source row's values find are exactly the target's facts the law asks for. On PostgreSQL 19, over PlainNative
 * (plain-native.fixtures.ts): C contained in B at its primary key, in G at its declared key (g, j), in F at a superkey
 * and in E at its every field, every relation immutable and keyed by its unit g first, so each containment joins
 * within one unit, the shape 59de77629 judged whole where its target holds a field it does not reference.
 *
 * Each case writes up to six states, each in a transaction of its own that replaces the last: lawful ones, and ones a
 * change of a lawful state breaks, a target row dropped or changed under its source, or G's key broken by a repeated
 * value.
 *
 * Oracle: specification, the laws' meaning turned into a checker (plain-native.fixtures.ts brokenBy): every
 * containment is held by its probes and none by a foreign key, and a state commits exactly when it breaks no law, a
 * refused one under 23505 for G's key or 23503 for a containment it breaks, through the installation's constraint map.
 *
 * Features: a committed state, a refusal by each containment and by G's key, and a target row removed under its
 * source.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PlainFeature,
	plainTemplate,
	runPlain,
	space
} from "#test/pg/laws/plain-native.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Every plain containment into a target a key holds is held by its probes, which refuse exactly the states that break
 * it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aPlainContainmentIntoATargetAKeyHoldsIsHeldByItsProbesWhichRefuseExactlyTheStatesThatBreakIt =
	property.explore(space, {
		needs: { plain: Substrate.fresh(plainTemplate) },
		situations: [
			"committed",
			"refused by a containment into a primary key",
			"refused by a containment into a declared key",
			"refused by a containment into a superkey",
			"refused by a containment into a target's every field",
			"refused by G's key",
			"a target row removed under its source"
		] satisfies ReadonlyArray<Reached<PlainFeature>>,
		check:
			({ plain }, c) =>
			(states) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* plain
					const session = yield* substrate.session({ ...ownerSession(), label: "writer" })
					yield* runPlain(value, session, states, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the laws' meaning: every containment held by its probes, and a state commits exactly when it breaks no law, refused otherwise under a law it breaks"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (isPlain(d) && keyHolds(projected, d.to)) {",
				replacement: "\tif (false) {",
				why: "A plain containment into a key of a unit-local target is the rule judge's, as 59de77629 judged one into a target with a field it does not reference: the containments into B, G and F are the judge's, not their probes'; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\t\t\t\t\t\tbody: [raise]\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t\tbody: []\n",
				why: "A block of the rows a statement adds finds a key unmet and refuses nothing: a state naming a target row it lacks commits; the property fails."
			}
		]
	})
