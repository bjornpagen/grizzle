import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec } from "effect"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import {
	addedOf,
	type CallFacts,
	judgeRefused,
	type Laws,
	ownerMutability,
	physicalRows,
	reinsertCases,
	sameWritten,
	type Situation,
	situationOf,
	situations,
	storesExactly,
	targetOf,
	type VerdictLabel,
	verdictLabel
} from "#test/pg/write/reinsert/reinsert.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { applyAnswerOf } from "#test/support/apply-answer.ts"
import { bounded } from "#test/support/deadline.ts"
import { againVerdict, differed, unitDelete, unitRelations } from "#test/support/families/again.ts"
import {
	buildFill,
	insertedRelations,
	instanceFacts,
	type InstanceRow,
	relationName,
	rootEntries,
	treeOn,
	uuidOfRow,
	worldEntry
} from "#test/support/families/fill.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { lawNamesOf, namesOf } from "#test/support/kernel/naming.ts"
import { oneFlight } from "#test/support/one-flight.ts"
import { applicationOf, member, openServedDb } from "#test/support/served-db.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * A stored instance inserted again answers unchanged where every stated row is stored as stated, accepted where it adds rows, and invariant-rejected on the key of a stated row that differs, witnessed by that row's key.
 */
export const aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey =
	property.explore(steered(reinsertCases), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ substrate }, c: Case<Situation>) =>
			({ spec, rows, again }) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const built = buildFill(spec)
						const declared = built.rename("Again")
						const done = yield* installFullWorld(declared, {}, [], {
							ambient: ordinarySession,
							label: "again"
						})
						const value = built.rename(done.schema)
						const world = fullWorld(value, {}, [])
						const names = namesOf(done)
						const lawNames = lawNamesOf(value)
						const laws: Laws = {
							reported: names.reported,
							primaryKey: (r: number) => lawNames.primaryKeyLaw({ name: relationName(r) }),
							family: (f: number) =>
								lawNames.lawOf(defined(built.families[f], "a family's statement"))
						}
						const relationAtName = (r: number) =>
							defined(built.relations[relationName(r)], "a relation value")
						const insert = Arr.reduce(insertedRelations(spec), ChangeSet.empty(value), (cs, r) =>
							cs.insert(relationAtName(r), [])
						)
						/** An instance's facts under each relation the insert writes, every one twice where `twice` says. */
						const factsOf = (instance: ReadonlyArray<InstanceRow>, twice: boolean): CallFacts => {
							const facts = instanceFacts(spec, instance)
							return {
								insert: Rec.fromEntries(
									Arr.map(
										insertedRelations(spec),
										(r): readonly [string, ReadonlyArray<unknown>] => {
											const stated = facts.get(r) ?? []
											return [relationName(r), twice ? [...stated, ...stated] : stated]
										}
									)
								)
							}
						}
						/** A replace: each unit relation deleted whole, then every relation a caller writes inserted, one stratum. */
						const units = unitRelations(spec)
						const replace = Arr.reduce(
							insertedRelations(spec),
							Arr.reduce(units, ChangeSet.empty(value), (cs, r) =>
								cs.delete(relationAtName(r), [])
							),
							(cs, r) => cs.insert(relationAtName(r), [])
						)
						/**
						 * The facts a delete of unit rows `ids` names, by relation: a tree's root, its world and root fields,
						 * and any other unit's written fields, its world, its `id` and `v`, since a unit is no family's member,
						 * never the members its insert nests at a sequence's count field.
						 */
						const unitFacts = (
							stored: ReadonlyArray<InstanceRow>,
							ids: ReadonlyArray<number>
						): Readonly<Record<string, ReadonlyArray<unknown>>> =>
							Rec.fromEntries(
								Arr.map(units, (r): readonly [string, ReadonlyArray<unknown>] => [
									relationName(r),
									Arr.map(
										Arr.filter(stored, (x) => x.relation === r && ids.includes(x.id)),
										(x: InstanceRow): unknown =>
											Option.match(Option.fromUndefinedOr(treeOn(spec, r)), {
												onSome: (f) => Rec.fromEntries(rootEntries(f, x.id)),
												onNone: () =>
													Rec.fromEntries([
														worldEntry,
														["id", uuidOfRow(x.id)] as const,
														["v", x.v] as const
													])
											})
									)
								])
							)
						yield* Effect.gen(function* () {
							const db = yield* openServedDb(done, world.server.roles.app, {})
							const flight = yield* oneFlight(db.ctx, done.as(world.server))
							const loaded = yield* db.load(
								Arr.isReadonlyArrayNonEmpty(units) ? { insert, replace } : { insert }
							)
							/** A call of the member `name`, which the load holds: a replace only where the schema has units. */
							const calledWith = (name: "insert" | "replace") => (callFacts: CallFacts) =>
								applicationOf(
									flight.context,
									member(loaded, name)
								)({ params: {}, facts: callFacts }).pipe(applyAnswerOf)
							const applied = calledWith("insert")
							const replaced = calledWith("replace")
							const first = yield* flight.judged(
								"the first insert",
								applied(factsOf(rows, false)),
								"any"
							)
							assert.equal(
								first._tag,
								rows.length === 0 ? "unchanged" : "accepted",
								`the first insert of ${Formatter.format(spec)}`
							)
							yield* storesExactly(done, spec, built.relations, rows, "the first insert")
							let stored = rows
							for (const [i, step] of again.entries()) {
								const label = `insert again ${String(i)} of ${Formatter.format(spec)}`
								const restated = Arr.reduce(step.differences, stored, (at, d) =>
									differed(spec, at, d)
								)
								const deleted = unitDelete(spec, stored, step.units)
								const verdict = againVerdict(spec, deleted.left, restated)
								const identical =
									Arr.isReadonlyArrayNonEmpty(step.units) &&
									verdict.kind === "written" &&
									sameWritten(spec, stored, verdict.rows)
								const physicalBefore = identical ? yield* physicalRows(done, spec) : []
								/**
								 * A new counted member joining a stored closed owner's group that holds stored members, its
								 * owner stated again, is drawn past them, and the member's own statement refuses it, its probe's
								 * refusal, in the call's one flight, never a deferred key at the transaction's end; one joining a
								 * stored closed owner's group of no member meets the owner's count, which no write changes, and
								 * is refused by the family's count when the write commits (write/family/additions.ts joinedArms;
								 * docs/schema.md "Families").
								 */
								const refusedBy =
									verdict.kind === "refused" && Arr.some(verdict.joined, (j) => j.occupied)
										? "statement"
										: "any"
								const outcome = yield* flight.judged(
									label,
									Arr.isReadonlyArrayNonEmpty(step.units)
										? replaced({
												...factsOf(restated, step.twice),
												delete: unitFacts(stored, deleted.units)
											})
										: applied(factsOf(restated, step.twice)),
									refusedBy
								)
								if (verdict.kind === "refused") {
									judgeRefused(label, spec, restated, outcome, verdict, laws)
									yield* storesExactly(done, spec, built.relations, stored, `the refused ${label}`)
								} else {
									const changed = Arr.isReadonlyArrayNonEmpty(step.units)
										? !sameWritten(spec, stored, verdict.rows)
										: Arr.isReadonlyArrayNonEmpty(verdict.added)
									assert.equal(
										outcome._tag,
										changed ? "accepted" : "unchanged",
										`${label}: every stated row is stored as stated, adding ${Formatter.format(Arr.map(verdict.added, (x) => x.id))}${Arr.isReadonlyArrayNonEmpty(step.units) ? ` after deleting the units ${Formatter.format(deleted.units)} whole` : ""}, so it is not ${Formatter.format(outcome)}`
									)
									if (identical) {
										const physicalAfter = yield* physicalRows(done, spec)
										unorderedEqual(
											physicalAfter,
											physicalBefore,
											`${label}: an identical replace writes no row, every row's ctid and xmin kept (docs/schema.md "Families", replace)`
										)
									}
									if (outcome._tag === "accepted" && !Arr.isReadonlyArrayNonEmpty(step.units)) {
										for (const [r] of spec.relations.entries()) {
											const counted = addedOf(outcome, relationName(r))
											assert.equal(
												counted?.added ?? 0n,
												BigInt(Arr.filter(verdict.added, (x) => x.relation === r).length),
												`${label}: ${relationName(r)}'s added rows`
											)
											assert.equal(
												counted?.deleted ?? 0n,
												0n,
												`${label}: an insert deletes nothing`
											)
										}
									}
									yield* storesExactly(done, spec, built.relations, verdict.rows, label)
								}
								const v: VerdictLabel =
									verdict.kind === "written" && Arr.isReadonlyArrayNonEmpty(step.units)
										? sameWritten(spec, stored, verdict.rows)
											? "unchanged"
											: "accepted"
										: verdictLabel(verdict)
								const [only, ...more] = step.differences
								if (Arr.isReadonlyArrayNonEmpty(step.units)) {
									c.note(
										only === undefined
											? `a replace of the same units: ${v}`
											: only.kind === "removed" && deleted.units.includes(only.id)
												? `a replace dropping a unit: ${v}`
												: `a replace with a difference: ${v}`
									)
								} else if (only === undefined) {
									c.note(
										step.twice
											? `the same instance stated twice in one call: ${v}`
											: `the same instance again: ${v}`
									)
								} else if (Arr.isReadonlyArrayNonEmpty(more)) {
									c.note("two differences in one insert")
								} else {
									c.note(
										situationOf(
											targetOf(spec, stored, only),
											v,
											ownerMutability(spec, stored, only)
										)
									)
								}
								stored = verdict.kind === "written" ? verdict.rows : stored
							}
						}).pipe(Effect.scoped)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the README's set rule over relations as sets of facts (test/support/families/again.ts againVerdict), every drawn value the reference writer's (test/support/families/fill.ts writtenRows)"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:8.0.0.0.1.1.0.0.0.3.0.0.1.0.0.3.0.1.0.1.0.1.0.0.0.1.0.1.0.0.0.0.0.0.0.0.1.0.1.1.1.0"
				),
				reason:
					"a counted member of a closed owner renamed: R1 a member of three counted families of the closed R0, member 2 stored at slot 0 of owner 1's groups, inserted again as member 3 beside owner 1 restated, which the host draws at slot 0 with the stored count. The oracle accepted it, adding member 3, where the README refuses a member joining a stored closed owner's family on the family's rule alone, witnessed by the member's key; the slot key refused it with no witness, the host's facts naming no drawn slot. At grizzle 01719b22 it is refused, witnessed by member 3's key, but by the deferred foreign key __r_1_fk_o_0_predecessor_n_0_index_n_0 at the SET CONSTRAINTS IMMEDIATE before COMMIT, and diagnosed in a second flight, where member 3's own statement refuses it in the call's one flight, which the one-flight judge asserts (test/support/one-flight.ts RefusedBy `statement`): write/family/additions.ts draws member 3 past stored member 2 at the closed owner's kept count, and nothing in its statement refused a member joining a group that holds stored members. Its inserts' gate now refuses it there, ranked with its probe's arms, on the first such family's law, witnessed by member 3's key (additions.ts joinedArms), in the one flight",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:0.0.0.1.1.1.0.0.0.0.0.0.3.3.1.0.2.2.1.0.3.1.1.0.1.0.0.1.0.2.0.0.3.0.0.0.2.0.1.0.0.0.2.0.0.0.0.1.0.0.0.1.1.0.0.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.2.1.0.0.0.1.0.1.2.0"
				),
				reason:
					"a tree's node in a counted group beside a node of another tree, replaced: R3 a tree's relation and a member of R2's counted family, R2 a counted member of the unit R1. The replace of both units states R2 id 3 and R1 id 2 with new values, so the unit delete keeps none of owner 3's group, nodes 6, 9 and 10 (write/delete/unit.ts excludedGroups), and none of 6's subtree, node 7 (treeKept); 7 is in owner 4's group with node 8, a root, which both passes keep. At grizzle 283baf4f the kept set was each rule's own pass unless two counted families crossed, so owner 4's group was kept partially: 8 kept at slot 1, 7 deleted and appended again at slot 2, the group's slot 0 empty, and the family's deferred predecessor key __r_3_fk_world_o_0_predecessor_n_0_index_n_0 refused the replace at COMMIT, witnessed by 8, where the README accepts it. The kept set is now the one fixpoint of every rule that applies (unit.ts wholeAcross): 7 takes its group whole, 8 with it, and the replace is accepted",
				since: "2026-12-04"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:0.0.0.1.1.1.0.0.0.0.0.0.2.3.1.0.0.0.0.0.0.1.1.0.1.0.1.2.0.2.0.0.0.2.0.0.3.0.0.0.0.0.1.0.1.1.2.1.0.0.0.0.0.0.0.0.1.1.0.0.1.2.0"
				),
				reason:
					"an ordered member counted too, replaced: R2 a member of R0's ordered family and of R1's counted family, R1 a counted member of the unit R0. The replace of both units states member 2, at index 0 of owner 1's sequence, with a new value, so the unit delete keeps neither it nor member 3 after it (write/delete/unit.ts orderedKept); 3 is in owner 8's counted group with member 5, at index 0 of owner 4's sequence before member 6, which is in owner 9's group. 3 takes its group whole, 5 with it, and 5 member 6 after it, at its index plus one in its group (unit.ts successors), and 6 its own group: kept, 6 is left without its predecessor 5, which the ordered family's immediate predecessor key refuses at the delete",
				since: "2026-12-04"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:0.0.0.1.1.1.0.0.0.0.0.0.2.4.1.0.1.2.0.2.1.0.0.0.1.0.1.0.1.1.0.3.0.0.0.3.0.0.0.0.0.1.0.0.0.0.1.0.1.1.2.2.1.0.0.0.0.0.0.0.0.1.2.0.0.1.0"
				),
				reason:
					"a tree's node in two counted families, replaced: R2 a tree's relation and a member of two counted families of R1, R1 a counted member of the unit R0. The replace states node 5 with a new value, so the unit delete keeps none of its groups, owner 2's in each family, node 6 in the second's among them; 6 is in owner 3's group of the first with node 7, a root whose one child, node 8, is in neither. 6 takes that group whole, 7 with it, which the two counted families' crossing alone reaches, and 7 its child 8, the tree's prefix: each counted group broken names each member the kept set holds as the prefix's (unit.ts wholeAcross). Kept, 8 is left under its deleted parent 7, which the tree's immediate owner key refuses at the delete",
				since: "2026-12-04"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:2.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.2.0.0.1.0.0.0.2.0.0.0.2.0.0.0.0.0.0.1.0.1.1.0.1.0.0.2.0.1.0.2.0.0.1.0.1.0.0.3.0.0.0"
				),
				reason:
					"a member moved into a stored closed owner's group of no member: every relation closed, R1 a counted member of R0, R2 of R1. The insert again restates the stored R0 rows 1 and 2, adds an instance beside them under fresh keys and moves its R1 member 4 into owner 1's counted group, which holds no stored member. The README refuses it on the family's rule alone, witnessed by member 4's key, and grizzle does, by the family's deferred foreign keys at the SET CONSTRAINTS IMMEDIATE before COMMIT, diagnosed in a second flight: the host draws the group fresh, its owner an exact repeat (runtime/write/bind.ts freshOwners), and the member meets the owner's count, which no write changes, at the commit (write/family/additions.ts joinedArms; docs/schema.md \"Families\"). The one-flight judge demanded its own statement's refusal of every member joining a stored closed owner's family, where that statement refuses one only past a stored member of its group; it now demands it there alone (again.ts AgainVerdict `occupied`), so this case is refused by the family's count at the commit, its witness member 4's key",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:0.0.0.0.0.0.0.1.1.1.1.0.1.0.0.0.0.4.1.1.1.1.3.0.0.0.0.0.0.1.0.1.0.2.0.1.0.2.0.0.0.2.0.2.0.0.0.2.0.0.1.0.0.0.0.0.1.0.1.2.0.0.0.1.1.0.1.0.1.0.2.0.0.0"
				),
				reason:
					"a tree's node whose copy of its predecessor's value differs after a move: R1 mutable, a tree over R1 with copies along its predecessor axis of the caller's v, its count and its start, twelve stored nodes. A replace of unit 1 moves node 3 from node 2's slot 0 to node 1's slot 0, so node 2, at start 4, follows node 3 and copies its v, 0. The insert again after it states node 3 with v -2, and grizzle refuses it on R1's primary key, witnessed by node 2's key: node 2's stated row draws its copy -2 where its stored row holds 0, and a nested fact states every value a sequence draws from where its rows stand (write/family/nesting.ts \"What a nested fact states\"), so node 2 differs at its key too, and its id is the least of the two. At grizzle aa57bdb0 the judge's keyed set compared a stated row's id, v, places and members alone, taking every copy as drawn and never stated, so it held node 3 alone and rejected the witness (reinsert.fixtures.ts judgeRefused). It now holds every stated row differing at a field its fact states (again.ts statedOf, fill.ts factStates): every field the reference writer fills but the generated g and a counted family's count, fold end and copy, which that family's own fill draws from its stored group",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/pg/write/reinsert/reinsert.test.ts#aStoredInstanceInsertedAgainAnswersNoChangeWhereEveryStatedRowIsStoredAsStatedAcceptedWhereItAddsRowsAndInvariantRejectedOnTheKeyOfAStatedRowThatDiffersWitnessedByThatRowsKey:-:7.2.1.1.2.3.0.0.2.2.3.1.1.2.2.1.0.1.0.0.0.2.2.1.0.0.1.0.1.5.1.3.0.0.0.1.1.0.0.1.1.1.1.0.0.0.1.1.0.0"
				),
				reason:
					"a tree's node inserted again without the stored member of the counted family it owns: R0 and R1 mutable, R0 a tree's relation and the owner of R1's counted family, node 2 the child of root 1 and the owner of R1 member 4, root 3 beside them. The insert again states every stored row but member 4, a unchanged, a counted family being a set its inserts append to. Node 2 is a nested row, whose count of R1's family the host draws from the members it nests, as a fresh owner's (runtime/write/bind.ts freshOwners): 0, where its stored row holds 1. A nested row states every column the walk fills of it and never one its counted families fill (write/family/nesting.ts \"What a nested fact states\"), so node 2 repeats its stored row and appends nothing. A nested row compared at its counts too differs from its stored row there, is appended, and is refused on R0's primary key (write/family/additions.ts statesColumn). The insert of a new member beside its restated owner, the shape KEYSTRESS's G4 found this defect by (1ad6e4df9), no longer shows it: the member's additions recount the owner before the owner's additions compare it, so its stored count is the host's by then",
				since: "2026-12-05"
			}
		],
		kills: [
			{
				file: "test/support/families/again.ts",
				original:
					"\t\t\t\t\t\t\t\t\toccupied: Arr.isReadonlyArrayNonEmpty(membersUnder(stored, m.family, m.owner))\n",
				replacement: "\t\t\t\t\t\t\t\t\toccupied: true\n",
				why: "The judge's old demand: every member joining a stored closed owner's family refused by its own statement in one flight, where a member joining such a group of no member meets the owner's count at the commit: the moved case's member 4, refused by the family's deferred foreign keys in a second flight, which the one-flight judge then fails."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\tbeside: joined\n",
				replacement: "\t\t\tbeside: []\n",
				why: "A member joining a stored closed owner's group of stored members, drawn past them, is refused by nothing in its statement, and the family's deferred predecessor foreign key refuses it at the commit, diagnosed in a second flight: the kept case's member 3, refused in two flights where its own statement is to refuse it in one."
			},
			{
				file: "test/support/families/again.ts",
				original: "\t\t\t\t\t\t!relationAt(spec, f.owner).mutable &&\n",
				replacement: "\t\t\t\t\t\tfalse &&\n",
				why: "The oracle's old verdict: a new counted member under a stored closed owner is added, so the kept case expects accepted, adding member 3, where the insert is refused on the family's rule."
			},
			{
				file: "test/support/families/again.ts",
				original: "\t\t\t\t!sameAt(x, z, statedOf(x)) ||\n",
				replacement: "\t\t\t\tz.id !== x.id ||\n\t\t\t\tz.v !== x.v ||\n",
				why: "The oracle's old keyed set: a stated row differs from its stored row in its id or v, its places or its members alone, every copy taken as drawn and never stated, so the tree-moved case's node 2, whose copy of node 3's v differs, is no stated row breaking the key, and its witness is rejected."
			},
			{
				file: "packages/engine/src/write/family/additions.ts",
				original: "\t\t\treturn source.walked.has(key) || computes(source.stamps, key)",
				replacement: "\t\t\treturn true",
				why: "A nested row states every column, the counts and ends of the counted families it owns among them, which a nested write never states and its stored group holds: the kept case's node 2, inserted again without its stored counted member, meets its stored row at its count and is refused on R0's key where the insert is no change (1ad6e4df9, the defect KEYSTRESS's G4, this property, found)."
			},
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original:
					'\t\tif (!isNonEmpty(counted) || (prefix.kind === "none" && counted.length === 1)) {\n',
				replacement: "\t\tif (!isNonEmpty(counted) || counted.length === 1) {\n",
				why: "The kept set closed over a crossing of two counted families alone, each rule's own pass where one counted family and a tree or a sequence apply: the #88 case's owner-4 group kept partially, node 8 kept at slot 1 beside node 7 appended again at slot 2, which the family's deferred predecessor key refuses at the commit."
			},
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original: "past(index, c, n, index)",
				replacement: "same(index, c, n, index)",
				why: "A sequence's broken member names itself where it names the member after it, so a member after one a counted group takes stays: the ordered-member case's member 6, kept where its predecessor 5 is deleted, which the ordered family's immediate predecessor key refuses at the delete."
			},
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original: "[targetAs(tagOf(prefixTag), f), targetAs(rowOf(m), t)]",
				replacement: "[targetAs(tagOf(i), f), targetAs(rowOf(o), t)]",
				why: "A broken counted group names none of its members as the prefix's, so the rows after a member the crossing takes stay: the two-counted case's node 8, kept under its parent 7, which the tree's immediate owner key refuses at the delete."
			}
		]
	})
