/**
 * The loop of a load (adapter/load/run.ts apply): its documents bound ahead of each apply, cut into applies by bytes
 * (size.ts cut), each apply run, and each document answered once: stored, refused by its binding or by an apply, or
 * skipped, where it writes a key of the cut's units that a document refused before it writes, so a refused unit's later
 * documents are left as the per-call loader leaves them; a refusal ends no load, the documents after it the next
 * apply's.
 *
 * Progress is the loop's invariant, held by construction (`advanced`): every round answers at least one document of its
 * apply, every one stored (`applied`), those before the one its server's cut answered (`ended`, a document after the
 * apply's first), or those before the one it refused and that one; or, where a map of its change passes jsonb's bound
 * though no document's share of it does (`recut`, core/wire.ts derivedFit), none, its next apply exactly its documents
 * before the one at which a map's bytes first pass the bound, a document after its first; a cut of no document, an
 * `ended` or a `recut` at the apply's first or an answer naming a document outside the apply is a defect. So a load of
 * n documents ends within 2n applies: each recut is followed by an apply its measure fits.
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
 * apply (`ended`, the server's cut); the documents before `at` stored and `at` refused (`A`, why); or none, rolled back,
 * a map of its change past jsonb's bound at `at` though no document's share of it is (`recut`), so the next apply is
 * its documents before `at`.
 */
export type Round<A> =
	| { readonly kind: "applied" }
	| { readonly kind: "ended"; readonly at: DocOrdinal }
	| { readonly kind: "refused"; readonly at: DocOrdinal; readonly refusal: A }
	| { readonly kind: "recut"; readonly at: DocOrdinal }

/** What takes the next apply's run: its bytes (size.ts cut), or, after a recut, exactly its first `documents`. */
type RunBound = { readonly kind: "bytes" } | { readonly kind: "most"; readonly documents: number }

/**
 * What a load answers of one document (the module's doc): stored; refused by its binding (`bound`, B why) or by an
 * apply (`refused`, A why); or skipped, never applied, because it writes a key of a unit, the cut's (a mutable or upkeep
 * unit), that a document refused before it writes (`by`, that document), as each document of a refused unit after it
 * is left as the per-call loader leaves it.
 */
export type Verdict<B, A> =
	| { readonly kind: "stored" }
	| { readonly kind: "bound"; readonly refusal: B }
	| { readonly kind: "refused"; readonly refusal: A }
	| { readonly kind: "skipped"; readonly by: DocOrdinal }

/**
 * What the loop runs: `count` documents; `bytes`, the next apply's bytes (size.ts applyBytes at the session's pace);
 * `toBind`, how many documents from `from` to bind next, at least one, given the bytes already bound ahead; `bind`, a
 * run of documents bound, in order, `answered` the verdicts of every document before the first the loop has yet to
 * answer, which a failure of it reports; `ordinalOf`, a bound document's ordinal; `keysOf`, the keys of the cut's units a
 * bound document writes (ingest's cutKeys), which a refusal of it marks for the rest of the load; and `apply`, one apply
 * of a run of bound documents, ascending, not necessarily consecutive, `reach` whether the run holds every document the
 * load has left (`input`) or its bytes cut it (`sized`), and `answeredTo(at)` the verdicts of every document before
 * `at`, a document of the run, those of the run before it stored, which a failure of the apply from `at` on reports.
 */
export interface LoopParts<D extends DocumentSize, K, B, A, E> {
	readonly count: number
	readonly bytes: Effect.Effect<ApplyBytes, E>
	readonly toBind: (bytes: ApplyBytes, ahead: number, from: number) => number
	readonly bind: (
		from: DocOrdinal,
		count: number,
		answered: ReadonlyArray<Verdict<B, A>>
	) => Effect.Effect<ReadonlyArray<Binding<D, B>>, E>
	readonly ordinalOf: (document: D) => DocOrdinal
	readonly keysOf: (document: D) => ReadonlyArray<K>
	readonly apply: (
		run: Arr.NonEmptyReadonlyArray<D>,
		reach: Reach,
		answeredTo: (at: DocOrdinal) => ReadonlyArray<Verdict<B, A>>
	) => Effect.Effect<Round<A>, E>
}

/** How far an apply's run reaches: to the input's end (`input`), or to where its bytes cut it (`sized`). */
export type Reach = "input" | "sized"

