/**
 * The law model decides each relation's unique objects beyond its primary key once, as it is built
 * (RelationLaws.beyond), comparing two guards by their predicates' canonical texts, each encoded once where its object
 * is built; and it specializes the schema once, over the theory whose containment evidence the plans' immediate laws
 * settle. Both are representation changes the decisions must survive unchanged.
 *
 * Each case draws a relation T's keys, each over its fields a and b, plain or over a selection of T by a conjunction of
 * `kind = j` and `flag = v` atoms, so keys share fields and guards in every arrangement: one subsuming another, two over
 * one selection and set of fields in two orders, none; and relations S whose `t` is contained, from every row or the
 * live ones, in K's key (K holds its key alone, so the reference is immediate), in T's, in one of T's drawn keys of
 * one field, at its selection, or in an S's (each with a field it does not reference, so deferred). A reference into a
 * key another key implies places that key's UNIQUE, the only way one key's object subsumes another's: an implied key
 * plans none of its own (laws/model/plan.ts impliedKeysOf). A key over every fact is a candidate key, and no two of those share a set of
 * fields, which the schema refuses (schema/own.ts distinctKeys). The oracles: every relation's objects beyond its
 * primary key are those the decision restated here keeps, comparing two guards by encoding both, as it did before a
 * guard carried its canonical text; no two of a relation's unique objects hold each other, since two that would are
 * one key (ir/law.ts KeyColumnSet); and a containment's law is immediate, in the specialized model and in its
 * evidence, exactly when it is into K.
 *
 * Features: a guarded key subsumed, two keys over one set in two orders as one object, a key beyond the primary, an
 * immediate containment, a deferred containment.
 *
 * A second property reads the objects beyond a primary key off what each object holds apart, over a box of range keys:
 * a relation R keyed by id, with one or two keys, a scalar key over a, b or both, referenced by a relation of its own
 * or not, or a range key over `during` beside any of id, a and b, each over every fact or the facts of kind 1
 * (ranged-keys.fixtures.ts). A range key comparing the fields of a key, or of a range key over its range, its guards
 * among the range key's, holds no two facts apart that key does not, so a write that probes it beside that key probes
 * an index for nothing (Neon laws.2-r2 #5). The oracle reads every object over every two of 48 facts, each two scalars
 * equal or not, of either kind, their ranges overlapping or not: every two facts an object holds apart, an object the
 * write probes holds apart, the primary key or one beyond it, and each object beyond it holds two facts apart no other
 * probed object does.
 *
 * Features (the range keys' property): a range key the primary key implies, a range key a scalar key implies, a range
 * key a range key implies, a range key beyond the primary key.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import { compileLaws } from "#compiler/laws/model/model.ts"
import { succeeded } from "#test/support/assert.ts"
import { ownedInput } from "#test/support/policy.ts"
import {
	type BeyondFeature,
	caseSpace,
	restated,
	sameKeyInTwoOrders,
	schemaOf,
	subsumes
} from "#test/unit/laws/model/beyond-primary.fixtures.ts"
import {
	guardReads,
	heldBy,
	rangedCaseGen,
	rangedKeyText,
	rangedSchemaOf
} from "#test/unit/laws/model/ranged-keys.fixtures.ts"

type RangedFeature =
	| "a range key the primary key implies"
	| "a range key a scalar key implies"
	| "a range key a range key implies"
	| "a range key beyond the primary key"

/**
 * The objects beyond a primary key and the immediate laws are decided as before, once, by guards' canonical texts and
 * the plans' immediate laws.
 *
 * @limitKind derived
 * @derivation floor 50, a quarter of 200, its suite's before it was a property
 *   (test/unit/laws/model/beyond-primary.test.ts at 4ca3036a)
 */
