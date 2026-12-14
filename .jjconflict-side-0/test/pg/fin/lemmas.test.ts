/**
 * The fin lemmas through grizzle's own lowering, per direction, on PostgreSQL 19 (fin.md §5.2, §11): an ordered and
 * a counted family declared with grizzle's formers and installed by their first migration, written by a direct SQL
 * writer, the owner, and judged by the families model (test/support/families), PostgreSQL the judge of the law.
 *
 * - **The specification turned into a checker:** the families theorem (theorem.ts): every owner's rows indexed by
 *   exactly 0 … n − 1. PostgreSQL must commit a state exactly when it holds.
 * - **A second implementation:** the families model of each transaction (mutate.ts), each installed constraint read as
 *   the model's by its columns' roles (family.ts), checked at the moment grizzle's lowering checks it (the owner axis
 *   and the keys at each statement, the last slot at COMMIT, the closure at each statement when ordered and at COMMIT
 *   when counted). A refusal must be at the model's moment, by a constraint the model allows there, with its SQLSTATE
 *   and the family's law.
 *
 * **Per direction:** grizzle states both directions in one former, so each is judged by its drop, a kill of the
 * properties in grizzle's lowering (laws/model/plan.ts). F[g, i] ⊆ fin(O, n) is held by the owner axis into the owners
 * of a member, their count above 0, and by the successor ‹s› the predecessor and last axes pair: the member at n names
 * the one at n − 1 its predecessor, whose successor the last axis holds at n − 1 itself; "within dropped" drops the
 * pairing, which a row just past a positive count catches, a state the search of states requires, and "within dropped at an empty owner" the owner axis's guard,
 * which a row of an owner of count 0 catches. fin(O, n) ⊆ F[g, i] is the last axis and the closure; "covers dropped"
 * drops both foreign keys, which a gap below the count catches.
 *
 * Spaces: states of owners 0 and 1, each absent or of count 0 to 3, with at most three rows at slots 0 to 4, every
 * successor its slot's in its owner's count, written from no state (lemmas.fixtures.ts statesGen); and random programs
 * of the families model's
 * lawful, breaking and misordered mutations (mutate.ts programGen), each step one transaction judged against the model
 * over the state before it, which one transaction replacing the seat's rows writes first.
 *
 * Each transaction judged is checked as its COMMIT would check it and rolled back, or ends by a real COMMIT, as the
 * case draws its end on its tape (installed.ts endGen): each search requires both ends, and the search of states, which
 * meets refusals at commit, a refusal at commit through each, so the search itself shows a real COMMIT never decides
 * otherwise than the checked end.
 */
