/**
 * The family writer under a swarm every lawful ChangeSet stores the reference's rows, every unlawful one is refused by a law it breaks, and every refusal when it compiles is one the oracle states.
 *
 * Its pre-conversion budget: runs 24, coverage cases 160 (test/pg/write/swarm/families.test.ts at d8eed1786).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { recorded, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { LayerError } from "#adapter/errors/execution.ts"
import { isCompileError } from "#compiler/core/errors.ts"
import { type LawId } from "#compiler/core/ids.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import { caseGen } from "#test/pg/write/swarm/case.ts"
import { changeSetOf, putsOf } from "#test/pg/write/swarm/changes.ts"
import {
	aims,
	refusalNote,
	type Situation,
	situations,
	stepShapes,
	storesExactly,
	recordedSwarmCases
} from "#test/pg/write/swarm/families.fixtures.ts"
import {
	expectStep,
	hostSchema,
	immediateKeysOf,
	justified,
	type Laws,
	nothingStored
} from "#test/pg/write/swarm/oracle.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { lawNamesOf, namesOf } from "#test/support/kernel/naming.ts"
import { oneFlight } from "#test/support/one-flight.ts"
import { buildSwarm } from "#test/support/pg/write/swarm/spec.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"
export const theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates =
	property.explore(steeredAtList(recorded(caseGen, recordedSwarmCases), aims), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ substrate }, c: Case<Situation>) =>
			({ spec, steps }) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const built = buildSwarm(spec)
						const declared = built.rename("Swarm")
						const done = yield* installFullWorld(declared, {}, [], {
							ambient: ordinarySession,
							label: "swarm"
						})
						const value = built.rename(done.schema)
						const names = namesOf(done)
						const lawNames = lawNamesOf(value)
						const laws: Laws = {
							of: (s) => lawNames.lawOf(s),
							primaryKey: (name) => lawNames.primaryKeyLaw({ name })
						}
						const host = hostSchema(spec, built, laws)
						const keys = immediateKeysOf(spec, done.installation)
						const world = fullWorld(value, {}, [])
						yield* Effect.gen(function* () {
							const db = yield* openServedDb(done, world.server.roles.app, {})
							const flight = yield* oneFlight(db.ctx, done.as(world.server))
							let state = nothingStored
							for (const [i, step] of steps.entries()) {
								const label = `step ${String(i)} (${step.kind}) of ${Formatter.format(spec)}`
								const { changes, facts, params, queryPuts, queried } = changeSetOf(
									spec,
									built,
									value,
									state,
									step
								)
								const expected = expectStep(spec, built, laws, host, state, step, queryPuts)
								for (const ownerWrite of queried) {
									const refusals = ownerWrite.refusals
									const stated = `${label}: an owner's write from a query beside an append to a counted family it owns, which the compile refuses naming one of ${Formatter.format(refusals)}`
									const fromQuery = yield* Effect.result(db.load({ queried: ownerWrite.changes }))
									if (Result.isSuccess(fromQuery)) {
										return assert.fail(`${stated}, compiled`)
									}
									const refused = fromQuery.failure
									if (refused instanceof LayerError) {
										return assert.fail(`${stated}, failed with ${refused._tag}: ${refused.message}`)
									}
									const error = refused.error
									const reason = isCompileError(error) ? error.reason : undefined
									assert.ok(
										reason?._tag === "QueriedOwnerAppend" &&
											Arr.some(
												refusals,
												(r) =>
													r.op === reason.op &&
													r.family.owner === reason.family.owner &&
													r.family.count === reason.family.count &&
													r.member === reason.member
											),
										`${stated}, refused with ${Formatter.format(error)}`
									)
									c.note("an owner's write from a query beside its family's append refused")
								}
								const loaded = yield* Effect.result(db.load({ step: changes }))
								if (Result.isFailure(loaded)) {
									const refused = loaded.failure
									if (refused instanceof LayerError) {
										return assert.fail(`${label} failed with ${refused._tag}: ${refused.message}`)
									}
									const error = refused.error
									if (!isCompileError(error)) {
										return assert.fail(
											`${label}: no served call can supply it: ${Formatter.format(error)}`
										)
									}
									const reason = error.reason
									if (reason._tag === "UnorderableStratum") {
										const cycle = reason.cycle
										for (const [k, at] of cycle.entries()) {
											const next = defined(cycle[(k + 1) % cycle.length], "the cycle's next write")
											assert.ok(
												justified(spec, keys, putsOf(spec, state, step), at, next),
												`${label}: refused with UnorderableStratum, whose order ${at.relation} ${at.op} before ${next.relation} ${next.op} no write of the stratum requires; the cycle: ${Formatter.format(cycle)}`
											)
										}
										c.note("a stratum no order keeps refused")
										return
									}
									if (expected.kind === "uncompiled") {
										const note = refusalNote(spec, expected, reason)
										if (Option.isNone(note)) {
											return assert.fail(
												`${label}: refused when it compiles, ${error.message}, a refusal none of the reference's causes states: ${Formatter.format(expected)}`
											)
										}
										c.note(note.value)
										return
									}
									return assert.fail(
										`${label}: refused when it compiles, ${error.message}, where the oracle expects ${expected.kind}`
									)
								}
								const served = memberCalls(flight.context, member(loaded.success, "step"))
								const applied = yield* Effect.result(
									flight.judged(label, writeAnswerOf(writeOnce(served)({ params, facts })), "any")
								)
								if (Result.isFailure(applied)) {
									return assert.fail(
										`${label} failed with ${applied.failure._tag}: ${applied.failure.message}`
									)
								}
								const outcome = applied.success
								switch (expected.kind) {
									case "uncompiled":
										return assert.fail(
											`${label}: ${outcome._tag}, where the reference finds it refused when it compiles: ${Formatter.format(expected)}`
										)
									case "refused": {
										assert.equal(
											outcome._tag,
											"refused",
											`${label}: the laws ${Formatter.format([...expected.laws])} are broken`
										)
										if (outcome._tag !== "refused") {
											return
										}
										const named = Arr.map(namedLaws(outcome.refused), (law): LawId =>
											names.reported(law)
										)
										const broken = (law: LawId) => expected.laws.has(law)
										assert.ok(
											outcome.refused.kind === "every"
												? Arr.every(named, broken)
												: Arr.some(named, broken),
											`${label}: refused by ${Formatter.format(named)} (${outcome.refused.kind}), where the laws broken are ${Formatter.format([...expected.laws])}`
										)
										yield* storesExactly(done, spec, built, state, `the refused ${label}`)
										c.note("an unlawful write refused by a law it breaks")
										if (step.kind === "insert" && step.conflict !== undefined) {
											c.note("two facts at one key refused by its key")
										}
										if (step.kind === "insert" && step.orphan !== undefined) {
											c.note("a member naming no owner refused by its family")
										}
										return
									}
									case "written": {
										assert.equal(outcome._tag, expected.changed ? "accepted" : "unchanged", label)
										yield* storesExactly(done, spec, built, expected.next, label)
										c.noteAll(stepShapes(spec, state, step, expected))
										state = expected.next
									}
								}
							}
						}).pipe(Effect.scoped)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "the reference writer (families/fill.ts writtenRows) and the law model (laws/model.ts) over the facts written"
		},
		budget: { floor: 6, steered: 160 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:1"
				),
				reason:
					"VALUEONE's run at 95b9ad11: a follow-up puts R3, the mutable owner of an ordered family whose generated R4 members copy R3's caller field (R4 immutable when found, open since a closed member copies only a closed owner's columns), stated twice, so its second put of R3 is a query member; the compile refuses it as a put from a query leaving R4's copy stale (StaleDerivedRead, cause query), checked before the immutable refill, where the reference stated the immutable R4 alone",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:r"
				),
				reason:
					"pantry's importWrite (1ce7c08f, drawn alone by the deleted test/pg/write/stratum-order): R2's rows name R1's rows whole and own R3's, every owner immutable, all in one stratum; one additions statement for R1's and R3's rows could land neither before nor after R2's insert, and the stratum was refused as UnorderableStratum",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:2"
				),
				reason:
					"pantry's importWrite with its nesting (f6f1afbf, drawn alone by the deleted test/pg/write/stratum-order): R0's insert nests its ordered R4 members beside the stratum whose rows land on both sides of R2's insert, so the family planner plans it, every relation mutable; then a delete of everything, R2's rows before the R1 rows they name",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:3"
				),
				reason:
					"two counted families on a cycle, each a member of the other's owner and each copying its owner's caller field, both rows inserted by their slots: each additions statement read the other's rows from the table, so each followed the other and the stratum was refused as UnorderableStratum, where the slots hold every value copied",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:4"
				),
				reason:
					"TEST_SEED=2029266199's case 2: a cycle of families, a counted family whose members copy their owner's caller field and a sequence of its owners nested under them, inserted with no rows: its additions read the copied owners' rows after the statement that nests them, which follows theirs by its owner axis, so the stratum was refused as UnorderableStratum",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:5"
				),
				reason:
					"unit/write/fill-order's TEST_SEED=2002821052, case 38, written: a counted family whose members copy their owner's generated g and a sequence of its owners nested under them, one member's owner nested under that member: its additions read g from the table after the statement that nests the owners, which follows theirs by its owner axis, so the stratum was refused as UnorderableStratum, where the nested rows hold the v that g is generated from",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:6"
				),
				reason:
					"TEST_SEED=881675980's case 2, its shape alone: two counted families on a cycle, R0's summing its R1 members' copy of R0's caller field, each relation inserted by its slot: R1's slot, an owner's, carried every drawn and accumulated column of R1 at its start, its copy among them, which the fresh owner's fill read as given, so R0's end was written at the sum of starts and its fold's foreign key refused a lawful write",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:7"
				),
				reason:
					"TEST_SEED=1608381433's case 10: an ordered member's put beside an append to the counted family it owns, whose count its stored members copy, the owner axis deferred since the put re-places the owner; the planner on the host refused it, its members' copies left stale",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.1.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.1.0.2.1.3"
				),
				reason:
					"1bf3dbb: a counted family's or end, its owner inserted beside its members, one member per fact",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:8"
				),
				reason:
					"e9227af: the owners with one member contained in their members, on a cycle with the counted family's owner axis, and an owner's check over its count",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:9"
				),
				reason:
					"8310ede: an ordered member deleted, a counted member inserted and their counts, beside a pure set both read gaining a value, in one stratum",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:a"
				),
				reason:
					"75fed88: a cycle of families, R1 owning an ordered family of R0 and R0 a counted family of R1, written by one nested insert",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:b"
				),
				reason:
					"an ordered member's delete re-places the next, which owns a counted member copying its index along an owner axis",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:s"
				),
				reason:
					"72f7d03: an owner fact stated twice at its key with another v and the same nested member",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:c"
				),
				reason:
					"refill: an owner's put changing the v its counted members copy, which their fold steps, beside two more members inserted under it",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:d"
				),
				reason:
					"found: a counted member inserted beside a pure set its relation reads trading one value for another, refused as unorderable through an update in place that changes no value the key reads",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:e"
				),
				reason:
					"found: a counted member that owns a sequence appended to a stored owner's group, on a cycle of families, dies binding its edit",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:f"
				),
				reason:
					"found: a put from a query into a relation with a generated field dies compiling its insert",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:g"
				),
				reason:
					"found: a put of an ordered member whose g its owner's last copy reads, read again by a tree's last copy, beside a referrer's put: once refused as a refill cycle naming the referrer's put as its write, then refilled on the host from a read, now refused when it compiles as a refill of the tree's values",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:h"
				),
				reason:
					"found: a counted family's sum fold stepping its member's copy along an ordered family's owner axis, once refused as unfillable where the reference admits it, written and refilled after the ordered owner's put; then, at af095ed4, refused when it compiles as BorrowRefused (statement 2, R2, world unbound), R0's statement drawing the ordered family again from an arm of no rows, R0's updated rows holding none of its inputs, and recounting R2 from it",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:t"
				),
				reason:
					"found: a first counted member inserted under a stored owner whose members copy the owner's generated field dies encoding the edit",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:u"
				),
				reason:
					"found: an immutable counted member that owns a counted family, inserted beside its own members, once inserted at its empty family's count and max end, which its members' owner axis refuses",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:i"
				),
				reason:
					"found: a mutable owner's counted members, immutable, owning it back in a counted family with a sum fold, all inserted in one stratum, once refused for the immutable owner's empty count",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:j"
				),
				reason:
					"found: a counted member's members inserted beside it, named before it, their owner axis immediate, once appended by a statement that ran before their owner's, as the relations' names ordered them",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:k"
				),
				reason:
					"found: a put of a stored ordered member that owns a counted family, beside a member appended to it, once written with the put fact's count at its start over the stored one by the family planner",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:l"
				),
				reason:
					"a put of an owner whose v two owner axes carry, into an ordered family's members' copies and on into a counted family's members' copies, which its sum fold steps: the refill reaches the fold through the middle relation's rows, which the stratum neither puts nor deletes, and rides in the call's one flight",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:m"
				),
				reason:
					"a put of an owner whose ordered members copy its v along the owner axis and that copy along their predecessor axis, beside a delete of one of those members: the members' removals statement draws the delete's re-placements and the put's refill together in the call's one flight",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:n"
				),
				reason:
					"a put of an owner whose counted members copy its v, which their sum fold steps, beside a member appended under it, whose recount the stored members' copies of the count take: one member relation refilled from the owner's put and recounted by the append, both in the call's one flight",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:o"
				),
				reason:
					"found failing alike at 9059cfc2 and every pin after it, shrunk with no budget: R6's rows, nested under R3's insert in an ordered family, append to the counted families of R5, an immutable owner whose further facts the ChangeSet wrote one member per fact, each from a query; the served compile refused such an owner's write only beside a member write of its own, so R5's rows went in at their counts' starts and R6's foreign key into R5's n6 refused the lawful insert",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:v"
				),
				reason:
					"KEYEDWRITE's red (TEST_SEED=3927981720, the rotating stream, case 8), reduced by hand to the two relations it needs, since a shrink with no budget drifted to another failure: R1's counted members copy R0's generated g (g = v) along its owner axis and sum the copy into R0's end; a put of R0's v alone changes g, which the put's cascade carries into the copy, and the refill ahead of it drew the members' running sums from the stored g, so the cascade's row broke the fold's CHECK",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:p"
				),
				reason:
					"TEST_SEED=2978792241's rotating case 13 at grizzle 4f7ecea5: R0, its own tree, owns a counted family of R2, and R2 is also a member of R4's counted n6; two R0 rows are inserted and a delete of everything by field equality names R0 alone, since R4 holds no row. The compile refuses it as UnsupportedOperation, R2's rows nested under R0 being members of a family whose owner R4 the stratum does not delete, as the README states; the oracle expected it written",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:q"
				),
				reason:
					"FRESHDRAW's rotating-stream case at grizzle 4083315c3: R1 owns the counted n0 of R2, R2 the counted n1 and the ordered n3 of R0, and R0 the ordered n2 of R1, so the owner keys run around R1, R0 and R2, n0's deferred (R1 is re-placed by a put) and n1's and n2's immediate; a follow-up puts R1's row 7 and nests two new R2 rows under it. Its additions insert R1's row again with its n0 members riding it, R2's rows at their copies of its count, which no reference from R0 reads; the compile ordered every rider's rows as appended, put R1's additions before R0's along R0's key into R2 and after them along R1's key into R0, and refused the stratum as UnorderableStratum, where R2's additions, then R0's, then R1's keep every immediate key",
				since: "2026-11-19"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.0.0.0.1.1.1.0.0.1.1.1.0.1.1.0.0.1.0.1.1.1.1.1.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.3.1.0.1.0.0.0.1.1.0.0.1.2.0.0.0.2.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.1.1.0.3.3.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"CO-PG's case at grizzle 9653f3d5c: R1 owns counted, ordered and counted families of R2 and the owner-into-members law of the first, and a plain insert of one R1 row with no member is refused at COMMIT by that law's deferred foreign key, so the shell sends the diagnosis flight (adapter/apply/run.ts unmatchedWitness) and the call takes two round trips, which the one-flight judge refused as `round trips on the wire 2 !== 1` until it admitted a diagnosis after a refusal at COMMIT by a deferred foreign key. Since a write sets the deferrable keys its rows touch IMMEDIATE before its COMMIT (engine runtime/write/flight.ts WriteImmediate), the key refuses it at that SET CONSTRAINTS instead, its COMMIT answered with no error, which the judge read as no deferred refusal, `round trips on the wire 2 !== 1` again at grizzle 01719b22, until it read a refusal at the SET CONSTRAINTS IMMEDIATE as a deferred check's too (test/support/wire-tap.ts flightRefusal)",
				since: "2026-11-23"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.0.0.0.1.0.3.0.3.1.1.0.0.0.0.0.0.0.1.1.1.1.1.1.1.1.0.0.0.0.0.0.1.0.0.1.0.0.1.3.0.0.0.1.0.3.0.1.0.3.4.1.0.2.1.1.0.0.0.0.0.1.1.1.0.0.0.0.1.1.0.1.3.4.0.4.0.1.0.1.1.1.2.0.0.0.3.0.1.0.2.0.0.0.2.0.0.2.0.0.0.1.0.0.0.0.0.0.1.1.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.1.0.0.0"
				),
				reason:
					"the census's swarm/families red at grizzle f571698f: R3 owns the ordered n0 of R4 and the counted n1 of R2, whose members copy n0 along their owner axis, both mutable; a follow-up puts R3's stored row 3, its n0 group of one member, and inserts the first R2 member of its n1 group. The put's slot carries R3's counts and ends at their starts for its insert half, so the host filled its row as a fresh owner's and drew the n1 group with it, the member's copy at n0's start 0, which the additions statement took as the group holding no stored member, the owner stored: refused by R2(world, o1, c0) in R3(world, id, n0), where the reference writer stores the copy at the stored count 1",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.i.0.1.1.0.3.0.1.1.3.1.0.0.0.0.0.0.3.3.0.0.1.0.1.0.1.1.0.1.1.0.1.0.1.3.1.0.1.1.6.3.1.0.0.3.0.0.0.0.0.0.0.1.3.1.0.0.1.0.0.1.0.1.0.4.6.0.3.0.1.1.4.3.1.0.1.1.0.1.0.0.0.l.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.o.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.q.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.3.1.0.0.2.0.0.0.2.0.0.l.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.q.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.k.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.3.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.1.0.1.0.0.1.1.1.0.0.1.0.1.0.1.0.1.0.1.0.0.0.1.0.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.1.0.0.0.1.0.0.0.0.0"
				),
				reason:
					"SWARM-PUT-CHECK's rotating-stream case at grizzle 9a880b9b (seed 0xe09d7196, case 36): R3 owns the counted f0 and the ordered f1 of R4 and the counted f2 of R5, all mutable, under a row check over f0's count and its v (count < 3 or v >= 0); a follow-up puts R3's stored row 78, v from 0 to -1, and deletes 78's f1 member 79, which drops 78's f0 count from 3 to 2. The put's own UPDATE wrote v -1 beside the stored count 3, a row the stratum never leaves, and the row check refused it there, where the reference stores (count 2, v -1); the put's payload is now written by the additions statement that recounts R3, once, with its final counts",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.h.0.1.1.0.0.0.0.1.0.1.0.1.1.3.0.1.1.1.2.0.1.1.1.1.0.0.0.3.0.1.3.1.1.3.1.0.1.3.0.1.1.1.0.0.0.0.0.0.2.1.0.1.2.0.0.0.0.1.0.0.3.7.1.0.0.1.0.0.0.0.0.2.1.0.2.0.0.0.0.0.1.0.0.4.3.0.0.2.0.0.0.0.1.0.0.3.0.1.0.0.0.0.0.4.0.0.0.0.1.0.4.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.1"
				),
				reason:
					"SWARM-QUERIED-REFILL's rotating-stream case at grizzle 8191e2f5 (seed 0x9f144089, case 619): R0 owns the ordered family 1 of R1 and the counted family 2 of R4, whose members copy R0's v into c6, and R1 owns the counted family 0 of R4, whose members copy R1's index and copies; a follow-up puts R0's row 1 twice, so its second put is a query member, and appends an R1 row, which re-places R1's rows. Family 0's refill rewrites R4's rows, which the query put's cascade into c6 reaches, so the compile refuses the step as StaleDerivedRead, cause queryCascade naming R4 (write/frontend/refill.ts queriedWay), where the oracle counted a query put only where it left a value stale and expected the step refused by family 0's owner-into-members law",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.0.0.0.1.0.1.3.1.1.1.1.0.1.0.1.0.0.3.1.0.1.0.1.1.1.0.0.0.3.0.0.1.0.1.1.1.0.1.7.3.0.1.0.0.6.1.0.1.0.1.0.6.1.0.1.0.2.1.1.0.0.1.0.0.6.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.3.0.0.0.0.0.1.0.0.2.0.0.8.0.0.0.0.0.0.0.0.2.0.0.3.0.0.0.5.0.0.0.0.0.0.0.0.0.1.0.0"
				),
				reason:
					"SWARM-UNDRAWN-WAY's case, drawn by lane S-WRITE's search at grizzle ad0c93ab: R6 owns the ordered family 0 of R8, and R8 the counted family 1 of R2, whose members copy R8's index in family 0 along their owner axis (c1), every relation mutable; after a first insert, a delete of everything by its rows deletes R8's and R2's rows in one stratum. R8's delete re-places its family 0 rows and redraws their index, which R2's copy reads, a way its removals statement refills on R2's rows, which the stratum deletes too, so the compile refuses the step as StaleDerivedRead, cause rewritten naming R2 (write/frontend/refill.ts), where the reference found the edit's copy refilled and expected the delete written",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.0.0.0.0.1.1.1.1.0.0.1.1.1.0.0.0.1.0.1.0.0.1.0.1.0.1.0.0.3.0.0.1.0.0.0.0.0.1.e.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.1.1.f.0.1.1.0.0.1.1.1.0.0.0.1.0.0.0.0.1.1.1.0.0.0.1.0.9.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.6.3.2.4.0.2.5.1.0.1.1.0.2.0.0.9.0.0.0.0.0.0.0.0.0.3.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.7.0.0.0.0.0.0.0.8.0.0.0.0.0.0.0.0.2.0.0.6.0.0.0.0.0.0.3.0.0.0.3.0.0.0.4.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.2.0.2.0.0.0.1.0.1.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.1.0.1.0.1.0.0.1.0.1.0.1.0.0.0.1.0.1.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"SWARM-SELECTED-CONTAINMENT's rotating-stream case at grizzle 572fa732 (seed 0x10635e0b, case 83): every relation immutable, the law contained(on(select(R15, c5 > 0), world, \"v\"), on(P1, world, \"x\")), a selected side that compares, joined within the unit over the world, which grizzle's rule judge holds at COMMIT (laws/model/plan.ts containmentDischarge); the insert's later stratum adds P1's row at x 0 the first stratum's R15 rows name, so the write commits, where the host model, reading no source selection, expected the containment's immediate foreign key to refuse the first statement",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.r.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.1.3.3.1.1.0.0.0.0.0.0.0.1.2.1.3.0.1.3.3.0.1.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"SWARM-SLOT-HEADING, drawn by lane S-WRITE's fuzz round against DELETE-COMPARE-HEADING before it landed: R0 owns the counted family 0 of R1 beside a plain set R0 is held into; after a first insert and a follow-up inserting an R1 member, a delete of everything by its rows reads R0's delete slot in two statements of the program. Once a deletion's sources are conformed to its unrefined read heading (write/insert/statement.ts readHeading), the whole path declared the slot's InputSet at that heading where its other reader declares the slot's own, and the compile died on the internal error that every statement that reads member slot slot:0:delete:none:P0 declares its heading alike (write/program/slot-carriers.ts); the InputSet now takes its slot's heading (write/frontend/dag.ts GlueBuilder inputSet) and its reader conforms it",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.0.0.0.1.1.1.0.0.1.3.1.1.0.1.1.0.0.1.3.1.1.0.0.0.1.0.0.0.3.0.0.1.0.1.3.0.0.1.0.1.0.7.1.1.0.2.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.a.0.0.0.0.3.0.3.0.0.3.1.1.0.1.0.0.1.0.0.4.0.0.0.0.0.0.0.0.1.0.1.0.1.0.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.5.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.1.0.0.0.0.0.0.0"
				),
				reason:
					"R0 owns the tree n1, R1 in the counted n0, n2 and n4 and the ordered n3 of R0; R1 copies R0's end along n3 (c2), R0 copies its last n3 member's c2 (c4), and each tree node copies its parent's c4 (c7). A follow-up puts R1, which changes R0's c4, so the tree n1 is refilled; its refill redraws each node's end, the interval its last axis carries from its last child (analysis/theory/refill.ts madeBy), which R1's c2 copies and n3's last copy reads, so n3 is refilled, whose c4 the tree reads again: the compile refuses the step as StaleDerivedRead, cause cycle, where the reference's refill of a tree changed no end and stated the cause tree (R3-DB's run, 2026-12-10)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/write/swarm/families.test.ts#theFamilyWriterUnderASwarmEveryLawfulChangeSetStoresTheReferencesRowsEveryUnlawfulOneIsRefusedByALawItBreaksAndEveryRefusalWhenItCompilesIsOneTheOracleStates:-:0.g.2.1.3.3.3.0.3.3.3.2.3.1.1.2.3.0.1.2.1.0.2.2.3.2.0.3.3.2.1.1.1.3.3.1.0.2.2.1.2.0.1.0.1.1.1.1.1.0.0.1.3.5.1.1.1.0.1.0.1.2.1.0.1.2.0.0.1.1.1.0.3.0.0.0.0.1.1.8.5.0.1.0.4.3.1.4.3.0.4.2.5.0.0.0.1.2.13.2.2.4.5.1.4.2.3.4.4.2.3.5.4.0.3.4.0.1.1.0.4.4.1.2.2.3.1.5.0.5.2.2.4.1.3.5.3.4.p.1.0.1.0.3.2.1.3.3.0.3.0.1.0.4.0.4.0.2.0.1.2.2.2.5.1.3.2.2.3.0.5.2.3.3.5.1.0.5.0.0.2.0.1.3.1.3.4.0.2.1.2.4.1.1.3.0.3.2.4.2.1.2.1.2.1.2.0.4.3.0.1l.4.3.4.2.5.2.3.0.4.1.0.1.0.5.0.3.3.5.0.3.4.2.2.0.3.2.2.0.1.3.4.5.3.0.0.1.5.1.0.0.3.2.5.1.1.1.5.4.0.2.4.4.3.0.5.5.2.1.h.7.f.2.k.8.3.m.c.i.1.9.d.k.c.2.6.3.7.c.b.e.a.d.5.6.5.j.c.k.c.o.3.0.b.n.n.5.0.0.1.0.0.1.0.0.0.0.1.1.1.0.1.0.1.10.1.0.1.0.0.0.f.2.a.z.1.0.0.0.0.1.0.8.0.2.5.1.0.1.5.0.1.1.1.0.0.1.c.1.1.0.1.0.g.2.14.r.2.0.1.1.1.1.1.0.2.0.1"
				),
				reason:
					"R1 owns the counted f0 of R0 (fold sum) and the ordered f1 of R3, and R1's rows name R0's rows whole (into member rows), an immediate key from R1 into R0. A follow-up puts R1's stored row 79 beside an insert of a new f0 member of it, a removal and a move of f1 members: R0's family additions inserts its rows and recounts R1 in one statement (schedule.ts FamilyAdditions), after R1's put, whose rows it recounts, and before it along the key, so the compile refuses the stratum as UnorderableStratum, the cycle R0 insert, R1 put, where the oracle stated no order of an owner's put before its member's insertion.",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "test/support/families/fill.ts",
				original: '\t\t\t\t\t\t...(f.kind === "tree" ? ["end"] : []),\n',
				replacement: "",
				why: "The reference's refill of a tree changes no node's end, which the tree's last axis carries and its refill redraws: the kept follow-up's refill of the tree n1 reaches n3 through R1's copy of R0's end no more, so the reference finds no cycle and states the cause tree where the compile refuses the step for the cycle n1, n3, n1."
			},
			{
				file: "packages/engine/src/write/family/statements.ts",
				original:
					'\t\tchecks: [{ object: uniques.arbiter, pairs: "statement" }, ...uniques.checks]\n',
				replacement: '\t\tchecks: [{ object: uniques.arbiter, pairs: "statement" }]\n',
				why: "A family addition probes its member's primary key alone while its result still names every unique object unseen (InsertResult `unseen`): a lone append of a member a stored member occupies at its member key meets PostgreSQL's 23505 there, an UnseenOccupant with no concurrent transaction, where the write is refused by that key."
			},
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original:
					'runFramed(session, deadline, { ...frame, immediate: nothingImmediate, end: "ROLLBACK" }, [',
				replacement: "runFramed(session, deadline, frame, [",
				why: "The diagnosis of a refusal at COMMIT ends as the write's own flight does, with COMMIT, where it ends ROLLBACK: an unlawful write a deferred foreign key refuses at COMMIT, such as an owner the owner-into-members law leaves with no member, sends a second flight that tries to commit the write's statements again, which the one-flight judge refuses as a diagnosis not ending ROLLBACK, if the shell has not already died on the COMMIT the diagnosis met."
			},
			{
				file: "test/support/wire-tap.ts",
				original:
					'\t\t\t\t\t(words[0] === "SET" && words[1] === "CONSTRAINTS" && words.at(-1) === "IMMEDIATE")\n',
				replacement: "\t\t\t\t\tfalse\n",
				why: "The judge reads a refusal at the SET CONSTRAINTS IMMEDIATE before a write's COMMIT, where PostgreSQL runs the deferred checks of the keys the write's rows touch (adapter/wire/batch.ts Immediate), as its own statement's, where it is a deferred key's: an owner the owner-into-members law leaves with no member is refused there and diagnosed in a second flight, which the judge refuses as `round trips on the wire 2 !== 1`."
			},
			{
				file: "packages/engine/src/runtime/write/bind.ts",
				original: "\t\t\t\t\tif (!puts.has(slot)) {\n",
				replacement: "\t\t\t\t\tif (true) {\n",
				why: "The host offers the members of a put's groups to their families' additions statements, as an inserted owner's, where the put's row may be a stored one whose counts and ends the fill never read: the kept follow-up putting R3's stored row 3 beside the first member of its counted n1 group, whose members copy its ordered n0, is refused by R2(world, o1, c0) in R3(world, id, n0), the member's copy drawn at n0's start 0 where the stored count is 1."
			},
			{
				file: "test/pg/write/swarm/oracle.ts",
				original: '\t\t\t(c) => c.changed.by === "put" && fromQuery(c.origin)\n',
				replacement: "\t\t\t() => false\n",
				why: "The oracle counts a put the ChangeSet states from a query only where it leaves a value stale, never where its change cascades into rows a refill rewrites: the kept SWARM-QUERIED-REFILL follow-up, a query put of R0 whose cascade into R4's c6 reaches the rows family 0's refill rewrites, is refused when it compiles as StaleDerivedRead (cause queryCascade), where the oracle expects it refused by family 0's owner-into-members law."
			},
			{
				file: "packages/engine/src/write/frontend/refill.ts",
				original: '\t\t\t\t\t{ kind: "queryCascade", relation: member.name }\n',
				replacement: '\t\t\t\t\t{ kind: "query" }\n',
				why: "A put from a query whose cascade reaches rows a refill rewrites is refused with the cause of one that leaves a value stale, whose sentence names the refilled family's reader as the value reading the cascaded column, which it need not read: the kept SWARM-QUERIED-REFILL follow-up, a query put of R0 whose cascade into R4's c6 reaches the R4 rows family 0's refill rewrites, leaves no value stale, and its refusal names R4.c4, a copy of R1's index."
			},
			{
				file: "packages/engine/src/write/frontend/refill.ts",
				original: '\t\tif (way.root.kind !== "put" && removed.has(member)) {\n',
				replacement: "\t\tif (false) {\n",
				why: "Grizzle refills a member's rows only where its stratum neither puts nor deletes them: the kept SWARM-UNDRAWN-WAY delete of everything, whose delete of R8 redraws the index R2's members copy in rows the same stratum deletes, compiles, where the reference refuses it as a way no statement of its stratum draws (fill.ts ReferenceCause, rewritten)."
			},
			{
				file: "test/support/laws/model.ts",
				original: '\treturn judgeHolds(source, target) ? "judge" : "native"\n',
				replacement: '\treturn "native"\n',
				why: "The host model holds a containment with a selected side that compares, local at a unit over immutable relations, by its foreign key, where grizzle's rule judge holds it at COMMIT (containmentDischarge's last rung): the kept SWARM-SELECTED-CONTAINMENT insert, whose later stratum adds the P1 row its first stratum's selected R15 rows name, is expected refused at its first statement and commits."
			},
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					"\t\t\t\treturn glue.union([glue.inputSet(reads.slot, relation), ...reads.roots], heading)\n",
				replacement:
					"\t\t\t\treturn glue.union([glue.inputSet({ slot: reads.slot.slot, heading }, relation), ...reads.roots], heading)\n",
				why: "A described deletion's slot is declared at the heading its reader takes, the deletion's unrefined, where every other statement that reads the slot declares the slot's own: the kept SWARM-SLOT-HEADING delete of everything by its rows dies on the internal error that every statement that reads member slot slot:0:delete:none:P0 declares its heading alike."
			},
			{
				file: "test/pg/write/swarm/oracle.ts",
				original: '\t\t\t\t(a.op === "put" || a.op === "delete") &&\n',
				replacement: "\t\t\t\tfalse &&\n",
				why: "The oracle states no order of an owner's put or deletion before its member's insertion, whose family additions recount the owner in the same statement, after the put whose rows they read (schedule.ts orderFamilyWrite): the kept follow-up putting R1's stored row 79 beside an insert of its f0 member, R1's rows naming R0's whole, is refused as UnorderableStratum with the cycle R0 insert, R1 put, an order the oracle finds no write requires."
			}
		]
	})
