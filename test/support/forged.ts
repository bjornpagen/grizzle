/**
 * Forged carrier instances: what a JavaScript caller can build that looks like a Numeric, a Money or a Vector without
 * the checked constructors, each named, with the PostgreSQL value it stands for, as PostgreSQL's own text of it, stated
 * apart from grizzle. The host property (test/unit/values/forged.test.ts) and the PostgreSQL differential
 * (test/pg/codec/forged.test.ts) draw their cases here.
 */
import { defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Result } from "effect"
import { canonicalTag } from "#compiler/core/canonical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { f } from "#test/support/fixtures/ir/desc.ts"
import { scalarOf } from "#test/support/fixtures/ir/scalar.ts"

/** The scalar types of the forged carriers, each the registry's. */
const types: {
	readonly numeric: ScalarType
	readonly numeric52: ScalarType
	readonly money: ScalarType
	readonly vector3: ScalarType
} = {
	numeric: numericOwnLimits,
	numeric52: scalarOf(f.numeric(5, 2), {}),
	money: plainType("money"),
	vector3: scalarOf({ kind: "vector", dimensions: 3 }, {})
}

type DecimalForgery =
	| "honest"
	| "a prototype object"
	| "a proxy"
	| "the constructor called"
	| "a subclass's super"
	| "fromValue of a forged payload"
	| "fromValue of another value's parts"

type MoneyForgery =
	| "honest"
	| "a prototype object"
	| "a proxy"
	| "the constructor called"
	| "a subclass's super"
	| "fromValue of a count that is no bigint"
	| "fromValue of an honest count"
	| "an exact amount past int64"

type VectorForgery = "honest" | "own overrides" | "a subclass's overrides" | "a proxy"

const decimalForgeries: Arr.NonEmptyReadonlyArray<DecimalForgery> = [
	"honest",
	"a prototype object",
	"a proxy",
	"the constructor called",
	"a subclass's super",
	"fromValue of a forged payload",
	"fromValue of another value's parts"
]

const moneyForgeries: Arr.NonEmptyReadonlyArray<MoneyForgery> = [
	"honest",
	"a prototype object",
	"a proxy",
	"the constructor called",
	"a subclass's super",
	"fromValue of a count that is no bigint",
	"fromValue of an honest count",
	"an exact amount past int64"
]

const vectorForgeries: Arr.NonEmptyReadonlyArray<VectorForgery> = [
	"honest",
	"own overrides",
	"a subclass's overrides",
	"a proxy"
]

export type CarrierName = "numeric" | "numeric(5,2)" | "money" | "vector(3)"

/**
 * A carrier whose host values are objects a caller can forge: its values, each PostgreSQL's text of it and how a host
 * value spells it, colliding under PostgreSQL's equality in several spellings, and the forgeries of its host type. Every
 * spelling is the value its type holds as it is: a numeric(5,2) value respelled with trailing zeros or an exponent, never
 * one of more fractional digits that PostgreSQL's coercion would round, which the input boundary refuses (numericScale).
 */
type Carried = { readonly name: CarrierName; readonly type: ScalarType } & (
	| {
			readonly host: "numeric"
			readonly values: Arr.NonEmptyReadonlyArray<{
				readonly pg: string
				readonly spellings: Arr.NonEmptyReadonlyArray<string>
			}>
			readonly forgeries: Arr.NonEmptyReadonlyArray<DecimalForgery>
	  }
	| {
			readonly host: "money"
			readonly values: Arr.NonEmptyReadonlyArray<{ readonly pg: string; readonly count: bigint }>
			readonly forgeries: Arr.NonEmptyReadonlyArray<MoneyForgery>
	  }
	| {
			readonly host: "vector"
			readonly values: Arr.NonEmptyReadonlyArray<{
				readonly pg: string
				readonly components: ReadonlyArray<number>
			}>
			readonly forgeries: Arr.NonEmptyReadonlyArray<VectorForgery>
	  }
)

