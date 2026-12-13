/**
 * A load's loop (adapter/load/loop.ts) ends exactly as its documents applied one by one in order would: every document
 * stored, or the least refused, by its binding or by an apply, every document before it stored and none from it on;
 * and it progresses by construction: each apply moves the cursor past at least one document or ends the load, so a load
 * of n documents takes at most n applies.
 *
 * Box: 1 to 12 documents of 0 to 20 bytes and of no map bytes, more than half jsonb's or all of it, each stored,
 * refused by its binding or refused by its apply, each writing one of 4 keys of a mutable unit (a key an earlier
 * document of the same apply writes ends that apply before it, the server's cut); each round's bytes one document or 0
 * to 60 bytes; each binding of 1 to 3 documents.
 * Oracle: specification, the serial order (`serial`).
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type Binding, type LoopEnd, loadLoop, type Round } from "#adapter/load/loop.ts"
import type { ApplyBytes } from "#adapter/load/size.ts"
import { creditMapMostBytes, type DocOrdinal, docOrdinal } from "#compiler/plan/load.ts"

type Situation =
	| "every document stored"
	| "refused by its binding"
	| "refused by its apply"
	| "an apply ended by the server's cut"
	| "more than one apply"

/** One document: its bytes, its map bytes, its key, and its fate when applied alone after the ones before it. */
interface Doc {
	readonly bytes: number
	readonly mapBytes: number
	readonly key: number
	readonly fate: "stored" | "bound" | "applied"
}

/** One case: its documents, the bytes each round is offered, and how many documents each binding takes. */
interface LoopCase {
	readonly documents: ReadonlyArray<Doc>
	readonly rounds: ReadonlyArray<ApplyBytes>
	readonly bindings: ReadonlyArray<number>
}

const docGen: Gen<Doc> = (source) => ({
	bytes: int(0, 20)(source),
	mapBytes: weighted([
		[2, constant(0)],
		[1, constant(Math.floor(creditMapMostBytes / 2) + 1)],
		[1, constant(creditMapMostBytes)]
	])(source),
	key: int(0, 3)(source),
	fate: weighted<Doc["fate"]>([
		[4, constant("stored")],
		[1, constant("bound")],
		[1, constant("applied")]
	])(source)
})

const bytesGen: Gen<ApplyBytes> = (source) =>
	element([true, false] as const)(source)
		? { kind: "one" }
		: { kind: "bytes", bytes: int(0, 60)(source) }

const loopCaseGen: Gen<LoopCase> = (source) => ({
	documents: array(docGen, { min: 1, max: 12 })(source),
	rounds: array(bytesGen, { min: 1, max: 12 })(source),
	bindings: array(int(1, 3), { min: 1, max: 12 })(source)
})

/** The serial order: the least document not stored, by how it was refused, else every document. */
const serial = (documents: ReadonlyArray<Doc>): LoopEnd<"bound", "applied"> => {
	const found = Arr.findFirstIndex(documents, (d) => d.fate !== "stored")
	if (found._tag === "None") {
		return { kind: "applied" }
	}
	const at = found.value
	return documents[at]?.fate === "bound"
		? { kind: "bound", at: docOrdinal(at), refusal: "bound" }
		: { kind: "refused", at: docOrdinal(at), refusal: "applied" }
}

/** A bound document: its ordinal, bytes and map bytes. */
interface Bound {
	readonly at: number
	readonly bytes: number
	readonly mapBytes: number
}

/**
 * One apply of `run` as its server answers it: the least document refused by its apply, unless the server's cut, the
 * least document after the first whose key an earlier document of the apply writes, comes before it.
 */
