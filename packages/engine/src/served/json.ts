import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import {
	type CanonicalObject,
	canonicalOf,
	catchRefusal,
	floatSpecialOf,
	isCanonicalInteger,
	type Json,
	type Outside,
	type Path,
	Refusal,
	type TaggedValue,
	writeArtifactJson
} from "#compiler/core/canonical.ts"
import { type CompileError, malformedArtifact, unsupported } from "#compiler/core/errors.ts"
import type { RosterDigest } from "#compiler/core/fingerprint.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import { formattedValue } from "#compiler/core/formatted.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { type Parts, type SharingFormat, shareRepeated } from "#compiler/core/share.ts"
import type { CodeSlot } from "#compiler/core/slots.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { vectorMaxDimensions } from "#compiler/ir/carriers.ts"
import { MoneyText, VectorText } from "#compiler/ir/carriers.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import { internedRangeOp, rangeOpNamed } from "#compiler/ir/expr.ts"
import { Roster, type RosterOrder } from "#compiler/ir/scalar.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import { Vector } from "#compiler/scalar/values/vector.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import {
	builtText,
	type InternedTexts,
	internTexts,
	type TextsTable,
	textsTable
} from "#compiler/served/texts.ts"

/**
 * The served file's text: a ServedFile as canonical JSON (core/canonical.ts writeCanonicalJson, keys in code-unit
 * order), so one login compiled twice is the same bytes and `grizzle check` compares them.
 *
 * A value JSON holds as the runtime reads it, a string, a finite number, a boolean, and an array or a plain record of
 * such values, is written as it is, and read back as it is: the value the import of the file yields is the runtime's
 * form, which a load reads in place with no second walk. Every other value is written as a revived one:
 *
 * - a string beginning with `~`, escaped by a second;
 * - a bigint `~n:` and its digits, and NaN and the infinities `~f:` and the word naming each (floatSpecialNames);
 * - a Roster `~roster:`, or an unordered one `~unorderedroster:`, and its canonical payload, its declared name and its
 *   handles' digest, rebuilt at load over the live handles of the file's codes for it (`rosters`, below), in its
 *   order, with the digest generate took, so a load hashes no handle;
 * - a range overload `~op:` and its code and carrier, read back as its one instance (ir/expr.ts rangeOp), which the
 *   registry and the host evaluator know an overload by;
 * - a host Numeric `~decimal:`, a host Money `~money:`, a host vector `~vector:`, and the IR's DecimalText, MoneyText
 *   and VectorText `~d:`, `~m:` and `~v:`, each with its canonical payload;
 * - a Map `{"~map": [[key, value], ...]}`, each key a primitive, and a Set `{"~set": [value, ...]}`, in insertion
 *   order, which the compile that made them fixes.
 *
 * A record holding a revived value at some depth lists, under its key `~`, the keys of its members that hold one, and
 * an array holding one is `{"~a": [item, ...], "~": [index, ...]}`, listing the indices of those items: a load rebuilds
 * exactly the paths to revived values, and every member beside them is the file's own value, read as it is.
 *
 * Every shape is written once (core/share.ts): a record, an array, a Map or a Set that stands in the file more than
 * once, and whose text is longer than a reference to it, is an entry of the file's table, `shared`, and each place it
 * stands holds `~s:` and its index, a revived value, so one ScalarType, one heading or one statement's parameters is
 * one entry and one object at load whatever the slots that read it. A shape no longer than its reference stays where it
 * stands. The table lists an entry after every entry it references.
 *
 * Every long text is written once (served/texts.ts): a text, a statement's SQL or an advice, that is no text of its own
 * file's table of texts, `texts`, is written as it is, escaped where it begins with `~`; one the table holds is its use,
 * `~t:` and its entry, then each alias filling one of the entry's holes, a space before each, so the composition every
 * statement of a filter's members prints is one entry whatever the aliases each statement numbered it under, and a load
 * builds each text back byte for byte.
 *
 * Nothing else is a served value: a function, a symbol, a class instance of any other kind, a record whose key begins
 * with `~` or holds a symbol is refused, so no member of a form is ever dropped or guessed. A value is read once by the
 * canonical model (core/canonical.ts canonicalOf) and then by the file's own (servedOf), and the writer and the reader
 * each dispatch on that one reading, the reader's tags the writer's (ServedTag).
 *
 * Beside its members the file holds its table, `shared`, its table of texts, `texts`, and its rosters' codes, `rosters`,
 * which a load reads first and by name. `rosters` is no served value but the codes' own form: each roster's codes under its declared name,
 * a RosterWire, code c at position c, a live code its handle and a hole `false`, so a roster of live codes alone is its
 * handles in code order. A load reads it once (fileRosters) into the codes ServedFile holds.
 */

