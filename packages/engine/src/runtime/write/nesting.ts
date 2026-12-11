/**
 * A nested write as binding runs it, from its data (`NestingData`): each fact split along its families, each level's own
 * fields admitted, the whole nesting filled in one walk by the write's filler (runtime/write/fill.ts), and its rows cut
 * into each relation its family statements write, every relation's rows one set across the stratum's nested writes.
 */
import { sameOrder } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined, invariant } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import { slotPlace } from "#compiler/codec/fault.ts"
import {
	positionalColumns,
	type RelationNormalizer,
	relationNormalizer,
	type RowRefusal
} from "#compiler/codec/recordset.ts"
import { carrierSpecOf, paramOfText } from "#compiler/codec/scalar.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { EncodingFailure } from "#compiler/core/errors.ts"
import type { ColumnIdent, StoredRelationName } from "#compiler/core/ids.ts"
import {
	compareTextsIds,
	type FactTally,
	type TextsId,
	TextsMap,
	textsId
} from "#compiler/core/text.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { FillAt } from "#compiler/ir/fill.ts"
import { type ColumnKey, fieldColumnKey } from "#compiler/ir/law.ts"
import { type FactsBound, factsBoundAt, type MessageBound } from "#compiler/ir/products.ts"
import type { Heading, HeadingColumn } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	type AdditionSplitter,
	additionSplitter,
	type LevelRead,
	levelOrder,
	type NestedReading,
	type NestedShape,
	type NestingLevels,
	type SplitFamily
} from "#compiler/runtime/write/addition.ts"
import {
	type Cells,
	type ColumnIndex,
	type Columns,
	emptyCells,
	type Texts,
	textAt
} from "#compiler/runtime/write/cells.ts"
import { keptReadings } from "#compiler/runtime/write/decoded.ts"
import type { MemberKey } from "#compiler/runtime/write/draw.ts"
import {
	type FilledNode,
	type Filler,
	filledEach,
	fillRefusal,
	type HostNode,
	type StatementFills
} from "#compiler/runtime/write/fill.ts"
import type { Fact } from "#compiler/runtime/write/rows.ts"
import type { Transport } from "#compiler/runtime/write/transport.ts"
import type { DigestBook } from "#compiler/scalar/values/bytes.ts"
import type { CarrierSpec } from "#compiler/scalar/values/identity.ts"

/** A row layout's column as binding reads it (`RowColumn`): its key, its type, and what it is, a field by its name or a law
 * column by its identifier. A RowColumn is one. */
export interface LaidColumn {
	readonly key: ColumnKey
	readonly type: ScalarType
	readonly column:
		| { readonly kind: "field"; readonly field: { readonly name: string } }
		| { readonly kind: "law"; readonly column: ColumnIdent }
}

/** A row layout as binding reads it (`RowLayout`): its relation, its key's columns and its others'. A RowLayout is one. */
export interface LaidLayout {
	readonly relation: StoredRelationName
	readonly key: NonEmptyReadonlyArray<LaidColumn>
	readonly columns: ReadonlyArray<LaidColumn>
}

/** A relation whose rows a nesting's family statements write, as a binding holds it (`NestedLayout`): its row layout as
 * binding reads it, the columns its counted families fill after the walk, and where its rows stand in the walk. */
export interface NestedLayoutData {
	readonly layout: LaidLayout
	readonly pending: ReadonlySet<ColumnKey>
	readonly position: FillAt
}

/** A sequence a nesting reaches (`Reached`), the level of its members: what its facts split along, with the heading
 * each member's own fields are admitted by. */
interface NestedSequence extends SplitFamily {
	readonly heading: Heading
}

/**
 * A nested write as a binding holds it (`Nesting`), every family by id and every relation by name: its relation and its
 * primary key's fields, where its own rows stand, the heading its facts' own fields are admitted by, each sequence it
 * reaches with its members' heading, where the walk starts, the layout of each relation its family statements write,
 * and the fields its own row writes. A fact's levels are its own and then each sequence's, so a level of a nesting is
 * its fact's or exactly one sequence's members, wherever its own rows stand: the insert's own rows or a tree's roots.
 */
