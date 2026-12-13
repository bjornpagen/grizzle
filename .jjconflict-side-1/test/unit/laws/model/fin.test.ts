/**
 * A family's natives are exactly fin.md §5.2's lemmas on w4-w7 §2.1's three axes, read from the law model's native
 * objects, never from SQL text. The oracle is the specification turned into a checker: §2.1's table states, for each
 * shape, the foreign keys (their pairs as a set, their update action and their deferral), the keys and the CHECKs, and
 * the checker builds that expectation from the shape alone.
 *
 * - **owner:** its holding reference, Member(g…) → Owner(‹k⁺›, k…), ‹k⁺› the owner's first key field where its count is
 *   above 0, deferred; and where it carries copies, their foreign key Member(g…, carried…) → Owner(k…, carried…), ON
 *   UPDATE CASCADE, immediate (the owner is immutable, so no cascade feeds its target);
 * - **predecessor:** Member(g…, ‹p›, i, carried…) → Member(g…, i, ‹s›, carried…), each member's predecessor one whose
 *   successor is its slot, immediate when ordered and deferred when counted;
 * - **last:** Owner(k…, ‹pn›, ‹pn›, carried…) → Member(g…, i, ‹s›, carried…), the owner's last member one whose
 *   successor is its own slot, deferred (the owner ↔ family cycle);
 * - **keys:** `UNIQUE (g…, i)`, which with ‹p› injective holds each member the predecessor of at most one, a member superkey (g…, i, ‹s›) per distinct carried set,
 *   the owner's (k…) beside its carried set and its (‹k⁺›, k…), and no other;
 * - **merging:** every containment that rides an axis has no native of its own: its pairs are the axis's, its law is
 *   among the axis's laws after the family's, and its lowering lists the axis's foreign key;
 * - **the bound:** no CHECK of an ordered family, and a counted family's accepts exactly the rows where `0 ≤ ‹i›`,
 *   since a law column has no natural domain: the predecessor and last axes bound every index below its owner's count;
 * - **the pins:** an accumulated copy's containment states the base pin `base > 0 OR f = start` on its source, the
 *   index on the predecessor axis and the count on the last; the owner axis of a family over every fact has no base;
 * - **the generated columns:** ‹p› is pred of the index and ‹pn› pred of the count, NULL at 0.
 *
 * Bound: every family of group width 1 or 2, ordered or counted, with a caller copy or none and an accumulated copy or
 * none on each axis it admits: 2 × 4³ ordered and 2 × 4 counted, 136 schemas, exhausted. A counted family's CHECK is
 * judged on every index in −1 … 3, and a pin on every base in 0 … 2 against its start and
 * another value. A lemma restated on an axis is judged on every family of either order and width, on each axis its
 * sides can name.
 *
 * Features: the shapes' orders, widths and copies on each axis; each axis a lemma is restated on; one to three counted
 * families, folded and unfolded.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { NativeOf } from "#compiler/ir/law.ts"
import {
	familyLaw,
	foreignKeyShapes,
	loweringOf,
	modelOf,
	ridingLaws
} from "#test/support/unit/laws/model/natives.ts"
import {
	checkDisjoint,
	checkShape,
	type DisjointFeature,
	disjointFeatures,
	disjointGen,
	expectedForeignKeys,
	type Feature,
	features,
	lemmaOf,
	type RestatedFeature,
	restatedGen,
	schemaOf,
	shapeGen
} from "#test/unit/laws/model/fin.fixtures.ts"

/** A family's natives are §2.1's three axes every family of group width 1 or 2, ordered or counted, with 0 to 2 copies on each axis. */
export const aFamilysNativesAre21sThreeAxesEveryFamilyOfGroupWidth1Or2OrderedOrCountedWith0To2CopiesOnEachAxis =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (s) =>
			Effect.sync(() => {
				c.note(s.order)
				if (s.width === 2) {
					c.note("two group fields")
				}
				for (const [axis, feature] of [
					["owner", "an owner copy"],
					["predecessor", "a predecessor copy"],
					["last", "a last copy"]
				] as const) {
					if (s[axis].length > 0) {
						c.note(feature)
					}
					if (s[axis].length > 1) {
						c.note("two copies on one axis")
					}
					if (Arr.contains(s[axis], "accumulated")) {
						c.note("an accumulated copy")
					}
				}
				checkShape(s)
			}),
		oracle: {
			kind: "specification",
			name: "w4-w7 §2.1's axis table as a checker, its CHECKs by the reference evaluator"
		},
		box: "every family of group width 1 or 2, ordered or counted, with a caller copy or none and an accumulated copy or none on each axis it admits",
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/fin.test.ts#aFamilysNativesAre21sThreeAxesEveryFamilyOfGroupWidth1Or2OrderedOrCountedWith0To2CopiesOnEachAxis:-:0.0.0.0.0.0.0.1"
				),
				reason:
					"an ordered family of group width 1 whose last axis, deferred, carries an accumulated copy: the GeneratedCheck pinning the copy's base made immediateOf hold the copy at every statement, so theoryEvidence labelled its containment immediate though its axis's foreign key is checked at the COMMIT (Neon laws.1 #1, red before 0ec56cac, green at it)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tconst copies = isNonEmpty(carried.owner)\n",
				replacement: "\t\tconst copies = carried.owner.length >= 0\n",
				why: "An owner axis that carries no copy installs a foreign key of its own into the owner's bare key beside its holding reference, which proves all it would (laws/model/plan.ts #familyPlan); every shape with no owner copy holds one foreign key more, and the axis table fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t{ relation: member, base: predecessorBase, keyed: familyKeyColumns },\n",
				replacement:
					"\t\t\t\t{ relation: member, base: predecessorBase, keyed: predecessorSlot },\n",
				why: "The predecessor axis's reverse probe indexed by (g…, ‹p›), the columns that pair with the family key, where the probe binds the member's own family key (g…, i), whose UNIQUE serves it at one row (laws/model/plan.ts #familyPlan): every family installs an index over (g…, ‹p›) no law needs, and the reverse indexes' table fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\t\t\t\t\t? "immediate"',
				replacement: '\t\t\t\t\t? "deferred"',
				why: "An ordered family's predecessor axis deferred (laws/model/plan.ts family axes); the axis table fails."
			},
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: '\t\t\treturn object.deferrable ? "commit" : "statement"\n',
				replacement: '\t\t\treturn "statement"\n',
				why: "A deferrable foreign key counted as refusing at the statement (laws/model/model.ts enforcement): a copy riding a deferred axis is held at every statement, its evidence immediate, though a statement may break it until the COMMIT; the copies' check fails."
			},
			{
				file: "packages/engine/src/laws/model/model.ts",
				original:
					"\t\tlatest.set(law, enforcements.indexOf(known) > enforcements.indexOf(at) ? known : at)\n",
				replacement: "\t\tlatest.set(law, at)\n",
				why: "A law held when the last object listing it refuses, not the latest (laws/model/model.ts enforcedOf): an accumulated copy's pin, a CHECK listed after its deferred axis, makes the copy held at every statement; the copies' check fails."
			}
		]
	})