/** The marker keys of a Map's, a Set's and a revived array's JSON forms, and of a revived member's keys or indices. */
const mapKey = "~map"
const setKey = "~set"
const listKey = "~a"
const revivedKey = "~"

/** The members of a served file's JSON form a load reads first, by name: its rosters' codes and its table. */
const rostersKey = "rosters"
const sharedKey = "shared"
const textsKey = "texts"

/** The tags of the canonical values a served form holds, by what the file spells them under. */
const tags = {
	bigint: "n",
	float: "f",
	shared: "s",
	text: "t",
	roster: "roster",
	unorderedRoster: "unorderedroster",
	zoneRoster: "zoneroster",
	rangeOp: "op",
	decimal: "decimal",
	money: "money",
	vector: "vector",
	numericText: "d",
	moneyText: "m",
	vectorText: "v"
} as const

/** A tag the file spells a revived scalar under: one of `tags`, which the writer writes and the reader reads. */
type ServedTag = (typeof tags)[keyof typeof tags]

const servedTags: ReadonlySet<string> = new Set<string>(Object.values(tags))

/** Whether text read after a `~` names a served tag. */
const isServedTag = (tag: string): tag is ServedTag => servedTags.has(tag)

/** A value no served form may hold, at `path`: the compile's input is the caller's, so it is refused, never dropped. */
const unserved = (path: Path, what: string): never => {
	throw new Refusal(unsupported(SourceLoc("served workload", path), `a served value, ${what}`))
}

/**
 * A value as a served file holds it (servedOf), beside its JSON scalars, which are their own: a scalar a load revives,
 * spelled `~<tag>:<payload>` under its ServedTag; an array; a plain record; a Map; a Set; or a value no served form
 * holds, beside what the file holds in its place.
 */
type ServedObject =
	| { readonly kind: "tagged"; readonly tag: ServedTag; readonly payload: string }
	| { readonly kind: "array"; readonly items: ReadonlyArray<unknown> }
	| { readonly kind: "record"; readonly record: Readonly<Record<string, unknown>> }
	| { readonly kind: "map"; readonly map: ReadonlyMap<unknown, unknown> }
	| { readonly kind: "set"; readonly set: ReadonlySet<unknown> }
	| { readonly kind: "unserved"; readonly what: string }

/**
 * A value as a served file holds it, by its kind: a text, written as the file's table of texts decides (served/texts.ts),
 * a number or a boolean written as it is, or a ServedObject.
 */
type ServedValue = string | number | boolean | ServedObject

const servedTagged = (tag: ServedTag, payload: string): ServedObject => ({
	kind: "tagged",
	tag,
	payload
})

const notServed = (what: string): ServedObject => ({ kind: "unserved", what })

/**
 * A vector as the file holds it: its components under `~vector:`, in the payload grammar Vector.fromCanonical reads
 * (VectorText, 1..vectorMaxDimensions components), any other count none a load revives.
 */
const servedVector = (components: Float32Array): ServedObject => {
	const text = VectorText.of(components)
	return text !== undefined
		? servedTagged(tags.vector, text.toString())
		: notServed(`a vector of 1 to ${vectorMaxDimensions} finite components`)
}

/**
 * A value implementing the protocol as the file holds it, by its class, since a load revives each class as itself: a
 * Roster, a host Numeric and Money and the IR's DecimalText, MoneyText and VectorText by their canonical payloads; a
 * value of any other class is no served value.
 */
const servedClass = (value: object, tagged: TaggedValue): ServedObject => {
	if (value instanceof Roster) {
		return servedTagged(rosterTag[value.order], tagged.payload)
	}
	if (value instanceof Numeric) {
		return servedTagged(tags.decimal, tagged.payload)
	}
	if (value instanceof Money) {
		return servedTagged(tags.money, tagged.payload)
	}
	if (value instanceof DecimalText) {
		return servedTagged(tags.numericText, tagged.payload)
	}
	if (value instanceof MoneyText) {
		return servedTagged(tags.moneyText, tagged.payload)
	}
	return value instanceof VectorText
		? servedTagged(tags.vectorText, tagged.payload)
		: notServed("a plain record, a Map, a Set or a canonical value")
}

