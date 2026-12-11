/**
 * The native constraints grizzle installs mean what its laws mean. Three readings of one schema meet here: an oracle
 * of the laws' meaning; the native model (test/support/native/model.ts), which evaluates the native objects the law
 * model installs with PostgreSQL's semantics (UNIQUE NULLS DISTINCT and WITHOUT OVERLAPS, FOREIGN KEY … MATCH SIMPLE
 * and PERIOD, immediate or deferred, ON UPDATE CASCADE, CHECK, generated and drawn law columns, declared domains); and
 * PostgreSQL itself, at the pg tier. The oracle is never the compiler: the host law model (test/support/laws/model.ts)
 * for partial projections, keys, containments, range keys and coverage, and for a family the family model
 * (test/support/families), which states when PostgreSQL checks each of the lemma's constraints, and the theorem.
 *
 * Over every state, every law the host model finds broken is refused by a constraint that discharges it, and every
 * constraint the state breaks discharges a law it breaks, so the installation accepts a state exactly when every law
 * holds. Over every transaction from a committed state, each order a writer may send its statements in (one per table
 * and change, a table's removals before its additions, and each immediate reference's target added before and removed
 * after its source) commits exactly when the state it leaves is lawful, and a refusal names a law broken at that
 * moment. A family's transactions, its count's update writing its owner's row alone, since no member holds the count,
 * commit or are refused where the family model says, at the same statement or at COMMIT, reporting the laws of the constraints it finds broken.
 *
 * - Box: every rule of the partial-projection lowering with each of its selections, over every state of at most two
 *   Owner rows and three of every other relation, and every order a writer sends.
 * - Explored: drawn schemas over selections of the whole predicate language, puts included, their states and
 *   transactions drawn.
 * - Fin box: the fin lemma stated as plain laws, no owner or an owner of count 0 to 3 over its first four slots, each
 *   holding no row, one or two, every successor drawn from its slot and the count, against the family theorem's
 *   constraints.
 * - Fin programs: every state a family program's statements leave, lawful, breaking and misordered, refused at the
 *   statement or at COMMIT where the family model says.
 * - Family box: grizzle's own families, each shape ordered and counted, over the fin box's states.
 * - Family programs: grizzle's own families' transactions, drawn successors, count updates and each axis's deferral,
 *   as the family model runs them.
 * - Range box: every range rule over at most two rows of Visit and of Shift, keys WITHOUT OVERLAPS over fields and law
 *   columns and PERIOD foreign keys from and into selected sides.
 * - Pairs: two laws over selections of one relation kept apart, each refused by its own constraint but a key whose
 *   every violation breaks the other too, or which its relation's primary key implies, and a rule stated in both
 *   orientations installed as one law.
 *
 * Features: each suite's rule kinds, verdicts and variants (RuleFeature, ExploredFeature, FinFeature, FamilyFeature,
 * RangeFeature, PairFeature), the vocabularies its coverage requires.
 */

import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	BOX_RULES,
	boxGen,
	exploredGen,
	finBoxGen,
	pairGen,
	RANGE_BOX_RULES,
	rangeBoxGen
} from "#test/support/native/generate.ts"
import {
	RULE_KINDS,
	RANGE_RELATIONS,
	RANGE_RULE_KINDS,
	rangeLawsOf,
	rangeRuleText
} from "#test/support/native/schemas.ts"
import { witnessed } from "#test/support/witnesses/search.ts"
import {
	exploredWitnesses,
	familyWitnesses,
	finWitnesses,
	pairWitnesses
} from "#test/unit/laws/native-witnesses.fixtures.ts"
import {
	brokenIn,
	type ExploredFeature,
	familiesNeed,
	familiesStateNeed,
	FAMILY_ORACLE,
	familyBoxGen,
	type FamilyFeature,
	FIN,
	type FinFeature,
	finNeed,
	finState,
	HOST_ORACLE,
	install,
	installed,
	installRules,
	exploredSituations,
	familySituations,
	finSituations,
	judgeExplored,
	judgeFamily,
	judgeFamilyProgram,
	judgeFamilyState,
	judgeFinProgram,
	judgePairEffect,
	pairSituations,
	judgePuts,
	judgeState,
	judgeWrites,
	LEMMA_ORACLE,
	PAIR_ORACLE,
	type PairFeature,
	programs,
	relations,
	type RuleEntry,
	type RuleFeature,
	type RangeEntry,
	type RangeFeature,
	VERDICTS,
	withPut
} from "#test/unit/laws/native.fixtures.ts"

