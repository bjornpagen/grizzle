/** What the properties of ledger.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	boolean,
	constant,
	element,
	type Gen,
	increasing,
	int,
	map,
	shuffled,
	type Size,
	weighted,
	type Weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, String as Str } from "effect"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import type {
	CompleteFolder,
	LedgerFileRow,
	LedgerFolderRow,
	LedgerState,
	PartialFolder
} from "#compiler/deploy/ledger/ledger.ts"
import { metaFileName, parseFolderName } from "#compiler/deploy/render/folder.ts"

interface Folder {
	readonly name: string
	readonly custom: boolean
	/** Its SQL files' ordinals, in order. */
	readonly ordinals: ReadonlyArray<number>
	/** How many of its files completed, from the first: every one but in a partial folder. */
	readonly completed: number
}

/**
 * The damage planted into a ledger's rows, by the index of the folder it damages: its name's ordinal written with a
 * leading zero, a name of no folder; its source another than the latest complete folder's target, its file count below
 * the files the ledger records of it, or its last file's row removed with a folder after it.
 */
type Damage =
	| { readonly kind: "none" }
	| { readonly kind: "a misnamed folder"; readonly folder: number }
	| { readonly kind: "a broken chain"; readonly folder: number }
	| { readonly kind: "an over-full folder"; readonly folder: number }
	| { readonly kind: "partial before another"; readonly folder: number }

interface Ledger {
	readonly folders: ReadonlyArray<Folder>
	readonly damage: Damage
	/** The order the folders' rows are read in: a permutation of their indices. */
	readonly folderOrder: ReadonlyArray<number>
	/** The order the files' rows are read in: a permutation of their indices. */
	readonly fileOrder: ReadonlyArray<number>
}

export type LedgerFeature =
	| "an empty ledger"
	| "a custom folder of no file"
	| "a custom folder of files"
	| "a partial folder"
	| "a partial folder of its folder row alone"
	| "three complete folders"
	| "folders on both sides of ten"
	| Exclude<Damage["kind"], "none">

/** The schema's empty snapshot, the latest target before any folder completes. */
export const empty = SchemaFingerprint(Str.repeat(64)("e"))

/** The snapshot the `n`th drafted folder reaches, each apart from every other and from the empty one. */
const reached = (n: number): SchemaFingerprint =>
	SchemaFingerprint(Str.padStart(64, "0")(n.toString(16)))

/** A fingerprint no folder reaches, which a broken chain's folder states as its source. */
const stranger = SchemaFingerprint(Str.repeat(64)("f"))

/** A folder's name: its ordinal, one past `step`, and a name; ordinals order as the steps do, and their names' code
 * points do not past 9, so a ledger read in name order is read out of its chain's. */
const folderName = (step: number): string => `${step + 1}_step`

/** The ordinal a folder's name starts with, read by the one grammar of a folder's name. */
const ordinalOf = (name: string) => defined(parseFolderName(name), "a folder's name").ordinal

/** The name a misnamed folder's row holds in place of `name`: its ordinal written with a leading zero. */
const misnamed = (name: string): string => `0${name}`

/** The name a refusal of the ledger `l`'s damage names: the damaged folder's, as its row holds it. */
export const damagedName = (l: Ledger, folder: number): string => {
	const name = defined(l.folders[folder], "the damaged folder").name
	return l.damage.kind === "a misnamed folder" ? misnamed(name) : name
}

const folderGen =
	(name: string, partial: boolean): Gen<Folder> =>
	(source) => {
		const ordinals = source.draw(increasing(1, 12, { min: partial ? 1 : 0, max: 3 }))
		return {
			name,
			custom: source.draw(boolean),
			ordinals,
			completed: partial ? source.draw(int(0, ordinals.length - 1)) : ordinals.length
		}
	}

/** A folder's place in the chain: the snapshot it starts from and the one it reaches. */
interface Link {
	readonly source: SchemaFingerprint
	readonly target: SchemaFingerprint
}

/** Each folder's link along the chain: a drafted folder reaches its own snapshot, a custom one its source. */
const chained = (folders: ReadonlyArray<Folder>): ReadonlyArray<Link> => {
	const links: Array<Link> = []
	let source = empty
	for (const [i, f] of folders.entries()) {
		const target = f.custom ? source : reached(i + 1)
		links.push({ source, target })
		source = target
	}
	return links
}

