/**
 * A query entry's write meets every unique object of its target a stored fact at any unique object, inside the entry or outside it, is that object's law with the submitted key.
 * And at a range primary key, a stored fact whose range overlaps the submitted one is the key's law with the submitted key, never the stored fact's.
 *
 * Its pre-conversion budget: runs 60, coverage cases 60 (test/pg/write/entry-occupants/entry-occupants.test.ts at 8e0978628).
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, Record as Rec, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import { type LawId } from "#compiler/core/ids.ts"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import {
	seatsTemplate,
	codeKey,
	metIn,
	type ObjectName,
	occupantCases,
	type OccupantFeature,
	oneLead,
	oneSeat,
	row,
	same,
	Seat,
	seatsAt,
	Stay,
	type StayFeature,
	stayCases,
	staysAt,
	staysTemplate,
	stayVerdictOf,
	storedNights
} from "#test/pg/write/entry-occupants/entry-occupants.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { Substrate, ownerSession } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"
export const aQueryEntrysWriteMeetsEveryUniqueObjectOfItsTargetAStoredFactAtAnyUniqueObjectInsideTheEntryOrOutsideItIsThatObjectsLawWithTheSubmittedKey =
	property.explore(steered(occupantCases), {
		needs: { seats: Substrate.fresh(seatsTemplate) },
		situations: [
			"hidden occupant at the primary key",
			"hidden occupant at the candidate key",
			"hidden occupant at the at most one lead",
			"hidden occupant at the at most one seat",
			"inside occupant at the at most one lead",
			"inside occupant at the at most one seat",
			"an exact repeat",
			"accepted"
		] satisfies ReadonlyArray<Reached<OccupantFeature>>,
		check:
			({ seats }, cx: Case<OccupantFeature>) =>
			(c) =>
				seats.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const { desk } = seatsAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "seats owner" })
								const names = namesOf(m)
								const lawOf: Readonly<Record<ObjectName, LawId>> = {
									"primary key": names.primaryKeyLaw(Seat),
									"candidate key": names.lawOf(codeKey),
									"at most one lead": names.lawOf(oneLead),
									"at most one seat": names.lawOf(oneSeat)
								}
								const table = names.table(Seat)
								const columns = Arr.join(
									Arr.map(["id", "code", "grp", "lead", "team", "holder"] as const, (f) =>
										names.column(Seat, f)
									),
									", "
								)
								const served = yield* servedFixture(m, desk)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.holder, {
										token: tokenOf({ sub: "u_ann" })
									})
									const stored = [
										...Option.match(c.hidden, {
											onNone: () => [],
											onSome: (s) => [row(s, "u_carl")]
										}),
										...Option.match(c.inside, {
											onNone: () => [],
											onSome: (s) => [row(s, "u_ann")]
										})
									]
									if (stored.length > 0) {
										yield* owner.query(
											`INSERT INTO ${table} (${columns}) VALUES ${Arr.join(stored, ", ")}`,
											[]
										)
									}
									const before = yield* owner.values(
										`SELECT ${columns} FROM ${table} ORDER BY 1`,
										[]
									)
									const applied = yield* db.workload.insertSeat
										.once({
											params: {},
											facts: { insert: { MySeat: [c.submitted] } }
										})
										.pipe(writeAnswerOf, Effect.result)
									if (Result.isFailure(applied)) {
										return assert.fail(
											`ann's insert of ${Formatter.format(c.submitted)} failed with ${applied.failure._tag}: ${applied.failure.message}`
										)
									}
									const outcome = applied.success
									const after = yield* owner.values(
										`SELECT ${columns} FROM ${table} ORDER BY 1`,
										[]
									)
									const hiddenMet = metIn(c, "hidden")
									const insideMet = metIn(c, "inside")
									for (const o of hiddenMet) {
										cx.note(`hidden occupant at the ${o.name}`)
									}
									for (const o of insideMet) {
										cx.note(`inside occupant at the ${o.name}`)
									}
									const met = [...hiddenMet, ...insideMet]
									const repeat = Option.exists(c.inside, (s) => same(s, c.submitted))
									if (met.length === 0) {
										cx.note(repeat ? "an exact repeat" : "accepted")
										assert.equal(outcome._tag, repeat ? "unchanged" : "accepted", "the outcome")
										const { id, code, grp, lead, team } = c.submitted
										assert.deepEqual(
											after,
											repeat
												? before
												: Arr.sort(
														[...before, [id, code, grp, lead, team, "u_ann"]],
														Order.mapInput(Order.Number, (r: ReadonlyArray<unknown>) =>
															Number(r[0])
														)
													),
											"the seats stored after the insert: ann's beside the ones before it"
										)
										return
									}
									if (outcome._tag !== "refused") {
										return assert.fail(
											`ann's insert of ${Formatter.format(c.submitted)} met ${Arr.join(
												Arr.map(met, (o) => o.name),
												", "
											)} and answered ${outcome._tag}`
										)
									}
									const [law, ...more] = Arr.map(namedLaws(outcome.refused), (l) =>
										names.reported(l)
									)
									assert.deepEqual(more, [], "a key's refusal names its one law")
									const object = Option.getOrThrowWith(
										Arr.findFirst(met, (o) => lawOf[o.name] === law),
										() =>
											new Error(
												`the refusal's law ${law} is none of the objects ann's seat met: ${Arr.join(
													Arr.map(met, (o) => o.name),
													", "
												)}`
											)
									)
									assert.deepEqual(
										outcome.witness,
										{
											kind: "key",
											relation: "MySeat",
											values: Rec.fromEntries(
												Arr.map(object.witness, (f) => [f, c.submitted[f]] as const)
											)
										},
										`the witness of the ${object.name}: the key ann submitted, in MySeat's fields`
									)
									assert.deepEqual(after, before, "a refused insert stores nothing")
								}).pipe(Effect.scoped, withLayer(served.layer))
							}).pipe(Effect.scoped),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "each unique object's conflict over the drawn seats, its law and the submitted key as witness"
		},
		budget: { floor: 15, steered: 60 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/write/entry-occupants/entry-occupants.test.ts#aQueryEntrysWriteMeetsEveryUniqueObjectOfItsTargetAStoredFactAtAnyUniqueObjectInsideTheEntryOrOutsideItIsThatObjectsLawWithTheSubmittedKey:-:0.0.0.0.0.0.0"
				),
				reason:
					"a lead-free seat into an empty table: its precheck read the at most one lead's law column, which ann may not read (TEST_SEED=432815973, floor case 2)",
				since: "2026-11-19"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\tagreesWithProposals(\n\t\t\t\trel,\n\t\t\t\tbound.filter((b) => !law.guards.has(b.field))\n\t\t\t)\n",
				replacement: "\t\t\tagreesWithProposals(rel, bound)\n",
				why: "The at most one lead's arbitration probe, spelled over grp and lead as ann's role reads Seat, compared at its guard's pin, lead = true against the lead the INSERT proposes: no arbitration, so desk's insertSeat reads Seat negated outside every unit, BorrowRefused at compile."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\tbound: byField(arbitration === undefined ? bound : [...bound, ...law.columns]),\n",
				replacement: "\t\t\t\tbound: byField(bound),\n",
				why: "The arbitration binds grp and lead, no declared key of Seat, never the law column the UNIQUE is over, so no unique check decides it: BorrowRefused at compile."
			}
		]
	})

/** A query entry's insert meeting a stored stay at a range key, inside the entry or outside it, is the key's law,
 * witnessed by the room and the range ann submitted (entry-occupants.fixtures.ts Stay). */
