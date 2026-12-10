/**
 * A domain over a base drawn from the descriptor kinds a domain takes, with a predicate that bounds the value or
 * none: a domain over its base (the base's SQL type, carrier, typmod and capabilities),
 * exposing the caller's base descriptor itself, a frozen descriptor that makes no value, one identity per equal
 * declaration and distinct by name, its type compatible across a predicate change; a base of the serial family is
 * refused before the predicate runs, as grizzle mints no ids, and a callback that builds no predicate is malformed.
 *
 * Admission: domain(key, name, base) builds exactly from a key of its module's own, a declared name, a descriptor and
 * no argument past the base that is no predicate,
 * over Live names near the rule's edges and Wild keys, names and bases of every kind (@bjornpagen/testing/lsw); a
 * registered key is Refused, everything else MalformedDescription.
 *
 * Oracles: the base's own description, for what a domain keeps of it; the field identity text, for one identity per
 * declaration; the declared-name rule (parseDeclaredName), for admission.
 *
 * Features: each base with and without a predicate, a minted base refused, no predicate built; a live domain, a string
 * name the rule refuses, every wild kind as name and as base, an extra argument, a registered key and a key that is no
 * symbol.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, constant, element, finite, int, weighted } from "@bjornpagen/testing/gen"
import { passed, WILD_KINDS } from "@bjornpagen/testing/lsw"
import { matching } from "@bjornpagen/testing/pattern"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect } from "effect"
import { clockParams } from "#compiler/check/clock.ts"
import { admitHostKey, hostMintOf } from "#compiler/core/brand.ts"
import { columnForm } from "#compiler/core/decoder.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { instantName } from "#compiler/ir/instant.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import { capsOf, naturalName, numericTypmodOf, sameScalarType } from "#compiler/ir/scalar.ts"
import { domain } from "#compiler/public/fields.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { mintedRefusal } from "#compiler/scalar/minted.ts"
import { minted } from "#compiler/scalar/minted.ts"
import { int4, int8 } from "#compiler/scalar/pg.ts"
import { describeField } from "#compiler/scalar/registry.ts"
import { succeeded, throwsRefused } from "#test/support/assert.ts"
import { admitDomain, domainDescriptor, fieldIdentity } from "#test/support/fixtures/descriptors.ts"
import { argumentsOf } from "#test/support/list.ts"
import {
	type AdmissionFeature,
	admissionSpace,
	clockedMade,
	clockKeysVerdict,
	type HeldFeature,
	heldKeys,
	heldSpace,
	heldTarget,
	heldTargets,
	type KeyCase,
	type KeyFeature,
	keySpace,
	type MintFeature,
	mintMade,
	mintPositions,
	mintSpace,
	mintTargetsOf,
	mintsVerdict,
	mintVerdictOf,
	resultFunction,
	resultShapes,
	baseNames,
	baseOfName,
	type IdentityFeature,
	isDeclaredName,
	predicateFor
} from "#test/unit/scalar/domain.fixtures.ts"

/**
 * Domain identity is a domain over its base and its own brand, one identity per equal declaration, distinct by name.
 *
 * Budget: its suite's count before the conversion (unit/scalar/domain-identity: 300 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a).
 */