/** The folders, each with its link. */
const linked = (
	folders: ReadonlyArray<Folder>
): ReadonlyArray<{ readonly f: Folder; readonly link: Link }> => {
	const links = chained(folders)
	return Arr.map(folders, (f, i) => ({ f, link: defined(links[i], "a folder's link") }))
}

/** A ledger's rows: its folders' and its files'. */
interface Rows {
	readonly folders: ReadonlyArray<LedgerFolderRow>
	readonly files: ReadonlyArray<LedgerFileRow>
}

/** The name of a folder's file of ordinal `o`. */
const fileName = (o: number): string => `${Str.padStart(2, "0")(String(o))}-step.sql`

/** The rows an apply leaves for the folders: each folder's row, and a row of each file of it that completed. */
const rowsOf = (folders: ReadonlyArray<Folder>): Rows => {
	const each = linked(folders)
	return {
		folders: Arr.map(each, ({ f, link: { source, target } }): LedgerFolderRow => ({
			folder: f.name,
			source,
			target,
			files: f.ordinals.length,
			meta: `${f.name}/${metaFileName}`,
			started: f.completed
		})),
		files: Arr.flatMap(each, ({ f }) =>
			Arr.map(Arr.take(f.ordinals, f.completed), (o): LedgerFileRow => ({
				folder: f.name,
				ordinal: o,
				file: fileName(o),
				digest: `${f.name}/${fileName(o)}`
			}))
		)
	}
}

/** A drawn order of each of the rows' lists (Ledger `folderOrder`, `fileOrder`). */
const ordersGen =
	(folders: ReadonlyArray<Folder>): Gen<Pick<Ledger, "folderOrder" | "fileOrder">> =>
	(source) => {
		const rows = rowsOf(folders)
		const order = (of: ReadonlyArray<unknown>): ReadonlyArray<number> =>
			source.draw(
				shuffled(
					Arr.map(of, (_, i) => i),
					{ min: of.length, max: of.length }
				)
			)
		return { folderOrder: order(rows.folders), fileOrder: order(rows.files) }
	}

/** The damage that applies to the folders: a fault and the folder it damages, drawn among those that have one. */
const damageGen = (folders: ReadonlyArray<Folder>): Gen<Damage> => {
	const all = Arr.map(folders, (_, i) => i)
	const withFiles = Arr.flatMap(folders, (f, i) => (f.completed > 0 ? [i] : []))
	const followed = Arr.filter(withFiles, (i) => i < folders.length - 1)
	const none: Weighted<Damage> = [3, constant({ kind: "none" })]
	const names: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(all)
		? [[1, map(element(all), (folder): Damage => ({ kind: "a misnamed folder", folder }))]]
		: []
	const broken: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(all)
		? [[1, map(element(all), (folder): Damage => ({ kind: "a broken chain", folder }))]]
		: []
	const overFull: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(withFiles)
		? [[1, map(element(withFiles), (folder): Damage => ({ kind: "an over-full folder", folder }))]]
		: []
	const partial: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(followed)
		? [
				[
					1,
					map(element(followed), (folder): Damage => ({ kind: "partial before another", folder }))
				]
			]
		: []
	return weighted([none, ...names, ...broken, ...overFull, ...partial])
}

const ledgerGen: Gen<Ledger> = (source) => {
	const steps = source.draw(increasing(0, 59, { min: 0, max: 4 }))
	const partial = steps.length > 0 && source.draw(boolean)
	const folders = Arr.map(steps, (step, i) =>
		source.draw(folderGen(folderName(step), partial && i === steps.length - 1))
	)
	const damage = source.draw(damageGen(folders))
	return { folders, damage, ...source.draw(ordersGen(folders)) }
}

/**
 * A ledger of a first folder `first` draws and `rest` more after it, each drawn as ledgerGen draws one, the last of them
 * partial where `partial` draws true, `damage`'s damage planted and its rows read in a drawn order.
 */
const ledgerOf =
	(
		first: (name: string) => Gen<Folder>,
		rest: Size,
		partial: Gen<boolean>,
		damage: (folders: Arr.NonEmptyReadonlyArray<Folder>) => Gen<Damage>
	): Gen<Ledger> =>
	(source) => {
		const [head, ...steps] = source.draw(
			increasing(0, 59, { min: rest.min + 1, max: rest.max + 1 })
		)
		const isPartial = steps.length > 0 && source.draw(partial)
		const folders: Arr.NonEmptyReadonlyArray<Folder> = [
			source.draw(first(folderName(defined(head, "the first folder's step")))),
			...Arr.map(steps, (step, i) =>
				source.draw(folderGen(folderName(step), isPartial && i === steps.length - 1))
			)
		]
		return { folders, damage: source.draw(damage(folders)), ...source.draw(ordersGen(folders)) }
	}

