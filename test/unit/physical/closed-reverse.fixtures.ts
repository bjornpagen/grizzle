/** What the properties of closed-reverse.test.ts read: their boxes and the installation of each case. */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { indexColumnOf } from "#compiler/physical/indexes/coverage.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import {
	contained,
	key,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { installationsOf, rostersOf } from "#compiler/schema/own.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { ownedInput } from "#test/support/policy.ts"

/** Child's fields, each a name the heading may list first, between or last. */
const childFields = ["n", "place", "k"] as const
type ChildField = (typeof childFields)[number]

/**
 * A case: Child's heading, an order of its fields; whether a key over its live rows leads with k, a referencing column
 * (`led`), or none does; and whether a write changes Parent, which then stands open inside the unit of its k.
 */
export interface ReverseCase {
	readonly heading: readonly [ChildField, ChildField, ChildField]
	readonly led: boolean
	readonly open: boolean
}

export type ReverseFeature =
	| "a closed parent, a key a referencing column leads"
	| "a closed parent, no key a referencing column leads"
	| "an open parent"

/** Every order of Child's three fields. */
const headings: Arr.NonEmptyReadonlyArray<ReverseCase["heading"]> = [
	["n", "place", "k"],
	["n", "k", "place"],
	["place", "n", "k"],
	["place", "k", "n"],
	["k", "n", "place"],
	["k", "place", "n"]
]

/** Every heading, either key, Parent open or closed. */
export const reverseGen: Gen<ReverseCase> = (source) => ({
	heading: source.draw(element(headings)),
	led: source.draw(boolean),
	open: source.draw(boolean)
})

/** Child with its heading in the order `heading` lists its fields, then live, keyed by an id: an object literal's
 * keys are its heading, in their order. */
const childOf = (heading: ReverseCase["heading"]) => {
	switch (Arr.join(heading, " ")) {
		case "n place k":
			return relation("Child", { id: natural, n: natural, place: natural, k: int4, live: bool }, [
				"id"
			])
		case "n k place":
			return relation("Child", { id: natural, n: natural, k: int4, place: natural, live: bool }, [
				"id"
			])
		case "place n k":
			return relation("Child", { id: natural, place: natural, n: natural, k: int4, live: bool }, [
				"id"
			])
		case "place k n":
			return relation("Child", { id: natural, place: natural, k: int4, n: natural, live: bool }, [
				"id"
			])
		case "k n place":
			return relation("Child", { id: natural, k: int4, n: natural, place: natural, live: bool }, [
				"id"
			])
		default:
			return relation("Child", { id: natural, k: int4, place: natural, n: natural, live: bool }, [
				"id"
			])
	}
}

/** `base` compiled under the installation's own options. */
const installed = (base: Parameters<typeof ownedInput>[0]): Installation => {
	const owned = succeeded(ownedInput(base), "the schema")
	return succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				installationsOf(owned),
				[],
				[],
				firstCodebook(rostersOf(owned)),
				"pinned"
			)
		),
		"the schema compiles"
	)
}

/**
 * qti-pie's row-73 schema (TIMEBACK-PERF) over a selected source, whose containment into a closed target is a foreign
 * key from law columns, as qti-pie's attribute and document_id references are: Parent(k, n) keyed by k, and Child, its
 * heading in the case's order, keyed by an id, its live rows contained in Parent at (k, n), and where `led` a key
 * of its live rows over (k, place), which the law column of k leads; Parent closed, or open inside the unit of k.
 */
export const installationOf = (c: ReverseCase): Installation => {
	const Parent = relation("Parent", { k: int4, n: natural }, ["k"])
	const Child = childOf(c.heading)
	const live = select(Child, (x) => x.live)
	return installed(
		schema(
			"key_first",
			[Parent, Child],
			[
				contained(on(live, "k", "n"), on(Parent, "k", "n")),
				...(c.led ? [key(on(live, "k", "place"))] : []),
				...(c.open ? [unit("Family", { k: int4 }, "keyed"), mutable(Parent)] : [])
			]
		)
	)
}

/** An order of Shared's referencing fields, each a name its heading may list first, between or last. */
export type SharedHeading =
	| readonly ["k", "m", "n"]
	| readonly ["m", "k", "n"]
	| readonly ["m", "n", "k"]

