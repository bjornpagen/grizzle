/**
 * A site whose key fields a UNION's columns bind is keyed once at each choice of its arms (analysis/isolation/borrows.ts
 * keyAt, keyValues, keyChoices, agreeing; facts.ts ReadBinding `union`, UnionRows): every row of a UNION is one arm's,
 * so the fields at its rows hold one arm's bindings together, and a write keyed by them borrows its unit at each arm's
 * key, n keys for n arms, never one arm's field beside another's; fields at two UNIONs' rows hold an arm of each, at
 * every pair; each key once, by its text, a bound key its own site (take) and a lookup's keys its one site's. Before
 * (lane G-BORROWS), each field's UNION was chosen apart and a lookup's keys were every choice of each key field's
 * values, each as often as its arms gave it, so a site's keys were the product of its fields' arms, and a put of one
 * relation of FILL-RC's fill schema, whose fill writer reads its carriers' rows through UNIONs, spent a 1 GB heap in
 * keyChoices' product in ~8 s (census FOUND.md FILL-RC).
 *
 * The box: Item, keyed F = (p, q) or (p, q, r) under unit U at F; one member inserting Item, its arbitration binding each
 * field of F either to a UNION of n parameters (a bound site), or to the field of the row a point lookup of Src finds,
 * Src no role writes, keyed K = (x, y) or (x, y, z) and read at K bound to UNIONs of n parameters (a learned site);
 * every field at one UNION's rows, or the last at a second UNION's; n = 2, 3, 4 arms: 24 cases. And FILL-RC's schema
 * (test/support/families/fill.ts, units "owners"): four mutable relations, R2 and R3 with g = v, counted families R0 to
 * R1 (sum), R1 to R3 (sum), R2 to R3 (count) and R0 to R2 (count), no copies; a put of each relation: 4 cases.
 *
 * Oracle: the specification. The write borrows U at a bound site at F for each key, or at one learned site of Src at K
 * holding them all, the keys being, at one UNION, the n tuples each field at one arm's parameter, and at two, the n²
 * tuples the fields before the last at one arm of the first and the last at one arm of the second; its work, against
 * the same member with every UNION its first arm alone, at most (1 + C) times the keyings (keyAt, C = n at one UNION,
 * n + n² at two: the keying itself, then once at each choice of arms), 1 + n times the values of a lookup's key fields
 * (keyValues: each field's, then each arm's) and n² times the agreements of two fields' choices (agreeing: each value
 * of a later field against each key so far). An admitted schema's every write compiles, so each put of FILL-RC's does.
 *
 * Features: each kind of site, one UNION and two, three fields, four arms; a put of each of FILL-RC's relations.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	armsOf,
	bindingText,
	type MemberFacts,
	type ReadBinding,
	type ReadFact,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import { type KeySite, siteTuples } from "#compiler/core/certificate.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { buildFill, type FillSpec } from "#test/support/families/fill.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A case of the box: the kind of site, how many UNIONs the fields are at, how many fields, how many arms. */
interface Box {
	readonly site: "bound" | "learned"
	readonly unions: "one" | "two"
	readonly fields: 2 | 3
	readonly arms: 2 | 3 | 4
}

type Feature =
	| "a bound site"
	| "a learned site"
	| "every field at one UNION"
	| "a field at a second UNION"
	| "three fields"
	| "four arms"

const boxGen: Gen<Box> = (s) => ({
	site: s.draw(element<Box["site"]>(["bound", "learned"])),
	unions: s.draw(element<Box["unions"]>(["one", "two"])),
	fields: s.draw(element<Box["fields"]>([2, 3])),
	arms: s.draw(element<Box["arms"]>([2, 3, 4]))
})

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

/** Item's key fields, the unit's. */
const itemFields = (box: Box): Arr.NonEmptyReadonlyArray<string> =>
	box.fields === 2 ? ["p", "q"] : ["p", "q", "r"]