export const carriers: Arr.NonEmptyReadonlyArray<Carried> = [
	{
		name: "numeric",
		type: types.numeric,
		host: "numeric",
		values: [
			{ pg: "1.5", spellings: ["1.5", "1.50", "15e-1"] },
			{ pg: "NaN", spellings: ["NaN"] },
			{ pg: "-2", spellings: ["-2", "-2.0"] },
			{ pg: "0", spellings: ["0", "-0", "0.000"] }
		],
		forgeries: decimalForgeries
	},
	{
		name: "numeric(5,2)",
		type: types.numeric52,
		host: "numeric",
		values: [
			{ pg: "1.23", spellings: ["1.23", "1.230", "123e-2"] },
			{ pg: "1.24", spellings: ["1.240", "1.24", "12.4e-1"] },
			{ pg: "NaN", spellings: ["NaN"] }
		],
		forgeries: decimalForgeries
	},
	{
		name: "money",
		type: types.money,
		host: "money",
		values: [
			{ pg: "1.00", count: 100n },
			{ pg: "-0.50", count: -50n },
			{ pg: "0.00", count: 0n }
		],
		forgeries: moneyForgeries
	},
	{
		name: "vector(3)",
		type: types.vector3,
		host: "vector",
		values: [
			{ pg: "[1,0,0]", components: [1, 0, 0] },
			{ pg: "[0,1,0]", components: [-0, 1, 0] },
			{ pg: "[0.5,0.5,0.5]", components: [0.5, 0.5, 0.5] }
		],
		forgeries: vectorForgeries
	}
]

/** The checked constructors as a JavaScript caller sees them, taking any argument at all. */
interface Untyped {
	fromValue(value: unknown): unknown
}
const untypedMoney: Untyped = Money

/** A constructor whose prototype chain runs through `base`, so `Reflect.construct` runs the carrier as its `super`. */
const subclassOf = (base: Numeric | Money): new () => unknown => {
	class Sub {
		readonly forged = true
	}
	Reflect.setPrototypeOf(Sub.prototype, base)
	return Sub
}

/** A Float32Array's every reading method lying: entries, values, its iterator, its length and its text. */
const lying = {
	entries: { value: () => [[0, 9] as const, [1, 9] as const, [2, 9] as const].values() },
	values: { value: () => [9, 9, 9].values() },
	[Symbol.iterator]: { value: () => [9, 9, 9].values() },
	length: { get: () => 3 },
	toString: { value: () => "[9,9,9]" },
	subarray: { value: () => new Float32Array([9, 9, 9]) }
} as const

/** A numeric input of the value spelled `spelling`, by `forgery`; `other` is another value's spelling. */
const numericInput = (
	spelling: string,
	pg: string,
	other: string,
	forgery: DecimalForgery
): unknown => {
	const honest = Numeric.of(spelling)
	switch (forgery) {
		case "honest":
			return honest
		case "a prototype object":
			return Object.create(Numeric.prototype, {
				parts: { value: honest.parts },
				text: { value: spelling }
			})
		case "a proxy":
			return new Proxy(honest, {})
		case "the constructor called":
			return Reflect.construct(Numeric, [honest.parts, spelling])
		case "a subclass's super":
			return Reflect.construct(Numeric, [honest.parts, spelling], subclassOf(Numeric.prototype))
		case "fromValue of a forged payload":
			return Numeric.fromValue({
				parts: honest.parts,
				[canonicalTag]: () => ({ tag: "d", payload: spelling })
			})
		case "fromValue of another value's parts":
			return Numeric.fromValue({
				parts: Numeric.of(other).parts,
				[canonicalTag]: () => ({ tag: "d", payload: pg })
			})
	}
}

/** A money input of the count `count`, by `forgery`. */
const moneyInput = (count: bigint, forgery: MoneyForgery): unknown => {
	switch (forgery) {
		case "honest":
			return Money.of(count)
		case "a prototype object":
			return Object.create(Money.prototype, {
				minorUnits: { value: count },
				toString: { value: () => `00${Money.of(count).toString()}` }
			})
		case "a proxy":
			return new Proxy(Money.of(count), {})
		case "the constructor called":
			return Reflect.construct(Money, [count])
		case "a subclass's super":
			return Reflect.construct(Money, [count], subclassOf(Money.prototype))
		case "fromValue of a count that is no bigint":
			return untypedMoney.fromValue({
				minorUnits: `00${count}`,
				[canonicalTag]: () => ({ tag: "m", payload: `${count}` })
			})
		case "fromValue of an honest count":
			return Money.fromValue({
				minorUnits: count,
				[canonicalTag]: () => ({ tag: "m", payload: `${count}` })
			})
		case "an exact amount past int64":
			return Money.exact(2n ** 63n + (count < 0n ? -count : count))
	}
}

