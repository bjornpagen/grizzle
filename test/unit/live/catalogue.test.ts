/**
 * A door's catalogue (served/catalogue.ts) states exactly its door and its login's served file: generate writes for a
 * login served through a door the catalogue its served file and its declaration give, which reads back as itself; its
 * tools are the login's programs, in the login's order, then read_resource exactly where it serves resources, each
 * with its declaration's prose, its effect's annotations, and schemas that are documents of their own; each program's
 * tool is paired with the wire its served file serves it by and its confirmation as declared (a read's none), and its
 * admission with the served admission read's. A
 * tool with a view states it in its `_meta.ui` as MCP Apps does (`resourceUri`, the app's `ui://` URI, and
 * `visibility`), and one without states no `_meta`; a text resource is listed at `grizzle://<login>/<name>`, and an
 * app at `ui://<login>/<name>`, of media type `text/html;profile=mcp-app`, its text its HTML, its CSP's sources as
 * declared, and its `_meta.ui`, once its setting is bound, the spec's `UIResourceMeta` JSON (catalogue.fixtures.ts
 * appSpecMeta), its empty CSP lists left out.
 *
 * Property: exhaustively, over valid declarations of mcp.fixtures.ts's agent login (each write's effect, the resources none to
 * three, texts or an app, the read's view, none or the app at each visibility, the title, the insert-only write's
 * confirmation, none or a form), the catalogue of the door over the login's served file, compiled once as generate compiles it,
 * holds all of the above; each tool's input and output schemas are admitted by an outside JSON Schema 2020-12
 * validator, which resolves every reference within the schema's own `$defs`, and admit a read's call of no parameters
 * and its answer of no rows; and the catalogue generate wrote reads back (readMcpCatalogue) as the writer's, and is
 * refused with any other format.
 * Oracle: specification, the door's declaration and the served file's members, as the writer reads neither twice.
 *
 * Features: a door serving resources, one serving none, a final insert-only write, an additive one, a tool with a
 * view, an app resource.
 */

import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { admissionProgram, readResourceTool } from "#compiler/core/door.ts"
import { trusted, trustedJson } from "#compiler/core/trusted.ts"
import { appUiMeta, readMcpCatalogue } from "#compiler/live/catalogue.ts"
import type { WireDigest } from "#compiler/live/member.ts"
import { mcpCatalogue } from "#compiler/served/catalogue.ts"
import { schemaAdmits } from "#test/support/openapi/validator.ts"
import {
	appName,
	appSources,
	appSpecMeta,
	definedNames,
	doorOf,
	drawnDoorGen,
	generatedDoor,
	generatedLedger,
	mediaBinding,
	type RepeatWay,
	referencesOf,
	repeatOfWay,
	repeatProgram,
	repeatWays
} from "#test/unit/live/catalogue.fixtures.ts"
import { validToolNames, validTools } from "#test/unit/workload/mcp.fixtures.ts"

type CatalogueFeature =
	| "resources"
	| "no resources"
	| "a final insert-only write"
	| "an additive write"
	| "a tool with a view"
	| "a viewless tool"
	| "an app resource"

/** The text of chunks joined, as a file's bytes read back. */
const joined = (chunks: ReadonlyArray<string>): string => Arr.join(chunks, "")

