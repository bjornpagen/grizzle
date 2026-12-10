/**
 * A key another key of its relation implies installs no UNIQUE of its own (laws/model/plan.ts impliedKeysOf): no two
 * rows that break it hold where the implying key holds, whose UNIQUE refuses them for it, so its index would cost each
 * written row an entry and hold nothing more. A key over pred(at) beside owner is implied by a key over (owner, at), at
 * being pred(at) + 1 wherever pred(at) is not NULL: qti-pie's Node held a UNIQUE over (package, path, parent,
 * pred(at)) beside its key over (package, path, parent, at), one index entry per Node row for nothing.
 *
 * The box, exhausted: M keyed by (owner, at), keyed by id with a candidate key over (owner, at) or over (x, at), or
 * keyed by id alone; with a key over owner and pred(at), over owner, x and pred(at), or over x and pred(at); over every
 * fact of M, its live facts, or those whose x is 1, a selection that fixes the field x a key over (x, at) reads, which
 * the key over owner and pred(at) states no term of.
 *
 * Oracle: a second implementation, the box's implication read off its terms (implied-keys.fixtures.ts implied): the
 * installation places on M's table no UNIQUE and no column generated over pred(at) where the key is implied, and one
 * of each where it is not, beside the candidate key's UNIQUE where M holds one.
 *
 * A range key a scalar key implies is implied as a scalar key is: every two rows its WITHOUT OVERLAPS refuses agree at
 * its scalar terms and its selection's fixed fields, which is all a scalar key reads, so its GiST index costs each
 * written row an entry for nothing; before, every key with a range term was planned, implied or not.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	fixedTargetSchemaOf,
	type ImpliedAt,
	impliedAts,
	type ImpliedFeature,
	impliedGen,
	implied,
	placedOn,
	placedOnEach,
	type RangedFeature,
	rangedGen,
	rangedImplied,
	type RangedPlaced,
	rangedPlacedOn,
	rangedRefused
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
			"an implied key whose selection fixes a field of the implying key",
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
					if (drawn.selection !== "every fact") {
						c.note("an implied selected key")
					}
					if (drawn.base === "candidate key (x, at)" && drawn.terms === "owner, pred(at)") {
						c.note("an implied key whose selection fixes a field of the implying key")
					}
				}
				const candidate =
					drawn.base === "candidate key (owner, at)" || drawn.base === "candidate key (x, at)"
						? 1
						: 0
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
				original: '\t\t\t\t\t\t\t: impliedPlan(law, { kind: "key", law: by }, [])\n',
				replacement: "\t\t\t\t\t\t\t: done(this.#projectedKey(d.side, loc))\n",
				why: "Every key over a projected side places its UNIQUE and its pred column, an implied one among them, as Node's (package, path, parent, pred(at)) beside (package, path, parent, at) did; the property fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t? agreed.has(t.column)\n",
				replacement: "\t\t\t\t? true\n",
				why: "A field of the implying key is taken as one the implied key's rows agree at whether or not they do, so (owner, at) implies (x, pred(at)), owner unread, and M's key over (x, pred(at)) installs nothing, its law held by no index; the property fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\t\t...conjuncts.flatMap((c) => (c.kind === "fixed" ? [c.selector.col] : []))\n',
				replacement: "",
				why: "A field the implied key's selection fixes is no field its rows agree at: (x, at) implies no key over select(M, x = 1)(owner, pred(at)), and that key places a UNIQUE and a pred column an index already holds for it; the property fails."
			}
		]
	}
)

/**
 * A key another key implies installs nothing, and the reference choice counts nothing of it as installed
 * (laws/model/plan.ts referenceChoice): a fixed target it holds apart is referenced as though it were not stated, so a
 * schema with it places on every table exactly what the schema without it places.
 *
 * The box, exhausted: T with K over its facts' of k 1 (owner, x) and K', over its facts' of k 1 and positive n (owner, x),
 * which K implies, stated before K, after it, or not at all; and A(o) contained in T's facts of k 1, positive n and x 1
 * at their owner, whose shared reference lands on K''s columns. Oracle: the schema without K' (a metamorphic relation): each table's UNIQUEs and generated columns.
 */
export const aKeyAnotherKeyImpliesChangesNoReferenceAFixedTargetItHoldsApartTakes =
	property.exhaust(
		finite((s) => s.draw(element(impliedAts))),
		{
			needs: {},
			situations: [...impliedAts] satisfies ReadonlyArray<ImpliedAt>,
			check: (_, c) => (at) =>
				Effect.sync(() => {
					c.note(at)
					assert.deepEqual(
						placedOnEach(fixedTargetSchemaOf(at)),
						placedOnEach(fixedTargetSchemaOf("absent")),
						`K' stated ${at} K places on every table what the schema without it places`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the schema without the implied key: each table's UNIQUEs and generated columns"
			},
			box: "T with a key over its facts of k 1 and one over its facts of k 1 and positive n it implies, before it, after it or absent, and a containment into a fixed target the implied key holds apart",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: "\t\t\timplied.has(law.id) ||\n",
					replacement: "",
					why: "The reference choice counts the UNIQUE and the law column of a key another key implies as installed, which the law model never installs: a fixed target that key holds apart takes the shared reference as free, and its UNIQUE, its law column and a constant column on A are installed where T's own columns cost two."
				}
			]
		}
	)