export interface NestingData {
	readonly relation: StoredRelationName
	readonly primary: NonEmptyReadonlyArray<HeadingColumn>
	readonly root:
		| { readonly kind: "plain" | "counted" }
		| { readonly kind: "tree"; readonly family: { readonly id: FamilyName } }
	readonly own: Heading
	/** Every sequence the nesting reaches, each once, since a relation is a member of at most one. */
	readonly sequences: ReadonlyArray<NestedSequence>
	readonly start: FillAt
	readonly layouts: ReadonlyMap<StoredRelationName, NestedLayoutData>
	readonly top: Heading
	/** The columns of its own rows its family statement fills, which its walk leaves to it: its stamps' and every
	 * generated field over one (write/family/nesting.ts Nesting `pending`). */
	readonly pending: ReadonlySet<ColumnKey>
}

/** What a nested write's walk fills its rows by when it binds: the write's filler (fill.ts filler), the installation's
 * codes, which every level's own fields are admitted by, and the write's column index (cells.ts ColumnIndex), which its
 * filler lays its rows out by. */
export interface NestedWalk {
	readonly fill: Filler
	readonly codes: Codebook
	readonly columns: ColumnIndex
}

/**
 * A row one nested write fills, of a relation its family statements write: its walk's cells (cells.ts Cells), which hold
 * every column of its row layout but those its counted families fill afterwards (`NestedLayout` pending), the row as
 * the walk filled it, never copied, and the texts the write holds of them (cells.ts Texts), every such column's, which
 * the host's same-key checks read at their columns' positions as they read its values (normalize.ts rowReading); and
 * its identity, the canonical texts of every column the walk filled (scalar/values/identity.ts canonicalText), its
 * key's first, so two rows are one exactly when each such column is. The identity is those texts themselves, never one
 * text joined from them: its size is its row's arity, whatever its texts' lengths. Its cells are the same texts but a
 * bytes column's, which travels as its value: each value's text is the one its admission worked out, or, a value the
 * walk drew, worked out once where the row is made (`nestedRowOf`); and its key's texts keyed once there (core/text.ts
 * textsId), the key its relation's rows are a set by, in the write's nested set and in its inserted rows (bind.ts).
 */
export interface NestedRow {
	readonly identity: ReadonlyArray<string>
	/** Its key's texts, as its cells begin. */
	readonly key: MemberKey
	/** Its key's texts keyed (core/text.ts TextsId): the one key its relation's rows are a set by. */
	readonly keyed: TextsId
	readonly values: Cells
	readonly texts: Texts
	/** Its cells, key first, as its family statements send it, each column's admitted host value in its layout's order. */
	readonly cells: Cells
}

/**
 * One element of a nested fact's signature: a canonical text of its own row, the insert's own statement's to write, the
 * name of a relation whose rows it nests, or a row it nests, the one its relation's set holds at its key where their
 * identities agree (`AtKey` held), so two facts nest one row where they hold one element and, at a key in conflict,
 * where the rows' identities agree (`sameSignature`).
 */
type Signed = string | NestedRow

/**
 * Whether two signatures are one fact's: element for element, each text the same, and each row the same row or one of
 * the same identity, which a row held at a key in conflict is no other's.
 */
const sameSignature = (a: ReadonlyArray<Signed>, b: ReadonlyArray<Signed>): boolean =>
	a.length === b.length &&
	a.every((x, i) => {
		const y = b[i]
		return (
			x === y ||
			(typeof x !== "string" &&
				y !== undefined &&
				typeof y !== "string" &&
				sameOrder(x.identity, y.identity))
		)
	})

/**
 * What a nested set holds at one key: the identity first met there, the value it came with, and whether a value of
 * another identity has come since, the key's conflict. A later value is compared with the first alone: a key in
 * conflict refuses the write, whatever its other identities are, so the set keeps none of them.
 */
class AtKey<I, V> {
	readonly identity: I
	readonly first: V
	#conflicted = false
	constructor(identity: I, first: V) {
		this.identity = identity
		this.first = first
	}

	/** Whether a value of another identity than the first's came to the key. */
	get conflicted(): boolean {
		return this.#conflicted
	}