/** A plain record as the file holds it: a range overload by its code and carrier, or a record. */
const servedRecord = (record: Readonly<Record<string, unknown>>): ServedObject => {
	const op = internedRangeOp(record)
	return op === undefined
		? { kind: "record", record }
		: servedTagged(tags.rangeOp, `${op.code}:${op.carrier}`)
}

/** A value outside the canonical model as the file holds it: a Map, a Set, or none. */
const servedOutside = (read: Outside): ServedObject => {
	const { value } = read
	if (value instanceof Map) {
		return { kind: "map", map: value }
	}
	return value instanceof Set ? { kind: "set", set: value } : notServed(read.what)
}

/** A canonical object as the file holds it (servedOf). */
const servedObject = (read: CanonicalObject | Outside): ServedObject => {
	switch (read.kind) {
		case "vector":
			return servedVector(read.components)
		case "floatSpecial":
			return servedTagged(tags.float, read.name)
		case "tagged":
			return servedClass(read.value, read.tagged)
		case "array":
			return { kind: "array", items: read.items }
		case "record":
			return servedRecord(read.record)
		case "outside":
			return servedOutside(read)
	}
}

/**
 * The one reading of a value by the served file (ServedValue), over its reading by the canonical model (canonicalOf):
 * well-formed text as it is; a finite number but -0; a boolean; a bigint, NaN,
 * an infinity, -0, a vector and a canonical value of a served class under their tags; a range overload, an
 * array and a plain record; a Map and a Set; and nothing else. No reading is undefined, a function or a symbol, so
 * those cases hold none (never).
 */
const servedOf = (value: unknown): ServedValue => {
	const read = canonicalOf(value)
	switch (typeof read) {
		case "string":
			return read
		case "number":
			return read
		case "boolean":
			return read
		case "bigint":
			return servedTagged(tags.bigint, read.toString())
		case "object":
			return servedObject(read)
		case "undefined":
		case "function":
		case "symbol":
			return read
	}
}

/** A record's JSON form. */
type JsonRecord = { readonly [key: string]: Json }

/**
 * A served value as the writer reads it into the file's tree, before it is shared and written as JSON: a text, which
 * the file's table of texts decides the form of (served/texts.ts); a JSON scalar, a revived scalar's text among them;
 * an array of its items; a record of its members, in key
 * order; a Map of its entries; or a Set of its members. The file's sharing reads this tree (servedSharing), and each
 * node is written once as JSON (`written`), so no node is read back out of the JSON it is written as.
 */
type WrittenNode =
	| { readonly kind: "text"; readonly text: string }
	| string
	| number
	| boolean
	| { readonly kind: "array"; readonly items: ReadonlyArray<WrittenNode> }
	| { readonly kind: "record"; readonly members: ReadonlyArray<readonly [string, WrittenNode]> }
	| { readonly kind: "map"; readonly entries: ReadonlyArray<readonly [WrittenNode, WrittenNode]> }
	| { readonly kind: "set"; readonly members: ReadonlyArray<WrittenNode> }

/** A record node of the writer's tree. */
type WrittenRecord = Extract<WrittenNode, { readonly kind: "record" }>

/**
 * Whether a load revives a JSON form the writer wrote (see the header): text beginning with `~`, or a record under a
 * Map's, a Set's or a revived member's marker key. Every other form is read back as it is.
 */
const isRevived = (json: Json): boolean => {
	if (typeof json === "string") {
		return json.startsWith("~")
	}
	return (
		typeof json === "object" &&
		!isList(json) &&
		(Object.hasOwn(json, revivedKey) || Object.hasOwn(json, mapKey) || Object.hasOwn(json, setKey))
	)
}

/**
 * One walk of a served form into the file's tree (WrittenNode), each object read once: an object two forms share is
 * one node, which the file's sharing reads once (servedSharing). Records are walked in key order.
 */
class ServedWriter {
	/** Each object's node by the object, so a form two others hold is read once, as one node. */
	readonly #written = new Map<object, WrittenNode>()
	readonly #path: Array<string | number> = []
	/** Every text the walk met, once at each place it stands, which the file's table of texts is built over. */
	readonly texts: Array<string> = []

