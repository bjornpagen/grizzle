/**
 * A site whose key fields a UNION's columns bind is keyed once at each choice of its arms (analysis/isolation/borrows.ts
 * keyAt, keyValues, keyChoices, agreeing; facts.ts ReadBinding `union`, UnionRows): every row of a UNION is one arm's,
 * so the fields at its rows hold one arm's bindings together, and a write keyed by them borrows its unit at each arm's
 * key, n keys for n arms, never one arm's field beside another's; fields at two UNIONs' rows hold an arm of each, at
 * every pair; each key once, by its text, a bound key its own site (take) and a lookup's keys its one site's. Before
 * (lane G-BORROWS), each field's UNION was chosen apart and a lookup's keys were every choice of each key field's
 * values, each as often as its arms gave it, so a site's keys were the product of its fields' arms, and a put of one
 * relation of FILL-RC's fill schema, whose fill writer reads its carriers' rows through UNIONs, spent a 1 GB heap in
 * keyChoices' product in ~8 s (census FOUND.md FILL-RC). And a site at UNIONs nested in each other's arms was keyed at
 * every choice of every UNION's arm, the product of them all, so a put of R1 of the fill whose units each count the
 * rows of the one before never compiled (census FOUND.md FILL-ORDER-UNIT-HANG): a UNION's arms that bind no key are now
 * keyed together, and an arm of a UNION split for its arms that bind none splits only the UNIONs it reaches (keyUnder).
 *
 * The box: Item, keyed F = (p, q) or (p, q, r) under unit U at F; one member inserting Item, its arbitration binding each
 * field of F either to a UNION of n parameters (a bound site), or to the field of the row a point lookup of Src finds,
 * Src no role writes, keyed K = (x, y) or (x, y, z) and read at K bound to UNIONs of n parameters (a learned site);
 * every field at one UNION's rows, or the last at a second UNION's; n = 2, 3, 4 arms: 24 cases. And the nested box:
 * Item keyed F = (p, q) under U at F, its arbitration binding p to a UNION A of n arms, its first `:p0` or like the
 * rest, each other the field p of the rows two reads X and Y of Src find, X binding it to a UNION B and Y to a UNION
 * C, each of n arms, each arm the field p of the row a point lookup of Src finds at K = (k); q the field q of the row
 * each of B's lookups finds, held at :q; n = 2, 3, 4, the first arm a parameter or not: 6 cases. And the crossed box:
 * p bound to a UNION of a UNION of `:p0` and the field c0 of the row Src's point lookup at K = (s) finds, and c0; q
 * the same of `:q0` and c1; p's outer UNION q's inner and its inner q's outer, or both alike: 2 cases. And FILL-RC's
 * schema (test/support/families/fill.ts, units "owners"): four mutable relations, R2 and R3 with g = v, counted
 * families R0 to R1 (sum), R1 to R3 (sum), R2 to R3 (count) and R0 to R2 (count), no copies; a put of each relation: 4
 * cases. And the fill order's (units "owners"): three mutable relations with g = v, R0 to R1 ordered (count) and
 * counted (sum), R1 to R2 counted (sum), R2's family copying R0's drawn index along its owner axis; a put of each
 * relation: 3 cases.
 *
 * Oracle: the specification. The write borrows U at a bound site at F for each key, or at one learned site of Src at K
 * holding them all, the keys being, at one UNION, the n tuples each field at one arm's parameter, and at two, the n²
 * tuples the fields before the last at one arm of the first and the last at one arm of the second; its work, against
 * the same member with every UNION its first arm alone, at most (1 + C) times the choices keyed (keyUnder, C = n at one
 * UNION, n + n² at two: the choice of none, then each choice of arms), 1 + n times the values of a lookup's key fields
 * (keyValues: each field's, then each arm's) and n² times the agreements of two fields' choices (agreeing: each value
 * of a later field against each key so far). The nested box's write borrows U at the bound site p = :p0, q = :q where
 * A's first arm is a parameter, and at the learned site of each of B's lookups at its k: under each of A's other arms
 * each arm of B finds a lookup that keys both fields, so C is not split under it; the choices it keys (keyUnder) at
 * most the product over the fields of one more than the arms of every UNION each reaches, as often as it reaches it: p
 * reaches A's n and, under each of A's l lookup arms, B's n and C's n, q none, so 1 + n + 2nl, where an arm of B
 * splitting C as well keys 1 + n + n² choices under each lookup arm of A, against 1 + n, past it at every n. The
 * crossed box's at the bound site p = :p0, q = :q0, the rows at both UNIONs' first arms, and at Src's learned site at
 * s = :s, every other row's. An admitted schema's every write compiles, so each put of FILL-RC's does, and each of the
 * fill order's.
 *
 * Features: each kind of site, one UNION and two, three fields, four arms; sibling UNIONs nested in a lookup arm beside
 * a parameter arm and beside none, four arms; UNIONs nested crossed and alike; a put of each of FILL-RC's relations and
 * of each of the fill order's.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	borrowInstallation,
	memberBorrows,
	keyValueText
} from "#compiler/analysis/isolation/borrows.ts"
import {
	armsOf,
	type FieldBinding,
	type MemberFacts,
	type ReadBinding,
	type ReadFact,
	type RelationFacts,
	type StoredField
} from "#compiler/analysis/isolation/facts.ts"
import { type KeySite, siteTuples } from "#compiler/core/certificate.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { buildFill, type FillSpec } from "#test/support/families/fill.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { storedClass } from "#test/support/stored-class.ts"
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

/** Item keyed `item`, the unit U's key, and Src keyed `src`, which no role writes. */
const installationOf = (
	item: Arr.NonEmptyReadonlyArray<string>,
	src: Arr.NonEmptyReadonlyArray<string>
) =>
	borrowInstallation(
		new Map([
			["Item", relationFacts([item])],
			["Src", relationFacts([src])]
		]),
		[
			new Map([
				["Item", new Set(["SELECT", "INSERT"] as const)],
				["Src", new Set(["SELECT"] as const)]
			])
		],
		new Map([["Item", { unit: "U", fields: Arr.map(item, (f) => ({ key: f, field: f })) }]]),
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

/** Item's arbitration, binding `bound`. */
const itemRead = (bound: Arr.NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation: "Item",
	mode: "arbiter",
	base: "arbiter",
	probes: [],
	columns: [],
	bound
})

