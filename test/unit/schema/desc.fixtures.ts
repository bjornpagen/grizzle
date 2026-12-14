/** What the properties of desc.test.ts read: the fixture schema modules, their compile inputs, and the wire mutations. */

import * as g from "@bjornpagen/grizzle-schema"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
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
import * as qtiModule from "#test/unit/schema/fixtures/qti.schema.ts"

const exportsOf = (
	module: string,
	ns: Readonly<Record<string, unknown>>
): ReadonlyArray<ModuleExport> =>
	Arr.map(Rec.toEntries(ns), ([name, value]) => ({ module, export: name, value }))

const qti = exportsOf("test/unit/schema/fixtures/qti.schema.ts", qtiModule)
const flows = exportsOf("test/unit/schema/fixtures/import.schema.ts", importModule)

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

/** A case: whether the exports are listed in the order declared or reversed, and whether the flow module's are in. */
interface Modules {
	readonly order: "declared" | "reversed"
	readonly flows: "with" | "without"
}

export const moduleSets: Gen<Modules> = (s) => ({
	order: s.draw(element(["declared", "reversed"] as const)),
	flows: s.draw(element(["without", "with"] as const))
})

export type RoundTripSituation = "the exports listed in reverse" | "a den flow"

const listed = (m: Modules): ReadonlyArray<ModuleExport> => {
	const all = m.flows === "with" ? Arr.appendAll(qti, flows) : qti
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
		if (m.flows === "with") {
			c.note("a den flow")
		}
		const input = inputOf(listed(m))
		const text = textOf(input)
		const decoded = decodeInput(text)
		assert.equal(decoded.kind, "decoded", "the writer's text reads back")
		if (decoded.kind === "decoded") {
			assert.equal(textOf(decoded.input), text, "and writes the same bytes")
			assert.equal(digestOf(decoded.input), digestOf(input), "one digest")
		}
		const declared = inputOf(listed({ order: "declared", flows: m.flows }))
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
	| "a key naming no field"
	| "a binding naming no field"
	| "a call missing an argument"
	| "a union of rules"
	| "a union's arms projecting other attributes"
	| "a union's parameter stated with other types"
	| "a query read by an atom"
	| "a query read binding a parameter it lacks"

export const spanCases: Gen<SpanCase> = (s) =>
	s.draw(
		element([
			"a relation",
			"a query's atom",
			"a key naming no field",
			"a binding naming no field",
			"a call missing an argument",
			"a union of rules",
			"a union's arms projecting other attributes",
			"a union's parameter stated with other types",
			"a query read by an atom",
			"a query read binding a parameter it lacks"
		] as const)
	)

const S = g.schema("SpanProbe")
const Thing = S.relation("Thing", { id: g.int8, note: g.str.bytes(10) }, ["id"])
const wide: Readonly<Record<string, g.FieldType<readonly ["prim", "int8"]>>> = { id: g.int8 }
const Wide = S.relation("Wide", wide, ["id"])
const spread = S.relationFn("spread", wide, { id: g.int8 }, 1, "sql", "immutable", "select id")
const DocumentRoot = S.unorderedEnumeration("DocumentRoot", ["assessmentItem", "assessmentTest"])
const ListOp = S.unorderedEnumeration("ListOp", ["eq", "ge", "gt", "le", "lt"])
const ListTimeField = S.unorderedEnumeration("ListTimeField", ["createdAt", "updatedAt"])
const DocumentTime = S.checkedRefinement("DocumentTime", g.int8, (value) =>
	g.between(value, g.integer(0n), g.integer(253402300799999999n))
)
const LiveEntry = S.relation(
	"LiveEntry",
	{
		identifier: g.str.bytes(512),
		kind: DocumentRoot.one,
		createdAt: DocumentTime,
		updatedAt: DocumentTime
	},
	["identifier", "kind"]
)
const searchCountOfInner = S.query("searchCountOfInner", (q) => {
	const e = q.atomOn(LiveEntry, (f) => f.on("kind", q.param("kind", DocumentRoot.one)))
	q.select(g.eq(e.identifier, q.param("term", g.str.bytes(512))))
	return { identifier: e.identifier, createdAt: e.createdAt }
})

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
	"a call missing an argument": () =>
		S.query("bad", (q) => {
			const t = q.callAtom(spread, {})
			return { id: t.id }
		}),
	"a union of rules": () =>
		S.query("filterIdentifiersCountOf", [
			(q) => {
				const c = q.atomOn(
					q.relationParam("clauses", {
						field: ListTimeField.one,
						op: ListOp.one,
						value: DocumentTime
					}),
					(f) => f.on("field", g.text("createdAt"))
				)
				const e = q.atomOn(LiveEntry, (f) => f.on("kind", q.param("kind", DocumentRoot.one)))
				q.select(
					g.or(
						g.and(g.eq(c.op, g.text("eq")), g.eq(e.createdAt, c.value)),
						g.and(g.eq(c.op, g.text("ge")), g.ge(e.createdAt, c.value))
					)
				)
				return { op: c.op, value: c.value, identifier: e.identifier, field: g.text("createdAt") }
			},
			(q) => {
				const c = q.atomOn(
					q.relationParam("clauses", {
						op: ListOp.one,
						value: DocumentTime,
						field: ListTimeField.one
					}),
					(f) => f.on("field", g.text("updatedAt"))
				)
				const e = q.atomOn(LiveEntry, (f) => f.on("kind", q.param("kind", DocumentRoot.one)))
				q.select(
					g.or(
						g.and(g.eq(c.op, g.text("eq")), g.eq(e.updatedAt, c.value)),
						g.and(g.eq(c.op, g.text("ge")), g.ge(e.updatedAt, c.value))
					)
				)
				return { field: g.text("updatedAt"), identifier: e.identifier, op: c.op, value: c.value }
			}
		]),
	"a union's arms projecting other attributes": () =>
		S.query("badUnion", [(q) => ({ id: q.atom(Thing).id }), (q) => ({ note: q.atom(Thing).note })]),
	"a query read by an atom": () =>
		S.query("searchCountOf", (q) => {
			const found = q.atom(
				searchCountOfInner.bind({
					kind: q.param("kind", DocumentRoot.one),
					term: q.param("term", g.str.bytes(512))
				})
			)
			q.select(g.ge(found.createdAt, g.integer(0n)))
			return { found: q.count() }
		}),
	"a query read binding a parameter it lacks": () =>
		S.query("bad", (q) => ({
			found: q.atom(
				searchCountOfInner.bind({ kind: g.text("assessmentItem"), nope: g.integer(1n) })
			).identifier
		})),
	"a union's parameter stated with other types": () =>
		S.query("bad", [
			(q) => ({ id: q.atomOn(Thing, (f) => f.on("id", q.param("p", g.int8))).id }),
			(q) => ({ id: q.atomOn(Thing, (f) => f.on("note", q.param("p", g.str.bytes(10)))).id })
		])
}