	/** The value the key holds of `identity`, `same` its identities' equality: its first, where `identity` is the first's;
	 * `value` itself otherwise, the key in conflict from then on. */
	held(identity: I, value: V, same: (a: I, b: I) => boolean): V {
		if (same(identity, this.identity)) {
			return this.first
		}
		this.#conflicted = true
		return value
	}
}

/**
 * One stratum's nested writes as sets (rule 0), across its every nested input: each insert's facts by
 * their relation and their key's texts keyed (core/text.ts TextsId), each key holding the signature of its first fact
 * with that fact's host values; and each reached member relation's rows by their key's texts keyed (NestedRow keyed),
 * each key holding its first row. A fact's signature is its own row's texts when the insert's own statement writes it,
 * then, for each relation it nests rows of, the relation's name and those rows, each the set's one at its key where
 * their identities agree: a tuple as long as its rows are many, never their texts joined. A fact or a row stated twice,
 * in one array, across arrays or across inserts, is one. A second signature or identity at one key is a key conflict,
 * which `nestedConflict` names once every input is in, so the refusal depends on the set alone, never on the order its
 * facts came in. Each relation's rows keep the order they are inserted in: each owner's members in slot order, a
 * tree's nodes in pre-order.
 */
export interface NestedSet {
	readonly tops: Map<StoredRelationName, TextsMap<AtKey<ReadonlyArray<Signed>, Fact>>>
	readonly rows: Map<StoredRelationName, TextsMap<AtKey<ReadonlyArray<string>, NestedRow>>>
}

/** A stratum's nested writes before any fact: no fact and no row. */
export const nestedSet = (): NestedSet => ({ tops: new Map(), rows: new Map() })

/**
 * One fact of a nested member as its walk left it (`walkedRoots`), before its stratum's nested set holds it
 * (`heldRoots`): its own row's fact, the texts of its key keyed, the texts that begin its signature (its own row's, where
 * the insert's own statement writes it; none for a tree's), and each relation it nests rows of with those rows, in the
 * order the walk cut them.
 */
export interface WalkedRoot {
	readonly fact: Fact
	readonly key: TextsId
	readonly top: ReadonlyArray<string>
	readonly reached: ReadonlyArray<readonly [StoredRelationName, ReadonlyArray<NestedRow>]>
}

/**
 * A nested member's walk (`walkedRoots`): its facts walked (`roots`), and the readings they were walked from, each a
 * fact's levels as its one read read them (addition.ts NestedReading), with the count field each family's members stand
 * at in their owner's fact (`counts`): what the facts were, as their read admitted them (normalize.ts admittedSnapshot).
 */
export interface Walked {
	readonly roots: ReadonlyArray<WalkedRoot>
	readonly readings: ReadonlyArray<NestedReading<Level>>
	readonly counts: ReadonlyMap<FamilyName, string>
}

/**
 * The facts of a nested member `member` walked, by the nesting's levels' normalizers for that member, each walked
 * leaving `left`, the nesting's statement fills (`statementFills`), to its family statement (WalkedRoot), each counted
 * with every row it nests among the facts the call states (`stated`). Every fact is read, split along its sequences and
 * its levels read (`nestedReader`), or, where `facts` is an array decode admitted, its levels read under equal headings,
 * taken as decode read it at these levels re-keyed by decode's families (runtime/write/decoded.ts keptReadings), then
 * its levels measured and admitted, before any is filled, then each is filled and cut into whole rows, the first fact a
 * fill refuses refusing the write (fill.ts filledEach). A level's row whose binary arrays no Bind message of
 * `transport` carries alone, with the row's placeholders, is refused as its MessageBound before any of its bytes is
 * read, since the statement that sends the row carries it whole. A walk reads no set: what it gives is a function of
 * the member's facts alone, so a call's walks are the walks of its parts', one after another.
 */