/** A document's verdict where its apply stored it. */
const stored_ = { kind: "stored" } as const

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
 * How many documents of a run of `taken` an apply answered for (the module's doc): every one (`applied`); those before
 * the one its server's cut answered (`ended`), at a place after the first within the run; or those before the one it
 * refused and that one (`refused`), within the run; or none, the run cut again before the one its measure passed the
 * bound at (`recut`), after the first. Any other answer is a defect, so every round answers at least one document or
 * cuts its run to the documents its measure fits.
 */
export const advanced = <D, A>(
	run: Arr.NonEmptyReadonlyArray<D>,
	ordinalOf: (document: D) => DocOrdinal,
	round: Round<A>
):
	| { readonly kind: "stored"; readonly stored: number }
	| { readonly kind: "refused"; readonly stored: number; readonly refusal: A }
	| { readonly kind: "recut"; readonly most: number } => {
	const placeOf = (at: DocOrdinal): number =>
		Arr.findFirstIndex(run, (d) => ordinalOf(d) === at).pipe((found) =>
			found._tag === "Some" ? found.value : -1
		)
	switch (round.kind) {
		case "applied":
			return { kind: "stored", stored: run.length }
		case "ended": {
			const at = placeOf(round.at)
			return at > 0
				? { kind: "stored", stored: at }
				: defect(
						`a load's cut answered ${round.at}, not a document of its apply after its first ${ordinalOf(run[0])}`
					)
		}
		case "refused": {
			const at = placeOf(round.at)
			return at >= 0
				? { kind: "refused", stored: at, refusal: round.refusal }
				: defect(`a load's apply refused ${round.at}, no document of its apply`)
		}
		case "recut": {
			const at = placeOf(round.at)
			return at > 0
				? { kind: "recut", most: at }
				: defect(
						`a load's apply cut again at ${round.at}, not a document of it after its first ${ordinalOf(run[0])}, whose share alone its refusal decides`
					)
		}
	}
}

/**
 * The load the parts state (the module's doc): every document's verdict, in order. Every round answers at least one
 * document of its apply or cuts it to the documents its measure fits (`advanced`), and every document is answered once,
 * by its binding, a skip or an apply, so a load of n documents ends within 2n applies.
 */
export const loadLoop = <D extends DocumentSize, K, B, A, E>(
	parts: LoopParts<D, K, B, A, E>
): Effect.Effect<ReadonlyArray<Verdict<B, A>>, E> =>
	Effect.gen(function* () {
		const verdicts = new Map<DocOrdinal, Verdict<B, A>>()
		/** Each key of a refused document's, with the document that marked it. */
		const marked = new Map<K, DocOrdinal>()
		/** A bound document's verdict where a key it writes is marked: skipped by the refused document that marked it. */
		const skippedBy = (document: D): DocOrdinal | undefined =>
			Arr.findFirst(parts.keysOf(document), (key) => marked.has(key)).pipe((found) =>
				found._tag === "Some" ? marked.get(found.value) : undefined
			)
		let queue: Array<D> = []
		let bindAt = 0
		/** The verdicts of every document before `at`, each answered or, where `stored` holds it, stored. */
		const answeredTo = (
			at: number,
			stored: ReadonlySet<DocOrdinal>
		): ReadonlyArray<Verdict<B, A>> =>
			Array.from({ length: at }, (_, before) => {
				const ordinal = docOrdinal(before)
				return (
					verdicts.get(ordinal) ??
					(stored.has(ordinal)
						? stored_
						: defect(`a load reported no verdict of document ${before}, before ${at}`))
				)
			})
		const none: ReadonlySet<DocOrdinal> = new Set()
		let bound: RunBound = { kind: "bytes" }
		while (verdicts.size < parts.count) {
			const bytes = yield* parts.bytes
			while (bindAt < parts.count && !enough(bytes, queue)) {
				const ahead = Arr.reduce(queue, 0, (n, d) => n + d.bytes)
				const bindings = yield* parts.bind(
					docOrdinal(bindAt),
					parts.toBind(bytes, ahead, bindAt),
					answeredTo(queue[0] === undefined ? bindAt : parts.ordinalOf(queue[0]), none)
				)
				for (const binding of bindings) {
					bindAt += 1
					if (binding.kind === "refused") {
						verdicts.set(binding.document, { kind: "bound", refusal: binding.refusal })
						continue
					}
					const by = skippedBy(binding.document)
					if (by === undefined) {
						queue.push(binding.document)
					} else {
						verdicts.set(parts.ordinalOf(binding.document), { kind: "skipped", by })
					}
				}
			}
			/** After a recut, exactly the documents its measure fits, which its bytes' cut took already; else the bytes' cut. */
			const run = queue.slice(0, bound.kind === "most" ? bound.documents : cut(bytes, queue))
			if (!Arr.isReadonlyArrayNonEmpty(run)) {
				if (queue.length > 0 || bindAt < parts.count) {
					return defect("a load's cut took no document of those bound")
				}
				continue
			}
			const inRun = new Set(Arr.map(run, parts.ordinalOf))
			const round = yield* parts.apply(
				run,
				run.length === queue.length && bindAt === parts.count ? "input" : "sized",
				(at) => answeredTo(at, inRun)
			)
			const answered = advanced(run, parts.ordinalOf, round)
			if (answered.kind === "recut") {
				bound = { kind: "most", documents: answered.most }
				continue
			}
			bound = { kind: "bytes" }
			for (const document of Arr.take(run, answered.stored)) {
				verdicts.set(parts.ordinalOf(document), stored_)
			}
			queue = queue.slice(answered.stored)
			if (answered.kind === "refused") {
				const [held, ...rest] = queue
				const refusedDocument = held ?? defect("a load's refused document, which its apply held")
				const at = parts.ordinalOf(refusedDocument)
				verdicts.set(at, { kind: "refused", refusal: answered.refusal })
				for (const key of parts.keysOf(refusedDocument)) {
					marked.set(key, at)
				}
				queue = Arr.filter(rest, (document) => {
					const by = skippedBy(document)
					if (by !== undefined) {
						verdicts.set(parts.ordinalOf(document), { kind: "skipped", by })
					}
					return by === undefined
				})
			}
		}
		return Array.from(
			{ length: parts.count },
			(_, at) =>
				verdicts.get(docOrdinal(at)) ?? defect(`a load answered no verdict of document ${at}`)
		)
	})