export const domainIdentityIsADomainOverItsBaseAndItsOwnBrandOneIdentityPerEqualDeclarationDistinctByName =
	property.explore(
		(source) => ({
			kind: source.draw(
				weighted<"declaration" | "minted" | "no predicate">([
					[2, constant("declaration")],
					[1, constant("minted")],
					[1, constant("no predicate")]
				])
			),
			base: source.draw(element(baseNames)),
			precision: source.draw(int(2, 30)),
			name: source.draw(matching(regex("^[A-Z][a-z]{1,8}$"))),
			other: source.draw(matching(regex("^[A-Z][a-z]{1,8}$"))),
			withPredicate: source.draw(boolean)
		}),
		{
			needs: {},
			/** A predicate is built over the integer-like bases, whose value a comparison reads. */
			situations: [
				...Arr.map(baseNames, (b): IdentityFeature => `${b} without a predicate`),
				"integer with a predicate",
				"bigint with a predicate",
				"a minted base refused",
				"no predicate built"
			] satisfies ReadonlyArray<Reached<IdentityFeature>>,
			check:
				(_, c: Case<IdentityFeature>) =>
				({ kind, base: baseName, precision, name, other, withPredicate }) =>
					Effect.sync(() => {
						if (kind === "minted") {
							c.note("a minted base refused")
							let ran = false
							/**
							 * A spelling of the serial family is no descriptor, so a domain over it is refused by the model's own
							 * rule, as the field is, before its predicate runs.
							 */
							const refusals = [
								throwsRefused(
									() =>
										domainDescriptor(name, minted, (v: ScalarTerm) => {
											ran = true
											return computeCore.ge(v, 0)
										}),
									"Refused"
								),
								throwsRefused(() => domainDescriptor(name, minted), "Refused")
							] as const
							assert.equal(ran, false)
							const mintedRule: Refused = mintedRefusal
							for (const thrown of refusals) {
								assert.equal(thrown.reason.refusal, mintedRule)
							}
							return
						}
						if (kind === "no predicate") {
							c.note("no predicate built")
							throwsRefused(() => domainDescriptor(name, int8, () => true), "MalformedDescription")
							throwsRefused(
								() => domainDescriptor(name, int8, (v: ScalarTerm) => v),
								"MalformedDescription"
							)
							throwsRefused(() => admitDomain(name, int8, [5]), "MalformedDescription")
							return
						}
						const base = baseOfName(baseName, precision)
						const predicate = predicateFor(baseName, withPredicate)
						c.note(`${baseName} ${predicate === undefined ? "without" : "with"} a predicate`)
						const make = (n: string) =>
							predicate === undefined ? admitDomain(n, base, []) : admitDomain(n, base, [predicate])
						const declared = make(name)
						const described = succeeded(describeField(base, SourceLoc("base", [])))
						assert.equal(declared.sql, described.sql)
						assert.equal(declared.name, name)
						assert.ok(declared.base === base, "the caller's base descriptor itself")
						const { scalar } = succeeded(describeField(declared, SourceLoc(name, [])))
						assert.equal(scalar.carrier, described.scalar.carrier)
						assert.deepEqual(numericTypmodOf(scalar), numericTypmodOf(described.scalar))
						assert.deepEqual(capsOf(scalar), capsOf(described.scalar))
						const info = defined(scalar.domain, "the domain")
						assert.equal<string>(info.name, name)
						assert.ok(sameScalarType(info.base, described.scalar))
						assert.ok(Object.isFrozen(declared))
						assert.deepEqual(
							columnForm(declared.column),
							columnForm(described.column),
							"a domain's column reads a cell as its base's does, its host type a claim with no runtime form"
						)
						/** Equal declarations are one identity; another name is another domain, over one base or not. */
						const again = make(name)
						assert.equal(succeeded(fieldIdentity(declared)), succeeded(fieldIdentity(again)))
						assert.notEqual(succeeded(fieldIdentity(declared)), succeeded(fieldIdentity(base)))
						if (other !== name) {
							const renamed = make(other)
							assert.notEqual(succeeded(fieldIdentity(declared)), succeeded(fieldIdentity(renamed)))
							assert.equal(
								sameScalarType(
									scalar,
									succeeded(describeField(renamed, SourceLoc(other, []))).scalar
								),
								false
							)
						}
						if (predicate !== undefined) {
							const unpredicated = admitDomain(name, base, [])
							assert.notEqual(
								succeeded(fieldIdentity(declared)),
								succeeded(fieldIdentity(unpredicated))
							)
							assert.ok(
								sameScalarType(
									scalar,
									succeeded(describeField(unpredicated, SourceLoc(name, []))).scalar
								)
							)
						}
					}),
			oracle: {
				kind: "specification",
				name: "the base's own description, and the field identity text of each declaration"
			},
			budget: { floor: 75, steered: 0 },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/decoder.ts",
					original:
						'\tconst claim = nominal<A, H>()\n\tswitch (base.kind) {\n\t\tcase "convert":\n\t\t\treturn convertColumn(base.conversion)',
					replacement:
						'\tconst claim = nominal<A, H>()\n\tswitch (base.kind) {\n\t\tcase "convert":\n\t\t\treturn convertColumn({ carrier: "text" })',
					why: "A domain's converted column reads its cell as text, so a read of a domain over an integer, a numeric or money delivers its text, never its base's value; its column is no longer its base's and the property fails."
				},
				{
					file: "packages/engine/src/core/decoder.ts",
					original:
						'\t\tcase "text":\n\t\t\treturn Object.freeze({ ...builtMark, kind: "text" })\n\t\tcase "constant":\n\t\t\treturn constants(\n\t\t\t\tmapNonEmpty(base.values, (value) => claim(value)),',
					replacement:
						'\t\tcase "text":\n\t\t\treturn convertColumn({ carrier: "int4" })\n\t\tcase "constant":\n\t\t\treturn constants(\n\t\t\t\tmapNonEmpty(base.values, (value) => claim(value)),',
					why: "A domain over a pattern's text reads its cell as an integer, so a read delivers no text it was written as; its column is no longer its base's and the property fails."
				},
				{
					file: "packages/engine/src/ir/scalar.ts",
					original: "\ta.width === b.width && sameScalarType(a.endpoint, b.endpoint)",
					replacement: "\ta.width !== b.width && sameScalarType(a.endpoint, b.endpoint)",
					why: "Operator mutant (comparison) at packages/engine/src/ir/scalar.ts:868 in sameRange: `===` becomes `!==`; the property fails (lane CATCH, grizzle 0baff5d6)."
				},
				{
					file: "packages/engine/src/scalar/compute/term.ts",
					original:
						'\tentry.kind === "typed" && baseOf(entry.scalarType).carrier !== "bool"\n\t\t? undefined',
					replacement: '\tentry.kind === "typed" && false\n\t\t? undefined',
					why: "A predicate position takes a term its builder typed as no boolean, so a domain's predicate `(v) => v` over an integer is admitted as `v = true`, where the predicate is malformed; the property fails."
				}
			]
		}
	)