export const walkedRoots = (
	nesting: NestingData,
	left: StatementFills,
	walk: NestedWalk,
	member: string,
	facts: Iterable<unknown>,
	book: DigestBook,
	transport: Transport,
	stated: FactTally
): Result.Result<Walked, EncodingFailure | MessageBound | FactsBound> => {
	const levelOf = (relation: StoredRelationName, level: ReadLevel): Level => {
		const columns = walk.columns(relation)
		return {
			normalize: level.normalize,
			fields: level.normalize.fields.map((name) => ({
				name,
				at: columns.at(fieldColumnKey({ name }))
			}))
		}
	}
	const readLevels = nestingLevels(nesting, member, walk.codes)
	const relationOf = new Map(nesting.sequences.map((f) => [f.id, f.member] as const))
	const normalizers: NestingLevels<Level> = {
		own: levelOf(nesting.relation, readLevels.own),
		members: new Map(
			[...readLevels.members].map(
				([id, level]) =>
					[id, levelOf(defined(relationOf.get(id), "a sequence's member relation"), level)] as const
			)
		)
	}
	/** Every level's refusal is placed at the member slot, which each level's normalizer names alike. */
	const place = normalizers.own.normalize.place
	const shapes = new Map<StoredRelationName, RowShape>()
	/** The shape of a reached relation's rows, each relation's made once for the write. */
	const shapeOf = (reached: StoredRelationName): RowShape => {
		const known = shapes.get(reached)
		if (known !== undefined) {
			return known
		}
		const layout = nesting.layouts.get(reached)
		if (layout === undefined) {
			defect(`the row layout of ${reached}, a relation the nesting reaches`)
		}
		const made = rowShape(walk.codes, walk.columns(reached), layout)
		shapes.set(reached, made)
		return made
	}
	const relation = nesting.relation
	const own = walk.columns(relation)
	/** A field of the insert's own row as its facts are read: its name, its position among its relation's columns and its
	 * carrier's spec. */
	const shapedField = (c: HeadingColumn) => ({
		name: c.name,
		at: own.at(fieldColumnKey(c)),
		spec: carrierSpecOf(c.type, walk.codes)
	})
	const keyColumns = nesting.primary.map(shapedField)
	const top = nesting.top.map(shapedField)
	const write = { member, book, transport }
	/** The host nodes of `items` at `levels`, each read into its reading by `readingOf`, then measured and admitted, one
	 * after another, or the first refusal of either. */
	/** The readings the walk is made of, each as `hostsOf` reads it, in the order of the facts. */
	const readings: Array<NestedReading<Level>> = []
	const hostsOf = <A>(
		levels: NestingLevels<Level>,
		items: Iterable<A>,
		readingOf: (item: A) => Result.Result<NestedReading<Level>, EncodingFailure>
	): Result.Result<ReadonlyArray<HostNode>, EncodingFailure | MessageBound> => {
		const built: Array<HostNode> = []
		for (const item of items) {
			const reading = readingOf(item)
			if (!reading.ok) {
				return reading
			}
			readings.push(reading.value)
			const host = hostNodes(levels, reading.value, write)
			if (!host.ok) {
				return host
			}
			built.push(host.value)
		}
		return Result.ok(built)
	}
	const kept = keptReadings(facts, normalizers)
	const read = nestedReader(relation, normalizers, additionSplitter(nesting.sequences))
	const taken =
		kept === undefined
			? hostsOf(normalizers, facts, (fact) => Result.mapError(read(fact), place))
			: hostsOf(kept.levels, kept.readings, (reading) => readingAgain(kept.levels, reading))
	if (!taken.ok) {
		return taken
	}
	const hosts = taken.value
	const filled = filledEach(hosts, (host) =>
		Result.mapError(walk.fill(host, nesting.start, left), (stop) =>
			fillRefusal(stop, slotPlace(member))
		)
	)
	if (!filled.ok) {
		return filled
	}
	const roots: Array<WalkedRoot> = []
	for (const root of filled.value) {
		if (!stated.add(1)) {
			return Result.err(factsBoundAt(stated.count))
		}
		const fact = Object.freeze(
			Object.fromEntries(top.map((c) => [c.name, root.values[c.at]] as const))
		)
		const textOf = (c: { readonly at: number; readonly spec: CarrierSpec }): string =>
			textAt(root.values, root.texts, c.at, c.spec)
		const reached = [...rowsOf(nesting, shapeOf, root)]
		for (const [, list] of reached) {
			if (!stated.add(list.length)) {
				return Result.err(factsBoundAt(stated.count))
			}
		}
		roots.push({
			fact,
			key: textsId(keyColumns.map((c) => paramOfText(c.spec, textOf(c)))),
			top: nesting.root.kind === "plain" ? top.map(textOf) : [],
			reached
		})
	}
	return Result.ok({
		roots,
		readings,
		counts: new Map(nesting.sequences.map((f) => [f.id, f.count] as const))
	})
}

