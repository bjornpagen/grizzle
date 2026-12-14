import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { detailValue } from "#compiler/codec/read.ts"
import { tupleConverter } from "#compiler/codec/row.ts"
import { type RelationCounts, type WrittenCounts, writtenCounts } from "#compiler/core/counts.ts"
import type { RoleRelationName, StoredRelationName } from "#compiler/core/ids.ts"
import { type TextsId, TextsMap } from "#compiler/core/text.ts"
import type { OutputText } from "#compiler/core/wire.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { keyHostOf } from "#compiler/runtime/write/fill.ts"
import {
	type ChangeRow,
	outcomeCounts,
	relationIdentity,
	type Tag,
	tagSide
} from "#compiler/runtime/write/net.ts"
import { type Fact, factOf } from "#compiler/runtime/write/rows.ts"
import {
	byStratum,
	removedTag,
	type WriteStep,
	type WriteStepResult,
	writeRows
} from "#compiler/runtime/write/steps.ts"
import type { DrawnBy, KeyHost, Witness } from "#compiler/types/changeset/changeset.ts"
import type { InsertResult } from "#compiler/write/insert/statement.ts"

/** The changes an artifact's statements made. */
interface WriteChanges {
	/** Every written relation's counts, by name. */
	readonly counts: WrittenCounts<string>
}

/**
 * A relation the ChangeSet writes, by name, with its fields and the identity of its facts over any of them (net.ts
 * relationIdentity): its facts are netted across strata by every field's value, a fact's key by its key's, and a fact
 * no statement returns whole, its owner's columns its member's writer reads alone, by the fields it holds.
 */
export interface WrittenOutcome {
	readonly relation: StoredRelationName
	readonly fields: ReadonlyArray<string>
	readonly identity: (over: ReadonlyArray<string>) => (fact: Fact) => TextsId
}

/** A relation the ChangeSet writes, by name, with its heading, every field's name and type. */
export interface WrittenHeading {
	readonly relation: StoredRelationName
	readonly heading: Heading
}

/** A written relation with its facts' identity, a closed id's and a set's values read by the installation's codes. */
export const writtenOutcome =
	(codes: Codebook) =>
	(written: WrittenHeading): WrittenOutcome =>
		Object.freeze({
			relation: written.relation,
			fields: written.heading.map((f) => f.name),
			identity: (over: ReadonlyArray<string>) =>
				relationIdentity(
					written.heading.filter((f) => over.includes(f.name)),
					codes
				)
		})

/** What a write's rows are read by: the relations it writes, and the installation's codes, which a returned row's closed
 * ids and sets are read by. */
export interface OutcomeContext {
	/** The relations the ChangeSet writes, in code point order. */
	readonly written: ReadonlyArray<WrittenOutcome>
	readonly codes: Codebook
}

/**
 * What a witness the server reports is read by: every ordinary relation of the base by the name a refusal's DETAIL
 * spells it, with its heading and the witness of a key of it in the words its role states its facts in (its own, or a
 * query entry's it writes the relation through); and the installation's codes, which a witness's closed ids and sets
 * are read by.
 */
interface WitnessRelations {
	readonly relations: ReadonlyMap<
		string,
		{
			readonly heading: Heading
			readonly witness: (values: Readonly<Record<string, KeyHost>>) => KeyWitness
		}
	>
	readonly codes: Codebook
}

/** A witness that names one violating fact's key. */
export type KeyWitness = Extract<Witness, { readonly kind: "key" }>

/** The witness of one relation's key values, the relation named as the facts were stated: a stored relation's own name,
 * or a query entry's. */
export const keyWitness = (
	relation: RoleRelationName,
	key: Readonly<Record<string, KeyHost>>
): KeyWitness => Object.freeze({ kind: "key", relation, values: Object.freeze(key) })

/**
 * The witness of one relation's key where the database draws some of its fields (Witness `drawn`): the values of the
 * others, and each drawn field by what draws it.
 */
export const drawnWitness = (
	relation: RoleRelationName,
	values: Readonly<Record<string, KeyHost>>,
	drawn: Readonly<Record<string, DrawnBy>>
): Witness =>
	Object.freeze({
		kind: "drawn",
		relation,
		values: Object.freeze(values),
		drawn: Object.freeze(drawn)
	})