	/** A value's node: an object's read once (#written), any other value's by its served reading (#served). */
	#value(value: unknown): WrittenNode {
		if (typeof value !== "object" || value === null) {
			return this.#served(value)
		}
		const known = this.#written.get(value)
		if (known !== undefined) {
			return known
		}
		const node = this.#served(value)
		this.#written.set(value, node)
		return node
	}

	/**
	 * A value's node, by its served reading (servedOf): a JSON scalar as it is, and an object as #object reads it.
	 * No served reading is a bigint, undefined, a function or a symbol, so those cases hold none (never).
	 */
	#served(value: unknown): WrittenNode {
		const served = servedOf(value)
		switch (typeof served) {
			case "string":
				this.texts.push(served)
				return { kind: "text", text: served }
			case "number":
			case "boolean":
				return served
			case "object":
				return this.#object(served)
			case "bigint":
			case "undefined":
			case "function":
			case "symbol":
				return served
		}
	}

	#at<A>(segment: string | number, read: () => A): A {
		this.#path.push(segment)
		const out = read()
		this.#path.pop()
		return out
	}

	#object(served: ServedObject): WrittenNode {
		switch (served.kind) {
			case "tagged":
				return `~${served.tag}:${served.payload}`
			case "array":
				return this.#array(served.items)
			case "record":
				return this.record(served.record)
			case "map":
				return this.#map(served.map)
			case "set":
				return this.#set(served.set)
			case "unserved":
				return unserved(this.#path, served.what)
		}
	}

	/** An array's items. */
	#array(value: ReadonlyArray<unknown>): WrittenNode {
		const items: Array<WrittenNode> = []
		for (const [i, item] of value.entries()) {
			items.push(
				this.#at(i, () =>
					item === undefined ? unserved(this.#path, "an element") : this.#value(item)
				)
			)
		}
		return { kind: "array", items }
	}

	/**
	 * A Map's entries, each key a primitive: a record key reads back as a new object, which no lookup by another finds,
	 * so a Map keyed by one is no served value.
	 */
	#map(value: ReadonlyMap<unknown, unknown>): WrittenNode {
		const entries: Array<readonly [WrittenNode, WrittenNode]> = []
		for (const [k, v] of value) {
			entries.push(
				this.#at(entries.length, () => [
					typeof k === "object" && k !== null
						? unserved(this.#path, "a Map keyed by primitives")
						: this.#value(k),
					this.#value(v)
				])
			)
		}
		return { kind: "map", entries }
	}

	#set(value: ReadonlySet<unknown>): WrittenNode {
		const members: Array<WrittenNode> = []
		for (const v of value) {
			members.push(this.#at(members.length, () => this.#value(v)))
		}
		return { kind: "set", members }
	}

	/** A record's members in key order, a member that is undefined left out. */
	record(value: Readonly<Record<string, unknown>>): WrittenRecord {
		const members: Array<readonly [string, WrittenNode]> = []
		for (const key of Object.keys(value).toSorted(compareStrings)) {
			if (key.startsWith("~")) {
				unserved(this.#path, `a key not beginning with ~, not ${key}`)
			}
			const member = value[key]
			if (member !== undefined) {
				members.push([key, this.#at(key, () => this.#value(member))])
			}
		}
		return { kind: "record", members }
	}
}

/** An array of `items` as the file holds it: as it is, or, where some are revived, its revived form listing them. */
const arrayForm = (items: ReadonlyArray<Json>): Json => {
	const at: Array<number> = []
	for (const [i, item] of items.entries()) {
		if (isRevived(item)) {
			at.push(i)
		}
	}
	return at.length === 0 ? items : { [listKey]: items, [revivedKey]: at }
}

/** A record of `members`, in their order, and, where some are revived, the keys of those under `~`. */
const recordForm = (members: ReadonlyArray<readonly [string, Json]>): JsonRecord => {
	const out: Record<string, Json> = {}
	const keys: Array<string> = []
	for (const [key, member] of members) {
		out[key] = member
		if (isRevived(member)) {
			keys.push(key)
		}
	}
	if (keys.length > 0) {
		out[revivedKey] = keys
	}
	return out
}

/**
 * The served file's tree as its sharing reads it (core/share.ts): every array, record, Map and Set a reference may
 * stand in for, each node it holds a slot (an array's items, a Map's keys and values in order, a Set's members, a
 * record's members), its frame what besides them makes it the node it is; each node written once as JSON, an array or
 * a record listing the members its slots hold revived, a reference among them.
 */
const servedSharing = (texts: InternedTexts): SharingFormat<WrittenNode> => ({
	parts: (node): Parts<WrittenNode> | undefined => {
		if (typeof node !== "object") {
			return undefined
		}
		switch (node.kind) {
			case "text":
				return undefined
			case "array":
				return { frame: "[", slots: node.items }
			case "map":
				return { frame: "M", slots: node.entries.flat() }
			case "set":
				return { frame: "S", slots: node.members }
			case "record":
				return {
					frame: `{${JSON.stringify(node.members.map(([key]) => key))}`,
					slots: node.members.map(([, member]) => member)
				}
		}
	},
	leaf: (node) => {
		if (typeof node !== "object") {
			return node
		}
		if (node.kind !== "text") {
			return defect("a leaf of the served file's tree")
		}
		const form = texts.formOf(node.text)
		return typeof form === "string"
			? form.startsWith("~")
				? `~${form}`
				: form
			: `~${tags.text}:${form.use}`
	},
	rebuild: (node, slots) => {
		if (typeof node !== "object" || node.kind === "text") {
			return defect("a container of the served file's tree")
		}
		const slot = (at: number): Json => defined(slots[at], "a node's slot")
		switch (node.kind) {
			case "array":
				return arrayForm(slots)
			case "map":
				return { [mapKey]: node.entries.map((_, at) => [slot(2 * at), slot(2 * at + 1)]) }
			case "set":
				return { [setKey]: slots }
			case "record":
				return recordForm(node.members.map(([key], at) => [key, slot(at)] as const))
		}
	},
	reference: (_, at) => `~${tags.shared}:${at}`
})

/**
 * A roster's codes as the served file holds them (see the header): code c at position c, a live code its handle and a
 * hole `false`, which no handle is, so the list is the roster's code space and a hole is told from a handle by its JSON
 * type alone.
 */
export type RosterWire = ReadonlyArray<string | false>

/** The file's rosters: each roster's codes under its declared name. */
type RostersWire = { readonly [roster: string]: RosterWire }

/** A roster's codes in the served file's form (RosterWire). */
export const rosterWire = (codes: RosterCodes): RosterWire =>
	codes.map((slot) => (slot.kind === "live" ? slot.handle : false))

/** The codes a roster's served form (RosterWire) holds. */
export const rosterCodesOf = (wire: RosterWire): RosterCodes =>
	wire.map((slot): CodeSlot => (slot === false ? { kind: "hole" } : { kind: "live", handle: slot }))

/** The record the file's members are written as: a record, never a reference, since it stands once. */
const membersRecord = (json: Json): JsonRecord => {
	if (typeof json !== "object" || isList(json)) {
		defect("a served file's members written as one record")
	}
	return json
}

/**
 * A file of served values (see the header): a login's served file (ServedFile) and a loaded member's load file
 * (load/served.ts ServedLoad), each written and read by this one codec, under its own format.
 */
export type RosteredFile = "served" | "load"

/** A file's members beside its rosters' codes, which every file of served values holds (RosteredFile). */
export interface Rostered {
	readonly rosters: ReadonlyMap<HeldName, RosterCodes>
}

/**
 * The text of `file`, a file of the kind `kind` (see the header), ending in a newline; refused where a form holds no
 * served value. Its members are walked as one record, each repeated shape written once in its table (servedSharing),
 * and beside them its format, its rosters in their own form (rosterWire) and its table, which a load reads first and by
 * name (rosteredFile), so the record's `~` lists only the members a load walks to a revived value.
 */
export const rosteredText = (
	kind: RosteredFile,
	file: Rostered
): Result.Result<TextChunks, CompileError> =>
	Result.flatMap(
		catchRefusal(() => {
			const { rosters, ...members } = file
			const writer = new ServedWriter()
			const root = writer.record(members)
			const texts = internTexts(writer.texts)
			const written = shareRepeated([root], servedSharing(texts))
			const wire: RostersWire = Object.fromEntries(
				Array.from(rosters, ([roster, codes]) => [roster, rosterWire(codes)])
			)
			const [membersJson] = written.roots
			return {
				...membersRecord(defined(membersJson, "a file's members")),
				[formatKey]: formatOf[kind],
				[rostersKey]: wire,
				[sharedKey]: written.table.map((entry) => entry.node),
				[textsKey]: texts.table
			}
		}),
		writeArtifactJson
	)

/** The served file's text of `file` (rosteredText). */
export const servedText = (file: ServedFile): Result.Result<TextChunks, CompileError> =>
	rosteredText("served", file)

/**
 * The file's rosters as a load reads them, once (fileRosters): each roster's codes, which ServedFile holds, and its
 * live handles in code order, which every Roster the file names is rebuilt over, in the roster's order.
 */
interface FileRosters {
	readonly codes: ReadonlyMap<HeldName, RosterCodes>
	readonly handles: ReadonlyMap<HeldName, ReadonlyArray<string>>
}

/** Where a file read back is not the form `what` states (unread), which its reader refuses as its kind's. */
class Unread {
	readonly at: Path
	readonly what: string
	constructor(at: Path, what: string) {
		this.at = at
		this.what = what
	}
}

/**
 * A file read back that is not the form `what` states, which `grizzle generate` writes: refused at `at` inside the
 * file, its rosters, the table entry a form was read in, or none for a form read in its members, as the file's kind
 * (unreadAs). A function declaration, so that control flow knows a call never returns.
 */
function unread(at: Path, what: string): never {
	throw new Unread(at, what)
}

/** `read`'s value, a form it reads that is not what it states refused as a MalformedArtifact of the file `kind`. */
const unreadAs = <A>(kind: RosteredFile, read: () => A): A => {
	try {
		return read()
	} catch (cause) {
		if (cause instanceof Unread) {
			throw new Refusal(malformedArtifact(kind, cause.at, cause.what))
		}
		throw cause
	}
}

/** A RosterWire's slot: a live code's handle, or a hole. */
const isRosterSlot = (slot: unknown): slot is string | false =>
	typeof slot === "string" || slot === false

/**
 * The file's rosters (RostersWire) read once, each name trusted as the compile wrote it, refused where `wire` is no
 * record of rosters' codes: a roster's live handles are its codes' handles, none for an empty roster, the empty domain
 * a declaration of no handle is, as the compile wrote it.
 */
const fileRosters = (wire: unknown): FileRosters => {
	if (!isPlainRecord(wire)) {
		return unread([rostersKey], "the file's rosters, each roster's codes under its declared name")
	}
	const codes = new Map<HeldName, RosterCodes>()
	const handles = new Map<HeldName, ReadonlyArray<string>>()
	for (const [roster, slots] of Object.entries(wire)) {
		if (!isList(slots) || !slots.every(isRosterSlot)) {
			return unread([rostersKey, roster], "a roster's codes, each a handle or a hole (false)")
		}
		const name = trusted<HeldName>(roster)
		const live = slots.filter((slot) => slot !== false)
		codes.set(name, rosterCodesOf(slots))
		handles.set(name, live)
	}
	return { codes, handles }
}

/** The tag a roster is served under, by its order: the tag of its canonical form (ir/scalar.ts Roster). */
const rosterTag = {
	ordered: tags.roster,
	unordered: tags.unorderedRoster,
	zones: tags.zoneRoster
} as const satisfies {
	readonly [O in RosterOrder]: ServedTag
}

/**
 * A roster of `order` by its canonical payload, its declared name and its handles' digest, each trusted as the compile
 * wrote it, over its live handles the file's rosters hold, which the roster holds in its order (ir/scalar.ts
 * handlesInOrder); refused, read `within`, where the file holds no codes of it.
 */
const rosterOf = (
	handles: ReadonlyMap<HeldName, ReadonlyArray<string>>,
	order: RosterOrder,
	payload: string,
	within: Path
): Roster => {
	const at = payload.lastIndexOf(":")
	const name = trusted<HeldName>(payload.slice(0, at))
	const live = handles.get(name)
	if (live === undefined) {
		return unread(within, `a roster the file's rosters hold the codes of, not ${payload}`)
	}
	return new Roster(name, order, live, trusted<RosterDigest>(payload.slice(at + 1)))
}

/**
 * One walk of a served file's JSON form back into its forms (see the header): only the paths its records and arrays
 * list to revived values, each value beside them the file's own, read as it is; each shared node read from `shared`,
 * every reference to one entry the same object, and its rosters over the live handles the file holds for them. A form
 * on those paths the writer never writes is refused (unread) at `within`, the table entry or the members it is read in:
 * a tag no reader revives, a payload no value of its tag is, a reference to no entry read before it, a Map entry that
 * is no pair.
 */
class ServedReader {
	readonly #shared: ReadonlyArray<unknown>
	readonly #handles: ReadonlyMap<HeldName, ReadonlyArray<string>>
	readonly #texts: TextsTable

	constructor(
		shared: ReadonlyArray<unknown>,
		handles: ReadonlyMap<HeldName, ReadonlyArray<string>>,
		texts: TextsTable
	) {
		this.#shared = shared
		this.#handles = handles
		this.#texts = texts
	}

	value(json: unknown, within: Path): unknown {
		if (typeof json === "string") {
			return json.startsWith("~") ? this.#tagged(json, within) : json
		}
		if (typeof json !== "object" || json === null || isList(json)) {
			return json
		}
		if (!isPlainRecord(json)) {
			return unread(within, "a record of the file's JSON form")
		}
		const record = json
		const entries = ownMember(record, mapKey)
		if (isList(entries)) {
			const map = new Map<unknown, unknown>()
			for (const entry of entries) {
				if (!isList(entry) || entry.length !== 2) {
					return unread(within, "a Map's entry, a pair of its key and its value")
				}
				map.set(this.value(entry[0], within), this.value(entry[1], within))
			}
			return map
		}
		const members = ownMember(record, setKey)
		if (isList(members)) {
			return new Set(members.map((member) => this.value(member, within)))
		}
		const at = ownMember(record, revivedKey)
		if (at === undefined) {
			return json
		}
		if (!isList(at)) {
			return unread(within, "the list of a record's or an array's revived members (~)")
		}
		const items = ownMember(record, listKey)
		if (isList(items)) {
			const out = [...items]
			for (const i of at) {
				if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= items.length) {
					return unread(within, `an index of an array's revived item, one of ${items.length}`)
				}
				out[i] = this.value(items[i], within)
			}
			return out
		}
		const out: Record<string, unknown> = {}
		for (const key of Object.keys(record)) {
			if (key !== revivedKey) {
				out[key] = record[key]
			}
		}
		for (const key of at) {
			if (typeof key !== "string" || key === revivedKey || !Object.hasOwn(record, key)) {
				return unread(within, "the name of a revived member the record holds")
			}
			out[key] = this.value(record[key], within)
		}
		return out
	}

	#tagged(text: string, within: Path): unknown {
		if (text.startsWith("~~")) {
			return text.slice(1)
		}
		const colon = text.indexOf(":")
		const tag = text.slice(1, colon)
		if (colon < 0 || !isServedTag(tag)) {
			return unread(within, `a revived value under a tag the writer writes, not ${text}`)
		}
		return this.#revive(tag, text.slice(colon + 1), within)
	}

	/**
	 * The value a served scalar of `tag` and `payload` revives to, the one form the writer wrote under that tag; refused,
	 * read `within`, where `payload` is no value of `tag`.
	 */
	#revive(tag: ServedTag, payload: string, within: Path): unknown {
		switch (tag) {
			case tags.bigint:
				return isCanonicalInteger(payload)
					? BigInt(payload)
					: unread(within, `a bigint's digits, not ~${tag}:${payload}`)
			case tags.float:
				return (
					floatSpecialOf(payload) ??
					unread(within, `a float named by a word, not ~${tag}:${payload}`)
				)
			case tags.shared:
				return (
					(String(Number(payload)) === payload ? this.#shared[Number(payload)] : undefined) ??
					unread(
						within,
						`a reference to an entry of the file's table read before it, one of ${this.#shared.length}, not ~${tag}:${payload}`
					)
				)
			case tags.text: {
				const built = builtText(this.#texts, payload)
				return typeof built === "string"
					? built
					: unread(within, `${built.what}, not ~${tag}:${payload}`)
			}
			case tags.roster:
				return rosterOf(this.#handles, "ordered", payload, within)
			case tags.unorderedRoster:
				return rosterOf(this.#handles, "unordered", payload, within)
			case tags.zoneRoster:
				return rosterOf(this.#handles, "zones", payload, within)
			case tags.rangeOp: {
				const at = payload.lastIndexOf(":")
				return (
					rangeOpNamed(payload.slice(0, at), payload.slice(at + 1)) ??
					unread(within, `a range overload's code and carrier, not ~${tag}:${payload}`)
				)
			}
			case tags.decimal:
				return revivedOf(Numeric.fromCanonical(payload), within, `~${tag}:${payload}`)
			case tags.money:
				return revivedOf(Money.fromCanonical(payload), within, `~${tag}:${payload}`)
			case tags.vector:
				return revivedOf(Vector.fromCanonical(payload), within, `~${tag}:${payload}`)
			case tags.numericText:
				return (
					DecimalText.parse(payload) ?? unread(within, `a decimal text, not ~${tag}:${payload}`)
				)
			case tags.moneyText:
				return MoneyText.parse(payload) ?? unread(within, `a money text, not ~${tag}:${payload}`)
			case tags.vectorText:
				return VectorText.parse(payload) ?? unread(within, `a vector text, not ~${tag}:${payload}`)
		}
	}
}

/** A record's own member `key`, none where the record holds it under no own key: a key from the file is read so. */
const ownMember = (record: Readonly<Record<string, unknown>>, key: string): unknown =>
	Object.hasOwn(record, key) ? record[key] : undefined

/** The value a served payload's reviver restores, refused, read `within`, where `text` is no value's one text. */
const revivedOf = <A, E>(result: Result.Result<A, E>, within: Path, text: string): A =>
	result.ok ? result.value : unread(within, `the one text of a value, not ${text}`)

/**
 * The served file a file's JSON value holds (what an import of the file, or JSON.parse of its text, yields),
 * trusted as the file `grizzle generate` wrote and `grizzle check` holds equal to the compile: its rosters first, read
 * once (fileRosters), then its table, each entry over those before it, then its members, each walked only along the
 * paths it lists to revived values, every other value the JSON value's own. A value whose frame or revived forms are
 * none the writer writes is refused as MalformedArtifact, never read in part: one that is no record, records another
 * format than this grizzle's or none (core/format-version.ts formatOf), holds no table (`shared`, a list) or no
 * rosters' codes, or a form on a path to a revived value that ServedReader refuses. The members' forms beside them are the file's own, trusted.
 *
 * The trust is sound because a served file is grizzle's own artifact: `grizzle generate` writes it from the compile,
 * and `grizzle check` holds it byte for byte equal to the compile of the committed snapshot, under the format key this
 * grizzle writes and reads (core/format-version.ts formatOf), so a file of this grizzle's format holds the members its
 * writer wrote, of the forms ServedFile states. Outside input enters at the frame this decodes, never past it: the
 * record, its format, its table of shared shapes, its rosters' codes and the reviver's tags on every path to a revived
 * value, each refused here where an edited, truncated or foreign file breaks it. The format key is the proof the rest
 * needs: a file of another format, or of none, is refused before any member is read, and the module that loads the file
 * types it `unknown` (the served module's loader declaration), so no program takes a member's type from the file.
 */
export const servedFile = (json: unknown): Result.Result<ServedFile, CompileError> =>
	Result.flatMap(rosteredFile("served", json), (read) =>
		catchRefusal(() =>
			unreadAs("served", () => {
				fileRoles(read["roles"])
				return trusted<ServedFile>(read)
			})
		)
	)

/**
 * The members of a file of the kind `kind` (RosteredFile) a file's JSON value holds, with its rosters' codes, trusted
 * as the file `grizzle generate` wrote (servedFile, whose frame every such file shares): refused as MalformedArtifact of
 * its kind where its frame or revived forms are none the writer writes, never read in part.
 */
export const rosteredFile = (
	kind: RosteredFile,
	json: unknown
): Result.Result<Readonly<Record<string, unknown>> & Rostered, CompileError> => {
	const formatted = formattedValue(kind, json)
	if (!formatted.ok) {
		return formatted
	}
	const {
		[formatKey]: _format,
		[sharedKey]: shared,
		[rostersKey]: rosters,
		[textsKey]: textsJson,
		...members
	} = formatted.value
	if (!isList(shared)) {
		return Result.err(
			malformedArtifact(
				kind,
				[sharedKey],
				"the file's table of shared shapes, a list, which grizzle generate writes in every such file: run grizzle generate"
			)
		)
	}
	const texts = textsTable(textsJson)
	if ("what" in texts) {
		return Result.err(
			malformedArtifact(
				kind,
				texts.entry === "use" ? [textsKey] : [textsKey, texts.entry],
				`${texts.what}, which grizzle generate writes in every such file: run grizzle generate`
			)
		)
	}
	return catchRefusal(() =>
		unreadAs(kind, () => {
			const { codes, handles } = fileRosters(rosters)
			const table: Array<unknown> = []
			const reader = new ServedReader(table, handles, texts)
			for (const [at, entry] of shared.entries()) {
				table.push(reader.value(entry, [sharedKey, at]))
			}
			const read = reader.value(members, [])
			if (!isPlainRecord(read)) {
				return unread([], "a file's members, a record")
			}
			return { ...read, rosters: codes }
		})
	)
}

/**
 * The file's roles read at its frame (ServedFile `roles`): a list of one role at least, each a record under a name no
 * other holds, as a login declares them; refused at `roles` otherwise, so no load reads a login of no role or two
 * roles of one name.
 */
const fileRoles = (roles: unknown): void => {
	const names = new Set<string>()
	if (!isList(roles) || roles.length === 0) {
		return unread(["roles"], "the login's roles, one at least")
	}
	for (const [at, role] of roles.entries()) {
		const name = isPlainRecord(role) ? role["name"] : undefined
		if (typeof name !== "string" || names.has(name)) {
			return unread(["roles", at], "a role under a name no other role of the login holds")
		}
		names.add(name)
	}
}
