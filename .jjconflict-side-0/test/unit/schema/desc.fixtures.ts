/** What the properties of desc.test.ts read: the fixture schema modules, their compile inputs, and the wire mutations. */

import * as g from "@bjornpagen/grizzle-schema"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
=======
import { type CompileInput, descVersion } from "@bjornpagen/grizzle-schema/desc"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { type CompileInput, descVersion } from "@bjornpagen/grizzle-schema/desc"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { type CompileInput, descVersion } from "@bjornpagen/grizzle-schema/desc"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { type CompileInput, descVersion } from "@bjornpagen/grizzle-schema/desc"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { type Decoded, decodeInput, descDigest, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import { element } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Effect,
	Number as Num,
	Option,
	pipe,
	Record as Rec,
	String as Str
} from "effect"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"
import * as importModule from "#test/unit/schema/fixtures/import.schema.ts"
import * as layersModule from "#test/unit/schema/fixtures/layers.schema.ts"
import * as qtiModule from "#test/unit/schema/fixtures/qti.schema.ts"

const exportsOf = (
	module: string,
	ns: Readonly<Record<string, unknown>>
): ReadonlyArray<ModuleExport> =>
	Arr.map(Rec.toEntries(ns), ([name, value]) => ({ module, export: name, value }))

const qti = exportsOf("test/unit/schema/fixtures/qti.schema.ts", qtiModule)
const flows = exportsOf("test/unit/schema/fixtures/import.schema.ts", importModule)
const layers = exportsOf("test/unit/schema/fixtures/layers.schema.ts", layersModule)