/** A point lookup of Src, binding `bound`. */
const srcRead = (bound: Arr.NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation: "Src",
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	bound
})

/** The field `field` of the row the statement's `read`-th read finds. */
const storedAt = (read: number, field: string): StoredField => ({ uses: [], read, field })

/** A member of one statement of `reads`, inserting Item at the key its arbitration, the first, binds. */
const inserting = (reads: ReadonlyArray<ReadFact>): MemberFacts => ({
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
					joined: []
				}
			],
			reads,
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			stashes: false,
			fills: []
		}
	]
})

/** The case's member, every UNION its first arm alone where `first`. */
const memberOf = (box: Box, first: boolean): MemberFacts => {
	const keyed = (fields: Arr.NonEmptyReadonlyArray<string>) =>
		Arr.map(fields, (field, at) => ({ field, by: keyBinding(box, field, at, first) }))
	const item = itemRead(
		box.site === "bound"
			? keyed(itemFields(box))
			: Arr.map(itemFields(box), (field) => ({
					field,
					by: { kind: "stored", at: storedAt(1, field) }
				}))
	)
	return inserting(box.site === "bound" ? [item] : [item, srcRead(keyed(keyFields(box)))])
}

/** The work the property counts: the choices keyed, a lookup's key fields' values, two choices' agreements. */
const keyWork = {
	keyUnder: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "keyUnder" },
	keyValues: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "keyValues" },
	agreeing: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "agreeing" }
} as const

/** A site's keys, each by its fields' bindings. */
const keysText = (site: KeySite): ReadonlyArray<string> =>
	Arr.map(siteTuples(site), (key) =>
		Arr.join(
			Arr.map(
				key,
				(f) => `${f.field}=${f.source.kind === "found" ? "found" : keyValueText(f.source)}`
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
		needs: { calls: callCounting },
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
				const at = installationOf(itemFields(box), keyFields(box))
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
					work.keyUnder <= base.keyUnder * (1 + choices),
					`${name}: ${work.keyUnder} choices keyed, against ${base.keyUnder} at the first arms, at most ${1 + choices} times`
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
				original: "\t\t\t\t\t\t\tunion.arms.flatMap((_, i) =>\n",
				replacement: "\t\t\t\t\t\t\tunion.arms.slice(0, 2).flatMap((_, i) =>\n",
				why: "A bound site is keyed at the first two arms of a UNION alone: a third arm's rows lie at a key no lock holds."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst each = union.arms.map((arm, i) =>\n",
				replacement: "\tconst each = union.arms.slice(0, 2).map((arm, i) =>\n",
				why: "A lookup's key field takes the values of the first two arms of a UNION alone: Src's row at a third arm's key is learned at no site."
			}
		]
	})