/** The public domain as a JavaScript caller calls it: each argument as passed, of whatever type. */
const domainAsCalled = (...args: ReadonlyArray<unknown>): unknown =>
	Reflect.apply(domain, undefined, args)

/** What a key case reaches: its kind, a wild one's by the kind of value. */
const keyFeatureOf = (k: KeyCase): KeyFeature => {
	switch (k.kind) {
		case "own":
			return "an own key"
		case "registered":
			return "a registered key"
		case "wild":
			return `a wild key ${k.wild.kind}`
	}
}

/** A key's value as the caller hands it: its own symbol, a registered one by its name, or the wild value itself. */
const keyOf = (k: KeyCase): unknown => {
	switch (k.kind) {
		case "own":
			return Symbol(k.name)
		case "registered":
			return Symbol.for(k.name)
		case "wild":
			return passed({ kind: "wild", wild: k.wild })
	}
}

/**
 * Domain admission builds exactly from a key of its module's own, a declared name, a descriptor and no extra argument,
 * as the public domain takes them from a JavaScript caller, and refuses the rest: a registered key by the rule the types
 * name, and anything else as malformed.
 *
 * Budget: its suite's count before the conversion (unit/scalar/domain-admission: 1000 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const domainAdmissionBuildsExactlyFromADeclaredNameADescriptorAndNoExtraArgumentAndRefusesTheRestAsMalformed =
	property.explore(admissionSpace, {
		needs: {},
		situations: [
			"live",
			"a string name the declared-name rule refuses",
			...Arr.flatMap(WILD_KINDS, (kind): ReadonlyArray<AdmissionFeature> => [
				`wild name ${kind}`,
				`wild base ${kind}`
			]),
			"extra argument",
			"a registered key",
			"a key that is no symbol"
		] satisfies ReadonlyArray<Reached<AdmissionFeature>>,
		check:
			(_, c: Case<AdmissionFeature>) =>
			({ key, name, base, extra }) =>
				Effect.sync(() => {
					const k = keyOf(key)
					const n = passed(name)
					const b = passed(base)
					/** The public domain as a JavaScript caller calls it, every argument as drawn. */
					const made = (): unknown => domainAsCalled(k, n, b, ...argumentsOf(extra))
					if (typeof k !== "symbol") {
						c.note("a key that is no symbol")
						throwsRefused(made, "MalformedDescription")
						return
					}
					if (Symbol.keyFor(k) !== undefined) {
						c.note("a registered key")
						throwsRefused(made, "Refused")
						return
					}
					if (name.kind === "wild") {
						c.note(`wild name ${name.wild.kind}`)
					}
					if (base.kind === "wild") {
						c.note(`wild base ${base.wild.kind}`)
					}
					if (extra.length > 0) {
						c.note("extra argument")
					}
					if (n === naturalName || n === instantName) {
						throwsRefused(made, "Refused")
						return
					}
					if (isDeclaredName(n) && base.kind === "live" && extra.length === 0) {
						c.note("live")
						const built = made()
						assert.ok(typeof built === "object" && built !== null, "a domain is an object")
						assert.equal(Reflect.get(built, "name"), n)
						assert.equal(Reflect.get(built, "base"), b)
						assert.ok(
							Arr.every(Reflect.ownKeys(built), (p) => Reflect.get(built, p) !== k),
							"a domain never holds its key"
						)
					} else {
						if (name.kind === "live" && base.kind === "live" && extra.length === 0) {
							c.note("a string name the declared-name rule refuses")
						}
						throwsRefused(made, "MalformedDescription")
					}
				}),
		oracle: {
			kind: "specification",
			name: "a key is a symbol of its module's own, which no registry holds; the declared-name rule; and a descriptor a builder made"
		},
		budget: { floor: 250, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: '\tconst owned = admitHostKey(key, "domain key")\n',
				replacement: '\tconst owned = typeof key === "symbol" ? key : Symbol("domain key")\n',
				why: "A domain takes any value for its key, so a JavaScript caller's domain under a value that is no symbol, or under a registered symbol any module reads by its name, is made; the admission property fails at such a key."
			},
			{
				file: "packages/engine/src/scalar/domain.ts",
				original:
					"\t\tcase 1:\n\t\t\treturn { predicate: buildPredicate(predicate, base, domain), facts: [] }\n",
				replacement: "\t\tcase 1:\n\t\t\treturn { predicate: undefined, facts: [] }\n",
				why: "An argument past the base that is no predicate is taken for none, so a domain given one is admitted; the admission property fails."
			}
		]
	})

