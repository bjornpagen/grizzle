/**
 * A call's share of PostgreSQL's lock table (the compiler's Grizzle.LockTable). PostgreSQL 19 sizes one table for every
 * transaction together (max_locks_per_transaction x MaxBackends) and caps no transaction: one that fills it fails every
 * other that needs an entry (53200). A grizzle call takes at most its transaction's share, max_locks_per_transaction:
 * admitted by its program's footprint before it is sent (`admit`), and a batch packed into calls that each fit (`pack`),
 * so every session at its share leaves the table room. A call never escalates: it fits, or it is refused.
 */
import { Array as Arr, Effect, Result } from "effect"
import { NoRowFits, OverShare } from "#run/errors.ts"
import type { LockFootprint, RowsMember } from "#run/program.ts"

/** The rows of a relation input: its array (RowsMember proves the member one). */
const rowsOf = <I>(input: I, member: RowsMember<I>): ReadonlyArray<unknown> => {
	const rows: unknown = input[member]
	if (!Arr.isArray(rows)) {
		throw new TypeError(`grizzle: the relation input ${member} is no array`)
	}
	return rows
}

/** The entries a call of this input takes: the footprint's fixed entries, plus each relation input's rows at its rate. */
export const entriesOf = <I>(footprint: LockFootprint<I>, input: I): number =>
	Arr.reduce(
		footprint.perRow,
		footprint.fixed,
		(sum, p) => sum + p.entries * rowsOf(input, p.input).length
	)

/** The call admitted at its transaction's share of the lock table, or refused OverShare before anything is sent. */
export const admit = <I>(
	footprint: LockFootprint<I>,
	share: number,
	input: I
): Effect.Effect<void, OverShare> => {
	const taking = entriesOf(footprint, input)
	return taking > share ? Effect.fail(new OverShare({ taking, share })) : Effect.void
}

/**
 * A load admitted at its transaction's share: its one apply call takes the footprint's fixed entries once, and each
 * document's rows at their rates, or it is refused OverShare before anything is sent.
 */
export const admitDocuments = <I>(
	footprint: LockFootprint<I>,
	share: number,
	documents: ReadonlyArray<I>
): Effect.Effect<void, OverShare> => {
	const taking = Arr.reduce(
		documents,
		footprint.fixed,
		(sum, document) => sum + entriesOf(footprint, document) - footprint.fixed
	)
	return taking > share ? Effect.fail(new OverShare({ taking, share })) : Effect.void
}

/**
 * A batch packed along its relation input `along` into calls, each within the share, in input order and every row in
 * exactly one call; the other members ride with every call as they are. Each call is as large as the share allows:
 * `base` entries (the input with no row of `along`) plus `rate` a row, so a call carries floor((share - base) / rate)
 * rows (all of them where a row adds none). Refused NoRowFits where one row alone passes the share. An empty batch is no
 * call.
 */
export const pack = <I>(
	footprint: LockFootprint<I>,
	share: number,
	input: I,
	along: RowsMember<I>
): Result.Result<ReadonlyArray<I>, NoRowFits> => {
	const rows = rowsOf(input, along)
	const rate = Arr.reduce(footprint.perRow, 0, (sum, p) =>
		p.input === along ? sum + p.entries : sum
	)
	const base = entriesOf(footprint, input) - rate * rows.length
	if (rows.length === 0) {
		return Result.succeed([])
	}
	if (base + rate > share) {
		return Result.fail(new NoRowFits({ along, taking: base + rate, share }))
	}
	const cap = rate === 0 ? rows.length : Math.floor((share - base) / rate)
	return Result.succeed(
		Array.from({ length: Math.ceil(rows.length / cap) }, (_, i) => ({
			...input,
			[along]: rows.slice(i * cap, (i + 1) * cap)
		}))
	)
}
