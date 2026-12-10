/**
 * Schemas of families and the copies that ride their axes, drawn for the fill order's suites
 * (test/unit/write/fill-order.test.ts and test/pg/write/fill-order/fill-order.test.ts): a schema's specification, the
 * verdict a reference model of the fill order gives it, the schema value the builders make of it, an instance of it,
 * and the rows a reference writer fills of that instance.
 *
 * A specification is relations R0 … Rn−1, each holding a uuid `world`, a uuid `id` and a bigint `v` its caller writes,
 * with a generated `g` = `v` where it says so, each keyed as its unit layout asks (`keyOfRelation`, `UnitLayout`): by
 * its world and its `id`, a tree's relation by its world, its root fields and its drawn start, and, under the `owners`
 * layout, a member of a family whose owner comes before it by that family's group and its `id`; families between them,
 * a tree on one relation, an ordered family or a counted one of an owner and a member, each with a fold over it or
 * none, a sum stepping its member's `v` or a copy of it; copies, each an accumulated field `c<j>` riding one axis of
 * one family and reading one column of the axis's target row; and mutable relations, open in the units the layout lays
 * out (`buildFill`). Every row of an instance is in one world (`worldOfRows`), as an application's content is in its
 * package, so every key and every group leads with it. Family `f` names its count `n<f>`, its member's group
 * (`groupFieldsOf`, the world and then: a tree's root `d<f>`, `d<f>p` and drawn parent `o<f>`, the parent's start; the
 * rest of its owner's key, its root `o<f>d`, `o<f>dp` and start `o<f>` where its owner is a tree's relation, else
 * `o<f>_<field>` for each field of its owner's group key and `o<f>` for its id), an ordered family's or a tree's index
 * `i<f>` and a fold's end `s<f>`; a tree's interval is `start` and `end`, and each root's parent is its own start, 0. A
 * tree's root is the world and two texts, pantry's (package, path): a package shared by a third of the roots and a
 * path of its own (`rootValuesOf`).
 *
 * The reference verdict (`verdictOf`) is a model of the fill order written apart from the engine's analysis
 * (analysis/theory/fill.ts), over the specification's own names: the stage at which a write fills each column of a row
 * (entering it, after the members of each sequence it owns that it waits on, or a counted family's own fill after the
 * nested write), the order the walk fills a row's sequences in, every one after each sequence a copy its members take
 * waits on, and
 * the rule each copy's axis sets on its source. The reference writer (`writtenRows`) computes every field of every row
 * of an instance directly, by recursion over the instance: a count is its members, an index its slot, an interval a
 * pre-order numbering, a fold its members' sum or count, and a copy its target row's value, the axis's start at its
 * base. It never consults the engine.
 *
 * A follow-up (`followUpGen`) is a second ChangeSet over a stored instance: an owner's put, counted members inserted
 * under it, a member deleted from one of its ordered families, one no row the follow-up keeps or makes names as its
 * owner, and a member appended to one, new or moved there from another owner's. The reference's verdict on a ChangeSet
 * (`writesVerdict`) finds every value its writes leave stale and every value the refills that draw them again leave
 * stale in turn (`refillsOf`, a second implementation of analysis/theory/refill.ts over the specification's names), and
 * refuses only a refill of an immutable relation's rows; the instance a follow-up leaves (`followUpRows`) is the
 * reference writer's to fill, every refilled value among it.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen, int } from "@bjornpagen/testing/gen"
import { keep, type Swarm, swarm, swarmChoice } from "@bjornpagen/testing/swarm"
import { Array as Arr, Option, Order, pipe, Record as Rec, String as Str } from "effect"
import type { ChangedColumn, DerivedReader, FamilyName, StaleCause } from "#compiler/core/causes.ts"
import type { MemberShape } from "#compiler/ir/family.ts"
import { accumulated, drawn, natural, int8 } from "#compiler/public/fields.ts"
import { type AnyFamily, type RowScalars, schema, type Statement } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import {
	generatedField,
	generatedRelation,
	relationBuilder as relation
} from "#compiler/schema/relation.ts"
import {
	containedBuilder,
	countedBuilder,
	finBuilder,
	foldBuilder,
	monoids,
	mutableBuilder,
	onBuilder,
	orderedBuilder,
	predBuilder,
	selectBuilder,
	treeBuilder,
	unitBuilder
} from "#compiler/schema/statements.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import type { AnyRelation, Relation } from "#compiler/types/schema/relation.ts"
import { Id } from "#test/support/ids.ts"
import { opened } from "#test/support/open.ts"
import { upTo } from "#test/support/up-to.ts"

/** A family's kind: a tree on one relation, or an ordered or a counted family of an owner and a member. */
export type FamilyKind = MemberShape["kind"]

/** A family's three axes, which a copy rides: owner (from its member), predecessor and last. */
export type Axis = "owner" | "predecessor" | "last"

/**
 * What a copy reads on its axis's target row: its caller's `v`, its generated `g`, the count of a family it owns, its
 * index in the sequence it is a member of, its tree's start or end, the end of a fold over a family it owns, or another
 * copy it holds.
 */
export type CopySource =
	| { readonly kind: "caller" }
	| { readonly kind: "generated" }
	| { readonly kind: "count"; readonly family: number }
	| { readonly kind: "index"; readonly family: number }
	| { readonly kind: "start" }
	| { readonly kind: "end" }
	| { readonly kind: "fold"; readonly family: number }
	| { readonly kind: "copy"; readonly copy: number }

interface FamilySpec {
	readonly kind: FamilyKind
	readonly owner: number
	readonly member: number
	readonly fold: "none" | "sum" | "count"
}

interface CopySpec {
	readonly family: number
	readonly axis: Axis
	readonly source: CopySource
}

/** A source of a relation's own row a generated `g` may read beside its `v`: a field grizzle draws or accumulates there. */
type RowSource = Exclude<CopySource, { readonly kind: "caller" | "generated" }>

/**
 * What a relation's generated `g` is: none where it holds no `g`; its caller's `v` (`v`); or the greater of its `v` and
 * a field of its own row grizzle draws or accumulates (`row`), which PostgreSQL generates from the row as the write
 * leaves it.
 */
type GenerationSpec =
	| { readonly kind: "none" }
	| { readonly kind: "v" }
	| { readonly kind: "row"; readonly source: RowSource }

/** A relation holding no `g`. */
export const noGeneration: GenerationSpec = { kind: "none" }

/** A relation whose `g` is generated from its `v`. */
export const generationOfV: GenerationSpec = { kind: "v" }

/** Whether a relation holds `g`. */
export const holdsGenerated = (spec: FillSpec, r: number): boolean =>
	relationAt(spec, r).generated.kind !== "none"

interface RelationSpec {
	readonly generated: GenerationSpec
	readonly mutable: boolean
}

/**
 * A sum fold that steps another field of its member than its `v`: family `family`'s fold, stepping copy `copy`, a copy
 * of a caller's `v` or a generated `g` along an owner axis onto the family's member, its own family's or, for a counted
 * family, a sequence's (`copy`); or stepping the member's generated `g` (`generated`), which may read a field the
 * family's own scan draws on the member.
 */
type StepSpec =
	| { readonly kind: "copy"; readonly family: number; readonly copy: number }
	| { readonly kind: "generated"; readonly family: number }

/**
 * How a specification's relations sit in units (`buildFill`), each relation keyed as its unit asks (`keyOfRelation`):
 *
 * - `world`: the one unit over the world every key leads with, as an application whose content is one package's sits
 *   whole in that package's unit; every relation is keyed by its world and its `id`, a tree's by its root and start.
 * - `owners`: a unit for each owner, as pantry's content sits in its package's: a relation that is a member of a family
 *   whose owner comes before it, no tree's, is keyed by its first such family's group and its `id`, so it sits in the
 *   unit over that group, its owner's key as the family carries it (`groupFieldsOf`), and a member of two families is
 *   placed under its owner's unit at each one's group; a tree's relation sits in the unit over its root, and any other
 *   relation in the unit over its own key, its world and its `id`. A member keyed by its family's group never moves to
 *   another owner: the move would change its key (`keysMember`).
 *
 * A specification that names none is laid out over the world.
 */
type UnitLayout = "world" | "owners"

export interface FillSpec {
	readonly relations: Arr.NonEmptyReadonlyArray<RelationSpec>
	readonly families: ReadonlyArray<FamilySpec>
	readonly copies: ReadonlyArray<CopySpec>
	readonly steps: ReadonlyArray<StepSpec>
	readonly units?: UnitLayout
}

/** The unit layouts a case draws, the world's first (`laidOut`). */
const unitLayouts: Arr.NonEmptyReadonlyArray<UnitLayout> = ["world", "owners"]

/** A specification's unit layout: the one it names, else the world's. */
export const layoutOf = (spec: FillSpec): UnitLayout => spec.units ?? "world"

/** `spec`'s layout as a specification states it, none where it names none: what a specification built beside it keeps. */
const unitsOf = (spec: FillSpec): { readonly units?: UnitLayout } =>
	spec.units === undefined ? {} : { units: spec.units }

/**
 * A specification `specs` draws, under a unit layout drawn before it (`unitLayouts`), so a case drawn over the world
 * draws as it did before layouts were drawn, its every decision after the layout's first one.
 */
export const laidOut =
	(specs: Gen<FillSpec>): Gen<FillSpec> =>
	(source) => {
		const units = source.draw(element(unitLayouts))
		return { ...source.draw(specs), units }
	}

/** The specification's names: relation `i`, family `f`'s fields, copy `j`'s field. */
export const relationName = (i: number): string => `R${i}`
/**
 * The field every relation's key and every family's group leads with: the world an instance's rows share, as pantry's
 * content relations share their package.
 */
export const worldName = "world"
const countName = (f: number): string => `n${f}`
export const groupName = (f: number): string => `o${f}`
/** Family `f`'s member's fields naming its owner's root, where its owner is a tree's relation keyed by its root and start. */
const groupRootNames = (f: number): readonly [string, string] => [`o${f}d`, `o${f}dp`]
export const indexName = (f: number): string => `i${f}`
const rootName = (f: number): string => `d${f}`
/** Tree `f`'s second root field, beside `d<f>`: a tree is keyed by (d<f>, d<f>p, start), pantry's (package, path, start). */
const rootPathName = (f: number): string => `d${f}p`

/** Tree `f`'s root fields, in key order. */
const rootFieldsOf = (f: number): Arr.NonEmptyReadonlyArray<string> => [
	rootName(f),
	rootPathName(f)
]

/** The text a tree root's fields hold, from its row's id: a package shared by a third of the roots, and a path its own. */
const rootValuesOf = (id: number): readonly [string, string] => [`p${id % 3}`, `q${id}`]

/**
 * A tree root's root (`treeRootOf`) and its values, as its fact states them and every node of its tree holds them: the
 * world, then its root fields.
 */
export const rootEntries = (f: number, id: number): ReadonlyArray<readonly [string, string]> => [
	worldEntry,
	...Arr.zip(rootFieldsOf(f), rootValuesOf(id))
]
const foldName = (f: number): string => `s${f}`
const copyName = (j: number): string => `c${j}`

/** The source family `f`'s sum fold steps on its member: a copy or its `g` a step names, else its `v`. */
const stepSourceOf = (spec: FillSpec, f: number): CopySource =>
	Option.match(
		Arr.findFirst(spec.steps, (step) => step.family === f),
		{
			onNone: (): CopySource => ({ kind: "caller" }),
			onSome: (step): CopySource =>
				step.kind === "copy" ? { kind: "copy", copy: step.copy } : { kind: "generated" }
		}
	)

/** The field family `f`'s sum fold steps on its member (`stepSourceOf`). */
const stepField = (spec: FillSpec, f: number): string => sourceField(stepSourceOf(spec, f))

export const familyAt = (spec: FillSpec, f: number): FamilySpec =>
	defined(spec.families[f], `family ${f}`)
const copyAt = (spec: FillSpec, j: number): CopySpec => defined(spec.copies[j], `copy ${j}`)
export const relationAt = (spec: FillSpec, r: number): RelationSpec =>
	defined(spec.relations[r], `relation ${r}`)

export const isSequenceSpec = (family: FamilySpec): boolean => family.kind !== "counted"

/** The relation a copy's field is on: the member's for the owner and predecessor axes, the owner's for the last. */
const holderOf = (spec: FillSpec, copy: CopySpec): number => {
	const family = familyAt(spec, copy.family)
	return copy.axis === "last" ? family.owner : family.member
}

/** The relation a copy reads: its owner's on the owner axis, its member's on the predecessor and last axes. */
const sourceRelationOf = (spec: FillSpec, copy: CopySpec): number => {
	const family = familyAt(spec, copy.family)
	return copy.axis === "owner" ? family.owner : family.member
}

/** The tree on relation `r`, its family's index; none when `r` is no tree's relation. */
export const treeOn = (spec: FillSpec, r: number): number | undefined =>
	Option.getOrUndefined(
		Arr.findFirstIndex(spec.families, (x) => x.kind === "tree" && x.owner === r)
	)

/** Tree `f`'s root, as its statement names it: the world, then its root fields (`rootFieldsOf`). */
export const treeRootOf = (f: number): Arr.NonEmptyReadonlyArray<string> => [
	worldName,
	...rootFieldsOf(f)
]

/**
 * The family whose group keys relation `r` under the `owners` layout (`UnitLayout`): the first family, no tree, `r` is
 * a member of whose owner comes before it, every row of `r` a member of it (a counted family's member names an owner
 * of each, and a sequence's member is nested under one, a relation a member of one sequence at most); none under the
 * `world` layout, on a tree's relation, and where `r` is a member of no such family. Each such family's owner comes
 * before its member, so no relation is keyed by its own key.
 */
const keyFamilyOf = (spec: FillSpec, r: number): number | undefined =>
	layoutOf(spec) === "world" || treeOn(spec, r) !== undefined
		? undefined
		: Option.getOrUndefined(
				Arr.findFirstIndex(
					spec.families,
					(family) => family.kind !== "tree" && family.member === r && family.owner < r
				)
			)

/** Whether family `f`'s group keys its member (`keyFamilyOf`): a member of it never moves to another owner's group. */
const keysMember = (spec: FillSpec, f: number): boolean =>
	keyFamilyOf(spec, familyAt(spec, f).member) === f

/**
 * Relation `r`'s primary key, led by its world: a tree's relation is keyed by its root (`treeRootOf`) and its drawn
 * start (the tree's T1); a relation its family's group keys (`keyFamilyOf`) by that group and its uuid `id`; every
 * other relation by its world and its `id`.
 */
export const keyOfRelation = (spec: FillSpec, r: number): Arr.NonEmptyReadonlyArray<string> => {
	const tree = treeOn(spec, r)
	if (tree !== undefined) {
		return [...treeRootOf(tree), "start"]
	}
	const keyFamily = keyFamilyOf(spec, r)
	return keyFamily === undefined ? [worldName, "id"] : [...groupFieldsOf(spec, keyFamily), "id"]
}

/**
 * Whether relation `r` is keyed by its world and its `id` alone (`keyOfRelation`): no tree's relation, and keyed by no
 * family's group, so a uuid beside the world names its row, and a group of a family it owns is the world and `o<f>`.
 */
export const keyedById = (spec: FillSpec, r: number): boolean =>
	treeOn(spec, r) === undefined && keyFamilyOf(spec, r) === undefined

/**
 * The name family `f`'s group gives the field of its owner's key it carries between the world and the key's last
 * field: a tree root's (`o<f>d`, `o<f>dp`) where its owner is a tree's relation, else `o<f>_` and the owner's own name.
 */
const carriedName = (spec: FillSpec, f: number, field: string, at: number): string => {
	const ownerTree = treeOn(spec, familyAt(spec, f).owner)
	return ownerTree === undefined
		? `${groupName(f)}_${field}`
		: defined(groupRootNames(f)[at], `${field}, a tree's root field`)
}

/**
 * Family `f`'s group on its member, the fields that pair with its owner's primary key, led by the world: a tree's root
 * and its drawn parent, the parent's start; any other family's, the world, a field for each of its owner's key's
 * between the world and its last (`carriedName`: a tree's root, `o<f>d` and `o<f>dp`, or a group that keys the owner),
 * and `o<f>`, the owner's id or its tree's start.
 */
export const groupFieldsOf = (spec: FillSpec, f: number): Arr.NonEmptyReadonlyArray<string> => {
	const family = familyAt(spec, f)
	if (family.kind === "tree") {
		return [...treeRootOf(f), groupName(f)]
	}
	const carried = Arr.drop(Arr.dropRight(keyOfRelation(spec, family.owner), 1), 1)
	return [
		worldName,
		...Arr.map(carried, (field, at) => carriedName(spec, f, field, at)),
		groupName(f)
	]
}

/**
 * The types of relation `r`'s primary key's fields, in its order (`keyOfRelation`), as a group that pairs with it holds
 * them: a uuid world, a tree's root texts and its start a natural, a group's own (`groupTypesOf`), and a uuid `id`.
 */
const keyTypesOf = (spec: FillSpec, r: number): Arr.NonEmptyReadonlyArray<FieldBase> => {
	if (treeOn(spec, r) !== undefined) {
		return [Id, rootText, rootText, natural]
	}
	const keyFamily = keyFamilyOf(spec, r)
	return keyFamily === undefined ? [Id, Id] : [...groupTypesOf(spec, keyFamily), Id]
}

/** The types of family `f`'s group's fields, no tree's, in its order (`groupFieldsOf`): its owner's key's. */
const groupTypesOf = (spec: FillSpec, f: number): Arr.NonEmptyReadonlyArray<FieldBase> =>
	keyTypesOf(spec, familyAt(spec, f).owner)