/** The code each case's call stands on, found in this file to read its line. */
const marks: Readonly<Record<SpanCase, string>> = {
	"a relation": 'S.relation("Thing"',
	"a query's atom": "q.atom(Thing)",
	"a key naming no field": 'S.relation("Bad"',
	"a binding naming no field": 'm.on("nope"',
	"a call missing an argument": "q.callAtom(spread",
	"a union of rules": 'S.query("filterIdentifiersCountOf"',
	"a union's arms projecting other attributes": 'S.query("badUnion"',
	"a union's parameter stated with other types": 'q.param("p", g.str.bytes(10))',
	"a query read by an atom": 'S.query("searchCountOf"',
	"a query read binding a parameter it lacks": "searchCountOfInner.bind({ kind: g.text"
}

/** The code each refused case is refused with. */
const refusedWith = {
	"a key naming no field": "GZ0103",
	"a binding naming no field": "GZ0103",
	"a call missing an argument": "GZ0103",
	"a union's arms projecting other attributes": "GZ0103",
	"a union's parameter stated with other types": "GZ0104",
	"a query read binding a parameter it lacks": "GZ0103"
} as const

const probes: ReadonlyArray<ModuleExport> = [
	{ module: here, export: "S", value: S },
	{ module: here, export: "Thing", value: Thing },
	{ module: here, export: "Wide", value: Wide },
	{ module: here, export: "spread", value: spread },
	{ module: here, export: "DocumentRoot", value: DocumentRoot },
	{ module: here, export: "ListOp", value: ListOp },
	{ module: here, export: "ListTimeField", value: ListTimeField },
	{ module: here, export: "DocumentTime", value: DocumentTime },
	{ module: here, export: "LiveEntry", value: LiveEntry },
	{ module: here, export: "searchCountOfInner", value: searchCountOfInner }
]

