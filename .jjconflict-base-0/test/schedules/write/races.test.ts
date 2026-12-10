/**
 * Write races: grizzle ChangeSets, each a served call run READ COMMITTED, in orders the one concurrency driver
 * chooses, each run judged by the serial model.
 *
 * Property: every run is serializable as the model means it. Some order of the calls, respecting real time, explains
 * each answer, each row count, each refusal's law and the committed state; and every TransientFailure a call was
 * refused with before it answered is a reason the write's shape allows, beside a concurrent call.
 *
 * A case installs the schedule schema, opens two grizzle writers on the served login, app and app2, and a session of
 * the installation's owner, and runs one race: a lawful initial state, each writer's one or two ChangeSets (each its
 * own transaction, which the caller calls again after each TransientFailure until it answers, as an application does)
 * and, where the race draws it, the blocker, the owner's session taking Zed IN SHARE MODE and committing, writing
 * nothing, so a ChangeSet with a stratum inserting into Zed is held there, its borrows taken and its earlier strata
 * written, until the blocker commits. A race's ChangeSets are compiled into a served file of the login before it runs,
 * as generate compiles a workload, and each runs as its loaded member over its writer's Db. A race of few moves runs in
 * every order (partial-order reduced); a larger one under a drawn PCT schedule. Which deadlock victim PostgreSQL picks
 * is nature's branch, judged like any run.
 *
 * The races are drawn over small domains, so keys, candidate keys and ranges meet, or planted from the dictionary of
 * shapes (PlantedRace), most with app2's write held in flight by the blocker: an insert in flight at the key, a
 * deletion before a put of the fact, an anchor replaced by DELETE and INSERT beside a reference to it, a candidate key
 * raced beside the arbiter (UnseenOccupant), app2's deletion held before its insert while app commits an occupant of
 * the key it inserts (UnseenOccupant, the call answering on its retry), two puts of one key, an exact repeat beside a
 * deletion of it, a range put overlapping another key, and an update beside a put in place (each in-place target).
 *
 * The claimer race: two calls of the READ COMMITTED `claimer`, each racing Claim and then Seat, both raced
 * (race), each in a statement of its own, under holders apart, the owner holding Gate beside them, in every order. The
 * model meets a raced table's held key and adds nothing there; each call answers on its one try, and its read-backs
 * show each raced table won, its own fact added and nothing met, or met, nothing added and the fact the final state
 * holds at its key met, so a call may win one table and meet the other.
 *
 * Features: each put target the served write runs (its statements' steps) and each pair or split reason the compile
 * that served it chose (PutChoice), each answer, each TransientFailure reason met, waits, deadlocks, nature's branches, a
 * write held between its strata by the blocker, and each planted shape.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type AloneFeature,
	claimerCaseGen,
	type ClaimerFeature,
	inserterAloneGen,
	inserterCaseGen,
	type InserterFeature,
	inserterRuns,
	raceCaseGen,
	type RaceFeature,
	runClaimers,
	runInserterAlone,
	runInserters,
	runRace,
	runs,
	situations
} from "#test/schedules/write/races.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * Write races, judged by a serial model ${inserterRuns} cases of READ COMMITTED inserters racing at Badge: every run serial, every call answered on its first try or after one unseen occupant, and independent calls on their first try, waiting on each other only at an Id they share.
 *
 * Badge and Gate both sit under the unit Id at their id (support.ts), so one call's Gate fact and another's Badge fact at
 * one id share Id's lock: two calls meeting at no law may wait there, the second to take it until the first commits, and
 * two calls apart at Id and at code never wait on each other (races.fixtures.ts apartAtId). Its space is aimed
 * (inserterCaseGen): the candidate key race at an unseen occupant, independent children at a wait at the Id they share
 * and, apart at Id, at two calls running at once.
 *
 * Its pre-conversion budget: runs inserterRuns, coverage cases inserterRuns (test/schedules/write/races.test.ts at d8eed1786).
 */