/** A door's catalogue states exactly its declaration and its login's served file. */
export const aDoorsCatalogueStatesExactlyItsDoorAndItsServedFile = property.exhaust(
	finite(drawnDoorGen),
	{
		box: "every valid door over the agent login: its title, its insert-only write's effect and confirmation, its resources, none to three, texts or an app, and its read's view",
		needs: { generatedDoor },
		situations: [
			"resources",
			"no resources",
			"a final insert-only write",
			"an additive write",
			"a tool with a view",
			"a viewless tool",
			"an app resource"
		] satisfies ReadonlyArray<Reached<CatalogueFeature>>,
		check:
			({ generatedDoor: generated }, c: Case<CatalogueFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const { file, catalogue: written, door: servedDoor, repeats } = yield* generated
					const door = doorOf(drawn)
					const built = mcpCatalogue(file, door, repeats)
					assert.ok(built.ok, "the catalogue of a valid door over its served file")
					const catalogue = built.value
					const [role] = file.roles
					const wireOf = (name: string): WireDigest =>
						Option.getOrThrow(Arr.findFirst(role.members, (m) => m.name === name)).wire.digest
					const listed = drawn.resources.length > 0
					assert.deepEqual(
						Arr.map(catalogue.tools, (tool) => tool.name),
						[...validToolNames, ...(listed ? [readResourceTool] : [])],
						"one tool per program, in the login's order, then read_resource where it serves resources"
					)
					for (const name of validToolNames) {
						const tool = Option.getOrThrow(Arr.findFirst(catalogue.tools, (t) => t.name === name))
						assert.equal(tool.title, validTools[name].title, `${name}'s title, the declaration's`)
						assert.equal(
							tool.description,
							validTools[name].description,
							`${name}'s description, the declaration's`
						)
						assert.deepEqual(
							catalogue.programs[name],
							{
								wire: wireOf(name),
								confirm: name === "addNote" ? drawn.confirm : { kind: "none" }
							},
							`${name} paired with its served wire and its confirmation, the declaration's`
						)
						const final = name === "switchToManual" || drawn.effects.addNote === "final"
						assert.deepEqual(
							tool.annotations,
							name === "accounts"
								? {
										readOnlyHint: true,
										destructiveHint: false,
										idempotentHint: true,
										openWorldHint: false
									}
								: {
										readOnlyHint: false,
										destructiveHint: final,
										idempotentHint: name === "addNote",
										openWorldHint: false
									},
							`${name}'s annotations, its kind's, its effect's and its repeat's (addNote inserts the call's facts, switchToManual puts a query's rows)`
						)
					}
					unorderedEqual(
						Rec.keys(catalogue.programs),
						[...validToolNames],
						"the programs paired are the tools of programs, read_resource none of them"
					)
					assert.equal(
						catalogue.admission,
						wireOf(admissionProgram),
						"the admission paired with the served admission read's wire"
					)
					assert.equal(catalogue.fingerprint, file.fingerprint, "the served file's snapshot")
					assert.equal(catalogue.server.title, drawn.title, "the server's title, the declaration's")
					const resourceNames: ReadonlyArray<string> =
						catalogue.resources.kind === "none"
							? []
							: Arr.map(catalogue.resources.items, (r) => r.name)
					assert.deepEqual(resourceNames, drawn.resources, "the resources, as declared")
					const login = file.login
					if (catalogue.resources.kind === "listed") {
						for (const r of catalogue.resources.items) {
							switch (r.kind) {
								case "text":
									assert.equal(r.uri, `grizzle://${login}/${r.name}`, `${r.name}: a text's URI`)
									break
								case "app":
									assert.equal(r.uri, `ui://${login}/${r.name}`, `${r.name}: an app's ui:// URI`)
									assert.equal(r.mimeType, "text/html;profile=mcp-app", "an app's media type")
									assert.ok(Str.startsWith("<!DOCTYPE html>")(r.text), "an app's text, its HTML")
									assert.deepEqual(
										trustedJson<unknown>(jsonText(trusted<Json>(r.csp))),
										trustedJson<unknown>(jsonText(trusted<Json>(appSources))),
										"an app's CSP sources, as declared"
									)
									assert.deepEqual(
										trustedJson<unknown>(
											jsonText(
												trusted<Json>(
													appUiMeta(r, (setting) =>
														setting === mediaBinding.setting ? mediaBinding.origin : setting
													)
												)
											)
										),
										appSpecMeta,
										"an app's _meta.ui, its setting bound, the spec's UIResourceMeta JSON"
									)
									c.note("an app resource")
							}
						}
					}
					for (const tool of catalogue.tools) {
						const view = tool.name === "accounts" ? drawn.view : { kind: "none" as const }
						assert.deepEqual(
							"_meta" in tool ? trustedJson<unknown>(jsonText(trusted<Json>(tool._meta))) : "none",
							view.kind === "app"
								? {
										ui: {
											resourceUri: `ui://${login}/${appName}`,
											visibility: [...view.visibility]
										}
									}
								: view.kind === "viewless"
									? { ui: { visibility: [...view.visibility] } }
									: "none",
							`${tool.name}'s _meta.ui, the spec's McpUiToolMeta, where it has a view`
						)
						if (view.kind === "app") {
							c.note("a tool with a view")
						}
						if (view.kind === "viewless") {
							c.note("a viewless tool")
						}
					}
					for (const tool of catalogue.tools) {
						for (const [which, schema] of [
							["input", tool.inputSchema],
							["output", tool.outputSchema]
						] as const) {
							assert.equal(schema["type"], "object", `${tool.name}'s ${which} schema is an object`)
							const defined = definedNames(schema)
							for (const reference of referencesOf(schema)) {
								assert.ok(
									Arr.some(defined, (name) => reference === `#/$defs/${name}`),
									`${tool.name}'s ${which} schema defines ${reference} under its own $defs`
								)
							}
							yield* schemaAdmits(schema, {}, 0)
						}
					}
					const reads = Option.getOrThrow(
						Arr.findFirst(catalogue.tools, (t) => t.name === "accounts")
					)
					const noArguments = yield* schemaAdmits(reads.inputSchema, {}, 0)
					assert.ok(noArguments, "a read of no parameters is called with no arguments")
					const noRows = yield* schemaAdmits(reads.outputSchema, { rows: [] }, 0)
					assert.ok(noRows, "a read's answer of no rows")
					const envelope = yield* schemaAdmits(reads.inputSchema, { params: {}, facts: {} }, 0)
					assert.ok(!envelope, "a read's arguments are its parameters, never the envelope")
					assert.ok(written.kind === "text", "generate writes a door's login its catalogue")
					const text = joined(written.text)
					const servedBuilt = mcpCatalogue(file, servedDoor, repeats)
					assert.ok(servedBuilt.ok, "the served door's catalogue")
					const back = readMcpCatalogue(trustedJson<unknown>(text))
					assert.ok(back.ok, "the written catalogue reads back")
					assert.deepEqual(
						trustedJson<unknown>(jsonText(trusted<Json>(back.value))),
						trustedJson<unknown>(jsonText(trusted<Json>(servedBuilt.value))),
						"the written catalogue is the writer's"
					)
					const foreign = readMcpCatalogue({ ...trustedJson<object>(text), format: "0:0" })
					assert.ok(!foreign.ok, "a catalogue of another format is refused")
					c.note(listed ? "resources" : "no resources")
					c.note(
						drawn.effects.addNote === "final" ? "a final insert-only write" : "an additive write"
					)
				}),
		oracle: {
			kind: "specification",
			name: "the door's declaration and the served file's members, each read where it is stated"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: '\t\tdestructiveHint: tool.effect === "final",',
				replacement: "\t\tdestructiveHint: false,",
				why: "A final write is stated to the agent as harmless."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original:
					'\t\tresources.kind === "none" ? programs : [...programs, readResourceOf(resources.items)]',
				replacement: "\t\tprograms",
				why: "A door that serves resources lists no tool to read them."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: "\t\t: { ...schema, $defs: shared.definitions }",
				replacement: "\t\t: schema",
				why: "A tool's schema references definitions it does not hold."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: '"app" ? "ui" : "grizzle"',
				replacement: '"app" ? "grizzle" : "grizzle"',
				why: "An app is served at a URI of another scheme than ui://, which no host renders as a view."
			},
			{
				file: "packages/engine/src/live/catalogue.ts",
				original: "\t\t\treturn isNonEmpty(origins) ? [[field, origins] as const] : []",
				replacement: "\t\t\treturn [[field, origins] as const]",
				why: "An app's empty CSP list is stated, so a host builds `frame-src` of nothing where the spec's default stood."
			},
			{
				file: "packages/engine/src/live/catalogue.ts",
				original: '\t\t\t\tsource.kind === "origin" ? source.origin : bound(source.name)',
				replacement: '\t\t\t\tsource.kind === "origin" ? source.origin : source.name',
				why: "A setting's name is stated as an origin of an app's CSP, where the origin it is bound to belongs."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: "\t\t\treturn { ...tool, _meta: { ui: { visibility: ui.visibility } } }",
				replacement: "\t\t\treturn tool",
				why: "A view's helper is listed to the model, which calls what only the door's views may."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: "\t\t\t\tpermissions: r.permissions,",
				replacement: "\t\t\t\tpermissions: [],",
				why: "An app's permissions are dropped, so its host never grants the clipboard it asked for."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: "\t\t\t\t\t\tvisibility: ui.visibility",
				replacement: '\t\t\t\t\t\tvisibility: ["model", "app"]',
				why: "A view-only tool is listed to the model, which calls what only its view may."
			},
			{
				file: "packages/engine/src/served/catalogue.ts",
				original: "\t\tadmission: memberNamed(role.members, admissionProgram).wire.digest,",
				replacement: '\t\tadmission: memberNamed(role.members, "accounts").wire.digest,',
				why: "The admission is paired with another program's wire."
			},
			{
				file: "packages/engine/src/live/shape.ts",
				original: '\t\t\treturn input.facts.length === 0 ? "params" : "input"',
				replacement: '\t\t\treturn "input"',
				why: "A read's arguments are its envelope, where its parameters alone are."
			}
		]
	}
)

