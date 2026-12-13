/**
 * The loop of a load (adapter/load/run.ts apply): its documents bound ahead of each apply, cut into applies by bytes
 * (size.ts cut), each apply run, and the load's cursor moved by what the apply answered, until every document is
 * stored or the least refused one is found.
 *
 * Progress is the loop's invariant, held by construction (`advanced`): every round either moves the cursor past at
 * least one document, its apply's every document stored (`applied`) or the documents before the one its server's cut
 * answered (`ended`, a document after the apply's first), or ends the load at a refused document within the apply; a
 * cut of no document, an `ended` at or before the apply's first, or an answer naming a document outside the apply is a
 * defect, so no load repeats an apply. So a load of n documents ends within n applies.
 *
 * @module
 */
import { Array as Arr, Effect } from "effect"
import type { ApplyBytes, DocumentSize } from "#adapter/load/size.ts"
import { cut } from "#adapter/load/size.ts"
import { type DocOrdinal, docOrdinal } from "#compiler/plan/load.ts"
import { creditMapMostBytes } from "#compiler/plan/load.ts"
import { defect } from "#compiler/plan/runtime.ts"

/** One document's binding: bound, or refused at its ordinal before any SQL (`B`, why). */
export type Binding<D, B> =
	| { readonly kind: "bound"; readonly document: D }
	| { readonly kind: "refused"; readonly document: DocOrdinal; readonly refusal: B }

/**
 * What one apply answered: every document of it stored; the documents before `at` stored, `at` the first of the next
 * apply (`ended`, the server's cut); or the documents before `at` stored and `at` refused (`A`, why).
 */
export type Round<A> =
	| { readonly kind: "applied" }
	| { readonly kind: "ended"; readonly at: DocOrdinal }
	| { readonly kind: "refused"; readonly at: DocOrdinal; readonly refusal: A }

/** How a load ends: every document stored, or the least refused, by its binding (`bound`) or by an apply. */
export type LoopEnd<B, A> =
	| { readonly kind: "applied" }
	| { readonly kind: "bound"; readonly at: DocOrdinal; readonly refusal: B }
	| { readonly kind: "refused"; readonly at: DocOrdinal; readonly refusal: A }

/**
 * What the loop runs: `count` documents; `bytes`, the next apply's bytes (size.ts applyBytes at the session's pace);
 * `toBind`, how many documents from `from` to bind next, at least one, given the bytes already bound ahead; `bind`, a
 * run of documents bound, in order; and `apply`, one apply of a run, the first's ordinal `first`.
 */
export interface LoopParts<D extends DocumentSize, B, A, E> {
	readonly count: number
	readonly bytes: Effect.Effect<ApplyBytes, E>
	readonly toBind: (bytes: ApplyBytes, ahead: number, from: number) => number
	readonly bind: (from: DocOrdinal, count: number) => Effect.Effect<ReadonlyArray<Binding<D, B>>, E>
	readonly apply: (
		run: Arr.NonEmptyReadonlyArray<D>,
		first: DocOrdinal
	) => Effect.Effect<Round<A>, E>
}

/** Whether `bound`'s bytes or map bytes reach past the cut's, so the cut ends inside them (size.ts cut reads one past
 * it). */
const enough = (bytes: ApplyBytes, bound: ReadonlyArray<DocumentSize>): boolean => {
	switch (bytes.kind) {
		case "one":
			return bound.length >= 1
		case "bytes": {
			let sum = 0
			let mapSum = 0
			for (const d of bound) {
				sum += d.bytes
				mapSum += d.mapBytes
				if (sum > bytes.bytes || mapSum > creditMapMostBytes) {
					return true
				}
			}
			return false
		}
	}
}

/**
 * The cursor after a round of an apply of `taken` documents from `next` (the module's doc): past the apply, or at the
 * document its server's cut answered, which lies after its first and within it; a refusal ends the load, its document
 * within the apply. Any other answer is a defect, so every round moves the cursor or ends the load.
 */
export const advanced = <A>(
	next: number,
	taken: number,
	round: Round<A>
):
	| { readonly kind: "next"; readonly next: number }
	| { readonly kind: "refused"; readonly at: DocOrdinal; readonly refusal: A } => {
	if (taken < 1) {
		return defect(`a load's apply took ${taken} documents`)
	}
	switch (round.kind) {
		case "applied":
			return { kind: "next", next: next + taken }
		case "ended":
			return round.at > next && round.at < next + taken
				? { kind: "next", next: round.at }
				: defect(
						`a load's cut answered ${round.at}, not a document after its apply's first ${next} within its ${taken}`
					)
		case "refused":
			return round.at >= next && round.at < next + taken
				? { kind: "refused", at: round.at, refusal: round.refusal }
				: defect(
						`a load's apply refused ${round.at}, outside its documents ${next} to ${next + taken - 1}`
					)
	}
}

/** The load the parts state (the module's doc). */
export const loadLoop = <D extends DocumentSize, B, A, E>(
	parts: LoopParts<D, B, A, E>
): Effect.Effect<LoopEnd<B, A>, E> =>
	Effect.gen(function* () {
		const bound: Array<D> = []
		let refused: { readonly at: DocOrdinal; readonly refusal: B } | undefined
		let bindAt = 0
		let next = 0
		while (next < parts.count) {
			const bytes = yield* parts.bytes
			while (refused === undefined && bindAt < parts.count && !enough(bytes, bound)) {
				const ahead = Arr.reduce(bound, 0, (n, d) => n + d.bytes)
				const bindings = yield* parts.bind(docOrdinal(bindAt), parts.toBind(bytes, ahead, bindAt))
				for (const binding of bindings) {
					if (refused !== undefined) {
						break
					}
					if (binding.kind === "refused") {
						refused = { at: binding.document, refusal: binding.refusal }
					} else {
						bound.push(binding.document)
						bindAt += 1
					}
				}
			}
			const run = bound.slice(0, cut(bytes, bound))
			if (!Arr.isReadonlyArrayNonEmpty(run)) {
				if (bound.length > 0) {
					return defect("a load's cut took no document of those bound")
				}
				const r = refused ?? defect("a load bound no document and refused none")
				return { kind: "bound", at: r.at, refusal: r.refusal }
			}
			const round = yield* parts.apply(run, docOrdinal(next))
			const moved = advanced(next, run.length, round)
			if (moved.kind === "refused") {
				return moved
			}
			bound.splice(0, moved.next - next)
			next = moved.next
		}
		return { kind: "applied" }
	})
