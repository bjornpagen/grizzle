import * as Arr from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import { type InputTooLarge, UnreadableAnswer } from "#adapter/errors/failures.ts"
import type {
	ComparisonTuple,
	PageDelivery,
	PageRunStatement,
	PageRuntime,
	RowsStatement,
	RunProgram
} from "#adapter/page/template.ts"
import type { ReadIntake } from "#adapter/reader/run.ts"
import { countParam, defect, mergeHeadingGroups, takeFirst } from "#compiler/plan/runtime.ts"

import {
	type ExecutionInputs,
	encodeForm,
	partRuns,
	readBinding,
	recordRowsOf,
	runOf,
	type SentRuns
} from "#adapter/reader/execution.ts"
import type { GroupOrder } from "#adapter/reader/run.ts"
import type { PreparedStatement, RowIntake } from "#adapter/wire/batch.ts"
import type { Cell, OutputRows, ParamText, Row } from "#compiler/plan/common.ts"
import type {
	AnchoredFill,
	PageFill,
	PageStatementSlot,
	PageVariant,
	PositionedFill,
	SizeFill,
	VariantFill
} from "#compiler/plan/read.ts"

/**
 * One window of a paged member as one statement of one read's flight.
 *
 * The window's statement runs in a read's one flight (reader/stream.ts), its rows taken as they arrive and read once it
 * has answered whole (windowIntake). Its statement binds its parameters and delivers its parts' records as a read's does (reader/execution.ts), from what the page runtime template settled once
 * (template.ts).
 *
 * 1. The rows part of the window's template, or one per heading group of a heterogeneous union. Each is take(size) in
 *    the template's fetch order after its seek or its offset, a positioned window's heading group its rows of the
 *    window (lower/shapes/page/rows.ts positionedGroupRows): its size placeholder takes the window's size, its LIMIT
 *    and its attachments' bound alike, each boundary placeholder the anchor's text at that comparator's position, its
 *    comparator column's codec's (window.ts), and its offset placeholder the window's position; every other
 *    placeholder is a declared parameter, encoded by the statement's own encoder, or a relation parameter in the
 *    transport its distinct fact count selected (reader/relations.ts).
 * 2. Attachments, evaluated over the window's rows only: each part reads the window's delivered rows, which the
 *    statement holds once, a heading group's rows cut by the merge (lower/shapes/page/rows.ts), from the same
 *    placeholders. Children are stitched onto their parents by key, in the attachment's delivered type, exactly as a read
 *    stitches them.
 * 3. Once the statement has answered, heading groups are merged on the fetch order and cut to the size: the first k of
 *    the union lie among the first k of each group (union/index.ts mergeHeadingGroups), each row keyed by the fetch
 *    order's columns converted from its group's texts. A backward template's rows are reversed back to the
 *    presentation order.
 *
 * Whether more rows lie beyond a window is no flag of it: the adjacent window, anchored at its first or last row's key,
 * answers them, and answers none where none lie. A statement failure fails the window: there is no short window.
 *
 * One window as it runs: its template's variant and its size, an anchored window's boundary texts, one per comparator,
 * its RowKey's values written by their comparators' codecs, and a positioned window's position, the count of rows of
 * the completed order before it (window.ts windowCall).
 */
export type PageCall =
	| { readonly variant: "first"; readonly size: number }
	| { readonly variant: "last"; readonly size: number }
	| {
			readonly variant: "after"
			readonly size: number
			readonly boundary: ReadonlyArray<ParamText>
	  }
	| {
			readonly variant: "before"
			readonly size: number
			readonly boundary: ReadonlyArray<ParamText>
	  }
	| { readonly variant: "at"; readonly size: number; readonly position: number }

/** A delivered row of a window: the Row the query's decoder reads, its row's cells with its attachments' child Rows. */
interface DeliveredEdge {
	readonly row: Row
}

/** The binding of a plain window's page placeholder, its size fill: the window's size. */
const sizeBinding =
	(size: number): ((fill: SizeFill) => ParamText) =>
	() =>
		countParam(size)

/**
 * The binding of an anchored window's page placeholder: its size fill's, the window's size, or a boundary value as the
 * window's anchor wrote it. The engine allocates one boundary placeholder per comparator, at its position, and the
 * window's RowKey holds one value per comparator (window.ts), so a position the boundary holds no text at is a defect
 * of the compiler.
 */
const anchoredBinding =
	(size: number, boundary: ReadonlyArray<ParamText>) =>
	(fill: AnchoredFill): ParamText => {
		switch (fill.kind) {
			case "size":
				return countParam(size)
			case "boundary": {
				const text = boundary[fill.position]
				if (text === undefined) {
					defect(`an anchored window binds its page boundary placeholder ${fill.position}`)
				}
				return text
			}
		}
	}

/** The binding of a positioned window's page placeholder: its size fill's, the window's size, or its offset's, its position. */
const positionedBinding =
	(size: number, position: number) =>
	(fill: PositionedFill): ParamText => {
		switch (fill.kind) {
			case "size":
				return countParam(size)
			case "offset":
				return countParam(position)
		}
	}

