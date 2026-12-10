/**
 * Counted swap-with-last through grizzle's lowering, on PostgreSQL 19 (fin.md §4.2, §11, "Counted swap-with-last
 * with the deferred closure FK"): a counted family hides its index ‹i› and its fold's accumulators, so removing a
 * member moves the last member into the freed slot, refolds the hidden accumulators from that slot on, and lowers the
 * count with the new end (test/support/families/counted.ts swapWithLast). Between the delete and the move the freed
 * slot's successor has no predecessor, so the predecessor axis must be deferred, and the installed one is.
 *
 * - **Two implementations agreeing:** the reference fold (families/fold.ts) and the host's fill (runtime/write/fill.ts
 *   filler) of the families swap-with-last leaves must be one state; every swap-with-last commits to those families,
 *   its stored state that fold of them, and the end unchanged but for the removed member's step,
 *   since every monoid is commutative.
 * - **The fold's model** (fold.ts foldPredicted) judges every order: the move before the delete is refused by the key
 *   at its statement; the count lowered before the delete commits, since no member holds it and the owner axis, its
 *   holding reference, is checked at COMMIT, after the delete, a family of one member's lowered to 0 among them; and
 *   with the predecessor axis made immediate (SET CONSTRAINTS, the control), the prescribed order is refused at its delete by
 *   that axis whenever the slot freed is not the last.
 *
 * - **The relations' standing** (folds.ts Standing): over a mutable owner and member every order above is sent as it
 *   is; over the immutable default, the one every consumer gets, the swap is refused at its delete by the member's
 *   guard (42501), a closed relation's rows never removed but in a data step, and the family rewritten whole, every
 *   member deleted, the owner inserted again with the kept count and end and the kept members at their slots
 *   (test/support/families/counted.ts rewrittenWhole), a data step inside the one bracket of the closed relations'
 *   removals (physical/ddl/immutable.ts guardBracketTexts), commits to the reference fold.
 *
 * The space (counted.fixtures.ts countedSpace): owner 0 with a counted family of one to four members over the five step
 * values of each counted fold seat (folds.ts), one member's removal, sent, over mutable relations, in the prescribed
 * order, move first or count first, or in the prescribed order with the predecessor axis immediate, or, over the
 * immutable default, prescribed or rewritten whole; the search requires every one of them.
 *
 * Each case is one transaction from an empty seat: it writes its family, then sends its removal, checked as its COMMIT
 * would check it and rolled back, or ended by a real COMMIT whose rows are then read, as the case draws its end on
 * its tape (installed.ts endGen; folds.ts judgedFold): the search requires both ends.
 */
import { assert, deepEquals, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, family, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, Result } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { dataStepLifts, guardBracketTexts } from "#compiler/physical/ddl/immutable.ts"
import { rewrittenWhole, swapWithLast } from "#test/support/families/counted.ts"
import { foldApplied, foldStoredOf, grizzleFold } from "#test/support/families/fold.ts"
import {
	byMember,
	Disagreed,
	type FoldLabel,
	foldInstalledOf,
	foldSeatOf,
	hostFilled,
	judgedFold,
	type Judging,
	nothingAround,
	sentOver
} from "#test/support/pg/fin/folds.ts"
import { endedBy, refusedAtCommitBy, seatIn } from "#test/support/pg/fin/installed.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

import {
	COUNTED,
	type CountedFeature,
	countedSeats,
	countedSituations,
	countedSpace,
	type Position,
	sent
} from "#test/pg/fin/counted.fixtures.ts"

/**
 * Its search budget: its floor as the toolchain's cutover set it; its steered phase one case per situation of `l`'s
 * spec, derived, every situation aimed at by a sketch that reaches it (counted.fixtures.ts countedAims), where its
 * measured cap was 64. The rotating stream runs to its bound and decides no situation.
 */
const swapBudget = (l: FoldLabel) => ({ floor: 4, steered: countedSituations(l).length }) as const

/**
 * Counted swap-with-last through grizzle's lowering on PostgreSQL 19: remove each member of a counted family of
 * at most four by swap-with-last under the deferred predecessor axis, and refuse every misorder, one property for each
 * counted fold spec, each case on a clone of its own of its spec's schema.
 */
