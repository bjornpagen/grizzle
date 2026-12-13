/**
 * What a repeat of a write's call does (Repeat): the call made again with the same arguments, over the state the first
 * left, nothing more, or more for a reason grizzle reads off the compiled write. An MCP door states it to a person's
 * agent as its tool's idempotentHint (served/catalogue.ts). It is a fact proved of the write, never assumed: a write is
 * stated to change nothing on a repeat only where each thing it writes is a function of the call's arguments alone, so
 * the repeat states again what is stored and the laws answer `unchanged` (docs/reads-and-writes.md: an insertion that
 * repeats a stored row at every field it states is an exact repeat; a put or an update of the facts stored changes
 * nothing; a delete of facts or of a selection by the call's values finds nothing left), and as soon as any of these
 * holds, more:
 *
 * - `clock`: it binds a parameter to the database's clock (clocked(...)), which a repeat reads at a later instant;
 * - `stamp`: a row it inserts takes a stamp of a clock or a place (ir/instant.ts Stamp), an instant or a place one past
 *   its group's greatest, which a repeat stamps anew, so it adds a row; a stamp of the call's own values (`call`) is
 *   a function of the arguments, as a key generation's digest of them is;
 * - `reads`: a member's facts, or rows its ChangeSet binds, come from a query, which a repeat reads in the state the
 *   first call left; a delete of a selection, its relation's rows at fields equal to the call's values or literals
 *   (ir/desc.ts deleteSelectionOf `fields`), aside, since the first call deleted every row it selects.
 */
import type { Repeat } from "#compiler/core/effect.ts"
import { deleteSelectionOf } from "#compiler/ir/desc.ts"
import type { Stamped } from "#compiler/ir/instant.ts"
import type { CompiledWrite } from "#compiler/write/program/compile.ts"

const unchanged: Repeat = Object.freeze({ kind: "unchanged" })

/** The stamp a row takes that a repeat stamps anew: a clock's or a place's, never the call's own value. */
const stampsAnew = (stamps: Iterable<Stamped>): boolean => {
	for (const s of stamps) {
		if (s.stamp.kind !== "call") {
			return true
		}
	}
	return false
}

/** Whether any row `compiled` writes takes a stamp a repeat stamps anew, read wherever the front end states one. */
const stamping = (compiled: CompiledWrite): boolean => {
	const frontend = compiled.frontend
	return (
		frontend.ir.strata.some(
			(stratum) =>
				stratum.actions.some((action) => stampsAnew(action.info.stamps)) ||
				stratum.checks.some((check) => stampsAnew(check.stamps))
		) ||
		frontend.edits.some((edit) => edit.slots.some((slot) => stampsAnew(slot.stamps))) ||
		[...frontend.fresh.values()].some((fill) =>
			[...fill.stamps.values()].some((stamps) => stampsAnew(stamps))
		) ||
		frontend.nested.some((nested) =>
			[...nested.nesting.stamps.values()].some((stamps) => stampsAnew(stamps))
		)
	)
}

/** Whether a member's or a binding's facts come from a query a repeat reads anew (`reads`). */
const reading = (compiled: CompiledWrite): boolean => {
	const desc = compiled.frontend.desc
	return (
		Object.keys(desc.boundRows).length > 0 ||
		desc.strata.some((stratum) =>
			stratum.members.some(
				(member) =>
					member.member.kind === "query" &&
					!(
						member.op === "delete" &&
						deleteSelectionOf(member.member.query, member.relation).kind === "fields"
					)
			)
		)
	)
}

/** What a repeat of a call of `compiled` does (see the module's header), its causes read in RepeatCause's order. */
export const repeatOf = (compiled: CompiledWrite): Repeat => {
	if (compiled.clocked.length > 0) {
		return { kind: "more", cause: "clock" }
	}
	if (stamping(compiled)) {
		return { kind: "more", cause: "stamp" }
	}
	if (reading(compiled)) {
		return { kind: "more", cause: "reads" }
	}
	return unchanged
}

/**
 * What a repeat of a ChangeSet's call does, over each variant it compiles to (`repeats`, one per set of contexts a call
 * may hold): nothing only where no variant's repeat does more, else the first one's cause that does.
 */
export const repeatOfVariants = (repeats: ReadonlyArray<Repeat>): Repeat =>
	repeats.find((r) => r.kind === "more") ?? unchanged