/**
 * Relation `r`'s root text fields, in declared order, by the specification's names: a tree's root (`d<f>`, `d<f>p`) on
 * its relation, and the fields of a group that carry one (`o<f>d`, `o<f>dp` where its owner is a tree's relation) on a
 * family's member.
 */
export const rootTextFieldsOf = (spec: FillSpec, r: number): ReadonlyArray<string> =>
	Arr.flatMap(spec.families, (family, f): ReadonlyArray<string> => {
		if (family.member !== r) {
			return []
		}
		if (family.kind === "tree") {
			return rootFieldsOf(f)
		}
		return Arr.flatMap(Arr.zip(groupFieldsOf(spec, f), groupTypesOf(spec, f)), ([name, type]) =>
			type === rootText ? [name] : []
		)
	})

/** The field a source names on its row. */
const sourceField = (source: CopySource): string => {
	switch (source.kind) {
		case "caller":
			return "v"
		case "generated":
			return "g"
		case "count":
			return countName(source.family)
		case "index":
			return indexName(source.family)
		case "start":
			return "start"
		case "end":
			return "end"
		case "fold":
			return foldName(source.family)
		case "copy":
			return copyName(source.copy)
	}
}

/** Whether a source's type is natural, else bigint: a count, an index, an interval and a count fold are natural. */
const naturalSource = (spec: FillSpec, source: CopySource, seen: ReadonlySet<number>): boolean => {
	switch (source.kind) {
		case "caller":
		case "generated":
			return false
		case "count":
		case "index":
		case "start":
		case "end":
			return true
		case "fold":
			return familyAt(spec, source.family).fold === "count"
		case "copy":
			return seen.has(source.copy)
				? false
				: naturalSource(spec, copyAt(spec, source.copy).source, new Set([...seen, source.copy]))
	}
}

/**
 * The sources a copy along `axis` of family `f` may read on its target row, in a fixed order: every numeric column of
 * the row but those the axis itself carries (its key, a tree's start and root on its owner axis and its end on the
 * others), so a copy adds a column its axis references once, and but the family's own count on its owner axis, which
 * these specifications never copy: an append would rewrite it on every member. A copy reads another
 * copy of the row by its number, and a copy along a tree's owner axis may read itself: each node then holds its
 * parent's value, its root its start, and so every node its start.
 */
export const sourcesFor = (
	spec: FillSpec,
	f: number,
	axis: Axis,
	copy: number
): ReadonlyArray<CopySource> => {
	const family = familyAt(spec, f)
	const row = axis === "owner" ? family.owner : family.member
	const tree = treeOn(spec, row)
	const taken = Arr.flatMap(spec.copies, (c, j) =>
		j !== copy && c.family === f && c.axis === axis ? [sourceField(c.source)] : []
	)
	const all: ReadonlyArray<CopySource> = [
		{ kind: "caller" },
		...(holdsGenerated(spec, row) ? [{ kind: "generated" } as const] : []),
		...Arr.flatMap(spec.families, (x, k): ReadonlyArray<CopySource> =>
			x.owner === row ? [{ kind: "count", family: k }] : []
		),
		...Arr.flatMap(spec.families, (x, k): ReadonlyArray<CopySource> =>
			x.member === row && x.kind !== "counted" ? [{ kind: "index", family: k }] : []
		),
		...(tree === undefined ? [] : [{ kind: "start" } as const, { kind: "end" } as const]),
		...Arr.flatMap(spec.families, (x, k): ReadonlyArray<CopySource> =>
			x.owner === row && x.fold !== "none" ? [{ kind: "fold", family: k }] : []
		),
		...Arr.flatMap(spec.copies, (c, j): ReadonlyArray<CopySource> =>
			j !== copy && holderOf(spec, c) === row ? [{ kind: "copy", copy: j }] : []
		),
		...(family.kind === "tree" && axis === "owner" ? [{ kind: "copy", copy } as const] : [])
	]
	const carried = (s: CopySource): boolean => {
		switch (axis) {
			case "owner":
				return (
					(s.kind === "count" && s.family === f) ||
					(treeOn(spec, family.owner) !== undefined && s.kind === "start")
				)
			case "predecessor":
			case "last":
				return (
					(s.kind === "index" && s.family === f) || (family.kind === "tree" && s.kind === "end")
				)
		}
	}
	return Arr.filter(all, (s) => !carried(s) && !taken.includes(sourceField(s)))
}

/** The features a drawn specification turns on, swarm by swarm. */
const fillFeatures = [
	"tree",
	"ordered",
	"counted",
	"fold",
	"owner copy",
	"predecessor copy",
	"last copy",
	"generated",
	"mutable",
	"nesting cycle",
	"fold over a copy"
] as const

type FillFeature = (typeof fillFeatures)[number]

/** How large a drawn specification may be. */
interface FillSpace {
	readonly relations: number
	readonly families: number
	readonly copies: number
}

/**
 * The sources among `sources` a copy of family `f` along `axis` may read with `spec` admitted after it: the reference
 * (`verdictOf`) admits `spec`, its copies so far and the copy reading that source. A drawn specification's copy draws
 * its source among these where it must be admitted, so no copy is drawn and then dropped.
 */
export const admittedSources = (
	spec: FillSpec,
	f: number,
	axis: Axis,
	sources: ReadonlyArray<CopySource>
): ReadonlyArray<CopySource> =>
	Arr.filter(
		sources,
		(source) =>
			verdictOf({ ...spec, copies: [...spec.copies, { family: f, axis, source }] }).kind ===
			"admitted"
	)

/**
 * How a specification is drafted: the features its swarm draws over, and the sources a copy is offered among those
 * `sourcesFor` gives, with the specification so far.
 */
interface Drafting {
	readonly features: Arr.NonEmptyReadonlyArray<FillFeature>
	readonly offered: (
		spec: FillSpec,
		f: number,
		axis: Axis,
		sources: ReadonlyArray<CopySource>
	) => ReadonlyArray<CopySource>
}

/** Every shape, refused ones among them: what the reference's own refusals are judged over. */
const anyShape: Drafting = {
	features: fillFeatures,
	offered: (_spec, _f, _axis, sources) => sources
}

/**
 * The shapes the reference admits: no sequences nesting each other in a cycle, the one refusal the families make, and
 * each copy reading a source that leaves the specification admitted.
 */
const admittedShape: Drafting = {
	features: nonEmpty(
		Arr.filter(fillFeatures, (feature) => feature !== "nesting cycle"),
		"the features of an admitted specification"
	),
	offered: admittedSources
}

/**
 * `spec` with every member that holds a copy along a family's owner axis, no tree's, of a mutable owner made mutable,
 * again and again where such a member owns a family of its own: a closed member carries copies of a closed owner's
 * columns alone, which never change (laws/model/plan.ts `#ownerCopies` refuses any other), so every drawn
 * specification states its members open where their owners' writes change their copies.
 */
export const openedCopyMembers = (spec: FillSpec): FillSpec => {
	const mutable = new Set(Arr.flatMap(spec.relations, (r, i) => (r.mutable ? [i] : [])))
	for (let grown = true; grown;) {
		grown = false
		for (const copy of spec.copies) {
			const family = familyAt(spec, copy.family)
			if (
				copy.axis === "owner" &&
				family.kind !== "tree" &&
				mutable.has(family.owner) &&
				!mutable.has(family.member)
			) {
				mutable.add(family.member)
				grown = true
			}
		}
	}
	return {
		...spec,
		relations: relationsNonEmpty(
			Arr.map(spec.relations, (r, i) => ({ ...r, mutable: mutable.has(i) }))
		)
	}
}

/** A specification drawn as `drafting` drafts it, under a swarm of its features (fillSpecGen). */
const draftedSpec =
	(space: FillSpace, drafting: Drafting): Gen<FillSpec> =>
	(source) => {
		const features: Swarm<FillFeature> = source.draw(swarm(drafting.features))
		const kept = (feature: FillFeature): boolean => source.draw(keep(features, feature))
		const n = source.draw(int(1, space.relations))
		const relations = upTo(n, () => ({
			generated: kept("generated") ? generationOfV : noGeneration,
			mutable: kept("mutable")
		}))
		const families: Array<FamilySpec> = []
		const sequenced = new Set<number>()
		const nf = source.draw(int(0, space.families))
		for (let i = 0; i < nf; i += 1) {
			const kind = source.draw(swarmChoice(features, ["ordered", "counted", "tree"] as const))
			const fold = kept("fold") ? (source.draw(boolean) ? "sum" : "count") : "none"
			if (kind === "tree") {
				const r = source.draw(int(0, n - 1))
				if (!sequenced.has(r)) {
					sequenced.add(r)
					families.push({ kind, owner: r, member: r, fold })
				}
				continue
			}
			if (kind === "ordered") {
				const cyclic = kept("nesting cycle")
				const owner = source.draw(int(0, cyclic ? n - 1 : n - 2))
				const member = cyclic ? source.draw(int(0, n - 1)) : source.draw(int(owner + 1, n - 1))
				if (!sequenced.has(member) && (cyclic || n > 1)) {
					sequenced.add(member)
					families.push({ kind, owner, member, fold })
				}
				continue
			}
			if (n > 1) {
				const owner = source.draw(int(0, n - 2))
				families.push({ kind, owner, member: source.draw(int(owner + 1, n - 1)), fold })
			}
		}
		const draft: { copies: Array<CopySpec> } = { copies: [] }
		const nc = Arr.isReadonlyArrayNonEmpty(families) ? source.draw(int(0, space.copies)) : 0
		for (let j = 0; j < nc; j += 1) {
			const f = source.draw(int(0, families.length - 1))
			const family = defined(families[f], "a drawn family")
			const axis: Axis = isSequenceSpec(family)
				? axisOf[
						source.draw(
							swarmChoice(features, ["owner copy", "predecessor copy", "last copy"] as const)
						)
					]
				: "owner"
			const spec: FillSpec = {
				relations: relationsNonEmpty(relations),
				families,
				copies: [...draft.copies, { family: f, axis, source: { kind: "caller" } }],
				steps: []
			}
			const sources = drafting.offered(
				{ ...spec, copies: draft.copies },
				f,
				axis,
				sourcesFor(spec, f, axis, draft.copies.length)
			)
			if (Arr.isReadonlyArrayNonEmpty(sources)) {
				const chosen = defined(sources[source.draw(int(0, sources.length - 1))], "a source")
				draft.copies.push({ family: f, axis, source: chosen })
			}
		}
		const drafted: FillSpec = openedCopyMembers({
			relations: relationsNonEmpty(relations),
			families,
			copies: draft.copies,
			steps: []
		})
		const steps = Arr.flatMap(families, (family, f): ReadonlyArray<StepSpec> => {
			const candidates = steppable(drafted, f)
			return family.fold === "sum" &&
				Arr.isReadonlyArrayNonEmpty(candidates) &&
				kept("fold over a copy")
				? [
						{
							kind: "copy",
							family: f,
							copy: defined(candidates[source.draw(int(0, candidates.length - 1))])
						}
					]
				: []
		})
		return { ...drafted, steps }
	}

/**
 * A specification drawn under a swarm of `fillFeatures`: up to `space.relations` relations, families between them and
 * copies on their axes. A family is drawn only where the theory admits it (a relation is the member of at most one
 * sequence, a tree its own, and a counted family's owner comes before its member, so counted families never form a
 * cycle); every other shape is drawn, a counted member that is also a sequence's member, a tree's node or a sequence's
 * owner among them, so the suites meet the refusals too. An ordered family's owner comes before its member too, but
 * where the swarm keeps `nesting cycle`, which draws any owner and member, an ordered family of a relation over itself
 * among them.
 */
export const fillSpecGen = (space: FillSpace): Gen<FillSpec> => draftedSpec(space, anyShape)

/**
 * A specification the reference admits (`verdictOf`), by construction: drawn as `fillSpecGen` draws one, but with no
 * nesting cycle, and each copy's source among those that leave it admitted (`admittedSources`), a copy no source admits
 * not drawn at all.
 */
export const admittedFillSpecGen = (space: FillSpace): Gen<FillSpec> =>
	draftedSpec(space, admittedShape)

/** `spec` with relation `r`'s `g` generated as `generation` says. */
const withGeneration = (spec: FillSpec, r: number, generation: GenerationSpec): FillSpec => ({
	...spec,
	relations: relationsNonEmpty(
		Arr.map(spec.relations, (relation, i) =>
			i === r ? { ...relation, generated: generation } : relation
		)
	)
})

/**
 * The fields of relation `r`'s own row grizzle draws or accumulates, which its `g` may read beside its `v`, in a fixed
 * order: the count and the fold end of each family it owns, its index in each sequence it is a member of, its tree's
 * start and end, and each copy it holds.
 */
const rowSourcesOf = (spec: FillSpec, r: number): ReadonlyArray<RowSource> => [
	...Arr.flatMap(spec.families, (x, k): ReadonlyArray<RowSource> =>
		x.owner === r ? [{ kind: "count", family: k }] : []
	),
	...Arr.flatMap(spec.families, (x, k): ReadonlyArray<RowSource> =>
		x.member === r && x.kind !== "counted" ? [{ kind: "index", family: k }] : []
	),
	...(treeOn(spec, r) === undefined ? [] : [{ kind: "start" } as const, { kind: "end" } as const]),
	...Arr.flatMap(spec.families, (x, k): ReadonlyArray<RowSource> =>
		x.owner === r && x.fold !== "none" ? [{ kind: "fold", family: k }] : []
	),
	...Arr.flatMap(spec.copies, (c, j): ReadonlyArray<RowSource> =>
		holderOf(spec, c) === r ? [{ kind: "copy", copy: j }] : []
	)
]

/**
 * The specifications `specs` draws, each relation whose `g` is generated from its `v` drawn to read a field of its own
 * row grizzle draws or accumulates instead (`rowSourcesOf`), the greater of the two: where `admitted`, only among the
 * sources that leave the specification one the reference admits (`verdictOf`) and whose first insert it writes
 * (`writesVerdict`), a relation no source admits keeping its
 * `v`; then each sum fold that steps its member's `v`, where its member's `g` reads a column the family itself draws on
 * it (its index, or a copy along its owner or predecessor axis of a caller's `v`, which no append of the family
 * recounts), drawn to step that `g` instead. The
 * draws follow the specification's own, so a specification `specs` draws is drawn as it was.
 */
export const generationDrawn =
	(specs: Gen<FillSpec>, admitted: boolean): Gen<FillSpec> =>
	(source) => {
		/** Whether the reference admits `next` and writes its instance's first insert, every relation a caller writes
		 * inserted, which an insert that leaves a value stale on rows it may meet stored refuses. */
		const writes = (next: FillSpec): boolean =>
			!admitted ||
			(verdictOf(next).kind === "admitted" &&
				writesVerdict(
					next,
					Arr.map(insertedRelations(next), (relation) => ({ relation, op: "insert" as const }))
				).kind === "written")
		let spec = source.draw(specs)
		for (const [r, relation] of spec.relations.entries()) {
			if (relation.generated.kind !== "v" || !source.draw(boolean)) {
				continue
			}
			const offered = Arr.filter(rowSourcesOf(spec, r), (read) =>
				writes(withGeneration(spec, r, { kind: "row", source: read }))
			)
			if (Arr.isReadonlyArrayNonEmpty(offered)) {
				spec = withGeneration(spec, r, { kind: "row", source: source.draw(element(offered)) })
			}
		}
		for (const [f, family] of spec.families.entries()) {
			const stepped = Arr.some(spec.steps, (step) => step.family === f)
			const generation = relationAt(spec, family.member).generated
			const drawnByFamily =
				generation.kind === "row" &&
				((generation.source.kind === "index" && generation.source.family === f) ||
					(generation.source.kind === "copy" &&
						((copy) => copy.family === f && copy.axis !== "last" && copy.source.kind === "caller")(
							copyAt(spec, generation.source.copy)
						)))
			if (family.fold !== "sum" || stepped || !drawnByFamily) {
				continue
			}
			const next: FillSpec = { ...spec, steps: [...spec.steps, { kind: "generated", family: f }] }
			if (writes(next) && source.draw(boolean)) {
				spec = next
			}
		}
		return spec
	}

/**
 * The copies family `f`'s sum fold may step: each a copy of its member's of a caller's `v` or a generated `g` along an
 * owner axis, its own family's, or, for a counted family, a sequence's whose member its member is too.
 */
const steppable = (spec: FillSpec, f: number): ReadonlyArray<number> => {
	const family = familyAt(spec, f)
	return Arr.flatMap(spec.copies, (c, j) => {
		const along = familyAt(spec, c.family)
		return c.axis === "owner" &&
			holderOf(spec, c) === family.member &&
			(c.source.kind === "caller" || c.source.kind === "generated") &&
			(c.family === f || (family.kind === "counted" && along.kind !== "counted"))
			? [j]
			: []
	})
}

/** The axis a copy feature draws. */
const axisOf = {
	"owner copy": "owner",
	"predecessor copy": "predecessor",
	"last copy": "last"
} as const satisfies Readonly<Record<string, Axis>>

const relationsNonEmpty = (
	relations: ReadonlyArray<RelationSpec>
): Arr.NonEmptyReadonlyArray<RelationSpec> => {
	const [first, ...rest] = relations
	return [defined(first, "a specification has a relation"), ...rest]
}

/**
 * When a write fills a column of a row, by the reference model: entering the row, before its sequences' members; after
 * the members of each of the sequences `families` the row owns, by index; or by counted family `family`'s own fill,
 * after the nested write: its count, which it knows before its members, or its end, after them.
 */
type Stage =
	| { readonly kind: "entering" }
	| { readonly kind: "after"; readonly families: ReadonlySet<number> }
	| { readonly kind: "counted"; readonly family: number; readonly part: "count" | "end" }

/** Why the reference refuses a copy: the UnfillableField causes it may report (core/causes.ts FilledLater). */
type LaterKind = "afterMembers" | "countedFill" | "unreached"

