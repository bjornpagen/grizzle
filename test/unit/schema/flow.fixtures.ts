/**
 * What flow.test.ts reads: context-leak cases and request-relation lowering fixtures.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type { Change, Source } from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

/** Where a flow term reads outside its context, or none (the control). */
export const leaks = [
	"none",
	"a start's handle read by an edge",
	"a sequence's element read outside its each",
	"a relation's attribute bound to a spawn"
] as const
type Leak = (typeof leaks)[number]

/**
 * A flow whose edge spawns with a term of `leak`: each handle is its context's, so a term carried out of its callback,
 * or one reading a relation, is refused GZ0103 at the declaration it lands in; with none, the flow is described.
 */
export const leakRefused = (leak: Leak) =>
	Effect.sync(() => {
		const Code = g.refinement("LeakCode", g.str.bytes(32))
		const Shelf = g.relation("LeakShelf", { code: Code }, (s) => [s.code])
		const Leaks = g.schema("Leaks", [Shelf], [])
		const writer = g.principal("leakWriter", Leaks, [], [], [], [], [], [], [], [])
		const settled = {
			error: den.never,
			uses: [],
			retry: den.untilSettled,
			waits: den.once,
			commit: den.commitsNothing
		} as const
		const Keep = den.task("LeakKeep", {
			input: den.payload({ code: den.flat(Code) }),
			output: den.payload({ codes: den.sequenceOf(Code) }),
			reads: () => [],
			awaits: () => [],
			founded: () => [],
			due: () => den.dueWhenSpawned,
			...settled
		})
		const started: Array<den.Attr<(typeof Code)["ty"], "code", "input">> = []
		const Start = den.group("LeakStart", {
			input: den.payload({ code: den.flat(Code) }),
			start: (input) => {
				started.push(input.code)
				return [Keep.of({ code: input.code })]
			},
			finish: { reads: [Keep], output: den.nothing, ...settled }
		})
		const startedCode = Option.getOrElse(Arr.head(started), () => assert.fail("the start ran"))
		const Again = den.edge("LeakAgain", Keep, Keep, (input, output) => {
			const seen: Array<den.Attr<(typeof Code)["ty"], "element", "element">> = []
			const each = den.each(output.codes, (code) => {
				seen.push(code)
				return Keep.of({ code })
			})
			const element = Option.getOrElse(Arr.head(seen), () => assert.fail("the each ran"))
			const code =
				leak === "a start's handle read by an edge"
					? startedCode
					: leak === "a sequence's element read outside its each"
						? element
						: leak === "a relation's attribute bound to a spawn"
							? Shelf.row.code
							: input.code
			return [each, Keep.of({ code })]
		})
		const Root = den.root("LeakRoot", {
			entry: den.commanded(den.given),
			input: den.payload({ code: den.flat(Code) }),
			start: (input) => [Start.of({ code: input.code })],
			finish: { reads: [Start], output: den.nothing, ...settled },
			exclusive: () => den.shared,
			window: den.always,
			precondition: den.noPrecondition
		})
		const flow = den.flow("Leak", Leaks, {
			writer,
			tasks: [Keep],
			groups: [Start],
			roots: [Root],
			edges: [Again],
			resources: [],
			pauseHandles: []
		})
		const described = descOf(repoRoot, [
			{ module: "leak.schema.ts", export: "Leaks", value: Leaks },
			{ module: "leak.schema.ts", export: "writer", value: writer },
			{ module: "leak.schema.ts", export: "flow", value: flow }
		])
		const codes = described.kind === "refused" ? Arr.map(described.refusals, (r) => r.code) : []
		assert.deepEqual(codes, leak === "none" ? [] : ["GZ0103"], `${leak}: its refusals`)
	})

const RequestCode = g.refinement("RequestCode", g.str.bytes(32))
const RequestShelf = g.relation("RequestShelf", { code: RequestCode }, (s) => [s.code])
const Requesting = g.schema("Requesting", [RequestShelf], [])
const RequestKeep = den.task("RequestKeep", {
	input: den.nothing,
	output: den.nothing,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	commit: den.commitsNothing
})

/** A given root whose input holds a flat attribute, a sequence of values and a sequence of tuples. */
const Requested = den.root("RequestedRoot", {
	entry: den.commanded(den.given),
	input: den.payload({
		code: den.flat(RequestCode),
		codes: den.sequenceOf(RequestCode),
		marks: den.sequenceOfTuples({ code: RequestCode, at: g.timestamp })
	}),
	start: () => [RequestKeep.of({})],
	finish: {
		reads: [RequestKeep],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.once,
		commit: den.commitsNothing
	},
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

/** One request relation of a root, and the target den names it by. */
interface RequestWrite {
	readonly handle: den.Requests<{ readonly key: typeof g.str.any }>
	readonly target: Change["target"]
}

/** The root's request relations, as it declares them: its own, and one per sequence attribute of its input. */
export const requestWrites: readonly [RequestWrite, ...Array<RequestWrite>] = [
	{ handle: Requested.requests, target: { kind: "request", root: Requested.name } },
	...Arr.map(Rec.toEntries(Requested.requestsOf), ([field, handle]): RequestWrite => ({
		handle,
		target: { kind: "requestSequence", root: Requested.name, field }
	}))
]

/**
 * An update program inserting into a request relation and reading it back lowers the insert to a change whose target,
 * and the read's atom to a source, is the relation's root (and sequence field), never a name a layer declares.
 */
export const theRequestIsLoweredByItsRoot = (w: RequestWrite) =>
	Effect.sync(() => {
		const program = g.updateProgram(
			"enqueueRequests",
			Requesting,
			g.call,
			g
				.transition(Requesting)
				.params({ rows: g.tuplesOf(w.handle) })
				.changes((u, p) => [
					u.insert(w.handle, p.rows),
					u.readBack("requested", (q) =>
						q.rule((r) => {
							const { key } = r.vars({ request: w.handle }).request
							return r.atom(w.handle, { key }).project({ key })
						})
					)
				]),
			[],
			[],
			() => []
		)
		const described = descOf(repoRoot, [
			{ module: "requests.schema.ts", export: "Requesting", value: Requesting },
			{ module: "requests.schema.ts", export: "program", value: program }
		])
		if (described.kind === "refused") {
			return assert.fail(
				`refused: ${Arr.join(
					Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
					"; "
				)}`
			)
		}
		const lowered = Arr.flatMap(described.inputs, (i) =>
			Arr.flatMap(i.description.schemas, (s) => s.updatePrograms)
		)
		assert.deepEqual(
			Arr.flatMap(lowered, (p) =>
				Arr.flatMap(p.strata, (s) => Arr.map(s.changes, (c) => c.target))
			),
			[w.target],
			"the insert's target"
		)
		assert.deepEqual(
			Arr.flatMap(lowered, (p) =>
				Arr.flatMap(p.reads, (r) =>
					r.body.kind === "rules"
						? Arr.flatMap(r.body.arms, (arm) => Arr.map(arm.atoms, (a): Source => a.source))
						: []
				)
			),
			[w.target],
			"the read's atom source"
		)
	})
