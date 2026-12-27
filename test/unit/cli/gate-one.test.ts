/**
 * A side's selection (`g.cols(...).where`) carries its predicate's refusals.
 */
import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

/** A side's selection carries its predicate's refusals, and a well-formed one none. */
export const aSelectionCarriesItsPredicatesRefusals = property.exhaust(
	finite((source) => source.draw(int(0, 1))),
	{
		needs: {},
		situations: [],
		check: () => (malformed: number) =>
			Effect.sync(() => {
				const R = g.relation("R", { a: g.sha256, t: g.str.bytes(8) }, (r) => [r.a])
				const T = g.relation("T", { a: g.sha256 }, (t) => [t.a])
				const side = g.on(
					g.select(R, (r) => g.eq(r.t, g.typed(g.str.bytes(malformed === 1 ? 0 : 8), "x"))),
					(r) => [r.a]
				)
				const c = g.inclusion(
					"probe",
					g.hidden,
					side,
					g.on(T, (t) => [t.a])
				)
				assert.deepEqual(
					Arr.map(c.decl.refusals, (x) => x.code),
					malformed === 1 ? ["GZ0102"] : [],
					"the predicate's refusals are the constraint's"
				)
			}),
		oracle: { kind: "specification", name: "a selection's refusals are its side's" },
		box: "a selection of a well-formed and of a malformed literal",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "...w.refusals,\n\t\t\t\t...foreignFields(w, r.row,",
				replacement: "...foreignFields(w, r.row,",
				why: "A malformed selection is written without its refusal, so the description states a predicate no checker read."
			}
		]
	}
)
