/**
 * A scope's stamps against PostgreSQL 19 (physical/ddl/stamps.ts, write/insert/stamp.ts): an insert that stamps a clock
 * or a place advances its head's row at the row's key in its stamping statement, so calls that stamp one key take turns,
 * and calls at different keys never wait on each other. A clock's head is its scope's (ir/instant.ts
 * ClockScope): the unit its relation sits under, keyed by the unit's heading, every clock and child of the unit alike;
 * or its own child, where no unit holds it. The shape: the unit Kid over two clocks, Event and Mark, each of child
 * (kid, part), and Slot, whose place's group is (kid, part); and Tick, of child (child, part), under no unit. A writer's
 * members each append at the kid or child their parameters name: an Event with its Slot, a Mark with an Event, two
 * clocks of the unit in one call, or a Tick.
 *
 * The shape installs as `grizzle generate` drafts and serves it (race.ts shapeTemplate), and a race runs every session
 * READ COMMITTED, as its served writes begin. A race (stamps.fixtures.ts
 * StampRace) begins two to four sessions in order, each reading its clock; sends each call's
 * statements in a drawn order, every earlier session holding its transaction open, where a call whose head's key an
 * open session before it stamped must wait on a lock and every other must finish without waiting on one; and ends the
 * sessions in a drawn order, each committing or rolling back as drawn, one still waiting taking its turn once the one
 * it waits on ended.
 *
 * Oracle: specification, the serial run of the committed calls in the order they committed (stamps.fixtures.ts
 * problemsOf), the claim of a READ COMMITTED stamp (docs/reads-and-writes.md "Instants"):
 * every relation's rows are exactly the committed calls', each instant the greater of its call's clock reading and one
 * past the instant before it at its key, whichever clock and child of the key's scope stamped that one, one instant for
 * every row a call stamps there, each place one past the place before it from 0, so no instant repeats, none is lost and
 * a scope's instants rise in commit order across every clock and child it holds. Every call succeeds.
 *
 * Features: a waiter whose holder committed, one whose holder rolled back, three calls at one key, keys apart at once,
 * two clocks of one unit at one key and in one call, two children of one unit's clock at one key, children of a clock
 * no unit holds sharing a field, and a later-begun call stamped first, and at another clock or child of its unit.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import {
	aimedStampRaces,
	clockMovedGuard,
	type DirectCase,
	directGen,
	fateOf,
	featuresOf,
	generatedShape,
	problemsOf,
	runDirect,
	runRace,
	type StampFeature
} from "#test/pg/isolation/stamps.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Calls that stamp one scope's key take turns and stamp as their serial run in commit order does, across every clock
 * and child of the scope, with no refusal, while calls at different keys never wait on each other.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests on
 *   it
 */
export const callsThatStampOneScopesKeyTakeTurnsAndStampAsTheirSerialRunInCommitOrderDoesAcrossItsClocksWhileCallsAtDifferentKeysNeverWaitOnEachOther =
	property.explore(aimedStampRaces, {
		needs: { shape: Substrate.fresh(generatedShape) },
		check:
			({ shape }, c: Case<StampFeature>) =>
			(race) =>
				Effect.gen(function* () {
					const taken = yield* shape
					const run = yield* Effect.provideService(
						runRace(taken.value, race),
						Substrate,
						taken.substrate
					)
					for (const f of featuresOf(race, run)) {
						c.note(f)
					}
					const problems = [
						...run.problems,
						...(run.problems.length === 0 ? problemsOf(race, run) : [])
					]
					if (Arr.isReadonlyArrayNonEmpty(problems)) {
						return yield* Effect.die(
							new Error(`${Arr.join(problems, "\n")}\nin ${Formatter.format(race)}`)
						)
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the serial run of the committed calls in commit order: each scope key's instants rise from the first call's clock across every clock and child of the scope, each the greater of its clock and one past the one before, each group's places from 0, no stamp lost or repeated; every call succeeds; a call at one key waits on an open one before it, and one at another key waits on none"
		},
		budget: { floor: 1 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/immutable.ts",
				original: '\t"head",\n',
				replacement: "",
				why: "A head carries no TRUNCATE guard: a data step's TRUNCATE of it resets its group's stamps past the rows that hold them; the installed-catalog checker finds the guard missing."
			},
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original:
					'\t\t\t\t\t\telse: { kind: "greatest", args: [clock, binary("+", readAt(at), one)] }\n',
				replacement: '\t\t\t\t\t\telse: { kind: "greatest", args: [clock, readAt(at)] }\n',
				why: "A clock's head advances to the greater of the call's clock and the head itself, not one past it: a later-begun call that stamps first leaves the next call at the head, which stamps the same instant again."
			},
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: "\t\t\t\t\t\t\t[target(place)],\n",
				replacement: "\t\t\t\t\t\t\t[target(lit.int(-1, types.bigint))],\n",
				why: "A place's head stays where it is on every call after the first: the second committed call at a child takes place 0 again."
			},
			{
				file: "packages/engine/src/analysis/theory/instants.ts",
				original: "\t\tconst member = units.get(r.name)\n",
				replacement: '\t\tconst member = units.get("")\n',
				why: "Every clock is stamped from its own child's head again, as before the unit-wide clock: an Event begun before a Mark of its kid that stamped first takes its own clock's reading, below the Mark's instant, though it commits after it, where the serial run in commit order stamps it one past the Mark."
			}
		]
	})