/** A complete folder of one to three files, custom or drafted. */
const filesFolderGen =
	(custom: Gen<boolean>) =>
	(name: string): Gen<Folder> =>
	(source) => {
		const ordinals = source.draw(increasing(1, 12, { min: 1, max: 3 }))
		return { name, custom: source.draw(custom), ordinals, completed: ordinals.length }
	}

/** A folder partial at its folder row alone: one to three files, none of them completed. */
const rowAloneGen =
	(name: string): Gen<Folder> =>
	(source) => ({
		name,
		custom: source.draw(boolean),
		ordinals: source.draw(increasing(1, 12, { min: 1, max: 3 })),
		completed: 0
	})

const noDamage = (): Gen<Damage> => constant({ kind: "none" })

/**
 * The ledger that reaches `feature` on every draw (notesOf): no folder; a first folder custom of no file, or of files;
 * a lone folder partial, or partial at its folder row; three folders complete or more; a folder of a drawn place whose
 * source breaks the chain; and a first folder of files, complete, damaged by its file count below its files recorded,
 * or by its last file's row removed with a folder after it; and folders 9, 10 and 11, whose names' code points order
 * them apart from their ordinals.
 */
const ledgerAt = (feature: LedgerFeature): Gen<Ledger> => {
	const drafted = (name: string) => folderGen(name, false)
	switch (feature) {
		case "an empty ledger":
			return constant<Ledger>({
				folders: [],
				damage: { kind: "none" },
				folderOrder: [],
				fileOrder: []
			})
		case "a custom folder of no file":
			return ledgerOf(
				(name) => constant<Folder>({ name, custom: true, ordinals: [], completed: 0 }),
				{ min: 0, max: 3 },
				boolean,
				noDamage
			)
		case "a custom folder of files":
			return ledgerOf(filesFolderGen(constant(true)), { min: 0, max: 3 }, boolean, noDamage)
		case "a partial folder":
			return ledgerOf((name) => folderGen(name, true), { min: 0, max: 0 }, boolean, noDamage)
		case "a partial folder of its folder row alone":
			return ledgerOf(rowAloneGen, { min: 0, max: 0 }, boolean, noDamage)
		case "three complete folders":
			return ledgerOf(drafted, { min: 2, max: 3 }, constant(false), noDamage)
		case "folders on both sides of ten":
			return (source) => {
				const folders = Array.from({ length: 3 }, (_, i) =>
					source.draw(folderGen(folderName(8 + i), false))
				)
				return { folders, damage: { kind: "none" }, ...source.draw(ordersGen(folders)) }
			}
		case "a misnamed folder":
			return ledgerOf(drafted, { min: 0, max: 3 }, boolean, (folders) =>
				map(int(0, folders.length - 1), (folder): Damage => ({ kind: "a misnamed folder", folder }))
			)
		case "a broken chain":
			return ledgerOf(drafted, { min: 0, max: 3 }, boolean, (folders) =>
				map(int(0, folders.length - 1), (folder): Damage => ({ kind: "a broken chain", folder }))
			)
		case "an over-full folder":
			return ledgerOf(filesFolderGen(boolean), { min: 0, max: 3 }, boolean, () =>
				constant({ kind: "an over-full folder", folder: 0 })
			)
		case "partial before another":
			return ledgerOf(filesFolderGen(boolean), { min: 1, max: 3 }, boolean, () =>
				constant({ kind: "partial before another", folder: 0 })
			)
	}
}

/** ledgerGen aimed at each situation (ledgerAt). */
export const ledgerSpace = aimed(ledgerGen, {
	"an empty ledger": ledgerAt("an empty ledger"),
	"a custom folder of no file": ledgerAt("a custom folder of no file"),
	"a custom folder of files": ledgerAt("a custom folder of files"),
	"a partial folder": ledgerAt("a partial folder"),
	"a partial folder of its folder row alone": ledgerAt("a partial folder of its folder row alone"),
	"three complete folders": ledgerAt("three complete folders"),
	"folders on both sides of ten": ledgerAt("folders on both sides of ten"),
	"a misnamed folder": ledgerAt("a misnamed folder"),
	"a broken chain": ledgerAt("a broken chain"),
	"an over-full folder": ledgerAt("an over-full folder"),
	"partial before another": ledgerAt("partial before another")
})