export const countedSwapWithLast = family(
	Rec.fromEntries(
		Arr.map(COUNTED, (spec) => {
			const l = spec.label
			const seats = defined(countedSeats[spec.label], "the spec's seats")
			return [
				spec.label,
				property.explore(countedSpace(l), {
					needs: {
						mutable: Substrate.fresh(seats.mutable),
						immutable: Substrate.fresh(seats.immutable)
					},
					situations: countedSituations(l) satisfies ReadonlyArray<Reached<CountedFeature>>,
					check:
						({ mutable, immutable }, c: Case<CountedFeature>) =>
						(sketch) =>
							(sketch.standing === "mutable" ? mutable : immutable).pipe(
								Effect.flatMap((taken) =>
									Effect.provideService(
										Effect.gen(function* () {
											const seat = yield* seatIn(taken, ["Owner", "Member"], `swap ${spec.label}`)
											const f = foldSeatOf(spec, seat)
											const predecessor = foldInstalledOf(f, "predecessor axis")
											assert.ok(
												predecessor.length === 1 && Arr.every(predecessor, (c) => c.deferrable),
												`${spec.label}: the counted family's one predecessor axis is deferrable`
											)
											const grizzle: Judging = {
												label: spec.label,
												fold: f,
												lowering: grizzleFold("counted")
											}
											/** The control: the predecessor axis checked at each statement, as an ordered family's is. */
											const immediate: Judging = {
												...grizzle,
												label: `${spec.label} closure immediate`,
												lowering: grizzleFold("ordered")
											}
											const setImmediate = Arr.map(
												predecessor,
												(c) =>
													`SET CONSTRAINTS ${quoteIdent(f.seat.installed.schema)}.${quoteIdent(c.name)} IMMEDIATE`
											)
											const l = spec.label
											const members = Arr.map(sketch.values, (i, member) => ({
												member,
												x: Arr.getUnsafe(spec.domain, i),
												selected: true
											}))
											const before = foldStoredOf(spec.monoid, [{ owner: 0, members }])
											const change = swapWithLast(spec.monoid, before, 0, sketch.at)
											const reached = Arr.reduce(change.statements, before, foldApplied)
											const reference = foldStoredOf(spec.monoid, change.after)
											if (!deepEquals(byMember(reached), byMember(reference))) {
												return yield* new Disagreed({
													message: `swap-with-last's statements leave ${Formatter.format(reached)}, not the reference fold ${Formatter.format(reference)}`
												})
											}
											const host = Arr.head(change.after).pipe(
												Result.fromOption(() => "swap-with-last leaves no family"),
												Result.flatMap((fam) => hostFilled(f, fam))
											)
											if (
												Result.isFailure(host) ||
												!deepEquals(byMember(host.success), byMember(reference))
											) {
												return yield* new Disagreed({
													message: `the host's fill of the family swap-with-last leaves, ${Result.isFailure(host) ? host.failure : Formatter.format(host.success)}, is not the reference fold ${Formatter.format(reference)}`
												})
											}
											const position: Position =
												sketch.at === sketch.values.length - 1
													? "the last slot"
													: "a slot before the last"
											if (sketch.standing === "immutable") {
												const end = sketch.end
												if (sketch.sending === "prescribed") {
													/** The swap over the immutable default: refused by the member's guard at its delete, 42501, a
													 * closed relation's rows removed by a data step alone. */
													const deleteAt = Arr.findFirstIndex(
														change.statements,
														(s) => s.kind === "delete"
													)
													const { sent: guarded, unseen } = yield* sentOver(
														f,
														before,
														change.statements,
														nothingAround,
														end
													)
													if (
														guarded.kind !== "refused" ||
														guarded.fields.code !== sqlstates.insufficientPrivilege ||
														!Option.contains(
															guarded.fields.table,
															f.seat.installed.installation.names.relation("Member").name
														) ||
														guarded.moment.kind !== "statement" ||
														!Option.exists(
															deleteAt,
															(at) =>
																guarded.moment.kind === "statement" &&
																guarded.moment.index === unseen.length + at
														)
													) {
														return yield* new Disagreed({
															message: `${l}: the swap over the immutable default was not refused at its delete by the member's guard (42501): ${Formatter.format(guarded)}`
														})
													}
													c.note(`${l} immutable ${position} prescribed refused immutable guard`)
													c.note(endedBy(end))
													return
												}
												/** The family rewritten whole, a data step over Owner and Member, inside the one bracket of
												 * their removals (physical/ddl/immutable.ts guardBracketTexts): committed, to the reference fold
												 * of what swap-with-last leaves. */
												const whole = rewrittenWhole(spec.monoid, before, 0, sketch.at)
												const bracket = guardBracketTexts(
													{
														kind: "tables",
														tables: [
															f.seat.installed.installation.names.relation("Owner"),
															f.seat.installed.installation.names.relation("Member")
														]
													},
													dataStepLifts
												)
												const rewritten = yield* judgedFold(
													grizzle,
													before,
													whole.statements,
													{ prefix: [bracket.before], suffix: [bracket.after] },
													end
												)
												if (rewritten.verdict !== "committed") {
													return yield* new Disagreed({
														message: `${l}: the immutable family rewritten whole was ${rewritten.verdict}: ${Formatter.format(sketch)}`
													})
												}
												c.note(`${l} immutable ${position} rewritten whole committed`)
												c.note(endedBy(rewritten.end))
												return
											}
											const judging = sketch.sending === "closure immediate" ? immediate : grizzle
											const j = yield* judgedFold(
												judging,
												before,
												sent(change.statements, sketch.sending),
												sketch.sending === "closure immediate"
													? { prefix: setImmediate, suffix: [] }
													: nothingAround,
												sketch.end
											)
											c.note(`${l} ${position} ${sketch.sending} ${j.verdict}`)
											c.note(endedBy(j.end))
											if (Option.exists(j.moment, (m) => m.kind === "commit")) {
												c.note(refusedAtCommitBy(j.end))
											}
											if (sketch.sending === "prescribed" && j.verdict !== "committed") {
												return yield* new Disagreed({
													message: `${l}: the prescribed swap-with-last of slot ${sketch.at} was ${j.verdict}: ${Formatter.format(sketch)}`
												})
											}
										}),
										Substrate,
										taken.substrate
									)
								),
								Effect.scoped
							),
					oracle: {
						kind: "second-implementation",
						name: "the reference fold of the families swap-with-last leaves (families/fold.ts), beside the fold's model of each installed native's moment (fold.ts foldPredicted)"
					},
					budget: swapBudget(l),
					kept: [],
					kills: [
						{
							file: "packages/engine/src/physical/ddl/immutable.ts",
							original: "\t\tif (relation.mutable) {",
							replacement: "\t\tif (relation.mutable || true) {",
							why: "No immutable relation carries a guard, as before e51534fba: the swap's delete over the immutable default commits where the member's guard refuses it."
						}
					]
				})
			] as const
		})
	)
)
