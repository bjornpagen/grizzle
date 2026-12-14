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
import { installationKey } from "#test/support/installation.ts"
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
	const described = descOf(installationKey("qti"), repoRoot, exports)
	if (described.kind === "refused") {
		return assert.fail(
			`refused: ${Arr.join(
				Arr.map(described.refusals, (r) => `${r.file}:${r.line} ${r.code} ${r.message}`),
				"; "
			)}`
		)
	}
	return described.kind === "described" ? described.input : assert.fail("one installation")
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
	| "an owner query over an import"
	| "an import of no installation key"
	| "claims from a membership"
	| "a membership role of no value"
	| "a relation parameter of patterns"
	| "a gate and a primary key expected"
	| "a second root layer"
	| "an insert-only relation under a lock group"
	| "an MCP endpoint's resource of no https URI"

export const spanCases: Gen<SpanCase> = (s) =>
	s.draw(
		element([
			"a relation",
			"a query's atom",
			"a key naming no field",
			"a binding naming no field",
			"a call missing an argument",
			"an owner query over an import",
			"an import of no installation key",
			"claims from a membership",
			"a membership role of no value",
			"a relation parameter of patterns",
			"a gate and a primary key expected",
			"a second root layer",
			"an insert-only relation under a lock group",
			"an MCP endpoint's resource of no https URI"
		] as const)
	)

const S = g.schema("SpanProbe")
const Thing = S.relation(g.noLockGroup, "Thing", { id: g.int8, note: g.str.bytes(10) }, ["id"])
const wide: Readonly<Record<string, g.FieldType<readonly ["prim", "int8"]>>> = { id: g.int8 }
const Wide = S.relation(g.noLockGroup, "Wide", wide, ["id"])
const spread = S.relationFn("spread", wide, { id: g.int8 }, 1, "sql", "immutable", "select id")

const issued = S.import("metis", "IssuedItem", { name: "issued", heading: { sitting: g.int8 } })
const Seen = S.derived("Seen", { sitting: g.int8 }, ["sitting"], (d) => {
	const i = d.atom(issued)
	return { sitting: i.sitting }
})

const Sitting = S.lockGroup("Sitting", { sitting: g.int8 }, "any", "keyed")

const thingIds = S.query("thingIds", (q) => {
	const t = q.atom(Thing)
	return { id: t.id }
})
const Reader = S.principal("reader", [], [thingIds], [], [], [], [])
const ReaderLogin = S.loginRole("reader", [Reader], 2, 1_000)

const StaffRole = S.enumeration("StaffRole", ["admin", "editor"])
const open = S.gate("open", () => g.eq(g.integer(1n), g.integer(1n)))
const staffRoles = g.claimsFrom.membership("STAFF_ORGANIZATION", {
	"org:admin": "admin",
	"org:member": "editor"
})
const ownerRole = g.claimsFrom.membership("STAFF_ORGANIZATION", { "org:admin": "owner" })

const builds: Readonly<Record<SpanCase, () => unknown>> = {
	"a relation": () => Thing,
	"a query's atom": () =>
		S.query("probe", (q) => {
			const t = q.atom(Thing)
			return { id: t.id }
		}),
	"a key naming no field": () => S.relation(g.noLockGroup, "Bad", wide, ["nope"]),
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
	"claims from a membership": () => S.claims("Staff", { role: StaffRole.one }, staffRoles),
	"a membership role of no value": () => S.claims("BadStaff", { role: StaffRole.one }, ownerRole),
	"a relation parameter of patterns": () =>
		S.query("probe", (q) => {
			const t = q.atom(Thing)
			q.atom(q.relationParam("filters", { note: g.pattern("i", "u") }))
			return { id: t.id }
		}),
	"a gate and a primary key expected": () =>
		S.updateProgram("addThing", "call", (u) => [u.insert(Thing).fromInput("things")], [
			{ target: Thing, arm: "exists" }
		]),
	"a second root layer": () => g.schema("SpanSecond").enumeration("Lone", ["one"]),
	"an MCP endpoint's resource of no https URI": () =>
		S.mcp(
			"probe",
			"Probe",
			ReaderLogin,
			Reader,
			{ uri: "http://probe.example.com/mcp", scopes: ["things:read"] },
			"Things by id.",
			"reads",
			[g.tool(thingIds, "Things", g.unconfirmed, g.noView)],
			[]
		),
	"an insert-only relation under a lock group": () =>
		S.relation(Sitting, "Answer", { sitting: g.int8, n: g.int8 }, ["sitting", "n"]),
	"an import of no installation key": () =>
		S.import("Metis", "IssuedItem", { name: "bad", heading: { sitting: g.int8 } }),
	"an owner query over an import": () =>
		S.export(Seen, { name: "seen", roles: [{ installation: "analytics", principal: "rollup" }] })
}

