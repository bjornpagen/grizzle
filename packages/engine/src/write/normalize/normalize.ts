/**
 * The host's same-key checks of a written relation's additions, decided where the relation is written
 * (runtime/write/normalize.ts HostChecks): its declared keys the host holds every field of, a key generation's by its
 * generation, which the host fills before it compares any, and its range keys the probe leaves to the host.
 */
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawId, ParamId } from "#compiler/core/ids.ts"
import { predicateTable } from "#compiler/ir/expr.ts"
import type { Stamped } from "#compiler/ir/instant.ts"
import type { LawField } from "#compiler/ir/law.ts"
import type {
	HostChecks,
	HostKey,
	HostKeyField,
	HostRangeKey,
	KeyGeneration
} from "#compiler/runtime/write/normalize.ts"
import {
	arbiterPairs,
	hostHeld,
	type Probed,
	type RelationUniques
} from "#compiler/write/insert/unique.ts"

/** A key field of the relation's facts, by its name, with its type (runtime/write/normalize.ts HostKeyField). */
const hostKeyField = (f: LawField): HostKeyField => ({ field: f.name, type: f.type })

/**
 * Every key generation of a written relation's fields, with the table of its generation, which the host fills each
 * stated fact by before any key is compared or any row sent (runtime/write/normalize.ts KeyGeneration): the relation's
 * own, whichever of its keys the host checks.
 */
export const keyGenerations = (fields: ReadonlyArray<LawField>): ReadonlyArray<KeyGeneration> =>
	fields.flatMap((f) =>
		f.writing.kind === "keyGenerated"
			? [{ field: f.name, type: f.type, generation: predicateTable(f.writing.expr) }]
			: []
	)

/**
 * The fields at which the host holds a key of rows that leave out `stamped`, the fields their statement fills (ir/instant.ts
 * Stamped): every field of it the host holds a fact's value at (insert/unique.ts `hostHeld`), and none of a stamped field
 * whose stamp is the call's one value (Stamp `call`), or a head's where the key holds every field of the stamp's child:
 * every row of one call that agrees at the child carries one stamp, so two rows the key holds apart differ at its other
 * fields. None where it holds another field no fact holds, or a head's stamped field without its child, which rows of one
 * call may stamp apart: only their statement compares them.
 */
const heldAt = (
	fields: ReadonlyArray<LawField>,
	stamped: ReadonlyArray<Stamped>
): ReadonlyArray<LawField> | undefined => {
	const held: Array<LawField> = []
	for (const f of fields) {
		const stamp = stamped.find((s) => s.field.name === f.name)
		if (stamp !== undefined) {
			if (
				stamp.stamp.kind !== "call" &&
				!stamp.stamp.child.every((c) => fields.some((g) => g.name === c.name))
			) {
				return undefined
			}
			continue
		}
		if (!hostHeld(f)) {
			return undefined
		}
		held.push(f)
	}
	return held
}

/**
 * The objects whose pairs within a normalized input the host may compare, each with who compares them: the arbiter,
 * the host where it holds every field the arbiter reads (insert/unique.ts `arbiterPairs`), and each probed object as
 * the probe says (insert/unique.ts Probed). A range arbiter's pair is no key value the host's exact keys show, two facts
 * at one scalar key whose ranges overlap, and its INSERT has no ON CONFLICT, so this check, or the probe's where the
 * pairs are the statement's (insert/protocol.ts buildInsert), keeps the exclusion constraint from meeting the
 * statement's own row, which unique.ts `unseenAt` reads as a concurrent commit.
 */
const hostPaired = (uniques: RelationUniques): ReadonlyArray<Probed> => [
	{
		object: uniques.arbiter,
		pairs: arbiterPairs(uniques.arbiter)
	},
	...uniques.checks
]

/** A key check of `law` at `fields` over the additions of the inputs `over` names (runtime/write/normalize.ts HostKey). */
const keyCheck = (
	law: LawId,
	fields: ReadonlyArray<HostKeyField>,
	called: ReadonlyArray<HostKeyField>,
	over: NonEmptyReadonlyArray<ParamId>
): HostKey => Object.freeze({ law, fields, called, over })

/** A range key check of `law` over the additions of the inputs `over` names (runtime/write/normalize.ts
 * HostRangeKey). */
