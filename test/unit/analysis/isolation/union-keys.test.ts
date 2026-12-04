/**
 * A field bound to a UNION's column is bound at each of its arms' keys (analysis/isolation/borrows.ts keyOf, keyAt,
 * facts.ts ReadBinding `union`): every row the UNION yields holds one arm's value, so a write at it borrows the unit at
 * each arm's key, a parameter's, or a learned point lookup's row's field, and leaves its key where any arm binds none.
 * Before, a union named only bindings the call holds by itself, and metis's save and answer, whose ResponseSnapshot rows
 * come from a UNION of two arms each reading the sitting's TestSession, faulted `key` at Learner (lane GREEN6).
 *
 * The box: Attr, keyed (package, path) under the unit Package at its field package; one member inserting Attr, its
 * arbitration binding package to a union of two of: :a, :b, Src's package at Src's key :id (a relation no role writes,
 * so a learned lookup), Src's package at its non-key note :n (no lookup): 6 cases.
 *
 * Oracle: the specification. The write borrows Package at each arm's key, in arm order, where every arm binds one; else
 * it faults `key` and borrows nothing.
 *
 * Features: each arm kind, with an arm that binds no key and without.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	type ReadBinding,
	type ReadFact,
	bindingText,
	type MemberFacts,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"

/** A union arm: a parameter, Src's field at its key, Src's field at a non-key column. */
type Member = ":a" | ":b" | "Src at its key" | "Src at a non-key column"

type Feature = Member | "an arm binds no key"

/** Two distinct arms, in arm order. */
const caseGen: Gen<readonly [Member, Member]> = (s) =>
	s.draw(
		element([
			[":a", ":b"],
			[":a", "Src at its key"],
			[":a", "Src at a non-key column"],
			[":b", "Src at its key"],
			[":b", "Src at a non-key column"],
			["Src at its key", "Src at a non-key column"]
		] as const)
	)

const relationFacts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: []
})

const installation = borrowInstallation(
	new Map([
		["Attr", relationFacts([["package", "path"]])],
		["Src", relationFacts([["id"]])]
	]),
	[
		new Map([
			["Attr", new Set(["SELECT", "INSERT"] as const)],
			["Src", new Set(["SELECT"] as const)]
		])
	],
	new Map([["Attr", { unit: "Package", fields: [{ key: "package", field: "package" }] }]]),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

/** Src's read at a key (`id = :id`) or at a non-key column (`note = :n`), its place among the statement's reads. */
const srcRead = (keyed: boolean): ReadFact => ({
	relation: "Src",
	mode: "positive",
	base: "positive",
	probes: [],
	own: false,
	columns: [],
	group: {
		bound: [
			keyed
				? { field: "id", by: { kind: "param", name: "id" } }
				: { field: "note", by: { kind: "param", name: "n" } }
		]
	}
})

/** Whether an arm reads Src. */
const readsSrc = (m: Member): boolean => m === "Src at its key" || m === "Src at a non-key column"

/** The binding of the pair's arm at `i`, its Src read, if any, after the arbitration and the first arm's. */
const bindingOf = (pair: readonly [Member, Member], i: 0 | 1): ReadBinding => {
	const m = pair[i]
	switch (m) {
		case ":a":
			return { kind: "param", name: "a" }
		case ":b":
			return { kind: "param", name: "b" }
		case "Src at its key":
		case "Src at a non-key column":
			return {
				kind: "stored",
				at: [{ uses: [], read: i === 1 && readsSrc(pair[0]) ? 2 : 1, field: "package" }]
			}
	}
}

const memberOf = (pair: readonly [Member, Member]): MemberFacts => ({
	name: "m",
	statements: [
		{
			writes: [
				{
					relation: "Attr",
					op: "insert",
					keyedBy: "arbiter",
					sets: [],
					certain: true,
					carriers: [],
					from: []
				}
			],
			reads: [
				{
					relation: "Attr",
					mode: "arbiter",
					base: "arbiter",
					probes: [],
					own: false,
					columns: [],
					group: {
						bound: [
							{
								field: "package",
								by: {
									kind: "union",
									rows: { uses: [], union: 0 },
									arms: [bindingOf(pair, 0), bindingOf(pair, 1)]
								}
							},
							{ field: "path", by: { kind: "param", name: "path" } }
						]
					}
				},
				...Arr.flatMap(pair, (m) => (readsSrc(m) ? [srcRead(m === "Src at its key")] : []))
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false,
			fills: []
		}
	]
})

/**
 * A borrow as the comparison reads it: its mode and each site, a bound site by its keys' fields, the keys apart, any
 * other by its kind.
 */
const borrowText = (b: Borrow): string =>
	`${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? Arr.join(
						Arr.map(k.keys, (key) =>
							Arr.join(
								Arr.map(
									key,
									(f) => `${f.field}=${f.source.kind === "found" ? "found" : bindingText(f.source)}`
								),
								","
							)
						),
						" | "
					)
				: `${k.kind} ${k.relation}`
		),
		";"
	)}`

/** The site the specification says an arm keys Package at, none for one that binds no key. */
const siteOf = (m: Member): string | undefined => {
	switch (m) {
		case ":a":
		case ":b":
			return `package=${m}`
		case "Src at its key":
			return "learned Src"
		case "Src at a non-key column":
			return undefined
	}
}

/** A write at a UNION's column borrows the unit at each arm's key, or faults where an arm binds none. */
export const aFieldBoundToAUnionsColumnIsBoundAtEachArmsKey = property.exhaust(finite(caseGen), {
	box: "an insert of Attr under Package(package), its arbitration binding package to a union of two of :a, :b, Src's package at Src's key, Src's package at a non-key column",
	needs: {},
	situations: [
		":a",
		":b",
		"Src at its key",
		"Src at a non-key column",
		"an arm binds no key"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, k: PropertyCase<Feature>) => (pair: readonly [Member, Member]) =>
		Effect.sync(() => {
			for (const m of pair) {
				k.note(m)
			}
			const sites = Arr.flatMap(pair, (m) => {
				const site = siteOf(m)
				return site === undefined ? [] : [site]
			})
			const held = sites.length === pair.length
			if (!held) {
				k.note("an arm binds no key")
			}
			const proof = memberBorrows(memberOf(pair), installation)
			assert.deepEqual(
				Arr.map(proof.faults, (f) => f.kind),
				held ? [] : ["key"],
				`${Arr.join(pair, " | ")}: the write's key fault`
			)
			assert.deepEqual(
				Arr.map(proof.borrows, borrowText),
				held ? [`exclusive ${Arr.join(sites, ";")}`] : [],
				`${Arr.join(pair, " | ")}: the write's borrow of Package`
			)
		}),
	oracle: {
		kind: "specification",
		name: "a union's column keys the unit at each arm's key, none where an arm binds none"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\t\t\t\t\tkeyAt(at, reach, place, bys, new Map([...choice, [union.rows, arm]]))\n",
			replacement:
				"\t\t\t\t\tkeyAt(at, reach, place, bys, new Map([...choice, [union.rows, 0]]))\n",
			why: "Every choice of a UNION's arm takes its first: the write borrows Package at the first arm's key alone, the second's rows unlocked, or keys the rows where the second binds none; the property fails."
		}
	]
})
