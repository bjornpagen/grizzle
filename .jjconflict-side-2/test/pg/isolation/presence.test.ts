/**
 * Presence's beacon against PostgreSQL 19 under real concurrency (docs/reads-and-writes.md "A window a put extends"): one put of the
 * window from the earliest start to the latest end of the call's clock reading and every window of its child's stage
 * within 3 s of it (r.range), which displaces each window it overlaps at the range key (write/delete/exact.ts
 * collidingAtKey), READ COMMITTED, under its exclusive borrow of the unit Learner at the child; and a mark, an insertion
 * of one window into the range key, whose exact repeat is met, unchanged, read under that borrow (write/insert/
 * protocol.ts buildInsert). The shape: Presence(child, stage, during) keyed (child, stage, during WITHOUT OVERLAPS),
 * mutable in the unit Learner(child), and the role `learner`, whose members are the beacon, served clocked in
 * microseconds, and the mark of a window its parameters state.
 *
 * A race (presence.fixtures.ts PresenceRace) stores each of two children's windows around the race's instant, some
 * within 3 s of it, before it and after it, others further; begins two to four sessions in order, each reading its
 * clock, its call's reading; sends each call's statements in a drawn order, every earlier session holding its
 * transaction open, where a call at a child no open session before it writes must finish without waiting on a lock;
 * and ends the sessions in a drawn order, each committing or rolling back as drawn.
 *
 * Oracle: specification, the windows a stretch of readings no more than 3 s apart makes (presence.fixtures.ts
 * stretchesOf): each child's windows are exactly the 3 s stretches of its stored windows and its committed calls'
 * readings, each reading the window [reading, reading + 1 µs), and the marked window where a mark committed, whatever
 * order the calls committed in, so no reading is lost, none lies outside a window and no two windows of a stage overlap;
 * every call succeeds; and a mark after a committed mark of its window at its child, which it waited for, inserts no
 * row, an exact repeat counted as met, where any other mark inserts its one.
 *
 * Features: a reading that opened a window, one that extended a window, one that bridged two, calls at one child at
 * once, children apart at once, a call rolled back, a mark inserted and an exact repeat counted as met.
 *
 * A beacon beside a committed window (presence.fixtures.ts runBeside): a beacon at a child holding no window, its
 * statements sent one by one, and between its displacing deletion and its insert half the owner, under no borrow,
 * commits a window at its key: its own, one overlapping it and differing, or one apart. The put's insert half proposes
 * only the facts no stored row overlaps and reads each stored row it withholds a fact from as a verdict row
 * (write/insert/protocol.ts `withheld`). Oracle: specification, a put asserts its fact: its own window is its
 * unchanged, the put succeeding; one apart is no occupant; and one overlapping and differing is a concurrent change,
 * PutTargetConflict's 40Z01, so no put succeeds without its window.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	aimedPresenceRaces,
	type BesideFeature,
	besideFeatureOf,
	besideGen,
	besideProblemsOf,
	featuresOf,
	generatedShape,
	type PresenceFeature,
	problemsOf,
	runBeside,
	runRace
} from "#test/pg/isolation/presence.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each child's windows are the 3 s stretches of its stored windows and its committed readings, whatever order its beacons commit in, and calls at different children never wait on each other. */
export const eachChildsWindowsAreTheStretchesOfItsStoredWindowsAndItsCommittedReadingsWhateverOrderItsBeaconsCommitInAndCallsAtDifferentChildrenNeverWaitOnEachOther =
	property.explore(steered(aimedPresenceRaces), {
		needs: { shape: Substrate.fresh(generatedShape) },
		situations: [
			"a reading that opened a window",
			"a reading that extended a window",
			"a reading that bridged two windows",
			"calls at one child at once",
			"children apart at once",
			"a call rolled back",
			"a mark inserted",
			"an exact repeat counted as met"
		] satisfies ReadonlyArray<Reached<PresenceFeature>>,
		check:
			({ shape }, c: Case<PresenceFeature>) =>
			(race) =>
				Effect.gen(function* () {
					const seat = yield* shape
					const run = yield* Effect.provideService(
						runRace(seat.value, race),
						Substrate,
						seat.substrate
					)
					for (const f of featuresOf(race, run)) {
						c.note(f)
					}
					const problems = [...run.problems, ...problemsOf(race, run)]
					if (problems.length > 0) {
						return yield* Effect.die(
							new Error(`${Formatter.format(race)}\n${Arr.join(problems, "\n")}`)
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "the 3 s stretches of each child's stored windows, committed readings and committed marks (docs/reads-and-writes.md \"A window a put extends\"), and each mark's exact repeat counted as met"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/isolation/presence.test.ts#eachChildsWindowsAreTheStretchesOfItsStoredWindowsAndItsCommittedReadingsWhateverOrderItsBeaconsCommitInAndCallsAtDifferentChildrenNeverWaitOnEachOther:7f.0:1.0.0"
				),
				reason:
					"two beacons at child 0 between its recent and ahead windows, the second begun putting first, beside one at child 1 with no window: the beacon's clock carrier is one statement of a set_config per carried column, all named set_config, which the raw session read by column name refused, so each put's fiber died, and the race read a dead fiber as a call that sent nothing and rolled back, no reading ever committing",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/pg/isolation/presence.test.ts#eachChildsWindowsAreTheStretchesOfItsStoredWindowsAndItsCommittedReadingsWhateverOrderItsBeaconsCommitInAndCallsAtDifferentChildrenNeverWaitOnEachOther:ff.0:3.0.0.0.0"
				),
				reason:
					"two marks of one window at child 1, then a beacon at child 0, all committing: the second mark waits for the first at the borrow and is an exact repeat, its INSERT inserting no row; a mark's relation every statement of its write only inserts, its INSERT answers one row, its count (write/program/counted.ts), so the race read that row's presence as one row inserted where 0 was due, until it read each call's counts as the runtime does (race.ts raceCall, runtime/write/outcome.ts interpretRows)",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/runtime/write/outcome.ts",
				original:
					'\tcount: (rows) => rows.reduce((sum, row) => sum + BigInt(defined(row[0], "an insert\'s count")), 0n)\n',
				replacement: "\tcount: (rows) => BigInt(rows.length)\n",
				why: "A counted insert's answer is read as one fact per row, as an insert answering its facts is: a mark that is an exact repeat, its INSERT answering the one row of its count 0, reads as one row inserted where none was due."
			},
			{
				file: "packages/engine/src/write/put/choose.ts",
				original: "\t\t\t\t\t\t\tdiffering: [arbiter.range, ...fields]\n",
				replacement: "\t\t\t\t\t\t\tdiffering: fields\n",
				why: "A range key's put compares its payload alone, never its range, so a pure set's put displaces nothing: a beacon's extended window meets the window it grows from at the key and is refused, or compares no field at all."
			},
			{
				file: "packages/engine/src/write/delete/exact.ts",
				original: '\t\t\t"&&",\n\t\t\tcol(storedAt',
				replacement: '\t\t\t"=",\n\t\t\tcol(storedAt',
				why: "The displacing deletion matches an occupant at an equal range alone, as format 7's did, so an extended window displaces nothing it grows from and is refused on the key."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\tconst unstored = [not(storedRepeat(w, relation, inCol, repeats))]\n",
				replacement: "\t\tconst unstored: ReadonlyArray<Expr> = []\n",
				why: "An insertion into a range key, and a put's insert half, propose every requested fact, a stored window among them, while the statement still names the arbiter unseen (InsertResult `unseen`): a mark after a committed mark of its window, or a beacon whose window is the one a committed beacon left, meets the exclusion constraint's 23P01, an UnseenOccupant with no concurrent transaction, where it is an exact repeat, unchanged, and the call fails."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\tconst unstored = [not(storedRepeat(w, relation, inCol, repeats))]\n",
				replacement:
					'\t\tconst unstored = spec.of === "put" && variant === "rangeKey" ? [] : [not(storedRepeat(w, relation, inCol, repeats))]\n',
				why: "A range key's put half proposes every fact, the occupant equal to it that its deletion kept among them: a beacon that waited at the borrow for one at its child whose window its hull equals, such as the kept case's second beacon, meets the exclusion constraint's 23P01 on its own unchanged, and the call fails (qti-pie's same-instant beacons alike)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\t\ttake(unitKey(place).lock, "exclusive", site)\n',
				replacement:
					'\t\t\t\ttake(unitKey(place).lock, w.op === "insert" ? "shared" : "exclusive", site)\n',
				why: "An insertion borrows its unit shared: two marks of one window at one child run at once, the later one's statement reads under a snapshot that holds no row of the earlier, proposes its window, and meets the exclusion constraint's 23P01 once the earlier commits, where it is an exact repeat, and the property fails."
			}
		],
		show: Formatter.format
	})

