/**
 * Each repeated text of a served file written once: the file's table of texts (`texts`), which every long text it holds
 * (a statement's SQL, an advice) is built from, and the one form each such text stands as, `~t:<entry> <alias> ...`, its
 * entry's text with each hole filled, which a load builds back to the text written, byte for byte.
 *
 * A text is read as a tree of chunks over its items: its runs, each parenthesis and comma a run of its own, and its
 * aliases (a quoted identifier of one lowercase letter and decimal digits, `"r2578"`, `"c413"`, as sql/print.ts spells
 * every relation and column alias the compile mints), each a hole numbered by its first place in its chunk. Each level
 * is cut where its content says (cut, cutEvery), reading an alias as any alias and a chunk as its template, so copies of
 * one run cut alike wherever they stand, and the next level reads the chunks of the one below, up to one chunk, the
 * text's root. Two chunks that read alike up to their aliases' names are one template, so the composition one filter
 * states, printed into every statement of every member under aliases a compile-wide counter numbered apart, is written
 * once, where the file held one copy of it per statement, and two statements that differ in one window predicate
 * differ in the chunks above it alone. A template held by more than one distinct holder, and longer than its use, is an
 * entry of the table; any other is spelled out in its holder. An entry is listed after every entry it uses.
 *
 * An entry is a list of parts: a string, its text as it stands; a number, the entry's hole of that index; and a list,
 * an earlier entry's use, its index then, for each of its holes, the hole of this entry that fills it. A text's use
 * names its entry and fills each of its holes with an alias's name, the quotes aside. Where a text is cut decides only
 * how much is shared, never what is built back: every chunk's parts, filled, are exactly the characters it was read
 * from.
 *
 * Runtime-free on the writer's side (internTexts, generate runs it once per file); the reader's (textsTable, builtText)
 * runs at every load.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import type { Json } from "#compiler/core/canonical.ts"
import { isList } from "#compiler/core/record.ts"

/** A part of an entry as the file holds it: its text, one of its holes, or an earlier entry's use filled by its holes. */
export type TextPart = string | number | ReadonlyArray<number>

/** An entry of the file's table of texts: its parts, in order. */
export type TextEntry = ReadonlyArray<TextPart>

/** An item of a text as its levels read it: its text, an alias by its name, or a chunk of the level below. */
type Item =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "alias"; readonly name: string }
	| { readonly kind: "chunk"; readonly read: Read }

/** Whether `name`, an identifier's text between its quotes, is an alias the compile minted: a letter, then digits. */
const isAlias = (name: string): boolean => {
	const first = name.charCodeAt(0)
	return name.length > 1 && first >= 0x61 && first <= 0x7a && isAsciiDigits(name, 1, name.length)
}

/** The end of the quoted alias `text` opens at `at` (`"r2578"`), past its closing quote; `at` where none opens there. */
const aliasEnd = (text: string, at: number): number => {
	const close = text.indexOf('"', at + 1)
	return text[at] === '"' && close > 0 && isAlias(text.slice(at + 1, close)) ? close + 1 : at
}

/**
 * `text` as its first level's items, read by one scan: each quoted alias an alias item, each parenthesis and comma a
 * text of its own, and every run between them a text, in order, joined the text.
 */
const itemsOf = (text: string): Array<Item> => {
	const items: Array<Item> = []
	let start = 0
	const flush = (to: number): void => {
		if (to > start) {
			items.push({ kind: "text", text: text.slice(start, to) })
		}
	}
	let at = 0
	while (at < text.length) {
		const ch = text[at]
		const end = aliasEnd(text, at)
		if (end > at) {
			flush(at)
			items.push({ kind: "alias", name: text.slice(at + 1, end - 1) })
			start = end
			at = end
		} else if (ch === "(" || ch === ")" || ch === ",") {
			flush(at)
			items.push({ kind: "text", text: ch })
			start = at + 1
			at += 1
		} else {
			at += 1
		}
	}
	flush(text.length)
	return items
}