/** The code each case's call stands on, found in this file to read its line. */
const marks: Readonly<Record<SpanCase, string>> = {
	"a relation": 'S.relation(g.noLockGroup, "Thing"',
	"a query's atom": "q.atom(Thing)",
	"a key naming no field": 'S.relation(g.noLockGroup, "Bad"',
	"a binding naming no field": 'm.on("nope"',
	"a call missing an argument": "q.callAtom(spread",
	"an owner query over an import": "S.export(Seen",
	"an import of no installation key": 'S.import("Metis"',
	"claims from a membership": '"Staff",',
	"a membership role of no value": '"BadStaff",',
	"a relation parameter of patterns": 'q.relationParam("filters"',
	"a gate and a primary key expected": 'S.updateProgram("addThing"',
	"a second root layer": 'g.schema("SpanSecond")',
	"an insert-only relation under a lock group": 'S.relation(Sitting, "Answer"',
	"an MCP endpoint's resource of no https URI": "S.mcp("
}

const probes: ReadonlyArray<ModuleExport> = [
	{ module: here, export: "S", value: S },
	{ module: here, export: "Thing", value: Thing },
	{ module: here, export: "Wide", value: Wide },
	{ module: here, export: "open", value: open },
	{ module: here, export: "Sitting", value: Sitting },
	{ module: here, export: "thingIds", value: thingIds },
	{ module: here, export: "Reader", value: Reader },
	{ module: here, export: "ReaderLogin", value: ReaderLogin },
	{ module: here, export: "StaffRole", value: StaffRole },
	{ module: here, export: "issued", value: issued },
	{ module: here, export: "Seen", value: Seen },
	{ module: here, export: "spread", value: spread }
]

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
			case "an owner query over an import":
			case "claims from a membership":
			case "a relation parameter of patterns":
			case "a gate and a primary key expected": {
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
			case "a key naming no field":
			case "a binding naming no field":
			case "a call missing an argument":
			case "an import of no installation key":
			case "a membership role of no value":
			case "an MCP endpoint's resource of no https URI": {
				const described = descOf(
					installationKey("qti"),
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
						"GZ0103",
						"a name of no field"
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
				return
			}
			case "an insert-only relation under a lock group": {
				const input = inputOf(Arr.append(probes, { module: here, export: "probe", value: built }))
				assert.ok(
					Arr.some(input.spans.spans, (s) => s.line === line),
					"the relation is spanned at its call's line"
				)
				const answer = Arr.findFirst(
					Arr.flatMap(input.description.schemas, (schema) => schema.relations),
					(r) => r.name === "Answer"
				)
				assert.equal(
					pipe(
						answer,
						Option.map((r) =>
							r.definition.kind === "base"
								? `${r.definition.writeMode.kind} ${r.definition.lockGroup.kind === "group" ? r.definition.lockGroup.name : "whole"}`
								: "derived"
						),
						Option.getOrElse(() => "absent")
					),
					"insertOnly Sitting",
					"an insert-only relation under a lock group is written with both, each its own"
				)
				return
			}
			case "a second root layer": {
				const described = descOf(
					installationKey("probe"),
					repoRoot,
					Arr.append(probes, { module: here, export: "second", value: built })
				)
				assert.equal(described.kind, "refused", "one installation is one root layer")
				if (described.kind === "refused") {
					assert.deepEqual(
						Arr.map(described.refusals, (r) => `${r.code} ${r.file}:${r.line}`),
						[`GZ0104 ${here}:${line}`],
						"the second root layer is refused at its call"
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
	| "an installation of no key"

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
			"a span past the last node",
			"an installation of no key"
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
		`{"version":4,${Str.slice(1)(swapped(qtiText, ',"version":4}', "}"))}`,
	"a set out of order": () => withRefinements(Arr.reverse),
	"a duplicate set element": () =>
		withRefinements((items) => Arr.prependAll(items, Arr.take(items, 1))),
	"an unknown kind": () => swapped(qtiText, '"kind":"insertOnly"', '"kind":"appendOnly"'),
	"a missing member": () => swapped(qtiText, '"check":{"kind":"none"},', ""),
	"an extra member": () => swapped(qtiText, '{"root":', '{"note":"x","root":'),
	"a string not NFC": () => swapped(qtiText, '"Qti"', '"Qtié"'),
	"a fraction": () => swapped(qtiText, '"connections":20', '"connections":20.5'),
	"another version": () => swapped(qtiText, '"version":4', '"version":3'),
	"a span past the last node": () =>
		swapped(
			qtiText,
			'}]},"version"',
			'},{"column":1,"file":0,"line":1,"node":1000000}]},"version"'
		),
	"an installation of no key": () =>
		swapped(qtiText, '"installation":"qti"', '"installation":"Qti"')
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