/**
 * The reference's verdict on a specification, in the order the compiler decides them: a relation no write fills or
 * no delete removes whole, sequences that nest each other in a cycle (`nestingCycle`) or families, ordered or counted,
 * that nest relations in a cycle below a unit's root (`unitCycle`, each root a cycle is below); then copies no write
 * fills, each with the causes it may be reported by; else admitted. A counted family's member may also be a sequence's member, a tree's node or a sequence's owner: the
 * walk fills its row and the counted family's fill completes it.
 */
type Verdict =
	| { readonly kind: "unwritable"; readonly cause: "nestingCycle" }
	| {
			readonly kind: "unwritable"
			readonly cause: "unitCycle"
			readonly roots: ReadonlySet<number>
	  }
	| {
			readonly kind: "unfillable"
			readonly copies: ReadonlyArray<{
				readonly copy: number
				readonly later: ReadonlyArray<LaterKind>
			}>
	  }
	| { readonly kind: "admitted" }

/** Whether the reference finds sequences that nest each other in a cycle, which no write fills: see `Verdict`. */
const nestingCycle = (spec: FillSpec): boolean => {
	const nests = Arr.filter(spec.families, (s) => s.kind === "ordered")
	const reaches = (from: number, to: number): boolean => {
		const seen = new Set<number>()
		const pending = [from]
		for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
			for (const s of nests) {
				if (s.owner === at) {
					if (s.member === to) {
						return true
					}
					if (!seen.has(s.member)) {
						seen.add(s.member)
						pending.push(s.member)
					}
				}
			}
		}
		return false
	}
	return Arr.some(nests, (s) => reaches(s.member, s.owner) || s.member === s.owner)
}

/**
 * Whether a source on a row of relation `row` reads a copy the row holds: a copy, or a `g` generated from one, which no
 * fill but the copy's own family's lays out where that family is a counted one's.
 */
const readsCopy = (spec: FillSpec, row: number, source: CopySource): boolean => {
	const generation = relationAt(spec, row).generated
	return (
		source.kind === "copy" ||
		(source.kind === "generated" && generation.kind === "row" && generation.source.kind === "copy")
	)
}

/** The fields relation `r`'s `g` is generated from: none where it holds none, its `v`, and a field of its row it reads. */
const generationReads = (spec: FillSpec, r: number): ReadonlyArray<string> => {
	const generation = relationAt(spec, r).generated
	switch (generation.kind) {
		case "none":
			return []
		case "v":
			return ["v"]
		case "row":
			return ["v", sourceField(generation.source)]
	}
}

/**
 * The stage of a source on a row of its relation, by the reference model. A sequence's fold end waits on that
 * sequence's members, and so does a copy along its last axis. A copy's own stage is a counted family's fill for a copy
 * of a counted family, and entering otherwise: a tree root's copy along its owner axis is its start, the axis's base.
 */
const stageOf = (spec: FillSpec, row: number, source: CopySource): Stage => {
	switch (source.kind) {
		case "generated": {
			const generation = relationAt(spec, row).generated
			return generation.kind === "row"
				? stageOf(spec, row, generation.source)
				: { kind: "entering" }
		}
		case "caller":
		case "index":
		case "start":
		case "end":
			return { kind: "entering" }
		case "count": {
			const family = familyAt(spec, source.family)
			return isSequenceSpec(family)
				? { kind: "entering" }
				: { kind: "counted", family: source.family, part: "count" }
		}
		case "fold": {
			const family = familyAt(spec, source.family)
			return isSequenceSpec(family)
				? { kind: "after", families: new Set([source.family]) }
				: { kind: "counted", family: source.family, part: "end" }
		}
		case "copy": {
			const copy = copyAt(spec, source.copy)
			const family = familyAt(spec, copy.family)
			if (!isSequenceSpec(family)) {
				return { kind: "counted", family: copy.family, part: "count" }
			}
			return copy.axis === "last"
				? { kind: "after", families: new Set([copy.family]) }
				: { kind: "entering" }
		}
	}
}

/**
 * The walk's order a copy along a sequence's owner axis asks of its owner, at each position: every other sequence its
 * source waits on is walked before the copy's own family. A copy its own source refuses asks nothing.
 */
const orderingOf = (
	spec: FillSpec,
	j: number
): ReadonlyArray<{ readonly before: number; readonly family: number }> => {
	const copy = copyAt(spec, j)
	if (copy.axis !== "owner" || !isSequenceSpec(familyAt(spec, copy.family))) {
		return []
	}
	const stage = stageOf(spec, sourceRelationOf(spec, copy), copy.source)
	return stage.kind === "after" && !stage.families.has(copy.family)
		? Arr.map([...stage.families], (before) => ({ before, family: copy.family }))
		: []
}

/**
 * The copies whose order the walk cannot keep: each asks that a sequence of its owner come before its own family,
 * where its own family must already come before that sequence, through every copy's ordering of that owner at that
 * position. No order of the walk fills either first, so each is refused as filled after its members.
 */
const orderCycles = (spec: FillSpec): ReadonlySet<number> => {
	const asked = Arr.flatMap(spec.copies, (copy, j) =>
		Arr.map(orderingOf(spec, j), (o) => ({ ...o, copy: j, row: sourceRelationOf(spec, copy) }))
	)
	const reaches = (row: number, from: number, to: number): boolean => {
		const seen = new Set<number>()
		const pending = [from]
		for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
			if (at === to) {
				return true
			}
			for (const o of asked) {
				if (o.row === row && o.before === at && !seen.has(o.family)) {
					seen.add(o.family)
					pending.push(o.family)
				}
			}
		}
		return false
	}
	return new Set(Arr.flatMap(asked, (o) => (reaches(o.row, o.family, o.before) ? [o.copy] : [])))
}

/**
 * The axis along which copy `j` is a chain, none where it is none: its source, read through the `g` that reads a field
 * of its row and the copies along its own family's axis that it meets, each the source it copies on the row that axis
 * names, comes back to it. A predecessor copy's chain runs along its family's slots, a tree's owner copy's along its
 * depth; each is a left fold the reference writer follows to the axis's base, where the copy holds its start.
 */
export const chainOf = (spec: FillSpec, j: number): Axis | undefined => {
	const copy = copyAt(spec, j)
	if (
		copy.axis === "last" ||
		(copy.axis === "owner" && familyAt(spec, copy.family).kind !== "tree")
	) {
		return undefined
	}
	const generation = relationAt(spec, holderOf(spec, copy)).generated
	const seen = new Set<number>()
	let at: CopySource = copy.source
	for (;;) {
		if (at.kind === "generated" && generation.kind === "row") {
			at = generation.source
			continue
		}
		if (at.kind !== "copy") {
			return undefined
		}
		if (at.copy === j) {
			return copy.axis
		}
		const read = copyAt(spec, at.copy)
		if (read.family !== copy.family || read.axis !== copy.axis || seen.has(at.copy)) {
			return undefined
		}
		seen.add(at.copy)
		at = read.source
	}
}

/** The causes the reference refuses copy `j` by, none when a write fills it: see the module's header. */
const refusalsOf = (
	spec: FillSpec,
	j: number,
	cycles: ReadonlySet<number>
): ReadonlyArray<LaterKind> => {
	const copy = copyAt(spec, j)
	const family = familyAt(spec, copy.family)
	const later = new Set<LaterKind>(cycles.has(j) ? ["afterMembers"] : [])
	const stage = stageOf(spec, sourceRelationOf(spec, copy), copy.source)
	if (stage.kind === "counted") {
		const own = stage.family === copy.family
		if (!isSequenceSpec(family) && copy.axis === "owner" && own) {
			if (stage.part === "end") {
				later.add("afterMembers")
			}
		} else {
			later.add("countedFill")
			if (readsCopy(spec, sourceRelationOf(spec, copy), copy.source) && !own) {
				later.add("unreached")
			}
		}
	} else if (
		copy.axis === "owner" &&
		isSequenceSpec(family) &&
		stage.kind === "after" &&
		stage.families.has(copy.family)
	) {
		later.add("afterMembers")
	}
	return Arr.sort([...later], Order.String)
}

/**
 * The units' roots, of `families`, that families nest relations below in a cycle: each relation that owns a family and
 * is a member of none but its own tree, from which a walk down the families that nest one relation under another, a
 * tree's own aside, comes back to a relation it has already passed. A unit's delete removes every row nested under its
 * rows (docs/schema.md "Families", a group is deleted whole), which such a cycle leaves no set of whole groups.
 */
export const unitCycleRoots = (families: ReadonlyArray<FamilySpec>): ReadonlySet<number> => {
	const nesting = Arr.filter(families, (f) => f.kind !== "tree")
	const roots = Arr.dedupe(
		Arr.flatMap(families, (f) => (Arr.some(nesting, (n) => n.member === f.owner) ? [] : [f.owner]))
	)
	/** Whether a walk from `at`, the relations `passed` on its way, comes back to one of them. */
	const loops = (at: number, passed: ReadonlySet<number>): boolean =>
		passed.has(at) ||
		Arr.some(nesting, (n) => n.owner === at && loops(n.member, new Set([...passed, at])))
	return new Set(Arr.filter(roots, (root) => loops(root, new Set())))
}

/** The reference's verdict on a specification: see `Verdict`. */
export const verdictOf = (spec: FillSpec): Verdict => {
	if (nestingCycle(spec)) {
		return { kind: "unwritable", cause: "nestingCycle" }
	}
	const roots = unitCycleRoots(spec.families)
	if (roots.size > 0) {
		return { kind: "unwritable", cause: "unitCycle", roots }
	}
	const cycles = orderCycles(spec)
	const copies = Arr.flatMap(spec.copies, (_, j) => {
		const later = refusalsOf(spec, j, cycles)
		return Arr.isReadonlyArrayNonEmpty(later) ? [{ copy: j, later }] : []
	})
	return Arr.isReadonlyArrayNonEmpty(copies) ? { kind: "unfillable", copies } : { kind: "admitted" }
}

/**
 * A copy's own class as the suites' situations name it: what its source is filled by, relative to its axis: entering
 * its row; after the members of the copy's own family; after the members of another sequence its row owns; or a
 * counted family's count or end.
 */
export type SourceClass =
	| "entering"
	| "after its own family"
	| "after another family"
	| "counted count"
	| "counted end"

/** The class of a copy's source on a member row of its relation, the reference's stage spelled as a situation. */
export const sourceClassOf = (spec: FillSpec, j: number): SourceClass => {
	const copy = copyAt(spec, j)
	const stage = stageOf(spec, sourceRelationOf(spec, copy), copy.source)
	switch (stage.kind) {
		case "entering":
			return "entering"
		case "after":
			return stage.families.has(copy.family) ? "after its own family" : "after another family"
		case "counted":
			return stage.part === "count" ? "counted count" : "counted end"
	}
}

/** A relation built at run time, as a check over one types it: its name, fields and key known only then. */
type BuiltRelation = Relation<
	string,
	Record<string, FieldBase>,
	readonly [string, ...Array<string>]
>

/** The row a selection's predicate reads, as a check over a relation built at run time reads it. */
type Row = RowScalars<BuiltRelation>

/** The pattern a tree root's text field is declared under, as its pattern law states it. */
export const rootTextPattern: { readonly source: "^.*$"; readonly flags: "su" } = {
	source: "^.*$",
	flags: "su"
}

/**
 * A tree root's and a group's text field, as pantry's package and path are: any text of at most 16 UTF-8 bytes, which
 * every root value the fill writes is (`rootValuesOf`, `p` or `q` and a row's id), its byte bound what admits every
 * key, reference and family axis over it (schema/representability.ts keyDatums).
 */
const rootText = str.and(str.bytes(16), str.regex(rootTextPattern.source, rootTextPattern.flags))

/**
 * The fields of relation `r` of a specification, in declared order. A suite that adds fields of its own to a
 * specification's relations adds them after these.
 */
export const fieldsOf = (spec: FillSpec, r: number): Record<string, FieldBase> => {
	const fields: Record<string, FieldBase> = { [worldName]: Id, id: Id, v: int8 }
	for (const [f, family] of spec.families.entries()) {
		if (family.owner === r) {
			fields[countName(f)] = drawn(natural)
			if (family.fold === "sum") {
				fields[foldName(f)] = accumulated(int8, 0n)
			}
			if (family.fold === "count") {
				fields[foldName(f)] = accumulated(natural, 0n)
			}
		}
		if (family.member === r) {
			if (family.kind === "tree") {
				for (const name of rootFieldsOf(f)) {
					fields[name] = rootText
				}
				fields[groupName(f)] = drawn(natural)
				fields["start"] = drawn(natural)
				fields["end"] = drawn(natural)
			} else {
				for (const [name, type] of Arr.drop(
					Arr.zip(groupFieldsOf(spec, f), groupTypesOf(spec, f)),
					1
				)) {
					fields[name] = type
				}
			}
			if (family.kind !== "counted") {
				fields[indexName(f)] = drawn(natural)
			}
		}
	}
	for (const [j, copy] of spec.copies.entries()) {
		if (holderOf(spec, copy) === r) {
			fields[copyName(j)] = naturalSource(spec, copy.source, new Set([j]))
				? accumulated(natural, 0n)
				: accumulated(int8, 0n)
		}
	}
	return fields
}

/**
 * Relation `r` of `spec` named `name` over `fields`, its `g` generated where the specification says so: from its row's
 * `v`, or as the greater of its `v` and the field of its row the specification names, a natural one by its base. A
 * suite that adds fields of its own to a specification's relations builds them by it too.
 */
export const generationRelation = (
	spec: FillSpec,
	r: number,
	name: string,
	fields: Record<string, FieldBase>
): BuiltRelation => {
	const generation = relationAt(spec, r).generated
	switch (generation.kind) {
		case "none":
			return relation(name, fields, keyOfRelation(spec, r), [])
		case "v":
			return generatedRelation(
				name,
				fields,
				keyOfRelation(spec, r),
				(row) => ({ g: generatedField(int8, row["v"], []) }),
				[]
			)
		case "row": {
			const field = sourceField(generation.source)
			const natural = naturalSource(spec, generation.source, new Set())
			return generatedRelation(
				name,
				fields,
				keyOfRelation(spec, r),
				(row) => ({
					g: generatedField(
						int8,
						computeCore.greatest(row["v"], natural ? computeCore.base(row[field]) : row[field]),
						[]
					)
				}),
				[]
			)
		}
	}
}

/** The relation value of relation `r` (`generationRelation`). */
const relationValue = (spec: FillSpec, r: number): BuiltRelation =>
	generationRelation(spec, r, relationName(r), fieldsOf(spec, r))

/**
 * The schema of a specification under any declared name, with its relation values by name, and each family's statement
 * by its index, whose law a refusal at the family's own keys names.
 */
interface BuiltFill {
	readonly relations: Readonly<Record<string, AnyRelation>>
	readonly statements: ReadonlyArray<Statement>
	readonly families: ReadonlyArray<AnyFamily>
	readonly rename: (declared: string) => ReturnType<typeof schemaOf>
}

const schemaOf = (
	declared: string,
	relations: Readonly<Record<string, AnyRelation>>,
	statements: ReadonlyArray<Statement>
) => schema(declared, Rec.values(relations), statements)

/** A tree's member side reads every row but its root, the rows whose start is above zero. */
const treeMembers = (t: AnyRelation) =>
	selectBuilder(t, (row: Row) => logicValue.gt(defined(row["start"], "a tree's start"), 0n), [])

/** Family `f`'s statement of its kind over its member and its slots. */
const familyStatement = (
	spec: FillSpec,
	f: number,
	member: AnyRelation,
	slots: unknown
): AnyFamily => {
	switch (familyAt(spec, f).kind) {
		case "tree":
			return treeBuilder(member, groupName(f), indexName(f), countName(f), [])
		case "ordered":
			return orderedBuilder(onBuilder(member, [...groupFieldsOf(spec, f), indexName(f)]), slots, [])
		case "counted":
			return countedBuilder(onBuilder(member, groupFieldsOf(spec, f)), slots, [])
	}
}

/**
 * The heading of the unit relation `r` sits in under the `owners` layout (`UnitLayout`), each field by its name and
 * type: a tree's relation's root, its key but its start; a relation its family's group keys, that group, its key but its
 * `id`; any other relation's whole key, its world and its `id`.
 */
const headingOf = (spec: FillSpec, r: number): ReadonlyArray<readonly [string, FieldBase]> => {
	const key = Arr.zip(keyOfRelation(spec, r), keyTypesOf(spec, r))
	return treeOn(spec, r) === undefined && keyFamilyOf(spec, r) === undefined
		? key
		: Arr.dropRight(key, 1)
}

/**
 * The units and `mutable` statements that open a specification's mutable relations, by its layout (`UnitLayout`): over
 * the world, the one unit over the world every key leads with (test/support/open.ts opened), as an application's
 * content sits in its package's unit, so every read a write makes, a family's group, a law's row or a delete through an
 * owner, binds the world; over owners, a unit for each heading a mutable relation sits under (`headingOf`), named by its
 * fields, so a read binds the unit of each row it reaches, an owner's key where a member's group carries it.
 */
const openedOf = (
	spec: FillSpec,
	values: ReadonlyArray<BuiltRelation>
): ReadonlyArray<Statement> => {
	const open = Arr.filter(relationIndices(spec), (r) => relationAt(spec, r).mutable)
	const valueAt = (r: number): BuiltRelation => defined(values[r], `the relation value ${r}`)
	if (layoutOf(spec) === "world") {
		return opened(Arr.map(open, valueAt))
	}
	const headings = new Map<string, ReadonlyArray<readonly [string, FieldBase]>>()
	for (const r of open) {
		const heading = headingOf(spec, r)
		headings.set(
			`u_${Arr.join(
				Arr.map(heading, ([name]) => name),
				"_"
			)}`,
			heading
		)
	}
	return [
		...Arr.map(Arr.fromIterable(headings), ([name, heading]) =>
			unitBuilder(name, Rec.fromEntries(heading), false, "keyed", [])
		),
		...Arr.map(open, (r) => mutableBuilder(valueAt(r), []))
	]
}