/** The query `name` of a compile input's description. */
const queryOf = (input: CompileInput, name: string) =>
	pipe(
		Arr.flatMap(input.description.schemas, (s) => s.queries),
		Arr.findFirst((q) => q.name === name),
		Option.getOrElse(() => assert.fail(`no query ${name}`))
	)

/** A value's span is the line of the call that built it; a malformed value is refused there, with its code. */
export const spansAreTheCallsLines = (kind: SpanCase, c: Case<SpanCase>) =>
	Effect.gen(function* () {
		c.note(kind)
		const source = yield* fileText(joinPath(repoRoot, here))
		const line = lineOf(source, marks[kind])
		const built = builds[kind]()
		switch (kind) {
			case "a relation":
			case "a query's atom":
			case "a union of rules":
			case "a query read by an atom": {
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
				if (kind === "a union of rules") {
					const union = queryOf(input, "filterIdentifiersCountOf")
					assert.equal(union.body.kind, "rules", "a union is one rules node")
					if (union.body.kind === "rules") {
						assert.equal(union.body.arms.length, 2, "one rule per arm")
					}
					assert.equal(
						Arr.join(
							Arr.map(union.params, (p) => p.name),
							","
						),
						"clauses,kind",
						"a parameter both arms state is one parameter"
					)
				}
				if (kind === "a query read by an atom") {
					const read = pipe(
						queryOf(input, "searchCountOf").body,
						Option.liftPredicate((b) => b.kind === "rules"),
						Option.flatMap((b) => Arr.head(b.arms)),
						Option.flatMap((rule) => Arr.head(rule.atoms)),
						Option.map((atom) => atom.source),
						Option.getOrElse(() => assert.fail("the read's atom"))
					)
					assert.equal(read.kind, "query", "the atom reads the query")
					if (read.kind === "query") {
						assert.equal(read.name, "searchCountOfInner", "by its name")
						assert.equal(
							Arr.join(
								Arr.map(read.bind, (b) => b.name),
								","
							),
							"kind,term",
							"each parameter it takes bound"
						)
					}
				}
				return
			}
			case "a key naming no field":
			case "a binding naming no field":
			case "a call missing an argument":
			case "a union's arms projecting other attributes":
			case "a union's parameter stated with other types":
			case "a query read binding a parameter it lacks": {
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
						refusedWith[kind],
						"the refusal's code"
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
		`{"version":3,${Str.slice(1)(swapped(qtiText, ',"version":3}', "}"))}`,
	"a set out of order": () => withRefinements(Arr.reverse),
	"a duplicate set element": () =>
		withRefinements((items) => Arr.prependAll(items, Arr.take(items, 1))),
	"an unknown kind": () => swapped(qtiText, '"kind":"insertOnly"', '"kind":"appendOnly"'),
	"a missing member": () => swapped(qtiText, '"check":{"kind":"none"},', ""),
	"an extra member": () => swapped(qtiText, '{"root":', '{"note":"x","root":'),
	"a string not NFC": () => swapped(qtiText, '"Qti"', '"Qtié"'),
	"a fraction": () => swapped(qtiText, '"connections":20', '"connections":20.5'),
	"another version": () => swapped(qtiText, '"version":3', '"version":2'),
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