const served = (documents: ReadonlyArray<Doc>, run: ReadonlyArray<Bound>): Round<"applied"> => {
	const keys = new Set<number>()
	for (const b of run) {
		const d = documents[b.at]
		if (d === undefined) {
			return assert.fail(`an apply of document ${b.at}, past the load`)
		}
		if (keys.has(d.key)) {
			return { kind: "ended", at: docOrdinal(b.at) }
		}
		if (d.fate === "applied") {
			return { kind: "refused", at: docOrdinal(b.at), refusal: "applied" }
		}
		keys.add(d.key)
	}
	return { kind: "applied" }
}

export const aLoadsLoopEndsAsItsDocumentsInSerialOrderAndEveryApplyProgresses = property.explore(
	loopCaseGen,
	{
		needs: {},
		situations: [
			"every document stored",
			"refused by its binding",
			"refused by its apply",
			"an apply ended by the server's cut",
			"more than one apply"
		],
		check: (_, c: Case<Situation>) => (loop: LoopCase) =>
			Effect.gen(function* () {
				const stored: Array<number> = []
				let applies = 0
				let round = 0
				let binding = 0
				const ended = yield* loadLoop<Bound, "bound", "applied", never>({
					count: loop.documents.length,
					bytes: Effect.sync(() => {
						const bytes = loop.rounds[round % loop.rounds.length] ?? { kind: "one" }
						round += 1
						return bytes
					}),
					toBind: () => {
						const n = loop.bindings[binding % loop.bindings.length] ?? 1
						binding += 1
						return n
					},
					bind: (from, count) =>
						Effect.sync(() =>
							Arr.map(
								Array.from(
									{ length: Math.max(0, Math.min(from + count, loop.documents.length) - from) },
									(_, i) => from + i
								),
								(at): Binding<Bound, "bound"> => {
									const d = loop.documents[at]
									return d?.fate === "bound"
										? { kind: "refused", document: docOrdinal(at), refusal: "bound" }
										: {
												kind: "bound",
												document: { at, bytes: d?.bytes ?? 0, mapBytes: d?.mapBytes ?? 0 }
											}
								}
							)
						),
					apply: (run, first: DocOrdinal) =>
						Effect.sync(() => {
							applies += 1
							assert.ok(
								applies <= loop.documents.length,
								`apply ${applies} of a load of ${loop.documents.length} documents: every apply moves the load on`
							)
							assert.equal(run[0].at, first, "an apply starts at the load's cursor")
							const answer = served(loop.documents, run)
							const before =
								answer.kind === "applied"
									? run.length
									: Arr.findFirstIndex(run, (b) => b.at === answer.at)
							const upTo =
								typeof before === "number" ? before : before._tag === "Some" ? before.value : 0
							for (const b of Arr.take(run, upTo)) {
								stored.push(b.at)
							}
							if (answer.kind === "ended") {
								c.note("an apply ended by the server's cut")
							}
							return answer
						})
				})
				const expected = serial(loop.documents)
				assert.deepEqual(ended, expected, "the loop ends as the documents in serial order")
				const storedBefore = expected.kind === "applied" ? loop.documents.length : expected.at
				assert.deepEqual(
					stored,
					Array.from({ length: storedBefore }, (_, i) => i),
					"every document before its end stored once, in order"
				)
				switch (expected.kind) {
					case "applied":
						c.note("every document stored")
						break
					case "bound":
						c.note("refused by its binding")
						break
					case "refused":
						c.note("refused by its apply")
						break
				}
				if (applies > 1) {
					c.note("more than one apply")
				}
			}),
		oracle: { kind: "specification", name: "the documents applied one by one in serial order" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: '\t\t\t\t? { kind: "next", next: round.at }',
				replacement: '\t\t\t\t? { kind: "next", next }',
				why: "An apply the server's cut ended moves the cursor nowhere: the next apply resends the same documents, for ever; the property sees more applies than documents."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: "bound.slice(0, cut(bytes, bound))",
				replacement: "bound.slice(0, cut(bytes, bound) - 1)",
				why: "A cut that may take no document: an unmeasured round's apply of one document takes none, and the loop takes no step; the property sees its defect, a cut of no document of those bound."
			}
		]
	}
)