export const writeRacesJudgedByASerialModelInserterRunsCasesOfCertifiedREADCOMMITTEDInsertersRacingAtBadgeEveryRunSerialEveryCallAnsweredOnItsFirstTryOrAfterOneUnseenOccupantAndIndependentCallsOnTheirFirstTryWaitingOnEachOtherOnlyAtAnIdTheyShare =
	property.explore(inserterCaseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"inserter accepted",
			"inserter refused",
			"inserter witness reported",
			"an inserter waited on the other's insert",
			"an inserter answered after an unseen occupant",
			"an inserter held at its gate",
			"independent inserters ran at once",
			"independent inserters waited at an Id they share",
			"planted candidate key race",
			"planted independent children"
		] satisfies ReadonlyArray<Reached<InserterFeature>>,
		check:
			({ substrate }, c: Case<InserterFeature>) =>
			(ic) =>
				runInserters(ic, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the serial model (model.ts judgeRun): a real-time serial order of the calls explains every answer and the state, each call answered on its first try or after one unseen occupant, a call meeting the other at no law on its first try, waiting on it only at an Id they share"
		},
		budget: { floor: Math.ceil(inserterRuns / 4), steered: inserterRuns },
		kept: [
			{
				token: ReplayToken(
					"test/schedules/write/races.test.ts#writeRacesJudgedByASerialModelInserterRunsCasesOfCertifiedREADCOMMITTEDInsertersRacingAtBadgeEveryRunSerialEveryCallAnsweredOnItsFirstTryOrAfterOneUnseenOccupantAndIndependentCallsOnTheirFirstTryWaitingOnEachOtherOnlyAtAnIdTheyShare:-:2.1.0.0.0.0.1.2.1.1.0.1.1.0.0.1"
				),
				reason:
					"an inserter's Badge at the code of a stored Badge whose id the other inserter's Gate holds",
				since: "2026-12-04"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: '\t\t(acc, key) => binary("||", acc, lengthPrefixed(key.image)),',
				replacement: "\t\t(acc) => acc,",
				why: "A unit's lock is taken at its name alone, whatever its key: two inserters stating no Id in common share one lock of Id, and the one its gate holds holds the other, which waits on it where the two never wait."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\tconst looksUpWritten = (p: PlacedRead): boolean => p.mode !== "probe"',
				replacement: "\tconst looksUpWritten = (_p: PlacedRead): boolean => true",
				why: "A write's probe of the relation it writes keys its rows through a lookup of that relation at the key it probes: the inserter's probe of Badge at code locks Id exclusively at the id of the Badge stored at that code, which the other inserter's gate holds for its Gate there, so two inserters apart at the Ids they write wait on each other."
			}
		]
	})

/**
 * Write races, judged by a serial model ${inserterRuns} cases of READ COMMITTED claimers racing at Claim and Seat: every run serial with a raced table's held key met, every call answered on its one try, each raced table won or met as its read-backs show.
 *
 * Its pre-conversion budget: runs inserterRuns, coverage cases inserterRuns (test/schedules/write/races.test.ts at d8eed1786).
 */
export const writeRacesJudgedByASerialModelInserterRunsCasesOfCertifiedREADCOMMITTEDClaimersRacingAtClaimAndSeatEveryRunSerialWithARacedTablesHeldKeyMetEveryCallAnsweredOnItsOneTryEachRacedTableWonOrMetAsItsReadBacksShow =
	property.explore(claimerCaseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"claimer accepted",
			"claimer unchanged",
			"a claimer won both raced tables",
			"a claimer met both raced tables",
			"a claimer won one raced table and met the other",
			"a claimer waited on the other's race",
			"a claimer held at its gate",
			"planted won one and met the other",
			"planted both met in flight"
		] satisfies ReadonlyArray<Reached<ClaimerFeature>>,
		check:
			({ substrate }, c: Case<ClaimerFeature>) =>
			(cc) =>
				runClaimers(cc, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the serial model (model.ts judgeRun), raced tables meeting a held key, and each call's read-backs against the final state"
		},
		budget: { floor: Math.ceil(inserterRuns / 4), steered: inserterRuns },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\tout.line(\`\${head} DO SELECT\`)\n`,
				replacement: `\t\t\tout.line(\`\${head} DO NOTHING\`)\n`,
				why: "An arbiter that meets a stored fact returns nothing for it: a READ COMMITTED claimer that meets the raced key held by the other call reads back neither the fact it met nor one it added, where its read-backs show the raced table met."
			}
		]
	})

