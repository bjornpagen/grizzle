import { queryObjects } from "node:v8"
import { isolate } from "@bjornpagen/testing/isolate"
import { Effect } from "effect"
import { CheckedSchema } from "#compiler/analysis/schema.ts"
import type { Theory } from "#compiler/analysis/theory/theory.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { type TheoryViolations, theoryViolations } from "#compiler/laws/model/violations.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, testArtifacts, testCompile } from "#test/support/compile.ts"
import { Plans, Work } from "#test/support/fixtures/api/work.ts"
import { Shared } from "#test/support/unit/write/shared-imports.fixtures.ts"

/**
 * What violations-held.test.ts reads off a heap, run in an isolate of its own (`@bjornpagen/testing/isolate`), which
 * holds the schema compile (test/support/compile.ts testArtifacts), the box's three schemas and the case's artifacts
 * alone, so its collection is of that heap and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the schema compile, the box's schemas and effect.
 *
 * @limitKind measured
 * @owner test/unit/laws/violations-held.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   45.9 MB heap, a count over it 606 ms of CPU at load average ~50; a worker thread importing grizzle's whole
 *   closed-index test module spent 3.6 s of CPU at load average ~400 (lane T-HEAPISO)
 * @observed 2026-12-02 05:40 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB, shared, Node 26.13.1
 * @workload one thread started and this module imported in it
 * @result this module's closure is a part of the 3.6 s a whole test module took
 * @decision 10 s: past it the open is a runaway, at any load the machine has shown
 * @revalidate a change to what this module imports, a Node upgrade, another machine
 */
const isolateBudgetMillis = 10_000

/** The isolate. */
export const violationsHeld = isolate(import.meta.url, isolateBudgetMillis)

/** A case's schema, by name: Work (a roster, a closed id and keys), Plans (a closed relation) and Shared (bound imports). */
export type Shape = "Work" | "Plans" | "Shared"

const schemaOf = (shape: Shape): FixtureSchema => {
	switch (shape) {
		case "Work":
			return Work
		case "Plans":
			return Plans
		case "Shared":
			return Shared
	}
}

/**
 * The job that made a weak reference ended: V8 keeps a WeakRef's target alive to the end of the job that made it
 * (ECMA-262 AddToKeptObjects), so a collection inside that job never collects it.
 */
const jobEnded = Effect.callback<void>((resume) => {
	setImmediate(() => resume(Effect.void))
})

/** A full collection: V8 collects before it counts (node:v8 queryObjects). */
const collect = (): number => queryObjects(CheckedSchema, { format: "count" })

/** A weak reference to the violation queries one read writes, the read and its result dropped. */
const writtenAndDropped = (checked: CheckedSchema, theory: Theory): WeakRef<TheoryViolations> =>
	new WeakRef(succeeded(theoryViolations(checked, theory)))

/** What a case's read showed: its schema's closed relations, whether its dropped queries were collected, its laws. */
interface Dropped {
	readonly closed: number
	readonly collected: boolean
	readonly laws: number
}

/**
 * A schema compiled to its artifacts, the violation queries of its checked schema and theory written and dropped, held
 * only through a weak reference, and a full collection once the job that made it ended, the artifacts held through it.
 * Its shape and answer are the test's own data, through the trusted door both ways.
 */
export const droppedQueries = violationsHeld.entry(
	{ value: trusted<Shape>, answer: trusted<Dropped> },
	(shape) =>
		Effect.runPromise(
			Effect.gen(function* () {
				const artifacts = succeeded(testArtifacts(schemaOf(shape), testCompile))
				const held = writtenAndDropped(artifacts.laws.checked, artifacts.laws.theory)
				yield* jobEnded
				collect()
				return {
					closed: artifacts.laws.checked.closed.size,
					collected: held.deref() === undefined,
					laws: artifacts.laws.theory.laws.length
				}
			})
		)
)