/**
 * The schema value of a specification, by the builders, each statement where the specification states it, and its
 * mutable relations open in the units its layout lays them in (`openedOf`).
 */
export const buildFill = (spec: FillSpec): BuiltFill => {
	const values = Arr.map(spec.relations, (_, r) => relationValue(spec, r))
	const valueAt = (r: number): AnyRelation => defined(values[r], `the relation value ${r}`)
	const statements: Array<Statement> = []
	const families: Array<AnyFamily> = []
	for (const [f, family] of spec.families.entries()) {
		const owner = valueAt(family.owner)
		const member = valueAt(family.member)
		const slots = finBuilder(owner, countName(f), [])
		const stated = familyStatement(spec, f, member, slots)
		families.push(stated)
		statements.push(stated)
		if (family.fold !== "none") {
			statements.push(
				foldBuilder(
					stated,
					family.fold === "sum" ? monoids.sum : monoids.count,
					onBuilder(
						member,
						family.fold === "sum"
							? [...groupFieldsOf(spec, f), stepField(spec, f)]
							: groupFieldsOf(spec, f)
					),
					onBuilder(owner, [...keyOfRelation(spec, family.owner), foldName(f)]),
					[]
				)
			)
		}
	}
	for (const [j, copy] of spec.copies.entries()) {
		const family = familyAt(spec, copy.family)
		const owner = valueAt(family.owner)
		const member = valueAt(family.member)
		const side = family.kind === "tree" ? treeMembers(member) : member
		const field = sourceField(copy.source)
		const group = groupFieldsOf(spec, copy.family)
		const key = keyOfRelation(spec, family.owner)
		switch (copy.axis) {
			case "owner":
				statements.push(
					containedBuilder(
						onBuilder(side, [...group, copyName(j)]),
						onBuilder(owner, [...key, field]),
						[]
					)
				)
				break
			case "predecessor":
				statements.push(
					containedBuilder(
						onBuilder(side, [...group, predBuilder(indexName(copy.family), []), copyName(j)]),
						onBuilder(side, [...group, indexName(copy.family), field]),
						[]
					)
				)
				break
			case "last":
				statements.push(
					containedBuilder(
						onBuilder(owner, [...key, predBuilder(countName(copy.family), []), copyName(j)]),
						onBuilder(side, [...group, indexName(copy.family), field]),
						[]
					)
				)
				break
		}
	}
	appendAll(statements, openedOf(spec, values))
	const relations = Rec.fromEntries(Arr.map(values, (v) => [v.name, v] as const))
	return {
		relations,
		statements,
		families,
		rename: (declared) => schemaOf(declared, relations, statements)
	}
}

/** One row of an instance: its relation, its id, its `v`, and each family it is a member of with its owner and slot. */
export interface InstanceRow {
	readonly relation: number
	readonly id: number
	readonly v: bigint
	readonly memberOf: ReadonlyArray<{
		readonly family: number
		readonly owner: number
		readonly slot: number
	}>
}

/** How an instance is written: which relations a ChangeSet inserts, and which it writes nested under their owners. */
const nestedOnly = (spec: FillSpec, r: number): boolean =>
	Arr.some(spec.families, (f) => f.kind === "ordered" && f.member === r)

/** How many rows an instance holds at most: a bound on its size, which keeps a case small. */
const instanceBound = 24

/** A row of an instance as it is made: its counted families' owners are named once every row is made. */
interface DraftRow {
	readonly relation: number
	readonly id: number
	readonly v: bigint
	readonly memberOf: Array<InstanceRow["memberOf"][number]>
}

/**
 * An instance of an admitted specification: some rows of each relation a ChangeSet inserts itself (no ordered family's
 * member), each sequence's members nested under their owner's rows, a tree's nodes to a few levels; then every row of
 * a counted family's member, nested or not, names an owner of each counted family it belongs to. Relations name their
 * owners in their order, and a counted family's owner's relation comes before its member's, so every owner is made
 * first; a relation with a counted family none of whose owner's rows is left loses every row, and every row nested
 * under one. `count` says how many rows of a kind, between its bounds, and `value` each row's `v`.
 */
const instanceOf = (
	spec: FillSpec,
	count: (lo: number, hi: number) => number,
	value: (id: number) => bigint
): ReadonlyArray<InstanceRow> => {
	const rows: Array<DraftRow> = []
	const make = (relation: number, memberOf: InstanceRow["memberOf"], depth: number): void => {
		if (rows.length >= instanceBound) {
			return
		}
		const id = rows.length + 1
		rows.push({ relation, id, v: value(id), memberOf: [...memberOf] })
		for (const [f, family] of spec.families.entries()) {
			if (family.owner !== relation || family.kind === "counted") {
				continue
			}
			if (family.kind === "tree" && depth >= 3) {
				continue
			}
			const k = count(0, 2)
			for (let slot = 0; slot < k; slot += 1) {
				make(family.member, [{ family: f, owner: id, slot }], depth + 1)
			}
		}
	}
	const countedOf = (r: number): ReadonlyArray<number> =>
		Arr.flatMap(spec.families, (f, k) => (f.kind === "counted" && f.member === r ? [k] : []))
	for (const [r] of spec.relations.entries()) {
		if (!nestedOnly(spec, r)) {
			const k = count(0, Arr.isReadonlyArrayNonEmpty(countedOf(r)) ? 3 : 2)
			for (let i = 0; i < k; i += 1) {
				make(r, [], 0)
			}
		}
	}
	const removed = new Set<number>()
	const left = (r: number): ReadonlyArray<DraftRow> =>
		Arr.filter(rows, (row) => row.relation === r && !removed.has(row.id))
	for (const [r] of spec.relations.entries()) {
		const memberships = countedOf(r)
		const candidates = Arr.map(memberships, (f) => left(familyAt(spec, f).owner))
		if (Arr.some(candidates, (c) => c.length === 0)) {
			for (const row of left(r)) {
				removed.add(row.id)
			}
			for (const row of rows) {
				if (
					Arr.some(
						row.memberOf,
						(m) => isSequenceSpec(familyAt(spec, m.family)) && removed.has(m.owner)
					)
				) {
					removed.add(row.id)
				}
			}
			continue
		}
		for (const row of left(r)) {
			for (const [i, f] of memberships.entries()) {
				const choices = defined(candidates[i], "an owner's rows")
				row.memberOf.push({
					family: f,
					owner: defined(choices[count(0, choices.length - 1)], "an owner").id,
					slot: 0
				})
			}
		}
	}
	return Arr.flatMap(rows, (row) =>
		removed.has(row.id)
			? []
			: [{ relation: row.relation, id: row.id, v: row.v, memberOf: row.memberOf }]
	)
}

/** An instance drawn: its counts and its values each a decision, values small around zero. */
export const instanceGen =
	(spec: FillSpec): Gen<ReadonlyArray<InstanceRow>> =>
	(source) =>
		instanceOf(
			spec,
			(lo, hi) => source.draw(int(lo, hi)),
			() => BigInt(source.draw(int(-2, 3)))
		)

/** The instance an exhaustion writes of a specification, drawing nothing: every count its most, every `v` its id's
 * place among six values around zero, so sums and copies differ from row to row. */
export const fullInstance = (spec: FillSpec): ReadonlyArray<InstanceRow> =>
	instanceOf(
		spec,
		(_lo, hi) => hi,
		(id) => BigInt((id % 6) - 2)
	)

/** A row's membership of family `f`: its owner and its slot; none when it is no member of `f`. */
export const membershipIn = (
	row: InstanceRow,
	f: number
): InstanceRow["memberOf"][number] | undefined =>
	Option.getOrUndefined(Arr.findFirst(row.memberOf, (m) => m.family === f))

/** The uuid an instance's row `id` is written as. */
export const uuidOfRow = (id: number): string =>
	`00000000-0000-4000-8000-${pipe(id.toString(16), Str.padStart(12, "0"))}`

/** The world every row of an instance is written in (`worldName`): the uuid of no row, an instance's rows numbered from 1. */
const worldOfRows: string = uuidOfRow(0)

/** The world as a fact states it, every top fact's first field: a nested fact's nesting supplies it. */
export const worldEntry: readonly [string, string] = [worldName, worldOfRows]

/** A row's fields as the reference writer fills them, by name: a uuid's text, every number a bigint. */
export type WrittenRow = Readonly<Record<string, string | bigint>>

/**
 * Every field of every row of an instance, as the reference writer fills it: see the module's header. A tree's root
 * is its own parent and holds its own id as its root field; its interval starts at 0.
 */
export const writtenRows = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>
): ReadonlyMap<number, WrittenRow> => {
	const byId = new Map(Arr.map(rows, (row) => [row.id, row] as const))
	const rowOf = (id: number): InstanceRow => defined(byId.get(id), `the row ${id}`)
	const membership = (row: InstanceRow, f: number) => membershipIn(row, f)
	const membersOf = (owner: number, f: number): ReadonlyArray<InstanceRow> =>
		Arr.sort(
			Arr.filter(rows, (row) => membership(row, f)?.owner === owner),
			Order.mapInput(Order.Number, (row: InstanceRow) => membership(row, f)?.slot ?? 0)
		)
	const rootOf = (row: InstanceRow, tree: number): InstanceRow => {
		let at = row
		for (let up = membership(at, tree); up !== undefined; up = membership(at, tree)) {
			at = rowOf(up.owner)
		}
		return at
	}
	const sizeOf = (row: InstanceRow, tree: number): number =>
		Arr.reduce(membersOf(row.id, tree), 1, (n, child) => n + sizeOf(child, tree))
	const startOf = (row: InstanceRow, tree: number): number => {
		const up = membership(row, tree)
		if (up === undefined) {
			return 0
		}
		const siblings = membersOf(up.owner, tree)
		const before = Arr.filter(siblings, (s) => (membership(s, tree)?.slot ?? 0) < up.slot)
		return Arr.reduce(before, startOf(rowOf(up.owner), tree) + 1, (n, s) => n + sizeOf(s, tree))
	}
	const sourceValue = (row: InstanceRow, source: CopySource): bigint => {
		switch (source.kind) {
			case "caller":
				return row.v
			case "generated": {
				const generation = relationAt(spec, row.relation).generated
				if (generation.kind !== "row") {
					return row.v
				}
				const read = sourceValue(row, generation.source)
				return read > row.v ? read : row.v
			}
			case "count":
				return BigInt(membersOf(row.id, source.family).length)
			case "index":
				return BigInt(membership(row, source.family)?.slot ?? 0)
			case "start":
			case "end": {
				const tree = defined(treeOn(spec, row.relation), "a tree's row")
				const start = startOf(row, tree)
				return BigInt(source.kind === "start" ? start : start + sizeOf(row, tree))
			}
			case "fold": {
				const family = familyAt(spec, source.family)
				const members = membersOf(row.id, source.family)
				const stepped = stepSourceOf(spec, source.family)
				return family.fold === "sum"
					? Arr.reduce(members, 0n, (sum, m) => sum + sourceValue(m, stepped))
					: BigInt(members.length)
			}
			case "copy":
				return copyValue(row, source.copy)
		}
	}
	const copyValue = (row: InstanceRow, j: number): bigint => {
		const copy = copyAt(spec, j)
		const family = familyAt(spec, copy.family)
		switch (copy.axis) {
			case "owner": {
				const up = membership(row, copy.family)
				return up === undefined ? 0n : sourceValue(rowOf(up.owner), copy.source)
			}
			case "predecessor": {
				const up = membership(row, copy.family)
				if (up === undefined || up.slot === 0) {
					return 0n
				}
				const before = Arr.findFirst(
					membersOf(up.owner, copy.family),
					(s) => membership(s, copy.family)?.slot === up.slot - 1
				)
				return Option.isSome(before) ? sourceValue(before.value, copy.source) : 0n
			}
			case "last": {
				const members = membersOf(row.id, copy.family)
				const last = members.at(-1)
				return last === undefined || family.kind === "counted" ? 0n : sourceValue(last, copy.source)
			}
		}
	}
	/**
	 * The values of a row's primary key, in its order (`keyOfRelation`): its world and a tree's root and its start, or
	 * the key of its owner in the family whose group keys it and its id, or its world and its id.
	 */
	const keyValuesOf = (row: InstanceRow): ReadonlyArray<string | bigint> => {
		const tree = treeOn(spec, row.relation)
		if (tree !== undefined) {
			return [
				worldOfRows,
				...rootValuesOf(rootOf(row, tree).id),
				sourceValue(row, { kind: "start" })
			]
		}
		const keyFamily = keyFamilyOf(spec, row.relation)
		if (keyFamily === undefined) {
			return [worldOfRows, uuidOfRow(row.id)]
		}
		const up = defined(membership(row, keyFamily), `the owner of ${row.id} in family ${keyFamily}`)
		return [...keyValuesOf(rowOf(up.owner)), uuidOfRow(row.id)]
	}
	return new Map(
		Arr.map(rows, (row) => {
			const fields: Record<string, string | bigint> = {
				[worldName]: worldOfRows,
				id: uuidOfRow(row.id),
				v: row.v
			}
			if (holdsGenerated(spec, row.relation)) {
				fields["g"] = sourceValue(row, { kind: "generated" })
			}
			for (const [f, family] of spec.families.entries()) {
				if (family.owner === row.relation) {
					fields[countName(f)] = BigInt(membersOf(row.id, f).length)
					if (family.fold !== "none") {
						fields[foldName(f)] = sourceValue(row, { kind: "fold", family: f })
					}
				}
				if (family.member !== row.relation) {
					continue
				}
				const up = membership(row, f)
				if (family.kind === "tree") {
					for (const [name, value] of rootEntries(f, rootOf(row, f).id)) {
						fields[name] = value
					}
					fields[groupName(f)] =
						up === undefined ? 0n : sourceValue(rowOf(up.owner), { kind: "start" })
					fields["start"] = sourceValue(row, { kind: "start" })
					fields["end"] = sourceValue(row, { kind: "end" })
				} else {
					for (const [name, value] of Arr.zip(
						groupFieldsOf(spec, f),
						keyValuesOf(up === undefined ? row : rowOf(up.owner))
					)) {
						fields[name] = value
					}
				}
				if (family.kind !== "counted") {
					fields[indexName(f)] = BigInt(up?.slot ?? 0)
				}
			}
			for (const [j, copy] of spec.copies.entries()) {
				if (holderOf(spec, copy) === row.relation) {
					fields[copyName(j)] = copyValue(row, j)
				}
			}
			return [row.id, fields] as const
		})
	)
}

/** A fact as a ChangeSet states it: its caller's fields, and each sequence's members nested at its count field. */
type Fact = { readonly [field: string]: unknown }

/**
 * The facts a ChangeSet inserts of an instance, by relation: each row no ordered family nests and no tree holds as a
 * member, with its world, its caller's fields, its counted families' group fields, a tree root's own id as its root
 * field, and every sequence's members nested at its count field in slot order, a tree's children among them; a nested
 * member states its caller's fields and its counted families' group fields alone, its nesting supplying its world.
 */
export const instanceFacts = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>
): ReadonlyMap<number, ReadonlyArray<Fact>> => factsAmong(spec, rows, rows)

/**
 * The group fields of family `f` naming `owner`, as a fact states them: the values of the owner's primary key, its
 * world and its id or its root and start, as the reference writer fills them in `written`.
 */
export const groupEntries = (
	spec: FillSpec,
	written: ReadonlyMap<number, WrittenRow>,
	f: number,
	owner: number
): ReadonlyArray<readonly [string, string | bigint]> => {
	const row = defined(written.get(owner), `the owner ${owner}`)
	return Arr.zip(
		groupFieldsOf(spec, f),
		Arr.map(keyOfRelation(spec, familyAt(spec, f).owner), (k) =>
			defined(row[k], `the owner's ${k}`)
		)
	)
}

/**
 * The facts a ChangeSet inserts of `stated`, rows of the instance `rows`, by relation (instanceFacts): each counted
 * family's group the values of its owner's key in `rows`.
 */
const factsAmong = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	stated: ReadonlyArray<InstanceRow>
): ReadonlyMap<number, ReadonlyArray<Fact>> => {
	const written = writtenRows(spec, rows)
	return statedFacts(spec, stated, {
		fields: () => ({}),
		group: (m) => groupEntries(spec, written, m.family, m.owner)
	})
}

/** What a fact states of a row beside its world, its id and its `v`: fields of its own, and each counted group's. */
interface FactParts {
	/** The row's fields its specification adds to fill.ts's, a caller states as it states `v`. */
	readonly fields: (row: InstanceRow) => Readonly<Record<string, unknown>>
	/** The group fields of a counted membership, led by the world, the values of its owner's key. */
	readonly group: (m: InstanceRow["memberOf"][number]) => ReadonlyArray<readonly [string, unknown]>
}

/**
 * The facts a ChangeSet inserts of `stated`, by relation, as instanceFacts states them, each row's own fields and its
 * counted groups' as `parts` gives them: each row no ordered family nests and no tree holds as a member, with its
 * world, its id, its `v`, its own fields, its counted families' group fields, a tree root's root, and every sequence's
 * members nested at its count field in slot order, a tree's children among them; a nested member states no world, its
 * nesting supplying it.
 */