/**
 * A mint takes only its module's own key: a symbol no registry holds is admitted and its mint returns every value as it
 * is; a registered symbol, which any module reads by its name, is refused by the rule the types name, and anything
 * else is no key.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aMintTakesOnlyItsModulesOwnKeyAndReturnsEveryValueAsItIs = property.explore(keySpace, {
	needs: {},
	situations: [
		"an own key",
		"a registered key",
		...Arr.map(WILD_KINDS, (kind): KeyFeature => `a wild key ${kind}`)
	] satisfies ReadonlyArray<Reached<KeyFeature>>,
	check: (_, c: Case<KeyFeature>) => (k: KeyCase) =>
		Effect.sync(() => {
			c.note(keyFeatureOf(k))
			const key = keyOf(k)
			if (typeof key === "symbol" && Symbol.keyFor(key) === undefined) {
				admitHostKey(key, "mintOf key")
				const probe = { key }
				assert.ok(hostMintOf(key)(probe) === probe, "a mint returns its value as it is")
				return
			}
			if (typeof key === "symbol") {
				const thrown = throwsRefused(() => admitHostKey(key, "mintOf key"), "Refused")
				const rule: Refused =
					"a host's key is a unique symbol: its module's own Symbol(name), never a registered one, which any module reads"
				assert.equal(thrown.reason.refusal, rule)
				return
			}
			throwsRefused(() => admitHostKey(key, "mintOf key"), "MalformedDescription")
		}),
	oracle: {
		kind: "specification",
		name: "a key is a symbol of its module's own, which no registry holds"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/brand.ts",
			original: "\tif (Symbol.keyFor(key) !== undefined) {",
			replacement: '\tif (Symbol.keyFor(key) === "") {',
			why: "A registered symbol, which any module reads by its name, is admitted as a key, so any module mints the values of a domain over it; the property fails at a registered key."
		},
		{
			file: "packages/engine/src/core/brand.ts",
			original: '\tif (typeof key !== "symbol") {',
			replacement: '\tif (typeof key === "number") {',
			why: "A value that is no symbol, a string or an object, passes for a key, so a JavaScript caller's mint over it is made; the property fails at a wild key."
		}
	]
})

/** The rule a registered key is refused by, at mintOf and at every database-side mint. */
const hostKeyRule: Refused =
	"a host's key is a unique symbol: its module's own Symbol(name), never a registered one, which any module reads"