import { defined } from "@bjornpagen/testing/assert"
import { runProgram } from "@bjornpagen/testing/commands"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Option, Result } from "effect"
import {
	lemmaFamilies,
	lemmaFixedFamilies,
	lemmaOracle,
	type ProgramFeature,
	programs,
	programSituations,
	rowJustPastCount,
	rowOfEmptyOwner,
	settledOn,
	stateSituations,
	type StateFeature,
	statesGen,
	storedOfSketch,
	writeStatements
} from "#test/pg/fin/lemmas.fixtures.ts"
import {
	type Form,
	type Judges,
	type MutationStatement,
	machineOf,
	realOf,
	run,
	settledOf
} from "#test/support/families/mutate.ts"
import { type Families, storedOf, theorem } from "#test/support/families/theorem.ts"
import { type SqlError } from "#test/support/pg.ts"
import { Disagreed, familySeatIn, judgedFamily } from "#test/support/pg/fin/family.ts"
import { endedBy, refusedAtCommitBy } from "#test/support/pg/fin/installed.ts"
import { emptyStored } from "#test/support/pg/substrate/fin.ts"
import { type TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Its search budget: its floor as the toolchain's cutover set it; its steered phase one case per situation, derived,
 * every situation aimed at by a state that reaches it (lemmas.fixtures.ts stateAims), where its measured cap was 16.
 * The rotating stream runs to its bound and decides no situation.
 */
const statesBudget = { floor: 4, steered: stateSituations.length } as const

/**
 * Commit exactly the drawn states the families theorem holds of, through grizzle's seat of each shape over a mutable
 * owner and over one no write changes, each case on a clone of its own of each; each direction's drop is a kill.
 */
export const commitExactlyTheStatesOfTheBoxTheFamiliesTheoremHoldsOf = property.explore(statesGen, {
	needs: {
		ordered: Substrate.fresh(lemmaFamilies.ordered),
		counted: Substrate.fresh(lemmaFamilies.counted),
		fixedOrdered: Substrate.fresh(lemmaFixedFamilies.ordered),
		fixedCounted: Substrate.fresh(lemmaFixedFamilies.counted)
	},
	situations: stateSituations satisfies ReadonlyArray<Reached<StateFeature>>,
	check:
		({ ordered, counted, fixedOrdered, fixedCounted }, c: Case<StateFeature>) =>
		(sketch) =>
			Effect.scoped(
				Effect.gen(function* () {
					const end = sketch.end
					/** Each shape's family over a mutable owner, its holding axis judged by the rule's probes, and over an
					 * owner no write changes, its holding axis the native holding reference: a state is written by
					 * inserts alone, so it is judged on both. */
					const takes = [
						["ordered", yield* ordered],
						["counted", yield* counted],
						["ordered", yield* fixedOrdered],
						["counted", yield* fixedCounted]
					] as const
					yield* Effect.forEach(
						takes,
						([shape, taken]) =>
							Effect.gen(function* () {
								const family = yield* familySeatIn(shape, taken, `lemma ${shape}`)
								const stored = storedOfSketch(sketch)
								if (rowJustPastCount(stored)) {
									c.note("a row just past a positive count")
								}
								if (rowOfEmptyOwner(stored)) {
									c.note("a row of an owner of count 0")
								}
								const statements = writeStatements(stored)
								const lawful = Result.isSuccess(theorem(stored))
								const j = yield* Effect.provideService(
									judgedFamily(
										family,
										{ kind: "empty" },
										statements,
										settledOn(family, emptyStored, statements),
										end
									),
									Substrate,
									taken.substrate
								)
								c.note(`${shape} ${j.verdict}`)
								c.note(endedBy(j.end))
								if (Option.exists(j.moment, (m) => m.kind === "commit")) {
									c.note(refusedAtCommitBy(j.end))
								}
								if (j.committed !== lawful) {
									return yield* new Disagreed({
										message: `${shape}: PostgreSQL ${j.verdict} a state whose theorem ${lawful ? "holds" : "fails"}: ${Formatter.format(sketch)}`
									})
								}
							}),
						{ concurrency: "unbounded", discard: true }
					)
				})
			),
	oracle: lemmaOracle,
	show: Formatter.format,
	budget: statesBudget,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/laws/model/plan.ts",
			original:
				"\t\tconst successors = appendNonEmpty(familyKeyColumns, next)\n\t\tconst predecessorBase = appendNonEmpty(predecessorSlot, index)\n\t\tconst lastSlots = appendNonEmpty(lastBase, lastPred)",
			replacement:
				"\t\tconst successors = familyKeyColumns\n\t\tconst predecessorBase = predecessorSlot\n\t\tconst lastSlots = lastBase",
			why: "Within dropped: the predecessor and last axes reference the slots alone, no successor beside them, so a row at the slot past its owner's last names that last member its predecessor and commits, and a state the families theorem fails is committed."
		},
		{
			file: "packages/engine/src/laws/model/plan.ts",
			original: "\t\tconst holds = this.#holding()\n",
			replacement: "\t\tconst holds = { conjuncts: [] }\n",
			why: "Within dropped at an empty owner: the holding axis, which the family's rule judges by its probes since its owner is mutable (laws/model/plan.ts #holdingAxis), takes every owner, its count above 0 or not, so a row of an owner of count 0 at slot 0, which no closure and no last slot reaches, commits, and a state the families theorem fails is committed."
		},
		{
			file: "packages/engine/src/laws/model/plan.ts",
			original: "\t\t\t\tselection: this.#holding()",
			replacement: "\t\t\t\tselection: { conjuncts: [] }",
			why: "Within dropped at an empty owner of an owner no write changes: its holding reference, the native foreign key (laws/model/plan.ts #holdingReference), references every owner's key, its count above 0 or not, so on the fixed owner's seat a row of an owner of count 0 at slot 0 commits, and a state the families theorem fails is committed."
		},
		{
			file: "packages/engine/src/laws/model/plan.ts",
			original:
				"\t\t\taxes.predecessor.foreignKey,\n\t\t\t...axes.last.natives,\n\t\t\taxes.last.foreignKey\n",
			replacement: "\t\t\t...axes.last.natives\n",
			why: "Covers dropped: a family installs neither its last axis's nor its closure's foreign key, so a gap below the count commits, and a state the families theorem fails is committed."
		}
	]
})