export const statedFacts = (
	spec: FillSpec,
	stated: ReadonlyArray<InstanceRow>,
	parts: FactParts
): ReadonlyMap<number, ReadonlyArray<Fact>> => {
	const factOf = (row: InstanceRow, nested: boolean): Fact => {
		const fact: Record<string, unknown> = {
			[worldName]: worldOfRows,
			id: uuidOfRow(row.id),
			v: row.v,
			...parts.fields(row)
		}
		for (const m of row.memberOf) {
			if (familyAt(spec, m.family).kind === "counted") {
				for (const [field, value] of parts.group(m)) {
					fact[field] = value
				}
			}
		}
		for (const [f, family] of spec.families.entries()) {
			if (family.kind === "tree" && family.member === row.relation && !nested) {
				for (const [name, value] of rootEntries(f, row.id)) {
					fact[name] = value
				}
			}
			if (family.owner !== row.relation || family.kind === "counted") {
				continue
			}
			fact[countName(f)] = Arr.map(
				Arr.sort(
					Arr.filter(stated, (r) => membershipIn(r, f)?.owner === row.id),
					Order.mapInput(Order.Number, (r: InstanceRow) => membershipIn(r, f)?.slot ?? 0)
				),
				(member) => factOf(member, true)
			)
		}
		return nested ? Rec.remove(fact, worldName) : fact
	}
	const out = new Map<number, Array<Fact>>()
	for (const row of stated) {
		const nested = Arr.some(row.memberOf, (m) => familyAt(spec, m.family).kind !== "counted")
		if (nested) {
			continue
		}
		const list = out.get(row.relation) ?? []
		list.push(factOf(row, false))
		out.set(row.relation, list)
	}
	return out
}

/** The relations a ChangeSet inserting an instance writes itself: every one no ordered family nests. */
export const insertedRelations = (spec: FillSpec): ReadonlyArray<number> =>
	Arr.filter(
		Arr.map(spec.relations, (_, r) => r),
		(r) => !nestedOnly(spec, r)
	)

/**
 * What a refusal of copy `j` names, by the specification: the relation its field is on, its field, its family, the
 * column it reads and the relation it reads it on, and its axis.
 */
export const copyNamed = (
	spec: FillSpec,
	j: number
): {
	readonly relation: string
	readonly field: string
	readonly family: { readonly owner: string; readonly count: string }
	readonly source: { readonly relation: string; readonly column: string }
	readonly axis: Axis
} => {
	const copy = copyAt(spec, j)
	const family = familyAt(spec, copy.family)
	return {
		relation: relationName(holderOf(spec, copy)),
		field: copyName(j),
		family: { owner: relationName(family.owner), count: countName(copy.family) },
		source: {
			relation: relationName(sourceRelationOf(spec, copy)),
			column: sourceField(copy.source)
		},
		axis: copy.axis
	}
}

/** Whether a field of a relation is filled by a counted family's own fill, after the nested write: a counted family's
 * count or the end of a fold over one on its owner, and a copy along a counted family's owner axis on its member. */
const countedFilled = (spec: FillSpec, relation: number, field: string): boolean =>
	Arr.some(
		spec.families,
		(f, k) =>
			f.kind === "counted" &&
			f.owner === relation &&
			(field === countName(k) || field === foldName(k))
	) ||
	Arr.some(
		spec.copies,
		(c, j) =>
			field === copyName(j) &&
			holderOf(spec, c) === relation &&
			familyAt(spec, c.family).kind === "counted"
	)

/**
 * Whether a fact states field `field` of its row of relation `relation`, as an insert writes it: every field the
 * reference writer fills (`writtenRows`) but the generated `g`, which PostgreSQL computes, and one a counted family's own
 * fill draws from its stored group (`countedFilled`). So a nested row states its place, its copies and accumulators
 * along each sequence and a tree node's interval, and an owner its count and fold end of each sequence it owns, which
 * the walk fills from where the nesting places each row (write/family/nesting.ts "What a nested fact states").
 */
export const factStates = (spec: FillSpec, relation: number, field: string): boolean =>
	field !== "g" && !countedFilled(spec, relation, field)

/** A write of one relation of a specification, as one member of a ChangeSet states it. */
export interface SpecWrite {
	readonly relation: number
	readonly op: "insert" | "put" | "delete"
}

/**
 * A value the reference finds a change leaves stale, which a refill of its family draws again: the column the change
 * makes, by a write or by a refill, the write the change starts from (a refill's, the one whose path first reached
 * it), every relation the change passes on its way (its own, then each its cascade reaches), the families whose owner
 * axes carry it there, in order, the value drawn from it, and the family whose refill draws it.
 */
export interface StaleSpec {
	readonly changed: ChangedColumn
	readonly from: "write" | "refill"
	readonly origin: SpecWrite
	readonly passed: Arr.NonEmptyReadonlyArray<string>
	readonly hops: ReadonlyArray<number>
	readonly reader: DerivedReader
	readonly family: number
}

/**
 * A change's cascade along a family's owner axis into its member's copy, whether or not a value reads it
 * (analysis/theory/refill.ts Carried): the column the change makes, the write it starts from, the families whose owner
 * axes carry it before, in order, and the family whose owner axis carries it into its member's copy.
 */
interface CascadeSpec {
	readonly changed: ChangedColumn
	readonly origin: SpecWrite
	readonly hops: ReadonlyArray<number>
	readonly family: number
}

/** Family `f` as a refusal names it. */
const familyNamed = (spec: FillSpec, f: number): FamilyName => ({
	owner: relationName(familyAt(spec, f).owner),
	count: countName(f)
})

/**
 * The values of relation `r`'s families but those `except` names that read its column `column` and are drawn only when
 * their row is written, each with its family: a sum fold stepping the column, and a copy along a predecessor axis, a
 * last axis or a tree's owner axis.
 */
const derivedReaders = (
	spec: FillSpec,
	r: number,
	column: string,
	except: (k: number) => boolean
): ReadonlyArray<{ readonly reader: DerivedReader; readonly family: number }> => [
	...Arr.flatMap(spec.families, (l, k) =>
		l.member === r && !except(k) && l.fold === "sum" && column === stepField(spec, k)
			? [
					{
						family: k,
						reader: {
							kind: "fold" as const,
							family: familyNamed(spec, k),
							relation: relationName(l.owner),
							column: foldName(k)
						}
					}
				]
			: []
	),
	...Arr.flatMap(spec.copies, (c, j) => {
		const l = familyAt(spec, c.family)
		if (l.member !== r || except(c.family) || sourceField(c.source) !== column) {
			return []
		}
		const family = familyNamed(spec, c.family)
		const at = (kind: DerivedReader["kind"], relation: number) => [
			{
				family: c.family,
				reader: { kind, family, relation: relationName(relation), column: copyName(j) }
			}
		]
		switch (c.axis) {
			case "predecessor":
				return at("predecessor", r)
			case "last":
				return at("last", l.owner)
			case "owner":
				return l.kind === "tree" ? at("tree", r) : []
		}
	})
]

/** The relations an insert of `r` nests, through its sequences, every one but `r`. */
const nestedBy = (spec: FillSpec, r: number): ReadonlySet<number> => {
	const nested = new Set<number>()
	const pending = [r]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		for (const s of spec.families) {
			if (s.owner === at && s.kind !== "counted" && s.member !== r && !nested.has(s.member)) {
				nested.add(s.member)
				pending.push(s.member)
			}
		}
	}
	return nested
}

/** Whether relation `r` is a member of an immutable owner's family, a tree's aside: its family is fixed when its owner
 * is inserted, so no write of `r` alone may add to it or take from it. */
export const fixedMember = (spec: FillSpec, r: number): boolean =>
	Arr.some(
		spec.families,
		(f) => f.member === r && f.kind !== "tree" && !relationAt(spec, f.owner).mutable
	)

/**
 * Whether the README's rules admit an insert of relation `r` with no other insert beside it, which then must compile:
 * of no ordered family's member, which is inserted nested under its owner; of no member of an immutable owner's family
 * (fixedMember); and nesting through its sequences (nestedBy) no counted member of an immutable owner the insert does
 * not write, whose family it would append to however many rows it nests (write/frontend/compile.ts refuses each).
 */
export const insertAdmitted = (spec: FillSpec, r: number): boolean => {
	const nested = nestedBy(spec, r)
	return (
		!nestedOnly(spec, r) &&
		!fixedMember(spec, r) &&
		!Arr.some(
			spec.families,
			(f) =>
				f.kind === "counted" &&
				nested.has(f.member) &&
				f.owner !== r &&
				!nested.has(f.owner) &&
				!relationAt(spec, f.owner).mutable
		)
	)
}

/** A change of stored rows the reference follows: a write of a ChangeSet's, or a refill of family `family`. */
type SpecChange =
	| { readonly kind: "write"; readonly write: SpecWrite }
	| { readonly kind: "refill"; readonly family: number; readonly origin: SpecWrite }

/**
 * The values one change leaves stale, by the reference: each value drawn from a column the change makes on rows
 * already stored that the change itself does not draw again, through every path the change takes; and every cascade
 * the change takes along an owner axis into a member's copy (`cascades`).
 *
 * A put changes its row's `v` and `g`. A write of a family's member, a tree's and an immutable owner's aside, changes
 * the owner's count, fold end and last copies, and draws its members' index and copies along the owner and predecessor
 * axes again; an immutable owner's family is fixed when its owner is inserted, so its member's insert joins only an
 * owner the ChangeSet inserts and its put re-places nothing, and neither changes a stored row of it. A refill of a
 * family changes its owner's fold end and last copies, a tree's node its interval's end too, which the tree's last axis
 * carries from its last child (analysis/theory/refill.ts madeBy, the refill's recount), and its members' predecessor
 * copies and, along a tree, copies of their parent's. A copy along a family's owner axis, a tree's aside, carries a
 * change of what it reads into its member's copy, and `g` follows `v`. A change reaches the values of the families of the row it is on (a fold summing
 * its step, and a predecessor copy, a last copy and a tree's copy of what changed): each is stale, but those the change
 * draws again itself: a write's of the written relation's own families, which its family statements draw, and a
 * refill's of its own family. An insert also edits the counted families of every counted member its nesting writes,
 * each nested row appended to them as a row of its own would be; their sequences are the walk's, under their fresh
 * owners, and change nothing stored. A relation of `replaced` has rows the ChangeSet deletes and inserts again, which no
 * cascade follows: a member's copy, along a family it owns, of a column a change makes there is stale too, and so is
 * its own copy, as a counted family's member, of a column a change makes on its owner; a sequence draws its own
 * re-placed members from their owner as the ChangeSet leaves it. No member holds its owner's count, so no member's
 * copy of it is stale: each holds its successor, drawn by its own family's statements.
 */
const staleOf = (
	spec: FillSpec,
	change: SpecChange,
	replaced: ReadonlySet<number>
): {
	readonly stale: ReadonlyArray<StaleSpec>
	readonly cascades: ReadonlyArray<CascadeSpec>
} => {
	const found: Array<StaleSpec> = []
	const cascades: Array<CascadeSpec> = []
	/** The write the change starts from: its own, or the one whose path first reached the refill. */
	const origin = change.kind === "write" ? change.write : change.origin
	const reach = (
		changed: ChangedColumn,
		at: number,
		column: string,
		except: (k: number) => boolean,
		seen: ReadonlySet<string>,
		passed: Arr.NonEmptyReadonlyArray<string>,
		hops: ReadonlyArray<number>
	): void => {
		const visit = `${at} ${column} ${seen.size === 0 ? "own" : "carried"}`
		if (seen.has(visit)) {
			return
		}
		const next = new Set([...seen, visit])
		for (const { reader, family } of derivedReaders(spec, at, column, except)) {
			found.push({ changed, from: change.kind, origin, passed, hops, reader, family })
		}
		for (const [j, c] of spec.copies.entries()) {
			const family = familyAt(spec, c.family)
			if (
				c.axis !== "owner" ||
				family.kind === "tree" ||
				family.owner !== at ||
				sourceField(c.source) !== column
			) {
				continue
			}
			cascades.push({ changed, origin, hops, family: c.family })
			if (replaced.has(at) || (replaced.has(family.member) && family.kind === "counted")) {
				found.push({
					changed,
					from: change.kind,
					origin,
					passed,
					hops,
					reader: {
						kind: "owner",
						family: familyNamed(spec, c.family),
						relation: relationName(family.member),
						column: copyName(j)
					},
					family: c.family
				})
			}
			reach(
				changed,
				family.member,
				copyName(j),
				() => false,
				next,
				[...passed, relationName(family.member)],
				[...hops, c.family]
			)
		}
		if (generationReads(spec, at).includes(column)) {
			reach(changed, at, "g", except, next, passed, hops)
		}
	}
	const carried = (k: number, axis: Axis): ReadonlyArray<string> =>
		Arr.flatMap(spec.copies, (c, j) => (c.family === k && c.axis === axis ? [copyName(j)] : []))
	const changes = ((): ReadonlyArray<{
		readonly at: number
		readonly column: string
		readonly by: ChangedColumn["by"]
		readonly except: (k: number) => boolean
	}> => {
		if (change.kind === "refill") {
			const k = change.family
			const f = familyAt(spec, k)
			const own = (x: number): boolean => x === k
			return [
				...Arr.map(
					[
						...(f.fold === "none" ? [] : [foldName(k)]),
						...(f.kind === "tree" ? ["end"] : []),
						...carried(k, "last")
					],
					(column) => ({
						at: f.owner,
						column,
						by: "owner" as const,
						except: own
					})
				),
				...Arr.map(
					[...carried(k, "predecessor"), ...(f.kind === "tree" ? carried(k, "owner") : [])],
					(column) => ({
						at: f.member,
						column,
						by: "member" as const,
						except: own
					})
				)
			]
		}
		const write = change.write
		const r = write.relation
		const written = (k: number): boolean => familyAt(spec, k).member === r
		const nested = write.op === "insert" ? nestedBy(spec, r) : new Set<number>()
		return [
			...(write.op === "put"
				? Arr.map(["v", ...(holdsGenerated(spec, r) ? ["g"] : [])], (column) => ({
						at: r,
						column,
						by: "put" as const,
						except: written
					}))
				: []),
			...Arr.flatMap(spec.families, (f, k) => {
				if (
					f.kind === "tree" ||
					!relationAt(spec, f.owner).mutable ||
					(f.member !== r && !(f.kind === "counted" && nested.has(f.member)))
				) {
					return []
				}
				return [
					...Arr.map(
						[countName(k), ...(f.fold === "none" ? [] : [foldName(k)]), ...carried(k, "last")],
						(column) => ({
							at: f.owner,
							column,
							by: "owner" as const,
							except: () => false
						})
					),
					...Arr.map(
						[
							...(f.kind === "ordered" ? [indexName(k)] : []),
							...carried(k, "owner"),
							...carried(k, "predecessor")
						],
						(column) => ({
							at: f.member,
							column,
							by: "member" as const,
							except: (x: number) => familyAt(spec, x).member === f.member
						})
					)
				]
			})
		]
	})()
	for (const c of changes) {
		reach(
			{ relation: relationName(c.at), column: c.column, by: c.by },
			c.at,
			c.column,
			c.except,
			new Set(),
			[relationName(c.at)],
			[]
		)
	}
	return { stale: found, cascades }
}

/**
 * The refills a ChangeSet of `writes` needs, by the reference: every value its writes leave stale, and every value each
 * refill it needs leaves stale in turn, each with the family whose refill draws it again; and every cascade each of
 * those changes takes into a member's copy.
 */
const refillsOf = (
	spec: FillSpec,
	writes: ReadonlyArray<SpecWrite>
): {
	readonly stale: ReadonlyArray<StaleSpec>
	readonly cascades: ReadonlyArray<CascadeSpec>
	readonly cycle: ReadonlyArray<number>
} => {
	const found: Array<StaleSpec> = []
	const cascades: Array<CascadeSpec> = []
	const refilled = new Set<number>()
	/** Each refilled family's refills its own changes reach. */
	const next = new Map<number, Set<number>>()
	/** The relations whose stored rows the writes may delete and insert again: a put of a member of a family that is no
	 * tree, which may move it to another group or change what an ordered family reads of it, and a delete of an ordered
	 * family's member, which re-places every member after it, each family's owner mutable. */
	const replaced = new Set(
		Arr.flatMap(writes, (w) =>
			Arr.some(
				spec.families,
				(f) =>
					f.member === w.relation &&
					f.kind !== "tree" &&
					relationAt(spec, f.owner).mutable &&
					(w.op === "put" || (w.op === "delete" && f.kind === "ordered"))
			)
				? [w.relation]
				: []
		)
	)
	const pending: Array<SpecChange> = Arr.map(writes, (write) => ({ kind: "write", write }))
	for (let change = pending.shift(); change !== undefined; change = pending.shift()) {
		const reached = staleOf(spec, change, replaced)
		appendAll(cascades, reached.cascades)
		for (const stale of reached.stale) {
			found.push(stale)
			if (change.kind === "refill") {
				const out = next.get(change.family) ?? new Set<number>()
				out.add(stale.family)
				next.set(change.family, out)
			}
			if (!refilled.has(stale.family)) {
				refilled.add(stale.family)
				pending.push({ kind: "refill", family: stale.family, origin: stale.origin })
			}
		}
	}
	/** Whether family `k`'s refill reaches it again, through the refills each reaches in turn. */
	const returns = (k: number): boolean => {
		const seen = new Set<number>()
		const pendingFamilies = [...(next.get(k) ?? [])]
		for (let at = pendingFamilies.pop(); at !== undefined; at = pendingFamilies.pop()) {
			if (at === k) {
				return true
			}
			if (!seen.has(at)) {
				seen.add(at)
				for (const then of next.get(at) ?? []) {
					pendingFamilies.push(then)
				}
			}
		}
		return false
	}
	return {
		stale: found,
		cascades,
		cycle: Arr.filter(Arr.sort([...refilled], Order.Number), returns)
	}
}