/**
 * A mint the database makes, a cast, a drawn field or an accumulated field, into a consumer's domain takes its key,
 * one symbol no registry holds, as mintOf does: a registered one is refused by the rule the types name, and none, two
 * or a value that is no symbol is malformed. Into natural or bigint, which no consumer owns, it takes no key, and any
 * is malformed. The key's kind is judged, never whose it is, which the types judge (types/fields MintKey).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aDatabaseMintIntoAConsumersDomainTakesItsKeyAndIntoAnyOtherTypeNone = property.explore(
	mintSpace,
	{
		needs: {},
		situations: [
			...Arr.flatMap(mintPositions, (position) =>
				Arr.map(mintTargetsOf(position), (target): MintFeature => `${position} into ${target}`)
			),
			"no key",
			"one key",
			"two keys"
		] satisfies ReadonlyArray<Reached<MintFeature>>,
		check: (_, c: Case<MintFeature>) => (m) =>
			Effect.sync(() => {
				c.note(`${m.position} into ${m.target}`)
				c.note(m.keys.length === 0 ? "no key" : m.keys.length === 1 ? "one key" : "two keys")
				const keys = Arr.map(m.keys, keyOf)
				const verdict = mintVerdictOf(m, keys)
				if (verdict === "made") {
					mintMade(m, keys)
					return
				}
				const thrown = throwsRefused(() => mintMade(m, keys), verdict)
				if (verdict === "Refused") {
					assert.equal(
						thrown.reason._tag === "Refused" ? thrown.reason.refusal : undefined,
						hostKeyRule
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a consumer's domain's values are made in the database under its key alone, every other type's under none"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: "\tif (rest.length !== levels) {",
				replacement: "\tif (rest.length < levels) {",
				why: "A mint into a consumer's domain takes more keys than its chain holds, so a caller's second key is taken where none belongs; the property fails at two keys."
			},
			{
				file: "packages/engine/src/scalar/domain.ts",
				original:
					"const isOwnedName = (name: string): boolean => name !== naturalName && name !== instantName",
				replacement: "const isOwnedName = (name: string): boolean => name !== instantName",
				why: "natural, grizzle's own, is taken for a consumer's domain, so a mint into it asks a key no module holds; the property fails at natural."
			},
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: "\t\tif (rest.length > 0) {",
				replacement: "\t\tif (rest.length > 1) {",
				why: "A mint into natural or bigint takes a key no consumer owns and ignores it; the property fails at one key into a type no consumer owns."
			},
			{
				file: "packages/engine/src/scalar/compute/builders.ts",
				original: "\tadmitMintKey(field.desc, key, call.loc,",
				replacement: "\tadmitMintKey(field.desc, [], call.loc,",
				why: "A cast reads no key it is handed, so a cast into a consumer's domain under its key is refused and one into natural under a key is made; the property fails at a cast."
			},
			{
				file: "packages/engine/src/schema/relation.ts",
				original: '\tadmitMintKey(\n\t\tdescribed.desc,\n\t\trest,\n\t\tbuilderLoc("drawn", []),',
				replacement: '\tadmitMintKey(\n\t\tdescribed.desc,\n\t\t[],\n\t\tbuilderLoc("drawn", []),',
				why: "A drawn field reads no key it is handed, so one of a consumer's domain under its key is refused; the property fails at a drawn field."
			},
			{
				file: "packages/engine/src/schema/relation.ts",
				original:
					'\tadmitMintKey(\n\t\tdescribed.desc,\n\t\trest,\n\t\tbuilderLoc("accumulated", []),',
				replacement:
					'\tadmitMintKey(\n\t\tdescribed.desc,\n\t\t[],\n\t\tbuilderLoc("accumulated", []),',
				why: "An accumulated field reads no key it is handed, so one of a consumer's domain under its key is refused; the property fails at an accumulated field."
			}
		]
	}
)

/**
 * A clock reading bound to a parameter, and a declared function's result, make a consumer's domain's values under its
 * keys alone. A clock binds a parameter of bigint, natural or a consumer's domain over either at any depth of its
 * chain; a clocked member's binding binds it to its unit alone, or to its unit beside a non-empty list of keys, each a
 * symbol no registry holds. A declared function whose result
 * holds a consumer's domain at any depth, a value, rows, one row, rows of rows or a variant's arm, is handed a record
 * of exactly those domains' keys by their names, and one whose result holds none is handed nothing. A registered key
 * is refused by the rule the types name, anything else malformed. Whose each key is, the types judge.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aClockOrADeclaredFunctionMakesAConsumersDomainsValuesUnderItsKeysAlone =
	property.explore(heldSpace, {
		needs: {},
		situations: [
			...Arr.map(heldTargets, (t): HeldFeature => `a clock of ${t}`),
			...Arr.map(heldKeys, (k): HeldFeature => `clock keys ${k}`),
			...Arr.flatMap(resultShapes, (shape) =>
				Arr.map(heldTargets, (t): HeldFeature => `${shape} of ${t}`)
			),
			...Arr.map(heldKeys, (k): HeldFeature => `mints ${k}`)
		] satisfies ReadonlyArray<Reached<HeldFeature>>,
		check: (_, c: Case<HeldFeature>) => (h) =>
			Effect.sync(() => {
				switch (h.kind) {
					case "clock": {
						c.note(`a clock of ${h.target}`)
						const type = succeeded(
							describeField(heldTarget(h.target), SourceLoc("clocked parameter", [])),
							"the target is a descriptor"
						)
						const params: ReadonlyArray<ParamDecl> = [
							{ id: ParamId("now"), name: "now", kind: "scalar", type: type.scalar }
						]
						const bound = clockParams(params, { now: "millis" }, "clocked")
						assert.ok(
							bound.ok,
							"a clock binds a parameter of every int8 type, a domain over another consumer's among them"
						)
						return
					}
					case "clock keys": {
						c.note(`clock keys ${h.keys}`)
						const verdict = clockKeysVerdict(h.keys)
						if (verdict === "made") {
							clockedMade(h.keys)
							return
						}
						const thrown = throwsRefused(() => clockedMade(h.keys), verdict)
						if (verdict === "Refused") {
							assert.equal(
								thrown.reason._tag === "Refused" ? thrown.reason.refusal : undefined,
								hostKeyRule
							)
						}
						return
					}
					case "result": {
						c.note(`${h.shape} of ${h.target}`)
						c.note(`mints ${h.mints}`)
						const verdict = mintsVerdict(h.target, h.mints)
						if (verdict === "made") {
							resultFunction(h)
							return
						}
						const thrown = throwsRefused(() => resultFunction(h), verdict)
						if (verdict === "Refused") {
							assert.equal(
								thrown.reason._tag === "Refused" ? thrown.reason.refusal : undefined,
								hostKeyRule
							)
						}
						return
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "a clock and a declared function's result make a consumer's domain's values under its keys alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/clock.ts",
				original: "const isReadingType = (t: ScalarType): t is Int8Type => isInt8Type(t)",
				replacement:
					"const isReadingType = (t: ScalarType): t is Int8Type =>\n\tisInt8Type(t) && (t.domain === undefined || t.domain.base.domain === undefined)",
				why: "A clock refuses a domain over another consumer's domain, though its binding's entry lists every key of its chain; the property fails at a clock of a domain over a consumer's."
			},
			{
				file: "packages/engine/src/program/workload/value.ts",
				original:
					"\t\t\t\t\t(Object.keys(entry).length !== 2 || !Array.isArray(listed) || listed.length === 0))",
				replacement: "\t\t\t\t\t(Object.keys(entry).length !== 2 || !Array.isArray(listed)))",
				why: "A clocked member's entry takes an empty list of keys; the property fails at one too few."
			},
			{
				file: "packages/engine/src/schema/function.ts",
				original:
					'\t\tObject.keys(record).toSorted(compareCodePoints).join("\\n") !== names.join("\\n")',
				replacement: "\t\tObject.keys(record).length === 0",
				why: "A declared function takes mints that name a domain its result holds none of; the property fails at one too many."
			},
			{
				file: "packages/engine/src/schema/function.ts",
				original:
					"\t\t\treturn [...new Set(t.heading.flatMap((field) => ownedNames(field.type)))].toSorted(",
				replacement: "\t\t\treturn [...new Set(t.heading.flatMap(() => []))].toSorted(",
				why: "A declared function's rows or row of a consumer's domain are read as holding none, so its body makes the domain's values with no key and its keys are refused; the property fails at rows and one row of a domain."
			},
			{
				file: "packages/engine/src/scalar/domain.ts",
				original:
					'\t\tif (d.kind === "domain" && isOwnedName(d.name) && !names.includes(d.name)) {',
				replacement:
					'\t\tif (d === desc && d.kind === "domain" && isOwnedName(d.name) && !names.includes(d.name)) {',
				why: "Only a result's own domain is read, never its base's or a variant arm's, so a domain over a consumer's and a variant's arm take too few keys; the property fails there."
			}
		]
	})

/** What a second declaration under a key shares with the first. */
type KeyFeatureOfTwo = "one key, one name" | "one key, two names" | "two keys"

