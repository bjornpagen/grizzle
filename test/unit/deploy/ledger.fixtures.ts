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
import {
	type LedgerRow,
	type LedgerState,
	type RecordedFolder
} from "#compiler/deploy/ledger/ledger.ts"
import { metaFileName } from "#compiler/deploy/render/folder.ts"
import { folderOrdinal } from "#compiler/physical/ddl/ledger.ts"

interface Folder {
	readonly name: string
	readonly custom: boolean
	/** Its SQL files' ordinals, in order. */
	readonly ordinals: ReadonlyArray<number>
	/** How many of its files completed, from the first: every one but in a partial folder. */
	readonly completed: number
}

/** A disagreeing row's field. */
type Disagreement = "source" | "target" | "files"

/** The damage planted into a ledger's rows, by the index of the folder it damages. */
type Damage =
	| { readonly kind: "none" }
	| { readonly kind: "folder row removed"; readonly folder: number }
	| { readonly kind: "partial before another"; readonly folder: number }
	| {
			readonly kind: "rows disagree"
			readonly folder: number
			readonly row: number
			readonly field: Disagreement
	  }

interface Ledger {
	readonly folders: ReadonlyArray<Folder>
	readonly damage: Damage
	/** The order the rows are read in: a permutation of their indices. */
	readonly order: ReadonlyArray<number>
}

export type LedgerFeature =
	| "an empty ledger"
	| "a custom folder of no file"
	| "a custom folder of files"
	| "a partial folder"
	| "a partial folder of its folder row alone"
	| "three complete folders"
	| Exclude<Damage["kind"], "none">
	| `a row disagreeing on its ${Disagreement}`

/** The schema's empty snapshot, the latest target before any folder completes. */
export const empty = SchemaFingerprint(Str.repeat(64)("e"))

/** The snapshot the `n`th drafted folder reaches, each apart from every other and from the empty one. */
const reached = (n: number): SchemaFingerprint =>
	SchemaFingerprint(Str.padStart(64, "0")(n.toString(16)))

/** A fingerprint no folder reaches, which a disagreeing row states. */
const stranger = SchemaFingerprint(Str.repeat(64)("f"))

/** A folder's name: its timestamp, `step` seconds into a day, and a name; names sort as the steps do. */
const folderName = (step: number): string => `20261012${Str.padStart(6, "0")(String(step))}_step`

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

/** The rows an apply leaves for the folders, folder by folder, the folder row first. */
const rowsOf = (folders: ReadonlyArray<Folder>): ReadonlyArray<LedgerRow> =>
	Arr.flatMap(linked(folders), ({ f, link: { source, target } }) => {
		const row = (ordinal: number, file: string): LedgerRow => ({
			folder: f.name,
			ordinal,
			file,
			source,
			target,
			files: f.ordinals.length,
			digest: `${f.name}/${file}`
		})
		return [
			row(folderOrdinal, metaFileName),
			...Arr.map(Arr.take(f.ordinals, f.completed), (o) =>
				row(o, `${Str.padStart(2, "0")(String(o))}-step.sql`)
			)
		]
	})

/** The damage that applies to the folders: a fault and the folder it damages, drawn among those that have one. */
const damageGen = (folders: ReadonlyArray<Folder>): Gen<Damage> => {
	const withFiles = Arr.flatMap(folders, (f, i) => (f.completed > 0 ? [i] : []))
	const followed = Arr.filter(withFiles, (i) => i < folders.length - 1)
	const none: Weighted<Damage> = [3, constant({ kind: "none" })]
	const removed: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(withFiles)
		? [
				[1, map(element(withFiles), (folder): Damage => ({ kind: "folder row removed", folder }))],
				[
					1,
					(source): Damage => {
						const folder = source.draw(element(withFiles))
						const f = defined(folders[folder], "a folder with files")
						return {
							kind: "rows disagree",
							folder,
							row: source.draw(int(0, f.completed)),
							field: source.draw(element(["source", "target", "files"] as const))
						}
					}
				]
			]
		: []
	const partial: ReadonlyArray<Weighted<Damage>> = Arr.isReadonlyArrayNonEmpty(followed)
		? [
				[
					1,
					map(element(followed), (folder): Damage => ({ kind: "partial before another", folder }))
				]
			]
		: []
	return weighted([none, ...removed, ...partial])
}