/** The fields the site keys: Item's, bound; Src's, learned. */
const keyFields = (box: Box): Arr.NonEmptyReadonlyArray<string> =>
	box.site === "bound" ? itemFields(box) : box.fields === 2 ? ["x", "y"] : ["x", "y", "z"]

const installationOf = (box: Box) =>
	borrowInstallation(
		new Map([
			["Item", relationFacts([itemFields(box)])],
			["Src", relationFacts([keyFields(box)])]
		]),
		[
			new Map([
				["Item", new Set(["SELECT", "INSERT"] as const)],
				["Src", new Set(["SELECT"] as const)]
			])
		],
		new Map([
			["Item", { unit: "U", fields: Arr.map(itemFields(box), (f) => ({ key: f, field: f })) }]
		]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

/**
 * The binding of the key field `field`, the site's `at`-th: a UNION of its parameters `:field0` to `:field{n-1}`, the
 * last field at the second UNION's rows where the case has two; `first`, the first arm's parameter alone.
 */
const keyBinding = (box: Box, field: string, at: number, first: boolean): ReadBinding =>
	first
		? { kind: "param", name: `${field}0` }
		: {
				kind: "union",
				rows: { uses: [], union: box.unions === "two" && at === box.fields - 1 ? 1 : 0 },
				arms: defined(
					armsOf(
						Array.from({ length: box.arms }, (_, i): ReadBinding => ({
							kind: "param",
							name: `${field}${i}`
						}))
					),
					"a UNION of two arms at least"
				)
			}

/** The case's member, every UNION its first arm alone where `first`. */
const memberOf = (box: Box, first: boolean): MemberFacts => {
	const keyed = (fields: Arr.NonEmptyReadonlyArray<string>) =>
		Arr.map(fields, (field, at) => ({ field, by: keyBinding(box, field, at, first) }))
	const item: ReadFact = {
		relation: "Item",
		mode: "arbiter",
		base: "arbiter",
		probes: [],
		own: false,
		columns: [],
		group: {
			bound:
				box.site === "bound"
					? keyed(itemFields(box))
					: Arr.map(itemFields(box), (field) => ({
							field,
							by: { kind: "stored", at: [{ uses: [], read: 1, field }] }
						}))
		}
	}
	const src: ReadFact = {
		relation: "Src",
		mode: "positive",
		base: "positive",
		probes: [],
		own: false,
		columns: [],
		group: { bound: keyed(keyFields(box)) }
	}
	return {
		name: "m",
		statements: [
			{
				writes: [
					{
						relation: "Item",
						op: "insert",
						keyedBy: "arbiter",
						sets: [],
						certain: true,
						carriers: [],
						from: []
					}
				],
				reads: box.site === "bound" ? [item] : [item, src],
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				stashes: false,
				fills: []
			}
		]
	}
}

/** The work the property counts: the keyings, a lookup's key fields' values, two choices' agreements. */
const keyWork = {
	keyAt: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "keyAt" },
	keyValues: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "keyValues" },
	agreeing: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "agreeing" }
} as const

/** A site's keys, each by its fields' bindings. */
const keysText = (site: KeySite): ReadonlyArray<string> =>
	Arr.map(siteTuples(site), (key) =>
		Arr.join(
			Arr.map(
				key,
				(f) => `${f.field}=${f.source.kind === "found" ? "found" : bindingText(f.source)}`
			),
			","
		)
	)

/** The keys the specification states: each field at arm i, the last at arm j of the second UNION where there is one. */
const keysStated = (box: Box): ReadonlyArray<string> => {
	const fields = keyFields(box)
	const arms = Array.from({ length: box.arms }, (_, i) => i)
	const key = (i: number, j: number): string =>
		Arr.join(
			Arr.map(fields, (f, at) => `${f}=:${f}${at === fields.length - 1 ? j : i}`),
			","
		)
	return box.unions === "one"
		? Arr.map(arms, (i) => key(i, i))
		: Arr.flatMap(arms, (i) => Arr.map(arms, (j) => key(i, j)))
}

