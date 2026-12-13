/**
 * The stand-in ingest child ingest-pool.test.ts forks (ingest-pool-child.fixtures.ts): the pool's protocol, each
 * document refused naming this child and its heap limit.
 *
 * @module
 */
import { getHeapStatistics } from "node:v8"
import { Array as Arr, Option, String as Str } from "effect"
import {
	type ChildRefusal,
	type ChildStart,
	diedCode
} from "#test/unit/load/ingest-pool-child.fixtures.ts"

const limitOf = (): string =>
	Option.getOrElse(
		Arr.findFirst(process.execArgv, Str.startsWith("--max-old-space-size=")),
		() => "none"
	)

/** Answers the pool: its start once, then each run. */
const serve = (): void => {
	const held: { start: ChildStart; base: number } = { start: { perDocument: 0, dies: "" }, base: 0 }
	process.on(
		"message",
		(
			m:
				| { readonly kind: "start"; readonly start: ChildStart }
				| {
						readonly kind: "run"
						readonly id: number
						readonly first: number
						readonly documents: ReadonlyArray<string>
				  }
		) => {
			if (m.kind === "start") {
				held.start = m.start
				held.base = getHeapStatistics().total_heap_size
				process.send?.({ kind: "ready", heapBytes: held.base })
				return
			}
			if (m.documents.includes(held.start.dies)) {
				process.exit(diedCode)
			}
			process.send?.({
				kind: "answer",
				id: m.id,
				heapBytes: held.base + m.documents.length * held.start.perDocument,
				documents: Arr.map(m.documents, (_, i) => ({
					kind: "refused",
					document: m.first + i,
					refusal: { pid: process.pid, limit: limitOf() } satisfies ChildRefusal
				}))
			})
		}
	)
}

serve()