/**
 * The statement of `run` for `inputs`, each page placeholder bound by `bind`, which takes every fill the statement
 * holds, its rows going to `intake`.
 */
const sending = <F extends PageFill>(
	run: PageRunStatement<F>,
	inputs: ExecutionInputs,
	bind: (fill: F) => ParamText,
	intake: RowIntake
): Effect.Effect<PreparedStatement, InputTooLarge> =>
	encodeForm(
		run,
		(slot: PageStatementSlot<F>) =>
			slot.kind === "page" ? Result.succeed(bind(slot.fill)) : readBinding(slot, inputs),
		intake
	)

/**
 * A window bound to the one template its anchor selects, read once: its rows' intake (windowIntake) at the window's
 * size, its statement for a call's inputs, its rows going to an intake (see the header, 1 and 2), whose page
 * placeholders are each one of its variant's fills, bound by that variant's binding, and its decoder among a page's
 * decoders by template, the one bound to that template.
 */
export interface BoundWindow {
	readonly intake: (emit: (row: Row) => void) => ReadIntake
	readonly statement: (
		inputs: ExecutionInputs,
		intake: RowIntake
	) => Effect.Effect<PreparedStatement, InputTooLarge>
	readonly decoder: <D>(reads: VariantReads<D>) => (row: Row) => D
}

/** A page's decoders of its rows, one per template. */
export type VariantReads<D> = { readonly [V in PageVariant]: (row: Row) => D }

/** The window `call` of `runtime` bound to its variant (BoundWindow). */
export const boundWindow = (runtime: PageRuntime, call: PageCall): BoundWindow => {
	switch (call.variant) {
		case "first":
		case "last":
			return boundTo(runtime, call.variant, call.size, sizeBinding(call.size))
		case "after":
		case "before":
			return boundTo(runtime, call.variant, call.size, anchoredBinding(call.size, call.boundary))
		case "at":
			return boundTo(runtime, "at", call.size, positionedBinding(call.size, call.position))
	}
}

/** A window of `size` bound to `variant`: its request and its fills' binding `bind` read once. */
const boundTo = <V extends PageVariant>(
	runtime: PageRuntime,
	variant: V,
	size: number,
	bind: (fill: VariantFill[V]) => ParamText
): BoundWindow => {
	const request: RunProgram<V> = runtime.artifact.requests[variant]
	return {
		intake: (emit) => windowIntake(request, size, emit),
		statement: (inputs, intake) => sending(request.run, inputs, bind, intake),
		decoder: (reads) => reads[variant]
	}
}

/**
 * A row a rows statement delivered, a candidate row of the window: its statement, its heading group, its cells and its
 * comparison tuple.
 */
interface Candidate {
	readonly statement: RowsStatement
	readonly group: number
	readonly cells: ReadonlyArray<Cell>
	readonly tuple: ComparisonTuple
}

/** The server's answer contradicting what statement `index` is proved to deliver, by `what`, after the read committed. */
const contradicted = (index: number, what: string): UnreadableAnswer =>
	new UnreadableAnswer({ index, what, fate: "committed" })

/**
 * The candidates of each group a delivery fetches, a rows delivery's statements and a union's heading groups alike, each
 * held to what its statement is proved to deliver before any is concatenated or merged: at most `limit` rows, the
 * size its LIMIT binds, strictly increasing in the fetch order `fetch` (inOrder). The rows are the server's answer, so a
 * group answering more than its LIMIT, or out of its order, is UnreadableAnswer at the window's statement.
 */
const groupCandidates = (
	statements: ReadonlyArray<RowsStatement>,
	sent: SentRuns,
	limit: number,
	fetch: RunProgram["fetch"]
): Result.Result<ReadonlyArray<ReadonlyArray<Candidate>>, UnreadableAnswer> => {
	const out: Array<ReadonlyArray<Candidate>> = []
	for (const [group, rows] of statements.entries()) {
		const candidates = candidatesOf(rows, group, sent)
		if (candidates.length > limit) {
			return Result.fail(contradicted(0, "more rows than its LIMIT binds"))
		}
		const held = inOrder(candidates, fetch)
		if (Result.isFailure(held)) {
			return Result.fail(held.failure)
		}
		out.push(candidates)
	}
	return Result.succeed(out)
}

/**
 * The candidates in fetch order (groupCandidates): a rows delivery's statements' concatenated, or the heading groups
 * merged on the fetch order and cut to `limit`; the sequence itself strictly increasing in the fetch order (inOrder).
 */
const fetchOrder = (
	delivery: PageDelivery,
	sent: SentRuns,
	limit: number,
	fetch: RunProgram["fetch"]
): Result.Result<ReadonlyArray<Candidate>, UnreadableAnswer> => {
	const statements = deliveredStatements(delivery)
	return Result.flatMap(groupCandidates(statements, sent, limit, fetch), (groups) => {
		switch (delivery.kind) {
			case "concat":
				return inOrder(Arr.flatten(groups), fetch)
			case "groups":
				return inOrder(mergedCandidates(delivery.order, groups, limit), fetch)
		}
	})
}

