/**
 * A key another key of its relation implies installs no UNIQUE of its own (laws/model/plan.ts impliedKeysOf): no two
 * rows that break it hold where the implying key holds, whose UNIQUE refuses them for it, so its index would cost each
 * written row an entry and hold nothing more. A key over pred(at) beside owner is implied by a key over (owner, at), at
 * being pred(at) + 1 wherever pred(at) is not NULL: qti-pie's Node held a UNIQUE over (package, path, parent,
 * pred(at)) beside its key over (package, path, parent, at), one index entry per Node row for nothing.
 *
 * The box, exhausted: M keyed by (owner, at), keyed by id with a candidate key over (owner, at), or keyed by id alone;
 * with a key over owner and pred(at), over owner, x and pred(at), or over x and pred(at); over every fact of M or its
 * live facts.
 *
 * Oracle: a second implementation, the box's implication read off its terms (implied-keys.fixtures.ts implied): the
 * installation places on M's table no UNIQUE and no column generated over pred(at) where the key is implied, and one
 * of each where it is not, beside the candidate key's UNIQUE where M holds one.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type ImpliedFeature,
	impliedGen,
	implied,
	placedOn
} from "#test/unit/laws/model/implied-keys.fixtures.ts"

/**
 * A key another key implies places no UNIQUE and no law column of its own; any other places one of each.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aKeyAnotherKeyOfItsRelationImpliesInstallsNoUniqueOfItsOwn = property.exhaust(
	finite(impliedGen),
	{
		needs: {},
		situations: [
			"an implied key over the primary key",
			"an implied key over a candidate key",
			"an implied selected key",
			"a key no other implies"
		] satisfies ReadonlyArray<ImpliedFeature>,
		check: (_, c) => (drawn) =>
			Effect.sync(() => {
				const where = Formatter.format(drawn)
				const placed = placedOn(drawn)
				const isImplied = implied(drawn)
				if (!isImplied) {
					c.note("a key no other implies")
				} else {
					c.note(
						drawn.base === "primary key (owner, at)"
							? "an implied key over the primary key"
							: "an implied key over a candidate key"
					)
					if (drawn.selected) {
						c.note("an implied selected key")
					}
				}
				const candidate = drawn.base === "candidate key (owner, at)" ? 1 : 0
				assert.deepEqual(
					placed,
					{ uniques: candidate + (isImplied ? 0 : 1), predColumns: isImplied ? 0 : 1 },
					`${where}: M's table holds ${isImplied ? "no UNIQUE and no pred column of the implied key" : "the key's UNIQUE and its pred column"}${candidate === 1 ? ", beside the candidate key's UNIQUE" : ""}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the box's implication read off its terms (implied-keys.fixtures.ts implied): no UNIQUE and no pred column where implied, one of each where not"
		},
		box: "M keyed by (owner, at), by id with a candidate key over (owner, at), or by id alone; a key over (owner, pred(at)), (owner, x, pred(at)) or (x, pred(at)), over every fact or the live ones",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\t\t\t\t\treturn done(this.#impliedKeys.has(law.id) ? [] : this.#projectedKey(d.side, loc))\n",
				replacement: "\t\t\t\t\t\treturn done(this.#projectedKey(d.side, loc))\n",
				why: "Every key over a projected side places its UNIQUE and its pred column, an implied one among them, as Node's (package, path, parent, pred(at)) beside (package, path, parent, at) did; the property fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\t\t(u) => u.field === t.field && (u.kind === t.kind || (t.kind === "field" && u.kind === "pred"))\n',
				replacement:
					'\t\t\t(u) => (u.field === t.field && u.kind === t.kind) || (t.kind === "field" && u.kind === "pred")\n',
				why: "A field of the implying key is read off any pred term, whichever field it is pred of, so (owner, at) implies (x, pred(at)), owner unread, and M's key over (x, pred(at)) installs nothing, its law held by no index; the property fails."
			}
		]
	}
)