/** One fact a write statement's row made present or absent, with the tag of the change. */
interface RowChange {
	readonly tag: Tag
	readonly fact: Fact
}

type ChangesConverter = (row: ReadonlyArray<OutputText>) => ReadonlyArray<RowChange>

/**
 * The changes of one write statement's rows, converted as its StatementSpec converts them, by its result: an insert's rows are facts its action made present, a deletion's facts made
 * absent; an update's rows are each a put's fact and the occupant it displaced, from its result's `old` column on, and
 * an upsert's the same where its held marker says its key was held before it, a put's fact alone where it inserted. A refusal is never a row: the statement that detects it raises it, and the runtime
 * classifies the error. A result descriptor records its columns, so its text rows convert without reading SQL, each
 * field through its exact codec (codec/row.ts tupleConverter), trusting PostgreSQL's output text, a closed id's and a
 * set's by the installation's codes.
 */
const changesConverter = (result: WriteStepResult, codes: Codebook): ChangesConverter => {
	const convert = tupleConverter(result.columns, codes)
	const fields = result.fields
	switch (result.kind) {
		case "insert": {
			if (result.rows === "count") {
				defect(
					`a netted insert into ${result.relation}, whose statements returned their count alone`
				)
			}
			const tag = result.of
			return (row) => [{ tag, fact: factOf(fields, convert(row), 0) }]
		}
		case "delete": {
			const tag = removedTag(result)
			return (row) => [{ tag, fact: factOf(fields, convert(row), 0) }]
		}
		case "upsert": {
			/** The held marker and the new fact lead each row, the old fact follows (put/statement.ts UpsertResult): an
			 * inserted row's old columns are no fact's, so only a held row's are converted. */
			const lead = fields.length + 1
			const fresh = tupleConverter(result.columns.slice(0, lead), codes)
			const old = tupleConverter(result.columns.slice(lead), codes)
			return (row): ReadonlyArray<RowChange> => {
				const values = fresh(row.slice(0, lead))
				const put: RowChange = { tag: "put", fact: factOf(fields, values, 1) }
				return values[0] === true
					? [{ tag: "displaced", fact: factOf(fields, old(row.slice(lead)), 0) }, put]
					: [put]
			}
		}
		case "update": {
			/** The old fact follows the new one in each row (put/statement.ts UpdateResult). */
			const old = fields.length
			return (row): ReadonlyArray<RowChange> => {
				const values = convert(row)
				return [
					{ tag: "displaced", fact: factOf(fields, values, old) },
					{ tag: "put", fact: factOf(fields, values, 0) }
				]
			}
		}
	}
}

/** One change a write step's row made of a relation's fact, in flight order: its stratum, its tag, the fact as the
 * step returned it, and its key's identity; a put's update returns the occupant it displaced right before the fact
 * that replaced it. */
interface Returned {
	readonly stratum: number
	readonly tag: Tag
	readonly fact: Fact
	readonly key: TextsId
}

/** No field of a row known: the row before its key's first change, or absent. */
const unknownRow: Fact = Object.freeze({ __proto__: null })

/** Whether a tag's change makes its fact absent: a delete's or a displacement's. */
const removes = (tag: Tag): boolean => tagSide(tag) === "removed"

/**
 * Each of `changes`, the rows of one relation in flight order, as the relation's whole fact (`fields`), so every row of
 * the relation is netted by one identity: a family's recount returns its owner's key, counts and ends alone, the
 * columns it sets, and changes no other, so each field it does not return is the owner row's at that point, read from
 * the nearest row of the same key in the same lifetime: the fact before it, the row's last addition, and else the fact
 * after it, the occupant a later row of the key displaces, each lifted first. A field no row of the key returns, a
 * column its writer holds no SELECT on, stays unread in every one of its facts alike.
 */