/**
 * The write at a site a UNION's columns key borrows its unit once at each choice of arms, one arm's binding in every
 * field at its rows, with work linear in the arms of each UNION.
 */
export const aSiteAUnionsColumnsKeyIsKeyedOnceAtEachChoiceOfItsArmsItsWorkLinearInThem =
	property.exhaust(finite(boxGen), {
		box: "an insert of Item under U at F = (p, q[, r]), its arbitration binding F to UNIONs of 2, 3 or 4 parameters, or to Src's fields at the row Src's point lookup finds at K = (x, y[, z]) bound so; every field at one UNION's rows or the last at a second's",
		needs: {},
		situations: [
			"a bound site",
			"a learned site",
			"every field at one UNION",
			"a field at a second UNION",
			"three fields",
			"four arms"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (box) =>
			Effect.gen(function* () {
				c.note(box.site === "bound" ? "a bound site" : "a learned site")
				c.note(box.unions === "one" ? "every field at one UNION" : "a field at a second UNION")
				if (box.fields === 3) {
					c.note("three fields")
				}
				if (box.arms === 4) {
					c.note("four arms")
				}
				const at = installationOf(box)
				const [proof, work] = yield* callCounts(
					Effect.sync(() => memberBorrows(memberOf(box, false), at)),
					keyWork
				)
				const [, base] = yield* callCounts(
					Effect.sync(() => memberBorrows(memberOf(box, true), at)),
					keyWork
				)
				const name = `${box.site}, ${box.unions} UNION, ${box.fields} fields, ${box.arms} arms`
				assert.deepEqual(
					Arr.map(proof.faults, (f) => f.kind),
					[],
					`${name}: no fault`
				)
				const borrow = defined(proof.borrows[0], `${name}: the write borrows U`)
				assert.equal(proof.borrows.length, 1, `${name}: one borrow`)
				assert.equal(borrow.mode, "exclusive", `${name}: the insert's borrow`)
				const stated = keysStated(box)
				assert.equal(
					borrow.keys.length,
					box.site === "bound" ? stated.length : 1,
					`${name}: a bound site at each key, or one learned site at every key`
				)
				for (const site of borrow.keys) {
					assert.equal(site.kind, box.site, `${name}: the site's kind`)
					if (site.kind === "learned") {
						assert.equal(site.relation, "Src", `${name}: the lookup the site learns its key from`)
					}
				}
				assertThat(
					Arr.flatMap(borrow.keys, keysText),
					setOf(stated),
					`${name}: one key at each choice of arms, each once`
				)
				const choices = box.unions === "one" ? box.arms : box.arms + box.arms * box.arms
				assert.ok(
					work.keyAt <= base.keyAt * (1 + choices),
					`${name}: ${work.keyAt} keyings, against ${base.keyAt} at the first arms, at most ${1 + choices} times`
				)
				assert.ok(
					work.keyValues <= base.keyValues * (1 + box.arms),
					`${name}: ${work.keyValues} values of a lookup's key fields, against ${base.keyValues}, at most ${1 + box.arms} times`
				)
				assert.ok(
					work.agreeing <= base.agreeing * box.arms * box.arms,
					`${name}: ${work.agreeing} agreements of two choices, against ${base.agreeing}, at most ${box.arms * box.arms} times`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a key per choice of arms of the UNIONs the site's fields are at, each bound key its own site and a lookup's all at its one, and the work at most linear in each UNION's arms against the first arms alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\trows: JSON.stringify([frame.base, [...frame.uses, ...one.rows.uses], one.rows.union]),\n",
				replacement:
					"\t\t\t\t\trows: JSON.stringify([standing.lane, frame.base, [...frame.uses, ...one.rows.uses], one.rows.union]),\n",
				why: "Each field's UNION's rows are its own, so no two fields agree on an arm: a site is keyed at the product of its fields' arms, one arm's field beside another's, n^k keys where the rows hold n, and the keyings grow with the product."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\tconst choice = agreeing(one.choice, value.choice)\n",
				replacement: "\t\t\t\t\tconst choice = new Map([...one.choice, ...value.choice])\n",
				why: "A lookup's key fields' values are joined whatever arms they take: Src's learned site is keyed at x of one arm beside y of another, keys no row of the UNION holds."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t: mapArms(union.arms, (_, arm) =>\n",
				replacement: "\t\t\t: mapArms([union.arms[0], union.arms[1]], (_, arm) =>\n",
				why: "A bound site is keyed at the first two arms of a UNION alone: a third arm's rows lie at a key no lock holds."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tfor (const [i, arm] of union.arms.entries()) {\n",
				replacement: "\tfor (const [i, arm] of union.arms.slice(0, 2).entries()) {\n",
				why: "A lookup's key field takes the values of the first two arms of a UNION alone: Src's row at a third arm's key is learned at no site."
			}
		]
	})

type FillFeature = "a put of R0" | "a put of R1" | "a put of R2" | "a put of R3"

/** FILL-RC's schema (census FOUND.md): four mutable relations, two of them with g = v, four counted families. */
const fillSpec: FillSpec = {
	relations: [
		{ mutable: true, generated: { kind: "none" } },
		{ mutable: true, generated: { kind: "none" } },
		{ mutable: true, generated: { kind: "v" } },
		{ mutable: true, generated: { kind: "v" } }
	],
	families: [
		{ kind: "counted", owner: 0, member: 1, fold: "sum" },
		{ kind: "counted", owner: 1, member: 3, fold: "sum" },
		{ kind: "counted", owner: 2, member: 3, fold: "count" },
		{ kind: "counted", owner: 0, member: 2, fold: "count" }
	],
	copies: [],
	steps: [],
	units: "owners"
}

/**
 * A put of each relation of FILL-RC's schema compiles, its fill writer's carriers read through UNIONs keyed once at
 * each choice of their arms, where a product of each key field's arms spent the heap.
 */
export const aPutOfEachRelationOfFillRcsSchemaCompiles = property.exhaust(
	finite((s) => s.draw(element(["R0", "R1", "R2", "R3"] as const))),
	{
		box: "FILL-RC's schema: four mutable relations, R2 and R3 with g = v, counted R0 to R1 (sum), R1 to R3 (sum), R2 to R3 (count), R0 to R2 (count), units at the owners; a put of each relation",
		needs: {},
		situations: [
			"a put of R0",
			"a put of R1",
			"a put of R2",
			"a put of R3"
		] satisfies ReadonlyArray<Reached<FillFeature>>,
		check: (_, c: Case<FillFeature>) => (which) =>
			Effect.sync(() => {
				c.note(`a put of ${which}`)
				const fill = buildFill(fillSpec)
				const schema = fill.rename("Fill")
				const artifacts = succeeded(
					testArtifacts(schema, testCompile),
					"FILL-RC's schema is admitted"
				)
				const relation = defined(fill.relations[which], `the relation ${which}`)
				succeeded(
					compileWrite(
						checking(schema),
						descOf(ChangeSet.empty(schema).put(relation, [])),
						writeOver(artifacts)
					),
					`a put of ${which} compiles`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an admitted schema's every write compiles"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst [first, ...rest] = fields\n\tconst joined = rest.reduce<",
				replacement:
					"\tconst [first, ...rest] = fields\n\treturn rest.reduce((keys, f) => keys.flatMap((key) => f.values.map((value) => [...key, { field: f.field, source: value.value }])), first.values.map((value) => [{ field: first.field, source: value.value }]))\n\tconst joined = rest.reduce<",
				why: "A lookup's keys are every choice of each key field's values, whatever arms they take and each as often as its arms give it, as at main: the keys of the sites R2's put learns through its fill carriers multiply at each found site, and its compile spends its worker past its bound (census FOUND.md FILL-RC)."
			}
		]
	}
)