/** What a cut reads of an item: its text, any alias alike, a chunk by its template, so a copy under renamed aliases cuts alike. */
const shapeOf = (item: Item): string =>
	item.kind === "text"
		? item.text
		: item.kind === "alias"
			? "\u0000"
			: `\u0001${String(item.read.id)}`

/**
 * One in how many places a level cuts its items, on average: a cut falls after an item where the FNV-1a hash of its
 * shape and the one before is a multiple of it. FNV-1a only places cuts, which decide how much is shared and never what
 * is built back, and no entry is named by it.
 *
 * @limitKind measured
 * @owner grizzle's served files (served/texts.ts)
 * @unit items of a level
 * @scope every text of every served file
 * @evidence qti-pie 62e85fd2 (F c3) Timeback reader file's 661 statements, 43,101,150 bytes of SQL, its texts' table
 *   and uses at 2, 4, 8, 16 and 32: 5,939,123, 4,582,589, 4,341,966, 4,951,512 and 5,436,643 bytes
 *   (~/.cache/grizzle/SERVED-SIZE-scripts/cdc.py)
 * @observed 2026-12-12
 */
const cutEvery = 8

/** The FNV-1a hash of `text`'s UTF-16 code units, 32 bits. */
const fnv1a = (text: string): number => {
	let hash = 0x81_1c_9d_c5
	for (let i = 0; i < text.length; i += 1) {
		hash = Math.imul(hash ^ text.charCodeAt(i), 0x01_00_01_93)
	}
	return hash >>> 0
}

/**
 * `items` cut into chunks where their content says (cutEvery), each chunk two items at least but the last, so each
 * level holds at most half the items of the level below, plus one.
 */
const cut = (items: ReadonlyArray<Item>): Array<Array<Item>> => {
	const chunks: Array<Array<Item>> = []
	let chunk: Array<Item> = []
	let before = ""
	for (const item of items) {
		chunk.push(item)
		const shape = shapeOf(item)
		if (chunk.length >= 2 && fnv1a(`${before}\u0002${shape}`) % cutEvery === 0) {
			chunks.push(chunk)
			chunk = []
		}
		before = shape
	}
	if (chunk.length > 0) {
		chunks.push(chunk)
	}
	return chunks
}

/**
 * A distinct template: its parts with its holes numbered by their first place, each chunk below it the template of that
 * id and the holes of this one filling its own; its holes' count; and how many distinct templates and texts hold it.
 */
interface Template {
	readonly parts: ReadonlyArray<
		string | number | { readonly id: number; readonly fills: ReadonlyArray<number> }
	>
	readonly holes: number
	holders: number
}

/** A node's template id, and the aliases filling its holes there, in hole order. */
interface Read {
	readonly id: number
	readonly aliases: ReadonlyArray<string>
}

/**
 * The file's texts: its table, and each text's form in the file, the text itself where no entry would stand for it
 * shorter, or its use's payload, which the file spells after `~t:` (served/json.ts): its entry, then each alias
 * filling a hole, a space before each.
 */
export interface InternedTexts {
	readonly table: ReadonlyArray<TextEntry>
	readonly formOf: (text: string) => string | { readonly use: string }
}

/** The JSON text length of an entry's parts as the file writes them. */
const partsLength = (parts: TextEntry): number => JSON.stringify(parts).length

/**
 * Every text of `texts` read into templates and each repeated one made an entry (see the header): the table, entries
 * before the entries that use them, and each text's form in the file.
 */
