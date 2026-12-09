import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import {
	type BatchedSpec,
	type Case,
	type FiniteSpace,
	type NeedFailed,
	type Property,
	property,
	type RequiredSituations,
	type Resources,
	type Situations,
	type Space,
	type Steered
} from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect } from "effect"
import {
	caseOwned,
	checkedBatch,
	type Entry,
	ownedLines,
	type Program,
	type TypesDisagreed
} from "#test/support/types/batch/batch.ts"
import { WarmChecker } from "#test/support/types/batch/checker.ts"
import { typeBatches, typeWindow } from "#test/support/types/batch/size.ts"

/**
 * A type agreement: a property whose cases are entries of a generated program, checked a batch at a time (batch.ts),
 * one check of the batch's program in the batch's own directory by the worker's warm compiler (checker.ts), each case's
 * verdict its own lines' diagnostics.
 * Its space draws the cases, so a failing entry prints, shrinks and replays alone; its situations are what the
 * witnesses of the search must reach, which each case notes as `notes` reads it. The compiler reads the sources from
 * disk, so the agreement needs the checkout (Checkout.dir), which the warm compiler is the server of: a mutant reaches it
 * only in a worker tree. It states what
 * a batched property states (situations, oracle, kept, kills, and any budget it cites), less what the agreement
 * supplies: its window and batches (size.ts), its needs, how a case prints and the batch's check.
 */
export type AgreementSpec<C, F extends string> = Omit<
	BatchedSpec<C, F, typeof agreementNeeds, AgreementFailure>,
	"window" | "batches" | "needs" | "show" | "checkAll"
> &
	Readonly<{
		/** What a case reaches: each feature it notes, and each pair of features it reaches together. */
		notes: (value: C) => Iterable<Reached<F>>
		/** The program of a batch's cases, each case's lines owned by its place among them. */
		program: (cases: Arr.NonEmptyReadonlyArray<C>, entry: Entry) => Program
	}>

/**
 * What an agreement's case needs: a directory of its own for its batch's program, the checkout the compiler reads, and
 * the worker's warm compiler of that checkout.
 */
const agreementNeeds = { dir: Scratch.dir, checkout: Checkout.dir, checker: WarmChecker } as const

/**
 * How long one agreement case may run: a batch of one (a kept case, a shrink candidate) on a worker whose server has
 * checked nothing yet pays the server's load of the sources alone, and a batch of n cases runs n times this long. A
 * check that stops making progress is the stall guard's (compiler.ts stallWindow), so this bounds only a check still
 * working.
 *
 * @limitKind measured
 * @owner the type tier's agreements (test/support/types/batch/agreement.ts)
 * @unit milliseconds
 * @scope one case of an agreement or a box agreement, a batch of n cases n times it
 * @evidence ~/.cache/grizzle-release/census/warmcheck/per-batch.tsv (size.ts programCpu's record): each server's first
 *   check; ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets/evidence.default.txt, the cold check's kept cases
 *   at load 470 to 670
 * @observed 2026-12-01, 23:35 UTC; 2026-11-16, 08:40 to 08:53 UTC
 * @environment size.ts programCpu's; cassowary at load average 470 to 670, tsgo from cold, toolchain 2fd6250
 * @workload size.ts programCpu's; the evidence and faults agreements' kept cases, each replayed alone as a batch of one
 * @result a server's first check 1.7 to 10.2 s of CPU, 1.6 to 4.2 s of wall at load 38 to 69; a cold check of the same
 *   load, about 8 s of CPU, ran past 60 s of wall at load 470 to 670
 * @decision 300 s: a worker's first check is about 10 s of CPU, which a machine at load 600 and more stretches past 60 s;
 *   300 s is five times that, as the stall guard's case deadline is
 * @revalidate a TypeScript 7 or tsgo upgrade; an agreement whose program of one case passes 20 s of CPU; another machine
 */
const agreementCaseDeadline = 300_000