/**
 * The walked facts `roots` of a nesting added into `into`, its stratum's nested set, in their order: each reached
 * relation's rows each the set's one at its key where its identity agrees, and the fact at its key with its signature.
 * The facts the set holds anew, each insert's own relation's when it is no tree's, for its slot's own normalization: a
 * fact `into` holds already, at its key with every row it nests, adds nothing. Adding a call's walks one after another
 * holds what adding them all at once holds, in the same order.
 */
export const heldRoots = (
	nesting: NestingData,
	roots: ReadonlyArray<WalkedRoot>,
	into: NestedSet
): ReadonlyArray<Fact> => {
	const tops: Array<Fact> = []
	const byKey = into.tops.getOrInsertComputed(
		nesting.relation,
		() => new TextsMap<AtKey<ReadonlyArray<Signed>, Fact>>()
	)
	for (const root of roots) {
		const signature: Array<Signed> = [...root.top]
		for (const [reached, list] of root.reached) {
			const known =
				into.rows.get(reached) ?? new TextsMap<AtKey<ReadonlyArray<string>, NestedRow>>()
			into.rows.set(reached, known)
			signature.push(reached)
			for (const row of list) {
				const at = known.get(row.keyed)
				const held = at === undefined ? row : at.held(row.identity, row, sameOrder)
				if (at === undefined) {
					known.set(row.keyed, new AtKey(row.identity, row))
				}
				signature.push(held)
			}
		}
		const at = byKey.get(root.key)
		if (at === undefined) {
			byKey.set(root.key, new AtKey<ReadonlyArray<Signed>, Fact>(signature, root.fact))
		} else if (at.held(signature, root.fact, sameSignature) !== root.fact) {
			continue
		}
		if (nesting.root.kind === "plain") {
			tops.push(root.fact)
		}
	}
	return tops
}

/**
 * The columns of each relation a nesting's walk meets that its family statement fills (fill.ts StatementFills): its own
 * rows' (NestingData `pending`), beside those its counted families fill where its own rows are a counted family's
 * members, and each reached member relation's (NestedLayoutData `pending`). A function of the nesting alone, made once
 * where its input is prepared (normalize.ts bindGroup), so every walk of the write fills by the one value.
 */
export const statementFills = (nesting: NestingData): StatementFills => {
	const own = nesting.layouts.get(nesting.relation)?.pending ?? new Set<ColumnKey>()
	return new Map<StoredRelationName, { readonly pending: ReadonlySet<ColumnKey> }>([
		...nesting.layouts,
		[nesting.relation, { pending: new Set([...own, ...nesting.pending]) }]
	])
}

/** Text order by code point. */
const byCodePoint = <K extends string, A>(
	entries: Iterable<readonly [K, A]>
): ReadonlyArray<readonly [K, A]> => [...entries].toSorted(([a], [b]) => compareCodePoints(a, b))

/** The first value, in its key's order (core/text.ts compareTextsIds, the canonical order of key texts), of the keys in
 * conflict. */
const firstConflicting = <V>(byKey: TextsMap<AtKey<unknown, V>>): V | undefined => {
	let first: { readonly key: TextsId; readonly value: V } | undefined
	for (const [key, at] of byKey) {
		if (at.conflicted && (first === undefined || compareTextsIds(key, first.key) < 0)) {
			first = { key, value: at.first }
		}
	}
	return first?.value
}

/**
 * The first key conflict of a stratum's nested set: an insert's relation's key at which two facts nest different rows,
 * then a member relation's key holding two rows; relations in code point order and keys in their texts' order, the
 * canonical order of key texts (core/text.ts TextsId), so the conflict named is the set's, whatever order its facts
 * came in. It names one of the two, its fact or its row, which
 * agree at the key.
 */