/** The rule a second domain declared under one key is refused by. */
const oneDomainRule: Refused =
	"a key is one domain's: declare each domain under a key of its own, Symbol(name), as a domain's values are of its key's host type"

/**
 * A key is one domain's: two declarations under one key are one domain where they name it alike, over one base or two,
 * and a second domain under it is refused by the rule, a domain over the first, which is another domain, among them, as
 * the types refuse a domain over another under its base's key (types/fields KeyApart); two keys declare any two
 * domains. Over every choice of one key or two, one name or two, and a second base of int8, of another integer or the
 * first domain, a domain over which is of another name.
 */
export const aKeyDeclaresOneDomain = property.exhaust(
	finite((s) => ({
		sameKey: s.draw(boolean),
		sameName: s.draw(boolean),
		base: s.draw(int(0, 2))
	})),
	{
		box: "one key or two, one name or two, and a second base of int8, int4 or the first domain",
		needs: {},
		situations: ["one key, one name", "one key, two names", "two keys"] satisfies ReadonlyArray<
			Reached<KeyFeatureOfTwo>
		>,
		check:
			(_, c: Case<KeyFeatureOfTwo>) =>
			({ sameKey, sameName, base }) =>
				Effect.sync(() => {
					const key = Symbol("Money")
					const first = domainAsCalled(key, "Usd", int8)
					const oneName = sameName && base !== 2
					const second = (): unknown =>
						domainAsCalled(
							sameKey ? key : Symbol("Other"),
							oneName ? "Usd" : "Eur",
							base === 0 ? int8 : base === 1 ? int4 : first
						)
					if (!sameKey) {
						c.note("two keys")
						second()
						return
					}
					if (oneName) {
						c.note("one key, one name")
						second()
						return
					}
					c.note("one key, two names")
					const thrown = throwsRefused(
						second,
						"Refused",
						"a second domain under one key is refused"
					)
					assert.equal(thrown.reason.refusal, oneDomainRule)
				}),
		oracle: {
			kind: "specification",
			name: "a key is one domain's: one name under it, any two domains under two keys"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: "\tif (declared !== undefined && declared !== name) {\n",
				replacement: "\tif (declared === name && declared !== name) {\n",
				why: "Two domains are declared under one key, so their host types are one type and a value of one is written where the other's belongs; the property fails at one key and two names."
			}
		]
	}
)