/** The one compile input of `exports`, its spans' files from the repository's root. */
const inputOf = (exports: ReadonlyArray<ModuleExport>): CompileInput => {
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

/** The digest of a compile input's description. */
const digestOf = (input: CompileInput): string => {
	const d = descDigest(input.description)
	return d.kind === "digest" ? d.digest : assert.fail(`no digest: ${d.refusal.message}`)
}

/** The canonical text of a compile input the writer built. */
const textOf = (input: CompileInput): string => {
	const w = encodeInput(input)
	return w.kind === "text"
		? w.text
		: assert.fail(`the writer's input is refused at ${w.refusal.path}: ${w.refusal.message}`)
}

/**
 * A case: whether the exports are listed in the order declared or reversed, and which modules: the qti module, with
 * its den flow module, or the module of a layer over two bases.
 */
interface Modules {
	readonly order: "declared" | "reversed"
	readonly modules: "qti" | "qti and its flow" | "layers"
}

export const moduleSets: Gen<Modules> = (s) => ({
	order: s.draw(element(["declared", "reversed"] as const)),
	modules: s.draw(element(["qti", "qti and its flow", "layers"] as const))
})

export type RoundTripSituation =
	| "the exports listed in reverse"
	| "a den flow"
	| "a layer over two bases"

const listed = (m: Modules): ReadonlyArray<ModuleExport> => {
	const all =
		m.modules === "qti and its flow"
			? Arr.appendAll(qti, flows)
			: m.modules === "layers"
				? layers
				: qti
	return m.order === "reversed" ? Arr.reverse(all) : all
}

/**
 * The compile input reads back as itself: its text decodes, and writes the same bytes; and the description is the same
 * whatever order the module lists its exports in (sets in canonical order), so its digest is too.
 */
export const roundTrips = (m: Modules, c: Case<RoundTripSituation>) =>
	Effect.sync(() => {
		if (m.order === "reversed") {
			c.note("the exports listed in reverse")
		}
		if (m.modules === "qti and its flow") {
			c.note("a den flow")
		}
		if (m.modules === "layers") {
			c.note("a layer over two bases")
			assert.deepEqual(
				Arr.map(inputOf(listed(m)).description.schemas, (s) => s.name),
				["Ids", "Auth", "Shop"],
				"each layer once, after its bases, the root last"
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			const note = pipe(
				inputOf(listed(m)).description.schemas,
				Arr.flatMap((s) => s.relations),
				Arr.findFirst((r) => r.name === "BuyerNote"),
				Option.getOrElse(() => assert.fail("BuyerNote is described"))
			)
			assert.deepEqual(
				note.definition.kind === "base" ? note.definition.writeMode : "derived",
				{ kind: "insertOnly", clock: { kind: "group", lockGroup: "BuyerGroup" } },
				"an insert-only relation under a lock group states the group's clock"
			)
			assert.deepEqual(
				Arr.flatMap(inputOf(listed(m)).description.schemas, (s) => s.watches),
				[{ name: "myOrdersWatch", query: "myOrders", freshnessMillis: 500 }],
				"a layer states its watch: the query it re-reads and its freshness"
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
		const input = inputOf(listed(m))
		const text = textOf(input)
		const decoded = decodeInput(text)
		assert.equal(decoded.kind, "decoded", "the writer's text reads back")
		if (decoded.kind === "decoded") {
			assert.equal(textOf(decoded.input), text, "and writes the same bytes")
			assert.equal(digestOf(decoded.input), digestOf(input), "one digest")
		}
		const declared = inputOf(listed({ order: "declared", modules: m.modules }))
		assert.equal(textOf(input), textOf(declared), "the listing order is no meaning")
	})

const here = "test/unit/schema/desc.fixtures.ts"

/** Whether `line` is an entry of `marks` below, which names the code it marks. */
const isMarkEntry = (line: string): boolean =>
	Str.includes("\": '")(line) || Str.includes('": "')(line)

/** The 1-based line of the first line of `text` holding `code`, not counting `marks`' own entries. */
const lineOf = (text: string, code: string): number =>
	pipe(
		Str.split(text, "\n"),
		Arr.findFirstIndex((line) => Str.includes(code)(line) && !isMarkEntry(line)),
		Option.map(Num.increment),
		Option.getOrElse(() => assert.fail(`no line holds ${code}`))
	)

/** Each built at a known line: a value whose span is read, or a malformed one refused there. */
export type SpanCase =
	| "a relation"
	| "a query's atom"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	| "a key naming no field"
	| "a binding naming no field"
	| "a call missing an argument"
	| "a constraint exported in an array"
	| "a relation exported only in an array"
	| "a relation exported in an array and by name"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| "a key naming another relation's field"
	| "a binding naming no attribute"
	| "a call missing an argument"
	| "a constraint its layer lists"
	| "a relation no layer lists"
	| "a relation two layers list"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const spanCases: Gen<SpanCase> = (s) =>
	s.draw(
		element([
			"a relation",
			"a query's atom",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			"a key naming no field",
			"a binding naming no field",
			"a call missing an argument",
			"a constraint exported in an array",
			"a relation exported only in an array",
			"a relation exported in an array and by name"
		] as const)
	)

const S = g.schema("SpanProbe")
const Thing = S.relation("Thing", { id: g.int8, note: g.str.bytes(10) }, ["id"])
const wide: Readonly<Record<string, g.FieldType<readonly ["prim", "int8"]>>> = { id: g.int8 }
const Wide = S.relation("Wide", wide, ["id"])
const spread = S.relationFn("spread", wide, { id: g.int8 }, 1, "sql", "immutable", "select id")

const builds: Readonly<Record<SpanCase, () => unknown>> = {
	"a relation": () => Thing,
	"a query's atom": () =>
		S.query("probe", (q) => {
			const t = q.atom(Thing)
			return { id: t.id }
		}),
	"a key naming no field": () => S.relation("Bad", wide, ["nope"]),
	"a binding naming no field": () =>
		S.query("bad", (q) => {
			q.atomOn(Wide, (m) => m.on("nope", g.integer(1n)))
			return { one: g.integer(1n) }
		}),
	"a constraint exported in an array": () => [S.key("thingKey", "hidden", g.cols(Thing, "id"))],
	"a relation exported only in an array": () => [S.relation("Hidden", { id: g.int8 }, ["id"])],
	"a relation exported in an array and by name": () => [
		S.relation("Listed", { id: g.int8 }, ["id"])
	],
	"a call missing an argument": () =>
		S.query("bad", (q) => {
			const t = q.callAtom(spread, {})
			return { id: t.id }
		})
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			"a key naming another relation's field",
			"a binding naming no attribute",
			"a call missing an argument",
			"a constraint its layer lists",
			"a relation no layer lists",
			"a relation two layers list"
		] as const)
	)

const Thing = g.relation("Thing", { id: g.int8, note: g.str.bytes(10) }, (t) => [t.id])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
const wide = { id: g.int8 }
=======
const wide = { id: g.int8 } as const
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
const wide = { id: g.int8 } as const
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
const wide = { id: g.int8 } as const
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const Wide = g.relation("Wide", wide, (w) => [w.id])
/** A function whose arguments tsc reads as any record, so a call lacking one is refused only when built. */
const wideArgs: Readonly<Record<string, g.FieldType<g.Prim<"int8">>>> = { id: g.int8 }
const spread = g.relationFn("spread", wideArgs, { id: g.int8 }, 1, g.sql, g.immutable, "select id")
const probe = (
	relations: ReadonlyArray<g.Relation<string, g.Heading, g.Mode>>,
	statements: ReadonlyArray<g.Member>
) => g.schema("SpanProbe", [Thing, Wide, ...relations], [spread, ...statements])
const S = probe([], [])

const builds: Readonly<Record<SpanCase, () => Readonly<Record<string, unknown>>>> = {
	"a relation": () => ({ S }),
	"a query's atom": () => ({
		S,
		probe: g.query("probe", S).rule((r) => {
			const { t } = r.vars({ t: Thing })
			return r.atom(Thing, { id: t.id }).project({ id: t.id })
		})
	}),
	"a key naming another relation's field": () => ({
		S: probe([g.relation("Bad", wide, () => [Thing.row.id])], [])
	}),
	"a binding naming no attribute": () => ({
		S,
		bad: g.query("bad", S).rule((r) => {
			const { t } = r.vars({ t: Thing })
			return (
				r
					.atom(Thing, { id: t.id })
					// @ts-expect-error nope is no attribute of Wide: refused when built too, at its line
					.atom(Wide, { nope: t.id })
					.project({ id: t.id })
			)
		})
	}),
	"a call missing an argument": () => ({
		S,
		bad: g.query("bad", S).rule((r) => {
			const called = spread.call({})
			const { s } = r.vars({ s: called })
			return r.atom(called, { id: s.id }).project({ id: s.id })
		})
	}),
	"a constraint its layer lists": () => ({
		S: probe(
			[],
			[
				g.key(
					"thingKey",
					g.hidden,
					g.on(Thing, (t) => [t.note])
				)
			]
		)
	}),
	"a relation no layer lists": () => ({
		S,
		Hidden: g.relation("Hidden", { id: g.int8 }, (h) => [h.id])
	}),
	"a relation two layers list": () => {
		const Listed = g.relation("Listed", { id: g.int8 }, (l) => [l.id])
		const A = probe([Listed], [])
		return { A, B: g.layer("SpanProbeAbove", [A], [Listed], []) }
	}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
}

/** The code each case's call stands on, found in this file to read its line. */
const marks: Readonly<Record<SpanCase, string>> = {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	"a relation": 'S.relation("Thing"',
	"a query's atom": "q.atom(Thing)",
	"a key naming no field": 'S.relation("Bad"',
	"a binding naming no field": 'm.on("nope"',
	"a call missing an argument": "q.callAtom(spread",
	"a constraint exported in an array": 'S.key("thingKey"',
	"a relation exported only in an array": 'S.relation("Hidden"',
	"a relation exported in an array and by name": 'S.relation("Listed"'
}

const probes: ReadonlyArray<ModuleExport> = [
	{ module: here, export: "S", value: S },
	{ module: here, export: "Thing", value: Thing },
	{ module: here, export: "Wide", value: Wide },
	{ module: here, export: "spread", value: spread }
]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a relation": 'g.relation("Thing"',
	"a query's atom": "r.atom(Thing, { id: t.id }).project",
	"a key naming another relation's field": 'g.relation("Bad"',
	"a binding naming no attribute": "atom(Wide, { nope",
	"a call missing an argument": "const called = spread.call({})",
	"a constraint its layer lists": "g.key(",
	"a relation no layer lists": 'g.relation("Hidden"',
	"a relation two layers list": 'g.relation("Listed"'
}

/** The case's refusal code, where it is malformed. */
const refusedWith: Readonly<Record<SpanCase, string>> = {
	"a relation": "",
	"a query's atom": "",
	"a constraint its layer lists": "",
	"a key naming another relation's field": "GZ0103",
	"a binding naming no attribute": "GZ0103",
	"a call missing an argument": "GZ0103",
	"a relation no layer lists": "GZ0105",
	"a relation two layers list": "GZ0104"
}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A value's span is the line of the call that built it; a malformed value is refused there, with its code. */
export const spansAreTheCallsLines = (kind: SpanCase, c: Case<SpanCase>) =>
	Effect.gen(function* () {
		c.note(kind)
		const source = yield* fileText(joinPath(repoRoot, here))
		const line = lineOf(source, marks[kind])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const built = builds[kind]()
		switch (kind) {
			case "a relation":
			case "a query's atom":
			case "a constraint exported in an array": {
				const input = inputOf(Arr.append(probes, { module: here, export: "probe", value: built }))
				const spans = input.spans.spans
				assert.equal(
					Arr.join(input.spans.files, ","),
					here,
					"every span's file, from the project root"
				)
				assert.ok(
					Arr.some(spans, (s) => s.line === line),
					"a node is spanned at its call's line"
				)
				assert.ok(
					Arr.every(spans, (s, i) => i === 0 || s.node > (spans[i - 1]?.node ?? -1)),
					"spans ascend by node"
				)
				assert.ok(
					Arr.every(spans, (s) => s.node > 0),
					"the desc root has no span"
				)
				return
			}
			case "a relation exported in an array and by name": {
				const listed: ReadonlyArray<unknown> = Arr.isArray(built) ? built : []
				const input = inputOf([
					...probes,
					{ module: here, export: "listed", value: built },
					...Arr.map(listed, (value, i) => ({ module: here, export: `Listed${i}`, value }))
				])
				assert.ok(
					Arr.some(input.spans.spans, (s) => s.line === line),
					"a declaration an array holds and the module exports by name is described, spanned at its call"
				)
				return
			}
			case "a key naming no field":
			case "a binding naming no field":
			case "a call missing an argument":
			case "a relation exported only in an array": {
				const described = descOf(
					repoRoot,
					Arr.append(probes, { module: here, export: "bad", value: built })
				)
				assert.equal(described.kind, "refused", "a malformed value is refused")
				if (described.kind === "refused") {
					const refusal = Arr.head(described.refusals)
					assert.equal(
						refusal.pipe(
							Option.map((r) => r.code),
							Option.getOrElse(() => "none")
						),
						kind === "a relation exported only in an array" ? "GZ0105" : "GZ0103",
						"its code"
					)
					assert.equal(
						refusal.pipe(
							Option.map((r) => `${r.file}:${r.line}`),
							Option.getOrElse(() => "none")
						),
						`${here}:${line}`,
						"at the call"
					)
				}
			}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		const built = Arr.map(Rec.toEntries(builds[kind]()), ([name, value]) => ({
			module: here,
			export: name,
			value
		}))
		const code = refusedWith[kind]
		if (code === "") {
			const input = inputOf(built)
			const spans = input.spans.spans
			assert.equal(
				Arr.join(input.spans.files, ","),
				here,
				"every span's file, from the project root"
			)
			assert.ok(
				Arr.some(spans, (s) => s.line === line),
				"a node is spanned at its call's line"
			)
			assert.ok(
				Arr.every(spans, (s, i) => i === 0 || s.node > (spans[i - 1]?.node ?? -1)),
				"spans ascend by node"
			)
			assert.ok(
				Arr.every(spans, (s) => s.node > 0),
				"the desc root has no span"
			)
			return
		}
		const described = descOf(repoRoot, built)
		assert.equal(described.kind, "refused", "a malformed value is refused")
		if (described.kind === "refused") {
			const refusal = Arr.head(described.refusals)
			assert.equal(
				refusal.pipe(
					Option.map((r) => r.code),
					Option.getOrElse(() => "none")
				),
				code,
				"its code"
			)
			assert.equal(
				refusal.pipe(
					Option.map((r) => `${r.file}:${r.line}`),
					Option.getOrElse(() => "none")
				),
				`${here}:${line}`,
				"at the call"
			)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	})

/** A mutation of a canonical compile input's text that no reader accepts. */
export type Mutation =
	| "whitespace"
	| "members out of order"
	| "a set out of order"
	| "a duplicate set element"
	| "an unknown kind"
	| "a missing member"
	| "an extra member"
	| "a string not NFC"
	| "a fraction"
	| "another version"
	| "a span past the last node"

export const mutations: Gen<Mutation> = (s) =>
	s.draw(
		element([
			"whitespace",
			"members out of order",
			"a set out of order",
			"a duplicate set element",
			"an unknown kind",
			"a missing member",
			"an extra member",
			"a string not NFC",
			"a fraction",
			"another version",
			"a span past the last node"
		] as const)
	)

const qtiText = textOf(inputOf(qti))

/** `text` with `from` replaced by `to`, where `from` stands in it. */
const swapped = (text: string, from: string, to: string): string => {
	assert.ok(Str.includes(from)(text), `the text holds ${from}`)
	return Str.replace(from, to)(text)
}

/** The fixture's first refinement types list split at its elements, and the text around it. */
const refinementsOf = (
	text: string
): { readonly before: string; readonly items: ReadonlyArray<string>; readonly after: string } => {
	const open = '"refinements":['
	const start =
		Option.getOrElse(Str.indexOf(open)(text), () =>
			assert.fail("the fixture declares refinement types")
		) + open.length
	const end =
		Option.getOrElse(Str.indexOf('],"relations"')(Str.slice(start)(text)), () =>
			assert.fail("the refinement types end")
		) + start
	const parts = Str.split(Str.slice(start, end)(text), '},{"base"')
	const items = Arr.map(
		parts,
		(item, i) => `${i === 0 ? "" : '{"base"'}${item}${i === parts.length - 1 ? "" : "}"}`
	)
	return { before: Str.slice(0, start)(text), items, after: Str.slice(end)(text) }
}

const withRefinements = (f: (items: ReadonlyArray<string>) => ReadonlyArray<string>): string => {
	const d = refinementsOf(qtiText)
	assert.ok(d.items.length > 1, "more than one refinement type to reorder")
	return `${d.before}${Arr.join(f(d.items), ",")}${d.after}`
}

const mutated: Readonly<Record<Mutation, () => string>> = {
	whitespace: () => swapped(qtiText, '{"description"', '{ "desc"'),
	"members out of order": () =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		`{"version":3,${Str.slice(1)(swapped(qtiText, ',"version":3}', "}"))}`,
=======
		`{"version":${descVersion},${Str.slice(1)(swapped(qtiText, `,"version":${descVersion}}`, "}"))}`,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		`{"version":${descVersion},${Str.slice(1)(swapped(qtiText, `,"version":${descVersion}}`, "}"))}`,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		`{"version":${descVersion},${Str.slice(1)(swapped(qtiText, `,"version":${descVersion}}`, "}"))}`,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		`{"version":${descVersion},${Str.slice(1)(swapped(qtiText, `,"version":${descVersion}}`, "}"))}`,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a set out of order": () => withRefinements(Arr.reverse),
	"a duplicate set element": () =>
		withRefinements((items) => Arr.prependAll(items, Arr.take(items, 1))),
	"an unknown kind": () => swapped(qtiText, '"kind":"insertOnly"', '"kind":"appendOnly"'),
	"a missing member": () => swapped(qtiText, '"check":{"kind":"none"},', ""),
	"an extra member": () => swapped(qtiText, '{"root":', '{"note":"x","root":'),
	"a string not NFC": () => swapped(qtiText, '"Qti"', '"Qtié"'),
	"a fraction": () => swapped(qtiText, '"connections":20', '"connections":20.5'),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	"another version": () => swapped(qtiText, '"version":3', '"version":2'),