export const nestedConflict = (
	set: NestedSet
):
	| { readonly kind: "fact"; readonly relation: StoredRelationName; readonly fact: Fact }
	| { readonly kind: "row"; readonly relation: StoredRelationName; readonly row: NestedRow }
	| undefined => {
	for (const [relation, byKey] of byCodePoint(set.tops)) {
		const fact = firstConflicting(byKey)
		if (fact !== undefined) {
			return { kind: "fact", relation, fact }
		}
	}
	for (const [relation, byKey] of byCodePoint(set.rows)) {
		const row = firstConflicting(byKey)
		if (row !== undefined) {
			return { kind: "row", relation, row }
		}
	}
	return undefined
}

/** A nested set with no conflict as its rows: each member relation's, one at each key, in the order they are
 * inserted. */
export const nestedRowsOf = (
	set: NestedSet
): ReadonlyMap<StoredRelationName, ReadonlyArray<NestedRow>> =>
	new Map(
		[...set.rows].map(([relation, byKey]) => {
			const rows: Array<NestedRow> = []
			for (const at of byKey.values()) {
				invariant(!at.conflicted, "a nested set with no conflict holds one row at each key")
				rows.push(at.first)
			}
			return [relation, rows] as const
		})
	)

/**
 * A level of a nesting as its facts are admitted: its normalizer, and each field of its heading with its position among
 * its relation's columns, resolved once for the write, in the order an admitted fact's identity holds their texts
 * (codec/recordset.ts RelationNormalizer fields), which a level's admitted fact is laid out by as cells and texts.
 */
export interface Level {
	readonly normalize: RelationNormalizer
	readonly fields: ReadonlyArray<{ readonly name: string; readonly at: number }>
}

/** A level of a nesting as its facts are read: the normalizer it reads them by (`nestingLevels`). */
interface ReadLevel {
	readonly normalize: RelationNormalizer
}

/**
 * Each level of `nesting` with the normalizer it reads its facts by, under `codes`, each refusal placed at the nested
 * input's member slot `member` (`levelNormalizer`): its own facts' and each sequence's members', by the family the
 * sequence is. A nested write reads its facts by them (`nestedRows`).
 */
const nestingLevels = (
	nesting: NestingData,
	member: string,
	codes: Codebook
): NestingLevels<ReadLevel> => ({
	own: { normalize: levelNormalizer(nesting.relation, nesting.own, member, codes) },
	members: new Map(
		nesting.sequences.map(
			(f) => [f.id, { normalize: levelNormalizer(f.member, f.heading, member, codes) }] as const
		)
	)
})

/**
 * The normalizer of a nesting's level, `relation`'s facts admitted by `heading` under `codes`, each refusal placed at
 * the nested input's member slot `member`: the one a nested write reads each level of its facts by, and a decoded
 * relation's level its rows (program/decode.ts).
 */
export const levelNormalizer = (
	relation: StoredRelationName,
	heading: Heading,
	member: string,
	codes: Codebook
): RelationNormalizer =>
	relationNormalizer({
		relation,
		columns: positionalColumns(heading),
		slot: { kind: "slot", name: member },
		codes
	})

/**
 * The reader of `relation`'s nested facts over `levels`, each with the normalizer it reads its facts by, the one a
 * nested write reads its facts by and a decoded relation its rows (program/decode.ts): each fact split along its
 * sequences by `split`, then every level of it read by its level's normalizer, members before their owners
 * (`levelOrder`), into a reading (`NestedReading`), or the refusal of the first that does not read, unplaced, a fact
 * that does not split refused at its shape. Nothing is measured or admitted: the write measures each level, then admits
 * it (`hostNodes`).
 */
export const nestedReader =
	<L extends { readonly normalize: RelationNormalizer }>(
		relation: StoredRelationName,
		levels: NestingLevels<L>,
		split: AdditionSplitter
	) =>
	(fact: unknown): Result.Result<NestedReading<L>, RowRefusal> => {
		const addition = split(relation, fact)
		if (!addition.ok) {
			return Result.err({ fault: addition.error.fault, field: undefined })
		}
		const { shape, facts } = addition.value
		const order = levelOrder(levels, shape)
		const reads: Array<LevelRead<L>> = []
		for (let i = order.length - 1; i >= 0; i -= 1) {
			const { node, level } = defined(order[i], "a nested addition met in pre-order")
			const read = level.normalize.readRow(
				defined(facts[node.slot], "a node's own fields at its slot")
			)
			if (!read.ok) {
				return read
			}
			reads.push({ level, read: read.value })
		}
		return Result.ok({ shape, reads })
	}