/**
 * A shape a drawn specification reaches only now and then, which a suite plants where its witnesses still miss it:
 * - `counted copy of an end`: a counted family's copy of its owner's end of a fold over a sequence the owner owns;
 * - `counted ordered member`, `counted tree node`, `counted sequence owner`: a counted family's member that is also an
 *   ordered family's member, a tree's node, or the owner of an ordered family or a tree;
 * - `tree with an ordered family`, `tree with a counted family`: a tree's relation that owns another family;
 * - `counted family of a nested owner`: a counted family whose owner is an ordered family's member;
 * - `copy of a tree's end`, `counted copy of a tree's end`: a copy along another family's owner axis of a tree node's
 *   `end`, that family drawn or counted;
 * - `nesting three deep`: ordered families nested two below their first owner;
 * - `mutable owner`: a mutable owner of a counted and an ordered family over mutable members, which a follow-up puts
 *   beside appends to its families;
 * - `sibling's end`, `siblings' ends`: an owner of two sequences, a tree or an ordered family and an ordered family,
 *   each with a fold, and a copy along one's owner axis of the other's end, or along each of the other's;
 * - `stepped copy`: a mutable owner of a counted or an ordered family over a mutable member, which copies its owner's
 *   `v` along the family's owner axis, and the family's sum fold steps that copy, so a put of the owner changes what
 *   the fold's every step reads;
 * - `re-placed owner`: a mutable owner's ordered family whose mutable member owns a counted family, its members copying
 *   the member's index or nothing, so a delete or a move of a member re-places the members after it beneath their own
 *   counted members (a closed member, whose facts are never deleted or moved, re-places nothing);
 * - `generated copy`: a copy along a counted or an ordered family's owner axis of its owner's generated `g`.
 */
export type Planted =
	| "counted copy of an end"
	| "counted ordered member"
	| "counted tree node"
	| "counted sequence owner"
	| "tree with an ordered family"
	| "tree with a counted family"
	| "counted family of a nested owner"
	| "copy of a tree's end"
	| "counted copy of a tree's end"
	| "nesting three deep"
	| "mutable owner"
	| "sibling's end"
	| "siblings' ends"
	| "stepped copy"
	| "re-placed owner"
	| "generated copy"
	| "counted step of a sequence's copy"
	| "unit cycle"
	| "predecessor chain"
	| "tree chain"

/** A specification holding the shape `planted` (`Planted`), its relations' flags, its folds and its kinds drawn, its copies'
 * members open where their owners are (`openedCopyMembers`). */
export const plantedGen =
	(planted: Planted): Gen<FillSpec> =>
	(source) =>
		openedCopyMembers(source.draw(plantedShape(planted)))

/** A specification holding the shape `planted`, as drawn, before its copies' members are opened (`plantedGen`). */
const plantedShape =
	(planted: Planted): Gen<FillSpec> =>
	(source) => {
		const relationGen = (): RelationSpec => ({
			generated: source.draw(boolean) ? generationOfV : noGeneration,
			mutable: source.draw(boolean)
		})
		const fold = (): FamilySpec["fold"] => {
			const k = source.draw(int(0, 2))
			return k === 0 ? "none" : k === 1 ? "sum" : "count"
		}
		const sequence = (owner: number, member: number): FamilySpec =>
			source.draw(boolean)
				? { kind: "tree", owner, member: owner, fold: fold() }
				: { kind: "ordered", owner, member, fold: fold() }
		const relations: Arr.NonEmptyReadonlyArray<RelationSpec> = [
			relationGen(),
			relationGen(),
			relationGen()
		]
		switch (planted) {
			case "counted copy of an end": {
				const first = sequence(0, 1)
				return {
					relations,
					families: [
						{ ...first, fold: source.draw(boolean) ? "sum" : "count" },
						{ kind: "counted", owner: 0, member: 2, fold: fold() }
					],
					copies: [{ family: 1, axis: "owner", source: { kind: "fold", family: 0 } }],
					steps: []
				}
			}
			case "counted ordered member":
				return {
					relations,
					families: [
						{ kind: "ordered", owner: 0, member: 2, fold: fold() },
						{ kind: "counted", owner: source.draw(int(0, 1)), member: 2, fold: fold() }
					],
					copies: [],
					steps: []
				}
			case "counted tree node":
				return {
					relations,
					families: [
						{ kind: "tree", owner: 1, member: 1, fold: fold() },
						{ kind: "counted", owner: 0, member: 1, fold: fold() }
					],
					copies: [],
					steps: []
				}
			case "counted sequence owner":
				return {
					relations,
					families: [{ kind: "counted", owner: 0, member: 1, fold: fold() }, sequence(1, 2)],
					copies: [],
					steps: []
				}
			case "tree with an ordered family":
			case "tree with a counted family":
				return {
					relations,
					families: [
						{ kind: "tree", owner: 0, member: 0, fold: fold() },
						{
							kind: planted === "tree with an ordered family" ? "ordered" : "counted",
							owner: 0,
							member: 1,
							fold: fold()
						}
					],
					copies: [],
					steps: []
				}
			case "counted family of a nested owner":
				return {
					relations,
					families: [
						{ kind: "ordered", owner: 0, member: 1, fold: fold() },
						{ kind: "counted", owner: 1, member: 2, fold: fold() }
					],
					copies: [],
					steps: []
				}
			case "copy of a tree's end":
			case "counted copy of a tree's end":
				return {
					relations,
					families: [
						{ kind: "tree", owner: 0, member: 0, fold: fold() },
						{
							kind:
								planted === "counted copy of a tree's end" || source.draw(boolean)
									? "counted"
									: "ordered",
							owner: 0,
							member: 1,
							fold: fold()
						}
					],
					copies: [{ family: 1, axis: "owner", source: { kind: "end" } }],
					steps: []
				}
			case "sibling's end":
			case "siblings' ends": {
				const ends: FamilySpec["fold"] = source.draw(boolean) ? "sum" : "count"
				const first = { ...sequence(0, 1), fold: ends }
				const second: FamilySpec = { kind: "ordered", owner: 0, member: 2, fold: ends }
				const reads = (f: number, other: number): CopySpec => ({
					family: f,
					axis: "owner",
					source: { kind: "fold", family: other }
				})
				const one = source.draw(boolean) ? reads(0, 1) : reads(1, 0)
				return {
					relations,
					families: [first, second],
					copies: planted === "sibling's end" ? [one] : [reads(0, 1), reads(1, 0)],
					steps: []
				}
			}
			case "mutable owner":
				return {
					relations: [
						{ ...relations[0], mutable: true },
						{ ...relationGen(), mutable: true },
						{ ...relationGen(), mutable: true }
					],
					families: [
						{ kind: "counted", owner: 0, member: 1, fold: fold() },
						{ kind: "ordered", owner: 0, member: 2, fold: fold() }
					],
					copies: [],
					steps: []
				}
			case "stepped copy":
				return {
					relations: [
						{ ...relations[0], mutable: true },
						{ ...relationGen(), mutable: true },
						relationGen()
					],
					families: [
						{
							kind: source.draw(boolean) ? "counted" : "ordered",
							owner: 0,
							member: 1,
							fold: "sum"
						}
					],
					copies: [{ family: 0, axis: "owner", source: { kind: "caller" } }],
					steps: [{ kind: "copy", family: 0, copy: 0 }]
				}
			case "generated copy":
				return {
					relations: [{ ...relations[0], generated: generationOfV }, relationGen(), relationGen()],
					families: [
						{
							kind: source.draw(boolean) ? "counted" : "ordered",
							owner: 0,
							member: 1,
							fold: fold()
						}
					],
					copies: [{ family: 0, axis: "owner", source: { kind: "generated" } }],
					steps: []
				}
			case "re-placed owner":
				return {
					relations: [
						{ ...relations[0], mutable: true },
						{ ...relationGen(), mutable: true },
						{ ...relationGen(), mutable: true }
					],
					families: [
						{ kind: "ordered", owner: 0, member: 1, fold: fold() },
						{ kind: "counted", owner: 1, member: 2, fold: fold() }
					],
					copies: source.draw(boolean)
						? [{ family: 1, axis: "owner", source: { kind: "index", family: 0 } }]
						: [],
					steps: []
				}
			case "nesting three deep":
				return {
					relations,
					families: [
						{ kind: "ordered", owner: 0, member: 1, fold: fold() },
						{ kind: "ordered", owner: 1, member: 2, fold: fold() }
					],
					copies: [],
					steps: []
				}
			case "counted step of a sequence's copy": {
				const tree = source.draw(boolean)
				const generated = source.draw(boolean)
				const owner = tree ? 0 : 2
				return {
					relations: Arr.map(relations, (r, i) =>
						i === owner ? { ...r, generated: generated ? generationOfV : noGeneration } : r
					),
					families: [
						tree
							? { kind: "tree", owner: 0, member: 0, fold: fold() }
							: { kind: "ordered", owner: 2, member: 0, fold: fold() },
						{ kind: "counted", owner: 1, member: 0, fold: "sum" }
					],
					copies: [
						{ family: 0, axis: "owner", source: { kind: generated ? "generated" : "caller" } }
					],
					steps: [{ kind: "copy", family: 1, copy: 0 }]
				}
			}
			case "unit cycle": {
				/** R1 and R0 nest each other, a counted family among the two, and R2, a unit's root, nests R1. */
				const back: FamilySpec["kind"] = source.draw(boolean) ? "ordered" : "counted"
				const forth: FamilySpec["kind"] =
					back === "ordered" || source.draw(boolean) ? "counted" : "ordered"
				const root: FamilySpec["kind"] =
					forth === "ordered" || source.draw(boolean) ? "counted" : "ordered"
				return {
					relations,
					families: [
						{ kind: root, owner: 2, member: 1, fold: fold() },
						{ kind: back, owner: 1, member: 0, fold: fold() },
						{ kind: forth, owner: 0, member: 1, fold: fold() }
					],
					copies: [],
					steps: []
				}
			}
			case "predecessor chain": {
				/**
				 * A copy along the predecessor axis of R0's ordered family over R1, or of R0's tree, of the member's g, the
				 * greater of its v and that copy: a left fold of the greater along the slots, from the copy's start.
				 */
				const family = sequence(0, 1)
				const member = family.member
				return {
					relations: relationsNonEmpty(
						Arr.map(relations, (r, i) =>
							i === member
								? { ...r, generated: { kind: "row", source: { kind: "copy", copy: 0 } } }
								: r
						)
					),
					families: [family],
					copies: [{ family: 0, axis: "predecessor", source: { kind: "generated" } }],
					steps: []
				}
			}
			case "tree chain": {
				/**
				 * A copy along R0's tree's owner axis of its parent's g, the greater of its v and that copy, a left fold of
				 * the greater down the tree from the root's start; or of the copy itself, which every node holds at its
				 * start.
				 */
				const itself = source.draw(boolean)
				return {
					relations: [
						{
							...relations[0],
							generated: itself ? noGeneration : { kind: "row", source: { kind: "copy", copy: 0 } }
						}
					],
					families: [{ kind: "tree", owner: 0, member: 0, fold: fold() }],
					copies: [
						{
							family: 0,
							axis: "owner",
							source: itself ? { kind: "copy", copy: 0 } : { kind: "generated" }
						}
					],
					steps: []
				}
			}
		}
	}

/**
 * Two specifications side by side, over disjoint relations: `planted`'s relations, families, copies and steps after
 * `base`'s, renumbered past them, under `base`'s unit layout. Neither reads the other, so the union is admitted exactly
 * where both are.
 */
export const besides = (base: FillSpec, planted: FillSpec): FillSpec => {
	const r = base.relations.length
	const f = base.families.length
	const c = base.copies.length
	const source = (s: CopySource): CopySource => {
		switch (s.kind) {
			case "caller":
			case "generated":
			case "start":
			case "end":
				return s
			case "count":
			case "index":
			case "fold":
				return { ...s, family: s.family + f }
			case "copy":
				return { kind: "copy", copy: s.copy + c }
		}
	}
	const generation = (g: GenerationSpec): GenerationSpec =>
		g.kind === "row" ? { kind: "row", source: rowSource(g.source) } : g
	const rowSource = (s: RowSource): RowSource => {
		switch (s.kind) {
			case "start":
			case "end":
				return s
			case "count":
			case "index":
			case "fold":
				return { ...s, family: s.family + f }
			case "copy":
				return { kind: "copy", copy: s.copy + c }
		}
	}
	return {
		relations: relationsNonEmpty([
			...base.relations,
			...Arr.map(planted.relations, (x) => ({ ...x, generated: generation(x.generated) }))
		]),
		families: [
			...base.families,
			...Arr.map(planted.families, (x) => ({ ...x, owner: x.owner + r, member: x.member + r }))
		],
		copies: [
			...base.copies,
			...Arr.map(planted.copies, (x) => ({
				family: x.family + f,
				axis: x.axis,
				source: source(x.source)
			}))
		],
		steps: [
			...base.steps,
			...Arr.map(planted.steps, (x): StepSpec =>
				x.kind === "copy"
					? { kind: "copy", family: x.family + f, copy: x.copy + c }
					: { kind: "generated", family: x.family + f }
			)
		],
		...unitsOf(base)
	}
}

/**
 * A drawn specification with every relation mutable, or as `specs` draws it: the fill order never reads a relation's
 * mutability, and a follow-up needs a mutable owner.
 */
export const mutableOrDrawn =
	(specs: Gen<FillSpec>): Gen<FillSpec> =>
	(source) => {
		const spec = source.draw(specs)
		const [first, ...rest] = spec.relations
		const mutable = (r: RelationSpec): RelationSpec => ({ ...r, mutable: true })
		return source.draw(boolean)
			? { ...spec, relations: [mutable(first), ...Arr.map(rest, mutable)] }
			: spec
	}

/** The relations of a specification, by index. */
const relationIndices = (spec: FillSpec): ReadonlyArray<number> =>
	Arr.map(spec.relations, (_, r) => r)

/** Whether relation `r` owns a sequence, an ordered family or a tree. */
const ownsSequence = (spec: FillSpec, r: number): boolean =>
	Arr.some(spec.families, (f) => f.owner === r && isSequenceSpec(f))

/**
 * A second ChangeSet over a stored instance, written after its first insert, around one row of `owner`: a mutable
 * relation that is no tree's, owns no sequence while it is a member, and is a member only of mutable owners' families,
 * so the rules admit its put in place. It puts the row with a new `v`, or leaves it; inserts counted members under it
 * in one counted family it owns whose member the rules admit an insert of (insertAdmitted), each naming a row of the
 * owner of every other counted family it is a member of, every such owner mutable, with the sequences it owns empty;
 * deletes a stored member
 * that owns no row of one of its ordered families (`removed`), or none; and puts a member at the end of one ordered
 * family it owns, whose member owns no sequence, is mutable where it owns a family and names a row of the owner of
 * every counted family it is a member of, every such owner mutable: a new one (`appended`), or a stored one of another
 * owner's group (`moved`), its relation mutable and the family's group no part of its key (`keysMember`), or none. Half
 * the time, where an owner's row holds a stored member of such a family, the follow-up is around such a row and deletes
 * a member, moves one or both, and appends none. A deletion or a move re-places every member after it in its group, and
 * a moved member keeps the rows it owns. Each new row's id follows the instance's largest.
 */
export interface FollowUp {
	readonly owner: number
	readonly row: number
	readonly put: Option.Option<bigint>
	readonly inserted: ReadonlyArray<InstanceRow>
	readonly removed: Option.Option<FollowUpMove>
	readonly appended: Option.Option<InstanceRow>
	readonly moved: Option.Option<FollowUpMove>
}

/** A stored member a follow-up deletes or moves, by its row's id, of the ordered family `family`. */
interface FollowUpMove {
	readonly id: number
	readonly family: number
}

/** One member of a follow-up's ChangeSet: the relation it writes, by an insert, a put or a delete, and its facts. */
export interface FollowUpMember {
	readonly relation: number
	readonly op: "insert" | "put" | "delete"
	readonly facts: ReadonlyArray<Fact>
}

/**
 * A row's caller fields as a fact states them: its world, its `v`, and the group fields of every family it is a member
 * of, its owner's key as the reference writer fills it in `written`.
 */
const memberFact = (
	spec: FillSpec,
	written: ReadonlyMap<number, WrittenRow>,
	row: InstanceRow,
	v: bigint
): Fact =>
	Rec.fromEntries([
		worldEntry,
		["id", uuidOfRow(row.id)] as const,
		["v", v] as const,
		...Arr.flatMap(row.memberOf, (m) => groupEntries(spec, written, m.family, m.owner))
	])

/**
 * A follow-up drawn over an instance of an admitted specification, its owner among those whose families may take an
 * append where any may; none where no row may take one, or it draws no change.
 */