const wholeFacts = (
	changes: ReadonlyArray<Returned>,
	fields: ReadonlyArray<string>
): ReadonlyArray<Fact> => {
	const whole = (fact: Fact): boolean => fields.every((f) => Object.hasOwn(fact, f))
	const lifted: Array<Fact> = changes.map((c) => c.fact)
	const byKey = new TextsMap<Array<number>>()
	changes.forEach((c, i) => {
		const at = byKey.get(c.key)
		if (at === undefined) {
			byKey.set(c.key, [i])
		} else {
			at.push(i)
		}
	})
	for (const at of byKey.values()) {
		/** The fields known of the row after the previous change of its key, while the row stands. */
		let before: Fact = unknownRow
		/** The fields of the occupant the previous change of its key displaced, which a recount's fact replaces. */
		let displaced: Fact = unknownRow
		for (const i of at) {
			const change = defined(changes[i], "a change of the key")
			if (removes(change.tag)) {
				const removed = { ...before, ...change.fact }
				lifted[i] = removed
				displaced = removed
				before = unknownRow
			} else {
				const added = whole(change.fact) ? change.fact : { ...displaced, ...change.fact }
				lifted[i] = added
				before = added
				displaced = unknownRow
			}
		}
		/** The fields known of the row before the next change of its key, while the row stands. */
		let after: Fact = unknownRow
		for (let n = at.length - 1; n >= 0; n -= 1) {
			const i = defined(at[n], "a change of the key")
			const change = defined(changes[i], "a change of the key")
			const own = defined(lifted[i], "a change's fact")
			if (removes(change.tag)) {
				const next = at[n + 1]
				const recount =
					next !== undefined &&
					!removes(defined(changes[next], "the next change").tag) &&
					!whole(defined(changes[next], "the next change").fact)
				const removed = recount ? { ...defined(lifted[next], "the recount's fact"), ...own } : own
				lifted[i] = removed
				after = removed
			} else {
				lifted[i] = { ...after, ...own }
				after = unknownRow
			}
		}
	}
	return lifted
}

/**
 * The changes of an artifact's statements from their rows; `rowsOf(i)` is statement i's rows, none when the runtime
 * skipped it, and is read only for the statements of the strata. Per stratum of the artifact (`byStratum`), the rows
 * its write steps returned for each written relation, each a fact's identity and its change's tag; a write step writes
 * only relations of `context.written`. Each stratum's rows are its change (net.ts stratumChange), the facts it made
 * present and absent, tagged by the member kind that requested them, and the strata's changes are summed by fact
 * identity into the counts (`outcomeCounts`), whose outcome kind the shell's outcome value decides from them
 * (runtime/write/net.ts outcomeKind). It reads fields grizzle controls only, never PostgreSQL's message or DETAIL prose.
 *
 * A relation only insertions return rows of is counted from its rows alone, none of them read (`insertedCounts`): each
 * is a fact its INSERT made present, so no row repeats another's fact and none is made absent, and its sum over the
 * strata is its rows' count, added. A relation every statement of the write inserts returns that count itself, one row
 * of each execution (write/program/counted.ts), so none of its facts is a row here.
 */
export const interpretRows = (
	context: OutcomeContext,
	statements: ReadonlyArray<{ readonly index: number; readonly step: WriteStep }>,
	rowsOf: (position: number) => ReadonlyArray<ReadonlyArray<OutputText>>
): WriteChanges => {
	const returned = byStratum(statements).map((inStratum) =>
		inStratum.flatMap((s) => writeRows(s.step, rowsOf(s.index))).filter((w) => w.rows.length > 0)
	)
	const steps = returned.flat()
	/** Whether only insertions return rows of `relation`. */
	const insertedOnly = (relation: StoredRelationName): boolean =>
		steps.every((w) => w.step.relation !== relation || w.step.result.kind === "insert")
	const inserted = [...new Set(context.written.map((w) => w.relation))].filter(insertedOnly)
	const netted = context.written.filter((w) => !insertedOnly(w.relation))
	const changes = returned.map(() => new Map<StoredRelationName, Array<ChangeRow>>())
	for (const { relation, fields, identity } of netted) {
		const whole = identity(fields)
		const own: Array<Returned> = []
		returned.forEach((inStratum, stratum) => {
			for (const w of inStratum) {
				if (w.step.relation !== relation) {
					continue
				}
				const convert = changesConverter(w.step.result, context.codes)
				const keyOf = identity(w.step.result.key)
				for (const raw of w.rows) {
					for (const change of convert(raw)) {
						own.push({ stratum, tag: change.tag, fact: change.fact, key: keyOf(change.fact) })
					}
				}
			}
		})
		const facts = wholeFacts(own, fields)
		own.forEach((change, i) => {
			const rows = defined(changes[change.stratum], "the change's stratum")
			const at = rows.get(relation) ?? []
			const fact = defined(facts[i], "the change's whole fact")
			const held = Object.keys(fact)
			at.push({
				identity: held.length === fields.length ? whole(fact) : identity(held)(fact),
				key: change.key,
				tag: change.tag
			})
			rows.set(relation, at)
		})
	}
	return {
		counts: writtenCounts([
			...outcomeCounts(
				netted.map((w) => w.relation),
				changes
			),
			...inserted.map((relation) => [relation, insertedCounts(relation, steps)] as const)
		])
	}
}