/** Every heading of Shared that puts k first, between or last. */
export const sharedHeadings: Arr.NonEmptyReadonlyArray<SharedHeading> = [
	["k", "m", "n"],
	["m", "k", "n"],
	["m", "n", "k"]
]

/** Shared with its heading in the order `heading` lists k, m and n after its place, then live, keyed by its place. */
const sharedOf = (heading: SharedHeading) => {
	switch (Arr.join(heading, " ")) {
		case "k m n":
			return relation("Shared", { place: natural, k: int4, m: natural, n: natural, live: bool }, [
				"place"
			])
		case "m k n":
			return relation("Shared", { place: natural, m: natural, k: int4, n: natural, live: bool }, [
				"place"
			])
		default:
			return relation("Shared", { place: natural, m: natural, n: natural, k: int4, live: bool }, [
				"place"
			])
	}
}

/**
 * Shared, keyed by its place, its heading in the order `heading` lists k, m and n after its place, its live rows
 * contained in the closed Left at (k, m) and the closed Right at (k, n): two foreign keys from the live rows' law
 * columns, which no key of Shared leads, both holding the law column of k.
 */
export const sharedInstallationOf = (heading: SharedHeading): Installation => {
	const Left = relation("Left", { k: int4, m: natural }, ["k", "m"])
	const Right = relation("Right", { k: int4, n: natural }, ["k", "n"])
	const Shared = sharedOf(heading)
	const live = select(Shared, (x) => x.live)
	return installed(
		schema(
			"shared_lead",
			[Left, Right, Shared],
			[
				contained(on(live, "k", "m"), on(Left, "k", "m")),
				contained(on(live, "k", "n"), on(Right, "k", "n"))
			]
		)
	)
}

/** The referencing columns of each foreign key of `relation` into `targets`, each named as an index holds it. */
export const referencesOf = (
	installation: Installation,
	relation: string,
	targets: ReadonlyArray<string>
): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(installation.laws.natives, (n) =>
		n.object.kind === "ForeignKey" &&
		n.object.relation.name === relation &&
		Arr.contains(targets, n.object.target.name)
			? [Arr.map(n.object.pairs, (p) => keyTermText(indexColumnOf(p.source)))]
			: []
	)

/**
 * Whether an index a key of `relation` installs serves a led probe over `references`: its first key is one of them,
 * it holds every row, and each column it holds no entry for a NULL at is one the probe binds by equality, so
 * PostgreSQL proves the probe's rows are its rows (coverage.ts KeyedIndex `skipsNull`).
 */
export const keyServes = (
	installation: Installation,
	relation: string,
	references: ReadonlyArray<string>
): boolean =>
	Arr.some(
		installation.indexes,
		(x) =>
			x.relation === relation &&
			x.index.kind !== "created" &&
			x.rows.kind === "every" &&
			x.keys[0] !== undefined &&
			Arr.contains(references, keyTermText(x.keys[0].column)) &&
			Arr.every(x.skipsNull, (c) => Arr.contains(references, keyTermText(c)))
	)

/** The indexes of `relation` the installation creates, each by its keys' names. */
export const createdOf = (
	installation: Installation,
	relation: string
): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(installation.indexes, (x) =>
		x.relation === relation && x.index.kind === "created"
			? [Arr.map(x.keys, (key) => keyTermText(key.column))]
			: []
	)

/**
 * The fewest columns meeting every one of `sets`, by trying every set of their columns by size: the fewest indexes the
 * led probes over them need, an index led by each column serving every probe holding it. The oracle's own search.
 */
export const fewestMeeting = (sets: ReadonlyArray<ReadonlyArray<string>>): number => {
	const columns = Arr.dedupe(Arr.flatten(sets))
	const meets = (pick: ReadonlyArray<string>) =>
		Arr.every(sets, (set) => Arr.some(set, (c) => Arr.contains(pick, c)))
	const pickOf = (from: number, left: number): ReadonlyArray<ReadonlyArray<string>> =>
		left === 0
			? [[]]
			: Arr.flatMap(Arr.drop(columns, from), (c, at) =>
					Arr.map(pickOf(from + at + 1, left - 1), (rest) => [c, ...rest])
				)
	const sizes = Arr.filter(
		Array.from({ length: columns.length + 1 }, (_, size) => size),
		(size) => Arr.some(pickOf(0, size), meets)
	)
	return sizes[0] ?? columns.length
}