export const internTexts = (texts: Iterable<string>): InternedTexts => {
	const ids = new Map<string, number>()
	const templates: Array<Template> = []
	const roots = new Map<string, Read>()
	const templateOf = (items: ReadonlyArray<Item>): Read => {
		const aliases: Array<string> = []
		const holeOf = new Map<string, number>()
		const hole = (name: string): number => {
			const known = holeOf.get(name)
			if (known !== undefined) {
				return known
			}
			holeOf.set(name, aliases.length)
			aliases.push(name)
			return aliases.length - 1
		}
		const parts: Array<Template["parts"][number]> = []
		const children = new Set<number>()
		for (const item of items) {
			switch (item.kind) {
				case "text": {
					const last = parts.at(-1)
					if (typeof last === "string") {
						parts[parts.length - 1] = last + item.text
					} else {
						parts.push(item.text)
					}
					break
				}
				case "alias":
					parts.push(hole(item.name))
					break
				case "chunk":
					children.add(item.read.id)
					parts.push({ id: item.read.id, fills: item.read.aliases.map(hole) })
					break
			}
		}
		const key = JSON.stringify(parts)
		let id = ids.get(key)
		if (id === undefined) {
			id = templates.length
			ids.set(key, id)
			templates.push({ parts, holes: aliases.length, holders: 0 })
			for (const child of children) {
				defined(templates[child], "a chunk's template").holders += 1
			}
		}
		return { id, aliases }
	}
	/** A text's root: its items cut level by level, each chunk a template, until one chunk holds the level. */
	const rootOf = (text: string): Read => {
		let level = itemsOf(text)
		for (;;) {
			const reads = cut(level).map(templateOf)
			const [only] = reads
			if (reads.length <= 1) {
				return only ?? templateOf([])
			}
			level = reads.map((read): Item => ({ kind: "chunk", read }))
		}
	}
	for (const text of texts) {
		const read = roots.get(text) ?? rootOf(text)
		roots.set(text, read)
		defined(templates[read.id], "a text's template").holders += 1
	}
	const table: Array<TextEntry> = []
	/** Each template's entry, where it is one, and its parts as a holder spells it out, where it is not. */
	const entries: Array<number | undefined> = []
	const spelled: Array<TextEntry> = []
	/** A template's parts as its holder spells them, each hole renamed by `rename`. */
	const spelledIn = (id: number, rename: (hole: number) => number): Array<TextPart> =>
		defined(spelled[id], "a template spelled before its holder").map((part) =>
			typeof part === "string"
				? part
				: typeof part === "number"
					? rename(part)
					: [defined(part[0], "an entry's use"), ...part.slice(1).map(rename)]
		)
	for (const template of templates) {
		const parts: Array<TextPart> = []
		const append = (part: TextPart): void => {
			const last = parts.at(-1)
			if (typeof part === "string" && typeof last === "string") {
				parts[parts.length - 1] = last + part
			} else {
				parts.push(part)
			}
		}
		for (const part of template.parts) {
			if (typeof part === "string" || typeof part === "number") {
				append(part)
			} else {
				const entry = entries[part.id]
				if (entry === undefined) {
					for (const inner of spelledIn(part.id, (h) => defined(part.fills[h], "a hole's fill"))) {
						append(inner)
					}
				} else {
					append([entry, ...part.fills])
				}
			}
		}
		spelled.push(parts)
		const use = [table.length, ...Array.from({ length: template.holes }, (_, h) => h)]
		const shared = template.holders > 1 && partsLength(parts) > JSON.stringify(use).length
		entries.push(shared ? table.length : undefined)
		if (shared) {
			table.push(parts)
		}
	}
	const forms = new Map<string, string | { readonly use: string }>()
	for (const [text, read] of roots) {
		let entry = entries[read.id]
		const parts = defined(spelled[read.id], "a text's template")
		if (entry === undefined && parts.some(isList)) {
			entry = table.length
			table.push(parts)
			entries[read.id] = entry
		}
		forms.set(
			text,
			entry === undefined ? text : { use: [String(entry), ...read.aliases].join(" ") }
		)
	}
	return { table, formOf: (text) => defined(forms.get(text), "a text the table was built over") }
}