/** The module the explored properties' witnesses are read from, test/unit/witnesses/write.child.ts's output. */
const witnessesModule = "test/unit/laws/native-witnesses.fixtures.ts"

/** The native constraints grizzle installs accept every state of a rule's box exactly when its laws hold, each broken law refused by its own constraint, in every order a writer sends. */
export const theNativeConstraintsGrizzleInstallsAcceptEveryStateOfARulesBoxExactlyWhenItsLawsHoldEachBrokenLawRefusedByItsOwnConstraintInEveryOrderAWriterSends =
	property.exhaust(
		finite(
			boxGen(Arr.map(BOX_RULES, (rule): RuleEntry => ({ rule, installed: installRules([rule]) })))
		),
		{
			needs: {},
			situations: [...RULE_KINDS, ...VERDICTS, "a put"] satisfies ReadonlyArray<
				Reached<RuleFeature>
			>,
			check: (_, c: Case<RuleFeature>) => (b) =>
				Effect.sync(() => {
					c.note(b.entry.rule.rule)
					const installed = b.entry.installed
					const broken = judgeState(installed, relations, b.state, c)
					judgeWrites(installed, relations, b.state, broken.size === 0, c)
					if (broken.size === 0) {
						judgePuts(installed, relations, b.state, c)
					}
				}),
			oracle: HOST_ORACLE,
			box: "every rule of the partial-projection lowering with each of its selections, over every state of at most two Owner rows and three of every other relation, each varying the fields its laws read over two or three values",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: '\tterm.kind === "field" && selection.conjuncts.length === 0',
					replacement: '\tterm.kind === "field"',
					why: "A selected side's field term lowers to its field (laws/model/plan.ts termColumn), so its law holds over every fact; the box, the explored schemas, the range box and the pairs fail."
				},
				{
					file: "packages/engine/src/laws/model/model.ts",
					original: "\t\treturn from === to || (own !== undefined && own === cycleOf.get(to))",
					replacement: "\t\treturn from === to",
					why: "A foreign key on a cycle of the references is installed immediate (laws/model/model.ts onCycleOf finds only a self-reference on a cycle), so a lawful transaction is refused at its statement; the box and the explored schemas fail."
				},
				{
					file: "packages/engine/src/scalar/natural.ts",
					original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
					replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
					why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
				}
			]
		}
	)

