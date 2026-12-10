import { CallCounter, processCalls } from "@bjornpagen/testing/calls"
import { census } from "@bjornpagen/testing/census"
import { isolate } from "@bjornpagen/testing/isolate"
import { Effect } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import { DagTemplates } from "#compiler/ir/dag-digest.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	boundTakeWriteOf,
	chainWriteOf,
	readersOf,
	Shared
} from "#test/support/unit/write/shared-imports.fixtures.ts"
import {
	compiledSketch,
	freshSubject,
	type Sketch
} from "#test/unit/write/readback-placement.fixtures.ts"

/**
 * What compile-templates.test.ts reads, run in an isolate of its own (`@bjornpagen/testing/isolate`), which holds the
 * write's compile, the box's writes and the case's compile alone, so its counts scan that heap, and its observation of
 * the template stores patches that isolate's DagTemplates, and nothing its worker ran before.
 */

/**
 * The CPU the isolate's open may spend (property.ts Need budget): its thread started and this module imported there,
 * the write's compile, the box's writes, the call counter and effect.
 *
 * @limitKind measured
 * @owner test/unit/write/compile-templates.test.ts's isolate
 * @unit milliseconds of CPU
 * @scope each open of the isolate on a worker
 * @evidence ~/.cache/grizzle/T-HEAPISO-scratch/probe2.mjs over this module (lane P-HEAPMODS): imported, it holds a
 *   46.9 MB heap, a count over it 647 ms of CPU at load average ~50; a worker thread importing grizzle's whole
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
export const compileTemplates = isolate(import.meta.url, isolateBudgetMillis)

/** A case's write: the shared-imports writes over Shared, or a read-back's write. */
export type Shape =
	| "one reader of a call"
	| "eight readers of a call"
	| "a chain of eight levels"
	| "eight readers of a bound take"
	| "a read-back compiled first"
	| "a read-back compiled again"

/** A read-back of M's insertion's added side, riding the insertion. */
const readBack: Sketch = {
	op: "insert",
	beside: false,
	again: false,
	sides: "added",
	other: "A",
	written: "none",
	reads: "nothing"
}

/**
 * A case's compile, run where its templates are counted: the write's, or a read-back's first or second over one subject,
 * whose value holds the subject, under whose names its read-backs' programs are kept.
 */
const compileOf = (shape: Shape): { readonly compile: () => unknown } => {
	const over = (schema: FixtureSchema, change: unknown) => {
		const reality = writeOver(succeeded(testArtifacts(schema, testCompile)))
		const desc = descOf(change)
		return { compile: () => succeeded(compileWrite(checking(schema), desc, reality)) }
	}
	switch (shape) {
		case "one reader of a call":
			return over(Shared, readersOf(1))
		case "eight readers of a call":
			return over(Shared, readersOf(8))
		case "a chain of eight levels":
			return over(Shared, chainWriteOf(8))
		case "eight readers of a bound take":
			return over(Shared, boundTakeWriteOf(8))
		case "a read-back compiled first": {
			const at = freshSubject()
			return { compile: () => [succeeded(compiledSketch(readBack, at)), at] }
		}
		case "a read-back compiled again": {
			const at = freshSubject()
			succeeded(compiledSketch(readBack, at))
			return { compile: () => [succeeded(compiledSketch(readBack, at)), at] }
		}
	}
}

const digests = "packages/engine/src/ir/dag-digest.ts"

/** The template stores alive, counted by V8 after a full collection. */
const storesAlive = (): number => census({ dagTemplates: DagTemplates }).dagTemplates

/**
 * The reads of a store's `name` method observed into `read`, each read's node or expression, until the returned
 * restoration: the method replaced on DagTemplates' prototype by one adding its argument and calling it.
 */
const observed = (name: "node" | "expr", read: Set<object>): (() => void) => {
	const original: unknown = Reflect.get(DagTemplates.prototype, name)
	if (typeof original !== "function") {
		throw new TypeError(`DagTemplates' ${name} is a method`)
	}
	Reflect.set(DagTemplates.prototype, name, function (this: DagTemplates, part: object): unknown {
		read.add(part)
		const template: unknown = Reflect.apply(original, this, [part])
		return template
	})
	return () => {
		Reflect.set(DagTemplates.prototype, name, original)
	}
}

/**
 * The templates `compile` writes, and the nodes and expressions whose templates it reads from any store, each once: the
 * stores' reads observed while it runs (DagTemplates `node` and `expr`), and restored after; with its value.
 */
const templatesOf = (compile: () => unknown) =>
	Effect.acquireUseRelease(
		Effect.sync(() => {
			const read = new Set<object>()
			return { read, restore: [observed("node", read), observed("expr", read)] }
		}),
		({ read }) =>
			Effect.map(
				callCounts(Effect.sync(compile), {
					nodes: { file: digests, name: "nodeTemplateOf" },
					exprs: { file: digests, name: "exprTemplateOf" },
					evaluations: {
						file: "packages/engine/src/lower/conservative/call/keys.ts",
						name: "evaluationDigest"
					},
					queries: { file: "packages/engine/src/write/readback/lower.ts", name: "equals" },
					kept: { file: "packages/engine/src/write/readback/lower.ts", name: "loweredAfresh" },
					shares: { file: digests, name: "key" }
				}),
				([value, counts]) => ({
					value,
					written: counts.nodes + counts.exprs,
					read: read.size,
					counts
				})
			),
		({ restore }) =>
			Effect.sync(() => {
				for (const undo of restore) {
					undo()
				}
			})
	)

/** What a case's compile showed: the stores alive before and after it, its value held, its templates and its calls. */
interface Templated {
	readonly before: number
	readonly after: number
	readonly held: boolean
	readonly written: number
	readonly read: number
	readonly counts: Readonly<Record<"evaluations" | "queries" | "kept" | "shares", number>>
}

/**
 * A case's compile, its templates written and read and its calls counted (templatesOf), and the template stores alive
 * before it and once it is compiled, its value held. Its shape and answer are the test's own data, through the trusted
 * door both ways.
 */
export const templated = compileTemplates.entry(
	{ value: trusted<Shape>, answer: trusted<Templated> },
	(shape) => {
		const { compile } = compileOf(shape)
		const before = storesAlive()
		const { value, written, read, counts } = Effect.runSync(
			templatesOf(compile).pipe(Effect.provideService(CallCounter, processCalls))
		)
		const after = storesAlive()
		return {
			before,
			after,
			held: value !== undefined,
			written,
			read,
			counts: {
				evaluations: counts.evaluations,
				queries: counts.queries,
				kept: counts.kept,
				shares: counts.shares
			}
		}
	}
)
