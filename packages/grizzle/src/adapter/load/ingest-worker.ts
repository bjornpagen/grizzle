/**
 * A child process of a load's ingest pool (ingest-pool.ts), forked with its heap bounded to its share of the room its
 * pool was given: its first message is its IngestStart (bind.ts: the load file, the contexts the apply's claims hold,
 * which pick its form as the runner picks it, and the caller's facts module), on which it loads its form and the facts
 * module and answers `ready` with the heap it then holds; then it binds each run of documents a message hands it
 * through the load's one binding path (bind.ts bindLoadDocument) and answers each bound, or why its binding refused it,
 * in the order it was handed them, with the heap it holds right after (v8 getHeapStatistics `total_heap_size`), which
 * sizes the pool. A child of its own process holds a V8 heap of its own, so no other heap of its caller's, which may
 * grow while a load runs, shares its bound.
 */
import { getHeapStatistics } from "node:v8"
import { Array as Arr, Effect, Result } from "effect"
import {
	bindLoadDocument,
	type FactsOf,
	type IngestStart,
	type LoadBindRefusal,
	type LoadForm,
	loadForm
} from "#adapter/load/bind.ts"
import type { IngestMessage, IngestRequest } from "#adapter/load/ingest-pool.ts"
import { docOrdinal } from "#compiler/plan/load.ts"

/** What the child binds with once started: its form and its caller's facts reader. */
interface Started {
	readonly loaded: LoadForm
	readonly factsOf: FactsOf
}

/** The child's one answer to its parent, over the IPC channel its fork opened. */
const answer = (message: IngestMessage<LoadBindRefusal>): void => {
	process.send?.(message)
}

/** The child's start, once its first message has come: what every run after it binds with. */
let started: Promise<Started> | undefined

/** Loads the start's form and facts module, then answers `ready`. */
const begin = (start: IngestStart): Promise<Started> =>
	Effect.runPromise(
		Effect.gen(function* () {
			const { facts: factsOf }: { readonly facts: FactsOf } = yield* Effect.promise(() => import(start.facts))
			const loaded = loadForm(start.load, new Set(start.present))
			answer({ kind: "ready", heapBytes: getHeapStatistics().total_heap_size })
			return { loaded, factsOf }
		})
	)

process.on("message", (request: IngestRequest) => {
	switch (request.kind) {
		case "start":
			started = begin(request.start as IngestStart)
			return
		case "run":
			void started?.then(({ loaded, factsOf }) => {
				const documents = Arr.map(request.documents, (text, i) => {
					const document = docOrdinal(request.first + i)
					const bound = bindLoadDocument(loaded, factsOf, text, document)
					return Result.isSuccess(bound)
						? ({ kind: "bound", document: bound.success } as const)
						: ({ kind: "refused", document, refusal: bound.failure } as const)
				})
				answer({
					kind: "answer",
					id: request.id,
					heapBytes: getHeapStatistics().total_heap_size,
					documents
				})
			})
	}
})
