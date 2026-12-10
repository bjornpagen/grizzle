/** What the properties of domain.test.ts read: its spaces, models and helpers. */

import {
	array,
	codePoint,
	element,
	type Gen,
	map,
	string,
	weighted,
	steeredAtList
} from "@bjornpagen/testing/gen"
import {
	type Drawn,
	lsw,
	WILD_KINDS,
	type Wild,
	type WildKind,
	wild
} from "@bjornpagen/testing/lsw"
import { matching } from "@bjornpagen/testing/pattern"
import { type Json, json } from "@bjornpagen/testing/values"
import { regex } from "arkregex"
import { Array as Arr, Option, Record as Rec } from "effect"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import { domain, natural, range, variant } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import { closed, fn, row, rows, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { clocked } from "#compiler/public/workload.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { int4, int8, money, numeric } from "#compiler/scalar/pg.ts"
import { accumulatedField, drawnField } from "#compiler/schema/relation.ts"

type BaseName = "integer" | "bigint" | "numeric(p,s)" | "money" | "pattern" | "range"

export const baseNames: Arr.NonEmptyReadonlyArray<BaseName> = [
	"integer",
	"bigint",
	"numeric(p,s)",
	"money",
	"pattern",
	"range"
]

const Lower = str.regex("^[a-z]+$", "u")

const IntRange = range(int4)

export const baseOfName = (name: BaseName, precision: number): unknown => {
	switch (name) {
		case "integer":
			return int4
		case "bigint":
			return int8
		case "numeric(p,s)":
			return numeric(precision, Math.floor(precision / 2))
		case "money":
			return money
		case "pattern":
			return Lower
		case "range":
			return IntRange
	}
}

/** A predicate the base's value admits: a comparison of an integer-like value, or none. */
export const predicateFor = (
	name: BaseName,
	wanted: boolean
): ((v: ScalarTerm) => { readonly expr: unknown }) | undefined =>
	wanted && (name === "integer" || name === "bigint")
		? (v: ScalarTerm) => computeCore.ge(v, name === "integer" ? 0 : 0n)
		: undefined

export type IdentityFeature =
	| `${BaseName} ${"with" | "without"} a predicate`
	| "a minted base refused"
	| "no predicate built"

/**
 * A key as a JavaScript caller hands mintOf or a domain one: a symbol of its module's own, made of a name, a
 * registered one, which Symbol.for gives any module by that name, or a wild value of any kind, a symbol among them.
 */
export type KeyCase =
	| Readonly<{ kind: "own"; name: string }>
	| Readonly<{ kind: "registered"; name: string }>
	| Readonly<{ kind: "wild"; wild: Wild }>

export type KeyFeature = "an own key" | "a registered key" | `a wild key ${WildKind}`

/** A key's name: a few letters. */
const keyName = matching(regex("^[A-Za-z]{1,8}$"))

/** A key of each kind: a module's own, a registered one, and a wild value of any kind. */
const ownKey: Gen<KeyCase> = (s) => ({ kind: "own", name: s.draw(keyName) })
const registeredKey: Gen<KeyCase> = (s) => ({ kind: "registered", name: s.draw(keyName) })
const wildKey: Gen<KeyCase> = (s) => ({ kind: "wild", wild: s.draw(wild(WILD_KINDS)) })

/** Keys of every kind: a module's own, a registered one, and a wild value of each kind. */
export const keySpace: Gen<KeyCase> = weighted<KeyCase>([
	[2, ownKey],
	[1, registeredKey],
	[2, wildKey]
])

/** A domain's key: its module's own most often, so its name and base decide, else a registered or a wild one. */
const admissionKey: Gen<KeyCase> = weighted<KeyCase>([
	[6, ownKey],
	[1, registeredKey],
	[1, wildKey]
])

/**
 * What domain(key, name, base) admits from a JavaScript caller: a key of its module's own, a symbol no registry holds
 * (core/brand.ts admitHostKey), a declared name (core/identity.ts parseDeclaredName, the naming door's one rule), a
 * descriptor a builder made, and no argument past the base that is no predicate. A live name is drawn near
 * the rule's edges, a name of the rule's characters led by any of them or a printable ASCII string, and a name the wild
 * arm draws is judged by what it is ("anything" may draw a declared name); a wild base is never a descriptor.
 * A registered key is refused by the rule the types name; everything else is MalformedDescription.
 */
export type AdmissionFeature =
	| "live"
	| "a string name the declared-name rule refuses"
	| `wild ${"name" | "base"} ${WildKind}`
	| "extra argument"
	| "a registered key"
	| "a key that is no symbol"

export const isDeclaredName = (name: unknown): name is string =>
	typeof name === "string" && parseDeclaredName(name).ok

/** A call of domain(key, name, base): its key, its name, its base, and the arguments past the base, none a predicate. */
type AdmissionCase = Readonly<{
	key: KeyCase
	name: Drawn<string, never>
	base: Drawn<unknown, never>
	extra: ReadonlyArray<Json>
}>

/**
 * A domain's name: a live one of the rule's characters or a printable ASCII string, or a wild value of one of
 * `kinds`.
 */
const admissionName = (kinds: Arr.NonEmptyReadonlyArray<WildKind>): Gen<Drawn<string, never>> =>
	lsw({
		live: weighted([
			[1, matching(regex("^[A-Za-z0-9_]{1,12}$"))],
			[1, string(codePoint(0x20, 0x7e), { min: 1, max: 12 })]
		]),
		stale: Option.none(),
		wild: kinds
	})

/** A domain's base: a live descriptor a builder made, or a wild value of one of `kinds`. */
const admissionBase = (kinds: Arr.NonEmptyReadonlyArray<WildKind>): Gen<Drawn<unknown, never>> =>
	lsw<unknown>({
		live: element<unknown>([int8, int4, numeric(9, 2), str.regex("^a$", "u")]),
		stale: Option.none(),
		wild: kinds
	})

/** A wild value of `kind` alone. */
const wildOnly = <T>(kind: WildKind): Gen<Drawn<T, never>> =>
	map(wild([kind]), (drawn): Drawn<T, never> => ({ kind: "wild", wild: drawn }))

/**
 * A call of domain(key, name, base) whose name and base `name` and `base` draw, its key a module's own most often, so
 * the name and the base decide, and up to one argument past the base, which is no predicate.
 */
const admissionCaseOf =
	(name: Gen<Drawn<string, never>>, base: Gen<Drawn<unknown, never>>): Gen<AdmissionCase> =>
	(source) => ({
		key: source.draw(admissionKey),
		name: source.draw(name),
		base: source.draw(base),
		extra: source.draw(array(json(2), { min: 0, max: 1 }))
	})

/**
 * Calls of domain(key, name, base) over live names near the rule's edges, live descriptors, and every wild kind as name and
 * as base, aimed at each wild kind still pending: a name or a base of that kind alone.
 */
export const admissionSpace = steeredAtList<AdmissionCase, AdmissionFeature>(
	admissionCaseOf(admissionName(WILD_KINDS), admissionBase(WILD_KINDS)),
	Arr.flatMap(
		WILD_KINDS,
		(kind): ReadonlyArray<readonly [AdmissionFeature, Gen<AdmissionCase>]> => [
			[`wild name ${kind}`, admissionCaseOf(wildOnly(kind), admissionBase(WILD_KINDS))],
			[`wild base ${kind}`, admissionCaseOf(admissionName(WILD_KINDS), wildOnly(kind))]
		]
	)
)

/** Where the database makes a value from values of other types (scalar/domain.ts admitMintKey). */
type MintPosition = "a cast" | "a drawn field" | "an accumulated field"

/** What a mint or a held position makes: a consumer's domain, or natural or bigint, which no consumer owns. */
type MintTarget = "a consumer's domain" | "natural" | "bigint"

/** A mint as a JavaScript caller makes one: its position, its target, and the keys it hands after its own arguments. */
type MintCase = Readonly<{
	position: MintPosition
	target: MintTarget
	keys: ReadonlyArray<KeyCase>
}>

export type MintFeature = `${MintPosition} into ${MintTarget}` | "no key" | "one key" | "two keys"

/** The positions of a mint. */
export const mintPositions = ["a cast", "a drawn field", "an accumulated field"] as const

/** The targets of a position: drawn draws natural and a domain over an integer alone, no bigint. */
export const mintTargetsOf = (position: MintPosition): Arr.NonEmptyReadonlyArray<MintTarget> =>
	position === "a drawn field"
		? ["a consumer's domain", "natural"]
		: ["a consumer's domain", "natural", "bigint"]

/** Mints at every position into every target it makes, handed none, one or two keys of every kind. */
export const mintSpace: Gen<MintCase> = (source) => {
	const position = source.draw(element(mintPositions))
	return {
		position,
		target: source.draw(element(mintTargetsOf(position))),
		keys: source.draw(array(keySpace, { min: 0, max: 2 }))
	}
}

const amountKey = Symbol("Amount")
/** A consumer's domain over bigint, the one a mint into a consumer's domain makes. */
const Amount = domain(amountKey, "Amount", int8)

/** Each target's descriptor. */
const mintTargets: { readonly [T in MintTarget]: unknown } = {
	"a consumer's domain": Amount,
	natural,
	bigint: int8
}

/** What a mint's call answers, by the rule: it is made, or refused for the reason of its tag. */
type MintVerdict = "made" | "MalformedDescription" | "Refused"

/**
 * The rule restated: a mint into a consumer's domain is made under one key, a symbol no registry holds, refused by the
 * rule the types name under a registered one, and malformed under no key, two, or a value that is no symbol; a mint into
 * any other target is made under no key and malformed under any.
 */
export const mintVerdictOf = (c: MintCase, keys: ReadonlyArray<unknown>): MintVerdict => {
	if (c.target !== "a consumer's domain") {
		return keys.length === 0 ? "made" : "MalformedDescription"
	}
	const [key] = keys
	if (keys.length !== 1 || typeof key !== "symbol") {
		return "MalformedDescription"
	}
	return Symbol.keyFor(key) === undefined ? "made" : "Refused"
}

/** `call` made as a JavaScript caller makes it, `keys` after its own arguments, each in a position of its own. */
const withKeys = (
	keys: ReadonlyArray<unknown>,
	call: (...keys: ReadonlyArray<unknown>) => unknown
): unknown => {
	const [first, second] = keys
	return keys.length === 0 ? call() : keys.length === 1 ? call(first) : call(first, second)
}

/**
 * The mint a case's call makes, as a JavaScript caller makes it, its arguments then `keys`: a cast by the scalar core
 * (scalar/compute/builders.ts computeCore), and a drawn and an accumulated field by their builders' core
 * (schema/relation.ts), each the one the public builder calls.
 */
export const mintMade = (c: MintCase, keys: ReadonlyArray<unknown>): unknown => {
	const target = mintTargets[c.target]
	switch (c.position) {
		case "a cast":
			return withKeys(keys, (...k) => computeCore.cast(param("n", int8), target, ...k))
		case "a drawn field":
			return Reflect.apply(drawnField, undefined, [target, keys])
		case "an accumulated field":
			return Reflect.apply(accumulatedField, undefined, [target, 0n, keys])
	}
}

/** A declared function's result shape. */
type ResultShape = "a value" | "rows" | "one row" | "rows of rows" | "a variant"

/** What a clock's parameter or a declared function's result is of: a mint's targets, and a domain over a consumer's. */
type HeldTarget = MintTarget | "a domain over a consumer's"

/** What a clocked member or a declared function is handed after its binding or its definition. */
type HeldKeys =
	| "none"
	| "its keys"
	| "one too few"
	| "one too many"
	| "a registered key"
	| "a value that is no record"

/**
 * A clock bound to a parameter of a target's type, judged at compile (check/clock.ts clockParams); the keys a clocked
 * member is handed, judged where it is built (program/workload/value.ts clockedMember); or a declared function whose
 * result holds a target in a shape, handed mints (schema/function.ts admitMints).
 */
type HeldCase =
	| Readonly<{ kind: "clock"; target: HeldTarget }>
	| Readonly<{ kind: "clock keys"; keys: HeldKeys }>
	| Readonly<{ kind: "result"; shape: ResultShape; target: HeldTarget; mints: HeldKeys }>

export type HeldFeature =
	| `a clock of ${HeldTarget}`
	| `clock keys ${HeldKeys}`
	| `${ResultShape} of ${HeldTarget}`
	| `mints ${HeldKeys}`

/** The targets a clock's parameter or a result is of. */
export const heldTargets = [
	"a consumer's domain",
	"a domain over a consumer's",
	"natural",
	"bigint"
] as const

/** The shapes of a result. */
export const resultShapes = ["a value", "rows", "one row", "rows of rows", "a variant"] as const

/** What a member or a function is handed. */
export const heldKeys = [
	"none",
	"its keys",
	"one too few",
	"one too many",
	"a registered key",
	"a value that is no record"
] as const

/** Clocks of every target, keys of every kind, and results of every target in every shape under every mints. */
const heldDrawn: Gen<HeldCase> = weighted<HeldCase>([
	[1, (s) => ({ kind: "clock", target: s.draw(element(heldTargets)) })],
	[1, (s) => ({ kind: "clock keys", keys: s.draw(element(heldKeys)) })],
	[
		4,
		(s) => ({
			kind: "result",
			shape: s.draw(element(resultShapes)),
			target: s.draw(element(heldTargets)),
			mints: s.draw(element(heldKeys))
		})
	]
])

/** A result of `shape` of `target`, handed drawn mints. */
const resultAt =
	(shape: ResultShape, target: HeldTarget): Gen<HeldCase> =>
	(s) => ({ kind: "result", shape, target, mints: s.draw(element(heldKeys)) })

/** A result of a drawn shape and target, handed `mints`. */
const mintedWith =
	(mints: HeldKeys): Gen<HeldCase> =>
	(s) => ({
		kind: "result",
		shape: s.draw(element(resultShapes)),
		target: s.draw(element(heldTargets)),
		mints
	})

/**
 * The held space, aimed at each situation by construction: a clock of each target, a clock handed each kind of keys,
 * a result of each shape of each target, and a result handed each kind of mints, the rest of each case drawn.
 */
export const heldSpace = steeredAtList<HeldCase, HeldFeature>(heldDrawn, [
	...Arr.map(
		heldTargets,
		(target) => [`a clock of ${target}`, (): HeldCase => ({ kind: "clock", target })] as const
	),
	...Arr.map(
		heldKeys,
		(keys) => [`clock keys ${keys}`, (): HeldCase => ({ kind: "clock keys", keys })] as const
	),
	...Arr.flatMap(resultShapes, (shape) =>
		Arr.map(heldTargets, (target) => [`${shape} of ${target}`, resultAt(shape, target)] as const)
	),
	...Arr.map(heldKeys, (mints) => [`mints ${mints}`, mintedWith(mints)] as const)
])

const outerKey = Symbol("Outer")
/** A consumer's domain over a consumer's domain, Amount, under a key of its own. */
const Outer = domain(outerKey, "Outer", Amount)

/** Each held target's descriptor. */
const heldDescriptors: { readonly [T in HeldTarget]: unknown } = {
	...mintTargets,
	"a domain over a consumer's": Outer
}

/** The descriptor of a target. */
export const heldTarget = (target: HeldTarget): unknown => heldDescriptors[target]

/** The names of the consumers' domains a target holds a value of, in code point order, and their keys. */
const ownedOf: { readonly [T in HeldTarget]: ReadonlyArray<readonly [string, symbol]> } = {
	"a consumer's domain": [["Amount", amountKey]],
	"a domain over a consumer's": [
		["Amount", amountKey],
		["Outer", outerKey]
	],
	natural: [],
	bigint: []
}

/**
 * What `keys` hands after a builder's own arguments for `owned`, as a JavaScript caller does: nothing, or one value, a
 * record of keys by name or a value in its place.
 */
const handed = (
	owned: ReadonlyArray<readonly [string, symbol]>,
	keys: HeldKeys,
	other: string
): ReadonlyArray<unknown> => {
	switch (keys) {
		case "none":
			return []
		case "its keys":
			return [Rec.fromEntries(owned)]
		case "one too few":
			return [Rec.fromEntries(owned.slice(1))]
		case "one too many":
			return [Rec.fromEntries([...owned, [other, Symbol(other)] as const])]
		case "a registered key":
			return [
				Rec.fromEntries([...owned.slice(1), [owned[0]?.[0] ?? other, Symbol.for(other)] as const])
			]
		case "a value that is no record":
			return [[...owned.values()]]
	}
}

/** The roster a result's variant is over: two arms, `a` holding the target, `b` nothing. */
const Arm = closed.unordered("HeldArm", ["a", "b"])

/** A result's type in its shape over the target, as a JavaScript caller builds it. */
const resultOf = (shape: ResultShape, target: unknown): unknown => {
	switch (shape) {
		case "a value":
			return target
		case "rows":
			return Reflect.apply(rows, undefined, [{ x: target }])
		case "one row": {
			const heading: unknown = Reflect.apply(rows, undefined, [{ x: target }])
			return Reflect.apply(row, undefined, [heading])
		}
		case "rows of rows": {
			const inner: unknown = Reflect.apply(rows, undefined, [{ x: target }])
			return Reflect.apply(rows, undefined, [{ inner }])
		}
		case "a variant":
			return Reflect.apply(variant, undefined, ["HeldVariant", Arm, { a: { x: target }, b: {} }])
	}
}

/** The verdict of a declared function's mints, or a clocked member's keys, by the rule restated. */
type HeldVerdict = "made" | "MalformedDescription" | "Refused"

/**
 * The rule of a function's mints restated: where its result holds a consumer's domain, a record of exactly those
 * domains' keys by their names, each a symbol no registry holds, the registered one refused by the rule the types name;
 * where it holds none, nothing; anything else malformed.
 */
export const mintsVerdict = (target: HeldTarget, mints: HeldKeys): HeldVerdict => {
	if (ownedOf[target].length === 0) {
		return mints === "none" ? "made" : "MalformedDescription"
	}
	switch (mints) {
		case "its keys":
			return "made"
		case "a registered key":
			return "Refused"
		case "none":
		case "one too few":
		case "one too many":
		case "a value that is no record":
			return "MalformedDescription"
	}
}

/** A declared function returning a result's type in its shape over its target, handed its mints. */
export const resultFunction = (c: Extract<HeldCase, { readonly kind: "result" }>): unknown => {
	const definition = {
		calls: [],
		args: {},
		returns: resultOf(c.shape, heldDescriptors[c.target]),
		volatility: "immutable",
		nullInput: "called",
		language: "sql",
		body: fn.body`SELECT NULL`
	}
	const given = handed(ownedOf[c.target], c.mints, "Other")
	const [mints] = given
	return given.length === 0
		? Reflect.apply(fn, undefined, ["held", definition])
		: Reflect.apply(fn, undefined, ["held", definition, mints])
}

/** A program of one parameter, `now`, a bigint, which a clocked member binds. */
const clockedProgram = query(schema.empty).rule((r) => r.find({ now: r.param("now", int8) }))

/**
 * The rule of a clocked member's binding restated, as the member is built, which knows no parameter's type: its unit
 * alone, or a record of its unit and a non-empty list of keys, each a symbol no registry holds, the registered one
 * refused by the rule the types name; an empty list or an entry that is no unit and no record malformed. Which keys
 * the parameter takes, the types judge.
 */
export const clockKeysVerdict = (keys: HeldKeys): HeldVerdict => {
	switch (keys) {
		case "none":
		case "its keys":
		case "one too many":
			return "made"
		case "a registered key":
			return "Refused"
		case "one too few":
		case "a value that is no record":
			return "MalformedDescription"
	}
}

/** The entry `now` is bound to in millis, as a JavaScript caller writes it, beside the keys `keys` names. */
const clockEntry = (keys: HeldKeys): unknown => {
	switch (keys) {
		case "none":
			return "millis"
		case "its keys":
			return { unit: "millis", keys: [amountKey] }
		case "one too few":
			return { unit: "millis", keys: [] }
		case "one too many":
			return { unit: "millis", keys: [amountKey, Symbol("later")] }
		case "a registered key":
			return { unit: "millis", keys: [Symbol.for("later")] }
		case "a value that is no record":
			return [amountKey]
	}
}

/** A clocked member of the one-parameter program, `now` bound in millis to its entry under `keys` (clockEntry). */
export const clockedMade = (keys: HeldKeys): unknown =>
	Reflect.apply(clocked, undefined, [clockedProgram, { now: clockEntry(keys) }])