const ledgerGen: Gen<Ledger> = (source) => {
	const steps = source.draw(increasing(0, 59, { min: 0, max: 4 }))
	const partial = steps.length > 0 && source.draw(boolean)
	const folders = Arr.map(steps, (step, i) =>
		source.draw(folderGen(folderName(step), partial && i === steps.length - 1))
	)
	const damage = source.draw(damageGen(folders))
	const rows = Arr.map(rowsOf(folders), (_, i) => i)
	const order = source.draw(shuffled(rows, { min: rows.length, max: rows.length }))
	return { folders, damage, order }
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
		const rows = Arr.map(rowsOf(folders), (_, i) => i)
		return {
			folders,
			damage: source.draw(damage(folders)),
			order: source.draw(shuffled(rows, { min: rows.length, max: rows.length }))
		}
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
 * a lone folder partial, or partial at its folder row; three folders complete or more; and a first folder of files,
 * complete, damaged by its folder row removed, by its last row removed with a folder after it, or by a row disagreeing
 * on the field.
 */
const ledgerAt = (feature: LedgerFeature): Gen<Ledger> => {
	const drafted = (name: string) => folderGen(name, false)
	switch (feature) {
		case "an empty ledger":
			return constant<Ledger>({ folders: [], damage: { kind: "none" }, order: [] })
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
		case "folder row removed":
			return ledgerOf(filesFolderGen(boolean), { min: 0, max: 3 }, boolean, () =>
				constant({ kind: "folder row removed", folder: 0 })
			)
		case "partial before another":
			return ledgerOf(filesFolderGen(boolean), { min: 1, max: 3 }, boolean, () =>
				constant({ kind: "partial before another", folder: 0 })
			)
		case "rows disagree":
		case "a row disagreeing on its source":
		case "a row disagreeing on its target":
		case "a row disagreeing on its files": {
			const field: Disagreement =
				feature === "a row disagreeing on its target"
					? "target"
					: feature === "a row disagreeing on its files"
						? "files"
						: "source"
			return ledgerOf(filesFolderGen(boolean), { min: 0, max: 3 }, boolean, ([first]) =>
				map(int(0, first.completed), (row): Damage => ({
					kind: "rows disagree",
					folder: 0,
					row,
					field
				}))
			)
		}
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
	"folder row removed": ledgerAt("folder row removed"),
	"partial before another": ledgerAt("partial before another"),
	"a row disagreeing on its source": ledgerAt("a row disagreeing on its source"),
	"a row disagreeing on its target": ledgerAt("a row disagreeing on its target"),
	"a row disagreeing on its files": ledgerAt("a row disagreeing on its files")
})

/** The rows of the folders with the damage planted, read in the drawn order. */
export const plantedRows = (l: Ledger): ReadonlyArray<LedgerRow> => {
	const rows = rowsOf(l.folders)
	const named = (folder: number): string => defined(l.folders[folder], "a damaged folder").name
	const damaged = ((): ReadonlyArray<LedgerRow> => {
		const d = l.damage
		switch (d.kind) {
			case "none":
				return rows
			case "folder row removed":
				return Arr.filter(
					rows,
					(r) => !(r.folder === named(d.folder) && r.ordinal === folderOrdinal)
				)
			case "partial before another": {
				const last = Arr.findLastIndex(rows, (r) => r.folder === named(d.folder))
				return Option.match(last, { onNone: () => rows, onSome: (at) => Arr.remove(rows, at) })
			}
			case "rows disagree": {
				const at = Arr.findFirstIndex(rows, (r) => r.folder === named(d.folder))
				return Option.match(at, {
					onNone: () => rows,
					onSome: (first) =>
						Option.getOrElse(
							Arr.modify(rows, first + d.row, (r): LedgerRow => {
								switch (d.field) {
									case "source":
										return { ...r, source: stranger }
									case "target":
										return { ...r, target: stranger }
									case "files":
										return { ...r, files: r.files + 1 }
								}
							}),
							() => rows
						)
				})
			}
		}
	})()
	return Arr.getSomes(Arr.map(l.order, (i) => Arr.get(damaged, i)))
}

/** What the model says an undamaged ledger's state is, folder by folder. */
export const modelState = (folders: ReadonlyArray<Folder>): LedgerState => {
	const recorded = Arr.map(linked(folders), ({ f, link: { source, target } }) => {
		const folder: RecordedFolder = {
			folder: f.name,
			source,
			target,
			files: f.ordinals.length,
			meta: `${f.name}/${metaFileName}`,
			completed: Arr.map(Arr.take(f.ordinals, f.completed), (o) => {
				const file = `${Str.padStart(2, "0")(String(o))}-step.sql`
				return { ordinal: o, file, digest: `${f.name}/${file}` }
			})
		}
		return { folder, complete: f.completed === f.ordinals.length }
	})
	const complete = Arr.map(
		Arr.filter(recorded, (r) => r.complete),
		(r) => r.folder
	)
	return {
		latest: Option.match(Arr.last(complete), { onNone: () => empty, onSome: (f) => f.target }),
		complete,
		partial: Option.getOrUndefined(
			Option.map(
				Arr.findFirst(recorded, (r) => !r.complete),
				(r) => r.folder
			)
		)
	}
}

export const notesOf = (l: Ledger): ReadonlyArray<LedgerFeature> => {
	const d = l.damage
	if (d.kind !== "none") {
		return d.kind === "rows disagree" ? [d.kind, `a row disagreeing on its ${d.field}`] : [d.kind]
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
			["three complete folders", l.folders.length - (Option.isSome(partial) ? 1 : 0) >= 3]
		] satisfies ReadonlyArray<readonly [LedgerFeature, boolean]>,
		([feature, holds]) => (holds ? [feature] : [])
	)
}
