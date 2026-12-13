/**
 * A chain of levels' type cost by its depth (schema/budget/depth.ts): two uniform chains, of module constants and of
 * functions read by ReturnType, and qti-pie's chain as pantry and the ledger stack it, the kept case of consumer
 * evidence (TYPECOST, 2026-11-27: ledger's typecheck at 64 checkers, 15.3 GB, each checker deriving the chain again),
 * each checked alone at n, 2n and 3n levels above its root.
 *
 * Properties: every program typechecks with no diagnostic; its types, the checker's memory, make fewer than one type a
 * level for each member of the levels below it, their second difference below a per-level copy's (growth.ts
 * fewerThanACopy); and its instantiations, which grow by a term for each relation and level below each extension (a hit
 * of the type cache that makes no type; depth.ts states the gap), grow no faster than quadratically (growth.ts
 * incrementsAtMostDouble). Neither law reads a measured count. Oracle: the compiler's own counts, compared across the
 * depths.
 */
import { costGate } from "#test/support/types/batch/measured.ts"
import { depthShapes } from "#test/types/schema/budget/depth.dictionary.ts"
import { depthCost } from "#test/types/schema/budget/depth.ts"

/**
 * The kills: a level copies every relation of the levels below it, each a type of its own, where its list's names are
 * checked against theirs (DeclaredOnce), so each level makes a type for each relation below it; and a level's levels
 * below are read once for each triple of them (LevelsBelow), its instantiations a term in L⁴.
 */
const kills = Object.freeze([
	{
		file: "packages/engine/src/types/schema/schema.ts",
		original: "> = MembersTyped<Relations> & ClashRefused<Relations, Clashing<Relations, Below>>",
		replacement:
			"> = MembersTyped<Relations> &\n\tClashRefused<\n\t\tRelations,\n\t\t| Clashing<Relations, Below>\n\t\t| ({ readonly [N in keyof Below]: { readonly copy: Below[N] } }[keyof Below] extends never ? never : never)\n\t>",
		why: "Each level copies every relation of the levels below it into a type of its own as its list's names are checked against theirs: a chain of module constants at 8, 16 and 24 levels makes 20,649, 24,693 and 29,187 types, a second difference of 450, at least a copy's 384 (6 relations a level, n = 8; 66 without it), every program still clean and the engine's declarations built; the property fails."
	},
	{
		file: "packages/engine/src/types/schema/schema.ts",
		original:
			"\t\t\t: { readonly [N in keyof B | keyof L]: N extends keyof B ? B[N] : L[N & keyof L] }\n",
		replacement:
			"\t\t\t: { readonly [N in keyof B | keyof L]: N extends keyof B ? (keyof B extends infer K ? (K extends N ? B[N] : never) : never) : L[N & keyof L] }\n",
		why: "An extension's record reads each name below it by a walk of every name below it (RecordOver), so a level costs a part for each pair of relations below it, its instantiations a term in L³: a chain of module constants at 8, 16 and 24 levels instantiates 110,177, 358,277 and 977,257, a second increment of 618,980 against twice the first's 248,100, every program clean and the engine's declarations built; the property fails."
	}
])

/**
 * Each chain's types make fewer than a per-level copy of the members below, and its instantiations grow no faster than
 * quadratically in its depth.
 */
export const depth = costGate(depthShapes, {
	box: "two uniform chains and qti-pie's chain, each at n, 2n and 3n levels above its root",
	name: (shape) => shape.name,
	measure: depthCost,
	oracle: {
		kind: "universal",
		name: "the compiler's own counts, compared across the depths"
	},
	kills
})