/** What a domain states after its base, by each arity and declaration its admission parts. */
const statedCases = [
	"nothing",
	"a predicate",
	"a predicate and a fact",
	"a fact twice",
	"a fact with no predicate",
	"a fact no fact names",
	"an argument past its facts"
] as const

type StatedCase = (typeof statedCases)[number]

/** Each case's arguments after the base, as a JavaScript caller passes them. */
const statedRest = (s: StatedCase): ReadonlyArray<unknown> => {
	const nonzero = (v: ScalarTerm) => computeCore.ne(v, 0n)
	switch (s) {
		case "nothing":
			return []
		case "a predicate":
			return [nonzero]
		case "a predicate and a fact":
			return [nonzero, { proves: ["nonzero"] }]
		case "a fact twice":
			return [nonzero, { proves: ["nonzero", "nonzero"] }]
		case "a fact with no predicate":
			return [undefined, { proves: ["nonzero"] }]
		case "a fact no fact names":
			return [nonzero, { proves: ["nonzero", "positive"] }]
		case "an argument past its facts":
			return [nonzero, { proves: ["nonzero"] }, 1]
	}
}

/**
 * What a domain states after its base is each arity its own case (scalar/domain.ts domainStated), as the types state
 * it (types/fields/constructors.ts DomainStated, test/types/schema/domain-stated.test.ts): nothing, its predicate, or
 * its predicate and the facts it proves, each once, kept; a fact twice refused by the rule the types name; facts with
 * no predicate, a name that is no fact and an argument past the facts malformed, each by its fault. Over every case.
 */
