/**
 * A load's ingest pool (lane BULK-A): child processes, each holding the served login's load program (ingest-worker.ts)
 * and the caller's facts module, so a load binds its documents in parallel: an apply's documents, each the text its
 * caller serialized it to, are cut into one contiguous run per child by their texts' lengths; each child reads each
 * document's call input through its caller's facts module, binds it (engine load/ingest.ts bindDocument) and sends back
 * its rows written; and the main process copies them in document order (load/ingest.ts copyStages). The main process's
 * work per document is its text's copy to a child and its COPY streams' bytes: a document's facts, an object graph
 * whose structured clone costs more than binding it (1.2 ms of main-thread time a 87 KB QTI item document, measured),
 * never cross a process.
 *
 * Processes, not threads: each child's heap is its own, bounded by its own old-generation limit
 * (`--max-old-space-size`), where every thread of one process shares that process's pointer cage. The pool is
 * `min(processors, documents)` children (`IngestRoom`), each bounded to an equal share of the memory the load may take;
 * where the first child's first run measures one document's need (its heap once loaded plus a document's growth) above
 * that share, it shrinks to as many children as the room holds such needs, each a larger share. A child that exits
 * (any code or signal, its heap's limit among them) fails every run it holds and every bind after it with `IngestDied`:
 * a load whose child died ends.
 */
import { fileURLToPath } from "node:url"
import { Array as Arr, Data, Deferred, Effect, Number as Num } from "effect"
import { type BoundDocument, type DocOrdinal, docOrdinal } from "#compiler/plan/change.ts"

/**
 * What the pool sends a child: first its start (`start`, its load and its caller's facts module, as structured clone
 * carries them), then each run of documents it binds (`run`: its id among the child's runs, each document its caller's
 * text of it, the first's ordinal `first`).
 */
export type IngestRequest =
	| { readonly kind: "start"; readonly start: object }
	| {
			readonly kind: "run"
			readonly id: number
			readonly first: DocOrdinal
			readonly documents: ReadonlyArray<string>
	  }

/**
 * A child's answer to a run, by its id, in its order: each document bound, or its ordinal and why it was refused (`R`,
 * its child's refusal, plain data a structured clone carries); and the heap the child holds right after binding the
 * run, before sending (v8 getHeapStatistics `total_heap_size`).
 */
export interface IngestAnswer<R> {
	readonly kind: "answer"
	readonly id: number
	readonly heapBytes: number
	readonly documents: ReadonlyArray<
		| { readonly kind: "bound"; readonly document: BoundDocument }
		| { readonly kind: "refused"; readonly document: DocOrdinal; readonly refusal: R }
	>
}

/**
 * What a child sends: first, once loaded (its facts module imported and its load read), `ready`, the heap it then
 * holds (v8 getHeapStatistics `total_heap_size`); then an answer to each run.
 */
export type IngestMessage<R> =
	| { readonly kind: "ready"; readonly heapBytes: number }
	| IngestAnswer<R>

/**
 * What a load gives its pool: the processors its process may use (`processors`), its documents (`documents`), and the
 * memory its children's heaps may take together (`bytes`), each read where the caller reads its environment.
 */
export interface IngestRoom {
	readonly processors: number
	readonly documents: number
	readonly bytes: number
	/** The Node options each child runs under besides its heap's bound: its caller's own (process.execArgv). */
	readonly execArgv: ReadonlyArray<string>
}

/** How a child ended: its exit code, or the signal that ended it. */
export type IngestExit =
	| { readonly kind: "code"; readonly code: number }
	| { readonly kind: "signal"; readonly signal: string }

/** A child of the pool exited (`exit`) holding `runs` runs: those runs, and every bind after, fail so. */
export class IngestDied extends Data.TaggedError("IngestDied")<{
	readonly exit: IngestExit
	readonly runs: number
}> {}

/**
 * An ingest pool (see the header): `bind` binds a load's documents in parallel, the first's ordinal in its load `first`
 * (load/types.ts DocOrdinal), each next one's the one after; `close` ends its children.
 */
export interface IngestPool<R> {
	readonly bind: (
		first: DocOrdinal,
		documents: ReadonlyArray<string>
	) => Effect.Effect<IngestAnswer<R>["documents"], IngestDied>
	readonly close: Effect.Effect<void>
}