/** A subclass of Float32Array whose prototype lies through every reading method. */
const lyingSubclass = (): typeof Float32Array => {
	class Lying extends Float32Array {}
	Object.defineProperties(Lying.prototype, lying)
	return Lying
}

/** A vector input of `components`, by `forgery`: a plain buffer, or one whose methods lie about its components. */
const vectorInput = (components: ReadonlyArray<number>, forgery: VectorForgery): unknown => {
	switch (forgery) {
		case "honest":
			return new Float32Array(components)
		case "own overrides":
			return Object.defineProperties(new Float32Array(components), lying)
		case "a subclass's overrides": {
			const Lying = lyingSubclass()
			return new Lying(components)
		}
		case "a proxy":
			return new Proxy(new Float32Array(components), {})
	}
}

/** One built input: the forgery that built it, the PostgreSQL text it stands for, and the input or what building threw. */
interface Built {
	readonly forgery: string
	readonly pg: string
	readonly input: Result.Result<unknown, unknown>
}

interface ForgedCase {
	readonly carrier: CarrierName
	readonly type: ScalarType
	readonly inputs: ReadonlyArray<Built>
}

const at = <A>(items: Arr.NonEmptyReadonlyArray<A>, i: number): A =>
	defined(items[i % items.length], "an item")

/**
 * A case: a carrier, and one to five inputs, each a value of it in one of its spellings built by one of its forgeries.
 * Building runs in the property, so what a forgery throws is the case's to judge.
 */
export const forgedCases =
	(among: Arr.NonEmptyReadonlyArray<Carried>): Gen<ForgedCase> =>
	(source) => {
		const carrier = source.draw(element(among))
		const picks = source.draw(
			array(
				(s) => ({
					value: s.draw(int(0, 3)),
					spelling: s.draw(int(0, 2)),
					forgery: s.draw(int(0, 7))
				}),
				{ min: 1, max: 5 }
			)
		)
		const inputs = Arr.map(picks, (p): Built => {
			switch (carrier.host) {
				case "numeric": {
					const value = at(carrier.values, p.value)
					const forgery = at(carrier.forgeries, p.forgery)
					const other = at(carrier.values, p.value + 1)
					return {
						forgery,
						pg: value.pg,
						input: Result.try(() =>
							numericInput(at(value.spellings, p.spelling), value.pg, other.spellings[0], forgery)
						)
					}
				}
				case "money": {
					const value = at(carrier.values, p.value)
					const forgery = at(carrier.forgeries, p.forgery)
					return {
						forgery,
						pg: value.pg,
						input: Result.try(() => moneyInput(value.count, forgery))
					}
				}
				case "vector": {
					const value = at(carrier.values, p.value)
					const forgery = at(carrier.forgeries, p.forgery)
					return {
						forgery,
						pg: value.pg,
						input: Result.try(() => vectorInput(value.components, forgery))
					}
				}
			}
		})
		return { carrier: carrier.name, type: carrier.type, inputs }
	}

export type Feature =
	| `numeric: ${DecimalForgery}`
	| `numeric(5,2): ${DecimalForgery}`
	| `money: ${MoneyForgery}`
	| `vector(3): ${VectorForgery}`
	| "refused at admission"
	| "thrown out at construction"
	| "admitted as its value"
	| "a batch holding one value twice"
	| "a buffer written after admission"

/** Every (carrier, forgery) pair, a situation the cases must reach. */
export const pairs: ReadonlyArray<Feature> = [
	...Arr.map(decimalForgeries, (f): Feature => `numeric: ${f}`),
	...Arr.map(decimalForgeries, (f): Feature => `numeric(5,2): ${f}`),
	...Arr.map(moneyForgeries, (f): Feature => `money: ${f}`),
	...Arr.map(vectorForgeries, (f): Feature => `vector(3): ${f}`)
]

/** The pair a built input reached, read back from its carrier and forgery. */
export const pairOf = (carrier: CarrierName, forgery: string): Feature =>
	defined(
		Option.getOrUndefined(Arr.findFirst(pairs, (p) => p === `${carrier}: ${forgery}`)),
		`the pair ${carrier}: ${forgery}`
	)
