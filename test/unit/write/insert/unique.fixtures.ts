/** What the properties of unique.test.ts read: its spaces, models and helpers. */

import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Effect } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { range, int4 } from "#compiler/public/fields.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { type CompiledWrite, compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** Booking(id, room, during, ref): a room held over a range, keyed by id. */
export const Booking = relation(
	"Booking",
	{ id: int4, room: int4, during: range(int4), ref: int4 },
	["id"]
)

export const bookingRange = key(on(Booking, "room", "during"))

/** Stay(room, during, ref): a room held over a range, keyed by the room and the range, its primary key a range key. */
export const Stay = relation("Stay", { room: int4, during: range(int4), ref: int4 }, [
	"room",
	"during"
])

export const U = schema("U", [Booking, Stay], [bookingRange, key(on(Booking, "ref"))])

const artifacts = succeeded(testArtifacts(U, testCompile))

const program = (changes: unknown): CompiledWrite =>
	succeeded(compileWrite(checking(U), descOf(changes), writeOver(artifacts)))

/** The value's program bound to its members, as the runtime collects them. */
export const bind = (value: ReturnType<typeof ChangeSet.empty>) =>
	Effect.sync(() => {
		const p = program(value)
		const members = collectInputs(p.binding.groups, parsedOf(value).inputs)
		return succeeded(
			bindWrite(flightOf(servableWrite(p, unitBracket), p.frontend.codes, noAdvice), {
				members,
				params: {},
				transport: inForce(bindFrame)
			})
		)
	})

interface Booked {
	readonly room: number
	readonly start: number
	readonly end: number
}

const bookedGen: Gen<Booked> = (source) => {
	const start = source.draw(int(0, 6))
	return { room: source.draw(int(1, 2)), start, end: source.draw(int(start + 1, 8)) }
}

/** Additions under one range key: the key they meet, and the bookings, one to four. */
interface Additions {
	readonly keyed: RangeKeyed
	readonly bookings: ReadonlyArray<Booked>
}

const keyedGen = element(["candidate", "primary"] as const)
const bookingsGen = array(bookedGen, { min: 1, max: 4 })

export const additionsGen: Gen<Additions> = (source) => ({
	keyed: keyedGen(source),
	bookings: bookingsGen(source)
})

/** Two bookings of one room over ranges that share a point: [a, b) and [c, d) with a < d and c < b. */
export const clash = (a: Booked, b: Booked): boolean =>
	a.room === b.room && a.start < b.end && b.start < a.end

/** Which range key the additions meet: Booking's candidate key, or Stay's primary key. */
type RangeKeyed = "candidate" | "primary"

export type UniqueFeature =
	| "a range candidate key"
	| "a range primary key"
	| "overlapping ranges in one room refused"
	| "adjacent ranges in one room admitted"
	| "overlapping ranges in two rooms admitted"