/** A beacon whose insert half meets a window a writer outside every borrow committed at its key after its deletion stands where that window is its own fact, is refused as a concurrent change where it overlaps and differs, and never succeeds without its window. */
export const aBeaconBesideAWindowCommittedAfterItsDeletionStandsOverItsOwnFactAndIsRefusedOverAnOverlappingOneNeverSucceedingWithoutItsWindow =
	property.exhaust(finite(besideGen), {
		needs: { shape: Substrate.fresh(generatedShape) },
		situations: [
			"an equal window committed beside the put",
			"an overlapping window committed beside the put",
			"a window apart committed beside the put"
		] satisfies ReadonlyArray<Reached<BesideFeature>>,
		check:
			({ shape }, c: Case<BesideFeature>) =>
			(beside) =>
				Effect.gen(function* () {
					const seat = yield* shape
					const run = yield* Effect.provideService(
						runBeside(seat.value, beside),
						Substrate,
						seat.substrate
					)
					c.note(besideFeatureOf(beside))
					const problems = besideProblemsOf(beside, run)
					if (problems.length > 0) {
						return yield* Effect.die(new Error(`${beside}\n${Arr.join(problems, "\n")}`))
					}
				}),
		oracle: {
			kind: "specification",
			name: 'a put asserts its fact (docs/reads-and-writes.md "A window a put extends"): an equal stored window is its unchanged, one apart no occupant, and one overlapping and differing a concurrent change at its key, PutTargetConflict'
		},
		box: "a beacon at a child holding no window, beside a window the owner commits between its deletion and its insert half: its own, one overlapping it from 1 s before, or one 10 s after",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: '\t\t\t\tcase "unstored": {\n',
				replacement:
					'\t\t\t\tcase "unstored": {\n\t\t\t\t\tif (spec.of === "put") {\n\t\t\t\t\t\treturn []\n\t\t\t\t\t}\n',
				why: "A put's insert half withholds each fact a stored row overlaps and reads none of them as a verdict row: a beacon beside an overlapping window committed after its deletion writes nothing and succeeds, its window lost, where the overlapping window is a concurrent change."
			}
		]
	})