export const followUpGen =
	(spec: FillSpec, rows: ReadonlyArray<InstanceRow>): Gen<Option.Option<FollowUp>> =>
	(source) => {
		const rowsOf = (r: number): ReadonlyArray<InstanceRow> =>
			Arr.filter(rows, (row) => row.relation === r)
		const mutable = (r: number): boolean => relationAt(spec, r).mutable
		const families = Arr.map(spec.families, (_, k) => k)
		/** Whether every counted family `member` is a member of has a mutable owner with a row, which a new member names. */
		const countedOwners = (member: number): boolean =>
			Arr.every(
				spec.families,
				(o) =>
					o.kind !== "counted" ||
					o.member !== member ||
					(mutable(o.owner) && Arr.isReadonlyArrayNonEmpty(rowsOf(o.owner)))
			)
		/** The counted families of `owner` a member may be inserted into: its member one the rules admit an insert of
		 * (insertAdmitted), and each owner it names mutable, with a row. */
		const countedOf = (owner: number): ReadonlyArray<number> =>
			Arr.filter(families, (k) => {
				const f = familyAt(spec, k)
				return (
					f.kind === "counted" &&
					f.owner === owner &&
					insertAdmitted(spec, f.member) &&
					countedOwners(f.member)
				)
			})
		/** The ordered families of `owner` a member may be put at the end of: one that owns no sequence and is mutable,
		 * open, since an append is a put of the member, and naming a mutable owner of each counted family it is a member
		 * of. */
		const orderedOf = (owner: number): ReadonlyArray<number> =>
			Arr.filter(families, (k) => {
				const f = familyAt(spec, k)
				return (
					f.kind === "ordered" &&
					f.owner === owner &&
					!ownsSequence(spec, f.member) &&
					mutable(f.member) &&
					countedOwners(f.member)
				)
			})
		/** The ordered families of `owner` whose stored members a follow-up may delete or move to its row: one whose
		 * member owns no sequence and is mutable, naming a mutable owner of each counted family it is a member of. */
		const reorderedOf = (owner: number): ReadonlyArray<number> =>
			Arr.filter(families, (k) => {
				const f = familyAt(spec, k)
				return (
					f.kind === "ordered" &&
					f.owner === owner &&
					!ownsSequence(spec, f.member) &&
					mutable(f.member) &&
					countedOwners(f.member)
				)
			})
		const owners = Arr.filter(
			relationIndices(spec),
			(r) =>
				mutable(r) &&
				treeOn(spec, r) === undefined &&
				Arr.every(
					spec.families,
					(f) => f.member !== r || (mutable(f.owner) && !ownsSequence(spec, r))
				) &&
				Arr.isReadonlyArrayNonEmpty(rowsOf(r))
		)
		const appending = Arr.filter(
			owners,
			(r) => Arr.isReadonlyArrayNonEmpty(countedOf(r)) || Arr.isReadonlyArrayNonEmpty(orderedOf(r))
		)
		/** The owners with a stored member in an ordered family a follow-up may delete or move: half the time the
		 * follow-up is around one of them, and deletes or moves such a member instead of appending one. */
		const reordering = Arr.filter(owners, (r) =>
			Arr.some(reorderedOf(r), (k) => Arr.some(rows, (x) => membershipIn(x, k) !== undefined))
		)
		const reorders = Arr.isReadonlyArrayNonEmpty(reordering) && source.draw(boolean)
		const chosen = reorders
			? reordering
			: Arr.isReadonlyArrayNonEmpty(appending)
				? appending
				: owners
		if (!Arr.isReadonlyArrayNonEmpty(chosen)) {
			return Option.none()
		}
		const owner = defined(chosen[source.draw(int(0, chosen.length - 1))], "an owner")
		/** The id after every row's of the instance, whose ids need not run unbroken. */
		const firstId = Arr.reduce(rows, 0, (most, r) => Math.max(most, r.id)) + 1
		/** The owner's rows, those with a member a follow-up may delete or move where it was drawn among `reordering`. */
		const holding = Arr.filter(rowsOf(owner), (r) =>
			Arr.some(reorderedOf(owner), (k) => Arr.some(rows, (x) => membershipIn(x, k)?.owner === r.id))
		)
		const candidates = reorders ? holding : rowsOf(owner)
		const row = defined(candidates[source.draw(int(0, candidates.length - 1))], "an owner's row")
		/** A new row's memberships of the counted families of `member`, each owner drawn among its rows but `fixed`'s,
		 * which is the chosen row, and never `gone`, the row the follow-up removes. */
		const countedMemberships = (
			member: number,
			fixed: number | undefined,
			gone: number | undefined
		): ReadonlyArray<InstanceRow["memberOf"][number]> =>
			Arr.flatMap(spec.families, (o, n) => {
				if (o.kind !== "counted" || o.member !== member) {
					return []
				}
				const choices = Arr.filter(rowsOf(o.owner), (r) => r.id !== gone)
				const named =
					n === fixed ? row : defined(choices[source.draw(int(0, choices.length - 1))], "an owner")
				return [{ family: n, owner: named.id, slot: 0 }]
			})
		const put = source.draw(boolean)
			? Option.some(row.v + BigInt(source.draw(int(1, 3))) * (source.draw(boolean) ? 1n : -1n))
			: Option.none()
		const counted = countedOf(owner)
		const inserted: ReadonlyArray<InstanceRow> = Arr.isReadonlyArrayNonEmpty(counted)
			? (() => {
					const k = defined(counted[source.draw(int(0, counted.length - 1))], "a counted family")
					const member = familyAt(spec, k).member
					const made: Array<InstanceRow> = []
					for (let i = source.draw(int(0, 2)); i > 0; i -= 1) {
						made.push({
							relation: member,
							id: firstId + made.length,
							v: BigInt(source.draw(int(-2, 3))),
							memberOf: countedMemberships(member, k, undefined)
						})
					}
					return made
				})()
			: []
		const reordered = reorderedOf(owner)
		/** Whether a row of the instance, or one the follow-up inserts, is a member of the row `id` owns. */
		const ownsRows = (id: number): boolean =>
			Arr.some(Arr.appendAll(rows, inserted), (x) => Arr.some(x.memberOf, (m) => m.owner === id))
		/** A stored member of one of `reordered` drawn among the rows `where` keeps, or none: always where the owner was
		 * drawn among `reordering`, else half the time. */
		const storedMember = (
			where: (x: InstanceRow, family: number) => boolean,
			pick: (candidates: Arr.NonEmptyReadonlyArray<InstanceRow>, family: number) => InstanceRow
		): Option.Option<FollowUpMove> => {
			if (!Arr.isReadonlyArrayNonEmpty(reordered) || (!reorders && !source.draw(boolean))) {
				return Option.none()
			}
			const family = defined(
				reordered[source.draw(int(0, reordered.length - 1))],
				"an ordered family"
			)
			const candidates = Arr.filter(rows, (x) => where(x, family))
			return Arr.isReadonlyArrayNonEmpty(candidates)
				? Option.some({ id: pick(candidates, family).id, family })
				: Option.none()
		}
		/** The removed member: the first of the row's members that owns no row, stored or inserted, which re-places the
		 * most after it. */
		const removed = storedMember(
			(x, family) => membershipIn(x, family)?.owner === row.id && !ownsRows(x.id),
			(candidates, family) =>
				Arr.reduce(candidates, candidates[0], (first, x) =>
					(membershipIn(x, family)?.slot ?? 0) < (membershipIn(first, family)?.slot ?? 0)
						? x
						: first
				)
		)
		/** The slot after the last member of `family` the row keeps. */
		const end = (family: number): number =>
			Arr.filter(rows, (r) => membershipIn(r, family)?.owner === row.id).length -
			(Option.exists(removed, (m) => m.family === family) ? 1 : 0)
		/** The row the follow-up removes, which no row it appends names as its owner. */
		const gone = removed.pipe(
			Option.map((m) => m.id),
			Option.getOrUndefined
		)
		/** The ordered families of `owner` a member may be appended to: each counted family its member is a member of
		 * holds a row the follow-up keeps, which the member names as its owner. */
		const ordered = Arr.filter(orderedOf(owner), (g) =>
			Arr.every(
				spec.families,
				(o) =>
					o.kind !== "counted" ||
					o.member !== familyAt(spec, g).member ||
					Arr.some(rowsOf(o.owner), (r) => r.id !== gone)
			)
		)
		const appended: Option.Option<InstanceRow> =
			!reorders && Arr.isReadonlyArrayNonEmpty(ordered) && source.draw(boolean)
				? (() => {
						const g = defined(ordered[source.draw(int(0, ordered.length - 1))], "an ordered family")
						const member = familyAt(spec, g).member
						return Option.some({
							relation: member,
							id: firstId + inserted.length,
							v: BigInt(source.draw(int(-2, 3))),
							memberOf: [
								{ family: g, owner: row.id, slot: end(g) },
								...countedMemberships(member, undefined, gone)
							]
						})
					})()
				: Option.none()
		const moved = Option.isSome(appended)
			? Option.none()
			: storedMember(
					(x, family) => {
						const m = membershipIn(x, family)
						return m !== undefined && m.owner !== row.id && !keysMember(spec, family)
					},
					(candidates) =>
						defined(candidates[source.draw(int(0, candidates.length - 1))], "a member")
				)
		return Option.isNone(put) &&
			inserted.length === 0 &&
			Option.isNone(removed) &&
			Option.isNone(appended) &&
			Option.isNone(moved)
			? Option.none()
			: Option.some({ owner, row: row.id, put, inserted, removed, appended, moved })
	}

/**
 * A follow-up aimed at a stale value: a put of the first row of `owner` with a new `v`, and nothing else; none where
 * the instance holds no row of it.
 */
export const ownerPutGen =
	(rows: ReadonlyArray<InstanceRow>, owner: number): Gen<Option.Option<FollowUp>> =>
	(source) =>
		Option.map(
			Arr.findFirst(rows, (r) => r.relation === owner),
			(row): FollowUp => ({
				owner,
				row: row.id,
				put: Option.some(row.v + BigInt(source.draw(int(1, 3)))),
				inserted: [],
				removed: Option.none(),
				appended: Option.none(),
				moved: Option.none()
			})
		)

/**
 * A follow-up aimed at an append's recount: one or two new members of the counted family `family`, whose member is a
 * member of no other family, under the first row of its owner, and half the time a put of that row with a new `v`;
 * none where the instance holds no row of the owner.
 */
export const appendGen =
	(
		spec: FillSpec,
		rows: ReadonlyArray<InstanceRow>,
		family: number
	): Gen<Option.Option<FollowUp>> =>
	(source) => {
		const f = familyAt(spec, family)
		const firstId = Arr.reduce(rows, 0, (most, r) => Math.max(most, r.id)) + 1
		return Option.map(
			Arr.findFirst(rows, (r) => r.relation === f.owner),
			(row): FollowUp => ({
				owner: f.owner,
				row: row.id,
				put: source.draw(boolean)
					? Option.some(row.v + BigInt(source.draw(int(1, 3))))
					: Option.none(),
				inserted: Array.from({ length: source.draw(int(1, 2)) }, (_, i) => ({
					relation: f.member,
					id: firstId + i,
					v: BigInt(source.draw(int(-2, 3))),
					memberOf: [{ family, owner: row.id, slot: 0 }]
				})),
				removed: Option.none(),
				appended: Option.none(),
				moved: Option.none()
			})
		)
	}

/**
 * Every move a follow-up over the ordered family `family` may make of a member that owns a row, its relation mutable,
 * to the end of another owner's group, in the instance's order: its member and that owner, by id; none where the
 * family's group keys its member (`keysMember`), which a move would key anew.
 */
const ownerMoves = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	family: number
): ReadonlyArray<{ readonly id: number; readonly row: number }> => {
	if (keysMember(spec, family)) {
		return []
	}
	const owner = familyAt(spec, family).owner
	return Arr.flatMap(rows, (m) => {
		const from = membershipIn(m, family)?.owner
		return from !== undefined &&
			relationAt(spec, m.relation).mutable &&
			Arr.some(rows, (x) => Arr.some(x.memberOf, (k) => k.owner === m.id))
			? Arr.flatMap(rows, (o) =>
					o.relation === owner && o.id !== from ? [{ id: m.id, row: o.id }] : []
				)
			: []
	})
}

/** The follow-up that moves `move.id` to the end of `move.row`'s group of the ordered family `family`, and does no more. */
const moveFollowUp = (
	spec: FillSpec,
	family: number,
	move: { readonly id: number; readonly row: number }
): FollowUp => ({
	owner: familyAt(spec, family).owner,
	row: move.row,
	put: Option.none(),
	inserted: [],
	removed: Option.none(),
	appended: Option.none(),
	moved: Option.some({ id: move.id, family })
})

/**
 * A follow-up aimed at a re-placed owner, over the ordered family `family`, drawing nothing: the deletion of a group's
 * first member that owns no row where a later member owns one, which re-places it; else, the member relation mutable,
 * the move of a member that owns a row to the end of another owner's group (`ownerMoves`, the first); none where the
 * instance holds neither.
 */
export const replacingGen =
	(
		spec: FillSpec,
		rows: ReadonlyArray<InstanceRow>,
		family: number
	): Gen<Option.Option<FollowUp>> =>
	() => {
		const owner = familyAt(spec, family).owner
		const ownsRows = (id: number): boolean =>
			Arr.some(rows, (x) => Arr.some(x.memberOf, (m) => m.owner === id))
		const slotOf = (x: InstanceRow): number => membershipIn(x, family)?.slot ?? 0
		const owners = Arr.filter(rows, (r) => r.relation === owner)
		const [deletion] = Arr.flatMap(owners, (o) => {
			const group = Arr.sort(
				Arr.filter(rows, (x) => membershipIn(x, family)?.owner === o.id),
				Order.mapInput(Order.Number, slotOf)
			)
			const free = Arr.findFirstIndex(group, (x) => !ownsRows(x.id))
			if (
				Option.isNone(free) ||
				!Arr.some(Arr.drop(group, free.value + 1), (x) => ownsRows(x.id))
			) {
				return []
			}
			return Arr.map(Arr.take(Arr.drop(group, free.value), 1), (x) => ({ row: o.id, id: x.id }))
		})
		if (deletion !== undefined) {
			return Option.some({
				owner,
				row: deletion.row,
				put: Option.none(),
				inserted: [],
				removed: Option.some({ id: deletion.id, family }),
				appended: Option.none(),
				moved: Option.none()
			})
		}
		return Option.map(Arr.head(ownerMoves(spec, rows, family)), (move) =>
			moveFollowUp(spec, family, move)
		)
	}

/**
 * A follow-up aimed at a moved owner, over the ordered family `family`: a move of a member that owns a row, its relation
 * mutable, to the end of another owner's group, drawn among every such move (`ownerMoves`); none where the instance
 * holds none.
 */
export const movingGen =
	(
		spec: FillSpec,
		rows: ReadonlyArray<InstanceRow>,
		family: number
	): Gen<Option.Option<FollowUp>> =>
	(source) => {
		const moves = ownerMoves(spec, rows, family)
		return Arr.isReadonlyArrayNonEmpty(moves)
			? Option.some(moveFollowUp(spec, family, source.draw(element(moves))))
			: Option.none()
	}

/**
 * The instance a follow-up leaves: its owner's row with its new `v`, its removed member gone, its moved member at the
 * end of the row's group, each member after the removed or the moved one in its group a slot down, then its new rows.
 */
export const followUpRows = (
	rows: ReadonlyArray<InstanceRow>,
	followUp: FollowUp
): ReadonlyArray<InstanceRow> => {
	/** The slots the removed and the moved member leave, each in its family and its owner's group. */
	const left = Arr.flatMap(
		[...Option.toArray(followUp.removed), ...Option.toArray(followUp.moved)],
		({ id, family }) => {
			const stored = Option.getOrUndefined(Arr.findFirst(rows, (x) => x.id === id))
			const m = stored === undefined ? undefined : membershipIn(stored, family)
			return m === undefined ? [] : [{ family, owner: m.owner, slot: m.slot }]
		}
	)
	const end = (family: number): number =>
		Arr.filter(rows, (x) => membershipIn(x, family)?.owner === followUp.row).length -
		Arr.filter(left, (l) => l.family === family && l.owner === followUp.row).length
	return [
		...Arr.flatMap(rows, (row): ReadonlyArray<InstanceRow> => {
			if (Option.exists(followUp.removed, (m) => m.id === row.id)) {
				return []
			}
			const moving = followUp.moved.pipe(
				Option.filter((m) => m.id === row.id),
				Option.getOrUndefined
			)
			return [
				{
					...row,
					v: row.id === followUp.row ? Option.getOrElse(followUp.put, () => row.v) : row.v,
					memberOf: Arr.map(row.memberOf, (m) =>
						moving !== undefined && m.family === moving.family
							? { family: m.family, owner: followUp.row, slot: end(m.family) }
							: {
									...m,
									slot:
										m.slot -
										Arr.filter(
											left,
											(l) => l.family === m.family && l.owner === m.owner && l.slot < m.slot
										).length
								}
					)
				}
			]
		}),
		...followUp.inserted,
		...Option.toArray(followUp.appended)
	]
}

/** A follow-up's parts, each present or not: the owner's put, the counted members' insert, the removal, the append, the
 * move. */
type FollowUpPart = "put" | "inserted" | "removed" | "appended" | "moved"

/** The parts `f` holds. */
const partsOf = (f: FollowUp): ReadonlyArray<FollowUpPart> => [
	...(Option.isSome(f.put) ? (["put"] as const) : []),
	...(Arr.isReadonlyArrayNonEmpty(f.inserted) ? (["inserted"] as const) : []),
	...(Option.isSome(f.removed) ? (["removed"] as const) : []),
	...(Option.isSome(f.appended) ? (["appended"] as const) : []),
	...(Option.isSome(f.moved) ? (["moved"] as const) : [])
]

/**
 * `f` with only the parts `kept`. Its appended member stands after the members its row keeps of its ordered family
 * (`followUpGen`), so where `kept` leaves out a removal from that group, the member stands a slot further on.
 */
const keptParts = (f: FollowUp, kept: ReadonlyArray<FollowUpPart>): FollowUp => {
	const removed = kept.includes("removed") ? f.removed : Option.none()
	/** The slots the removals `kept` leaves out freed before a membership of the appended member: one or none. */
	const restored = (m: InstanceRow["memberOf"][number]): number =>
		Option.isNone(removed) &&
		Option.exists(f.removed, (r) => r.family === m.family && m.owner === f.row)
			? 1
			: 0
	return {
		...f,
		put: kept.includes("put") ? f.put : Option.none(),
		inserted: kept.includes("inserted") ? f.inserted : [],
		removed,
		appended: kept.includes("appended")
			? Option.map(f.appended, (row) => ({
					...row,
					memberOf: Arr.map(row.memberOf, (m) => ({ ...m, slot: m.slot + restored(m) }))
				}))
			: Option.none(),
		moved: kept.includes("moved") ? f.moved : Option.none()
	}
}