/**
 * A range key a scalar key of its relation implies places no WITHOUT OVERLAPS and no law column of its own, and the
 * implying key's UNIQUE or primary key lists its law; one stated over every fact of M is a declared key, always kept,
 * and one a coverage references keeps its WITHOUT OVERLAPS, which PostgreSQL's PERIOD foreign key needs over exactly
 * its columns (42830). A key of its range alone over a selected side is refused where it places its WITHOUT OVERLAPS, a
 * write's probe reading no selection of one, and is installed nowhere, and refused for nothing, where a key implies it.
 *
 * The box, exhausted: M keyed by owner, by id with a candidate key over owner or over x, or by id alone; with a range
 * key over (owner, during), (x, during) or during alone, over every fact of M, its live facts, or those whose x is 1,
 * and a coverage of S's facts referencing its side, or none. Oracle: a second implementation, the box's implication
 * read off its terms, its selection and its coverage (implied-keys.fixtures.ts rangedImplied, rangedRefused).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRangeKeyAScalarKeyImpliesInstallsNoWithoutOverlapsOfItsOwnUnlessDeclaredOrCovered =
	property.exhaust(finite(rangedGen), {
		needs: {},
		situations: [
			"an implied range key over the primary key",
			"an implied range key over a candidate key",
			"an implied range key whose selection fixes a field of the implying key",
			"an implied range key of its range alone",
			"a declared range key",
			"a range key a coverage references",
			"a range key of its range alone no key implies, refused",
			"a range key no key implies"
		] satisfies ReadonlyArray<RangedFeature>,
		check: (_, c) => (drawn) =>
			Effect.sync(() => {
				const isImplied = rangedImplied(drawn)
				if (isImplied) {
					c.note(
						drawn.base === "primary key (owner)"
							? "an implied range key over the primary key"
							: "an implied range key over a candidate key"
					)
					if (drawn.base === "candidate key (x)" && drawn.terms !== "x, during") {
						c.note("an implied range key whose selection fixes a field of the implying key")
					}
					if (drawn.terms === "during") {
						c.note("an implied range key of its range alone")
					}
				} else if (drawn.selection === "every fact") {
					c.note("a declared range key")
				} else if (drawn.covered) {
					c.note("a range key a coverage references")
				} else if (rangedRefused(drawn)) {
					c.note("a range key of its range alone no key implies, refused")
				} else {
					c.note("a range key no key implies")
				}
				const expected: RangedPlaced = rangedRefused(drawn)
					? { kind: "refused" }
					: {
							kind: "placed",
							withoutOverlaps: isImplied ? 0 : 1,
							lawColumns: !isImplied && drawn.selection !== "every fact",
							listed: isImplied
						}
				assert.deepEqual(
					rangedPlacedOn(drawn),
					expected,
					`${Formatter.format(drawn)}: ${expected.kind === "refused" ? "refused, a range-alone key over a selected side" : isImplied ? "M's table holds no WITHOUT OVERLAPS and no law column of the implied range key, its law listed on the implying key" : "M's table holds the range key's WITHOUT OVERLAPS"}`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the box's implication read off its terms, its selection and its coverage (implied-keys.fixtures.ts rangedImplied, rangedRefused): no WITHOUT OVERLAPS and no law column where implied, its law on the implying key, one WITHOUT OVERLAPS where not, refused where a key of its range alone over a selected side is not implied"
		},
		box: "M keyed by owner, by id with a candidate key over owner or x, or by id alone; a range key over (owner, during), (x, during) or during, over every fact, the live ones or those of x 1, covered by S or not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t\treturn by === undefined ? [] : [[key.law, by.law]]\n",
				replacement: "\t\t\t\t\treturn []\n",
				why: "No range key is implied, as before: a key over the live facts' (owner, during) beside M's primary key over owner places its WITHOUT OVERLAPS and its law column, a GiST entry per row an index already holds apart; the property fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t} else if (ranges === 1 && !covered.some((to) => sameSide(side, to))) {\n",
				replacement: "\t\t\t} else if (ranges === 1) {\n",
				why: "A range key a coverage references is implied as any other is: M's key over its live facts' (owner, during) beside its primary key over owner places no WITHOUT OVERLAPS, which S's PERIOD foreign key into that side needs over exactly its columns, PostgreSQL refusing the reference without it (42830); the property fails."
			}
		]
	})