export const aQueryEntrysInsertMeetingAStoredFactAtARangeKeyInsideTheEntryOrOutsideItIsTheKeysLawWitnessedByTheSubmittedKey =
	property.exhaust(finite(stayCases), {
		needs: { stays: Substrate.fresh(staysTemplate) },
		situations: [
			"outside: refused at another range",
			"outside: refused at its own range",
			"outside: accepted",
			"inside: refused at another range",
			"inside: no change",
			"inside: accepted"
		] satisfies ReadonlyArray<Reached<StayFeature>>,
		check:
			({ stays }, cx: Case<StayFeature>) =>
			(c) =>
				stays.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const { desk } = staysAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "stays owner" })
								const names = namesOf(m)
								const table = names.table(Stay)
								const [room, during, holder] = Arr.map(["room", "during", "holder"] as const, (f) =>
									names.column(Stay, f)
								)
								const served = yield* servedFixture(m, desk)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.guest, {
										token: tokenOf({ sub: "u_ann" })
									})
									const storer = c.stored === "outside" ? "u_carl" : "u_ann"
									yield* owner.query(
										`INSERT INTO ${table} (${room}, ${during}, ${holder}) VALUES (1, '[${storedNights.start},${storedNights.end})', '${storer}')`,
										[]
									)
									const read = `SELECT ${room}::text, lower(${during})::text, upper(${during})::text, ${holder} FROM ${table} ORDER BY 1, 2`
									const before = yield* owner.values(read, [])
									const submitted = { room: 1, during: c.submitted }
									const applied = yield* db.workload.insertStay
										.once({
											params: {},
											facts: { insert: { MyStay: [submitted] } }
										})
										.pipe(writeAnswerOf, Effect.result)
									if (Result.isFailure(applied)) {
										return assert.fail(
											`ann's insert of ${Formatter.format(submitted)} failed with ${applied.failure._tag}: ${applied.failure.message}`
										)
									}
									const outcome = applied.success
									const after = yield* owner.values(read, [])
									const verdict = stayVerdictOf(c)
									cx.note(`${c.stored}: ${verdict}`)
									if (verdict === "accepted" || verdict === "no change") {
										assert.equal(
											outcome._tag,
											verdict === "accepted" ? "accepted" : "unchanged",
											"the outcome"
										)
										assert.deepEqual(
											after,
											verdict === "accepted"
												? [
														...before,
														["1", String(c.submitted.start), String(c.submitted.end), "u_ann"]
													]
												: before,
											"the stays stored after the insert"
										)
										return
									}
									if (outcome._tag !== "refused") {
										return assert.fail(
											`ann's insert of ${Formatter.format(submitted)} met ${storer}'s stay over [0, 4) and answered ${outcome._tag}`
										)
									}
									assert.deepEqual(
										Arr.map(namedLaws(outcome.refused), (l) => names.reported(l)),
										[names.primaryKeyLaw(Stay)],
										"the refusal names the key's law alone"
									)
									assert.deepEqual(
										outcome.witness,
										{ kind: "key", relation: "MyStay", values: submitted },
										`the witness of the key: the room and the range ann submitted, never ${storer}'s stored stay's`
									)
									assert.deepEqual(after, before, "a refused insert stores nothing")
								}).pipe(Effect.scoped, withLayer(served.layer))
							}).pipe(Effect.scoped),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "a range key's law over one stored stay: an overlapping stay refused by it, witnessed by the submitted key"
		},
		box: "one stay of room 1 over [0, 4) stored, carl's or ann's; ann's insert through MyStay of room 1 over [0, 4), [2, 6), [1, 3) or [4, 6)",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\t\trefusal: keyLaw(pk, pkLaw, (f) => verdict(requestedKey.of(f)))\n",
				replacement: "\t\t\trefusal: keyLaw(pk, pkLaw, verdictAt)\n",
				why: "The key law's conflict at a range key witnessed by the stored stay it met, its range another than the one ann submitted: inside the entry, her insert over [2, 6) or [1, 3) meeting her own stay over [0, 4) shows [0, 4)."
			}
		]
	})
