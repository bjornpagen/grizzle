/** What the properties of rows.test.ts read: its spaces, models and helpers. */

import {
	aimed,
	type Aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int
} from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { f } from "#test/support/fixtures/ir/desc.ts"

/** A column kind with its pg_type storage: typlen and typalign in bytes, or a varlena held as a TOAST pointer. */
interface Kind {
	readonly name: "int2" | "int4" | "int8" | "bool" | "uuid" | "closed id" | "text"
	readonly desc: FieldDesc
	readonly storage: { readonly typlen: number; readonly typalign: number } | "varlena"
}

const int2: Kind = { name: "int2", desc: f.smallint, storage: { typlen: 2, typalign: 2 } }

const text: Kind = { name: "text", desc: f.wildcard, storage: "varlena" }

export const int8: Kind = { name: "int8", desc: f.bigint, storage: { typlen: 8, typalign: 8 } }

export const uuidKind: Kind = { name: "uuid", desc: f.uuid, storage: { typlen: 16, typalign: 1 } }

/** The kinds a stored relation's field may have here: every kind but the closed id, whose roster no schema here holds. */
const storedKinds: Arr.NonEmptyReadonlyArray<Kind> = [
	int2,
	{ name: "int4", desc: f.integer, storage: { typlen: 4, typalign: 4 } },
	int8,
	{ name: "bool", desc: f.boolean, storage: { typlen: 1, typalign: 1 } },
	uuidKind,
	text
]

const kinds: Arr.NonEmptyReadonlyArray<Kind> = [
	...storedKinds,
	{ name: "closed id", desc: f.closedId("R"), storage: { typlen: 2, typalign: 2 } }
]

export interface Column {
	readonly kind: Kind
	readonly nullable: boolean
}

const columnGen = (source: Parameters<typeof boolean>[0]): Column => ({
	kind: element(kinds)(source),
	nullable: boolean(source)
})

/** The checker's size of a row: heaptuple.c's header and data area, by pg_type's catalog. */
export const specified = (columns: ReadonlyArray<Column>): number => {
	const align = (n: number, a: number): number => Math.ceil(n / a) * a
	const hasNull = Arr.some(columns, (c) => c.nullable)
	const hoff = align(23 + (hasNull ? Math.ceil(columns.length / 8) : 0), 8)
	const ordered = Arr.sort(columns, (a: Column, b: Column) => {
		const alignOf = (c: Column) => (c.kind.storage === "varlena" ? 1 : c.kind.storage.typalign)
		return alignOf(b) - alignOf(a) > 0 ? 1 : alignOf(b) - alignOf(a) < 0 ? -1 : 0
	})
	return Arr.reduce(ordered, hoff, (offset, c) =>
		c.kind.storage === "varlena"
			? offset + 18
			: align(offset, c.kind.storage.typalign) + c.kind.storage.typlen
	)
}

export type Feature = "a NULL-able column" | "a varlena" | "mixed alignments" | "no column"

export const features: Arr.NonEmptyReadonlyArray<Feature> = [
	"a NULL-able column",
	"a varlena",
	"mixed alignments",
	"no column"
]

/** Where a relation's row falls against MaxHeapTupleSize, and what its other fields hold. */
export type BoundFeature =
	| "within the bound"
	| "at the bound"
	| "past the bound"
	| "a varlena"
	| "mixed alignments"

/** Drawn columns after `first`: up to ten more, so a row holds at most twelve. */
const after =
	(first: ReadonlyArray<Column>): Gen<ReadonlyArray<Column>> =>
	(source) => [...first, ...source.draw(array(columnGen, { min: 0, max: 10 }))]

/** Columns that reach `feature` on every draw. */
const columnsAim = (feature: Feature): Gen<ReadonlyArray<Column>> => {
	switch (feature) {
		case "a NULL-able column":
			return after([{ kind: int8, nullable: true }])
		case "a varlena":
			return after([{ kind: text, nullable: false }])
		case "mixed alignments":
			return after([
				{ kind: int8, nullable: false },
				{ kind: int2, nullable: false }
			])
		case "no column":
			return constant<ReadonlyArray<Column>>([])
	}
}

/**
 * The layout property's space: rows of 0 to 12 drawn columns, and a steered case whose turn aims at a pending situation
 * drawn at it (columnsAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const columnsSpace: Aimed<ReadonlyArray<Column>, Feature> = aimed(
	array(columnGen, { min: 0, max: 12 }),
	{
		"a NULL-able column": columnsAim("a NULL-able column"),
		"a varlena": columnsAim("a varlena"),
		"mixed alignments": columnsAim("mixed alignments"),
		"no column": columnsAim("no column")
	}
)

/** A relation's drawn stored fields before its bigints, and how far its bigints fall from the largest that fits. */
export type BoundCase = readonly [ReadonlyArray<Kind>, number]

/** The law model's situations, each its own. */
export const boundFeatures = [
	"within the bound",
	"at the bound",
	"past the bound",
	"a varlena",
	"mixed alignments"
] as const satisfies ReadonlyArray<BoundFeature>

const prefixGen = array(element(storedKinds), { min: 0, max: 6 })

const boundGen: Gen<BoundCase> = (source) =>
	[source.draw(prefixGen), source.draw(int(-1, 1))] as const

/** A case of drawn fields `offset` bigints from the largest row that fits. */
const offsetBy =
	(offset: number): Gen<BoundCase> =>
	(source) =>
		[source.draw(prefixGen), offset] as const

/** A case whose fields begin with `first`, up to six in all. */
const prefixedBy =
	(first: ReadonlyArray<Kind>): Gen<BoundCase> =>
	(source) =>
		[
			[...first, ...source.draw(array(element(storedKinds), { min: 0, max: 6 - first.length }))],
			source.draw(int(-1, 1))
		] as const

/** A case that reaches `feature` on every draw. */
const boundAim = (feature: BoundFeature): Gen<BoundCase> => {
	switch (feature) {
		case "within the bound":
			return offsetBy(-1)
		case "at the bound":
			return offsetBy(0)
		case "past the bound":
			return offsetBy(1)
		case "a varlena":
			return prefixedBy([text])
		case "mixed alignments":
			return prefixedBy([int8, int2])
	}
}

/**
 * The law model's space: up to six drawn stored fields and an offset of -1 to 1 bigints from the largest row that fits,
 * and a steered case whose turn aims at a pending situation drawn at it (boundAim), so the steered phase reaches every
 * situation in at most as many cases as there are.
 */
export const boundSpace: Aimed<BoundCase, BoundFeature> = aimed(boundGen, {
	"within the bound": boundAim("within the bound"),
	"at the bound": boundAim("at the bound"),
	"past the bound": boundAim("past the bound"),
	"a varlena": boundAim("a varlena"),
	"mixed alignments": boundAim("mixed alignments")
})
