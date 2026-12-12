/**
 * An MCP door, past its admission, answers each JSON-RPC message as mcpHandler documents (packages/grizzle
 * mcp/handler.ts), over a real installation of the login generate served through it.
 *
 * Property, over drawn members and notes stored, the person a token names, and one message: a person the admission
 * read finds no member is refused (403) whatever the message; an admitted one's `initialize` answers the revision asked
 * where the door speaks it, else its newest, the server's name, title, instructions and version (the catalogue's
 * digest); `ping` an empty result; `tools/list` the catalogue's tools as generate wrote them; `tools/call` of a read its
 * rows over the stored notes in key order, its argument the program's parameter, as structured content and as its JSON
 * text; of a write its outcome, accepted, unchanged, or a refusal of a note whose id holds another body as an error
 * result the agent reads, without the server's message; an input fault an error result of kind input; an unknown tool,
 * an unknown method and an unknown resource their JSON-RPC errors; `resources/list`, `resources/read` and the
 * `read_resource` tool the declared resource; a notification 202 with no body.
 * Oracle: specification, the door's answers as mcpHandler states them, over a model of the stored notes and the write's
 * add-wins outcome.
 *
 * Features: each message's answer, and a person not admitted.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import { isRecord } from "#compiler/core/record.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import { readMcpCatalogue, sha256Hex, wellFormed } from "#compiler/plan/runtime.ts"
import { mcpHandler } from "#mcp/index.ts"
import {
	aims,
	caseGen,
	type DoorCase,
	deskAt,
	deskTemplate,
	type Feature,
	featureOf,
	type Message,
	notesAt,
	resource,
	skill,
	tokenFor,
	writeVerdict
} from "#test/pg/mcp/answers.fixtures.ts"
import { testSla } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { servedGenerated } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** The JSON-RPC body of a message: a request of id 1, or a notification. */
const bodyOf = (message: Message, resourceUri: string): Json => {
	const call = (name: string, args: Json): Json => ({
		jsonrpc: "2.0",
		id: 1,
		method: "tools/call",
		params: { name, arguments: args }
	})
	const request = (method: string, params: Json): Json => ({
		jsonrpc: "2.0",
		id: 1,
		method,
		params
	})
	switch (message.kind) {
		case "initialize":
			return request("initialize", {
				protocolVersion: message.revision,
				capabilities: {},
				clientInfo: { name: "answers.test", version: "1" }
			})
		case "ping":
		case "tools/list":
		case "resources/list":
			return request(message.kind, {})
		case "notes":
			return call("notes", {})
		case "notesFrom":
			return call("notesFrom", { from: message.from })
		case "addNotes":
			return call("addNotes", { params: {}, facts: { insert: { Note: message.notes } } })
		case "input fault":
			return call("notesFrom", { from: "one" })
		case "unknown tool":
			return call("noTool", {})
		case "resources/read":
			return request("resources/read", {
				uri: message.known ? resourceUri : `${resourceUri}.unknown`
			})
		case "read_resource":
			return call("read_resource", { name: skill.name })
		case "notification":
			return { jsonrpc: "2.0", method: "notifications/initialized" }
		case "unknown method":
			return request("tools/unknown", {})
	}
}

/** A JSON value's member at `key`, undefined where it is no record. */
const at = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

/** An error result's JSON text, read back: what the agent reads of a refusal. */
const errorText = (result: unknown): unknown => {
	const content = at(result, "content")
	const first: unknown = Arr.isArray(content) ? content[0] : undefined
	const text = at(first, "text")
	return typeof text === "string" ? trustedJson<unknown>(text) : undefined
}

