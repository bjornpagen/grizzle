import type { IdentityDigest } from "#compiler/core/fingerprint.ts"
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

/**
 * What keys a stratum's array members of one op and relation into one input: their rows whole, or their rows leaving out
 * the fields one record of computed fields computes, by the identity digest of the record's query
 * (write/changeset/value.ts ArrayRows).
 */
export type RowsKey =
	| { readonly kind: "whole" }
	| { readonly kind: "computed"; readonly identity: IdentityDigest }

/** A slot's spelling `slot` keyed by its rows (`RowsKey`): whole rows at the spelling itself, rows a record computes
 * fields of at the spelling, `:` and the record's identity digest. A relation's name holds no colon
 * (core/identity.ts parseDeclaredName) and a digest is hex digits, so the two stay apart and each is injective. */
const keyedByRows = (slot: string, rows: RowsKey): string => {
	switch (rows.kind) {
		case "whole":
			return slot
		case "computed":
			return `${slot}:${rows.identity}`
	}
}

/** The slot of a stratum's array members of one op and relation whose rows are alike (`RowsKey`), which are one input
 * (write/changeset/value.ts spells it). */
export const arraySlot = (
	stratum: number,
	op: MemberDesc["op"],
	relation: string,
	rows: RowsKey
): string => keyedByRows(slotSpelling("member", stratum, op, relation), rows)

/**
 * Whether `name` is spelled in the space of a compiled write's member slots (`reservedSlot`), so may be one of them:
 * every such slot's spelling begins with its space and the first colon.
 */
export const inReservedSpace = (name: string): boolean => name.startsWith("slot:")

/** The name a compiled write's member slot for the enumerated members of `op` on `relation` in `stratum` whose rows are
 * alike (`RowsKey`) takes: one input of the write, as the array members it reads are one (`arraySlot`). */
export const reservedSlot = (
	stratum: number,
	op: MemberDesc["op"],
	relation: string,
	rows: RowsKey
): string => keyedByRows(slotSpelling("slot", stratum, op, relation), rows)

/** Rows that state every field (`RowsKey`). */
export const wholeRows: RowsKey = Object.freeze({ kind: "whole" })