/**
 * The native constraints grizzle installs accept a drawn schema's states exactly when its laws hold, over selections of
 * the whole predicate language, puts included.
 *
 * @limitKind derived
 * @owner test/unit/laws/native.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 250, a quarter of 1000, its suite's before it was a property (test/unit/laws/native.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (native-witnesses.fixtures.ts, each situation's witness), and the runner's turns aim a window's cases
 *   at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const theNativeConstraintsGrizzleInstallsAcceptADrawnSchemasStatesExactlyWhenItsLawsHoldOverSelectionsOfTheWholePredicateLanguagePutsIncluded =
	property.explore(
		withPut(witnessed(exploredGen, exploredSituations, exploredWitnesses, witnessesModule)),
		{
			needs: {},
			budget: { floor: 250, steered: exploredSituations.length },
			situations: exploredSituations,
			check: (_, c: Case<ExploredFeature>) => (e) => judgeExplored(e, c),
			oracle: HOST_ORACLE,
			kept: [
				{
					token: ReplayToken(
						"test/unit/laws/native.test.ts#theNativeConstraintsGrizzleInstallsAcceptADrawnSchemasStatesExactlyWhenItsLawsHoldOverSelectionsOfTheWholePredicateLanguagePutsIncluded:-:0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0"
					),
					reason:
						"Item keyed over (owner, code) beside a key over (owner, code) of its facts where code = 0, which the first implies, so the second places no UNIQUE (laws/model/plan.ts impliedKeysOf); two Items of owner 9 and code 0 broke both, and the one UNIQUE refusing them held only the first's law, so the selected key's law had no constraint refusing the state (census X8, GREEN2's suite at 0ac7bde7)",
					since: "2026-12-01"
				}
			],
			kills: [
				{
					file: "packages/engine/src/laws/model/model.ts",
					original: "\t\t\t\t\t).laws.push(plan.law.id)\n",
					replacement: "\t\t\t\t\t)\n",
					why: "A key over a selected side another key implies places no object and joins none (laws/model/model.ts), so its law has no constraint: a state breaking it is refused only under the implying key's law; the explored schemas and the pairs fail."
				},
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: '\tterm.kind === "field" && selection.conjuncts.length === 0',
					replacement: '\tterm.kind === "field"',
					why: "A selected side's field term lowers to its field (laws/model/plan.ts termColumn), so its law holds over every fact; the box, the explored schemas, the range box and the pairs fail."
				},
				{
					file: "packages/engine/src/laws/model/model.ts",
					original: "\t\treturn from === to || (own !== undefined && own === cycleOf.get(to))",
					replacement: "\t\treturn from === to",
					why: "A foreign key on a cycle of the references is installed immediate (laws/model/model.ts onCycleOf finds only a self-reference on a cycle), so a lawful transaction is refused at its statement; the box and the explored schemas fail."
				},
				{
					file: "packages/engine/src/scalar/natural.ts",
					original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
					replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
					why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
				}
			]
		}
	)

/** The native constraints grizzle installs hold the fin lemma's laws exactly as the family theorem's constraints, over every state of one owner's first four slots. */
export const theNativeConstraintsGrizzleInstallsHoldTheFinLemmasLawsExactlyAsTheFamilyTheoremsConstraintsOverEveryStateOfOneOwnersFirstFourSlots =
	property.exhaust(finite(finBoxGen), {
		needs: {},
		situations: [
			"the theorem holds",
			"breach twice",
			"breach orphan",
			"breach beyond",
			"breach gap",
			"violates key",
			"violates holding",
			"violates last",
			"violates closure",
			"refused by ForeignKey",
			"refused by Unique",
			"refused at commit",
			"refused at a statement",
			"a removal"
		] satisfies ReadonlyArray<Reached<FinFeature>>,
		check: (_, c: Case<FinFeature>) => (stored) =>
			Effect.sync(() => {
				judgeFamily(installed, stored, c)
				const state = finState(stored)
				judgeWrites(installed, FIN, state, brokenIn(installed, state).size === 0, c)
			}),
		oracle: FAMILY_ORACLE,
		box: "no owner or an owner of count 0 to 3, over its first four slots, each holding no row, one or two, every successor drawn from its slot and the count",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/natural.ts",
				original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
				replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
				why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
			}
		]
	})