/** A case of the nested box: the arms of each UNION, and whether A's first arm is a parameter or like the rest. */
interface Nest {
	readonly arms: 2 | 3 | 4
	readonly first: "parameter" | "lookup"
}

type NestFeature = "a parameter arm" | "every arm a lookup's" | "four arms"

const nestGen: Gen<Nest> = (s) => ({
	arms: s.draw(element<Nest["arms"]>([2, 3, 4])),
	first: s.draw(element<Nest["first"]>(["parameter", "lookup"]))
})

/** A UNION of `arms` at the rows of the statement's UNION `rows`. */
const unionOf = (rows: number, arms: ReadonlyArray<ReadBinding>): ReadBinding => ({
	kind: "union",
	rows: { uses: [], union: rows },
	arms: defined(armsOf(arms), "a UNION of two arms at least")
})

/**
 * The nested box's member, its reads in order: Item's arbitration, binding p to A (UNION 0), its first arm `:p0` or
 * like the rest, each other the field p of the rows X and Y find, and q to the field q of the row each Z_j finds; X,
 * binding p to B (UNION 1), its j-th arm the field p of the row Z_j finds; Y, binding p to C (UNION 2), its k-th arm
 * W_k's; each Z_j, Src's point lookup at k = :z{j}, q = :q; each W_k, at k = :w{k}.
 */
const nestMember = (nest: Nest): MemberFacts => {
	const lookups = (from: number): ReadonlyArray<ReadBinding> =>
		Array.from({ length: nest.arms }, (_, j): ReadBinding => ({
			kind: "stored",
			at: storedAt(from + j, "p")
		}))
	const zs = 3
	const ws = zs + nest.arms
	const siblings: ReadBinding = {
		kind: "class",
		members: [
			{ kind: "stored", at: storedAt(1, "p") },
			{ kind: "stored", at: storedAt(2, "p") }
		]
	}
	return inserting([
		itemRead([
			{
				field: "p",
				by: unionOf(
					0,
					Array.from({ length: nest.arms }, (_, i): ReadBinding =>
						i === 0 && nest.first === "parameter" ? { kind: "param", name: "p0" } : siblings
					)
				)
			},
			{
				field: "q",
				by: storedClass([
					storedAt(zs, "q"),
					...Array.from({ length: nest.arms - 1 }, (_, j) => storedAt(zs + 1 + j, "q"))
				])
			}
		]),
		srcRead([{ field: "p", by: unionOf(1, lookups(zs)) }]),
		srcRead([{ field: "p", by: unionOf(2, lookups(ws)) }]),
		...Array.from({ length: nest.arms }, (_, j) =>
			srcRead([
				{ field: "k", by: { kind: "param", name: `z${j}` } },
				{ field: "q", by: { kind: "param", name: "q" } }
			])
		),
		...Array.from({ length: nest.arms }, (_, k) =>
			srcRead([{ field: "k", by: { kind: "param", name: `w${k}` } }])
		)
	])
}

/** A site by its kind and keys. */
const siteText = (site: KeySite): string => `${site.kind} ${Arr.join(keysText(site), "|")}`

/** The sites the nested box states: p = :p0, q = :q bound where A's first arm is a parameter; each Z_j's, learned. */
const nestSites = (nest: Nest): ReadonlyArray<string> => [
	...(nest.first === "parameter" ? ["bound p=:p0,q=:q"] : []),
	...Array.from({ length: nest.arms }, (_, j) => `learned k=:z${j}`)
]

/**
 * The choices the nested box's site keys at most: the product over its fields of one more than the arms of every UNION
 * each reaches, as often as it reaches it: p reaches A's n and, under each of A's lookup arms, B's n and C's n; q none.
 */
const choicesBound = (nest: Nest): number => {
	const lookupArms = nest.first === "parameter" ? nest.arms - 1 : nest.arms
	const reached = { p: nest.arms + lookupArms * 2 * nest.arms, q: 0 }
	return (1 + reached.p) * (1 + reached.q)
}

/**
 * A site at sibling UNIONs nested in the arms of another keys each row at the lookup the first arm it is split at
 * finds, an arm split for the arms that bind no key splitting only the UNIONs it reaches, so it keys at most the
 * product over its fields of one more than the arms of every UNION each reaches.
 */
