/**
 * A load's ingest pool (adapter/load/ingest-pool.ts) runs its children as processes, each child's heap bounded to an
 * equal share of the load's room, starting one and growing only to as many as a bind's documents share, at most its
 * processors; where the first child's first run measures one document's need above its share, the pool narrows to as
 * many children as the room holds needs and restarts its first at the larger share; a child that exits fails the runs
 * it holds and every bind after with the typed IngestDied, naming its exit.
 *
 * Each case, a pool of the stand-in child (ingest-pool-child.ts), whose answers name the child and its heap limit,
 * over a room of 400 MiB and 4 processors (a share of 100 MiB): `one`, each document reporting 1 MiB, two binds of one
 * document; `grow`, two binds of 4 documents; `shrink`, each reporting 150 MiB, so one document's need is above the
 * share and the room holds 2; `death`, a document of the second bind ending its child. The pool's children are counted
 * as the test process's live children (/proc).
 *
 * Oracle: the specification: the first bind on one child at the widest share; a load of one document on one child
 * whatever the processors; the second bind of 4 spread over every child of the pool at its share, the first among them
 * where the pool did not narrow and none of the first where it did; a dead child's run and the next bind failing
 * IngestDied with its exit code.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	type IngestAnswer,
	IngestDied,
	ingestPool,
	type IngestRoom
} from "#adapter/load/ingest-pool.ts"
import { docOrdinal } from "#compiler/load/types.ts"
import {
	type ChildRefusal,
	type ChildStart,
	diedCode
} from "#test/unit/load/ingest-pool-child.fixtures.ts"

const situations = ["one", "grow", "shrink", "death"] as const
type Situation = (typeof situations)[number]

const mebibyte = 2 ** 20

/** The room every case gives its pool: 400 MiB over 4 processors, a share of 100 MiB. */
const room: IngestRoom = { processors: 4, bytes: 400 * mebibyte, execArgv: [] }

const fs = process.getBuiltinModule("node:fs")

/** The test process's live child processes running the stand-in child, read from /proc. */
const liveChildren = (): number =>
	Arr.filter(
		Arr.flatMap(fs.readdirSync(`/proc/${String(process.pid)}/task`), (task) =>
			Arr.filter(
				Str.split(" ")(
					fs.readFileSync(`/proc/${String(process.pid)}/task/${task}/children`, "utf8")
				),
				Str.isNonEmpty
			)
		),
		(pid) => {
			const cmdline = `/proc/${pid}/cmdline`
			return fs.existsSync(cmdline) && Str.includes("ingest-pool-child")(fs.readFileSync(cmdline, "utf8"))
		}
	).length

const child = new URL("./ingest-pool-child.ts", import.meta.url)

/** Each case's start: each document's reported heap, and the text that ends its child. */
const startOf = (situation: Situation): ChildStart => ({
	perDocument: (situation === "shrink" ? 150 : 1) * mebibyte,
	dies: "dies"
})

/** The children a bind's answers name, each once, with the heap limit each runs under. */
const childrenOf = (
	answers: IngestAnswer<ChildRefusal>["documents"]
): ReadonlyArray<ChildRefusal> =>
	Arr.dedupeWith(
		Arr.flatMap(answers, (a) => (a.kind === "refused" ? [a.refusal] : [])),
		(x, y) => x.pid === y.pid
	)

/** A pool grows to its share, shrinks where one document needs more than its share, and fails a child's exit typed. */
export const anIngestPoolBoundsEachChildToItsShareShrinksToTheMeasuredNeedAndFailsAChildsExitTyped =
	property.exhaust(
		finite((source): Situation => source.draw(element(situations))),
		{
			needs: {},
			situations: ["one", "grow", "shrink", "death"] satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (situation) =>
				Effect.gen(function* () {
					c.note(situation)
					const pool = yield* ingestPool<ChildRefusal>(child, startOf(situation), room)
					if (situation === "one") {
						yield* pool.bind(docOrdinal(0), ["a"])
						yield* pool.bind(docOrdinal(1), ["b"])
						assert.equal(liveChildren(), 1, "a load of one document at a time starts one child")
						yield* pool.close
						return
					}
					const firstAnswers = yield* pool.bind(docOrdinal(0), ["a", "b", "c", "d"])
					const first = childrenOf(firstAnswers)
					assert.deepEqual(
						Arr.map(first, (x) => x.limit),
						["--max-old-space-size=100"],
						"the first bind runs on one child at the widest share"
					)
					if (situation === "death") {
						const died = yield* Effect.flip(pool.bind(docOrdinal(4), ["e", "dies", "g", "h"]))
						assert.ok(died instanceof IngestDied, "a child's exit fails its run typed")
						assert.deepEqual(died.exit, { kind: "code", code: diedCode })
						const after = yield* Effect.flip(pool.bind(docOrdinal(8), ["i", "j", "k", "l"]))
						assert.deepEqual(
							after.exit,
							{ kind: "code", code: diedCode },
							"every bind after fails so"
						)
					} else {
						const secondAnswers = yield* pool.bind(docOrdinal(4), ["e", "f", "g", "h"])
						const second = childrenOf(secondAnswers)
						const shrunk = situation === "shrink"
						assert.equal(second.length, shrunk ? 2 : 4, "the pool's children")
						assert.equal(liveChildren(), shrunk ? 2 : 4, "the pool starts no child a bind did not share")
						assert.deepEqual(
							Arr.dedupe(Arr.map(second, (x) => x.limit)),
							[shrunk ? "--max-old-space-size=200" : "--max-old-space-size=100"],
							"each child at its share"
						)
						assert.equal(
							Arr.some(second, (x) => x.pid === first[0]?.pid),
							!shrunk,
							"a shrunk pool restarts its first child"
						)
					}
					yield* pool.close
				}),
			oracle: {
				kind: "specification",
				name: "ingest-pool.ts: one child, grown to min(a bind's documents, processors, room over need) children at the room over the widest, its first replaced where the first run's need per document is above its share, a child's exit IngestDied for its runs and every bind after"
			},
			box: "a pool of the stand-in child over 400 MiB and 4 processors: one document at a time, growing, narrowing, a child dying",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/load/ingest-pool.ts",
					original:
						"\t\t\t\tconst wanted = Num.clamp(documents.length, { minimum: 1, maximum: widest })\n",
					replacement: "\t\t\t\tconst wanted = widest\n",
					why: "The pool starts as many children as the processors allow for any bind: a load of one document at a time starts 4, where 1 binds it (64 Node starts a session on this machine)."
				},
				{
					file: "packages/grizzle/src/adapter/load/ingest-pool.ts",
					original:
						"\t\t\t\tconst widest = Num.clamp(Math.floor(room.bytes / need), { minimum: 1, maximum: processors })\n",
					replacement: "\t\t\t\tconst widest = processors\n",
					why: "The pool never shrinks: a document needing more than its share runs on 4 children at 100 MiB each, where 2 at 200 MiB hold it; the shrink case finds 4 children."
				},
				{
					file: "packages/grizzle/src/adapter/load/ingest-pool.ts",
					original:
						"\t\t\t\tresume(new IngestDied({ exit, runs: this.#pending.size }).pipe(Effect.fail))\n",
					replacement:
						"\t\t\t\tresume(new IngestDied({ exit, runs: this.#pending.size }).pipe(Effect.die))\n",
					why: "A child's exit fails its runs as a defect, not the typed IngestDied the runner reads to end its load; the death case dies instead of failing typed."
				}
			]
		}
	)
