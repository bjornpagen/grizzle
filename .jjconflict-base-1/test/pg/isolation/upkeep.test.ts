/**
 * A stored derived relation's upkeep against PostgreSQL 19 under real concurrency (docs/schema.md "Derived tables"): the judge
 * keeps each stored relation equal to its definition at every COMMIT for every writer, each upkeep rewriting the stored
 * rows at the units its transaction wrote from its definition there. The shape (upkeep.fixtures.ts upkeepShape): Answer
 * and Key, closed, in the unit Learner(child), and three stored relations over them, none distributive over two
 * writers' rows, a join (Matched), a count (Tally) and a negation (Unkeyed), each kept at a unit narrower than the
 * learner's; the role `learner`, READ COMMITTED as every served write runs, inserts each through a member of its own.
 *
 * A race (upkeep.fixtures.ts UpkeepRace) stores some answers and keys first; begins two or three sessions READ
 * COMMITTED, each a call of `answer` or `key` at one of two children, its judge run at its COMMIT, as a served write's
 * is, or at the end of its statement, as a direct transaction of the role that states SET CONSTRAINTS ALL IMMEDIATE has
 * it, inside its transaction; sends each call's statements in a drawn order, every earlier session holding its
 * transaction open; and ends the sessions in a drawn order, each committing or rolling back as drawn, a COMMIT on a
 * fiber of its own, since the judge it runs may wait: each in turn, or every session whose statements are through at
 * once, so served writes' COMMITs, and the judges they run, overlap.
 *
 * Oracle: specification, the stored relations' law (docs/schema.md "Derived tables"): after the race each stored relation's
 * rows are exactly its definition's over the answers and keys it left, whatever order the calls committed in and
 * wherever their judges ran; every call succeeds, as READ COMMITTED promises; and a call waits only on a call of its own
 * child, since an upkeep borrows the units it rewrites and no other.
 *
 * A call is a served write, whose statements borrow its child's unit as they run, or a direct transaction of its role,
 * its one INSERT, which borrows nothing (docs/errors-and-concurrency.md "READ COMMITTED writes"): its judge's borrow,
 * taken before its upkeeps read, alone orders its upkeeps against a served call of its child, which it then waits on.
 *
 * Features: an answer and its key committed by two calls at once, two answers of one sitting committed by two calls at
 * once, a call judged at its statement, one judged at its COMMIT, served calls of one child ended together, children
 * apart at once, a call rolled back, a call's judge waiting on another call of its child, and a direct writer's judge
 * waiting on a served call of its child.
 *
 * Beside a second writer: the same shape and races, but the learner inserts Answer alone and the role `grader`, which
 * states `write` on Key, open in its unit, inserts Key. Both keep Matched and Unkeyed, each judge's upkeep borrowing the
 * learner's unit at the child it wrote, so two writers' upkeeps of one child take turns, and every call succeeds.
 * Oracle: the same law over the committed rows.
 *
 * Beside them, one direct transaction of the learner at each isolation level, inserting an answer or a key: at READ
 * COMMITTED it commits and its stored relations are their definitions'; at REPEATABLE READ or SERIALIZABLE the judge
 * refuses it before its borrow (25Z01), so nothing is stored, where before it kept the unit at its first query's
 * snapshot and could miss a row committed after it.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, steered } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import {
	aimedMixedRaces,
	aimedUpkeepRaces,
	type DirectLevel,
	directAtGen,
	directLevels,
	featuresOf,
	generatedShape,
	mixedShape,
	problemsOf,
	runDirectAt,
	runRace,
	type UpkeepFeature
} from "#test/pg/isolation/upkeep.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Each stored relation's rows are its definition's over the rows its READ COMMITTED writers committed, whatever order they committed in and wherever their judges ran, every call succeeds, and calls at different units never wait on each other. */
export const eachStoredRelationsRowsAreItsDefinitionsOverTheRowsItsReadCommittedWritersCommittedWhateverOrderTheyCommittedInAndWhereverTheirJudgesRanEveryCallSucceedsAndCallsAtDifferentUnitsNeverWaitOnEachOther =
	property.explore(steered(aimedUpkeepRaces), {
		needs: { fresh: Substrate.fresh(generatedShape) },
		situations: [
			"an answer and its key committed by two calls at once",
			"two answers of one sitting committed by two calls at once",
			"a call judged at its statement",
			"a call judged at its COMMIT",
			"served calls of one child ended together",
			"children apart at once",
			"a call rolled back",
			"a call's judge waited on another call at its child",
			"a direct writer's judge waited on a served call at its child"
		] satisfies ReadonlyArray<Reached<UpkeepFeature>>,
		check:
			({ fresh }, c: Case<UpkeepFeature>) =>
			(race) =>
				Effect.gen(function* () {
					const seat = yield* fresh
					const run = yield* Effect.provideService(
						runRace(seat.value, "oneLearner", race),
						Substrate,
						seat.substrate
					)
					for (const f of featuresOf(race, run)) {
						c.note(f)
					}
					const problems = problemsOf("oneLearner", race, run)
					if (problems.length > 0) {
						return yield* Effect.die(
							new Error(`${Formatter.format(race)}\n${Arr.join(problems, "\n")}`)
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "each stored relation's rows its definition's over the committed rows at every COMMIT (README \"Derived tables\")"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t...judgeBorrow,\n",
				replacement: "",
				why: "The judge takes no borrow, as before this property: each upkeep reads its definition at a snapshot that misses another open writer of its unit, so an answer and its key judged at once leave Matched without their row and Unkeyed with it."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t...judgeBorrow,\n\t\t...passesRun(),\n",
				replacement: "\t\t...passesRun(),\n\t\t...judgeBorrow,\n",
				why: "The borrow is taken after phase A, once every upkeep has read its definition: the lock orders the commits but not the reads, so an upkeep still keeps its unit at a snapshot that missed the other writer's rows."
			},
			{
				file: "packages/engine/src/write/borrow/apply.ts",
				original: "fields.map((f) => lockKey(read(f.field), f.type, codes))",
				replacement: "fields.map((f) => lockKey(lit.int(0, types.integer), f.type, codes))",
				why: "The borrow drops its key, one lock for every key of the unit, a coarser one: a writer of one child waits on an open writer of another."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\t\t\t\tj.lock.unit,\n",
				replacement: "\t\t\t\t\t\t\t\t\tt.relation.name,\n",
				why: "The lock is named by the holder, not by the unit: an answer and a key of one child take two locks, so their upkeeps of Matched and Unkeyed still read past each other."
			}
		],
		show: Formatter.format
	})

/** Two roles that keep one stored relation keep it equal to its definition over the rows they committed, each judge's upkeep borrowing the unit it rewrites, every call succeeding. */
export const twoRolesThatKeepOneStoredRelationKeepItsRowsItsDefinitionsOverTheCommittedRows =
	property.explore(steered(aimedMixedRaces), {
		needs: { fresh: Substrate.fresh(mixedShape) },
		situations: [
			"an answer and its key called at once",
			"a call judged at its statement",
			"a call judged at its COMMIT",
			"children apart at once",
			"a call rolled back",
			"a direct writer's judge waited on a served call at its child"
		] satisfies ReadonlyArray<Reached<UpkeepFeature>>,
		check:
			({ fresh }, c: Case<UpkeepFeature>) =>
			(race) =>
				Effect.gen(function* () {
					const seat = yield* fresh
					const run = yield* Effect.provideService(
						runRace(seat.value, "learnerBesideGrader", race),
						Substrate,
						seat.substrate
					)
					for (const f of featuresOf(race, run)) {
						c.note(f)
					}
					const problems = problemsOf("learnerBesideGrader", race, run)
					if (problems.length > 0) {
						return yield* Effect.die(
							new Error(`${Formatter.format(race)}\n${Arr.join(problems, "\n")}`)
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "each stored relation's rows its definition's over the committed rows at every COMMIT (docs/schema.md \"Derived tables\"), every call succeeding"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t...judgeBorrow,\n",
				replacement: "",
				why: "The judge takes no borrow: the learner's and the grader's upkeeps of Matched and Unkeyed each read their definition at a snapshot that misses the other's open write of the child, so an answer and its key judged at once leave Matched without their row and Unkeyed with it."
			}
		],
		show: Formatter.format
	})

/** A direct transaction that writes a holder of a stored relation commits at READ COMMITTED, its stored relations kept, and is refused at REPEATABLE READ or SERIALIZABLE by the judge (25Z01), storing nothing: at those levels its upkeep would read the unit at the snapshot its first query took, before the judge's borrow. */
export const aDirectWriterOfAStoredRelationsHolderCommitsAtReadCommittedAndIsRefusedAtAnyOtherLevelStoringNothing =
	property.exhaust(finite(directAtGen), {
		needs: { fresh: Substrate.fresh(generatedShape) },
		box: "a direct transaction of the learner at each isolation level, inserting an answer or a key at child 0, judged at its COMMIT or at its statement",
		situations: directLevels satisfies ReadonlyArray<Reached<DirectLevel>>,
		check:
			({ fresh }, c: Case<DirectLevel>) =>
			(d) =>
				Effect.gen(function* () {
					c.note(d.level)
					const seat = yield* fresh
					const ran = yield* Effect.provideService(
						runDirectAt(seat.value, d),
						Substrate,
						seat.substrate
					)
					if (d.level === "READ COMMITTED") {
						assert.equal(ran.failure, undefined, `${Formatter.format(d)} commits`)
						assert.deepEqual(
							ran.rows,
							d.member === "answer"
								? {
										Answer: [["1"]],
										Key: [["0"]],
										Matched: [["0"]],
										Tally: [["1"]],
										Unkeyed: [["1"]]
									}
								: {
										Answer: [["0"]],
										Key: [["1"]],
										Matched: [["0"]],
										Tally: [["0"]],
										Unkeyed: [["0"]]
									},
							`${Formatter.format(d)}: the stored relations are their definitions'`
						)
						return
					}
					assert.equal(
						ran.failure,
						sqlstates.grizzleJudgeIsolation,
						`${Formatter.format(d)} is refused`
					)
					assert.deepEqual(
						ran.rows,
						{ Answer: [["0"]], Key: [["0"]], Matched: [["0"]], Tally: [["0"]], Unkeyed: [["0"]] },
						`${Formatter.format(d)} stores nothing`
					)
				}),
		oracle: {
			kind: "specification",
			name: 'docs/schema.md "Derived tables": the judge keeps a stored relation only at READ COMMITTED, and refuses a transaction at another level'
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\treadCommittedOnly,\n",
				replacement: "",
				why: "The judge keeps a REPEATABLE READ or SERIALIZABLE transaction's stored relations at its first query's snapshot: the transaction commits where it is refused."
			}
		],
		show: Formatter.format
	})