/**
 * A reading made earlier (`NestedReading`), a decoded row's, as the write reads it now under its own levels, of
 * headings equal to those it was read under: each level's read taken as it is but its bytes values, checked again
 * (codec/recordset.ts RelationNormalizer again), its refusal placed at the member slot.
 */
const readingAgain = (
	levels: NestingLevels<Level>,
	kept: NestedReading<unknown>
): Result.Result<NestedReading<Level>, EncodingFailure> => {
	const order = levelOrder(levels, kept.shape)
	const reads: Array<LevelRead<Level>> = []
	for (const [at, { read }] of kept.reads.entries()) {
		const { level } = defined(order[order.length - 1 - at], "a level read of each addition")
		const now = level.normalize.again(read)
		if (!now.ok) {
			return now
		}
		reads.push({ level, read: now.value })
	}
	return Result.ok({ shape: kept.shape, reads })
}

/**
 * A nested fact's reading as the filler's nesting: each level's read measured and admitted through its normalizer, the
 * fact's own through its own and each member's through its sequence's, and laid out as its level's cells,
 * iteratively, members built before their owners, so any depth converts.
 */
const hostNodes = (
	normalizers: NestingLevels<Level>,
	reading: NestedReading<unknown>,
	write: {
		readonly member: string
		readonly book: DigestBook
		readonly transport: Transport
	}
): Result.Result<HostNode, EncodingFailure | MessageBound> => {
	const order = levelOrder(normalizers, reading.shape)
	const built = new Map<NestedShape, HostNode>()
	for (let i = order.length - 1; i >= 0; i -= 1) {
		const { node, level } = defined(order[i], "a nested addition met in pre-order")
		const { read } = defined(reading.reads[order.length - 1 - i], "a level read of each addition")
		const normalize = level.normalize
		const { frame, messageBytes } = write.transport
		const bytes = frame.statement + normalize.columns * frame.parameter + normalize.alone(read)
		if (bytes > messageBytes) {
			return Result.err({ _tag: "MessageBound", input: write.member, bytes, limit: messageBytes })
		}
		const admitted = normalize.admitOne(read, write.book)
		if (!admitted.ok) {
			return admitted
		}
		const { fact, texts: admittedTexts } = admitted.value
		const values = emptyCells()
		const texts: Texts = []
		for (const [place, field] of level.fields.entries()) {
			values[field.at] = fact[field.name]
			texts[field.at] = defined(
				admittedTexts[place],
				"an admitted fact's text of each of its level's fields"
			)
		}
		built.set(
			node,
			Object.freeze({
				relation: node.relation,
				values,
				texts,
				families: Object.freeze(
					node.families.map((g) =>
						Object.freeze({
							family: g.family,
							members: Object.freeze(
								g.members.map((m) => defined(built.get(m), "a member built before its owner"))
							)
						})
					)
				)
			})
		)
	}
	return Result.ok(defined(built.get(reading.shape), "the nesting's root"))
}

/**
 * The columns of a relation's row layout its nesting's walk fills, key first: every one but those its family statement
 * fills after the walk, its counted families' and its stamps' (`NestedLayout` pending), which each of its nested rows
 * holds (`NestedRow`) and a family write sends them with (write/family/additions.ts RowSource). A stamp fills a key
 * field after its child, so the key keeps that child: the rows of one call are keyed by it, each group's stamp one.
 */
export const sentLayout = <C extends LaidColumn>(at: {
	readonly layout: {
		readonly relation: StoredRelationName
		readonly key: NonEmptyReadonlyArray<C>
		readonly columns: ReadonlyArray<C>
	}
	readonly pending: ReadonlySet<ColumnKey>
}): {
	readonly relation: StoredRelationName
	readonly key: NonEmptyReadonlyArray<C>
	readonly columns: ReadonlyArray<C>
} => {
	const [first, ...rest] = at.layout.key.filter((c) => !at.pending.has(c.key))
	if (first === undefined) {
		defect(`the key of ${at.layout.relation} its walk fills, a stamp's child`)
	}
	return {
		relation: at.layout.relation,
		key: [first, ...rest],
		columns: at.layout.columns.filter((c) => !at.pending.has(c.key))
	}
}

