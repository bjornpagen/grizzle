import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The law-name program: a schema's laws are named at the type level by what law({ name, source }, declaration) declares
 * (types/schema LawNameOf), at every place a law's entry is declared, and a Db's refusals name its own laws by them.
 *
 * Each site is a cell, a schema of its own whose one declared entry stands there: a key, a check, a containment, a
 * counted family, a sealed unit, a relation (its primary key), a field's type, a domain, grizzle's own domains natural
 * and instant.stored, a statement of a fragment the schema lists, and a statement of the level below it. The oracle:
 * the schema's LawNameOf is exactly the cell's name, so a site whose name a schema's type drops, or keeps under another,
 * fails, and a lawful type law(...) refuses fails to compile. Five cells declare an entry where no law stands, law(...)
 * refusing it, as scalar/registry.ts statesLaw refuses it at run time: over an unsealed unit, a field type of no law of
 * its own (int4), a generated field, and the fields of a lawful type the database writes, a place and the clock's
 * instant, so a declaration law(...) admits that states nothing fails. Two more cells read a
 * refusal: refusedBy over a refusal of the schema's laws admits the name it declares and refuses one it does not; and a
 * Db over a role of the schema fails its once with a refusal whose own laws are named by the schema's names
 * (BrokenLaws<LawNameOf<S>>), no wider.
 */
const sites = [
	"key",
	"check",
	"contained",
	"counted",
	"sealed",
	"relation",
	"field",
	"domain",
	"natural",
	"stored instant",
	"fragment",
	"below",
	"unsealed",
	"plain type",
	"generated",
	"place",
	"clock instant",
	"refusedBy",
	"db"
] as const

type Site = (typeof sites)[number]

/** The cells of lawNamesBox, minted as a dictionary in its door (test/types/api/law-names.dictionary.ts). */
export const lawNamesBoxItems: Arr.NonEmptyReadonlyArray<Site> = [
	defined(sites[0], "a site of the law-names box"),
	...Arr.drop(sites, 1)
]

/** The entry law(...) takes at cell `i`: its name the cell's own. */
const entry = (i: number): string => `{ name: "n${i}", source: "s${i}" }`

/** law(...)'s refusal of a field of a lawful type the database writes (schema/api.ts StatesLaw). */
const databaseWritten =
	"a field the database writes states no law of its own: its type's is the law, law(entry, natural) or law(entry, instant.stored)"

/** The schema S<i> a cell declares, its one declared entry at its site. */
const schemaLines = (site: Site, i: number): ReadonlyArray<string> => {
	const e = entry(i)
	switch (site) {
		case "key":
			return [`export const S${i} = schema("S${i}", [Item], [law(${e}, key(on(Item, "n")))])`]
		case "check":
		case "refusedBy":
		case "db":
			return [
				`export const S${i} = schema("S${i}", [Item], [law(${e}, check("Pos", Item, (r) => Logic.gt(r.n, 0)))])`
			]
		case "contained":
			return [
				`export const S${i} = schema("S${i}", [Item, Tag], [law(${e}, contained(on(Tag, "item"), on(Item, "id")))])`
			]
		case "counted":
			return [
				`export const S${i} = schema("S${i}", [Owner, Member], [law(${e}, counted(on(Member, "owner"), fin(Owner, "members")))])`
			]
		case "sealed":
			return [
				`export const S${i} = schema("S${i}", [Item], [law(${e}, unit.sealed("Item", { id: Id }, "keyed"))])`
			]
		case "relation":
			return [
				`export const R${i} = law(${e}, relation("R${i}", { id: Id }, ["id"]))`,
				`export const S${i} = schema("S${i}", [R${i}], [])`
			]
		case "field":
			return [
				`export const R${i} = relation("R${i}", { id: Id, code: law(${e}, str.regex("^[a-z]{1,4}$")) }, ["id"])`,
				`export const S${i} = schema("S${i}", [R${i}], [])`
			]
		case "domain":
			return [
				`const key${i} = Symbol("D${i}")`,
				`export const D${i} = law(${e}, domain(key${i}, "D${i}", int8))`,
				`export const R${i} = relation("R${i}", { id: Id, d: D${i} }, ["id"])`,
				`export const S${i} = schema("S${i}", [R${i}], [])`
			]
		case "natural":
			return [
				`export const N${i} = law(${e}, natural)`,
				`export const R${i} = relation("R${i}", { id: Id, m: N${i} }, ["id"])`,
				`export const S${i} = schema("S${i}", [R${i}], [])`
			]
		case "stored instant":
			return [
				`export const I${i} = law(${e}, instant.stored)`,
				`export const R${i} = relation("R${i}", { id: Id, at: I${i} }, ["id"])`,
				`export const S${i} = schema("S${i}", [R${i}], [])`
			]
		case "fragment":
			return [
				`export const F${i} = fragment([Tag], [law(${e}, key(on(Tag, "item")))])`,
				`export const S${i} = schema("S${i}", [Item, F${i}], [])`
			]
		case "below":
			return [
				`export const B${i} = schema("B${i}", [Item], [law(${e}, key(on(Item, "n")))])`,
				`export const S${i} = schema.extend([B${i}], "S${i}", [Tag], [])`
			]
		case "unsealed":
			return [
				"// @ts-expect-error -- refusal: an unsealed unit states no law: the seal is a sealed unit's, law(entry, unit.sealed(name, heading, borrows))",
				`export const U${i} = law(${e}, unit("Item", { id: Id }, "keyed"))`
			]
		case "plain type":
			return [
				"// @ts-expect-error -- refused: int4 states no law of its own",
				`export const T${i} = law(${e}, int4)`
			]
		case "generated":
			return [
				"// @ts-expect-error -- refused: a generated field states no law of its own",
				`export const R${i} = relation.generated("R${i}", { id: Id, n: int4 }, ["id"], (r) => ({ twice: law(${e}, generated(int4, r.n)) }))`
			]
		case "place":
			return [
				`// @ts-expect-error -- refusal: ${databaseWritten}`,
				`export const P${i} = law(${e}, place)`
			]
		case "clock instant":
			return [
				`// @ts-expect-error -- refusal: ${databaseWritten}`,
				`export const C${i} = law(${e}, instant)`
			]
	}
}