export const aSiteAtSiblingUnionsNestedInAnArmKeysWithinTheProductOfOneMoreThanEachFieldsArms =
	property.exhaust(finite(nestGen), {
		box: "an insert of Item under U at F = (p, q); p bound to a UNION A of n arms, its first :p0 or like the rest, each other the field p of the rows two reads X and Y of Src find, X binding it to a UNION B, Y to a UNION C, each of n arms each the field p of the row a point lookup of Src finds at K = (k); q the field q of the row each of B's lookups finds, held at :q; n = 2, 3, 4",
		needs: { calls: callCounting },
		situations: ["a parameter arm", "every arm a lookup's", "four arms"] satisfies ReadonlyArray<
			Reached<NestFeature>
		>,
		check: (_, c: Case<NestFeature>) => (nest) =>
			Effect.gen(function* () {
				c.note(nest.first === "parameter" ? "a parameter arm" : "every arm a lookup's")
				if (nest.arms === 4) {
					c.note("four arms")
				}
				const [proof, work] = yield* callCounts(
					Effect.sync(() => memberBorrows(nestMember(nest), installationOf(["p", "q"], ["k"]))),
					keyWork
				)
				const name = `${nest.arms} arms, A's first ${nest.first === "parameter" ? "a parameter" : "a lookup arm"}`
				assert.deepEqual(
					Arr.map(proof.faults, (f) => f.kind),
					[],
					`${name}: no fault`
				)
				const borrow = defined(proof.borrows[0], `${name}: the write borrows U`)
				assert.equal(proof.borrows.length, 1, `${name}: one borrow`)
				assertThat(
					Arr.map(borrow.keys, siteText),
					setOf(nestSites(nest)),
					`${name}: the parameter arm's bound site and each of B's lookups' learned site`
				)
				const bound = choicesBound(nest)
				assert.ok(
					work.keyUnder <= bound,
					`${name}: ${work.keyUnder} choices keyed, at most ${bound}, one more than the arms p reaches`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a bound site at the parameter arm and a learned site at each lookup an arm of B finds, keying at most the product over the fields of one more than the arms of every UNION each reaches"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '(level === "every" || level.has(u.rows)) && u.arms',
				replacement: "true && u.arms",
				why: "An arm of a UNION split for its arms that bind none splits every UNION, not only those it reaches: each arm of B splits C before the lookup that keys it, 10 choices at two arms where 7 bound them, 66 at four against 29; the fill order's put of R1 keys 1006499 choices over 1038 keyings in 210 s, where it keys 17178 in 3 s (census FOUND.md FILL-ORDER-UNIT-HANG)."
			}
		]
	})

/** A case of the crossed box: whether p's outer UNION is q's inner one, or each field's outer UNION is one. */
type Nesting = "crossed" | "alike"

type NestingFeature = "UNIONs nested crossed" | "UNIONs nested alike"

/**
 * The crossed box's member: Item's arbitration binding p to a UNION of a UNION of `:p0` and the field c0 of the row
 * Src's point lookup at s = :s finds, and c0 again; q to the same of `:q0` and c1; p's outer UNION q's inner where
 * `crossed`, else the outer UNION of each at one UNION's rows and the inner at another's.
 */
const crossedMember = (nesting: Nesting): MemberFacts => {
	const nested = (outer: number, inner: number, param: string, field: string): ReadBinding => {
		const lookup: ReadBinding = { kind: "stored", at: storedAt(1, field) }
		return unionOf(outer, [unionOf(inner, [{ kind: "param", name: param }, lookup]), lookup])
	}
	return inserting([
		itemRead([
			{
				field: "p",
				by: nesting === "crossed" ? nested(1, 0, "p0", "c0") : nested(0, 1, "p0", "c0")
			},
			{ field: "q", by: nested(0, 1, "q0", "c1") }
		]),
		srcRead([{ field: "s", by: { kind: "param", name: "s" } }])
	])
}

/**
 * A site at two UNIONs each nested in an arm of the other keys the rows at both first arms at their parameters, the
 * arm of the split that binds them through the other UNION keyed at that arm, and every other row at Src's lookup.
 */
export const aSiteAtUnionsNestedCrossedKeysTheRowsAtBothFirstArmsAtTheirParameters =
	property.exhaust(
		finite((s) => s.draw(element<Nesting>(["crossed", "alike"]))),
		{
			box: "an insert of Item under U at F = (p, q); p bound to a UNION of a UNION of :p0 and the field c0 of the row Src's point lookup at s = :s finds, and c0; q to the same of :q0 and c1; p's outer UNION q's inner and its inner q's outer, or both alike",
			needs: {},
			situations: ["UNIONs nested crossed", "UNIONs nested alike"] satisfies ReadonlyArray<
				Reached<NestingFeature>
			>,
			check: (_, c: Case<NestingFeature>) => (nesting) =>
				Effect.sync(() => {
					c.note(nesting === "crossed" ? "UNIONs nested crossed" : "UNIONs nested alike")
					const proof = memberBorrows(crossedMember(nesting), installationOf(["p", "q"], ["s"]))
					assert.deepEqual(
						Arr.map(proof.faults, (f) => f.kind),
						[],
						`${nesting}: no fault`
					)
					const borrow = defined(proof.borrows[0], `${nesting}: the write borrows U`)
					assert.equal(proof.borrows.length, 1, `${nesting}: one borrow`)
					assertThat(
						Arr.map(borrow.keys, siteText),
						setOf(["bound p=:p0,q=:q0", "learned s=:s"]),
						`${nesting}: the rows at both first arms at their parameters, every other at Src's lookup`
					)
				}),
			oracle: {
				kind: "specification",
				name: "the rows at both UNIONs' first arms keyed at :p0 and :q0, every other row at Src's lookup"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/analysis/isolation/borrows.ts",
					original: "? [() => keyUnder(new Map([...choice, [union.rows, i]]), spent, level)]",
					replacement:
						'? [() => chosenAts(reach, armAt(union, i), new Map([...choice, [union.rows, i]])).some((a) => a.kind === "union" && unions.some((u) => u.rows === a.rows)) && !chosenAts(reach, armAt(union, i), new Map([...choice, [union.rows, i]])).some((a) => a.kind === "source") ? keyUnder(choice, new Map([...spent, [union.rows, rest]]), level) : keyUnder(new Map([...choice, [union.rows, i]]), spent, level)]',
					why: "An arm of the split that binds a key only through a UNION the site's other field is at is keyed with the arms that bind none: p's outer UNION's first arm reaches q's outer UNION, so the rows at both first arms, :p0 beside :q0, lie at no key a lock holds."
				}
			]
		}
	)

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