=======
	"another version": () => swapped(qtiText, `"version":${descVersion}`, `"version":${descVersion - 1}`),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	"another version": () =>
		swapped(qtiText, `"version":${descVersion}`, `"version":${descVersion - 1}`),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	"another version": () =>
		swapped(qtiText, `"version":${descVersion}`, `"version":${descVersion - 1}`),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	"another version": () =>
		swapped(qtiText, `"version":${descVersion}`, `"version":${descVersion - 1}`),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	"a span past the last node": () =>
		swapped(qtiText, '}]},"version"', '},{"column":1,"file":0,"line":1,"node":1000000}]},"version"')
}

const expectedCode = (m: Mutation): "GZ0001" | "GZ0002" =>
	m === "another version" ? "GZ0002" : "GZ0001"

/** Every text that is no canonical compile input is refused, with its code. */
export const malformedTextsAreRefused = (m: Mutation, c: Case<Mutation>) =>
	Effect.sync(() => {
		c.note(m)
		const text = mutated[m]()
		assert.ok(text !== qtiText, "the mutation changed the text")
		const decoded: Decoded = decodeInput(text)
		assert.equal(decoded.kind, "refused", `${m} is refused`)
		if (decoded.kind === "refused") {
			assert.equal(decoded.refusal.code, expectedCode(m), `${m}'s code`)
		}
	})