/** The rows of the folders with the damage planted, each list read in its drawn order. */
export const plantedRows = (l: Ledger): Rows => {
	const rows = rowsOf(l.folders)
	const d = l.damage
	const damaged = ((): Rows => {
		if (d.kind === "none") {
			return rows
		}
		const f = defined(l.folders[d.folder], "a damaged folder")
		const folderRow = (change: (r: LedgerFolderRow) => LedgerFolderRow): Rows => ({
			...rows,
			folders: Arr.map(rows.folders, (r) => (r.folder === f.name ? change(r) : r))
		})
		switch (d.kind) {
			case "a misnamed folder":
				return folderRow((r) => ({ ...r, folder: misnamed(r.folder) }))
			case "a broken chain":
				return folderRow((r) => ({ ...r, source: stranger }))
			case "an over-full folder":
				return folderRow((r) => ({ ...r, files: f.completed - 1 }))
			case "partial before another": {
				const last = Arr.findLastIndex(rows.files, (r) => r.folder === f.name)
				return Option.match(last, {
					onNone: () => rows,
					onSome: (at) => ({ ...rows, files: Arr.remove(rows.files, at) })
				})
			}
		}
	})()
	const ordered = <R>(order: ReadonlyArray<number>, of: ReadonlyArray<R>): ReadonlyArray<R> =>
		Arr.getSomes(Arr.map(order, (i) => Arr.get(of, i)))
	return {
		folders: ordered(l.folderOrder, damaged.folders),
		files: ordered(l.fileOrder, damaged.files)
	}
}

/** What the model says an undamaged ledger's state is, folder by folder. */
export const modelState = (folders: ReadonlyArray<Folder>): LedgerState => {
	const recorded = Arr.map(linked(folders), ({ f, link: { source, target } }) => ({
		f,
		facts: {
			folder: f.name,
			ordinal: ordinalOf(f.name),
			source,
			target,
			meta: `${f.name}/${metaFileName}`,
			completed: Arr.map(Arr.take(f.ordinals, f.completed), (o) => ({
				ordinal: o,
				file: fileName(o),
				digest: `${f.name}/${fileName(o)}`
			}))
		}
	}))
	const complete = Arr.flatMap(recorded, ({ f, facts }): ReadonlyArray<CompleteFolder> =>
		f.completed === f.ordinals.length ? [{ ...facts, kind: "complete" }] : []
	)
	const latest = Option.match(Arr.last(complete), { onNone: () => empty, onSome: (c) => c.target })
	return Option.match(
		Arr.findFirst(recorded, ({ f }) => f.completed < f.ordinals.length),
		{
			onNone: (): LedgerState => ({ kind: "complete", latest, complete }),
			onSome: ({ f, facts }): LedgerState => {
				const partial: PartialFolder = {
					...facts,
					kind: "partial",
					files: f.ordinals.length,
					stopped: "betweenFiles"
				}
				return { kind: "partial", latest, complete, partial }
			}
		}
	)
}

export const notesOf = (l: Ledger): ReadonlyArray<LedgerFeature> => {
	const d = l.damage
	if (d.kind !== "none") {
		return [d.kind]
	}
	const partial = Arr.findFirst(l.folders, (f) => f.completed < f.ordinals.length)
	return Arr.flatMap(
		[
			["an empty ledger", l.folders.length === 0],
			[
				"a custom folder of no file",
				Arr.some(l.folders, (f) => f.custom && f.ordinals.length === 0)
			],
			["a custom folder of files", Arr.some(l.folders, (f) => f.custom && f.ordinals.length > 0)],
			["a partial folder", Option.isSome(partial)],
			[
				"a partial folder of its folder row alone",
				Option.exists(partial, (f) => f.completed === 0)
			],
			["three complete folders", l.folders.length - (Option.isSome(partial) ? 1 : 0) >= 3],
			[
				"folders on both sides of ten",
				Arr.some(l.folders, (f) => Str.startsWith("9_")(f.name)) &&
					Arr.some(l.folders, (f) => Str.startsWith("10_")(f.name))
			]
		] satisfies ReadonlyArray<readonly [LedgerFeature, boolean]>,
		([feature, holds]) => (holds ? [feature] : [])
	)
}