/** Every nonempty subset of `items`, the smaller first. */
const nonEmptySubsets = <A>(items: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> => {
	const none: ReadonlyArray<ReadonlyArray<A>> = [[]]
	const all = Arr.reduce(items, none, (sofar, item) => [
		...sofar,
		...Arr.map(sofar, (sub) => [...sub, item])
	])
	return Arr.sort(
		Arr.filter(all, (sub) => sub.length > 0),
		Order.mapInput(Order.Number, (sub: ReadonlyArray<A>) => sub.length)
	)
}

/**
 * A follow-up `followUps` draws, made by construction one the reference writes (`writesVerdict`): of the parts it drew,
 * one of the sets of them whose writes the reference writes, drawn among those sets, the smaller first; none where it
 * drew none or no set of its parts is written. So no follow-up is drawn and then dropped: its refused parts are never
 * offered.
 */
export const writtenFollowUpGen =
	(
		spec: FillSpec,
		rows: ReadonlyArray<InstanceRow>,
		followUps: Gen<Option.Option<FollowUp>>
	): Gen<Option.Option<FollowUp>> =>
	(source) =>
		Option.flatMap(source.draw(followUps), (drawn) => {
			const written = Arr.filter(
				Arr.map(nonEmptySubsets(partsOf(drawn)), (kept) => keptParts(drawn, kept)),
				(f) =>
					writesVerdict(
						spec,
						Arr.map(followUpMembers(spec, rows, f), (m) => ({ relation: m.relation, op: m.op }))
					).kind === "written"
			)
			return Arr.isReadonlyArrayNonEmpty(written)
				? Option.some(source.draw(element(written)))
				: Option.none()
		})

/**
 * A follow-up's ChangeSet, member by member: the owner's put, the counted members' insert, each a top fact of its
 * relation with the sequences it owns empty and a tree's root its own, the removed member's delete, and the appended or
 * the moved member's put, the moved one under the follow-up's row.
 */
export const followUpMembers = (
	spec: FillSpec,
	rows: ReadonlyArray<InstanceRow>,
	followUp: FollowUp
): ReadonlyArray<FollowUpMember> => {
	const rowOf = (id: number): InstanceRow =>
		defined(Arr.findFirst(rows, (r) => r.id === id).pipe(Option.getOrUndefined), `the row ${id}`)
	const row = rowOf(followUp.row)
	const written = writtenRows(spec, rows)
	const memberFactOf = (x: InstanceRow, v: bigint) => memberFact(spec, written, x, v)
	return [
		...Option.match(followUp.put, {
			onNone: (): ReadonlyArray<FollowUpMember> => [],
			onSome: (v): ReadonlyArray<FollowUpMember> => [
				{ relation: followUp.owner, op: "put", facts: [memberFactOf(row, v)] }
			]
		}),
		...Arr.match(followUp.inserted, {
			onEmpty: (): ReadonlyArray<FollowUpMember> => [],
			onNonEmpty: (inserted): ReadonlyArray<FollowUpMember> => [
				{
					relation: inserted[0].relation,
					op: "insert",
					facts: factsAmong(spec, [...rows, ...inserted], inserted).get(inserted[0].relation) ?? []
				}
			]
		}),
		...Option.match(followUp.removed, {
			onNone: (): ReadonlyArray<FollowUpMember> => [],
			onSome: ({ id }): ReadonlyArray<FollowUpMember> => {
				const x = rowOf(id)
				return [{ relation: x.relation, op: "delete", facts: [memberFactOf(x, x.v)] }]
			}
		}),
		...Option.match(followUp.appended, {
			onNone: (): ReadonlyArray<FollowUpMember> => [],
			onSome: (a): ReadonlyArray<FollowUpMember> => [
				{ relation: a.relation, op: "put", facts: [memberFactOf(a, a.v)] }
			]
		}),
		...Option.match(followUp.moved, {
			onNone: (): ReadonlyArray<FollowUpMember> => [],
			onSome: ({ id, family }): ReadonlyArray<FollowUpMember> => {
				const x = rowOf(id)
				const under = {
					...x,
					memberOf: Arr.map(x.memberOf, (m) =>
						m.family === family ? { ...m, owner: followUp.row } : m
					)
				}
				return [{ relation: x.relation, op: "put", facts: [memberFactOf(under, x.v)] }]
			}
		})
	]
}

/**
 * A cause the reference states for refusing a ChangeSet's refills, as a StaleDerivedRead names it (core/causes.ts
 * StaleCause), its families by place: a refill that would change the rows of the immutable `relation` (`immutable`);
 * refills that reach a family they refill again, every family the refusal names among `refills` (`cycle`); a value of
 * the tree `family` (`tree`); a value that reads what the refill of `family` itself changes (`chained`); a value of
 * `family` a family member's own write reaches (`edit`); or a way no statement of the stratum draws: a plain
 * relation's put whose cascade passes the rows of `relation`, which the stratum puts or deletes (`passed`), a member's
 * write whose refill rewrites rows of `relation`, which the stratum puts or deletes (`rewritten`), or a member refilled
 * from the edits of two of `relations` (`edits`).
 */
export type ReferenceCause =
	| { readonly kind: "immutable" | "passed" | "rewritten"; readonly relation: string }
	| { readonly kind: "cycle"; readonly refills: Arr.NonEmptyReadonlyArray<number> }
	| { readonly kind: "tree" | "chained" | "edit"; readonly family: number }
	| { readonly kind: "edits"; readonly relations: Arr.NonEmptyReadonlyArray<string> }

/** Whether the StaleDerivedRead cause `stated` is the reference's `cause`: of its kind, at its relation, every relation
 * or family it names among the cause's, a family named by its owner and count. */
export const statesCause = (spec: FillSpec, cause: ReferenceCause, stated: StaleCause): boolean => {
	const named = (k: number, name: FamilyName): boolean => {
		const at = familyNamed(spec, k)
		return at.owner === name.owner && at.count === name.count
	}
	switch (cause.kind) {
		case "immutable":
		case "passed":
		case "rewritten":
			return stated.kind === cause.kind && stated.relation === cause.relation
		case "cycle":
			return (
				stated.kind === "cycle" &&
				Arr.every(stated.refills, (f) => Arr.some(cause.refills, (k) => named(k, f)))
			)
		case "tree":
			return stated.kind === "tree" && named(cause.family, stated.tree)
		case "chained":
			return stated.kind === "chained" && named(cause.family, stated.refill)
		case "edit":
			return stated.kind === "edit" && named(cause.family, stated.family)
		case "edits":
			return (
				stated.kind === "edits" &&
				Arr.every(stated.relations, (relation) => cause.relations.includes(relation))
			)
	}
}

/**
 * The reference's verdict on a ChangeSet of `writes` over a stored instance of an admitted specification, with every
 * value it leaves stale (`refillsOf`): written, each stale value drawn again by a refill of its family; or refused, for
 * any of `causes` (ReferenceCause), the first of these that holds: a refill would change the rows of an immutable
 * relation, a refilled family's members, or its owner, whose family is fixed when it is inserted (`immutable`); refills
 * reach a family they refill again (`cycle`, the families whose refill reaches them again); a value it leaves stale is
 * a tree's, which grizzle draws only when a node is written (`tree`); a value it leaves stale reads what a refill
 * itself changes, which grizzle does not refill again in turn (`chained`, any family the writes refill); a stale value
 * starts at a family member's write and is neither the copy a re-placed owner's members hold of the edit's redrawn
 * column nor its own family's members' copy of an append's recount, through no further owner axis (`edit`); a way to a
 * stale value passes, before the member its last owner axis carries it into, the rows of a member the stratum puts or
 * deletes, the way of a plain relation's put (`passed`), or ends in them, the way of a member's write (`rewritten`); or
 * a member is refilled from the edits of two relations (`edits`). A refusal names the write a refused way starts from,
 * one of `origins`. Every verdict holds the cascades that reach rows a refill rewrites, or an edited relation's copies
 * through an owner whose copied column the cascade changes, which the edit's copies read (`reaching`,
 * write/frontend/refill.ts `reaches`): a member relation of a refilled family, or one the writes edit, a family's member
 * that is not its own tree's, the counted members an insert's nesting writes among them.
 */
export type WritesVerdict = {
	readonly stale: ReadonlyArray<StaleSpec>
	readonly reaching: ReadonlyArray<CascadeSpec>
} & (
	| { readonly kind: "written" }
	| {
			readonly kind: "refused"
			readonly causes: Arr.NonEmptyReadonlyArray<ReferenceCause>
			readonly origins: Arr.NonEmptyReadonlyArray<SpecWrite>
	  }
)

/** A rule the reference refuses refills by: the stale values it refuses, and the causes it states for them, which
 * every value of `at` gives. */
interface Refusal {
	readonly at: ReadonlyArray<StaleSpec>
	readonly causes: ReadonlyArray<ReferenceCause>
}

/** The reference's verdict on a ChangeSet of `writes` (`WritesVerdict`). */
export const writesVerdict = (spec: FillSpec, writes: ReadonlyArray<SpecWrite>): WritesVerdict => {
	const { stale, cascades, cycle } = refillsOf(spec, writes)
	const refilled = new Set(Arr.map(stale, (s) => familyAt(spec, s.family).member))
	/** Whether a write of relation `r` edits it as a family's member: of a family but its own tree. */
	const asMember = (r: number): boolean =>
		Arr.some(spec.families, (f) => f.member === r && !(f.kind === "tree" && f.owner === f.member))
	/** Whether relation `r` is a family's member, whose write's statements draw its ways (write/frontend/refill.ts
	 * memberWay), as an insert's, its own or a nested member's, are; a plain relation's are its put's. */
	const managed = (r: number): boolean => Arr.some(spec.families, (f) => f.member === r)
	const edits = new Set(
		Arr.flatMap(writes, (w) => [
			...Arr.filter([w.relation], asMember),
			...(w.op === "insert"
				? Arr.flatMap(spec.families, (f) =>
						f.kind === "counted" && nestedBy(spec, w.relation).has(f.member) ? [f.member] : []
					)
				: [])
		])
	)
	const reaching = Arr.filter(cascades, (c) => {
		const member = familyAt(spec, c.family).member
		return refilled.has(member) || (edits.has(member) && Arr.isReadonlyArrayNonEmpty(c.hops))
	})
	const reach = { stale, reaching }
	const sameWrite = (a: SpecWrite, b: SpecWrite): boolean =>
		a.relation === b.relation && a.op === b.op
	const families = (at: ReadonlyArray<StaleSpec>): ReadonlyArray<number> =>
		Arr.sort(Arr.dedupe(Arr.map(at, (s) => s.family)), Order.Number)
	const memberOf = (k: number): string => relationName(familyAt(spec, k).member)
	/** The relations whose rows the refill of a stale value's family would change, each immutable one. */
	const immutableOf = (s: StaleSpec): ReadonlyArray<string> => {
		const f = familyAt(spec, s.family)
		return Arr.map(
			Arr.filter([f.member, f.owner], (r) => !relationAt(spec, r).mutable),
			relationName
		)
	}
	const fixed = Arr.filter(stale, (s) => Arr.isReadonlyArrayNonEmpty(immutableOf(s)))
	const cyclic = Arr.filter(stale, (s) => cycle.includes(s.family))
	const treed = Arr.filter(stale, (s) => familyAt(spec, s.family).kind === "tree")
	const chained = Arr.filter(stale, (s) => s.from === "refill")
	/** The columns family `k`'s owner carries of it: its count, its fold's end and its last copies. */
	const ownerColumns = (k: number): ReadonlyArray<string> => [
		countName(k),
		...(familyAt(spec, k).fold === "none" ? [] : [foldName(k)]),
		...Arr.flatMap(spec.copies, (c, j) =>
			c.family === k && c.axis === "last" ? [copyName(j)] : []
		)
	]
	/** Whether a stale value of a member relation's write is one grizzle refills: the copy a re-placed owner's members
	 * hold of a column the edit redraws, through no further owner axis; or, of an append's recount of their owner, its
	 * own family's members' copy, through no further owner axis, or a value its own family draws over that copy, carried
	 * along its own owner axis alone, which the append draws again over the whole group: an append of the insert's own
	 * relation, or of a counted member its nesting writes, each a write of that relation's own. */
	const refilledOfMember = (s: StaleSpec): boolean => {
		const w = s.origin
		const f = familyAt(spec, s.family)
		if (w.op !== "insert") {
			return (
				s.passed.length === 1 &&
				s.reader.kind === "owner" &&
				s.changed.by === "member" &&
				s.changed.relation === relationName(w.relation) &&
				f.owner === w.relation &&
				f.member !== w.relation
			)
		}
		const carried =
			s.reader.kind === "owner"
				? s.passed.length === 1
				: s.hops.length === 1 && s.hops[0] === s.family
		return (
			carried &&
			s.changed.by === "owner" &&
			s.changed.relation === relationName(f.owner) &&
			ownerColumns(s.family).includes(s.changed.column) &&
			(f.member === w.relation ||
				(f.kind === "counted" && nestedBy(spec, w.relation).has(f.member))) &&
			relationAt(spec, f.owner).mutable
		)
	}
	const edited = Arr.filter(stale, (s) => managed(s.origin.relation) && !refilledOfMember(s))
	/** The relations the stratum puts or deletes as a family's members, whose removals statements redraw their rows. */
	const removed = new Set(
		Arr.map(
			Arr.filter(writes, (w) => w.op !== "insert" && asMember(w.relation)),
			(w) => relationName(w.relation)
		)
	)
	/** Where the way of a plain relation's put and of a member's write, or an insert's, meets rows no statement of its
	 * stratum draws again, and what a refusal names there (write/frontend/refill.ts `passed`, `rewritten`): along the
	 * way's owner axes, the members a put's cascade passes before the last, its refilled member, and the last alone, the
	 * member a member's write refills. */
	const undrawnBy: {
		readonly [K in "plain" | "member"]: {
			readonly kind: "passed" | "rewritten"
			readonly along: (hops: ReadonlyArray<number>) => ReadonlyArray<number>
		}
	} = {
		plain: { kind: "passed", along: (hops) => Arr.dropRight(hops, 1) },
		member: { kind: "rewritten", along: (hops) => Arr.takeRight(hops, 1) }
	}
	/** The way to stale value `s` no statement of its stratum draws: its first owner axis whose member the stratum puts or
	 * deletes where it meets them, its axes the families whose owner axes carry its change and last, of an owner reader,
	 * its own family's (write/frontend/refill.ts PlainRefillWay `hops`). */
	const undrawnOf = (
		s: StaleSpec
	): Option.Option<{ readonly kind: "passed" | "rewritten"; readonly relation: string }> => {
		const by = undrawnBy[s.origin.op === "put" && !managed(s.origin.relation) ? "plain" : "member"]
		return Option.map(
			Arr.findFirst(by.along(s.reader.kind === "owner" ? [...s.hops, s.family] : s.hops), (k) =>
				removed.has(memberOf(k))
			),
			(k) => ({ kind: by.kind, relation: memberOf(k) })
		)
	}
	const undrawn = Arr.flatMap(stale, (s) =>
		undrawnOf(s).pipe(
			Option.map((cause) => ({ s, cause })),
			Option.toArray
		)
	)
	const undrawnFound = Arr.map(undrawn, ({ cause }) => cause)
	const undrawnCauses = Arr.dedupeWith(
		undrawnFound,
		(a, b) => a.kind === b.kind && a.relation === b.relation
	)
	/** Each member refilled from the edits of two relations or more, the stale values those edits reach on it: an edit, a
	 * member's put or delete, refills a member in its own removals statement (write/frontend/refill.ts `edits`). */
	const twiceEdited = Arr.filter(
		Rec.values(
			Arr.groupBy(
				Arr.filter(stale, (s) => managed(s.origin.relation) && s.origin.op !== "insert"),
				(s) => memberOf(s.family)
			)
		),
		(at) => Arr.dedupe(Arr.map(at, (s) => s.origin.relation)).length > 1
	)
	/** The rules the reference refuses refills by, in the order grizzle judges them. */
	const refusals: ReadonlyArray<Refusal> = [
		{
			at: fixed,
			causes: Arr.map(Arr.dedupe(Arr.flatMap(fixed, immutableOf)), (relation) => ({
				kind: "immutable",
				relation
			}))
		},
		{
			at: cyclic,
			causes: Arr.match(families(cyclic), {
				onEmpty: () => [],
				onNonEmpty: (refills) => [{ kind: "cycle", refills }]
			})
		},
		{ at: treed, causes: Arr.map(families(treed), (family) => ({ kind: "tree", family })) },
		{ at: chained, causes: Arr.map(families(stale), (family) => ({ kind: "chained", family })) },
		{ at: edited, causes: Arr.map(families(edited), (family) => ({ kind: "edit", family })) },
		{ at: Arr.map(undrawn, ({ s }) => s), causes: undrawnCauses },
		{
			at: Arr.flatten(twiceEdited),
			causes: Arr.map(twiceEdited, (at) => ({
				kind: "edits",
				relations: Arr.dedupe(Arr.map(at, (s) => relationName(s.origin.relation)))
			}))
		}
	]
	return Option.match(
		Arr.findFirst(refusals, (r) => Arr.isReadonlyArrayNonEmpty(r.at)),
		{
			onNone: (): WritesVerdict => ({ kind: "written", ...reach }),
			onSome: (r): WritesVerdict => ({
				kind: "refused",
				...reach,
				causes: nonEmpty(r.causes, "the causes the reference states for a refused refill"),
				origins: nonEmpty(
					Arr.dedupeWith(
						Arr.map(r.at, (s) => s.origin),
						sameWrite
					),
					"the writes a refused refill's ways start from"
				)
			})
		}
	)
}