/**
 * The native constraints grizzle installs hold the fin lemma's laws on every state a family program's statements leave,
 * lawful, breaking and misordered.
 *
 * @limitKind derived
 * @owner test/unit/laws/native.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, its suite's before it was a property (test/unit/laws/native.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (native-witnesses.fixtures.ts, each situation's witness program), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const theNativeConstraintsGrizzleInstallsHoldTheFinLemmasLawsOnEveryStateAFamilyProgramsStatementsLeaveLawfulBreakingAndMisordered =
	property.explore(witnessed(programs, finSituations, finWitnesses, witnessesModule), {
		needs: { finNeed },
		budget: { floor: 75, steered: finSituations.length },
		situations: finSituations,
		check:
			({ finNeed }, c: Case<FinFeature>) =>
			(p) =>
				Effect.flatMap(finNeed, (installed) => judgeFinProgram(installed, p, c)),
		oracle: FAMILY_ORACLE,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/natural.ts",
				original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
				replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
				why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
			}
		]
	})

/** The native constraints grizzle installs hold grizzle's own families, ordered and counted, as the family theorem's constraints, over every state of one owner's first four slots. */
export const theNativeConstraintsGrizzleInstallsHoldGrizzlesOwnFamiliesOrderedAndCountedAsTheFamilyTheoremsConstraintsOverEveryStateOfOneOwnersFirstFourSlots =
	property.exhaust(finite(familyBoxGen), {
		needs: { familiesStateNeed },
		situations: [
			"ordered",
			"counted",
			"the theorem holds",
			"breach twice",
			"breach orphan",
			"breach beyond",
			"breach gap"
		] satisfies ReadonlyArray<Reached<FamilyFeature>>,
		check:
			({ familiesStateNeed }, c: Case<FamilyFeature>) =>
			([shape, stored]) =>
				Effect.gen(function* () {
					const installed = yield* familiesStateNeed
					return yield* Effect.sync(() => judgeFamilyState(installed[shape], shape, stored, c))
				}),
		oracle: LEMMA_ORACLE,
		box: "each shape, ordered and counted, with no owner or an owner of count 0 to 3, over its first four slots, each holding no row, one or two, every successor drawn from its slot and the count",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/natural.ts",
				original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
				replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
				why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tconst predecessorBase = appendNonEmpty(predecessorSlot, index)\n",
				replacement: "\t\tconst predecessorBase = appendNonEmpty(predecessorSlot, next)\n",
				why: "The predecessor axis pairs each member's own successor with its predecessor's, not its index (laws/model/plan.ts): the member at slot 1 of three names the one at 0 with successor 2, which holds 1, so a lawful family of three is refused; the family box fails."
			}
		]
	})

/**
 * The native constraints grizzle installs run every family program's transactions on grizzle's own families as the
 * family model runs them: drawn successors, count updates and each axis's deferral.
 *
 * @limitKind derived
 * @owner test/unit/laws/native.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 75, a quarter of 300, its suite's before it was a property (test/unit/laws/native.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (native-witnesses.fixtures.ts, each situation's witness program), and the runner's turns aim a
 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after
 *   as many steered cases as there are situations
 */
export const theNativeConstraintsGrizzleInstallsRunEveryFamilyProgramsTransactionsOnGrizzlesOwnFamiliesAsTheFamilyModelRunsThemDrawnSuccessorsCountUpdatesAndEachAxissDeferral =
	property.explore(witnessed(programs, familySituations, familyWitnesses, witnessesModule), {
		needs: { familiesNeed },
		budget: { floor: 75, steered: familySituations.length },
		situations: familySituations,
		check:
			({ familiesNeed }, c: Case<FamilyFeature>) =>
			(p) =>
				Effect.flatMap(familiesNeed, (installed) => judgeFamilyProgram(installed, p, c)),
		oracle: LEMMA_ORACLE,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					'\t\t\t\tindex.kind === "field" && !this.#recognizer.refillDeferred("predecessor", f)',
				replacement: '\t\t\t\t!this.#recognizer.refillDeferred("predecessor", f)',
				why: "A counted family's predecessor axis is immediate, which swap-with-last breaks mid-plan; the family programs fail."
			}
		]
	})