/** The rows statements a delivery's candidates come from, in its groups' order. */
const deliveredStatements = (delivery: PageDelivery): ReadonlyArray<RowsStatement> => {
	switch (delivery.kind) {
		case "concat":
			return delivery.groups
		case "groups":
			return Arr.map(delivery.order.groups, (g) => g.group)
	}
}

/**
 * `candidates` where each comparison tuple strictly follows the one before it in the fetch order, else UnreadableAnswer:
 * a repeat or a step back, which a window's rows, distinct by the completed order's key and fetched in that order,
 * never hold.
 */
const inOrder = (
	candidates: ReadonlyArray<Candidate>,
	fetch: RunProgram["fetch"]
): Result.Result<ReadonlyArray<Candidate>, UnreadableAnswer> =>
	outOfOrder(candidates, fetch) === undefined
		? Result.succeed(candidates)
		: Result.fail(contradicted(0, "a window's rows out of its fetch order"))

/** The first candidate whose comparison tuple does not strictly follow the one before it in the fetch order. */
const outOfOrder = (
	candidates: ReadonlyArray<Candidate>,
	fetch: RunProgram["fetch"]
): Candidate | undefined => {
	for (const [at, candidate] of candidates.entries()) {
		const before = candidates[at - 1]
		if (before !== undefined && fetch(before.tuple, candidate.tuple) >= 0) {
			return candidate
		}
	}
	return undefined
}

/**
 * The delivered rows of a window of `size` whose statement answered `sent`, in presentation order (see the header, 3).
 * The candidates are a strictly increasing sequence under the fetch order: a candidate that repeats or precedes the one
 * before it is UnreadableAnswer at its statement, as is a statement's answer that repeats a row (reader/execution.ts
 * recordRowsOf).
 */
const windowEdges = (
	program: RunProgram,
	sent: SentRuns,
	size: number
): Result.Result<ReadonlyArray<DeliveredEdge>, UnreadableAnswer> =>
	Result.flatMap(fetchOrder(program.delivery, sent, size, program.fetch), (candidates) => {
		const statements = deliveredStatements(program.delivery)
		/** Each candidate as a row at its fetch position, its rows statement's rows read as Rows together. */
		const placed: Array<{ readonly at: number; readonly edge: DeliveredEdge }> = []
		for (const [group, rows] of statements.entries()) {
			const mine = candidates.flatMap((c, at) => (c.statement === rows ? [{ c, at }] : []))
			const read = recordRowsOf(
				rows.record,
				sent,
				Arr.map(mine, ({ c }) => c.cells),
				group
			)
			if (Result.isFailure(read)) {
				return Result.fail(read.failure)
			}
			for (const [{ at }, row] of Arr.zip(mine, read.success)) {
				placed.push({ at, edge: { row } })
			}
		}
		const fetched = placed.toSorted((a, b) => a.at - b.at).map((p): DeliveredEdge => p.edge)
		return Result.succeed(program.program.direction === "backward" ? fetched.toReversed() : fetched)
	})

/**
 * A window's intake for one call (reader/run.ts ReadIntake): every row of its statement taken as it arrives, and its
 * delivered Rows emitted to `emit` in presentation order once the statement has answered whole (windowEdges), since a
 * window's order, its merge and its backward reversal read its whole answer.
 */
export const windowIntake = (
	program: RunProgram,
	size: number,
	emit: (row: Row) => void
): ReadIntake => {
	const rows: Array<OutputRows[number]> = []
	return {
		take: (row) => {
			rows.push(row)
		},
		end: () =>
			Result.map(windowEdges(program, partRuns(program.run.parts, rows), size), (edges) => {
				for (const edge of edges) {
					emit(edge.row)
				}
			})
	}
}

/** The candidates of `rows`, heading group `group`, in a flight whose statement answered `sent`. */
const candidatesOf = (
	rows: RowsStatement,
	group: number,
	sent: SentRuns
): ReadonlyArray<Candidate> =>
	runOf(rows.record, sent).map((row): Candidate => ({
		statement: rows,
		group,
		cells: row,
		tuple: rows.tuple(row)
	}))

/** A candidate and its key under the fetch order. */
interface KeyedCandidate {
	readonly c: Candidate
	readonly key: Parameters<GroupOrder<RowsStatement>["compare"]>[0]
}

/** The candidates `groups` of every heading group of `order`, held to their LIMIT and order, merged on it and cut to `limit`. */
const mergedCandidates = (
	order: GroupOrder<RowsStatement>,
	groups: ReadonlyArray<ReadonlyArray<Candidate>>,
	limit: number
): ReadonlyArray<Candidate> => {
	const keyed = Arr.zipWith(order.groups, groups, (one, candidates) =>
		Arr.map(candidates, (c): KeyedCandidate => ({ c, key: one.key(c.cells) }))
	)
	return mergeHeadingGroups(keyed, (a, b) => order.compare(a.key, b.key), takeFirst(limit)).map(
		(one) => one.row.c
	)
}
