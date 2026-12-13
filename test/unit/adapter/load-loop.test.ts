/**
 * A load's loop (adapter/load/loop.ts) answers each document exactly as its documents applied one by one in order
 * would: stored, refused by its binding or by an apply, or skipped where it writes a key a document refused before it
 * writes; every report of it states the serial order's verdicts before it; an apply said to reach the input leaves no
 * document after it to apply; an apply cut again (`recut`, its change's map past jsonb's bound) is followed by one of
 * exactly its documents before the one its measure passed the bound at; and it progresses by construction: each apply
 * answers at least one document or is so cut, so a load of n documents takes at most 2n applies.
 *
 * Box: 1 to 12 documents of 0 to 20 bytes and of no map bytes, more than half jsonb's or all of it, each stored,
 * refused by its binding or refused by its apply, each writing one of 4 keys of a mutable unit (a key an earlier
 * document of the same apply writes ends that apply before it, the server's cut, and a refused document's key skips
 * every later document of it), each a share of 1 to 7 bytes of its change's map against a bound of 12 (`derivedBound`,
 * so no document passes it alone, two may and three may first); each round's bytes one document or 0 to 60 bytes; each binding of 1 to 3
 * documents.
 * Oracle: specification, the serial order (`serial`).
 */
import { assert } from "@bjornpagen/testing/assert"
import { array, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { type Binding, loadLoop, type Round, type Verdict } from "#adapter/load/loop.ts"
import type { ApplyBytes } from "#adapter/load/size.ts"
import { creditMapMostBytes, type DocOrdinal, docOrdinal } from "#compiler/plan/load.ts"

type Situation =
	| "every document stored"
	| "refused by its binding"
	| "refused by its apply"
	| "skipped behind a refused unit"
	| "an apply after a refusal"
	| "an apply ended by the server's cut"
	| "an apply cut again at its measure"
	| "an apply cut again past its second document"
	| "more than one apply"

/** The bound of an apply's change's map in the box: more than any one document's share (`Doc` derived). */
const derivedBound = 12

/**
 * One document: its bytes, its map bytes, its key, its share of its apply's change's map (`derived`), and its fate when
 * applied alone after the ones before it.
 */
interface Doc {
	readonly bytes: number
	readonly mapBytes: number
	readonly key: number
	readonly derived: number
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
	derived: int(1, 7)(source),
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

/**
 * The serial order, each document applied alone after the ones before it: refused by its binding; skipped where its
 * key is a key a document refused by its apply before it writes (`by`, that document); else refused by its apply, its
 * key marked; else stored.
 */
const serial = (documents: ReadonlyArray<Doc>): ReadonlyArray<Verdict<"bound", "applied">> => {
	const marked = new Map<number, DocOrdinal>()
	return Arr.map(documents, (d, at): Verdict<"bound", "applied"> => {
		if (d.fate === "bound") {
			return { kind: "bound", refusal: "bound" }
		}
		const by = marked.get(d.key)
		if (by !== undefined) {
			return { kind: "skipped", by }
		}
		if (d.fate === "applied") {
			marked.set(d.key, docOrdinal(at))
			return { kind: "refused", refusal: "applied" }
		}
		return { kind: "stored" }
	})
}

/** The place in `run` of the document at `at`, the documents a recut there retakes. */
const upToRecut = (run: ReadonlyArray<{ readonly at: number }>, at: number): number =>
	Arr.takeWhile(run, (b) => b.at !== at).length

/** A bound document: its ordinal, bytes and map bytes. */
interface Bound {
	readonly at: number
	readonly bytes: number
	readonly mapBytes: number
}

/**
 * One apply of `run` as its server answers it: the least document refused by its apply, unless the server's cut, the
 * least document after the first whose key an earlier document of the apply writes, or its measure, the least document
 * at which the run's shares pass `derivedBound` (a recut), comes before it.
 */
const served = (documents: ReadonlyArray<Doc>, run: ReadonlyArray<Bound>): Round<"applied"> => {
	const keys = new Set<number>()
	let derived = 0
	for (const b of run) {
		const d = documents[b.at]
		if (d === undefined) {
			return assert.fail(`an apply of document ${b.at}, past the load`)
		}
		if (keys.has(d.key)) {
			return { kind: "ended", at: docOrdinal(b.at) }
		}
		derived += d.derived
		if (derived > derivedBound) {
			return { kind: "recut", at: docOrdinal(b.at) }
		}
		if (d.fate === "applied") {
			return { kind: "refused", at: docOrdinal(b.at), refusal: "applied" }
		}
		keys.add(d.key)
	}
	return { kind: "applied" }
}

export const aLoadsLoopAnswersAsItsDocumentsInSerialOrderAndEveryApplyProgresses = property.explore(
	loopCaseGen,
	{
		needs: {},
		situations: [
			"every document stored",
			"refused by its binding",
			"refused by its apply",
			"skipped behind a refused unit",
			"an apply after a refusal",
			"an apply ended by the server's cut",
			"an apply cut again at its measure",
			"an apply cut again past its second document",
			"more than one apply"
		],
		check: (_, c: Case<Situation>) => (loop: LoopCase) =>
			Effect.gen(function* () {
				const expected = serial(loop.documents)
				/** The verdicts before `at` a report states, held to the serial order's. */
				const reported = (
					answered: ReadonlyArray<Verdict<"bound", "applied">>,
					what: string
				): void =>
					assert.deepEqual(
						answered,
						expected.slice(0, answered.length),
						`${what} states the serial order's verdicts`
					)
				const stored: Array<number> = []
				let applies = 0
				let refusals = 0
				/** After a recut, the documents the next apply takes, exactly: the recut's before its measure's place. */
				let retake:
					| { readonly kind: "none" }
					| { readonly kind: "retake"; readonly ats: ReadonlyArray<number> } = {
					kind: "none"
				}
				let round = 0
				let binding = 0
				const verdicts = yield* loadLoop<Bound, number, "bound", "applied", never>({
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
					bind: (from, count, answered) =>
						Effect.sync(() => {
							reported(answered, "a binding's report")
							return Arr.map(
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
						}),
					ordinalOf: (b) => docOrdinal(b.at),
					keysOf: (b) => [loop.documents[b.at]?.key ?? -1],
					apply: (run, reach, answeredTo) =>
						Effect.sync(() => {
							applies += 1
							assert.ok(
								applies <= 2 * loop.documents.length,
								`apply ${applies} of a load of ${loop.documents.length} documents: every apply moves the load on`
							)
							const taken: ReadonlyArray<number> = Arr.map(run, (b) => b.at)
							if (retake.kind === "retake") {
								assert.deepEqual(
									taken,
									retake.ats,
									"an apply after a recut takes exactly the documents before its measure's place"
								)
							}
							if (refusals > 0) {
								c.note("an apply after a refusal")
							}
							const first = run[0].at
							assert.ok(
								Arr.every(run, (b, i) => i === 0 || (run[i - 1]?.at ?? first) < b.at),
								"an apply's documents ascend"
							)
							reported(answeredTo(docOrdinal(first)), "an apply's report")
							assert.equal(
								answeredTo(docOrdinal(first)).length,
								first,
								"an apply reports every document before it"
							)
							if (reach === "input") {
								assert.ok(
									Arr.every(
										expected.slice((run.at(-1)?.at ?? first) + 1),
										(v) => v.kind === "bound" || v.kind === "skipped"
									),
									"an apply that reaches the input leaves no document after it to apply"
								)
							}
							const answer = served(loop.documents, run)
							const place =
								answer.kind === "applied"
									? run.length
									: Arr.findFirstIndex(run, (b) => b.at === answer.at)
							const upTo =
								answer.kind === "recut"
									? 0
									: typeof place === "number"
										? place
										: place._tag === "Some"
											? place.value
											: 0
							retake =
								answer.kind === "recut"
									? {
											kind: "retake",
											ats: Arr.map(
												Arr.takeWhile(run, (b) => b.at !== answer.at),
												(b) => b.at
											)
										}
									: { kind: "none" }
							if (answer.kind === "recut") {
								c.note("an apply cut again at its measure")
								if (upToRecut(run, answer.at) >= 2) {
									c.note("an apply cut again past its second document")
								}
							}
							for (const b of Arr.take(run, upTo)) {
								stored.push(b.at)
							}
							if (answer.kind === "ended") {
								c.note("an apply ended by the server's cut")
							}
							if (answer.kind === "refused") {
								refusals += 1
							}
							return answer
						})
				})
				assert.deepEqual(
					verdicts,
					expected,
					"the loop answers each document as the serial order does"
				)
				assert.deepEqual(
					stored,
					Arr.flatMap(expected, (v, i) => (v.kind === "stored" ? [i] : [])),
					"every stored document stored once, in order"
				)
				for (const v of expected) {
					switch (v.kind) {
						case "stored":
							break
						case "bound":
							c.note("refused by its binding")
							break
						case "refused":
							c.note("refused by its apply")
							break
						case "skipped":
							c.note("skipped behind a refused unit")
							break
					}
				}
				if (Arr.every(expected, (v) => v.kind === "stored")) {
					c.note("every document stored")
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
				original: '\t\t\t\t? { kind: "recut", most: at }',
				replacement: '\t\t\t\t? { kind: "recut", most: Math.max(1, Math.floor(at / 2)) }',
				why: "A recut that halves where its measure gives the exact cut: the next apply takes fewer documents than fit; the property sees an apply after a recut take other than the documents before its measure's place."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: '\t\t\t\t? { kind: "recut", most: at }',
				replacement: '\t\t\t\t? { kind: "recut", most: at + 1 }',
				why: "A recut off by one: the next apply takes the document its measure passed the bound at, and is cut again at it, for ever; the property sees an apply after a recut take one document too many."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: '\t\t\t\t? { kind: "stored", stored: at }',
				replacement: '\t\t\t\t? { kind: "stored", stored: at - 1 }',
				why: "An apply the server's cut ended answers one document fewer than it stored: a cut at its second document moves the load nowhere, and the next apply resends the same documents, for ever; the property sees more applies than documents."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: ": cut(bytes, queue))",
				replacement: ": cut(bytes, queue) - 1)",
				why: "A cut that may take no document: an unmeasured round's apply of one document takes none; the property sees the loop's defect, a cut of no document of those bound."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: "\t\t\t\t\tmarked.set(key, at)",
				replacement: "\t\t\t\t\tmarked.delete(key)",
				why: "A refusal that marks none of its keys: a later document of the refused unit is applied, not skipped; the property sees a verdict the serial order does not answer."
			},
			{
				file: "packages/grizzle/src/adapter/load/loop.ts",
				original: '? "input" : "sized"',
				replacement: '? "input" : "input"',
				why: "Every apply said to reach the input: one its bytes cut before documents still to apply reports it the last; the property sees an apply reaching the input with a document after it to apply."
			}
		]
	}
)