/** Each message an admitted person posts is answered as the door's rules state, and a person not admitted is refused. */
export const anMcpDoorAnswersEachMessagePastItsAdmissionAsItsRulesState = property.explore(
	steeredAtList(caseGen, aims),
	{
		needs: { desk: Substrate.fresh(deskTemplate) },
		situations: [
			"initialize at a revision the door speaks",
			"initialize at another",
			"ping",
			"tools/list",
			"a read with no argument",
			"a read of an argument",
			"a write accepted",
			"a write unchanged",
			"a write refused",
			"an input fault",
			"an unknown tool",
			"resources/list",
			"resources/read",
			"resources/read of an unknown resource",
			"read_resource",
			"a notification",
			"an unknown method",
			"a person not admitted"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ desk }, notes: Case<Feature>) =>
			(c: DoorCase) =>
				desk.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const generated = taken.value
								const d = deskAt(generated.installed.declared)
								yield* loadMigrated(generated.installed, {
									Member: Arr.map(c.members, (id) => ({ id })),
									Note: c.notes
								})
								const printed = Formatter.format(c)
								const served = servedGenerated(generated, d.login)
								const json = generated.catalogues.get(d.login.name)
								const catalogue = readMcpCatalogue(json)
								if (!catalogue.ok) {
									return assert.fail(`generate wrote the door's catalogue\n${printed}`)
								}
								const listed = catalogue.value.resources
								if (listed.kind === "none") {
									return assert.fail("the door lists its resource")
								}
								const [listedSkill] = listed.items
								yield* Effect.gen(function* () {
									const handler = yield* mcpHandler({
										login: served.login,
										catalogue: json,
										sla: testSla
									})
									const response = yield* Effect.promise(() =>
										handler(
											new Request(resource, {
												method: "POST",
												headers: {
													authorization: `Bearer ${tokenFor(c.person)}`,
													"content-type": "application/json"
												},
												body: jsonText(bodyOf(c.message, listedSkill.uri))
											})
										)
									)
									if (!Arr.contains(c.members, c.person)) {
										notes.note("a person not admitted")
										assert.equal(
											response.status,
											403,
											`a person not admitted is refused\n${printed}`
										)
										return
									}
									const feature = featureOf(c)
									notes.note(feature)
									if (c.message.kind === "notification") {
										assert.deepEqual(
											[response.status, yield* Effect.promise(() => response.text())],
											[202, ""],
											`a notification is accepted with no body\n${printed}`
										)
										return
									}
									assert.equal(response.status, 200, `a request is answered\n${printed}`)
									const answer: unknown = yield* Effect.promise(() => response.json())
									assert.deepEqual(
										[at(answer, "jsonrpc"), at(answer, "id")],
										["2.0", 1],
										`the answer is the request's\n${printed}`
									)
									const result = at(answer, "result")
									const code = at(at(answer, "error"), "code")
									const rows = (from: number) => ({ rows: notesAt(c.notes, from) })
									const answered = (structured: Json) =>
										assert.deepEqual(
											result,
											{
												content: [{ type: "text", text: jsonText(structured) }],
												structuredContent: structured
											},
											`${feature}: the answer, structured and as its text\n${printed}`
										)
									switch (c.message.kind) {
										case "initialize": {
											const spoken = c.message.revision !== "2024-11-05"
											assert.deepEqual(
												result,
												{
													protocolVersion: spoken ? c.message.revision : "2025-11-25",
													capabilities: {
														tools: { listChanged: false },
														resources: { listChanged: false }
													},
													serverInfo: {
														name: d.login.name,
														title: "Desk agent",
														version: sha256Hex(wellFormed(jsonText(trusted<Json>(json))))
													},
													instructions: "Do only what your person asked."
												},
												`initialize answers its revision and the server\n${printed}`
											)
											return
										}
										case "ping":
											assert.deepEqual(result, {}, `ping answers nothing\n${printed}`)
											return
										case "tools/list":
											assert.deepEqual(
												result,
												{ tools: catalogue.value.tools },
												`tools/list answers the catalogue's tools\n${printed}`
											)
											return
										case "notes":
											answered(rows(Number.NEGATIVE_INFINITY))
											return
										case "notesFrom":
											answered(rows(c.message.from))
											return
										case "addNotes": {
											const verdict = writeVerdict(c.notes, c.message.notes)
											if (verdict === "refused") {
												const refusal = errorText(result)
												assert.deepEqual(
													[at(result, "isError"), at(refusal, "_tag"), at(refusal, "message")],
													[true, "refused", undefined],
													`a refused write is an error result without the server's message\n${printed}`
												)
												return
											}
											assert.equal(
												at(at(at(result, "structuredContent"), "outcome"), "_tag"),
												verdict,
												`a write answers its outcome\n${printed}`
											)
											return
										}
										case "input fault":
											assert.deepEqual(
												[at(result, "isError"), at(errorText(result), "_tag")],
												[true, "input"],
												`an input fault is an error result of kind input\n${printed}`
											)
											return
										case "unknown tool":
											assert.equal(code, -32602, `an unknown tool is invalid params\n${printed}`)
											return
										case "unknown method":
											assert.equal(code, -32601, `an unknown method is no method\n${printed}`)
											return
										case "resources/list":
											assert.deepEqual(
												result,
												{
													resources: [
														{
															uri: listedSkill.uri,
															name: skill.name,
															title: skill.title,
															description: skill.description,
															mimeType: skill.mimeType
														}
													]
												},
												`resources/list lists the declared resource\n${printed}`
											)
											return
										case "resources/read":
											if (c.message.known) {
												assert.deepEqual(
													result,
													{
														contents: [
															{ uri: listedSkill.uri, mimeType: skill.mimeType, text: skill.text }
														]
													},
													`resources/read reads the resource\n${printed}`
												)
											} else {
												assert.equal(code, -32002, `an unknown resource is -32002\n${printed}`)
											}
											return
										case "read_resource":
											answered({ name: skill.name, mimeType: skill.mimeType, text: skill.text })
											return
									}
								}).pipe(Effect.scoped, withLayer(served.layer))
							}).pipe(Effect.scoped, Effect.orDie),
							Substrate,
							taken.substrate
						)
					)
				),
		oracle: {
			kind: "specification",
			name: "the door's answers as mcpHandler states them, over a model of the stored notes and the write's outcome"
		},
		budget: { floor: 18, steered: 72 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\t\treturn Arr.fromIterable(rows).length > 0",
				replacement: "\t\treturn Arr.fromIterable(rows).length >= 0",
				why: "The door admits a person its admission read finds no member."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: '\t\tcase "params":\n\t\t\treturn { params: args, facts: {} }',
				replacement: '\t\tcase "params":\n\t\t\treturn args',
				why: "A read's arguments are taken as its whole wire input, so its parameter is never bound."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original:
					'\t\t\t\t\t? Rec.remove(trusted<Readonly<Record<string, WireJson>>>(encoded), "message")',
				replacement: "\t\t\t\t\t? trusted<Readonly<Record<string, WireJson>>>(encoded)",
				why: "A refusal's error result carries the server's message to the agent."
			},
			{
				file: "packages/grizzle/src/mcp/handler.ts",
				original: "\t\t\t\tOption.getOrElse(() => revisions[0])",
				replacement: "\t\t\t\tOption.getOrElse(() => revisions[1])",
				why: "initialize answers a revision the door does not speak with its oldest, not its newest."
			}
		]
	}
)