/**
 * Refuse exactly the steps of random programs of family mutations the model refuses, where it refuses them, and commit
 * the rest to the model's families, each case on a clone of its own of its program's shape.
 *
 * Every situation is aimed at by a program that reaches it (lemmas.fixtures.ts programAims), so its steered phase is
 * one case per situation, derived, where its measured cap was 400; the rotating stream runs to its bound.
 */
export const refuseExactlyTheStepsOfRandomProgramsTheModelRefusesAndCommitTheRest =
	property.explore(programs, {
		needs: {
			ordered: Substrate.fresh(lemmaFamilies.ordered),
			counted: Substrate.fresh(lemmaFamilies.counted)
		},
		situations: programSituations,
		check: (families, c: Case<ProgramFeature>) => (p) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* families[p.shape]
					const f = yield* familySeatIn(p.shape, taken, `programs ${p.shape}`)
					yield* Effect.provideService(
						Effect.gen(function* () {
							/** The steps judged so far, which index the end each takes (EndedProgram ends). */
							let judged = 0
							const step = (
								form: Form,
								statements: ReadonlyArray<MutationStatement>,
								before: Families
							): Effect.Effect<void, SqlError | TransactionRolledBack | Disagreed> =>
								Effect.gen(function* () {
									const end = defined(p.ends[judged], "the end of a program's step")
									judged += 1
									const j = yield* judgedFamily(
										f,
										{ kind: "replaced", before: storedOf(before) },
										statements,
										settledOf(run(p.shape, before, statements)),
										end
									)
									c.note(`${p.shape} ${form} ${j.committed ? "committed" : "refused"}`)
									c.note(endedBy(j.end))
									if (Option.exists(j.moment, (m) => m.kind === "commit")) {
										c.note(refusedAtCommitBy(j.end))
									}
								})
							const judges: Judges<SqlError | TransactionRolledBack | Disagreed, never> = {
								lawful: (form, m, before) => step(form, m.statements, before),
								breaking: (form, m, before) => step(form, m.statements, before),
								misordered: (m, before) => step("misorder", m.statements, before)
							}
							yield* runProgram(machineOf(p.shape, p.families, p.forms), realOf(judges), p.steps)
						}),
						Substrate,
						taken.substrate
					)
				})
			),
		oracle: lemmaOracle,
		show: Formatter.format,
		budget: { floor: 50, steered: programSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\tconst successors = appendNonEmpty(familyKeyColumns, next)\n\t\tconst predecessorBase = appendNonEmpty(predecessorSlot, index)\n\t\tconst lastSlots = appendNonEmpty(lastBase, lastPred)",
				replacement:
					"\t\tconst successors = familyKeyColumns\n\t\tconst predecessorBase = predecessorSlot\n\t\tconst lastSlots = lastBase",
				why: "Within dropped: the predecessor and last axes reference the slots alone, no successor beside them, so a row inserted past its owner's last, or a count lowered under a row it leaves past the last, commits where the model refuses it."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\tconst holds = this.#holding()\n",
				replacement: "\t\tconst holds = { conjuncts: [] }\n",
				why: "Within dropped at an empty owner: the holding axis, which the family's rule judges by its probes since its owner is mutable (laws/model/plan.ts #holdingAxis), takes every owner, its count above 0 or not, so a count lowered to 0 over its one row commits, and a state the families theorem fails is committed."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\t\taxes.predecessor.foreignKey,\n\t\t\t...axes.last.natives,\n\t\t\taxes.last.foreignKey\n",
				replacement: "\t\t\t...axes.last.natives\n",
				why: "Covers dropped: a family installs neither its last axis's nor its closure's foreign key, so a gap below the count commits, and a state the families theorem fails is committed."
			}
		]
	})