/** The native constraints grizzle installs accept every state of a range rule's box exactly when its laws hold: keys WITHOUT OVERLAPS over fields and law columns, and PERIOD foreign keys from and into selected sides. */
export const theNativeConstraintsGrizzleInstallsAcceptEveryStateOfARangeRulesBoxExactlyWhenItsLawsHoldKeysWITHOUTOVERLAPSOverFieldsAndLawColumnsAndPERIODForeignKeysFromAndIntoSelectedSides =
	property.exhaust(
		finite(
			rangeBoxGen(
				Arr.map(RANGE_BOX_RULES, (rule): RangeEntry => ({
					rule,
					installed: install(rangeRuleText(rule), RANGE_RELATIONS, rangeLawsOf(rule))
				}))
			)
		),
		{
			needs: {},
			situations: [
				...RANGE_RULE_KINDS,
				"accepted",
				"refused",
				"refused by WithoutOverlaps",
				"refused by PeriodForeignKey",
				"refused at a statement",
				"refused at commit",
				"a put",
				"a removal"
			] satisfies ReadonlyArray<Reached<RangeFeature>>,
			check: (_, c: Case<RangeFeature>) => (b) =>
				Effect.sync(() => {
					c.note(b.entry.rule.rule)
					const installed = b.entry.installed
					const broken = judgeState(installed, RANGE_RELATIONS, b.state, c)
					judgeWrites(installed, RANGE_RELATIONS, b.state, broken.size === 0, c)
					if (broken.size === 0) {
						judgePuts(installed, RANGE_RELATIONS, b.state, c)
					}
				}),
			oracle: HOST_ORACLE,
			box: "every range rule over at most two rows of Visit and of Shift, each varying the fields its laws read, its owner over two values and its range over two adjacent halves and their whole",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original: '\tterm.kind === "field" && selection.conjuncts.length === 0',
					replacement: '\tterm.kind === "field"',
					why: "A selected side's field term lowers to its field (laws/model/plan.ts termColumn), so its law holds over every fact; the box, the explored schemas, the range box and the pairs fail."
				}
			]
		}
	)