/** A family's natives are §2.1's three axes a restated lemma rides its axis with no pair: its law is on the axis's foreign key, which names it. */
export const aFamilysNativesAre21sThreeAxesARestatedLemmaRidesItsAxisWithNoPairItsLawIsOnTheAxissForeignKeyWhichNamesIt =
	property.exhaust(finite(restatedGen), {
		needs: {},
		situations: [
			"owner",
			"predecessor",
			"last",
			"counted",
			"two group fields"
		] satisfies ReadonlyArray<Reached<RestatedFeature>>,
		check: (_, c: Case<RestatedFeature>) => (r) =>
			Effect.sync(() => {
				c.note(r.axis)
				if (r.shape.order === "counted") {
					c.note("counted")
				}
				if (r.shape.width === 2) {
					c.note("two group fields")
				}
				const desc = schemaOf(r.shape)
				const model = modelOf({
					...desc,
					statements: [...desc.statements, lemmaOf(r)]
				})
				assertThat(
					foreignKeyShapes(model),
					multisetOf(expectedForeignKeys(r.shape)),
					"a restated lemma adds no foreign key"
				)
				const law = familyLaw(model, { owner: "Owner", count: "n" })
				const [riding, ...more] = ridingLaws(model, r.axis)
				assert.ok(
					riding !== undefined && more.length === 0,
					`the restated ${r.axis} lemma rides its axis`
				)
				const [fk, ...others] = Arr.filter(
					loweringOf(model, riding),
					(o): o is NativeOf<"ForeignKey"> => o.kind === "ForeignKey"
				)
				assert.ok(
					fk !== undefined && others.length === 0,
					`the restated ${r.axis} lemma lowers to its axis's foreign key`
				)
				assert.equal(fk.lawIds[0], law, "the axis reports the family's law first")
				assert.ok(Arr.contains(fk.lawIds, riding), `the ${r.axis} axis names the restated lemma`)
			}),
		oracle: { kind: "specification", name: "w4-w7 §2.1's merging rule" },
		box: "a family of either order and width with its lemma restated on each axis its sides can name",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/families.ts",
				original: "\t\tpairs.length >= width &&",
				replacement: "\t\tpairs.length > width &&",
				why: "A containment rides an axis only beside a carried pair, so a restated lemma lowers to its own foreign key; the restated lemmas fail."
			}
		]
	})

/** A family's natives are §2.1's three axes a member in several counted families: every family's columns and axes its own. */
export const aFamilysNativesAre21sThreeAxesAMemberInSeveralCountedFamiliesEveryFamilysColumnsAndAxesItsOwn =
	property.exhaust(finite(disjointGen), {
		needs: {},
		situations: disjointFeatures satisfies ReadonlyArray<Reached<DisjointFeature>>,
		check: (_, c: Case<DisjointFeature>) => (d) =>
			Effect.sync(() => {
				c.note(d.length === 1 ? "1 counted" : d.length === 2 ? "2 counted" : "3 counted")
				if (Arr.contains(d, true)) {
					c.note("a folded family")
				}
				if (Arr.contains(d, false)) {
					c.note("an unfolded family")
				}
				if (Arr.contains(d, true) && Arr.contains(d, false)) {
					c.pair("a folded family", "an unfolded family")
				}
				checkDisjoint(d)
			}),
		oracle: {
			kind: "specification",
			name: "rows-first §1: each family's drawn columns and axes distinct by identity"
		},
		box: "a member in 1 to 3 counted families, each folded by a sum or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/families.ts",
				original: '\t\tshape,\n\t\tnext: drawnColumn("next", id, law)\n\t})',
				replacement:
					'\t\tshape,\n\t\tnext: drawnColumn(indexField === undefined ? "index" : "next", id, law)\n\t})',
				why: "A counted family's successor drawn as its index column (analysis/theory/families.ts familyShape); the disjoint families fail."
			}
		]
	})