export const theObjectsBeyondAPrimaryKeyAndTheImmediateLawsAreDecidedAsBeforeOnceByGuardsCanonicalTextsAndThePlansImmediateLaws =
	property.explore(caseSpace, {
		needs: {},
		budget: { floor: 50 },
		check: (_, k: Case<BeyondFeature>) => (c) =>
			Effect.sync(() => {
				const owned = succeeded(ownedInput(schemaOf(c)))
				const model = succeeded(compileLaws(owned, { kind: "planned" }), "the schema compiles")
				for (const [name, laws] of model.relations) {
					const expected = restated(laws.uniques)
					assert.deepEqual(
						Arr.map(laws.beyond, (u) => identifierOf(u.named)),
						Arr.map(expected, (u) => identifierOf(u.named)),
						`${name}'s objects beyond its primary key`
					)
					const { others } = laws.uniques
					if (expected.length > 0) {
						k.note("a key beyond the primary")
					}
					if (Arr.some(others, (u) => u.kind === "guarded" && !expected.includes(u))) {
						k.note("a guarded key subsumed")
					}
					assert.ok(
						!Arr.some(others, (u, i) =>
							Arr.some(others, (w, j) => i < j && subsumes(w, u) && subsumes(u, w))
						),
						`no two of ${name}'s unique objects hold each other`
					)
				}
				if (
					Arr.some(c.keys, (x, i) => Arr.some(c.keys, (y, j) => i < j && sameKeyInTwoOrders(x, y)))
				) {
					k.note("two keys over one set in two orders, one object")
				}
				for (const e of model.theory.evidence.containments) {
					/** K holds its key alone and references nothing, so no reference into it is replaceable or on a cycle. */
					const immediate = e.to.relation === "K"
					assert.equal(
						Arr.every(e.laws, (l) => model.immediate.has(l)),
						immediate,
						`the containment of ${e.from.relation} in ${e.to.relation} is immediate exactly when it is into K`
					)
					assert.equal(
						e.context,
						immediate ? "immediate" : "committedSnapshot",
						"a containment's evidence context, the specialized model's verdict"
					)
					k.note(immediate ? "an immediate containment" : "a deferred containment")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the decision restated, two guards compared by encoding both; a containment immediate exactly when it is into K"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/beyond-primary.test.ts#theObjectsBeyondAPrimaryKeyAndTheImmediateLawsAreDecidedAsBeforeOnceByGuardsCanonicalTextsAndThePlansImmediateLaws:-:2.3.2.0.1.1.1.2.2.0.1.1.1.2.1.0.2.0"
				),
				reason:
					"T keyed over (b, a) and over (a, b) of its flagged facts of kind 1, one key in two orders, the second implied by the first, and an S contained in the first: guarded at the selection's earliest field (laws/model/plan.ts guardTerm), the key and the reference's target are one column set; guarded at each side's first term, the two guard b and a and install two UNIQUEs that hold each other. Since b178d293 the reference into an implied key ties with its superkey and takes it, so the steered case for two orders no longer met this, and the guardTerm kill survived; this case, from the rotating stream (seed 0x5bbc1f2a, case 196), kills it again",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/uniques.ts",
				original:
					"\t\t\t\t(w, j) => j !== i && objectSubsumes(w, u) && (j < i || !objectSubsumes(u, w))\n",
				replacement: "\t\t\t\t() => false\n",
				why: "laws/model/uniques.ts beyondPrimary keeps a guarded key another of its relation's unique objects subsumes, the UNIQUE a reference into an implied key places, so a write probes an object its key already holds."
			},
			{
				file: "packages/engine/src/laws/model/uniques.ts",
				original: "\ta.relation === b.relation && a.predicate.id === b.predicate.id",
				replacement: "\ta.relation === b.relation",
				why: "laws/model/uniques.ts objectSubsumes finds any two guards of one relation one guard (sameGuard compares no predicate)."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\treturn terms.reduce((held, t) => (rank(t) < rank(held) ? t : held))\n",
				replacement: "\treturn terms.reduce((held, t) => (rank(t) < rank(held) ? held : held))\n",
				why: "A selected side's first term is its guarded one (laws/model/plan.ts guardTerm), so two keys of one selection over its fields in two orders guard two columns and install two UNIQUEs that hold each other."
			}
		]
	})

/**
 * The objects a write probes beyond a relation's primary key hold every two facts apart its unique objects do, each
 * two no other probed object does: a range key a key comparing its fields implies is none of them.
 */