/**
 * The native constraints grizzle installs keep two laws over selections of one relation apart, each refused by its own
 * constraint, and install a rule stated in both orientations as one law.
 *
 * @limitKind derived
 * @owner test/unit/laws/native.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 25, a quarter of 100, its suite's before it was a property (test/unit/laws/native.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (native-witnesses.fixtures.ts, each situation's witness pair), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const theNativeConstraintsGrizzleInstallsKeepTwoLawsOverSelectionsOfOneRelationApartEachRefusedByItsOwnConstraintAndInstallARuleStatedInBothOrientationsAsOneLaw =
	property.explore(witnessed(pairGen, pairSituations, pairWitnesses, witnessesModule), {
		needs: {},
		budget: { floor: 25, steered: pairSituations.length },
		situations: pairSituations,
		check: (_, c: Case<PairFeature>) => (p) => judgePairEffect(p, c),
		oracle: PAIR_ORACLE,
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/native.test.ts#theNativeConstraintsGrizzleInstallsKeepTwoLawsOverSelectionsOfOneRelationApartEachRefusedByItsOwnConstraintAndInstallARuleStatedInBothOrientationsAsOneLaw:-:0.0.0.0.2.0.1.1.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Two keys over (owner, code) of Items, one where not live, the other where not live, not live again and code = 0, which the first implies, so the second places no UNIQUE (laws/model/plan.ts impliedKeysOf); the first's UNIQUE held only the first's law, so the second's law, which no state breaks without the first's, had no constraint at all (census X8, GREEN2's suite at 0ac7bde7)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/unit/laws/native.test.ts#theNativeConstraintsGrizzleInstallsKeepTwoLawsOverSelectionsOfOneRelationApartEachRefusedByItsOwnConstraintAndInstallARuleStatedInBothOrientationsAsOneLaw:-:1.0.0.0.5.1.1.2.0.0.1.0.1.0"
				),
				reason:
					"Two range keys of Visit over (owner, during) stated apart, one where id in [1], the other where id = 1: one law, a membership of one value canonical as the equality with it (schema/own.ts inOfOne), where the pair judge's canonical form read the list as the set of its values and judged the two statements two laws (lawForms; rotating seed 0x0d6e449b at main d44cc238)",
				since: "2026-12-04"
			},
			{
				token: ReplayToken(
					"test/unit/laws/native.test.ts#theNativeConstraintsGrizzleInstallsKeepTwoLawsOverSelectionsOfOneRelationApartEachRefusedByItsOwnConstraintAndInstallARuleStatedInBothOrientationsAsOneLaw:-:0.0.0.0.2.1.1.0.0.0.0.1.0.2.1.1.0.0.0.0.0.0.0.2.0.1.0.1.0"
				),
				reason:
					"Two keys over (owner, code) of Items, one where live, the other where code = 1 and live, which the first implies, so the first's UNIQUE lists both laws (laws/model/plan.ts impliedKeysOf); two live Items of owner 9 and code 0 break the first alone, and the pair judge asked of the refusal a constraint not listing the second, where of the installation it asked a constraint holding the second beside the first only as a law no state breaks without it (lane S-ISO's fuzz of laws)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/laws/native.test.ts#theNativeConstraintsGrizzleInstallsKeepTwoLawsOverSelectionsOfOneRelationApartEachRefusedByItsOwnConstraintAndInstallARuleStatedInBothOrientationsAsOneLaw:-:0.0.0.1.1.3.0.0.0.3.0.1.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Two keys over (owner, code) of Items stated apart, one where code = owner, id = 1 and code = 0, the other where id = owner: Item's primary key (id) implies both, the first by its fixed id and the second by its id equated to its owner term (laws/model/plan.ts breaksKey, impliedKeysOf), so the primary key lists both laws and no state breaks either; the pair judge took a constraint listing both as no law's own beside the other, as it knew only a key the other implies as a law no state breaks without it (rotating seed 0xae7f8190 at main 8f85118c, first red at b178d293)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: "\t\t\t\t\t\tkeyObjects.get(by.law),\n",
				replacement:
					"\t\t\t\t\t\t[...byKey.values()].find((entry) => entry.laws.includes(by.law)),\n",
				why: "An implied key's law joins the first object listing its implying key's law, which is that key's law column where the key reads one (laws/model/model.ts), so no constraint holds the implied law; the pairs fail."
			},
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: "\t\t\t\t\t).laws.push(plan.law.id)\n",
				replacement: "\t\t\t\t\t)\n",
				why: "A key over a selected side another key implies places no object and joins none (laws/model/model.ts), so its law has no constraint: a state breaking it is refused only under the implying key's law; the explored schemas and the pairs fail."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\tterm.kind === "field" && selection.conjuncts.length === 0',
				replacement: '\tterm.kind === "field"',
				why: "A selected side's field term lowers to its field (laws/model/plan.ts termColumn), so its law holds over every fact; the box, the explored schemas, the range box and the pairs fail."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\tkey.selection.conjuncts.every((k) => conjuncts.some((c) => c.text === k.text)) &&\n",
				replacement:
					"\t\tconjuncts.every((c) => key.selection.conjuncts.some((k) => k.text === c.text)) &&\n",
				why: "A key over a narrower selection implies one over a wider (laws/model/plan.ts breaksKey, impliedKeysOf), so the wider key places no UNIQUE and its law joins the narrower's, which a state breaking the wider alone passes; the pairs fail."
			},
			{
				file: "packages/engine/src/scalar/natural.ts",
				original: '\t\tguard: [{ kind: "compare", op: "gt", left: x, right: integer(0n) }],',
				replacement: '\t\tguard: [{ kind: "compare", op: "ge", left: x, right: integer(0n) }],',
				why: "pred(x) is guarded by x >= 0 (scalar/natural.ts predTerm), so pred(0) is −1 where it is NULL; the fin box and the fin programs fail, the closure refusing slot 0, as do the box, the explored schemas, grizzle's own families and the pairs."
			}
		]
	})