const rangeCheck = (
	law: LawId,
	equal: ReadonlyArray<HostKeyField>,
	range: HostRangeKey["range"],
	called: ReadonlyArray<HostKeyField>,
	over: NonEmptyReadonlyArray<ParamId>
): HostRangeKey => Object.freeze({ law, equal, range, called, over })

/** A source of a written relation's additions in one stratum as the host checks them: its input's slot, and the fields
 * its rows leave out that the statement that writes them fills (ir/instant.ts Stamped), none for rows stating every
 * field. */
export interface HostSource {
	readonly slot: ParamId
	readonly stamps: ReadonlyArray<Stamped>
}

/**
 * The host checks of a relation's additions from `sources`, each check over the sources whose additions it compares
 * (runtime/write/normalize.ts HostKey `over`). A source compares its rows with the others' at a key or range key its
 * stamps fill no field of, the key's every field, as the relation's own check does; where its stamps fill one, its rows
 * meet only one another there, at the fields they hold of it (`heldAt`), every row of the source holding one stamp of
 * it, which no other source's rows share; and none at all where it holds another field no fact holds, or a head's
 * stamped field without its child, or a range key a head's stamp fills a field of. A range key whose range the call's
 * value fills is, for that source, a key of its other fields, since every range is nonempty (scalar/values/range.ts) and
 * the call's one range overlaps itself; those keys follow every declared key. A pair across two sources at a key either
 * stamps meets in their statements, the later one's arbiter or probe meeting the earlier's row as a stored one.
 */
export const hostChecks = (
	keyLaws: ReadonlyArray<{
		readonly fields: ReadonlyArray<LawField>
		readonly law: LawId
	}>,
	uniques: RelationUniques,
	sources: ReadonlyArray<HostSource>
): HostChecks => {
	const keys: Array<HostKey> = []
	/** The keys a range key whose range a source's call fills is for that source's rows, after every declared key. */
	const rangeKeys: Array<HostKey> = []
	const ranges: Array<HostRangeKey> = []
	/** The sources whose stamps fill none of `fields`, by slot, which compare at every field. */
	const unstamped = (fields: ReadonlyArray<{ readonly name: string }>): ReadonlyArray<ParamId> =>
		sources.flatMap((source) =>
			source.stamps.some((st) => fields.some((f) => f.name === st.field.name)) ? [] : [source.slot]
		)
	for (const k of keyLaws) {
		const [first, ...rest] = heldAt(k.fields, []) === undefined ? [] : unstamped(k.fields)
		if (first !== undefined) {
			keys.push(keyCheck(k.law, k.fields.map(hostKeyField), [], [first, ...rest]))
		}
		for (const source of sources) {
			const stamped = source.stamps.filter((st) => k.fields.some((f) => f.name === st.field.name))
			const held = isNonEmpty(stamped) ? heldAt(k.fields, stamped) : undefined
			if (held !== undefined) {
				keys.push(
					keyCheck(
						k.law,
						held.map(hostKeyField),
						k.fields
							.filter((f) =>
								stamped.some((st) => st.field.name === f.name && st.stamp.kind === "call")
							)
							.map(hostKeyField),
						[source.slot]
					)
				)
			}
		}
	}
	for (const { object: check, pairs } of hostPaired(uniques)) {
		if (check.kind !== "range" || pairs !== "host") {
			continue
		}
		const fields = [...check.equal, check.range]
		const range = { field: check.range.name, type: check.range.type }
		const [first, ...rest] = unstamped(fields)
		if (first !== undefined) {
			ranges.push(rangeCheck(check.law, check.equal.map(hostKeyField), range, [], [first, ...rest]))
		}
		for (const source of sources) {
			const stamped = source.stamps.filter((st) => fields.some((f) => f.name === st.field.name))
			if (!isNonEmpty(stamped) || stamped.some((st) => st.stamp.kind !== "call")) {
				continue
			}
			const computes = (f: { readonly name: string }): boolean =>
				stamped.some((st) => st.field.name === f.name)
			const equal = check.equal.filter((f) => !computes(f)).map(hostKeyField)
			const called = check.equal.filter(computes).map(hostKeyField)
			if (computes(check.range)) {
				rangeKeys.push(
					keyCheck(check.law, equal, [...called, hostKeyField(check.range)], [source.slot])
				)
			} else {
				ranges.push(rangeCheck(check.law, equal, range, called, [source.slot]))
			}
		}
	}
	return Object.freeze({ keys: [...keys, ...rangeKeys], ranges })
}
