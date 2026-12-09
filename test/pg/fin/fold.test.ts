/**
 * Folds through grizzle's lowering, on PostgreSQL 19 (fin.md §4.3, §11 "Identities", w4-w7 §2.3): the int4 sum folded
 * by grizzle's `fold` over an ordered family with named accumulators (folds.ts FOLD_SPECS "sum of int4"), families of
 * at most four members over five step values written by a direct SQL writer, the owner, with the accumulators the
 * reference fold computes and with each single junk accumulator, and PostgreSQL's verdict judged three ways.
 *
 * - **Two implementations agreeing:** the reference fold (test/support/families/fold.ts folded), exact; and the host's
 *   fill (runtime/write/fill.ts filler over the installation's own families), which must fill every lawful family
 *   exactly as the reference does before PostgreSQL judges what both wrote. Every lawful state must commit and read
 *   back exactly.
 * - **The fold's model** (fold.ts foldPredicted): each after proved by `CHECK ((after = combine(before, x)) IS TRUE)`
 *   in exact arithmetic, every after drawn, never generated, per the ruling; the identity pins at the first slot and at
 *   the empty family; the befores carried on the predecessor axis and the ends on the last axis. A junk accumulator
 *   must be refused at the model's moment, by an installed constraint whose role (folds.ts foldNativeOf) the model
 *   allows there, with its SQLSTATE, reporting the family's or the fold's law.
 *
 * The junk kinds (doctrine rule 6), each a named variant: the whole fold seeded from a junk identity, every before,
 * after and end consistent with it (the fold accumulator unconstrained at slot 0); one before; one after; one end; an
 * empty family's end. Features are (monoid, axis, verdict).
 *
 * Each case's transaction runs on a seat with no rows and is checked as its COMMIT would check it and rolled back, or
 * ends by a real COMMIT whose rows are read, as the case draws its end on its tape (installed.ts endGen):
 * the search requires both ends, each meeting a refusal at commit, so it shows a real COMMIT never decides otherwise
 * than the checked end.
 */

import { deepEquals } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Option, Result } from "effect"
import {
	axisOf,
	familyOf,
	type FoldFeature,
	foldSeat,
	foldSituations,
	foldSpace,
	ORACLE,
	SPEC,
	storedOf
} from "#test/pg/fin/fold.fixtures.ts"
import { grizzleFold } from "#test/support/families/fold.ts"
import {
	byMember,
	Disagreed,
	emptyFold,
	foldSeatOf,
	foldWriteOf,
	hostFilled,
	type Judging,
	judgedFold,
	nothingAround
} from "#test/support/pg/fin/folds.ts"
import { endedBy, refusedAtCommitBy, seatIn } from "#test/support/pg/fin/installed.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The situations its search requires, each aimed at by sketches constructed to reach it (fold.fixtures.ts foldAims). */
const situations = foldSituations(SPEC.label, SPEC.planes.length)

/**
 * Its search budget: its floor as the toolchain's cutover set it; its steered phase one case per situation, derived,
 * every situation aimed at by a sketch that reaches it (foldAims), where its measured cap was 80. The rotating stream
 * runs to its bound and decides no situation.
 */
const foldBudget = { floor: 4, steered: situations.length } as const

/**
 * Folds through grizzle's lowering on PostgreSQL 19 commit the reference fold of a family of at most four members over
 * five values, and refuse a single junk accumulator by the native that owns its axis, each case on a clone of its own
 * of the int4 sum's schema.
 */
export const foldsThroughGrizzlesLoweringCommitTheReferenceFoldAndRefuseEverySingleJunkAccumulator =
	property.explore(foldSpace(SPEC.label, SPEC.planes.length), {
		needs: { fold: Substrate.fresh(foldSeat) },
		situations: situations satisfies ReadonlyArray<Reached<FoldFeature>>,
		check:
			({ fold }, c: Case<FoldFeature>) =>
			(sketch) =>
				fold.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const seat = yield* seatIn(taken, ["Owner", "Member"], SPEC.label)
								const grizzle: Judging = {
									label: SPEC.label,
									fold: foldSeatOf(SPEC, seat),
									lowering: grizzleFold(SPEC.shape)
								}
								const stored = storedOf(SPEC, sketch)
								const axis = axisOf(sketch.junk, sketch.values.length)
								if (sketch.junk.kind === "none") {
									const host = hostFilled(grizzle.fold, familyOf(SPEC, sketch))
									if (
										Result.isFailure(host) ||
										!deepEquals(byMember(host.success), byMember(stored))
									) {
										return yield* new Disagreed({
											message: `${SPEC.label}: the host's fill ${Result.isFailure(host) ? host.failure : Formatter.format(host.success)} is not the reference fold ${Formatter.format(stored)}`
										})
									}
								}
								const end = sketch.end
								const j = yield* judgedFold(
									grizzle,
									emptyFold,
									foldWriteOf(stored),
									nothingAround,
									end
								)
								c.note(`${SPEC.label} ${axis} ${j.verdict}`)
								c.note(endedBy(j.end))
								if (Option.exists(j.moment, (m) => m.kind === "commit")) {
									c.note(refusedAtCommitBy(j.end))
								}
								if (sketch.junk.kind !== "none" && j.verdict === "committed") {
									return yield* new Disagreed({
										message: `${SPEC.label}: ${axis} committed: ${Formatter.format(stored)}`
									})
								}
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: ORACLE,
		budget: foldBudget,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t\treturn index",
				replacement: "\t\t\t\t\treturn undefined",
				why: "The first slot's pin left out: a junk seed of a family's first member commits."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\t\t\t\t\treturn fieldColumn(this.#family.count)",
				replacement: "\t\t\t\t\treturn undefined",
				why: "The empty family's pin left out: a junk end of an empty family commits."
			}
		]
	})