/**
 * The served Mark's probes of Kid's head in its transaction, one statement inserting a Mark and an Event at kid 0, as
 * PostgreSQL counts the index scans of the head the transaction began (pg_stat_xact_user_tables idx_scan): two a key a
 * stamping relation, the least the clock's two parties make, since its stamp reads the head before the rows exist and
 * its guard alone sets it after the inserting role's policy admitted them: each relation's stamp, its arbiter's one
 * probe locking and reading the head (ON CONFLICT DO SELECT FOR NO KEY UPDATE, physical/ddl/stamps.ts), 1 and 1; each
 * relation's guard, its arbiter's one probe locking and setting the head and returning it as it stood, its refusal read
 * from those rows (physical/ddl/clocked.ts guarded), 1 and 1: 4, never a scan.
 */
const servedHeadProbes = 4n

/** The features a direct write reaches: its writer, what it states, and how the installation answers it. */
type DirectFeature =
	| "a role's insert refused by the guard"
	| "an owner's insert refused by the guard"
	| "an insert at its own stamp admitted"
	| "a role's move refused by its privileges"
	| "an owner's move refused by the guard"
	| "an owner's move to its own stamp admitted"

const directFeatureOf = (c: DirectCase): DirectFeature => {
	const fate = fateOf(c)
	if (fate.kind === "admitted") {
		return c.states === "a move to its own stamp"
			? "an owner's move to its own stamp admitted"
			: "an insert at its own stamp admitted"
	}
	if (fate.code === "42501") {
		return "a role's move refused by its privileges"
	}
	return fate.constraint === clockMovedGuard
		? "an owner's move refused by the guard"
		: c.writer === "role"
			? "a role's insert refused by the guard"
			: "an owner's insert refused by the guard"
}