export const theObjectsBeyondAPrimaryKeyHoldApartWhatItsUniqueObjectsDoEachTwoFactsNoOtherDoesARangeKeyAKeyImpliesNone =
	property.exhaust(finite(rangedCaseGen), {
		needs: {},
		situations: [
			"a range key the primary key implies",
			"a range key a scalar key implies",
			"a range key a range key implies",
			"a range key beyond the primary key"
		] satisfies ReadonlyArray<Reached<RangedFeature>>,
		show: (keys) => Arr.join(Arr.map(keys, rangedKeyText), "; "),
		check: (_, k: Case<RangedFeature>) => (keys) =>
			Effect.sync(() => {
				const owned = succeeded(ownedInput(rangedSchemaOf(keys)))
				const model = succeeded(compileLaws(owned, { kind: "planned" }), "the schema compiles")
				const laws = defined(model.relations.get("R"), "R's laws")
				const { primary, others } = laws.uniques
				for (const u of others) {
					assert.ok(
						Arr.every(guardReads(u), (reads) => Arr.join(reads, ",") === "kind"),
						`${identifierOf(u.named)}'s guards each read kind, R's one selection`
					)
					if (u.kind === "range") {
						assert.equal<string>(u.range.name, "during", `${identifierOf(u.named)}'s range`)
					}
				}
				for (const u of others) {
					const probed = Arr.some(laws.beyond, (w) => w === u)
					const rest = [primary, ...Arr.filter(laws.beyond, (w) => w !== u)]
					if (probed) {
						assert.ok(
							!heldBy(u, rest),
							`${identifierOf(u.named)}, beyond R's primary key, holds two facts apart no other probed object does`
						)
						if (u.kind === "range") {
							k.note("a range key beyond the primary key")
						}
						continue
					}
					assert.ok(
						heldBy(u, rest),
						`every two facts ${identifierOf(u.named)} holds apart, an object no write probes, a probed object holds apart`
					)
					const implier = Arr.findFirst(rest, (w) => heldBy(u, [w]))
					if (u.kind === "range" && Option.isSome(implier)) {
						k.note(
							implier.value === primary
								? "a range key the primary key implies"
								: implier.value.kind === "range"
									? "a range key a range key implies"
									: "a range key a scalar key implies"
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "each unique object of R read over every two of 48 facts: those beyond its primary key hold apart every two any object does, each two no other probed object does"
		},
		box: "R keyed by id with one or two keys: a scalar key over a, b or both, referenced or not, or a range key over during beside any of id, a and b, each over every fact or the facts of kind 1",
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/beyond-primary.test.ts#theObjectsBeyondAPrimaryKeyHoldApartWhatItsUniqueObjectsDoEachTwoFactsNoOtherDoesARangeKeyAKeyImpliesNone:-:0.0.1.0.0.1.1.0.1.0"
				),
				reason:
					"R keyed by id, by a and by (id, during WITHOUT OVERLAPS): its primary key holds apart every two facts the range key does, but the law model found no object implies a range object, so a write probed the range key's index beyond the primary key for nothing (Neon laws.2-r2 #5, red before its fix, green at it)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/laws/model/beyond-primary.test.ts#theObjectsBeyondAPrimaryKeyHoldApartWhatItsUniqueObjectsDoEachTwoFactsNoOtherDoesARangeKeyAKeyImpliesNone:-:0.0.1.0.0.1.0.1.1.0.1"
				),
				reason:
					"R keyed by a and by a over its facts of kind 1, which key (a) implies, the second referenced: since b178d293 the reference takes the superkey (a, kind), a UNIQUE comparing kind, where the implied key's guarded UNIQUE cost the same, and the oracle, whose facts held id, a and b alone, died reading kind (ranged-keys.fixtures.ts scalarOf)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/uniques.ts",
				original: '\t(w.kind !== "range" || (u.kind === "range" && u.range === w.range))\n',
				replacement: '\tw.kind !== "range" && u.kind !== "range"\n',
				why: "laws/model/uniques.ts objectSubsumes finds no object implies a range object: a range key a key comparing its fields implies is probed beyond the primary key, an index for nothing."
			},
			{
				file: "packages/engine/src/laws/model/uniques.ts",
				original: '\t(w.kind !== "range" || (u.kind === "range" && u.range === w.range))\n',
				replacement: "\ttrue\n",
				why: "laws/model/uniques.ts objectSubsumes finds a range object implies a scalar one comparing its fields: the scalar key, which holds apart two facts whose ranges do not overlap, is never probed."
			},
			{
				file: "packages/engine/src/laws/model/uniques.ts",
				original: "\tguardsOf(w).every((g) => guardsOf(u).some((h) => sameGuard(h, g))) &&\n",
				replacement: "\ttrue &&\n",
				why: "laws/model/uniques.ts objectSubsumes reads no guard: a key over the facts of kind 1 implies a range key over every fact, whose two facts of kind 0 no probed object holds apart."
			}
		]
	})
