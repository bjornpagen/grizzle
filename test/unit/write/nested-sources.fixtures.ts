/** What the properties of nested-sources.test.ts read: its spaces, models and helpers. */

import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"
import { array, type Gen, int, parents } from "@bjornpagen/testing/gen"
import { type Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { accumulated, bytea, drawn as drawnField, natural, int8 } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	fold,
	Monoid,
	mutable,
	on,
	ordered,
	relation,
	schema,
	tree,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import type { FlightStatement, FlightWrite, StageStep } from "#compiler/runtime/write/flight.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { servableWrite } from "#compiler/write/program/served.ts"
import { sentExecution } from "#test/support/arrays.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { offlineFlight } from "#test/support/offline-flight.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf, uuidOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A path, a chunk's body or a line's note: up to eight letters. */
const Letters = str.regex("^[a-z]{0,8}$")

const Package = relation("Package", { id: Id, entries: drawnField(natural) }, ["id"])

const Bin = relation("Bin", { id: Id, n: drawnField(natural), total: accumulated(int8, 0n) }, [
	"id"
])

const Shelf = relation("Shelf", { id: Id, n: drawnField(natural), total: accumulated(int8, 0n) }, [
	"id"
])

const Entry = relation(
	"Entry",
	{
		package: Id,
		at: drawnField(natural),
		path: Letters,
		bin: Id,
		shelf: Id,
		size: int8,
		chunks: drawnField(natural),
		content: bytea
	},
	["package", "path"]
)

const Chunk = relation(
	"Chunk",
	{ package: Id, path: Letters, at: drawnField(natural), body: Letters },
	["package", "path", "at"]
)

const Doc = relation("Doc", { id: Id, lines: drawnField(natural), total: accumulated(int8, 0n) }, [
	"id"
])

const Line = relation(
	"Line",
	{ id: Id, doc: Id, at: drawnField(natural), qty: int8, note: Letters },
	["id"]
)

const Node = relation(
	"Node",
	{
		root: Id,
		parent: drawnField(natural),
		at: drawnField(natural),
		children: drawnField(natural),
		start: drawnField(natural),
		end: drawnField(natural),
		label: int8
	},
	["root", "start"]
)

const binned = counted(on(Entry, "bin"), fin(Bin, "n"))

const shelved = counted(on(Entry, "shelf"), fin(Shelf, "n"))

const lines = ordered(on(Line, "doc", "at"), fin(Doc, "lines"))

const Sources = schema(
	"NestedSources",
	[Package, Bin, Shelf, Entry, Chunk, Doc, Line, Node],
	[
		ordered(on(Entry, "package", "at"), fin(Package, "entries")),
		binned,
		fold(binned, Monoid.sum, on(Entry, "bin", "size"), on(Bin, "id", "total")),
		unit("Row", { id: Id }, "keyed"),
		mutable(Shelf),
		shelved,
		fold(shelved, Monoid.sum, on(Entry, "shelf", "size"), on(Shelf, "id", "total")),
		ordered(on(Chunk, "package", "path", "at"), fin(Entry, "chunks")),
		mutable(Doc),
		lines,
		fold(lines, Monoid.sum, on(Line, "doc", "qty"), on(Doc, "id", "total")),
		tree(Node, "parent", "at", "children")
	]
)

const reality = writeOver(succeeded(testArtifacts(Sources, testCompile)))

/** An entry: its bin and shelf among two each, its size, its bytes' length and each chunk's body length. */
interface EntrySketch {
	readonly bin: number
	readonly shelf: number
	readonly size: number
	readonly content: number
	readonly chunks: ReadonlyArray<number>
}

/** A case: each package's entries, each doc's lines' note lengths, and each tree's parents. */
interface Sketch {
	readonly packages: ReadonlyArray<ReadonlyArray<EntrySketch>>
	readonly docs: ReadonlyArray<ReadonlyArray<number>>
	readonly trees: ReadonlyArray<ReadonlyArray<number>>
}

const entryGen: Gen<EntrySketch> = (source) => ({
	bin: source.draw(int(0, 1)),
	shelf: source.draw(int(0, 1)),
	size: source.draw(int(0, 9)),
	content: source.draw(int(0, 400)),
	chunks: source.draw(array(int(0, 8), { min: 0, max: 2 }))
})

export const sketchGen: Gen<Sketch> = (source) => ({
	packages: source.draw(array(array(entryGen, { min: 0, max: 3 }), { min: 0, max: 2 })),
	docs: source.draw(array(array(int(0, 8), { min: 0, max: 2 }), { min: 0, max: 2 })),
	trees: source.draw(array(parents({ min: 0, max: 3 }), { min: 0, max: 2 }))
})

/** A letter repeated to `length`. */
const lettersOf = (letter: string, length: number): string => Str.repeat(length)(letter)

/** A tree node as its tree's facts nest it: its label and its children. */
interface NodeFact {
	readonly label: bigint
	readonly children: ReadonlyArray<NodeFact>
}

/** A tree's nested facts from its parents (`parents`), node `n` labelled `base + n`. */
const treeFacts = (parentOf: ReadonlyArray<number>, base: number): NodeFact => {
	const kids: Array<Array<number>> = Array.from({ length: parentOf.length + 1 }, () => [])
	for (const [i, p] of parentOf.entries()) {
		defined(kids[p], "a parent").push(i + 1)
	}
	const built = (n: number): NodeFact => ({
		label: BigInt(base + n),
		children: Arr.map(defined(kids[n], "a node's children"), built)
	})
	return built(0)
}

/** The case's ChangeSet: the two bins, its packages with their entries and chunks, its docs with their lines, and its
 * trees, each relation inserted only where the case holds a fact of it. */
const changeOf = (sketch: Sketch) => {
	const bins = Arr.map([0, 1], (b) => ({ id: uuidOf(10 + b) }))
	const packages = Arr.map(sketch.packages, (entriesOf, p) => ({
		id: uuidOf(100 + p),
		entries: Arr.map(entriesOf, (e, i) => ({
			path: lettersOf("p", i + 1),
			bin: uuidOf(10 + e.bin),
			shelf: uuidOf(20 + e.shelf),
			size: BigInt(e.size),
			content: new Uint8Array(e.content).fill((p * 7 + i) % 251),
			chunks: Arr.map(e.chunks, (length) => ({ body: lettersOf("c", length) }))
		}))
	}))
	const docs = Arr.map(sketch.docs, (notes, d) => ({
		id: uuidOf(200 + d),
		lines: Arr.map(notes, (length, i) => ({
			id: uuidOf(300 + 10 * d + i),
			qty: BigInt(i),
			note: lettersOf("n", length)
		}))
	}))
	const roots = Arr.map(sketch.trees, (parentOf, t) => ({
		...treeFacts(parentOf, 400 + 10 * t),
		root: uuidOf(900 + t)
	}))
	const withBins = ChangeSet.empty(Sources).insert(Bin, bins)
	const withPackages = packages.length === 0 ? withBins : withBins.insert(Package, packages)
	const withDocs = docs.length === 0 ? withPackages : withPackages.insert(Doc, docs)
	return roots.length === 0 ? withDocs : withDocs.insert(Node, roots)
}

export type Feature =
	| "several sources in one stratum"
	| "a statement inline"
	| "an owner of no member"

/** A stage's COPY stream, read whole. */
const copyBytes = (step: StageStep): ReadonlyArray<number> => {
	const stream = step.rows.open()
	const bytes: Array<number> = []
	let last = false
	while (!last) {
		const piece = succeeded(stream.next(1 << 16))
		for (const byte of piece.bytes) {
			bytes.push(byte)
		}
		last = piece.last
	}
	return bytes
}

/** The statements a write a case's facts bind sends: lawful by construction, it binds. */
const boundOf = (result: ReturnType<typeof bindWrite>) => {
	const bound = succeeded(result, "the case's facts bind")
	assertVariant(bound, "kind", "bound", "the case's facts are lawful")
	return { sent: bound.sent }
}

/** The header's property over one case. */
export const property = (sketch: Sketch, c: Case<Feature>) =>
	Effect.sync(() => {
		const value = changeOf(sketch)
		const program = succeeded(compileWrite(checking(Sources), descOf(value), reality))
		const members = collectInputs(program.binding.groups, parsedOf(value).inputs)
		const flight = offlineFlight(servableWrite(program), program.frontend.codes)
		const bind = (write: FlightWrite) => boundOf(bindWrite(write, { members, params: {} }))
		const whole = bind(flight)
		/** `statement` bound as its flight's only statement: its execution and every stage it copies. */
		const alone = (statement: FlightStatement) =>
			defined(
				Arr.findFirst(
					bind({ ...flight, statements: [statement] }).sent,
					(s) => s.statement.index === statement.index
				).pipe(Option.getOrUndefined),
				`statement ${statement.index}, sent as its flight's only statement`
			)
		/** The nested rows' sources a stage holds: each stratum's rows of a relation it is filled by. */
		const sourcesOf = (step: StageStep): ReadonlyArray<string> =>
			Arr.flatMap([...flight.stages.values()], (stage) =>
				stage.texts === step.stage
					? Arr.flatMap(stage.fills, (fill) =>
							fill.kind === "nestedRows" ? [`${fill.stratum} ${fill.relation}`] : []
						)
					: []
			)
		const sources = new Set<string>()
		for (const { statement, execution, stages } of whole.sent) {
			const one = alone(statement)
			assert.deepEqual(
				sentExecution(execution()),
				sentExecution(one.execution()),
				`statement ${statement.index} sends what it sends as its flight's only statement`
			)
			const copied = succeeded(stages())
			const copiedAlone = succeeded(one.stages())
			const sent = Arr.flatMap(copied, sourcesOf)
			for (const step of copied) {
				const own = Arr.findFirst(copiedAlone, (other) => other.stage === step.stage)
				assert.ok(Option.isSome(own), `statement ${statement.index} copies its stage alone too`)
				assert.deepEqual(
					copyBytes(step),
					copyBytes(own.value),
					`statement ${statement.index} copies the rows it copies as its flight's only statement`
				)
			}
			for (const source of sent) {
				sources.add(source)
			}
			if (sent.length === 0) {
				continue
			}
			c.note("a statement inline")
		}
		if (sources.size > 1) {
			c.note("several sources in one stratum")
		}
		if (
			Arr.some(
				sketch.packages,
				(es) => es.length === 0 || Arr.some(es, (e) => e.chunks.length === 0)
			) ||
			Arr.some(sketch.docs, (ls) => ls.length === 0)
		) {
			c.note("an owner of no member")
		}
	})