type OrderFeature = "a put of R0" | "a put of R1" | "a put of R2"

/**
 * The fill order's schema whose units each count the rows of the one before (census FOUND.md FILL-ORDER-UNIT-HANG):
 * three mutable relations with g = v, R0 to R1 ordered (count) and counted (sum), R1 to R2 counted (sum), R2's family
 * copying R0's drawn index along its owner axis.
 */
const orderSpec: FillSpec = {
	relations: [
		{ mutable: true, generated: { kind: "v" } },
		{ mutable: true, generated: { kind: "v" } },
		{ mutable: true, generated: { kind: "v" } }
	],
	families: [
		{ kind: "ordered", owner: 0, member: 1, fold: "count" },
		{ kind: "counted", owner: 0, member: 1, fold: "sum" },
		{ kind: "counted", owner: 1, member: 2, fold: "sum" }
	],
	copies: [{ family: 2, axis: "owner", source: { kind: "index", family: 0 } }],
	steps: [],
	units: "owners"
}

/**
 * A put of each relation of the fill order's schema whose units each count the rows of the one before compiles, where a
 * key at every choice of every UNION's arm never finished.
 */
export const aPutOfEachRelationOfAFillWhoseUnitsCountTheOneBeforeCompiles = property.exhaust(
	finite((s) => s.draw(element(["R0", "R1", "R2"] as const))),
	{
		box: "the fill order's schema: three mutable relations with g = v, R0 to R1 ordered (count) and counted (sum), R1 to R2 counted (sum), R2's family copying R0's drawn index along its owner axis, units at the owners; a put of each relation",
		needs: {},
		situations: ["a put of R0", "a put of R1", "a put of R2"] satisfies ReadonlyArray<
			Reached<OrderFeature>
		>,
		check: (_, c: Case<OrderFeature>) => (which) =>
			Effect.sync(() => {
				c.note(`a put of ${which}`)
				const fill = buildFill(orderSpec)
				const schema = fill.rename("Fill")
				const artifacts = succeeded(
					testArtifacts(schema, testCompile),
					"the fill order's schema is admitted"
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
		kills: []
	}
)
