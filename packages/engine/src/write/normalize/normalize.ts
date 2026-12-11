/**
 * The host's same-key checks of a written relation's additions, decided where the relation is written
 * (runtime/write/normalize.ts HostChecks): its declared keys the host holds every field of, a key generation's by its
 * generation, which the host fills before it compares any, and its range keys the probe leaves to the host.
 */
import type { LawId } from "#compiler/core/ids.ts"
import { predicateTable } from "#compiler/ir/expr.ts"
import type { Stamped } from "#compiler/ir/instant.ts"
import type { LawField } from "#compiler/ir/law.ts"
import type {
	HostChecks,
	HostKey,
	HostKeyField,
	HostRangeKey,
	KeyCompares,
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

/** The host checks of a relation's keys, each at the fields it holds of rows that leave out `stamped` (`heldAt`), and of
 * its range keys, its primary key's and its candidate keys', whose every field such a row holds (`hostPaired`). */
export const hostChecks = (
	keyLaws: ReadonlyArray<{
		readonly fields: ReadonlyArray<LawField>
		readonly law: LawId
	}>,
	uniques: RelationUniques,
	stamped: ReadonlyArray<Stamped>
): HostChecks =>
	Object.freeze({
		keys: keyLaws.flatMap((k): ReadonlyArray<HostKey> => {
			const held = heldAt(k.fields, stamped)
			return held === undefined
				? []
				: [
						Object.freeze({
							law: k.law,
							fields: held.map(hostKeyField),
							called: k.fields
								.filter((f) =>
									stamped.some((s) => s.field.name === f.name && s.stamp.kind === "call")
								)
								.map(hostKeyField),
							compares: "every" as const
						})
					]
		}),
		ranges: hostPaired(uniques).flatMap(({ object: check, pairs }) =>
			check.kind !== "range" ||
			pairs !== "host" ||
			[...check.equal, check.range].some((f) => stamped.some((s) => s.field.name === f.name))
				? []
				: [
						Object.freeze({
							law: check.law,
							equal: check.equal.map(hostKeyField),
							range: { field: check.range.name, type: check.range.type },
							called: [],
							compares: "every" as const
						})
					]
		)
	})

/**
 * The host checks of a relation's additions in a stratum whose `op`, an insert or a put, computes `computed`, fields its
 * host rows leave out, every row of the call holding the call's one value of each (ir/instant.ts Stamp `call`), which
 * only the statement that writes the rows computes: a key or range key over no computed field compares every addition,
 * as the relation's own checks do (`hostChecks`); one over a computed field compares the other op's additions at all of
 * its fields and `op`'s at its other fields alone (runtime/write/normalize.ts KeyCompares), since two rows of one call
 * that agree there agree at it too; and a range key whose range the call computes is, for `op`'s additions, a key of
 * its compared fields, since every range is nonempty (scalar/values/range.ts) and the call's one range overlaps itself.
 */
export const computedChecks = (
	keyLaws: ReadonlyArray<{
		readonly fields: ReadonlyArray<LawField>
		readonly law: LawId
	}>,
	uniques: RelationUniques,
	computed: ReadonlyArray<Stamped>,
	op: Exclude<KeyCompares, "every">
): HostChecks => {
	const other = op === "insert" ? "put" : "insert"
	const own = hostChecks(keyLaws, uniques, [])
	const computes = (f: { readonly field: string }): boolean =>
		computed.some((s) => s.field.name === f.field)
	const held = (fields: ReadonlyArray<HostKeyField>): ReadonlyArray<HostKeyField> =>
		fields.filter((f) => !computes(f))
	const keys: Array<HostKey> = []
	const ranges: Array<HostRangeKey> = []
	/** The keys a range key whose range the call computes is for `op`'s additions, after every declared key. */
	const rangeKeys: Array<HostKey> = []
	for (const k of own.keys) {
		if (k.fields.some(computes)) {
			keys.push(
				Object.freeze({ ...k, compares: other }),
				Object.freeze({
					...k,
					fields: held(k.fields),
					called: k.fields.filter(computes),
					compares: op
				})
			)
		} else {
			keys.push(k)
		}
	}
	for (const check of own.ranges) {
		if (!computes(check.range) && !check.equal.some(computes)) {
			ranges.push(check)
			continue
		}
		ranges.push(Object.freeze({ ...check, compares: other }))
		if (computes(check.range)) {
			rangeKeys.push(
				Object.freeze({
					law: check.law,
					fields: held(check.equal),
					called: [...check.equal.filter(computes), check.range],
					compares: op
				})
			)
		} else {
			ranges.push(
				Object.freeze({
					...check,
					equal: held(check.equal),
					called: check.equal.filter(computes),
					compares: op
				})
			)
		}
	}
	return Object.freeze({ keys: [...keys, ...rangeKeys], ranges })
}