export const whatADomainStatesAfterItsBaseIsEachArityItsOwnCase = property.exhaust(
	finite((s) => s.draw(element(statedCases))),
	{
		box: "a domain stating nothing, a predicate, a predicate and a fact; a fact twice, a fact with no predicate, a fact no fact names and an argument past its facts",
		needs: {},
		situations: statedCases satisfies ReadonlyArray<Reached<StatedCase>>,
		check: (_, c: Case<StatedCase>) => (s: StatedCase) =>
			Effect.sync(() => {
				c.note(s)
				const made = () => admitDomain("Stated", int8, statedRest(s))
				const factsOf = (): unknown => {
					const { scalar } = succeeded(describeField(made(), SourceLoc("Stated", [])))
					return defined(scalar.domain, "the domain").facts
				}
				const faultOf = (): unknown => {
					const { reason } = throwsRefused(made, "MalformedDescription", s)
					return reason.what
				}
				switch (s) {
					case "nothing":
					case "a predicate":
						assert.deepEqual(factsOf(), [])
						return
					case "a predicate and a fact":
						assert.deepEqual(factsOf(), ["nonzero"])
						return
					case "a fact twice":
						assert.equal(
							throwsRefused(made, "Refused", s).reason.refusal,
							"a domain proves each declared fact once"
						)
						return
					case "a fact with no predicate":
						assert.deepEqual(faultOf(), {
							kind: "declaration",
							fault: { kind: "predicateCallback" }
						})
						return
					case "a fact no fact names":
						assert.deepEqual(faultOf(), { kind: "declaration", fault: { kind: "provesFact" } })
						return
					case "an argument past its facts":
						assert.deepEqual(faultOf(), { kind: "declaration", fault: { kind: "domainArity" } })
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "a domain states nothing, its predicate, or its predicate and the facts it proves, each once"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/domain.ts",
				original: "\tif (new Set(proves).size !== proves.length) {\n",
				replacement: "\tif (proves.length < 0) {\n",
				why: "A fact stated twice is refused as no fact rather than by the rule the types name, a MalformedDescription where the caller wrote a lawful fact twice; the property fails at a fact twice."
			}
		]
	}
)
