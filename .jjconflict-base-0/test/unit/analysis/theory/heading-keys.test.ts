/**
 * A key over a derived relation whose fields hold a key its definition proves holds of every database, over every fact
 * of the relation and any selection of them, live or stored alike, so it is no law: no trigger judges it, no write is
 * checked against it, and a stored relation's view holds no key for it beyond its proven key's, which its table's
 * unique index keeps (analysis/derived/analyze.ts provesKey, analysis/theory/laws.ts `#key`, storedRead). Its proven
 * keys are its whole heading's, its facts being a set, and an aggregate's groups', each group's one fact. A key that
 * holds no proven key still states something, and stays a law. metis's RecordingStart, the union of RecordingObject's
 * epoch and LegacyRecording's start each renamed to `at`, keyed by (number, generation, at), its whole heading, held a
 * key law whose triggers read both arms, so every carry and pin commit that wrote either was refused a borrow for a law
 * that cannot fail (census L13, 10 faults); PartOver, keyed by its whole heading (child, number, generation) over arms
 * that rename nothing, is the same statement. A key over an aggregate's groups is the same statement of its groups: a
 * rule over a live aggregate keyed by its group, a learner's count of attempts by the learner, was judged by a trigger
 * that borrowed every write of an immutable relation it read (test/pg/laws/rule-aggregate.test.ts, BorrowRefused).
 *
 * A key law over a stored relation's every fact is evidence of a key of it, the UNIQUE its table holds: stated over an
 * alias of the relation, a second derived relation of its definition, the evidence named the constraint by the alias,
 * which no table holds, where the law model installs it by the canonical relation (laws/model/model.ts), so a query
 * resting a key on it rested it on a constraint no installation has (analysis/theory/theory.ts storedKeyEvidence).
 *
 * The box, exhausted: Start of one arm, of two arms each delivering its own `at`, of two arms renaming their columns to
 * `at`, or of Own's facts aggregated by number, beside Started of the same definition; live, or stored in a unit of each
 * number sealed at founding; keyed by its whole heading in its order or in another, by (number, generation), by
 * `number` alone or by `generation` alone; stated over Start or over Started; over every fact or the facts whose `at` is
 * not 0.
 *
 * Oracle: a second implementation, the key Start's definition proves read off its arms (heading-keys.fixtures.ts
 * provenKeyOf, holdsProvenKey): its whole heading, or an aggregate's groups. The compiled theory states no law of the
 * key statement where its terms hold the proven key, and one where they do not; the view of the relation it is stated
 * over holds one key beyond its proven ones exactly where the key states a law of a stored relation's every fact, the
 * key its table's UNIQUE evidences, which the theory states as evidence under the name the key is stated over, of the
 * constraint the law model installs.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	type HeadingFeature,
	headingGen,
	holdsProvenKey,
	statedOf
} from "#test/unit/analysis/theory/heading-keys.fixtures.ts"

/**
 * A key over a derived relation that holds a key its definition proves states no law, live or stored; one that holds
 * none states one.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aKeyOverADerivedRelationThatHoldsAKeyItsDefinitionProvesStatesNoLawAndAnotherStatesOne =
	property.exhaust(finite(headingGen), {
		needs: {},
		situations: [
			"a whole heading in its order",
			"a whole heading in another order",
			"a whole heading over renamed arms",
			"an aggregate's groups",
			"a proven key over a selection",
			"a proven key of a stored relation",
			"a key holding no proven key",
			"a key holding no proven key over a stored relation's every fact",
			"a key holding no proven key over a stored relation's selection, refused",
			"a key holding no proven key over a stored relation's every fact, stated over Started"
		] satisfies ReadonlyArray<HeadingFeature>,
		check: (_, c) => (drawn) =>
			Effect.sync(() => {
				const where = Formatter.format(drawn)
				const proven = holdsProvenKey(drawn)
				const stored = drawn.holding === "stored"
				const evidenced = !proven && stored && !drawn.selected
				const outcome = statedOf(drawn)
				if (!proven) {
					c.note("a key holding no proven key")
					if (evidenced) {
						c.note("a key holding no proven key over a stored relation's every fact")
						if (drawn.over === "Started") {
							c.note(
								"a key holding no proven key over a stored relation's every fact, stated over Started"
							)
						}
					}
					if (stored && drawn.selected) {
						c.note("a key holding no proven key over a stored relation's selection, refused")
						refused(
							outcome,
							"UnsupportedLawFamily",
							`${where}: a law of a key over a stored relation's selection is refused, a law column its table holds none of`
						)
						return
					}
				} else {
					if (drawn.arms === "an aggregate") {
						c.note("an aggregate's groups")
					} else if (drawn.terms === "number, generation, at") {
						c.note("a whole heading in its order")
					} else {
						c.note("a whole heading in another order")
					}
					if (drawn.arms === "two arms renaming to at") {
						c.note("a whole heading over renamed arms")
					}
					if (drawn.selected) {
						c.note("a proven key over a selection")
					}
					if (stored) {
						c.note("a proven key of a stored relation")
					}
				}
				const stated = succeeded(outcome, `${where}: the schema compiles`)
				assert.equal(
					stated.holding,
					drawn.holding,
					`${where}: ${drawn.over} is held as the case holds it`
				)
				assert.equal(
					stated.laws,
					proven ? 0 : 1,
					`${where}: the key statement states ${proven ? "no law, its definition proving the key" : "one law"}`
				)
				assert.equal(
					stated.viewKeys,
					evidenced ? 1 : 0,
					`${where}: ${drawn.over}'s view holds ${evidenced ? "the key, its table's UNIQUE evidencing it" : "no key beyond its proven ones"}`
				)
				assert.deepEqual(
					stated.evidenced,
					evidenced ? [{ relation: drawn.over, installed: true }] : [],
					`${where}: the theory states ${evidenced ? `the key of ${drawn.over} as evidence, of the UNIQUE the law model installs` : "no key evidence of the law"}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the key Start's definition proves read off its arms (heading-keys.fixtures.ts provenKeyOf, holdsProvenKey): no law where the key's terms hold it, one where they do not, and a key of a stored relation's view beyond its proven ones exactly where that law reads its every fact, evidence of the UNIQUE the law model installs"
		},
		box: "Start of one arm, two arms delivering their own at, two arms renaming to at, or Own aggregated by number, beside Started of its definition; live or stored in a unit sealed at founding; keyed by (number, generation, at), (at, number, generation), (number, generation), number or generation; stated over Start or Started; over every fact or those whose at is not 0",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/theory.ts",
				original: "\t\tconstraint: identifierOf(identity.key(d.rel.name, fields)),\n",
				replacement: "\t\tconstraint: identifierOf(identity.key(d.side.relation, fields)),\n",
				why: "A key stated over Started, an alias of the stored Start, is evidence naming its constraint by the alias, a UNIQUE no table holds, where the law model installs it by Start; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\tread.keys.some((k) => k.fields.every((f) => fields.includes(f)))\n",
				replacement: "\tfalse\n",
				why: "No key over a derived relation is taken for one its definition proves, so RecordingStart's (number, generation, at) and an aggregate's key over its groups each state a law no database breaks; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\tread.keys.some((k) => k.fields.every((f) => fields.includes(f)))\n",
				replacement: "\tfields.length > 0\n",
				why: "Every key over a derived relation's fields is taken for one its definition proves, so a key over number alone of a union, which two facts of one number and two instants break, states no law; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\tread.keys.some((k) => k.fields.every((f) => fields.includes(f)))\n",
				replacement: "\tread.keys.some((k) => fields.every((f) => k.fields.includes(f)))\n",
				why: "A key over fields a proven key holds, not one that holds a proven key, is taken for proven, so a key over a union's number alone, narrower than its whole heading, states no law; the property fails."
			},
			{
				file: "packages/engine/src/analysis/derived/analyze.ts",
				original: "\t\treturn fields === undefined || provesKey(read, fields) ? [] : [fields]\n",
				replacement:
					"\t\treturn fields === undefined ||\n\t\t\tread.keys.some((k) => k.fields.length === fields.length && k.fields.every((f) => fields.includes(f)))\n\t\t\t? []\n\t\t\t: [fields]\n",
				why: "A stored relation's view takes a key wider than its proven one, (number, generation) of an aggregate by number, for a key of its own, which no law states and no UNIQUE evidences; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/laws.ts",
				original: "\t\t\t\t\tread !== undefined &&\n",
				replacement: "\t\t\t\t\tfalse &&\n",
				why: "The theory states a law of every key over a derived relation, its whole heading's and an aggregate's groups' among them, as RecordingStart's (number, generation, at) was, its triggers judging a law no database breaks; the property fails."
			},
			{
				file: "packages/engine/src/analysis/theory/theory.ts",
				original:
					"\t\t\tderivedRead: (relation) => this.checked.canonicalNamed(relation)?.definition.read,\n",
				replacement: "\t\t\tderivedRead: () => undefined,\n",
				why: "No derived relation's proven keys reach the theory, so a key over its whole heading or an aggregate's groups states a law; the property fails."
			}
		]
	})