/**
 * Why a table or a use is no form the writer writes, as the reader refuses it (served/json.ts unread): at the table's
 * entry `entry`, or at a use where none.
 */
export type TextsFault = { readonly entry: number | "use"; readonly what: string }

/** The file's table of texts as a load reads it: each entry and its holes' count, every entry it uses before it. */
export interface TextsTable {
	readonly entries: ReadonlyArray<TextEntry>
	readonly holes: ReadonlyArray<number>
}

/**
 * The table of texts `json` holds, each entry read over those before it, or the fault where it is no table the writer
 * writes: an entry that is no list of parts, a use of an entry not before it or filling another count of holes than
 * that entry's, or a hole that is no index from 0.
 */
export const textsTable = (json: unknown): TextsTable | TextsFault => {
	if (!isList(json)) {
		return { entry: "use", what: "the file's table of texts, a list" }
	}
	const entries: Array<TextEntry> = []
	const holes: Array<number> = []
	for (const [at, entry] of json.entries()) {
		if (!isList(entry)) {
			return { entry: at, what: "an entry of the table of texts, a list of its parts" }
		}
		let count = 0
		const parts: Array<TextPart> = []
		for (const part of entry) {
			if (typeof part === "string") {
				parts.push(part)
				continue
			}
			const read = partOf(part, at, holes)
			if (read === undefined) {
				return {
					entry: at,
					what: "a part of an entry: its text, a hole's index, or an earlier entry's use filling each of its holes"
				}
			}
			for (const h of typeof read === "number" ? [read] : read.slice(1)) {
				count = Math.max(count, h + 1)
			}
			parts.push(read)
		}
		entries.push(parts)
		holes.push(count)
	}
	return { entries, holes }
}

/**
 * A part of the entry at `at` that is no text, read over the holes' counts of the entries before it (`holes`): a hole's
 * index, or an earlier entry's use filling each of its holes; none where it is neither.
 */
const partOf = (
	part: unknown,
	at: number,
	holes: ReadonlyArray<number>
): number | ReadonlyArray<number> | undefined => {
	if (isHole(part)) {
		return part
	}
	if (!isList(part) || !part.every(isHole)) {
		return undefined
	}
	const [used, ...filling] = part
	return used !== undefined && used < at && holes[used] === filling.length ? part : undefined
}

/** Whether `value` is a hole's or an entry's index: an integer from 0. */
const isHole = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0

/**
 * The text a use's payload (what follows `~t:`: its entry, then each alias filling a hole, a space before each) builds,
 * over `table`: its entry's parts, each hole the alias filling it, quoted; or the fault where the payload names no entry
 * or fills another count of holes than its entry's.
 */
export const builtText = (table: TextsTable, payload: string): string | TextsFault => {
	const [head, ...aliases] = payload.split(" ")
	const entry = Number(head)
	if (String(entry) !== head || !isHole(entry) || entry >= table.entries.length) {
		return { entry: "use", what: `an entry of the table of texts, one of ${table.entries.length}` }
	}
	if (table.holes[entry] !== aliases.length || !aliases.every(isAlias)) {
		return {
			entry: "use",
			what: `an alias filling each of the entry's ${String(table.holes[entry])} holes`
		}
	}
	const out: Array<string> = []
	const build = (at: number, fills: ReadonlyArray<string>): void => {
		for (const part of defined(table.entries[at], "an entry read")) {
			if (typeof part === "string") {
				out.push(part)
			} else if (typeof part === "number") {
				out.push(`"${defined(fills[part], "a hole's alias")}"`)
			} else {
				build(
					defined(part[0], "an entry's use"),
					part.slice(1).map((h) => defined(fills[h], "a hole's alias"))
				)
			}
		}
	}
	build(entry, aliases)
	return out.join("")
}

/** The JSON form of the table of texts, as the file writes it. */
export const textsJson = (table: ReadonlyArray<TextEntry>): Json => table
