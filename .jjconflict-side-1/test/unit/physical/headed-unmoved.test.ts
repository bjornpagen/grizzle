/**
 * A core that no conjunct leaves is the core it was (physical/ddl/deltas.ts headed): headed moves into a delta read's
 * selection each conjunct of a core over that read's columns and constants alone, and a core it moves none of keeps its
 * WHERE as written, every AND and OR in its place. A WHERE rebuilt from its conjuncts would mean the same and print
 * otherwise: an AND inside an AND flattened, its parentheses gone, so a judged statement's text, and the digests over
 * it, would move with no conjunct moved.
 *
 * The box is exhausted: every WHERE of S's two columns up to three levels of AND and OR, over a read of T's delta
 * beside S, none of whose conjuncts reads the delta.
 *
 * Oracle: the specification, headed's WHERE structurally the written one.
 *
 * Features: a nested AND, the shape a rebuild flattens, and a WHERE of no nested AND.
 */
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, eq } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	nestsAnd,
	type Where,
	wheresOf,
	whereGen
} from "#test/unit/physical/headed-unmoved.fixtures.ts"

type Reached = "a nested AND" | "a WHERE of no nested AND"

/** A core headed moves no conjunct of keeps its WHERE as written. */
export const aCoreNoConjunctLeavesKeepsItsWhereAsWritten = property.exhaust(finite(whereGen), {
	needs: {},
	situations: ["a nested AND", "a WHERE of no nested AND"],
	check: (_, c: Case<Reached>) => (w: Where) =>
		Effect.sync(() => {
			c.note(nestsAnd(w) ? "a nested AND" : "a WHERE of no nested AND")
			const { written, headed } = wheresOf(w)
			assertThat(headed, eq(written), "headed keeps the WHERE of a core it moves no conjunct of")
		}),
	oracle: {
		kind: "specification",
		name: "headed's WHERE structurally the written one, where no conjunct reads the delta"
	},
	box: "every WHERE of S's two columns up to three levels of AND and OR, over a read of T's delta beside S, none of whose conjuncts reads the delta",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/deltas.ts",
			original: "\t\t\tif (into.size === 0) {\n\t\t\t\treturn core\n\t\t\t}\n",
			replacement: "",
			why: "A core no conjunct leaves is rebuilt from its conjuncts, its WHERE an AND of them: an AND inside an AND is flattened, so the statement prints otherwise with no conjunct moved."
		}
	]
})