/**
 * The facts an insert's rows of one execution say it added, by what they carry (write/insert/statement.ts InsertedRows):
 * a row each, or one row of their count.
 */
const addedBy: {
	readonly [K in InsertResult["rows"]]: (rows: ReadonlyArray<ReadonlyArray<OutputText>>) => bigint
} = {
	facts: (rows) => BigInt(rows.length),
	count: (rows) => rows.reduce((sum, row) => sum + BigInt(defined(row[0], "an insert's count")), 0n)
}

/**
 * The counts of a relation only insertions return rows of (`interpretRows`): every fact they return or count is added,
 * a fact at a key no row held before the write, since no statement removed a row of it, an insert's and a put's insert
 * half's alike.
 */
const insertedCounts = (
	relation: StoredRelationName,
	steps: ReadonlyArray<{
		readonly step: { readonly relation: StoredRelationName; readonly result: WriteStepResult }
		readonly rows: ReadonlyArray<ReadonlyArray<OutputText>>
	}>
): RelationCounts => {
	let added = 0n
	for (const w of steps) {
		if (w.step.relation === relation && w.step.result.kind === "insert") {
			added += addedBy[w.step.result.rows](w.rows)
		}
	}
	return { added, deleted: 0n, put: 0n }
}

/** The witness decoder of a write, converting grizzle's own texts without a check into a witness:
 * fromRefusal converts a write statement's refusal key, each text by its field's result codec, into the
 * refused relation's key values. It never reads PostgreSQL's prose.
 *
 * A refusal is never a row. The statement that detects it raises it inside the transaction, so PostgreSQL aborts the
 * transaction and nothing commits:
 *
 * - a law's refusal is SQLSTATE 23000 with the law's identity as the constraint name: a same-key pair within the input
 *   (c9), on a put's insert half as anywhere else, or a DO SELECT conflict witness on an insertion (c7 false), the
 *   primary key's law (the protocol's arbiter) with the key values as its witness; a unique object besides the arbiter
 *   refusing a requested fact, that object's law with the fact's values at the object's fields as its witness, on a
 *   put's insert half too;
 * - a concurrent change is SQLSTATE 40Z01: a DO SELECT conflict witness on a put's insert half is a concurrent commit
 *   at the key after the put's deletion, PutTargetConflict; a borrow statement's guard finding a key it reads again
 *   once every lock is taken among no lock the call holds at its mode is a concurrent commit that moved the row the
 *   key was read from (write/borrow/statement.ts buildGuard), LookupMoved, whose refusal carries no key.
 *
 * The runtime classifies the raised error as it does any statement's, its witness converted by this decoder: a
 * refusal's DETAIL carries the refused key's fields and texts, grizzle's own, so nothing is checked. Every other law is
 * a native the server names by its constraint, whose witness its classifier reads. */
export interface KeyDecoder {
	readonly fromRefusal: (
		relation: string,
		key: ReadonlyArray<{ readonly field: string; readonly text: OutputText }>
	) => KeyWitness | undefined
}

/** A witness is converted from the server's answer, so a text naming a relation, a field or a law this installation does
 * not have, or a key value no key holds, is no witness: undefined, which the caller reports as any statement it cannot
 * classify. */
export const witnessDecoder = (context: WitnessRelations): KeyDecoder => {
	const convertKey = (
		relation: string,
		key: ReadonlyArray<{ readonly field: string; readonly text: OutputText }>
	): KeyWitness | undefined => {
		const info = context.relations.get(relation)
		if (info === undefined) {
			return undefined
		}
		const values: Record<string, KeyHost> = {}
		for (const { field, text } of key) {
			const column = info.heading.find((h) => h.name === field)
			if (column === undefined) {
				return undefined
			}
			values[field] = keyHostOf(detailValue(column.type, context.codes, text))
		}
		return info.witness(values)
	}
	return { fromRefusal: convertKey }
}
