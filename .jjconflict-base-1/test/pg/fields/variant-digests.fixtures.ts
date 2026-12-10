/** What the property of variant-digests.test.ts reads: its variant, its schema, its space and its reference model. */

import { defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int, map, oneOf, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { digestOf } from "#adapter/public/domain.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import {
	Bit,
	bit,
	cidr,
	date,
	generated,
	inet,
	int4,
	Numeric,
	numeric,
	range,
	sha256 as digest,
	variant,
	type VariantValueOf,
	int8
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { convertCidr, convertInet } from "#compiler/scalar/values/net.ts"
import { Id, toId } from "#test/support/ids.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

/** The tag's roster: one arm per type an arm's field is of beyond a boolean's, an integer's, a float's and a text's. */
const Typed = closed.ordered("Typed", [
	"id",
	"day",
	"amount",
	"ratio",
	"host",
	"network",
	"flags",
	"narrow",
	"wide",
	"days"
])

/** The roster a set field is over. */
const Flag = closed.ordered("Flag", ["a", "b", "c"])

/**
 * The variant: an id, a uuid under the tests' domain; a date; a numeric of scale 2 and one of no typmod; an inet and a
 * cidr; a set over Flag; and a range of int4, of int8 and of dates.
 */
const Value = variant("Value", Typed, {
	id: { value: Id },
	day: { value: date },
	amount: { value: numeric(9, 2) },
	ratio: { value: numeric },
	host: { value: inet },
	network: { value: cidr },
	flags: { value: bit(Flag) },
	narrow: { value: range(int4) },
	wide: { value: range(int8) },
	days: { value: range(date) }
})

/** A value of the variant. */
export type Held = VariantValueOf<typeof Value.arms>

/** The variant's identity image of a host value, Value.digest as the host computes it (the domain entry's digestOf). */
export const hostImageOf = digestOf(Value)

/** One cell per id, its value and its identity image, a field PostgreSQL generates from it. */
const Cell = relation.generated("Cell", { id: int4, value: Value }, ["id"], (r) => ({
	image: generated(digest, Value.digest(r.value))
}))

const Digests = schema("Digests", [Typed, Flag, Value, Cell], [])

const programs = Object.freeze({
	cells: ChangeSet.empty(Digests).insert(Cell, []),
	images: query(Digests).rule((r) => {
		const { id, image } = v(Cell, "c")
		return r.match(Cell, { id, image }).find({ id, image })
	})
})

export const digestsInstall = Object.freeze({ label: "variant-digests", programs })

/** Digests installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const digestsTemplate = fixtureTemplate(import.meta, Digests, digestsInstall)

export { Digests }

/** Uuids at the edges of their bytes: zero, one, the last, and one of every nibble. */
const uuids = [
	"00000000-0000-0000-0000-000000000000",
	"00000000-0000-0000-0000-000000000001",
	"ffffffff-ffff-ffff-ffff-ffffffffffff",
	"0123abcd-4567-89ef-0123-456789abcdef"
] as const

/** Dates at PostgreSQL's epoch of dates, beside it, and at the calendar's two ends. */
const days = ["2000-01-01", "1999-12-31", "2000-01-02", "0001-01-01", "9999-12-31"] as const

/** Decimals of two places, zero and a negative among them, and NaN, which numeric(9, 2) holds. */
const amounts = ["0", "1.5", "-0.01", "1234567.89", "NaN"] as const

/** Decimals of any scale, the infinities among them. */
const ratios = [
	"0",
	"1.5",
	"-12.345678901234567890",
	"10000000000000000000000000000000000000000",
	"Infinity",
	"-Infinity",
	"NaN"
] as const

/** Inets of each family, with and without a mask. */
const hosts = ["1.2.3.4", "1.2.3.4/24", "::1", "fe80::1/64", "0.0.0.0/0"] as const

/** Cidrs of each family. */
const networks = ["10.0.0.0/8", "192.168.1.0/24", "::/0", "2001:db8::/32"] as const

/** Dates a range of dates is between. */
const rangeDays = ["1999-12-31", "2000-01-01", "2000-01-02"] as const

/** Handles a set holds, of none to all, listed in any order. */
const flagHandles = ["a", "b", "c"] as const

/** A value of the variant, drawn from few values of each arm, so equal values recur. */
const heldGen: Gen<Held> = oneOf<Held>([
	map(element(uuids), (u): Held => ({ tag: "id", value: toId(u) })),
	map(element(days), (d): Held => ({ tag: "day", value: d })),
	map(element(amounts), (a): Held => ({ tag: "amount", value: Numeric.of(a) })),
	map(element(ratios), (a): Held => ({ tag: "ratio", value: Numeric.of(a) })),
	map(element(hosts), (h): Held => ({ tag: "host", value: convertInet(h) })),
	map(element(networks), (n): Held => ({ tag: "network", value: convertCidr(n) })),
	map(shuffled(flagHandles, { min: 0, max: flagHandles.length }), (hs): Held => ({
		tag: "flags",
		value: Bit.of(Flag, hs)
	})),
	(s): Held => {
		const start = s.draw(int(-3, 3))
		return { tag: "narrow", value: { start, end: start + s.draw(int(1, 3)) } }
	},
	(s): Held => {
		const start = BigInt(s.draw(int(-3, 3)))
		return { tag: "wide", value: { start, end: start + BigInt(s.draw(int(1, 3))) } }
	},
	(s): Held => {
		const start = s.draw(int(0, rangeDays.length - 2))
		const end = s.draw(int(start + 1, rangeDays.length - 1))
		return {
			tag: "days",
			value: { start: defined(rangeDays[start], "a day"), end: defined(rangeDays[end], "a day") }
		}
	}
])

/** A case: one to eight cells, each a drawn value. */
export const space: Gen<ReadonlyArray<Held>> = array(heldGen, { min: 1, max: 8 })

/**
 * The reference model's identity of a value: its arm, then its field's one form, a uuid's, a date's, a numeric's
 * text, an inet's or a cidr's, a set's handles in code point order, a range's two endpoints. Two values are equal
 * exactly where their identities are, as PostgreSQL's equality of the variant holds them.
 */
export const identityOf = (h: Held): string => {
	switch (h.tag) {
		case "id":
		case "day":
		case "host":
		case "network":
			return `${h.tag} ${h.value}`
		case "amount":
		case "ratio":
			return `${h.tag} ${h.value.toString()}`
		case "flags":
			return `${h.tag} ${Arr.join(Arr.sort(Arr.fromIterable(h.value), Order.String), ",")}`
		case "narrow":
		case "wide":
		case "days":
			return `${h.tag} ${String(h.value.start)} ${String(h.value.end)}`
	}
}