/**
 * Write races, judged by a serial model ${inserterRuns} cases of an inserter call alone: one flight, begun READ COMMITTED as generate certified the role, answered as the serial model says.
 *
 * Its pre-conversion budget: runs inserterRuns, coverage cases inserterRuns (test/schedules/write/races.test.ts at d8eed1786).
 */
export const writeRacesJudgedByASerialModelInserterRunsCasesOfAnInserterCallAloneOneFlightBegunREADCOMMITTEDAsGenerateCertifiedTheRoleAnsweredAsTheSerialModelSays =
	property.explore(inserterAloneGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["alone accepted", "alone refused"] satisfies ReadonlyArray<Reached<AloneFeature>>,
		check:
			({ substrate }, c: Case<AloneFeature>) =>
			(ac) =>
				runInserterAlone(ac, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the serial model (model.ts judgeRun) of the one call, and its one flight framed at the certified level"
		},
		budget: { floor: Math.ceil(inserterRuns / 4), steered: inserterRuns },
		kept: [
			{
				token: ReplayToken(
					"test/schedules/write/races.test.ts#writeRacesJudgedByASerialModelInserterRunsCasesOfAnInserterCallAloneOneFlightBegunREADCOMMITTEDAsGenerateCertifiedTheRoleAnsweredAsTheSerialModelSays:3.0:1.0.0.1.0.1.0.0"
				),
				reason:
					"an insert of Badge (1, 1) over the stored Badge (1, 2), refused by Badge's primary key in its one flight, which ends ROLLBACK",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: 'sendPlan(session, [], asLogin, [], rollbackOf(transaction), "closing")',
				replacement: 'sendPlan(session, [], asLogin, [], transaction, "closing")',
				why: "A call its flight's statements decided ends by its transaction's own end, a write's COMMIT, where it ends ROLLBACK alone: the refused call's one flight closes as if it committed."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\tstatement: "READ COMMITTED",\n',
				replacement: '\tstatement: "REPEATABLE READ",\n',
				why: "A READ COMMITTED change opens its flight at REPEATABLE READ: the call's one try begins at another level than generate certified."
			},
			{
				file: "packages/engine/src/program/session.ts",
				original: '\t\twrite: begin("readWrite", "statement"),\n',
				replacement: '\t\twrite: begin("readWrite", "transaction"),\n',
				why: "A served session begins a write with the BEGIN of one snapshot for its whole flight, REPEATABLE READ, where its call runs READ COMMITTED: the call's one try opens its flight at another level than generate certified."
			}
		]
	})

/**
 * Write races, judged by a serial model ${runs} cases of planted and drawn races: every run is explained by a serial order.
 *
 * Its pre-conversion budget: runs runs, coverage cases runs (test/schedules/write/races.test.ts at d8eed1786).
 */
export const writeRacesJudgedByASerialModelRunsCasesOfPlantedAndDrawnRacesEveryRunIsExplainedByASerialOrder =
	property.explore(raceCaseGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<RaceFeature>>,
		check:
			({ substrate }, c: Case<RaceFeature>) =>
			(rc) =>
				runRace(rc, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "second-implementation",
			name: "the serial model (model.ts judgeRun): a real-time serial order of the calls explains every answer, refusal and the committed state, each TransientFailure a reason the write's shape allows beside a concurrent call"
		},
		budget: { floor: Math.ceil(runs / 4), steered: runs },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/delete/exact.ts",
				original: '\t\t\t"&&",\n\t\t\tcol(storedAt',
				replacement: '\t\t\t"=",\n\t\t\tcol(storedAt',
				why: "A range key's displacing deletion removes only the occupant at an equal range, not every overlapping one: the planted range put overlapping another fact at its key leaves that fact, and answers as no serial order of the race does."
			}
		]
	})
