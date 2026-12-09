import type { MemberDesc } from "#compiler/ir/desc.ts"

/**
 * Each slot space with its one kind: a ChangeSet's member inputs (`arraySlot`, write/changeset/value.ts) travel as
 * arrays, kind `array`; the parameters a compiled write's member slots bind (`reservedSlot`, write/frontend/compile.ts
 * writeSlotId) are of kind `none`. The kind is the space's, so no spelling pairs a space with another's kind.
 */
const slotKind = { member: "array", slot: "none" } as const

/**
 * The one spelling of a write's slot identifiers: `<space>:<stratum>:<op>:<kind>:<relation>`, the kind its space's
 * (`slotKind`).
 *
 * The join is injective. The space and the kind are closed words, the stratum a non-negative integer's decimal digits,
 * and the op a closed word (insert, delete, put), none of which holds a colon, so the first four colons end those four
 * fields and the relation name is the whole remainder, whatever it holds. Two slots with one spelling therefore agree in
 * every part.
 */
const slotSpelling = (
	space: keyof typeof slotKind,
	stratum: number,
	op: MemberDesc["op"],
	relation: string
): string => `${space}:${stratum}:${op}:${slotKind[space]}:${relation}`

/** The slot of a stratum's array members of one op and relation, which are one input (write/changeset/value.ts
 * EnumeratedInput spells it). */
export const arraySlot = (stratum: number, op: MemberDesc["op"], relation: string): string =>
	slotSpelling("member", stratum, op, relation)

/**
 * Whether `name` is spelled in the space of a compiled write's member slots (`reservedSlot`), so may be one of them:
 * every such slot's spelling begins with its space and the first colon.
 */
export const inReservedSpace = (name: string): boolean => name.startsWith("slot:")

/** The name a compiled write's member slot for the enumerated members of `op` on `relation` in `stratum` takes. */
export const reservedSlot = (stratum: number, op: MemberDesc["op"], relation: string): string =>
	slotSpelling("slot", stratum, op, relation)