/** A column of a row layout as a nested row reads it: its key, its position among its relation's columns, and its
 * carrier's spec under the installation's codes. */
interface ShapedColumn {
	readonly key: ColumnKey
	readonly at: number
	readonly spec: CarrierSpec
}

/**
 * What a relation's nested rows are read by, worked out once per write rather than once per row: the columns of its
 * row layout the walk fills (`sentLayout`), its key's then the others', each with its spec.
 */
interface RowShape {
	readonly key: NonEmptyReadonlyArray<ShapedColumn>
	readonly rest: ReadonlyArray<ShapedColumn>
}

/** The shape of `layout`'s rows (`RowShape`): each column at its position among `columns`, with its carrier's spec under
 * the installation's codes. */
const layoutShape = (codes: Codebook, columns: Columns, layout: LaidLayout): RowShape => {
	const shaped = (c: LaidColumn): ShapedColumn => ({
		key: c.key,
		at: columns.at(c.key),
		spec: carrierSpecOf(c.type, codes)
	})
	return { key: mapNonEmpty(layout.key, shaped), rest: layout.columns.map(shaped) }
}

const rowShape = (codes: Codebook, columns: Columns, at: NestedLayoutData): RowShape =>
	layoutShape(codes, columns, sentLayout(at))

/** A filled row as its relation's set holds it (`NestedRow`): its walk's cells and their texts, every sent column's held
 * once it is made, its cells as sent, and its identity, its sent columns' texts. */
const nestedRowOf = (shape: RowShape, row: FilledNode): NestedRow => {
	const { values, texts } = row
	const key = mapNonEmpty(shape.key, (c) =>
		paramOfText(c.spec, textAt(values, texts, c.at, c.spec))
	)
	const identity: Array<string> = [...key]
	for (const c of shape.rest) {
		identity.push(textAt(values, texts, c.at, c.spec))
	}
	return {
		identity: Object.freeze(identity),
		key,
		keyed: textsId(key),
		values,
		texts,
		cells: cellsOf(shape, values)
	}
}

/** A row's cells in its shape's order, its key's first: each column's admitted host value, as its array carries it. */
const cellsOf = (shape: RowShape, values: Cells): Cells =>
	Object.freeze(
		[...shape.key, ...shape.rest].map((c) =>
			defined(values[c.at], `a value at position ${c.at} of a row its layout sends`)
		)
	)

/**
 * The reader of a relation's rows' cells in a row layout, its key's first: the admitted host value of each column of
 * it, which its column's binary array carries (codec/binary.ts), each column's position worked out once for the layout.
 * A nested owner's row once its counted families' fills drew its counts and ends, and a fresh group's member as its fill
 * drew it, are read so.
 */
export const cellsReader = (
	codes: Codebook,
	columns: Columns,
	layout: LaidLayout
): ((values: Cells) => Cells) => {
	const shape = layoutShape(codes, columns, layout)
	return (values) => cellsOf(shape, values)
}

/**
 * Every reached member relation's rows of one filled nesting, whole, in the order they are inserted: one iterative
 * pre-order pass over the rows, each owner's families' members in slot order, so a tree's nodes come in pre-order and
 * every sequence's members in ascending slot order, each after its owner.
 */
const rowsOf = (
	nesting: NestingData,
	shapeOf: (relation: StoredRelationName) => RowShape,
	root: FilledNode
): ReadonlyMap<StoredRelationName, ReadonlyArray<NestedRow>> => {
	const out = new Map<StoredRelationName, Array<NestedRow>>()
	const pending: Array<FilledNode> = [root]
	for (let row = pending.pop(); row !== undefined; row = pending.pop()) {
		if (row !== root || nesting.root.kind !== "plain") {
			const list = out.getOrInsertComputed(row.relation, () => [])
			list.push(nestedRowOf(shapeOf(row.relation), row))
		}
		const members = row.families.flatMap((g) => g.members)
		for (let i = members.length - 1; i >= 0; i -= 1) {
			pending.push(defined(members[i], "a member of a filled nesting"))
		}
	}
	return out
}