/**
 * A write's tool is stated idempotent exactly where a repeat of its call changes nothing: generate's catalogue of the
 * ledger's door (catalogue.fixtures.ts) states each write's idempotentHint as its compile read its repeat
 * (write/program/repeat.ts), and that repeat is the rule's for each way a write is repeated: an insert, a put and a
 * delete of the call's facts, and a delete of a selection by its values, change nothing again; an insert stamping a
 * place, alone or beside an insert of facts, or an owner stamping one with counted members that reference it (G7's
 * place references, whose stamps a family statement fills), stamps anew; a clocked insert reads the clock anew; and an insert of a
 * query's rows reads them anew.
 * Oracle: specification, the rule in write/program/repeat.ts's header, each way's cause.
 */
export const aWritesToolIsStatedIdempotentExactlyWhereARepeatOfItsCallChangesNothing =
	property.exhaust(
		finite((source) => source.draw(element(repeatWays))),
		{
			box: "each way a write's call is repeated, a write tool of the ledger's door",
			needs: { generatedLedger },
			situations: [...repeatWays] satisfies ReadonlyArray<Reached<RepeatWay>>,
			check:
				({ generatedLedger: generated }, c: Case<RepeatWay>) =>
				(way) =>
					Effect.gen(function* () {
						const { catalogue, repeats } = yield* generated
						assert.ok(catalogue.kind === "text", "generate writes the ledger's door its catalogue")
						const read = readMcpCatalogue(trustedJson<unknown>(joined(catalogue.text)))
						assert.ok(read.ok, "the ledger's catalogue reads back")
						const name = repeatProgram[way]
						const tool = Option.getOrThrow(Arr.findFirst(read.value.tools, (t) => t.name === name))
						const want = repeatOfWay[way]
						const repeat = repeats.get(name)
						assert.deepEqual(
							repeat,
							want === "unchanged" ? { kind: "unchanged" } : { kind: "more", cause: want },
							`${way}: what a repeat of its call does`
						)
						assert.equal(
							tool.annotations.idempotentHint,
							want === "unchanged",
							`${way}: its tool is idempotent exactly where a repeat changes nothing`
						)
						c.note(way)
					}),
			oracle: {
				kind: "specification",
				name: "the rule of write/program/repeat.ts's header, each way's cause"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/program/repeat.ts",
					original: '\t\tif (s.stamp.kind !== "call") {',
					replacement: "\t\tif (false) {",
					why: "An insert stamping a place is stated idempotent, where its repeat adds a row one place on."
				},
				{
					file: "packages/engine/src/write/program/repeat.ts",
					original: "\tif (compiled.clocked.length > 0) {",
					replacement: "\tif (false) {",
					why: "A clocked insert is stated idempotent, where its repeat reads the clock anew."
				},
				{
					file: "packages/engine/src/write/program/repeat.ts",
					original: '\t\t\t\t\tmember.member.kind === "query" &&',
					replacement: "\t\t\t\t\tfalse &&",
					why: "An insert of a query's rows is stated idempotent, where its repeat reads them in the state the first left."
				},
				{
					file: "packages/engine/src/write/program/repeat.ts",
					original: '\t\t\t\t\t\tmember.op === "delete" &&',
					replacement: '\t\t\t\t\t\tmember.op === "insert" &&',
					why: "A delete of a selection by the call's values is stated to read anew, where its repeat finds nothing left."
				},
				{
					file: "packages/engine/src/served/catalogue.ts",
					original: '\t\tidempotentHint: repeat.kind === "unchanged",',
					replacement: "\t\tidempotentHint: false,",
					why: "No write's tool is stated idempotent, whatever its repeat does."
				}
			]
		}
	)