/** How an agreement's case fails: its lines disagree, or its batch's program could not be written or checked. */
type AgreementFailure = TypesDisagreed | NeedFailed | Effect.Error<ReturnType<typeof checkedBatch>>

/** A program alone spells a repository path as the path itself, as a case prints. */
const printedEntry: Entry = (path) => path

/** Notes on a case's handle everything `reached` names: a feature by itself, a pair as a pair. */
const noteReached = <F extends string>(c: Case<F>, reached: Iterable<Reached<F>>): void => {
	for (const situation of reached) {
		if (typeof situation === "string") {
			c.note(situation)
		} else {
			c.pair(situation[0], situation[1])
		}
	}
}

/** How an agreement's case prints: its own lines, in a program of it alone. */
const shownOf =
	<C, F extends string>(spec: AgreementSpec<C, F>) =>
	(value: C): string =>
		Arr.join(ownedLines(spec.program([value], printedEntry), caseOwned(0)), "\n")

/**
 * An agreement's check of a batch: each case notes what it reaches, then the batch's program is written into the
 * batch's directory and checked against the checkout, each case's verdict its own lines'.
 */
const checkAllOf =
	<C, F extends string>(spec: AgreementSpec<C, F>) =>
	(resources: Resources<typeof agreementNeeds>) =>
	(cases: Arr.NonEmptyReadonlyArray<readonly [C, Case<F>]>) =>
		Effect.gen(function* () {
			const dir = yield* resources.dir
			const checkout = yield* resources.checkout
			const checker = yield* resources.checker
			for (const [value, c] of cases) {
				noteReached(c, spec.notes(value))
			}
			const verdicts: ReadonlyArray<Effect.Effect<void, AgreementFailure>> = yield* checkedBatch(
				checker,
				checkout,
				dir,
				cases.length,
				(entry) =>
					spec.program(
						Arr.map(cases, ([value]) => value),
						entry
					)
			)
			return verdicts
		})

/**
 * The agreement of `space`'s cases with the engine, as `spec` states it: a batched search of its drawn cases, built here
 * and searched by the `batched` its property's module hands it (property.batched), typed there, where the property's
 * features are its own closed union (the runner's FiniteVocabulary), which this helper's F cannot be judged as.
 */
export const agreement = <C, const F extends string>(
	space: Space<C> | Steered<C, F>,
	spec: AgreementSpec<C, F> & RequiredSituations<F>,
	batched: (
		space: Space<C> | Steered<C, F>,
		spec: BatchedSpec<C, F, typeof agreementNeeds, AgreementFailure> & RequiredSituations<F>
	) => Property
): Property =>
	batched(space, {
		caseDeadline: agreementCaseDeadline,
		...spec,
		window: typeWindow,
		batches: typeBatches,
		needs: agreementNeeds,
		show: shownOf(spec),
		checkAll: checkAllOf(spec)
	})

/**
 * What a box agreement states beside an agreement's spec: its situations, with no budget, since its box's every cell
 * is a case, and the box its cells exhaust, in words. A box is the source's own roster of cells (every setting of a
 * config, every kind of a builder), never a population drawn from a generator, so every cell is checked on every run.
 */
export type BoxSpec<C, F extends string> = AgreementSpec<C, F> &
	Situations<F> &
	Readonly<{ box: string }>

/**
 * The agreement of every cell of a finite box with the engine: an exhaustion, its cells checked a batch at a time, as
 * an agreement's drawn cases are, each program at most the ⌈typeWindow / typeBatches⌉ cases a drawn window's is.
 */
export const boxAgreement = <C, const F extends string>(
	box: FiniteSpace<C>,
	spec: BoxSpec<C, F>
): Property =>
	property.exhaustBatched<C, F, typeof agreementNeeds, AgreementFailure>(box, {
		caseDeadline: agreementCaseDeadline,
		...spec,
		batchSize: Math.ceil(typeWindow / typeBatches),
		needs: agreementNeeds,
		show: shownOf(spec),
		checkAll: checkAllOf(spec)
	})