/** What a cell holds of its schema: its names exactly its own, or a refusal's reading of them. */
const probeLines = (site: Site, i: number): ReadonlyArray<string> => {
	switch (site) {
		case "refusedBy":
			return [
				`export declare const refused${i}: BrokenLaws<LawNameOf<typeof S${i}>>`,
				`export const admitted${i} = refusedBy(refused${i}, "n${i}")`,
				"// @ts-expect-error -- refused: a name the schema declares for none of its laws",
				`export const undeclared${i} = refusedBy(refused${i}, "m${i}")`
			]
		case "db":
			return [
				`export const role${i} = role(S${i}, "r${i}", wholeEntriesOf(S${i}), { writes: {}, contexts: [], scope: {} })`,
				`export const put${i} = ChangeSet.empty(S${i}).insert(Item, [])`,
				`export const served${i} = workload(S${i}, { put${i} })`,
				`export declare const db${i}: Db<typeof role${i}, typeof served${i}.programs>`,
				`export type d${i} = Expect<Equals<Extract<Effect.Error<ReturnType<typeof db${i}.workload.put${i}.once>>, { readonly _tag: "refused" }>["refused"], BrokenLaws<"n${i}">>>`
			]
		case "key":
		case "check":
		case "contained":
		case "counted":
		case "sealed":
		case "relation":
		case "field":
		case "domain":
		case "natural":
		case "stored instant":
		case "fragment":
		case "below":
			return [`export type n${i} = Expect<Equals<LawNameOf<typeof S${i}>, "n${i}">>`]
		case "unsealed":
		case "plain type":
		case "generated":
		case "place":
		case "clock instant":
			return []
	}
}

const cellLines = (site: Site, i: number): ReadonlyArray<string> => [
	`// ${site}`,
	...schemaLines(site, i),
	...probeLines(site, i),
	""
]

/** The program's prelude (test/support/programs/law-names.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/law-names.ts"))

/** The relations every cell's schema reads, the batch's own. */
const lawNamesHeader = `export const Item = relation("Item", { id: Id, n: int4 }, ["id"])
export const Tag = relation("Tag", { id: Id, item: Id }, ["id"])
export const Owner = relation("Owner", { id: Id, members: drawn(natural) }, ["id"])
export const Member = relation("Member", { id: Id, owner: Id }, ["id"])
export type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false
export type Expect<T extends true> = T
`

/** The program over a batch's cells, its imports read through its prelude as `entry` reaches it. */
export const lawNamesProgram = (cells: Arr.NonEmptyReadonlyArray<Site>, at: Entry): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/law-names.ts: a schema's law names at every site an entry is declared.",
		preludeFrom(prelude, at),
		[
			{ owner: batchOwned, lines: Str.split(lawNamesHeader, "\n") },
			...Arr.map(cells, (c, i) => ({ owner: caseOwned(i), lines: cellLines(c, i) }))
		]
	)
]