/** A run's outcome as a child resumes it. */
type Resumed<R> = Effect.Effect<IngestAnswer<R>, IngestDied>

/**
 * A child running the module `entry` (ingest-worker.ts) forked under `execArgv`, its heap's old generation limited to
 * `heapBytes`, its messages structured clones (`advanced` serialization), which carry a bound document's typed arrays
 * and maps.
 */
const forked = (entry: URL, execArgv: ReadonlyArray<string>, heapBytes: number) =>
	process.getBuiltinModule("node:child_process").fork(fileURLToPath(entry), [], {
		execArgv: [
			...execArgv,
			`--max-old-space-size=${String(Math.max(1, Math.floor(heapBytes / mebibyte)))}`
		],
		serialization: "advanced"
	})

/** A mebibyte, the unit of V8's old-generation limit. */
const mebibyte = 2 ** 20

/**
 * A child of the pool and its runs in flight, by id: each answer resumes its own run, however many runs the child holds
 * at once (a load binds its next apply while it copies the last); its exit fails every run it holds, and every run sent
 * it after, with IngestDied.
 */
class PoolChild<R> {
	readonly #child: ReturnType<typeof forked>
	readonly #pending = new Map<number, (answer: Resumed<R>) => void>()
	readonly #ready = Promise.withResolvers<number>()
	#next = 0
	#died: { readonly kind: "running" } | { readonly kind: "died"; readonly exit: IngestExit } = {
		kind: "running"
	}
	/** A child running `entry` started with `start` under `execArgv`, its heap's old generation limited to `heapBytes`. */
	constructor(entry: URL, start: object, execArgv: ReadonlyArray<string>, heapBytes: number) {
		this.#child = forked(entry, execArgv, heapBytes)
		this.#child.on("message", (message: IngestMessage<R>) => {
			if (message.kind === "ready") {
				this.#ready.resolve(message.heapBytes)
				return
			}
			const resume = this.#pending.get(message.id)
			this.#pending.delete(message.id)
			resume?.(Effect.succeed(message))
		})
		this.#child.on("exit", (code: number | null, signal: NodeJS.Signals | null) => {
			const exit: IngestExit =
				signal === null ? { kind: "code", code: code ?? 0 } : { kind: "signal", signal }
			this.#died = { kind: "died", exit }
			this.#ready.reject(new IngestDied({ exit, runs: this.#pending.size }))
			for (const resume of this.#pending.values()) {
				resume(new IngestDied({ exit, runs: this.#pending.size }).pipe(Effect.fail))
			}
			this.#pending.clear()
		})
		unheard(this.#ready.promise)
		this.#child.send({ kind: "start", start } satisfies IngestRequest)
	}
	/** The heap the child holds once loaded, the bytes its `ready` names; its exit before then, IngestDied. */
	get ready(): Effect.Effect<number, IngestDied> {
		return Effect.tryPromise({
			try: () => this.#ready.promise,
			catch: (died) =>
				died instanceof IngestDied
					? died
					: new IngestDied({ exit: { kind: "code", code: 1 }, runs: 0 })
		})
	}
	/** One run of documents, its answer; IngestDied where the child has exited, which answers no run again. */
	run(first: DocOrdinal, documents: ReadonlyArray<string>): Resumed<R> {
		return Effect.callback<IngestAnswer<R>, IngestDied>((resume) => {
			if (this.#died.kind === "died") {
				resume(Effect.fail(new IngestDied({ exit: this.#died.exit, runs: 1 })))
				return
			}
			const id = this.#next
			this.#next += 1
			this.#pending.set(id, resume)
			this.#child.send({ kind: "run", id, first, documents } satisfies IngestRequest)
		})
	}
	/** Ends the child. */
	get close(): Effect.Effect<void> {
		return Effect.sync(() => {
			this.#child.kill()
		})
	}
}

/**
 * `promise` heard, so its rejection is no unhandled one: a child's ready, which no bind awaits for any child but the
 * first, rejected where the child exits.
 */
const unheard = (promise: Promise<unknown>): void => {
	promise.then(
		() => undefined,
		() => undefined
	)
}

/**
 * `documents` cut into at most `runs` contiguous runs by their texts' length, each at most the ceiling of their total
 * over `runs` where a text allows, at least one text each: each run's offset among `documents` and its texts.
 */
const runsOf = (
	documents: ReadonlyArray<string>,
	runs: number
): ReadonlyArray<{ readonly at: number; readonly texts: ReadonlyArray<string> }> => {
	const total = Arr.reduce(documents, 0, (sum, text) => sum + text.length)
	const most = Math.ceil(total / Math.max(1, runs))
	const cut: Array<{ readonly at: number; readonly texts: ReadonlyArray<string> }> = []
	let at = 0
	while (at < documents.length) {
		let end = at + 1
		let bytes = documents[at]?.length ?? 0
		const bound = cut.length + 1 === runs ? Number.POSITIVE_INFINITY : most
		while (end < documents.length && bytes + (documents[end]?.length ?? 0) <= bound) {
			bytes += documents[end]?.length ?? 0
			end += 1
		}
		cut.push({ at, texts: documents.slice(at, end) })
		at = end
	}
	return cut
}

/**
 * A pool (see the header) of children, each running `entry` (ingest-worker.ts) started with `start`, its load and its
 * caller's facts module; `R` is what its children refuse a document by. Its size is `min(processors, documents)` of `room`, each child
 * bounded to the room over that; the first child starts alone and binds the first bind's documents, which measures one
 * document's need (its heap once loaded, and its growth over its run, a document's share); where a share is below that
 * need, the pool is as many children as the room holds needs, each its share, the first ended and replaced, since its
 * bound is the smaller share. A bind made while the first runs waits for the pool to grow.
 */
export const ingestPool = <R>(
	entry: URL,
	start: object,
	room: IngestRoom
): Effect.Effect<IngestPool<R>> =>
	Effect.sync(() => {
		const widest = Num.clamp(room.documents, { minimum: 1, maximum: Math.max(1, room.processors) })
		const first = new PoolChild<R>(entry, start, room.execArgv, room.bytes / widest)
		/** The pool's children once the first's first run has sized it. */
		const grown = Deferred.makeUnsafe<ReadonlyArray<PoolChild<R>>, IngestDied>()
		const state: { children: ReadonlyArray<PoolChild<R>>; sizing: boolean } = {
			children: [first],
			sizing: false
		}
		const spread = (
			children: ReadonlyArray<PoolChild<R>>,
			from: DocOrdinal,
			documents: ReadonlyArray<string>
		): Effect.Effect<IngestAnswer<R>["documents"], IngestDied> =>
			Effect.map(
				Effect.forEach(
					Arr.zip(runsOf(documents, children.length), children),
					([run, child]) => child.run(docOrdinal(from + run.at), run.texts),
					{ concurrency: "unbounded" }
				),
				(answers) => Arr.flatMap(answers, (a) => a.documents)
			)
		/** The first bind: the first child alone; its run measures a document's need, the pool sized and grown. */
		const sizing = (from: DocOrdinal, documents: ReadonlyArray<string>) =>
			Effect.gen(function* () {
				const base = yield* first.ready
				const answer = yield* first.run(from, documents)
				const need = base + Math.max(0, answer.heapBytes - base) / Math.max(1, documents.length)
				const size = Num.clamp(Math.floor(room.bytes / need), { minimum: 1, maximum: widest })
				if (size < widest) {
					yield* first.close
				}
				const children = [
					...(size < widest ? [] : [first]),
					...Array.from(
						{ length: size < widest ? size : size - 1 },
						() => new PoolChild<R>(entry, start, room.execArgv, room.bytes / size)
					)
				]
				state.children = children
				Deferred.doneUnsafe(grown, Effect.succeed(children))
				return answer.documents
			}).pipe(
				Effect.onError((cause) =>
					Effect.sync(() => Deferred.doneUnsafe(grown, Effect.failCause(cause)))
				)
			)
		return {
			bind: (from, documents) =>
				Effect.suspend(() => {
					if (!state.sizing) {
						state.sizing = true
						return sizing(from, documents)
					}
					return Deferred.await(grown).pipe(
						Effect.flatMap((children) => spread(children, from, documents))
					)
				}),
			close: Effect.suspend(() =>
				Effect.forEach(state.children, (c) => c.close, { concurrency: "unbounded", discard: true })
			)
		}
	})
