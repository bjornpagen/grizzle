/**
 * What flow.test.ts reads: metis's two carved Blueprint flows in the TypeScript API, and den's fixtures of them
 * (compiler/test/den/fixtures/{release,pool}-carved.desc), whose request goldens den's test checks.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type { Change, CompileInput, Source } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import * as analyticsRefresh from "#test/unit/schema/fixtures/analytics-refresh.schema.ts"
import * as installationRefresh from "#test/unit/schema/fixtures/installation-refresh.schema.ts"
import * as mediaCopy from "#test/unit/schema/fixtures/media-copy.schema.ts"
import * as mediaGrant from "#test/unit/schema/fixtures/media-grant.schema.ts"
import * as poolCarved from "#test/unit/schema/fixtures/pool-carved.schema.ts"
import * as releaseCarved from "#test/unit/schema/fixtures/release-carved.schema.ts"
import * as rollup from "#test/unit/schema/fixtures/rollup.schema.ts"
import * as speech from "#test/unit/schema/fixtures/speech.schema.ts"
import * as timebackText from "#test/unit/schema/fixtures/timeback-text.schema.ts"

/** A carved flow: its schema module, and den's fixture of it. */
export interface Carved {
	readonly module: string
	readonly exports: Readonly<Record<string, unknown>>
	readonly fixture: string
}

export const carvedFlows: readonly [Carved, Carved] = [
	{
		module: "test/unit/schema/fixtures/release-carved.schema.ts",
		exports: releaseCarved,
		fixture: "compiler/test/den/fixtures/release-carved.desc"
	},
	{
		module: "test/unit/schema/fixtures/pool-carved.schema.ts",
		exports: poolCarved,
		fixture: "compiler/test/den/fixtures/pool-carved.desc"
	}
]

const inputOf = (c: Carved): CompileInput => {
	const exports: ReadonlyArray<ModuleExport> = Arr.map(
		Rec.toEntries(c.exports),
		([name, value]) => ({ module: c.module, export: name, value })
	)
	const described = descOf(repoRoot, exports)
	if (described.kind === "refused") {
		return assert.fail(
			`refused: ${Arr.join(
				Arr.map(described.refusals, (r) => `${r.file}:${r.line} ${r.code} ${r.message}`),
				"; "
			)}`
		)
	}
	assert.equal(described.inputs.length, 1, "one installation")
	return Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
}

/** A compile input's text, canonical. */
const textOf = (input: CompileInput): string => {
	const w = encodeInput(input)
	return w.kind === "text"
		? w.text
		: assert.fail(`refused at ${w.refusal.path}: ${w.refusal.message}`)
}

/**
 * The module's description is den's fixture's, node for node, flows included: the flow den's goldens are taken of is
 * the flow the TypeScript API writes. Both are written canonically beside the fixture's spans and emit map (which name
 * the module), so the texts are equal exactly where the descriptions are.
 */
export const theModuleWritesDensFixture = (c: Carved) =>
	Effect.gen(function* () {
		const text = yield* fileText(joinPath(repoRoot, c.fixture))
		const committed = decodeInput(Str.trim(text))
		if (committed.kind !== "decoded") {
			return assert.fail(`${c.fixture} reads as a compile input`)
		}
		assert.equal(
			textOf({ ...committed.input, description: inputOf(c).description }),
			textOf(committed.input),
			`${c.module} writes ${c.fixture}'s description`
		)
	})

/** Where a flow term reads outside its context, or none (the control). */
export const leaks = [
	"none",
	"a start's handle read by an edge",
	"a sequence's element read outside its each",
	"a relation's attribute bound to a spawn"
] as const
export type Leak = (typeof leaks)[number]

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

/** metis's flows ported to the typed API: each module, by path. */
export const portedFlows = [
	{ module: "test/unit/schema/fixtures/speech.schema.ts", exports: speech, fixture: "" },
	{ module: "test/unit/schema/fixtures/media-grant.schema.ts", exports: mediaGrant, fixture: "" },
	{ module: "test/unit/schema/fixtures/media-copy.schema.ts", exports: mediaCopy, fixture: "" },
	{
		module: "test/unit/schema/fixtures/analytics-refresh.schema.ts",
		exports: analyticsRefresh,
		fixture: ""
	},
	{
		module: "test/unit/schema/fixtures/timeback-text.schema.ts",
		exports: timebackText,
		fixture: ""
	},
	{ module: "test/unit/schema/fixtures/rollup.schema.ts", exports: rollup, fixture: "" },
	{
		module: "test/unit/schema/fixtures/installation-refresh.schema.ts",
		exports: installationRefresh,
		fixture: ""
	}
] as const

/** A ported flow's module is described with no refusal, and its canonical text reads back as itself. */
export const thePortedFlowIsDescribed = (c: Carved) =>
	Effect.sync(() => {
		const text = textOf(inputOf(c))
		const decoded = decodeInput(text)
		if (decoded.kind !== "decoded") {
			return assert.fail(`${c.module}'s text reads back`)
		}
		assert.equal(textOf(decoded.input), text, `${c.module} writes the same bytes again`)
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
export interface RequestWrite {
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