/** No writer states a clock but at its transaction's stamp at the clock's scope's key, a role's session and the owner alike, inserting or moving a row, while a served write probes its scope's head by its key alone, never scanning it. */
export const noWriterStatesAClockButAtItsTransactionsStampWhileAServedWriteProbesItsScopesHeadByItsKeyAlone =
	property.exhaust(finite(directGen), {
		needs: { shape: Substrate.fresh(generatedShape) },
		box: "a role's and the owner's eight inserts of a Mark of kid 0, one with a served Mark waiting on its stamp, and two moves of the stored one, after a served Mark of kid 0 committed, 20 cases",
		situations: [
			"a role's insert refused by the guard",
			"an owner's insert refused by the guard",
			"an insert at its own stamp admitted",
			"a role's move refused by its privileges",
			"an owner's move refused by the guard",
			"an owner's move to its own stamp admitted"
		] satisfies ReadonlyArray<Reached<DirectFeature>>,
		check:
			({ shape }, k: Case<DirectFeature>) =>
			(c) =>
				Effect.gen(function* () {
					const taken = yield* shape
					const run = yield* Effect.provideService(
						runDirect(taken.value, c),
						Substrate,
						taken.substrate
					)
					k.note(directFeatureOf(c))
					const fate = fateOf(c)
					const h = run.head
					const expected =
						fate.kind === "refused"
							? [`0 0 ${h}`]
							: c.states === "at its own stamp" ||
								  c.states === "at its own stamp, a served Mark waiting on it"
								? [`0 0 ${h}`, `0 1 ${h + 1n}`]
								: [`0 0 ${h + 1n}`]
					/** The served Mark sent between the direct statements, part 2: it waits on the direct stamp's lock, then
					 * commits past the direct transaction's instant. */
					const between = Arr.filter(run.marks, Str.startsWith("0 2 "))
					const own = Arr.filter(run.marks, (m) => !Str.startsWith("0 2 ")(m))
					const betweenProblems =
						run.between.kind === "none"
							? []
							: [
									...(run.between.waited
										? []
										: [
												"the served Mark sent between the direct statements did not wait on the direct stamp's lock"
											]),
									...(run.between.committed &&
									between.length === 1 &&
									Arr.every(between, (m) => BigInt(Str.split(m, " ")[2] ?? "0") > h + 1n)
										? []
										: [
												`the served Mark sent between ${run.between.committed ? "committed" : "did not commit"} as ${Arr.join(between, "; ")}, where it commits past ${h + 1n}`
											])
								]
					const shown =
						run.failure === undefined
							? "committed"
							: `refused with ${run.failure.code} under ${run.failure.constraint ?? "no constraint"}`
					const due =
						fate.kind === "admitted"
							? "admitted"
							: `refused with ${fate.code} under ${fate.constraint ?? "no constraint"}`
					const problems = [
						...(run.served.seqScans === 0n && run.served.indexScans === servedHeadProbes
							? []
							: [
									`the served Mark scanned Kid's head ${run.served.seqScans} times and probed it ${run.served.indexScans} times, where its stamps and its guards probe it ${servedHeadProbes} times by its key and never scan it`
								]),
						...(shown === (fate.kind === "admitted" ? "committed" : due)
							? []
							: [`${c.writer} ${c.states}: ${shown}, where ${due} was due`]),
						...(Arr.join(own, "; ") === Arr.join(expected, "; ")
							? []
							: [`the Marks ${Arr.join(own, "; ")}, where ${Arr.join(expected, "; ")} stand`]),
						...betweenProblems
					]
					if (Arr.isReadonlyArrayNonEmpty(problems)) {
						return yield* Effect.die(
							new Error(`${Arr.join(problems, "\n")}\nin ${Formatter.format(c)}`)
						)
					}
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "the clock's guard: a row's clock at its scope's key is its transaction's stamp there, else the write is refused with 23514 under __clocked or __clock_moved, a role's move by its privileges; a served Mark's stamps and guards probe Kid's head by its key and never scan it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: '\tif (installed.kind === "none") {\n',
				replacement: '\tif (installed.kind === "none" || byRelation.size > 0) {\n',
				why: "No relation of a clock holds a guard, as before it: a direct writer inserts a Mark below the head, at the head another call stamped or above it unstamped, and moves the stored one off its stamp, each committed where the guard refuses it."
			},
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original:
					'\t\tmapNonEmpty(fields, (f) => [fieldOf("NEW", f.column), fieldOf("OLD", f.column)] as const)\n',
				replacement:
					'\t\tmapNonEmpty(fields, (f) => [fieldOf("NEW", f.column), fieldOf("NEW", f.column)] as const)\n',
				why: "The move guard takes every UPDATE for one that leaves the clock where it was: the owner's move of the stored Mark off its stamp commits."
			},
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: '\t\t\t\t\t\t\t\t\t[binary("<>", col(grouping, lo), col(grouping, hi))]\n',
				replacement: "\t\t\t\t\t\t\t\t\t[lit.bool(false)]\n",
				why: "The guard reads no key of two instants: a Mark at its own stamp and one past it in one statement commits, the head set at the lesser."
			},
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original:
					'\t\t\t\t\t\t\t\t\t\t\tbinary("<>", col(upserted, stamperName), thisTransaction),\n',
				replacement: "\t\t\t\t\t\t\t\t\t\t\tlit.bool(false),\n",
				why: "The guard reads no head its transaction did not set: a Mark at the head another call stamped, which the guard kept as it stood, commits."
			},
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: '\t\t\t\t\t\tbinary("<>", col(head, at), excludedAt)\n',
				replacement: "\t\t\t\t\t\tlit.bool(false)\n",
				why: "A head its own transaction set is taken at any instant: a second statement's Mark one past its stamp meets the head unwritten and unreturned, and commits."
			},
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: '\t\t\t\t\t{ kind: "doSelectForNoKeyUpdate", where: [] },\n',
				replacement: '\t\t\t\t\t{ kind: "doSelect", where: [] },\n',
				why: "A clock's stamp reads its head without locking it: the served Mark sent between a direct transaction's stamp and its Mark waits on nothing, commits the instant the direct stamp returned, and the direct Mark at it is refused."
			}
		]
	})
